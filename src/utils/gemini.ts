import {
  TaskTag,
  UnitAssistantResponse,
  UnitAssistantTagLabel,
  QuizDifficulty,
  QuizQuestion,
  QuizAiFeedback,
} from '../types';
import { getStoredAccessPin } from './security';

export interface GenerateUnitSupportParams {
  subjectName: string;
  unitNumber: 1 | 2 | 3;
  topic: string;
  modeContext: string;
}

export interface GenerateUnitReviewParams {
  subjectName: string;
  unitNumber: 1 | 2 | 3;
  topic: string;
  difficulty: QuizDifficulty;
  questionCount: 3 | 5 | 8;
}

export interface GenerateUnitReviewResult {
  questions: QuizQuestion[];
  source: 'gemini' | 'local-fallback';
}

export interface GradeOpenEndedParams {
  topic: string;
  question: string;
  expectedKeyPoints: string[];
  userAnswer: string;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  body: unknown,
  timeoutMs = 24000
): Promise<{ ok: boolean; status: number; data: Partial<T> & { error?: string } }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const accessPin = getStoredAccessPin();
    if (accessPin) {
      headers['x-access-pin'] = accessPin;
    }

    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const rawText = await response.text();
    let parsed: Partial<T> & { error?: string } = {};
    try {
      parsed = rawText ? (JSON.parse(rawText) as Partial<T> & { error?: string }) : {};
    } catch {
      parsed = {};
    }

    return { ok: response.ok, status: response.status, data: parsed };
  } catch (error: unknown) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('Tempo limite excedido ao consultar o servidor. Tente novamente.');
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

export function mapAssistantTagToTaskTag(tag: UnitAssistantTagLabel): TaskTag {
  if (tag === 'EAD Teoria') return 'teoria';
  if (tag === 'Curso Livre') return 'curso';
  return 'pratica';
}

export async function generateUnitSupport(
  params: GenerateUnitSupportParams
): Promise<UnitAssistantResponse> {
  const { ok, status, data } = await fetchJsonWithTimeout<UnitAssistantResponse>(
    '/api/codebridge/generate',
    params,
    24000
  );

  if (!ok) {
    throw new Error(
      data.error || `Falha ao gerar apoio da unidade (${status}). Tente novamente.`
    );
  }

  const summary = typeof data.summary === 'string' ? data.summary.trim() : '';
  const studyTips = Array.isArray(data.studyTips)
    ? data.studyTips.filter((tip): tip is string => typeof tip === 'string' && tip.trim().length > 0)
    : [];
  const tasks = Array.isArray(data.tasks)
    ? data.tasks
        .filter((t) => Boolean(t) && typeof t === 'object')
        .map((t, idx) => ({
          title:
            typeof t.title === 'string' && t.title.trim()
              ? t.title.trim()
              : `Atividade ${idx + 1}: ${params.topic}`,
          description: typeof t.description === 'string' ? t.description : '',
          tag: (t.tag === 'EAD Teoria' || t.tag === 'Prática / Git' || t.tag === 'Curso Livre'
            ? t.tag
            : t.requiresGit
            ? 'Prática / Git'
            : 'EAD Teoria') as UnitAssistantTagLabel,
          points: (t.points === 1 || t.points === 2 || t.points === 3 || t.points === 5
            ? t.points
            : 3) as 1 | 2 | 3 | 5,
          requiresGit: Boolean(t.requiresGit),
          acceptanceCriteria: Array.isArray(t.acceptanceCriteria)
            ? t.acceptanceCriteria.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
            : [],
        }))
    : [];

  if (!summary && studyTips.length === 0 && tasks.length === 0) {
    throw new Error(
      data.error || 'Resposta inesperada do servidor ao gerar apoio da unidade. Tente novamente.'
    );
  }

  return {
    subjectName:
      typeof data.subjectName === 'string' && data.subjectName.trim()
        ? data.subjectName
        : params.subjectName,
    unitNumber:
      data.unitNumber === 1 || data.unitNumber === 2 || data.unitNumber === 3
        ? data.unitNumber
        : params.unitNumber,
    topic: typeof data.topic === 'string' && data.topic.trim() ? data.topic : params.topic,
    isCodingTopic: Boolean(data.isCodingTopic),
    summary: summary || `Síntese conceitual de ${params.topic}.`,
    studyTips,
    tasks,
    source: data.fallback || data.source === 'local-fallback' ? 'local-fallback' : 'gemini',
    fallback: Boolean(data.fallback || data.source === 'local-fallback'),
  };
}

