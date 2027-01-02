import test from 'node:test';
import assert from 'node:assert/strict';

import { render } from '../ssr.tsx';

const hasLink = (html: string, href: string) => html.includes(`href="${href}"`);

async function renderAll(route: string): Promise<string> {
  const { appHtml, headHtml } = await render(route);
  return `${headHtml}${appHtml}`;
}

for (const route of ['/', '/sobre']) {
  test(`${route} publica a organização sem a nota da própria agência nos dados estruturados`, async () => {
    const html = await renderAll(route);
    assert.match(html, /"TravelAgency"/);
    assert.doesNotMatch(html, /AggregateRating|aggregateRating|schema\.org\/(Review|Rating)/);
  });

  test(`${route} liga para Hopi Hari e Contato`, async () => {
    const html = await renderAll(route);
    assert.ok(hasLink(html, '/hopi-hari/'), 'sem link para /hopi-hari/');
    assert.ok(hasLink(html, '/contato/'), 'sem link para /contato/');
  });
}

test('a página do Beto Carrero liga para a do Hopi Hari', async () => {
  assert.ok(hasLink(await renderAll('/beto-carrero'), '/hopi-hari/'));
});

test('o mapa do site lista o Hopi Hari na lista principal, além do rodapé', async () => {
  const html = await renderAll('/mapa-do-site');
  assert.equal(html.split('href="/hopi-hari/"').length - 1, 2);
});

test('/corporativo descreve o serviço nos dados estruturados', async () => {
  const html = await renderAll('/corporativo');
  assert.match(html, /"@type":"Service","name":"Viagens corporativas"/);
  assert.match(html, /"url":"https:\/\/www\.anhanga\.tur\.br\/corporativo\/"/);
});
