import React, { useState, useEffect } from 'react';
import { Task, AcceptanceCriterion } from '../types';
import { GitCommit, CheckSquare, X, ExternalLink, ShieldCheck, AlertCircle } from 'lucide-react';
import { sound } from '../utils/sound';
import { isSafeHttpUrl } from '../utils/security';

interface DefinitionOfDoneModalProps {
  task: Task | null;
  isOpen: boolean;
  onClose: () => void;
  onConfirmDone: (
    taskId: string,
    commitHash: string | undefined,
    repoUrl: string | undefined,
    updatedCriteria: AcceptanceCriterion[]
  ) => void;
}

export const DefinitionOfDoneModal: React.FC<DefinitionOfDoneModalProps> = ({
  task,
  isOpen,
  onClose,
  onConfirmDone,
}) => {
  const [commitInput, setCommitInput] = useState('');
  const [repoInput, setRepoInput] = useState('');
  const [criteria, setCriteria] = useState<AcceptanceCriterion[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (task && isOpen) {
      setCommitInput(task.gitCommitHash || '');
      setRepoInput(task.gitRepoUrl || '');
      setCriteria(task.acceptanceCriteria || []);
      setError(null);
    }
  }, [task, isOpen]);

  if (!isOpen || !task) return null;

  const requiresGit = task.requiresGit === true;

  const toggleCriterion = (id: string) => {
    setCriteria((prev) =>
      prev.map((c) => (c.id === id ? { ...c, done: !c.done } : c))
    );
  };

  const handleConfirm = () => {
    if (requiresGit) {
      const trimmedCommit = commitInput.trim();
      const trimmedRepo = repoInput.trim();

      if (!trimmedCommit && !trimmedRepo) {
        setError(
          'Informe o Commit Hash (ex: 8f9c2d1) ou a URL do repositório/commit no GitHub para concluir esta tarefa de código.'
        );
        return;
      }

      if (trimmedRepo && !isSafeHttpUrl(trimmedRepo)) {
        setError('Informe uma URL válida iniciando com https:// ou http://.');
        return;
      }

      const effectiveCommit = trimmedCommit || trimmedRepo;
      sound.playCommitCelebration();
      onConfirmDone(task.id, effectiveCommit, trimmedRepo || undefined, criteria);
      onClose();
      return;
    }

    sound.playStart();
    onConfirmDone(task.id, undefined, undefined, criteria);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
      <div className="w-full max-w-lg bg-[#121215] border border-zinc-800/80 rounded-xl p-6 text-zinc-100 space-y-5 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-zinc-800/80 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono text-indigo-400">
              <ShieldCheck className="w-4 h-4" />
              <span>DEFINITION OF DONE</span>
            </div>
            <h3 className="text-base font-semibold text-zinc-100 font-display">
              {requiresGit ? 'Validar Entrega no GitHub' : 'Concluir Atividade'}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-100 p-1.5 rounded-lg hover:bg-zinc-800/70 transition-colors cursor-pointer"
            aria-label="Fechar modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Task summary */}
        <div className="bg-[#09090B] p-3.5 rounded-lg border border-zinc-800/80 space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono text-zinc-400">
            <span>
              {task.tag === 'teoria'
                ? 'EAD Teoria'
                : task.tag === 'curso'
                ? 'Curso Livre'
                : task.tag === 'revisao'
                ? 'Revisão Ativa'
                : 'Prática / Git'}
            </span>
            {task.unitNumber && (
              <>
                <span>·</span>
                <span>U{task.unitNumber}</span>
              </>
            )}
            <span>·</span>
            <span className="tabular-nums text-indigo-400">{task.points} pts</span>
          </div>
          <p className="text-sm font-medium text-zinc-100">{task.title}</p>
        </div>

        {/* Acceptance Criteria Checklist */}
        {criteria.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
              <CheckSquare className="w-3.5 h-3.5 text-indigo-400" />
              <span>Critérios de aceite</span>
            </div>
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
              {criteria.map((c) => (
                <label
                  key={c.id}
                  className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[#09090B] border border-zinc-800/80 hover:border-zinc-700 cursor-pointer text-xs"
                >
                  <input
                    type="checkbox"
                    checked={c.done}
                    onChange={() => toggleCriterion(c.id)}
                    className="mt-0.5 rounded border-zinc-700 text-indigo-500 focus:ring-0 bg-zinc-900"
                  />
                  <span className={c.done ? 'line-through text-zinc-500' : 'text-zinc-200'}>
                    {c.text}
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Git Validation Fields (ONLY when requiresGit === true) */}
        {requiresGit ? (
          <>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                <GitCommit className="w-3.5 h-3.5 text-indigo-400" />
                <span>Commit Hash ou identificador no Git *</span>
              </label>
              <input
                type="text"
                value={commitInput}
                onChange={(e) => {
                  setCommitInput(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Ex: 8f9c2d1 ou https://github.com/usuario/repo/commit/..."
                className="w-full px-3 py-2 bg-[#09090B] border border-zinc-800/80 rounded-lg text-xs font-mono text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
              />
              <p className="text-xs text-zinc-400">
                Tarefas de código exigem registro versionado antes de ir para Concluído.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
                <span>URL do Repositório GitHub (opcional se o hash foi informado)</span>
              </label>
              <input
                type="url"
                value={repoInput}
                onChange={(e) => {
                  setRepoInput(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="https://github.com/usuario/projeto"
                className="w-full px-3 py-2 bg-[#09090B] border border-zinc-800/80 rounded-lg text-xs font-mono text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </>
        ) : (
          <p className="text-xs text-zinc-400 bg-[#09090B] border border-zinc-800/80 rounded-lg p-3">
            Atividade conceitual ou de documentação: não exige commit ou repositório no GitHub para
            conclusão.
          </p>
        )}

        {error && (
          <div className="p-3 rounded-lg bg-red-950/40 border border-red-900/70 text-red-300 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-zinc-800/80">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-zinc-400 hover:text-zinc-100 rounded-lg hover:bg-zinc-800/60 transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{requiresGit ? 'Validar & Concluir' : 'Concluir Tarefa'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
