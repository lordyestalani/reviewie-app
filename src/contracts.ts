export const limits = {
  pages: 4,
  text: 64_000,
  textPerSection: 12_000,
  image: 1_400_000,
  answer: 4_000,
  body: 8_000_000,
  choiceFallbackCards: 3,
  retryCandidates: 32,
  priorIdeas: 32,
  evidenceBlocks: 128,
};

export type EvidenceBlock = { id: string; start: number; end: number; heading?: string };
export type Page = { page: number; text: string; image?: string; evidenceBlocks?: EvidenceBlock[]; retryCandidates?: Card[] };
export type Evidence =
  | { kind: 'text'; quote: string; header?: string; blockId?: string }
  | { kind: 'diagram'; description: string }
  | { kind: 'arrow'; from: string; to: string };
export type Choice = {
  stem: string;
  options: { id: string; label: string }[];
  correctId: string;
};
export const choiceDetailKeys = ['malformed', 'visual', 'parentRejected', 'sourceRejected', 'invalidVerification', 'skipped', 'duplicate', 'notSaved'] as const;
export type ChoiceDetails = Partial<Record<typeof choiceDetailKeys[number], number>>;
export type Card = {
  page: number;
  concept: string;
  question: string;
  explanation: string;
  expectedIdeas: string[];
  evidence: Evidence;
  choice?: Choice;
};
export type PriorIdea = Pick<Card, 'concept' | 'expectedIdeas'>;

export function compactPriorIdeas(cards: Card[]): PriorIdea[] {
  return cards.slice(-limits.priorIdeas).map(({ concept, expectedIdeas }) => ({
    concept, expectedIdeas: expectedIdeas.slice(0, 3).map(idea => idea.slice(0, 180)),
  }));
}

export function readPriorIdeas(value: unknown): PriorIdea[] | undefined {
  if (!Array.isArray(value) || value.length > limits.priorIdeas) return;
  const ideas: PriorIdea[] = [];
  for (const item of value) {
    const raw = record(item);
    if (!boundedText(raw?.concept, 160) || !Array.isArray(raw?.expectedIdeas)
      || !raw.expectedIdeas.length || raw.expectedIdeas.length > 3 || !raw.expectedIdeas.every(idea => boundedText(idea, 180))) return;
    ideas.push({ concept: raw.concept, expectedIdeas: raw.expectedIdeas });
  }
  return ideas;
}

export function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

export function boundedText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max && value.trim().length > 0;
}

function pageNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function validImage(value: unknown): value is string {
  return typeof value === 'string' && value.length <= limits.image
    && /^data:image\/(?:jpeg|png);base64,[\w+/]+={0,2}$/u.test(value)
    && (value.length - value.indexOf(',') - 1) % 4 === 0;
}

const blockIdPattern = /^p\d{1,12}-\d{1,6}$/u;

export function readEvidenceBlocks(value: unknown, page: number, text: string): EvidenceBlock[] | undefined {
  if (!Array.isArray(value) || !value.length || value.length > limits.evidenceBlocks) return;
  const blocks: EvidenceBlock[] = [];
  const usedIds = new Set<string>();
  let previousEnd = 0;
  const source = normalizeQuote(text);
  for (const raw of value) {
    const block = record(raw);
    const { id, start, end, heading } = block ?? {};
    if (typeof id !== 'string' || !blockIdPattern.test(id) || !id.startsWith(`p${page}-`) || usedIds.has(id)
      || typeof start !== 'number' || typeof end !== 'number' || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)
      || start < previousEnd || end <= start || end > text.length || text.slice(previousEnd, start).trim()
      || !text.slice(start, end).trim()
      || (heading !== undefined && (!boundedText(heading, 200) || !source.includes(normalizeQuote(heading))))) return;
    usedIds.add(id);
    previousEnd = end;
    blocks.push({ id, start, end, ...(heading ? { heading } : {}) });
  }
  if (!text.slice(previousEnd).trim()) return blocks;
}

export function selectedPages(value: unknown): Page[] | undefined {
  if (!Array.isArray(value) || !value.length || value.length > limits.pages) return;
  const pages: Page[] = [];
  const numbers = new Set<number>();
  for (const item of value) {
    const page = record(item);
    if (!page || !pageNumber(page.page) || numbers.has(page.page)
      || typeof page.text !== 'string' || page.text.length > limits.text) return;
    const image = page.image;
    if (image !== undefined && !validImage(image)) return;
    if (!page.text.trim() && !image) return;
    const source: Page = { page: page.page, text: page.text, image };
    if (page.evidenceBlocks !== undefined) {
      const blocks = readEvidenceBlocks(page.evidenceBlocks, source.page, source.text);
      if (!blocks) return;
      source.evidenceBlocks = blocks;
    }
    if (page.retryCandidates !== undefined) {
      if (!Array.isArray(page.retryCandidates) || page.retryCandidates.length > limits.retryCandidates) return;
      const candidates = page.retryCandidates.map(readCard);
      if (!candidates.every((card): card is Card => Boolean(card && supportsCard(source, card)))) return;
      if (candidates.length) source.retryCandidates = candidates;
    }
    pages.push(source);
    numbers.add(page.page);
  }
  return pages.sort((a, b) => a.page - b.page);
}

