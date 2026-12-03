import {
  ActiveReviewSession,
  AcceptanceCriterion,
  ColumnId,
  DevLogEntry,
  DevSprintBackup,
  Flashcard,
  GitFocusSession,
  QuizQuestion,
  Subject,
  SubjectUnit,
  Task,
  TaskTag,
} from '../types';

export const MAX_BACKUP_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB
export const ACCESS_PIN_STORAGE_KEY = 'devsprint_v2_access_pin';

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function getStoredAccessPin(): string {
  if (typeof window === 'undefined') return '';
  try {
    return localStorage.getItem(ACCESS_PIN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredAccessPin(pin: string): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = pin.trim();
    if (!trimmed) {
      localStorage.removeItem(ACCESS_PIN_STORAGE_KEY);
    } else {
      localStorage.setItem(ACCESS_PIN_STORAGE_KEY, trimmed);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function isSafeHttpUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeString(value: unknown, maxLength = 500): string {
  if (typeof value !== 'string') return '';
  // Remove control chars (except \n and \t) and strip <script> blocks or javascript: URI payloads
  const cleaned = value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/javascript\s*:/gi, '')
    .trim();

  if (cleaned.length <= maxLength) return cleaned;
  return cleaned.slice(0, maxLength);
}

function hasSuspiciousKeys(node: unknown, depth = 0): boolean {
  if (depth > 10 || node === null || typeof node !== 'object') {
    return false;
  }
  if (Array.isArray(node)) {
    return node.some((item) => hasSuspiciousKeys(item, depth + 1));
  }
  const obj = node as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (DANGEROUS_KEYS.has(key)) {
      return true;
    }
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      if (hasSuspiciousKeys(obj[key], depth + 1)) {
        return true;
      }
    }
  }
  return false;
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function sanitizeUnit(raw: unknown, unitNumber: 1 | 2 | 3): SubjectUnit {
  const defaultTopics: Record<1 | 2 | 3, string> = {
    1: 'Fundamentos e Conceitos Base',
    2: 'Aplicação Prática e Estudo de Casos',
    3: 'Aprofundamento e Consolidação',
  };
  if (!isPlainObject(raw)) {
    return { unitNumber, topic: defaultTopics[unitNumber] };
  }
  const topic =
    sanitizeString(raw.topic, 200) ||
    sanitizeString(raw.title, 200) ||
    defaultTopics[unitNumber];
  const notes = sanitizeString(raw.notes ?? raw.summary, 1500);
  return {
    unitNumber,
    topic,
    ...(notes ? { notes } : {}),
  };
}

function sanitizeSubject(raw: unknown, idx: number): Subject | null {
  if (!isPlainObject(raw)) return null;
  const name = sanitizeString(raw.name, 100);
  if (!name) return null;

  const colors: Subject['color'][] = ['cyan', 'emerald', 'violet', 'amber', 'blue', 'rose'];
  const rawColor = raw.color;
  const color: Subject['color'] =
    rawColor === 'cyan' ||
    rawColor === 'emerald' ||
    rawColor === 'violet' ||
    rawColor === 'amber' ||
    rawColor === 'blue' ||
    rawColor === 'rose'
      ? rawColor
      : colors[idx % colors.length];

  const rawUnits = Array.isArray(raw.units) ? raw.units : [];
  const findUnit = (num: 1 | 2 | 3) =>
    rawUnits.find((u) => isPlainObject(u) && (u.unitNumber === num || u.number === num));

  const accentHex =
    typeof raw.accentHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.accentHex.trim())
      ? raw.accentHex.trim()
      : '#6366f1';

  return {
    id: sanitizeString(raw.id, 64) || `sub-${Date.now()}-${idx}`,
    name,
    shortCode: (sanitizeString(raw.shortCode, 8) || `M${idx + 1}`).toUpperCase().slice(0, 5),
    color,
    accentHex,
    professor: sanitizeString(raw.professor, 100) || 'Docente Responsável',
    units: [
      sanitizeUnit(findUnit(1), 1),
      sanitizeUnit(findUnit(2), 2),
      sanitizeUnit(findUnit(3), 3),
    ],
  };
}

function sanitizeTask(raw: unknown, idx: number): Task | null {
  if (!isPlainObject(raw)) return null;
  const title = sanitizeString(raw.title, 180);
  if (!title) return null;

  const rawStatus = String(raw.status || 'todo');
  const status: ColumnId =
    rawStatus === 'in_progress' || rawStatus === 'review' || rawStatus === 'done'
      ? rawStatus
      : 'todo';

  const points: 1 | 2 | 3 | 5 =
    raw.points === 1 || raw.points === 2 || raw.points === 3 || raw.points === 5
      ? raw.points
      : 3;

  const tag: TaskTag =
    raw.tag === 'teoria' ||
    raw.tag === 'curso' ||
    raw.tag === 'pratica' ||
    raw.tag === 'revisao'
      ? raw.tag
      : 'pratica';

  const rawUnit = raw.unitNumber ?? raw.unit;
  const unitNumber: 1 | 2 | 3 | undefined =
    rawUnit === 1 || rawUnit === 2 || rawUnit === 3 ? rawUnit : undefined;

  const acceptanceCriteria: AcceptanceCriterion[] = Array.isArray(raw.acceptanceCriteria)
    ? raw.acceptanceCriteria
        .slice(0, 20)
        .filter(isPlainObject)
        .map((c, cIdx) => ({
          id: sanitizeString(c.id, 64) || `ac-${idx}-${cIdx}`,
          text: sanitizeString(c.text, 240),
          done: Boolean(c.done),
        }))
        .filter((c) => c.text.length > 0)
    : [];

  const safeRepoUrl = isSafeHttpUrl(raw.gitRepoUrl) ? raw.gitRepoUrl.trim() : undefined;

  return {
    id: sanitizeString(raw.id, 64) || `task-${Date.now()}-${idx}`,
    title,
    description: sanitizeString(raw.description, 1500),
    subjectId: sanitizeString(raw.subjectId, 64) || 'geral',
    week:
      typeof raw.week === 'number' && Number.isInteger(raw.week) && raw.week >= 1 && raw.week <= 8
        ? raw.week
        : 1,
    ...(unitNumber ? { unitNumber } : {}),
    tag,
    points,
    status,
    requiresGit: typeof raw.requiresGit === 'boolean' ? raw.requiresGit : tag === 'pratica',
    ...(sanitizeString(raw.gitCommitHash, 120)
      ? { gitCommitHash: sanitizeString(raw.gitCommitHash, 120) }
      : {}),
    ...(safeRepoUrl ? { gitRepoUrl: safeRepoUrl } : {}),
    acceptanceCriteria,
    createdAt: sanitizeString(raw.createdAt, 40) || new Date().toISOString(),
    ...(sanitizeString(raw.completedAt, 40)
      ? { completedAt: sanitizeString(raw.completedAt, 40) }
      : {}),
  };
}

function sanitizeDevLog(raw: unknown, idx: number): DevLogEntry | null {
  if (!isPlainObject(raw)) return null;
  const title = sanitizeString(raw.title, 180);
  const content = sanitizeString(raw.content, 12000);
  if (!title && !content) return null;

  return {
    id: sanitizeString(raw.id, 64) || `devlog-${Date.now()}-${idx}`,
    week:
      typeof raw.week === 'number' && Number.isInteger(raw.week) && raw.week >= 1 && raw.week <= 8
        ? raw.week
        : 1,
    subjectId: sanitizeString(raw.subjectId, 64) || 'geral',
    title: title || 'Nota sem título',
    content,
    updatedAt: sanitizeString(raw.updatedAt, 40) || new Date().toISOString(),
    tags: Array.isArray(raw.tags)
      ? raw.tags
          .slice(0, 10)
          .map((t) => sanitizeString(t, 40))
          .filter(Boolean)
      : [],
  };
}

function sanitizeFlashcard(raw: unknown, idx: number): Flashcard | null {
  if (!isPlainObject(raw)) return null;
  const question = sanitizeString(raw.question, 600);
  const answer = sanitizeString(raw.answer, 2000);
  if (!question || !answer) return null;

  const unit: 1 | 2 | 3 = raw.unit === 1 || raw.unit === 2 || raw.unit === 3 ? raw.unit : 1;
  const difficulty =
    raw.difficulty === 'easy' || raw.difficulty === 'medium' || raw.difficulty === 'hard'
      ? raw.difficulty
      : undefined;

  return {
    id: sanitizeString(raw.id, 64) || `fc-${Date.now()}-${idx}`,
    subjectId: sanitizeString(raw.subjectId, 64) || 'geral',
    unit,
    question,
    answer,
    ...(sanitizeString(raw.codeSnippet, 3000)
      ? { codeSnippet: sanitizeString(raw.codeSnippet, 3000) }
      : {}),
    ...(difficulty ? { difficulty } : {}),
    ...(sanitizeString(raw.lastReviewed, 40)
      ? { lastReviewed: sanitizeString(raw.lastReviewed, 40) }
      : {}),
  };
}

function sanitizeSession(raw: unknown, idx: number): GitFocusSession | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.durationSeconds !== 'number' || !Number.isFinite(raw.durationSeconds)) {
    return null;
  }
  const durationSeconds = Math.max(1, Math.min(14400, Math.round(raw.durationSeconds)));

  return {
    id: sanitizeString(raw.id, 64) || `sess-${Date.now()}-${idx}`,
    mode: raw.mode === 'creation' ? 'creation' : 'consumption',
    durationSeconds,
    completedAt: sanitizeString(raw.completedAt, 40) || new Date().toISOString(),
    subjectId: sanitizeString(raw.subjectId, 64) || 'geral',
    ...(sanitizeString(raw.notes, 300) ? { notes: sanitizeString(raw.notes, 300) } : {}),
  };
}

