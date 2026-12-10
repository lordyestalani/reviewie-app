import { FeedbackUnavailableError, getFeedback, simplifyExplanation, type Feedback } from './api.ts';
import type { createReviewerStore } from './reviewer-store.svelte.ts';
import { baseCardEdited, markUnderstood, rateCard, recallRevision, saveSimplification, type Reviewer, type StudyCard } from './study.ts';

export function createFeedbackController(
  store: Pick<ReturnType<typeof createReviewerStore>, 'change'>,
  isOpen: (id: string) => boolean,
  isAiReady: () => boolean,
  onReadyToProbe: (signal: AbortSignal) => void,
  onUnavailable: (signal: AbortSignal) => void,
) {
  let feedback = $state.raw<{ card: StudyCard; result: Feedback } | null>(null);
  let pendingAnswer = $state.raw<AbortController | null>(null);
  let pendingRewrite = $state.raw<AbortController | null>(null);
  let answerError = $state('');
  let rewriteNotice = $state('');

  function cancelAnswer() {
    pendingAnswer?.abort();
    pendingAnswer = null;
  }

  function cancelRewrite() {
    pendingRewrite?.abort();
    pendingRewrite = null;
  }

  function resetAnswer() {
    cancelAnswer();
    answerError = '';
  }

  function reset() {
    resetAnswer();
    cancelRewrite();
    rewriteNotice = '';
    feedback = null;
  }

  async function simplify(item: Reviewer, card: StudyCard) {
    if (pendingRewrite || !isAiReady()) return;
    const controller = new AbortController();
    const revision = recallRevision(card);
    pendingRewrite = controller;
    rewriteNotice = '';
    try {
      const explanation = await simplifyExplanation(card, controller.signal);
      controller.signal.throwIfAborted();
      if (explanation) store.change(item.id, current => saveSimplification(current, card.id, revision, explanation));
      else rewriteNotice = 'The simpler version did not pass the source check.';
    } catch (error) {
      if (!controller.signal.aborted) rewriteNotice = error instanceof Error ? error.message : 'A simpler explanation could not be prepared.';
    } finally {
      if (pendingRewrite === controller) pendingRewrite = null;
    }
  }

  async function submit(id: string, submitted: StudyCard, submittedAnswer: string) {
    if (pendingAnswer || !submittedAnswer.trim()) return;
    const controller = new AbortController();
    pendingAnswer = controller;
    answerError = '';
    try {
      const result = await getFeedback(submitted, submittedAnswer.trim(), baseCardEdited(submitted), controller.signal);
      if (controller.signal.aborted || !isOpen(id) || pendingAnswer !== controller) return;
      if (store.change(id, item => rateCard(item, submitted.id, recallRevision(submitted), result.rating, undefined, submittedAnswer,
        { method: 'ai', correction: result.correction }))) {
        feedback = { card: submitted, result };
        onReadyToProbe(controller.signal);
      }
    } catch (error) {
      if (controller.signal.aborted || !isOpen(id) || pendingAnswer !== controller) return;
      answerError = error instanceof Error ? error.message : 'Feedback is unavailable. You can self-review.';
      if (error instanceof FeedbackUnavailableError) {
        onUnavailable(controller.signal);
      } else onReadyToProbe(controller.signal);
    } finally {
      if (pendingAnswer === controller) pendingAnswer = null;
    }
  }

  function override(id: string) {
    if (!feedback || feedback.result.rating === 'understood') return;
    if (store.change(id, item => markUnderstood(item, feedback!.card.id))) {
      feedback = { ...feedback, result: { rating: 'understood', gotRight: 'Marked as understood.', correction: '' } };
    }
  }

  return {
    submit, simplify, override, cancelAnswer, cancelRewrite, resetAnswer, reset,
    get current() { return feedback; },
    get answering() { return pendingAnswer !== null; },
    get rewriting() { return pendingRewrite !== null; },
    get answerError() { return answerError; },
    get rewriteNotice() { return rewriteNotice; },
  };
}
