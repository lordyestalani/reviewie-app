import { type EvidenceBlock, type Page, limits, normalizeQuote, readEvidenceBlocks } from '../src/contracts.ts';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

export type PdfDocument = {
  pageCount: number;
  readPage(page: number, withEvidence?: boolean, omitOrnament?: boolean): Promise<Page>;
  readEvidence(page: number): Promise<PageEvidence>;
  repeatedOrnaments(selection: number[], signal: AbortSignal): Promise<Set<number>>;
  readText(page: number): Promise<string>;
  readSourcePage(page: number, signal: AbortSignal): Promise<{ image: Blob; text: string }>;
  close(): Promise<void>;
};

type Structure = Awaited<ReturnType<PDFPageProxy['getStructTree']>>;
type EvidenceKind = 'heading' | 'paragraph' | 'bullet' | 'glossary' | 'table-header' | 'table-row';
type EvidenceLine = { text: string; kind?: EvidenceKind; cells?: string[]; columns?: string[]; table?: number; row?: number; proseColumn?: number };
export type SourceBlock = EvidenceLine & {
  page: number;
  id: string;
  kind: EvidenceKind;
  origin: 'structure' | 'geometry';
  heading?: string;
  start: number;
  end: number;
};
export type PageEvidence = { page: number; text: string; blocks: SourceBlock[] };

export function parseRange(mode: 'all' | 'range', from: string, to: string, pageCount: number) {
  const start = mode === 'all' ? 1 : Number(from.trim());
  const end = mode === 'all' ? pageCount : Number(to.trim());
  if (mode === 'range' && (![from, to].every(value => /^\d+$/u.test(value.trim()))
    || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end > pageCount || end < start)) {
    throw new Error(`Enter a page range from 1 to ${pageCount}, with the first page before or equal to the last.`);
  }
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

export function extractPageText(items: readonly unknown[]) {
  const layout = alignedPageText(items);
  if (layout) return layout;
  return items.map(item => {
    if (!item || typeof item !== 'object' || !('str' in item) || typeof item.str !== 'string') return '';
    return item.str + ('hasEOL' in item && item.hasEOL ? '\n' : ' ');
  }).join('').replace(/[^\S\n]+/gu, ' ').replace(/ *\n */gu, '\n').trim();
}

type PositionedText = { text: string; x: number; y: number; right: number };

function alignedPageText(items: readonly unknown[], evidence?: EvidenceLine[]) {
  const positions: PositionedText[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object' || !('str' in item) || typeof item.str !== 'string' || !item.str.trim()) continue;
    if (!('transform' in item) || !Array.isArray(item.transform) || !('width' in item) || typeof item.width !== 'number'
      || ('dir' in item && item.dir !== 'ltr')) return;
    const [, skewY, skewX, , x, y] = item.transform;
    if (skewX || skewY || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(item.width)) return;
    positions.push({ text: item.str.trim(), x, y, right: x + item.width });
  }
  const rows: PositionedText[][] = [];
  for (const item of positions.sort((left, right) => right.y - left.y || left.x - right.x)) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0].y - item.y) <= 2) row.push(item);
    else rows.push([item]);
  }
  const cells = rows.map(row => {
    const result: PositionedText[] = [];
    for (const item of row.sort((left, right) => left.x - right.x)) {
      const previous = result.at(-1);
      if (previous && item.x - previous.right < 24) {
        previous.text += ` ${item.text}`;
        previous.right = Math.max(previous.right, item.right);
      } else result.push({ ...item });
    }
    return result;
  });
  const lines: string[] = [];
  let usedLayout = false;
  for (let index = 0; index < cells.length;) {
    const first = cells[index];
    let end = index + 1;
    if (first.length > 1) {
      while (end < cells.length && cells[end].length === first.length
        && cells[end].every((cell, i) => Math.abs(cell.x - first[i].x) <= 16)) end++;
    }
    const run = cells.slice(index, end);
    if (first.length > 1 && run.length > 1) usedLayout = true;
    // Long labels can look like prose by width. A header followed consistently
    // by labels opposite complete restrictions is stronger evidence of a table.
    const endsSentence = (cell: PositionedText) => /[.!?]$/u.test(cell.text);
    const labeledRows = first.length === 2 && run.length >= 4 && !first.some(endsSentence)
      && [0, 1].some(column => run.slice(1).every(row => !endsSentence(row[column]) && endsSentence(row[1 - column])));
    // Independent short sentence endings are common in wrapped columns.
    // Require that pattern on both sides before relaxing the long-line rule.
    const wrappedProse = (column: number) => run.slice(1).some((row, index) =>
      run[index][column].text.length >= 28 && !endsSentence(run[index][column])
      && row[column].text.length < 28 && endsSentence(row[column]));
    const proseColumns = !labeledRows && first.length === 2 && run.length >= 3
      && (run.every(row => row.every(cell => cell.text.length >= 28)) || (wrappedProse(0) && wrappedProse(1)));
    const scalarRows = first.length === 2 && run.length >= 3 && first.every(cell => !/\d|[.!?:]/u.test(cell.text))
      && run.slice(1).every(row => /\p{L}/u.test(row[0].text) && /^\d/u.test(row[1].text));
    const following = cells[end];
    const continuation = following?.length === 1 && run.length > 1 && (() => {
      const gap = run.at(-1)![0].y - following[0].y;
      const typicalGap = (first[0].y - run.at(-1)![0].y) / (run.length - 1);
      return (gap <= typicalGap && first.slice(1).some(cell => Math.abs(cell.x - following[0].x) <= 16))
        || (gap < typicalGap * 0.75 && following[0].x >= first[0].x - 4);
    })();
    const table = !proseColumns && !continuation && (labeledRows || scalarRows);
    const ordered = proseColumns
      ? [0, 1].flatMap(column => run.map(row => ({ text: row[column].text, proseColumn: column })))
      : run.map((row, number): EvidenceLine => {
          const cells = row.map(cell => cell.text);
          return { text: cells.join(' '), ...(table ? { kind: number ? 'table-row' : 'table-header',
            cells, columns: first.map(cell => cell.text), table: index, row: number } : {}) };
        });
    lines.push(...ordered.map(line => line.text));
    evidence?.push(...ordered);
    index = end;
  }
  if (usedLayout) return lines.join('\n');
}

