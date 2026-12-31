import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const types = {
  bug: 'bug', fix: 'bug', feat: 'enhancement', feature: 'enhancement',
  docs: 'documentation', question: 'question', refactor: 'refactor',
  test: 'tests', tests: 'tests', chore: 'chore', infra: 'infra',
};

function readPriority(text) {
  const plain = text.replace(/\*\*|__/g, '');
  const field = plain.match(/^[ \t]*(?:#{1,6}|[-*+])?[ \t]*(?:priority|prioridade)[ \t]*(?::\s*|\r?\n\s*)([^\r\n]+)/m);
  const value = field?.[1].trim().replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, '').replace(/\s+\([^)]*\)$/, '');
  if (value === 'high' || value === 'alta') return 'priority-high';
  if (value === 'low' || value === 'baixa') return 'priority-low';
  return 'priority-medium';
}

export function classify(title, body, existing) {
  const labels = new Set(existing);
  const normalize = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const subject = normalize(title.trim());
  const text = subject + '\n' + normalize(body);
  const prefix = subject.match(/^(?:\[(\w+)\]|(\w+)(?:\([^)]*\))?!?:)/);
  const type = prefix?.[1] ?? prefix?.[2];
  if (!existing.some(l => l.startsWith('priority-') || l === 'high-priority')) {
    labels.add(readPriority(text));
  }
  for (const [label, pattern] of [
    ['seo', /\bseo\b/], ['geo', /\bgeo\b/],
    ['schema', /\b(schema|json-ld|structured data)\b/],
    ['content', /\b(faq|uvp|copy|content|conteudo)\b/],
    ['performance', /\b(performance|lcp|fcp|web vitals|renderizacao)\b/],
  ]) {
    if (pattern.test(text)) labels.add(label);
  }
  const current = existing.find(l => l !== 'question' && Object.values(types).includes(l));
  const inferred = Object.hasOwn(types, type) ? types[type] : undefined;
  if (!current && inferred) labels.add(inferred);
  return { type: current ?? inferred ?? (labels.has('question') ? 'question' : 'a classificar'),
    add: [...labels].filter(l => !existing.includes(l)) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { ISSUE_NUMBER, REPO } = process.env;
  const gh = (...args) => execFileSync('gh', ['issue', ...args, '--repo', REPO], { encoding: 'utf8' });
  const { title, body, labels } = JSON.parse(gh('view', ISSUE_NUMBER, '--json', 'title,body,labels'));
  const result = classify(title, body ?? '', labels.map(l => l.name));
  if (result.add.length) gh('edit', ISSUE_NUMBER, '--add-label', result.add.join(','));
  console.log(JSON.stringify(result));
}
