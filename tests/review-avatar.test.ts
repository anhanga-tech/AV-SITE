import './helpers/dom-setup.ts';

import React from 'react';
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { render, cleanup, fireEvent } from '@testing-library/react';

import { ReviewAvatar } from '../components/ui/ReviewAvatar.tsx';

const avatar = (photoUrl: string | null) =>
  React.createElement(ReviewAvatar, { name: 'Ana Maria', photoUrl });

afterEach(() => {
  cleanup();
});

test('mostra as iniciais quando a foto falha ao carregar', () => {
  const { container, getByRole } = render(avatar('https://example.com/a.jpg'));

  fireEvent.error(getByRole('img', { name: 'Ana Maria' }));

  assert.equal(container.querySelector('img'), null);
  assert.equal(container.textContent, 'AM');
});

test('volta a exibir a imagem quando a foto muda depois de uma falha', () => {
  const { container, getByRole, rerender } = render(avatar('https://example.com/a.jpg'));
  fireEvent.error(getByRole('img', { name: 'Ana Maria' }));

  rerender(avatar('https://example.com/b.jpg'));

  assert.equal(container.querySelector('img')?.getAttribute('src'), 'https://example.com/b.jpg');
});

test('tenta de novo uma foto que já falhou quando ela volta', () => {
  const { container, getByRole, rerender } = render(avatar('https://example.com/a.jpg'));
  fireEvent.error(getByRole('img', { name: 'Ana Maria' }));

  rerender(avatar('https://example.com/b.jpg'));
  rerender(avatar('https://example.com/a.jpg'));

  assert.equal(container.querySelector('img')?.getAttribute('src'), 'https://example.com/a.jpg');
});
