import { boundedText, limits, readCard, readChoice, record } from '../src/contracts.ts';
import { questionFlags, withoutTypedAnswers, type Reviewer } from './study.ts';

export const maxBackupBytes = 48 * 1024 * 1024;
export const maxBackupPdfBytes = 24 * 1024 * 1024;
const format = 'reviewie-backup';
const version = 1;
const hexDigest = /^[a-f0-9]{64}$/u;
const identifier = /^[a-zA-Z0-9_-]{1,80}$/u;
const unsafeKeys = new Set(['__proto__', 'prototype', 'constructor', 'toString', 'valueOf']);

type Snapshot = Reviewer & { storageRevision?: number };

export class BackupError extends Error {}

const natural = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const within = (values: unknown, count: number): values is unknown[] => Array.isArray(values) && values.length <= count;
const optional = (value: unknown, valid: (value: unknown) => boolean) => value === undefined || valid(value);
const isId = (value: unknown): value is string => typeof value === 'string' && identifier.test(value);
const rating = (value: unknown) => value === 'missed' || value === 'partial' || value === 'understood';
const answerText = (value: unknown) => typeof value === 'string' && value.length <= limits.answer;
const status = (value: unknown) => value === 'pending' || value === 'complete' || value === 'failed';

function safeTree(value: unknown, depth = 0): boolean {
  if (depth > 24) return false;
  if (Array.isArray(value)) return value.every(entry => safeTree(entry, depth + 1));
  const object = record(value);
  return object ? Object.entries(object).every(([key, entry]) => !unsafeKeys.has(key) && safeTree(entry, depth + 1))
    : typeof value !== 'number' || Number.isFinite(value);
}