export function pageSections(page: Page): Page[] {
  return pageSectionSpans(page).map(section => section.input);
}

export function pageSectionSpans(page: Page): { input: Page; start: number; end: number }[] {
  const single = { input: page, start: 0, end: page.text.length };
  if (page.retryCandidates || page.text.length <= limits.textPerSection) return [single];
  const sections: ReturnType<typeof pageSectionSpans> = [];
  let start = 0;
  while (start < page.text.length) {
    let end = Math.min(start + limits.textPerSection, page.text.length);
    if (end < page.text.length) {
      const windowStart = end - 1200;
      const boundary = page.text.slice(windowStart, end);
      const breakAt = boundary.lastIndexOf('\n');
      const split = breakAt < 0 ? boundary.lastIndexOf(' ') : breakAt;
      if (split >= 0) end = windowStart + split + 1;
    }
    const raw = page.text.slice(start, end);
    const text = raw.trim();
    const first = start + raw.length - raw.trimStart().length;
    const last = first + text.length;
    const evidenceBlocks = page.evidenceBlocks?.flatMap(block => {
      const from = Math.max(first, block.start);
      const to = Math.min(last, block.end);
      return to > from && page.text.slice(from, to).trim()
        ? [{ ...block, start: from - first, end: to - first }] : [];
    });
    if (text) sections.push({ start: first, end: last, input: { page: page.page, text,
      ...(evidenceBlocks?.length ? { evidenceBlocks } : {}), ...(sections.length === 0 && page.image ? { image: page.image } : {}) } });
    if (end === page.text.length) break;
    const overlapStart = end - 450;
    const nextLine = page.text.indexOf('\n', overlapStart);
    start = nextLine >= overlapStart && nextLine < end - 150 ? nextLine + 1 : overlapStart;
  }
  return sections.length ? sections : [single];
}

function readEvidence(value: unknown): Evidence | undefined {
  const evidence = record(value);
  if (evidence?.kind === 'text' && boundedText(evidence.quote, 1_500)) {
    if (evidence.header !== undefined && !boundedText(evidence.header, 500)) return;
    if (evidence.blockId !== undefined && (typeof evidence.blockId !== 'string' || !blockIdPattern.test(evidence.blockId))) return;
    return { kind: 'text', quote: evidence.quote.trim(), ...(evidence.header ? { header: evidence.header.trim() } : {}),
      ...(evidence.blockId ? { blockId: evidence.blockId } : {}) };
  }
  if (!evidence) return;
  const { description, from, to } = evidence;
  if (evidence.kind === 'diagram' && from === undefined && to === undefined && boundedText(description, 1_500)) {
    return { kind: 'diagram', description: description.trim() };
  }
  if (evidence.kind === 'arrow' && boundedText(from, 200) && boundedText(to, 200)) {
    const tail = conceptKey(from);
    const head = conceptKey(to);
    if (!tail || !head || tail === head) return;
    return { kind: 'arrow', from: from.trim(), to: to.trim() };
  }
}

const timeUnits: Record<string, number> = { second: 1, seconds: 1, sec: 1, secs: 1,
  minute: 60, minutes: 60, min: 60, mins: 60, hour: 3600, hours: 3600, hr: 3600, hrs: 3600 };

export function scalarQuantity(text: string) {
  const parts = normalizeQuote(text).toLowerCase().match(/^(\d{1,8}(?:\.\d{1,4})?)(?: ?([\p{L}%]+))?$/u);
  if (!parts) return;
  const [, raw, unit = ''] = parts;
  const seconds = Object.hasOwn(timeUnits, unit) ? timeUnits[unit] : undefined;
  return seconds ? { unit: 'time', value: Math.round(Number(raw) * 10_000) * seconds }
    : { unit, value: Number(raw) };
}

export function readChoice(value: unknown): Choice | undefined {
  const choice = record(value);
  if (!choice || !boundedText(choice.stem, 500) || !boundedText(choice.correctId, 80)
    || !Array.isArray(choice.options) || choice.options.length < 3 || choice.options.length > 4) return;
  const options: Choice['options'] = [];
  const ids = new Set<string>();
  const labels = new Set<string>();
  const equivalentValues = new Set<string>();
  for (const item of choice.options) {
    const option = record(item);
    if (!option || !boundedText(option.id, 80) || !boundedText(option.label, 200)) return;
    const id = option.id.trim();
    const label = option.label.trim();
    const key = normalizeCardText(label).toLowerCase();
    const quantity = scalarQuantity(label);
    const numericKey = quantity && JSON.stringify(quantity);
    if (ids.has(id) || labels.has(key) || (numericKey && equivalentValues.has(numericKey))) return;
    if (numericKey) equivalentValues.add(numericKey);
    ids.add(id);
    labels.add(key);
    options.push({ id, label });
  }
  const correctId = choice.correctId.trim();
  if (ids.has(correctId)) return { stem: choice.stem.trim(), options, correctId };
}

