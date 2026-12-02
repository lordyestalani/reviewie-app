import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../src/worker.ts';
import type { Page } from '../src/contracts.ts';

test('resolves a missing block ID only from a unique exact source span and verifies the claim', async () => {
  const quote = 'Pressure rises when the pump\npushes water into the chamber.';
  const other = 'The valve opens at its limit.';
  const text = `${quote}\n${other}\n${other}`;
  const page: Page = { page: 5, text, evidenceBlocks: [
    { id: 'p5-0', start: 0, end: quote.length },
    { id: 'p5-62', start: quote.length + 1, end: text.length },
  ] };
  const card = { page: 5, concept: 'pumping pressure', question: 'When does pressure rise?',
    explanation: 'Pressure rises when the pump pushes water into the chamber.', expectedIdeas: ['When the pump pushes water into the chamber.'],
    evidence: { kind: 'text', quote: quote.replace('\n', ' ') } };
  const proposals = [card, { ...card, evidence: { kind: 'text', quote: other } },
    { ...card, evidence: { ...card.evidence, blockId: 'p5-62' } },
    { ...card, evidence: { ...card.evidence, blockId: 'p6-0' } }];
  const sent: string[] = [];
  const result = await worker.fetch(new Request('https://reviewie.local/api/generate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pages: [page], deferChoices: true }),
  }), { AI: { async run(_model, { messages }) {
    sent.push(JSON.stringify(messages[1].content));
    return { response: sent.length === 1 ? { cards: proposals } : { confirmed: [0] } };
  } } });
  const body = await result.json() as { cards: unknown[]; pages: { rejectedCards: number }[] };
  assert.equal(sent.length, 2);
  assert.match(sent[1], /p5-0/u);
  assert.deepEqual(body.cards, [{ ...card, explanation: quote, evidence: { kind: 'text', quote, blockId: 'p5-0' } }]);
  assert.equal(body.pages[0].rejectedCards, 3);
});

test('requires the direction in the rubric for a verified relationship between the two named endpoints', async () => {
  const card = { page: 6, concept: 'direction', question: 'What is the relationship between the Return desk and the Sorting shelf?',
    explanation: 'The diagram shows a directional flow from the Return desk to the Sorting shelf.',
    expectedIdeas: ['Return desk', 'Sorting shelf'], evidence: { kind: 'arrow', from: 'Return desk', to: 'Sorting shelf' } };
  let starts = 0;
  const result = await worker.fetch(new Request('https://reviewie.local/api/generate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      pages: [{ page: 6, text: 'Return desk Sorting shelf', image: 'data:image/png;base64,AA==' }], deferChoices: true,
    }),
  }), { AI: { async run(_model, { messages }) {
    starts++;
    if (starts === 2) assert.match(JSON.stringify(messages[1].content), /From Return desk to Sorting shelf/u);
    return { response: starts === 1 ? { cards: [card] } : { confirmed: [0] } };
  } } });
  const body = await result.json() as { cards: unknown[] };
  assert.deepEqual(body.cards, [{ ...card, expectedIdeas: ['From Return desk to Sorting shelf.'] }]);
});

test('keeps structured recall grounded when the model adds a condition, obligation or supplied rubric idea', async () => {
  const sources = ['Water flows out into the drain.', 'Temperature stays low as the air leaves the chamber through a slot.',
    'The log is checked before closing.'];
  const text = sources.join('\n');
  const page = { page: 5, text, evidenceBlocks: [{ id: 'p5-0', start: 0, end: text.length }] };
  const cards = [
    { question: 'Where does the water flow once the valve opens?', explanation: 'When the valve opens, the water flows out into the drain.',
      expectedIdeas: ['Water flows out into the drain'] },
    { question: 'What happens to the temperature as air leaves the chamber through a slot?',
      explanation: 'As air exits the chamber via the slot, the temperature remains low.',
      expectedIdeas: ['Temperature stays low', 'Air leaves the chamber through a slot'] },
    { question: 'When is the log checked?', explanation: 'The log must be checked before closing.', expectedIdeas: ['Before closing.'] },
  ].map((body, index) => ({ ...body, page: 5, concept: String(index),
    evidence: { kind: 'text', blockId: 'p5-0', quote: sources[index] } }));
  let starts = 0;
  const result = await worker.fetch(new Request('https://reviewie.local/api/generate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pages: [page], deferChoices: true }),
  }), { AI: { async run() { return { response: ++starts === 1 ? { cards } : { confirmed: [0, 1, 2] } }; } } });
  const body = await result.json() as { cards: typeof cards };
  assert.deepEqual(body.cards.map(({ explanation }) => explanation), sources);
  assert.equal(body.cards[0].question, 'Where does the water flow?');
  assert.deepEqual(body.cards[1].expectedIdeas, ['Temperature stays low']);
  assert.equal(starts, 2);
});

test('treats a temporal observation as timing when the model invents a cause', async () => {
  const quote = 'The pressure rises when the pump pushes water into the chamber.';
  const card = { page: 5, concept: 'pressure during pumping', question: 'What causes the pressure to rise?',
    explanation: 'The pump causes the pressure to rise.', expectedIdeas: ['Pumping water causes the pressure to rise.'],
    evidence: { kind: 'text', blockId: 'p5-0', quote } };
  let starts = 0;
  const result = await worker.fetch(new Request('https://reviewie.local/api/generate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      pages: [{ page: 5, text: quote, evidenceBlocks: [{ id: 'p5-0', start: 0, end: quote.length }] }], deferChoices: true,
    }),
  }), { AI: { async run() { return { response: ++starts === 1 ? { cards: [card] } : { confirmed: [0] } }; } } });
  const body = await result.json() as { cards: unknown[] };
  assert.deepEqual(body.cards, [{ ...card, question: 'The pressure rises. When does this happen?',
    explanation: quote, expectedIdeas: ['When the pump pushes water into the chamber.'] }]);
});
