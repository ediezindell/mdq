import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..');
const bin = join(repoRoot, 'src', 'mdq.ts');
const fixtures = join(repoRoot, 'fixtures');

interface RunResult {
  stdout: string;
  stderr: string;
  status: number | null;
}

function run(args: string[], stdin?: string): RunResult {
  const r = spawnSync(process.execPath, [bin, ...args], {
    input: stdin,
    encoding: 'utf8',
  });
  return { stdout: r.stdout, stderr: r.stderr, status: r.status };
}

describe('mdq', () => {
  describe('matching', () => {
    it('partial match, case-insensitive', () => {
      const r = run([join(fixtures, 'basic.md'), 'install']);
      assert.equal(r.status, 0);
      assert.match(r.stdout, /Run `npm install`/);
    });

    it('matches "INSTALL" too (case-insensitive)', () => {
      const r = run([join(fixtures, 'basic.md'), 'INSTALL']);
      assert.equal(r.status, 0);
      assert.match(r.stdout, /Run `npm install`/);
    });

    it('regex /pattern/flags syntax', () => {
      const r = run([join(fixtures, 'basic.md'), '/^install$/i']);
      assert.equal(r.status, 0);
      // matches only "Install", not "Install notes"
      assert.match(r.stdout, /Run `npm install`/);
      assert.doesNotMatch(r.stdout, /Extra installation notes/);
    });

    it('matches multiple headings, outputs all', () => {
      const r = run([join(fixtures, 'basic.md'), 'install']);
      assert.equal(r.status, 0);
      // both "Install" and "Install notes" should appear
      assert.match(r.stdout, /Run `npm install`/);
      assert.match(r.stdout, /Extra installation notes/);
    });

    it('exits 1 when no match', () => {
      const r = run([join(fixtures, 'basic.md'), 'nonexistent']);
      assert.equal(r.status, 1);
      assert.equal(r.stdout, '');
    });
  });

  describe('AST correctness (the core point)', () => {
    it('does not treat `# foo` inside code blocks as a heading', () => {
      // codeblock-hash.md has `## Also not a heading` inside a code block
      const r = run([join(fixtures, 'codeblock-hash.md'), 'Also not a heading']);
      assert.equal(r.status, 1, 'should not match content inside code blocks');
    });

    it('extracts the section that contains code block with hash', () => {
      // exact match via regex to avoid matching "After Install"
      const r = run([join(fixtures, 'codeblock-hash.md'), '/^install$/i']);
      assert.equal(r.status, 0);
      // the install section should include its code block content (with `#`)
      assert.match(r.stdout, /This is the install section/);
      assert.match(r.stdout, /A python comment that mentions install/);
      // should NOT include After Install section content
      assert.doesNotMatch(r.stdout, /^End\.$/m);
    });

    it('detects Setext heading', () => {
      const r = run([join(fixtures, 'setext.md'), 'Install']);
      assert.equal(r.status, 0);
      assert.match(r.stdout, /Run the installer/);
    });
  });

  describe('scope (--children)', () => {
    it('default: stops before sub-headings', () => {
      const r = run([join(fixtures, 'nested.md'), 'Install']);
      assert.equal(r.status, 0);
      assert.match(r.stdout, /Top-level install paragraph/);
      assert.doesNotMatch(r.stdout, /brew install foo/);
      assert.doesNotMatch(r.stdout, /apt install foo/);
    });

    it('--children: includes sub-sections', () => {
      const r = run([join(fixtures, 'nested.md'), 'Install', '--children']);
      assert.equal(r.status, 0);
      assert.match(r.stdout, /Top-level install paragraph/);
      assert.match(r.stdout, /brew install foo/);
      assert.match(r.stdout, /apt install foo/);
      // should not include sibling Usage section
      assert.doesNotMatch(r.stdout, /^Use this\.$/m);
    });
  });

  describe('stdin', () => {
    it('reads from stdin with single positional', () => {
      const md = '# Foo\n\nbar\n\n## Install\n\nyay\n';
      const r = run(['install'], md);
      assert.equal(r.status, 0);
      assert.match(r.stdout, /^yay$/m);
    });

    it('treats "-" as stdin', () => {
      const md = '## Install\n\nfrom dash\n';
      const r = run(['-', 'install'], md);
      assert.equal(r.status, 0);
      assert.match(r.stdout, /from dash/);
    });
  });

  describe('--json', () => {
    it('emits JSON array with heading metadata and content', () => {
      const r = run([join(fixtures, 'basic.md'), 'License', '--json']);
      assert.equal(r.status, 0);
      const parsed = JSON.parse(r.stdout);
      assert.ok(Array.isArray(parsed));
      assert.equal(parsed.length, 1);
      assert.equal(parsed[0].heading.text, 'License');
      assert.equal(parsed[0].heading.depth, 2);
      assert.ok(parsed[0].heading.position);
      assert.ok(Array.isArray(parsed[0].content));
      assert.equal(parsed[0].content[0].type, 'paragraph');
    });
  });

  describe('errors', () => {
    it('missing pattern: exit 2', () => {
      const r = run([]);
      assert.equal(r.status, 2);
    });

    it('invalid regex: exit 2', () => {
      const r = run([join(fixtures, 'basic.md'), '/[invalid/']);
      assert.equal(r.status, 2);
      assert.match(r.stderr, /invalid regex/);
    });

    it('file not found: exit 1', () => {
      const r = run(['/no/such/file.md', 'install']);
      assert.equal(r.status, 1);
    });
  });
});