function validReviewer(value: unknown): value is Reviewer {
  const reviewer = record(value);
  const source = record(reviewer?.source);
  if (!reviewer || !source || !isId(reviewer.id) || !boundedText(reviewer.title, 512) || !natural(reviewer.updatedAt)) return false;
  const pageCount = source.kind === 'sample' ? 1 : source.kind === 'pdf' && natural(source.pageCount) ? source.pageCount : 0;
  if (!pageCount) return false;
  const page = (number: unknown) => natural(number) && number > 0 && number <= pageCount;
  if (!within(reviewer.selection, 100_000) || !reviewer.selection.every(page)
    || new Set(reviewer.selection).size !== reviewer.selection.length) return false;
  const supportedCard = (value: unknown) => {
    const card = readCard(value);
    const raw = record(value);
    return card && raw && page(card.page) && optional(raw.choice, choice => Boolean(readChoice(choice)));
  };
  if (!within(reviewer.cards, 20_000) || !reviewer.cards.every(value => {
    const card = record(value);
    if (!(card && supportedCard(card) && isId(card.id) && natural(card.revision) && typeof card.excluded === 'boolean'
      && optional(card.recallRevision, natural) && optional(card.choiceRevision, natural)
      && optional(card.choiceAuthored, value => typeof value === 'boolean')
      && optional(card.generationFingerprint, value => boundedText(value, 24_000))
      && optional(card.simplifiedExplanation, value => boundedText(value, 2_000))
      && optional(card.flag, flag => typeof flag === 'string' && Object.hasOwn(questionFlags, flag))
      && optional(card.provenance, value => value === 'local-template' || value === 'ai' || value === 'learner'))) return false;
    const choiceSource = record(card.choiceSource);
    return card.choiceSource === undefined || Boolean(choiceSource && page(choiceSource.page)
      && supportedCard({ ...card, page: choiceSource.page, evidence: choiceSource.evidence }));
  })) return false;
  const cardIds = new Set(reviewer.cards.map(card => record(card)?.id));
  const cardReference = (id: unknown) => isId(id) && cardIds.has(id);
  if (cardIds.size !== reviewer.cards.length || !within(reviewer.history, 200_000) || !reviewer.history.every(value => {
    const attempt = record(value);
    return attempt && cardReference(attempt.cardId) && rating(attempt.rating) && natural(attempt.at)
      && optional(attempt.recallRevision, natural) && optional(attempt.answer, answerText)
      && optional(attempt.method, method => method === 'self' || method === 'ai' || method === 'override')
      && optional(attempt.correction, text => boundedText(text, 1_000))
      && (reviewer.keepTypedAnswers !== false || (attempt.answer === undefined && attempt.correction === undefined));
  })) return false;
  const validDraft = (value: unknown) => {
    const draft = record(value);
    return Boolean(draft && cardReference(draft.cardId) && natural(draft.recallRevision) && answerText(draft.answer));
  };
  const validRound = (value: unknown) => {
    if (value === null) return true;
    const round = record(value);
    return Boolean(round && within(round.queue, 40_000) && round.queue.every(cardReference)
      && within(round.retry, 20_000) && round.retry.every(cardReference)
      && natural(round.completed) && round.total === round.completed + round.queue.length);
  };
  if (reviewer.keepTypedAnswers !== undefined && reviewer.keepTypedAnswers !== false) return false;
  if (reviewer.keepTypedAnswers === false && reviewer.recallDraft !== undefined) return false;
  if (!optional(reviewer.recallDraft, validDraft) || !validRound(reviewer.round)) return false;
  if (reviewer.parkedPractice !== undefined) {
    const parked = record(reviewer.parkedPractice);
    if (!parked || !within(parked.cardIds, 20_000) || !parked.cardIds.length || !parked.cardIds.every(cardReference)
      || (reviewer.keepTypedAnswers === false && parked.recallDraft !== undefined)
      || !optional(parked.recallDraft, validDraft) || !validRound(parked.round)) return false;
  }

  const validPageMap = (value: unknown, test: (entry: unknown) => boolean) => {
    const map = record(value);
    return map && Object.entries(map).every(([number, entry]) => String(Number(number)) === number && page(Number(number)) && test(entry));
  };
  const pageState = (value: unknown) => {
    const entry = record(value);
    return Boolean(entry && status(entry.status) && optional(entry.reason, reason => boundedText(reason, 2_000))
      && (entry.retryCandidates === undefined || within(entry.retryCandidates, limits.retryCandidates) && entry.retryCandidates.every(supportedCard))
      && optional(entry.choices, validChoiceCounts) && optional(entry.duplicates, natural)
      && optional(entry.outcome, value => {
        const outcome = record(value);
        return Boolean(outcome && natural(outcome.added) && natural(outcome.duplicates));
      }));
  };
  if (!validPageMap(reviewer.pageStates, pageState) || !optional(reviewer.sectionCheckpoints, value => Boolean(validPageMap(value, sections => {
    const map = record(sections);
    return Boolean(map && Object.entries(map).every(([key, entry]) => hexDigest.test(key) && pageState(entry)));
  }))) || !optional(reviewer.localPages, value => Boolean(validPageMap(value, outcome => {
    const entry = record(outcome);
    return Boolean(entry && natural(entry.count) && optional(entry.failed, value => typeof value === 'boolean'));
  })))) return false;

  if (!optional(reviewer.generationMetrics, validMetrics)
    || !optional(reviewer.enrichmentStarted, value => typeof value === 'boolean')) return false;
  if (!optional(reviewer.quizSignals, value => {
    const signals = record(value);
    return Boolean(signals && Object.entries(signals).every(([id, signal]) => {
      const entry = record(signal);
      return cardReference(id) && entry && natural(entry.revision) && natural(entry.at) && typeof entry.correct === 'boolean';
    }));
  })) return false;
  if (!optional(reviewer.quizFallback, value => {
    const fallback = record(value);
    if (!fallback || !['started', 'complete', 'failed'].includes(String(fallback.state))
      || !optional(fallback.choices, validChoiceCounts) || !optional(fallback.metrics, validMetrics)
      || !optional(fallback.failureReason, value => boundedText(value, 2_000))
      || !optional(fallback.manual, value => typeof value === 'boolean')
      || !optional(fallback.autoUsed, value => typeof value === 'boolean')) return false;
    if (fallback.attempted === undefined) return true;
    const attempts = record(fallback.attempted);
    return Boolean(attempts && Object.entries(attempts).every(([id, attempt]) => {
      const entry = record(attempt);
      return cardReference(id) && (natural(attempt)
        || Boolean(entry && natural(entry.revision) && ['automatic', 'manual', 'no-context'].includes(String(entry.stage))));
    }));
  })) return false;
  if (reviewer.quiz === undefined) return true;
  const quiz = record(reviewer.quiz);
  if (!quiz || !isId(quiz.id) || (quiz.mode !== 'practice' && quiz.mode !== 'exam')
    || (quiz.status !== 'active' && quiz.status !== 'finished') || !within(quiz.items, 20_000)
    || !quiz.items.length || !natural(quiz.cursor) || quiz.cursor >= quiz.items.length) return false;
  const keys = new Map<string, Set<string>>();
  for (const value of quiz.items) {
    const item = record(value);
    const choice = readChoice(value);
    if (!item || !choice || !isId(item.cardId) || !cardReference(item.cardId) || keys.has(item.cardId)
      || !natural(item.revision) || !page(item.page) || !optional(item.figure, figure => figure === 'butterfly-cycle')
      || !optional(item.authored, value => typeof value === 'boolean')
      || !optional(item.editedEvidence, value => typeof value === 'boolean')
      || !supportedCard({ page: item.page, concept: 'Quiz snapshot', question: choice.stem,
        explanation: item.explanation, expectedIdeas: ['Quiz snapshot'], evidence: item.evidence })) return false;
    keys.set(item.cardId, new Set(choice.options.map(option => option.id)));
  }
  const answers = record(quiz.answers);
  return Boolean(answers && Object.entries(answers).every(([id, value]) => {
    const answer = record(value);
    return typeof answer?.optionId === 'string' && keys.get(id)?.has(answer.optionId)
      && optional(answer.checked, value => value === true);
  }));
}