function taggedLines(items: readonly unknown[], structure: Structure | null): EvidenceLine[] | undefined {
  if (!structure) return;
  const marked = new Map<string, { index: number; text: string[] }>();
  const stack: (string | undefined)[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    if ('type' in item && item.type === 'endMarkedContent') stack.pop();
    else if ('type' in item && item.type === 'beginMarkedContent') stack.push(undefined);
    else if ('type' in item && item.type === 'beginMarkedContentProps' && 'id' in item && typeof item.id === 'string') {
      if (marked.has(item.id)) return;
      marked.set(item.id, { index: marked.size, text: [] });
      stack.push(item.id);
    } else if ('str' in item && typeof item.str === 'string' && item.str.trim()) {
      const id = stack.findLast(value => value !== undefined);
      if (!id) return;
      marked.get(id)?.text.push(item.str.trim());
    }
  }
  if (stack.length) return;
  let last = -1;
  let used = 0;
  let invalid = false;
  const lines: EvidenceLine[] = [];
  function collect(node: Structure['children'][number]): string[] {
    if ('role' in node) return node.children.flatMap(collect);
    if (node.type !== 'content') return [];
    const item = marked.get(node.id);
    if (!item || !item.text.length || item.index <= last) { invalid = true; return []; }
    last = item.index;
    used++;
    return item.text;
  }
  function visit(node: Structure['children'][number]) {
    if (!('role' in node)) {
      const text = collect(node).join(' ');
      if (text) lines.push({ text });
      return;
    }
    if (node.role === 'Table') {
      const table = lines.length;
      const rows = node.children.flatMap(child => 'role' in child && ['THead', 'TBody', 'TFoot'].includes(child.role)
        ? child.children : [child]);
      let columns: string[] = [];
      rows.forEach((row, number) => {
        if (!('role' in row) || row.role !== 'TR') { invalid = true; return; }
        const cells = row.children.map(cell => {
          if (!('role' in cell) || cell.role !== (number ? 'TD' : 'TH') || (cell.rowSpan ?? 1) !== 1
            || (cell.colSpan ?? 1) !== 1) invalid = true;
          return collect(cell).join(' ');
        });
        if (!number) columns = cells;
        if (cells.length !== columns.length || cells.length < 2 || cells.some(cell => !cell)) invalid = true;
        lines.push({ text: cells.join(' '), kind: number ? 'table-row' : 'table-header', cells, columns, table, row: number });
      });
    } else if (/^(?:H[1-6]?|P|LI)$/u.test(node.role)) {
      const text = collect(node).join(' ');
      if (text) lines.push({ text, kind: node.role === 'LI' ? 'bullet' : node.role === 'P' ? 'paragraph' : 'heading' });
    } else node.children.forEach(visit);
  }
  structure.children.forEach(visit);
  if (!invalid && lines.length && used === [...marked.values()].filter(value => value.text.length).length) return lines;
}

