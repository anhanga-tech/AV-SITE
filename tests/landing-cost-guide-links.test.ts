import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

import { BETO_FAQ_ITEMS } from '../components/landings/beto-carrero/betoFaqItems.ts';
import { OrlandoItinerary } from '../components/landings/orlando/OrlandoItinerary.tsx';
import { BLOG_POST_MANIFEST } from '../data/blogManifest.ts';

// Auditoria 01/12: os guias de custo de Disney e Beto Carrero estavam no
// sitemap e no bloco de guias, mas fora do índice. Eles ganham um link
// contextual onde a landing fala de orçamento.

const slugs = new Set(BLOG_POST_MANIFEST.map((post: { slug: string }) => post.slug));

test('FAQ de preço do Beto Carrero aponta para o guia de custo, sem mudar o texto do schema', () => {
    const priceItem = BETO_FAQ_ITEMS.find((item) => /quanto custa/i.test(item.question));
    assert.ok(priceItem?.guide, 'a pergunta de preço deve ter guia');
    assert.equal(priceItem.guide.href, '/blog/quanto-custa-beto-carrero-world-2026/');
    assert.ok(slugs.has('quanto-custa-beto-carrero-world-2026'));
    assert.doesNotMatch(priceItem.answer, /<a |href/, 'a resposta usada no JSON-LD continua texto puro');
});

test('roteiro de Orlando liga ao guia de custo da Disney junto do pedido de roteiro', () => {
    const html = renderToStaticMarkup(
        React.createElement(MemoryRouter, null, React.createElement(OrlandoItinerary)),
    );
    assert.match(html, /<a[^>]+href="\/blog\/quanto-custa-viagem-disney-2026\/"[^>]*>Quanto custa uma viagem para a Disney em 2026/);
    assert.ok(slugs.has('quanto-custa-viagem-disney-2026'));
});

test('BetoCarreroFaq renderiza o link do guia abaixo da resposta', async () => {
    const source = await readFile(new URL('../components/landings/beto-carrero/BetoCarreroFaq.tsx', import.meta.url), 'utf8');
    assert.match(source, /item\.guide && \(/);
    assert.match(source, /to=\{item\.guide\.href\}/);
});
