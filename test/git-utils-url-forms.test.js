import { describe, it, expect } from 'vitest';
import GitUtils from '../lib/utils/git-utils.js';

describe('GitUtils.parseGitHubURL URL forms', () => {
  const gitUtils = new GitUtils();

  // Every form listed under "URL Formats" in `ctxman github --help`
  it.each([
    'https://github.com/facebook/react',
    'https://github.com/facebook/react.git',
    'git@github.com:facebook/react.git',
    'github.com/facebook/react',
    'facebook/react',
  ])('parses %s as facebook/react', (url) => {
    const info = gitUtils.parseGitHubURL(url);

    expect(info.owner).toBe('facebook');
    expect(info.repo).toBe('react');
    expect(info.cloneUrl).toBe('https://github.com/facebook/react.git');
  });

  it('still rejects a host-only form without a repository', () => {
    expect(() => gitUtils.parseGitHubURL('github.com/facebook')).toThrow(
      'must include owner and repo'
    );
  });

  it.each([
    ['https://github.com/o/r/tree/feature/x', 'feature/x'],
    ['https://github.com/o/r/tree/release/v1.2/rc1', 'release/v1.2/rc1'],
    ['https://github.com/o/r/tree/main', 'main'],
    ['https://github.com/o/r/tree/feature%2Fx', 'feature/x'],
    ['https://github.com/o/r/tree/feat%ZZ', 'feat%ZZ'],
  ])('extracts branch from /tree/ URL %s as %s', (url, expectedBranch) => {
    const info = gitUtils.parseGitHubURL(url);

    expect(info.owner).toBe('o');
    expect(info.repo).toBe('r');
    expect(info.branch).toBe(expectedBranch);
    expect(info.branchFromUrl).toBe(true);
    expect(info.cloneUrl).toBe('https://github.com/o/r.git');
  });

  it.each([
    'https://github.com/o/r/issues/5',
    'https://github.com/o/r/pull/12/files',
    'https://github.com/o/r/blob/main/README.md',
    'https://github.com/o/r/commits/main',
    'https://github.com/o/r/releases/tag/v1.0',
    'https://github.com/o/r/tree',
    'https://github.com/o/r/tree/',
  ])('ignores non-tree path %s for branch extraction', (url) => {
    const info = gitUtils.parseGitHubURL(url);

    expect(info.owner).toBe('o');
    expect(info.repo).toBe('r');
    expect(info.branch).toBe('main');
    expect(info.branchFromUrl).toBe(false);
  });

  it.each([
    ['https://gitlab.com/o/r', 'gitlab.com'],
    ['https://evil.example/o/r', 'evil.example'],
    ['https://github.com.evil.com/o/r', 'github.com.evil.com'],
    ['git@gitlab.com:o/r.git', 'gitlab.com'],
  ])('rejects unsupported host %s naming %s', (url, host) => {
    expect(() => gitUtils.parseGitHubURL(url)).toThrow(
      new RegExp(`Failed to parse GitHub URL: unsupported host ${host.replace(/\./g, '\\.')}`)
    );
  });

  it.each([
    'https://github.com/o/r.git/',
    'https://github.com/o/r/',
    'https://github.com/o/r.git///',
    'git@github.com:o/r.git/',
  ])('strips trailing slashes before .git for %s', (url) => {
    const info = gitUtils.parseGitHubURL(url);

    expect(info.owner).toBe('o');
    expect(info.repo).toBe('r');
    expect(info.cloneUrl).toBe('https://github.com/o/r.git');
    expect(info.branch).toBe('main');
    expect(info.branchFromUrl).toBe(false);
  });

  it.each([
    'https://www.github.com/o/r',
    'HTTPS://GITHUB.COM/o/r',
    'HTTPS://WWW.GITHUB.COM/o/r',
    'www.github.com/o/r',
  ])('accepts www and case-insensitive scheme/host in %s', (url) => {
    const info = gitUtils.parseGitHubURL(url);

    expect(info.owner).toBe('o');
    expect(info.repo).toBe('r');
    expect(info.cloneUrl).toBe('https://github.com/o/r.git');
    expect(info.branch).toBe('main');
    expect(info.branchFromUrl).toBe(false);
  });

  it.each([
    'https://github.com/o;id/r',
    'https://github.com/o/r%20bad',
    'https://github.com/o/r$x',
  ])('rejects invalid owner or repo characters in %s', (url) => {
    expect(() => gitUtils.parseGitHubURL(url)).toThrow('Failed to parse GitHub URL:');
  });
});
