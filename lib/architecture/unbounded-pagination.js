/**
 * Faz 20 (F20-4): API Pagination & Unbounded List DoS Auditor (`auditUnboundedPagination`).
 * Detects unbounded ORM/driver `.findMany()` / `.find()` / `.findAll()` / `.getMany()` calls,
 * SQL `SELECT` queries lacking `LIMIT` / `FETCH FIRST` / `TOP` or id equality filters,
 * and client-supplied pagination limits without an upper-bound clamp.
 */

const SUPPORTED_EXTENSIONS_RE = /\.(?:js|mjs|cjs|ts|tsx|jsx)$/i;
const TEST_FILE_RE = /(?:^|\/)__tests__\/|\.(?:test|spec)\.[^/]+$/i;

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

const FIND_CALL_RE = /\.\s*(findMany|findAll|getMany|find)\s*\(/g;
const CALLBACK_ARG_RE = /^\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/;
const PASCAL_MODEL_RE = /^[A-Z][A-Za-z0-9_]*[a-z][A-Za-z0-9_]*$/;
const MODEL_NAME_HINT_RE =
  /(?:model|repo|repository|collection|dao|entitymanager|manager|table|queryset|querybuilder)$/i;
const BUILTIN_GLOBALS = new Set([
  'Object',
  'Array',
  'String',
  'Number',
  'Boolean',
  'Map',
  'Set',
  'WeakMap',
  'WeakSet',
  'Math',
  'Date',
  'Promise',
  'JSON',
  'RegExp',
  'Error',
  'Buffer',
  'Symbol',
  'Reflect',
  'Proxy',
  'Intl',
  'URL',
  'BigInt',
  'Function',
]);
const MODEL_ROOT_HINTS = new Set([
  'db',
  'em',
  'orm',
  'prisma',
  'mongoose',
  'sequelize',
  'typeorm',
  'knex',
  'mongo',
  'datasource',
]);
const MODEL_CALL_HINTS = new Set([
  'collection',
  'model',
  'getRepository',
  'getMongoRepository',
  'getTreeRepository',
  'table',
  'from',
]);
const MODEL_ANCESTOR_HINTS = new Set([
  'db',
  'prisma',
  'tx',
  'trx',
  'mongoose',
  'sequelize',
  'models',
  'repos',
  'repositories',
  'collections',
  'em',
  'entitymanager',
  'datasource',
  'conn',
  'connection',
  'mongo',
  'orm',
]);

const SQL_SELECT_START_RE = /^\s*SELECT\s+/i;
const SQL_FROM_RE = /\bFROM\b/i;
const SQL_AGGREGATE_ONLY_RE =
  /^\s*SELECT\s+(?:COUNT|SUM|AVG|MIN|MAX)\s*\([^)]*\)\s*(?:AS\s+[A-Za-z_]\w*\s*)?FROM\b/i;