export function extractPageEvidence(page: number, items: readonly unknown[], structure: Structure | null = null): PageEvidence {
  const layout: EvidenceLine[] = [];
  const aligned = alignedPageText(items, layout);
  const text = aligned ?? extractPageText(items);
  const geometry = aligned ? layout : text.split('\n').map(line => ({ text: line }));
  const glossaryTitle = /^(?:[\p{L} ]+ )?(?:glossary|definitions|key terms)$/iu;
  const token = /\S+/uy;
  const spaces = /\s*/uy;
  function blocksFrom(lines: EvidenceLine[], origin: SourceBlock['origin']) {
    let heading: string | undefined;
    let offset = 0;
    const blocks: SourceBlock[] = [];
    for (const line of lines) {
      if (!line.text) continue;
      spaces.lastIndex = offset;
      spaces.exec(text);
      const start = spaces.lastIndex;
      if (text.startsWith(line.text, start)) offset = start + line.text.length;
      else {
        offset = start;
        for (const word of line.text.split(/\s+/u)) {
          spaces.lastIndex = offset;
          spaces.exec(text);
          token.lastIndex = spaces.lastIndex;
          if (token.exec(text)?.[0] !== word) return;
          offset = token.lastIndex;
        }
      }
      const glossaryHeading = glossaryTitle.test(line.text);
      const kind = glossaryHeading ? 'heading'
        : /^[•*–-] /u.test(line.text) ? 'bullet'
        : (line.kind === undefined || line.kind === 'paragraph') && heading && glossaryTitle.test(heading)
          && /^[\p{L}\p{N}][\p{L}\p{N} ()/-]{0,79}: \S/u.test(line.text) ? 'glossary' : line.kind ?? 'paragraph';
      if (heading && glossaryTitle.test(heading) && kind !== 'glossary') heading = undefined;
      blocks.push({ ...line, text: text.slice(start, offset), page, id: `p${page}-${start}`, kind, origin, heading, start, end: offset });
      if (kind === 'heading') heading = line.text;
    }
    if (!text.slice(offset).trim()) return blocks;
  }
  const tagged = taggedLines(items, structure);
  const blocks = (tagged && blocksFrom(tagged, 'structure')) ?? blocksFrom(geometry, 'geometry') ?? [];
  return { page, text, blocks };
}

export function submissionBlocks(source: PageEvidence) {
  const blocks: EvidenceBlock[] = [];
  let previous: SourceBlock | undefined;
  for (const block of source.blocks) {
    const last = blocks.at(-1);
    const heading = block.kind === 'table-row' ? block.columns?.join(' ') : block.heading;
    if (last && previous?.kind === 'paragraph' && previous.origin === 'geometry' && block.kind === 'paragraph'
      && block.origin === 'geometry' && previous.heading === block.heading && previous.proseColumn === block.proseColumn
      && (block.proseColumn === undefined || !/[.!?]$/u.test(previous.text)) && block.end - last.start <= 2_400) {
      last.end = block.end;
    } else {
      blocks.push({ id: block.id, start: block.start, end: block.end, ...(heading && heading.length <= 200 ? { heading } : {}) });
    }
    previous = block;
  }
  return readEvidenceBlocks(blocks, source.page, source.text);
}

export function hasSelectableText(text: string) {
  return text.split('\n').some(line => /[\p{L}\p{N}]/u.test(line)
    && !/^(?:page\s+)?\d+(?:\s+of\s+\d+)?$/iu.test(line.trim()));
}

