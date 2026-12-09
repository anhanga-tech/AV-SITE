import './helpers/dom-setup.ts';

import React from 'react';
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, render, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { MobileQuoteBar, PARQUES_HERO_ID } from '../components/parques-brasil/MobileQuoteBar.tsx';
import { ParquesProfileProvider } from '../components/parques-brasil/ProfileContext.tsx';
import {
  CredentialedSection,
  ParquesCta,
  PhotoCredits,
} from '../components/parques-brasil/ParquesBrasilSections.tsx';
import { HopiHariFinalCta } from '../components/landings/hopi-hari/HopiHariLandingSections.tsx';

/*
  Links que abrem em nova aba sem interceptação por JS (target="_blank" puro) avisam
  "(abre em nova aba)" — sr-only em links com texto visível, dentro do aria-label em
  links só-ícone. Mesmo padrão de Footer, LinkButton, NPS e rodapé da Orlando.
*/

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

const NEW_TAB = /\(abre em nova aba\)$/;

function inProfile(node: React.ReactElement) {
  return render(
    React.createElement(MemoryRouter, null, React.createElement(ParquesProfileProvider, null, node)),
  );
}

function assertNewTabLinks(container: HTMLElement) {
  const links = Array.from(container.querySelectorAll<HTMLAnchorElement>('a[target="_blank"]'));
  assert.ok(links.length > 0, 'nenhum link target="_blank" renderizado');
  for (const link of links) {
    const name = link.getAttribute('aria-label') ?? link.textContent ?? '';
    assert.match(name.trim(), NEW_TAB, `link sem aviso de nova aba: ${link.href}`);
  }
}

test('Cadastur da seção de credenciados avisa que abre em nova aba', () => {
  const { container } = inProfile(React.createElement(CredentialedSection));
  const link = within(container).getByRole('link', { name: /37\.036\.732\/0001-41/ });
  assert.match(link.textContent ?? '', NEW_TAB);
  assert.ok(link.querySelector('span.sr-only'), 'aviso deve manter a classe sr-only');
});

test('"Prefiro WhatsApp" do CTA final avisa que abre em nova aba', () => {
  const { container } = inProfile(
    React.createElement(ParquesCta, { whatsappUrl: 'https://wa.me/5500000000000' }),
  );
  within(container).getByRole('link', { name: /^Prefiro WhatsApp\s*\(abre em nova aba\)$/ });
});

test('links de créditos das fotos avisam que abrem em nova aba', () => {
  const { container } = render(React.createElement(PhotoCredits));
  assertNewTabLinks(container);
});

test('ícone do WhatsApp da barra mobile avisa que abre em nova aba', () => {
  // A barra só aparece depois que o hero sai da tela.
  const hero = document.createElement('div');
  hero.id = PARQUES_HERO_ID;
  hero.getBoundingClientRect = () => ({ bottom: -10 }) as DOMRect;
  document.body.appendChild(hero);

  const { container } = inProfile(
    React.createElement(MobileQuoteBar, { whatsappUrl: 'https://wa.me/5500000000000' }),
  );
  within(container).getByRole('link', { name: 'Conversar pelo WhatsApp (abre em nova aba)' });
});

test('link "Site oficial Hopi Hari" avisa que abre em nova aba', () => {
  const { container } = render(React.createElement(HopiHariFinalCta));
  within(container).getByRole('link', { name: /^Site oficial Hopi Hari\s*\(abre em nova aba\)$/ });
});
