import assert from 'node:assert/strict';
import test from 'node:test';
import { extractPageEvidence, extractPageText, hasSelectableText, marginOrnament, parseRange, quoteWithContext, requiresPageImage } from '../web/pdf.ts';
import { sampleCards, sampleDiagramAlt, sampleSourceText } from '../web/sample.ts';
import { readCard } from '../src/contracts.ts';

test('selects an inclusive physical page range without the Worker request cap', () => {
  assert.deepEqual(parseRange('range', '8', '12', 40), [8, 9, 10, 11, 12]);
  assert.deepEqual(parseRange('all', '', '', 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(parseRange('range', ' 3 ', '3', 3), [3]);
  for (const [from, to] of [['0', '5'], ['12', '8'], ['', '5'], ['1e1', '12'], ['8.5', '12'], ['1', '41']]) {
    assert.throws(() => parseRange('range', from, to, 40), /1 to 40/);
  }
});

test('preserves PDF text lines and ignores decorative page numbering during readability checks', () => {
  const text = extractPageText([
    { str: '  The', hasEOL: false }, { str: 'butterfly ', hasEOL: true },
    { type: 'endMarkedContent' }, { str: 'Page  8', hasEOL: true },
  ]);
  assert.equal(text, 'The butterfly\nPage 8');
  assert.equal(hasSelectableText(text), true);
  assert.equal(hasSelectableText('8\nPage 9 of 40'), false);
  assert.equal(hasSelectableText(''), false);
  assert.equal(hasSelectableText('2 + 2 = 4'), true);
});

test('adds bounded context only when the saved quote identifies a unique passage', () => {
  const quote = 'The valve opens.';
  assert.equal(quoteWithContext('Pressure rises first.\nThe valve opens.\nAir escapes.', quote),
    'Pressure rises first. The valve opens. Air escapes.');
  assert.equal(quoteWithContext(`${quote} In both examples, ${quote}`, quote), quote);
  assert.equal(quoteWithContext('A page without the saved quote.', quote), quote);
  assert.equal(quoteWithContext(`${'x'.repeat(900)}${quote}${'y'.repeat(900)}`, quote), quote);
});

test('keeps aligned table cells in their rows and reads prose in column order', () => {
  const item = (str: string, x: number, y: number) => ({
    str, width: str.length * 3, transform: [10, 0, 0, 10, x, y], hasEOL: true,
  });
  const table = [
    item('Case', 20, 120), item('Open vent', 20, 100), item('Closed vent', 20, 80),
    item('Limit', 180, 120), item('30 degrees', 180, 100), item('10 degrees', 180, 80),
  ];
  assert.equal(extractPageText(table), 'Case Limit\nOpen vent 30 degrees\nClosed vent 10 degrees');
  const left = ['Pressure is measured in the chamber.', 'The valve opens above the pressure limit.', 'Air escapes into the return chamber.'];
  const right = ['Sensors report temperature every minute.', 'The readings are stored in the daily log.', 'Maintenance reviews them once per week.'];
  const columns = left.flatMap((line, index) => [item(line, 20, 120 - index * 20), item(right[index], 210, 120 - index * 20)]);
  assert.equal(extractPageText(columns), [...left, ...right].join('\n'));
});

test('requires a render for painted vectors and images on text and diagram-only pages', () => {
  const ops = { showText: 44, constructPath: 91, stroke: 20, fill: 22, endPath: 28, paintImageXObject: 85 };
  assert.equal(requiresPageImage([44], [], ops), false);
  assert.equal(requiresPageImage([28], [], ops), false);
  assert.equal(requiresPageImage([91], [[28]], ops), false);
  assert.equal(requiresPageImage([44, 91], [null, [20]], ops), true);
  assert.equal(requiresPageImage([85], [], ops), true);
  assert.equal(requiresPageImage([44, 91], [null, [22, [], [10, 10, 12, 12]]], ops, true), false);
  assert.equal(requiresPageImage([91], [[22, [], [10, 10, 12, 12]]], ops), true);
});

test('recognizes only isolated, unreferenced filled corner squares as ornament candidates', () => {
  const ops = { constructPath: 91, stroke: 20, fill: 22, setFillRGBColor: 59, transform: 12,
    save: 10, restore: 11, paintFormXObjectBegin: 74, paintFormXObjectEnd: 75 };
  const bounds = [581, 755, 592, 766];
  const square = [22, [new Float32Array([0, 581, 755, 1, 592, 755, 1, 592, 766, 1, 581, 766, 4])], bounds];
  const color = ['#000080'];
  const view = [0, 0, 612, 792];
  const distant = [{ str: 'The handout supplies practice material.', width: 175, transform: [11, 0, 0, 11, 40, 720] }];
  const near = [{ ...distant[0], transform: [11, 0, 0, 11, 420, 755] }];
  const candidate = marginOrnament([59, 91], [color, square], ops, view, distant);
  assert.ok(candidate);
  assert.notEqual(candidate, marginOrnament([59, 91], [['#008000'], square], ops, view, distant));
  assert.equal(marginOrnament([59, 91], [color, square], ops, view, near), undefined);
  assert.equal(marginOrnament([59, 91], [color, square], ops, view, []), undefined);
  assert.equal(marginOrnament([59, 91], [color, square], ops, view, [{ ...distant[0], str: 'See the symbol.' }]), undefined);
  assert.equal(marginOrnament([59, 91, 91], [color, square, [20]], ops, view, distant), undefined);
  assert.equal(marginOrnament([12, 91], [[], square], ops, view, distant), undefined);
  assert.equal(marginOrnament([59, 10, 59, 11, 91], [['#008000'], [], color, [], square], ops, view, distant), undefined);
  assert.equal(marginOrnament([74, 59, 91, 75], [[8, 0, 0, 8, -4510, -5550], color, square, []], ops, view, distant), undefined);
});

test('keeps named table cells separate from the exact row quote and ordinary columns', () => {
  const item = (str: string, x: number, y: number) => ({ str, width: str.length * 4,
    transform: [10, 0, 0, 10, x, y], hasEOL: true });
  const rows = [['Storage location', 'Tray capacity'], ['Green locker beside the entry stair', '2 trays'],
    ['Orange cabinet in the rear hallway', '4 trays'], ['Blue cart next to the reception desk', '6 trays']];
  const items = rows.flatMap(([left, right], index) => [item(left, 30, 200 - 20 * index), item(right, 330, 200 - 20 * index)]);
  const result = extractPageEvidence(7, items);
  assert.equal(result.text, rows.map(row => row.join(' ')).join('\n'));
  assert.deepEqual(result.blocks.filter(block => block.kind === 'table-row').map(block => [block.page, block.text, block.columns]),
    rows.slice(1).map(row => [7, row.join(' '), rows[0]]));
  const prose = Array.from({ length: 4 }, (_, index) => [item('Pressure is measured in the chamber.', 30, 200 - 20 * index),
    item('Maintenance reviews the entries weekly.', 330, 200 - 20 * index)]).flat();
  assert.equal(extractPageEvidence(8, prose).blocks.some(block => block.kind === 'table-row'), false);
});

test('uses complete ordered marked-content mappings and falls back for inconsistent tags', () => {
  const heading = { role: 'H1', children: [{ type: 'content' as const, id: 'h' }] };
  const paragraph = { role: 'P', children: [{ type: 'content' as const, id: 'p' }] };
  const items = [
    { type: 'beginMarkedContentProps', id: 'h' }, { str: 'Workshop glossary', hasEOL: true }, { type: 'endMarkedContent' },
    { type: 'beginMarkedContentProps', id: 'p' }, { str: 'Load: The object lifted by a hoist.', hasEOL: true }, { type: 'endMarkedContent' },
  ];
  assert.deepEqual(extractPageEvidence(3, items, { role: 'Root', children: [heading, paragraph] }).blocks
    .map(block => [block.kind, block.heading, block.origin]), [
    ['heading', undefined, 'structure'], ['glossary', 'Workshop glossary', 'structure'],
  ]);
  for (const children of [[paragraph, heading], [heading], [heading, paragraph, paragraph]]) {
    const fallback = extractPageEvidence(3, items, { role: 'Root', children });
    assert.ok(fallback.blocks.every(block => block.origin === 'geometry'));
    assert.equal(fallback.text, 'Workshop glossary\nLoad: The object lifted by a hoist.');
  }
});

test('prepared sample uses source-supported cards and describes its directed figure accessibly', () => {
  assert.ok(sampleCards.length >= 4 && sampleCards.length <= 6);
  assert.ok(sampleCards.every(card => card.page === 1 && readCard(card)));
  const arrow = sampleCards.find(card => card.evidence.kind === 'arrow');
  assert.equal(arrow?.evidence.kind, 'arrow');
  assert.equal(arrow.evidence.from, 'Chrysalis');
  assert.equal(arrow.evidence.to, 'Adult butterfly');
  assert.match(sampleDiagramAlt, /chrysalis.*adult butterfly/i);
  assert.doesNotMatch(sampleSourceText, /chrysalis[^\n]*adult butterfly/iu);
  for (const card of sampleCards) {
    if (card.evidence.kind === 'text') assert.ok(sampleSourceText.includes(card.evidence.quote));
  }
});

test('keeps wrapped prose in its own column in the frozen computing PDF', async () => {
  const { default: rawCorpus } = await import('../evaluation/corpus.json', { with: { type: 'json' } });
  const corpus = rawCorpus as { documents: import('../evaluation/source.ts').SourceDocument[] };
  const { loadSource } = await import('../evaluation/source.ts');
  const computing = corpus.documents.find((document: { id: string }) => document.id === 'computing');
  assert.ok(computing);
  const { pages: [page] } = await loadSource(computing, new URL('./', import.meta.url));
  for (const extracted of [page.text, page.rawText!]) {
    const text = extracted.replace(/\s+/gu, ' ');
    assert.match(text, /Cache: A small store of recently used data\./u);
    assert.match(text, /A miss is fetched from the original store\./u);
    assert.ok(text.indexOf('An expired hit') < text.indexOf('A miss is fetched'));
  }
  const { makeLocalCards } = await import('../web/local-cards.ts');
  const business = corpus.documents.find((document: { id: string }) => document.id === 'business');
  assert.ok(business);
  const { pages: [table] } = await loadSource(business, new URL('./', import.meta.url));
  assert.equal(makeLocalCards(table).length, 8);
  assert.equal(makeLocalCards(table).filter(card => card.choice).length, 8);
});
