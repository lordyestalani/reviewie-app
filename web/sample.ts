import type { Card, Choice } from '../src/contracts.ts';

export const sampleTitle = 'The butterfly life cycle';

export const sampleDiagram = new URL('./butterfly-cycle.svg', import.meta.url).href;
export const sampleQuestionDiagram = new URL('./butterfly-question.svg', import.meta.url).href;
export const sampleQuestionDiagramAlt = 'Four circles form a clockwise loop: Egg at upper left, Caterpillar at upper right, Chrysalis at lower right, and an unlabeled circle at lower left. Each circle points to the next.';
export const sampleDiagramAlt = 'Four drawings connected by arrows in a circle. An egg on a leaf leads to a caterpillar, then a hanging chrysalis, then an adult butterfly. The arrow from the adult leads back to the egg.';

const egg = 'A tiny caterpillar hatches from the egg.';
const larva = 'The caterpillar is the larva. It feeds and grows.';
const pupa = 'Chrysalis is the name for a butterfly’s pupa. During this stage, the butterfly changes form.';
const adult = 'An adult female butterfly can lay eggs and begin another life cycle.';
export const sampleSourceText = [egg, larva, pupa, adult].join('\n');

function choice(stem: string, labels: [string, string, string], correctId: string): Choice {
  return { stem, options: labels.map((label, index) => ({ id: String(index + 1), label })), correctId };
}

export const sampleCards: Card[] = [
  {
    page: 1,
    concept: 'egg hatches',
    question: 'What hatches from a butterfly egg?',
    explanation: egg,
    expectedIdeas: ['A caterpillar hatches from the egg.'],
    evidence: { kind: 'text', quote: egg },
    choice: choice('What hatches from a butterfly egg?', ['Chrysalis', 'Caterpillar', 'Adult butterfly'], '2'),
  },
  {
    page: 1,
    concept: 'larva growth',
    question: 'What does the caterpillar do during the larva stage?',
    explanation: larva,
    expectedIdeas: ['The caterpillar feeds.', 'It grows.'],
    evidence: { kind: 'text', quote: larva },
    choice: choice('Which pair of activities describes the caterpillar during the larva stage?', [
      'Flies and lays eggs', 'Hangs from a twig and emerges as a caterpillar', 'Feeds and grows',
    ], '3'),
  },
  {
    page: 1,
    concept: 'chrysalis to adult',
    question: 'Follow the arrow from the chrysalis. What stage comes next?',
    explanation: 'The arrow from the chrysalis points to the adult butterfly.',
    expectedIdeas: ['The adult butterfly comes after the chrysalis.'],
    evidence: { kind: 'arrow', from: 'Chrysalis', to: 'Adult butterfly' },
    choice: choice('Follow the outgoing arrow from the chrysalis to the unlabeled stage. What belongs there?', [
      'Adult butterfly', 'Caterpillar', 'Egg',
    ], '1'),
  },
  {
    page: 1,
    concept: 'pupa stage name',
    question: 'What is a butterfly’s pupa called?',
    explanation: pupa,
    expectedIdeas: ['It is called a chrysalis.'],
    evidence: { kind: 'text', quote: pupa },
    choice: choice('What is a butterfly’s pupa called?', ['Caterpillar', 'Egg', 'Chrysalis'], '3'),
  },
  {
    page: 1,
    concept: 'adult starts another cycle',
    question: 'How can an adult female butterfly start another life cycle?',
    explanation: adult,
    expectedIdeas: ['It lays eggs.'],
    evidence: { kind: 'text', quote: adult },
    choice: choice('How can an adult female butterfly start another life cycle?', [
      'Forms a chrysalis', 'Lays eggs', 'Hatches from an egg',
    ], '2'),
  },
];
