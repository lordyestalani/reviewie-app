type DemoRoutesEnv = {
  DEMO_PATH?: string;
  ASSETS?: { fetch(request: Request): Promise<Response> };
};

const privacyHeaders = {
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Referrer-Policy': 'no-referrer',
};

const apiPaths = new Set(['/api/health', '/api/generate', '/api/feedback']);
const assetPath = /^\/(?:assets\/|pdfjs\/(?:(?:cmaps|iccs|standard_fonts|wasm)\/)?)[a-z0-9][a-z0-9_.-]*$/iu;

function privacy(response: Response, noStore: boolean) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(privacyHeaders)) headers.set(name, value);
  if (noStore) headers.set('Cache-Control', 'no-store');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export async function routeDemo(request: Request, env: DemoRoutesEnv, api: (request: Request) => Promise<Response>): Promise<Response> {
  const url = new URL(request.url);
  const method = request.method;
  const readOnly = method === 'GET' || method === 'HEAD';
  const notFound = () => privacy(new Response(method === 'HEAD' ? null : 'Not found', { status: 404 }), true);

  if (!env.DEMO_PATH || !/^[a-f0-9]{32,}$/u.test(env.DEMO_PATH)) return notFound();
  const scope = `/${env.DEMO_PATH}`;
  if (url.pathname === scope && readOnly) {
    return privacy(new Response(null, { status: 308, headers: { Location: `${scope}/` } }), true);
  }
  if (!url.pathname.startsWith(`${scope}/`)) return notFound();

  const path = url.pathname.slice(scope.length);
  if (apiPaths.has(path)) {
    url.pathname = path;
    return privacy(await api(new Request(url, request)), true);
  }
  if (!env.ASSETS || !readOnly || (path !== '/' && !assetPath.test(path))) return notFound();

  url.pathname = path === '/' ? '/index.html' : path;
  const asset = await env.ASSETS.fetch(new Request(url, request));
  const html = asset.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase() === 'text/html';
  if ((!asset.ok && asset.status !== 304) || (path !== '/' && html)) return notFound();
  return privacy(asset, path === '/');
}
