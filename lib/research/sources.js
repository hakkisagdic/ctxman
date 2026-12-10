/**
 * Offline EvidenceSource connectors for `ctxman research` (`lib/research/sources.js`)
 *
 * All four sources (`code`, `git`, `chat`, `notes`) run strictly offline without
 * network calls or LLMs, enforce `.ctxman/policy.json` deny/source rules, and
 * return raw records ready for `normalizeEvidence()` via `runSources()`.
 */

import { execFile as nodeExecFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createChatEvidenceSource } from '../evidence/sources/chat.js';
import { BM25Index, searchProject, tokenize } from '../search/bm25.js';
import { applyRedaction, redactGitAuthor } from '../utils/secret-redactor.js';
import { readFileChecked } from '../utils/safe-read.js';
import { utcDate } from '../why/git.js';
import { DOC_EXTENSIONS, isBinaryBuffer } from '../why/paths.js';
import { searchWorkspace } from '../workspace/index.js';

const GIT_BASE_ARGS = [
  '-c',
  'core.quotePath=false',
  '-c',
  'log.showSignature=false',
  '-c',
  'color.ui=false',
];
const GIT_MAX_BUFFER = 64 * 1024 * 1024;
const MAX_NOTE_BYTES = 512 * 1024;
const DEFAULT_GIT_COMMIT_SCAN = 200;

const toPosix = (p) =>
  String(p ?? '')
    .split(path.sep)
    .join('/');