export async function generateUnitReviewQuiz(
  params: GenerateUnitReviewParams
): Promise<GenerateUnitReviewResult> {
  const { ok, status, data } = await fetchJsonWithTimeout<{
    questions?: QuizQuestion[];
    source?: 'gemini' | 'local-fallback';
    fallback?: boolean;
  }>('/api/unit-review/generate', params, 26000);

  if (!ok || !Array.isArray(data.questions)) {
    throw new Error(
      data.error || `Falha ao gerar sessão de revisão (${status}). Tente novamente.`
    );
  }

  const timestamp = Date.now();
  const normalizedQuestions: QuizQuestion[] = data.questions
    .filter((q): q is QuizQuestion => Boolean(q) && typeof q === 'object')
    .map((q, idx) => {
      const isMultiple = q.type === 'multiple_choice' && Array.isArray(q.options);
      const cleanOptions = isMultiple
        ? (q.options || [])
            .map((opt) => (typeof opt === 'string' ? opt.trim() : ''))
            .filter(Boolean)
            .slice(0, 4)
        : undefined;

      const safeOptions =
        isMultiple && cleanOptions
          ? cleanOptions.length >= 2
            ? cleanOptions
            : ['Alternativa correta', 'Alternativa incorreta']
          : undefined;

      const rawCorrectIdx =
        typeof q.correctOptionIndex === 'number' ? Math.round(q.correctOptionIndex) : 0;
      const safeCorrectIdx =
        safeOptions && rawCorrectIdx >= 0 && rawCorrectIdx < safeOptions.length
          ? rawCorrectIdx
          : 0;

      const expectedKeyPoints = Array.isArray(q.expectedKeyPoints)
        ? q.expectedKeyPoints.filter((kp): kp is string => typeof kp === 'string' && kp.trim().length > 0)
        : [];

      return {
        id: typeof q.id === 'string' && q.id.trim() ? q.id : `q-${timestamp}-${idx}`,
        type: safeOptions ? 'multiple_choice' : 'open_ended',
        question:
          typeof q.question === 'string' && q.question.trim()
            ? q.question.trim()
            : `Explique os conceitos centrais de ${params.topic}.`,
        ...(safeOptions
          ? { options: safeOptions, correctOptionIndex: safeCorrectIdx }
          : {}),
        expectedKeyPoints:
          expectedKeyPoints.length > 0
            ? expectedKeyPoints
            : [`Conceito central de ${params.topic}`],
        explanation:
          typeof q.explanation === 'string' && q.explanation.trim()
            ? q.explanation.trim()
            : `Revisão didática sobre ${params.topic}.`,
      };
    });

  if (normalizedQuestions.length === 0) {
    throw new Error('Nenhuma questão válida foi retornada. Tente novamente.');
  }

  return {
    questions: normalizedQuestions,
    source: data.fallback || data.source === 'local-fallback' ? 'local-fallback' : 'gemini',
  };
}

export async function gradeOpenEndedAnswer(
  params: GradeOpenEndedParams
): Promise<QuizAiFeedback> {
  const { ok, status, data } = await fetchJsonWithTimeout<QuizAiFeedback>(
    '/api/unit-review/grade',
    params,
    20000
  );

  if (!ok || typeof data.score !== 'number') {
    throw new Error(
      data.error || `Falha ao avaliar sua resposta (${status}). Tente novamente.`
    );
  }

  const normalizedScore = Math.max(0, Math.min(100, Math.round(data.score)));

  return {
    score: normalizedScore,
    strengths:
      typeof data.strengths === 'string' && data.strengths.trim()
        ? data.strengths.trim()
        : 'Você apresentou uma explicação inicial sobre o conceito.',
    missing:
      typeof data.missing === 'string' && data.missing.trim()
        ? data.missing.trim()
        : 'Detalhe melhor os termos técnicos e um exemplo de aplicação.',
    idealAnswer:
      typeof data.idealAnswer === 'string' && data.idealAnswer.trim()
        ? data.idealAnswer.trim()
        : params.expectedKeyPoints.join('; '),
    source: data.fallback || data.source === 'local-fallback' ? 'local-fallback' : 'gemini',
    fallback: Boolean(data.fallback || data.source === 'local-fallback'),
  };
}
