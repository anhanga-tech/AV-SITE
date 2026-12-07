import assert from 'node:assert/strict';
import test from 'node:test';
import { render } from '../ssr.tsx';

// Google exige ao menos 2 ListItem no BreadcrumbList
// (https://developers.google.com/search/docs/appearance/structured-data/breadcrumb).
// Rotas renderizáveis no SSR de teste; landings e posts são conferidos no build prerenderizado.
type Node = Record<string, unknown>;

const breadcrumbsFor = async (url: string): Promise<Node[]> => {
  const { headHtml } = await render(url);
  return [...headHtml.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
    .map((match) => JSON.parse(match[1]) as Node)
    .filter((node) => node['@type'] === 'BreadcrumbList');
};

test('home não publica BreadcrumbList de um item só', async () => {
  assert.deepEqual(await breadcrumbsFor('/'), []);
});

for (const url of ['/sobre', '/contato', '/blog', '/autor/felipe-william']) {
  test(`${url} mantém BreadcrumbList com 2 ou mais itens`, async () => {
    const lists = await breadcrumbsFor(url);
    assert.equal(lists.length, 1, `${url} sem BreadcrumbList`);
    const items = lists[0].itemListElement as Node[];
    assert.ok(items.length >= 2, `${url} tem ${items.length} item(ns)`);
    assert.equal(items[0].item, 'https://www.anhanga.tur.br/');
  });
}
