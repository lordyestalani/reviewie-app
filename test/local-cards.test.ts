import assert from 'node:assert/strict';
import test from 'node:test';
import { makeLocalCards } from '../web/local-cards.ts';
import { extractPageEvidence } from '../web/pdf.ts';

const line = (str: string, x: number, y: number) => ({ str, width: str.length * 4,
  transform: [10, 0, 0, 10, x, y], hasEOL: true });

function table(rows: string[][], footnote?: string) {
  const items = [['Equipment', 'Wait time'], ...rows].flatMap(([label, value], index) => [
    line(label, 30, 220 - 25 * index), line(value, 330, 220 - 25 * index),
  ]);
  if (footnote) items.push(line(footnote, 30, 40));
  return extractPageEvidence(8, items);
}

test('copies glossary definitions and ignores arbitrary bullets and unfinished definitions', () => {
  const source = extractPageEvidence(2, ['Glossary', 'Gantry: A frame that carries a hoist.',
    'Clamp: A device that', '- Pivot: A hinge used here.', 'Drum: A part...', 'Track: See page 10.']
    .map((value, index) => line(value, 30, 220 - 25 * index)));
  const [card, ...other] = makeLocalCards(source);
  assert.equal(other.length, 0);
  assert.equal(card.question, 'What does Gantry mean in this handout?');
  assert.deepEqual(card.expectedIdeas, ['A frame that carries a hoist.']);
  assert.deepEqual(card.evidence, { kind: 'text', quote: 'Gantry: A frame that carries a hoist.' });
  assert.equal(card.choice, undefined);
});

test('uses a named column and comparable distinct values for an exact lookup', () => {
  const source = table([['Green locker', '1 hour'], ['Orange cabinet', '30 minutes'], ['Blue cart', '15 min']]);
  const cards = makeLocalCards(source);
  assert.equal(cards.length, 3);
  assert.deepEqual(cards[0].evidence, { kind: 'text', quote: 'Green locker 1 hour', header: 'Equipment Wait time' });
  assert.equal(cards[0].question, 'What is the Wait time listed for Green locker?');
  assert.deepEqual(cards[0].choice?.options.map(option => option.label), ['1 hour', '30 minutes', '15 min']);
  assert.equal(cards[0].choice?.correctId, '1');
});

test('retains exact recall and declines unsafe values and ambiguous rows', () => {
  for (const values of [['1 hour', '60 minutes', '2 hours'], ['1 min', '1 minute', '2 minutes'],
    ['10-20 minutes', '30 minutes', '40 minutes'], ['15 minutes', '2 hours', '3 unspecified units']]) {
    const cards = makeLocalCards(table(values.map((value, index) => [`Locker ${index}`, value])));
    assert.deepEqual(cards.map(card => card.explanation), values);
    assert.ok(cards.every(card => !card.choice));
  }
  assert.equal(makeLocalCards(table([['Locker', '1 hour'], ['locker', '2 hours'], ['Cart', '3 hours']])).length, 0);
  assert.equal(makeLocalCards(table([['Locker', '1 hour'], ['Cabinet', '2 hours'], ['Cart', '3 hours']],
    '* Limits differ at night.')).length, 0);
});

test('skips a geometry table with a continuation that may qualify a cell', () => {
  const items = [['Equipment', 'Wait time'], ['Locker', '1 hour'], ['Cabinet', '2 hours'], ['Cart', '3 hours']]
    .flatMap(([label, value], index) => [line(label, 30, 220 - 25 * index), line(value, 330, 220 - 25 * index)]);
  items.push(line('only when powered', 330, 132));
  assert.equal(makeLocalCards(extractPageEvidence(8, items)).length, 0);
});

test('does not emit indistinguishable questions from separate tables with different answers', () => {
  const rows = (start: number, values: string[]) => [['Equipment', 'Wait time'],
    ...values.map((value, index) => [['Locker', 'Cabinet', 'Cart'][index], value])]
    .flatMap(([label, value], index) => [line(label, 30, start - 25 * index), line(value, 330, start - 25 * index)]);
  const items = [line('Normal operation', 30, 400), ...rows(375, ['1 hour', '2 hours', '3 hours']),
    line('Night operation', 30, 260), ...rows(235, ['4 hours', '5 hours', '6 hours'])];
  assert.equal(makeLocalCards(extractPageEvidence(8, items)).length, 0);
});

test('ends an untagged glossary when a new passage starts', () => {
  const source = extractPageEvidence(2, ['Glossary', 'Gantry: A frame that carries a hoist.',
    'Practice exercise', 'Task: Mark the box before leaving.'].map((value, index) => line(value, 30, 220 - 25 * index)));
  assert.deepEqual(makeLocalCards(source).map(card => card.concept), ['Gantry']);
  assert.ok(source.blocks.some(block => block.text.startsWith('Task:')));
});

test('keeps a qualification on a second line in a tagged definition', () => {
  const items = [
    { type: 'beginMarkedContentProps', id: 'h' }, line('Glossary', 30, 220), { type: 'endMarkedContent' },
    { type: 'beginMarkedContentProps', id: 'p' }, line('Gantry: A frame that carries a hoist.', 30, 195),
    line('It is used for light loads only.', 30, 182), { type: 'endMarkedContent' },
  ];
  const source = extractPageEvidence(2, items, { role: 'Root', children: [
    { role: 'H1', children: [{ type: 'content', id: 'h' }] }, { role: 'P', children: [{ type: 'content', id: 'p' }] },
  ] });
  assert.equal(source.blocks[1].origin, 'structure');
  assert.equal(makeLocalCards(source)[0].explanation, 'A frame that carries a hoist.\nIt is used for light loads only.');
});

test('cycles through distinct nearby rows instead of reusing the first alternatives', () => {
  const values = Array.from({ length: 8 }, (_, index) => (index + 1) + ' minutes');
  const source = table(values.map((value, index) => ['Locker ' + (index + 1), value]));
  const cards = makeLocalCards(source);
  assert.equal(cards.length, 8);
  assert.deepEqual(makeLocalCards(source), cards);
  const alternatives = new Set<string>();
  for (const card of cards) {
    const question = card.choice!;
    const labels = question.options.map(option => option.label);
    assert.equal(new Set(labels).size, 4);
    assert.equal(question.options.find(option => option.id === question.correctId)?.label, card.explanation);
    labels.filter(label => label !== card.explanation).forEach(label => alternatives.add(label));
  }
  assert.deepEqual(alternatives, new Set(values));
  assert.deepEqual(cards[4].choice?.options.map(option => option.label), values.slice(4));
  const small = makeLocalCards(table([['Locker', '1 minute'], ['Cart', '2 minutes']]));
  assert.ok(small.every(card => !card.choice));
});
