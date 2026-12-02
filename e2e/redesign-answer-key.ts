import type { Card } from '../src/contracts.ts';

function recall(page: number, concept: string, question: string, answer: string, quote = answer): Card {
  return { page, concept, question, explanation: answer, expectedIdeas: [answer], evidence: { kind: 'text', quote } };
}

// Human-authored objectives. The logo and the cover teach no objective.
const capacityRows = [
  ['Green locker beside the entry stair', '2 trays'],
  ['Orange cabinet in the rear hallway', '4 trays'],
  ['Blue cart next to the reception desk', '6 trays'],
] as const;

export const redesignAnswerKey: Card[] = [
  recall(2, 'drift tray', 'What is a drift tray?', 'A tray that holds loose samples during sorting.',
    'Drift tray: A tray that holds loose samples during sorting.'),
  recall(2, 'station seal', 'What is a station seal?', 'A tag that identifies the station that packed a sample.',
    'Station seal: A tag that identifies the station that packed a sample.'),
  ...capacityRows.map(([label, value], index) => {
    const card = recall(3, `tray capacity for ${label}`, `What is the tray capacity for ${label}?`, value, `${label} ${value}`);
    return { ...card, choice: { stem: card.question, correctId: String(index + 1),
      options: capacityRows.map(([, answer], i) => ({ id: String(i + 1), label: answer })) } };
  }),
  recall(4, 'latch release', 'What releases the latch, and what opens?', 'Heat releases the latch and opens the vent.'),
  recall(4, 'airflow condition', 'When does air escape according to the handout?', 'Air escapes while the vent is open.'),
  recall(4, 'wax and vent overlap', 'Can wax harden before the vent closes?', 'Wax can harden while the vent is still open.'),
  recall(4, 'closure restriction', 'When may the vent be closed?', 'Close the vent only after the tray has cooled.'),
  recall(5, 'pressure during pumping', 'When does pressure rise?',
    'The pressure rises when the pump pushes water into the chamber.'),
  recall(5, 'valve opening', 'When does the valve open?', 'The valve opens at its set limit.'),
  recall(5, 'drain flow', 'Where does the water flow?', 'Water flows out into the drain.'),
  recall(5, 'temperature and venting', 'When does the temperature stay low?',
    'Temperature stays low as the air leaves the chamber through a slot.'),
  recall(5, 'record both readings', 'What does the technician record?', 'A technician records both readings.'),
  recall(5, 'log check', 'When is the log checked?', 'The log is checked before closing.'),
  { page: 6, concept: 'direction between stations', question: 'Where does the arrow from the return desk point?',
    explanation: 'The arrow points from the return desk to the sorting shelf.', expectedIdeas: ['Sorting shelf'],
    evidence: { kind: 'arrow', from: 'Return desk', to: 'Sorting shelf' } },
];
