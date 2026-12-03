import React, { useState, useEffect } from 'react';
import {
  ActiveTab,
  Subject,
  SubjectUnit,
  Task,
  DayOfWeek,
  GitFocusSession,
  DevLogEntry,
  Flashcard,
  ColumnId,
  AcceptanceCriterion,
  DevSprintBackup,
  UnitAssistantResponse,
  ActiveReviewSession,
} from './types';
import {
  INITIAL_SUBJECTS,
  INITIAL_TASKS,
  INITIAL_DEVLOGS,
  INITIAL_FLASHCARDS,
  DEFAULT_SESSIONS,
  INITIAL_STATE,
} from './data/mockData';
import { Navbar } from './components/Navbar';
import { HojeView } from './components/HojeView';
import { QuadroView } from './components/QuadroView';
import { GradeRevisaoView } from './components/GradeRevisaoView';
import { DefinitionOfDoneModal } from './components/DefinitionOfDoneModal';
import { NewTaskModal } from './components/NewTaskModal';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import {
  getStoredAccessPin,
  setStoredAccessPin,
  validateAndSanitizeBackupFile,
  parseAndSanitizeBackupJson,
} from './utils/security';

const STORAGE_PREFIX = 'devsprint_v2_';

function getStored<T>(key: string, defaultValue: T): T {
  if (typeof window === 'undefined') return defaultValue;
  try {
    const item = localStorage.getItem(STORAGE_PREFIX + key);
    return item ? (JSON.parse(item) as T) : defaultValue;
  } catch {
    return defaultValue;
  }
}

function setStored<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function createDefaultUnit(unitNumber: 1 | 2 | 3): SubjectUnit {
  const defaultTopics: Record<1 | 2 | 3, string> = {
    1: 'Fundamentos e Conceitos Base',
    2: 'Aplicação Prática e Estudo de Casos',
    3: 'Aprofundamento e Consolidação',
  };
  return {
    unitNumber,
    topic: defaultTopics[unitNumber],
  };
}

function normalizeUnitNumber(value: unknown, fallback: 1 | 2 | 3 = 1): 1 | 2 | 3 {
  return value === 1 || value === 2 || value === 3 ? value : fallback;
}

function normalizeSubjects(rawSubjects: unknown[]): Subject[] {
  const colors: Subject['color'][] = ['cyan', 'emerald', 'violet', 'amber', 'blue', 'rose'];

  return rawSubjects
    .filter((s): s is Record<string, unknown> => Boolean(s) && typeof s === 'object')
    .map((s, idx) => {
      const rawUnits = Array.isArray(s.units) ? s.units : [];
      const fallbackSub = INITIAL_SUBJECTS.find((init) => init.id === s.id);

      const getNormalizedUnit = (num: 1 | 2 | 3): SubjectUnit => {
        const found = rawUnits.find((u): u is Record<string, unknown> => {
          if (!u || typeof u !== 'object') return false;
          const uObj = u as Record<string, unknown>;
          return uObj.unitNumber === num || uObj.number === num;
        });

        if (found) {
          const legacyKeyTopics = Array.isArray(found.keyTopics)
            ? found.keyTopics.filter((k): k is string => typeof k === 'string').join(', ')
            : '';
          const topic =
            typeof found.topic === 'string' && found.topic.trim()
              ? found.topic.trim()
              : typeof found.title === 'string' && found.title.trim()
              ? found.title.trim()
              : legacyKeyTopics || fallbackSub?.units[num - 1].topic || createDefaultUnit(num).topic;

          const notes =
            typeof found.notes === 'string' && found.notes.trim()
              ? found.notes.trim()
              : typeof found.summary === 'string' && found.summary.trim()
              ? found.summary.trim()
              : undefined;

          return {
            unitNumber: num,
            topic,
            ...(notes ? { notes } : {}),
          };
        }

        return fallbackSub?.units[num - 1] || createDefaultUnit(num);
      };

      const rawColor = s.color;
      const color: Subject['color'] =
        rawColor === 'cyan' ||
        rawColor === 'emerald' ||
        rawColor === 'violet' ||
        rawColor === 'amber' ||
        rawColor === 'blue' ||
        rawColor === 'rose'
          ? rawColor
          : colors[idx % colors.length];

      return {
        id: typeof s.id === 'string' && s.id.trim() ? s.id : `sub-${Date.now()}-${idx}`,
        name: typeof s.name === 'string' && s.name.trim() ? s.name : `Matéria ${idx + 1}`,
        shortCode:
          typeof s.shortCode === 'string' && s.shortCode.trim()
            ? s.shortCode.trim().toUpperCase().slice(0, 5)
            : `M${idx + 1}`,
        color,
        accentHex: typeof s.accentHex === 'string' ? s.accentHex : '#6366f1',
        professor:
          typeof s.professor === 'string' && s.professor.trim()
            ? s.professor
            : 'Docente Responsável',
        units: [getNormalizedUnit(1), getNormalizedUnit(2), getNormalizedUnit(3)],
      };
    });
}

