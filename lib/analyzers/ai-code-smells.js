/**
 * Faz 20 (F20-2): AI-Generated Code Quality & Anti-Pattern Detector (`detectAiCodeSmells`).
 * Detects empty/comment-only catch blocks, placeholder TODO/FIXME or unimplemented throws,
 * and fake constant returns annotated with mock/stub/fake/placeholder comments.
 */

const SUPPORTED_EXTENSIONS_RE = /\.(?:js|mjs|cjs|ts|tsx|jsx)$/i;
const TEST_FILE_RE = /(?:^|\/)__tests__\/|\.(?:test|spec)\.[^/]+$/i;

// Two-step placeholder search (first TODO/FIXME, then a trigger word after it) instead of one
// lazy `TODO[\s\S]*?trigger` pattern: the lazy form rescans to the end of the comment from every
// TODO and turns quadratic on large comment-heavy files. The result is the same match.
const PLACEHOLDER_MARKER_RE = /\b(?:TODO|FIXME)\b/i;
const PLACEHOLDER_TRIGGER_RE = /\b(?:implement|stub|later|not\s+implemented)\b/gi;
const THROW_NOT_IMPLEMENTED_RE =
  /\bthrow\s+(?:new\s+)?\w*Error\s*\(\s*(['"`])[^'"`\n]*\bnot\s+implemented\b[^'"`\n]*\1\s*\)/gi;

const FAKE_RETURN_CODE_RE = /\breturn\s+(?:true|false|null|0|\[\s*\])(?=\s*(?:;|}|$))/;
const FAKE_RETURN_COMMENT_RE =
  /\b(?:mock(?:ed|ing|s)?|stub(?:bed|bing|s)?|fake(?:d|s)?|placeholder(?:s)?)\b/i;

const REGEX_PREV_CHARS = new Set([
  '(',
  ',',
  '=',
  ':',
  '[',
  '!',
  '&',
  '|',
  '?',
  '{',
  '}',
  ';',
  '~',
  '^',
  '+',
  '-',
  '*',
  '%',
]);
const REGEX_PREV_KEYWORD_RE =
  /\b(?:return|throw|case|in|of|typeof|void|delete|yield|await|new|else)$/;

function isEligibleFile(filePath) {
  const normalized = String(filePath).replace(/\\/g, '/');
  return SUPPORTED_EXTENSIONS_RE.test(normalized) && !TEST_FILE_RE.test(normalized);
}

// Returns index -> 1-based line number using precomputed line starts (binary search), so many
// findings in one large file stay linear instead of recounting newlines from the start each time.
function makeLineLocator(content) {
  const lineStarts = [0];
  for (let i = 0; i < content.length; i += 1) {
    if (content.charCodeAt(i) === 10) lineStarts.push(i + 1);
  }
  return (index) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= index) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

// Index of the first TODO/FIXME that is followed (anywhere later in `text`) by a trigger word, or -1.
function findPlaceholderIndex(text) {
  const marker = PLACEHOLDER_MARKER_RE.exec(text);
  if (!marker) return -1;
  PLACEHOLDER_TRIGGER_RE.lastIndex = marker.index + marker[0].length;
  return PLACEHOLDER_TRIGGER_RE.test(text) ? marker.index : -1;
}

function findPrevNonSpaceIndex(chars, startIndex) {
  for (let i = startIndex; i >= 0; i -= 1) {
    const ch = chars[i];
    if (ch !== ' ' && ch !== '\t' && ch !== '\n' && ch !== '\r') {
      return i;
    }
  }
  return -1;
}

function canStartRegex(codeChars, slashIndex) {
  const prevIdx = findPrevNonSpaceIndex(codeChars, slashIndex - 1);
  if (prevIdx === -1) return true;
  const prevChar = codeChars[prevIdx];
  if (REGEX_PREV_CHARS.has(prevChar)) return true;
  if (/[A-Za-z0-9_$]/.test(prevChar)) {
    const windowStart = Math.max(0, prevIdx - 12);
    const slice = codeChars.slice(windowStart, prevIdx + 1).join('');
    return REGEX_PREV_KEYWORD_RE.test(slice);
  }
  return false;
}

function findClosingRegexSlash(content, startIndex) {
  let inCharClass = false;
  for (let i = startIndex + 1; i < content.length; i += 1) {
    const ch = content[i];
    if (ch === '\n' || ch === '\r') return -1;
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === '[' && !inCharClass) {
      inCharClass = true;
      continue;
    }
    if (ch === ']' && inCharClass) {
      inCharClass = false;
      continue;
    }
    if (ch === '/' && !inCharClass) {
      return i;
    }
  }
  return -1;
}

function scanSource(content) {
  const n = content.length;
  const noComments = content.split('');
  const noCommentsOrStrings = content.split('');
  const comments = [];

  let line = 1;
  let i = 0;

  while (i < n) {
    const ch = content[i];
    const next = content[i + 1];

    if (ch === '\n') {
      line += 1;
      i += 1;
      continue;
    }

    if (ch === '/' && next === '/') {
      const start = i;
      const startLine = line;
      i += 2;
      while (i < n && content[i] !== '\n') {
        noComments[i] = ' ';
        noCommentsOrStrings[i] = ' ';
        i += 1;
      }
      noComments[start] = ' ';
      noComments[start + 1] = ' ';
      noCommentsOrStrings[start] = ' ';
      noCommentsOrStrings[start + 1] = ' ';
      comments.push({
        kind: 'line',
        text: content.slice(start, i),
        start,
        end: i,
        startLine,
      });
      continue;
    }

    if (ch === '/' && next === '*') {
      const start = i;
      const startLine = line;
      noComments[i] = ' ';
      noComments[i + 1] = ' ';
      noCommentsOrStrings[i] = ' ';
      noCommentsOrStrings[i + 1] = ' ';
      i += 2;
      while (i < n) {
        if (content[i] === '*' && content[i + 1] === '/') {
          noComments[i] = ' ';
          noComments[i + 1] = ' ';
          noCommentsOrStrings[i] = ' ';
          noCommentsOrStrings[i + 1] = ' ';
          i += 2;
          break;
        }
        if (content[i] === '\n') {
          line += 1;
        } else {
          noComments[i] = ' ';
          noCommentsOrStrings[i] = ' ';
        }
        i += 1;
      }
      comments.push({
        kind: 'block',
        text: content.slice(start, i),
        start,
        end: i,
        startLine,
      });
      continue;
    }

    if (ch === "'" || ch === '"') {
      const quote = ch;
      i += 1;
      while (i < n) {
        const cur = content[i];
        if (cur === '\n') {
          // Stop on unescaped newline so apostrophes in JSX text do not swallow later lines.
          break;
        }
        if (cur === '\\') {
          noCommentsOrStrings[i] = ' ';
          if (i + 1 < n) {
            if (content[i + 1] === '\n') {
              line += 1;
            } else {
              noCommentsOrStrings[i + 1] = ' ';
            }
          }
          i += 2;
          continue;
        }
        if (cur === quote) {
          i += 1;
          break;
        }
        noCommentsOrStrings[i] = ' ';
        i += 1;
      }
      continue;
    }

    if (ch === '`') {
      i += 1;
      while (i < n) {
        const cur = content[i];
        if (cur === '\\') {
          noCommentsOrStrings[i] = ' ';
          if (i + 1 < n) {
            if (content[i + 1] === '\n') {
              line += 1;
            } else {
              noCommentsOrStrings[i + 1] = ' ';
            }
          }
          i += 2;
          continue;
        }
        if (cur === '`') {
          i += 1;
          break;
        }
        if (cur === '\n') {
          line += 1;
        } else {
          noCommentsOrStrings[i] = ' ';
        }
        i += 1;
      }
      continue;
    }

    if (ch === '/' && canStartRegex(noCommentsOrStrings, i)) {
      const closingIdx = findClosingRegexSlash(content, i);
      if (closingIdx !== -1) {
        for (let j = i + 1; j < closingIdx; j += 1) {
          noCommentsOrStrings[j] = ' ';
        }
        i = closingIdx + 1;
        continue;
      }
    }

    i += 1;
  }

  return {
    comments,
    codeWithoutComments: noComments.join(''),
    codeWithoutCommentsOrStrings: noCommentsOrStrings.join(''),
  };
}

