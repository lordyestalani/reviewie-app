import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeAdjudication } from './score.ts';

const key = [
  { id: 'route-rule', document: 'route', page: 1, answers: [
    ['en', 'understood', 'English probe'],
    ['en-fil', 'understood', 'Taglish probe'],
    ['en', 'missed', 'Wrong probe'],
  ] },
  { id: 'route-condition', document: 'route', page: 1, answers: [] },
  { id: 'engineering-units', document: 'engineering', page: 3, answers: [] },
] as const;

test('counts every keyed objective once and tracks unjudged feedback separately from wrong ratings', () => {
  const result = summarizeAdjudication(key, {
    'route-rule': { outcome: 'full', feedback: { 0: 'partial', 1: null, 2: 'understood' } },
    'route-condition': { outcome: 'missing', loss: 'verification' },
  });
  assert.deepEqual(result.aggregate.coverage, { eligible: 3, full: 1, partial: 0, missing: 1, unjudged: 1 });
  assert.equal(result.documents.route.losses.verification, 1);
  assert.equal(result.aggregate.feedback['en'].matrix.understood.partial, 1);
  assert.equal(result.aggregate.feedback['en'].matrix.missed.understood, 1);
  assert.equal(result.aggregate.feedback['en-fil'].unscorable, 1);
  assert.equal(result.aggregate.feedback['en-fil'].matrix.understood.missed, 0);
  assert(!JSON.stringify(result).includes('Taglish probe'));
});

test('refuses unknown objectives and feedback outside the prewritten probes', () => {
  assert.throws(() => summarizeAdjudication(key, { 'unknown': { outcome: 'missing' } }), /unknown objective/u);
  assert.throws(() => summarizeAdjudication(key, { 'route-rule': { feedback: { 3: 'missed' } } }), /unknown answer probe/u);
});