function normalizeTasks(rawTasks: unknown[]): Task[] {
  return rawTasks
    .filter((t): t is Record<string, unknown> => Boolean(t) && typeof t === 'object')
    .map((t) => {
      const rawStatus = String(t.status || 'todo');
      const normalizedStatus: ColumnId =
        rawStatus === 'in_progress' || rawStatus === 'review' || rawStatus === 'done'
          ? rawStatus
          : 'todo';
      const pts = t.points === 1 || t.points === 2 || t.points === 3 || t.points === 5 ? t.points : 3;
      const tag =
        t.tag === 'teoria' ||
        t.tag === 'curso' ||
        t.tag === 'pratica' ||
        t.tag === 'revisao'
          ? t.tag
          : 'pratica';

      const rawUnit = t.unitNumber ?? t.unit;
      const unitNumber: 1 | 2 | 3 | undefined =
        rawUnit === 1 || rawUnit === 2 || rawUnit === 3 ? rawUnit : undefined;

      const requiresGit =
        typeof t.requiresGit === 'boolean' ? t.requiresGit : tag === 'pratica';

      return {
        id: typeof t.id === 'string' ? t.id : `task-${Date.now()}-${Math.random()}`,
        title: typeof t.title === 'string' ? t.title : 'Tarefa sem título',
        description: typeof t.description === 'string' ? t.description : '',
        subjectId: typeof t.subjectId === 'string' ? t.subjectId : 'geral',
        week: typeof t.week === 'number' && t.week >= 1 && t.week <= 8 ? t.week : 1,
        unitNumber,
        tag,
        points: pts,
        status: normalizedStatus,
        requiresGit,
        gitCommitHash: typeof t.gitCommitHash === 'string' ? t.gitCommitHash : undefined,
        gitRepoUrl: typeof t.gitRepoUrl === 'string' ? t.gitRepoUrl : undefined,
        acceptanceCriteria: Array.isArray(t.acceptanceCriteria)
          ? (t.acceptanceCriteria as AcceptanceCriterion[])
          : [],
        createdAt: typeof t.createdAt === 'string' ? t.createdAt : new Date().toISOString(),
        completedAt: typeof t.completedAt === 'string' ? t.completedAt : undefined,
      };
    });
}

function normalizeAssistantResult(result: UnitAssistantResponse): UnitAssistantResponse {
  return {
    subjectName: typeof result.subjectName === 'string' ? result.subjectName : '',
    unitNumber: normalizeUnitNumber(result.unitNumber, 1),
    topic: typeof result.topic === 'string' ? result.topic : '',
    isCodingTopic: Boolean(result.isCodingTopic),
    summary: typeof result.summary === 'string' ? result.summary : '',
    studyTips: Array.isArray(result.studyTips)
      ? result.studyTips.filter((t): t is string => typeof t === 'string')
      : [],
    tasks: Array.isArray(result.tasks)
      ? result.tasks
          .filter((t) => Boolean(t) && typeof t === 'object')
          .map((t) => ({
            ...t,
            acceptanceCriteria: Array.isArray(t.acceptanceCriteria) ? t.acceptanceCriteria : [],
          }))
      : [],
    ...(result.source === 'local-fallback' || result.source === 'gemini'
      ? { source: result.source }
      : {}),
  };
}

