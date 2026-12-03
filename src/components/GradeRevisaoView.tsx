import React, { useState, useEffect } from 'react';
import { Subject, SubjectUnit, Flashcard, Task, SubjectId } from '../types';
import {
  Plus,
  Trash2,
  RotateCcw,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  Layers,
  Brain,
  Check,
  Pencil,
  AlertTriangle,
  X,
} from 'lucide-react';
import { sound } from '../utils/sound';

interface GradeRevisaoViewProps {
  subjects: Subject[];
  tasks: Task[];
  flashcards: Flashcard[];
  studentName: string;
  activeUnit: 1 | 2 | 3;
  onActiveUnitChange: (unit: 1 | 2 | 3) => void;
  onUpdateStudentName: (name: string) => void;
  onUpdateSubjects: (subjects: Subject[]) => void;
  onUpdateUnitTopic: (subjectId: string, unitNumber: 1 | 2 | 3, topic: string) => void;
  onDeleteSubject: (subjectId: SubjectId, cascadeDelete: boolean) => void;
  onResetDefaultSubjects: () => void;
  onAddFlashcard: (card: Flashcard) => void;
  onUpdateFlashcard: (card: Flashcard) => void;
  onDeleteFlashcard: (id: string) => void;
}

const UNIT_WEEK_LABELS: Record<1 | 2 | 3, string> = {
  1: 'Unidade 1 (Sem 1–2)',
  2: 'Unidade 2 (Sem 3–4)',
  3: 'Unidade 3 (Sem 5–6)',
};

interface UnitTopicFieldProps {
  subjectId: string;
  unit: SubjectUnit;
  isActiveUnit: boolean;
  onSelectUnit: (unitNumber: 1 | 2 | 3) => void;
  onSaveTopic: (subjectId: string, unitNumber: 1 | 2 | 3, topic: string) => void;
}