export function readCard(value: unknown): Card | undefined {
  const card = record(value);
  if (!card) return;
  const { page, concept, question, explanation, expectedIdeas } = card;
  const evidence = readEvidence(card.evidence);
  if (!pageNumber(page) || !boundedText(concept, 160) || !conceptKey(concept) || !boundedText(question, 500)
    || !boundedText(explanation, 1_500) || !Array.isArray(expectedIdeas) || !expectedIdeas.length
    || expectedIdeas.length > 12 || !expectedIdeas.every(idea => boundedText(idea, 500)) || !evidence) return;
  const choice = readChoice(card.choice);
  return {
    page, concept: concept.trim(), question: question.trim(), explanation: explanation.trim(),
    expectedIdeas: expectedIdeas.map(idea => idea.trim()), evidence, ...(choice ? { choice } : {}),
  };
}

export function normalizeQuote(value: string) {
  return value.normalize('NFKC').replace(/\u00AD/gu, '').replace(/\s+/gu, ' ').trim();
}

export function resolveBlockEvidence(page: Page, card: Card): Card | undefined {
  if (!page.evidenceBlocks || card.evidence.kind !== 'text') return card;
  const { blockId, quote } = card.evidence;
  const tokens = quote.split(/\s+/u).map(token => token.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'));
  const start = /^[\p{L}\p{N}]/u.test(quote) ? '(?<![\\p{L}\\p{N}])' : '';
  const end = /[\p{L}\p{N}]$/u.test(quote) ? '(?![\\p{L}\\p{N}])' : '';
  const pattern = new RegExp(start + tokens.join('\\s+') + end, 'gu');
  let matched: { id: string; text: string } | undefined;
  for (const block of page.evidenceBlocks) {
    if (blockId && blockId !== block.id) continue;
    const source = page.text.slice(block.start, block.end);
    pattern.lastIndex = 0;
    const first = pattern.exec(source);
    if (!first) continue;
    if (blockId) { matched = { id: block.id, text: first[0] }; break; }
    pattern.lastIndex = first.index + 1;
    if (matched || pattern.test(source)) return;
    matched = { id: block.id, text: first[0] };
  }
  if (matched) return { ...card, evidence: { ...card.evidence, blockId: matched.id, quote: matched.text } };
}

export function supportsCard(page: Page, card: Card) {
  if (card.page !== page.page) return false;
  if (card.evidence.kind === 'arrow') return Boolean(page.image);
  if (card.evidence.kind === 'diagram') {
    const claims = [card.question, card.explanation, ...card.expectedIdeas, card.evidence.description];
    return Boolean(page.image) && !claims.some(claim => /\b(?:arrows?|arrowheads?|(?:counter|anti)?clockwise)\b/iu.test(claim));
  }
  const quote = normalizeQuote(card.evidence.quote);
  const source = normalizeQuote(page.text);
  if (page.evidenceBlocks) {
    const id = card.evidence.blockId;
    const block = page.evidenceBlocks.find(candidate => candidate.id === id);
    if (!block || !page.text.slice(block.start, block.end).includes(card.evidence.quote)) return false;
  }
  return Boolean(quote) && source.includes(quote) && (!card.evidence.header || source.includes(normalizeQuote(card.evidence.header)));
}

export function conceptKey(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function normalizeCardText(value: string) {
  return value.normalize('NFKC').replace(/\s+/gu, ' ').trim();
}

function rubricKey(ideas: string[]) {
  return ideas.map(normalizeCardText).sort();
}

function directedEndpoints(evidence: Extract<Evidence, { kind: 'arrow' }>) {
  return [conceptKey(evidence.from), conceptKey(evidence.to)];
}

export function cardContentKey(card: Card) {
  const endpoints = card.evidence.kind === 'arrow' ? directedEndpoints(card.evidence) : null;
  return JSON.stringify([normalizeCardText(card.question), rubricKey(card.expectedIdeas), endpoints, normalizeCardText(card.explanation)]);
}

export function cardEvidenceKey(card: Card, expectedIdeas = card.expectedIdeas, explanation: string | null = card.explanation) {
  const { evidence } = card;
  const citation = evidence.kind === 'text' ? normalizeQuote(evidence.quote)
    : evidence.kind === 'diagram' ? normalizeCardText(evidence.description)
      : directedEndpoints(evidence);
  return JSON.stringify([evidence.kind, citation, rubricKey(expectedIdeas), explanation === null ? null : normalizeCardText(explanation)]);
}

export function readFeedback(value: unknown): { rating: 'understood' | 'partial' | 'missed'; gotRight: string; correction: string } | undefined {
  const feedback = record(value);
  if (!feedback) return;
  const { rating, gotRight, correction } = feedback;
  if (rating !== 'understood' && rating !== 'partial' && rating !== 'missed') return;
  if (typeof gotRight !== 'string' || gotRight.length > 1_000
    || typeof correction !== 'string' || correction.length > 1_000) return;
  if (rating !== 'missed' && !gotRight.trim()) return;
  if (rating !== 'understood' && !correction.trim()) return;
  return { rating, gotRight: gotRight.trim(), correction: correction.trim() };
}