function sanitizeReviewSession(raw: unknown): ActiveReviewSession | null {
  if (!isPlainObject(raw) || !Array.isArray(raw.questions)) return null;

  const questions: QuizQuestion[] = raw.questions
    .slice(0, 20)
    .filter(isPlainObject)
    .map((q, idx) => {
      const isMultiple = q.type === 'multiple_choice' && Array.isArray(q.options);
      const options = isMultiple
        ? (q.options as unknown[])
            .slice(0, 4)
            .map((o) => sanitizeString(o, 400))
            .filter(Boolean)
        : undefined;

      const aiFeedback = isPlainObject(q.aiFeedback)
        ? {
            score:
              typeof q.aiFeedback.score === 'number' && Number.isFinite(q.aiFeedback.score)
                ? Math.max(0, Math.min(100, Math.round(q.aiFeedback.score)))
                : 0,
            strengths: sanitizeString(q.aiFeedback.strengths, 1000),
            missing: sanitizeString(q.aiFeedback.missing, 1000),
            idealAnswer: sanitizeString(q.aiFeedback.idealAnswer, 1500),
          }
        : undefined;

      return {
        id: sanitizeString(q.id, 64) || `q-${idx}`,
        type: options && options.length >= 2 ? 'multiple_choice' : 'open_ended',
        question: sanitizeString(q.question, 600),
        ...(options && options.length >= 2 ? { options } : {}),
        ...(typeof q.correctOptionIndex === 'number' && Number.isInteger(q.correctOptionIndex)
          ? { correctOptionIndex: q.correctOptionIndex }
          : {}),
        expectedKeyPoints: Array.isArray(q.expectedKeyPoints)
          ? q.expectedKeyPoints
              .slice(0, 10)
              .map((kp) => sanitizeString(kp, 200))
              .filter(Boolean)
          : [],
        explanation: sanitizeString(q.explanation, 1500),
        ...(typeof q.userSelectedOption === 'number' && Number.isInteger(q.userSelectedOption)
          ? { userSelectedOption: q.userSelectedOption }
          : {}),
        ...(sanitizeString(q.userWrittenAnswer, 1500)
          ? { userWrittenAnswer: sanitizeString(q.userWrittenAnswer, 1500) }
          : {}),
        ...(aiFeedback ? { aiFeedback } : {}),
      };
    });

  return {
    id: sanitizeString(raw.id, 64) || `rev-${Date.now()}`,
    subjectId: sanitizeString(raw.subjectId, 64) || 'geral',
    unitNumber:
      raw.unitNumber === 1 || raw.unitNumber === 2 || raw.unitNumber === 3 ? raw.unitNumber : 1,
    topic: sanitizeString(raw.topic, 200),
    difficulty:
      raw.difficulty === 'iniciante' ||
      raw.difficulty === 'intermediario' ||
      raw.difficulty === 'avancado'
        ? raw.difficulty
        : 'intermediario',
    questions,
    completed: Boolean(raw.completed),
    createdAt: sanitizeString(raw.createdAt, 40) || new Date().toISOString(),
  };
}

