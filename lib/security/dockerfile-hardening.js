/**
 * Faz 20 (F20-3): Container & Dockerfile Least-Privilege Security Auditor.
 * Audits Dockerfiles for root users, unpinned base images, and hardcoded secrets in ENV/ARG.
 */

const SECRET_NAME_REGEX = /(?:PASSWORD|SECRET|TOKEN|API_KEY|PRIVATE_KEY)/i;
const VAR_REF_REGEX = /\$(?:[A-Za-z_][A-Za-z0-9_]*|\{[^}]+\})/;
const VAR_ONLY_VALUE_REGEX = /^(?:\$\{[A-Za-z_][A-Za-z0-9_]*\}|\$[A-Za-z_][A-Za-z0-9_]*)$/;
const SHA256_DIGEST_REGEX = /@sha256:[a-f0-9]{64}$/i;

function isDockerfilePath(filePath) {
  const baseName =
    String(filePath || '')
      .split(/[\\/]/)
      .pop() || '';
  return /^dockerfile(?:\..+)?$/i.test(baseName) || /^.+\.dockerfile$/i.test(baseName);
}

function stripTrailingContinuation(line, escapeChar) {
  const trimmedRight = line.replace(/[ \t]+$/, '');
  let count = 0;
  for (let i = trimmedRight.length - 1; i >= 0 && trimmedRight[i] === escapeChar; i -= 1) {
    count += 1;
  }
  if (count % 2 === 1) {
    return { continued: true, text: trimmedRight.slice(0, -1) };
  }
  return { continued: false, text: line };
}

function parseInstructions(content, escapeChar) {
  const rawLines = String(content || '').split(/\r?\n/);
  const hasDirective = rawLines.length > 0 && /^#\s*escape\s*=\s*([\\`])\s*$/i.test(rawLines[0]);
  const startIdx = hasDirective ? 1 : 0;

  const instructions = [];
  let current = null;

  for (let i = startIdx; i < rawLines.length; i += 1) {
    const lineNo = i + 1;
    const rawLine = rawLines[i];
    const trimmed = rawLine.trim();

    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const { continued, text } = stripTrailingContinuation(rawLine, escapeChar);

    if (!current) {
      const match = text.match(/^\s*([A-Za-z]+)(?:\s+(.*))?$/);
      if (!match) continue;
      current = {
        keyword: match[1].toUpperCase(),
        startLine: lineNo,
        segments: [{ text: match[2] ?? '', line: lineNo }],
      };
    } else {
      current.segments.push({ text, line: lineNo });
    }

    if (!continued) {
      instructions.push(current);
      current = null;
    }
  }

  if (current) {
    instructions.push(current);
  }

  return instructions;
}

