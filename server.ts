import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const FLASH_MODEL = 'gemini-3.1-flash-lite';
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutos
const MAX_CACHE_ENTRIES = 100;

const MAX_TOPIC_LEN = 200;
const MAX_SUBJECT_LEN = 100;
const MAX_USER_ANSWER_LEN = 1500;
const MAX_QUESTION_LEN = 600;
const MAX_MODE_CONTEXT_LEN = 120;

type ResponseSource = 'gemini' | 'local-fallback';
type DifficultyLevel = 'iniciante' | 'intermediario' | 'avancado';
type UnitAssistantTag = 'EAD Teoria' | 'Prática / Git' | 'Curso Livre';

interface UnitAssistantRequestBody {
  subjectName?: unknown;
  unitNumber?: unknown;
  topic?: unknown;
  modeContext?: unknown;
}

interface GeneratedTaskPayload {
  title?: string;
  description?: string;
  tag?: string;
  points?: number;
  requiresGit?: boolean;
  acceptanceCriteria?: string[];
}

interface GeneratedUnitAssistantPayload {
  isCodingTopic?: boolean;
  summary?: string;
  studyTips?: string[];
  tasks?: GeneratedTaskPayload[];
}

interface UnitReviewGenerateBody {
  subjectName?: unknown;
  unitNumber?: unknown;
  topic?: unknown;
  difficulty?: unknown;
  questionCount?: unknown;
}

interface GeneratedQuizQuestionPayload {
  type?: string;
  question?: string;
  options?: string[];
  correctOptionIndex?: number;
  expectedKeyPoints?: string[];
  explanation?: string;
}

interface GeneratedQuizPayload {
  questions?: GeneratedQuizQuestionPayload[];
}

interface UnitReviewGradeBody {
  topic?: unknown;
  question?: unknown;
  expectedKeyPoints?: unknown;
  userAnswer?: unknown;
}

interface GradedAnswerPayload {
  score?: number;
  strengths?: string;
  missing?: string;
  idealAnswer?: string;
}

interface CacheEntry<T> {
  payload: T;
  createdAt: number;
}

interface UnitAssistantResponseData {
  subjectName: string;
  unitNumber: 1 | 2 | 3;
  topic: string;
  isCodingTopic: boolean;
  summary: string;
  studyTips: string[];
  tasks: Array<{
    title: string;
    description: string;
    tag: UnitAssistantTag;
    points: 1 | 2 | 3 | 5;
    requiresGit: boolean;
    acceptanceCriteria: string[];
  }>;
  source: ResponseSource;
  fallback: boolean;
}

interface QuizQuestionData {
  id: string;
  type: 'multiple_choice' | 'open_ended';
  question: string;
  options?: string[];
  correctOptionIndex?: number;
  expectedKeyPoints: string[];
  explanation: string;
}

interface UnitReviewResponseData {
  questions: QuizQuestionData[];
  source: ResponseSource;
  fallback: boolean;
}

// Cache em memória no servidor para evitar consumo repetido de cota da API
const unitSupportCache = new Map<string, CacheEntry<UnitAssistantResponseData>>();
const unitReviewCache = new Map<string, CacheEntry<UnitReviewResponseData>>();

function buildCacheKey(parts: Array<string | number>): string {
  return parts
    .map((p) => String(p).trim().toLowerCase().replace(/\s+/g, ' '))
    .join('::');
}

function getFromCache<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return entry.payload;
}

function saveToCache<T>(cache: Map<string, CacheEntry<T>>, key: string, payload: T): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, { payload, createdAt: Date.now() });
}

let cachedAiClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  if (!cachedAiClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

function safeTimingEqual(provided: string, expected: string): boolean {
  const bufA = Buffer.from(provided, 'utf8');
  const bufB = Buffer.from(expected, 'utf8');
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufB, bufB);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyAccessPin(req: Request, res: Response, next: NextFunction): void {
  const expectedPin = process.env.APP_ACCESS_PIN;
  if (!expectedPin || expectedPin.length === 0) {
    next();
    return;
  }

  const providedPin = req.header('x-access-pin');
  if (typeof providedPin !== 'string' || !safeTimingEqual(providedPin, expectedPin)) {
    res.status(401).json({
      error: 'PIN de acesso inválido. Modo visitante ativo.',
    });
    return;
  }

  next();
}

function isQuotaOrRateLimitError(error: unknown): boolean {
  const errObj = error as { status?: number; code?: number; message?: string };
  const status = errObj?.status ?? errObj?.code;
  const msg = String(errObj?.message || '');
  return (
    status === 429 ||
    /429|RESOURCE_EXHAUSTED|quota|rate.?limit/i.test(msg)
  );
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`TIMEOUT:${label}:${timeoutMs}`));
    }, timeoutMs);

    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

async function generateOnceWithQuotaGuard<T>(
  operation: () => Promise<T>,
  options: { timeoutMs: number; label: string }
): Promise<T> {
  const maxRetries = 1;
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await withTimeout(operation(), options.timeoutMs, options.label);
    } catch (error: unknown) {
      lastError = error;

      // Sem retry em erro 429 / RESOURCE_EXHAUSTED / quota ou chave ausente
      if (isQuotaOrRateLimitError(error)) {
        throw error;
      }

      const errObj = error as { status?: number; message?: string };
      const status = errObj?.status;
      const msg = String(errObj?.message || '');

      if (msg === 'GEMINI_API_KEY_MISSING') {
        throw error;
      }

      const isTransientServerError =
        msg.startsWith('TIMEOUT:') || (typeof status === 'number' && status >= 500);

      if (!isTransientServerError || attempt >= maxRetries) {
        throw error;
      }

      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  throw lastError;
}

