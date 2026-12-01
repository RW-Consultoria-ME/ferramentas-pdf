/** Minúsculas e sem acentos: "União" -> "uniao". */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Busca tolerante: ignora acentos/maiúsculas e exige que todas as palavras
 * digitadas apareçam no texto, em qualquer ordem.
 * `haystack` deve estar normalizado (ver `normalizeText`).
 */
export function matchesSearch(haystack: string, query: string): boolean {
  const terms = normalizeText(query).split(/\s+/).filter(Boolean);
  return terms.every((term) => haystack.includes(term));
}
