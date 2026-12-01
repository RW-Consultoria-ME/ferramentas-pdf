type PdfjsModule = typeof import('pdfjs-dist');

let pdfjsPromise: Promise<PdfjsModule> | null = null;

/**
 * Carrega o pdf.js sob demanda (fora do bundle inicial) e configura o worker.
 *
 * Ao ser avaliado, o pdf.js também se registra em `globalThis.pdfjsLib`, que é
 * como várias ferramentas o acessam. Por isso este carregamento precisa
 * terminar antes de qualquer ferramenta rodar (ver `loadToolLogic`).
 */
export function loadPdfjs(): Promise<PdfjsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist').then((pdfjsLib) => {
      pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url
      ).toString();
      return pdfjsLib;
    });
    // Permite nova tentativa se o carregamento falhar.
    pdfjsPromise.catch(() => {
      pdfjsPromise = null;
    });
  }
  return pdfjsPromise;
}
