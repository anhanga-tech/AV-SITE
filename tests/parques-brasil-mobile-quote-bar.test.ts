import './helpers/dom-setup.ts';

import React from 'react';
import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { act, cleanup, render, screen } from '@testing-library/react';

import {
  MobileQuoteBar,
  PARQUES_FINAL_CTA_ID,
  PARQUES_HERO_ID,
} from '../components/parques-brasil/MobileQuoteBar.tsx';
import { ParquesProfileProvider } from '../components/parques-brasil/ProfileContext.tsx';

/*
  A barra lê o layout (getBoundingClientRect do hero e do CTA final) a cada scroll.
  Cobre que os eventos de scroll de um mesmo frame viram uma única leitura e que a
  visibilidade continua seguindo a posição do hero/CTA.
*/

let heroBottom = 500;
let rectReads = 0;
let pendingFrames: Array<() => void> = [];
const originalRaf = window.requestAnimationFrame;
const originalCancel = window.cancelAnimationFrame;

function addSection(id: string, read: () => number, key: 'bottom' | 'top') {
  const el = document.createElement('div');
  el.id = id;
  el.getBoundingClientRect = () => {
    rectReads += 1;
    return { [key]: read() } as unknown as DOMRect;
  };
  document.body.appendChild(el);
}

function flushFrames() {
  const frames = pendingFrames;
  pendingFrames = [];
  act(() => frames.forEach((run) => run()));
}

beforeEach(() => {
  heroBottom = 500;
  rectReads = 0;
  pendingFrames = [];
  window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
    pendingFrames.push(() => cb(0));
    return pendingFrames.length;
  }) as typeof window.requestAnimationFrame;
  window.cancelAnimationFrame = (() => {}) as typeof window.cancelAnimationFrame;
  addSection(PARQUES_HERO_ID, () => heroBottom, 'bottom');
  addSection(PARQUES_FINAL_CTA_ID, () => 5000, 'top');
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  window.requestAnimationFrame = originalRaf;
  window.cancelAnimationFrame = originalCancel;
});

function renderBar() {
  return render(
    React.createElement(
      ParquesProfileProvider,
      null,
      React.createElement(MobileQuoteBar, { whatsappUrl: 'https://wa.me/5500000000000' }),
    ),
  );
}

test('vários eventos de scroll no mesmo frame leem o layout uma única vez', () => {
  renderBar();
  const readsAtMount = rectReads;

  for (let i = 0; i < 10; i += 1) act(() => void window.dispatchEvent(new Event('scroll')));
  assert.equal(rectReads, readsAtMount, 'nenhuma leitura de layout antes do frame');

  flushFrames();
  assert.equal(rectReads - readsAtMount, 2, 'hero + CTA final, uma vez por frame');
});

test('a barra aparece quando o hero sai da tela e some quando volta', () => {
  renderBar();
  assert.equal(screen.queryByRole('button', { name: 'Quero um orçamento' }), null);

  heroBottom = -10;
  act(() => void window.dispatchEvent(new Event('scroll')));
  flushFrames();
  assert.ok(screen.getByRole('button', { name: 'Quero um orçamento' }));

  heroBottom = 300;
  act(() => void window.dispatchEvent(new Event('resize')));
  flushFrames();
  assert.equal(screen.queryByRole('button', { name: 'Quero um orçamento' }), null);
});