export function quoteWithContext(text: string, quote: string) {
  const source = normalizeQuote(text);
  const exact = normalizeQuote(quote);
  const start = source.indexOf(exact);
  if (!exact || start < 0 || source.indexOf(exact, start + 1) !== -1) return quote;
  const end = start + exact.length;
  const before = source.slice(Math.max(0, start - 250), start);
  const after = source.slice(end, end + 250);
  const firstBreak = before.search(/[.!?] /u);
  const lastBreak = Math.max(after.lastIndexOf('.'), after.lastIndexOf('!'), after.lastIndexOf('?'));
  const prefix = start <= 250 ? before : firstBreak < 0 ? '' : before.slice(firstBreak + 1);
  const suffix = end + 250 >= source.length ? after : after.slice(0, lastBreak + 1);
  const combined = (prefix + exact + suffix).trim();
  return combined.length <= 1500 ? combined : quote;
}

const vectorPaint = /^(?:stroke|closeStroke|fill|eoFill|fillStroke|eoFillStroke|closeFillStroke|closeEOFillStroke)$/u;
const imagePaint = /^(?:paint(?:Image|InlineImage|SolidColorImage)|shadingFill$|rawFillPath$)/u;

function paintedOperators(functions: readonly number[], args: readonly unknown[], ops: Record<string, number>) {
  const paths = new Set(Object.entries(ops).filter(([name]) => vectorPaint.test(name)).map(([, value]) => value));
  const images = new Set(Object.entries(ops).filter(([name]) => imagePaint.test(name)).map(([, value]) => value));
  return functions.flatMap((op, index) => {
    if (paths.has(op) || images.has(op)) return [index];
    const parameters = args[index];
    return op === ops.constructPath && Array.isArray(parameters) && paths.has(parameters[0]) ? [index] : [];
  });
}

export function requiresPageImage(functions: readonly number[], args: readonly unknown[], ops: Record<string, number>, hasText = false) {
  const drawing = paintedOperators(functions, args, ops);
  if (!hasText || drawing.length !== 1 || functions.includes(ops.transform)) return drawing.length > 0;
  const only = drawing[0];
  const path = args[only];
  if (functions[only] !== ops.constructPath || !Array.isArray(path) || (path[0] !== ops.fill && path[0] !== ops.eoFill)
    || !Array.isArray(path[2]) || path[2].length !== 4 || !path[2].every(Number.isFinite)) return true;
  const [left, bottom, right, top] = path[2];
  return Math.abs(right - left) > 4 || Math.abs(top - bottom) > 4;
}

function coordinates(value: unknown): number[] | undefined {
  const array = Array.isArray(value) ? value : ArrayBuffer.isView(value) && 'length' in value
    ? Array.from(value as Float32Array) : undefined;
  if (array?.every(Number.isFinite)) return array;
}

export function marginOrnament(functions: readonly number[], args: readonly unknown[], ops: Record<string, number>,
  view: readonly number[], items: readonly unknown[]) {
  const drawing = paintedOperators(functions, args, ops);
  const [index] = drawing;
  const unsupported = [ops.transform, ops.save, ops.restore, ops.paintFormXObjectBegin, ops.paintFormXObjectEnd,
    ops.beginGroup, ops.endGroup, ops.beginAnnotation, ops.endAnnotation, ops.beginMarkedContentProps,
    ops.clip, ops.eoClip, ops.setGState, ops.setFillColorN, ops.setFillTransparent];
  if (drawing.length !== 1 || functions[index] !== ops.constructPath || functions.some(value => unsupported.includes(value))) return;
  const path = args[index];
  if (!Array.isArray(path) || path[0] !== ops.fill || !Array.isArray(path[1])) return;
  const bounds = coordinates(path[2]);
  if (bounds?.length !== 4) return;
  const [left, bottom, right, top] = bounds;
  const [xMin, yMin, xMax, yMax] = view;
  const width = right - left;
  const height = top - bottom;
  if (Math.min(width, height) < 5 || Math.max(width, height) > 18 || Math.abs(width - height) > 1
    || left < xMin || right > xMax || bottom < yMin || top > yMax
    || Math.min(left - xMin, xMax - right) > 0.07 * (xMax - xMin)
    || Math.min(bottom - yMin, yMax - top) > 0.07 * (yMax - yMin)) return;
  // PDF.js packs a plain PDF rectangle as moveTo, three lineTo instructions and closePath.
  const rectangle = [0, left, bottom, 1, right, bottom, 1, right, top, 1, left, top, 4];
  const drawingPath = coordinates(path[1][0]);
  if (drawingPath?.length !== rectangle.length || !drawingPath.every((value, i) => value === rectangle[i])) return;
  const text = extractPageText(items);
  if (!hasSelectableText(text) || /\b(?:figure|diagram|legend|corner|square|icon|symbol|colou?r|swatch)\b/iu.test(text)) return;
  for (const item of items) {
    if (!item || typeof item !== 'object' || !('str' in item) || typeof item.str !== 'string' || !item.str.trim()) continue;
    if (!('transform' in item) || !Array.isArray(item.transform) || !('width' in item) || typeof item.width !== 'number') return;
    const [, skewY, skewX, size, x, y] = item.transform;
    if (skewY || skewX || ![size, x, y, item.width].every(Number.isFinite)) return;
    if (x <= right + 26 && x + item.width >= left - 26 && y <= top + 26 && y + Math.abs(size) >= bottom - 26) return;
  }
  const solidColors = [ops.setFillRGBColor, ops.setFillGray, ops.setFillCMYKColor];
  const color = functions.slice(0, index).findLastIndex(value => solidColors.includes(value));
  return JSON.stringify([view, bounds, color < 0 ? null : [functions[color], args[color]]]);
}

