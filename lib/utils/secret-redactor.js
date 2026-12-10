import fs from 'fs';
import path from 'path';

/**
 * Secret & KVKK/BDDK PII Redaction
 * Masks credentials and regulated Turkish/Global PII before file contents are exported for an LLM.
 *
 * Only high-precision patterns (fixed prefixes, documented formats, or algorithmic checksums
 * such as TCKN mod-10/mod-11 and Credit Card Luhn): a false positive silently changes the code
 * the model sees, so generic heuristics are deliberately left out.
 */

const SECRET_PATTERNS = [
  {
    type: 'private-key',
    regex:
      /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?-----END (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/g,
  },
  {
    type: 'private-key',
    regex: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----[\s\S]*/g,
  },
  { type: 'aws-access-key-id', regex: /\b(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}\b/g },
  {
    type: 'github-token',
    regex: /\b(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{22,255})\b/g,
  },
  { type: 'gitlab-token', regex: /\bglpat-[A-Za-z0-9_-]{20,}/g },
  { type: 'slack-token', regex: /\bxox[abposr]-[A-Za-z0-9-]{10,}/g },
  { type: 'stripe-secret-key', regex: /\b[rs]k_live_[A-Za-z0-9]{20,}\b/g },
  { type: 'google-api-key', regex: /\bAIza[0-9A-Za-z_-]{35}(?![0-9A-Za-z_-])/g },
  { type: 'anthropic-api-key', regex: /\bsk-ant-[A-Za-z0-9_-]{20,}/g },
  // OpenAI keys embed the base64 of "OpenAI" (T3BlbkFJ)
  { type: 'openai-api-key', regex: /\bsk-[A-Za-z0-9_-]{20,}T3BlbkFJ[A-Za-z0-9_-]{20,}/g },
  { type: 'npm-token', regex: /\bnpm_[A-Za-z0-9]{36}\b/g },
];

/**
 * Validate an 11-digit Turkish Republic Identity Number (TCKN) using the official
 * NVI mod-10 / mod-11 checksum algorithm.
 * @param {string} value
 * @returns {boolean}
 */
export function isValidTCKN(value) {
  const str = String(value ?? '').trim();
  if (!/^[1-9]\d{10}$/.test(str)) return false;

  const digits = str.split('').map(Number);
  const oddSum = digits[0] + digits[2] + digits[4] + digits[6] + digits[8];
  const evenSum = digits[1] + digits[3] + digits[5] + digits[7];

  const tenth = (((oddSum * 7 - evenSum) % 10) + 10) % 10;
  if (digits[9] !== tenth) return false;

  const firstTenSum = digits.slice(0, 10).reduce((acc, d) => acc + d, 0);
  if (digits[10] !== firstTenSum % 10) return false;

  return true;
}

/**
 * Validate a 13–19 digit payment card number (Visa, Mastercard, Amex, Troy, etc.)
 * using the Luhn checksum algorithm.
 * @param {string} raw
 * @returns {boolean}
 */
export function isValidLuhn(raw) {
  const digitsOnly = String(raw ?? '').replace(/[\s-]/g, '');
  if (!/^\d{13,19}$/.test(digitsOnly)) return false;
  // Reject all-identical digits like 0000000000000000
  if (/^(\d)\1+$/.test(digitsOnly)) return false;

  let sum = 0;
  let shouldDouble = false;
  for (let i = digitsOnly.length - 1; i >= 0; i--) {
    let digit = digitsOnly.charCodeAt(i) - 48;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

/**
 * Redact KVKK / BDDK regulated PII (TR IBAN, TCKN, Credit Card, Email, TR Phone)
 * @param {string} text
 * @returns {{text: string, findings: string[]}}
 */
export function redactPII(text) {
  if (typeof text !== 'string') return { text, findings: [] };

  const findings = [];
  let redacted = text;

  // 1. TR IBAN (TR + 2 check digits + 22 alphanumeric/digits, optionally space-grouped)
  redacted = redacted.replace(/\bTR\d{2}(?:\s?\d{4}){5}\s?\d{2}\b/gi, () => {
    findings.push('TR_IBAN');
    return '[REDACTED:TR_IBAN]';
  });

  // 2. Credit Card numbers (13–19 digits with optional spaces or hyphens, Luhn-verified)
  redacted = redacted.replace(
    /\b(?:\d{4}(?:[\s-]?\d{4}){2,3}(?:[\s-]?\d{1,3})?|\d{4}[\s-]\d{6}[\s-]\d{4,5})\b/g,
    (match) => {
      if (!isValidLuhn(match)) return match;
      findings.push('CREDIT_CARD');
      return '[REDACTED:CREDIT_CARD]';
    }
  );

  // 3. Turkish National ID (TCKN) — 11 digits verified with mod-10 / mod-11 checksum
  redacted = redacted.replace(/\b[1-9]\d{10}\b/g, (match) => {
    if (!isValidTCKN(match)) return match;
    findings.push('TCKN');
    return '[REDACTED:TCKN]';
  });

  // 4. Turkish mobile phone numbers (+90 5xx xxx xx xx, 05xx xxx xx xx)
  redacted = redacted.replace(
    /(?:\+90|0090|\b0)[\s.-]*\(?5\d{2}\)?[\s.-]*\d{3}[\s.-]*\d{2}[\s.-]*\d{2}\b/g,
    () => {
      findings.push('TR_PHONE');
      return '[REDACTED:TR_PHONE]';
    }
  );

  // 5. Email addresses
  redacted = redacted.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, () => {
    findings.push('EMAIL');
    return '[REDACTED:EMAIL]';
  });

  return { text: redacted, findings };
}

/**
 * Replace known secret formats (and optionally KVKK/BDDK PII) with `[REDACTED:<type>]`
 * @param {string} text - Content to scan
 * @param {object} [options]
 * @param {boolean} [options.redactPII=false] - Also mask TCKN, TR_IBAN, CREDIT_CARD, EMAIL, TR_PHONE
 * @returns {{text: string, findings: string[]}} Redacted text and one entry per match
 */
export function redactSecrets(text, options = {}) {
  if (typeof text !== 'string') return { text, findings: [] };

  const findings = [];
  let redacted = text;

  for (const { type, regex } of SECRET_PATTERNS) {
    redacted = redacted.replace(regex, () => {
      findings.push(type);
      return `[REDACTED:${type}]`;
    });
  }

  if (options?.redactPII) {
    const piiResult = redactPII(redacted);
    redacted = piiResult.text;
    findings.push(...piiResult.findings);
  }

  return { text: redacted, findings };
}

/**
 * Resolve whether KVKK/BDDK PII masking is enabled for an export.
 * Precedence: CLI flag / explicit option > export policy > user config (~/.ctxman/config.json) > default true.
 * @param {object} [options]
 * @param {boolean} [options.cliValue]
 * @param {boolean} [options.policyValue]
 * @param {boolean} [options.configValue]
 * @returns {boolean}
 */
export function resolveRedactPII({ cliValue, policyValue, configValue } = {}) {
  if (typeof cliValue === 'boolean') return cliValue;
  if (typeof policyValue === 'boolean') return policyValue;
  if (typeof configValue === 'boolean') return configValue;
  if (configValue === undefined) {
    const home = process.env.HOME || process.env.USERPROFILE;
    if (home) {
      try {
        const parsed = JSON.parse(
          fs.readFileSync(path.join(home, '.ctxman', 'config.json'), 'utf8')
        );
        if (typeof parsed?.redactPII === 'boolean') return parsed.redactPII;
      } catch {
        // Missing or invalid user config falls through to default true
      }
    }
  }
  return true;
}

/**
 * Merge explicit `redactPII` settings across multiple workspace policies.
 * Stricter (`true`) wins over `false`; returns `undefined` if none set it explicitly.
 * @param {Array<{redactPIIExplicit?: boolean}|null|undefined>} [policies]
 * @returns {boolean|undefined}
 */
export function mergeRedactPIIPolicies(policies = []) {
  const explicit = policies
    .map((policy) => policy?.redactPIIExplicit)
    .filter((value) => typeof value === 'boolean');
  if (explicit.length === 0) return undefined;
  return explicit.some((value) => value === true);
}

/**
 * Apply secret masking and/or PII masking independently.
 * @param {string} text
 * @param {object} [options]
 * @param {boolean} [options.redactSecrets=true]
 * @param {boolean} [options.redactPII=true]
 * @returns {{text: string, findings: string[]}}
 */
export function applyRedaction(
  text,
  { redactSecrets: maskSecrets = true, redactPII: maskPII = true } = {}
) {
  if (typeof text !== 'string' || !text) {
    return { text, findings: [] };
  }
  if (maskSecrets) {
    return redactSecrets(text, { redactPII: Boolean(maskPII) });
  }
  if (maskPII) {
    return redactPII(text);
  }
  return { text, findings: [] };
}

/**
 * Recursively redact strings (and optionally object keys) in nested values without mutating input.
 * @template T
 * @param {T} value
 * @param {object} [options]
 * @param {boolean} [options.redactSecrets=true]
 * @param {boolean} [options.redactPII=true]
 * @param {boolean} [options.redactKeys=false]
 * @param {Object<string, number>|null} [counts=null]
 * @returns {T}
 */
export function redactDeep(value, options = {}, counts = null) {
  if (typeof value === 'string') {
    const { text, findings } = applyRedaction(value, options);
    if (counts) {
      for (const type of findings) counts[type] = (counts[type] || 0) + 1;
    }
    return text;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactDeep(item, options, counts));
  }
  if (value && typeof value === 'object') {
    const redactKeys = Boolean(options?.redactKeys);
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        redactKeys ? applyRedaction(key, options).text : key,
        redactDeep(item, options, counts),
      ])
    );
  }
  return value;
}

