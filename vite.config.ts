import { createReadStream, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, type Plugin } from 'vite';

function pdfResources(): Plugin {
  const root = fileURLToPath(new URL('./node_modules/pdfjs-dist', import.meta.url));
  const assets = new Map<string, string>([['pdfjs/LICENSE', join(root, 'LICENSE')]]);
  for (const directory of ['cmaps', 'iccs', 'standard_fonts', 'wasm']) {
    for (const entry of readdirSync(join(root, directory), { withFileTypes: true })) {
      if (entry.isFile()) assets.set(`pdfjs/${directory}/${entry.name}`, join(root, directory, entry.name));
    }
  }
  return {
    name: 'reviewie-pdf-resources',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const resource = request.url?.split('?', 1)[0].slice(1) ?? '';
        const file = assets.get(resource);
        if (!file || (request.method !== 'GET' && request.method !== 'HEAD')) return next();
        const mime = resource.endsWith('.wasm') ? 'application/wasm'
          : resource.endsWith('.js') ? 'text/javascript' : 'application/octet-stream';
        response.setHeader('Content-Type', mime);
        if (request.method === 'HEAD') return response.end();
        createReadStream(file).on('error', () => response.destroy()).pipe(response);
      });
    },
    generateBundle() {
      for (const [fileName, file] of assets) this.emitFile({ type: 'asset', fileName, source: readFileSync(file) });
    },
  };
}

export default defineConfig({
  plugins: [svelte(), pdfResources()],
  server: {
    host: '127.0.0.1',
    proxy: { '/api': 'http://127.0.0.1:8787' },
  },
  preview: {
    host: '127.0.0.1',
    proxy: { '/api': 'http://127.0.0.1:8787' },
  },
});
