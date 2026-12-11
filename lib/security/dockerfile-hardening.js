/**
 * Faz 20 (F20-3): Container & Dockerfile least-privilege auditor.
 * Pure function over `{ files: [{ path, content }] }`. Detects a root final user,
 * unpinned base images and secrets embedded in ENV/ARG. Secret values are never
 * copied into the report, only the variable name.
 */
const SECRET_NAME = /PASSWORD|SECRET|TOKEN|API_KEY|PRIVATE_KEY/i;

function isDockerfile(path) {
  const base = String(path || '')
    .split(/[\\/]/)
    .pop();
  return /^Dockerfile(\..+)?$/.test(base) || /\.dockerfile$/i.test(base);
}

/** Join `\` continuations and drop comments; keep the first physical line number. */
function logicalLines(content) {
  const out = [];
  let current = null;
  String(content)
    .split(/\r?\n/)
    .forEach((raw, i) => {
      const trimmed = raw.trim();
      if (current === null && (trimmed === '' || trimmed.startsWith('#'))) return;
      if (current !== null && trimmed.startsWith('#')) return;
      if (current === null) current = { line: i + 1, text: '' };
      if (trimmed.endsWith('\\')) {
        current.text += `${trimmed.slice(0, -1)} `;
      } else {
        current.text += trimmed;
        out.push(current);
        current = null;
      }
    });
  if (current) out.push(current);
  return out;
}

function splitWords(text) {
  const words = [];
  const re = /(?:[^\s"']+|"[^"]*"|'[^']*')+/g;
  let m;
  while ((m = re.exec(text)) !== null) words.push(m[0]);
  return words;
}

function unquote(value) {
  return value.replace(/^(["'])(.*)\1$/, '$2');
}

/** Returns [{ name, value }] for an ENV or ARG argument string. */
function parseAssignments(args) {
  const words = splitWords(args);
  if (words.length === 0) return [];
  if (words[0].includes('=')) {
    return words
      .filter((w) => w.includes('='))
      .map((w) => {
        const idx = w.indexOf('=');
        return { name: w.slice(0, idx), value: unquote(w.slice(idx + 1)) };
      });
  }
  // legacy form: ENV NAME value with spaces
  return [{ name: words[0], value: unquote(words.slice(1).join(' ')) }];
}

function isLiteralValue(value) {
  const v = value.trim();
  if (v === '') return false;
  if (/^\$\{[^}]*\}$/.test(v) || /^\$[A-Za-z_][A-Za-z0-9_]*$/.test(v)) return false;
  return true;
}

function parseFrom(args) {
  const words = splitWords(args).filter((w) => !w.startsWith('--'));
  const image = words[0] || '';
  const asIdx = words.findIndex((w, i) => i > 0 && w.toLowerCase() === 'as');
  const alias = asIdx > 0 ? words[asIdx + 1] : null;
  return { image, alias };
}

function isUnpinned(image) {
  if (image.includes('@sha256:')) return false;
  const lastSegment = image.split('/').pop();
  const colon = lastSegment.indexOf(':');
  if (colon === -1) return true;
  return lastSegment.slice(colon + 1) === 'latest';
}

function auditOne(path, content, findings) {
  const aliases = new Set();
  let lastFromLine = 0;
  let finalUser = null; // { value, line } for the current (last seen) stage
  let hasStage = false;

  for (const { line, text } of logicalLines(content)) {
    const m = /^(\w+)\s*(.*)$/.exec(text);
    if (!m) continue;
    const instr = m[1].toUpperCase();
    const args = m[2];

    if (instr === 'FROM') {
      hasStage = true;
      lastFromLine = line;
      finalUser = null;
      const { image, alias } = parseFrom(args);
      const skip =
        !image ||
        image.includes('$') ||
        image.toLowerCase() === 'scratch' ||
        aliases.has(image.toLowerCase());
      if (!skip && isUnpinned(image)) {
        findings.push({
          type: 'unpinned-base-image',
          path,
          line,
          severity: 'high',
          reason: `Base image "${image}" in "${path}" has no tag or uses "latest" and no @sha256 digest, so builds are not reproducible.`,
          remediation:
            'Pin the base image to a specific version tag and, ideally, an immutable digest (image:1.2.3@sha256:...).',
        });
      }
      if (alias) aliases.add(alias.toLowerCase());
    } else if (instr === 'USER') {
      finalUser = { value: splitWords(args)[0] || '', line };
    } else if (instr === 'ENV' || instr === 'ARG') {
      for (const { name, value } of parseAssignments(args)) {
        if (SECRET_NAME.test(name) && isLiteralValue(value)) {
          findings.push({
            type: 'secret-in-env',
            path,
            line,
            severity: 'critical',
            reason: `${instr} variable ${name} in "${path}" has a hard-coded secret value; the value is baked into the image layers.`,
            remediation:
              'Remove the literal value. Pass secrets at runtime or use BuildKit secret mounts (RUN --mount=type=secret).',
          });
        }
      }
    }
  }

  if (!hasStage) return;
  const user = finalUser ? finalUser.value.split(':')[0].toLowerCase() : null;
  if (finalUser === null || user === 'root' || user === '0') {
    findings.push({
      type: 'root-user',
      path,
      line: finalUser ? finalUser.line : lastFromLine,
      severity: 'high',
      reason: finalUser
        ? `Final image in "${path}" runs as root (USER ${finalUser.value}).`
        : `Final stage in "${path}" has no USER instruction, so the container runs as root.`,
      remediation:
        'Create an unprivileged user and switch to it with a final USER instruction (for example USER node).',
    });
  }
}

export function auditDockerfileHardening(options = {}) {
  const { files = [] } = options;
  const findings = [];

  for (const file of files) {
    const path = file.path || 'Dockerfile';
    if (!isDockerfile(path)) continue;
    const content = String(file.content || '');
    if (!content.trim()) continue;
    auditOne(path, content, findings);
  }

  const status = findings.length === 0 ? 'hardened' : 'dockerfile-risk';

  return {
    status,
    scannedFilesCount: files.length,
    findingsCount: findings.length,
    findings,
    summary:
      status === 'hardened'
        ? `No Dockerfile hardening issues detected across ${files.length} file(s).`
        : `Detected ${findings.length} Dockerfile hardening issue(s) across ${files.length} file(s).`,
  };
}
