import assert from 'node:assert/strict';
import { test } from 'node:test';
import { syncLabels } from '../.github/scripts/labels.mjs';

const repo = 'example/site';
const endpoint = 'repos/' + repo + '/labels';

function mockGitHub() {
  const labels = new Map<string, { name: string; color?: string; description?: string; archived_at: string | null }>();
  const writes: string[][] = [];
  function api(...args: string[]) {
    if (args[0] === endpoint + '?per_page=100') return [...labels.values()];
    const patch = args[0] === '--method';
    const path = patch ? args[2] : args[0];
    assert.ok(path.startsWith(endpoint + '/'));
    const name = decodeURIComponent(path.slice(endpoint.length + 1));
    if (!patch) return labels.get(name) ?? { name, archived_at: null };

    assert.equal(args[1], 'PATCH');
    writes.push(args);
    const fields: Record<string, string> = {};
    for (let i = 3; i < args.length; i += 2) {
      const [key, value] = args[i + 1].split('=');
      assert.equal(args[i], key === 'archived' ? '-F' : '-f');
      fields[key] = value;
    }
    const { archived, ...metadata } = fields;
    const result = { name, ...metadata, archived_at: archived === 'true' ? '2026-01-01' : null };
    labels.set(name, result);
    return result;
  }
  return { api, labels, writes };
}

test('validação apenas relata diferenças', () => {
  const { api, writes } = mockGitHub();
  assert.ok(syncLabels(api, repo).length > 0);
  assert.equal(writes.length, 0);
});

test('restaura label canônica, arquiva alias e converge sem novos PATCHes', () => {
  const { api, labels, writes } = mockGitHub();
  syncLabels(api, repo, true);
  const priority = labels.get('priority-medium')!;
  const alias = labels.get('high-priority')!;
  priority.archived_at = '2026-01-01';
  alias.archived_at = null;
  writes.length = 0;

  syncLabels(api, repo, true);
  assert.equal(labels.get(priority.name)?.archived_at, null);
  assert.ok(labels.get(alias.name)?.archived_at);
  assert.equal(writes.length, 2);
  assert.deepEqual(syncLabels(api, repo, true), []);
  assert.equal(writes.length, 2);
});

test('rejeita PATCH que mantém a prioridade arquivada', () => {
  const { api, labels } = mockGitHub();
  syncLabels(api, repo, true);
  const priority = labels.get('priority-medium')!;
  priority.archived_at = '2026-01-01';
  const stale = (...args: string[]) => args[0] === '--method' ? priority : api(...args);
  assert.throws(() => syncLabels(stale, repo, true), /priority-medium/);
});
