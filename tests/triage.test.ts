import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classify } from '../.github/scripts/triage.mjs';

for (const [title, body, existing, expected] of [
  ['[REFACTOR] Tags', 'Em caso de erro', ['content'], ['priority-medium', 'refactor']],
  ['[FEAT] A', 'Prioridade: alta', ['priority-low', 'enhancement'], []],
  ['[Docs] B', 'workflow baixar reflow highlights', [], ['priority-medium', 'documentation']],
  ['fix(ui): C', '### Prioridade\n\nAlta', [], ['priority-high', 'bug']],
  ['[TEST] D', 'Prioridade: baixa', [], ['priority-low', 'tests']],
  ['[Bug] E', 'geografia', ['documentation', 'priority-high'], []],
  ['[SEO] F', 'GEO JSON-LD', ['seo'], ['priority-medium', 'geo', 'schema']],
] satisfies [string, string, string[], string[]][]) {
  test(title, () => {
    assert.deepEqual(classify(title, body, existing).add, expected);
    assert.deepEqual(classify(title, body, [...existing, ...expected]).add, []);
  });
}

for (const [body, priority] of [
  ['**Prioridade:** alta', 'priority-high'],
  ['- Priority: low', 'priority-low'],
  ['**Prioridade:** 🔥 Alta (GEO)', 'priority-high'],
  ['**Prioridade:** 🟢 Baixa (SEO Técnico)', 'priority-low'],
  ['Prioridade alta não é necessária', 'priority-medium'],
  ['PriorityHigh', 'priority-medium'],
  ['Prioridade: alta não é necessária', 'priority-medium'],
]) {
  test(body, () => {
    const { add } = classify('Relato', body, []);
    assert.deepEqual(add.filter(label => label.startsWith('priority-')), [priority]);
    assert.deepEqual(classify('Relato', body, add).add, []);
  });
}

test('question pode coexistir com o tipo bug', () => {
  const labels = ['question', 'priority-low'];
  const title = '[BUG] Falha';
  assert.deepEqual(classify(title, '', labels), { type: 'bug', add: ['bug'] });
  assert.deepEqual(classify(title, '', [...labels, 'bug']), { type: 'bug', add: [] });
  assert.equal(classify('Dúvida', '', labels).type, 'question');
});
