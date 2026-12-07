/**
 * Comment and empty-line stripping for `pack --remove-comments` and `--remove-empty-lines`
 *
 * Uses the code lexer (`code-lexer.js`) so strings, template literals, and regular
 * expressions are never touched. Produces a 1-based `lineMap` matching `compress.js`
 * so `--line-numbers` can still print original line numbers (and compose with `--compress`).
 */

import { lexCode, familyOf, COMMENT } from './code-lexer.js';

const WORD_CHAR = /[\w$]/;

/** Split `src` into per-line index ranges `[start, rawEnd]`, excluding trailing empty line after `\n` */
function lineRangesOf(src, hasTrailingNewline) {
  const ranges = [];
  const limit = hasTrailingNewline ? src.length - 1 : src.length;
  let start = 0;
  for (let i = src.indexOf('\n'); i !== -1 && i <= limit; i = src.indexOf('\n', i + 1)) {
    ranges.push([start, i]);
    start = i + 1;
  }
  if (!hasTrailingNewline || start < limit) {
    ranges.push([start, src.length]);
  }
  return ranges;
}

/** Process one source line, stripping COMMENT characters and keeping word boundaries intact */
function stripLineComments(content, kinds, start, end, rawEnd) {
  let commentChars = 0;
  let built = '';
  let lastWasComment = false;

  for (let i = start; i < end; i++) {
    if (kinds[i] === COMMENT) {
      commentChars++;
      lastWasComment = true;
      continue;
    }
    const ch = content[i];
    if (
      lastWasComment &&
      built.length > 0 &&
      WORD_CHAR.test(built[built.length - 1]) &&
      WORD_CHAR.test(ch)
    ) {
      built += ' ';
    }
    built += ch;
    lastWasComment = false;
  }

  if (commentChars > 0) {
    if (built.trim() === '') {
      return { dropped: true, text: '', removedCount: commentChars + 1 };
    }
    let tail = end - 1;
    while (tail >= start && (content[tail] === ' ' || content[tail] === '\t')) tail--;
    const endedWithComment = tail >= start && kinds[tail] === COMMENT;
    const text = endedWithComment ? built.replace(/[ \t]+$/, '') : built;
    return { dropped: false, text, removedCount: commentChars };
  }

  // Empty line strictly inside a multi-line block comment (`/* ... */`)
  if (
    start === end &&
    start > 0 &&
    kinds[start - 1] === COMMENT &&
    rawEnd < content.length &&
    kinds[rawEnd] === COMMENT
  ) {
    return { dropped: true, text: '', removedCount: 1 };
  }

  return { dropped: false, text: content.slice(start, end), removedCount: 0 };
}

/**
 * Strip comments and/or empty lines from file content
 * @param {string} content - File content
 * @param {string} filePath - Path (its extension picks the language family)
 * @param {object} [options]
 * @param {boolean} [options.removeComments=false]
 * @param {boolean} [options.removeEmptyLines=false]
 * @returns {{text: string, lineMap: number[]|null, removed: number}}
 */
export function stripComments(
  content,
  filePath,
  { removeComments = false, removeEmptyLines = false } = {}
) {
  const unchanged = { text: content, lineMap: null, removed: 0 };
  if ((!removeComments && !removeEmptyLines) || content === '') return unchanged;

  const family = removeComments ? familyOf(filePath) : null;
  const canStripComments = Boolean(removeComments && family && family !== 'ruby');
  if (!canStripComments && !removeEmptyLines) return unchanged;

  const kinds = canStripComments ? lexCode(content, family).kinds : null;
  const hasShebang = canStripComments && content.startsWith('#!');
  const hasTrailingNewline = content.endsWith('\n');
  const ranges = lineRangesOf(content, hasTrailingNewline);

  const keptLines = [];
  const lineMap = [];
  let removed = 0;

  for (let lineIdx = 0; lineIdx < ranges.length; lineIdx++) {
    const [start, rawEnd] = ranges[lineIdx];
    const hasCR = rawEnd > start && content[rawEnd - 1] === '\r';
    const end = hasCR ? rawEnd - 1 : rawEnd;

    let lineText;
    if (!canStripComments || (lineIdx === 0 && hasShebang)) {
      lineText = content.slice(start, end);
    } else {
      const stripped = stripLineComments(content, kinds, start, end, rawEnd);
      removed += stripped.removedCount;
      if (stripped.dropped) continue;
      lineText = stripped.text;
    }

    if (removeEmptyLines && lineText.trim() === '') {
      removed += 1;
      continue;
    }

    keptLines.push(hasCR ? `${lineText}\r` : lineText);
    lineMap.push(lineIdx + 1);
  }

  if (removed === 0) return unchanged;
  if (keptLines.length === 0) return { text: '', lineMap: [], removed };

  const text = hasTrailingNewline ? `${keptLines.join('\n')}\n` : keptLines.join('\n');
  if (hasTrailingNewline) lineMap.push(ranges.length + 1);

  return { text, lineMap, removed };
}

export default { stripComments };
