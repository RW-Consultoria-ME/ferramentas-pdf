import { noteError } from '../utils/error-hints.js';
import { showLoader, hideLoader, showAlert } from '../ui.js';
import {
  downloadFile,
  hexToRgb,
  readFileAsArrayBuffer,
} from '../utils/helpers.js';
import { state } from '../state.js';

import { PDFDocument as PDFLibDocument } from 'pdf-lib';

let isRenderingPreview = false;
let renderTimeout: any;

async function updateTextColorPreview() {
  if (isRenderingPreview) return;
  isRenderingPreview = true;

  try {
    const textColorCanvas = document.getElementById('text-color-canvas');
    if (!textColorCanvas) return;

    // @ts-expect-error TS(2304) FIXME: Cannot find name 'pdfjsLib'.
    const pdf = await pdfjsLib.getDocument(
      await readFileAsArrayBuffer(state.files[0])
    ).promise;
    const page = await pdf.getPage(1); // Preview first page
    const viewport = page.getViewport({ scale: 0.8 });
    // @ts-expect-error TS(2339) FIXME: Property 'getContext' does not exist on type 'HTML... Remove this comment to see the full error message
    const context = textColorCanvas.getContext('2d');

    // @ts-expect-error TS(2339) FIXME: Property 'width' does not exist on type 'HTMLEleme... Remove this comment to see the full error message
    textColorCanvas.width = viewport.width;
    // @ts-expect-error TS(2339) FIXME: Property 'height' does not exist on type 'HTMLElem... Remove this comment to see the full error message
    textColorCanvas.height = viewport.height;

    await page.render({ canvasContext: context, viewport }).promise;
    const imageData = context.getImageData(
      0,
      0,
      (textColorCanvas as HTMLCanvasElement).width,
      (textColorCanvas as HTMLCanvasElement).height
    );
    const data = imageData.data;
    const colorHex = (
      document.getElementById('text-color-input') as HTMLInputElement
    ).value;
    const { r, g, b } = hexToRgb(colorHex);
    const darknessThreshold = 120;

    for (let i = 0; i < data.length; i += 4) {
      if (
        data[i] < darknessThreshold &&
        data[i + 1] < darknessThreshold &&
        data[i + 2] < darknessThreshold
      ) {
        data[i] = r * 255;
        data[i + 1] = g * 255;
        data[i + 2] = b * 255;
      }
    }
    context.putImageData(imageData, 0, 0);
  } catch (error) {
    noteError(error);
    console.error('Erro ao atualizar pré-visualização:', error);
    showAlert(
      'Erro',
      error.message || 'Não foi possível atualizar a pré-visualização. Por favor, tente novamente.'
    );
  } finally {
    isRenderingPreview = false;
  }
}

export async function setupTextColorTool() {
  const originalCanvas = document.getElementById('original-canvas');
  const colorInput = document.getElementById('text-color-input');

  // A interface abre antes do upload; sem arquivo ainda não há o que prever.
  if (!originalCanvas || !colorInput || !state.files[0]) return;

  // Debounce the preview update for performance
  colorInput.addEventListener('input', () => {
    clearTimeout(renderTimeout);
    renderTimeout = setTimeout(updateTextColorPreview, 250);
  });

  // @ts-expect-error TS(2304) FIXME: Cannot find name 'pdfjsLib'.
  const pdf = await pdfjsLib.getDocument(
    await readFileAsArrayBuffer(state.files[0])
  ).promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: 0.8 });

  // @ts-expect-error TS(2339) FIXME: Property 'width' does not exist on type 'HTMLEleme... Remove this comment to see the full error message
  originalCanvas.width = viewport.width;
  // @ts-expect-error TS(2339) FIXME: Property 'height' does not exist on type 'HTMLElem... Remove this comment to see the full error message
  originalCanvas.height = viewport.height;

  await page.render({
    canvasContext: (originalCanvas as HTMLCanvasElement).getContext('2d'),
    viewport,
  }).promise;
  await updateTextColorPreview();
}

export async function changeTextColor() {
  if (!state.pdfDoc) {
    showAlert('Erro', 'PDF não carregado.');
    return;
  }

  // @ts-expect-error TS(2339) FIXME: Property 'value' does not exist on type 'HTMLEleme... Remove this comment to see the full error message
  const colorHex = document.getElementById('text-color-input').value;
  const { r, g, b } = hexToRgb(colorHex);
  const darknessThreshold = 120;

  showLoader('Alterando cor do texto...');
  try {
    const newPdfDoc = await PDFLibDocument.create();
    // @ts-expect-error TS(2304) FIXME: Cannot find name 'pdfjsLib'.
    const pdf = await pdfjsLib.getDocument(
      await readFileAsArrayBuffer(state.files[0])
    ).promise;

    for (let i = 1; i <= pdf.numPages; i++) {
      showLoader(`Processando página ${i} de ${pdf.numPages}...`);
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 2.0 }); // High resolution for quality

      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const context = canvas.getContext('2d');

      await page.render({ canvasContext: context, viewport }).promise;

      const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;

      for (let j = 0; j < data.length; j += 4) {
        if (
          data[j] < darknessThreshold &&
          data[j + 1] < darknessThreshold &&
          data[j + 2] < darknessThreshold
        ) {
          data[j] = r * 255;
          data[j + 1] = g * 255;
          data[j + 2] = b * 255;
        }
      }
      context.putImageData(imageData, 0, 0);

      const pngImageBytes = await new Promise((resolve) =>
        canvas.toBlob((blob) => {
          const reader = new FileReader();
          // @ts-expect-error TS(2769) FIXME: No overload matches this call.
          reader.onload = () => resolve(new Uint8Array(reader.result));
          reader.readAsArrayBuffer(blob);
        }, 'image/png')
      );

      const pngImage = await newPdfDoc.embedPng(pngImageBytes as ArrayBuffer);
      const newPage = newPdfDoc.addPage([viewport.width, viewport.height]);
      newPage.drawImage(pngImage, {
        x: 0,
        y: 0,
        width: viewport.width,
        height: viewport.height,
      });
    }

    const newPdfBytes = await newPdfDoc.save();
    downloadFile(
      new Blob([new Uint8Array(newPdfBytes)], { type: 'application/pdf' }),
      'text-color-changed.pdf'
    );
  } catch (e) {
    noteError(e);
    console.error('Erro ao alterar cor do texto:', e);
    showAlert('Erro', 'Não foi possível alterar a cor do texto. Por favor, tente novamente.');  
  } finally {
    hideLoader();
  }
}
