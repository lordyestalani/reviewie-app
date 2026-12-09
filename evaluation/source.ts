import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import type { PDFDocumentLoadingTask } from 'pdfjs-dist';
import { extractPageEvidence, extractPageText } from '../web/pdf.ts';
import type { TrialPage } from './runner.ts';

export type SourcePage = {
  page: number; title: string; lines?: string[]; columns?: string[][]; table?: string[][];
  diagram?: 'butterfly' | 'ambiguous'; exclude?: string;
};
export type SourceDocument = {
  id: string; split: string; pages: SourcePage[]; localPdf?: string; sha256?: string;
};
export const sha256 = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');

export function authoredPdf(pages: SourcePage[]) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count ' + pages.length + ' /Kids [' + pages.map((_, n) => (4 + n * 2) + ' 0 R').join(' ') + '] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  for (const [index, page] of pages.entries()) {
    if (page.page !== index + 1) throw new Error('Authored pages must be consecutive');
    const lines = [];
    const text = (value: string, x: number, y: number, size = 11) => {
      const escaped = value.replace(/[()\\]/gu, char => '\\' + char);
      lines.push('BT /F1 ' + size + ' Tf ' + x + ' ' + y + ' Td (' + escaped + ') Tj ET');
    };
    const wrap = (value: string, width: number) => {
      const lines: string[] = [];
      for (const word of value.split(' ')) {
        const last = lines.at(-1);
        if (last && last.length + word.length < width) lines[lines.length - 1] += ' ' + word;
        else lines.push(word);
      }
      return lines;
    };
    text(page.title, 38, 745, 20);
    const columns = page.columns ?? (page.lines ? [page.lines] : []);
    const width = columns.length === 1 ? 93 : 40;
    for (const [column, paragraphs] of columns.entries()) {
      let y = 700;
      for (const paragraph of paragraphs) {
        for (const line of wrap(paragraph, width)) {
          text(line, 38 + 275 * column, y);
          y -= 15;
        }
        y -= 15;
      }
    }
    for (const [row, cells] of (page.table ?? []).entries()) {
      for (const [column, value] of cells.entries()) text(value, 38 + column * 238, 700 - row * 25);
    }
    if (page.diagram) {
      const titles = page.diagram === 'butterfly' ? ['Egg', 'Caterpillar', 'Chrysalis'] : ['Left', 'Center', 'Right'];
      for (const [node, title] of titles.entries()) {
        const x = 42 + node * 190;
        text(title, x + 11, 537, 15);
        lines.push((x) + ' 520 110 42 re S');
      }
      if (page.diagram === 'butterfly') {
        lines.push('152 541 m 232 541 l 219 548 m 232 541 l 219 534 l S');
        lines.push('342 541 m 422 541 l 409 548 m 422 541 l 409 534 l S');
      } else {
        lines.push('152 529 m 422 553 l 152 553 m 422 529 l S');
      }
    }
    const stream = lines.join('\n');
    if (Buffer.byteLength(stream) !== stream.length) throw new Error('Authored PDF source must be ASCII');
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ' + (5 + index * 2) + ' 0 R >>');
    objects.push('<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream');
  }
  let pdf = '%PDF-1.4\n';
  const offsets = ['0000000000 65535 f '];
  for (const [index, object] of objects.entries()) {
    offsets.push(String(pdf.length).padStart(10, '0') + ' 00000 n ');
    pdf += (index + 1) + ' 0 obj\n' + object + '\nendobj\n';
  }
  const start = pdf.length;
  pdf += 'xref\n0 ' + offsets.length + '\n' + offsets.join('\n') + '\ntrailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + start + '\n%%EOF\n';
  return Buffer.from(pdf);
}

export async function loadSource(document: SourceDocument, root: URL, includeAmbiguous = true) {
  const bytes = document.localPdf ? await readFile(new URL(document.localPdf, root)) : authoredPdf(document.pages);
  const digest = sha256(bytes);
  if (document.localPdf && document.sha256 !== digest) throw new Error('PDF does not match the frozen corpus');
  const module = 'pdfjs-dist/legacy/build/pdf.mjs';
  const { getDocument } = await import(module) as typeof import('pdfjs-dist');
  const task: PDFDocumentLoadingTask = getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
  const pdf = await task.promise;
  const pages: TrialPage[] = [];
  try {
    for (const source of document.pages) {
      if (source.exclude && !includeAmbiguous) continue;
      const page = await pdf.getPage(source.page);
      const { items } = await page.getTextContent({ includeMarkedContent: true });
      const evidence = extractPageEvidence(source.page, items, await page.getStructTree());
      const rawText = extractPageText(items);
      if (!rawText && !source.diagram) throw new Error('Selected page has no readable text');
      let image;
      if (source.diagram) {
        const require = createRequire(import.meta.url);
        const { createCanvas } = createRequire(require.resolve('pdfjs-dist/package.json'))('@napi-rs/canvas') as {
          createCanvas(width: number, height: number): { getContext(type: string): unknown; toDataURL(type: string): string };
        };
        const viewport = page.getViewport({ scale: 1.1 });
        const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
        await page.render({ viewport, canvasContext: canvas.getContext('2d') } as Parameters<typeof page.render>[0]).promise;
        image = canvas.toDataURL('image/png');
      }
      pages.push({ ...evidence, rawText, ...(image ? { image } : {}) });
    }
    return { pages, digest };
  } finally {
    await task.destroy();
  }
}
