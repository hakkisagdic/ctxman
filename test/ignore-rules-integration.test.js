import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Scanner } from '../lib/core/Scanner.js';
import { FileWatcher } from '../lib/watch/FileWatcher.js';
import { IncrementalAnalyzer } from '../lib/watch/IncrementalAnalyzer.js';
import TokenCalculator from '../lib/analyzers/token-calculator.js';
import { scaled, scaledAt, timeoutScale } from './helpers/load-scale.js';

describe('watch timeout scaling', () => {
  it('keeps the 5 s limit at load factor 1', () => {
    expect(scaledAt(5000, { env: {}, load: 0, cpuCount: 1 })).toBe(5000);
  });

  it('scales the 5 s limit by the factory slowness setting', () => {
    expect(scaledAt(5000, { env: { FAB_TEST_SLOW: '8' }, load: 0, cpuCount: 1 })).toBe(40_000);
  });

  it('caps the load-derived factor', () => {
    expect(scaledAt(5000, { env: {}, load: 100, cpuCount: 1 })).toBe(30_000);
  });

  it('uses the live factor that vitest.config.js also applies', () => {
    expect(scaled(5000)).toBe(Math.ceil(5000 * timeoutScale()));
  });
});

// Real files on disk: Scanner and FileWatcher both go through GitIgnoreParser,
// whose include mode needs to stat the path it is given.
describe('ignore rules on a real project', () => {
  let root;

  const write = (relativePath, content = 'export const x = 1;\n') => {
    const filePath = path.join(root, relativePath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content);
  };

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'ctxman-ignore-'));
    write('src/app.js');
    write('src/lib/util.js');
    write('docs/guide.md', '# Guide\n');
    write('build/out.js');
    fs.writeFileSync(path.join(root, '.gitignore'), 'build/\n');
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  const scannedPaths = () =>
    new Scanner(root)
      .scan()
      .map((file) => file.relativePath.split(path.sep).join('/'))
      .sort();

  it('Scanner applies .gitignore', () => {
    expect(scannedPaths()).toEqual(['docs/guide.md', 'src/app.js', 'src/lib/util.js']);
  });

  it('Scanner honours .contextinclude, with ** reaching nested directories', () => {
    fs.writeFileSync(path.join(root, '.contextinclude'), 'src/**\n');

    expect(scannedPaths()).toEqual(['src/app.js', 'src/lib/util.js']);
  });

  it('TokenCalculator counts .gitignore and .contextignore exclusions separately', () => {
    fs.writeFileSync(path.join(root, '.contextignore'), 'docs/\n');
    const calculator = new TokenCalculator(root);

    calculator.analyze();

    expect(calculator.stats.ignoredFiles).toBe(1); // build/out.js
    expect(calculator.stats.calculatorIgnoredFiles).toBe(1); // docs/guide.md
  });

  it('FileWatcher.shouldIgnore applies the same rules, including for deleted files', () => {
    fs.writeFileSync(path.join(root, '.contextinclude'), 'src/**\n');
    const watcher = new FileWatcher(root);

    expect(watcher.shouldIgnore(path.join('src', 'app.js'))).toBe(false);
    expect(watcher.shouldIgnore(path.join('docs', 'guide.md'))).toBe(true);
    expect(watcher.shouldIgnore(path.join('build', 'out.js'))).toBe(true);
    expect(watcher.shouldIgnore(path.join('src', 'gone.js'))).toBe(false);
  });

  it('FileWatcher.shouldIgnore skips node_modules and build output without a .gitignore', () => {
    fs.rmSync(path.join(root, '.gitignore'));
    const watcher = new FileWatcher(root);

    expect(watcher.shouldIgnore(path.join('node_modules', 'pkg', 'index.js'))).toBe(true);
    expect(watcher.shouldIgnore(path.join('dist', 'bundle.js'))).toBe(true);
    expect(watcher.shouldIgnore(path.join('src', 'app.js'))).toBe(false);
  });

  it(
    'watch mode analyzes a changed file end to end',
    async () => {
      const watcher = new FileWatcher(root, { debounce: 50 });
      const analyzer = new IncrementalAnalyzer();

      watcher.start();
      let pokeTimer = null;
      let deadlineTimer = null;
      const cleanupTimers = () => {
        if (pokeTimer) {
          clearInterval(pokeTimer);
          pokeTimer = null;
        }
        if (deadlineTimer) {
          clearTimeout(deadlineTimer);
          deadlineTimer = null;
        }
      };

      try {
        const timeoutMs = scaled(5000);
        let attempts = 0;
        const completed = new Promise((resolve, reject) => {
          const triggerChange = () => {
            attempts += 1;
            write('src/app.js', `export const x = 2;\nexport const y = ${attempts};\n`);
          };
          analyzer.on('analysis:complete', (ev) => {
            if (ev.file.split(path.sep).join('/') === 'src/app.js' && ev.analysis.lines >= 2) {
              cleanupTimers();
              resolve(ev);
            }
          });
          analyzer.on('analysis:error', (event) => {
            cleanupTimers();
            reject(event.error);
          });
          watcher.on('file:changed', (event) => {
            if (event.relativePath.split(path.sep).join('/') === 'src/app.js' && attempts > 0) {
              if (pokeTimer) {
                clearInterval(pokeTimer);
                pokeTimer = null;
              }
            }
            analyzer.analyzeChange(event);
          });
          deadlineTimer = setTimeout(() => {
            cleanupTimers();
            reject(new Error(`no analysis within ${timeoutMs} ms`));
          }, timeoutMs);
          triggerChange();
          // Retry writes until fs.watch (FSEvents on macOS) observes a change, avoiding a fixed startup sleep
          pokeTimer = setInterval(triggerChange, 250);
        });

        const event = await completed;
        expect(event.file.split(path.sep).join('/')).toBe('src/app.js');
        expect(event.analysis.tokens).toBeGreaterThan(0);
      } finally {
        cleanupTimers();
        watcher.stop();
      }
    },
    scaled(30_000)
  );
});
