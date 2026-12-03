import React, { useState, useEffect } from 'react';
import {
  Subject,
  QuizDifficulty,
  QuizQuestion,
  ActiveReviewSession,
} from '../types';
import { generateUnitReviewQuiz, gradeOpenEndedAnswer } from '../utils/gemini';
import {
  Sparkles,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  XCircle,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Send,
  Check,
  Award,
  ArrowRight,
  MessageSquareText,
} from 'lucide-react';
import { sound } from '../utils/sound';

interface UnitReviewPanelProps {
  subject: Subject;
  unitNumber: 1 | 2 | 3;
  topic: string;
  activeReviewSession: ActiveReviewSession | null;
  onUpdateReviewSession: (session: ActiveReviewSession | null) => void;
  onCompleteSession: (completedSession: ActiveReviewSession, averageScore: number) => void;
  onSendToDevLog: (title: string, markdownContent: string, tags: string[]) => void;
  onNavigateToQuadro: () => void;
}

const DIFFICULTY_OPTIONS: { value: QuizDifficulty; label: string }[] = [
  { value: 'iniciante', label: 'Iniciante' },
  { value: 'intermediario', label: 'Intermediário' },
  { value: 'avancado', label: 'Avançado' },
];

const QUESTION_COUNTS: (3 | 5 | 8)[] = [3, 5, 8];

export function isQuestionAnswered(q: QuizQuestion): boolean {
  if (q.type === 'multiple_choice') {
    return typeof q.userSelectedOption === 'number';
  }
  return Boolean(q.aiFeedback);
}

export function computeSessionScore(questions: QuizQuestion[]): number {
  if (!Array.isArray(questions) || questions.length === 0) return 0;
  const sum = questions.reduce((acc, q) => {
    if (q.type === 'multiple_choice') {
      return acc + (q.userSelectedOption === q.correctOptionIndex ? 100 : 0);
    }
    return acc + (q.aiFeedback?.score ?? 0);
  }, 0);
  return Math.round(sum / questions.length);
}