function unquoteValue(rawValue) {
  const trimmed = String(rawValue || '').trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function scanKeyValueSegments(segments, escapeChar) {
  const pairs = [];

  for (const seg of segments) {
    const text = seg.text;
    let i = 0;

    while (i < text.length) {
      while (i < text.length && /\s/.test(text[i])) i += 1;
      if (i >= text.length) break;

      const rest = text.slice(i);
      const keyMatch = rest.match(/^([A-Za-z_][A-Za-z0-9_]*)/);
      if (!keyMatch) {
        while (i < text.length && !/\s/.test(text[i])) i += 1;
        continue;
      }

      const name = keyMatch[1];
      i += name.length;

      if (text[i] !== '=') {
        pairs.push({ name, value: '', hasValue: false, line: seg.line });
        while (i < text.length && !/\s/.test(text[i])) i += 1;
        continue;
      }

      i += 1; // skip '='
      const valStart = i;
      let quote = null;

      while (i < text.length) {
        const ch = text[i];
        if (ch === escapeChar && quote !== "'" && i + 1 < text.length) {
          i += 2;
          continue;
        }
        if (quote) {
          if (ch === quote) quote = null;
        } else if (ch === '"' || ch === "'") {
          quote = ch;
        } else if (/\s/.test(ch)) {
          break;
        }
        i += 1;
      }

      pairs.push({
        name,
        value: text.slice(valStart, i),
        hasValue: true,
        line: seg.line,
      });
    }
  }

  return pairs;
}

function extractEnvArgPairs(keyword, segments, escapeChar) {
  const firstIdx = segments.findIndex((s) => s.text.trim().length > 0);
  if (firstIdx === -1) return [];

  if (keyword === 'ENV') {
    const firstTrimmed = segments[firstIdx].text.trim();
    if (/^[A-Za-z_][A-Za-z0-9_]*(?:\s|$)/.test(firstTrimmed)) {
      const legacyMatch = firstTrimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)(?:\s+(.*))?$/);
      if (legacyMatch) {
        const tailParts = [legacyMatch[2] || ''];
        for (let k = firstIdx + 1; k < segments.length; k += 1) {
          if (segments[k].text.trim()) tailParts.push(segments[k].text.trim());
        }
        const value = tailParts.filter(Boolean).join(' ').trim();
        return [
          {
            name: legacyMatch[1],
            value,
            hasValue: value.length > 0,
            line: segments[firstIdx].line,
          },
        ];
      }
    }
  }

  return scanKeyValueSegments(segments, escapeChar);
}

function parseFromInstruction(inst) {
  const joined = inst.segments
    .map((s) => s.text)
    .join(' ')
    .trim();
  const tokens = joined.split(/\s+/).filter(Boolean);
  let idx = 0;

  while (idx < tokens.length && tokens[idx].startsWith('--')) {
    idx += 1;
  }

  if (idx >= tokens.length) return null;

  const imageRef = tokens[idx];
  let alias = null;
  if (tokens[idx + 1] && tokens[idx + 1].toUpperCase() === 'AS' && tokens[idx + 2]) {
    alias = tokens[idx + 2];
  }

  return { imageRef, alias };
}

function isPinnedImageRef(imageRef) {
  if (SHA256_DIGEST_REGEX.test(imageRef)) return true;
  const atIdx = imageRef.indexOf('@');
  const withoutDigest = atIdx === -1 ? imageRef : imageRef.slice(0, atIdx);
  const lastSegment = withoutDigest.slice(withoutDigest.lastIndexOf('/') + 1);
  const colonIdx = lastSegment.indexOf(':');
  if (colonIdx === -1) return false;
  const tag = lastSegment.slice(colonIdx + 1);
  return Boolean(tag) && tag.toLowerCase() !== 'latest';
}

