import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';

import {
  APROVACAO_FAQ_ITEMS,
  DESCRIPTION,
  INFOGRAPHIC_ALT,
  INFOGRAPHIC_SRC,
  PROPOSAL_HREF,
  TITLE,
} from '../data/aprovacaoDeViagens.ts';
import { buildSeoTitle } from '../components/Seo.tsx';
import { STATIC_SITEMAP_ENTRIES } from '../lib/site-routes.js';
import { BASE_PRERENDER_ROUTES } from '../lib/prerender-routes.js';

const ROUTE = '/corporativo/aprovacao-de-viagens';
const mdxUrl = new URL('../content/corporativo/aprovacao-de-viagens.mdx', import.meta.url);

test('título "| Anhangá" não ganha o sufixo da marca de novo', () => {
  assert.equal(buildSeoTitle(TITLE), TITLE);
  assert.equal(buildSeoTitle('Contato'), 'Contato | Anhangá Viagens');
  assert.equal(buildSeoTitle('Viagens Corporativas | Anhangá Viagens'), 'Viagens Corporativas | Anhangá Viagens');
});

test('descrição dentro da faixa de 110 a 160 caracteres', () => {
  assert.ok(DESCRIPTION.length >= 110 && DESCRIPTION.length <= 160, `${DESCRIPTION.length} chars`);
});

test('FAQ estruturado repete o texto visível e não traz a pergunta do seguro', async () => {
  const mdx = await readFile(mdxUrl, 'utf8');
  const faqSection = mdx.slice(mdx.indexOf('## Perguntas frequentes'));
  for (const { question, answer } of APROVACAO_FAQ_ITEMS) {
    assert.ok(faqSection.includes(`**${question}**\n${answer}`), `FAQ fora de sincronia: ${question}`);
  }
  const visibleQuestions = faqSection.match(/^\*\*.+\?\*\*$/gm) ?? [];
  assert.equal(visibleQuestions.length, APROVACAO_FAQ_ITEMS.length);
  assert.ok(!/seguro viagem é obrigatório/i.test(mdx));
  assert.ok(!APROVACAO_FAQ_ITEMS.some(({ question }) => /seguro/i.test(question)));
});

test('infográfico local existe e tem texto alternativo', async () => {
  const file = await stat(new URL(`../public${INFOGRAPHIC_SRC}`, import.meta.url));
  assert.ok(file.size > 0);
  assert.match(INFOGRAPHIC_ALT, /^Infográfico: Quem aprova a viagem a trabalho\?/);
});

test('página não menciona plantão no texto, FAQ, alt nem metadados', async () => {
  const mdx = await readFile(mdxUrl, 'utf8');
  const faqText = APROVACAO_FAQ_ITEMS.map(({ question, answer }) => `${question} ${answer}`).join(' ');
  for (const text of [mdx, faqText, INFOGRAPHIC_ALT, DESCRIPTION, TITLE]) {
    assert.ok(!/plant[aã]o/i.test(text), `"plantão" encontrado: ${text.slice(0, 60)}`);
  }
  assert.match(mdx, /\*\*Risco imediato:\*\* procure primeiro o serviço de emergência do local\./);
});

test('botão de proposta leva ao formulário corporativo', () => {
  assert.equal(PROPOSAL_HREF, '/corporativo/#contato');
});

test('rota entra no sitemap e no prerender', () => {
  assert.ok(STATIC_SITEMAP_ENTRIES.some((entry) => entry.route === ROUTE));
  assert.ok(BASE_PRERENDER_ROUTES.includes(ROUTE));
});
