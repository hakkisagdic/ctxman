/**
 * Pack: file contents in one LLM-ready document
 *
 * Pipeline per file: read -> skip binary -> strip comments/empty lines (optional) ->
 * compress (optional) -> line numbers (optional) -> redact secrets (default) -> count
 * tokens. Then the budget picks files (optional), the renderer for the style builds the
 * document, and --split cuts it into parts (optional).
 *
 * Every count uses one tiktoken encoding: the target model's (o200k_base for recent OpenAI
 * models) when one is given, cl100k_base otherwise.
 */

import fs from 'fs';
import TokenUtils from '../utils/token-utils.js';
import { LLMDetector } from '../utils/llm-detector.js';
import { applyRedaction, redactPath, resolveRedactPII } from '../utils/secret-redactor.js';
import { loadPolicy } from '../policy/index.js';
import { selectFiles, PackError } from './select.js';
import { compressCode } from './compress.js';
import { stripComments } from './strip-comments.js';
import { buildTree } from './tree.js';
import { rankEntries, fitToBudget } from './budget.js';
import { splitIntoParts } from './split.js';
import { getRenderer, STYLES } from './renderers/index.js';
import { discoverProjectRules, formatProjectRulesSection } from './rules-discovery.js';
import {
  classifyCacheTier,
  orderEntriesForPromptCache,
  buildPromptCachePlan,
  OPENAI_MIN_CACHE_TOKENS,
  ANTHROPIC_MIN_CACHE_TOKENS,
  MAX_ANTHROPIC_BREAKPOINTS,
} from './cache-optimizer.js';

export {
  PackError,
  STYLES,
  discoverProjectRules,
  formatProjectRulesSection,
  classifyCacheTier,
  orderEntriesForPromptCache,
  buildPromptCachePlan,
  OPENAI_MIN_CACHE_TOKENS,
  ANTHROPIC_MIN_CACHE_TOKENS,
  MAX_ANTHROPIC_BREAKPOINTS,
};

/** Files larger than this are skipped unless `maxFileSize` says otherwise */
export const DEFAULT_MAX_FILE_SIZE = 1024 * 1024;
/** Budget of the MCP tool when the client gives none: whole projects would flood its context */
export const TOOL_DEFAULT_BUDGET = 20000;
// Omitted files listed by name in the document; the rest are counted
const OMITTED_LISTED = 20;
// A NUL byte in the first bytes marks a binary file
const BINARY_SNIFF_BYTES = 8000;

/**
 * Prefix each line with its number, right-aligned
 * @param {string} text
 * @param {number[]|null} numbers - Number of each line (null: 1, 2, 3, ...)
 * @returns {string}
 */
export function addLineNumbers(text, numbers = null) {
  if (numbers && numbers.length === 0) return text;
  const lines = text.split('\n');
  const count = lines.length - (text.endsWith('\n') ? 1 : 0);
  const numberOf = (i) => (numbers ? numbers[i] : i + 1);
  let widest = 0;
  for (let i = 0; i < count; i++) widest = Math.max(widest, numberOf(i));
  const width = String(widest).length;
  return lines
    .map((line, i) => {
      if (i >= count) return line;
      const number = String(numberOf(i)).padStart(width);
      return line === '' || line === '\r' ? `${number} |${line}` : `${number} | ${line}`;
    })
    .join('\n');
}

const positiveInteger = (value, name) => {
  if (value === undefined || value === null) return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) {
    throw new PackError('INVALID_OPTION', `${name} must be a positive integer, got ${value}`);
  }
  return number;
};

const stringList = (value, name) => {
  if (value === undefined || value === null) return [];
  const list = Array.isArray(value) ? value : [value];
  if (!list.every((item) => typeof item === 'string')) {
    throw new PackError('INVALID_OPTION', `${name} must be a list of strings`);
  }
  return list;
};

/** Profile of the target model, or null without one; unknown ids are an error */
function targetProfile(model) {
  if (model === undefined || model === null || model === '') return null;
  const id = LLMDetector.resolveModelId(String(model));
  if (!id) {
    throw new PackError(
      'UNKNOWN_MODEL',
      `Unknown model "${model}" (ctxman --list-llms lists the known ids)`
    );
  }
  return LLMDetector.getProfile(id);
}

