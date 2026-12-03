import React, { useState, useEffect } from 'react';
import { Subject, Task, TaskTag, ColumnId, SubjectId } from '../types';
import { X, Trash2, CheckSquare, GitCommit } from 'lucide-react';
import { sound } from '../utils/sound';

interface NewTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  subjects: Subject[];
  currentWeek: number;
  activeUnit: 1 | 2 | 3;
  onAddTask: (task: Omit<Task, 'id' | 'createdAt'>) => void;
}

export const NewTaskModal: React.FC<NewTaskModalProps> = ({
  isOpen,
  onClose,
  subjects,
  currentWeek,
  activeUnit,
  onAddTask,
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subjectId, setSubjectId] = useState<SubjectId>(subjects[0]?.id || 'geral');
  const [week, setWeek] = useState<number>(currentWeek);
  const [unitNumber, setUnitNumber] = useState<1 | 2 | 3>(activeUnit);
  const [tag, setTag] = useState<TaskTag>('pratica');
  const [requiresGit, setRequiresGit] = useState<boolean>(true);
  const [points, setPoints] = useState<1 | 2 | 3 | 5>(3);
  const [status, setStatus] = useState<ColumnId>('todo');
  const [criteria, setCriteria] = useState<string[]>([
    'Aplicar os conceitos da unidade com clareza',
    'Validar entregável antes de concluir',
  ]);
  const [newCriterionText, setNewCriterionText] = useState('');

  useEffect(() => {
    if (isOpen) {
      setTitle('');
      setDescription('');
      setSubjectId(subjects[0]?.id || 'geral');
      setWeek(currentWeek);
      setUnitNumber(activeUnit);
      setTag('pratica');
      setRequiresGit(true);
      setPoints(3);
      setStatus('todo');
      setCriteria([
        'Aplicar os conceitos da unidade com clareza',
        'Validar entregável antes de concluir',
      ]);
      setNewCriterionText('');
    }
  }, [isOpen, subjects, currentWeek, activeUnit]);

  if (!isOpen) return null;

  const handleTagChange = (newTag: TaskTag) => {
    setTag(newTag);
    if (newTag === 'teoria' || newTag === 'revisao') {
      setRequiresGit(false);
    } else if (newTag === 'pratica') {
      setRequiresGit(true);
    }
  };

  const handleAddCriterion = () => {
    if (!newCriterionText.trim()) return;
    setCriteria((prev) => [...prev, newCriterionText.trim()]);
    setNewCriterionText('');
  };

  const handleRemoveCriterion = (index: number) => {
    setCriteria((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    sound.playStart();
    onAddTask({
      title: title.trim(),
      description: description.trim(),
      subjectId,
      week,
      unitNumber,
      tag,
      points,
      status,
      requiresGit,
      acceptanceCriteria: criteria.map((c, i) => ({
        id: `ac-custom-${Date.now()}-${i}`,
        text: c,
        done: false,
      })),
    });

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
      <div className="w-full max-w-lg bg-[#121215] border border-zinc-800/80 rounded-xl p-6 space-y-5 max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="flex items-start justify-between border-b border-zinc-800/80 pb-4">
          <div>
            <h3 className="text-base font-semibold text-zinc-100 font-display">
              Nova Tarefa
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Adicione um item prático ou conceitual ao seu quadro pessoal.
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-100 p-1.5 rounded-lg hover:bg-zinc-800/70 transition-colors cursor-pointer"
            aria-label="Fechar modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="space-y-1.5">
            <label className="font-medium text-zinc-300 block">Título da tarefa *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Implementar migração Prisma ou Modelar Diagrama ER"
              required
              className="w-full px-3 py-2 bg-[#09090B] border border-zinc-800/80 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="font-medium text-zinc-300 block">Descrição / escopo</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contexto teórico, requisitos ou entregável..."
              rows={3}
              className="w-full px-3 py-2 bg-[#09090B] border border-zinc-800/80 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="font-medium text-zinc-300 block">Matéria</label>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full px-2.5 py-2 bg-[#09090B] border border-zinc-800/80 rounded-lg text-zinc-100 focus:outline-none focus:border-indigo-500"
              >
                {subjects.length === 0 ? (
                  <option value="geral">Estudo Geral / Portfólio</option>
                ) : (
                  <>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.shortCode} · {s.name}
                      </option>
                    ))}
                    <option value="geral">Estudo Geral / Portfólio</option>
                  </>
                )}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="font-medium text-zinc-300 block">Categoria</label>
              <select
                value={tag}
                onChange={(e) => handleTagChange(e.target.value as TaskTag)}
                className="w-full px-2.5 py-2 bg-[#09090B] border border-zinc-800/80 rounded-lg text-zinc-100 focus:outline-none focus:border-indigo-500"
              >
                <option value="teoria">EAD Teoria</option>
                <option value="curso">Curso Livre / Stack</option>
                <option value="pratica">Prática / GitHub</option>
                <option value="revisao">Revisão Ativa</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="space-y-1.5">
              <label className="font-medium text-zinc-300 block">Unidade</label>
              <select
                value={unitNumber}
                onChange={(e) => setUnitNumber(Number(e.target.value) as 1 | 2 | 3)}
                className="w-full px-2.5 py-2 bg-[#09090B] border border-zinc-800/80 rounded-lg text-zinc-100 font-mono focus:outline-none focus:border-indigo-500"
              >
                <option value={1}>U1</option>
                <option value={2}>U2</option>
                <option value={3}>U3</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="font-medium text-zinc-300 block">Pontos</label>
              <select
                value={points}
                onChange={(e) => setPoints(Number(e.target.value) as 1 | 2 | 3 | 5)}
                className="w-full px-2.5 py-2 bg-[#09090B] border border-zinc-800/80 rounded-lg text-zinc-100 font-mono focus:outline-none focus:border-indigo-500"
              >
                <option value={1}>1 pt</option>
                <option value={2}>2 pts</option>
                <option value={3}>3 pts</option>
                <option value={5}>5 pts</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="font-medium text-zinc-300 block">Semana</label>
              <select
                value={week}
                onChange={(e) => setWeek(Number(e.target.value))}
                className="w-full px-2.5 py-2 bg-[#09090B] border border-zinc-800/80 rounded-lg text-zinc-100 font-mono focus:outline-none focus:border-indigo-500"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((w) => (
                  <option key={w} value={w}>
                    Sem {w}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="font-medium text-zinc-300 block">Coluna</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ColumnId)}
                className="w-full px-2.5 py-2 bg-[#09090B] border border-zinc-800/80 rounded-lg text-zinc-100 focus:outline-none focus:border-indigo-500"
              >
                <option value="todo">A Fazer</option>
                <option value="in_progress">Em Andamento</option>
                <option value="review">Validar no Git</option>
              </select>
            </div>
          </div>

          {/* Git requirement toggle */}
          <label className="flex items-start gap-2.5 p-3 bg-[#09090B] border border-zinc-800/80 rounded-lg cursor-pointer">
            <input
              type="checkbox"
              checked={requiresGit}
              onChange={(e) => setRequiresGit(e.target.checked)}
              className="mt-0.5 rounded border-zinc-700 text-indigo-500 focus:ring-0 bg-zinc-900"
            />
            <div className="space-y-0.5">
              <span className="font-medium text-zinc-200 inline-flex items-center gap-1.5">
                <GitCommit className="w-3.5 h-3.5 text-indigo-400" />
                <span>Exige Commit Hash / URL do GitHub para concluir</span>
              </span>
              <p className="text-[11px] text-zinc-500">
                Desmarque para tarefas conceituais, diagramas, fichamentos ou estudo de caso.
              </p>
            </div>
          </label>

          <div className="space-y-2 pt-2 border-t border-zinc-800/80">
            <label className="font-medium text-zinc-300 flex items-center gap-1.5">
              <CheckSquare className="w-3.5 h-3.5 text-indigo-400" />
              <span>Critérios de aceite</span>
            </label>

            <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
              {criteria.map((c, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#09090B] rounded-lg border border-zinc-800/80"
                >
                  <span className="text-zinc-300 truncate">{c}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveCriterion(idx)}
                    className="text-zinc-500 hover:text-red-400 p-1 cursor-pointer"
                    aria-label="Remover critério"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newCriterionText}
                onChange={(e) => setNewCriterionText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCriterion();
                  }
                }}
                placeholder="Adicionar critério testável..."
                className="flex-1 px-3 py-1.5 bg-[#09090B] border border-zinc-800/80 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                onClick={handleAddCriterion}
                className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 rounded-lg font-medium cursor-pointer"
              >
                Adicionar
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-zinc-800/80">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-zinc-400 hover:text-zinc-100 rounded-lg hover:bg-zinc-800/60 transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-lg transition-colors cursor-pointer"
            >
              Criar Tarefa
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
