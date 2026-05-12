#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkStringify from 'remark-stringify';
import remarkGfm from 'remark-gfm';
import type { Root, RootContent, Heading } from 'mdast';

const VERSION = '0.1.0';

interface CliOptions {
  file?: string;
  pattern: string;
  children: boolean;
  parents: boolean;
  json: boolean;
}

interface Section {
  heading: Heading;
  headingIndex: number;
  ancestors: Heading[];
  ancestorIndices: number[];
  content: RootContent[];
  contentStart: number;
  contentEnd: number;
}

function printUsage(toStderr = false): void {
  const msg = `Usage:
  mdq <file> <pattern> [options]
  mdq <pattern> [options]            # reads stdin
  cat README.md | mdq <pattern>

Pattern:
  plain text   case-insensitive substring match against heading text
  /regex/flags JS regex (flags: gimsuy)

Options:
      --no-children  exclude sub-sections (stop at next heading of any depth)
  -c, --children     include sub-sections (default; kept for back-compat)
  -p, --parents      also output ancestor headings (H1 → ... → matched)
  -j, --json       emit AST-annotated JSON
  -h, --help
  -V, --version

File:
  '-' explicitly reads stdin.
`;
  (toStderr ? process.stderr : process.stdout).write(msg);
}

function parseCliArgs(argv: string[]): CliOptions {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      options: {
        children: { type: 'boolean', short: 'c' },
        'no-children': { type: 'boolean' },
        parents: { type: 'boolean', short: 'p' },
        json: { type: 'boolean', short: 'j' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'V' },
      },
      allowPositionals: true,
      strict: true,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    process.stderr.write(`mdq: ${msg}\n`);
    printUsage(true);
    process.exit(2);
  }

  const { values, positionals } = parsed;

  if (values.help) {
    printUsage();
    process.exit(0);
  }
  if (values.version) {
    process.stdout.write(`mdq ${VERSION}\n`);
    process.exit(0);
  }

  let file: string | undefined;
  let pattern: string;

  if (positionals.length === 2) {
    file = positionals[0];
    pattern = positionals[1];
  } else if (positionals.length === 1) {
    if (process.stdin.isTTY) {
      process.stderr.write('mdq: pattern given but no input file and stdin is a TTY\n');
      printUsage(true);
      process.exit(2);
    }
    pattern = positionals[0];
  } else if (positionals.length === 0) {
    process.stderr.write('mdq: missing pattern\n');
    printUsage(true);
    process.exit(2);
  } else {
    process.stderr.write(`mdq: too many positional arguments (got ${positionals.length})\n`);
    printUsage(true);
    process.exit(2);
  }

  return {
    file,
    pattern,
    children: !values['no-children'],
    parents: Boolean(values.parents),
    json: Boolean(values.json),
  };
}

function readInput(file: string | undefined): string {
  if (!file || file === '-') {
    return readFileSync(0, 'utf8');
  }
  return readFileSync(file, 'utf8');
}

function headingText(node: Heading): string {
  let out = '';
  const walk = (n: { value?: unknown; children?: unknown }): void => {
    if (typeof n.value === 'string') {
      out += n.value;
    } else if (Array.isArray(n.children)) {
      for (const c of n.children) walk(c as { value?: unknown; children?: unknown });
    }
  };
  for (const c of node.children) walk(c as { value?: unknown; children?: unknown });
  return out;
}

function compilePattern(raw: string): (text: string) => boolean {
  const m = /^\/(.*)\/([gimsuy]*)$/.exec(raw);
  if (m) {
    let re: RegExp;
    try {
      re = new RegExp(m[1], m[2]);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      process.stderr.write(`mdq: invalid regex: ${msg}\n`);
      process.exit(2);
    }
    return (t) => re.test(t);
  }
  const lower = raw.toLowerCase();
  return (t) => t.toLowerCase().includes(lower);
}

function extractSections(
  tree: Root,
  matches: (t: string) => boolean,
  includeChildren: boolean,
): Section[] {
  const children = tree.children;
  const result: Section[] = [];
  const stack: { heading: Heading; index: number }[] = [];

  for (let i = 0; i < children.length; i++) {
    const node = children[i];
    if (node.type !== 'heading') continue;

    while (stack.length > 0 && stack[stack.length - 1].heading.depth >= node.depth) {
      stack.pop();
    }

    if (matches(headingText(node))) {
      const startDepth = node.depth;
      let end = children.length;
      for (let j = i + 1; j < children.length; j++) {
        const n = children[j];
        if (n.type !== 'heading') continue;
        if (includeChildren) {
          if (n.depth <= startDepth) {
            end = j;
            break;
          }
        } else {
          end = j;
          break;
        }
      }

      result.push({
        heading: node,
        headingIndex: i,
        ancestors: stack.map((s) => s.heading),
        ancestorIndices: stack.map((s) => s.index),
        content: children.slice(i + 1, end),
        contentStart: i + 1,
        contentEnd: end,
      });
    }

    stack.push({ heading: node, index: i });
  }

  return result;
}

function renderMarkdown(tree: Root, sections: Section[], includeParents: boolean): string {
  const indices = new Set<number>();
  for (const s of sections) {
    if (includeParents) for (const i of s.ancestorIndices) indices.add(i);
    indices.add(s.headingIndex);
    for (let i = s.contentStart; i < s.contentEnd; i++) indices.add(i);
  }
  const sorted = [...indices].sort((a, b) => a - b);
  const nodes = sorted.map((i) => tree.children[i]);
  const merged: Root = { type: 'root', children: nodes };
  const processor = unified().use(remarkStringify).use(remarkGfm);
  return processor.stringify(merged).replace(/\s+$/, '') + '\n';
}

function renderJson(sections: Section[], includeParents: boolean): string {
  const out = sections.map((s) => ({
    heading: {
      text: headingText(s.heading),
      depth: s.heading.depth,
      position: s.heading.position,
    },
    ...(includeParents && {
      parents: s.ancestors.map((h) => ({
        text: headingText(h),
        depth: h.depth,
        position: h.position,
      })),
    }),
    content: s.content,
  }));
  return JSON.stringify(out, null, 2) + '\n';
}

function main(): void {
  const opts = parseCliArgs(process.argv.slice(2));
  const matcher = compilePattern(opts.pattern);

  let source: string;
  try {
    source = readInput(opts.file);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    process.stderr.write(`mdq: ${msg}\n`);
    process.exit(1);
  }

  const tree = unified().use(remarkParse).use(remarkGfm).parse(source) as Root;
  const sections = extractSections(tree, matcher, opts.children);

  if (sections.length === 0) {
    process.exit(1);
  }

  const output = opts.json
    ? renderJson(sections, opts.parents)
    : renderMarkdown(tree, sections, opts.parents);
  process.stdout.write(output);
}

main();