export const UnitReviewPanel: React.FC<UnitReviewPanelProps> = ({
  subject,
  unitNumber,
  topic,
  activeReviewSession,
  onUpdateReviewSession,
  onCompleteSession,
  onSendToDevLog,
  onNavigateToQuadro,
}) => {
  const [difficulty, setDifficulty] = useState<QuizDifficulty>('intermediario');
  const [questionCount, setQuestionCount] = useState<3 | 5 | 8>(3);
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);

  const [currentIdx, setCurrentIdx] = useState(0);
  const [openAnswerDraft, setOpenAnswerDraft] = useState('');
  const [gradingQuestionId, setGradingQuestionId] = useState<string | null>(null);
  const [gradeError, setGradeError] = useState<string | null>(null);
  const [sentToDevLogMap, setSentToDevLogMap] = useState<Record<string, boolean>>({});

  const sessionMatchesCurrent = Boolean(
    activeReviewSession &&
      activeReviewSession.subjectId === subject.id &&
      activeReviewSession.unitNumber === unitNumber &&
      activeReviewSession.topic === topic
  );

  const currentSession = sessionMatchesCurrent ? activeReviewSession : null;
  const questions = Array.isArray(currentSession?.questions) ? currentSession.questions : [];
  const safeIdx = questions.length > 0 ? Math.min(currentIdx, questions.length - 1) : 0;
  const activeQuestion = questions[safeIdx] || null;

  useEffect(() => {
    setCurrentIdx(0);
    setGradeError(null);
    setGenerateError(null);
  }, [currentSession?.id]);

  useEffect(() => {
    if (activeQuestion && activeQuestion.type === 'open_ended') {
      setOpenAnswerDraft(activeQuestion.userWrittenAnswer || '');
    } else {
      setOpenAnswerDraft('');
    }
    setGradeError(null);
  }, [activeQuestion?.id]);

  const handleGenerateSession = async () => {
    const cleanTopic = topic.trim();
    if (!cleanTopic) {
      setGenerateError(
        `Cadastre o assunto da Unidade ${unitNumber} em "Grade & Revisão" antes de iniciar.`
      );
      return;
    }

    setGenerating(true);
    setGenerateError(null);

    try {
      const result = await generateUnitReviewQuiz({
        subjectName: subject.name,
        unitNumber,
        topic: cleanTopic,
        difficulty,
        questionCount,
      });

      const newSession: ActiveReviewSession = {
        id: `rev-${Date.now()}`,
        subjectId: subject.id,
        unitNumber,
        topic: cleanTopic,
        difficulty,
        questions: result.questions,
        completed: false,
        createdAt: new Date().toISOString(),
        source: result.source,
      };

      onUpdateReviewSession(newSession);
      setCurrentIdx(0);
      setSentToDevLogMap({});
      sound.playStart();
    } catch (err: unknown) {
      setGenerateError(
        err instanceof Error
          ? err.message
          : 'Não foi possível gerar a sessão de Perguntas & Respostas.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const applyUpdatedQuestions = (updatedQuestions: QuizQuestion[]) => {
    if (!currentSession) return;
    const allAnswered =
      updatedQuestions.length > 0 && updatedQuestions.every(isQuestionAnswered);
    const wasCompleted = currentSession.completed;

    const updatedSession: ActiveReviewSession = {
      ...currentSession,
      questions: updatedQuestions,
      completed: allAnswered,
    };

    onUpdateReviewSession(updatedSession);

    if (allAnswered && !wasCompleted) {
      const avgScore = computeSessionScore(updatedQuestions);
      sound.playCommitCelebration();
      onCompleteSession(updatedSession, avgScore);
    }
  };

  const handleSelectOption = (optionIndex: number) => {
    if (!currentSession || !activeQuestion || activeQuestion.type !== 'multiple_choice') return;
    if (typeof activeQuestion.userSelectedOption === 'number') return;

    const isCorrect = optionIndex === activeQuestion.correctOptionIndex;
    if (isCorrect) {
      sound.playStart();
    } else {
      sound.playPause();
    }

    const updated = questions.map((q) =>
      q.id === activeQuestion.id ? { ...q, userSelectedOption: optionIndex } : q
    );
    applyUpdatedQuestions(updated);
  };

  const handleGradeOpenAnswer = async () => {
    if (!currentSession || !activeQuestion || activeQuestion.type !== 'open_ended') return;
    const trimmed = openAnswerDraft.trim();
    if (!trimmed) {
      setGradeError('Escreva sua explicação com suas próprias palavras antes de avaliar.');
      return;
    }

    setGradingQuestionId(activeQuestion.id);
    setGradeError(null);

    try {
      const feedback = await gradeOpenEndedAnswer({
        topic: currentSession.topic,
        question: activeQuestion.question,
        expectedKeyPoints: Array.isArray(activeQuestion.expectedKeyPoints)
          ? activeQuestion.expectedKeyPoints
          : [],
        userAnswer: trimmed,
      });

      const updated = questions.map((q) =>
        q.id === activeQuestion.id
          ? {
              ...q,
              userWrittenAnswer: trimmed,
              aiFeedback: feedback,
            }
          : q
      );

      if (feedback.score >= 70) {
        sound.playStart();
      } else {
        sound.playPause();
      }

      applyUpdatedQuestions(updated);
    } catch (err: unknown) {
      setGradeError(
        err instanceof Error ? err.message : 'Falha ao avaliar sua resposta com a IA.'
      );
    } finally {
      setGradingQuestionId(null);
    }
  };

  const handleSendOpenSummaryToDevLog = (q: QuizQuestion) => {
    if (!q.aiFeedback || !currentSession) return;

    const markdown = `### Revisão Ativa · ${subject.shortCode} (Unidade ${currentSession.unitNumber})
**Tema:** ${currentSession.topic}

#### Pergunta
${q.question}

#### Síntese Ideal (NotebookLM)
${q.aiFeedback.idealAnswer}

#### Minha Resposta (${q.aiFeedback.score}/100)
${q.userWrittenAnswer || openAnswerDraft}

#### Pontos para Reforçar
- **Pontos fortes:** ${q.aiFeedback.strengths}
- **Atenção:** ${q.aiFeedback.missing}`;

    onSendToDevLog(
      `Revisão U${currentSession.unitNumber}: ${q.question.slice(0, 56)}`,
      markdown,
      ['Revisão Ativa', `U${currentSession.unitNumber}`, subject.shortCode]
    );
    setSentToDevLogMap((prev) => ({ ...prev, [q.id]: true }));
    sound.playStart();
  };

  const answeredCount = questions.filter(isQuestionAnswered).length;
  const currentScore =
    answeredCount > 0
      ? Math.round(
          questions.filter(isQuestionAnswered).reduce((acc, q) => {
            if (q.type === 'multiple_choice') {
              return acc + (q.userSelectedOption === q.correctOptionIndex ? 100 : 0);
            }
            return acc + (q.aiFeedback?.score ?? 0);
          }, 0) / answeredCount
        )
      : 0;

  const activeOptions = Array.isArray(activeQuestion?.options) ? activeQuestion.options : [];
  const activeKeyPoints = Array.isArray(activeQuestion?.expectedKeyPoints)
    ? activeQuestion.expectedKeyPoints
    : [];

  return (
    <div className="pt-5 border-t border-zinc-800/80 space-y-5">
      {/* Header & NotebookLM Configurator */}
      <div className="bg-[#09090B] border border-zinc-800/80 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono text-indigo-400">
              <MessageSquareText className="w-3.5 h-3.5" />
              <span>REVISÃO ATIVA · PERGUNTAS & RESPOSTAS</span>
            </div>
            <h3 className="text-sm sm:text-base font-semibold text-zinc-100 font-display">
              {subject.shortCode} · Unidade {unitNumber}: {topic || 'Sem assunto cadastrado'}
            </h3>
            <p className="text-xs text-zinc-400">
              Sessão rápida (3 questões por padrão) intercalando múltipla escolha e dissertativa
              livre.
            </p>
          </div>

          {/* Controls: Level + Quantity + Generate */}
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <div
              className="flex items-center p-0.5 bg-[#121215] border border-zinc-800/80 rounded-lg"
              role="group"
              aria-label="Nível de dificuldade"
            >
              {DIFFICULTY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDifficulty(opt.value)}
                  className={`px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                    difficulty === opt.value
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div
              className="flex items-center p-0.5 bg-[#121215] border border-zinc-800/80 rounded-lg font-mono"
              role="group"
              aria-label="Quantidade de questões"
            >
              {QUESTION_COUNTS.map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => setQuestionCount(count)}
                  className={`px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                    questionCount === count
                      ? 'bg-zinc-800 text-zinc-100 font-medium'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {count}q
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleGenerateSession}
              disabled={generating}
              className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {generating ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Gerando sessão...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Gerar Sessão de Perguntas & Respostas</span>
                </>
              )}
            </button>
          </div>
        </div>

        {generateError && (
          <div className="p-3 rounded-lg bg-red-950/40 border border-red-900/70 text-red-300 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{generateError}</span>
          </div>
        )}
      </div>

      {/* Interactive Q&A Session Card */}
      {currentSession && activeQuestion ? (
        <div className="bg-[#09090B] border border-zinc-800/80 rounded-xl p-5 space-y-5">
          {/* Progress Bar + Question Stepper */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-800/80">
            <div className="flex items-center gap-1.5 flex-wrap">
              {questions.map((q, idx) => {
                const answered = isQuestionAnswered(q);
                const isActive = idx === safeIdx;
                const isOk =
                  q.type === 'multiple_choice'
                    ? q.userSelectedOption === q.correctOptionIndex
                    : (q.aiFeedback?.score ?? 0) >= 70;

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIdx(idx)}
                    className={`w-7 h-7 rounded-md text-xs font-mono tabular-nums border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-indigo-600 border-indigo-500 text-white font-semibold'
                        : answered
                        ? isOk
                          ? 'bg-emerald-950/40 border-emerald-700/60 text-emerald-300'
                          : 'bg-rose-950/40 border-rose-800/60 text-rose-300'
                        : 'bg-[#121215] border-zinc-800/80 text-zinc-400 hover:text-zinc-200'
                    }`}
                    title={`Questão ${idx + 1}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-3 text-xs font-mono text-zinc-400 flex-wrap">
              {currentSession.source === 'local-fallback' && (
                <span className="text-[11px] text-zinc-500">modo local</span>
              )}
              <span>
                Respondidas:{' '}
                <strong className="text-zinc-100 tabular-nums">
                  {answeredCount}/{questions.length}
                </strong>
              </span>
              {answeredCount > 0 && (
                <>
                  <span>·</span>
                  <span>
                    Média:{' '}
                    <strong className="text-indigo-400 tabular-nums">{currentScore}%</strong>
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Question Metadata & Prompt */}
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-400">
              <span className="text-indigo-400">
                QUESTÃO {safeIdx + 1} DE {questions.length}
              </span>
              <span>·</span>
              <span>
                {activeQuestion.type === 'multiple_choice'
                  ? 'Múltipla Escolha'
                  : 'Dissertativa Livre'}
              </span>
              <span>·</span>
              <span className="capitalize">{currentSession.difficulty}</span>
            </div>

            <h4 className="text-sm sm:text-base font-medium text-zinc-100 leading-relaxed">
              {activeQuestion.question}
            </h4>
          </div>

          {/* Multiple Choice Question Body */}
          {activeQuestion.type === 'multiple_choice' && activeOptions.length > 0 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-2.5">
                {activeOptions.map((optionText, optIdx) => {
                  const hasAnswered = typeof activeQuestion.userSelectedOption === 'number';
                  const isSelected = activeQuestion.userSelectedOption === optIdx;
                  const isCorrectOpt = activeQuestion.correctOptionIndex === optIdx;

                  let cardStyle =
                    'bg-[#121215] border-zinc-800/80 hover:border-zinc-600 text-zinc-200';
                  if (hasAnswered) {
                    if (isCorrectOpt) {
                      cardStyle =
                        'bg-emerald-950/35 border-emerald-600/70 text-emerald-100';
                    } else if (isSelected) {
                      cardStyle = 'bg-rose-950/35 border-rose-700/70 text-rose-200';
                    } else {
                      cardStyle = 'bg-[#121215] border-zinc-800/50 text-zinc-500';
                    }
                  }

                  return (
                    <button
                      key={optIdx}
                      type="button"
                      disabled={hasAnswered}
                      onClick={() => handleSelectOption(optIdx)}
                      className={`w-full text-left p-3.5 rounded-lg border text-xs sm:text-sm flex items-start gap-3 transition-colors ${
                        hasAnswered ? 'cursor-default' : 'cursor-pointer'
                      } ${cardStyle}`}
                    >
                      <span className="font-mono text-xs text-zinc-400 shrink-0 mt-0.5">
                        {String.fromCharCode(65 + optIdx)}.
                      </span>
                      <span className="flex-1 leading-relaxed">{optionText}</span>
                      {hasAnswered && isCorrectOpt && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      )}
                      {hasAnswered && isSelected && !isCorrectOpt && (
                        <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Immediate NotebookLM Didactic Explanation */}
              {typeof activeQuestion.userSelectedOption === 'number' && (
                <div className="p-4 rounded-lg bg-[#121215] border border-zinc-800/80 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-100 inline-flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
                      <span>Explicação Didática</span>
                    </span>
                    <span
                      className={`font-mono ${
                        activeQuestion.userSelectedOption === activeQuestion.correctOptionIndex
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }`}
                    >
                      {activeQuestion.userSelectedOption === activeQuestion.correctOptionIndex
                        ? 'Resposta correta'
                        : 'Resposta incorreta'}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                    {activeQuestion.explanation}
                  </p>
                  {activeKeyPoints.length > 0 && (
                    <div className="pt-2 border-t border-zinc-800/80 space-y-1">
                      <span className="text-[11px] font-mono text-zinc-500 block">
                        PONTOS-CHAVE
                      </span>
                      <ul className="space-y-1 text-xs text-zinc-400">
                        {activeKeyPoints.map((kp, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="text-indigo-400 font-mono">·</span>
                            <span>{kp}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Open-Ended Free Text Question Body */}
          {activeQuestion.type === 'open_ended' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <textarea
                  value={openAnswerDraft}
                  onChange={(e) => {
                    setOpenAnswerDraft(e.target.value.slice(0, 1500));
                    if (gradeError) setGradeError(null);
                  }}
                  maxLength={1500}
                  rows={4}
                  placeholder="Explique com suas próprias palavras..."
                  className="w-full p-3.5 bg-[#121215] border border-zinc-800/80 rounded-lg text-xs sm:text-sm text-zinc-100 placeholder-zinc-500 leading-relaxed focus:outline-none focus:border-indigo-500 resize-y"
                />

                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <span className="text-[11px] text-zinc-500">
                    Compara com {activeKeyPoints.length} pontos-chave ({openAnswerDraft.length}/1500
                    caracteres).
                  </span>

                  <button
                    type="button"
                    onClick={handleGradeOpenAnswer}
                    disabled={gradingQuestionId === activeQuestion.id}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                  >
                    {gradingQuestionId === activeQuestion.id ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Avaliando resposta...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        <span>
                          {activeQuestion.aiFeedback
                            ? 'Reavaliar Minha Resposta'
                            : 'Avaliar Minha Resposta'}
                        </span>
                      </>
                    )}
                  </button>
                </div>

                {gradeError && (
                  <div className="p-3 rounded-lg bg-red-950/40 border border-red-900/70 text-red-300 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <span>{gradeError}</span>
                  </div>
                )}
              </div>

              {/* AI Grading Feedback Card */}
              {activeQuestion.aiFeedback && (
                <div className="p-4 rounded-xl bg-[#121215] border border-zinc-800/80 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-zinc-800/80">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-zinc-100">
                        Avaliação da Resposta
                      </span>
                      <span
                        className={`text-xs font-mono tabular-nums px-2 py-0.5 rounded bg-[#09090B] border ${
                          activeQuestion.aiFeedback.score >= 70
                            ? 'border-emerald-600/60 text-emerald-300'
                            : 'border-amber-600/60 text-amber-300'
                        }`}
                      >
                        {activeQuestion.aiFeedback.score}/100
                      </span>
                      {activeQuestion.aiFeedback.source === 'local-fallback' && (
                        <span className="text-[11px] font-mono text-zinc-500">modo local</span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSendOpenSummaryToDevLog(activeQuestion)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#09090B] hover:bg-zinc-800 border border-zinc-800/80 text-zinc-200 text-xs font-medium rounded-lg transition-colors cursor-pointer"
                    >
                      {sentToDevLogMap[activeQuestion.id] ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-indigo-400" />
                          <span>Enviado para o DevLog</span>
                        </>
                      ) : (
                        <>
                          <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
                          <span>Enviar Resumo para o DevLog</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-lg bg-[#09090B] border border-zinc-800/80 space-y-1">
                      <span className="font-mono text-[11px] text-emerald-400 block">
                        PONTOS FORTES
                      </span>
                      <p className="text-zinc-300 leading-relaxed">
                        {activeQuestion.aiFeedback.strengths}
                      </p>
                    </div>

                    <div className="p-3 rounded-lg bg-[#09090B] border border-zinc-800/80 space-y-1">
                      <span className="font-mono text-[11px] text-amber-400 block">
                        O QUE FALTOU
                      </span>
                      <p className="text-zinc-300 leading-relaxed">
                        {activeQuestion.aiFeedback.missing}
                      </p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-lg bg-[#09090B] border border-indigo-500/30 space-y-1.5 text-xs">
                    <span className="font-mono text-[11px] text-indigo-400 block">
                      RESPOSTA MODELO PARA O CADERNO
                    </span>
                    <p className="text-zinc-200 leading-relaxed whitespace-pre-wrap">
                      {activeQuestion.aiFeedback.idealAnswer}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Question Navigation Footer */}
          <div className="pt-3 border-t border-zinc-800/80 flex items-center justify-between text-xs">
            <button
              type="button"
              disabled={safeIdx === 0}
              onClick={() => setCurrentIdx((prev) => Math.max(0, prev - 1))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#121215] hover:bg-zinc-800 disabled:opacity-40 text-zinc-200 border border-zinc-800/80 rounded-lg cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Anterior</span>
            </button>

            <button
              type="button"
              disabled={safeIdx >= questions.length - 1}
              onClick={() => setCurrentIdx((prev) => Math.min(questions.length - 1, prev + 1))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#121215] hover:bg-zinc-800 disabled:opacity-40 text-zinc-200 border border-zinc-800/80 rounded-lg cursor-pointer disabled:cursor-not-allowed"
            >
              <span>Próxima</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Session Completed Banner */}
          {currentSession.completed && (
            <div className="p-4 rounded-xl bg-indigo-600/10 border border-indigo-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Award className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-zinc-100">
                    Revisão concluída · Pontuação final:{' '}
                    <span className="font-mono tabular-nums text-indigo-300">
                      {computeSessionScore(questions)}%
                    </span>
                  </p>
                  <p className="text-xs text-zinc-400">
                    Entrega registrada automaticamente em Concluído no Quadro com a tag Revisão
                    Ativa.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onNavigateToQuadro}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer shrink-0"
              >
                <span>Ver no Quadro</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="p-6 bg-[#09090B] border border-dashed border-zinc-800/80 rounded-xl text-center space-y-2">
          <p className="text-xs text-zinc-400 max-w-md mx-auto">
            Escolha o nível e a quantidade (padrão <strong className="text-zinc-200">3q</strong>)
            acima e clique em{' '}
            <strong className="text-zinc-200">Gerar Sessão de Perguntas & Respostas</strong> para
            praticar a Unidade {unitNumber}.
          </p>
        </div>
      )}
    </div>
  );
};