class PdfInputError extends Error {}

async function pageText(page: PDFPageProxy) {
  return extractPageText((await page.getTextContent()).items);
}

async function drawPage<T>(
  page: PDFPageProxy,
  longestEdge: number,
  readCanvas: (canvas: HTMLCanvasElement) => T | Promise<T>,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: longestEdge / Math.max(base.width, base.height) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const rendering = page.render({ canvas, viewport, background: '#ffffff' });
  const cancel = () => rendering.cancel();
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    await rendering.promise;
    return await readCanvas(canvas);
  } finally {
    signal?.removeEventListener('abort', cancel);
    canvas.width = 0;
    canvas.height = 0;
  }
}

function inferenceImage(page: PDFPageProxy) {
  return drawPage(page, 1_600, canvas => {
    let image = canvas.toDataURL('image/png');
    if (image.length > limits.image) image = canvas.toDataURL('image/jpeg', 0.88);
    if (image.length > limits.image) image = canvas.toDataURL('image/jpeg', 0.72);
    if (!/^data:image\/(?:png|jpeg);base64,/u.test(image) || image.length > limits.image) {
      throw new PdfInputError(`The rendered image on page ${page.pageNumber} is too large to process.`);
    }
    return image;
  });
}

function sourceImage(page: PDFPageProxy, signal: AbortSignal) {
  return drawPage(page, 3_200, canvas => new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(image => {
      if (image) resolve(image);
      else reject(new PdfInputError(`Source page ${page.pageNumber} could not be displayed.`));
    }, 'image/png');
  }), signal);
}