function normalizeOptions(options, policyRedactPII = undefined) {
  const style = options.style ?? 'xml';
  if (!STYLES.includes(style)) {
    throw new PackError('INVALID_OPTION', `Unknown style "${style}" (use ${STYLES.join(', ')})`);
  }
  const profile = targetProfile(options.targetModel);
  const cacheControl =
    options.cacheControl === true ||
    options.cacheControl === 'anthropic' ||
    options.cacheControl === 'openai' ||
    options.cacheControl === 'universal'
      ? options.cacheControl === true
        ? 'universal'
        : options.cacheControl
      : false;
  return {
    style,
    include: stringList(options.include, 'include'),
    exclude: stringList(options.exclude, 'exclude'),
    files: options.files ? stringList(options.files, 'files') : null,
    rankOrder: options.rankOrder ? stringList(options.rankOrder, 'rankOrder') : null,
    cwd: options.cwd,
    excludeFiles: stringList(options.excludeFiles, 'excludeFiles'),
    maxFileSize: positiveInteger(options.maxFileSize, 'maxFileSize') ?? DEFAULT_MAX_FILE_SIZE,
    tree: options.tree !== false,
    header: options.header ? String(options.header).trimEnd() : null,
    instructions: options.instructions ? String(options.instructions).trimEnd() : null,
    includeRules: Boolean(options.includeRules),
    cacheControl,
    lineNumbers: Boolean(options.lineNumbers),
    removeComments: Boolean(options.removeComments),
    removeEmptyLines: Boolean(options.removeEmptyLines),
    compress: Boolean(options.compress),
    redact: options.redact !== false,
    redactPII: resolveRedactPII({ cliValue: options.redactPII, policyValue: policyRedactPII }),
    budget: positiveInteger(options.budget, 'budget'),
    split: positiveInteger(options.split, 'split'),
    profile,
    encoding: TokenUtils.encodingFor(profile?.id),
  };
}

/**
 * Read and transform one file
 * @returns {object|{skipped: string}} Entry, or the reason it is skipped
 */
function prepareFile(file, options) {
  let buffer;
  try {
    buffer = fs.readFileSync(file.absolutePath);
  } catch (_error) {
    return { skipped: 'unreadable' };
  }
  if (buffer.subarray(0, BINARY_SNIFF_BYTES).includes(0)) return { skipped: 'binary' };

  let content = buffer.toString('utf8');
  if (content.charCodeAt(0) === 0xfeff) content = content.slice(1);
  const totalLines = content.split('\n').length - (content.endsWith('\n') ? 1 : 0);
  const count = (text) => TokenUtils.calculate(text, file.path, options.encoding);

  let lineNumbers = null;
  let stripped = null;
  if (options.removeComments || options.removeEmptyLines) {
    const result = stripComments(content, file.path, {
      removeComments: options.removeComments,
      removeEmptyLines: options.removeEmptyLines,
    });
    if (result.removed > 0) {
      stripped = {
        removed: result.removed,
        originalTokens: count(content),
        strippedTokens: count(result.text),
      };
      content = result.text;
      lineNumbers = result.lineMap;
    }
  }

  let compression = null;
  if (options.compress) {
    const result = compressCode(content, file.path);
    if (result.elided > 0) {
      compression = {
        bodies: result.elided,
        originalTokens: count(content),
        compressedTokens: count(result.text),
      };
      content = result.text;
      lineNumbers = lineNumbers
        ? result.lineMap.map((n) => lineNumbers[n - 1] ?? n)
        : result.lineMap;
    }
  }

  // Numbers first, so a secret masked below cannot shift the numbers of later lines
  if (options.lineNumbers) content = addLineNumbers(content, lineNumbers);

  let displayPath = file.path;
  let findings = [];
  if (options.redact || options.redactPII) {
    const redactedPath = redactPath(file.path, {
      redactSecrets: options.redact,
      redactPII: options.redactPII,
    });
    if (redactedPath.findings.length) {
      displayPath = redactedPath.text;
      findings.push(...redactedPath.findings);
    }
    const redacted = applyRedaction(content, {
      redactSecrets: options.redact,
      redactPII: options.redactPII,
    });
    if (redacted.findings.length) {
      // A masked private key block becomes one line: line positions no longer line up
      if (redacted.text.split('\n').length !== content.split('\n').length) lineNumbers = null;
      content = redacted.text;
      findings.push(...redacted.findings);
    }
  }

  return {
    path: displayPath,
    sourcePath: file.path,
    absolutePath: file.absolutePath,
    modified: file.modified,
    content,
    tokens: count(content),
    totalLines,
    lineNumbers,
    stripped,
    compression,
    findings,
  };
}

