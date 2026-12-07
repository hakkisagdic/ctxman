import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { stripComments } from '../lib/pack/strip-comments.js';
import { packContext } from '../lib/pack/index.js';

const PACK = fileURLToPath(new URL('../bin/cm-pack.js', import.meta.url));
const lines = (...text) => `${text.join('\n')}\n`;

describe('pack --remove-comments and --remove-empty-lines', () => {
  describe('stripComments unit', () => {
    it('K1: removes JS line, block, and trailing comments while preserving blank lines and lineMap', () => {
      const source = lines(
        '// top comment',
        '  // indented comment',
        '/* single-line block */',
        'const a = 1;',
        '',
        '/*',
        '',
        ' * multi-line block',
        ' */',
        'foo(); // trailing note',
        'bar();   /* block note */'
      );
      const result = stripComments(source, 'app.js', { removeComments: true });

      expect(result.text).toBe(lines('const a = 1;', '', 'foo();', 'bar();'));
      expect(result.lineMap).toEqual([4, 5, 10, 11, 12]);
      expect(result.removed).toBeGreaterThan(0);
    });

    it('K2: preserves strings, template literals, and regexes containing quotes or comment tokens', () => {
      const source = lines(
        'const url = "http://x";',
        "const fake = '/* not comment */';",
        'const tpl = `// ${url}`;',
        "const re1 = /foo'bar/; // strip me",
        'const re2 = /["\']/; // strip me too'
      );
      const result = stripComments(source, 'strings.js', { removeComments: true });

      expect(result.text).toBe(
        lines(
          'const url = "http://x";',
          "const fake = '/* not comment */';",
          'const tpl = `// ${url}`;',
          "const re1 = /foo'bar/;",
          'const re2 = /["\']/;'
        )
      );
      expect(result.lineMap).toEqual([1, 2, 3, 4, 5, 6]);
    });

    it('K3: removes Python comments, keeps docstrings and #! shebang first line', () => {
      const source = lines(
        '#!/usr/bin/env python3',
        '# file header comment',
        'def greet(name):',
        '    """Return greeting.',
        '    # keep inside docstring',
        '    """',
        "    alt = '''# also kept'''",
        '    x = 1  # trailing comment',
        '    return x'
      );
      const result = stripComments(source, 'script.py', { removeComments: true });

      expect(result.text).toBe(
        lines(
          '#!/usr/bin/env python3',
          'def greet(name):',
          '    """Return greeting.',
          '    # keep inside docstring',
          '    """',
          "    alt = '''# also kept'''",
          '    x = 1',
          '    return x'
        )
      );
      expect(result.lineMap).toEqual([1, 3, 4, 5, 6, 7, 8, 9, 10]);
    });

    it('K4: removes empty and whitespace-only lines across any file type including .md', () => {
      const md = lines('# Title', '', '   ', '\t', 'Body text', '  ');
      const mdResult = stripComments(md, 'README.md', { removeEmptyLines: true });

      expect(mdResult.text).toBe(lines('# Title', 'Body text'));
      expect(mdResult.lineMap).toEqual([1, 5, 7]);
      expect(mdResult.removed).toBe(4);

      const js = lines('// only comment', '', '   ', 'const x = 1;', '', 'const y = 2;');
      const both = stripComments(js, 'a.js', { removeComments: true, removeEmptyLines: true });
      expect(both.text).toBe(lines('const x = 1;', 'const y = 2;'));
      expect(both.lineMap).toEqual([4, 6, 7]);

      const allGone = stripComments('// c\n\n   \n', 'empty.js', {
        removeComments: true,
        removeEmptyLines: true,
      });
      expect(allGone.text).toBe('');
      expect(allGone.lineMap).toEqual([]);
      expect(allGone.removed).toBeGreaterThan(0);
    });

    it('K7: leaves unsupported extensions (.txt, .rb) unchanged by removeComments', () => {
      const txt = '// not stripped\n\nhello\n';
      const rb = '# ruby comment\n\ndef hi\n  1\nend\n';

      expect(stripComments(txt, 'notes.txt', { removeComments: true })).toEqual({
        text: txt,
        lineMap: null,
        removed: 0,
      });
      expect(stripComments(rb, 'app.rb', { removeComments: true })).toEqual({
        text: rb,
        lineMap: null,
        removed: 0,
      });

      const rbEmptyOnly = stripComments(rb, 'app.rb', {
        removeComments: true,
        removeEmptyLines: true,
      });
      expect(rbEmptyOnly.text).toBe('# ruby comment\ndef hi\n  1\nend\n');
      expect(rbEmptyOnly.lineMap).toEqual([1, 3, 4, 5, 6]);
      expect(rbEmptyOnly.removed).toBe(1);
    });

    it('handles edge cases (disabled flags, no comments, CRLF, inline comments, no trailing newline)', () => {
      const plain = 'const x = 1;\n';
      expect(stripComments(plain, 'a.js', {})).toEqual({
        text: plain,
        lineMap: null,
        removed: 0,
      });
      expect(stripComments(plain, 'a.js', { removeComments: true })).toEqual({
        text: plain,
        lineMap: null,
        removed: 0,
      });

      const crlf = '// bye\r\nconst x = 1; // note\r\n';
      const crlfResult = stripComments(crlf, 'a.js', { removeComments: true });
      expect(crlfResult.text).toBe('const x = 1;\r\n');
      expect(crlfResult.lineMap).toEqual([2, 3]);

      const inline = 'return/*c*/1;\n';
      expect(stripComments(inline, 'a.js', { removeComments: true }).text).toBe('return 1;\n');

      const noTrail = '// a\nconst z = 3;';
      const noTrailResult = stripComments(noTrail, 'a.js', { removeComments: true });
      expect(noTrailResult.text).toBe('const z = 3;');
      expect(noTrailResult.lineMap).toEqual([2]);
      expect(noTrailResult.lineMap.length).toBe(noTrailResult.text.split('\n').length);
    });
  });

  describe('packContext integration', () => {
    let root;

    beforeEach(() => {
      root = fs.mkdtempSync(path.join(os.tmpdir(), 'ctxman-pack-strip-'));
    });

    afterEach(() => {
      fs.rmSync(root, { recursive: true, force: true });
    });

    it('K5 & K6: preserves original line numbers with --remove-comments and composed --compress', async () => {
      const filler = Array.from({ length: 34 }, (_, i) => `// comment line ${i + 1}`);
      const content = lines(
        ...filler,
        'export function helper(a) {',
        '  const doubled = a * 2;',
        '  return doubled;',
        '}',
        '// line 39 comment',
        'export function target(x) {',
        '  const val = helper(x);',
        '  return val + 1;',
        '}'
      );
      fs.writeFileSync(path.join(root, 'mod.js'), content);

      const strippedOnly = await packContext(root, {
        removeComments: true,
        lineNumbers: true,
        style: 'plain',
        tree: false,
      });
      expect(strippedOnly.text).toContain('40 | export function target(x) {');
      expect(strippedOnly.text).not.toContain('comment line 1');

      const both = await packContext(root, {
        removeComments: true,
        removeEmptyLines: true,
        compress: true,
        lineNumbers: true,
        style: 'plain',
        tree: false,
      });
      expect(both.text).toContain('40 | export function target(x) { /* … 2 lines */ }');
      expect(both.text).toContain('35 | export function helper(a) { /* … 2 lines */ }');
    });

    it('keeps default output unchanged, reports stripped summary, and still redacts secrets', async () => {
      const fakeAwsKey = ['AKIA', 'ABCDEFGHIJKLMNOP'].join('');
      fs.writeFileSync(
        path.join(root, 'secret.js'),
        lines('// comment before secret', `export const k = '${fakeAwsKey}';`, '', '// end')
      );

      const baseline = await packContext(root, { style: 'plain', tree: false });
      expect(baseline.stripped).toBeNull();
      expect(baseline.text).toContain('// comment before secret');

      const result = await packContext(root, {
        removeComments: true,
        removeEmptyLines: true,
        style: 'plain',
        tree: false,
      });
      expect(result.text).not.toContain('// comment before secret');
      expect(result.text).not.toContain(fakeAwsKey);
      expect(result.text).toContain('[REDACTED:aws-access-key-id]');
      expect(result.stripped).toEqual({
        files: 1,
        removed: expect.any(Number),
        originalTokens: expect.any(Number),
        strippedTokens: expect.any(Number),
        savedTokens: expect.any(Number),
      });
      expect(result.stripped.removed).toBeGreaterThan(0);
      expect(result.stripped.savedTokens).toBe(
        result.stripped.originalTokens - result.stripped.strippedTokens
      );
    });

    it('handles an all-comment file with lineNumbers enabled without undefined prefixes', async () => {
      fs.writeFileSync(path.join(root, 'only-comments.js'), '// one\n// two\n');
      const result = await packContext(root, {
        removeComments: true,
        lineNumbers: true,
        style: 'plain',
        tree: false,
      });
      expect(result.text).not.toContain('undefined');
      expect(result.text).toBe('=== only-comments.js ===\n\n');
    });
  });

  describe('CLI', () => {
    let root;

    beforeEach(() => {
      root = fs.mkdtempSync(path.join(os.tmpdir(), 'ctxman-pack-strip-cli-'));
    });

    afterEach(() => {
      fs.rmSync(root, { recursive: true, force: true });
    });

    const runPack = (...args) =>
      spawnSync(process.execPath, [PACK, ...args], {
        cwd: root,
        encoding: 'utf-8',
        env: { ...process.env, HOME: root, USERPROFILE: root },
      });

    it('K8: lists --remove-comments and --remove-empty-lines in --help', () => {
      const help = runPack('--help');
      expect(help.status).toBe(0);
      expect(help.stdout).toContain('--remove-comments');
      expect(help.stdout).toContain('--remove-empty-lines');
    });

    it('strips comments and empty lines via CLI and prints stderr summary only when removed', () => {
      fs.writeFileSync(
        path.join(root, 'index.js'),
        lines('// banner', '', 'const a = 1; // inline', 'const b = 2;')
      );
      const res = runPack(
        '--remove-comments',
        '--remove-empty-lines',
        '--line-numbers',
        '--style',
        'plain',
        '--no-tree'
      );

      expect(res.status).toBe(0);
      expect(res.stdout).toBe(
        lines('=== index.js ===', '3 | const a = 1;', '4 | const b = 2;')
      );
      expect(res.stderr).toMatch(
        /Stripped [\d,]+ comment char\(s\)\/line\(s\) in 1 file\(s\): \d+ tokens saved \(\d+%\)/
      );

      fs.writeFileSync(path.join(root, 'index.js'), lines('const a = 1;', 'const b = 2;'));
      const cleanRes = runPack('--remove-comments', '--style', 'plain', '--no-tree');
      expect(cleanRes.status).toBe(0);
      expect(cleanRes.stderr).not.toContain('Stripped');
    });
  });
});