function normalizeReviewSession(raw: unknown): ActiveReviewSession | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  if (!Array.isArray(s.questions)) return null;

  return {
    id: typeof s.id === 'string' ? s.id : `rev-${Date.now()}`,
    subjectId: typeof s.subjectId === 'string' ? s.subjectId : 'geral',
    unitNumber: normalizeUnitNumber(s.unitNumber, 1),
    topic: typeof s.topic === 'string' ? s.topic : '',
    difficulty:
      s.difficulty === 'iniciante' || s.difficulty === 'intermediario' || s.difficulty === 'avancado'
        ? s.difficulty
        : 'intermediario',
    questions: s.questions
      .filter((q): q is Record<string, unknown> => Boolean(q) && typeof q === 'object')
      .map((q, idx) => ({
        id: typeof q.id === 'string' ? q.id : `q-${idx}`,
        type: q.type === 'multiple_choice' ? 'multiple_choice' : 'open_ended',
        question: typeof q.question === 'string' ? q.question : '',
        options: Array.isArray(q.options)
          ? q.options.filter((o): o is string => typeof o === 'string')
          : undefined,
        correctOptionIndex:
          typeof q.correctOptionIndex === 'number' ? q.correctOptionIndex : undefined,
        expectedKeyPoints: Array.isArray(q.expectedKeyPoints)
          ? q.expectedKeyPoints.filter((k): k is string => typeof k === 'string')
          : [],
        explanation: typeof q.explanation === 'string' ? q.explanation : '',
        userSelectedOption:
          typeof q.userSelectedOption === 'number' ? q.userSelectedOption : undefined,
        userWrittenAnswer:
          typeof q.userWrittenAnswer === 'string' ? q.userWrittenAnswer : undefined,
        aiFeedback:
          q.aiFeedback && typeof q.aiFeedback === 'object'
            ? (q.aiFeedback as ActiveReviewSession['questions'][number]['aiFeedback'])
            : undefined,
      })),
    completed: Boolean(s.completed),
    createdAt: typeof s.createdAt === 'string' ? s.createdAt : new Date().toISOString(),
    ...(s.source === 'local-fallback' || s.source === 'gemini' ? { source: s.source } : {}),
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('hoje');
  const [currentWeek, setCurrentWeek] = useState<number>(() =>
    getStored('current_week', INITIAL_STATE.currentWeek)
  );
  const [activeUnit, setActiveUnit] = useState<1 | 2 | 3>(() =>
    normalizeUnitNumber(getStored<unknown>('active_unit', INITIAL_STATE.activeUnit))
  );
  const [currentDay, setCurrentDay] = useState<DayOfWeek>('mon');

  const [subjects, setSubjects] = useState<Subject[]>(() =>
    normalizeSubjects(getStored<unknown[]>('subjects', INITIAL_SUBJECTS))
  );
  const [tasks, setTasks] = useState<Task[]>(() =>
    normalizeTasks(getStored<unknown[]>('tasks', INITIAL_TASKS))
  );
  const [sessions, setSessions] = useState<GitFocusSession[]>(() =>
    getStored('sessions', DEFAULT_SESSIONS)
  );
  const [devLogs, setDevLogs] = useState<DevLogEntry[]>(() =>
    getStored('devlogs', INITIAL_DEVLOGS)
  );
  const [flashcards, setFlashcards] = useState<Flashcard[]>(() =>
    getStored('flashcards', INITIAL_FLASHCARDS)
  );
  const [studentName, setStudentName] = useState<string>(() =>
    getStored('student_name', INITIAL_STATE.studentName)
  );
  const [activeReviewSession, setActiveReviewSession] = useState<ActiveReviewSession | null>(() =>
    normalizeReviewSession(getStored<unknown>('review_session', INITIAL_STATE.activeReviewSession))
  );
  const [accessPin, setAccessPin] = useState<string>(() => getStoredAccessPin());

  // UnitAssistant cache keyed by `${subject.id}-u${unitNumber}-${unit.topic}`
  const [assistantCache, setAssistantCache] = useState<Record<string, UnitAssistantResponse>>({});

  // Modals & notifications
  const [isNewTaskOpen, setIsNewTaskOpen] = useState(false);
  const [taskToValidateDoD, setTaskToValidateDoD] = useState<Task | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4000);
  };

  // Persist to localStorage
  useEffect(() => {
    setStored('current_week', currentWeek);
  }, [currentWeek]);

  useEffect(() => {
    setStored('active_unit', activeUnit);
  }, [activeUnit]);

  useEffect(() => {
    setStored('subjects', subjects);
  }, [subjects]);

  useEffect(() => {
    setStored('tasks', tasks);
  }, [tasks]);

  useEffect(() => {
    setStored('sessions', sessions);
  }, [sessions]);

  useEffect(() => {
    setStored('devlogs', devLogs);
  }, [devLogs]);

  useEffect(() => {
    setStored('flashcards', flashcards);
  }, [flashcards]);

  useEffect(() => {
    setStored('student_name', studentName);
  }, [studentName]);

  useEffect(() => {
    setStored('review_session', activeReviewSession);
  }, [activeReviewSession]);

  // Initialize day of week from system clock
  useEffect(() => {
    const days: DayOfWeek[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const todayCode = days[new Date().getDay()];
    if (todayCode) {
      setCurrentDay(todayCode);
    }
  }, []);

  // --- UnitAssistant Cache Handlers ---
  const handleSaveAssistantResult = (cacheKey: string, result: UnitAssistantResponse) => {
    setAssistantCache((prev) => ({
      ...prev,
      [cacheKey]: normalizeAssistantResult(result),
    }));
  };

  const handleClearUnitAssistantCache = (subjectId: string, unitNumber: 1 | 2 | 3) => {
    const prefix = `${subjectId}-u${unitNumber}-`;
    setAssistantCache((prev) => {
      const next: Record<string, UnitAssistantResponse> = {};
      for (const [key, val] of Object.entries(prev)) {
        if (!key.startsWith(prefix)) {
          next[key] = val;
        }
      }
      return next;
    });
  };

  const handleUpdateUnitTopic = (
    subjectId: string,
    unitNumber: 1 | 2 | 3,
    newTopic: string
  ) => {
    setSubjects((prev) =>
      prev.map((sub) => {
        if (sub.id !== subjectId) return sub;
        const updatedUnits = sub.units.map((u) =>
          u.unitNumber === unitNumber ? { ...u, topic: newTopic } : u
        ) as [SubjectUnit, SubjectUnit, SubjectUnit];
        return {
          ...sub,
          units: updatedUnits,
        };
      })
    );
    handleClearUnitAssistantCache(subjectId, unitNumber);
  };

  // --- NotebookLM Review Completion -> Automatic Done Task in Kanban ---
  const handleCompleteReviewSession = (
    completedSession: ActiveReviewSession,
    averageScore: number
  ) => {
    setActiveReviewSession(completedSession);

    const reviewTaskId = `task-review-${completedSession.id}`;
    const shortTopic =
      completedSession.topic.length > 48
        ? `${completedSession.topic.slice(0, 48).trim()}...`
        : completedSession.topic;
    const taskTitle = `Revisão U${completedSession.unitNumber}: ${shortTopic} (${averageScore}%)`;
    const points: 1 | 2 | 3 | 5 =
      completedSession.questions.length >= 8
        ? 5
        : completedSession.questions.length >= 5
        ? 3
        : 2;

    const difficultyLabel =
      completedSession.difficulty === 'iniciante'
        ? 'Iniciante'
        : completedSession.difficulty === 'intermediario'
        ? 'Intermediário'
        : 'Avançado';

    const criteria: AcceptanceCriterion[] = completedSession.questions.map((q, idx) => ({
      id: `ac-rev-${completedSession.id}-${idx}`,
      text: `${q.type === 'multiple_choice' ? 'Objetiva' : 'Dissertativa'}: ${q.question.slice(0, 90)}`,
      done: true,
    }));

    const reviewTask: Task = {
      id: reviewTaskId,
      title: taskTitle,
      description: `Sessão de Perguntas & Respostas (${completedSession.questions.length} questões · Nível ${difficultyLabel}) finalizada com ${averageScore}% de aproveitamento.`,
      subjectId: completedSession.subjectId,
      week: currentWeek,
      unitNumber: completedSession.unitNumber,
      tag: 'revisao',
      points,
      status: 'done',
      requiresGit: false,
      acceptanceCriteria: criteria,
      createdAt: completedSession.createdAt,
      completedAt: new Date().toISOString(),
    };

    setTasks((prev) => {
      const exists = prev.some((t) => t.id === reviewTaskId);
      if (exists) {
        return prev.map((t) => (t.id === reviewTaskId ? reviewTask : t));
      }
      return [reviewTask, ...prev];
    });

    showToast(
      'success',
      `Revisão U${completedSession.unitNumber} concluída (${averageScore}%) e salva no Quadro.`
    );
  };

  // --- Backup JSON Export & Restore ---
  const handleExportBackup = () => {
    const payload: DevSprintBackup = {
      version: 4,
      exportedAt: new Date().toISOString(),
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

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `devsprint-backup-${dateStamp}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showToast('success', 'Backup .json exportado com sucesso.');
  };

  const handleSaveAccessPin = (pin: string) => {
    setStoredAccessPin(pin);
    setAccessPin(pin);
    showToast(
      'success',
      pin ? 'PIN de acesso salvo localmente para chamadas de IA.' : 'PIN de acesso removido.'
    );
  };

  const handleImportBackup = (file: File) => {
    try {
      validateAndSanitizeBackupFile(file);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Arquivo de backup inválido ou acima de 2 MB.';
      showToast('error', msg);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const sanitized = parseAndSanitizeBackupJson(String(reader.result || ''));

        setCurrentWeek(sanitized.currentWeek);
        setActiveUnit(normalizeUnitNumber(sanitized.activeUnit, 1));
        setStudentName(sanitized.studentName);
        setSubjects(normalizeSubjects(sanitized.subjects));
        setTasks(normalizeTasks(sanitized.tasks));
        setSessions(sanitized.sessions);
        setDevLogs(sanitized.devLogs);
        setFlashcards(sanitized.flashcards);
        setActiveReviewSession(normalizeReviewSession(sanitized.activeReviewSession));
        setAssistantCache({});

        showToast('success', 'Backup validado, sanitizado e restaurado com sucesso.');
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : 'Não foi possível validar o arquivo de backup.';
        showToast('error', msg);
      }
    };
    reader.onerror = () => {
      showToast('error', 'Erro ao abrir o arquivo selecionado.');
    };
    reader.readAsText(file);
  };

  // --- Task Handlers ---
  const handleMoveTask = (taskId: string, targetColumn: ColumnId) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              status: targetColumn,
              completedAt: targetColumn === 'done' ? new Date().toISOString() : t.completedAt,
            }
          : t
      )
    );
  };

  const handleConfirmDoneValidation = (
    taskId: string,
    commitHash: string | undefined,
    repoUrl: string | undefined,
    updatedCriteria: AcceptanceCriterion[]
  ) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              status: 'done',
              gitCommitHash: commitHash || t.gitCommitHash,
              gitRepoUrl: repoUrl || t.gitRepoUrl,
              acceptanceCriteria: updatedCriteria,
              completedAt: new Date().toISOString(),
            }
          : t
      )
    );
  };

  const handleToggleCriterion = (taskId: string, criterionId: string) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              acceptanceCriteria: t.acceptanceCriteria.map((c) =>
                c.id === criterionId ? { ...c, done: !c.done } : c
              ),
            }
          : t
      )
    );
  };

  const handleAddTask = (newTask: Omit<Task, 'id' | 'createdAt'>) => {
    const created: Task = {
      ...newTask,
      id: `task-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      createdAt: new Date().toISOString(),
    };
    setTasks((prev) => [created, ...prev]);
  };

  const handleDeleteTask = (taskId: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
  };

  // --- Session, DevLog, Subject, Flashcard Handlers ---
  const handleLogSession = (newSession: GitFocusSession) => {
    setSessions((prev) => [...prev, newSession]);
  };

  const handleSaveDevLog = (entry: DevLogEntry) => {
    setDevLogs((prev) => {
      const exists = prev.some((e) => e.id === entry.id);
      if (exists) {
        return prev.map((e) => (e.id === entry.id ? entry : e));
      }
      return [entry, ...prev];
    });
  };

  const handleDeleteDevLog = (id: string) => {
    setDevLogs((prev) => prev.filter((e) => e.id !== id));
  };

  const handleDeleteSubject = (subjectId: string, cascadeDelete: boolean) => {
    setSubjects((prev) => prev.filter((s) => s.id !== subjectId));
    setAssistantCache((prev) => {
      const next: Record<string, UnitAssistantResponse> = {};
      for (const [key, val] of Object.entries(prev)) {
        if (!key.startsWith(`${subjectId}-`)) {
          next[key] = val;
        }
      }
      return next;
    });
    if (activeReviewSession?.subjectId === subjectId) {
      setActiveReviewSession(null);
    }
    if (cascadeDelete) {
      setTasks((prev) => prev.filter((t) => t.subjectId !== subjectId));
      setDevLogs((prev) => prev.filter((d) => d.subjectId !== subjectId));
      setFlashcards((prev) => prev.filter((f) => f.subjectId !== subjectId));
      setSessions((prev) => prev.filter((s) => s.subjectId !== subjectId));
    }
  };

  const handleResetDefaultSubjects = () => {
    setSubjects(INITIAL_SUBJECTS);
    setAssistantCache({});
    showToast('success', 'Matérias padrão restauradas.');
  };

  const handleAddFlashcard = (card: Flashcard) => {
    setFlashcards((prev) => [card, ...prev]);
  };

  const handleUpdateFlashcard = (card: Flashcard) => {
    setFlashcards((prev) => prev.map((c) => (c.id === card.id ? card : c)));
  };

  const handleDeleteFlashcard = (id: string) => {
    setFlashcards((prev) => prev.filter((c) => c.id !== id));
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex flex-col font-sans">
      <Navbar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
        accessPin={accessPin}
        onSaveAccessPin={handleSaveAccessPin}
      />

      {/* Toast Feedback */}
      {toast && (
        <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-4">
          <div
            className={`px-4 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-3 ${
              toast.type === 'success'
                ? 'bg-[#121215] border-indigo-500/50 text-zinc-200'
                : 'bg-red-950/40 border-red-900/70 text-red-300'
            }`}
          >
            <div className="flex items-center gap-2">
              {toast.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-indigo-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              )}
              <span>{toast.message}</span>
            </div>
            <button
              onClick={() => setToast(null)}
              className="text-zinc-400 hover:text-zinc-100 cursor-pointer"
              aria-label="Fechar aviso"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6">
        {activeTab === 'hoje' && (
          <HojeView
            currentWeek={currentWeek}
            onWeekChange={setCurrentWeek}
            activeUnit={activeUnit}
            onActiveUnitChange={setActiveUnit}
            currentDay={currentDay}
            onDayChange={setCurrentDay}
            subjects={subjects}
            tasks={tasks}
            sessions={sessions}
            devLogs={devLogs}
            studentName={studentName}
            assistantCache={assistantCache}
            onSaveAssistantResult={handleSaveAssistantResult}
            activeReviewSession={activeReviewSession}
            onUpdateReviewSession={setActiveReviewSession}
            onCompleteReviewSession={handleCompleteReviewSession}
            onLogSession={handleLogSession}
            onSaveDevLog={handleSaveDevLog}
            onDeleteDevLog={handleDeleteDevLog}
            onNavigate={setActiveTab}
            onRequestDoneValidation={setTaskToValidateDoD}
            onAddTask={handleAddTask}
            onMoveTask={handleMoveTask}
          />
        )}

        {activeTab === 'quadro' && (
          <QuadroView
            tasks={tasks}
            subjects={subjects}
            currentWeek={currentWeek}
            activeUnit={activeUnit}
            onActiveUnitChange={setActiveUnit}
            assistantCache={assistantCache}
            onSaveAssistantResult={handleSaveAssistantResult}
            onMoveTask={handleMoveTask}
            onDeleteTask={handleDeleteTask}
            onRequestDoneValidation={setTaskToValidateDoD}
            onOpenNewTask={() => setIsNewTaskOpen(true)}
            onToggleCriterion={handleToggleCriterion}
            onAddTask={handleAddTask}
          />
        )}

        {activeTab === 'grade_revisao' && (
          <GradeRevisaoView
            subjects={subjects}
            tasks={tasks}
            flashcards={flashcards}
            studentName={studentName}
            activeUnit={activeUnit}
            onActiveUnitChange={setActiveUnit}
            onUpdateStudentName={setStudentName}
            onUpdateSubjects={setSubjects}
            onUpdateUnitTopic={handleUpdateUnitTopic}
            onDeleteSubject={handleDeleteSubject}
            onResetDefaultSubjects={handleResetDefaultSubjects}
            onAddFlashcard={handleAddFlashcard}
            onUpdateFlashcard={handleUpdateFlashcard}
            onDeleteFlashcard={handleDeleteFlashcard}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-zinc-800/80 py-5 px-4 text-xs text-zinc-500">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>DevSprint · Estudos & Portfólio de Engenharia de Software</span>
          <span className="font-mono text-zinc-500">Ciclo 8 Semanas · 40/60 GitFocus</span>
        </div>
      </footer>

      {/* Modals */}
      <DefinitionOfDoneModal
        task={taskToValidateDoD}
        isOpen={Boolean(taskToValidateDoD)}
        onClose={() => setTaskToValidateDoD(null)}
        onConfirmDone={handleConfirmDoneValidation}
      />

      <NewTaskModal
        isOpen={isNewTaskOpen}
        onClose={() => setIsNewTaskOpen(false)}
        subjects={subjects}
        currentWeek={currentWeek}
        activeUnit={activeUnit}
        onAddTask={handleAddTask}
      />
    </div>
  );
}
