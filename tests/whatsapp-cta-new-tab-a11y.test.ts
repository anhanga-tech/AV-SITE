import './helpers/dom-setup.ts';

import React from 'react';
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { act, render, fireEvent, cleanup } from '@testing-library/react';

import { ChatLeadFormFeedback } from '../components/chat-lead-form/ChatLeadFormFeedback.tsx';
import { WhatsAppUpgrade } from '../components/landings/quiz/WhatsAppUpgrade.tsx';

/*
  CTAs de WhatsApp exibidos depois do envio do formulário abrem em nova aba sem
  interceptação por JS. Mesmo padrão `sr-only "(abre em nova aba)"` de Footer,
  LinkButton, NPS e OrlandoFooter (.Jules/palette.md).
*/

afterEach(cleanup);

function assertNewTabNotice(link: Element) {
    assert.equal(link.getAttribute('target'), '_blank');
    const notice = Array.from(link.querySelectorAll('span')).find((el) =>
        /abre em nova aba/.test(el.textContent ?? ''),
    );
    assert.ok(notice, 'aviso "(abre em nova aba)" não encontrado');
    assert.ok(notice!.classList.contains('sr-only'), 'aviso deve manter a classe sr-only');
}

test('link "Abrir WhatsApp" do chat avisa que abre em nova aba', () => {
    const { getByRole } = render(
        React.createElement(ChatLeadFormFeedback, {
            localError: null,
            notice: null,
            whatsappUrl: 'https://wa.me/5511999999999',
        }),
    );
    assertNewTabNotice(getByRole('link', { name: /^Abrir WhatsApp\s*\(abre em nova aba\)$/ }));
});

test('links de WhatsApp do resultado do quiz avisam que abrem em nova aba', async () => {
    const { container, getByText } = render(
        React.createElement(WhatsAppUpgrade, {
            profileName: 'Escapista',
            mainDestName: 'Lisboa',
            firstName: 'Ana',
            baseWaUrl: 'https://wa.me/5511999999999',
            onPhoneSubmit: async () => true,
        }),
    );

    const skip = container.querySelector('a[data-tracking="result-quiz-skip"]')!;
    assert.match(skip.textContent ?? '', /Pular número e abrir WhatsApp/);
    assertNewTabNotice(skip);

    fireEvent.change(container.querySelector('input')!, { target: { value: '11999998888' } });
    await act(async () => { fireEvent.click(getByText('Enviar')); });
    const done = container.querySelector('a[data-tracking="result-quiz-whatsapp"]')!;
    assert.match(done.textContent ?? '', /Montar minha viagem/);
    assertNewTabNotice(done);
});
