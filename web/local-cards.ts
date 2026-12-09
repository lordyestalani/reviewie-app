import { conceptKey, readCard, scalarQuantity, supportsCard, type Card, type Choice } from '../src/contracts.ts';
import type { PageEvidence, SourceBlock } from './pdf.ts';

function columnChoice(values: string[], index: number, stem: string): Choice | undefined {
  if (values.length < 3) return;
  const quantities = values.map(scalarQuantity);
  if (!quantities.every(quantity => quantity && quantity.unit === quantities[0]?.unit)
    || new Set(quantities.map(quantity => quantity?.value)).size !== values.length) return;
  const rows = Array.from({ length: Math.min(4, values.length) }, (_, offset) => (index + offset) % values.length);
  const options = rows.sort((left, right) => left - right)
    .map(row => ({ id: String(row + 1), label: values[row] }));
  return { stem, options, correctId: String(index + 1) };
}

const uncertainAnnotation = /[*†‡\[\]¹²³⁴⁵⁶⁷⁸⁹⁰]|\b(?:footnote|see note|see page|n\/a)\b|\.{2,}|…/iu;

function tableCards(table: SourceBlock[], page: PageEvidence): Card[] {
  const [header, ...rows] = table;
  const columns = header.columns;
  if (header.kind !== 'table-header' || !columns || rows.length < 2
    || new Set(columns.map(conceptKey)).size !== columns.length
    || columns.some(column => !conceptKey(column) || uncertainAnnotation.test(column))) return [];
  const keys = rows.map(row => row.cells?.[0] ?? '');
  if (keys.some(key => !conceptKey(key) || uncertainAnnotation.test(key) || /[/]|\b(?:aka|or)\b/iu.test(key))
    || new Set(keys.map(conceptKey)).size !== keys.length
    || rows.some(row => row.cells?.length !== columns.length || uncertainAnnotation.test(row.text))) return [];
  const cards: Card[] = [];
  for (const [column, name] of columns.entries()) {
    if (!column) continue;
    const values = rows.map(row => row.cells![column]);
    if (values.some(value => !value.trim() || /^(?:[-–—]+|ditto|same|none available)$/iu.test(value))) continue;
    for (const [index, row] of rows.entries()) {
      const question = `What is the ${name} listed for ${keys[index]}?`;
      cards.push({ page: page.page, concept: `${name} for ${keys[index]}`, question,
        explanation: values[index], expectedIdeas: [values[index]], evidence: { kind: 'text', quote: row.text, header: header.text },
        choice: columnChoice(values, index, question) });
    }
  }
  return cards;
}

export function makeLocalCards(page: PageEvidence): Card[] {
  const cards: Card[] = [];
  const tables = new Map<number, SourceBlock[]>();
  const pairs = new Map<string, Card[]>();
  for (const block of page.blocks) {
    if (block.table !== undefined) {
      const table = tables.get(block.table) ?? [];
      table.push(block);
      tables.set(block.table, table);
    }
    if (block.kind !== 'glossary' || uncertainAnnotation.test(block.text)) continue;
    const separator = block.text.indexOf(': ');
    const term = block.text.slice(0, separator);
    const definition = block.text.slice(separator + 2);
    if (separator < 1 || !conceptKey(term) || !/\p{L}.*[.!?]$/su.test(definition) || definition.split(/\s+/u).length < 3) continue;
    const key = conceptKey(term);
    const matches = pairs.get(key) ?? [];
    matches.push({ page: page.page, concept: term, question: `What does ${term} mean in this handout?`,
      explanation: definition, expectedIdeas: [definition], evidence: { kind: 'text', quote: block.text } });
    pairs.set(key, matches);
  }
  for (const matches of pairs.values()) if (matches.length === 1) cards.push(matches[0]);
  if (!page.blocks.some(block => block.kind === 'paragraph' && /^\s*(?:[*†‡]|notes?\s*:|footnotes?\b)/iu.test(block.text)
    || block.kind === 'bullet' && /^[*†‡]/u.test(block.text))) {
    for (const table of tables.values()) cards.push(...tableCards(table, page));
  }
  const questions = new Map<string, number>();
  for (const { question } of cards) {
    const key = conceptKey(question);
    questions.set(key, (questions.get(key) ?? 0) + 1);
  }
  return cards.flatMap(candidate => {
    if (questions.get(conceptKey(candidate.question)) !== 1) return [];
    const card = readCard(candidate);
    return card && supportsCard(page, card) ? [card] : [];
  });
}
