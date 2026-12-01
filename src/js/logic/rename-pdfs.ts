import { noteError } from '../utils/error-hints.js';
import { showLoader, hideLoader, showAlert, showResult } from '../ui.js';
import { getDesktop, type DesktopBridge } from '../utils/desktop.js';
import { downloadFile, readFileAsArrayBuffer } from '../utils/helpers.js';
import { state } from '../state.js';
import JSZip from 'jszip';

/**
 * Renomear PDFs em lote.
 *
 * Portado do Gerenciador PDF (PyQt6): o usuário envia N PDFs e uma lista de
 * nomes (TXT com um nome por linha, CSV ou planilha XLSX com escolha de coluna).
 * Cada PDF i recebe o nome i da lista; a extensão original é preservada.
 * Como roda no navegador, o resultado é entregue em um ZIP (ou download direto
 * quando há apenas um arquivo).
 */

type NamesSource = {
  /** Cabeçalhos (colunas) disponíveis. Para TXT há apenas uma coluna. */
  columns: string[];
  /** Linhas de dados: cada linha é um array indexado por coluna. */
  rows: string[][];
};

let namesSource: NamesSource | null = null;
let selectedColumn = 0;

const INVALID_FILENAME_CHARS = /[<>:"/\\|?*\x00-\x1f]/g;

export function sanitizeFilename(name: string): string {
  return name
    .replace(INVALID_FILENAME_CHARS, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
}

export function getExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx > 0 ? filename.slice(idx) : '';
}

/** Lista final de novos nomes (sem extensão) a partir da fonte + coluna. */
export function getNewNames(source: NamesSource, column: number): string[] {
  return source.rows
    .map((row) => (row[column] ?? '').toString().trim())
    .filter((v) => v.length > 0);
}

/** Garante nomes únicos: "a", "a (2)", "a (3)"... */
export function dedupeNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((n) => {
    const key = n.toLowerCase();
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    return count === 0 ? n : `${n} (${count + 1})`;
  });
}

// ---------------------------------------------------------------------------
// Parsers
// ---------------------------------------------------------------------------

export function parseTxt(text: string): NamesSource {
  const rows = text
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .map((l) => [l]);
  return { columns: ['Nome'], rows };
}

/** CSV simples: detecta ; ou , e respeita aspas duplas. Primeira linha = cabeçalho. */
export function parseCsv(text: string): NamesSource {
  const clean = text.replace(/^﻿/, '');
  const firstLine = clean.split(/\r?\n/)[0] ?? '';
  const delimiter =
    (firstLine.match(/;/g) ?? []).length >= (firstLine.match(/,/g) ?? []).length
      ? ';'
      : ',';

  const lines: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(field);
      lines.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    lines.push(row);
  }

  const nonEmpty = lines.filter((r) => r.some((c) => c.trim().length > 0));
  if (nonEmpty.length === 0) return { columns: [], rows: [] };

  const [header, ...rest] = nonEmpty;
  const columns = header.map((h, i) => h.trim() || `Coluna ${i + 1}`);
  return { columns, rows: rest };
}

/** Converte referência de coluna "A", "B", "AA" para índice 0-based. */
function columnRefToIndex(ref: string): number {
  const letters = ref.replace(/[0-9]/g, '');
  let idx = 0;
  for (const ch of letters) {
    idx = idx * 26 + (ch.charCodeAt(0) - 64);
  }
  return idx - 1;
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) =>
      String.fromCodePoint(parseInt(n, 16))
    )
    .replace(/&amp;/g, '&');
}

/**
 * Leitor mínimo de XLSX (sem dependência externa): lê a primeira planilha,
 * resolve sharedStrings e inlineStr. Primeira linha = cabeçalho.
 */