/** Mask secrets in user text (header, instructions) and note what was found */
function redactText(text, options, findings) {
  if (!text || (!options.redact && !options.redactPII)) return text;
  const redacted = applyRedaction(text, {
    redactSecrets: options.redact,
    redactPII: options.redactPII,
  });
  findings.push(...redacted.findings);
  return redacted.text;
}

function omittedSection(omitted) {
  if (!omitted.length) return null;
  const rest = omitted.slice(OMITTED_LISTED);
  const sum = (entries) => entries.reduce((total, entry) => total + entry.tokens, 0);
  return {
    files: omitted.slice(0, OMITTED_LISTED).map(({ path, tokens }) => ({ path, tokens })),
    count: omitted.length,
    tokens: sum(omitted),
    more: rest.length,
    moreTokens: sum(rest),
  };
}

/** How the document compares with the target model's context window */
function modelFit(profile, tokens, encoding) {
  if (!profile) return null;
  return {
    id: profile.id,
    name: profile.name,
    vendor: profile.vendor,
    encoding: TokenUtils.isExact() ? encoding : 'estimate',
    // tiktoken is the model's own tokenizer only for OpenAI models with a published encoding
    exact: TokenUtils.isExact() && profile.tokenizer?.exact === true,
    contextWindow: profile.contextWindow,
    maxRecommendedInput: profile.maxRecommendedInput ?? null,
    fits: tokens <= profile.contextWindow,
    percentOfWindow: (tokens / profile.contextWindow) * 100,
  };
}

/**
 * Order entries according to an explicit priority list, falling back to `rankEntries()`
 * for any entry not named in `rankOrder`.
 */
function orderEntriesByPriority(root, entries, rankOrder) {
  if (!rankOrder || rankOrder.length === 0) {
    return rankEntries(root, entries).ranked;
  }
  const priority = new Map(rankOrder.map((p, idx) => [p, idx]));
  const keyOf = (entry) => entry.sourcePath ?? entry.path;
  const named = entries
    .filter((entry) => priority.has(keyOf(entry)))
    .sort((a, b) => priority.get(keyOf(a)) - priority.get(keyOf(b)));
  const unnamed = entries.filter((entry) => !priority.has(keyOf(entry)));
  if (unnamed.length === 0) return named;
  return [...named, ...rankEntries(root, unnamed).ranked];
}

