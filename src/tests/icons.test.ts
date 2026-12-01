import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { usedIcons } from '@/js/utils/icons';
import { categories } from '@/js/config/tools';

const root = resolve(__dirname, '../..');

const toPascal = (name: string) =>
  name.replace(/(^|-)([a-z0-9])/g, (_, __, c: string) => c.toUpperCase());

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      return entry === 'tests' ? [] : sourceFiles(full);
    }
    return /\.(ts|html)$/.test(entry) ? [full] : [];
  });
}

describe('icons', () => {
  it('registers every icon used by the tool grid', () => {
    const missing = categories
      .flatMap((c) => c.tools as { icon: string }[])
      .map((t) => t.icon)
      .filter((icon) => !(toPascal(icon) in usedIcons));
    expect(missing).toEqual([]);
  });

  it('registers every literal data-lucide name found in the source', () => {
    const files = [...sourceFiles(join(root, 'src')), join(root, 'index.html')];
    const names = new Set<string>();
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(/data-lucide\s*=\s*\\?["']([a-z0-9-]+)["'\\]/g)) {
        names.add(m[1]);
      }
      // Nomes escolhidos em tempo de execução (ex.: ícone do alerta em ui.ts)
      for (const m of text.matchAll(/\bicon:\s*'([a-z0-9-]+)'/g)) {
        names.add(m[1]);
      }
    }
    expect(names.size).toBeGreaterThan(20);
    const missing = [...names].filter((n) => !(toPascal(n) in usedIcons)).sort();
    expect(missing).toEqual([]);
  });
});