const SQL_GROUP_BY_RE = /\bGROUP\s+BY\b/i;
const SQL_LIMIT_RE = /\bLIMIT\b/i;
const SQL_FETCH_RE = /\bFETCH\s+(?:FIRST|NEXT)\b/i;
const SQL_TOP_RE = /^\s*SELECT\s+(?:DISTINCT\s+|ALL\s+)?TOP\s*(?:\(|\d|\$|\?|:|@)/i;
const SQL_WHERE_RE = /\bWHERE\b/i;
const SQL_EQ_COLUMN_RE = /\b([A-Za-z0-9_]+)["`\]]?\s*=(?!=)/g;
const ID_COLUMN_RE = /^(?:id|[A-Za-z0-9_]+_id)$/i;

const CLIENT_QUERY_ACCESS_RE =
  /\b(?:req|request|ctx)\s*\??\.\s*query\s*(?:\??\.\s*(?:limit|pageSize|page_size|perPage|per_page|take)\b|(?:\??\.)?\[\s*['"`](?:limit|pageSize|page_size|perPage|per_page|take)['"`]\s*\])/g;
const SEARCH_PARAMS_LIMIT_RE =
  /\bsearchParams\s*\??\.\s*get\s*\(\s*['"`](?:limit|pageSize|page_size|perPage|per_page|take)['"`]\s*\)/g;
const DESTRUCTURE_QUERY_LIMIT_RE =
  /\b(?:const|let|var)\s*\{[^}\n]*\b(?:limit|pageSize|page_size|perPage|per_page|take)\b[^}\n]*\}\s*=\s*(?:req|request|ctx)\s*\??\.\s*query\b/g;

const CLAMP_MATH_MIN_RE = /\bMath\s*\.\s*min\s*\(/;
const CLAMP_FN_RE = /\bclamp\s*\(/;
const CLAMP_CMP_RIGHT_RE =
  /[A-Za-z0-9_$)\]]\s*(?:<=|>=|<(?![=<])|>(?![=>]))\s*(?:(?:[2-9]|\d{2,})\b|(?:[A-Z][A-Z0-9_]+|max[A-Z]\w*)\b)/;
const CLAMP_CMP_LEFT_RE =
  /(?:\b(?:[2-9]|\d{2,})|\b(?:[A-Z][A-Z0-9_]+|max[A-Z]\w*))\s*(?:<=|>=|<(?![=<])|>(?![=>]))\s*[A-Za-z_$]/;

function isEligibleFile(filePath) {
  const normalized = String(filePath).replace(/\\/g, '/');
  return SUPPORTED_EXTENSIONS_RE.test(normalized) && !TEST_FILE_RE.test(normalized);
}

// Precompute line start offsets once so every index->line lookup is O(log N).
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

function isIdentChar(ch) {
  return ch !== undefined && /[A-Za-z0-9_$]/.test(ch);
}

function isWhitespace(ch) {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';
}

function findPrevNonSpaceIndex(chars, startIndex) {
  for (let i = startIndex; i >= 0; i -= 1) {
    if (!isWhitespace(chars[i])) return i;
  }
  return -1;
}

function canStartRegex(codeChars, slashIndex) {
  const prevIdx = findPrevNonSpaceIndex(codeChars, slashIndex - 1);
  if (prevIdx === -1) return true;
  const prevChar = codeChars[prevIdx];
  if (REGEX_PREV_CHARS.has(prevChar)) return true;
  if (isIdentChar(prevChar)) {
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
  const stringLiterals = [];
  const templateStack = [];

  let line = 1;
  let i = 0;

  while (i < n) {
    const ch = content[i];
    const next = content[i + 1];

    if (templateStack.length > 0 && templateStack[templateStack.length - 1].braceDepth === 0) {
      if (ch === '\\') {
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
      if (ch === '$' && next === '{') {
        templateStack[templateStack.length - 1].braceDepth = 1;
        i += 2;
        continue;
      }
      if (ch === '`') {
        const tpl = templateStack.pop();
        stringLiterals.push({
          kind: 'template',
          start: tpl.start,
          end: i + 1,
          startLine: tpl.startLine,
          text: content.slice(tpl.start + 1, i),
        });
        i += 1;
        continue;
      }
      if (ch === '\n') {
        line += 1;
      } else {
        noCommentsOrStrings[i] = ' ';
      }
      i += 1;
      continue;
    }

    if (ch === '\n') {
      line += 1;
      i += 1;
      continue;
    }

    if (ch === '/' && next === '/') {
      noComments[i] = ' ';
      noComments[i + 1] = ' ';
      noCommentsOrStrings[i] = ' ';
      noCommentsOrStrings[i + 1] = ' ';
      i += 2;
      while (i < n && content[i] !== '\n') {
        noComments[i] = ' ';
        noCommentsOrStrings[i] = ' ';
        i += 1;
      }
      continue;
    }

    if (ch === '/' && next === '*') {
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
      continue;
    }

    if (ch === "'" || ch === '"') {
      const start = i;
      const startLine = line;
      const quote = ch;
      let closed = false;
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
          closed = true;
          i += 1;
          break;
        }
        noCommentsOrStrings[i] = ' ';
        i += 1;
      }
      if (closed) {
        stringLiterals.push({
          kind: 'string',
          start,
          end: i,
          startLine,
          text: content.slice(start + 1, i - 1),
        });
      }
      continue;
    }

    if (ch === '`') {
      templateStack.push({ start: i, startLine: line, braceDepth: 0 });
      i += 1;
      continue;
    }

    if (templateStack.length > 0) {
      if (ch === '{') {
        templateStack[templateStack.length - 1].braceDepth += 1;
      } else if (ch === '}') {
        templateStack[templateStack.length - 1].braceDepth -= 1;
      }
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
    stringLiterals,
    codeWithoutComments: noComments.join(''),
    codeWithoutCommentsOrStrings: noCommentsOrStrings.join(''),
  };
}

function buildMatchingParens(text) {
  const matching = new Int32Array(text.length);
  matching.fill(-1);
  const stack = [];
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '(') {
      stack.push(i);
    } else if (ch === ')' && stack.length > 0) {
      const openIdx = stack.pop();
      matching[openIdx] = i;
      matching[i] = openIdx;
    }
  }
  return matching;
}

function skipSpacesForward(text, pos) {
  let i = pos;
  while (i < text.length && isWhitespace(text[i])) i += 1;
  return i;
}

function skipSpacesBackward(text, pos) {
  let i = pos;
  while (i >= 0 && isWhitespace(text[i])) i -= 1;
  return i;
}

function extractReceiverChain(code, matchingParen, dotIndex) {
  const segments = [];
  let hasPriorBoundCall = false;
  let pos = skipSpacesBackward(code, dotIndex - 1);

  for (let hop = 0; hop < 64 && pos >= 0; hop += 1) {
    let isCall = false;
    if (code[pos] === ')') {
      const openIdx = matchingParen[pos];
      if (openIdx === -1) break;
      isCall = true;
      pos = skipSpacesBackward(code, openIdx - 1);
    } else if (code[pos] === ']') {
      let depth = 1;
      pos -= 1;
      while (pos >= 0 && depth > 0) {
        if (code[pos] === ']') depth += 1;
        else if (code[pos] === '[') depth -= 1;
        pos -= 1;
      }
      if (depth !== 0) break;
      pos = skipSpacesBackward(code, pos);
    }

    const endIdent = pos + 1;
    while (pos >= 0 && isIdentChar(code[pos])) {
      pos -= 1;
    }
    const name = code.slice(pos + 1, endIdent);
    if (!name) break;

    if (isCall && (name === 'take' || name === 'limit')) {
      hasPriorBoundCall = true;
    }
    segments.unshift({ name, isCall });

    pos = skipSpacesBackward(code, pos);
    if (pos >= 0 && code[pos] === '.') {
      pos -= 1;
      if (pos >= 0 && code[pos] === '?') pos -= 1;
      pos = skipSpacesBackward(code, pos);
    } else {
      break;
    }
  }

  return { segments, hasPriorBoundCall };
}

function isModelLikeReceiver(segments) {
  if (segments.length === 0) return false;
  const last = segments[segments.length - 1];

  if (!last.isCall) {
    if (PASCAL_MODEL_RE.test(last.name) && !BUILTIN_GLOBALS.has(last.name)) {
      return true;
    }
    if (MODEL_NAME_HINT_RE.test(last.name) || MODEL_ROOT_HINTS.has(last.name.toLowerCase())) {
      return true;
    }
  } else if (MODEL_CALL_HINTS.has(last.name)) {
    return true;
  }

  for (let i = 0; i < segments.length - 1; i += 1) {
    if (MODEL_ANCESTOR_HINTS.has(segments[i].name.toLowerCase())) {
      return true;
    }
  }
  return false;
}

function hasTopLevelLimitOption(code, openParenIdx, closeParenIdx) {
  let braceDepth = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  let expectingKey = false;

  for (let i = openParenIdx + 1; i < closeParenIdx; i += 1) {
    const ch = code[i];
    if (isWhitespace(ch)) continue;

    if (ch === '{') {
      braceDepth += 1;
      expectingKey = braceDepth === 1 && parenDepth === 0 && bracketDepth === 0;
      continue;
    }
    if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
      expectingKey = false;
      continue;
    }
    if (ch === '(') {
      parenDepth += 1;
      expectingKey = false;
      continue;
    }
    if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
      expectingKey = false;
      continue;
    }
    if (ch === '[') {
      bracketDepth += 1;
      expectingKey = false;
      continue;
    }
    if (ch === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
      expectingKey = false;
      continue;
    }

    if (braceDepth === 1 && parenDepth === 0 && bracketDepth === 0) {
      if (ch === ',') {
        expectingKey = true;
        continue;
      }
      if (expectingKey && isIdentChar(ch)) {
        const start = i;
        while (i < closeParenIdx && isIdentChar(code[i])) i += 1;
        const key = code.slice(start, i);
        const afterKey = skipSpacesForward(code, i);
        if (
          (key === 'take' || key === 'limit') &&
          (code[afterKey] === ':' || code[afterKey] === ',' || code[afterKey] === '}')
        ) {
          return true;
        }
        expectingKey = false;
        i -= 1;
        continue;
      }
      expectingKey = false;
    }
  }

  return false;
}

function hasForwardBoundChain(code, matchingParen, closeParenIdx) {
  let pos = skipSpacesForward(code, closeParenIdx + 1);

  for (let hop = 0; hop < 64 && pos < code.length; hop += 1) {
    if (code[pos] === '?' && code[pos + 1] === '.') {
      pos += 2;
    } else if (code[pos] === '.') {
      pos += 1;
    } else {
      break;
    }

    pos = skipSpacesForward(code, pos);
    const startIdent = pos;
    while (pos < code.length && isIdentChar(code[pos])) pos += 1;
    const ident = code.slice(startIdent, pos);
    if (!ident) break;

    pos = skipSpacesForward(code, pos);
    if (code[pos] === '(') {
      if (ident === 'take' || ident === 'limit') return true;
      const endParen = matchingParen[pos];
      if (endParen === -1) break;
      pos = skipSpacesForward(code, endParen + 1);
    } else if (code[pos] === '[') {
      let depth = 1;
      pos += 1;
      while (pos < code.length && depth > 0) {
        if (code[pos] === '[') depth += 1;
        else if (code[pos] === ']') depth -= 1;
        pos += 1;
      }
      if (depth !== 0) break;
      pos = skipSpacesForward(code, pos);
    }
  }

  return false;
}

function detectUnboundedFinds(filePath, lineAt, codeWithoutCommentsOrStrings, out) {
  FIND_CALL_RE.lastIndex = 0;
  let matchingParen = null;
  let match;

  while ((match = FIND_CALL_RE.exec(codeWithoutCommentsOrStrings)) !== null) {
    if (!matchingParen) {
      matchingParen = buildMatchingParens(codeWithoutCommentsOrStrings);
    }

    const methodName = match[1];
    const openParenIdx = match.index + match[0].length - 1;
    const closeParenIdx = matchingParen[openParenIdx];
    if (closeParenIdx === -1) continue;

    if (methodName === 'find') {
      const argsSlice = codeWithoutCommentsOrStrings.slice(openParenIdx + 1, closeParenIdx);
      if (CALLBACK_ARG_RE.test(argsSlice)) continue;
    }

    const { segments, hasPriorBoundCall } = extractReceiverChain(
      codeWithoutCommentsOrStrings,
      matchingParen,
      match.index
    );

    if (methodName === 'find' && !isModelLikeReceiver(segments)) continue;
    if (hasPriorBoundCall) continue;
    if (hasTopLevelLimitOption(codeWithoutCommentsOrStrings, openParenIdx, closeParenIdx)) {
      continue;
    }
    if (hasForwardBoundChain(codeWithoutCommentsOrStrings, matchingParen, closeParenIdx)) {
      continue;
    }

    const line = lineAt(match.index);
    out.push({
      type: 'unbounded-find',
      path: filePath,
      line,
      severity: 'high',
      reason: `Unbounded ".${methodName}()" in "${filePath}" at line ${line} lacks take/limit.`,
      remediation:
        'Pass an explicit upper bound (`take`, `limit`, or `.limit(maxRows)`) on the query.',
    });
  }
}

function hasIdEqualityInWhere(sqlText) {
  const whereMatch = SQL_WHERE_RE.exec(sqlText);
  if (!whereMatch) return false;
  const afterWhere = sqlText.slice(whereMatch.index + whereMatch[0].length);
  SQL_EQ_COLUMN_RE.lastIndex = 0;
  let colMatch;
  while ((colMatch = SQL_EQ_COLUMN_RE.exec(afterWhere)) !== null) {
    if (ID_COLUMN_RE.test(colMatch[1])) return true;
  }
  return false;
}

function detectSqlNoLimit(filePath, lineAt, stringLiterals, out) {
  for (const literal of stringLiterals) {
    const text = literal.text;
    if (!SQL_SELECT_START_RE.test(text) || !SQL_FROM_RE.test(text)) continue;
    if (SQL_AGGREGATE_ONLY_RE.test(text) && !SQL_GROUP_BY_RE.test(text)) continue;
    if (SQL_LIMIT_RE.test(text) || SQL_FETCH_RE.test(text) || SQL_TOP_RE.test(text)) continue;
    if (hasIdEqualityInWhere(text)) continue;

    const selectOffset = text.search(/\bSELECT\b/i);
    const line = lineAt(literal.start + 1 + Math.max(0, selectOffset));
    out.push({
      type: 'sql-no-limit',
      path: filePath,
      line,
      severity: 'high',
      reason: `SQL SELECT in "${filePath}" at line ${line} lacks LIMIT, FETCH FIRST, TOP, or id.`,
      remediation: 'Add a `LIMIT` (`FETCH FIRST` / `TOP`) clause or filter by a unique id.',
    });
  }
}

function isClampedWindow(windowText) {
  return (
    CLAMP_MATH_MIN_RE.test(windowText) ||
    CLAMP_FN_RE.test(windowText) ||
    CLAMP_CMP_RIGHT_RE.test(windowText) ||
    CLAMP_CMP_LEFT_RE.test(windowText)
  );
}

function detectClientLimitUnclamped(
  filePath,
  lineAt,
  codeWithoutComments,
  codeWithoutCommentsOrStrings,
  out
) {
  const codeLines = codeWithoutCommentsOrStrings.split('\n');
  const reportedLines = new Set();
  const patterns = [CLIENT_QUERY_ACCESS_RE, SEARCH_PARAMS_LIMIT_RE, DESTRUCTURE_QUERY_LIMIT_RE];

  for (const pattern of patterns) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(codeWithoutComments)) !== null) {
      if (codeWithoutCommentsOrStrings[match.index] === ' ') continue;
      const line = lineAt(match.index);
      if (reportedLines.has(line)) continue;

      const windowText = codeLines.slice(line - 1, line + 3).join('\n');
      if (isClampedWindow(windowText)) continue;

      reportedLines.add(line);
      out.push({
        type: 'client-limit-unclamped',
        path: filePath,
        line,
        severity: 'medium',
        reason: `Client limit in "${filePath}" at line ${line} is not clamped to an upper bound.`,
        remediation:
          'Clamp the limit with `Math.min(limit, MAX_LIMIT)`, `clamp(...)`, or an upper bound.',
      });
    }
  }
}

