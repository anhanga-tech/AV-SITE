import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import mdx from '@mdx-js/rollup';
import remarkGfm from 'remark-gfm';
import { DEFAULT_GEMINI_MODEL } from './lib/ai/constants.ts';
import { stripYamlFrontmatter } from './lib/mdx-frontmatter.ts';
import { logger } from './lib/logger.ts';
import { BUILD_DATE_FILENAME, resolveBuildDate } from './lib/build-date.js';

type ApiHandler = (request: Request) => Promise<Response> | Response;

const DEV_API_ROUTES: Record<string, () => Promise<{ default: ApiHandler }>> = {
  '/.well-known/api-catalog': () => import('./api/api-catalog.ts'),
  '/.well-known/api-docs': () => import('./api/api-docs.ts'),
  '/.well-known/openapi.json': () => import('./api/openapi.ts'),
  '/openapi.json': () => import('./api/openapi.ts'),
  '/api/markdown': () => import('./api/markdown.ts'),
  '/api/generate': () => import('./api/generate.ts'),
  '/api/odoo-conversion-hook': () => import('./api/odoo-conversion-hook.ts'),
  '/api/cal-webhook': () => import('./api/cal-webhook.ts'),
  '/api/health': () => import('./api/health.ts'),
  '/api/submit-lead': () => import('./api/submit-lead.ts'),
  '/api/submit-waitlist': () => import('./api/submit-waitlist.ts'),
  '/api/submit-nps': () => import('./api/submit-nps.ts'),
  '/api/submit-contact': () => import('./api/submit-contact.ts'),
  '/api/submit-quiz': () => import('./api/submit-quiz.ts'),
  '/api/analytics-opt-out': () => import('./api/analytics-opt-out.ts'),
  '/api/consent': () => import('./api/consent.ts'),
  '/api/create-offer-link': () => import('./api/create-offer-link.ts'),
  '/api/offer-link-stats': () => import('./api/offer-link-stats.ts'),
};

const METHODS_WITH_BODY = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function readRequestBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];

  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  return Buffer.concat(chunks);
}

// Client-supplied forwarding headers must not reach the handlers in dev: the
// shared getClientIP() trusts them when Cloudflare headers are absent, so a
// network-adjacent attacker could spoof them to rotate rate-limit keys and abuse
// the developer's local Gemini/Odoo credentials. Strip them at the boundary.
const STRIPPED_FORWARDING_HEADERS = new Set([
  'cf-connecting-ip',
  'x-real-ip',
  'x-vercel-forwarded-for',
  'x-forwarded-for',
]);

async function toWebRequest(req: IncomingMessage, origin: string): Promise<Request> {
  const headers = new Headers();

  for (const [key, value] of Object.entries(req.headers)) {
    if (STRIPPED_FORWARDING_HEADERS.has(key.toLowerCase())) {
      continue;
    }

    if (Array.isArray(value)) {
      for (const item of value) {
        headers.append(key, item);
      }
      continue;
    }

    if (typeof value === 'string') {
      headers.set(key, value);
    }
  }

  // Provide a fixed, trusted local client address for dev rate limiting.
  headers.set('x-forwarded-for', '127.0.0.1');

  const method = req.method?.toUpperCase() || 'GET';
  const requestInit: RequestInit & { duplex?: 'half' } = {
    method,
    headers,
  };

  if (METHODS_WITH_BODY.has(method)) {
    const body = await readRequestBody(req);

    if (body.length > 0) {
      requestInit.body = new Uint8Array(body);
      requestInit.duplex = 'half';
    }
  }

  return new Request(new URL(req.url || '/', origin), requestInit);
}

async function sendWebResponse(response: Response, res: ServerResponse): Promise<void> {
  res.statusCode = response.status;

  response.headers.forEach((value, key) => {
    // Iteration yields each Set-Cookie separately; setHeader would keep only the last.
    if (key.toLowerCase() === 'set-cookie') return;
    res.setHeader(key, value);
  });
  const setCookies = response.headers.getSetCookie();
  if (setCookies.length > 0) {
    res.setHeader('set-cookie', setCookies);
  }

  const body = await response.arrayBuffer();
  res.end(Buffer.from(body));
}

function apiDevPlugin() {
  return {
    name: 'api-dev-plugin',
    apply: 'serve' as const,
    configureServer(server: { middlewares: { use: (handler: (req: IncomingMessage, res: ServerResponse, next: () => void) => void | Promise<void>) => void }, ssrFixStacktrace?: (error: Error) => void }) {
      server.middlewares.use(async (req, res, next) => {
        let pathname = '/';
        if (req.url) {
          pathname = new URL(req.url, 'http://vite.local').pathname;
        }
        const loadHandler = DEV_API_ROUTES[pathname];

        if (!loadHandler) {
          next();
          return;
        }

        const protoHeader = req.headers['x-forwarded-proto'];
        const protocol = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader || 'http';
        const origin = `${protocol}://${req.headers.host || 'localhost:3000'}`;

        try {
          const { default: handler } = await loadHandler();
          const request = await toWebRequest(req, origin);
          const response = await handler(request);

          await sendWebResponse(response, res);
        } catch (error) {
          if (error instanceof Error) {
            server.ssrFixStacktrace?.(error);
          }

          logger.error(`[vite-api] Failed to serve ${pathname}:`, error);

          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Internal dev server error' }));
          }
        }
      });
    },
  };
}

