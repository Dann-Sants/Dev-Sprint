import React, { useState, useEffect } from 'react';
import {
  Subject,
  Task,
  ColumnId,
  TaskTag,
  UnitAssistantResponse,
  UnitAssistantSuggestedTask,
  SubjectId,
} from '../types';
import { WEEKS_SCHEDULE } from '../data/mockData';
import { generateUnitSupport, mapAssistantTagToTaskTag } from '../utils/gemini';
import { isSafeHttpUrl } from '../utils/security';
import {
  Plus,
  Sparkles,
  GitCommit,
  CheckSquare,
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Trash2,
  RefreshCw,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  BookOpen,
  Lightbulb,
  Check,
} from 'lucide-react';
import { sound } from '../utils/sound';

interface QuadroViewProps {
  tasks: Task[];
  subjects: Subject[];
  currentWeek: number;
  activeUnit: 1 | 2 | 3;
  onActiveUnitChange: (unit: 1 | 2 | 3) => void;
  assistantCache: Record<string, UnitAssistantResponse>;
  onSaveAssistantResult: (cacheKey: string, result: UnitAssistantResponse) => void;
  onMoveTask: (taskId: string, targetColumn: ColumnId) => void;
  onDeleteTask: (taskId: string) => void;
  onRequestDoneValidation: (task: Task) => void;
  onOpenNewTask: () => void;
  onToggleCriterion: (taskId: string, criterionId: string) => void;
  onAddTask: (newTask: Omit<Task, 'id' | 'createdAt'>) => void;
}

const COLUMNS: { id: ColumnId; label: string }[] = [
  { id: 'todo', label: 'A Fazer' },
  { id: 'in_progress', label: 'Em Andamento' },
  { id: 'review', label: 'Validar no Git' },
  { id: 'done', label: 'Concluído' },
];

