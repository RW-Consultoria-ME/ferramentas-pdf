/**
 * Preferências do usuário guardadas no próprio computador (localStorage):
 * ferramentas favoritas e usadas recentemente.
 */

const FAVORITES_KEY = 'rwpdf:favorites';
const RECENTS_KEY = 'rwpdf:recents';
export const MAX_RECENTS = 5;

function read(key: string): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(value)
      ? value.filter((v): v is string => typeof v === 'string')
      : [];
  } catch {
    return [];
  }
}

function write(key: string, value: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Armazenamento indisponível (modo privado, cota): segue sem persistir.
  }
}

export function getFavorites(): string[] {
  return read(FAVORITES_KEY);
}

export function isFavorite(toolId: string): boolean {
  return getFavorites().includes(toolId);
}

/** Alterna o favorito e devolve o novo estado (`true` = favoritada). */
export function toggleFavorite(toolId: string): boolean {
  const favorites = getFavorites();
  const index = favorites.indexOf(toolId);
  if (index >= 0) {
    favorites.splice(index, 1);
  } else {
    favorites.push(toolId);
  }
  write(FAVORITES_KEY, favorites);
  return index < 0;
}

/** Mais recente primeiro, sem repetição. */
export function getRecents(): string[] {
  return read(RECENTS_KEY).slice(0, MAX_RECENTS);
}

export function pushRecent(toolId: string) {
  const recents = [toolId, ...read(RECENTS_KEY).filter((id) => id !== toolId)];
  write(RECENTS_KEY, recents.slice(0, MAX_RECENTS));
}
