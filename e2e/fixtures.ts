import type { Page as BrowserPage } from '@playwright/test';
import type { Card, Page, readFeedback } from '../src/contracts.ts';

export const sampleTitle = 'The butterfly life cycle';
const diagramPage = 10;

export function fixtureText(page: number) {
  const specimen = `On physical page ${page}, the specimen number is ${page + 100}.`;
  return page === 9 ? `${specimen}\nThe archive code is B-9.` : specimen;
}

export function fixturePdf(name = 'Synthetic handout.pdf', scanOnly = false, paddingBytes = 0, textAt = fixtureText,
  graphicPages: number[] = [], layouts: Record<number, readonly (readonly [string, string])[]> = {}) {
  const pageCount = scanOnly ? 1 : 40;
  const contents = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pageCount} /Kids [${Array.from({ length: pageCount }, (_, i) => `${4 + i * 2} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  for (let page = 1; page <= pageCount; page++) {
    const layout = layouts[page];
    let stream = scanOnly ? 'q 160 0 0 100 40 65 cm /Scan Do Q'
      : page === diagramPage
        ? '3 w 30 130 100 50 re S 190 130 100 50 re S 130 155 m 190 155 l 173 167 m 190 155 l 173 143 l S'
        : `BT /F1 11 Tf 30 160 Td (${textAt(page).replaceAll('\n', ') Tj 0 -18 Td (')}) Tj ET`;
    if (layout) stream = layout.flatMap((row, index) => row.map((cell, column) =>
      `BT /F1 11 Tf ${40 + 280 * column} ${220 - index * 30} Td (${cell}) Tj ET`)).join('\n');
    if (graphicPages.includes(page)) stream += '\n2 w 30 50 100 40 re S';
    if (page === 20 && paddingBytes) stream += `\n%${' '.repeat(paddingBytes)}\n`;
    const resources = scanOnly ? '/XObject << /Scan 6 0 R >>' : '/Font << /F1 3 0 R >>';
    const streamId = 5 + (page - 1) * 2;
    contents.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${layout ? '620 260' : '320 220'}] /Resources << ${resources} >> /Contents ${streamId} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    );
  }
  if (scanOnly) {
    const pixels = '141414CCCCCC777777EEEEEE>';
    contents.push(
      '<< /Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceRGB '
      + `/BitsPerComponent 8 /Filter /ASCIIHexDecode /Length ${pixels.length} >>\nstream\n${pixels}\nendstream`,
    );
  }
  let document = '%PDF-1.4\n';
  const offsets = ['0000000000 65535 f '];
  for (const [index, body] of contents.entries()) {
    offsets.push(`${String(document.length).padStart(10, '0')} 00000 n `);
    document += `${index + 1} 0 obj\n${body}\nendobj\n`;
  }
  const xref = document.length;
  document += `xref\n0 ${offsets.length}\n${offsets.join('\n')}\n`;
  document += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(document, 'ascii') };
}

export function fixtureCard(page: number): Card {
  return {
    page,
    concept: `fixture page ${page}`,
    question: `What is the study fact on page ${page}?`,
    explanation: page === diagramPage ? 'The arrow goes from the left box to the right box.' : fixtureText(page),
    expectedIdeas: [page === diagramPage ? 'From left to right' : String(page + 100)],
    evidence: page === diagramPage
      ? { kind: 'arrow', from: 'Left box', to: 'Right box' }
      : { kind: 'text', quote: fixtureText(page) },
  };
}

type Feedback = NonNullable<ReturnType<typeof readFeedback>>;
type Reply = { status?: number; body: object };
type FeedbackRequest = { card: Card; answer: string; corrected?: boolean };
type Generate = (pages: Page[]) => Promise<Reply> | Reply;
type Evaluate = (body: FeedbackRequest) => Promise<Reply> | Reply;

export function generation(pages: Page[], failedPages: number[] = [], cards?: Card[]) {
  const returned = cards ?? pages.filter(page => !failedPages.includes(page.page)).map(page => fixtureCard(page.page));
  return {
    status: 200,
    body: {
      cards: returned,
      failedPages: failedPages.map(page => ({ page, reason: 'provider_error' })),
      pages: pages.map(({ page }) => ({
        page,
        acceptedCards: returned.filter(card => card.page === page).length,
        rejectedCards: 0,
        duplicateCards: 0,
      })),
      usage: { calls: pages.length, inputTokens: 100, outputTokens: 100, neurons: 3 },
    },
  };
}

export const partialFeedback: Feedback = {
  rating: 'partial',
  gotRight: 'You identified the topic.',
  correction: 'Add the specific relation or specimen number.',
};

export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

export async function mockWorker(page: BrowserPage, options: {
  available?: boolean;
  generate?: Generate;
  fallback?: (cards: Card[]) => Promise<Reply> | Reply;
  feedback?: Evaluate;
} = {}) {
  // All tests use local assets and simulated inference, even when a real Worker is running.
  await page.context().route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1') await route.continue();
    else await route.abort();
  });
  const calls = { generate: [] as Page[][], fallback: [] as Card[][], feedback: [] as FeedbackRequest[] };
  let available = options.available ?? true;
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/health') {
      return route.fulfill({ json: { ok: true, aiConfigured: available, model: 'local-fixture' } });
    }
    if (path === '/api/generate') {
      const { pages, choiceCards } = route.request().postDataJSON() as { pages: Page[]; choiceCards?: Card[] };
      if (choiceCards) {
        calls.fallback.push(choiceCards);
        const reply = await options.fallback?.(choiceCards) ?? { status: 503, body: { error: 'provider_unavailable' } };
        return route.fulfill({ status: reply.status ?? 200, json: reply.body });
      }
      calls.generate.push(pages);
      const reply = available ? await (options.generate?.(pages) ?? generation(pages))
        : { status: 503, body: { error: 'provider_unavailable' } };
      return route.fulfill({ status: reply.status ?? 200, json: reply.body });
    }
    if (path === '/api/feedback') {
      const body = route.request().postDataJSON() as FeedbackRequest;
      calls.feedback.push(body);
      const reply = available ? await (options.feedback?.(body) ?? { body: { feedback: partialFeedback } })
        : { status: 503, body: { error: 'provider_unavailable' } };
      return route.fulfill({ status: reply.status ?? 200, json: reply.body });
    }
    return route.fulfill({ status: 404, json: { error: 'unknown_fixture_route' } });
  });
  return { calls, setAvailable(value: boolean) { available = value; } };
}