export async function parseXlsx(buffer: ArrayBuffer): Promise<NamesSource> {
  const zip = await JSZip.loadAsync(buffer);

  // Descobrir primeira planilha via workbook + rels
  const workbookXml = await zip.file('xl/workbook.xml')?.async('string');
  const relsXml = await zip
    .file('xl/_rels/workbook.xml.rels')
    ?.async('string');
  let sheetPath = 'xl/worksheets/sheet1.xml';
  if (workbookXml && relsXml) {
    const firstSheet = workbookXml.match(/<sheet\b[^>]*r:id="([^"]+)"/);
    if (firstSheet) {
      const rid = firstSheet[1];
      const rel = new RegExp(
        `<Relationship\\b[^>]*Id="${rid}"[^>]*Target="([^"]+)"`
      ).exec(relsXml);
      const relAlt = new RegExp(
        `<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${rid}"`
      ).exec(relsXml);
      const target = rel?.[1] ?? relAlt?.[1];
      if (target) {
        sheetPath = target.startsWith('/')
          ? target.slice(1)
          : `xl/${target.replace(/^\.\//, '')}`;
      }
    }
  }

  const sheetXml = await zip.file(sheetPath)?.async('string');
  if (!sheetXml) throw new Error('Planilha não encontrada dentro do XLSX.');

  const sharedStrings: string[] = [];
  const ssXml = await zip.file('xl/sharedStrings.xml')?.async('string');
  if (ssXml) {
    const siRegex = /<si>([\s\S]*?)<\/si>/g;
    let m: RegExpExecArray | null;
    while ((m = siRegex.exec(ssXml)) !== null) {
      const texts = [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) =>
        decodeXmlEntities(t[1])
      );
      sharedStrings.push(texts.join(''));
    }
  }

  const grid: Map<number, Map<number, string>> = new Map();
  let maxCol = -1;
  const cellRegex =
    /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  let cm: RegExpExecArray | null;
  while ((cm = cellRegex.exec(sheetXml)) !== null) {
    const attrs = cm[1];
    const inner = cm[2] ?? '';
    const refMatch = attrs.match(/\br="([A-Z]+)(\d+)"/);
    if (!refMatch) continue;
    const col = columnRefToIndex(refMatch[1]);
    const rowNum = parseInt(refMatch[2], 10) - 1;
    const type = attrs.match(/\bt="([^"]+)"/)?.[1];

    let value = '';
    if (type === 's') {
      const idx = parseInt(inner.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? '', 10);
      value = Number.isNaN(idx) ? '' : (sharedStrings[idx] ?? '');
    } else if (type === 'inlineStr') {
      value = [...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)]
        .map((t) => decodeXmlEntities(t[1]))
        .join('');
    } else {
      const v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      value = v !== undefined ? decodeXmlEntities(v) : '';
    }

    if (!grid.has(rowNum)) grid.set(rowNum, new Map());
    grid.get(rowNum)!.set(col, value);
    if (col > maxCol) maxCol = col;
  }

  if (grid.size === 0) return { columns: [], rows: [] };

  const rowNums = [...grid.keys()].sort((a, b) => a - b);
  const toArray = (r: number) => {
    const rowMap = grid.get(r)!;
    const arr: string[] = [];
    for (let c = 0; c <= maxCol; c++) arr.push(rowMap.get(c) ?? '');
    return arr;
  };

  const header = toArray(rowNums[0]);
  const columns = header.map((h, i) => h.trim() || `Coluna ${i + 1}`);
  const rows = rowNums
    .slice(1)
    .map(toArray)
    .filter((r) => r.some((c) => c.trim().length > 0));
  return { columns, rows };
}

// ---------------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------------

function el<T extends HTMLElement = HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

