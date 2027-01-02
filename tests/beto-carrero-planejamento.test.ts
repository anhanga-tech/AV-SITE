import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import markdownHandler from '../api/markdown.ts';
import { BETO_FAQ_ITEMS } from '../components/landings/beto-carrero/betoFaqItems.ts';
import { BETO_PRICES_CHECKED_AT, BETO_TICKET_PRICES } from '../components/landings/beto-carrero/betoTicketPrices.ts';
import { render } from '../ssr.tsx';

const normalize = (text: string) => text.replace(/\u00a0|&nbsp;/g, ' ');

test('a tabela da landing repete os preços e a data de consulta do post de custo', async () => {
  const post = normalize(
    await readFile(new URL('../content/blog/quanto-custa-beto-carrero-world-2026.mdx', import.meta.url), 'utf8'),
  );
  assert.ok(BETO_TICKET_PRICES.length > 0);
  for (const price of BETO_TICKET_PRICES) {
    assert.ok(post.includes(`| ${price.date} | ${price.oneDay} | ${price.twoDays} |`), `fora do post: ${price.date}`);
  }
  assert.ok(post.includes(BETO_PRICES_CHECKED_AT));
});

test('a landing mostra preços, regra de idade e link para o guia de custo no HTML estático', async () => {
  const { appHtml } = await render('/beto-carrero/');
  const html = normalize(appHtml);
  const rows = html.split('<tr').slice(1).map((row) => row.split('</tr>')[0]);
  for (const price of BETO_TICKET_PRICES) {
    const row = rows.find((candidate) => candidate.includes(`>${price.date}<`));
    assert.ok(row, `sem linha na tabela: ${price.date}`);
    assert.ok(row.includes(`>${price.oneDay}<`) && row.includes(`>${price.twoDays}<`), `preço errado: ${price.date}`);
  }
  assert.match(html, /compra antecipada/);
  assert.match(html, /Quero só o ingresso/);
  assert.match(html, /De 2 a 4 anos e 11 meses/);
  assert.match(html, /href="\/blog\/quanto-custa-beto-carrero-world-2026\/"/);
  assert.match(html, /<h1[\s\S]*Beto Carrero[\s\S]*em 2027[\s\S]*<\/h1>/);
  assert.doesNotMatch(html, /zoológico/i);
});

test('a versão em Markdown traz os mesmos preços e perguntas da página', async () => {
  const response = await markdownHandler(new Request('http://localhost/api/markdown?path=/beto-carrero'));
  const body = await response.text();
  for (const price of BETO_TICKET_PRICES) {
    assert.ok(body.includes(`| ${price.date} | ${price.oneDay} | ${price.twoDays} |`), `fora do Markdown: ${price.date}`);
  }
  for (const item of BETO_FAQ_ITEMS) assert.ok(body.includes(`### ${item.question}\n\n${item.answer}`));
  assert.match(body, /compra antecipada/);
  assert.doesNotMatch(body, /R\$ 1\.[28]00/);
  assert.doesNotMatch(body, /zoológico/i);
});
