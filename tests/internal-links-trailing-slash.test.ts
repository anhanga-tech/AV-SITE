import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { linksPageConfig } from '../data/linksPage.ts';

/*
  Auditoria 01/11/2026 (#1969): links internos sem barra final geravam 308 no
  crawl (home → landings), e 18 posts do blog apontavam para páginas do próprio
  site com `?utm_medium=internal_link` — URL canônica com query string.
  UTM é para tráfego de fora; atribuição interna vai por evento/`data-tracking`.
*/

const root = process.cwd();
const blogDir = path.join(root, 'content/blog');

test('posts do blog não usam UTM em links internos', () => {
  for (const file of fs.readdirSync(blogDir).filter((name) => name.endsWith('.mdx'))) {
    const source = fs.readFileSync(path.join(blogDir, file), 'utf8');
    assert.doesNotMatch(source, /(\]\(|href=")(\/|https:\/\/www\.anhanga\.tur\.br)[^)"\s]*[?&]utm_/, file);
  }
});

test('cards de destinos da home apontam para a URL canônica com barra', () => {
  const source = fs.readFileSync(path.join(root, 'components/Categories.tsx'), 'utf8');
  const links = [...source.matchAll(/link:\s*"([^"]+)"/g)].map((match) => match[1]);

  assert.ok(links.length > 0);
  for (const link of links) assert.match(link, /\/$/, link);
});

test('cards de destinos da home levam à landing de shows em São Paulo', () => {
  const source = fs.readFileSync(path.join(root, 'components/Categories.tsx'), 'utf8');

  assert.match(source, /title:\s*"Shows em São Paulo"[^}]*link:\s*"\/shows-em-sao-paulo\/"/);
});

test('links internos da página /links terminam em barra', () => {
  const internal = linksPageConfig.links.filter((link) => link.type === 'internal' && link.href);

  assert.ok(internal.length > 0);
  for (const link of internal) assert.match(link.href as string, /\/$/, link.id);
});

/*
  Auditoria SEO 07/12/2026: dois posts apontavam para atalhos que passam por
  redirecionamento (`https://www.anhanga.tur.br/corporativo` → 308 e
  `/curadoria-cruzeiros-brasil/` → 301). Link interno do blog vai direto para a URL
  final; os aliases de `public/_redirects` continuam públicos para quem os usa de fora.
*/
test('posts do blog não apontam para URLs que redirecionam', () => {
  const redirectSources = new Set(
    fs.readFileSync(path.join(root, 'public/_redirects'), 'utf8')
      .split('\n')
      .map((line) => line.trim().split(/\s+/)[0])
      .filter((source) => source?.startsWith('/') && !/[*:]/.test(source))
      .map((source) => source.replace(/\/$/, '') || '/')
  );
  assert.ok(redirectSources.has('/curadoria-cruzeiros-brasil'), 'fixture: alias de cruzeiros em _redirects');

  const internalLink = /\]\((?:https:\/\/www\.anhanga\.tur\.br)?(\/[^)\s#?]*)/g;
  const offenders: string[] = [];
  for (const file of fs.readdirSync(blogDir).filter((name) => name.endsWith('.mdx'))) {
    const source = fs.readFileSync(path.join(blogDir, file), 'utf8');
    for (const [, href] of source.matchAll(internalLink)) {
      const isPage = !/\.[a-z0-9]+$/i.test(href);
      const redirects = redirectSources.has(href.replace(/\/$/, '') || '/');
      if (redirects || (isPage && !href.endsWith('/'))) offenders.push(`${file}: ${href}`);
    }
  }
  assert.deepEqual(offenders, []);
});
