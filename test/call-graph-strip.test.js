import { describe, it, expect } from 'vitest';
import {
  stripCommentsAndStrings,
  extractCallsFromSource,
  normalizeSymbolName,
} from '../lib/map/call-graph.js';

function newlinePositions(str) {
  const positions = [];
  for (let i = 0; i < str.length; i++) {
    if (str[i] === '\n') positions.push(i);
  }
  return positions;
}

describe('call-graph stripping and call extraction', () => {
  it.each([
    ["const re = /'/g; foo(); bar();", '.js', ['bar', 'foo']],
    ['"""\nCall helper() here\n"""\nreal()\n', '.py', ['real']],
    ['x = a // b; foo()\n', '.py', ['foo']],
    ['@"C:\\dir\\"; foo();', '.cs', ['foo']],
  ])(
    'K1: extracts expected calls for %s (%s)',
    (source, ext, expected) => {
      expect(extractCallsFromSource(source, '', ext)).toEqual(expected);
    }
  );

  it.each([
    [
      '.js',
      "/* multi\nline */\nconst re = /'/g;\nconst s = `a ${foo(1)} b`;\n// tail()\nbar();\n",
    ],
    [
      '.ts',
      "type T = string;\n/* c\n* d */\nconst msg = 'hi()';\nrun<T>(1);\n",
    ],
    [
      '.py',
      '"""\ndocstring\n"""\n# comment\nx = a // b\ncompute("x()\ny")\n',
    ],
    [
      '.go',
      '/* block\ncomment */\nconst raw = `hello\nworld()`\nfmt.Println("hi")\n',
    ],
    [
      '.rs',
      '/* outer /* nested */ outer */\nlet s = r#"\nfake()\n"#;\nreal();\n',
    ],
    [
      '.java',
      '/* block\n */\nString block = """\nline1\nline2\n""";\ninvoke();\n',
    ],
    [
      '.cs',
      '// line\nvar path = @"C:\\dir\\";\n/* multi\nline */\nExecute();\n',
    ],
  ])(
    'K2: preserves length and newline positions for %s',
    (ext, source) => {
      const stripped = stripCommentsAndStrings(source, ext);
      expect(stripped.length).toBe(source.length);
      expect(newlinePositions(stripped)).toEqual(newlinePositions(source));
    }
  );

  it.each([
    ['// foo()', '.js'],
    ['/* foo() */', '.js'],
    ['# foo()', '.py'],
    ['"foo()"', '.js'],
    ['"foo()"', '.py'],
  ])(
    'K3: produces no calls for comment or string %s (%s)',
    (source, ext) => {
      expect(extractCallsFromSource(source, '', ext)).toEqual([]);
    }
  );

  it('K4: keeps calls inside JS template literal expressions while stripping comments', () => {
    expect(extractCallsFromSource('const s = `a ${foo(1)} b`; // c()', '', '.js')).toEqual([
      'foo',
    ]);
    expect(extractCallsFromSource('const s = `${foo()}`;', '', '.js')).toEqual(['foo']);
  });

  it('K5: routes .rb, .sh, and empty extension through the fallback scanner', () => {
    const rbSrc = 'x = 1 # c()\nfoo()';
    expect(extractCallsFromSource(rbSrc, '', '.rb')).toEqual(['foo']);
    const rbStripped = stripCommentsAndStrings(rbSrc, '.rb');
    expect(rbStripped.length).toBe(rbSrc.length);
    expect(newlinePositions(rbStripped)).toEqual(newlinePositions(rbSrc));

    const shSrc = '# skip()\nrun_task()\n';
    expect(extractCallsFromSource(shSrc, '', '.sh')).toEqual(['run_task']);
    const shStripped = stripCommentsAndStrings(shSrc, '.sh');
    expect(shStripped.length).toBe(shSrc.length);
    expect(newlinePositions(shStripped)).toEqual(newlinePositions(shSrc));

    expect(extractCallsFromSource('// skip()\nrun()', '', '')).toEqual(['run']);
  });

  it('K6: normalizes symbol names and handles empty/nullish inputs', () => {
    expect(normalizeSymbolName('get user')).toBe('user');
    expect(normalizeSymbolName('set user')).toBe('user');
    expect(normalizeSymbolName('')).toBe('');
    expect(normalizeSymbolName(null)).toBe('');
    expect(normalizeSymbolName(undefined)).toBe('');
  });

  it('masks declaration header while preserving default-parameter calls and sorted unique filtering', () => {
    expect(
      extractCallsFromSource('function foo(a = bar()) { return baz(); }', 'foo', '.js')
    ).toEqual(['bar', 'baz']);
    expect(extractCallsFromSource('if (ok) { zebra(); alpha(); zebra(); }', '', '.js')).toEqual([
      'alpha',
      'zebra',
    ]);
  });
});