/**
 * Mask git author email metadata while preserving normal author names.
 * Only masks email addresses inside `name`; masks `email` completely.
 * @param {{name?: string|null, email?: string|null}} [author]
 * @param {object} [options]
 * @param {boolean} [options.redactPII]
 * @param {boolean} [options.policyValue]
 * @param {boolean} [options.configValue]
 * @returns {{name: string|null|undefined, email: string|null|undefined}}
 */
export function redactGitAuthor(author = {}, options = {}) {
  const maskPII = resolveRedactPII({
    cliValue: options.redactPII,
    policyValue: options.policyValue,
    configValue: options.configValue,
  });
  let name = author?.name;
  let email = author?.email;
  if (!maskPII) {
    return { name, email };
  }
  if (typeof name === 'string' && name) {
    name = name.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[REDACTED:EMAIL]');
  }
  if (typeof email === 'string' && email) {
    let masked = redactPII(email).text;
    if (masked.includes('@')) masked = '[REDACTED:EMAIL]';
    email = masked;
  }
  return { name, email };
}

/**
 * Mask secrets and/or KVKK/BDDK PII in a file path or directory string emitted to exports.
 * Never alters paths on disk; only formats paths written to stdout or export artifacts.
 * @param {string} filePath
 * @param {object} [options]
 * @param {boolean} [options.redactSecrets=false]
 * @param {boolean} [options.redactPII=true]
 * @returns {{text: string, findings: string[]}}
 */
export function redactPath(
  filePath,
  { redactSecrets: maskSecrets = false, redactPII: maskPII = true } = {}
) {
  if (typeof filePath !== 'string' || !filePath) {
    return { text: filePath, findings: [] };
  }
  return applyRedaction(filePath, {
    redactSecrets: Boolean(maskSecrets),
    redactPII: Boolean(maskPII),
  });
}

/**
 * Format redaction counts for console output, e.g. "2 aws-access-key-id, 1 private-key"
 * @param {Object<string, number>} counts - Matches per secret type
 * @returns {string}
 */
export function formatRedactionSummary(counts) {
  return Object.entries(counts)
    .map(([type, count]) => `${count} ${type}`)
    .join(', ');
}

export default {
  redactSecrets,
  redactPII,
  resolveRedactPII,
  mergeRedactPIIPolicies,
  applyRedaction,
  redactDeep,
  redactGitAuthor,
  redactPath,
  isValidTCKN,
  isValidLuhn,
  formatRedactionSummary,
};
