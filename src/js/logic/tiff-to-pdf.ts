import { noteError } from '../utils/error-hints.js';
import { showLoader, hideLoader, showAlert } from '../ui.js';
import { downloadFile, readFileAsArrayBuffer } from '../utils/helpers.js';
import { state } from '../state.js';
import { PDFDocument as PDFLibDocument } from 'pdf-lib';
import { decode } from 'tiff';

export async function tiffToPdf() {
  if (state.files.length === 0) {
    showAlert('Nenhum arquivo', 'Por favor, selecione pelo menos um arquivo TIFF.');
    return;
  }
  showLoader('Convertendo TIFF para PDF...');
  try {
    const pdfDoc = await PDFLibDocument.create();
    for (const file of state.files) {
      const tiffBytes = await readFileAsArrayBuffer(file);
      const ifds = decode(tiffBytes as any);

      for (const ifd of ifds) {
        const canvas = document.createElement('canvas');
        canvas.width = ifd.width;
        canvas.height = ifd.height;
        const ctx = canvas.getContext('2d');

        if (!ctx) {
          throw new Error('Falha ao obter contexto de canvas.');
        }

        const imageData = ctx.createImageData(ifd.width, ifd.height);
        const pixels = imageData.data;

        // Calculate samples per pixel from data length
        const totalPixels = ifd.width * ifd.height;
        const samplesPerPixel = ifd.data.length / totalPixels;

        // Convert TIFF data to RGBA
        for (let i = 0; i < totalPixels; i++) {
          const dstIndex = i * 4;

          if (samplesPerPixel === 1) {
            // Grayscale
            const gray = ifd.data[i];
            pixels[dstIndex] = gray;
            pixels[dstIndex + 1] = gray;
            pixels[dstIndex + 2] = gray;
            pixels[dstIndex + 3] = 255;
          } else if (samplesPerPixel === 3) {
            // RGB
            const srcIndex = i * 3;
            pixels[dstIndex] = ifd.data[srcIndex];
            pixels[dstIndex + 1] = ifd.data[srcIndex + 1];
            pixels[dstIndex + 2] = ifd.data[srcIndex + 2];
            pixels[dstIndex + 3] = 255;
          } else if (samplesPerPixel === 4) {
            // RGBA
            const srcIndex = i * 4;
            pixels[dstIndex] = ifd.data[srcIndex];
            pixels[dstIndex + 1] = ifd.data[srcIndex + 1];
            pixels[dstIndex + 2] = ifd.data[srcIndex + 2];
            pixels[dstIndex + 3] = ifd.data[srcIndex + 3];
          }
        }

        ctx.putImageData(imageData, 0, 0);

        const pngBlob = await new Promise<Blob>((res) =>
          canvas.toBlob(res!, 'image/png')
        );
        const pngBytes = await pngBlob.arrayBuffer();

        const pngImage = await pdfDoc.embedPng(pngBytes);
        const page = pdfDoc.addPage([pngImage.width, pngImage.height]);
        page.drawImage(pngImage, {
          x: 0,
          y: 0,
          width: pngImage.width,
          height: pngImage.height,
        });
      }
    }
    const pdfBytes = await pdfDoc.save();
    downloadFile(
      new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' }),
      'documento_tiff.pdf'
    );
  } catch (e) {
    noteError(e);
    console.error(e);
    showAlert(
      'Erro',
      'Falha ao converter TIFF para PDF. Um dos arquivos pode estar inválido ou corrompido.'
    );
  } finally {
    hideLoader();
  }
}
