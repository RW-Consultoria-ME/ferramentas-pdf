import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import {
  parseTxt,
  parseCsv,
  parseXlsx,
  sanitizeFilename,
  getExtension,
  getNewNames,
  dedupeNames,
} from '@/js/logic/rename-pdfs';

describe('rename-pdfs helpers', () => {
  it('sanitizeFilename removes invalid characters and keeps spaces/hyphens', () => {
    expect(sanitizeFilename('Contrato: 2024/01 - Final?')).toBe(
      'Contrato_ 2024_01 - Final_'
    );
    expect(sanitizeFilename('  nome.  ')).toBe('nome');
  });

  it('getExtension returns the extension with dot', () => {
    expect(getExtension('a.pdf')).toBe('.pdf');
    expect(getExtension('arquivo.final.PDF')).toBe('.PDF');
    expect(getExtension('semext')).toBe('');
  });

  it('dedupeNames appends counters to repeated names', () => {
    expect(dedupeNames(['a', 'A', 'b', 'a'])).toEqual(['a', 'A (2)', 'b', 'a (3)']);
  });
});

describe('parseTxt', () => {
  it('reads one name per line, ignoring blanks and BOM', () => {
    const src = parseTxt('﻿primeiro\r\n\r\nsegundo\n  terceiro  \n');
    expect(src.columns).toEqual(['Nome']);
    expect(getNewNames(src, 0)).toEqual(['primeiro', 'segundo', 'terceiro']);
  });
});

describe('parseCsv', () => {
  it('parses semicolon CSV with header and quoted fields', () => {
    const src = parseCsv('id;nome\n1;"Silva; João"\n2;Maria\n');
    expect(src.columns).toEqual(['id', 'nome']);
    expect(getNewNames(src, 1)).toEqual(['Silva; João', 'Maria']);
  });

  it('parses comma CSV', () => {
    const src = parseCsv('nome,ano\nA,2020\nB,2021');
    expect(getNewNames(src, 0)).toEqual(['A', 'B']);
    expect(getNewNames(src, 1)).toEqual(['2020', '2021']);
  });
});

async function buildXlsx(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Plan1" sheetId="1" r:id="rId1"/></sheets></workbook>`
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0"?><Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/></Relationships>`
  );
  zip.file(
    'xl/sharedStrings.xml',
    `<?xml version="1.0"?><sst><si><t>codigo</t></si><si><t>nome</t></si><si><r><t>Relat</t></r><r><t>ório &amp; Anexo</t></r></si><si><t>Beta</t></si></sst>`
  );
  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0"?><worksheet><sheetData>
      <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
      <row r="2"><c r="A2"><v>10</v></c><c r="B2" t="s"><v>2</v></c></row>
      <row r="3"><c r="A3"><v>20</v></c><c r="B3" t="inlineStr"><is><t>Inline</t></is></c></row>
      <row r="4"><c r="A4"><v>30</v></c><c r="B4" t="s"><v>3</v></c></row>
      <row r="5"><c r="A5"/><c r="B5"/></row>
    </sheetData></worksheet>`
  );
  return zip.generateAsync({ type: 'arraybuffer' });
}

describe('parseXlsx', () => {
  it('reads header, shared strings, inline strings and numbers', async () => {
    const src = await parseXlsx(await buildXlsx());
    expect(src.columns).toEqual(['codigo', 'nome']);
    expect(getNewNames(src, 0)).toEqual(['10', '20', '30']);
    expect(getNewNames(src, 1)).toEqual(['Relatório & Anexo', 'Inline', 'Beta']);
  });
});
