/**
 * `ctxman research` — single-command, offline, policy-enforced, token-budgeted
 * evidence aggregation across code, git history, local chats, and local notes.
 */

import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_SOURCE_TIMEOUT_MS, renderCitations, runSources } from '../evidence/index.js';
import { recordExport } from '../policy/audit.js';
import { loadPolicy } from '../policy/policy.js';
import { mergeRedactPIIPolicies, resolveRedactPII } from '../utils/secret-redactor.js';
import TokenUtils from '../utils/token-utils.js';
import { resolveWorkspaceRepos } from '../workspace/index.js';
import {
  createChatResearchSource,
  createCodeEvidenceSource,
  createGitEvidenceSource,
  createNotesEvidenceSource,
} from './sources.js';

export const RESEARCH_SOURCES = Object.freeze(['code', 'git', 'chat', 'notes']);
export const DEFAULT_RESEARCH_BUDGET = 1500;
export const DEFAULT_RESEARCH_LIMIT = 10;

const SOURCE_SET = new Set(RESEARCH_SOURCES);
const STYLE_SET = new Set(['markdown', 'json']);

export class ResearchError extends Error {
  /**
   * @param {'INVALID_OPTION'|'ROOT_NOT_FOUND'|'POLICY_DENIED'} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = 'ResearchError';
    this.code = code;
    this.exitCode = { INVALID_OPTION: 2, POLICY_DENIED: 3 }[code] ?? 1;
  }
}

function positiveIntegerOption(name, value, fallback) {
  if (value === undefined || value === null) return fallback;
  const num = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (!Number.isInteger(num) || num < 1) {
    throw new ResearchError(
      'INVALID_OPTION',
      `${name} must be a positive integer (got ${JSON.stringify(value)})`
    );
  }
  return num;
}

function normalizeSources(rawSources) {
  if (rawSources === undefined || rawSources === null) {
    return [...RESEARCH_SOURCES];
  }
  const items = Array.isArray(rawSources)
    ? rawSources.flatMap((entry) => String(entry ?? '').split(','))
    : String(rawSources).split(',');

  const normalized = [];
  const seen = new Set();
  for (const raw of items) {
    const name = raw.trim().toLowerCase();
    if (!name) continue;
    if (!SOURCE_SET.has(name)) {
      throw new ResearchError(
        'INVALID_OPTION',
        `Unknown research source ${JSON.stringify(name)} (expected one of: ${RESEARCH_SOURCES.join(', ')})`
      );
    }
    if (!seen.has(name)) {
      seen.add(name);
      normalized.push(name);
    }
  }
  if (normalized.length === 0) {
    throw new ResearchError(
      'INVALID_OPTION',
      `sources must name at least one of: ${RESEARCH_SOURCES.join(', ')}`
    );
  }
  return normalized;
}

function dedupKey(item) {
  const locator = String(item.ref || item.url || item.id || '').replace(/\\/g, '/');
  if (item.kind === 'code') {
    return `code:${locator.split('#')[0]}`;
  }
  if (item.kind === 'doc' || item.kind === 'decision') {
    return `${item.kind}:${locator.split('#')[0]}`;
  }
  return `${item.kind}:${locator}`;
}

function resolveRepos(root, extraRepos, env) {
  const resolvedRoot = path.resolve(root || '.');
  if (!fs.statSync(resolvedRoot, { throwIfNoEntry: false })?.isDirectory()) {
    throw new ResearchError('ROOT_NOT_FOUND', `Project root is not a directory: ${root}`);
  }

  const extras = Array.isArray(extraRepos) ? extraRepos.filter(Boolean) : [];
  if (extras.length === 0) {
    const realRoot = fs.realpathSync(resolvedRoot);
    const policy = loadPolicy(realRoot, { env });
    return {
      isWorkspace: false,
      repos: [
        {
          alias: path.basename(realRoot) || 'repo',
          root: resolvedRoot,
          realRoot,
          policy,
        },
      ],
    };
  }

  let resolved;
  try {
    resolved = resolveWorkspaceRepos([resolvedRoot, ...extras]);
  } catch (error) {
    if (error?.code === 'POLICY_CONFIG') throw error;
    throw new ResearchError('ROOT_NOT_FOUND', error.message);
  }

  const repos = env
    ? resolved.map((repo) => ({ ...repo, policy: loadPolicy(repo.realRoot, { env }) }))
    : resolved;
  return { isWorkspace: repos.length > 1, repos };
}

/**
 * Render a research result object as Markdown with `[n]` inline citations and a `Sources:` list.
 *
 * @param {{query: string, citations: Array<object>, omitted?: number}} data
 * @returns {string}
 */
export function renderResearchMarkdown(data) {
  const lines = [`# Research: ${data.query}`];
  if (Array.isArray(data.citations) && data.citations.length > 0) {
    lines.push(renderCitations(data.citations));
  } else {
    lines.push('No matching evidence found.');
  }
  if (data.omitted > 0) {
    lines.push(`_${data.omitted} additional item(s) omitted to fit the token budget._`);
  }
  return `${lines.join('\n\n')}\n`;
}

function countOutputTokens(text) {
  return TokenUtils.calculate(text, '<stdin>');
}

function buildRenderer({
  query,
  requestedSources,
  reposMeta,
  budget,
  limit,
  warnings,
  style,
  compactJson = false,
}) {
  return (keptCitations, omittedCount) => {
    if (style === 'markdown') {
      const text = renderResearchMarkdown({
        query,
        citations: keptCitations,
        omitted: omittedCount,
      });
      return { text, tokens: countOutputTokens(text) };
    }

    const buildPayload = (tokens) => ({
      query,
      sources: requestedSources,
      ...(reposMeta ? { repos: reposMeta } : {}),
      budget,
      limit,
      tokens,
      omitted: omittedCount,
      citations: keptCitations,
      warnings,
    });
    const serialize = (payload) =>
      `${compactJson ? JSON.stringify(payload) : JSON.stringify(payload, null, 2)}\n`;

    let payload = buildPayload(0);
    let text = serialize(payload);
    let actual = countOutputTokens(text);
    for (let i = 0; i < 4 && actual !== payload.tokens; i++) {
      payload = buildPayload(actual);
      text = serialize(payload);
      actual = countOutputTokens(text);
    }
    return { text, tokens: actual };
  };
}

function fitCitationsToBudget(citations, budget, renderFn) {
  if (citations.length === 0) {
    const rendered = renderFn([], 0);
    return { kept: [], omitted: 0, ...rendered };
  }

  let low = 0;
  let high = citations.length;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    const candidate = renderFn(citations.slice(0, mid), citations.length - mid);
    if (candidate.tokens <= budget) low = mid;
    else high = mid - 1;
  }