function sanitizeTag(rawTag: unknown, requiresGit: boolean): UnitAssistantTag {
  if (rawTag === 'EAD Teoria' || rawTag === 'Prática / Git' || rawTag === 'Curso Livre') {
    return rawTag;
  }
  return requiresGit ? 'Prática / Git' : 'EAD Teoria';
}

function sanitizePoints(rawPoints: unknown): 1 | 2 | 3 | 5 {
  if (rawPoints === 1 || rawPoints === 2 || rawPoints === 3 || rawPoints === 5) {
    return rawPoints;
  }
  return 3;
}

function sanitizeDifficulty(raw: unknown): DifficultyLevel {
  if (raw === 'iniciante' || raw === 'intermediario' || raw === 'avancado') {
    return raw;
  }
  return 'intermediario';
}

function detectCodingTopic(subjectName: string, topic: string): boolean {
  const combined = `${subjectName} ${topic}`.toLowerCase();
  const codingKeywords = [
    'sql',
    'select',
    'join',
    'algoritmo',
    'estrutura',
    'árvore',
    'grafo',
    'pilha',
    'fila',
    'lista',
    'busca',
    'ordenação',
    'complexidade',
    'big-o',
    'código',
    'programação',
    'api',
    'rest',
    'typescript',
    'javascript',
    'python',
    'java',
    'node',
    'react',
    'git',
    'teste',
    'junit',
    'recursão',
    'hash',
    'classe',
    'objeto',
    'interface',
    'banco de dados',
    'normalização',
    'ddl',
    'dml',
  ];
  return codingKeywords.some((kw) => combined.includes(kw));
}

function buildLocalUnitSupportFallback(params: {
  subjectName: string;
  unitNumber: 1 | 2 | 3;
  topic: string;
  modeContext: string;
}): UnitAssistantResponseData {
  const { subjectName, unitNumber, topic, modeContext } = params;
  const isCodingTopic = detectCodingTopic(subjectName, topic);

  const summary = isCodingTopic
    ? `Na Unidade ${unitNumber} de ${subjectName}, o foco está em "${topic}". Domine primeiro os fundamentos conceituais, identifique as estruturas e operações principais e valide o comportamento com exemplos executáveis pequenos, observando casos de borda e desempenho.`
    : `Na Unidade ${unitNumber} de ${subjectName}, o tema "${topic}" estabelece critérios práticos de análise e tomada de decisão em Engenharia de Software. Conecte definições formais a cenários reais de projeto, registrando artefatos objetivos e justificativas técnicas.`;

  const studyTips = [
    `Resuma "${topic}" em 5 tópicos curtos no DevLog usando suas próprias palavras antes de resolver exercícios.`,
    isCodingTopic
      ? `Crie um exemplo mínimo executável aplicando "${topic}" e teste pelo menos um caso inválido ou de borda.`
      : `Monte um mini estudo de caso aplicando "${topic}" para diferenciar conceitos parecidos cobrados em prova.`,
    `Revise os termos-chave da Unidade ${unitNumber} no contexto de "${modeContext}" e faça uma rodada rápida de Q&A.`,
  ];

  const tasks = isCodingTopic
    ? [
        {
          title: `Implementar laboratório prático: ${topic}`,
          description: `Construir um módulo ou script funcional demonstrando os conceitos centrais de ${topic} em ${subjectName}.`,
          tag: 'Prática / Git' as UnitAssistantTag,
          points: 3 as const,
          requiresGit: true,
          acceptanceCriteria: [
            `Código organizado aplicando ${topic} sem erros de execução`,
            'Casos de teste ou exemplos validando entradas esperadas e bordas',
            'Commit realizado no repositório com mensagem descritiva',
          ],
        },
        {
          title: `Fichamento técnico da Unidade ${unitNumber}: ${topic}`,
          description: `Registrar no DevLog os principais padrões, armadilhas comuns e exemplos comentados sobre ${topic}.`,
          tag: 'EAD Teoria' as UnitAssistantTag,
          points: 2 as const,
          requiresGit: false,
          acceptanceCriteria: [
            `Resumo estruturado cobrindo a base teórica de ${topic}`,
            'Pelo menos 1 exemplo comentado registrado no DevLog',
          ],
        },
      ]
    : [
        {
          title: `Estudo de caso aplicado: ${topic}`,
          description: `Produzir um artefato ou análise estruturada aplicando "${topic}" no contexto de ${subjectName}.`,
          tag: 'EAD Teoria' as UnitAssistantTag,
          points: 3 as const,
          requiresGit: false,
          acceptanceCriteria: [
            `Artefato completo contemplando os critérios essenciais de ${topic}`,
            'Justificativa técnica documentada no DevLog da semana',
          ],
        },
        {
          title: `Mapa de conceitos e revisão: Unidade ${unitNumber}`,
          description: `Consolidar definições, comparações e possíveis pegadinhas de prova sobre ${topic}.`,
          tag: 'EAD Teoria' as UnitAssistantTag,
          points: 2 as const,
          requiresGit: false,
          acceptanceCriteria: [
            `Lista de conceitos-chave de ${topic} revisada`,
            'Dúvidas remanescentes mapeadas para a próxima sessão',
          ],
        },
      ];

  return {
    subjectName,
    unitNumber,
    topic,
    isCodingTopic,
    summary,
    studyTips,
    tasks,
    source: 'local-fallback',
    fallback: true,
  };
}

