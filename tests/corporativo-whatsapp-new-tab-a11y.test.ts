import './helpers/dom-setup.ts';

import React from 'react';
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { render, fireEvent, cleanup, screen, waitFor } from '@testing-library/react';

import { CorpContactForm } from '../components/landings/corporativo/CorpContactForm.tsx';
import { CorpContactInfo } from '../components/landings/corporativo/CorpContactInfo.tsx';
import { CorpSuccessState } from '../components/landings/corporativo/CorpSuccessState.tsx';

/*
  Os links de WhatsApp e redes da landing /corporativo abrem em nova aba sem interceptação
  por JS (`data-contact-intent` é só um marcador de teste/tracking). Mesma convenção de
  `whatsapp-cta-new-tab-a11y.test.ts` e `icon-link-new-tab-a11y.test.ts` (.Jules/palette.md):
  `sr-only` em links com texto visível, aviso dentro do `aria-label` em links só-ícone.
*/

const WHATSAPP_URL = 'https://wa.me/5511955021519';
const previousFetch = globalThis.fetch;

afterEach(() => {
    cleanup();
    globalThis.fetch = previousFetch;
});

test('CTA de WhatsApp da tela de sucesso do corporativo avisa que abre em nova aba', () => {
    render(React.createElement(CorpSuccessState, { whatsappUrl: WHATSAPP_URL }));

    const link = screen.getByRole('link', { name: /^Ou fale agora no WhatsApp\s*\(abre em nova aba\)$/ });
    assert.equal(link.getAttribute('target'), '_blank');
});

test('redes sociais do bloco de contato do corporativo avisam que abrem em nova aba', () => {
    const { container } = render(React.createElement(CorpContactInfo, { whatsappUrl: WHATSAPP_URL }));

    const links = Array.from(container.querySelectorAll<HTMLAnchorElement>('a[target="_blank"]'));
    assert.equal(links.length, 3);
    for (const link of links) {
        assert.match(link.getAttribute('aria-label') ?? '', /\(abre em nova aba\)$/, link.href);
    }
});

test('fallback de WhatsApp após falha no envio do corporativo avisa que abre em nova aba', async () => {
    globalThis.fetch = (async () =>
        new Response(JSON.stringify({ ok: false, code: 'ODOO_ERROR', error: 'falha' }), {
            status: 502,
            headers: { 'Content-Type': 'application/json' },
        })) as typeof fetch;

    render(React.createElement(CorpContactForm, { whatsappUrl: WHATSAPP_URL }));
    fireEvent.change(screen.getByLabelText(/^Nome/), { target: { value: 'Maria' } });
    fireEvent.change(screen.getByLabelText(/^Sobrenome/), { target: { value: 'Santos' } });
    fireEvent.change(screen.getByLabelText(/^E-mail/), { target: { value: 'maria@empresa.com.br' } });
    fireEvent.change(screen.getByLabelText(/^WhatsApp/), { target: { value: '11988314487' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Quero ser contatado/ }));

    await waitFor(() => {
        const link = screen.getByRole('link', { name: /^Falar com a gente no WhatsApp\s*\(abre em nova aba\)$/ });
        assert.equal(link.getAttribute('target'), '_blank');
    });
});