// Mirrors the edge routes that must run before the SPA: the NPS invite token
// (issue #1666), the /quiz pre-fill, the offer short link /o/<slug> and /airhelp.
function edgeRedirectsDevPlugin() {
  return {
    name: 'edge-redirects-dev-plugin',
    apply: 'serve' as const,
    configureServer(server: { middlewares: { use: (handler: (req: IncomingMessage, res: ServerResponse, next: (error?: Error) => void) => void | Promise<void>) => void } }) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url || '/', 'http://vite.local');
        const pathname = url.pathname.toLowerCase();
        const offerMatch = /^\/o\/([^/]+)\/?$/.exec(url.pathname);
        // Cheap prefilter; the handlers do the exact (case-insensitive) match.
        if (!pathname.startsWith('/nps') && !pathname.startsWith('/quiz') && !pathname.startsWith('/airhelp') && !offerMatch) {
          next();
          return;
        }

        try {
          const request = await toWebRequest(req, `http://${req.headers.host || 'localhost:3000'}`);
          if (offerMatch) {
            let slug = offerMatch[1];
            try {
              slug = decodeURIComponent(slug);
            } catch {
              next();
              return;
            }
            const { handleOfferLinkRequest } = await import('./lib/offer-link-page.ts');
            await sendWebResponse(await handleOfferLinkRequest(request, slug), res);
            return;
          }
          const [{ handleNpsInviteRequest }, { handleQuizPrefillRequest }, { handleAirhelpRequest }] = await Promise.all([
            import('./lib/nps-invite-redirect.ts'),
            import('./lib/quiz-prefill-redirect.ts'),
            import('./lib/airhelp-redirect.ts'),
          ]);
          const response = handleAirhelpRequest(request)
            ?? (await handleNpsInviteRequest(request))
            ?? handleQuizPrefillRequest(request);
          if (!response) {
            next();
            return;
          }
          await sendWebResponse(response, res);
        } catch (error) {
          next(error instanceof Error ? error : new Error('Failed to handle an edge redirect in Vite dev'));
        }
      });
    },
  };
}

function adminHtmlDevPlugin() {
  const adminHtmlPath = path.resolve(__dirname, 'public/admin/index.html');

  return {
    name: 'admin-html-dev-plugin',
    apply: 'serve' as const,
    configureServer(server: { middlewares: { use: (handler: (req: IncomingMessage, res: ServerResponse, next: (error?: Error) => void) => void | Promise<void>) => void } }) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = new URL(req.url || '/', 'http://vite.local').pathname;

        if (pathname !== '/admin' && pathname !== '/admin/') {
          next();
          return;
        }

        try {
          const html = await readFile(adminHtmlPath, 'utf8');
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(html);
        } catch (error) {
          next(error instanceof Error ? error : new Error('Failed to serve /admin in Vite dev'));
        }
      });
    },
  };
}

function stripMdxFrontmatterPlugin() {
  return {
    name: 'strip-mdx-frontmatter',
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      const [filepath] = id.split('?');

      if (!filepath.endsWith('.mdx')) {
        return null;
      }

      const strippedCode = stripYamlFrontmatter(code);
      return strippedCode === code ? null : { code: strippedCode, map: null };
    },
  };
}

const REACT_DOM_SERVER_RE = /\/node_modules\/react-dom\/(server|cjs\/react-dom-server)/;

const visualizerModule = process.env.ANALYZE === 'true'
  ? await import('rollup-plugin-visualizer')
  : null;