function runGitAsync(cwd, args, { env, signal, timeoutMs } = {}) {
  return new Promise((resolve, reject) => {
    nodeExecFile(
      'git',
      [...GIT_BASE_ARGS, ...args],
      {
        cwd,
        encoding: 'utf8',
        maxBuffer: GIT_MAX_BUFFER,
        timeout: timeoutMs,
        signal,
        windowsHide: true,
        env: { ...(env ?? process.env), GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
      },
      (err, stdout) => {
        if (err) reject(err);
        else resolve(String(stdout ?? ''));
      }
    );
  });
}

function isDeniedMessageLeak(text, deniedFiles) {
  if (!text || deniedFiles.length === 0) return false;
  const lowerText = text.toLowerCase();
  for (const deniedPath of deniedFiles) {
    const posix = toPosix(deniedPath).toLowerCase();
    if (posix && lowerText.includes(posix)) return true;
    const base = path.posix.basename(posix);
    if (base.length >= 4 && lowerText.includes(base)) return true;
  }
  return false;
}

function parseGitLogRecords(output) {
  const records = [];
  for (const rawRecord of String(output ?? '').split('\x1e')) {
    if (!rawRecord) continue;
    const fields = rawRecord.split('\x1f');
    if (fields.length < 5) continue;
    const [sha, author, date, subject, body, filesBlock = ''] = fields;
    if (!sha || !sha.trim()) continue;
    const touchedFiles = filesBlock
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    records.push({
      sha: sha.trim(),
      author: (author ?? '').trim(),
      date: (date ?? '').trim(),
      subject: (subject ?? '').trim(),
      body: (body ?? '').trim(),
      touchedFiles,
    });
  }
  return records;
}

/**
 * Code BM25 evidence source (`id: 'code'`).
 *
 * @param {object} options
 * @param {Array<{alias: string, root: string, realRoot: string, policy: object}>} options.repos
 * @param {number} [options.limit=10]
 * @param {number} [options.maxTokens=12000]
 * @param {boolean} [options.redactPII=false]
 * @param {(pathOrRef: string) => boolean} [options.isDenied]
 */
export function createCodeEvidenceSource({
  repos,
  limit = 10,
  maxTokens = 12000,
  redactPII = false,
  isDenied,
} = {}) {
  const isWorkspace = repos.length > 1;
  const internalLimit = Math.max(limit * 4, 40);
  const internalMaxTokens = Math.max(maxTokens, 12000);

  return {
    id: 'code',

    async search(query) {
      const searchResult = isWorkspace
        ? searchWorkspace(repos, query, {
            limit: internalLimit,
            maxTokens: internalMaxTokens,
            redact: true,
            redactPII,
          })
        : searchProject(repos[0].realRoot, query, {
            limit: internalLimit,
            maxTokens: internalMaxTokens,
            redact: true,
            redactPII,
          });

      const items = [];
      for (const hit of searchResult.results ?? []) {
        const posixFile = toPosix(hit.file).replace(/^\.\//, '');
        if (!posixFile) continue;
        if (typeof isDenied === 'function' && isDenied(posixFile)) continue;

        const ref = `${posixFile}#L${hit.startLine}-L${hit.endLine}`;
        const symbolLabel = hit.name ? ` (${hit.parent ? `${hit.parent}.` : ''}${hit.name})` : '';
        items.push({
          id: `code:${ref}`,
          kind: 'code',
          source: 'code',
          url: null,
          ref,
          path: posixFile,
          timestamp: null,
          title: `${posixFile}:${hit.startLine}-${hit.endLine}${symbolLabel}`,
          excerpt: hit.text ?? '',
          score: Math.max(0, Number(hit.score) || 0),
        });
      }
      return items;
    },
  };
}

/**
 * Local git commit history evidence source (`id: 'git'`).
 *
 * Filters out commits touching only policy-denied files or mentioning denied
 * filenames in their messages, and redacts secrets/PII before BM25 indexing.
 */
export function createGitEvidenceSource({
  repos,
  limit = 10,
  maxCommits = DEFAULT_GIT_COMMIT_SCAN,
  redactPII = false,
  env,
} = {}) {
  const isWorkspace = repos.length > 1;
  const internalLimit = Math.max(limit * 4, 40);

  return {
    id: 'git',

    async search(query, searchOpts = {}) {
      const index = new BM25Index();
      let hadAnyGitRepo = false;
      const runOpts = {
        env,
        signal: searchOpts.signal,
        timeoutMs: searchOpts.timeoutMs,
      };

      for (const repo of repos) {
        let topRaw;
        try {
          topRaw = await runGitAsync(repo.realRoot, ['rev-parse', '--show-toplevel'], runOpts);
        } catch (error) {
          if (searchOpts.signal?.aborted || error?.name === 'AbortError') throw error;
          continue;
        }
        const gitTop = fs.realpathSync(topRaw.trim());
        hadAnyGitRepo = true;

        try {
          await runGitAsync(gitTop, ['rev-parse', '--verify', '--quiet', 'HEAD'], runOpts);
        } catch (error) {
          if (searchOpts.signal?.aborted || error?.name === 'AbortError') throw error;
          continue;
        }

        const subPath = toPosix(path.relative(gitTop, repo.realRoot));
        const logArgs = [
          'log',
          '-n',
          String(maxCommits),
          '--format=%x1e%H%x1f%aN%x1f%aI%x1f%s%x1f%b%x1f',
          '--name-only',
          ...(subPath ? ['--', `:(literal)${subPath}`] : []),
        ];

        let logOut;
        try {
          logOut = await runGitAsync(gitTop, logArgs, runOpts);
        } catch (error) {
          if (searchOpts.signal?.aborted || error?.name === 'AbortError') throw error;
          continue;
        }

        for (const commit of parseGitLogRecords(logOut)) {
          const allowedFiles = [];
          const deniedFiles = [];
          for (const gitFile of commit.touchedFiles) {
            const posixGitFile = toPosix(gitFile);
            let rel;
            if (!subPath) {
              rel = posixGitFile;
            } else if (posixGitFile.startsWith(`${subPath}/`)) {
              rel = posixGitFile.slice(subPath.length + 1);
            } else {
              continue;
            }
            if (!rel) continue;
            if (repo.policy?.isDenied?.(rel) || repo.policy?.isAuditLog?.(rel)) {
              deniedFiles.push(rel);
            } else {
              allowedFiles.push(rel);
            }
          }

          if (commit.touchedFiles.length > 0 && allowedFiles.length === 0) {
            continue;
          }
          const combinedMsg = commit.body ? `${commit.subject}\n${commit.body}` : commit.subject;
          if (isDeniedMessageLeak(combinedMsg, deniedFiles)) {
            continue;
          }

          const redactedSubject = applyRedaction(commit.subject, {
            redactSecrets: true,
            redactPII,
          }).text;
          const redactedBody = applyRedaction(commit.body, {
            redactSecrets: true,
            redactPII,
          }).text;

          const subjectTerms = tokenize(redactedSubject);
          const bodyTerms = tokenize(redactedBody);
          const fileTerms = allowedFiles.flatMap((file) => tokenize(file));
          index.add(
            {
              repo,
              commit,
              redactedSubject,
              redactedBody,
            },
            [...subjectTerms, ...subjectTerms, ...bodyTerms, ...fileTerms]
          );
        }
      }

      if (!hadAnyGitRepo) {
        searchOpts.onWarning?.('Git evidence source is unavailable: not a git repository.');
        return [];
      }

      const hits = index.search(query, { limit: internalLimit });
      return hits.map(({ doc: { repo, commit, redactedSubject, redactedBody }, score }) => {
        const author = redactPII
          ? redactGitAuthor({ name: commit.author }, { redactPII: true }).name
          : commit.author;
        const excerpt = redactedBody ? `${redactedSubject}\n\n${redactedBody}` : redactedSubject;
        return {
          id: isWorkspace ? `commit:${repo.alias}:${commit.sha}` : `commit:${commit.sha}`,
          kind: 'commit',
          source: 'git',
          url: null,
          ref: isWorkspace ? `${repo.alias}@${commit.sha}` : commit.sha,
          timestamp: utcDate(commit.date),
          ...(author ? { author } : {}),
          ...(redactedSubject ? { title: redactedSubject } : {}),
          excerpt,
          score: Math.round(score * 10000) / 10000,
        };
      });
    },
  };
}

/**
 * Policy-gated local chat evidence source (`id: 'chat'`) wrapping `createChatEvidenceSource`.
 */
export function createChatResearchSource({
  repos,
  timeoutMs,
  env,
  redactPII = false,
  bin,
  execFile,
  limit,
} = {}) {
  const isWorkspace = repos.length > 1;

  return {
    id: 'chat',

    async search(query, searchOpts = {}) {
      const chatAllowed = repos.every((repo) => Boolean(repo.policy?.isSourceEnabled?.('chat')));
      if (!chatAllowed) {
        searchOpts.onWarning?.(
          'Chat evidence source is disabled by policy (set "sources": { "chat": { "enabled": true } } in .ctxman/policy.json to enable).'
        );
        return [];
      }

      const allItems = [];
      let anyAvailable = false;

      for (const repo of repos) {
        const inner = createChatEvidenceSource({
          root: repo.realRoot,
          timeoutMs,
          env,
          redactPII,
          bin,
          execFile,
          limit,
        });
        const available = await inner.available({ signal: searchOpts.signal });
        if (!available) continue;
        anyAvailable = true;

        const items = await inner.search(query, searchOpts);
        for (const item of items) {
          allItems.push(
            isWorkspace
              ? {
                  ...item,
                  id: `chat:${repo.alias}:${item.ref ?? item.id}`,
                }
              : item
          );
        }
      }

      if (!anyAvailable) {
        searchOpts.onWarning?.(
          'Chat evidence source is unavailable: "keyflip" binary not found on PATH.'
        );
        return [];
      }

      return allItems;
    },
  };
}

function walkNoteFiles(rootDir, currentDir, repo, isDenied, out) {
  let entries;
  try {
    entries = fs.readdirSync(currentDir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const full = path.join(currentDir, entry.name);
    if (entry.isSymbolicLink()) {
      let real;
      try {
        real = fs.realpathSync(full);
      } catch {
        continue;
      }
      const relFromRoot = path.relative(repo.realRoot, real);
      if (!relFromRoot || relFromRoot.startsWith('..') || path.isAbsolute(relFromRoot)) {
        continue;
      }
      let stat;
      try {
        stat = fs.statSync(real);
      } catch {
        continue;
      }
      if (stat.isDirectory()) {
        walkNoteFiles(rootDir, real, repo, isDenied, out);
        continue;
      }
      if (!stat.isFile()) continue;
    }

    if (entry.isDirectory()) {
      walkNoteFiles(rootDir, full, repo, isDenied, out);
      continue;
    }
    if (!entry.isFile()) continue;

    const ext = path.extname(entry.name).toLowerCase();
    if (!DOC_EXTENSIONS.has(ext)) continue;

    const relPosix = toPosix(path.relative(repo.realRoot, full));
    if (repo.policy?.isDenied?.(relPosix) || repo.policy?.isAuditLog?.(relPosix)) continue;
    if (typeof isDenied === 'function' && isDenied(relPosix)) continue;

    out.push({ fullPath: full, relPosix });
  }
}

function extractNoteTitle(content, relPosix) {
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const heading = /^#{1,6}\s+(.+)$/.exec(trimmed);
    if (heading) return heading[1].trim();
    break;
  }
  return path.posix.basename(relPosix);
}

/**
 * Local markdown/text notes evidence source (`id: 'notes'`) reading `.ctxman/notes/`.
 */
export function createNotesEvidenceSource({
  repos,
  limit = 10,
  redactPII = false,
  notesSource = null,
  isDenied,
} = {}) {
  const isWorkspace = repos.length > 1;
  const internalLimit = Math.max(limit * 4, 40);

  return {
    id: 'notes',

    async search(query, searchOpts = {}) {
      if (notesSource && typeof notesSource.search === 'function') {
        if (typeof notesSource.available === 'function') {
          const ok = await notesSource.available({ signal: searchOpts.signal });
          if (!ok) {
            searchOpts.onWarning?.('Notes evidence source is unavailable.');
            return [];
          }
        }
        return await notesSource.search(query, searchOpts);
      }

      const index = new BM25Index();
      let hasNotesDir = false;

      for (const repo of repos) {
        const notesDir = path.join(repo.realRoot, '.ctxman', 'notes');
        let dirStat;
        try {
          dirStat = fs.statSync(notesDir);
        } catch {
          continue;
        }
        if (!dirStat.isDirectory()) continue;
        hasNotesDir = true;

        const candidates = [];
        walkNoteFiles(notesDir, notesDir, repo, isDenied, candidates);
        candidates.sort((a, b) => a.relPosix.localeCompare(b.relPosix));

        for (const file of candidates) {
          const read = readFileChecked(file.fullPath, { maxBytes: MAX_NOTE_BYTES });
          if (read.status !== 'ok') continue;
          if (isBinaryBuffer(read.buffer)) continue;

          const content = read.buffer.toString('utf8');
          const redactedBody = applyRedaction(content, {
            redactSecrets: true,
            redactPII,
          }).text;
          const title = applyRedaction(extractNoteTitle(content, file.relPosix), {
            redactSecrets: true,
            redactPII,
          }).text;

          let mtimeIso = null;
          try {
            mtimeIso = fs.statSync(file.fullPath).mtime.toISOString();
          } catch {
            mtimeIso = null;
          }

          const displayPath = isWorkspace ? `${repo.alias}/${file.relPosix}` : file.relPosix;
          if (typeof isDenied === 'function' && isDenied(displayPath)) continue;

          const kind = /(^|\/)(decisions?|adrs?)\//i.test(file.relPosix) ? 'decision' : 'doc';
          const titleTerms = tokenize(title);
          index.add(
            {
              kind,
              displayPath,
              mtimeIso,
              title,
              redactedBody,
            },
            [...titleTerms, ...titleTerms, ...tokenize(redactedBody), ...tokenize(displayPath)]
          );
        }
      }

      if (!hasNotesDir) {
        searchOpts.onWarning?.(
          'Notes evidence source is unavailable: no .ctxman/notes directory found.'
        );
        return [];
      }

      if (index.size === 0) {
        searchOpts.onWarning?.(
          'Notes evidence source is unavailable: no readable notes found in .ctxman/notes.'
        );
        return [];
      }

      const hits = index.search(query, { limit: internalLimit });
      return hits.map(({ doc, score }) => ({
        id: `notes:${doc.displayPath}`,
        kind: doc.kind,
        source: 'notes',
        url: null,
        ref: doc.displayPath,
        path: doc.displayPath,
        timestamp: doc.mtimeIso,
        title: doc.title,
        excerpt: doc.redactedBody,
        score: Math.round(score * 10000) / 10000,
      }));
    },
  };
}
