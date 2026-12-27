// Zero-dependency Web-API barcode parser supporting .txt, .csv, and .xlsx (OOXML ZIP).
// Uses built-in DecompressionStream('deflate-raw') — no eval(), no SheetJS bloat, fast on Workers.

const textDecoder = new TextDecoder('utf-8');

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&amp;/g, '&');
}

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const safeCopy = new Uint8Array(compressed.byteLength);
  safeCopy.set(compressed);
  await writer.write(safeCopy);
  await writer.close();

  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }

  const out = new Uint8Array(total);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.byteLength;
  }
  return out;
}

/**
 * Extract named files from a ZIP archive (supports STORE method 0 and DEFLATE method 8).
 */
async function readZipEntries(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = new Map<string, Uint8Array>();

  // Find End of Central Directory signature (0x06054b50)
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.byteLength - 65557);
  for (let i = bytes.byteLength - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid XLSX archive: missing EOCD header');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  let pos = cdOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (view.getUint32(pos, true) !== 0x02014b50) break;
    const method = view.getUint16(pos + 10, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localHeaderOffset = view.getUint32(pos + 42, true);

    const name = textDecoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    // Only decompress files relevant to extracting first sheet text
    const isRelevant =
      name === 'xl/sharedStrings.xml' ||
      name === 'xl/workbook.xml' ||
      name === 'xl/_rels/workbook.xml.rels' ||
      name.startsWith('xl/worksheets/');
    if (!isRelevant) continue;

    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) continue;
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawData = bytes.subarray(dataStart, dataStart + compressedSize);

    if (method === 0) {
      entries.set(name, rawData);
    } else if (method === 8) {
      entries.set(name, await inflateRaw(rawData));
    }
  }

  return entries;
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const siRe = /<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g;
  const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRe.exec(xml)) !== null) {
    const inner = siMatch[1];
    if (inner === undefined) {
      strings.push('');
      continue;
    }
    let combined = '';
    let tMatch: RegExpExecArray | null;
    tRe.lastIndex = 0;
    while ((tMatch = tRe.exec(inner)) !== null) {
      combined += decodeXmlEntities(tMatch[1]);
    }
    strings.push(combined);
  }
  return strings;
}

function findFirstSheetPath(entries: Map<string, Uint8Array>): string | null {
  const wbBytes = entries.get('xl/workbook.xml');
  const relsBytes = entries.get('xl/_rels/workbook.xml.rels');
  if (wbBytes && relsBytes) {
    const wbXml = textDecoder.decode(wbBytes);
    const relsXml = textDecoder.decode(relsBytes);
    const sheetMatch = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(wbXml);
    if (sheetMatch) {
      const rId = sheetMatch[1];
      const relRe = new RegExp(`<Relationship\\b[^>]*\\bId="${rId}"[^>]*\\bTarget="([^"]+)"`);
      const relReAlt = new RegExp(`<Relationship\\b[^>]*\\bTarget="([^"]+)"[^>]*\\bId="${rId}"`);
      const target = relRe.exec(relsXml)?.[1] ?? relReAlt.exec(relsXml)?.[1];
      if (target) {
        const clean = target.replace(/^\/+/, '');
        const full = clean.startsWith('xl/') ? clean : `xl/${clean}`;
        if (entries.has(full)) return full;
      }
    }
  }
  if (entries.has('xl/worksheets/sheet1.xml')) return 'xl/worksheets/sheet1.xml';
  for (const key of entries.keys()) {
    if (key.startsWith('xl/worksheets/') && key.endsWith('.xml')) return key;
  }
  return null;
}

function parseWorksheetCells(xml: string, sharedStrings: string[]): string[] {
  const barcodes: string[] = [];
  const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  const typeAttrRe = /\bt="([^"]+)"/;
  const valueRe = /<v\b[^>]*>([\s\S]*?)<\/v>/;
  const inlineTextRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;

  let match: RegExpExecArray | null;
  while ((match = cellRe.exec(xml)) !== null) {
    const attrs = match[1];
    const body = match[2];
    if (body === undefined) continue;
    const cellType = typeAttrRe.exec(attrs)?.[1] ?? '';

    let value = '';
    if (cellType === 'inlineStr') {
      inlineTextRe.lastIndex = 0;
      let tMatch: RegExpExecArray | null;
      while ((tMatch = inlineTextRe.exec(body)) !== null) {
        value += decodeXmlEntities(tMatch[1]);
      }
    } else {
      const rawVal = valueRe.exec(body)?.[1];
      if (rawVal === undefined) continue;
      if (cellType === 's') {
        const idx = parseInt(rawVal, 10);
        value = sharedStrings[idx] ?? '';
      } else {
        value = decodeXmlEntities(rawVal);
      }
    }

    const trimmed = value.trim();
    if (trimmed.length > 0) {
      barcodes.push(trimmed);
    }
  }

  return barcodes;
}

export class BarcodeParser {
  /**
   * Parse barcodes from raw text (newline, carriage return, comma, or semicolon separated).
   */
  static fromText(text: string): string[] {
    if (!text || typeof text !== 'string') return [];
    return text
      .split(/[\r\n,;]+/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  }

  /**
   * Parse barcodes from an uploaded file buffer (.txt, .csv, .xlsx).
   */
  static async fromBytes(bytes: Uint8Array, originalFilename: string): Promise<string[]> {
    const ext = (originalFilename.toLowerCase().split('.').pop() || '').trim();

    if (ext === 'txt' || ext === 'csv') {
      return this.fromText(textDecoder.decode(bytes));
    }

    if (ext === 'xls') {
      throw new Error('Legacy .xls format is not supported on the edge API. Please upload .xlsx, .csv, or .txt.');
    }

    if (ext === 'xlsx') {
      const entries = await readZipEntries(bytes);
      const sheetPath = findFirstSheetPath(entries);
      if (!sheetPath) return [];
      const ssBytes = entries.get('xl/sharedStrings.xml');
      const sharedStrings = ssBytes ? parseSharedStrings(textDecoder.decode(ssBytes)) : [];
      const sheetXml = textDecoder.decode(entries.get(sheetPath)!);
      return parseWorksheetCells(sheetXml, sharedStrings);
    }

    // Fallback: treat unknown extension as plain text
    return this.fromText(textDecoder.decode(bytes));
  }
}
