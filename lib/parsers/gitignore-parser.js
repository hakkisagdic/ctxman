/**
 * GitIgnore Parser
 * Parses .gitignore, .contextignore, and .contextinclude files
 */

import fs from 'fs';

const REGEX_META_RE = /[.+^${}()|[\]\\]/g;

function escapeRegexChar(char) {
  return char.replace(REGEX_META_RE, '\\$&');
}

function escapeCharClassLiteral(char) {
  return char === '\\' || char === ']' || char === '-' || char === '^' ? `\\${char}` : char;
}

function trimPatternLine(line) {
  const trimmed = line.replace(/\r$/, '').trimStart();
  const wsMatch = trimmed.match(/[ \t]+$/);
  if (!wsMatch) return trimmed;

  const wsStart = trimmed.length - wsMatch[0].length;
  let backslashes = 0;
  for (let i = wsStart - 1; i >= 0 && trimmed[i] === '\\'; i--) {
    backslashes += 1;
  }

  // Keep a single escaped trailing space (`\ `), stripping unescaped trailing whitespace
  return backslashes % 2 === 1 ? trimmed.slice(0, wsStart + 1) : trimmed.slice(0, wsStart);
}

function parseCharClass(pattern, start) {
  let i = start + 1;
  if (i >= pattern.length) return null;

  let negated = false;
  if (pattern[i] === '!' || pattern[i] === '^') {
    negated = true;
    i += 1;
  }

  let body = '';
  let hasContent = false;
  for (let j = i; j < pattern.length; j++) {
    const ch = pattern[j];
    if (ch === '/') return null;

    if (ch === ']') {
      if (hasContent) {
        const candidate = negated ? `[^/${body}]` : `[${body}]`;
        try {
          new RegExp(candidate);
          return { regex: candidate, nextIndex: j + 1 };
        } catch (_error) {
          return null;
        }
      }
      // Leading `]` after `[` or `[!` is a literal class member
      body += '\\]';
      hasContent = true;
      continue;
    }

    if (ch === '\\') {
      if (j + 1 >= pattern.length) return null;
      const next = pattern[j + 1];
      if (next === '/') return null;
      body += escapeCharClassLiteral(next);
      hasContent = true;
      j += 1;
      continue;
    }

    if (ch === '-') {
      // Escape leading or trailing `-` so `[^/...]` never forms an unintended range
      body += !hasContent || pattern[j + 1] === ']' ? '\\-' : '-';
      hasContent = true;
      continue;
    }

    body += escapeCharClassLiteral(ch);
    hasContent = true;
  }

  return null;
}

function globToRegexBody(pattern) {
  let out = '';
  for (let i = 0; i < pattern.length; i++) {
    if (pattern.startsWith('**/', i)) {
      out += '(?:.*/)?';
      i += 2;
      continue;
    }
    if (pattern.startsWith('**', i)) {
      out += '.*';
      i += 1;
      continue;
    }

    const ch = pattern[i];
    if (ch === '\\') {
      if (i + 1 < pattern.length) {
        out += escapeRegexChar(pattern[i + 1]);
        i += 1;
      } else {
        out += '\\\\';
      }
      continue;
    }

    if (ch === '[') {
      const parsed = parseCharClass(pattern, i);
      if (parsed) {
        out += parsed.regex;
        i = parsed.nextIndex - 1;
        continue;
      }
      out += '\\[';
      continue;
    }

    if (ch === '*') {
      out += '[^/]*';
      continue;
    }
    if (ch === '?') {
      out += '[^/]';
      continue;
    }

    out += escapeRegexChar(ch);
  }
  return out;
}

class GitIgnoreParser {
  constructor(gitignorePath, contextIgnorePath, contextIncludePath) {
    this.patterns = [];
    this.contextPatterns = [];
    this.hasIncludeFile = false;
    this._lastIgnoreReason = null;

    this.loadPatterns(gitignorePath, contextIgnorePath, contextIncludePath);
  }

