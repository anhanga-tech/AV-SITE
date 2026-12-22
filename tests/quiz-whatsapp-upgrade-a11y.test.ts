import './helpers/dom-setup.ts';

import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import { act, render, fireEvent, cleanup } from '@testing-library/react';

import { WhatsAppUpgrade } from '../components/landings/quiz/WhatsAppUpgrade.tsx';

/*
  O botão "Enviar" nasce desabilitado até o telefone ter DDD + número; sem
  texto de apoio, quem usa leitor de tela (ou teclado) não sabia por quê.
  Mesmo padrão do hint de /nps (.Jules/palette.md, 2026-10-21).
*/

function renderUpgrade(onPhoneSubmit: (phone: string) => Promise<boolean> = async () => true) {
    return render(
        React.createElement(WhatsAppUpgrade, {
            profileName: 'Escapista',
            mainDestName: 'Lisboa',
            firstName: 'Ana',
            baseWaUrl: 'https://wa.me/5511999999999',
            onPhoneSubmit,
        }),
    );
}

test('instrução fica ligada ao input e ao botão desabilitado', () => {
    const { container, getByText } = renderUpgrade();
    const hint = container.querySelector('#quiz-wa-hint');
    assert.ok(hint, 'hint deve existir');
    assert.equal(hint!.textContent, 'Opcional: digite o DDD e o número para enviar');
    assert.equal(container.querySelector('input')!.getAttribute('aria-describedby'), 'quiz-wa-hint');
    const button = getByText('Enviar') as HTMLButtonElement;
    assert.equal(button.disabled, true);
    assert.equal(button.getAttribute('aria-describedby'), 'quiz-wa-hint');
    cleanup();
});

test('telefone válido habilita o botão e mantém a instrução como descrição do campo', () => {
    const { container, getByText } = renderUpgrade();
    fireEvent.change(container.querySelector('input')!, { target: { value: '11999998888' } });
    assert.ok(container.querySelector('#quiz-wa-hint')!.textContent!.length > 0);
    assert.equal(container.querySelector('input')!.getAttribute('aria-describedby'), 'quiz-wa-hint');
    assert.equal((getByText('Enviar') as HTMLButtonElement).disabled, false);
    cleanup();
});

test('input de telefone usa teclado numérico e autocomplete nacional', () => {
    const { container } = renderUpgrade();
    const input = container.querySelector('input')!;
    assert.equal(input.getAttribute('inputmode'), 'tel');
    assert.equal(input.getAttribute('autocomplete'), 'tel-national');
    cleanup();
});

test('quiz envia o DDD 55 completo com e sem DDI e bloqueia números incompletos', async () => {
    for (const value of ['55999990000', '5555999990000', '+55 (55) 99999-0000']) {
        const sent: string[] = [];
        const { container, getByText } = renderUpgrade(async phone => { sent.push(phone); return true; });
        const input = container.querySelector('input')!;
        const button = getByText('Enviar') as HTMLButtonElement;
        fireEvent.change(input, { target: { value: '+55 99999-0000' } });
        assert.equal(button.disabled, true);
        fireEvent.change(input, { target: { value } });
        await act(async () => { fireEvent.click(button); });
        assert.deepEqual(sent, ['+5555999990000'], value);
        cleanup();
    }
});

test('quiz espera a confirmação, evita envio duplo e permite nova tentativa sem perder o número', async t => {
    t.after(cleanup);
    let finish!: (saved: boolean) => void;
    const pending = new Promise<boolean>(resolve => { finish = resolve; });
    const sent: string[] = [];
    const { container, getByText, getByRole, queryByRole } = renderUpgrade(async phone => {
        sent.push(phone);
        return sent.length === 1 ? pending : true;
    });
    const input = container.querySelector('input')!;
    const button = getByText('Enviar') as HTMLButtonElement;
    fireEvent.change(input, { target: { value: '55999990000' } });
    fireEvent.click(button);
    fireEvent.click(button);
    assert.equal(button.disabled, true);
    assert.equal(input.disabled, true);
    assert.deepEqual(sent, ['+5555999990000']);
    assert.equal(queryByRole('status'), null);

    await act(async () => { finish(false); });
    assert.ok(getByRole('alert'));
    assert.equal(input.value, '(55) 99999-0000');
    assert.equal(input.disabled, false);
    assert.equal(button.disabled, false);
    await act(async () => { fireEvent.click(button); });
    assert.deepEqual(sent, ['+5555999990000', '+5555999990000']);
    assert.equal(queryByRole('alert'), null);
    assert.ok(getByRole('status'));
});

test('quiz mantém o 12º dígito ao digitar o DDI sem sinal de mais', async t => {
    t.after(cleanup);
    const sent: string[] = [];
    const { container, getByText } = renderUpgrade(async phone => { sent.push(phone); return true; });
    const input = container.querySelector('input')!;
    for (const digit of '555533330000') {
        fireEvent.change(input, { target: { value: input.value + digit } });
    }
    await act(async () => { fireEvent.click(getByText('Enviar')); });
    assert.deepEqual(sent, ['+555533330000']);
});
