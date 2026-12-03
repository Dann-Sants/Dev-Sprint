export type SubjectId = string;

export type ActiveTab = 'hoje' | 'quadro' | 'grade_revisao';

export interface SubjectUnit {
  unitNumber: 1 | 2 | 3;
  topic: string;
  notes?: string;
}

export interface Subject {
  id: SubjectId;
  name: string;
  shortCode: string;
  color: 'cyan' | 'emerald' | 'violet' | 'amber' | 'blue' | 'rose';
  accentHex: string;
  professor: string;
  units: [SubjectUnit, SubjectUnit, SubjectUnit];
}

export type DayOfWeek = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export type WeekPhase = 'reading_notes' | 'code_deepening' | 'review' | 'final_exams';

export interface WeekConfig {
  weekNumber: number; // 1 to 8
  unitNumber: 1 | 2 | 3 | null; // null for weeks 7 & 8
  phase: WeekPhase;
  phaseLabel: string;
  phaseDescription: string;
  isOddWeek: boolean;
}

export type TaskTag = 'teoria' | 'curso' | 'pratica' | 'revisao';

export type ColumnId = 'todo' | 'in_progress' | 'review' | 'done';

export interface AcceptanceCriterion {
  id: string;
  text: string;
  done: boolean;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  subjectId: SubjectId;
  week: number;
  unitNumber?: 1 | 2 | 3;
  tag: TaskTag;
  points: 1 | 2 | 3 | 5;
  status: ColumnId;
  requiresGit: boolean;
  gitCommitHash?: string;
  gitRepoUrl?: string;
  acceptanceCriteria: AcceptanceCriterion[];
  createdAt: string;
  completedAt?: string;
}

export interface GitFocusSession {
  id: string;
  mode: 'consumption' | 'creation';
  durationSeconds: number;
  completedAt: string;
  subjectId: SubjectId;
  notes?: string;
}

export interface DevLogEntry {
  id: string;
  week: number;
  subjectId: SubjectId;
  title: string;
  content: string;
  updatedAt: string;
  tags: string[];
}

export interface Flashcard {
  id: string;
  subjectId: SubjectId;
  unit: 1 | 2 | 3;
  question: string;
  answer: string;
  codeSnippet?: string;
  difficulty?: 'easy' | 'medium' | 'hard';
  lastReviewed?: string;
}

export type UnitAssistantTagLabel = 'EAD Teoria' | 'Prática / Git' | 'Curso Livre';

export interface UnitAssistantSuggestedTask {
  title: string;
  description: string;
  tag: UnitAssistantTagLabel;
  points: 1 | 2 | 3 | 5;
  requiresGit: boolean;
  acceptanceCriteria: string[];
}

export interface UnitAssistantResponse {
  subjectName: string;
  unitNumber: 1 | 2 | 3;
  topic: string;
  isCodingTopic: boolean;
  summary: string;
  studyTips: string[];
  tasks: UnitAssistantSuggestedTask[];
  source?: 'gemini' | 'local-fallback';
  fallback?: boolean;
}

export type QuizDifficulty = 'iniciante' | 'intermediario' | 'avancado';

export interface QuizAiFeedback {
  score: number;
  strengths: string;
  missing: string;
  idealAnswer: string;
  source?: 'gemini' | 'local-fallback';
  fallback?: boolean;
}

export interface QuizQuestion {
  id: string;
  type: 'multiple_choice' | 'open_ended';
  question: string;
  options?: string[];
  correctOptionIndex?: number;
  expectedKeyPoints: string[];
  explanation: string;
  userSelectedOption?: number;
  userWrittenAnswer?: string;
  aiFeedback?: QuizAiFeedback;
}

export interface ActiveReviewSession {
  id: string;
  subjectId: SubjectId;
  unitNumber: 1 | 2 | 3;
  topic: string;
  difficulty: QuizDifficulty;
  questions: QuizQuestion[];
  completed: boolean;
  createdAt: string;
  source?: 'gemini' | 'local-fallback';
  fallback?: boolean;
}

export interface DevSprintState {
  currentWeek: number;
  activeUnit: 1 | 2 | 3;
  studentName: string;
  subjects: Subject[];
  tasks: Task[];
  sessions: GitFocusSession[];
  devLogs: DevLogEntry[];
  flashcards: Flashcard[];
  activeReviewSession: ActiveReviewSession | null;
}

export interface DevSprintBackup {
  version: number;
  exportedAt: string;
  currentWeek: number;
  activeUnit?: 1 | 2 | 3;
  studentName: string;
  subjects: Subject[];
  tasks: Task[];
  sessions: GitFocusSession[];
  devLogs: DevLogEntry[];
  flashcards: Flashcard[];
  activeReviewSession?: ActiveReviewSession | null;
}