const UnitTopicField: React.FC<UnitTopicFieldProps> = ({
  subjectId,
  unit,
  isActiveUnit,
  onSelectUnit,
  onSaveTopic,
}) => {
  const [draftTopic, setDraftTopic] = useState(unit.topic);
  const [justSaved, setJustSaved] = useState(false);

  // Sync draft whenever the saved topic changes externally (e.g. reset defaults or backup import)
  useEffect(() => {
    setDraftTopic(unit.topic);
  }, [unit.topic]);

  const isDirty = draftTopic !== unit.topic;

  const handleSave = () => {
    const trimmed = draftTopic.trim();
    if (!trimmed) {
      setDraftTopic(unit.topic);
      return;
    }
    onSaveTopic(subjectId, unit.unitNumber, trimmed);
    setDraftTopic(trimmed);
    setJustSaved(true);
    sound.playStart();
    setTimeout(() => setJustSaved(false), 2000);
  };

  const handleCancel = () => {
    setDraftTopic(unit.topic);
  };

  const handleBlur = () => {
    // Discard unsaved edits if the user leaves the field without clicking Salvar
    if (draftTopic !== unit.topic) {
      setDraftTopic(unit.topic);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px]">
        <button
          type="button"
          onClick={() => onSelectUnit(unit.unitNumber)}
          title={`Definir Unidade ${unit.unitNumber} como ativa`}
          className={`font-mono transition-colors cursor-pointer ${
            isActiveUnit
              ? 'text-indigo-400 font-medium'
              : 'text-zinc-500 hover:text-zinc-300'
          }`}
        >
          {UNIT_WEEK_LABELS[unit.unitNumber]}
        </button>

        <div className="flex items-center gap-2">
          {justSaved && !isDirty && (
            <span className="text-[10px] font-mono text-indigo-400 inline-flex items-center gap-1">
              <Check className="w-3 h-3" />
              <span>Salvo</span>
            </span>
          )}
          {isActiveUnit && (
            <span className="text-[10px] font-mono text-indigo-400">Ativa</span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <input
          id={`${subjectId}-unit-${unit.unitNumber}`}
          type="text"
          value={draftTopic}
          onChange={(e) => {
            setDraftTopic(e.target.value);
            if (justSaved) setJustSaved(false);
          }}
          onBlur={handleBlur}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSave();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              handleCancel();
            }
          }}
          placeholder={`Assunto da Unidade ${unit.unitNumber}...`}
          aria-label={`Assunto da Unidade ${unit.unitNumber}`}
          className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none transition-colors border ${
            isDirty
              ? 'bg-[#121215] border-indigo-400 text-zinc-100'
              : isActiveUnit
              ? 'bg-indigo-600/10 border-indigo-500/50 focus:border-indigo-400'
              : 'bg-[#121215] border-zinc-800/80 focus:border-indigo-500'
          }`}
        />

        {isDirty && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleSave}
              title="Salvar novo assunto"
              className="inline-flex items-center gap-1 px-2 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-medium rounded-md transition-colors cursor-pointer"
            >
              <Check className="w-3 h-3" />
              <span>Salvar</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleCancel}
              title="Cancelar e reverter"
              className="inline-flex items-center gap-1 px-2 py-1.5 bg-[#121215] hover:bg-zinc-800 border border-zinc-800/80 text-zinc-400 hover:text-zinc-200 text-[11px] rounded-md transition-colors cursor-pointer"
            >
              <X className="w-3 h-3" />
              <span>Cancelar</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export const GradeRevisaoView: React.FC<GradeRevisaoViewProps> = ({
  subjects,
  tasks,
  flashcards,
  studentName,
  activeUnit,
  onActiveUnitChange,
  onUpdateStudentName,
  onUpdateSubjects,
  onUpdateUnitTopic,
  onDeleteSubject,
  onResetDefaultSubjects,
  onAddFlashcard,
  onUpdateFlashcard,
  onDeleteFlashcard,
}) => {
  // --- Subject Manager State ---
  const [showAddSubject, setShowAddSubject] = useState(false);
  const [newSubCode, setNewSubCode] = useState('');
  const [newSubName, setNewSubName] = useState('');
  const [newSubProfessor, setNewSubProfessor] = useState('');
  const [newUnit1Topic, setNewUnit1Topic] = useState('');
  const [newUnit2Topic, setNewUnit2Topic] = useState('');
  const [newUnit3Topic, setNewUnit3Topic] = useState('');

  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [editCode, setEditCode] = useState('');
  const [editName, setEditName] = useState('');
  const [editProfessor, setEditProfessor] = useState('');

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [cascadeDelete, setCascadeDelete] = useState(true);

  // --- Flashcards State ---
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showAddCard, setShowAddCard] = useState(false);

  const [cardSubjectId, setCardSubjectId] = useState<SubjectId>(subjects[0]?.id || 'geral');
  const [cardUnit, setCardUnit] = useState<1 | 2 | 3>(activeUnit);
  const [cardQuestion, setCardQuestion] = useState('');
  const [cardAnswer, setCardAnswer] = useState('');

  useEffect(() => {
    if (subjectFilter !== 'all' && !subjects.some((s) => s.id === subjectFilter)) {
      setSubjectFilter('all');
      setCurrentIndex(0);
    }
    if (subjects.length > 0 && !subjects.some((s) => s.id === cardSubjectId)) {
      setCardSubjectId(subjects[0].id);
    } else if (subjects.length === 0) {
      setCardSubjectId('geral');
    }
  }, [subjects, subjectFilter, cardSubjectId]);

  const handleAddSubject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubName.trim() || !newSubCode.trim()) return;

    const newSubject: Subject = {
      id: `sub-${Date.now()}`,
      name: newSubName.trim(),
      shortCode: newSubCode.trim().toUpperCase().slice(0, 5),
      color: 'cyan',
      accentHex: '#6366f1',
      professor: newSubProfessor.trim() || 'Docente Responsável',
      units: [
        {
          unitNumber: 1,
          topic: newUnit1Topic.trim() || 'Fundamentos e Conceitos Base',
        },
        {
          unitNumber: 2,
          topic: newUnit2Topic.trim() || 'Aplicação Prática e Estudo de Casos',
        },
        {
          unitNumber: 3,
          topic: newUnit3Topic.trim() || 'Aprofundamento e Consolidação',
        },
      ],
    };

    onUpdateSubjects([...subjects, newSubject]);
    setNewSubCode('');
    setNewSubName('');
    setNewSubProfessor('');
    setNewUnit1Topic('');
    setNewUnit2Topic('');
    setNewUnit3Topic('');
    setShowAddSubject(false);
    sound.playStart();
  };

  const startEditSubject = (sub: Subject) => {
    setEditingSubjectId(sub.id);
    setEditCode(sub.shortCode);
    setEditName(sub.name);
    setEditProfessor(sub.professor);
  };

  const saveEditSubject = (id: string) => {
    if (!editName.trim() || !editCode.trim()) return;
    onUpdateSubjects(
      subjects.map((s) =>
        s.id === id
          ? {
              ...s,
              shortCode: editCode.trim().toUpperCase().slice(0, 5),
              name: editName.trim(),
              professor: editProfessor.trim() || s.professor,
            }
          : s
      )
    );
    setEditingSubjectId(null);
  };

  const handleConfirmDeleteSubject = (id: string) => {
    sound.playPause();
    onDeleteSubject(id, cascadeDelete);
    setConfirmDeleteId(null);
  };

  // Flashcards filtering & navigation
  const filteredCards =
    subjectFilter === 'all'
      ? flashcards
      : flashcards.filter((c) => c.subjectId === subjectFilter);

  const safeIndex =
    filteredCards.length > 0 ? Math.min(currentIndex, filteredCards.length - 1) : 0;
  const activeCard = filteredCards[safeIndex] || null;
  const activeCardSubject = activeCard
    ? subjects.find((s) => s.id === activeCard.subjectId) || null
    : null;

  const handleNextCard = () => {
    if (filteredCards.length === 0) return;
    setIsFlipped(false);
    setCurrentIndex((prev) => (prev < filteredCards.length - 1 ? prev + 1 : 0));
  };

  const handlePrevCard = () => {
    if (filteredCards.length === 0) return;
    setIsFlipped(false);
    setCurrentIndex((prev) => (prev > 0 ? prev - 1 : filteredCards.length - 1));
  };

  const handleRateCard = (difficulty: 'easy' | 'medium' | 'hard') => {
    if (!activeCard) return;
    sound.playPause();
    onUpdateFlashcard({
      ...activeCard,
      difficulty,
      lastReviewed: new Date().toISOString(),
    });
    handleNextCard();
  };

  const handleCreateCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardQuestion.trim() || !cardAnswer.trim()) return;
    onAddFlashcard({
      id: `fc-${Date.now()}`,
      subjectId: cardSubjectId,
      unit: cardUnit,
      question: cardQuestion.trim(),
      answer: cardAnswer.trim(),
    });
    setCardQuestion('');
    setCardAnswer('');
    setShowAddCard(false);
    sound.playStart();
  };

  const getCadenceSlot = (index: number) => {
    if (index === 0) return 'Seg–Ter';
    if (index === 1) return 'Qua–Qui';
    if (index === 2) return 'Sex–Sáb';
    return 'Extra';
  };

  return (
    <div className="space-y-6">
      {/* 1. Subject Manager */}
      <section className="bg-[#121215] border border-zinc-800/80 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-zinc-800/80 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono text-indigo-400">
              <Layers className="w-3.5 h-3.5" />
              <span>GRADE DO BIMESTRE</span>
            </div>
            <h1 className="text-lg font-semibold text-zinc-100 font-display">
              Matérias & Assuntos das Unidades ({subjects.length})
            </h1>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Quick Unit Selector */}
            <div
              className="flex items-center gap-1 p-1 bg-[#09090B] border border-zinc-800/80 rounded-lg text-xs"
              role="group"
              aria-label="Unidade ativa de estudo"
            >
              <span className="px-2 text-[11px] font-mono text-zinc-500">Unidade:</span>
              {([1, 2, 3] as const).map((unitNum) => (
                <button
                  key={unitNum}
                  type="button"
                  onClick={() => onActiveUnitChange(unitNum)}
                  className={`px-2.5 py-1 rounded-md font-mono font-medium transition-colors cursor-pointer ${
                    activeUnit === unitNum
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
                  }`}
                >
                  U{unitNum}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={studentName}
              onChange={(e) => onUpdateStudentName(e.target.value)}
              placeholder="Seu nome no DevLog"
              aria-label="Nome do estudante"
              className="px-3 py-1.5 bg-[#09090B] border border-zinc-800/80 rounded-lg text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-indigo-500 w-40"
            />

            <button
              type="button"
              onClick={onResetDefaultSubjects}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white bg-[#09090B] hover:bg-zinc-800 border border-zinc-800/80 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 text-zinc-400" />
              <span>Restaurar Padrão</span>
            </button>

            <button
              type="button"
              onClick={() => setShowAddSubject(!showAddSubject)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nova Matéria</span>
            </button>
          </div>
        </div>

        {/* Inline Add Subject Form */}
        {showAddSubject && (
          <form
            onSubmit={handleAddSubject}
            className="p-4 bg-[#09090B] border border-zinc-800/80 rounded-xl space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="font-medium text-zinc-200">Adicionar disciplina e assuntos</span>
              <button
                type="button"
                onClick={() => setShowAddSubject(false)}
                className="text-zinc-500 hover:text-zinc-200 cursor-pointer"
              >
                Cancelar
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
              <input
                type="text"
                value={newSubCode}
                onChange={(e) => setNewSubCode(e.target.value)}
                placeholder="Sigla (ex: SO)"
                required
                className="sm:col-span-1 px-3 py-2 bg-[#121215] border border-zinc-800/80 rounded-lg font-mono text-zinc-100 uppercase focus:outline-none focus:border-indigo-500"
              />
              <input
                type="text"
                value={newSubName}
                onChange={(e) => setNewSubName(e.target.value)}
                placeholder="Nome da matéria (ex: Sistemas Operacionais)"
                required
                className="sm:col-span-3 px-3 py-2 bg-[#121215] border border-zinc-800/80 rounded-lg text-zinc-100 focus:outline-none focus:border-indigo-500"
              />
              <input
                type="text"
                value={newSubProfessor}
                onChange={(e) => setNewSubProfessor(e.target.value)}
                placeholder="Professor(a)"
                className="sm:col-span-2 px-3 py-2 bg-[#121215] border border-zinc-800/80 rounded-lg text-zinc-100 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={newUnit1Topic}
                onChange={(e) => setNewUnit1Topic(e.target.value)}
                placeholder="Assunto Unidade 1 (Sem 1–2)"
                className="px-3 py-2 bg-[#121215] border border-zinc-800/80 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
              />
              <input
                type="text"
                value={newUnit2Topic}
                onChange={(e) => setNewUnit2Topic(e.target.value)}
                placeholder="Assunto Unidade 2 (Sem 3–4)"
                className="px-3 py-2 bg-[#121215] border border-zinc-800/80 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
              />
              <input
                type="text"
                value={newUnit3Topic}
                onChange={(e) => setNewUnit3Topic(e.target.value)}
                placeholder="Assunto Unidade 3 (Sem 5–6)"
                className="px-3 py-2 bg-[#121215] border border-zinc-800/80 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-lg cursor-pointer"
              >
                Salvar Matéria
              </button>
            </div>
          </form>
        )}

        {/* Subjects List or Safe Empty State */}
        {subjects.length === 0 ? (
          <div className="py-12 px-4 text-center bg-[#09090B] border border-dashed border-zinc-800/80 rounded-xl space-y-3">
            <p className="text-sm font-medium text-zinc-200">
              Nenhuma matéria cadastrada na sua grade.
            </p>
            <p className="text-xs text-zinc-400 max-w-md mx-auto">
              Você pode adicionar novas disciplinas manualmente ou restaurar a grade padrão de
              Engenharia de Software EAD.
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAddSubject(true)}
                className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Adicionar Matéria
              </button>
              <button
                type="button"
                onClick={onResetDefaultSubjects}
                className="px-3.5 py-2 bg-[#121215] hover:bg-zinc-800 text-zinc-200 text-xs font-medium border border-zinc-800/80 rounded-lg cursor-pointer"
              >
                Restaurar Padrão
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {subjects.map((sub, idx) => {
              const subTasks = tasks.filter((t) => t.subjectId === sub.id);
              const subDonePts = subTasks
                .filter((t) => t.status === 'done')
                .reduce((a, t) => a + t.points, 0);
              const subTotalPts = subTasks.reduce((a, t) => a + t.points, 0);
              const isEditing = editingSubjectId === sub.id;
              const isConfirmingDelete = confirmDeleteId === sub.id;

              return (
                <div
                  key={sub.id}
                  className="bg-[#09090B] border border-zinc-800/80 rounded-xl p-4 flex flex-col justify-between space-y-4"
                >
                  {isEditing ? (
                    <div className="space-y-2.5 text-xs">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={editCode}
                          onChange={(e) => setEditCode(e.target.value)}
                          className="w-20 px-2.5 py-1.5 bg-[#121215] border border-zinc-800/80 rounded font-mono text-zinc-100 uppercase"
                        />
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="flex-1 px-2.5 py-1.5 bg-[#121215] border border-zinc-800/80 rounded text-zinc-100"
                        />
                      </div>
                      <input
                        type="text"
                        value={editProfessor}
                        onChange={(e) => setEditProfessor(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-[#121215] border border-zinc-800/80 rounded text-zinc-300"
                      />
                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setEditingSubjectId(null)}
                          className="px-2.5 py-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => saveEditSubject(sub.id)}
                          className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white font-medium rounded inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          <span>Salvar</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-3">
                        <div>
                          <div className="flex items-center justify-between text-xs mb-1.5">
                            <span className="font-mono text-indigo-400 font-medium">
                              {sub.shortCode} · {getCadenceSlot(idx)}
                            </span>
                            <span className="font-mono tabular-nums text-zinc-400">
                              {subDonePts}/{subTotalPts} pts
                            </span>
                          </div>

                          <h3 className="text-sm font-semibold text-zinc-100 font-display">
                            {sub.name}
                          </h3>
                          <p className="text-xs text-zinc-400 mt-0.5">{sub.professor}</p>
                        </div>

                        {/* Draft-controlled Unit Topic Editors (Save & Cancel/Rollback) */}
                        <div className="space-y-2.5 pt-1">
                          {sub.units.map((u) => (
                            <UnitTopicField
                              key={u.unitNumber}
                              subjectId={sub.id}
                              unit={u}
                              isActiveUnit={activeUnit === u.unitNumber}
                              onSelectUnit={onActiveUnitChange}
                              onSaveTopic={onUpdateUnitTopic}
                            />
                          ))}
                        </div>
                      </div>

                      {/* Subject Footer Actions or Delete Confirmation */}
                      {isConfirmingDelete ? (
                        <div className="p-3 bg-red-950/30 border border-red-900/60 rounded-lg space-y-2.5 text-xs">
                          <div className="flex items-center gap-1.5 text-red-300 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>Apagar "{sub.shortCode}"?</span>
                          </div>
                          <label className="flex items-start gap-2 text-[11px] text-zinc-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={cascadeDelete}
                              onChange={(e) => setCascadeDelete(e.target.checked)}
                              className="mt-0.5 rounded border-zinc-700 text-red-500 focus:ring-0 bg-zinc-900"
                            />
                            <span>Remover tarefas e notas vinculadas</span>
                          </label>
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleConfirmDeleteSubject(sub.id)}
                              className="px-2.5 py-1 bg-red-600 hover:bg-red-500 text-white font-medium rounded cursor-pointer"
                            >
                              Confirmar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="pt-3 border-t border-zinc-800/80 flex items-center justify-between text-xs">
                          <button
                            type="button"
                            onClick={() => startEditSubject(sub)}
                            className="inline-flex items-center gap-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Editar dados</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(sub.id)}
                            className="inline-flex items-center gap-1 text-zinc-400 hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Apagar</span>
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. Flashcards Deck (Semana 7) */}
      <section className="bg-[#121215] border border-zinc-800/80 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800/80 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono text-indigo-400">
              <Brain className="w-3.5 h-3.5" />
              <span>REVISÃO ATIVA · SEMANA 7</span>
            </div>
            <h2 className="text-lg font-semibold text-zinc-100 font-display">
              Deck de Flashcards
            </h2>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={subjectFilter}
              onChange={(e) => {
                setSubjectFilter(e.target.value);
                setCurrentIndex(0);
                setIsFlipped(false);
              }}
              className="px-3 py-1.5 bg-[#09090B] border border-zinc-800/80 rounded-lg text-xs text-zinc-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
              aria-label="Filtrar flashcards por matéria"
            >
              <option value="all">Todas as matérias ({flashcards.length})</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shortCode} · {s.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowAddCard(!showAddCard)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Novo Card</span>
            </button>
          </div>
        </div>

        {/* Add Flashcard Inline Form */}
        {showAddCard && (
          <form
            onSubmit={handleCreateCard}
            className="p-4 bg-[#09090B] border border-zinc-800/80 rounded-xl space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="font-medium text-zinc-200">Criar novo flashcard</span>
              <button
                type="button"
                onClick={() => setShowAddCard(false)}
                className="text-zinc-500 hover:text-zinc-200 cursor-pointer"
              >
                Cancelar
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={cardSubjectId}
                onChange={(e) => setCardSubjectId(e.target.value)}
                className="px-3 py-2 bg-[#121215] border border-zinc-800/80 rounded-lg text-zinc-100"
              >
                {subjects.length === 0 ? (
                  <option value="geral">Estudo Geral</option>
                ) : (
                  subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shortCode} · {s.name}
                    </option>
                  ))
                )}
              </select>

              <select
                value={cardUnit}
                onChange={(e) => setCardUnit(Number(e.target.value) as 1 | 2 | 3)}
                className="px-3 py-2 bg-[#121215] border border-zinc-800/80 rounded-lg text-zinc-100 font-mono"
              >
                <option value={1}>Unidade 1</option>
                <option value={2}>Unidade 2</option>
                <option value={3}>Unidade 3</option>
              </select>
            </div>

            <textarea
              value={cardQuestion}
              onChange={(e) => setCardQuestion(e.target.value)}
              placeholder="Pergunta conceitual..."
              rows={2}
              required
              className="w-full px-3 py-2 bg-[#121215] border border-zinc-800/80 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
            />
            <textarea
              value={cardAnswer}
              onChange={(e) => setCardAnswer(e.target.value)}
              placeholder="Resposta objetiva..."
              rows={3}
              required
              className="w-full px-3 py-2 bg-[#121215] border border-zinc-800/80 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
            />

            <div className="flex justify-end">
              <button
                type="submit"
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-lg cursor-pointer"
              >
                Salvar Flashcard
              </button>
            </div>
          </form>
        )}

        {/* Active Flashcard */}
        {activeCard ? (
          <div className="max-w-2xl mx-auto space-y-4">
            <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
              <span>
                Card{' '}
                <strong className="text-zinc-100 tabular-nums">{safeIndex + 1}</strong> /{' '}
                <span className="tabular-nums">{filteredCards.length}</span>
              </span>
              <button
                type="button"
                onClick={() => onDeleteFlashcard(activeCard.id)}
                className="inline-flex items-center gap-1 text-zinc-500 hover:text-red-400 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Excluir card</span>
              </button>
            </div>

            <div
              onClick={() => setIsFlipped(!isFlipped)}
              className="min-h-[260px] bg-[#09090B] border border-zinc-800/80 hover:border-zinc-700 rounded-xl p-6 sm:p-8 flex flex-col justify-between cursor-pointer transition-colors select-none"
            >
              <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
                <span>
                  {activeCardSubject ? activeCardSubject.shortCode : 'GERAL'} · Unidade{' '}
                  {activeCard.unit}
                </span>
                <span className="inline-flex items-center gap-1 text-indigo-400">
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>{isFlipped ? 'Ver pergunta' : 'Virar resposta'}</span>
                </span>
              </div>

              <div className="my-auto py-6 text-center space-y-2">
                <span className="text-[11px] font-mono text-zinc-500 block">
                  {isFlipped ? 'RESPOSTA' : 'PERGUNTA'}
                </span>
                {isFlipped ? (
                  <p className="text-sm sm:text-base text-zinc-200 leading-relaxed max-w-xl mx-auto">
                    {activeCard.answer}
                  </p>
                ) : (
                  <h3 className="text-base sm:text-lg font-semibold text-zinc-100 font-display leading-snug max-w-xl mx-auto">
                    {activeCard.question}
                  </h3>
                )}
              </div>

              <div className="flex items-center justify-between text-xs font-mono text-zinc-500 pt-3 border-t border-zinc-800/80">
                <span>{isFlipped ? 'Avalie seu recall abaixo' : 'Clique no card para revelar'}</span>
                {activeCard.difficulty && <span>Nível: {activeCard.difficulty}</span>}
              </div>
            </div>

            {isFlipped && (
              <div className="p-3.5 bg-[#09090B] border border-zinc-800/80 rounded-xl flex flex-col sm:flex-row items-center justify-between gap-3">
                <span className="text-xs text-zinc-400">Como foi a lembrança?</span>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => handleRateCard('hard')}
                    className="px-3 py-1.5 bg-[#121215] hover:bg-zinc-800 border border-zinc-800/80 text-zinc-200 rounded-lg cursor-pointer"
                  >
                    Difícil
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRateCard('medium')}
                    className="px-3 py-1.5 bg-[#121215] hover:bg-zinc-800 border border-zinc-800/80 text-zinc-200 rounded-lg cursor-pointer"
                  >
                    Bom
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRateCard('easy')}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-medium rounded-lg cursor-pointer"
                  >
                    Fácil
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={handlePrevCard}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#09090B] hover:bg-zinc-900 text-zinc-300 text-xs rounded-lg border border-zinc-800/80 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Anterior</span>
              </button>
              <button
                type="button"
                onClick={handleNextCard}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#09090B] hover:bg-zinc-900 text-zinc-300 text-xs rounded-lg border border-zinc-800/80 cursor-pointer"
              >
                <span>Próximo</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : (
          <div className="py-12 text-center bg-[#09090B] border border-dashed border-zinc-800/80 rounded-xl text-xs text-zinc-400">
            Nenhum flashcard encontrado para este filtro.
          </div>
        )}
      </section>
    </div>
  );
};
