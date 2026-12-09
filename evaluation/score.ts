import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

const ratings = ['missed', 'partial', 'understood'] as const;
const outcomes = ['full', 'partial', 'missing', 'unjudged'] as const;
const losses = ['extraction', 'proposal', 'rejection', 'verification', 'merge', 'unknown'] as const;
const languages = ['en', 'fil', 'en-fil'] as const;
type Rating = typeof ratings[number];
type Outcome = typeof outcomes[number];
type Loss = typeof losses[number];
type Language = typeof languages[number];
type Objective = { id: string; document: string; page: number; answers?: readonly (readonly [Language, Rating, string])[] };
type Review = { outcome?: Outcome; loss?: Loss; feedback?: Record<number, Rating | null> };

function tally<K extends string>(keys: readonly K[]) {
  return Object.fromEntries(keys.map(key => [key, 0])) as Record<K, number>;
}

function emptyResult() {
  return {
    coverage: { eligible: 0, ...tally(outcomes) }, losses: tally(losses),
    feedback: Object.fromEntries(languages.map(language => [language, {
      matrix: Object.fromEntries(ratings.map(rating => [rating, tally(ratings)])) as Record<Rating, Record<Rating, number>>,
      unscorable: 0,
    }])) as Record<Language, { matrix: Record<Rating, Record<Rating, number>>; unscorable: number }>,
  };
}

export function summarizeAdjudication(key: readonly Objective[], reviews: Record<string, Review>) {
  const known = new Set(key.map(objective => objective.id));
  if (known.size !== key.length) throw new Error('Duplicate objective IDs in key');
  if (Object.keys(reviews).some(id => !known.has(id))) throw new Error('Review references an unknown objective');
  const documents = new Map<string, ReturnType<typeof emptyResult>>();
  const aggregate = emptyResult();
  for (const objective of key) {
    const { id, document, answers } = objective;
    const review = Object.hasOwn(reviews, id) ? reviews[id] : undefined;
    const outcome = review?.outcome ?? 'unjudged';
    const loss = review?.loss ?? 'unknown';
    if (!outcomes.includes(outcome) || !losses.includes(loss)) throw new Error('Invalid adjudication label');
    const feedback = review?.feedback ?? {};
    if (Object.keys(feedback).some(index => !/^(?:0|[1-9]\d*)$/u.test(index) || Number(index) >= (answers?.length ?? 0))) {
      throw new Error('Review references an unknown answer probe');
    }
    const perDocument = documents.get(document) ?? emptyResult();
    documents.set(document, perDocument);
    for (const result of [perDocument, aggregate]) {
      result.coverage.eligible++;
      result.coverage[outcome]++;
      if (outcome === 'missing' || outcome === 'partial') result.losses[loss]++;
      for (const [index, [language, expected]] of (answers ?? []).entries()) {
        if (!languages.includes(language) || !ratings.includes(expected)) throw new Error('Invalid answer probe');
        const observed = feedback[index];
        if (observed == null) result.feedback[language].unscorable++;
        else if (!ratings.includes(observed)) throw new Error('Invalid observed rating');
        else result.feedback[language].matrix[expected][observed]++;
      }
    }
  }
  return { documents: Object.fromEntries(documents), aggregate };
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { keys: { type: 'string' }, reviews: { type: 'string' } } });
  if (!values.keys || !values.reviews) throw new Error('Provide a key and adjudication file');
  const { objectives } = JSON.parse(await readFile(values.keys, 'utf8')) as { objectives: Objective[] };
  const reviews = JSON.parse(await readFile(values.reviews, 'utf8')) as Record<string, Review>;
  console.log(JSON.stringify(summarizeAdjudication(objectives, reviews), null, 2));
}
