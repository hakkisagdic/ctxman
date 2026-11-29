import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { auditDockerfileHardening, auditSsrfEgressSafety } from '../index.js';

describe('F20-3: auditDockerfileHardening', () => {
  describe('unpinned base image and missing USER (Acceptance 1)', () => {
    it('flags FROM node:latest and missing USER as dockerfile-risk', () => {
      const report = auditDockerfileHardening({
        files: [
          {
            path: 'Dockerfile',
            content: 'FROM node:latest\nRUN echo hi\n',
          },
        ],
      });

      expect(report.status).toBe('dockerfile-risk');
      expect(report.scannedFilesCount).toBe(1);
      expect(report.findingsCount).toBe(2);
      expect(report.findings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'unpinned-base-image',
            path: 'Dockerfile',
            line: 1,
            severity: 'high',
          }),
          expect.objectContaining({
            type: 'root-user',
            path: 'Dockerfile',
            line: 1,
            severity: 'high',
          }),
        ])
      );
    });

    it('flags FROM image with no tag', () => {
      const report = auditDockerfileHardening({
        files: [
          {
            path: 'Dockerfile',
            content: 'FROM node\nUSER node\n',
          },
        ],
      });

      expect(report.status).toBe('dockerfile-risk');
      expect(report.findingsCount).toBe(1);
      expect(report.findings[0]).toMatchObject({
        type: 'unpinned-base-image',
        path: 'Dockerfile',
        line: 1,
        severity: 'high',
      });
    });

    it('treats registry port without tag as unpinned and registry port with tag as pinned', () => {
      const unpinned = auditDockerfileHardening({
        files: [
          {
            path: 'Dockerfile',
            content: 'FROM registry.example.com:5000/myorg/app\nUSER node\n',
          },
        ],
      });
      expect(unpinned.status).toBe('dockerfile-risk');
      expect(unpinned.findingsCount).toBe(1);
      expect(unpinned.findings[0].type).toBe('unpinned-base-image');

      const pinned = auditDockerfileHardening({
        files: [
          {
            path: 'Dockerfile',
            content: 'FROM registry.example.com:5000/myorg/app:1.2.3\nUSER node\n',
          },
        ],
      });
      expect(pinned.status).toBe('hardened');
      expect(pinned.findingsCount).toBe(0);
    });
  });

  describe('pinned digest and non-root user (Acceptance 2)', () => {
    it('returns hardened when pinned with @sha256 digest and non-root USER', () => {
      const digest = 'a'.repeat(64);
      const report = auditDockerfileHardening({
        files: [
          {
            path: 'Dockerfile',
            content: `FROM node:22.4.0@sha256:${digest}\nENV NODE_ENV=production\nUSER node\n`,
          },
        ],
      });

      expect(report.status).toBe('hardened');
      expect(report.findingsCount).toBe(0);
      expect(report.findings).toEqual([]);
    });

    it('accepts digest without tag and scratch base image with non-root UID', () => {
      const digest = 'b'.repeat(64);
      const report = auditDockerfileHardening({
        files: [
          {
            path: 'Dockerfile.digest',
            content: `FROM node@sha256:${digest}\nUSER node\n`,
          },
          {
            path: 'scratch.dockerfile',
            content: 'FROM scratch\nUSER 1000\n',
          },
        ],
      });

      expect(report.status).toBe('hardened');
      expect(report.scannedFilesCount).toBe(2);
      expect(report.findingsCount).toBe(0);
    });
  });

  describe('secrets in ENV and ARG (Acceptance 3)', () => {
    it('flags ENV API_TOKEN literal without copying its value anywhere in the report', () => {
      const report = auditDockerfileHardening({
        files: [
          {
            path: 'Dockerfile',
            content: 'FROM node:22-alpine\nENV API_TOKEN=abc123xyz\nUSER node\n',
          },
        ],
      });

      expect(report.status).toBe('dockerfile-risk');
      expect(report.findingsCount).toBe(1);
      expect(report.findings[0]).toMatchObject({
        type: 'secret-in-env',
        path: 'Dockerfile',
        line: 2,
        severity: 'critical',
      });
      expect(report.findings[0].reason).toContain('API_TOKEN');
      expect(JSON.stringify(report)).not.toContain('abc123xyz');
    });

    it('detects PASSWORD, SECRET, TOKEN, API_KEY, PRIVATE_KEY across ENV/ARG, legacy syntax, quotes, and continuations', () => {
      const secrets = [
        'hunter2pass',
        'super-secret-value',
        'sk-live-secret-999',
        'priv-key-material',
        'tok_hidden_42',
      ];
      const content = [
        'FROM node:22-alpine',
        `ARG DB_PASSWORD=${secrets[0]}`,
        `ENV JWT_SECRET="${secrets[1]}"`,
        `ENV OPENAI_API_KEY ${secrets[2]}`,
        `ENV SSH_PRIVATE_KEY=${secrets[3]}`,
        'ENV NODE_ENV=production \\',
        `    AUTH_TOKEN=${secrets[4]}`,
        'USER node',
      ].join('\n');

      const report = auditDockerfileHardening({
        files: [{ path: 'Dockerfile', content }],
      });

      expect(report.status).toBe('dockerfile-risk');
      expect(report.findingsCount).toBe(5);
      expect(report.findings.every((f) => f.type === 'secret-in-env')).toBe(true);
      expect(report.findings.every((f) => f.severity === 'critical')).toBe(true);

      const linesByVar = new Map([
        ['DB_PASSWORD', 2],
        ['JWT_SECRET', 3],
        ['OPENAI_API_KEY', 4],
        ['SSH_PRIVATE_KEY', 5],
        ['AUTH_TOKEN', 7],
      ]);
      for (const [varName, expectedLine] of linesByVar.entries()) {
        const finding = report.findings.find((f) => f.reason.includes(varName));
        expect(finding, `Missing finding for ${varName}`).toBeDefined();
        expect(finding.line).toBe(expectedLine);
      }

      const serialized = JSON.stringify(report);
      for (const secretVal of secrets) {
        expect(serialized).not.toContain(secretVal);
      }
    });

    it('ignores ARG without value, empty values, and variable-only references', () => {
      const content = [
        'FROM node:22-alpine',
        'ARG API_TOKEN',
        'ARG DB_PASSWORD=',
        'ENV JWT_SECRET=""',
        'ENV API_TOKEN=${API_TOKEN}',
        'ENV AUTH_TOKEN=$AUTH_TOKEN',
        'USER node',
      ].join('\n');

      const report = auditDockerfileHardening({
        files: [{ path: 'Dockerfile', content }],
      });

      expect(report.status).toBe('hardened');
      expect(report.findingsCount).toBe(0);
    });
  });

  describe('variable base images (Acceptance 4)', () => {
    it('skips FROM images containing variable references', () => {
      const report = auditDockerfileHardening({
        files: [
          {
            path: 'Dockerfile',
            content: 'ARG BASE=node:22\nFROM ${BASE}\nUSER app\n',
          },
          {
            path: 'Dockerfile.templated',
            content: 'ARG NODE_VERSION=22\nFROM node:${NODE_VERSION}-alpine\nUSER node\n',
          },
        ],
      });

      expect(report.status).toBe('hardened');
      expect(report.findingsCount).toBe(0);
    });
  });

  describe('multi-stage builds and USER transitions (Acceptance 5)', () => {
    it('ignores root USER in earlier stages when the final stage sets a non-root USER', () => {
      const content = [
        'FROM node:22-alpine AS build',
        'USER root',
        'RUN npm ci',
        'FROM node:22-alpine',
        'COPY --from=build /app /app',
        'USER app',
      ].join('\n');

      const report = auditDockerfileHardening({
        files: [{ path: 'Dockerfile', content }],
      });

      expect(report.status).toBe('hardened');
      expect(report.findingsCount).toBe(0);
    });

    it('treats FROM <stage-alias> as a stage reference rather than an unpinned image', () => {
      const content = [
        'FROM --platform=linux/amd64 node:22-alpine AS build',
        'FROM build',
        'USER app',
      ].join('\n');

      const report = auditDockerfileHardening({
        files: [{ path: 'Dockerfile', content }],
      });

      expect(report.status).toBe('hardened');
      expect(report.findingsCount).toBe(0);
    });

    it('flags root and 0 in final stage USER and tracks last USER transition', () => {
      for (const userSpec of ['USER root', 'USER 0', 'USER root:root', 'USER 0:1000']) {
        const report = auditDockerfileHardening({
          files: [
            {
              path: 'Dockerfile',
              content: `FROM node:22-alpine\n${userSpec}\n`,
            },
          ],
        });
        expect(report.status, `Expected risk for ${userSpec}`).toBe('dockerfile-risk');
        expect(report.findingsCount).toBe(1);
        expect(report.findings[0]).toMatchObject({
          type: 'root-user',
          line: 2,
          severity: 'high',
        });
      }

      const dropPriv = auditDockerfileHardening({
        files: [
          {
            path: 'Dockerfile',
            content: 'FROM node:22-alpine\nUSER root\nRUN echo setup\nUSER app\n',
          },
        ],
      });
      expect(dropPriv.status).toBe('hardened');
      expect(dropPriv.findingsCount).toBe(0);

      const escalatePriv = auditDockerfileHardening({
        files: [
          {
            path: 'Dockerfile',
            content: 'FROM node:22-alpine\nUSER app\nRUN echo ok\nUSER root\n',
          },
        ],
      });
      expect(escalatePriv.status).toBe('dockerfile-risk');
      expect(escalatePriv.findingsCount).toBe(1);
      expect(escalatePriv.findings[0]).toMatchObject({
        type: 'root-user',
        line: 4,
        severity: 'high',
      });
    });
  });

  describe('file filtering and empty inputs', () => {
    it('scans Dockerfile, Dockerfile.*, and *.dockerfile while ignoring non-Dockerfiles', () => {
      const report = auditDockerfileHardening({
        files: [
          { path: 'Dockerfile', content: 'FROM node:22-alpine\nUSER node\n' },
          { path: 'deploy/Dockerfile', content: 'FROM node:22-alpine\nUSER node\n' },
          { path: 'Dockerfile.prod', content: 'FROM node:22-alpine\nUSER node\n' },
          { path: 'docker/Dockerfile.ci', content: 'FROM node:22-alpine\nUSER node\n' },
          { path: 'app.dockerfile', content: 'FROM node:22-alpine\nUSER node\n' },
          { path: 'services/web.dockerfile', content: 'FROM node:22-alpine\nUSER node\n' },
          { path: 'src/index.js', content: 'FROM node:latest\n' },
          { path: 'README.md', content: 'FROM node:latest\n' },
          { path: 'DockerfileHelper.js', content: 'ENV API_TOKEN=abc\n' },
          { path: 'docker-compose.yml', content: 'image: node:latest\n' },
        ],
      });

      expect(report.status).toBe('hardened');
      expect(report.scannedFilesCount).toBe(6);
      expect(report.findingsCount).toBe(0);
    });

    it('handles empty options and empty files array', () => {
      expect(auditDockerfileHardening()).toMatchObject({
        status: 'hardened',
        scannedFilesCount: 0,
        findingsCount: 0,
        findings: [],
      });
      expect(auditDockerfileHardening({ files: [] })).toMatchObject({
        status: 'hardened',
        scannedFilesCount: 0,
        findingsCount: 0,
        findings: [],
      });
    });
  });

  describe('Class sweep: report and finding shape', () => {
    it('matches the top-level report keys of auditSsrfEgressSafety', () => {
      const dockerReport = auditDockerfileHardening({ files: [] });
      const ssrfReport = auditSsrfEgressSafety({ files: [] });

      expect(Object.keys(dockerReport)).toEqual(Object.keys(ssrfReport));
    });

    it('produces exact finding keys on every finding', () => {
      const report = auditDockerfileHardening({
        files: [
          {
            path: 'Dockerfile',
            content: 'FROM node:latest\nENV API_TOKEN=secret123\n',
          },
        ],
      });

      expect(report.findingsCount).toBe(3);
      for (const finding of report.findings) {
        expect(Object.keys(finding)).toEqual([
          'type',
          'path',
          'line',
          'severity',
          'reason',
          'remediation',
        ]);
      }
    });
  });

  describe('repository Dockerfile', () => {
    it('passes hardening checks on the repository Dockerfile', () => {
      const content = fs.readFileSync(path.resolve('Dockerfile'), 'utf8');
      const report = auditDockerfileHardening({
        files: [{ path: 'Dockerfile', content }],
      });

      expect(report.status).toBe('hardened');
      expect(report.findingsCount).toBe(0);
    });
  });
});