function detectEscapeChar(content) {
  const firstLine = String(content || '').split(/\r?\n/, 1)[0] || '';
  const match = firstLine.match(/^#\s*escape\s*=\s*([\\`])\s*$/i);
  return match ? match[1] : '\\';
}

function auditDockerfileContent(filePath, content, findings) {
  const escapeChar = detectEscapeChar(content);
  const instructions = parseInstructions(content, escapeChar);
  const stageAliases = new Set();
  const stages = [];

  for (const inst of instructions) {
    if (inst.keyword === 'FROM') {
      const parsedFrom = parseFromInstruction(inst);
      if (!parsedFrom) continue;

      const { imageRef, alias } = parsedFrom;
      stages.push({ fromLine: inst.startLine, alias, users: [] });

      const lowerImage = imageRef.toLowerCase();
      const isStageAlias = stageAliases.has(lowerImage);
      const isScratch = lowerImage === 'scratch';
      const hasVariable = VAR_REF_REGEX.test(imageRef);

      if (!isStageAlias && !isScratch && !hasVariable && !isPinnedImageRef(imageRef)) {
        findings.push({
          type: 'unpinned-base-image',
          path: filePath,
          line: inst.startLine,
          severity: 'high',
          reason: `Dockerfile "${filePath}" uses unpinned base image "${imageRef}" without an explicit version tag or @sha256 digest.`,
          remediation:
            'Pin the base image to an immutable @sha256 digest (e.g. `FROM image:version@sha256:<digest>`) or an explicit non-latest version tag.',
        });
      }

      if (alias) {
        stageAliases.add(alias.toLowerCase());
      }
      continue;
    }

    if (inst.keyword === 'USER') {
      const spec = inst.segments
        .map((s) => s.text)
        .join(' ')
        .trim();
      if (stages.length > 0 && spec) {
        stages[stages.length - 1].users.push({ spec, line: inst.startLine });
      }
      continue;
    }

    if (inst.keyword === 'ENV' || inst.keyword === 'ARG') {
      const pairs = extractEnvArgPairs(inst.keyword, inst.segments, escapeChar);
      for (const pair of pairs) {
        if (!pair.hasValue || !SECRET_NAME_REGEX.test(pair.name)) continue;
        const unquoted = unquoteValue(pair.value);
        if (!unquoted || VAR_ONLY_VALUE_REGEX.test(unquoted)) continue;

        findings.push({
          type: 'secret-in-env',
          path: filePath,
          line: pair.line,
          severity: 'critical',
          reason: `Dockerfile "${filePath}" defines sensitive ${inst.keyword} variable "${pair.name}" with a hardcoded literal value.`,
          remediation: `Remove the literal value for "${pair.name}" from the Dockerfile and pass it at runtime or via BuildKit secrets (--mount=type=secret).`,
        });
      }
    }
  }

  if (stages.length > 0) {
    const finalStage = stages[stages.length - 1];
    if (finalStage.users.length === 0) {
      findings.push({
        type: 'root-user',
        path: filePath,
        line: finalStage.fromLine,
        severity: 'high',
        reason: `Dockerfile "${filePath}" final stage does not set a non-root USER instruction and defaults to root.`,
        remediation:
          'Add a dedicated non-root USER instruction (e.g. `USER node` or `USER 1000:1000`) in the final stage.',
      });
    } else {
      const lastUser = finalStage.users[finalStage.users.length - 1];
      const userName = lastUser.spec
        .trim()
        .split(/\s+/)[0]
        .replace(/^['"]|['"]$/g, '')
        .split(':')[0]
        .trim()
        .toLowerCase();

      if (userName === 'root' || userName === '0') {
        findings.push({
          type: 'root-user',
          path: filePath,
          line: lastUser.line,
          severity: 'high',
          reason: `Dockerfile "${filePath}" final stage sets USER to "${userName}", running the container with root privileges.`,
          remediation:
            'Switch to a dedicated non-root user (e.g. `USER node` or `USER 1000:1000`) before the container entrypoint.',
        });
      }
    }
  }
}

/**
 * Audit Dockerfiles for least-privilege hardening issues (root user, unpinned base image, secrets in ENV/ARG).
 *
 * @param {object} [options]
 * @param {Array<{path: string, content: string}>} [options.files]
 * @returns {object}
 */
export function auditDockerfileHardening(options = {}) {
  const { files = [] } = options;
  const findings = [];
  let scannedFilesCount = 0;

  for (const file of files) {
    const filePath = file?.path || '';
    if (!isDockerfilePath(filePath)) continue;

    scannedFilesCount += 1;
    const content = String(file?.content || '');
    if (!content.trim()) continue;

    auditDockerfileContent(filePath, content, findings);
  }

  const status = findings.length === 0 ? 'hardened' : 'dockerfile-risk';

  return {
    status,
    scannedFilesCount,
    findingsCount: findings.length,
    findings,
    summary:
      status === 'hardened'
        ? `All ${scannedFilesCount} Dockerfile(s) pass least-privilege hardening checks.`
        : `Detected ${findings.length} Dockerfile hardening risk(s) across ${scannedFilesCount} Dockerfile(s).`,
  };
}
