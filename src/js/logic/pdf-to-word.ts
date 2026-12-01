import { noteError } from '../utils/error-hints.js';
import { showLoader, hideLoader, showAlert } from '../ui.js';
import { downloadFile, readFileAsArrayBuffer } from '../utils/helpers.js';
import { state } from '../state.js';
import Tesseract from 'tesseract.js';
import JSZip from 'jszip';

interface TextFrame {
  text: string;
  xTwip: number;
  yTwip: number;
  wTwip: number;
  hTwip: number;
  szHalfPt: number;
  bold: boolean;
  italic: boolean;
}

interface PageResult {
  num: number;
  wTwip: number;
  hTwip: number;
  wEmu: number;
  hEmu: number;
  bgBlob: Blob;
  frames: TextFrame[];
}

export async function pdfToWord() {
  showLoader('Convertendo PDF para Word...');
  let isScanned = false;
  try {
    const file = state.files[0];
    const arrayBuffer = await readFileAsArrayBuffer(file);

    // @ts-expect-error TS(2304)
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

    // Detect scanned PDF
    const p1 = await pdf.getPage(1);
    const p1Text = await p1.getTextContent();
    isScanned = (p1Text.items || []).length <= 5;

    let ocrWorker: any = null;
    if (isScanned) {
      showLoader('PDF escaneado detectado. Iniciando OCR...');
      ocrWorker = await Tesseract.createWorker('por');
    }

    const pages: PageResult[] = [];

    for (let i = 1; i <= pdf.numPages; i++) {
      showLoader(`Processando página ${i} de ${pdf.numPages}...`);
      const page = await pdf.getPage(i);

      // Original page dimensions in points
      const vp1 = page.getViewport({ scale: 1.0 });
      const wPt = vp1.width;
      const hPt = vp1.height;
      const wTwip = Math.round(wPt * 20);
      const hTwip = Math.round(hPt * 20);
      const wEmu = Math.round(wPt * 12700);
      const hEmu = Math.round(hPt * 12700);

      // Render at high quality for background
      const SCALE = 2.5;
      const vp = page.getViewport({ scale: SCALE });
      const canvas = document.createElement('canvas');
      canvas.width = vp.width;
      canvas.height = vp.height;
      const ctx = canvas.getContext('2d')!;
      await page.render({ canvasContext: ctx, viewport: vp }).promise;

      // Background image (JPEG for smaller size)
      const bgBlob = await new Promise<Blob>((r) =>
        canvas.toBlob((b) => r(b!), 'image/jpeg', 0.88)
      );

      const frames: TextFrame[] = [];

      if (!isScanned) {
        // ── TEXT PDF: extract text positions from pdfjs ──
        const content = await page.getTextContent();
        const items = (content.items as any[]).filter(
          (item) => item.str && item.str.trim()
        );

        // Sort: top-to-bottom (PDF y is from bottom, so higher y = higher on page)
        items.sort((a, b) => {
          const dy = b.transform[5] - a.transform[5];
          if (Math.abs(dy) > 2) return dy;
          return a.transform[4] - b.transform[4];
        });

        // Group into text lines by Y proximity
        const lineGroups: (typeof items)[] = [];
        let cur: (typeof items) = [];
        for (const item of items) {
          if (cur.length === 0) {
            cur = [item];
          } else {
            const refY = cur[0].transform[5];
            if (Math.abs(item.transform[5] - refY) <= 3) {
              cur.push(item);
            } else {
              lineGroups.push([...cur]);
              cur = [item];
            }
          }
        }
        if (cur.length > 0) lineGroups.push(cur);

        for (const line of lineGroups) {
          const first = line[0];
          const t = first.transform;
          // Font size from transform matrix scale component
          const fontSize = Math.abs(t[3]) || Math.abs(t[0]) || 12;
          const xPt = t[4];
          const yPdfPt = t[5]; // PDF: origin bottom-left
          // Word: origin top-left → flip y
          const yWordPt = hPt - yPdfPt;
          const textWidth = line.reduce((s: number, item: any) => s + (item.width || 0), 0);

          const fontName: string = first.fontName || '';
          frames.push({
            text: line.map((item: any) => item.str).join(''),
            xTwip: Math.max(0, Math.round(xPt * 20)),
            yTwip: Math.max(0, Math.round((yWordPt - fontSize) * 20)),
            wTwip: Math.max(200, Math.round((textWidth + 20) * 20)),
            hTwip: Math.max(100, Math.round(fontSize * 1.6 * 20)),
            szHalfPt: Math.max(12, Math.round(fontSize * 2)),
            bold: /bold/i.test(fontName),
            italic: /italic|oblique/i.test(fontName),
          });
        }
      } else {
        // ── SCANNED PDF: OCR with word-level bounding boxes ──
        await ocrWorker.setParameters({ tessjs_create_hocr: '1' });
        const result = await ocrWorker.recognize(canvas);
        const words = parseHOCRWords(result.data.hocr || '');

        // Group OCR words into lines by Y center proximity
        const wSorted = [...words].sort((a, b) => {
          const aYc = (a.bbox.y0 + a.bbox.y1) / 2;
          const bYc = (b.bbox.y0 + b.bbox.y1) / 2;
          const dy = aYc - bYc;
          if (Math.abs(dy) > 8) return dy;
          return a.bbox.x0 - b.bbox.x0;
        });

        const wLines: (typeof wSorted)[] = [];
        let wCur: (typeof wSorted) = [];
        for (const word of wSorted) {
          if (wCur.length === 0) {
            wCur = [word];
          } else {
            const refYc = (wCur[0].bbox.y0 + wCur[0].bbox.y1) / 2;
            const curYc = (word.bbox.y0 + word.bbox.y1) / 2;
            if (Math.abs(curYc - refYc) <= 10) {
              wCur.push(word);
            } else {
              wLines.push([...wCur]);
              wCur = [word];
            }
          }
        }
        if (wCur.length > 0) wLines.push(wCur);

        for (const wLine of wLines) {
          const x0 = wLine[0].bbox.x0;
          const y0 = wLine[0].bbox.y0;
          const x1 = wLine[wLine.length - 1].bbox.x1;
          const y1 = Math.max(...wLine.map((w) => w.bbox.y1));

          // Canvas px → PDF points (divide by SCALE)
          const xPt = x0 / SCALE;
          const yPt = y0 / SCALE;
          const wPtLine = (x1 - x0) / SCALE + 20;
          const hPtLine = (y1 - y0) / SCALE;
          const fontSize = hPtLine * 0.75;

          frames.push({
            text: wLine.map((w) => w.text).join(' '),
            xTwip: Math.max(0, Math.round(xPt * 20)),
            yTwip: Math.max(0, Math.round(yPt * 20)),
            wTwip: Math.max(200, Math.round(wPtLine * 20)),
            hTwip: Math.max(100, Math.round(hPtLine * 20)),
            szHalfPt: Math.max(12, Math.round(fontSize * 2)),
            bold: false,
            italic: false,
          });
        }
      }

      pages.push({ num: i, wTwip, hTwip, wEmu, hEmu, bgBlob, frames });
    }

    if (ocrWorker) await ocrWorker.terminate();

    showLoader('Gerando documento Word...');
    const docxBlob = await buildDocx(pages);
    downloadFile(docxBlob, file.name.replace(/\.pdf$/i, '.docx'));

    showAlert(
      'Conversão Concluída',
      isScanned
        ? 'PDF escaneado convertido: texto OCR editável posicionado sobre imagem de fundo (preserva assinaturas e layout).'
        : 'PDF convertido para Word editável com posicionamento preciso do texto.'
    );
  } catch (e) {
    noteError(e);
    console.error(e);
    showAlert('Erro de Conversão', 'Falha ao converter PDF para Word. Tente novamente.');
  } finally {
    hideLoader();
  }
}