  if (low > 0) {
    const kept = citations.slice(0, low);
    const omitted = citations.length - low;
    return { kept, omitted, ...renderFn(kept, omitted) };
  }

  // Try fitting a shortened excerpt of the top-ranked citation when even 1 full record is too large
  const first = citations[0];
  if (first.excerpt && first.excerpt.length > 20) {
    let charLow = 0;
    let charHigh = first.excerpt.length;
    while (charLow < charHigh) {
      const mid = (charLow + charHigh + 1) >> 1;
      const sliced = `${first.excerpt.slice(0, mid).trimEnd()}…`;
      const tokenBasis = first.title ? `${first.title}\n${sliced}` : sliced;
      const trimmedItem = {
        ...first,
        excerpt: sliced,
        tokens: TokenUtils.calculate(tokenBasis, 'evidence.md'),
      };
      const candidate = renderFn([trimmedItem], citations.length - 1);
      if (candidate.tokens <= budget) charLow = mid;
      else charHigh = mid - 1;
    }
    if (charLow >= 16) {
      const sliced = `${first.excerpt.slice(0, charLow).trimEnd()}…`;
      const tokenBasis = first.title ? `${first.title}\n${sliced}` : sliced;
      const trimmedItem = {
        ...first,
        excerpt: sliced,
        tokens: TokenUtils.calculate(tokenBasis, 'evidence.md'),
      };
      const omitted = citations.length - 1;
      return { kept: [trimmedItem], omitted, ...renderFn([trimmedItem], omitted) };
    }
  }

