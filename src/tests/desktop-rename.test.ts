import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { mkdtemp, rm, writeFile, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { planRename, executeRename } = require('../../electron/rename.cjs');

let dir: string;

const make = (name: string, content = name) =>
  writeFile(join(dir, name), content);
const list = async () => (await readdir(dir)).sort();

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'rwpdf-rename-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('desktop rename', () => {
  it('renames files in place', async () => {
    await make('a.pdf');
    await make('b.pdf');
    const plan = await planRename([
      { from: join(dir, 'a.pdf'), toName: 'Contrato.pdf' },
      { from: join(dir, 'b.pdf'), toName: 'Recibo.pdf' },
    ]);
    await executeRename(plan);
    expect(await list()).toEqual(['Contrato.pdf', 'Recibo.pdf']);
    expect(await readFile(join(dir, 'Contrato.pdf'), 'utf8')).toBe('a.pdf');
  });

  it('supports swapping names between files', async () => {
    await make('a.pdf', 'conteudo A');
    await make('b.pdf', 'conteudo B');
    const plan = await planRename([
      { from: join(dir, 'a.pdf'), toName: 'b.pdf' },
      { from: join(dir, 'b.pdf'), toName: 'a.pdf' },
    ]);
    await executeRename(plan);
    expect(await list()).toEqual(['a.pdf', 'b.pdf']);
    expect(await readFile(join(dir, 'a.pdf'), 'utf8')).toBe('conteudo B');
    expect(await readFile(join(dir, 'b.pdf'), 'utf8')).toBe('conteudo A');
  });

  it('refuses to overwrite an existing file and changes nothing', async () => {
    await make('a.pdf');
    await make('existente.pdf', 'não tocar');
    await expect(
      planRename([{ from: join(dir, 'a.pdf'), toName: 'existente.pdf' }])
    ).rejects.toThrow(/Já existe/);
    expect(await list()).toEqual(['a.pdf', 'existente.pdf']);
    expect(await readFile(join(dir, 'existente.pdf'), 'utf8')).toBe('não tocar');
  });

  it('rejects duplicated targets, missing files and unsafe names', async () => {
    await make('a.pdf');
    await make('b.pdf');
    await expect(
      planRename([
        { from: join(dir, 'a.pdf'), toName: 'x.pdf' },
        { from: join(dir, 'b.pdf'), toName: 'x.pdf' },
      ])
    ).rejects.toThrow(/mesmo nome/);
    await expect(
      planRename([{ from: join(dir, 'nao-existe.pdf'), toName: 'x.pdf' }])
    ).rejects.toThrow(/não encontrado/);
    for (const toName of ['..\\fora.pdf', 'sub/x.pdf', 'a:b.pdf', '', 'x.pdf ']) {
      await expect(
        planRename([{ from: join(dir, 'a.pdf'), toName }])
      ).rejects.toThrow(/Nome inválido/);
    }
    await expect(
      planRename([{ from: 'a.pdf', toName: 'x.pdf' }])
    ).rejects.toThrow(/Caminho/);
    expect(await list()).toEqual(['a.pdf', 'b.pdf']);
  });
});
