import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const fontsDir = path.resolve(__dirname, '../src/assets/fonts');
const outputPath = path.resolve(__dirname, '../src/services/fontData.ts');

/**
 * Parse SFNT table directory from an OpenType (.otf) buffer.
 */
function parseTables(buf) {
  const numTables = buf.readUInt16BE(4);
  const tables = {};
  for (let i = 0; i < numTables; i++) {
    const off = 12 + i * 16;
    const tag = buf.slice(off, off + 4).toString('latin1');
    tables[tag] = {
      offset: buf.readUInt32BE(off + 8),
      length: buf.readUInt32BE(off + 12)
    };
  }
  return tables;
}

/**
 * Read a CFF INDEX structure starting at offset `pos`.
 */
function readCffIndex(cff, pos) {
  const count = cff.readUInt16BE(pos);
  if (count === 0) return { items: [], end: pos + 2 };
  const offSize = cff[pos + 2];
  const readOff = (idx) => {
    let v = 0;
    for (let j = 0; j < offSize; j++) {
      v = (v << 8) | cff[pos + 3 + idx * offSize + j];
    }
    return v;
  };
  const dataStart = pos + 3 + (count + 1) * offSize - 1;
  const items = [];
  for (let i = 0; i < count; i++) {
    items.push(cff.subarray(dataStart + readOff(i), dataStart + readOff(i + 1)));
  }
  return { items, end: dataStart + readOff(count) };
}

/**
 * Encode a CFF INDEX structure with 4-byte offsets.
 */
function writeCffIndex(items) {
  if (items.length === 0) return Buffer.from([0x00, 0x00]);
  const offSize = 4;
  const totalData = items.reduce((sum, item) => sum + item.length, 0);
  const header = Buffer.alloc(3 + (items.length + 1) * offSize);
  header.writeUInt16BE(items.length, 0);
  header[2] = offSize;
  let offset = 1;
  header.writeUInt32BE(offset, 3);
  for (let i = 0; i < items.length; i++) {
    offset += items[i].length;
    header.writeUInt32BE(offset, 3 + (i + 1) * offSize);
  }
  return Buffer.concat([header, ...items]);
}

/**
 * Encode an integer using 5-byte CFF Dict representation (deterministic fixed size).
 */
function encodeCffInt32(n) {
  const b = Buffer.alloc(5);
  b[0] = 29;
  b.writeInt32BE(n, 1);
  return b;
}

/**
 * Encode an integer compactly for CFF Dict.
 */
function encodeCffInt(n) {
  if (n >= -107 && n <= 107) {
    return Buffer.from([n + 139]);
  }
  if (n >= 108 && n <= 1131) {
    const v = n - 108;
    return Buffer.from([(v >> 8) + 247, v & 0xff]);
  }
  if (n >= -1131 && n <= -108) {
    const v = -n - 108;
    return Buffer.from([(v >> 8) + 251, v & 0xff]);
  }
  if (n >= -32768 && n <= 32767) {
    const b = Buffer.alloc(3);
    b[0] = 28;
    b.writeInt16BE(n, 1);
    return b;
  }
  return encodeCffInt32(n);
}

/**
 * Decode a CFF DICT buffer into [{ op, operands }] entries.
 */
function decodeCffDict(dict) {
  const entries = [];
  let i = 0;
  let operands = [];
  while (i < dict.length) {
    const b0 = dict[i++];
    if (b0 <= 21) {
      let op = b0;
      if (b0 === 12) {
        op = 0x0c00 | dict[i++];
      }
      entries.push({ op, operands });
      operands = [];
    } else if (b0 >= 32 && b0 <= 246) {
      operands.push(b0 - 139);
    } else if (b0 >= 247 && b0 <= 250) {
      operands.push((b0 - 247) * 256 + dict[i++] + 108);
    } else if (b0 >= 251 && b0 <= 254) {
      operands.push(-(b0 - 251) * 256 - dict[i++] - 108);
    } else if (b0 === 28) {
      operands.push(dict.readInt16BE(i));
      i += 2;
    } else if (b0 === 29) {
      operands.push(dict.readInt32BE(i));
      i += 4;
    } else if (b0 === 30) {
      while (i < dict.length) {
        const nib = dict[i++];
        if ((nib & 0x0f) === 0x0f || (nib >> 4) === 0x0f) break;
      }
      operands.push(0);
    } else {
      throw new Error(`Unexpected CFF dict byte: ${b0}`);
    }
  }
  return entries;
}

/**
 * Parse cmap format 4 subtable (BMP Unicode -> GID).
 */