  loadPatterns(gitignorePath, contextIgnorePath, contextIncludePath) {
    // Load .gitignore
    if (gitignorePath && fs.existsSync(gitignorePath)) {
      this.patterns = this.parsePatternFile(gitignorePath);
    }

    // Load context patterns (include takes priority)
    if (contextIncludePath && fs.existsSync(contextIncludePath)) {
      this.contextPatterns = this.parsePatternFile(contextIncludePath);
      this.hasIncludeFile = true;
      console.log(`📅 Context include rules loaded: ${this.contextPatterns.length} patterns`);
    } else if (contextIgnorePath && fs.existsSync(contextIgnorePath)) {
      this.contextPatterns = this.parsePatternFile(contextIgnorePath);
      console.log(`📋 Context ignore rules loaded: ${this.contextPatterns.length} patterns`);
    }
  }

  parsePatternFile(filePath) {
    try {
      return fs
        .readFileSync(filePath, 'utf8')
        .split('\n')
        .map((line) => trimPatternLine(line))
        .filter((line) => line && !line.startsWith('#'))
        .map((pattern) => this.convertToRegex(pattern));
    } catch (error) {
      // A directory, or a file that doesn't exist or can't be read
      if (error.code === 'EISDIR') {
        // Quoted and escaped: a line break in the path cannot start a line of its own
        console.warn(
          `Warning: ${JSON.stringify(String(filePath))} is a directory, expected a file`
        );
      }
      return [];
    }
  }

  convertToRegex(pattern) {
    const isDirectory = pattern.endsWith('/');
    const isNegation = pattern.startsWith('!');
    const original = pattern;

    let strippedPattern = isNegation ? pattern.slice(1) : pattern;
    const hasLeadingSlash = strippedPattern.startsWith('/');
    if (hasLeadingSlash) {
      strippedPattern = strippedPattern.slice(1);
    }
    if (strippedPattern.endsWith('/')) {
      strippedPattern = strippedPattern.slice(0, -1);
    }

    // A slash in the middle anchors to root, except a leading `**/` which floats
    const startsWithDoubleStarSlash = strippedPattern.startsWith('**/');
    const anchored =
      hasLeadingSlash || (!startsWithDoubleStarSlash && strippedPattern.includes('/'));

    let regexPattern = globToRegexBody(strippedPattern);
    regexPattern = anchored ? `^${regexPattern}` : `(^|/)${regexPattern}`;
    regexPattern +=
      regexPattern.endsWith('.*') && !regexPattern.endsWith('\\.*') ? '$' : '(/.*)?$';

    return { regex: new RegExp(regexPattern), isNegation, original, isDirectory };
  }

  isIgnored(filePath, relativePath) {
    let ignored = this.testPatterns(this.patterns, relativePath, 'gitignore');

    if (this.hasIncludeFile) {
      if (ignored) return true; // Keep gitignore exclusions

      if (this.isDirectory(filePath)) {
        const shouldTraverse = this.contextPatterns.some(
          (p) =>
            p.original.startsWith(relativePath) || p.original.includes('**') || relativePath === ''
        );
        ignored = !shouldTraverse;
      } else {
        const included = this.testPatternsWithNegation(this.contextPatterns, relativePath);
        ignored = !included;
      }

      if (ignored) this._lastIgnoreReason = 'context-include';
    } else if (!ignored) {
      ignored = this.testPatterns(this.contextPatterns, relativePath, 'context');
    }

    return ignored;
  }

  isDirectory(filePath) {
    try {
      return fs.statSync(filePath).isDirectory();
    } catch (_error) {
      // Deleted (e.g. a watch-mode "rename" event) or unreadable: treat it as a file
      return false;
    }
  }

  testPatterns(patterns, relativePath, reason) {
    let ignored = false;
    for (const pattern of patterns) {
      if (pattern.regex.test(relativePath)) {
        ignored = !pattern.isNegation;
        if (ignored) this._lastIgnoreReason = reason;
      }
    }
    return ignored;
  }

  testPatternsWithNegation(patterns, relativePath) {
    let included = false;
    for (const pattern of patterns) {
      if (pattern.regex.test(relativePath)) {
        included = pattern.isNegation ? false : true;
        if (pattern.isNegation) break;
      }
    }
    return included;
  }
}

export default GitIgnoreParser;
