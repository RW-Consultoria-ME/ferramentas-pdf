import { state } from '../state.js';
import { getDesktop } from './desktop.js';

/**
 * Acompanha os arquivos gerados pelas ferramentas para montar o resumo de
 * resultado (nome, tamanho antes/depois, pasta).
 *
 * Toda ferramenta entrega seu resultado por `downloadFile`, que registra a
 * saída aqui. O resumo é exibido quando a ferramenta chama o alerta de
 * sucesso ou, se ela não chamar, automaticamente logo depois.
 */

export type SavedOutput = {
  name: string;
  /** Tamanho em bytes, quando conhecido. */
  size?: number;
  /** Caminho no disco (somente desktop). */
  path?: string;
  canceled?: boolean;
  error?: string;
};

export type ResultSummary = {
  /** Mensagem da própria ferramenta, se houver. */
  message?: string;
  outputs: SavedOutput[];
  inputBytes: number;
  inputCount: number;
  /** Rótulo da pasta no resumo. Padrão: "Salvo em". */
  locationLabel?: string;
};

type Presenter = (summary: ResultSummary) => void;

// Tempo de espera pelo alerta de sucesso da ferramenta antes de mostrar o
// resumo por conta própria.
const AUTO_FLUSH_MS = 800;

let presenter: Presenter | null = null;
let pending: Promise<SavedOutput>[] = [];
let inputBytes = 0;
let inputCount = 0;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
// No desktop os diálogos "Salvar como" abrem um de cada vez.
let saveQueue: Promise<unknown> = Promise.resolve();

export function registerResultPresenter(fn: Presenter) {
  presenter = fn;
}

export function hasPendingOutputs() {
  return pending.length > 0;
}

/** Registra uma saída em andamento e agenda a exibição do resumo. */
export function trackOutput(output: Promise<SavedOutput>) {
  if (pending.length === 0) {
    const files = (state.files ?? []) as File[];
    inputCount = files.length;
    inputBytes = files.reduce((sum, f) => sum + (f?.size ?? 0), 0);
  }
  pending.push(output);

  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => flushResults(), AUTO_FLUSH_MS);
}

/** Mostra o resumo das saídas registradas, depois que todas forem salvas. */
export function flushResults(message?: string) {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (pending.length === 0) return;

  const outputs = pending;
  const summary = { inputBytes, inputCount };
  pending = [];
  inputBytes = 0;
  inputCount = 0;

  Promise.all(outputs).then((saved) => {
    presenter?.({ message, outputs: saved, ...summary });
  });
}

/** Desktop: abre "Salvar como" e grava o arquivo no local escolhido. */
export function saveViaDesktop(blob: Blob, filename: string) {
  const desktop = getDesktop();
  const result: Promise<SavedOutput> = saveQueue.then(async () => {
    try {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const saved = await desktop.saveFile(filename, bytes);
      const name = saved.path
        ? saved.path.split(/[\\/]/).pop() || filename
        : filename;
      return { name, size: blob.size, ...saved };
    } catch (e: any) {
      return { name: filename, size: blob.size, error: e?.message ?? String(e) };
    }
  });
  saveQueue = result;
  return result;
}

/** Texto como "38% menor" / "12% maior"; vazio se a diferença for irrelevante. */
export function describeSizeChange(before: number, after: number): string {
  if (!(before > 0) || !(after >= 0)) return '';
  const percent = Math.round(((after - before) / before) * 100);
  // Variações mínimas (metadados, reescrita) não merecem destaque.
  if (Math.abs(percent) < 5) return '';
  return percent < 0 ? `${-percent}% menor` : `${percent}% maior`;
}