export function validateAndSanitizeBackupFile(file: File): void {
  const lowerName = file.name.toLowerCase();
  if (!lowerName.endsWith('.json')) {
    throw new Error('Arquivo inválido. Selecione apenas arquivos com extensão .json.');
  }
  if (
    file.type &&
    file.type !== 'application/json' &&
    file.type !== 'text/json' &&
    file.type !== 'text/plain'
  ) {
    throw new Error('Tipo de arquivo não suportado. Envie um arquivo JSON válido.');
  }
  if (file.size <= 0) {
    throw new Error('O arquivo selecionado está vazio.');
  }
  if (file.size > MAX_BACKUP_SIZE_BYTES) {
    throw new Error('O arquivo de backup excede o limite máximo permitido de 2 MB.');
  }
}

export function parseAndSanitizeBackupJson(rawText: string): DevSprintBackup {
  if (rawText.length > MAX_BACKUP_SIZE_BYTES) {
    throw new Error('Conteúdo do backup excede o limite máximo de 2 MB.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Arquivo JSON malformado. Não foi possível processar.');
  }

  if (!isPlainObject(parsed)) {
    throw new Error('Estrutura de backup inválida: o arquivo deve conter um objeto JSON.');
  }

  if (hasSuspiciousKeys(parsed)) {
    throw new Error('Arquivo rejeitado por conter chaves estruturais suspeitas.');
  }

  if (!Array.isArray(parsed.subjects) || !Array.isArray(parsed.tasks)) {
    throw new Error(
      'Arquivo incompatível: "subjects" e "tasks" devem ser arrays válidos do DevSprint.'
    );
  }

  if (
    (parsed.devLogs !== undefined && !Array.isArray(parsed.devLogs)) ||
    (parsed.flashcards !== undefined && !Array.isArray(parsed.flashcards)) ||
    (parsed.sessions !== undefined && !Array.isArray(parsed.sessions))
  ) {
    throw new Error('Estrutura de backup inválida: campos de histórico devem ser listas.');
  }

  if (parsed.subjects.length > 50 || parsed.tasks.length > 1000) {
    throw new Error('Backup rejeitado: quantidade de registros excede os limites suportados.');
  }

  const currentWeek =
    typeof parsed.currentWeek === 'number' &&
    Number.isInteger(parsed.currentWeek) &&
    parsed.currentWeek >= 1 &&
    parsed.currentWeek <= 8
      ? parsed.currentWeek
      : 1;

  const activeUnit: 1 | 2 | 3 =
    parsed.activeUnit === 1 || parsed.activeUnit === 2 || parsed.activeUnit === 3
      ? parsed.activeUnit
      : 1;

  const studentName = sanitizeString(parsed.studentName, 80) || 'Estudante DevSprint';

  const subjects = parsed.subjects
    .map((s, idx) => sanitizeSubject(s, idx))
    .filter((s): s is Subject => s !== null);

  const tasks = parsed.tasks
    .map((t, idx) => sanitizeTask(t, idx))
    .filter((t): t is Task => t !== null);

  const devLogs = Array.isArray(parsed.devLogs)
    ? parsed.devLogs
        .slice(0, 1000)
        .map((d, idx) => sanitizeDevLog(d, idx))
        .filter((d): d is DevLogEntry => d !== null)
    : [];

  const flashcards = Array.isArray(parsed.flashcards)
    ? parsed.flashcards
        .slice(0, 1000)
        .map((f, idx) => sanitizeFlashcard(f, idx))
        .filter((f): f is Flashcard => f !== null)
    : [];

  const sessions = Array.isArray(parsed.sessions)
    ? parsed.sessions
        .slice(0, 2000)
        .map((s, idx) => sanitizeSession(s, idx))
        .filter((s): s is GitFocusSession => s !== null)
    : [];

  const activeReviewSession = sanitizeReviewSession(parsed.activeReviewSession);

  return {
    version: typeof parsed.version === 'number' ? parsed.version : 4,
    exportedAt: sanitizeString(parsed.exportedAt, 40) || new Date().toISOString(),
    currentWeek,
    activeUnit,
    studentName,
    subjects,
    tasks,
    sessions,
    devLogs,
    flashcards,
    activeReviewSession,
  };
}