/**
 * Pack the contents of a project's files into one document
 * @param {string} root - Project root
 * @param {object} [options]
 * @param {'xml'|'markdown'|'plain'|'json'} [options.style='xml']
 * @param {string[]} [options.include] - Gitignore-style globs: keep only matching files
 * @param {string[]} [options.exclude] - Gitignore-style globs: leave matching files out
 * @param {string[]} [options.files] - Explicit file list instead of scanning the root
 * @param {string[]} [options.rankOrder] - Explicit priority order for budget trimming
 * @param {string} [options.cwd] - Base for relative `files` entries (default: root)
 * @param {string[]} [options.excludeFiles] - Absolute paths to leave out
 * @param {number} [options.maxFileSize=1048576] - Skip larger files (bytes)
 * @param {boolean} [options.tree=true] - Directory tree at the top
 * @param {string} [options.header] - Text at the top
 * @param {string} [options.instructions] - Text at the end, after the files
 * @param {boolean} [options.includeRules=false] - Auto-discover AGENTS.md, CLAUDE.md, .cursorrules, Copilot rules
 * @param {boolean|'anthropic'|'openai'|'universal'} [options.cacheControl=false] - Optimize file ordering & generate Prompt Cache breakpoints
 * @param {boolean} [options.lineNumbers=false] - Number every line
 * @param {boolean} [options.removeComments=false] - Strip comments from supported source files
 * @param {boolean} [options.removeEmptyLines=false] - Drop blank and whitespace-only lines
 * @param {boolean} [options.compress=false] - Replace function bodies with placeholders
 * @param {boolean} [options.redact=true] - Mask secrets
 * @param {boolean} [options.redactPII] - Mask KVKK/BDDK PII (TCKN, TR_IBAN, CREDIT_CARD, EMAIL, TR_PHONE)
 * @param {number} [options.budget] - Token limit for the document; highest-ranked files first
 * @param {number} [options.split] - Token limit per part; adds `parts` to the result
 * @param {string} [options.targetModel] - Count with this model's encoding and report fit
 * @returns {Promise<object>} {text, style, encoding, totalTokens, files, omitted, skipped,
 *   redactions, stripped, compression, budget, model, parts, splitFiles, rules, cachePlan}
 */
