import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Regression coverage for issue #1018: the scheduled/manual refresh-reviews
// workflow exposes Outscraper and Cloudflare tokens to job steps. A compromised mutable action ref or
// dependency lifecycle script executed earlier could tamper with the workspace and
// exfiltrate those secrets. Guards:
//   1. every GitHub Action pinned by full 40-char commit SHA;
//   2. checkout keeps persist-credentials:false;
//   3. least privilege — the job runs pnpm install next to third-party API secrets, so
//      the workflow never holds write scope nor receives the GitHub token.
//
// Parsed via plain text (no YAML dependency) to stay deterministic in CI.

const SHA_PIN = /@[0-9a-f]{40}$/;

async function readWorkflow(): Promise<string> {
  return readFile(new URL('../.github/workflows/refresh-reviews.yml', import.meta.url), 'utf8');
}

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

// Prose that explains why a scope or secret is absent must not trip the checks.
const stripComments = (text: string) => text.replace(/#.*$/gm, '');

test('refresh-reviews workflow pins every GitHub Action to a full commit SHA', async () => {
  const workflow = await readWorkflow();

  const usesLines = workflow.split(/\r?\n/).filter((line) => /^\s*(-\s*)?uses:/.test(line));
  assert.ok(usesLines.length >= 3, 'expected at least the checkout/pnpm/node action steps');

  for (const line of usesLines) {
    // Strip inline `# tag` comments before validating so the SHA is anchored to
    // the action ref itself, not to a version tag mentioned in the comment.
    const ref = line.split('#')[0].replace(/^\s*(-\s*)?uses:\s*/, '').trim();
    if (ref.startsWith('./')) continue; // local composite actions have no SHA to pin
    assert.match(ref, SHA_PIN, `action must be pinned by SHA, not a mutable tag: ${ref}`);
  }
});

test('refresh-reviews checkout does not persist git credentials', async () => {
  const workflow = await readWorkflow();

  assert.match(
    workflow,
    /persist-credentials:\s*false/,
    'checkout must set persist-credentials:false so the token is not left as a git credential',
  );
});

test('refresh-reviews never holds write scope: it runs third-party install scripts next to secrets', async () => {
  const workflow = stripComments(await readWorkflow());

  assert.match(workflow, /^permissions:\s*\{\}\s*$/m, 'workflow-level permissions must default to no scope');
  assert.doesNotMatch(workflow, /:\s*write\b/, 'no job may request write scope');
  assert.doesNotMatch(workflow, /GITHUB_TOKEN|github\.token/, 'the workflow must not expose the GitHub token');
});

// #1664: o repositório é público. Commit, PR ou artefato com o JSON devolveria nome e texto
// dos autores a um lugar de onde não dá para apagá-los.
test('refresh-reviews keeps the reviews out of Git and out of public artifacts', async () => {
  const workflow = stripComments(await readWorkflow());

  assert.match(workflow, /pnpm run reviews:fetch/);
  assert.doesNotMatch(workflow, /git (add|commit|push)|gh pr|upload-artifact/);
});

test('refresh-reviews runs one at a time so an older run cannot restore a deleted review', async () => {
  assert.match(await readWorkflow(), /^concurrency:\n {2}group: refresh-reviews\n {2}cancel-in-progress: false$/m);
});

test('refresh-reviews always uses the current blocklist, even when an old run is re-run', async () => {
  const workflow = stripComments(await readWorkflow());

  assert.match(workflow, /^ {10}ref: main\s*$/m);
});

test('the generated reviews file is ignored by Git and not tracked', () => {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8' }).trim();

  assert.equal(git('ls-files', 'data/googleReviews.json'), '');
  assert.equal(git('check-ignore', 'data/googleReviews.json'), 'data/googleReviews.json');
});
