import test from 'node:test';
import assert from 'node:assert/strict';

import { render } from '../ssr.tsx';

const textOf = (html: string) =>
  html.replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

const headingsOf = (html: string, level: 1 | 2) =>
  [...html.matchAll(new RegExp(`<h${level}[^>]*>(.*?)</h${level}>`, 'gs'))].map((match) => textOf(match[1]));

test('/corporativo/ diz no h1 que é uma agência de viagens corporativas em São Paulo', async () => {
  const { appHtml } = await render('/corporativo/');
  assert.deepEqual(headingsOf(appHtml, 1), ['Sua agência de viagens corporativas em São Paulo.']);
});

test('título e descrição de /corporativo/ descrevem o serviço dentro do limite do Google', async () => {
  const { headHtml } = await render('/corporativo/');
  const title = headHtml.match(/<title[^>]*>([^<]*)<\/title>/)?.[1] ?? '';
  const description = headHtml.match(/<meta[^>]*name="description"[^>]*content="([^"]*)"/)?.[1] ?? '';

  assert.equal(title, 'Agência de viagens corporativas em São Paulo | Anhangá');
  assert.ok(title.length <= 60, `título com ${title.length} caracteres`);
  assert.match(description, /viagens corporativas/i);
  assert.ok(description.length <= 160, `descrição com ${description.length} caracteres`);
});

test('/corporativo/ apresenta viagem de incentivo e leva aos dois guias', async () => {
  const { appHtml } = await render('/corporativo/');
  assert.ok(headingsOf(appHtml, 2).includes('Viagem de incentivo para quem superou a meta.'));
  assert.match(appHtml, /href="\/blog\/viagem-corporativa-para-pequenas-empresas-guia-completo\/"/);
  assert.match(appHtml, /href="\/corporativo\/aprovacao-de-viagens\/"/);
});

test('/corporativo/ informa o horário do atendimento e os canais de resposta', async () => {
  const { appHtml } = await render('/corporativo/');
  const text = textOf(appHtml);
  assert.ok(
    text.includes(
      'atendimento durante a viagem, de segunda a sexta, das 9h às 19h, e sábado, das 10h às 15h (horário de Brasília).',
    ),
  );
  assert.ok(text.includes('um consultor fala com você por WhatsApp ou e-mail.'));
});