function parseCmapFormat4(buf, offset) {
  const segCountX2 = buf.readUInt16BE(offset + 6);
  const segCount = segCountX2 / 2;
  const endCodeOff = offset + 14;
  const startCodeOff = endCodeOff + segCountX2 + 2;
  const idDeltaOff = startCodeOff + segCountX2;
  const idRangeOffsetOff = idDeltaOff + segCountX2;

  const map = {};
  for (let i = 0; i < segCount; i++) {
    const endCode = buf.readUInt16BE(endCodeOff + i * 2);
    const startCode = buf.readUInt16BE(startCodeOff + i * 2);
    const idDelta = buf.readInt16BE(idDeltaOff + i * 2);
    const idRangeOffset = buf.readUInt16BE(idRangeOffsetOff + i * 2);

    if (startCode === 0xffff) break;

    for (let cp = startCode; cp <= endCode; cp++) {
      let gid = 0;
      if (idRangeOffset === 0) {
        gid = (cp + idDelta) & 0xffff;
      } else {
        const glyphOff = idRangeOffsetOff + i * 2 + idRangeOffset + (cp - startCode) * 2;
        const val = buf.readUInt16BE(glyphOff);
        gid = val === 0 ? 0 : (val + idDelta) & 0xffff;
      }
      if (gid !== 0) {
        map[cp] = gid;
      }
    }
  }
  return map;
}

/**
 * Convert a name-keyed CFF table (from OpenType .otf) into a CID-keyed CFF (CIDFontType0C)
 * suitable for universal PDF 1.4+ embedding with /Identity-H.
 */
