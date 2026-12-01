import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  getFavorites,
  getRecents,
  isFavorite,
  pushRecent,
  toggleFavorite,
  MAX_RECENTS,
} from '@/js/utils/preferences';
import { describeSizeChange } from '@/js/utils/output';

// Armazenamento em memória: independe do localStorage do ambiente de teste.
function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => (data.has(k) ? data.get(k)! : null),
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

describe('preferences', () => {
  beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
  afterEach(() => vi.unstubAllGlobals());

  it('toggles favorites and persists them', () => {
    expect(getFavorites()).toEqual([]);
    expect(toggleFavorite('merge')).toBe(true);
    expect(toggleFavorite('split')).toBe(true);
    expect(getFavorites()).toEqual(['merge', 'split']);
    expect(isFavorite('merge')).toBe(true);

    expect(toggleFavorite('merge')).toBe(false);
    expect(getFavorites()).toEqual(['split']);
    expect(isFavorite('merge')).toBe(false);
  });

  it('keeps recents most-recent-first, unique and capped', () => {
    ['a', 'b', 'c', 'a', 'd', 'e', 'f', 'g'].forEach(pushRecent);
    const recents = getRecents();
    expect(recents).toHaveLength(MAX_RECENTS);
    expect(recents).toEqual(['g', 'f', 'e', 'd', 'a']);
  });

  it('survives corrupted storage', () => {
    localStorage.setItem('rwpdf:favorites', '{not json');
    localStorage.setItem('rwpdf:recents', '"text"');
    expect(getFavorites()).toEqual([]);
    expect(getRecents()).toEqual([]);
    expect(toggleFavorite('merge')).toBe(true);
  });
});

describe('describeSizeChange', () => {
  it('describes reductions and increases', () => {
    expect(describeSizeChange(1000, 620)).toBe('38% menor');
    expect(describeSizeChange(1000, 1120)).toBe('12% maior');
  });

  it('returns empty text when there is nothing to say', () => {
    expect(describeSizeChange(1000, 1001)).toBe('');
    expect(describeSizeChange(0, 500)).toBe('');
  });
});
