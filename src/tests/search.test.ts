import { describe, it, expect } from 'vitest';
import { matchesSearch, normalizeText } from '@/js/utils/search';
import { errorHint, withErrorHint } from '@/js/utils/error-hints';
import { toolKeywords } from '@/js/config/tool-keywords';
import { categories } from '@/js/config/tools';

type Tool = { id: string; name: string; subtitle?: string };
const tools = categories.flatMap((c) => c.tools as Tool[]);
const haystack = (t: Tool) =>
  normalizeText([t.name, t.subtitle ?? '', toolKeywords[t.id] ?? ''].join(' '));
const search = (query: string) => [
  ...new Set(tools.filter((t) => matchesSearch(haystack(t), query)).map((t) => t.id)),
];

describe('tool search', () => {
  it('ignores accents and case', () => {
    expect(normalizeText('  União À Página ')).toBe('uniao a pagina');
    expect(search('PAGINAS')).toEqual(search('páginas'));
    expect(search('páginas').length).toBeGreaterThan(3);
  });

  it('finds tools by everyday synonyms', () => {
    expect(search('juntar')).toContain('merge');
    expect(search('unir')).toContain('merge');
    expect(search('separar')).toContain('split');
    expect(search('diminuir tamanho')).toContain('compress');
    expect(search('girar')).toContain('rotate');
    expect(search('tirar senha')).toContain('decrypt');
    expect(search('excel')).toContain('rename-pdfs');
    expect(search('assinatura')).toContain('sign-pdf');
  });

  it('requires every typed word, in any order', () => {
    expect(search('pdf mesclar')).toContain('merge');
    expect(search('mesclar xyzinexistente')).toEqual([]);
    expect(search('')).toHaveLength(new Set(tools.map((t) => t.id)).size);
  });

  it('only declares keywords for tools that exist', () => {
    const ids = new Set(tools.map((t) => t.id));
    expect(Object.keys(toolKeywords).filter((id) => !ids.has(id))).toEqual([]);
  });
});

describe('error hints', () => {
  it('recognises common technical causes', () => {
    expect(errorHint('Input document to `PDFDocument.load` is encrypted')).toMatch(/senha/);
    expect(errorHint('Failed to parse PDF document')).toMatch(/danificado/);
    expect(errorHint('RangeError: Array buffer allocation failed')).toMatch(/memória/);
    expect(errorHint('Failed to fetch dynamically imported module')).toMatch(/abra o aplicativo/);
  });

  it('leaves unknown or plain messages untouched', () => {
    expect(errorHint('Não foi possível excluir as páginas.')).toBeNull();
    expect(withErrorHint('Não foi possível excluir as páginas.')).toBe(
      'Não foi possível excluir as páginas.'
    );
  });

  it('appends the hint once', () => {
    const once = withErrorHint('Erro ao sanitizar PDF: Invalid PDF structure');
    expect(once).toContain('O que fazer:');
    expect(withErrorHint(once)).toBe(once);
  });
});

describe('error cause', () => {
  it('uses the recorded cause to explain a generic message, once', async () => {
    const { noteError } = await import('@/js/utils/error-hints');
    noteError(new Error('Input document to `PDFDocument.load` is encrypted'));
    expect(withErrorHint('Não foi possível excluir as páginas.')).toMatch(
      /O que fazer: O PDF está protegido por senha/
    );
    // A causa é consumida: o próximo alerta genérico não herda a dica.
    expect(withErrorHint('Não foi possível excluir as páginas.')).toBe(
      'Não foi possível excluir as páginas.'
    );
  });
});

describe('desktop download link', () => {
  const base =
    'https://github.com/RW-Consultoria-ME/ferramentas-pdf/releases/download/';

  it('picks the .exe of the latest release from this repository', async () => {
    const { pickInstaller } = await import('@/js/utils/desktop-download');
    expect(
      pickInstaller({
        tag_name: 'v4.0.0',
        assets: [
          { name: 'latest.yml', browser_download_url: base + 'v4.0.0/latest.yml' },
          {
            name: 'RWPDF-Setup-4.0.0.exe',
            browser_download_url: base + 'v4.0.0/RWPDF-Setup-4.0.0.exe',
          },
        ],
      })
    ).toEqual({ url: base + 'v4.0.0/RWPDF-Setup-4.0.0.exe', version: '4.0.0' });
  });

  it('falls back when there is no installer or the file is hosted elsewhere', async () => {
    const { pickInstaller } = await import('@/js/utils/desktop-download');
    expect(pickInstaller(null)).toBeNull();
    expect(pickInstaller({ tag_name: 'v1', assets: [] })).toBeNull();
    expect(
      pickInstaller({
        tag_name: 'v1',
        assets: [{ name: 'app.exe', browser_download_url: 'https://example.com/app.exe' }],
      })
    ).toBeNull();
  });
});
