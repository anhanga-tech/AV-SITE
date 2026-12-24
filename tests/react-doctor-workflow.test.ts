import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('React Doctor bloqueia só erros novos em PRs, com a versão do package.json', async () => {
  const workflow = await read('.github/workflows/react-doctor.yml');

  assert.match(workflow, /^ {10}blocking: error$/m);
  assert.match(workflow, /^ {10}scope: changed$/m);
  assert.match(workflow, /^ {10}version: \$\{\{ steps\.version\.outputs\.version \}\}$/m);
  // O package.json vem da PR: ler como dado, sem resolução de módulos.
  assert.doesNotMatch(workflow, /require\('\.\/package\.json'\)/);
  // Sem o histórico, a action não acha a base e passa a cobrar o legado dos arquivos tocados.
  assert.match(workflow, /^ {10}fetch-depth: 0$/m);
});

test('README não fixa uma nota do React Doctor', async () => {
  const readme = await read('README.md');

  assert.doesNotMatch(readme, /react\.doctor\/share/);
  assert.match(readme, /actions\/workflows\/react-doctor\.yml/);
});