function convertNameKeyedCffToCid(rawCff, numGlyphs) {
  const hdrSize = rawCff[2];
  const nameIndex = readCffIndex(rawCff, hdrSize);
  const topDictIndex = readCffIndex(rawCff, nameIndex.end);
  const stringIndex = readCffIndex(rawCff, topDictIndex.end);
  const globalSubrsIndex = readCffIndex(rawCff, stringIndex.end);

  const topDictEntries = decodeCffDict(topDictIndex.items[0]);
  const getOp = (op) => topDictEntries.find((e) => e.op === op)?.operands;

  const charStringsOffset = getOp(17)?.[0];
  const privateOp = getOp(18);
  const fontBBox = getOp(5) || [0, -250, 1000, 940];
  const isFixedPitch = getOp(0x0c01);
  const italicAngle = getOp(0x0c02);
  const underlinePos = getOp(0x0c03);
  const underlineThick = getOp(0x0c04);

  if (charStringsOffset === undefined || !privateOp) {
    throw new Error('Missing CharStrings or Private dict in CFF');
  }

  const [privateSize, privateOffset] = privateOp;
  const charStringsIndex = readCffIndex(rawCff, charStringsOffset);
  if (charStringsIndex.items.length !== numGlyphs) {
    throw new Error(`CharStrings count ${charStringsIndex.items.length} != numGlyphs ${numGlyphs}`);
  }

  // Copy Private dict + optional local Subrs verbatim (Subrs offset inside Private is relative to Private start)
  const privateDictRaw = rawCff.subarray(privateOffset, privateOffset + privateSize);
  const privateEntries = decodeCffDict(privateDictRaw);
  const localSubrsRel = privateEntries.find((e) => e.op === 19)?.operands?.[0];
  let privateAndSubrs = Buffer.from(privateDictRaw);
  if (localSubrsRel !== undefined) {
    const localSubrsIdx = readCffIndex(rawCff, privateOffset + localSubrsRel);
    const localSubrsEnd = localSubrsIdx.end;
    if (localSubrsRel >= privateSize) {
      privateAndSubrs = Buffer.concat([
        privateDictRaw,
        Buffer.alloc(localSubrsRel - privateSize),
        rawCff.subarray(privateOffset + localSubrsRel, localSubrsEnd)
      ]);
    } else {
      throw new Error('Unexpected overlapping Local Subrs inside Private dict');
    }
  }

  // Build new String INDEX appending 'Adobe' and 'Identity'
  const baseSid = 391; // Standard CFF strings occupy SIDs 0..390
  const adobeSid = baseSid + stringIndex.items.length;
  const identitySid = adobeSid + 1;
  const newStrings = [...stringIndex.items, Buffer.from('Adobe', 'latin1'), Buffer.from('Identity', 'latin1')];

  const header = Buffer.from([1, 0, 4, 4]);
  const newNameIndex = writeCffIndex(nameIndex.items);
  const newStringIndex = writeCffIndex(newStrings);
  const newGlobalSubrsIndex = writeCffIndex(globalSubrsIndex.items);
  const newCharStringsIndex = writeCffIndex(charStringsIndex.items);

  // Identity charset (format 2): CID i = GID i for 1..numGlyphs-1
  const charset = Buffer.alloc(5);
  charset[0] = 2;
  charset.writeUInt16BE(1, 1);
  charset.writeUInt16BE(numGlyphs - 2, 3);

  // FDSelect (format 3): all glyphs mapped to FD 0
  const fdSelect = Buffer.alloc(8);
  fdSelect[0] = 3;
  fdSelect.writeUInt16BE(1, 1);
  fdSelect.writeUInt16BE(0, 3);
  fdSelect[5] = 0;
  fdSelect.writeUInt16BE(numGlyphs, 6);

  // Helper to build Top DICT and FDArray with fixed 5-byte integer offsets
  function buildTopDict(offsets) {
    const parts = [
      encodeCffInt(adobeSid),
      encodeCffInt(identitySid),
      encodeCffInt(0),
      Buffer.from([12, 30]), // ROS
      encodeCffInt(0),
      Buffer.from([12, 31]), // CIDFontVersion
      encodeCffInt(numGlyphs),
      Buffer.from([12, 34]), // CIDCount
      ...fontBBox.map(encodeCffInt),
      Buffer.from([5]), // FontBBox
      encodeCffInt32(offsets.charset),
      Buffer.from([15]), // charset
      encodeCffInt32(offsets.charStrings),
      Buffer.from([17]), // CharStrings
      encodeCffInt32(offsets.fdArray),
      Buffer.from([12, 36]), // FDArray
      encodeCffInt32(offsets.fdSelect),
      Buffer.from([12, 37]) // FDSelect
    ];
    if (isFixedPitch) {
      parts.push(encodeCffInt(isFixedPitch[0]), Buffer.from([12, 1]));
    }
    if (italicAngle) {
      parts.push(encodeCffInt(italicAngle[0]), Buffer.from([12, 2]));
    }
    if (underlinePos) {
      parts.push(encodeCffInt(underlinePos[0]), Buffer.from([12, 3]));
    }
    if (underlineThick) {
      parts.push(encodeCffInt(underlineThick[0]), Buffer.from([12, 4]));
    }
    return Buffer.concat(parts);
  }

  function buildFdArray(privateAbsOffset) {
    const fdDict = Buffer.concat([
      encodeCffInt32(privateSize),
      encodeCffInt32(privateAbsOffset),
      Buffer.from([18]) // Private
    ]);
    return writeCffIndex([fdDict]);
  }

  // First pass to compute exact fixed byte offsets
  const dummyTopDictIndex = writeCffIndex([
    buildTopDict({ charset: 0, charStrings: 0, fdArray: 0, fdSelect: 0 })
  ]);
  const dummyFdArray = buildFdArray(0);

  let cursor = header.length;
  cursor += newNameIndex.length;
  cursor += dummyTopDictIndex.length;
  cursor += newStringIndex.length;
  cursor += newGlobalSubrsIndex.length;
  const charsetOff = cursor;
  cursor += charset.length;
  const fdSelectOff = cursor;
  cursor += fdSelect.length;
  const charStringsOff = cursor;
  cursor += newCharStringsIndex.length;
  const fdArrayOff = cursor;
  cursor += dummyFdArray.length;
  const privateAbsOff = cursor;

  const finalTopDictIndex = writeCffIndex([
    buildTopDict({
      charset: charsetOff,
      charStrings: charStringsOff,
      fdArray: fdArrayOff,
      fdSelect: fdSelectOff
    })
  ]);
  const finalFdArray = buildFdArray(privateAbsOff);

  if (finalTopDictIndex.length !== dummyTopDictIndex.length || finalFdArray.length !== dummyFdArray.length) {
    throw new Error('CFF offset layout mismatch');
  }

  return Buffer.concat([
    header,
    newNameIndex,
    finalTopDictIndex,
    newStringIndex,
    newGlobalSubrsIndex,
    charset,
    fdSelect,
    newCharStringsIndex,
    finalFdArray,
    privateAndSubrs
  ]);
}

