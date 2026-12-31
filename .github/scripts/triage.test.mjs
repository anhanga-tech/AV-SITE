import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classify } from './triage.mjs';

for (const [title, body, existing, expected] of [
  ['[REFACTOR] Tags', 'Em caso de erro', ['content'], ['priority-medium', 'refactor']],
  ['[FEAT] A', 'Prioridade: alta', ['priority-low', 'enhancement'], []],
  ['[Docs] B', 'workflow baixar reflow highlights', [], ['priority-medium', 'documentation']],
  ['fix(ui): C', '### Prioridade\n\nAlta', [], ['priority-high', 'bug']],
  ['[TEST] D', 'Prioridade: baixa', [], ['priority-low', 'tests']],
  ['[Bug] E', 'geografia', ['documentation', 'priority-high'], []],
  ['[SEO] F', 'GEO JSON-LD', ['seo'], ['priority-medium', 'geo', 'schema']],
]) {
  test(title, () => {
    assert.deepEqual(classify(title, body, existing).add, expected);
    assert.deepEqual(classify(title, body, [...existing, ...expected]).add, []);
  });
}