  const rendered = renderFn([], citations.length);
  return { kept: [], omitted: citations.length, ...rendered };
}

/**
 * Aggregate, deduplicate, policy-filter, redact, and budget-fit offline evidence
 * for a natural-language or keyword question across `code`, `git`, `chat`, and `notes`.
 *
 * @param {string} root
 * @param {string} query
 * @param {object} [options]
 * @param {string|string[]} [options.sources=['code','git','chat','notes']]
 * @param {number} [options.budget=1500]
 * @param {number} [options.limit=10]
 * @param {'markdown'|'json'} [options.style='markdown']
 * @param {Array<string|{path: string, alias?: string}>} [options.repos]
 * @param {number} [options.timeoutMs=5000]
 * @param {boolean} [options.redactPII]
 * @param {NodeJS.ProcessEnv} [options.env]
 * @param {string} [options.chatBin]
 * @param {Function} [options.chatExecFile]
 * @param {object} [options.notesSource]
 * @param {Array<object>} [options.evidenceSources]
 * @param {string} [options.destination]
 */
export async function research(root, query, options = {}) {
  const trimmedQuery = typeof query === 'string' ? query.trim() : '';
  if (!trimmedQuery) {
    throw new ResearchError('INVALID_OPTION', 'Research query must be a non-empty string');
  }

  const requestedSources = normalizeSources(options.sources);
  const budget = positiveIntegerOption('budget', options.budget, DEFAULT_RESEARCH_BUDGET);
  const limit = positiveIntegerOption('limit', options.limit, DEFAULT_RESEARCH_LIMIT);
  const timeoutMs = positiveIntegerOption(
    'timeoutMs',
    options.timeoutMs,
    DEFAULT_SOURCE_TIMEOUT_MS
  );
  const style = options.style ?? 'markdown';
  if (!STYLE_SET.has(style)) {
    throw new ResearchError(
      'INVALID_OPTION',
      `style must be one of markdown, json (got ${JSON.stringify(style)})`
    );
  }

  const { isWorkspace, repos } = resolveRepos(root, options.repos, options.env);
  const effectiveRedactPII = resolveRedactPII({
    cliValue: options.redactPII,
    policyValue: isWorkspace
      ? mergeRedactPIIPolicies(repos.map((r) => r.policy))
      : repos[0].policy?.redactPIIExplicit,
  });

  const isPathDenied = (candidate) => {
    if (!candidate || typeof candidate !== 'string') return false;
    const posix = candidate.replace(/\\/g, '/').replace(/^(?:\.\/|\/)+/, '');
    if (!posix) return false;
    if (isWorkspace) {
      const slashIdx = posix.indexOf('/');
      if (slashIdx > 0) {
        const alias = posix.slice(0, slashIdx);
        const rest = posix.slice(slashIdx + 1);
        const matched = repos.find((r) => r.alias === alias);
        if (
          matched &&
          rest &&
          (matched.policy?.isDenied?.(rest) || matched.policy?.isAuditLog?.(rest))
        ) {
          return true;
        }
      }
      return repos.some((r) =>
        Boolean(r.policy?.isDenied?.(posix) || r.policy?.isAuditLog?.(posix))
      );
    }
    return Boolean(repos[0].policy?.isDenied?.(posix) || repos[0].policy?.isAuditLog?.(posix));
  };

  const connectors = [];
  for (const name of requestedSources) {
    if (name === 'code') {
      connectors.push(
        createCodeEvidenceSource({
          repos,
          limit,
          maxTokens: Math.max(budget * 4, 12000),
          redactPII: effectiveRedactPII,
          isDenied: isPathDenied,
        })
      );
    } else if (name === 'git') {
      connectors.push(
        createGitEvidenceSource({
          repos,
          limit,
          redactPII: effectiveRedactPII,
          env: options.env,
        })
      );
    } else if (name === 'chat') {
      connectors.push(
        createChatResearchSource({
          repos,
          timeoutMs,
          env: options.env,
          redactPII: effectiveRedactPII,
          bin: options.chatBin,
          execFile: options.chatExecFile,
          limit,
        })
      );
    } else if (name === 'notes') {
      connectors.push(
        createNotesEvidenceSource({
          repos,
          limit,
          redactPII: effectiveRedactPII,
          notesSource: options.notesSource,
          isDenied: isPathDenied,
        })
      );
    }
  }
  if (Array.isArray(options.evidenceSources)) {
    connectors.push(...options.evidenceSources);
  }

  const { evidence, warnings } = await runSources(connectors, trimmedQuery, {
    timeoutMs,
    isDenied: isPathDenied,
    redactPII: effectiveRedactPII,
  });

  const seenKeys = new Set();
  const deduped = [];
  for (const item of evidence) {
    const key = dedupKey(item);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    deduped.push(item);
  }
  const limitedCitations = deduped.slice(0, limit);

  const reposMeta = isWorkspace
    ? repos.map(({ alias, root: repoRoot }) => ({ alias, root: repoRoot }))
    : undefined;

  let fitted = fitCitationsToBudget(
    limitedCitations,
    budget,
    buildRenderer({
      query: trimmedQuery,
      requestedSources,
      reposMeta,
      budget,
      limit,
      warnings,
      style,
      compactJson: false,
    })
  );

  if (style === 'json' && fitted.kept.length === 0 && limitedCitations.length > 0) {
    const compactFitted = fitCitationsToBudget(
      limitedCitations,
      budget,
      buildRenderer({
        query: trimmedQuery,
        requestedSources,
        reposMeta,
        budget,
        limit,
        warnings,
        style,
        compactJson: true,
      })
    );
    if (compactFitted.kept.length > 0 || compactFitted.tokens <= budget) {
      fitted = compactFitted;
    }
  }

  for (const repo of repos) {
    if (repo.policy?.maxExportTokens !== null && repo.policy?.maxExportTokens !== undefined) {
      if (fitted.tokens > repo.policy.maxExportTokens) {
        throw new ResearchError(
          'POLICY_DENIED',
          `Export of ${fitted.tokens} tokens exceeds maxExportTokens (${repo.policy.maxExportTokens}) in ${repo.alias}`
        );
      }
    }
  }

  const privateSources = fitted.kept.some((item) => item.kind === 'chat') ? ['chat'] : undefined;
  const exportedRefs = [
    ...new Set(
      fitted.kept
        .filter((item) => item.kind === 'code' || item.kind === 'doc' || item.kind === 'decision')
        .map((item) => String(item.ref || '').split('#')[0])
        .filter(Boolean)
    ),
  ];

  for (const repo of repos) {
    if (!repo.policy?.audit?.enabled) continue;
    const prefix = isWorkspace ? `${repo.alias}/` : '';
    const repoFiles = isWorkspace
      ? exportedRefs.filter((ref) => ref.startsWith(prefix)).map((ref) => ref.slice(prefix.length))
      : exportedRefs;
    recordExport(
      repo.policy,
      {
        command: options.destination === 'mcp' ? 'mcp research' : 'research',
        root: repo.realRoot,
        format: style,
        destination: options.destination ?? 'stdout',
        files: repoFiles,
        tokens: fitted.tokens,
        ...(privateSources ? { privateSources } : {}),
        text: fitted.text,
      },
      { warn: (message) => warnings.push(message) }
    );
  }

  return {
    query: trimmedQuery,
    sources: requestedSources,
    ...(reposMeta ? { repos: reposMeta } : {}),
    budget,
    limit,
    tokens: fitted.tokens,
    omitted: fitted.omitted,
    citations: fitted.kept,
    warnings,
    style,
    text: fitted.text,
  };
}

export default research;
