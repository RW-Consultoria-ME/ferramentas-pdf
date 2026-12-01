import { loadPdfjs } from '../utils/pdfjs.js';

/**
 * Registro das ferramentas com carregamento sob demanda.
 *
 * Cada ferramenta vira um chunk separado, baixado apenas quando o usuário a
 * abre. Assim a tela inicial não carrega OCR, conversores, assinatura etc.
 */

export type ToolLogic = {
  process?: (...args: any[]) => any;
  setup?: (...args: any[]) => any;
};

type ToolLoader = () => Promise<ToolLogic>;

const toolLoaders: Record<string, ToolLoader> = {
  merge: () =>
    import('./merge.js').then((m) => ({
      process: m.merge,
      setup: m.setupMergeTool,
    })),
  split: () =>
    import('./split.js').then((m) => ({
      process: m.split,
      setup: m.setupSplitTool,
    })),
  encrypt: () => import('./encrypt.js').then((m) => ({ process: m.encrypt })),
  decrypt: () => import('./decrypt.js').then((m) => ({ process: m.decrypt })),
  'remove-restrictions': () =>
    import('./remove-restrictions.js').then((m) => ({
      process: m.removeRestrictions,
    })),
  organize: () =>
    import('./organize.js').then((m) => ({ process: m.organize })),
  rotate: () => import('./rotate.js').then((m) => ({ process: m.rotate })),
  'add-page-numbers': () =>
    import('./add-page-numbers.js').then((m) => ({
      process: m.addPageNumbers,
    })),
  'pdf-to-jpg': () =>
    import('./pdf-to-jpg.js').then((m) => ({ process: m.pdfToJpg })),
  'jpg-to-pdf': () =>
    import('./jpg-to-pdf.js').then((m) => ({ process: m.jpgToPdf })),
  'scan-to-pdf': () =>
    import('./scan-to-pdf.js').then((m) => ({ process: m.scanToPdf })),
  compress: () =>
    import('./compress.js').then((m) => ({ process: m.compress })),
  'pdf-to-greyscale': () =>
    import('./pdf-to-greyscale.js').then((m) => ({
      process: m.pdfToGreyscale,
    })),
  'pdf-to-zip': () =>
    import('./pdf-to-zip.js').then((m) => ({ process: m.pdfToZip })),
  'edit-metadata': () =>
    import('./edit-metadata.js').then((m) => ({ process: m.editMetadata })),
  'remove-metadata': () =>
    import('./remove-metadata.js').then((m) => ({
      process: m.removeMetadata,
    })),
  flatten: () => import('./flatten.js').then((m) => ({ process: m.flatten })),
  'pdf-to-png': () =>
    import('./pdf-to-png.js').then((m) => ({ process: m.pdfToPng })),
  'png-to-pdf': () =>
    import('./png-to-pdf.js').then((m) => ({ process: m.pngToPdf })),
  'pdf-to-webp': () =>
    import('./pdf-to-webp.js').then((m) => ({ process: m.pdfToWebp })),
  'webp-to-pdf': () =>
    import('./webp-to-pdf.js').then((m) => ({ process: m.webpToPdf })),
  'delete-pages': () =>
    import('./delete-pages.js').then((m) => ({ process: m.deletePages })),
  'add-blank-page': () =>
    import('./add-blank-page.js').then((m) => ({ process: m.addBlankPage })),
  'extract-pages': () =>
    import('./extract-pages.js').then((m) => ({ process: m.extractPages })),
  'add-watermark': () =>
    import('./add-watermark.js').then((m) => ({
      process: m.addWatermark,
      setup: m.setupWatermarkUI,
    })),
  'add-header-footer': () =>
    import('./add-header-footer.js').then((m) => ({
      process: m.addHeaderFooter,
    })),
  'image-to-pdf': () =>
    import('./image-to-pdf.js').then((m) => ({ process: m.imageToPdf })),
  'change-permissions': () =>
    import('./change-permissions.js').then((m) => ({
      process: m.changePermissions,
    })),
  'pdf-to-markdown': () =>
    import('./pdf-to-markdown.js').then((m) => ({
      process: m.pdfToMarkdown,
    })),
  'txt-to-pdf': () =>
    import('./txt-to-pdf.js').then((m) => ({ process: m.txtToPdf })),
  'invert-colors': () =>
    import('./invert-colors.js').then((m) => ({ process: m.invertColors })),
  'reverse-pages': () =>
    import('./reverse-pages.js').then((m) => ({ process: m.reversePages })),
  'svg-to-pdf': () =>
    import('./svg-to-pdf.js').then((m) => ({ process: m.svgToPdf })),
  'bmp-to-pdf': () =>
    import('./bmp-to-pdf.js').then((m) => ({ process: m.bmpToPdf })),
  'heic-to-pdf': () =>
    import('./heic-to-pdf.js').then((m) => ({ process: m.heicToPdf })),
  'tiff-to-pdf': () =>
    import('./tiff-to-pdf.js').then((m) => ({ process: m.tiffToPdf })),
  'pdf-to-bmp': () =>
    import('./pdf-to-bmp.js').then((m) => ({ process: m.pdfToBmp })),
  'pdf-to-tiff': () =>
    import('./pdf-to-tiff.js').then((m) => ({ process: m.pdfToTiff })),
  'split-in-half': () =>
    import('./split-in-half.js').then((m) => ({ process: m.splitInHalf })),
  'page-dimensions': () =>
    import('./page-dimensions.js').then((m) => ({
      process: m.analyzeAndDisplayDimensions,
    })),
  'n-up': () =>
    import('./n-up.js').then((m) => ({
      process: m.nUpTool,
      setup: m.setupNUpUI,
    })),
  'duplicate-organize': () =>
    import('./duplicate-organize.js').then((m) => ({
      process: m.processAndSave,
    })),
  'combine-single-page': () =>
    import('./combine-single-page.js').then((m) => ({
      process: m.combineToSinglePage,
    })),
  'fix-dimensions': () =>
    import('./fix-dimensions.js').then((m) => ({
      process: m.fixDimensions,
      setup: m.setupFixDimensionsUI,
    })),
  'change-background-color': () =>
    import('./change-background-color.js').then((m) => ({
      process: m.changeBackgroundColor,
    })),
  'change-text-color': () =>
    import('./change-text-color.js').then((m) => ({
      process: m.changeTextColor,
      setup: m.setupTextColorTool,
    })),
  'compare-pdfs': () =>
    import('./compare-pdfs.js').then((m) => ({ setup: m.setupCompareTool })),
  'ocr-pdf': () =>
    import('./ocr-pdf.js').then((m) => ({ setup: m.setupOcrTool })),
  'pdf-to-word': () =>
    import('./pdf-to-word.js').then((m) => ({ process: m.pdfToWord })),
  'word-to-pdf': () =>
    import('./word-to-pdf.js').then((m) => ({ process: m.wordToPdf })),
  'sign-pdf': () =>
    import('./sign-pdf.js').then((m) => ({
      process: m.applyAndSaveSignatures,
      setup: m.setupSignTool,
    })),
  'remove-annotations': () =>
    import('./remove-annotations.js').then((m) => ({
      process: m.removeAnnotations,
      setup: m.setupRemoveAnnotationsTool,
    })),
  cropper: () =>
    import('./cropper.js').then((m) => ({ setup: m.setupCropperTool })),
  'form-filler': () =>
    import('./form-filler.js').then((m) => ({
      process: m.processAndDownloadForm,
      setup: m.setupFormFiller,
    })),
  posterize: () =>
    import('./posterize.js').then((m) => ({
      process: m.posterize,
      setup: m.setupPosterizeTool,
    })),
  'remove-blank-pages': () =>
    import('./remove-blank-pages.js').then((m) => ({
      process: m.removeBlankPages,
      setup: m.setupRemoveBlankPagesTool,
    })),
  'alternate-merge': () =>
    import('./alternate-merge.js').then((m) => ({
      process: m.alternateMerge,
      setup: m.setupAlternateMergeTool,
    })),
  linearize: () =>
    import('./linearize.js').then((m) => ({ process: m.linearizePdf })),
  'add-attachments': () =>
    import('./add-attachments.js').then((m) => ({
      process: m.addAttachments,
      setup: m.setupAddAttachmentsTool,
    })),
  'sanitize-pdf': () =>
    import('./sanitize-pdf.js').then((m) => ({ process: m.sanitizePdf })),
  'rename-pdfs': () =>
    import('./rename-pdfs.js').then((m) => ({
      process: m.renamePdfs,
      setup: m.setupRenamePdfsTool,
    })),
};

const loaded = new Map<string, Promise<ToolLogic | null>>();

/** IDs de ferramentas que possuem lógica registrada. */
export const toolLogicIds = Object.keys(toolLoaders);

/**
 * Carrega (uma única vez) a lógica de uma ferramenta.
 * Retorna `null` para ferramentas sem lógica registrada (ex.: só interface).
 */
export function loadToolLogic(toolId: string): Promise<ToolLogic | null> {
  const cached = loaded.get(toolId);
  if (cached) return cached;

  const loader = toolLoaders[toolId];
  const promise: Promise<ToolLogic | null> = Promise.all([
    loader ? loader() : Promise.resolve(null),
    // Ferramentas e telas de prévia usam o pdf.js via global `pdfjsLib`.
    loadPdfjs(),
  ]).then(([logic]) => logic);

  loaded.set(toolId, promise);
  // Falha de carregamento não fica em cache: permite tentar de novo.
  promise.catch(() => loaded.delete(toolId));
  return promise;
}