function wrapDocument(
  pdf: PDFDocumentProxy,
  ops: Record<string, number>,
  close: () => Promise<void>,
  rangeFailure: Promise<never>,
): PdfDocument {
  async function getPage(page: number) {
    if (!Number.isSafeInteger(page) || page < 1 || page > pdf.numPages) {
      throw new PdfInputError(`Page ${page} is outside this PDF.`);
    }
    return pdf.getPage(page);
  }

  return {
    pageCount: pdf.numPages,
    readPage(page, withEvidence, omitOrnament) {
      return Promise.race([readPage(page, withEvidence, omitOrnament), rangeFailure]);
    },
    readEvidence(page) {
      return Promise.race([readEvidence(page), rangeFailure]);
    },
    repeatedOrnaments(selection, signal) {
      return Promise.race([repeatedOrnaments(selection, signal), rangeFailure]);
    },
    readText(page) {
      return Promise.race([getPage(page).then(pageText), rangeFailure]);
    },
    readSourcePage(page, signal) {
      return Promise.race([readSourcePage(page, signal), rangeFailure]);
    },
    close,
  };

  async function readEvidence(page: number) {
    return readPageEvidence(await getPage(page));
  }

  async function readPageEvidence(source: PDFPageProxy) {
    const [{ items }, structure] = await Promise.all([
      source.getTextContent({ includeMarkedContent: true }), source.getStructTree().catch(() => null),
    ]);
    return extractPageEvidence(source.pageNumber, items, structure);
  }

  async function repeatedOrnaments(selection: number[], signal: AbortSignal) {
    const groups = new Map<string, number[]>();
    if (selection.length < 2 || selection.length > 40) return new Set<number>();
    for (const page of selection) {
      signal.throwIfAborted();
      try {
        const source = await getPage(page);
        if (source.rotate) continue;
        const { fnArray, argsArray } = await source.getOperatorList();
        const { items } = await source.getTextContent();
        const identity = marginOrnament(fnArray, argsArray, ops, source.view, items);
        if (identity) groups.set(identity, [...(groups.get(identity) ?? []), page]);
      } catch {
        signal.throwIfAborted();
      }
    }
    return new Set([...groups.values()].filter(pages => pages.length >= 2).flat());
  }

  async function readPage(page: number, withEvidence?: boolean, omitOrnament?: boolean) {
    try {
      const source = await getPage(page);
      const evidence = withEvidence ? await readPageEvidence(source) : undefined;
      const text = evidence?.text ?? await pageText(source);
      if (text.length > limits.text) throw new PdfInputError(`Page ${page} exceeds the AI text limit.`);
      const { fnArray, argsArray } = await source.getOperatorList();
      const image = !omitOrnament && requiresPageImage(fnArray, argsArray, ops, hasSelectableText(text)) ? await inferenceImage(source) : undefined;
      if (!hasSelectableText(text) && !image) {
        throw new PdfInputError(`Page ${page} has no readable text or figure.`);
      }
      const evidenceBlocks = evidence && submissionBlocks(evidence);
      return { page, text, image, ...(evidenceBlocks ? { evidenceBlocks } : {}) };
    } catch (error) {
      if (error instanceof PdfInputError) throw error;
      throw new PdfInputError(`Page ${page} could not be read or rendered.`);
    }
  }

  async function readSourcePage(page: number, signal: AbortSignal) {
    const source = await getPage(page);
    const [image, text] = await Promise.all([
      sourceImage(source, signal),
      pageText(source).catch(() => ''),
    ]);
    return { image, text: hasSelectableText(text) ? text : '' };
  }
}

export async function openPdf(file: Blob, checkReadability = true): Promise<PdfDocument> {
  const [pdfjs, { default: workerUrl }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const resources = new URL(`${import.meta.env.BASE_URL}pdfjs/`, location.href);
  const rangeFailure = Promise.withResolvers<never>();
  const data = file.size <= 1024 * 1024
    ? { data: await file.arrayBuffer() }
    : {
        range: new class extends pdfjs.PDFDataRangeTransport {
          #aborted = false;

          override requestDataRange(begin: number, end: number) {
            void file.slice(begin, end).arrayBuffer().then(buffer => {
              if (!this.#aborted) this.onDataRange(begin, new Uint8Array(buffer));
            }).catch(() => {
              if (!this.#aborted) rangeFailure.reject(new PdfInputError('This PDF could not be read. Choose another PDF.'));
            });
          }

          override abort() { this.#aborted = true; }
        }(file.size, null, true),
        disableAutoFetch: true,
        disableStream: true,
      };
  const task = pdfjs.getDocument({
    ...data, stopAtErrors: true,
    cMapUrl: new URL('cmaps/', resources).href,
    iccUrl: new URL('iccs/', resources).href,
    standardFontDataUrl: new URL('standard_fonts/', resources).href,
    wasmUrl: new URL('wasm/', resources).href,
  });
  try {
    const pdf = await Promise.race([task.promise, rangeFailure.promise]);
    if (checkReadability) await Promise.race([validateReadability(pdf), rangeFailure.promise]);
    return wrapDocument(pdf, pdfjs.OPS, () => task.destroy(), rangeFailure.promise);
  } catch (error) {
    await task.destroy().catch(() => {});
    if (error instanceof PdfInputError) throw error;
    if (error instanceof Error && error.name === 'PasswordException') {
      throw new PdfInputError('This PDF is locked. Use an unlocked copy.');
    }
    throw new PdfInputError('This PDF could not be read. Choose another PDF.');
  }
}

async function validateReadability(pdf: PDFDocumentProxy) {
  let examinedPage = false;
  for (let page = 1; page <= pdf.numPages; page++) {
    try {
      const text = await pageText(await pdf.getPage(page));
      examinedPage = true;
      if (hasSelectableText(text)) return;
    } catch {
      // A damaged page can be reported individually if another page is readable.
    }
  }
  if (examinedPage) {
    throw new PdfInputError('This PDF has no selectable text. Use a readable handout instead of a scan.');
  }
  throw new PdfInputError('This PDF could not be read. Choose another PDF.');
}