function skipSpaces(text, pos) {
  let i = pos;
  while (i < text.length && /\s/.test(text[i])) {
    i += 1;
  }
  return i;
}

function detectEmptyCatches(filePath, lineAt, codeWithoutCommentsOrStrings, out) {
  const catchRe = /\bcatch\b/g;
  let match;

  while ((match = catchRe.exec(codeWithoutCommentsOrStrings)) !== null) {
    let prev = match.index - 1;
    while (prev >= 0 && /\s/.test(codeWithoutCommentsOrStrings[prev])) {
      prev -= 1;
    }
    if (prev >= 0 && codeWithoutCommentsOrStrings[prev] === '.') {
      continue;
    }

    let pos = skipSpaces(codeWithoutCommentsOrStrings, match.index + 5);
    if (codeWithoutCommentsOrStrings[pos] === '(') {
      let depth = 1;
      pos += 1;
      while (pos < codeWithoutCommentsOrStrings.length && depth > 0) {
        if (codeWithoutCommentsOrStrings[pos] === '(') depth += 1;
        else if (codeWithoutCommentsOrStrings[pos] === ')') depth -= 1;
        pos += 1;
      }
      if (depth !== 0) continue;
      pos = skipSpaces(codeWithoutCommentsOrStrings, pos);
    }

    if (codeWithoutCommentsOrStrings[pos] !== '{') continue;
    pos = skipSpaces(codeWithoutCommentsOrStrings, pos + 1);
    if (codeWithoutCommentsOrStrings[pos] === '}') {
      const line = lineAt(match.index);
      out.push({
        type: 'empty-catch',
        path: filePath,
        line,
        severity: 'high',
        reason: `Empty or comment-only catch block in "${filePath}" at line ${line}.`,
        remediation: 'Handle, log, or rethrow the caught error instead of swallowing it.',
      });
    }
  }
}

