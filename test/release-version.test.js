import { describe, it, expect } from 'vitest';
import fs from 'fs';

const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const { version } = JSON.parse(read('package.json'));

describe('release version', () => {
  it('package.json, package-lock.json ve iki README aynı sürümü söyler', () => {
    const lock = JSON.parse(read('package-lock.json'));
    expect(lock.version).toBe(version);
    expect(lock.packages[''].version).toBe(version);

    for (const rel of ['README.md', 'README-tr.md']) {
      expect(/^\*\*v(\d+\.\d+\.\d+)\*\*/m.exec(read(rel))?.[1], rel).toBe(version);
    }
  });

  // release.yml takes the release notes from this section and fails without it
  it('CHANGELOG.md package.json sürümünün dolu bir bölümünü taşır', () => {
    const lines = read('CHANGELOG.md').split('\n');
    const start = lines.findIndex((line) => line.startsWith(`## [${version}]`));
    expect(start).toBeGreaterThan(-1);

    const rest = lines.slice(start + 1);
    const end = rest.findIndex((line) => line.startsWith('## ['));
    const section = end === -1 ? rest : rest.slice(0, end);
    expect(section.join('').trim()).not.toBe('');
  });

  it('kurulum kılavuzu yayımlanmamış brew tap komutu vermez', () => {
    expect(read('docs/INSTALLATION-GUIDE.md')).not.toContain('brew tap hakkisagdic/ctxman');
  });
});
