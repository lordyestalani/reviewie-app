import type { Attempt, Reviewer } from './study';

const dayMs = 86_400_000;

function localDay(at: number) {
  const date = new Date(at);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / dayMs;
}

export function dueDay(attempts: Attempt[], now: number) {
  const ratings = new Map<number, Attempt>();
  for (const attempt of attempts) {
    if (attempt.at > now) continue;
    const day = localDay(attempt.at);
    if (attempt.at >= (ratings.get(day)?.at ?? -Infinity)) ratings.set(day, attempt);
  }
  let due: number | undefined;
  let interval = 0;
  for (const [day, attempt] of [...ratings].sort(([left], [right]) => left - right)) {
    interval = attempt.rating === 'understood' ? Math.min(30, Math.max(1, interval * 2)) : 1;
    due = day + interval;
  }
  return due;
}

export function dueRound(reviewer: Reviewer, matchesRevision: (card: Reviewer['cards'][number], attempt: Attempt) => boolean, now: number) {
  const histories = new Map<string, Attempt[]>();
  const eligible = reviewer.cards.filter(card => !card.excluded);
  const cards = new Map(eligible.map(card => [card.id, card]));
  for (const attempt of reviewer.history) {
    const card = cards.get(attempt.cardId);
    if (!card || !matchesRevision(card, attempt)) continue;
    const history = histories.get(card.id);
    if (history) history.push(attempt);
    else histories.set(card.id, [attempt]);
  }

  const today = localDay(now);
  const due: { id: string; day: number }[] = [];
  const unseen: string[] = [];
  for (const { id } of eligible) {
    const day = dueDay(histories.get(id) ?? [], now);
    if (day === undefined) unseen.push(id);
    else if (day <= today) due.push({ id, day });
  }
  due.sort((left, right) => left.day - right.day);
  const dueCount = Math.min(due.length, 10 - Math.min(3, unseen.length));
  const queue = [...due.slice(0, dueCount).map(({ id }) => id), ...unseen.slice(0, 10 - dueCount)];
  return { queue, due: due.length, unseen: unseen.length };
}
