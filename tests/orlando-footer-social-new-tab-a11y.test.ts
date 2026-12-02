import './helpers/dom-setup.ts';

import React from 'react';
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { render, cleanup, within } from '@testing-library/react';

import { OrlandoFooter } from '../components/landings/orlando/OrlandoFooter.tsx';

/*
  Instagram e Facebook do rodapé da landing /orlando abrem em nova aba sem interceptação
  por JS. Mesmo padrão `sr-only "(abre em nova aba)"` de Footer, LinkButton e NPS.
  (O link do WhatsApp abre o modal de contato, então não leva o aviso.)
*/

afterEach(cleanup);

for (const label of ['Instagram', 'Facebook']) {
    test(`OrlandoFooter avisa que o link do ${label} abre em nova aba`, () => {
        const { container } = render(React.createElement(OrlandoFooter));
        const link = within(container).getByRole('link', {
            name: new RegExp(`^${label}\\s*\\(abre em nova aba\\)$`),
        });
        assert.equal(link.getAttribute('target'), '_blank');
        const notice = Array.from(link.querySelectorAll('span')).find((el) =>
            /abre em nova aba/.test(el.textContent ?? ''),
        );
        assert.ok(notice, 'aviso "(abre em nova aba)" não encontrado');
        assert.ok(notice!.classList.contains('sr-only'), 'aviso deve manter a classe sr-only');
    });
}