function buildLocalQuizFallback(params: {
  subjectName: string;
  unitNumber: 1 | 2 | 3;
  topic: string;
  difficulty: DifficultyLevel;
  questionCount: number;
}): UnitReviewResponseData {
  const { subjectName, unitNumber, topic, difficulty, questionCount } = params;
  const timestamp = Date.now();
  const isCoding = detectCodingTopic(subjectName, topic);

  const bank = [
    {
      type: 'multiple_choice' as const,
      question: `No contexto de ${subjectName} (Unidade ${unitNumber}), qual é o principal objetivo ao aplicar "${topic}" em um projeto de software?`,
      options: [
        `Estruturar e padronizar a solução técnica garantindo clareza, previsibilidade e manutenibilidade`,
        `Eliminar completamente a necessidade de testes, validação e revisão de requisitos`,
        `Substituir toda a arquitetura do sistema por código improvisado sem documentação`,
        `Impedir qualquer evolução futura após a primeira entrega do módulo`,
      ],
      correctOptionIndex: 0,
      expectedKeyPoints: [
        `Objetivo central de ${topic}`,
        'Previsibilidade e manutenibilidade em Engenharia de Software',
      ],
      explanation: `Em Engenharia de Software, "${topic}" existe para dar rigor técnico, reduzir retrabalho e tornar decisões verificáveis dentro de ${subjectName}.`,
    },
    {
      type: 'open_ended' as const,
      question: `Explique com suas próprias palavras o que é "${topic}" dentro de ${subjectName} e cite um cenário prático de uso ou erro comum a evitar.`,
      expectedKeyPoints: [
        `Definição objetiva de ${topic}`,
        isCoding
          ? 'Exemplo prático de implementação ou operação'
          : 'Aplicação em cenário real de projeto',
        'Risco ou erro comum quando aplicado incorretamente',
      ],
      explanation: `Uma boa resposta define "${topic}" com clareza, conecta o conceito a uma situação concreta de projeto e aponta o impacto de aplicá-lo sem critério.`,
    },
    {
      type: 'multiple_choice' as const,
      question:
        difficulty === 'avancado'
          ? `Ao analisar um cenário crítico envolvendo "${topic}", qual prática melhor equilibra qualidade técnica e trade-offs de projeto?`
          : `Qual sinal indica que o tema "${topic}" está sendo aplicado corretamente na Unidade ${unitNumber}?`,
      options: [
        `Critérios verificáveis, separação clara de responsabilidades e validação contínua dos resultados`,
        `Dependência exclusiva de memória informal sem registro nem verificação`,
        `Misturar conceitos sem validar impacto em desempenho, consistência ou escopo`,
        `Ignorar casos de borda até o ambiente de produção`,
      ],
      correctOptionIndex: 0,
      expectedKeyPoints: [
        'Critérios verificáveis',
        'Separação de responsabilidades e validação',
      ],
      explanation: `Aplicar "${topic}" corretamente exige critérios objetivos que possam ser verificados por pares, testes ou checklists técnicos.`,
    },
    {
      type: 'open_ended' as const,
      question: `Como você validaria na prática se uma solução baseada em "${topic}" está realmente correta e pronta para entrega?`,
      expectedKeyPoints: [
        'Critérios de aceitação ou casos de teste',
        'Verificação de restrições e casos de borda',
        'Documentação ou evidência objetiva',
      ],
      explanation: `Validar uma entrega exige definir critérios mensuráveis, testar casos extremos e registrar a evidência de funcionamento.`,
    },
    {
      type: 'multiple_choice' as const,
      question: `Qual armadilha é mais frequente em avaliações sobre "${topic}" em ${subjectName}?`,
      options: [
        `Confundir conceitos complementares e ignorar restrições ou pré-condições do problema`,
        `Documentar premissas antes de construir a solução`,
        `Revisar casos de borda com exemplos concretos`,
        `Relacionar teoria e prática durante a revisão`,
      ],
      correctOptionIndex: 0,
      expectedKeyPoints: [
        'Diferenciação entre conceitos próximos',
        'Atenção às restrições do enunciado',
      ],
      explanation: `Questões de prova frequentemente testam se o estudante reconhece limites, pré-condições e diferenças sutis entre conceitos de "${topic}".`,
    },
    {
      type: 'open_ended' as const,
      question: `Compare uma abordagem ingênua versus uma abordagem recomendada usando "${topic}" em ${subjectName}. O que muda em qualidade e manutenção?`,
      expectedKeyPoints: [
        'Limitação da abordagem ingênua',
        `Benefício estrutural de ${topic}`,
        'Impacto em manutenção ou confiabilidade',
      ],
      explanation: `Comparar abordagens ajuda a fixar o porquê da técnica existir, destacando ganhos em clareza, confiabilidade e custo de manutenção.`,
    },
    {
      type: 'multiple_choice' as const,
      question: `Qual evidência melhor comprova domínio prático da Unidade ${unitNumber} ("${topic}") no seu estudo?`,
      options: [
        `Explicar o conceito sem consulta, resolver um cenário aplicado e identificar falhas comuns`,
        `Apenas reler os slides sem produzir notas ou exercícios`,
        `Decorar siglas isoladas sem entender quando utilizá-las`,
        `Pular a revisão dos erros cometidos`,
      ],
      correctOptionIndex: 0,
      expectedKeyPoints: [
        'Recordação ativa',
        'Aplicação prática e análise crítica',
      ],
      explanation: `A consolidação acontece quando você consegue explicar com suas próprias palavras e aplicar "${topic}" em cenários inéditos.`,
    },
    {
      type: 'open_ended' as const,
      question: `Em uma frase-síntese para seu DevLog, qual é a regra de ouro ao trabalhar com "${topic}" e por quê?`,
      expectedKeyPoints: [
        `Princípio essencial de ${topic}`,
        'Justificativa técnica objetiva',
      ],
      explanation: `Condensar um conceito em uma regra acionável facilita a revisão rápida na semana de provas.`,
    },
  ];

  const questions: QuizQuestionData[] = Array.from({ length: questionCount }, (_, idx) => {
    const template = bank[idx % bank.length];
    if (template.type === 'multiple_choice') {
      return {
        id: `q-fallback-${timestamp}-${idx}`,
        type: 'multiple_choice',
        question: template.question,
        options: [...template.options],
        correctOptionIndex: template.correctOptionIndex,
        expectedKeyPoints: [...template.expectedKeyPoints],
        explanation: template.explanation,
      };
    }
    return {
      id: `q-fallback-${timestamp}-${idx}`,
      type: 'open_ended',
      question: template.question,
      expectedKeyPoints: [...template.expectedKeyPoints],
      explanation: template.explanation,
    };
  });

  return {
    questions,
    source: 'local-fallback',
    fallback: true,
  };
}

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ');
}