function renderPreview() {
  const preview = el('rename-preview');
  const columnWrap = el('rename-column-wrap');
  const columnSelect = el<HTMLSelectElement>('rename-column-select');
  const status = el('rename-status');
  if (!preview || !status) return;

  preview.textContent = '';

  if (!namesSource) {
    status.textContent = '';
    columnWrap?.classList.add('hidden');
    return;
  }

  // Seletor de coluna (só faz sentido com mais de uma)
  if (columnSelect && columnWrap) {
    if (namesSource.columns.length > 1) {
      columnWrap.classList.remove('hidden');
      columnSelect.textContent = '';
      namesSource.columns.forEach((c, i) => {
        const opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = c;
        if (i === selectedColumn) opt.selected = true;
        columnSelect.appendChild(opt);
      });
    } else {
      columnWrap.classList.add('hidden');
    }
  }

  const names = getNewNames(namesSource, selectedColumn);
  const files = state.files as File[];

  const ok = names.length === files.length;
  status.className = ok
    ? 'text-sm text-green-400 mt-2'
    : 'text-sm text-yellow-300 mt-2';
  status.textContent = ok
    ? `${names.length} nome(s) para ${files.length} arquivo(s). Tudo certo.`
    : `${names.length} nome(s) na lista, mas ${files.length} arquivo(s) selecionado(s). As quantidades precisam ser iguais.`;

  const max = Math.max(names.length, files.length);
  if (max === 0) return;

  // Mesmo tratamento do processamento: a prévia mostra o nome final real,
  // inclusive o "(2)" de nomes repetidos.
  const finalNames = dedupeNames(names.map(sanitizeFilename));

  const table = document.createElement('table');
  table.className = 'w-full text-sm mt-3';
  const thead = document.createElement('thead');
  const trh = document.createElement('tr');
  ['#', 'Arquivo original', 'Novo nome'].forEach((h) => {
    const th = document.createElement('th');
    th.className = 'text-left text-gray-400 font-medium pb-2 pr-3';
    th.textContent = h;
    trh.appendChild(th);
  });
  thead.appendChild(trh);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  for (let i = 0; i < max; i++) {
    const tr = document.createElement('tr');
    tr.className = 'border-t border-gray-700';
    const file = files[i];
    const name = names[i];

    const tdIdx = document.createElement('td');
    tdIdx.className = 'py-1 pr-3 text-gray-500';
    tdIdx.textContent = String(i + 1);

    const tdOld = document.createElement('td');
    tdOld.className = 'py-1 pr-3 text-gray-300 truncate max-w-[14rem]';
    tdOld.textContent = file ? file.name : '—';

    const tdNew = document.createElement('td');
    tdNew.className = name
      ? 'py-1 text-white truncate max-w-[14rem]'
      : 'py-1 text-red-400';
    tdNew.textContent = name
      ? finalNames[i] + (file ? getExtension(file.name) : '')
      : '(sem nome)';

    tr.append(tdIdx, tdOld, tdNew);
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);

  const wrap = document.createElement('div');
  wrap.className = 'overflow-x-auto';
  wrap.appendChild(table);
  preview.appendChild(wrap);
}

async function loadNamesFile(file: File) {
  showLoader('Lendo lista de nomes...');
  try {
    const ext = getExtension(file.name).toLowerCase();
    if (ext === '.xlsx' || ext === '.xlsm') {
      const buf = (await readFileAsArrayBuffer(file)) as ArrayBuffer;
      namesSource = await parseXlsx(buf);
    } else if (ext === '.csv') {
      namesSource = parseCsv(await file.text());
    } else if (ext === '.xls') {
      throw new Error(
        'Formato .xls (Excel 97-2003) não é suportado. Salve a planilha como .xlsx ou .csv.'
      );
    } else {
      namesSource = parseTxt(await file.text());
    }
    selectedColumn = 0;

    const label = el('rename-names-file-label');
    if (label) label.textContent = file.name;

    if (namesSource.rows.length === 0) {
      showAlert('Lista vazia', 'O arquivo de nomes não contém nenhuma linha.');
    }
  } catch (e: any) {
    noteError(e);
    console.error(e);
    namesSource = null;
    showAlert('Erro', `Não foi possível ler a lista de nomes: ${e.message}`);
  } finally {
    hideLoader();
    renderPreview();
  }
}