function extractFont(filename, pdfFontName) {
  const buf = fs.readFileSync(path.join(fontsDir, filename));
  const tables = parseTables(buf);

  const head = tables['head'].offset;
  const unitsPerEm = buf.readUInt16BE(head + 18);
  const bbox = [
    buf.readInt16BE(head + 36),
    buf.readInt16BE(head + 38),
    buf.readInt16BE(head + 40),
    buf.readInt16BE(head + 42)
  ];

  const hhea = tables['hhea'].offset;
  const ascender = buf.readInt16BE(hhea + 4);
  const descender = buf.readInt16BE(hhea + 6);
  const numHMetrics = buf.readUInt16BE(hhea + 34);

  const os2 = tables['OS/2'].offset;
  const capHeight = buf.readInt16BE(os2 + 88);
  const stemV = pdfFontName.includes('Bold') ? 140 : 80;

  const numGlyphs = buf.readUInt16BE(tables['maxp'].offset + 4);
  const hmtx = tables['hmtx'].offset;
  const widths = [];
  let lastWidth = 0;
  for (let gid = 0; gid < numGlyphs; gid++) {
    if (gid < numHMetrics) {
      lastWidth = buf.readUInt16BE(hmtx + gid * 4);
    }
    widths.push(Math.round((lastWidth * 1000) / unitsPerEm));
  }

  // Parse Unicode BMP cmap (platform 3 encoding 1, fallback platform 0 encoding 3)
  const cmapOff = tables['cmap'].offset;
  const numEnc = buf.readUInt16BE(cmapOff + 2);
  let chosenSub = -1;
  for (let i = 0; i < numEnc; i++) {
    const pid = buf.readUInt16BE(cmapOff + 4 + i * 8);
    const eid = buf.readUInt16BE(cmapOff + 6 + i * 8);
    const sOff = cmapOff + buf.readUInt32BE(cmapOff + 8 + i * 8);
    const fmt = buf.readUInt16BE(sOff);
    if (fmt === 4 && ((pid === 3 && eid === 1) || (pid === 0 && eid === 3 && chosenSub === -1))) {
      chosenSub = sOff;
    }
  }
  if (chosenSub === -1) throw new Error(`No format 4 cmap found in ${filename}`);
  const cpToGid = parseCmapFormat4(buf, chosenSub);

  // Convert CFF to CIDFontType0C and pre-compress with zlib level 9
  const rawCff = buf.subarray(tables['CFF '].offset, tables['CFF '].offset + tables['CFF '].length);
  const cidCff = convertNameKeyedCffToCid(rawCff, numGlyphs);
  const compressed = zlib.deflateSync(cidCff, { level: 9 });

  return {
    name: pdfFontName,
    unitsPerEm,
    bbox,
    ascender: Math.round((ascender * 1000) / unitsPerEm),
    descender: Math.round((descender * 1000) / unitsPerEm),
    capHeight: Math.round((capHeight * 1000) / unitsPerEm),
    stemV,
    numGlyphs,
    widths,
    cpToGid,
    cffLength: cidCff.length,
    cffDeflatedBase64: compressed.toString('base64')
  };
}

const regular = extractFont('Korzinka-Regular.otf', 'Korzinka-Regular');
const bold = extractFont('Korzinka-Bold.otf', 'Korzinka-Bold');

const ts = `// Auto-generated by scripts/extractFonts.mjs — do not edit manually.
// Contains CID-keyed CFF (CIDFontType0C) streams pre-compressed with FlateDecode
// plus Unicode->GID maps and advance widths for zero-dependency edge PDF generation.

export interface EmbeddedFontData {
  readonly name: string;
  readonly unitsPerEm: number;
  readonly bbox: readonly [number, number, number, number];
  readonly ascender: number;
  readonly descender: number;
  readonly capHeight: number;
  readonly stemV: number;
  readonly numGlyphs: number;
  readonly widths: readonly number[];
  readonly cpToGid: Readonly<Record<number, number>>;
  readonly cffLength: number;
  readonly cffDeflatedBase64: string;
}

export const KORZINKA_REGULAR: EmbeddedFontData = ${JSON.stringify(regular)};

export const KORZINKA_BOLD: EmbeddedFontData = ${JSON.stringify(bold)};
`;

fs.writeFileSync(outputPath, ts, 'utf-8');
console.log(
  `Generated ${outputPath}\n` +
    `  Regular: raw CFF ${regular.cffLength} B -> Flate ${Math.round((regular.cffDeflatedBase64.length * 3) / 4)} B (${regular.numGlyphs} glyphs, ${Object.keys(regular.cpToGid).length} codepoints)\n` +
    `  Bold:    raw CFF ${bold.cffLength} B -> Flate ${Math.round((bold.cffDeflatedBase64.length * 3) / 4)} B (${bold.numGlyphs} glyphs, ${Object.keys(bold.cpToGid).length} codepoints)`
);
