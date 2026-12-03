import React, { useState, useEffect, useRef } from 'react';
import {
  Subject,
  Task,
  DayOfWeek,
  WeekConfig,
  GitFocusSession,
  DevLogEntry,
  SubjectId,
  ActiveTab,
  ColumnId,
  UnitAssistantResponse,
  UnitAssistantSuggestedTask,
  ActiveReviewSession,
} from '../types';
import { DAYS_MAPPING, WEEKS_SCHEDULE } from '../data/mockData';
import { generateUnitSupport, mapAssistantTagToTaskTag } from '../utils/gemini';
import { UnitReviewPanel } from './UnitReviewPanel';
import {
  BookOpen,
  Code2,
  Sparkles,
  Award,
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  AlertTriangle,
  AlertCircle,
  Check,
  Copy,
  Plus,
  Trash2,
  ArrowRight,
  GitCommit,
  FileText,
  Lightbulb,
  ListChecks,
  RefreshCw,
  MessageSquareText,
} from 'lucide-react';
import { sound } from '../utils/sound';

interface HojeViewProps {
  currentWeek: number;
  onWeekChange: (week: number) => void;
  activeUnit: 1 | 2 | 3;
  onActiveUnitChange: (unit: 1 | 2 | 3) => void;
  currentDay: DayOfWeek;
  onDayChange: (day: DayOfWeek) => void;
  subjects: Subject[];
  tasks: Task[];
  sessions: GitFocusSession[];
  devLogs: DevLogEntry[];
  studentName: string;
  assistantCache: Record<string, UnitAssistantResponse>;
  onSaveAssistantResult: (cacheKey: string, result: UnitAssistantResponse) => void;
  activeReviewSession: ActiveReviewSession | null;
  onUpdateReviewSession: (session: ActiveReviewSession | null) => void;
  onCompleteReviewSession: (completedSession: ActiveReviewSession, averageScore: number) => void;
  onLogSession: (session: GitFocusSession) => void;
  onSaveDevLog: (entry: DevLogEntry) => void;
  onDeleteDevLog: (id: string) => void;
  onNavigate: (tab: ActiveTab) => void;
  onRequestDoneValidation: (task: Task) => void;
  onAddTask: (newTask: Omit<Task, 'id' | 'createdAt'>) => void;
  onMoveTask: (taskId: string, targetColumn: ColumnId) => void;
}