export const QuadroView: React.FC<QuadroViewProps> = ({
  tasks,
  subjects,
  currentWeek,
  activeUnit,
  onActiveUnitChange,
  assistantCache,
  onSaveAssistantResult,
  onMoveTask,
  onDeleteTask,
  onRequestDoneValidation,
  onOpenNewTask,
  onToggleCriterion,
  onAddTask,
}) => {
  // Board filters
  const [weekScope, setWeekScope] = useState<'current' | 'all'>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);

  // Integrated UnitAssistant state
  const [isAssistantOpen, setIsAssistantOpen] = useState(false);
  const [uaSubjectId, setUaSubjectId] = useState<SubjectId>(subjects[0]?.id || 'geral');
  const [uaTopic, setUaTopic] = useState('');
  const [uaLoading, setUaLoading] = useState(false);
  const [uaError, setUaError] = useState<string | null>(null);
  const [uaTargetCol, setUaTargetCol] = useState<ColumnId>('todo');
  const [addedSuggestedIdx, setAddedSuggestedIdx] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (subjects.length > 0 && !subjects.some((s) => s.id === uaSubjectId)) {
      setUaSubjectId(subjects[0].id);
    } else if (subjects.length === 0) {
      setUaSubjectId('geral');
    }
  }, [subjects, uaSubjectId]);

  const activeUaSubject = subjects.find((s) => s.id === uaSubjectId) || subjects[0] || null;
  const activeUaUnit = activeUaSubject
    ? activeUaSubject.units.find((u) => u.unitNumber === activeUnit) || activeUaSubject.units[0]
    : null;

  useEffect(() => {
    if (activeUaUnit) {
      setUaTopic(activeUaUnit.topic);
    }
  }, [uaSubjectId, activeUnit, activeUaUnit?.topic]);

  const currentWeekConfig =
    WEEKS_SCHEDULE.find((w) => w.weekNumber === currentWeek) || WEEKS_SCHEDULE[0];

  const resolvedTopic = uaTopic.trim() || activeUaUnit?.topic || '';
  const uaCacheKey = resolvedTopic ? `${uaSubjectId}-u${activeUnit}-${resolvedTopic}` : '';
  const rawUaResult = uaCacheKey ? assistantCache[uaCacheKey] || null : null;
  const uaResult = rawUaResult
    ? {
        ...rawUaResult,
        studyTips: Array.isArray(rawUaResult.studyTips) ? rawUaResult.studyTips : [],
        tasks: Array.isArray(rawUaResult.tasks)
          ? rawUaResult.tasks.map((t) => ({
              ...t,
              acceptanceCriteria: Array.isArray(t.acceptanceCriteria)
                ? t.acceptanceCriteria
                : [],
            }))
          : [],
      }
    : null;

  const handleGenerateAssistant = async () => {
    const subjectNameToUse = activeUaSubject?.name || 'Engenharia de Software (Portfólio)';

    if (!resolvedTopic) {
      setUaError('Informe ou cadastre o assunto da unidade para gerar o apoio.');
      return;
    }

    setUaLoading(true);
    setUaError(null);

    try {
      const result = await generateUnitSupport({
        subjectName: subjectNameToUse,
        unitNumber: activeUnit,
        topic: resolvedTopic,
        modeContext: currentWeekConfig.phaseLabel,
      });
      onSaveAssistantResult(uaCacheKey, result);
      sound.playStart();
    } catch (err: unknown) {
      setUaError(
        err instanceof Error
          ? err.message
          : 'Erro ao gerar apoio via UnitAssistant. Tente novamente.'
      );
    } finally {
      setUaLoading(false);
    }
  };

  const handleAddSuggestedTask = (suggested: UnitAssistantSuggestedTask, idx: number) => {
    sound.playStart();
    onAddTask({
      title: suggested.title,
      description: suggested.description,
      subjectId: uaSubjectId,
      week: currentWeek,
      unitNumber: activeUnit,
      tag: mapAssistantTagToTaskTag(suggested.tag),
      points: suggested.points,
      status: uaTargetCol,
      requiresGit: suggested.requiresGit,
      acceptanceCriteria: (Array.isArray(suggested.acceptanceCriteria)
        ? suggested.acceptanceCriteria
        : []
      ).map((c, i) => ({
        id: `ac-ua-${Date.now()}-${idx}-${i}`,
        text: c,
        done: false,
      })),
    });
    setAddedSuggestedIdx((prev) => ({ ...prev, [`${uaCacheKey}-${idx}`]: true }));
  };

  // Board task filtering
  const filteredTasks = tasks.filter((task) => {
    if (weekScope === 'current' && task.week !== currentWeek) return false;
    if (subjectFilter !== 'all' && task.subjectId !== subjectFilter) return false;
    if (tagFilter !== 'all' && task.tag !== tagFilter) return false;
    return true;
  });

  const getNextColumn = (col: ColumnId): ColumnId | null => {
    const order: ColumnId[] = ['todo', 'in_progress', 'review', 'done'];
    const idx = order.indexOf(col);
    return idx < order.length - 1 ? order[idx + 1] : null;
  };

  const getPrevColumn = (col: ColumnId): ColumnId | null => {
    const order: ColumnId[] = ['todo', 'in_progress', 'review', 'done'];
    const idx = order.indexOf(col);
    return idx > 0 ? order[idx - 1] : null;
  };

  const handleAdvance = (task: Task) => {
    const next = getNextColumn(task.status);
    if (!next) return;
    if (next === 'done' && task.requiresGit && !task.gitCommitHash) {
      onRequestDoneValidation(task);
    } else {
      onMoveTask(task.id, next);
    }
  };

  const handleRegress = (task: Task) => {
    const prev = getPrevColumn(task.status);
    if (!prev) return;
    onMoveTask(task.id, prev);
  };

  const formatTagLabel = (tag: TaskTag) => {
    if (tag === 'teoria') return 'Teoria';
    if (tag === 'curso') return 'Curso';
    if (tag === 'revisao') return 'Revisão Ativa';
    return 'Prática';
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-[#121215] border border-zinc-800/80 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          {/* Week Scope */}
          <div className="flex items-center p-0.5 bg-[#09090B] rounded-lg border border-zinc-800/80 text-xs">
            <button
              onClick={() => setWeekScope('all')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                weekScope === 'all'
                  ? 'bg-zinc-800 text-zinc-100 font-medium'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Todas as Semanas
            </button>
            <button
              onClick={() => setWeekScope('current')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                weekScope === 'current'
                  ? 'bg-zinc-800 text-zinc-100 font-medium'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Semana {currentWeek}
            </button>
          </div>

          {/* Subject Filter */}
          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="px-2.5 py-1.5 bg-[#09090B] border border-zinc-800/80 rounded-lg text-xs text-zinc-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
            aria-label="Filtrar por matéria"
          >
            <option value="all">Todas as matérias</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.shortCode} · {s.name}
              </option>
            ))}
          </select>

          {/* Tag Filter */}
          <select
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            className="px-2.5 py-1.5 bg-[#09090B] border border-zinc-800/80 rounded-lg text-xs text-zinc-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
            aria-label="Filtrar por categoria"
          >
            <option value="all">Todas as categorias</option>
            <option value="teoria">EAD Teoria</option>
            <option value="curso">Curso Livre / Stack</option>
            <option value="pratica">Prática / GitHub</option>
            <option value="revisao">Revisão Ativa</option>
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsAssistantOpen(!isAssistantOpen)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
              isAssistantOpen
                ? 'bg-indigo-600 text-white border-indigo-500'
                : 'bg-[#09090B] text-zinc-200 hover:text-white border-zinc-800/80 hover:border-zinc-700'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>UnitAssistant</span>
            {isAssistantOpen ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenNewTask}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nova Tarefa</span>
          </button>
        </div>
      </div>

      {/* Integrated UnitAssistant Drawer */}
      {isAssistantOpen && (
        <section className="bg-[#121215] border border-zinc-800/80 rounded-xl p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-800/80 pb-3.5">
            <div>
              <p className="text-xs font-mono text-indigo-400">UNITASSISTANT</p>
              <h2 className="text-base font-semibold text-zinc-100 font-display">
                Gerar Resumo, Dicas e Tarefas Adaptadas à Unidade
              </h2>
            </div>
            <span className="text-xs text-zinc-400">
              Detecta automaticamente tarefas de código (Git) ou conceituais
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Form */}
            <div className="lg:col-span-4 space-y-3.5 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2 space-y-1">
                  <label className="text-zinc-400 font-medium block">Matéria</label>
                  <select
                    value={uaSubjectId}
                    onChange={(e) => setUaSubjectId(e.target.value)}
                    className="w-full px-2.5 py-2 bg-[#09090B] border border-zinc-800/80 rounded-lg text-zinc-100 focus:outline-none focus:border-indigo-500"
                  >
                    {subjects.length === 0 ? (
                      <option value="geral">Geral / Portfólio</option>
                    ) : (
                      subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.shortCode} · {s.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-zinc-400 font-medium block">Unidade</label>
                  <select
                    value={activeUnit}
                    onChange={(e) => onActiveUnitChange(Number(e.target.value) as 1 | 2 | 3)}
                    className="w-full px-2.5 py-2 bg-[#09090B] border border-zinc-800/80 rounded-lg text-zinc-100 font-mono focus:outline-none focus:border-indigo-500"
                  >
                    <option value={1}>U1</option>
                    <option value={2}>U2</option>
                    <option value={3}>U3</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-zinc-400 font-medium block">Assunto da unidade</label>
                <textarea
                  value={uaTopic}
                  onChange={(e) => setUaTopic(e.target.value)}
                  rows={2}
                  placeholder="Ex: Modelagem ER e Normalização ou Elicitação INVEST"
                  className="w-full px-3 py-2 bg-[#09090B] border border-zinc-800/80 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-zinc-400 font-medium block">Coluna de destino</label>
                <select
                  value={uaTargetCol}
                  onChange={(e) => setUaTargetCol(e.target.value as ColumnId)}
                  className="w-full px-2.5 py-2 bg-[#09090B] border border-zinc-800/80 rounded-lg text-zinc-200"
                >
                  <option value="todo">A Fazer</option>
                  <option value="in_progress">Em Andamento</option>
                  <option value="review">Validar no Git</option>
                </select>
              </div>

              <button
                type="button"
                onClick={handleGenerateAssistant}
                disabled={uaLoading}
                className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {uaLoading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Gerando apoio...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Gerar Apoio da Unidade</span>
                  </>
                )}
              </button>

              {uaError && (
                <div className="p-3 rounded-lg bg-red-950/40 border border-red-900/70 text-red-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{uaError}</span>
                </div>
              )}
            </div>

            {/* Result */}
            <div className="lg:col-span-8">
              {uaResult ? (
                <div className="bg-[#09090B] border border-zinc-800/80 rounded-xl p-4 sm:p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3 border-b border-zinc-800/80 pb-3">
                    <div>
                      <span className="text-xs font-mono text-indigo-400">
                        Unidade {uaResult.unitNumber} ·{' '}
                        {uaResult.isCodingTopic ? 'Código / Implementação' : 'Conceitual / Análise'}
                        {uaResult.source === 'local-fallback' ? ' · modo local' : ''}
                      </span>
                      <h3 className="text-sm sm:text-base font-semibold text-zinc-100 mt-0.5">
                        {uaResult.topic}
                      </h3>
                    </div>
                  </div>

                  {/* Resumo & Dicas */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-3 bg-[#121215] border border-zinc-800/80 rounded-lg space-y-1.5">
                      <span className="text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
                        <span>Resumo & Conceitos</span>
                      </span>
                      <p className="text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap">
                        {uaResult.summary}
                      </p>
                    </div>

                    <div className="p-3 bg-[#121215] border border-zinc-800/80 rounded-lg space-y-1.5">
                      <span className="text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5">
                        <Lightbulb className="w-3.5 h-3.5 text-indigo-400" />
                        <span>Dicas de Estudo</span>
                      </span>
                      <ul className="space-y-1.5 text-xs text-zinc-300">
                        {uaResult.studyTips.map((tip, i) => (
                          <li key={i} className="flex items-start gap-2 leading-relaxed">
                            <span className="font-mono text-indigo-400">{i + 1}.</span>
                            <span>{tip}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Suggested Tasks */}
                  <div className="space-y-2.5">
                    <span className="text-xs font-medium text-zinc-300 block">
                      Tarefas sugeridas ({uaResult.tasks.length})
                    </span>
                    <div className="space-y-2.5">
                      {uaResult.tasks.map((suggested, idx) => {
                        const isAdded = Boolean(addedSuggestedIdx[`${uaCacheKey}-${idx}`]);
                        return (
                          <div
                            key={idx}
                            className="p-3.5 bg-[#121215] border border-zinc-800/80 rounded-lg space-y-2"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-400">
                                  <span className="text-indigo-400">{suggested.tag}</span>
                                  <span>·</span>
                                  <span className="tabular-nums">{suggested.points} pts</span>
                                  <span>·</span>
                                  <span>
                                    {suggested.requiresGit ? 'Exige Git' : 'Sem código / Git'}
                                  </span>
                                </div>
                                <h4 className="text-xs sm:text-sm font-medium text-zinc-100">
                                  {suggested.title}
                                </h4>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleAddSuggestedTask(suggested, idx)}
                                disabled={isAdded}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium shrink-0 transition-colors cursor-pointer ${
                                  isAdded
                                    ? 'bg-[#09090B] border border-indigo-500/40 text-indigo-300 cursor-default'
                                    : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                                }`}
                              >
                                {isAdded ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Adicionada</span>
                                  </>
                                ) : (
                                  <>
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>Adicionar</span>
                                  </>
                                )}
                              </button>
                            </div>

                            <p className="text-xs text-zinc-400 leading-relaxed">
                              {suggested.description}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="h-full min-h-[260px] bg-[#09090B] border border-dashed border-zinc-800/80 rounded-xl p-8 flex flex-col items-center justify-center text-center space-y-2">
                  <Sparkles className="w-6 h-6 text-zinc-600" />
                  <p className="text-xs text-zinc-400 max-w-sm">
                    Selecione uma matéria e unidade à esquerda para gerar resumo conceitual, dicas
                    de prova e tarefas práticas ou teóricas prontas para o Kanban.
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 4-Column Kanban */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
        {COLUMNS.map((col) => {
          const colTasks = filteredTasks.filter((t) => t.status === col.id);
          const colPoints = colTasks.reduce((acc, t) => acc + t.points, 0);

          return (
            <div
              key={col.id}
              className="bg-[#121215] border border-zinc-800/80 rounded-xl p-3.5 flex flex-col min-h-[460px]"
            >
              {/* Column Header */}
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-zinc-800/80">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-semibold text-zinc-100 font-display">{col.label}</h3>
                  <span className="text-xs font-mono tabular-nums text-zinc-500">
                    {colTasks.length}
                  </span>
                </div>
                <span className="text-xs font-mono tabular-nums text-zinc-500">{colPoints} pts</span>
              </div>

              {/* Tasks */}
              <div className="space-y-3 flex-1">
                {colTasks.length === 0 ? (
                  <div className="h-28 flex items-center justify-center text-center p-3 border border-dashed border-zinc-800/80 rounded-lg text-xs text-zinc-500">
                    Sem tarefas
                  </div>
                ) : (
                  colTasks.map((task) => {
                    const sub = subjects.find((s) => s.id === task.subjectId);
                    const isExpanded = expandedTaskId === task.id;
                    const doneCriteria = task.acceptanceCriteria.filter((c) => c.done).length;
                    const totalCriteria = task.acceptanceCriteria.length;
                    const nextCol = getNextColumn(task.status);
                    const prevCol = getPrevColumn(task.status);

                    return (
                      <article
                        key={task.id}
                        className="bg-[#09090B] border border-zinc-800/80 hover:border-zinc-700 rounded-lg p-3.5 space-y-2.5 transition-colors"
                      >
                        {/* Unboxed clean metadata */}
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-zinc-400">
                          <div className="flex items-center gap-1.5 truncate">
                            <span className="text-indigo-400 font-medium">
                              {sub?.shortCode || 'GERAL'}
                            </span>
                            {task.unitNumber && (
                              <>
                                <span>·</span>
                                <span>U{task.unitNumber}</span>
                              </>
                            )}
                            <span>·</span>
                            <span>{formatTagLabel(task.tag)}</span>
                            <span>·</span>
                            <span className="tabular-nums">S{task.week}</span>
                          </div>
                          <span className="tabular-nums text-zinc-300 shrink-0">
                            {task.points} pts
                          </span>
                        </div>

                        <h4
                          onClick={() => setExpandedTaskId(isExpanded ? null : task.id)}
                          className="text-xs sm:text-sm font-medium text-zinc-100 hover:text-indigo-300 transition-colors cursor-pointer leading-snug"
                        >
                          {task.title}
                        </h4>

                        {task.description && (
                          <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                            {task.description}
                          </p>
                        )}

                        {totalCriteria > 0 && (
                          <div>
                            <button
                              type="button"
                              onClick={() => setExpandedTaskId(isExpanded ? null : task.id)}
                              className="w-full flex items-center justify-between text-[11px] font-mono text-zinc-400 hover:text-zinc-200 cursor-pointer"
                            >
                              <span className="inline-flex items-center gap-1.5">
                                <CheckSquare className="w-3 h-3 text-indigo-400" />
                                <span>Critérios</span>
                              </span>
                              <span className="tabular-nums">
                                {doneCriteria}/{totalCriteria}
                              </span>
                            </button>

                            {isExpanded && (
                              <div className="mt-2 space-y-1.5 p-2.5 bg-[#121215] border border-zinc-800/80 rounded-lg text-xs">
                                {task.acceptanceCriteria.map((c) => (
                                  <label
                                    key={c.id}
                                    className="flex items-start gap-2 cursor-pointer text-zinc-300"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={c.done}
                                      onChange={() => onToggleCriterion(task.id, c.id)}
                                      className="mt-0.5 rounded border-zinc-700 text-indigo-500 focus:ring-0 bg-zinc-900"
                                    />
                                    <span className={c.done ? 'line-through text-zinc-500' : ''}>
                                      {c.text}
                                    </span>
                                  </label>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {task.gitCommitHash && (
                          <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-between text-[11px] font-mono text-zinc-300">
                            <span className="inline-flex items-center gap-1.5 truncate">
                              <GitCommit className="w-3 h-3 text-indigo-400 shrink-0" />
                              <span className="truncate">{task.gitCommitHash}</span>
                            </span>
                            {isSafeHttpUrl(task.gitRepoUrl) && (
                              <a
                                href={task.gitRepoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-zinc-400 hover:text-zinc-100 shrink-0 ml-2"
                                title="Abrir no GitHub"
                              >
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        )}

                        {/* Card actions */}
                        <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-between gap-1 text-xs">
                          <div className="flex items-center gap-1">
                            {prevCol && (
                              <button
                                type="button"
                                onClick={() => handleRegress(task)}
                                title="Voltar coluna"
                                className="p-1 rounded text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900 cursor-pointer"
                              >
                                <ArrowLeft className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onDeleteTask(task.id)}
                              title="Excluir tarefa"
                              className="p-1 rounded text-zinc-500 hover:text-red-400 hover:bg-zinc-900 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {nextCol && (
                            <button
                              type="button"
                              onClick={() => handleAdvance(task)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                                nextCol === 'done'
                                  ? 'bg-indigo-600/20 text-indigo-300 hover:bg-indigo-600 hover:text-white border border-indigo-500/40'
                                  : 'bg-[#121215] text-zinc-300 hover:text-white border border-zinc-800/80'
                              }`}
                            >
                              {nextCol === 'done' && task.requiresGit && (
                                <GitCommit className="w-3 h-3" />
                              )}
                              <span>{nextCol === 'done' ? 'Concluir' : 'Avançar'}</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
