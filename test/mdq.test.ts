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

  describe('scope (children)', () => {
    it('default: includes sub-sections', () => {
      const r = run([join(fixtures, 'nested.md'), 'Install']);
      assert.equal(r.status, 0);
      assert.match(r.stdout, /Top-level install paragraph/);
      assert.match(r.stdout, /brew install foo/);
      assert.match(r.stdout, /apt install foo/);
      // should not include sibling Usage section
      assert.doesNotMatch(r.stdout, /^Use this\.$/m);
    });

    it('--no-children: stops before sub-headings', () => {
      const r = run([join(fixtures, 'nested.md'), 'Install', '--no-children']);
      assert.equal(r.status, 0);
      assert.match(r.stdout, /Top-level install paragraph/);
      assert.doesNotMatch(r.stdout, /brew install foo/);
      assert.doesNotMatch(r.stdout, /apt install foo/);
    });

    it('--children is a no-op (back-compat with default)', () => {
      const a = run([join(fixtures, 'nested.md'), 'Install']);
      const b = run([join(fixtures, 'nested.md'), 'Install', '--children']);
      assert.equal(a.status, 0);
      assert.equal(b.status, 0);
      assert.equal(a.stdout, b.stdout);
    });

    it('-c short flag is a no-op (back-compat with default)', () => {
      const a = run([join(fixtures, 'nested.md'), 'Install']);
      const b = run([join(fixtures, 'nested.md'), 'Install', '-c']);
      assert.equal(b.status, 0);
      assert.equal(a.stdout, b.stdout);
    });
  });

  describe('matched heading output', () => {
    it('includes the matched heading itself by default', () => {
      const r = run([join(fixtures, 'nested.md'), '/^Install$/']);
      assert.equal(r.status, 0);
      assert.match(r.stdout, /^## Install$/m);
    });

    it('does not include ancestor headings by default', () => {
      const r = run([join(fixtures, 'nested.md'), '/^macOS$/']);
      assert.equal(r.status, 0);
      assert.match(r.stdout, /^### macOS$/m);
      assert.doesNotMatch(r.stdout, /^# Project$/m);
      assert.doesNotMatch(r.stdout, /^## Install$/m);
    });
  });

  describe('scope (--parents)', () => {
    it('--parents: prepends all ancestor headings', () => {
      const r = run([join(fixtures, 'nested.md'), '/^macOS$/', '--parents']);
      assert.equal(r.status, 0);
      // ancestors and matched heading all present, in order
      const idxProject = r.stdout.search(/^# Project$/m);
      const idxInstall = r.stdout.search(/^## Install$/m);
      const idxMacOS = r.stdout.search(/^### macOS$/m);
      const idxBody = r.stdout.search(/brew install foo/);
      assert.ok(idxProject >= 0 && idxInstall > idxProject);
      assert.ok(idxMacOS > idxInstall);
      assert.ok(idxBody > idxMacOS);
    });

    it('-p short flag works', () => {
      const r = run([join(fixtures, 'nested.md'), '/^macOS$/', '-p']);
      assert.equal(r.status, 0);
      assert.match(r.stdout, /^# Project$/m);
      assert.match(r.stdout, /^## Install$/m);
    });

    it('--parents with top-level heading has no ancestors', () => {
      const r = run([join(fixtures, 'nested.md'), '/^Project$/', '--parents']);
      assert.equal(r.status, 0);
      assert.match(r.stdout, /^# Project$/m);
      assert.match(r.stdout, /^Intro\.$/m);
    });

    it('--parents combines with --children', () => {
      const r = run([join(fixtures, 'nested.md'), '/^Install$/', '--parents', '--children']);
      assert.equal(r.status, 0);
      assert.match(r.stdout, /^# Project$/m);
      assert.match(r.stdout, /^## Install$/m);
      assert.match(r.stdout, /brew install foo/);
      assert.match(r.stdout, /apt install foo/);
    });
  });

  describe('merge & dedup (markdown)', () => {
    it('shared ancestors with --parents appear only once', () => {
      const r = run([join(fixtures, 'nested.md'), '/^(macOS|Linux)$/', '--parents']);
      assert.equal(r.status, 0);
      const projectMatches = r.stdout.match(/^# Project$/gm) ?? [];
      const installMatches = r.stdout.match(/^## Install$/gm) ?? [];
      assert.equal(projectMatches.length, 1, '# Project should appear once');
      assert.equal(installMatches.length, 1, '## Install should appear once');
      assert.match(r.stdout, /^### macOS$/m);
      assert.match(r.stdout, /^### Linux$/m);
    });

    it('overlapping ranges (--children covering inner matches) dedup', () => {
      // Match both Install (with --children) and macOS — macOS heading would be
      // covered twice but should appear only once.
      const r = run([
        join(fixtures, 'nested.md'),
        '/^(Install|macOS)$/',
        '--children',
      ]);
      assert.equal(r.status, 0);
      const macMatches = r.stdout.match(/^### macOS$/gm) ?? [];
      assert.equal(macMatches.length, 1, '### macOS should appear once');
      assert.match(r.stdout, /brew install foo/);
      assert.match(r.stdout, /apt install foo/);
    });

    it('preserves source order across merged matches', () => {
      const r = run([join(fixtures, 'nested.md'), '/^(Linux|macOS)$/', '--parents']);
      assert.equal(r.status, 0);
      const idxMacOS = r.stdout.search(/^### macOS$/m);
      const idxLinux = r.stdout.search(/^### Linux$/m);
      assert.ok(idxMacOS >= 0 && idxLinux > idxMacOS, 'macOS appears before Linux');
    });
  });

  describe('stdin', () => {
    it('reads from stdin with single positional', () => {
      const md = '# Foo\n\nbar\n\n## Install\n\nyay\n';
      const r = run(['install'], md);
      assert.equal(r.status, 0);
      assert.match(r.stdout, /^## Install$/m);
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
      assert.equal(parsed[0].parents, undefined);
    });

    it('--json with --parents includes parents array', () => {
      const r = run([join(fixtures, 'nested.md'), '/^macOS$/', '--json', '--parents']);
      assert.equal(r.status, 0);
      const parsed = JSON.parse(r.stdout);
      assert.equal(parsed.length, 1);
      assert.equal(parsed[0].heading.text, 'macOS');
      assert.ok(Array.isArray(parsed[0].parents));
      assert.equal(parsed[0].parents.length, 2);
      assert.equal(parsed[0].parents[0].text, 'Project');
      assert.equal(parsed[0].parents[0].depth, 1);
      assert.equal(parsed[0].parents[1].text, 'Install');
      assert.equal(parsed[0].parents[1].depth, 2);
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