export const HojeView: React.FC<HojeViewProps> = ({
  currentWeek,
  onWeekChange,
  activeUnit,
  onActiveUnitChange,
  currentDay,
  onDayChange,
  subjects,
  tasks,
  sessions,
  devLogs,
  studentName,
  assistantCache,
  onSaveAssistantResult,
  activeReviewSession,
  onUpdateReviewSession,
  onCompleteReviewSession,
  onLogSession,
  onSaveDevLog,
  onDeleteDevLog,
  onNavigate,
  onRequestDoneValidation,
  onAddTask,
  onMoveTask,
}) => {
  const weekConfig: WeekConfig =
    WEEKS_SCHEDULE.find((w) => w.weekNumber === currentWeek) || WEEKS_SCHEDULE[0];

  const isEvenReviewWeek = currentWeek === 2 || currentWeek === 4 || currentWeek === 6;
  const [manualReviewOpen, setManualReviewOpen] = useState(false);

  const getSubjectForDay = (day: DayOfWeek): Subject | null => {
    if (day === 'sun' || subjects.length === 0) return null;
    const mapping = DAYS_MAPPING[day];
    let sub = mapping.subjectId ? subjects.find((s) => s.id === mapping.subjectId) : null;
    if (!sub && mapping.subjectIndex !== null && subjects[mapping.subjectIndex]) {
      sub = subjects[mapping.subjectIndex];
    }
    return sub || null;
  };

  const activeSubject = getSubjectForDay(currentDay);

  const selectedUnit = activeSubject
    ? activeSubject.units.find((u) => u.unitNumber === activeUnit) || activeSubject.units[0]
    : null;

  const showUnitReviewPanel =
    Boolean(activeSubject && selectedUnit && currentDay !== 'sun') &&
    (isEvenReviewWeek || manualReviewOpen);

  // --- UnitAssistant State (keyed strictly by `${subject.id}-u${unitNumber}-${unit.topic}`) ---
  const [assistantLoading, setAssistantLoading] = useState(false);
  const [assistantError, setAssistantError] = useState<string | null>(null);
  const [copiedToDevLogKey, setCopiedToDevLogKey] = useState<string | null>(null);
  const [sentTaskKeys, setSentTaskKeys] = useState<Record<string, boolean>>({});

  const assistantCacheKey =
    activeSubject && selectedUnit
      ? `${activeSubject.id}-u${activeUnit}-${selectedUnit.topic}`
      : '';
  const rawAssistantResult = assistantCacheKey ? assistantCache[assistantCacheKey] || null : null;
  const assistantResult = rawAssistantResult
    ? {
        ...rawAssistantResult,
        studyTips: Array.isArray(rawAssistantResult.studyTips) ? rawAssistantResult.studyTips : [],
        tasks: Array.isArray(rawAssistantResult.tasks)
          ? rawAssistantResult.tasks.map((t) => ({
              ...t,
              acceptanceCriteria: Array.isArray(t.acceptanceCriteria)
                ? t.acceptanceCriteria
                : [],
            }))
          : [],
      }
    : null;

  useEffect(() => {
    setAssistantError(null);
  }, [assistantCacheKey]);

  // Sprint metrics
  const weekTasks = tasks.filter((t) => t.week === currentWeek);
  const weekTotalPoints = weekTasks.reduce((acc, t) => acc + t.points, 0);
  const weekDonePoints = weekTasks
    .filter((t) => t.status === 'done')
    .reduce((acc, t) => acc + t.points, 0);
  const weekPercent = weekTotalPoints > 0 ? Math.round((weekDonePoints / weekTotalPoints) * 100) : 0;

  const totalPoints = tasks.reduce((acc, t) => acc + t.points, 0);
  const donePoints = tasks.filter((t) => t.status === 'done').reduce((acc, t) => acc + t.points, 0);
  const verifiedCommits = tasks.filter((t) => Boolean(t.gitCommitHash)).length;

  const focusTasks = activeSubject
    ? tasks.filter(
        (t) =>
          t.subjectId === activeSubject.id &&
          (t.status === 'in_progress' || t.status === 'todo' || t.status === 'review')
      )
    : tasks.filter((t) => t.status === 'in_progress' || t.status === 'todo');

  // --- GitFocus 40/60 Timer State ---
  const [timerMode, setTimerMode] = useState<'consumption' | 'creation'>('consumption');
  const [timerSubjectId, setTimerSubjectId] = useState<SubjectId>(
    activeSubject?.id || subjects[0]?.id || 'geral'
  );
  const [timerTaskId, setTimerTaskId] = useState<string>('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [targetSeconds, setTargetSeconds] = useState(1500);
  const [secondsRemaining, setSecondsRemaining] = useState(1500);
  const [isRunning, setIsRunning] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (activeSubject) {
      setTimerSubjectId(activeSubject.id);
    } else if (subjects.length === 0) {
      setTimerSubjectId('geral');
    }
  }, [activeSubject, subjects.length]);

  useEffect(() => {
    if (isRunning) {
      timerRef.current = window.setInterval(() => {
        setSecondsRemaining((prev) => {
          if (prev <= 1) {
            if (timerRef.current) clearInterval(timerRef.current);
            setIsRunning(false);
            if (soundEnabled) sound.playComplete();
            onLogSession({
              id: `sess-${Date.now()}`,
              mode: timerMode,
              durationSeconds: targetSeconds,
              completedAt: new Date().toISOString(),
              subjectId: timerSubjectId,
              notes: timerTaskId ? `Tarefa ${timerTaskId}` : undefined,
            });
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isRunning, targetSeconds, timerMode, timerSubjectId, timerTaskId, soundEnabled, onLogSession]);

  const setTimerPreset = (newMode: 'consumption' | 'creation', minutes: number) => {
    setIsRunning(false);
    if (timerRef.current) clearInterval(timerRef.current);
    setTimerMode(newMode);
    const secs = Math.round(minutes * 60);
    setTargetSeconds(secs);
    setSecondsRemaining(secs);
  };

  const handleToggleTimer = () => {
    if (!isRunning) {
      if (secondsRemaining === 0) setSecondsRemaining(targetSeconds);
      if (soundEnabled) sound.playStart();
      setIsRunning(true);
    } else {
      if (soundEnabled) sound.playPause();
      setIsRunning(false);
    }
  };

  const handleResetTimer = () => {
    setIsRunning(false);
    setSecondsRemaining(targetSeconds);
  };

  const totalConsumptionSeconds = sessions
    .filter((s) => s.mode === 'consumption')
    .reduce((acc, s) => acc + s.durationSeconds, 0);
  const totalCreationSeconds = sessions
    .filter((s) => s.mode === 'creation')
    .reduce((acc, s) => acc + s.durationSeconds, 0);
  const grandTotalSeconds = totalConsumptionSeconds + totalCreationSeconds;
  const consumptionPct =
    grandTotalSeconds > 0 ? Math.round((totalConsumptionSeconds / grandTotalSeconds) * 100) : 35;
  const creationPct = 100 - consumptionPct;
  const isTutorialHell = grandTotalSeconds > 0 && consumptionPct > 40;

  const timerMinutes = Math.floor(secondsRemaining / 60);
  const timerSeconds = secondsRemaining % 60;
  const formattedClock = `${String(timerMinutes).padStart(2, '0')}:${String(timerSeconds).padStart(2, '0')}`;

  // --- DevLog Markdown State ---
  const [selectedNoteId, setSelectedNoteId] = useState<string>(devLogs[0]?.id || '');
  const [devLogTab, setDevLogTab] = useState<'editor' | 'preview'>('editor');
  const [copiedDigest, setCopiedDigest] = useState(false);

  const selectedEntry = devLogs.find((d) => d.id === selectedNoteId) || devLogs[0] || null;
  const [noteTitle, setNoteTitle] = useState(selectedEntry?.title || '');
  const [noteContent, setNoteContent] = useState(selectedEntry?.content || '');
  const [noteSubjectId, setNoteSubjectId] = useState<SubjectId>(
    selectedEntry?.subjectId || subjects[0]?.id || 'geral'
  );
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (selectedEntry) {
      setSelectedNoteId(selectedEntry.id);
      setNoteTitle(selectedEntry.title);
      setNoteContent(selectedEntry.content);
      setNoteSubjectId(selectedEntry.subjectId);
    } else {
      setNoteTitle('');
      setNoteContent('');
    }
  }, [selectedEntry?.id]);

  const handleSelectNote = (entry: DevLogEntry) => {
    setSelectedNoteId(entry.id);
    setNoteTitle(entry.title);
    setNoteContent(entry.content);
    setNoteSubjectId(entry.subjectId);
  };

  const handleCreateNote = () => {
    const subId = activeSubject?.id || subjects[0]?.id || 'geral';
    const newEntry: DevLogEntry = {
      id: `devlog-${Date.now()}`,
      week: currentWeek,
      subjectId: subId,
      title: `Nota Técnica · Semana ${currentWeek}`,
      content: `### Resumo da Sessão\n\n- Conceito principal:\n- Dúvidas ou lacunas:\n\n\`\`\`typescript\n// Exemplo prático\n\`\`\``,
      updatedAt: new Date().toISOString(),
      tags: ['DevLog'],
    };
    onSaveDevLog(newEntry);
    handleSelectNote(newEntry);
  };

  const handleSaveCurrentNote = (overrideSubjectId?: SubjectId) => {
    if (!selectedEntry) return;
    onSaveDevLog({
      ...selectedEntry,
      title: noteTitle.trim() || 'Sem título',
      content: noteContent,
      subjectId: overrideSubjectId || noteSubjectId,
      updatedAt: new Date().toISOString(),
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1500);
  };

  const insertMarkdownSnippet = (snippet: string) => {
    setNoteContent((prev) => (prev ? `${prev}\n${snippet}` : snippet));
  };

  const handleAppendEntryToDevLog = (
    title: string,
    markdownContent: string,
    tags: string[]
  ) => {
    const subId = activeSubject?.id || subjects[0]?.id || 'geral';
    const newEntry: DevLogEntry = {
      id: `devlog-note-${Date.now()}`,
      week: currentWeek,
      subjectId: subId,
      title,
      content: markdownContent,
      updatedAt: new Date().toISOString(),
      tags,
    };
    onSaveDevLog(newEntry);
    handleSelectNote(newEntry);
    setDevLogTab('preview');
  };

  // --- UnitAssistant Handlers ---
  const handleGenerateUnitSupport = async () => {
    if (!activeSubject || !selectedUnit) return;
    const topicToUse = selectedUnit.topic.trim();
    if (!topicToUse) {
      setAssistantError(
        `Cadastre o assunto da Unidade ${activeUnit} na aba "Grade & Revisão" antes de gerar o apoio.`
      );
      return;
    }

    setAssistantLoading(true);
    setAssistantError(null);

    try {
      const response = await generateUnitSupport({
        subjectName: activeSubject.name,
        unitNumber: activeUnit,
        topic: topicToUse,
        modeContext: weekConfig.phaseLabel,
      });

      onSaveAssistantResult(assistantCacheKey, response);
      sound.playStart();
    } catch (err: unknown) {
      setAssistantError(
        err instanceof Error
          ? err.message
          : 'Não foi possível gerar o apoio da unidade. Tente novamente.'
      );
    } finally {
      setAssistantLoading(false);
    }
  };

  const handleCopyAssistantToDevLog = () => {
    if (!assistantResult || !activeSubject) return;

    const markdownContent = `### ${assistantResult.subjectName} · Unidade ${assistantResult.unitNumber}
**Assunto:** ${assistantResult.topic}

#### Resumo & Conceitos
${assistantResult.summary}

#### Dicas de Estudo
${assistantResult.studyTips.map((tip, idx) => `${idx + 1}. ${tip}`).join('\n')}
`;

    handleAppendEntryToDevLog(
      `U${assistantResult.unitNumber}: ${assistantResult.topic}`.slice(0, 80),
      markdownContent,
      ['UnitAssistant', `U${assistantResult.unitNumber}`]
    );
    setCopiedToDevLogKey(assistantCacheKey);
    sound.playStart();
    setTimeout(() => setCopiedToDevLogKey(null), 2500);
  };

  const handleSendSuggestedTaskToBoard = (
    suggested: UnitAssistantSuggestedTask,
    index: number
  ) => {
    if (!activeSubject) return;

    onAddTask({
      title: suggested.title,
      description: suggested.description,
      subjectId: activeSubject.id,
      week: currentWeek,
      unitNumber: activeUnit,
      tag: mapAssistantTagToTaskTag(suggested.tag),
      points: suggested.points,
      status: 'todo',
      requiresGit: suggested.requiresGit,
      acceptanceCriteria: (Array.isArray(suggested.acceptanceCriteria)
        ? suggested.acceptanceCriteria
        : []
      ).map((c, idx) => ({
        id: `ac-ua-${Date.now()}-${index}-${idx}`,
        text: c,
        done: false,
      })),
    });

    const taskKey = `${assistantCacheKey}-${index}`;
    setSentTaskKeys((prev) => ({ ...prev, [taskKey]: true }));
    sound.playStart();
  };

  const buildWeeklyDigest = (): string => {
    const doneTasks = weekTasks.filter((t) => t.status === 'done');
    const commits = doneTasks.filter((t) => t.gitCommitHash);
    const weekNotes = devLogs.filter((d) => d.week === currentWeek);

    return `# DevSprint · Resumo Semanal (Semana ${currentWeek})
**Estudante:** ${studentName}
**Unidade em Foco:** Unidade ${activeUnit}
**Modo da Semana:** ${weekConfig.phaseLabel}
**Data:** ${new Date().toLocaleDateString('pt-BR')}

## Foco Acadêmico (Cadência 2 dias/matéria)
${subjects.length > 0 ? subjects.map((s) => `- **${s.shortCode} · ${s.name}**`).join('\n') : '- Estudo autônomo e portfólio'}

## Entregas Concluídas (${doneTasks.length} tarefas · ${doneTasks.reduce((a, t) => a + t.points, 0)} pts)
${doneTasks.length > 0 ? doneTasks.map((t) => `- [x] ${t.title} (${t.points} pts)${t.gitCommitHash ? ` — \`${t.gitCommitHash}\`` : ''}`).join('\n') : '- Nenhuma entrega concluída nesta semana ainda.'}

${commits.length > 0 ? `## Commits Verificados no Git\n${commits.map((c) => `- \`${c.gitCommitHash}\` · ${c.title}${c.gitRepoUrl ? ` (${c.gitRepoUrl})` : ''}`).join('\n')}\n` : ''}
## Notas do DevLog
${weekNotes.length > 0 ? weekNotes.map((n) => `### ${n.title}\n${n.content}`).join('\n\n') : '- Sem notas registradas para esta semana.'}

## Métrica GitFocus 40/60
- Consumo: ${consumptionPct}% | Criação em código: ${creationPct}%
`;
  };

  const handleCopyWeeklyDigest = () => {
    navigator.clipboard.writeText(buildWeeklyDigest());
    setCopiedDigest(true);
    setTimeout(() => setCopiedDigest(false), 2500);
  };

  return (
    <div className="space-y-6">
      {/* 1. Timeline: Week (1-8) + Unit (U1-U3) + Day (Mon-Sun) */}
      <section className="bg-[#121215] border border-zinc-800/80 rounded-xl p-5 space-y-5">
        {/* Top Row: Week selector + Quick Unit selector */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-zinc-800/80">
          <div>
            <p className="text-xs font-mono text-zinc-400 mb-1">
              BIMESTRE · 8 SEMANAS · UNIDADE {activeUnit}
            </p>
            <h1 className="text-lg font-semibold text-zinc-100 font-display tracking-tight">
              Cronograma & Foco de Hoje
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Manual Active Unit Selector */}
            <div
              className="flex items-center gap-1 p-1 bg-[#09090B] rounded-lg border border-zinc-800/80 text-xs"
              role="group"
              aria-label="Selecionar unidade ativa"
            >
              <span className="px-2 text-[11px] font-mono text-zinc-500">Unidade:</span>
              {([1, 2, 3] as const).map((unitNum) => {
                const isSelected = activeUnit === unitNum;
                return (
                  <button
                    key={unitNum}
                    type="button"
                    onClick={() => onActiveUnitChange(unitNum)}
                    className={`px-2.5 py-1.5 rounded-md font-mono font-medium transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-600 text-white'
                        : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
                    }`}
                  >
                    U{unitNum}
                  </button>
                );
              })}
            </div>

            {/* Week selector */}
            <div className="flex items-center gap-1 p-1 bg-[#09090B] rounded-lg border border-zinc-800/80 overflow-x-auto max-w-full">
              {WEEKS_SCHEDULE.map((w) => {
                const isSelected = w.weekNumber === currentWeek;
                return (
                  <button
                    key={w.weekNumber}
                    type="button"
                    onClick={() => onWeekChange(w.weekNumber)}
                    title={w.phaseLabel}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-600 text-white'
                        : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
                    }`}
                  >
                    <span>Sem {w.weekNumber}</span>
                    <span className="ml-1 text-[10px] font-mono opacity-75">
                      {w.unitNumber ? `U${w.unitNumber}` : w.weekNumber === 7 ? 'Rev' : 'Prova'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Week Phase Banner + Sprint Metrics */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-8 bg-[#09090B] border border-zinc-800/80 rounded-lg p-4 flex flex-col justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-[#121215] border border-zinc-800/80 text-indigo-400 shrink-0">
                {weekConfig.phase === 'reading_notes' && <BookOpen className="w-4 h-4" />}
                {weekConfig.phase === 'code_deepening' && <Code2 className="w-4 h-4" />}
                {weekConfig.phase === 'review' && <Sparkles className="w-4 h-4" />}
                {weekConfig.phase === 'final_exams' && <Award className="w-4 h-4" />}
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs text-zinc-400">
                  <span className="font-mono text-indigo-400">
                    {weekConfig.phase === 'reading_notes'
                      ? 'LEITURA ATIVA'
                      : weekConfig.phase === 'code_deepening'
                      ? 'REVISÃO ATIVA & Q&A'
                      : weekConfig.phase === 'review'
                      ? 'REVISÃO ATIVA'
                      : 'PROVAS & PORTFÓLIO'}
                  </span>
                  <span>·</span>
                  <span>{weekConfig.phaseLabel}</span>
                </div>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  {isEvenReviewWeek
                    ? 'Semana Par (Semana B): pratique Perguntas & Respostas estilo NotebookLM com correção da IA para consolidar a unidade.'
                    : weekConfig.phaseDescription}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-800/80 flex items-center justify-between gap-2 flex-wrap text-xs text-zinc-400">
              <span>
                {isEvenReviewWeek
                  ? 'Cadência par: sessão interativa de Perguntas & Respostas liberada abaixo.'
                  : 'Cadência ímpar: priorize leitura da apostila e fichamento técnico no DevLog.'}
              </span>
              <button
                onClick={() => onNavigate('quadro')}
                className="text-indigo-400 hover:text-indigo-300 font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>Ir para o Quadro</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 bg-[#09090B] border border-zinc-800/80 rounded-lg p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Progresso da Semana {currentWeek}</span>
                <span className="font-mono tabular-nums text-indigo-400">{weekPercent}%</span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-xl font-semibold font-mono tabular-nums text-zinc-100">
                  {weekDonePoints}
                  <span className="text-xs font-normal text-zinc-500"> / {weekTotalPoints} pts</span>
                </span>
              </div>
              <div className="w-full h-1.5 bg-zinc-900 rounded-full overflow-hidden">
                <div
                  className="h-full bg-indigo-500 rounded-full transition-all duration-300"
                  style={{ width: `${Math.min(weekPercent, 100)}%` }}
                />
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-400">
              <span>
                Bimestre:{' '}
                <strong className="font-mono tabular-nums text-zinc-200">
                  {donePoints}/{totalPoints} pts
                </strong>
              </span>
              <span className="font-mono tabular-nums text-zinc-300">{verifiedCommits} commits</span>
            </div>
          </div>
        </div>

        {/* 7-Day Selector */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between flex-wrap gap-2 text-xs">
            <span className="text-zinc-400">
              Cadência semanal: Seg–Ter (Matéria 1) · Qua–Qui (Matéria 2) · Sex–Sáb (Matéria 3) ·
              Dom (Sprint Review)
            </span>
            <span className="font-mono text-zinc-200">
              {currentDay === 'sun'
                ? 'Domingo · Sprint Review & Descanso'
                : activeSubject
                ? `${activeSubject.shortCode} · ${activeSubject.name} · U${activeUnit}`
                : 'Nenhuma matéria vinculada'}
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as DayOfWeek[]).map((day) => {
              const isSelected = currentDay === day;
              const daySub = getSubjectForDay(day);
              const dayShort =
                day === 'mon'
                  ? 'Seg'
                  : day === 'tue'
                  ? 'Ter'
                  : day === 'wed'
                  ? 'Qua'
                  : day === 'thu'
                  ? 'Qui'
                  : day === 'fri'
                  ? 'Sex'
                  : day === 'sat'
                  ? 'Sáb'
                  : 'Dom';

              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => onDayChange(day)}
                  className={`p-2.5 rounded-lg text-left transition-colors border cursor-pointer ${
                    isSelected
                      ? 'bg-indigo-600/15 border-indigo-500 text-zinc-100'
                      : 'bg-[#09090B] border-zinc-800/80 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                  }`}
                >
                  <span className="text-xs font-medium block">{dayShort}</span>
                  <span
                    className={`text-[11px] font-mono block truncate mt-0.5 ${
                      day === 'sun'
                        ? 'text-zinc-400'
                        : isSelected
                        ? 'text-indigo-300'
                        : 'text-zinc-500'
                    }`}
                  >
                    {day === 'sun' ? 'Review' : daySub ? daySub.shortCode : 'Livre'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. Today's Subject Focus + NotebookLM Review Q&A + UnitAssistant + Priority Tasks */}
      <section className="bg-[#121215] border border-zinc-800/80 rounded-xl p-5 space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Subject & Selected Unit context */}
          <div className="lg:col-span-6 space-y-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-xs font-mono text-zinc-400">
                <span>FOCO DO DIA</span>
                <span>·</span>
                <span>{DAYS_MAPPING[currentDay].label}</span>
              </div>

              {activeSubject && currentDay !== 'sun' && (
                <div className="flex items-center gap-1 p-0.5 bg-[#09090B] border border-zinc-800/80 rounded-md text-[11px] font-mono">
                  {([1, 2, 3] as const).map((uNum) => (
                    <button
                      key={uNum}
                      type="button"
                      onClick={() => onActiveUnitChange(uNum)}
                      className={`px-2 py-0.5 rounded cursor-pointer ${
                        activeUnit === uNum
                          ? 'bg-indigo-600 text-white'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      U{uNum}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {currentDay === 'sun' ? (
              <div className="space-y-2">
                <h2 className="text-lg font-semibold text-zinc-100 font-display">
                  Sprint Review & Descanso
                </h2>
                <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                  Domingo reservado para revisar as entregas da semana no Quadro, gerar o DevLog
                  semanal e descansar antes do próximo ciclo.
                </p>
              </div>
            ) : activeSubject && selectedUnit ? (
              <div className="space-y-3">
                <div>
                  <h2 className="text-lg font-semibold text-zinc-100 font-display">
                    <span className="font-mono text-indigo-400 mr-2">
                      {activeSubject.shortCode}
                    </span>
                    {activeSubject.name}
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Docente: {activeSubject.professor}
                  </p>
                </div>

                {/* Selected Unit Topic Card */}
                <div className="p-3.5 rounded-lg bg-[#09090B] border border-zinc-800/80 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-indigo-400 font-medium">
                      Unidade {activeUnit} · Sem {activeUnit * 2 - 1}–{activeUnit * 2}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('grade_revisao')}
                      className="text-[11px] text-zinc-500 hover:text-zinc-200 cursor-pointer"
                    >
                      Editar assunto
                    </button>
                  </div>

                  <p className="text-sm font-medium text-zinc-100 leading-snug">
                    {selectedUnit.topic || 'Assunto ainda não cadastrado para esta unidade.'}
                  </p>

                  {selectedUnit.notes && (
                    <p className="text-xs text-zinc-400 leading-relaxed">{selectedUnit.notes}</p>
                  )}
                </div>

                {/* Action Triggers: UnitAssistant & NotebookLM Q&A Review */}
                <div className="flex items-center gap-2.5 flex-wrap">
                  {!isEvenReviewWeek && (
                    <button
                      type="button"
                      onClick={() => setManualReviewOpen(!manualReviewOpen)}
                      className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        manualReviewOpen
                          ? 'bg-zinc-800 text-zinc-100 border border-zinc-700'
                          : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                      }`}
                    >
                      <MessageSquareText className="w-3.5 h-3.5" />
                      <span>
                        {manualReviewOpen
                          ? 'Ocultar Revisão Q&A'
                          : 'Iniciar Revisão da Unidade'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleGenerateUnitSupport}
                    disabled={assistantLoading}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 disabled:opacity-50 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                      isEvenReviewWeek
                        ? 'bg-[#09090B] hover:bg-zinc-800 text-zinc-200 border border-zinc-800/80'
                        : 'bg-[#09090B] hover:bg-zinc-800 text-zinc-200 border border-zinc-800/80'
                    }`}
                  >
                    {assistantLoading ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                        <span>Gerando Apoio...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                        <span>
                          {assistantResult
                            ? 'Regenerar Apoio da Unidade'
                            : 'Gerar Apoio da Unidade'}
                        </span>
                      </>
                    )}
                  </button>
                </div>

                {assistantError && (
                  <div className="p-3 rounded-lg bg-red-950/40 border border-red-900/70 text-red-300 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <span>{assistantError}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <h2 className="text-base font-semibold text-zinc-100 font-display">
                  Nenhuma matéria atribuída para este dia
                </h2>
                <p className="text-xs text-zinc-400">
                  Adicione ou restaure suas disciplinas na aba{' '}
                  <button
                    onClick={() => onNavigate('grade_revisao')}
                    className="text-indigo-400 hover:text-indigo-300 underline cursor-pointer"
                  >
                    Grade & Revisão
                  </button>
                  .
                </p>
              </div>
            )}
          </div>

          {/* Priority Queue for Today */}
          <div className="lg:col-span-6 space-y-3 lg:border-l lg:border-zinc-800/80 lg:pl-6">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-300">
                Prioridades em aberto ({focusTasks.length})
              </span>
              <button
                onClick={() => onNavigate('quadro')}
                className="text-xs text-indigo-400 hover:text-indigo-300 cursor-pointer"
              >
                Abrir Quadro completo
              </button>
            </div>

            {focusTasks.length === 0 ? (
              <div className="p-4 rounded-lg bg-[#09090B] border border-zinc-800/80 text-xs text-zinc-400">
                Nenhuma tarefa pendente para este foco. Pratique na sessão de Perguntas & Respostas
                ou crie uma tarefa na aba Quadro.
              </div>
            ) : (
              <div className="space-y-2">
                {focusTasks.slice(0, 3).map((task) => {
                  const sub = subjects.find((s) => s.id === task.subjectId);
                  return (
                    <div
                      key={task.id}
                      className="p-3 rounded-lg bg-[#09090B] border border-zinc-800/80 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-400">
                          <span className="text-indigo-400">{sub?.shortCode || 'GERAL'}</span>
                          {task.unitNumber && (
                            <>
                              <span>·</span>
                              <span>U{task.unitNumber}</span>
                            </>
                          )}
                          <span>·</span>
                          <span>
                            {task.tag === 'teoria'
                              ? 'Teoria'
                              : task.tag === 'curso'
                              ? 'Curso'
                              : task.tag === 'revisao'
                              ? 'Revisão Ativa'
                              : 'Prática'}
                          </span>
                          <span>·</span>
                          <span className="tabular-nums">{task.points} pts</span>
                        </div>
                        <p className="text-xs sm:text-sm font-medium text-zinc-100 truncate">
                          {task.title}
                        </p>
                      </div>

                      {task.requiresGit ? (
                        <button
                          onClick={() => onRequestDoneValidation(task)}
                          className="px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:text-white bg-[#121215] hover:bg-zinc-800 border border-zinc-800/80 rounded-lg inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                        >
                          <GitCommit className="w-3.5 h-3.5 text-indigo-400" />
                          <span>Validar</span>
                        </button>
                      ) : (
                        <button
                          onClick={() => onMoveTask(task.id, 'done')}
                          className="px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:text-white bg-[#121215] hover:bg-zinc-800 border border-zinc-800/80 rounded-lg inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5 text-indigo-400" />
                          <span>Concluir</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* NotebookLM-Inspired Active Review Q&A Session (Weeks 2, 4, 6 or manual trigger) */}
        {showUnitReviewPanel && activeSubject && selectedUnit && (
          <UnitReviewPanel
            subject={activeSubject}
            unitNumber={activeUnit}
            topic={selectedUnit.topic}
            activeReviewSession={activeReviewSession}
            onUpdateReviewSession={onUpdateReviewSession}
            onCompleteSession={onCompleteReviewSession}
            onSendToDevLog={handleAppendEntryToDevLog}
            onNavigateToQuadro={() => onNavigate('quadro')}
          />
        )}

        {/* UnitAssistant Output Panel (3 clean sections) */}
        {assistantResult && currentDay !== 'sun' && activeSubject && (
          <div className="pt-5 border-t border-zinc-800/80 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-xs font-mono text-indigo-400">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>UNITASSISTANT</span>
                  <span>·</span>
                  <span>
                    {assistantResult.isCodingTopic
                      ? 'Natureza: Prática em Código'
                      : 'Natureza: Conceitual / Análise'}
                  </span>
                  {assistantResult.source === 'local-fallback' && (
                    <>
                      <span>·</span>
                      <span className="text-zinc-500">modo local</span>
                    </>
                  )}
                </div>
                <h3 className="text-sm sm:text-base font-semibold text-zinc-100 font-display">
                  Unidade {assistantResult.unitNumber}: {assistantResult.topic}
                </h3>
              </div>

              <button
                type="button"
                onClick={handleCopyAssistantToDevLog}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#09090B] hover:bg-zinc-800 border border-zinc-800/80 text-zinc-200 text-xs font-medium rounded-lg transition-colors cursor-pointer shrink-0"
              >
                {copiedToDevLogKey === assistantCacheKey ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Copiado para o DevLog</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Copiar para DevLog</span>
                  </>
                )}
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Section 1 & 2: Resumo & Conceitos + Dicas de Estudo */}
              <div className="lg:col-span-5 space-y-4">
                <div className="p-4 bg-[#09090B] border border-zinc-800/80 rounded-lg space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200 font-display">
                    <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Resumo & Conceitos</span>
                  </div>
                  <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed whitespace-pre-wrap">
                    {assistantResult.summary}
                  </p>
                </div>

                <div className="p-4 bg-[#09090B] border border-zinc-800/80 rounded-lg space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200 font-display">
                    <Lightbulb className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Dicas de Estudo</span>
                  </div>
                  <ul className="space-y-2 text-xs text-zinc-300">
                    {assistantResult.studyTips.map((tip, idx) => (
                      <li key={idx} className="flex items-start gap-2 leading-relaxed">
                        <span className="font-mono text-indigo-400 shrink-0">{idx + 1}.</span>
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Section 3: Tarefas Sugeridas */}
              <div className="lg:col-span-7 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-200 font-display inline-flex items-center gap-2">
                    <ListChecks className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Tarefas Sugeridas ({assistantResult.tasks.length})</span>
                  </span>
                  <span className="text-zinc-500">Envie direto para A Fazer no Quadro</span>
                </div>

                <div className="space-y-3">
                  {assistantResult.tasks.map((suggested, idx) => {
                    const taskKey = `${assistantCacheKey}-${idx}`;
                    const isSent = Boolean(sentTaskKeys[taskKey]);

                    return (
                      <div
                        key={idx}
                        className="p-4 bg-[#09090B] border border-zinc-800/80 rounded-lg space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-400 flex-wrap">
                              <span className="text-indigo-400">{suggested.tag}</span>
                              <span>·</span>
                              <span className="tabular-nums">{suggested.points} pts</span>
                              <span>·</span>
                              <span>
                                {suggested.requiresGit ? 'Exige Git' : 'Sem código / Git'}
                              </span>
                            </div>
                            <h4 className="text-sm font-medium text-zinc-100">
                              {suggested.title}
                            </h4>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleSendSuggestedTaskToBoard(suggested, idx)}
                            disabled={isSent}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium shrink-0 transition-colors cursor-pointer ${
                              isSent
                                ? 'bg-[#121215] border border-indigo-500/40 text-indigo-300 cursor-default'
                                : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                            }`}
                          >
                            {isSent ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>Enviada para A Fazer</span>
                              </>
                            ) : (
                              <>
                                <Plus className="w-3.5 h-3.5" />
                                <span>Enviar para A Fazer</span>
                              </>
                            )}
                          </button>
                        </div>

                        <p className="text-xs text-zinc-400 leading-relaxed">
                          {suggested.description}
                        </p>

                        {suggested.acceptanceCriteria.length > 0 && (
                          <ul className="space-y-1 pt-2 border-t border-zinc-800/80 text-xs text-zinc-400">
                            {suggested.acceptanceCriteria.map((crit, cIdx) => (
                              <li key={cIdx} className="flex items-start gap-2">
                                <span className="text-indigo-400 font-mono">·</span>
                                <span>{crit}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 3. GitFocus 40/60 Timer + DevLog Markdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: GitFocus 40/60 */}
        <section className="lg:col-span-5 bg-[#121215] border border-zinc-800/80 rounded-xl p-5 space-y-5">
          <div className="flex items-center justify-between border-b border-zinc-800/80 pb-3.5">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100 font-display">GitFocus 40/60</h2>
              <p className="text-xs text-zinc-400">
                Equilíbrio entre leitura e execução prática (1.5x)
              </p>
            </div>

            <button
              onClick={() => setSoundEnabled(!soundEnabled)}
              title={soundEnabled ? 'Desativar som' : 'Ativar som'}
              className="p-2 rounded-lg bg-[#09090B] border border-zinc-800/80 text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
          </div>

          {/* Mode Toggle */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#09090B] rounded-lg border border-zinc-800/80 text-xs">
            <button
              onClick={() => setTimerPreset('consumption', 25)}
              className={`py-2 px-3 rounded-md font-medium transition-colors cursor-pointer ${
                timerMode === 'consumption'
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Consumo (25m)
            </button>
            <button
              onClick={() => setTimerPreset('creation', 37.5)}
              className={`py-2 px-3 rounded-md font-medium transition-colors cursor-pointer ${
                timerMode === 'creation'
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Criação 1.5x (37.5m)
            </button>
          </div>

          {/* Duration Presets */}
          <div className="flex items-center justify-center gap-2 text-xs font-mono">
            {timerMode === 'consumption' ? (
              <>
                <button
                  onClick={() => setTimerPreset('consumption', 15)}
                  className="px-2.5 py-1 rounded bg-[#09090B] border border-zinc-800/80 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                >
                  15m
                </button>
                <button
                  onClick={() => setTimerPreset('consumption', 25)}
                  className="px-2.5 py-1 rounded bg-[#09090B] border border-zinc-800/80 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                >
                  25m
                </button>
                <button
                  onClick={() => setTimerPreset('consumption', 40)}
                  className="px-2.5 py-1 rounded bg-[#09090B] border border-zinc-800/80 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                >
                  40m
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => setTimerPreset('creation', 25)}
                  className="px-2.5 py-1 rounded bg-[#09090B] border border-zinc-800/80 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                >
                  25m
                </button>
                <button
                  onClick={() => setTimerPreset('creation', 37.5)}
                  className="px-2.5 py-1 rounded bg-[#09090B] border border-zinc-800/80 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                >
                  37.5m
                </button>
                <button
                  onClick={() => setTimerPreset('creation', 50)}
                  className="px-2.5 py-1 rounded bg-[#09090B] border border-zinc-800/80 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                >
                  50m
                </button>
              </>
            )}
          </div>

          {/* Digital Clock */}
          <div className="py-3 text-center space-y-2">
            <div className="text-5xl sm:text-6xl font-bold font-mono tabular-nums tracking-tight text-zinc-100">
              {formattedClock}
            </div>
            <p className="text-xs text-zinc-400">
              {timerMode === 'consumption'
                ? 'Leitura de apostila ou aula teórica'
                : 'Prática em código, revisão ativa ou entregáveis'}
            </p>
          </div>

          {/* Controls */}
          <div className="flex items-center justify-center gap-3">
            <button
              onClick={handleResetTimer}
              title="Reiniciar"
              className="p-2.5 rounded-lg bg-[#09090B] border border-zinc-800/80 text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              onClick={handleToggleTimer}
              className="px-6 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              {isRunning ? (
                <>
                  <Pause className="w-4 h-4" />
                  <span>Pausar</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" />
                  <span>{secondsRemaining < targetSeconds ? 'Retomar' : 'Iniciar'}</span>
                </>
              )}
            </button>
          </div>

          {/* Session Binding */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-zinc-800/80 text-xs">
            <select
              value={timerSubjectId}
              onChange={(e) => setTimerSubjectId(e.target.value)}
              className="px-2.5 py-1.5 bg-[#09090B] border border-zinc-800/80 rounded-lg text-zinc-200 font-mono focus:outline-none focus:border-indigo-500"
              aria-label="Matéria da sessão"
            >
              {subjects.length === 0 ? (
                <option value="geral">GERAL</option>
              ) : (
                subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.shortCode} · {s.name}
                  </option>
                ))
              )}
            </select>

            <select
              value={timerTaskId}
              onChange={(e) => setTimerTaskId(e.target.value)}
              className="px-2.5 py-1.5 bg-[#09090B] border border-zinc-800/80 rounded-lg text-zinc-300 truncate focus:outline-none focus:border-indigo-500"
              aria-label="Tarefa da sessão"
            >
              <option value="">Sem tarefa vinculada</option>
              {tasks
                .filter((t) => t.status === 'todo' || t.status === 'in_progress')
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
            </select>
          </div>

          {/* 40/60 Ratio Bar */}
          <div className="p-3.5 rounded-lg bg-[#09090B] border border-zinc-800/80 space-y-2">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-zinc-400">
                Consumo <strong className="text-zinc-200 tabular-nums">{consumptionPct}%</strong>
              </span>
              <span className="text-zinc-400">
                Criação <strong className="text-indigo-400 tabular-nums">{creationPct}%</strong>
              </span>
            </div>
            <div className="w-full h-2 bg-zinc-900 rounded-full overflow-hidden flex">
              <div
                className="h-full bg-zinc-600 transition-all duration-300"
                style={{ width: `${consumptionPct}%` }}
              />
              <div
                className="h-full bg-indigo-500 transition-all duration-300"
                style={{ width: `${creationPct}%` }}
              />
            </div>
            {isTutorialHell ? (
              <p className="text-xs text-amber-400 flex items-start gap-1.5 pt-0.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>Consumo acima de 40%. Inicie um bloco de Criação prática.</span>
              </p>
            ) : (
              <p className="text-xs text-zinc-400">
                Proporção dentro da meta 40/60 ({sessions.length} sessões registradas).
              </p>
            )}
          </div>
        </section>

        {/* Right: DevLog Markdown */}
        <section className="lg:col-span-7 bg-[#121215] border border-zinc-800/80 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800/80 pb-3.5">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100 font-display flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-400" />
                <span>DevLog em Markdown</span>
              </h2>
              <p className="text-xs text-zinc-400">
                Notas técnicas da semana e resumo semanal formatado
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleCreateNote}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:text-white bg-[#09090B] hover:bg-zinc-800 border border-zinc-800/80 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nova Nota</span>
              </button>

              <button
                onClick={handleCopyWeeklyDigest}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedDigest ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedDigest ? 'Resumo Copiado!' : 'Copiar Resumo Semanal'}</span>
              </button>
            </div>
          </div>

          {/* Note selector strip */}
          {devLogs.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {devLogs.map((entry) => {
                const sub = subjects.find((s) => s.id === entry.subjectId);
                const isSelected = entry.id === selectedEntry?.id;
                return (
                  <button
                    key={entry.id}
                    onClick={() => handleSelectNote(entry)}
                    className={`px-3 py-1.5 rounded-lg text-xs border transition-colors whitespace-nowrap shrink-0 cursor-pointer max-w-[220px] truncate ${
                      isSelected
                        ? 'bg-indigo-600/15 border-indigo-500 text-zinc-100'
                        : 'bg-[#09090B] border-zinc-800/80 text-zinc-400 hover:text-zinc-200'
                    }`}
                    title={entry.title}
                  >
                    <span className="font-mono text-[11px] text-indigo-400 mr-1.5">
                      {sub?.shortCode || 'LOG'}
                    </span>
                    <span>{entry.title}</span>
                  </button>
                );
              })}
            </div>
          )}

          {selectedEntry ? (
            <div className="space-y-3">
              {/* Note metadata + Editor/Preview switch */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <select
                    value={noteSubjectId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNoteSubjectId(val);
                      handleSaveCurrentNote(val);
                    }}
                    className="px-2.5 py-1 bg-[#09090B] border border-zinc-800/80 rounded-md text-xs font-mono text-zinc-200 focus:outline-none focus:border-indigo-500"
                  >
                    {subjects.length === 0 ? (
                      <option value="geral">GERAL</option>
                    ) : (
                      <>
                        {subjects.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.shortCode} · {s.name}
                          </option>
                        ))}
                        <option value="geral">GERAL</option>
                      </>
                    )}
                  </select>
                  <span className="text-xs font-mono text-zinc-500">Sem {selectedEntry.week}</span>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center p-0.5 bg-[#09090B] rounded-lg border border-zinc-800/80 text-xs">
                    <button
                      onClick={() => setDevLogTab('editor')}
                      className={`px-2.5 py-1 rounded-md cursor-pointer ${
                        devLogTab === 'editor'
                          ? 'bg-zinc-800 text-zinc-100 font-medium'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      Editar
                    </button>
                    <button
                      onClick={() => setDevLogTab('preview')}
                      className={`px-2.5 py-1 rounded-md cursor-pointer ${
                        devLogTab === 'preview'
                          ? 'bg-zinc-800 text-zinc-100 font-medium'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      Visualizar
                    </button>
                  </div>

                  <button
                    onClick={() => onDeleteDevLog(selectedEntry.id)}
                    title="Excluir nota"
                    className="p-1.5 text-zinc-500 hover:text-red-400 rounded-md hover:bg-zinc-800/60 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Note Title */}
              <input
                type="text"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                onBlur={() => handleSaveCurrentNote()}
                placeholder="Título da nota técnica..."
                className="w-full text-sm sm:text-base font-semibold text-zinc-100 bg-transparent border-b border-zinc-800/80 pb-2 focus:outline-none focus:border-indigo-500 font-display"
              />

              {/* Snippet Shortcuts */}
              {devLogTab === 'editor' && (
                <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-mono">
                  <button
                    type="button"
                    onClick={() => insertMarkdownSnippet('```typescript\n// código\n```')}
                    className="px-2 py-1 rounded bg-[#09090B] border border-zinc-800/80 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                  >
                    + Código
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      insertMarkdownSnippet(
                        '```gherkin\nDado [contexto]\nQuando [ação]\nEntão [resultado]\n```'
                      )
                    }
                    className="px-2 py-1 rounded bg-[#09090B] border border-zinc-800/80 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                  >
                    + Gherkin
                  </button>
                  <button
                    type="button"
                    onClick={() => insertMarkdownSnippet('- [ ] Item de revisão')}
                    className="px-2 py-1 rounded bg-[#09090B] border border-zinc-800/80 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                  >
                    + Checklist
                  </button>
                </div>
              )}

              {devLogTab === 'editor' ? (
                <textarea
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  onBlur={() => handleSaveCurrentNote()}
                  rows={12}
                  placeholder="Escreva suas anotações em Markdown..."
                  className="w-full p-3.5 bg-[#09090B] border border-zinc-800/80 rounded-lg font-mono text-xs text-zinc-200 leading-relaxed focus:outline-none focus:border-indigo-500 resize-y"
                />
              ) : (
                <div className="p-4 bg-[#09090B] border border-zinc-800/80 rounded-lg min-h-[260px] text-xs sm:text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap">
                  {noteContent}
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-zinc-800/80 text-xs">
                <span className="text-zinc-500">
                  {savedNotice
                    ? 'Alterações salvas localmente.'
                    : 'Salvo automaticamente ao sair do campo.'}
                </span>
                <button
                  type="button"
                  onClick={() => handleSaveCurrentNote()}
                  className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 rounded-lg font-medium cursor-pointer"
                >
                  Salvar Nota
                </button>
              </div>
            </div>
          ) : (
            <div className="py-12 text-center bg-[#09090B] border border-dashed border-zinc-800/80 rounded-lg space-y-3">
              <p className="text-xs text-zinc-400">Nenhuma nota técnica registrada ainda.</p>
              <button
                onClick={handleCreateNote}
                className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium rounded-lg cursor-pointer"
              >
                Criar Primeira Nota
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