/**
 * Audits source files for unbounded list queries, SELECT statements without limits,
 * and unclamped client pagination limits.
 */
export function auditUnboundedPagination(options = {}) {
  const files = Array.isArray(options?.files) ? options.files : [];
  const findings = [];
  let scannedFilesCount = 0;

  for (const file of files) {
    const filePath = file?.path || 'unknown.js';
    if (!isEligibleFile(filePath)) continue;

    scannedFilesCount += 1;
    const content = String(file?.content || '');
    if (!content.trim()) continue;

    const { stringLiterals, codeWithoutComments, codeWithoutCommentsOrStrings } =
      scanSource(content);
    const lineAt = makeLineLocator(content);

    detectUnboundedFinds(filePath, lineAt, codeWithoutCommentsOrStrings, findings);
    detectSqlNoLimit(filePath, lineAt, stringLiterals, findings);
    detectClientLimitUnclamped(
      filePath,
      lineAt,
      codeWithoutComments,
      codeWithoutCommentsOrStrings,
      findings
    );
  }

  findings.sort((a, b) => {
    if (a.path !== b.path) return a.path < b.path ? -1 : 1;
    if (a.line !== b.line) return a.line - b.line;
    return a.type < b.type ? -1 : a.type > b.type ? 1 : 0;
  });

  const status = findings.length === 0 ? 'clean' : 'unbounded-lists-found';

  return {
    status,
    scannedFilesCount,
    findingsCount: findings.length,
    findings,
    summary:
      status === 'clean'
        ? `No unbounded pagination risks detected across ${scannedFilesCount} file(s).`
        : `Found ${findings.length} pagination risk(s) across ${scannedFilesCount} file(s).`,
  };
}
