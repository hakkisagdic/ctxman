/**
 * Faz 20 (F20-1): JWT & Session Token Security Configuration Auditor (`auditJwtSecurityConfig`).
 * Pure function over `{ files: [{ path, content }] }`: no file system, no network.
 * Finds `alg: none`, missing audience/issuer checks, ignored expiration, weak HMAC secret literals
 * and session cookies without HttpOnly/Secure.
 */

const SUPPORTED_EXTENSIONS_RE = /\.(?:js|mjs|cjs|ts|tsx|jsx)$/i;
const TEST_FILE_RE = /(?:^|\/)__tests__\/|\.(?:test|spec)\.[^/]+$/i;

const WEAK_SECRETS = new Set(['secret', 'changeme', 'password', 'test']);
const SESSION_COOKIE_NAME_RE = /session|token|jwt|auth|sid/i;
const VERIFY_CALL_RE = /\b(?:jwt\.verify|jwtVerify)\s*\(/g;
const SIGN_OR_VERIFY_CALL_RE = /\bjwt\.(?:sign|verify)\s*\(/g;
const DECODE_CALL_RE = /\bjwt\.decode\s*\(/g;
const ALG_OPTION_RE = /\balgorithms?\s*:\s*(\[[^\]\n]*\]|(['"`])[^'"`\n]*\2)/g;
const NONE_LITERAL_RE = /(['"`])none\1/i;
const COOKIE_CALL_RE = /\b(?:res\.cookie|cookies\.set)\s*\(/g;
const SET_COOKIE_VALUE_RE = /(['"`])set-cookie\1\s*,\s*(['"`])([^'"`\n]*)\2/gi;
const SET_COOKIE_INLINE_RE = /(['"`])set-cookie\s*:\s*([^'"`\n]*)\1/gi;
const IGNORE_EXPIRATION_RE = /\bignoreExpiration\s*:\s*true\b/g;

const TYPE_ORDER = ['alg-none', 'verify-missing-claims', 'weak-hmac-secret', 'cookie-flags'];

function isEligibleFile(filePath) {
  const normalized = String(filePath).replace(/\\/g, '/');
  return SUPPORTED_EXTENSIONS_RE.test(normalized) && !TEST_FILE_RE.test(normalized);
}

// Replaces comments with spaces (newlines kept) and leaves string literals intact.
// Single pass, linear in the file size.
function stripComments(content) {
  const out = content.split('');
  const n = content.length;
  let i = 0;
  while (i < n) {
    const ch = content[i];
    const next = content[i + 1];
    if (ch === '/' && next === '/') {
      while (i < n && content[i] !== '\n') {
        out[i] = ' ';
        i += 1;
      }
    } else if (ch === '/' && next === '*') {
      out[i] = ' ';
      out[i + 1] = ' ';
      i += 2;
      while (i < n && !(content[i] === '*' && content[i + 1] === '/')) {
        if (content[i] !== '\n') out[i] = ' ';
        i += 1;
      }
      if (i < n) {
        out[i] = ' ';
        out[i + 1] = ' ';
        i += 2;
      }
    } else if (ch === "'" || ch === '"' || ch === '`') {
      i += 1;
      while (i < n && content[i] !== ch) {
        if (content[i] === '\n' && ch !== '`') break;
        if (content[i] === '\\') i += 1;
        i += 1;
      }
      i += 1;
    } else {
      i += 1;
    }
  }
  return out.join('');
}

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

// Reads the arguments of the call whose "(" is at `openIndex - 1`. Returns trimmed top-level
// argument strings, or null when the call is not closed.
function readCallArgs(code, openIndex) {
  const args = [];
  let depth = 1;
  let argStart = openIndex;
  let i = openIndex;
  while (i < code.length) {
    const ch = code[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      i += 1;
      while (i < code.length && code[i] !== ch) {
        if (code[i] === '\n' && ch !== '`') break;
        if (code[i] === '\\') i += 1;
        i += 1;
      }
    } else if (ch === '(' || ch === '[' || ch === '{') {
      depth += 1;
    } else if (ch === ')' || ch === ']' || ch === '}') {
      depth -= 1;
      if (depth === 0) {
        const last = code.slice(argStart, i).trim();
        if (last) args.push(last);
        return args;
      }
    } else if (ch === ',' && depth === 1) {
      args.push(code.slice(argStart, i).trim());
      argStart = i + 1;
    }
    i += 1;
  }
  return null;
}

function eachCall(code, callRe, handler) {
  callRe.lastIndex = 0;
  let match;
  while ((match = callRe.exec(code)) !== null) {
    const args = readCallArgs(code, match.index + match[0].length);
    if (args) handler(match.index, args);
  }
}

function finding(type, filePath, line, severity, reason, remediation) {
  return { type, path: filePath, line, severity, reason, remediation };
}

function detectAlgNone(filePath, code, lineAt, out) {
  ALG_OPTION_RE.lastIndex = 0;
  let match;
  while ((match = ALG_OPTION_RE.exec(code)) !== null) {
    if (!NONE_LITERAL_RE.test(match[1])) continue;
    const line = lineAt(match.index);
    out.push(
      finding(
        'alg-none',
        filePath,
        line,
        'high',
        `JWT algorithm "none" is allowed in "${filePath}" at line ${line}, so unsigned tokens are accepted.`,
        'List only strong algorithms such as HS256 or RS256 and never "none".'
      )
    );
  }

  VERIFY_CALL_RE.lastIndex = 0;
  if (VERIFY_CALL_RE.test(code)) return;
  DECODE_CALL_RE.lastIndex = 0;
  while ((match = DECODE_CALL_RE.exec(code)) !== null) {
    const line = lineAt(match.index);
    out.push(
      finding(
        'alg-none',
        filePath,
        line,
        'high',
        `jwt.decode() in "${filePath}" at line ${line} reads a token without verifying its signature and the file never calls verify.`,
        'Use jwt.verify() (or jwtVerify) with an explicit algorithms list before trusting token claims.'
      )
    );
  }
}

function detectVerifyClaims(filePath, code, lineAt, out) {
  eachCall(code, VERIFY_CALL_RE, (index, args) => {
    const options = args[2] || '';
    if (!/\b(?:audience|issuer)\s*:/.test(options)) {
      const line = lineAt(index);
      out.push(
        finding(
          'verify-missing-claims',
          filePath,
          line,
          'medium',
          `JWT verification in "${filePath}" at line ${line} checks neither audience nor issuer.`,
          'Pass audience and issuer in the verify options so tokens from other services are rejected.'
        )
      );
    }
  });

  IGNORE_EXPIRATION_RE.lastIndex = 0;
  let match;
  while ((match = IGNORE_EXPIRATION_RE.exec(code)) !== null) {
    const line = lineAt(match.index);
    out.push(
      finding(
        'verify-missing-claims',
        filePath,
        line,
        'high',
        `ignoreExpiration is true in "${filePath}" at line ${line}, so expired tokens stay valid.`,
        'Remove ignoreExpiration or set it to false.'
      )
    );
  }
}

function detectWeakSecrets(filePath, code, lineAt, out) {
  eachCall(code, SIGN_OR_VERIFY_CALL_RE, (index, args) => {
    const secretArg = args[1];
    if (!secretArg) return;
    const literal = /^(['"`])([^'"`\\$\n]*)\1$/.exec(secretArg);
    if (!literal) return;
    const value = literal[2];
    if (value.length >= 32 && !WEAK_SECRETS.has(value.toLowerCase())) return;
    const line = lineAt(index);
    out.push(
      finding(
        'weak-hmac-secret',
        filePath,
        line,
        'high',
        `JWT call in "${filePath}" at line ${line} uses a literal secret of ${value.length} characters.`,
        'Load a random secret of at least 32 characters from the environment or a secret store.'
      )
    );
  });
}

function cookieFinding(filePath, line, missing) {
  return finding(
    'cookie-flags',
    filePath,
    line,
    'medium',
    `Session cookie in "${filePath}" at line ${line} lacks ${missing.join(' and ')}.`,
    'Set HttpOnly and Secure on session and token cookies.'
  );
}

function detectCookieFlags(filePath, code, lineAt, out) {
  eachCall(code, COOKIE_CALL_RE, (index, args) => {
    const name = /^(['"`])([^'"`\n]*)\1$/.exec(args[0] || '');
    if (!name || !SESSION_COOKIE_NAME_RE.test(name[2])) return;
    const options = args.slice(2).join(',');
    const missing = [];
    if (!/\bhttpOnly\s*:\s*true\b/.test(options)) missing.push('httpOnly: true');
    if (!/\bsecure\s*:\s*true\b/.test(options)) missing.push('secure: true');
    if (missing.length) out.push(cookieFinding(filePath, lineAt(index), missing));
  });

  const checkString = (index, text) => {
    const name = /^\s*([^=;\s]+)=/.exec(text);
    if (!name || !SESSION_COOKIE_NAME_RE.test(name[1])) return;
    const missing = [];
    if (!/;\s*HttpOnly\b/i.test(text)) missing.push('HttpOnly');
    if (!/;\s*Secure\b/i.test(text)) missing.push('Secure');
    if (missing.length) out.push(cookieFinding(filePath, lineAt(index), missing));
  };

  let match;
  SET_COOKIE_VALUE_RE.lastIndex = 0;
  while ((match = SET_COOKIE_VALUE_RE.exec(code)) !== null) checkString(match.index, match[3]);
  SET_COOKIE_INLINE_RE.lastIndex = 0;
  while ((match = SET_COOKIE_INLINE_RE.exec(code)) !== null) checkString(match.index, match[2]);
}

/**
 * Audits JWT and session-cookie settings in source files.
 */
export function auditJwtSecurityConfig(options = {}) {
  const files = Array.isArray(options?.files) ? options.files : [];
  const findings = [];
  let scannedFilesCount = 0;

  for (const file of files) {
    const filePath = file?.path || 'unknown.js';
    if (!isEligibleFile(filePath)) continue;

    scannedFilesCount += 1;
    const content = String(file?.content || '');
    if (!content.trim()) continue;

    const code = stripComments(content);
    const lineAt = makeLineLocator(content);
    const fileFindings = [];

    detectAlgNone(filePath, code, lineAt, fileFindings);
    detectVerifyClaims(filePath, code, lineAt, fileFindings);
    detectWeakSecrets(filePath, code, lineAt, fileFindings);
    detectCookieFlags(filePath, code, lineAt, fileFindings);

    fileFindings.sort(
      (a, b) => a.line - b.line || TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type)
    );
    findings.push(...fileFindings);
  }

  findings.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : a.line - b.line));

  const status = findings.length === 0 ? 'clean' : 'jwt-risks-found';

  return {
    status,
    scannedFilesCount,
    findingsCount: findings.length,
    findings,
    summary:
      status === 'clean'
        ? `No JWT or session cookie risks detected across ${scannedFilesCount} file(s).`
        : `Detected ${findings.length} JWT or session cookie risk(s) across ${scannedFilesCount} file(s).`,
  };
}