export default defineConfig(({ mode, isSsrBuild }) => {
  // Carregar variáveis de ambiente do arquivo .env e do sistema
  // O segundo parâmetro '.' significa o diretório atual (raiz do projeto)
  // O terceiro parâmetro '' significa carregar TODAS as variáveis (não apenas VITE_*)
  const env = loadEnv(mode, '.', '');
  // Herdada do build do cliente quando o prerender roda o build SSR (lib/build-date.js).
  const buildDateSp = resolveBuildDate(process.env);

  // Também verificar process.env diretamente (importante para Vercel/Netlify)
  // Isso garante que variáveis públicas/configuracionais sejam capturadas sem expor secrets no bundle
  const geminiModel = env.GEMINI_MODEL || process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;

  // Base path: '/' para Netlify/Vercel, ou '/repo-name/' para GitHub Pages
  // Para GitHub Pages, defina a variável de ambiente VITE_BASE_PATH
  const base = env.VITE_BASE_PATH || process.env.VITE_BASE_PATH || '/';
  // Bind to loopback by default so the dev server (which proxies real
  // provider-backed handlers with the developer's local credentials) is not
  // reachable from the LAN. Set VITE_DEV_HOST=0.0.0.0 to opt into LAN exposure.
  const devHost = env.VITE_DEV_HOST || process.env.VITE_DEV_HOST || '127.0.0.1';
  const devPort = Number(env.VITE_DEV_PORT || process.env.VITE_DEV_PORT || '3000');
  const devStrictPort = (env.VITE_DEV_STRICT_PORT || process.env.VITE_DEV_STRICT_PORT || 'false') === 'true';
  const shouldAnalyze = (env.ANALYZE || process.env.ANALYZE) === 'true';
  const visualizerPlugin = visualizerModule && shouldAnalyze && !isSsrBuild
    ? visualizerModule.visualizer({ filename: 'dist/stats.html', open: false, gzipSize: true })
    : null;

  // Logs de debug (útil para verificar se a variável está sendo carregada)
  logger.debug(`🔧 Building with base path: ${base}`);
  logger.debug(`🔧 Mode: ${mode}`);
  logger.debug(`🔧 GEMINI_MODEL: ${geminiModel}`);

  return {
    base,
    server: {
      port: devPort,
      host: devHost,
      strictPort: devStrictPort,
    },
    // globe.gl é um dynamic import alcançado só em /corporativo, então o scan
    // inicial do Vite não o descobre. Sem isto, o primeiro acesso descobre
    // globe.gl + three + three-globe e dispara uma re-otimização que invalida
    // node_modules/.vite/deps em pleno carregamento → "Failed to fetch
    // dynamically imported module". Pré-bundlar de forma estável elimina a
    // flakiness no e2e do /corporativo. Dev-only; em build o globe entra no
    // grafo normal de chunks.
    optimizeDeps: {
      include: ['globe.gl', 'three', 'three-globe'],
    },
    plugins: [
      stripMdxFrontmatterPlugin(),
      {
        enforce: 'pre',
        ...mdx({
          providerImportSource: '@mdx-js/react',
          remarkPlugins: [remarkGfm],
        }),
      },
      react({ include: /\.(jsx|tsx|mdx)$/ }),
      {
        // Repassa a data do build do cliente ao build SSR do prerender (lib/build-date.js).
        name: 'av-build-date',
        apply: 'build',
        async writeBundle(outputOptions) {
          if (isSsrBuild || !outputOptions.dir) return;
          await writeFile(path.join(outputOptions.dir, BUILD_DATE_FILENAME), buildDateSp, 'utf8');
        },
      },
      adminHtmlDevPlugin(),
      edgeRedirectsDevPlugin(),
      apiDevPlugin(),
      ...(visualizerPlugin ? [visualizerPlugin] : []),
    ],
    define: {
      'process.env.GEMINI_MODEL': JSON.stringify(geminiModel),
      // Data do build em São Paulo: o filtro de validade de /achados (lib/achados.ts) usa a
      // mesma data no HTML prerenderizado e no bundle do cliente, sem divergir na hidratação.
      __BUILD_DATE_SP__: JSON.stringify(buildDateSp)
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      }
    },
    build: {
      outDir: 'dist',
      assetsDir: 'assets',
      sourcemap: false,
      minify: 'esbuild',
      rollupOptions: {
        output: {
          chunkFileNames: (chunkInfo) =>
            chunkInfo.facadeModuleId?.includes('/content/blog/')
              ? 'assets/blog/[name]-[hash].js'
              : 'assets/[name]-[hash].js',
          manualChunks: isSsrBuild ? undefined : (id: string) => {
            // `react-dom/server` só é usado no cliente pelo VenueMap (lazy, /lollapalooza). No
            // react-vendor ele baixava em toda página e era ~60 KiB de JS não usado na home
            // (#1988); fora dele, cai no chunk lazy de quem o importa.
            if (REACT_DOM_SERVER_RE.test(id)) {
              return undefined;
            }
            if (id.includes('/node_modules/react/') || id.includes('/node_modules/react-dom/') || id.includes('/node_modules/scheduler/')) {
              return 'react-vendor';
            }
            // O core `react-router/` do v7 não casava com o antigo teste de `react-router-dom/`
            // e caía no chunk de entrada, que muda a cada deploy (#1970). Chunk próprio: cache
            // longo como vendor, sem estourar o orçamento do react-vendor (bundlesize).
            if (id.includes('/node_modules/react-router/') || id.includes('/node_modules/react-router-dom/')) {
              return 'router-vendor';
            }
            if (id.includes('/node_modules/@google/genai/')) {
              return 'ai-vendor';
            }
            if (id.includes('/node_modules/leaflet/')) {
              return 'leaflet-vendor';
            }
          }
        }
      },
      chunkSizeWarningLimit: 800,
    },
    preview: {
      port: 4173,
      host: true,
    }
  };
});