function makePlaceholderFinding(filePath, line) {
  return {
    type: 'placeholder-todo',
    path: filePath,
    line,
    severity: 'medium',
    reason: `Placeholder comment in "${filePath}" at line ${line} indicates unfinished code.`,
    remediation: 'Replace the placeholder with an implementation or remove it from source.',
  };
}

function detectPlaceholderTodos(
  filePath,
  lineAt,
  comments,
  codeWithoutComments,
  codeWithoutCommentsOrStrings,
  out
) {
  for (const comment of comments) {
    if (comment.kind === 'line') {
      if (findPlaceholderIndex(comment.text) !== -1) {
        out.push(makePlaceholderFinding(filePath, comment.startLine));
      }
      continue;
    }

    const lines = comment.text.split('\n');
    let matchedLine = false;
    for (let offset = 0; offset < lines.length; offset += 1) {
      if (findPlaceholderIndex(lines[offset]) !== -1) {
        matchedLine = true;
        out.push(makePlaceholderFinding(filePath, comment.startLine + offset));
      }
    }

    if (!matchedLine) {
      const blockIndex = findPlaceholderIndex(comment.text);
      if (blockIndex !== -1) {
        out.push(makePlaceholderFinding(filePath, lineAt(comment.start + blockIndex)));
      }
    }
  }

  THROW_NOT_IMPLEMENTED_RE.lastIndex = 0;
  let match;
  while ((match = THROW_NOT_IMPLEMENTED_RE.exec(codeWithoutComments)) !== null) {
    if (codeWithoutCommentsOrStrings[match.index] !== 't') continue;
    const line = lineAt(match.index);
    out.push({
      type: 'placeholder-todo',
      path: filePath,
      line,
      severity: 'medium',
      reason: `Unimplemented Error stub thrown in "${filePath}" at line ${line}.`,
      remediation: 'Implement the missing behavior instead of throwing "not implemented".',
    });
  }
}

function detectFakeConstantReturns(filePath, comments, codeWithoutCommentsOrStrings, out) {
  const commentsByLine = new Map();
  for (const comment of comments) {
    const parts = comment.text.split('\n');
    for (let offset = 0; offset < parts.length; offset += 1) {
      const lineNum = comment.startLine + offset;
      const list = commentsByLine.get(lineNum) || [];
      list.push(parts[offset]);
      commentsByLine.set(lineNum, list);
    }
  }

  const codeLines = codeWithoutCommentsOrStrings.split('\n');
  for (const [lineNum, lineComments] of commentsByLine.entries()) {
    if (!lineComments.some((text) => FAKE_RETURN_COMMENT_RE.test(text))) continue;
    const codeLine = codeLines[lineNum - 1] || '';
    if (FAKE_RETURN_CODE_RE.test(codeLine)) {
      out.push({
        type: 'fake-constant-return',
        path: filePath,
        line: lineNum,
        severity: 'high',
        reason: `Fake constant return in "${filePath}" at line ${lineNum}.`,
        remediation: 'Replace the stubbed return with real logic or move mocks to tests.',
      });
    }
  }
}

/**
 * Detects AI-generated code smells (empty catches, placeholder TODOs, fake constant returns).
 */
export function detectAiCodeSmells(options = {}) {
  const files = Array.isArray(options?.files) ? options.files : [];
  const findings = [];
  let scannedFilesCount = 0;

  for (const file of files) {
    const filePath = file?.path || 'unknown.js';
    if (!isEligibleFile(filePath)) continue;

    scannedFilesCount += 1;
    const content = String(file?.content || '');
    if (!content.trim()) continue;

    const { comments, codeWithoutComments, codeWithoutCommentsOrStrings } = scanSource(content);
    const fileFindings = [];
    const lineAt = makeLineLocator(content);

    detectEmptyCatches(filePath, lineAt, codeWithoutCommentsOrStrings, fileFindings);
    detectPlaceholderTodos(
      filePath,
      lineAt,
      comments,
      codeWithoutComments,
      codeWithoutCommentsOrStrings,
      fileFindings
    );
    detectFakeConstantReturns(filePath, comments, codeWithoutCommentsOrStrings, fileFindings);

    fileFindings.sort((a, b) => a.line - b.line);
    findings.push(...fileFindings);
  }

  const status = findings.length === 0 ? 'clean' : 'ai-smells-found';

  return {
    status,
    scannedFilesCount,
    findingsCount: findings.length,
    findings,
    summary:
      status === 'clean'
        ? `No AI code smells detected across ${scannedFilesCount} file(s).`
        : `Detected ${findings.length} AI code smell(s) across ${scannedFilesCount} file(s).`,
  };
}