function validMetrics(value: unknown) {
  const metrics = record(value);
  return Boolean(metrics && natural(metrics.elapsedMs) && Object.values(metrics).every(entry =>
    typeof entry === 'number' && Number.isFinite(entry) && entry >= 0));
}

function validChoiceCounts(value: unknown) {
  const counts = record(value);
  if (!counts || !natural(counts.proposed) || !natural(counts.accepted)) return false;
  const details = record(counts.details);
  return counts.details === undefined || Boolean(details && Object.values(details).every(natural));
}

async function digest(payload: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function encodePdf(pdf: Blob) {
  if (!pdf.size || pdf.size > maxBackupPdfBytes) throw new BackupError('The source PDF is too large for an attached backup. Export without it.');
  const bytes = new Uint8Array(await pdf.arrayBuffer());
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(binary);
}

function decodePdf(value: unknown): Blob | undefined {
  if (value === undefined) return;
  if (typeof value !== 'string' || !value.length || value.length > Math.ceil(maxBackupPdfBytes / 3) * 4) {
    throw new BackupError('The backup contains an invalid or oversized PDF attachment.');
  }
  let binary;
  try { binary = atob(value); } catch { throw new BackupError('The backup contains an invalid PDF attachment.'); }
  if (binary.length > maxBackupPdfBytes || !/%PDF-\d\.\d/u.test(binary.slice(0, 1024))) {
    throw new BackupError('The backup contains an invalid or oversized PDF attachment.');
  }
  return new Blob([Uint8Array.from(binary, char => char.charCodeAt(0))], { type: 'application/pdf' });
}

export async function createBackup(snapshot: Snapshot, pdf?: Blob) {
  const { storageRevision: _revision, ...saved } = snapshot;
  const reviewer = saved.keepTypedAnswers === false ? withoutTypedAnswers(saved) : saved;
  const source = reviewer.source.kind === 'pdf' ? { kind: 'pdf', pageCount: reviewer.source.pageCount } : reviewer.source;
  if (pdf && source.kind !== 'pdf') throw new BackupError('This reviewer has no PDF to attach.');
  const payload = JSON.stringify({ reviewer: { ...reviewer, source }, ...(pdf ? { pdf: await encodePdf(pdf) } : {}) });
  if (payload.length > maxBackupBytes) throw new BackupError('This backup exceeds the supported size.');
  const blob = new Blob([JSON.stringify({ format, version, payload, sha256: await digest(payload) })], { type: 'application/json' });
  if (blob.size > maxBackupBytes) throw new BackupError('This backup exceeds the supported size.');
  return blob;
}

export async function readBackup(file: Blob): Promise<{ reviewer: Reviewer; pdf?: Blob }> {
  if (!file.size || file.size > maxBackupBytes) throw new BackupError('Choose a Reviewie backup of up to 48 MiB.');
  let envelope;
  try { envelope = record(JSON.parse(await file.text())); } catch { throw new BackupError('This backup is not readable JSON.'); }
  if (envelope?.format !== format) throw new BackupError('This file is not a Reviewie backup.');
  if (envelope.version !== version) throw new BackupError('This backup version is not supported.');
  if (typeof envelope.payload !== 'string' || typeof envelope.sha256 !== 'string'
    || !hexDigest.test(envelope.sha256) || await digest(envelope.payload) !== envelope.sha256) {
    throw new BackupError('The backup failed its integrity check.');
  }
  let content;
  try { content = record(JSON.parse(envelope.payload)); } catch { throw new BackupError('The backup contains invalid data.'); }
  if (!content || !safeTree(content) || !validReviewer(content.reviewer)) throw new BackupError('The backup contains invalid reviewer data.');
  if (content.pdf !== undefined && content.reviewer.source.kind !== 'pdf') throw new BackupError('This reviewer cannot have a PDF attachment.');
  const { storageRevision: _revision, ...reviewer } = content.reviewer as Snapshot;
  const source = reviewer.source.kind === 'pdf' ? { kind: 'pdf' as const, pageCount: reviewer.source.pageCount } : { kind: 'sample' as const };
  return { reviewer: { ...reviewer, source }, pdf: decodePdf(content.pdf) };
}
