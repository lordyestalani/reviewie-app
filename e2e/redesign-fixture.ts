// Fixed, invented handout for the redesign comparison. Coordinates are PDF points.
const text = (x: number, y: number, value: string) => `BT /F1 11 Tf ${x} ${y} Td (${value}) Tj ET`;
const lines = (x: number, y: number, values: string[]) => values.map((value, index) => text(x, y - 20 * index, value));
const ornament = '0 0 0.5 rg 581 755 11 11 re f 0 g';
const diagram = '2 w 45 540 105 44 re S 260 540 105 44 re S 150 562 m 260 562 l 246 572 m 260 562 l 246 552 l S';

const pages = [
  [text(40, 720, 'Field station training guide')],
  lines(40, 720, ['Glossary', 'Drift tray: A tray that holds loose samples during sorting.',
    'Station seal: A tag that identifies the station that packed a sample.']),
  [text(40, 720, 'Equipment limits'), ...[
    ['Storage location and equipment label', 'Tray capacity'],
    ['Green locker beside the entry stair', '2 trays'],
    ['Orange cabinet in the rear hallway', '4 trays'],
    ['Blue cart next to the reception desk', '6 trays'],
  ].flatMap(([label, value], index) => [text(40, 680 - 30 * index, label), text(350, 680 - 30 * index, value)])],
  [...lines(40, 720, ['Vent operation', 'Heat releases the latch and opens the vent.',
    'Air escapes while the vent is open.', 'Wax can harden while the vent is still open.',
    'Close the vent only after the tray has cooled.']), ornament],
  [...lines(40, 700, ['The pressure rises when the pump', 'pushes water into the chamber.',
    'The valve opens at its set limit.', 'Water flows out into the drain.']),
    ...lines(350, 700, ['Temperature stays low as the air', 'leaves the chamber through a slot.',
      'A technician records both readings.', 'The log is checked before closing.']), ornament],
  [text(75, 558, 'Return desk'), text(280, 558, 'Sorting shelf'), diagram],
  [text(40, 720, 'Field station notes')],
];

export const redesignRange = [2, 3, 4, 5, 6] as const;

export function redesignFixture(ambiguousTable = false) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + 2 * i} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  for (const [index, commands] of pages.entries()) {
    const content = commands.join('\n');
    const stream = ambiguousTable && index === 2
      ? content.replace('Orange cabinet in the rear hallway', 'Green locker beside the entry stair') : content;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + 2 * index} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    );
  }
  return pdfFile('Field station training guide.pdf', objects);
}

export function taggedGlossaryFixture(inconsistent = false) {
  const stream = [
    `/H1 <</MCID 0>> BDC ${text(40, 720, 'Glossary')} EMC`,
    `/P <</MCID 1>> BDC ${text(40, 690, 'Gantry: A frame that carries a hoist.')} EMC`,
  ].join('\n');
  const order = inconsistent ? '8 0 R 7 0 R' : '7 0 R 8 0 R';
  return pdfFile('Tagged glossary.pdf', [
    '<< /Type /Catalog /Pages 2 0 R /MarkInfo << /Marked true >> /StructTreeRoot 6 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [4 0 R] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /StructParents 0 /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    `<< /Type /StructTreeRoot /K [${order}] /ParentTree 9 0 R >>`,
    '<< /Type /StructElem /S /H1 /P 6 0 R /Pg 4 0 R /K 0 >>',
    '<< /Type /StructElem /S /P /P 6 0 R /Pg 4 0 R /K 1 >>',
    '<< /Nums [0 [7 0 R 8 0 R]] >>',
  ]);
}

export function denseCheckpointFixture() {
  const rows = ['The first marker is Indigo.', ...Array.from({ length: 149 }, (_, index) =>
    `This training filler line ${index + 1} provides printable words for a long physical page and supplies no study objective.`),
    'The last marker is Silver.'];
  const stream = rows.map((value, index) => text(30, 2450 - 15 * index, value)).join('\n');
  return pdfFile('Dense checkpoint test.pdf', [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [4 0 R] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 780 2500] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ]);
}

export function visionRoutingFixture(annotated = false) {
  const descriptive = (page: number) => text(40, 720, `The activity code on this sheet is V-${page}.`);
  const commands = [[descriptive(1), ornament], [descriptive(2), ornament], [descriptive(3)],
    [descriptive(4), diagram], [descriptive(5), diagram],
    [descriptive(6), ornament, '2 w 90 320 m 240 470 l 221 465 m 240 470 l 236 451 l S'],
    [diagram], [descriptive(8), '1 w 581 755 m 592 766 l 590 762 m 592 766 l 588 765 l S']];
  if (annotated) commands[5].push(text(40, 700, 'Caption: The diagonal arrow is the return route.'),
    text(405, 460, 'Legend: After inspection'), text(75, 300, 'Inspection station'), text(245, 485, 'Return station'));
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${commands.length} /Kids [${commands.map((_, i) => `${4 + 2 * i} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  for (const [index, page] of commands.entries()) {
    const stream = page.join('\n');
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + 2 * index} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  }
  return pdfFile('Vision routing fixtures.pdf', objects);
}

function pdfFile(name: string, objects: string[]) {
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = `${String(body.length).padStart(10, '0')} 00000 n `;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.join('\n')}\n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(body, 'ascii') };
}
