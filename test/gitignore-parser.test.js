import { describe, test, it, expect, vi, beforeEach } from 'vitest';
import GitIgnoreParser from '../lib/parsers/gitignore-parser.js';
import fs from 'fs';

vi.mock('fs');

describe('GitIgnoreParser Coverage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Pattern Loading', () => {
    test('loads gitignore patterns when file exists', () => {
      fs.existsSync.mockReturnValue(true);
      fs.statSync.mockReturnValue({ isDirectory: () => false });
      fs.readFileSync.mockReturnValue('node_modules\n*.log');

      const parser = new GitIgnoreParser('/.gitignore', null, null);

      expect(parser.patterns.length).toBe(2);
    });

    test('loads contextignore patterns', () => {
      fs.existsSync.mockImplementation((path) => path && path.includes('.contextignore'));
      fs.statSync.mockReturnValue({ isDirectory: () => false });
      fs.readFileSync.mockReturnValue('test/\n*.test.js');
      vi.spyOn(console, 'log').mockImplementation(() => {});

      const parser = new GitIgnoreParser(null, '/.contextignore', null);

      expect(parser.contextPatterns.length).toBe(2);
      expect(parser.hasIncludeFile).toBe(false);
    });

    test('prioritizes contexti nclude over contextignore', () => {
      fs.existsSync.mockReturnValue(true);
      fs.statSync.mockReturnValue({ isDirectory: () => false });
      fs.readFileSync.mockReturnValue('src/\nlib/');
      vi.spyOn(console, 'log').mockImplementation(() => {});

      const parser = new GitIgnoreParser(null, '/.contextignore', '/.contextinclude');

      expect(parser.hasIncludeFile).toBe(true);
      expect(parser.contextPatterns.length).toBe(2);
    });

    test('handles directory as pattern file', () => {
      fs.existsSync.mockReturnValue(true);
      fs.readFileSync.mockImplementation(() => {
        throw Object.assign(new Error('EISDIR: illegal operation on a directory'), {
          code: 'EISDIR',
        });
      });
      vi.spyOn(console, 'warn').mockImplementation(() => {});

      const parser = new GitIgnoreParser('/.gitignore', null, null);

      expect(parser.patterns).toEqual([]);
      expect(console.warn).toHaveBeenCalled();
    });

    test('handles missing pattern file', () => {
      fs.existsSync.mockReturnValue(false);

      const parser = new GitIgnoreParser('/.gitignore', null, null);

      expect(parser.patterns).toEqual([]);
    });

    test('parses pattern file and filters comments', () => {
      fs.existsSync.mockReturnValue(true);
      fs.statSync.mockReturnValue({ isDirectory: () => false });
      fs.readFileSync.mockReturnValue('# Comment\nnode_modules\n\n*.log\n# Another comment');

      const parser = new GitIgnoreParser('/.gitignore', null, null);

      expect(parser.patterns.length).toBe(2);
    });
  });

  describe('Regex Conversion', () => {
    let parser;

    beforeEach(() => {
      fs.existsSync.mockReturnValue(false);
      parser = new GitIgnoreParser(null, null, null);
    });

    test('converts simple pattern', () => {
      const result = parser.convertToRegex('test.js');
      expect(result.regex.test('test.js')).toBe(true);
      expect(result.regex.test('src/test.js')).toBe(true);
      expect(result.isNegation).toBe(false);
    });

    test('converts wildcard pattern', () => {
      const result = parser.convertToRegex('*.log');
      expect(result.regex.test('app.log')).toBe(true);
      expect(result.regex.test('src/app.log')).toBe(true);
      expect(result.regex.test('app.txt')).toBe(false);
    });

    test('converts double-star pattern', () => {
      const result = parser.convertToRegex('**/node_modules');
      // ** at start means can match at any level, including root
      expect(result.regex.test('src/node_modules')).toBe(true);
      expect(result.regex.test('src/lib/node_modules')).toBe(true);
    });

    test('double-star crosses directory levels', () => {
      const trailing = parser.convertToRegex('src/**');
      expect(trailing.regex.test('src/lib/deep/util.js')).toBe(true);
      expect(trailing.regex.test('docs/a.md')).toBe(false);

      const leading = parser.convertToRegex('**/*.test.js');
      expect(leading.regex.test('a.test.js')).toBe(true);
      expect(leading.regex.test('x/y/a.test.js')).toBe(true);
      expect(leading.regex.test('x/a.js')).toBe(false);

      const middle = parser.convertToRegex('a/**/b');
      expect(middle.regex.test('a/b')).toBe(true);
      expect(middle.regex.test('a/x/y/b')).toBe(true);
      expect(middle.regex.test('a/xb')).toBe(false);
    });

    test('converts directory pattern', () => {
      const result = parser.convertToRegex('build/');
      expect(result.isDirectory).toBe(true);
      expect(result.regex.test('build')).toBe(true);
      expect(result.regex.test('build/output')).toBe(true);
    });

    test('converts negation pattern', () => {
      const result = parser.convertToRegex('!important.js');
      expect(result.isNegation).toBe(true);
      expect(result.regex.test('important.js')).toBe(true);
    });

    test('converts root-anchored pattern', () => {
      const result = parser.convertToRegex('/src');
      expect(result.regex.test('src')).toBe(true);
      expect(result.regex.test('lib/src')).toBe(false);
    });

    test('escapes regex special characters', () => {
      const result = parser.convertToRegex('test.spec.js');
      expect(result.regex.test('test.spec.js')).toBe(true);
      expect(result.regex.test('testXspecXjs')).toBe(false);
    });

    test('handles question mark wildcard', () => {
      const result = parser.convertToRegex('test?.js');
      expect(result.regex.test('test1.js')).toBe(true);
      expect(result.regex.test('testa.js')).toBe(true);
      expect(result.regex.test('test12.js')).toBe(false);
    });
  });

  describe('Pattern Testing', () => {
    let parser;

    beforeEach(() => {
      fs.existsSync.mockReturnValue(true);
      fs.statSync.mockReturnValue({ isDirectory: () => false });
      fs.readFileSync.mockReturnValue('node_modules\n*.log\n!important.log');
      parser = new GitIgnoreParser('/.gitignore', null, null);
    });

    test('testPatterns identifies ignored paths', () => {
      const result = parser.testPatterns(parser.patterns, 'app.log', 'test');
      expect(result).toBe(true);
      expect(parser._lastIgnoreReason).toBe('test');
    });

    test('testPatterns handles negation', () => {
      // First match: *.log -> ignored
      // Second match: !important.log -> not ignored
      const result = parser.testPatterns(parser.patterns, 'important.log', 'test');
      expect(result).toBe(false); // Last pattern wins
    });

    test('testPatternsWithNegation includes by default', () => {
      const patterns = [parser.convertToRegex('*.js')];
      const result = parser.testPatternsWithNegation(patterns, 'test.js');
      expect(result).toBe(true);
    });

    test('testPatternsWithNegation handles negation pattern', () => {
      const patterns = [parser.convertToRegex('*.js'), parser.convertToRegex('!test.js')];
      const result = parser.testPatternsWithNegation(patterns, 'test.js');
      expect(result).toBe(false);
    });

    test('testPatternsWithNegation stops on negation', () => {
      const patterns = [parser.convertToRegex('!exclude.js'), parser.convertToRegex('*.js')];
      const result = parser.testPatternsWithNegation(patterns, 'exclude.js');
      expect(result).toBe(false);
    });
  });

  describe('isIgnored with Include Mode', () => {
    test('include mode: keeps gitignore exclusions', () => {
      fs.existsSync.mockReturnValue(true);
      fs.statSync.mockReturnValue({ isDirectory: () => false });
      fs.readFileSync.mockImplementation((path) => {
        if (path.includes('.gitignore')) return 'node_modules';
        if (path.includes('.contextinclude')) return 'src/';
        return '';
      });
      vi.spyOn(console, 'log').mockImplementation(() => {});

      const parser = new GitIgnoreParser('/.gitignore', null, '/.contextinclude');

      const result = parser.isIgnored('/proj/node_modules', 'node_modules');
      expect(result).toBe(true);
    });

    test('include mode: blocks directories not in include paths', () => {
      fs.existsSync.mockReturnValue(true);
      fs.statSync.mockReturnValue({ isDirectory: () => true });
      fs.readFileSync.mockReturnValue('src/');
      vi.spyOn(console, 'log').mockImplementation(() => {});

      const parser = new GitIgnoreParser(null, null, '/.contextinclude');

      const result = parser.isIgnored('/proj/test', 'test');
      expect(result).toBe(true);
    });

    test('include mode: excludes non-matching files', () => {
      fs.existsSync.mockReturnValue(true);
      fs.statSync.mockReturnValue({ isDirectory: () => false });
      fs.readFileSync.mockReturnValue('*.js');
      vi.spyOn(console, 'log').mockImplementation(() => {});

      const parser = new GitIgnoreParser(null, null, '/.contextinclude');

      // *.js pattern does NOT include .txt files
      const result = parser.isIgnored('/proj/app.txt', 'app.txt');
      expect(result).toBe(true); // not in the include list
    });

    test('include mode: sets correct ignore reason', () => {
      fs.existsSync.mockReturnValue(true);
      fs.statSync.mockReturnValue({ isDirectory: () => false });
      fs.readFileSync.mockReturnValue('src/');
      vi.spyOn(console, 'log').mockImplementation(() => {});

      const parser = new GitIgnoreParser(null, null, '/.contextinclude');

      parser.isIgnored('/proj/test.js', 'test.js');
      expect(parser._lastIgnoreReason).toBe('context-include');
    });
  });

  describe('isIgnored with Exclude Mode', () => {
    test('exclude mode: applies context patterns after gitignore', () => {
      fs.existsSync.mockReturnValue(true);
      fs.statSync.mockReturnValue({ isDirectory: () => false });
      fs.readFileSync.mockImplementation((path) => {
        if (path.includes('.contextignore')) return '*.test.js';
        return '';
      });
      vi.spyOn(console, 'log').mockImplementation(() => {});

      const parser = new GitIgnoreParser(null, '/.contextignore', null);

      const result = parser.isIgnored('/proj/app.test.js', 'app.test.js');
      expect(result).toBe(true);
      expect(parser._lastIgnoreReason).toBe('context');
    });
  });

  describe('Without pattern files', () => {
    test('does not pass a missing path to fs.existsSync', () => {
      // Node 24 warns (DEP0187) when existsSync gets null, which lands on stderr
      const parser = new GitIgnoreParser(null, null, null);
      expect(fs.existsSync).not.toHaveBeenCalled();
      expect(parser.patterns).toEqual([]);
    });
  });

  describe('pattern semantics', () => {
    let parser;

    beforeEach(() => {
      parser = new GitIgnoreParser(null, null, null);
    });

    it('anchors middle-slash patterns to the root (docs/build)', () => {
      const { regex } = parser.convertToRegex('docs/build');

      expect(regex.test('docs/build')).toBe(true);
      expect(regex.test('docs/build/x')).toBe(true);
      expect(regex.test('a/docs/build')).toBe(false);
      expect(regex.test('docs/builder')).toBe(false);
    });

    it('anchors middle-slash directory patterns to the root (foo/bar/)', () => {
      const result = parser.convertToRegex('foo/bar/');

      expect(result.isDirectory).toBe(true);
      expect(result.regex.test('foo/bar')).toBe(true);
      expect(result.regex.test('foo/bar/y')).toBe(true);
      expect(result.regex.test('x/foo/bar/y')).toBe(false);
      expect(result.regex.test('x/foo/bar')).toBe(false);
    });

    it('anchors negated patterns with leading or middle slashes to the root', () => {
      const leading = parser.convertToRegex('!/dist');
      const middle = parser.convertToRegex('!docs/build');

      expect(leading.isNegation).toBe(true);
      expect(leading.regex.test('dist')).toBe(true);
      expect(leading.regex.test('dist/app.js')).toBe(true);
      expect(leading.regex.test('pkg/dist')).toBe(false);

      expect(middle.isNegation).toBe(true);
      expect(middle.regex.test('docs/build')).toBe(true);
      expect(middle.regex.test('a/docs/build')).toBe(false);
    });

    it('supports character classes like *.py[co]', () => {
      const { regex } = parser.convertToRegex('*.py[co]');

      expect(regex.test('x.pyc')).toBe(true);
      expect(regex.test('x.pyo')).toBe(true);
      expect(regex.test('src/x.pyc')).toBe(true);
      expect(regex.test('x.pyd')).toBe(false);
      expect(regex.test('x.pyco')).toBe(false);
    });

    it('supports character ranges inside brackets', () => {
      const alpha = parser.convertToRegex('file[a-c].txt');
      const digit = parser.convertToRegex('log-[0-9].txt');

      expect(alpha.regex.test('filea.txt')).toBe(true);
      expect(alpha.regex.test('fileb.txt')).toBe(true);
      expect(alpha.regex.test('filec.txt')).toBe(true);
      expect(alpha.regex.test('filed.txt')).toBe(false);

      expect(digit.regex.test('log-5.txt')).toBe(true);
      expect(digit.regex.test('log-a.txt')).toBe(false);
    });

    it('supports negated character classes with [!...] and [^...]', () => {
      const bang = parser.convertToRegex('file[!a].txt');
      const caret = parser.convertToRegex('file[^a].txt');

      expect(bang.regex.test('fileb.txt')).toBe(true);
      expect(bang.regex.test('filea.txt')).toBe(false);
      expect(bang.regex.test('file/.txt')).toBe(false);

      expect(caret.regex.test('fileb.txt')).toBe(true);
      expect(caret.regex.test('filea.txt')).toBe(false);
      expect(caret.regex.test('file/.txt')).toBe(false);
    });

    it('treats unclosed or invalid character classes as literal characters', () => {
      const unclosed = parser.convertToRegex('a[');
      const empty = parser.convertToRegex('a[]');
      const badRange = parser.convertToRegex('[z-a]');

      expect(unclosed.regex.test('a[')).toBe(true);
      expect(unclosed.regex.test('a')).toBe(false);
      expect(unclosed.regex.test('ab')).toBe(false);
      expect(unclosed.regex.test('a[b')).toBe(false);

      expect(empty.regex.test('a[]')).toBe(true);
      expect(empty.regex.test('a')).toBe(false);

      expect(badRange.regex.test('[z-a]')).toBe(true);
      expect(badRange.regex.test('b')).toBe(false);
    });

    it('treats escaped leading \\# as a literal #', () => {
      const result = parser.convertToRegex('\\#a');

      expect(result.isNegation).toBe(false);
      expect(result.regex.test('#a')).toBe(true);
      expect(result.regex.test('dir/#a')).toBe(true);
      expect(result.regex.test('\\#a')).toBe(false);
      expect(result.regex.test('a')).toBe(false);
    });

    it('treats escaped leading \\! as a literal ! and not a negation', () => {
      const result = parser.convertToRegex('\\!a');

      expect(result.isNegation).toBe(false);
      expect(result.regex.test('!a')).toBe(true);
      expect(result.regex.test('dir/!a')).toBe(true);
      expect(result.regex.test('\\!a')).toBe(false);
      expect(result.regex.test('a')).toBe(false);
    });

    it('preserves escaped trailing spaces (\\ )', () => {
      const result = parser.convertToRegex('foo\\ ');

      expect(result.regex.test('foo ')).toBe(true);
      expect(result.regex.test('dir/foo ')).toBe(true);
      expect(result.regex.test('foo')).toBe(false);
      expect(result.regex.test('foo  ')).toBe(false);
    });

    it('parsePatternFile keeps \\# / \\! / escaped trailing spaces and drops comments', () => {
      fs.readFileSync.mockReturnValue('# comment\n\\#hash\n\\!bang\nfoo\\   \nbar   \n');

      const compiled = parser.parsePatternFile('/.gitignore');

      expect(compiled).toHaveLength(4);
      expect(compiled[0].regex.test('#hash')).toBe(true);
      expect(compiled[1].isNegation).toBe(false);
      expect(compiled[1].regex.test('!bang')).toBe(true);
      expect(compiled[2].original).toBe('foo\\ ');
      expect(compiled[2].regex.test('foo ')).toBe(true);
      expect(compiled[2].regex.test('foo')).toBe(false);
      expect(compiled[3].original).toBe('bar');
      expect(compiled[3].regex.test('bar')).toBe(true);
      expect(compiled[3].regex.test('bar ')).toBe(false);
    });

    it('keeps floating glob behavior for *.log', () => {
      const { regex } = parser.convertToRegex('*.log');

      expect(regex.test('app.log')).toBe(true);
      expect(regex.test('a/b/c.log')).toBe(true);
      expect(regex.test('a/b/c.txt')).toBe(false);
    });

    it('keeps root anchoring for leading-slash /dist', () => {
      const { regex } = parser.convertToRegex('/dist');

      expect(regex.test('dist')).toBe(true);
      expect(regex.test('dist/bundle.js')).toBe(true);
      expect(regex.test('a/dist')).toBe(false);
    });

    it('keeps floating directory behavior for dist/', () => {
      const result = parser.convertToRegex('dist/');

      expect(result.isDirectory).toBe(true);
      expect(result.regex.test('dist')).toBe(true);
      expect(result.regex.test('dist/a.js')).toBe(true);
      expect(result.regex.test('pkg/dist')).toBe(true);
      expect(result.regex.test('pkg/dist/a.js')).toBe(true);
    });

    it('keeps leading **/ patterns floating', () => {
      const single = parser.convertToRegex('**/x');
      const nested = parser.convertToRegex('**/a/b');

      expect(single.regex.test('x')).toBe(true);
      expect(single.regex.test('a/b/x')).toBe(true);
      expect(single.regex.test('ax')).toBe(false);

      expect(nested.regex.test('a/b')).toBe(true);
      expect(nested.regex.test('z/a/b')).toBe(true);
      expect(nested.regex.test('a/xb')).toBe(false);
    });

    it('keeps middle and trailing ** patterns anchored properly', () => {
      const middle = parser.convertToRegex('a/**/b');
      const trailing = parser.convertToRegex('a/**');

      expect(middle.regex.test('a/b')).toBe(true);
      expect(middle.regex.test('a/q/b')).toBe(true);
      expect(middle.regex.test('a/x/y/b')).toBe(true);
      expect(middle.regex.test('a/xb')).toBe(false);
      expect(middle.regex.test('z/a/b')).toBe(false);

      expect(trailing.regex.test('a/x')).toBe(true);
      expect(trailing.regex.test('a/b/c')).toBe(true);
      expect(trailing.regex.test('z/a/x')).toBe(false);
    });

    it('keeps negation flag on !keep.txt', () => {
      const result = parser.convertToRegex('!keep.txt');

      expect(result.isNegation).toBe(true);
      expect(result.regex.test('keep.txt')).toBe(true);
      expect(result.regex.test('sub/keep.txt')).toBe(true);
    });

    it('keeps ? wildcard and return object shape intact', () => {
      const result = parser.convertToRegex('test?.js');

      expect(Object.keys(result).sort()).toEqual([
        'isDirectory',
        'isNegation',
        'original',
        'regex',
      ]);
      expect(result.original).toBe('test?.js');
      expect(result.isNegation).toBe(false);
      expect(result.isDirectory).toBe(false);
      expect(result.regex.test('test1.js')).toBe(true);
      expect(result.regex.test('test12.js')).toBe(false);
      expect(result.regex.test('test/.js')).toBe(false);
    });
  });
});