function buildLocalGradeFallback(params: {
  topic: string;
  question: string;
  expectedKeyPoints: string[];
  userAnswer: string;
}) {
  const { topic, expectedKeyPoints, userAnswer } = params;
  const trimmed = userAnswer.trim();
  const normalizedAnswer = normalizeForMatch(trimmed);
  const words = normalizedAnswer.split(/\s+/).filter((w) => w.length >= 3);
  const uniqueWords = new Set(words);

  const stopWords = new Set([
    'para',
    'como',
    'sobre',
    'entre',
    'com',
    'sem',
    'uma',
    'das',
    'dos',
    'que',
    'por',
    'mais',
    'quando',
    'onde',
    'isso',
    'este',
    'esta',
    'esse',
    'essa',
    'pelo',
    'pela',
    'forma',
    'modo',
    'tipo',
  ]);

  const matchedPoints: string[] = [];
  const missingPoints: string[] = [];

  for (const kp of expectedKeyPoints) {
    const kpTokens = normalizeForMatch(kp)
      .split(/\s+/)
      .filter((t) => t.length >= 4 && !stopWords.has(t));
    const hits = kpTokens.filter((token) => normalizedAnswer.includes(token));
    const threshold = kpTokens.length <= 2 ? 1 : 2;
    if (hits.length >= threshold) {
      matchedPoints.push(kp);
    } else {
      missingPoints.push(kp);
    }
  }

  const lengthScore = Math.min(35, Math.round((uniqueWords.size / 24) * 35));
  const kpRatio =
    expectedKeyPoints.length > 0 ? matchedPoints.length / expectedKeyPoints.length : 0.6;
  const kpScore = Math.round(kpRatio * 55);
  const topicTokens = normalizeForMatch(topic)
    .split(/\s+/)
    .filter((t) => t.length >= 4 && !stopWords.has(t));
  const topicMentions = topicTokens.some((t) => normalizedAnswer.includes(t)) ? 10 : 0;

  let score = Math.min(95, Math.max(20, lengthScore + kpScore + topicMentions));
  if (trimmed.length < 20) {
    score = Math.min(score, 35);
  }

  const strengths =
    matchedPoints.length > 0
      ? `Você abordou diretamente ${matchedPoints.length} de ${expectedKeyPoints.length || 1} pontos esperados (${matchedPoints.join('; ')}) e estruturou ${words.length} palavras relevantes sobre ${topic || 'o tema'}.`
      : `Você articulou uma resposta inicial com ${words.length} palavras relevantes sobre ${topic || 'o tema'}, demonstrando raciocínio próprio.`;

  const missing =
    missingPoints.length > 0
      ? `Para elevar a nota, explicite melhor: ${missingPoints.join('; ')}, trazendo um exemplo concreto ou critério de validação.`
      : words.length < 22
      ? `Sua síntese está no caminho certo, mas pode ficar mais completa detalhando um exemplo prático e o impacto técnico.`
      : `Boa cobertura dos pontos-chave; vale reforçar apenas casos de borda ou justificativa arquitetural.`;

  const idealAnswer =
    expectedKeyPoints.length > 0
      ? `Sobre "${topic || 'o tema'}": conecte os pilares essenciais — ${expectedKeyPoints.join('; ')} — aplicando-os a um cenário concreto de Engenharia de Software e indicando como validar o resultado.`
      : `Uma resposta completa define "${topic || 'o conceito'}", explica sua finalidade prática em Engenharia de Software e aponta critérios objetivos para evitar erros comuns.`;

  return {
    score,
    strengths,
    missing,
    idealAnswer,
    source: 'local-fallback' as ResponseSource,
    fallback: true,
  };
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);

  // Blindagem de cabeçalhos e proxy
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false, // Mantém compatibilidade com preview em iframe
    })
  );
  app.use(express.json({ limit: '50kb' }));

  const apiRateLimiter = rateLimit({
    windowMs: 5 * 60 * 1000, // 5 minutos
    limit: 10, // Máximo de 10 requisições a cada 5 minutos por IP
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req: Request, res: Response) => {
      res.status(429).json({
        error: 'Limite de 10 requisições a cada 5 minutos atingido para este IP. Aguarde antes de tentar novamente.',
      });
    },
  });

  app.use('/api', apiRateLimiter);

  httpServer.on('error', (err) => {
    console.error('[server] HTTP server error:', err.message);
  });

  httpServer.on('upgrade', (_req, socket) => {
    socket.on('error', () => {
      // Silencia erros de socket em upgrades WebSocket abortados no ambiente de preview
    });
  });

  httpServer.on('clientError', (_err, socket) => {
    if (socket.writable) {
      socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
    }
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      model: FLASH_MODEL,
      pinProtected: Boolean(process.env.APP_ACCESS_PIN),
    });
  });

  // --- UnitAssistant Generator (Protected + Validated + Cache + 429 Fallback) ---
  app.post('/api/codebridge/generate', verifyAccessPin, async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as UnitAssistantRequestBody;

    if (
      (body.subjectName !== undefined && typeof body.subjectName !== 'string') ||
      (body.topic !== undefined && typeof body.topic !== 'string') ||
      (body.modeContext !== undefined && typeof body.modeContext !== 'string')
    ) {
      res.status(400).json({ error: 'Formato de dados inválido na requisição.' });
      return;
    }

    const rawSubject = typeof body.subjectName === 'string' ? body.subjectName.trim() : '';
    const rawTopic = typeof body.topic === 'string' ? body.topic.trim() : '';
    const rawModeContext =
      typeof body.modeContext === 'string' && body.modeContext.trim()
        ? body.modeContext.trim()
        : 'Estudo Ativo e Aplicação Prática';

    if (rawSubject.length > MAX_SUBJECT_LEN) {
      res.status(400).json({
        error: `O nome da matéria não pode ultrapassar ${MAX_SUBJECT_LEN} caracteres.`,
      });
      return;
    }
    if (rawTopic.length > MAX_TOPIC_LEN) {
      res.status(400).json({
        error: `O assunto da unidade não pode ultrapassar ${MAX_TOPIC_LEN} caracteres.`,
      });
      return;
    }
    if (rawModeContext.length > MAX_MODE_CONTEXT_LEN) {
      res.status(400).json({
        error: `O contexto do modo não pode ultrapassar ${MAX_MODE_CONTEXT_LEN} caracteres.`,
      });
      return;
    }

    if (!rawSubject || !rawTopic) {
      res.status(400).json({
        error: 'Parâmetros obrigatórios ausentes: informe o nome da matéria e o assunto da unidade.',
      });
      return;
    }

    const unitNumber: 1 | 2 | 3 =
      body.unitNumber === 1 || body.unitNumber === 2 || body.unitNumber === 3 ? body.unitNumber : 1;

    const cacheKey = buildCacheKey([rawSubject, unitNumber, rawTopic, rawModeContext]);
    const cached = getFromCache(unitSupportCache, cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const ai = getGenAIClient();

      const prompt = `Matéria: ${rawSubject} | Unidade ${unitNumber} | Assunto: "${rawTopic}" | Contexto: "${rawModeContext}".
Retorne JSON conciso em PT-BR:
- isCodingTopic: true se envolve código/SQL/algoritmos; false se teoria/gestão/requisitos/modelagem.
- summary: resumo direto em 3-4 frases com 1 exemplo prático.
- studyTips: exatamente 3 dicas curtas e objetivas de prova/estudo.
- tasks: exatamente 2 tarefas práticas (requiresGit=true se código/GitHub, false se conceitual; points em 1,2,3,5; 2 acceptanceCriteria curtos cada).`;

      const response = await generateOnceWithQuotaGuard(
        () =>
          ai.models.generateContent({
            model: FLASH_MODEL,
            contents: prompt,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              systemInstruction:
                'Mentor técnico de Engenharia de Software. Seja breve, direto e retorne apenas JSON válido no schema.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  isCodingTopic: { type: Type.BOOLEAN },
                  summary: { type: Type.STRING },
                  studyTips: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  tasks: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        title: { type: Type.STRING },
                        description: { type: Type.STRING },
                        tag: {
                          type: Type.STRING,
                          enum: ['EAD Teoria', 'Prática / Git', 'Curso Livre'],
                        },
                        points: { type: Type.INTEGER },
                        requiresGit: { type: Type.BOOLEAN },
                        acceptanceCriteria: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                      },
                      required: [
                        'title',
                        'description',
                        'tag',
                        'points',
                        'requiresGit',
                        'acceptanceCriteria',
                      ],
                    },
                  },
                },
                required: ['isCodingTopic', 'summary', 'studyTips', 'tasks'],
              },
            },
          }),
        { timeoutMs: 10000, label: 'unit-assistant' }
      );

      const text = (response.text ?? '').trim();
      if (!text) {
        throw new Error('EMPTY_MODEL_RESPONSE');
      }

      const cleanJson = text.replace(/^```json\s*/, '').replace(/```\s*$/, '').trim();
      const parsed = JSON.parse(cleanJson) as GeneratedUnitAssistantPayload;

      const isCodingTopic = Boolean(parsed.isCodingTopic);
      const summary =
        typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim()
          : `Síntese conceitual de ${rawTopic} aplicada a ${rawSubject}.`;

      const rawTips = Array.isArray(parsed.studyTips)
        ? parsed.studyTips.filter((tip): tip is string => typeof tip === 'string' && tip.trim().length > 0)
        : [];
      const studyTips =
        rawTips.length >= 3
          ? rawTips.slice(0, 3)
          : [
              ...rawTips,
              `Revise a definição formal de ${rawTopic} e crie um exemplo próprio do zero.`,
              'Diferencie conceitos parecidos que costumam ser trocados em questões objetivas.',
              'Registre uma síntese curta no DevLog para validar domínio.',
            ].slice(0, 3);

      const rawTasks = Array.isArray(parsed.tasks) ? parsed.tasks : [];
      const sanitizedTasks = rawTasks.slice(0, 3).map((task, idx) => {
        const requiresGit = typeof task.requiresGit === 'boolean' ? task.requiresGit : isCodingTopic;
        const criteria = Array.isArray(task.acceptanceCriteria)
          ? task.acceptanceCriteria.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
          : [];

        return {
          title:
            typeof task.title === 'string' && task.title.trim()
              ? task.title.trim()
              : `Atividade ${idx + 1}: ${rawTopic}`,
          description:
            typeof task.description === 'string' && task.description.trim()
              ? task.description.trim()
              : `Executar estudo aplicado sobre ${rawTopic}.`,
          tag: sanitizeTag(task.tag, requiresGit),
          points: sanitizePoints(task.points),
          requiresGit,
          acceptanceCriteria:
            criteria.length > 0
              ? criteria
              : [
                  `Aplicar os fundamentos de ${rawTopic} no entregável`,
                  requiresGit
                    ? 'Versionar implementação e testes no GitHub'
                    : 'Registrar síntese no DevLog',
                ],
        };
      });

      const fallback = buildLocalUnitSupportFallback({
        subjectName: rawSubject,
        unitNumber,
        topic: rawTopic,
        modeContext: rawModeContext,
      });

      const result: UnitAssistantResponseData = {
        subjectName: rawSubject,
        unitNumber,
        topic: rawTopic,
        isCodingTopic,
        summary,
        studyTips,
        tasks: sanitizedTasks.length > 0 ? sanitizedTasks : fallback.tasks,
        source: 'gemini',
        fallback: false,
      };

      saveToCache(unitSupportCache, cacheKey, result);
      res.json(result);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[unit-assistant] Returning local-fallback (${msg})`);
      res.json(
        buildLocalUnitSupportFallback({
          subjectName: rawSubject,
          unitNumber,
          topic: rawTopic,
          modeContext: rawModeContext,
        })
      );
    }
  });

  // --- NotebookLM-style Unit Review Q&A Generator (Protected + Validated + Cache + 429 Fallback) ---
  app.post('/api/unit-review/generate', verifyAccessPin, async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as UnitReviewGenerateBody;

    if (
      (body.subjectName !== undefined && typeof body.subjectName !== 'string') ||
      (body.topic !== undefined && typeof body.topic !== 'string')
    ) {
      res.status(400).json({ error: 'Formato de dados inválido na requisição.' });
      return;
    }

    const rawSubject = typeof body.subjectName === 'string' ? body.subjectName.trim() : '';
    const rawTopic = typeof body.topic === 'string' ? body.topic.trim() : '';

    if (rawSubject.length > MAX_SUBJECT_LEN) {
      res.status(400).json({
        error: `O nome da matéria não pode ultrapassar ${MAX_SUBJECT_LEN} caracteres.`,
      });
      return;
    }
    if (rawTopic.length > MAX_TOPIC_LEN) {
      res.status(400).json({
        error: `O assunto da unidade não pode ultrapassar ${MAX_TOPIC_LEN} caracteres.`,
      });
      return;
    }

    if (!rawSubject || !rawTopic) {
      res.status(400).json({
        error: 'Parâmetros obrigatórios ausentes: informe a matéria e o assunto da unidade.',
      });
      return;
    }

    const unitNumber: 1 | 2 | 3 =
      body.unitNumber === 1 || body.unitNumber === 2 || body.unitNumber === 3 ? body.unitNumber : 1;
    const difficulty = sanitizeDifficulty(body.difficulty);
    const rawCount = Number(body.questionCount);
    const questionCount =
      rawCount === 3 || rawCount === 5 || rawCount === 8
        ? rawCount
        : Number.isFinite(rawCount) && rawCount >= 1 && rawCount <= 8
        ? Math.round(rawCount)
        : 3;

    const cacheKey = buildCacheKey([rawSubject, unitNumber, rawTopic, difficulty, questionCount]);
    const cached = getFromCache(unitReviewCache, cacheKey);
    if (cached) {
      const freshTimestamp = Date.now();
      res.json({
        ...cached,
        questions: cached.questions.map((q, idx) => ({
          ...q,
          id: `q-cached-${freshTimestamp}-${idx}`,
        })),
      });
      return;
    }

    const difficultyGuide: Record<DifficultyLevel, string> = {
      iniciante: 'Nível iniciante: definições e conceitos essenciais.',
      intermediario: 'Nível intermediário: aplicação prática e erros comuns.',
      avancado: 'Nível avançado: trade-offs, diagnóstico técnico e casos de borda.',
    };

    try {
      const ai = getGenAIClient();

      const prompt = `Matéria: ${rawSubject} | U${unitNumber}: "${rawTopic}" | ${difficultyGuide[difficulty]}
