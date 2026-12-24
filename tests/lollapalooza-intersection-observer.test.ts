import './helpers/dom-setup.ts';

import React from 'react';
import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { act, cleanup, render } from '@testing-library/react';

import useIntersectionObserver from '../components/landings/lollapalooza/hooks/useIntersectionObserver.ts';

class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = [];
  observed = new Set<Element>();

  constructor(private callback: (entries: { isIntersecting: boolean }[]) => void) {
    FakeIntersectionObserver.instances.push(this);
  }

  observe(element: Element) {
    this.observed.add(element);
  }

  unobserve(element: Element) {
    this.observed.delete(element);
  }

  disconnect() {
    this.observed.clear();
  }

  emit(isIntersecting: boolean) {
    this.callback([{ isIntersecting }]);
  }
}

function Probe() {
  const { elementRef, isVisible } = useIntersectionObserver(0.2);
  return React.createElement('div', { ref: elementRef }, isVisible ? 'visível' : 'oculto');
}

const originalObserver = globalThis.IntersectionObserver;

beforeEach(() => {
  FakeIntersectionObserver.instances = [];
  globalThis.IntersectionObserver = FakeIntersectionObserver as unknown as typeof IntersectionObserver;
});

afterEach(() => {
  cleanup();
  globalThis.IntersectionObserver = originalObserver;
});

test('fica visível na primeira interseção e para de observar', () => {
  const { container } = render(React.createElement(Probe));
  const [observer] = FakeIntersectionObserver.instances;

  act(() => observer.emit(false));
  assert.equal(container.textContent, 'oculto');
  assert.equal(observer.observed.size, 1);

  act(() => observer.emit(true));
  assert.equal(container.textContent, 'visível');
  assert.equal(observer.observed.size, 0);
});

test('não deixa observação ativa depois de desmontar', () => {
  const { unmount } = render(React.createElement(Probe));
  const [observer] = FakeIntersectionObserver.instances;
  assert.equal(observer.observed.size, 1);

  unmount();

  assert.equal(observer.observed.size, 0);
});