export async function packContext(root, options = {}) {
  let policyRedactPII;
  try {
    const policy = loadPolicy(root);
    policyRedactPII = policy?.redactPIIExplicit;
  } catch (_err) {
    // Policy errors are handled by selectFiles or callers when needed
  }

  const opts = normalizeOptions(options, policyRedactPII);
  const renderer = getRenderer(opts.style);
  const count = (text) => TokenUtils.calculate(text, `pack${renderer.extension}`, opts.encoding);

  const selection = selectFiles(root, opts);
  const maskSkippedPath = (rawPath) =>
    opts.redact || opts.redactPII
      ? redactPath(rawPath, { redactSecrets: opts.redact, redactPII: opts.redactPII }).text
      : rawPath;
  const skipped = selection.skipped.map((item) => ({
    ...item,
    path: maskSkippedPath(item.path),
  }));
  let entries = [];
  for (const file of selection.files) {
    const entry = prepareFile(file, opts);
    if (entry.skipped) skipped.push({ path: maskSkippedPath(file.path), reason: entry.skipped });
    else entries.push(entry);
  }

  if (opts.cacheControl) {
    entries = orderEntriesForPromptCache(entries);
  }

  const textFindings = [];
  const header = redactText(opts.header, opts, textFindings);
  let instructions = redactText(opts.instructions, opts, textFindings);

  let discoveredRules = [];
  if (opts.includeRules) {
    const discovered = discoverProjectRules(selection.root, {
      redact: opts.redact,
      redactPII: opts.redactPII,
    });
    discoveredRules = discovered.rules;
    if (discovered.rules.length > 0) {
      const rulesBlock = opts.style === 'xml' ? discovered.xml : discovered.markdown;
      instructions = instructions ? `${rulesBlock}\n\n${instructions}` : rulesBlock;
    }
  }

  const docFor = (packed, omitted) => ({
    header,
    partLabel: null,
    part: null,
    tree: opts.tree ? buildTree(packed.map((entry) => entry.path)) : null,
    files: packed,
    firstIndex: 1,
    omitted: omittedSection(omitted),
    instructions,
  });
  const measure = (packed, omitted) => {
    const text = renderer.render(docFor(packed, omitted));
    return { text, tokens: count(text) };
  };

  let packed = entries;
  let omitted = [];
  let rendered;
  if (opts.budget) {
    const ranked = orderEntriesByPriority(selection.root, entries, opts.rankOrder);
    const separator = count('\n\n');
    const wrapperCost = (entry) =>
      opts.style === 'json'
        ? count(renderer.renderFile(entry, entries.length))
        : entry.tokens + count(renderer.renderFile({ ...entry, content: '' }, entries.length));
    const cost = (entry) =>
      (entry.cost ??= wrapperCost(entry) + separator + (opts.tree ? count(entry.path) + 1 : 0));
    ({ packed, omitted, ...rendered } = fitToBudget(entries, ranked, opts.budget, {
      measure,
      cost,
    }));
    if (opts.cacheControl) {
      packed = orderEntriesForPromptCache(packed);
      rendered = measure(packed, omitted);
    }
  } else {
    rendered = measure(entries, []);
  }

  let parts = null;
  let splitFiles = [];
  if (opts.split) {
    const doc = docFor(packed, omitted);
    ({ parts, splitFiles } = splitIntoParts(packed, opts.split, { renderer, count, doc }));
  }

  const redactionCounts = {};
  const findings = [...textFindings, ...packed.flatMap((entry) => entry.findings)];
  for (const type of findings) redactionCounts[type] = (redactionCounts[type] ?? 0) + 1;

  const strippedEntries = packed.filter((entry) => entry.stripped);
  const sumStripped = (key) =>
    strippedEntries.reduce((total, entry) => total + entry.stripped[key], 0);
  const stripped =
    opts.removeComments || opts.removeEmptyLines
      ? {
          files: strippedEntries.length,
          removed: sumStripped('removed'),
          originalTokens: sumStripped('originalTokens'),
          strippedTokens: sumStripped('strippedTokens'),
          savedTokens: sumStripped('originalTokens') - sumStripped('strippedTokens'),
        }
      : null;

  const compressed = packed.filter((entry) => entry.compression);
  const sum = (key) => compressed.reduce((total, entry) => total + entry.compression[key], 0);
  const compression = opts.compress
    ? {
        files: compressed.length,
        bodies: sum('bodies'),
        originalTokens: sum('originalTokens'),
        compressedTokens: sum('compressedTokens'),
        savedTokens: sum('originalTokens') - sum('compressedTokens'),
      }
    : null;

  const cachePlan = opts.cacheControl
    ? buildPromptCachePlan({
        entries: packed,
        totalTokens: rendered.tokens,
        header,
        tree: opts.tree ? buildTree(packed.map((entry) => entry.path)) : null,
        rules: discoveredRules,
        instructions,
        count,
        cacheControl: opts.cacheControl,
      })
    : null;

  return {
    text: rendered.text,
    style: opts.style,
    encoding: TokenUtils.isExact() ? opts.encoding : 'estimate',
    totalTokens: rendered.tokens,
    files: packed.map((entry) => ({
      path: entry.path,
      tokens: entry.tokens,
      lines: entry.totalLines,
      compressed: Boolean(entry.compression),
      ...(entry.cacheTier ? { cacheTier: entry.cacheTier } : {}),
    })),
    rules: discoveredRules,
    cachePlan,
    omitted: omitted.map(({ path, tokens }) => ({ path, tokens })),
    skipped,
    redactions: { total: findings.length, byType: redactionCounts },
    stripped,
    compression,
    budget: opts.budget ? { limit: opts.budget, used: rendered.tokens } : null,
    model: modelFit(opts.profile, rendered.tokens, opts.encoding),
    parts,
    splitFiles,
  };
}

/**
 * One sentence about a pack result: size, files left out, compression, redactions, model fit
 * @param {object} result - From packContext()
 * @returns {string}
 */
export function describePack(result) {
  const parts = [`${result.files.length} file(s), ${result.totalTokens} tokens (${result.style})`];
  if (result.omitted.length) parts.push(`${result.omitted.length} file(s) left out by the budget`);
  if (result.stripped && result.stripped.removed > 0) {
    parts.push(`${result.stripped.savedTokens} tokens saved by stripping`);
  }
  if (result.compression) {
    parts.push(`${result.compression.savedTokens} tokens saved by compression`);
  }
  if (result.redactions.total) parts.push(`${result.redactions.total} secret(s) redacted`);
  if (result.cachePlan) {
    parts.push(
      `cacheable prefix ${(result.cachePlan.cacheableRatio * 100).toFixed(0)}% (~${result.cachePlan.estimatedSavings.anthropicSavingsPct}% Anthropic savings)`
    );
  }
  if (result.model) {
    const fit = result.model.fits ? 'fits' : "doesn't fit";
    parts.push(
      `${result.model.percentOfWindow.toFixed(1)}% of ${result.model.id}'s window, ${fit}`
    );
  }
  return `Packed ${parts.join('; ')}.`;
}