Gere EXATAMENTE ${questionCount} questões em PT-BR intercalando "multiple_choice" e "open_ended":
- multiple_choice: 4 opções curtas sem prefixo A/B, correctOptionIndex (0-3).
- open_ended: options=[], correctOptionIndex=0, peça explicação com próprias palavras.
- Todas: 2-3 expectedKeyPoints curtos e explanation didática de 2 frases estilo NotebookLM.`;

      const timeoutMs = questionCount <= 3 ? 10000 : questionCount <= 5 ? 12000 : 15000;

      const response = await generateOnceWithQuotaGuard(
        () =>
          ai.models.generateContent({
            model: FLASH_MODEL,
            contents: prompt,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              systemInstruction:
                'Tutor de Engenharia de Software estilo NotebookLM. Seja objetivo e retorne apenas JSON válido no schema.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  questions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        type: {
                          type: Type.STRING,
                          enum: ['multiple_choice', 'open_ended'],
                        },
                        question: { type: Type.STRING },
                        options: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                        correctOptionIndex: { type: Type.INTEGER },
                        expectedKeyPoints: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                        explanation: { type: Type.STRING },
                      },
                      required: [
                        'type',
                        'question',
                        'options',
                        'correctOptionIndex',
                        'expectedKeyPoints',
                        'explanation',
                      ],
                    },
                  },
                },
                required: ['questions'],
              },
            },
          }),
        { timeoutMs, label: 'unit-review-generate' }
      );

      const text = (response.text ?? '').trim();
      if (!text) {
        throw new Error('EMPTY_MODEL_RESPONSE');
      }

      const cleanJson = text.replace(/^```json\s*/, '').replace(/```\s*$/, '').trim();
      const parsed = JSON.parse(cleanJson) as GeneratedQuizPayload;
      const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];

      if (rawQuestions.length === 0) {
        throw new Error('EMPTY_QUESTIONS_ARRAY');
      }

      const timestamp = Date.now();
      const sanitizedQuestions: QuizQuestionData[] = rawQuestions
        .slice(0, questionCount)
        .map((q, idx) => {
          const isMultiple =
            q.type === 'multiple_choice' && Array.isArray(q.options) && q.options.length >= 2;
          const expectedKeyPoints = Array.isArray(q.expectedKeyPoints)
            ? q.expectedKeyPoints.filter((kp): kp is string => typeof kp === 'string' && kp.trim().length > 0)
            : [];

          const baseQuestion: QuizQuestionData = {
            id: `q-${timestamp}-${idx}`,
            type: isMultiple ? 'multiple_choice' : 'open_ended',
            question:
              typeof q.question === 'string' && q.question.trim()
                ? q.question.trim()
                : `Explique os conceitos centrais de ${rawTopic}.`,
            expectedKeyPoints:
              expectedKeyPoints.length > 0
                ? expectedKeyPoints
                : [`Definição central de ${rawTopic}`, 'Aplicação prática em Engenharia de Software'],
            explanation:
              typeof q.explanation === 'string' && q.explanation.trim()
                ? q.explanation.trim()
                : `Revisão conceitual sobre ${rawTopic}.`,
          };

          if (isMultiple) {
            const cleanOptions = (q.options || [])
              .map((opt) => (typeof opt === 'string' ? opt.trim() : ''))
              .filter(Boolean)
              .slice(0, 4);
            while (cleanOptions.length < 4) {
              cleanOptions.push(`Alternativa complementar ${cleanOptions.length + 1}`);
            }
            const rawIdx = typeof q.correctOptionIndex === 'number' ? Math.round(q.correctOptionIndex) : 0;
            const safeIdx = rawIdx >= 0 && rawIdx < cleanOptions.length ? rawIdx : 0;

            return {
              ...baseQuestion,
              options: cleanOptions,
              correctOptionIndex: safeIdx,
            };
          }

          return baseQuestion;
        });

      const result: UnitReviewResponseData = {
        questions: sanitizedQuestions,
        source: 'gemini',
        fallback: false,
      };

      saveToCache(unitReviewCache, cacheKey, result);
      res.json(result);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[unit-review-generate] Returning local-fallback (${msg})`);
      res.json(
        buildLocalQuizFallback({
          subjectName: rawSubject,
          unitNumber,
          topic: rawTopic,
          difficulty,
          questionCount,
        })
      );
    }
  });

  // --- NotebookLM-style Open-Ended Answer Grader (Protected + Validated + 429 Fallback) ---
  app.post('/api/unit-review/grade', verifyAccessPin, async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as UnitReviewGradeBody;

    if (
      (body.topic !== undefined && typeof body.topic !== 'string') ||
      (body.question !== undefined && typeof body.question !== 'string') ||
      (body.userAnswer !== undefined && typeof body.userAnswer !== 'string')
    ) {
      res.status(400).json({ error: 'Formato de dados inválido na requisição.' });
      return;
    }

    const rawTopic = typeof body.topic === 'string' ? body.topic.trim() : '';
    const rawQuestion = typeof body.question === 'string' ? body.question.trim() : '';
    const rawUserAnswer = typeof body.userAnswer === 'string' ? body.userAnswer.trim() : '';

    if (rawTopic.length > MAX_TOPIC_LEN) {
      res.status(400).json({
        error: `O assunto da unidade não pode ultrapassar ${MAX_TOPIC_LEN} caracteres.`,
      });
      return;
    }
    if (rawQuestion.length > MAX_QUESTION_LEN) {
      res.status(400).json({
        error: `O enunciado da pergunta excede ${MAX_QUESTION_LEN} caracteres.`,
      });
      return;
    }
    if (rawUserAnswer.length > MAX_USER_ANSWER_LEN) {
      res.status(400).json({
        error: `Sua resposta não pode ultrapassar ${MAX_USER_ANSWER_LEN} caracteres.`,
      });
      return;
    }

    if (!rawQuestion || !rawUserAnswer) {
      res.status(400).json({
        error: 'Escreva sua resposta antes de solicitar a avaliação da IA.',
      });
      return;
    }

    const expectedKeyPoints = Array.isArray(body.expectedKeyPoints)
      ? body.expectedKeyPoints
          .slice(0, 10)
          .filter((kp): kp is string => typeof kp === 'string' && kp.trim().length > 0)
          .map((kp) => kp.trim().slice(0, 200))
      : [];

    try {
      const ai = getGenAIClient();

      const prompt = `Assunto: "${rawTopic || 'Engenharia de Software'}"
Pergunta: "${rawQuestion}"
Pontos-chave: ${expectedKeyPoints.length > 0 ? expectedKeyPoints.join(' | ') : 'Clareza e precisão técnica'}
Resposta do aluno: "${rawUserAnswer}"
Retorne JSON curto em PT-BR: score (0-100), strengths (1-2 frases), missing (1-2 frases), idealAnswer (síntese direta de 2-3 frases).`;

      const response = await generateOnceWithQuotaGuard(
        () =>
          ai.models.generateContent({
            model: FLASH_MODEL,
            contents: prompt,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              systemInstruction:
                'Avaliador acadêmico rigoroso e didático. Retorne apenas JSON válido no schema.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  score: { type: Type.INTEGER },
                  strengths: { type: Type.STRING },
                  missing: { type: Type.STRING },
                  idealAnswer: { type: Type.STRING },
                },
                required: ['score', 'strengths', 'missing', 'idealAnswer'],
              },
            },
          }),
        { timeoutMs: 9000, label: 'unit-review-grade' }
      );

      const text = (response.text ?? '').trim();
      if (!text) {
        throw new Error('EMPTY_MODEL_RESPONSE');
      }

      const cleanJson = text.replace(/^```json\s*/, '').replace(/```\s*$/, '').trim();
      const parsed = JSON.parse(cleanJson) as GradedAnswerPayload;

      const rawScore = typeof parsed.score === 'number' ? Math.round(parsed.score) : 0;
      const score = Math.max(0, Math.min(100, rawScore));

      res.json({
        score,
        strengths:
          typeof parsed.strengths === 'string' && parsed.strengths.trim()
            ? parsed.strengths.trim()
            : 'Você apresentou uma tentativa inicial sobre o tema.',
        missing:
          typeof parsed.missing === 'string' && parsed.missing.trim()
            ? parsed.missing.trim()
            : 'Aprofunde os pontos-chave técnicos e exemplos práticos.',
        idealAnswer:
          typeof parsed.idealAnswer === 'string' && parsed.idealAnswer.trim()
            ? parsed.idealAnswer.trim()
            : expectedKeyPoints.join('; '),
        source: 'gemini' as ResponseSource,
        fallback: false,
      });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[unit-review-grade] Returning local-fallback (${msg})`);
      res.json(
        buildLocalGradeFallback({
          topic: rawTopic,
          question: rawQuestion,
          expectedKeyPoints,
          userAnswer: rawUserAnswer,
        })
      );
    }
  });

  // Tratamento seguro para payload JSON acima de 50kb ou JSON malformado
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next(err);
      return;
    }
    const errObj = err as { type?: string; status?: number };
    if (errObj?.type === 'entity.too.large' || errObj?.status === 413) {
      res.status(413).json({
        error: 'Tamanho da requisição excede o limite de 50KB.',
      });
      return;
    }
    if (err instanceof SyntaxError && errObj?.status === 400) {
      res.status(400).json({
        error: 'Corpo JSON inválido.',
      });
      return;
    }
    res.status(500).json({ error: 'Erro interno no servidor.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        ...(process.env.DISABLE_HMR === 'true' ? { hmr: false } : {}),
      },
      appType: 'spa',
    });

    if (vite.ws && typeof vite.ws.on === 'function') {
      vite.ws.on('error', (err: Error) => {
        console.warn('[vite-ws] Ignored WebSocket error:', err.message);
      });
    }

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`DevSprint server running on http://0.0.0.0:${PORT} (model: ${FLASH_MODEL})`);
  });
}

startServer();
