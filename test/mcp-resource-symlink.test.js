import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ResourceProvider } from '../lib/api/mcp/resources.js';

describe('ResourceProvider symlink confinement', () => {
  let base;
  let project;
  let outside;
  let provider;

  beforeEach(() => {
    base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ctxman-res-')));
    project = path.join(base, 'project');
    outside = path.join(base, 'outside');

    fs.mkdirSync(path.join(project, 'src'), { recursive: true });
    fs.mkdirSync(outside, { recursive: true });

    fs.writeFileSync(path.join(project, 'src', 'ok.txt'), 'REGULAR-OK-LINE');
    fs.writeFileSync(path.join(project, 'inside.txt'), 'INSIDE-FILE-LINE');
    fs.writeFileSync(path.join(project, '..notes.txt'), 'DOTDOT-NOTES-LINE');
    fs.writeFileSync(path.join(outside, 'outside.txt'), 'OUTSIDE-SECRET-LINE');
    fs.writeFileSync(path.join(outside, 'inner.txt'), 'OUTSIDE-INNER-LINE');

    provider = new ResourceProvider(project);
  });

  afterEach(() => {
    fs.rmSync(base, { recursive: true, force: true });
  });

  it('refuses a symlink pointing outside the project', async () => {
    try {
      fs.symlinkSync(path.join(outside, 'outside.txt'), path.join(project, 'link.txt'));
    } catch {
      return;
    }

    await expect(provider.readFileResource('link.txt')).rejects.toThrow(
      /outside project directory/
    );
    await expect(provider.readResource('file://codebase/link.txt')).rejects.toThrow(
      /outside project directory/
    );
  });

  it('allows a symlink pointing to another file inside the project', async () => {
    try {
      fs.symlinkSync(path.join(project, 'inside.txt'), path.join(project, 'inside-link.txt'));
    } catch {
      return;
    }

    const result = await provider.readFileResource('inside-link.txt');
    expect(result).toEqual({
      contents: [
        {
          uri: 'file://codebase/inside-link.txt',
          mimeType: 'text/plain',
          text: 'INSIDE-FILE-LINE',
        },
      ],
    });
  });

  it('reads regular files in subdirectories and refuses parent traversal', async () => {
    const result = await provider.readResource('file://codebase/src/ok.txt');
    expect(result.contents[0].text).toBe('REGULAR-OK-LINE');

    await expect(provider.readFileResource('../outside/outside.txt')).rejects.toThrow(
      /outside project directory/
    );
    await expect(provider.readFileResource('../x.txt')).rejects.toThrow(
      /outside project directory/
    );
  });

  it('allows legitimate files whose name starts with double dots', async () => {
    const result = await provider.readFileResource('..notes.txt');
    expect(result.contents[0].text).toBe('DOTDOT-NOTES-LINE');
  });

  it('refuses reading through a directory symlink pointing outside the project', async () => {
    try {
      fs.symlinkSync(outside, path.join(project, 'link-dir'), 'dir');
    } catch {
      return;
    }

    await expect(provider.readFileResource('link-dir/inner.txt')).rejects.toThrow(
      /outside project directory/
    );
  });

  it('keeps .env and export policy denials enforced', async () => {
    fs.writeFileSync(path.join(project, '.env'), 'SECRET=123\n');
    await expect(provider.readFileResource('.env')).rejects.toThrow(/not a text source file/);

    fs.mkdirSync(path.join(project, '.ctxman'), { recursive: true });
    fs.writeFileSync(
      path.join(project, '.ctxman', 'policy.json'),
      JSON.stringify({ version: 1, deny: ['denied.txt'] })
    );
    fs.writeFileSync(path.join(project, 'denied.txt'), 'DENIED-TEXT');

    await expect(provider.readFileResource('denied.txt')).rejects.toThrow(
      /export policy denies this file/
    );
  });

  it('throws an Error for missing files', async () => {
    await expect(provider.readFileResource('missing.txt')).rejects.toThrow(/File not found/);
  });
});