// ── DOCX builder ─────────────────────────────────────────────────────────────

async function buildDocx(pages: PageResult[]): Promise<Blob> {
  const zip = new JSZip();

  // Content types
  const imgOverrides = pages
    .map((_, i) => `<Override PartName="/word/media/bg${i + 1}.jpg" ContentType="image/jpeg"/>`)
    .join('\n  ');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  ${imgOverrides}
</Types>`
  );

  zip.folder('_rels')!.file(
    '.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );

  const wordFolder = zip.folder('word')!;
  const mediaFolder = wordFolder.folder('media')!;

  // Add background images
  for (let i = 0; i < pages.length; i++) {
    const data = await pages[i].bgBlob.arrayBuffer();
    mediaFolder.file(`bg${i + 1}.jpg`, data);
  }

  // Relationships: rId1=styles, rId2..N=images
  const imgRels = pages
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/bg${i + 1}.jpg"/>`
    )
    .join('\n  ');

  wordFolder.folder('_rels')!.file(
    'document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  ${imgRels}
</Relationships>`
  );

  // Build document body
  let body = '';
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    const rId = i + 2;
    const isLast = i === pages.length - 1;

    // ── Background image anchored at (0,0), behind doc ──
    body += `
    <w:p>
      <w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>
      <w:r>
        <w:drawing>
          <wp:anchor distT="0" distB="0" distL="0" distR="0"
            simplePos="0" relativeHeight="1" behindDoc="1"
            locked="0" layoutInCell="1" allowOverlap="0"
            xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
            <wp:simplePos x="0" y="0"/>
            <wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH>
            <wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV>
            <wp:extent cx="${p.wEmu}" cy="${p.hEmu}"/>
            <wp:effectExtent l="0" t="0" r="0" b="0"/>
            <wp:wrapNone/>
            <wp:docPr id="${i + 1}" name="bg${i + 1}"/>
            <wp:cNvGraphicFramePr/>
            <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
              <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
                <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
                  <pic:nvPicPr>
                    <pic:cNvPr id="${i + 1}" name="bg${i + 1}.jpg"/>
                    <pic:cNvPicPr><a:picLocks noChangeAspect="1"/></pic:cNvPicPr>
                  </pic:nvPicPr>
                  <pic:blipFill>
                    <a:blip r:embed="rId${rId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/>
                    <a:stretch><a:fillRect/></a:stretch>
                  </pic:blipFill>
                  <pic:spPr>
                    <a:xfrm><a:off x="0" y="0"/><a:ext cx="${p.wEmu}" cy="${p.hEmu}"/></a:xfrm>
                    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
                  </pic:spPr>
                </pic:pic>
              </a:graphicData>
            </a:graphic>
          </wp:anchor>
        </w:drawing>
      </w:r>
    </w:p>`;

    // ── Editable text frames positioned over background ──
    for (const frame of p.frames) {
      const lineH = frame.hTwip;
      body += `
    <w:p>
      <w:pPr>
        <w:framePr
          w:w="${frame.wTwip}"
          w:h="${frame.hTwip}"
          w:x="${frame.xTwip}"
          w:y="${frame.yTwip}"
          w:hAnchor="page"
          w:vAnchor="page"
          w:hRule="exact"/>
        <w:spacing w:before="0" w:after="0" w:line="${lineH}" w:lineRule="exact"/>
        <w:shd w:val="clear" w:color="auto" w:fill="FFFFFF"/>
      </w:pPr>
      <w:r>
        <w:rPr>
          <w:sz w:val="${frame.szHalfPt}"/>
          <w:szCs w:val="${frame.szHalfPt}"/>
          ${frame.bold ? '<w:b/><w:bCs/>' : ''}
          ${frame.italic ? '<w:i/><w:iCs/>' : ''}
        </w:rPr>
        <w:t xml:space="preserve">${escapeXml(frame.text)}</w:t>
      </w:r>
    </w:p>`;
    }

    // ── Section break with page size and zero margins ──
    body += `
    <w:p>
      <w:pPr>
        <w:spacing w:before="0" w:after="0"/>
        <w:sectPr>
          <w:pgSz w:w="${p.wTwip}" w:h="${p.hTwip}"/>
          <w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0"
                   w:header="0" w:footer="0" w:gutter="0"/>
        </w:sectPr>
      </w:pPr>
    </w:p>`;

    // Last page doesn't need an extra sectPr paragraph (handled in w:body closing)
    if (isLast) break;
  }

  const lastPage = pages[pages.length - 1];
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document
  xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${body}
    <w:sectPr>
      <w:pgSz w:w="${lastPage.wTwip}" w:h="${lastPage.hTwip}"/>
      <w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0"
               w:header="0" w:footer="0" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  wordFolder.file('document.xml', documentXml);

  wordFolder.file(
    'styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>
        <w:sz w:val="22"/>
        <w:szCs w:val="22"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr><w:spacing w:after="0"/></w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
</w:styles>`
  );

  return zip.generateAsync({ type: 'blob' });
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function parseHOCRWords(
  hocrText: string
): Array<{ text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }> {
  const parser = new DOMParser();
  const doc = parser.parseFromString(hocrText, 'text/html');
  const words: Array<{ text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }> = [];
  doc.querySelectorAll('.ocrx_word').forEach((el) => {
    const title = el.getAttribute('title') || '';
    const text = el.textContent?.trim() || '';
    if (!text) return;
    const m = title.match(/bbox (\d+) (\d+) (\d+) (\d+)/);
    if (m) {
      words.push({
        text,
        bbox: { x0: +m[1], y0: +m[2], x1: +m[3], y1: +m[4] },
      });
    }
  });
  return words;
}

function escapeXml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
