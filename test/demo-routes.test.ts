import assert from 'node:assert/strict';
import test from 'node:test';
import { routeDemo } from '../src/demo-routes.ts';

const demoPath = '0123456789abcdef0123456789abcdef';
const scope = `/${demoPath}`;

function privacy(response: Response) {
  assert.match(response.headers.get('X-Robots-Tag') ?? '', /noindex/);
  assert.match(response.headers.get('X-Robots-Tag') ?? '', /noarchive/);
  assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
}

function fixture() {
  const assetCalls: string[] = [];
  const apiCalls: Array<{ path: string; method: string; id: string | null; body: string }> = [];
  const assets = {
    async fetch(request: Request) {
      const path = new URL(request.url).pathname;
      assetCalls.push(path);
      if (path === '/index.html') return new Response('Reviewie entry', { headers: { 'Content-Type': 'text/html' } });
      if (path === '/assets/app.css' || path === '/pdfjs/wasm/openjpeg.wasm') return new Response('static asset');
      if (path === '/assets/redirect.js') return Response.redirect('https://example.com/index.html');
      return new Response('unexpected fallback', { headers: { 'Content-Type': 'text/html' } });
    },
  };
  async function api(request: Request) {
    apiCalls.push({ path: new URL(request.url).pathname, method: request.method, id: request.headers.get('X-Reviewie-Request-Id'), body: await request.text() });
    return Response.json({ ok: true });
  }
  return { assetCalls, apiCalls, assets, request: (path: string, init?: RequestInit, configuredPath = demoPath) => (
    routeDemo(new Request(`https://reviewie.test${path}`, init), { DEMO_PATH: configuredPath, ASSETS: assets }, api)
  ) };
}

test('serves the entry and compiled resources only under the exact unlisted scope', async () => {
  const { request, assetCalls } = fixture();
  const entry = await request(`${scope}/`);
  assert.equal(entry.status, 200);
  assert.equal(await entry.text(), 'Reviewie entry');
  assert.equal(entry.headers.get('Cache-Control'), 'no-store');
  privacy(entry);

  const canonical = await request(`${scope}?forgot=slash`);
  assert.equal(canonical.status, 308);
  assert.equal(canonical.headers.get('Location'), `${scope}/`);
  privacy(canonical);

  assert.equal(await (await request(`${scope}/assets/app.css`)).text(), 'static asset');
  assert.equal(await (await request(`${scope}/pdfjs/wasm/openjpeg.wasm`)).text(), 'static asset');
  assert.deepEqual(assetCalls, ['/index.html', '/assets/app.css', '/pdfjs/wasm/openjpeg.wasm']);
});

test('public routes, malformed scope and unknown scoped routes never call either binding', async () => {
  const { request, assetCalls, apiCalls } = fixture();
  for (const path of ['/', '/index.html', '/assets/app.css', '/pdfjs/wasm/openjpeg.wasm', '/api/generate', '/unrelated', `${scope}1/`, `${scope}/unrelated`, `${scope}/index.html`, `${scope}/api/admin`, `${scope}/assets/%2findex.html`]) {
    const response = await request(path);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    privacy(response);
  }
  const response = await request(`${scope}/`, undefined, 'not-an-unlisted-path');
  assert.equal(response.status, 404);
  assert.deepEqual(assetCalls, []);
  assert.deepEqual(apiCalls, []);
});

test('rejects HTML fallback and redirects from static asset lookups', async () => {
  const { request, assetCalls } = fixture();
  for (const filename of ['missing.js', 'redirect.js']) {
    const response = await request(`${scope}/assets/${filename}`);
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('Location'), null);
    privacy(response);
    assert.doesNotMatch(await response.text(), /unexpected fallback/);
  }
  assert.deepEqual(assetCalls, ['/assets/missing.js', '/assets/redirect.js']);
});

test('preserves the body and request ID when forwarding approved scoped API paths', async () => {
  const { request, assetCalls, apiCalls } = fixture();
  const id = 'b664a197-0169-401e-b356-e30cff33620f';
  const body = JSON.stringify({ pages: [{ page: 1, text: 'Synthetic fixture.' }] });
  const response = await request(`${scope}/api/generate`, {
    method: 'POST', body, headers: { 'Content-Type': 'application/json', 'X-Reviewie-Request-Id': id },
  });
  assert.equal(response.status, 200);
  privacy(response);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(apiCalls, [{ path: '/api/generate', method: 'POST', id, body }]);
  assert.deepEqual(assetCalls, []);
});