export function setupRenamePdfsTool() {
  namesSource = null;
  selectedColumn = 0;

  // Desktop: os arquivos são renomeados no local, sem download.
  if (getDesktop()) {
    const processBtn = el('process-btn');
    if (processBtn) processBtn.textContent = 'Renomear arquivos';
  }

  const namesInput = el<HTMLInputElement>('rename-names-input');
  if (namesInput) {
    namesInput.onchange = () => {
      const f = namesInput.files?.[0];
      if (f) loadNamesFile(f);
    };
  }

  const columnSelect = el<HTMLSelectElement>('rename-column-select');
  if (columnSelect) {
    columnSelect.onchange = () => {
      selectedColumn = parseInt(columnSelect.value, 10) || 0;
      renderPreview();
    };
  }

  // Atualiza a prévia quando a lista de PDFs muda (add/clear)
  const fileInput = el<HTMLInputElement>('file-input');
  if (fileInput) {
    fileInput.addEventListener('change', () => setTimeout(renderPreview, 0));
  }
  const clearBtn = el('clear-files-btn');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => setTimeout(renderPreview, 0));
  }
}

// ---------------------------------------------------------------------------
// Processo
// ---------------------------------------------------------------------------

async function renameInPlace(
  desktop: DesktopBridge,
  files: File[],
  paths: string[],
  names: string[]
) {
  const pairs = files.map((file, i) => ({
    from: paths[i],
    toName: names[i] + getExtension(file.name),
  }));

  // A confirmação aparece em uma janela do próprio sistema.
  const result = await desktop.renameFiles(pairs);
  if (result.canceled) return;
  if (result.error || !result.renamed) {
    showAlert('Erro', result.error ?? 'Não foi possível renomear os arquivos.');
    return;
  }

  // Os arquivos mudaram de nome no disco: a seleção atual não vale mais.
  el('clear-files-btn')?.click();
  renderPreview();

  showResult({
    message: `${result.renamed.length} arquivo(s) renomeado(s) na própria pasta.`,
    outputs: result.renamed.map(({ to }) => ({
      name: to.split(/[\\/]/).pop() ?? to,
      path: to,
    })),
    inputBytes: 0,
    inputCount: 0,
    locationLabel: 'Pasta',
  });
}

export async function renamePdfs() {
  const files = state.files as File[];

  if (files.length === 0) {
    showAlert('Nenhum Arquivo', 'Por favor, selecione um ou mais arquivos PDF.');
    return;
  }
  if (!namesSource) {
    showAlert(
      'Lista de nomes ausente',
      'Envie um arquivo TXT, CSV ou XLSX com os novos nomes.'
    );
    return;
  }

  const rawNames = getNewNames(namesSource, selectedColumn);
  if (rawNames.length !== files.length) {
    showAlert(
      'Quantidade diferente',
      `O número de nomes na lista (${rawNames.length}) não corresponde ao número de arquivos selecionados (${files.length}).`
    );
    return;
  }

  const names = dedupeNames(rawNames.map(sanitizeFilename));
  if (names.some((n) => n.length === 0)) {
    showAlert(
      'Nome inválido',
      'Um ou mais nomes ficaram vazios após remover caracteres inválidos.'
    );
    return;
  }

  // Desktop: renomeia os próprios arquivos na pasta onde estão.
  const desktop = getDesktop();
  if (desktop) {
    const paths = files.map((f) => desktop.getFilePath(f));
    if (paths.every((p) => p.length > 0)) {
      await renameInPlace(desktop, files, paths, names);
      return;
    }
    // Sem caminho no disco (arquivo virtual): segue pelo fluxo de cópia.
  }

  showLoader('Renomeando arquivos...');
  try {
    if (files.length === 1) {
      const buf = (await readFileAsArrayBuffer(files[0])) as ArrayBuffer;
      downloadFile(
        new Blob([buf], { type: files[0].type || 'application/pdf' }),
        names[0] + getExtension(files[0].name)
      );
    } else {
      const zip = new JSZip();
      for (let i = 0; i < files.length; i++) {
        showLoader(`Renomeando ${i + 1}/${files.length}...`);
        const buf = (await readFileAsArrayBuffer(files[i])) as ArrayBuffer;
        zip.file(names[i] + getExtension(files[i].name), buf);
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      downloadFile(zipBlob, 'pdfs-renomeados.zip');
    }
    showAlert('Sucesso', `${files.length} arquivo(s) renomeado(s) com sucesso.`);
  } catch (e: any) {
    noteError(e);
    console.error(e);
    showAlert('Erro', `Falha ao renomear arquivos: ${e.message}`);
  } finally {
    hideLoader();
  }
}
