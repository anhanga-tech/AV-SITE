import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import LollapaloozaApp from '../components/landings/lollapalooza/LollapaloozaApp.tsx';
import { POIS } from '../components/landings/lollapalooza/venueMapData.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const PROMISE =
  /transfer|traslado|transporte exclusivo|hospedagem, transporte|mobilidade planejada|deslocamentos desenhados|ingresso em mãos|a logística é nossa/i;

test('página do Lolla não promete transporte nem ingresso e avisa que não estão inclusos', () => {
  const html = renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(LollapaloozaApp)));
  assert.match(html, /Ingresso e transporte não inclusos/);
  assert.doesNotMatch(html, PROMISE);
  // O mapa só renderiza no navegador e a página importa CSS: aqui vale o texto de origem.
  assert.doesNotMatch(JSON.stringify(POIS), PROMISE);
  assert.doesNotMatch(read('pages/landings/LollapaloozaLanding.tsx'), PROMISE);
});

test('página do Lolla não promete atendimento fora do horário do WhatsApp', () => {
  const html = renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(LollapaloozaApp)));
  assert.doesNotMatch(html, /aberto durante o festival|durante os três dias|resolve o resto|24 ?h/i);
});

test('guia de festivais não promete traslado', () => {
  assert.doesNotMatch(read('content/blog/guia-definitivo-sobrevivencia-festivais.mdx'), PROMISE);
});
