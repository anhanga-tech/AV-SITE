import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Guard (#2331): regras e skills têm uma fonte só; os demais caminhos são
// symlinks. As cópias que existiam antes divergiram sem ninguém notar.
const root = path.resolve(import.meta.dirname, '..');
const realpath = (file: string) => path.relative(root, fs.realpathSync(path.join(root, file)));

test('.claude/rules aponta para docs/standards, sem cópias', () => {
    const rules = fs.readdirSync(path.join(root, '.claude/rules'));
    assert.ok(rules.length > 0);

    for (const rule of rules) {
        assert.equal(realpath(`.claude/rules/${rule}`), path.join('docs/standards', rule));
    }
});

test('skills compartilhadas apontam para .agents/skills, sem cópias', () => {
    const shared = fs.readdirSync(path.join(root, '.agents/skills'));

    for (const dir of ['.claude/skills', '.qwen/skills', 'skills']) {
        const linked = fs.readdirSync(path.join(root, dir)).filter((name) => shared.includes(name));
        assert.ok(linked.length > 0, `${dir} deveria expor ao menos uma skill compartilhada`);

        for (const name of linked) {
            assert.equal(realpath(`${dir}/${name}`), path.join('.agents/skills', name));
        }
    }
});

test('a política de vulnerabilidades existe só em .github/SECURITY.md', () => {
    assert.ok(fs.existsSync(path.join(root, '.github/SECURITY.md')));
    for (const copy of ['security.md', 'SECURITY.md', 'docs/ops/security.md', 'docs/SECURITY.md']) {
        assert.equal(fs.existsSync(path.join(root, copy)), false, `${copy} duplica .github/SECURITY.md`);
    }
});
