// Ultra-fast pure-vector PDF 1.4 generator built for Cloudflare Workers.
// Key optimizations for up to 10,000+ cards at minimal CPU & file size:
//   1. Code 128 barcodes rendered via an embedded 107-glyph PDF Type3 vector font (~9 B/barcode vs ~950 B).
//   2. Static card text & vector SVG social icons stored once in a shared Form XObject (/S).
//   3. Pre-compressed Korzinka-Regular & Korzinka-Bold CIDFontType0C fonts (zero runtime zlib/fontkit).
//   4. Pre-allocated Uint8Array ByteWriter with cached per-slot transforms and module scale strings.

import { CARDS_PER_PAGE, PAPER_CONFIG } from '../config.js';
import { CODE128_PATTERNS, encodeCode128SymbolsInto } from './code128.js';
import { KORZINKA_BOLD, KORZINKA_REGULAR, type EmbeddedFontData } from './fontData.js';
import { svgPathToPdfOps } from './svgPath.js';

export interface GiftCardOptions {
  amount: number | string;
  expiryDate: string; // YYYY-MM-DD or DD.MM.YYYY
  barcodes: string[];
}

export interface FormattedTexts {
  amountUz: string;
  amountRu: string;
  titleUz: string;
  titleRu: string;
  descUz: string;
  descRu: string;
  socialHandle: string;
  website: string;
  phone: string;
}

const MM_TO_PT = 2.834645669291339;
const mm = (val: number): number => val * MM_TO_PT;
const PAPER_WIDTH_PT = mm(PAPER_CONFIG.widthMm);
const PAPER_HEIGHT_PT = mm(PAPER_CONFIG.heightMm);

const textEncoder = new TextEncoder();

// Standard Helvetica glyph widths (per 1000 em) for printable ASCII 32..126
const HELVETICA_WIDTHS: readonly number[] = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584
];
const HELVETICA_ASCENDER = 718;

// Precompiled PDF vector paths for social icons (Facebook, Instagram, Telegram)
const FB_ICON_OPS = svgPathToPdfOps(
  'M279.14 288l14.22-92.66h-88.91v-60.13c0-25.35 12.42-50.06 52.24-50.06h40.42V6.26S260.43 0 225.36 0c-73.22 0-121.08 44.38-121.08 124.72v70.62H22.89V288h81.39v224h100.17V288z'
);
const IG_ICON_OPS = svgPathToPdfOps(
  'M224.1 141c-63.6 0-114.9 51.3-114.9 114.9s51.3 114.9 114.9 114.9S339 319.5 339 255.9 287.7 141 224.1 141zm0 189.6c-41.1 0-74.7-33.5-74.7-74.7s33.5-74.7 74.7-74.7 74.7 33.5 74.7 74.7-33.6 74.7-74.7 74.7zm146.4-194.3c0 14.9-12 26.8-26.8 26.8-14.9 0-26.8-12-26.8-26.8s12-26.8 26.8-26.8 26.8 12 26.8 26.8zm76.1 27.2c-1.7-35.9-9.9-67.7-36.2-93.9-26.2-26.2-58-34.4-93.9-36.2-37-2.1-147.9-2.1-184.9 0-35.8 1.7-67.6 9.9-93.9 36.1s-34.4 58-36.2 93.9c-2.1 37-2.1 147.9 0 184.9 1.7 35.9 9.9 67.7 36.2 93.9s58 34.4 93.9 36.2c37 2.1 147.9 2.1 184.9 0 35.9-1.7 67.7-9.9 93.9-36.2 26.2-26.2 34.4-58 36.2-93.9 2.1-37 2.1-147.8 0-184.8zM398.8 388c-7.8 19.6-22.9 34.7-42.6 42.6-29.5 11.7-99.5 9-132.1 9s-102.7 2.6-132.1-9c-19.6-7.8-34.7-22.9-42.6-42.6-11.7-29.5-9-99.5-9-132.1s-2.6-102.7 9-132.1c7.8-19.6 22.9-34.7 42.6-42.6 29.5-11.7 99.5-9 132.1-9s102.7-2.6 132.1 9c19.6 7.8 34.7 22.9 42.6 42.6 11.7 29.5 9 99.5 9 132.1s2.7 102.7-9 132.1z'
);
const TG_ICON_OPS = svgPathToPdfOps(
  'M248,8C111.033,8,0,119.033,0,256S111.033,504,248,504,496,392.967,496,256,384.967,8,248,8ZM362.952,176.66c-3.732,39.215-19.881,134.378-28.1,178.3-3.476,18.584-10.322,24.816-16.948,25.425-14.4,1.326-25.338-9.517-39.287-18.661-21.827-14.308-34.158-23.215-55.346-37.177-24.485-16.135-8.612-25,5.342-39.5,3.652-3.793,67.107-61.51,68.335-66.746.153-.655.3-3.1-1.154-4.384s-3.59-.849-5.135-.5q-3.283.746-104.608,69.142-14.845,10.194-26.894,9.934c-8.855-.191-25.888-5.006-38.551-9.123-15.531-5.048-27.875-7.717-26.8-16.291q.84-6.7,18.45-13.7,108.446-47.248,144.628-62.3c68.872-28.647,83.183-33.623,92.511-33.789,2.052-.034,6.639.474,9.61,2.885a10.452,10.452,0,0,1,3.53,6.716A43.765,43.765,0,0,1,362.952,176.66Z'
);

// Fast numeric formatting
function n2(v: number): string {
  const s = v.toFixed(2);
  return s.endsWith('.00') ? s.slice(0, -3) : s.replace(/(\.\d*?[1-9])0+$/, '$1');
}

function toPdfY(topDownY: number): number {
  return PAPER_HEIGHT_PT - topDownY;
}

// Precompute immutable geometry constants & slot transform prefixes (only 21 slots per sheet!)
const CARD_WIDTH_PT = mm(PAPER_CONFIG.cardWidthMm);
const CARD_HEIGHT_PT = mm(PAPER_CONFIG.cardHeightMm);
const OUTER_WIDTH_PT = mm(PAPER_CONFIG.outerCardWidthMm);
const OUTER_HEIGHT_PT = mm(PAPER_CONFIG.outerCardHeightMm);
const GAP_X_PT = mm(PAPER_CONFIG.horizontalGapMm);
const GAP_Y_PT = mm(PAPER_CONFIG.verticalGapMm);
const MARGIN_LEFT_PT = mm(PAPER_CONFIG.marginLeftMm);
const MARGIN_TOP_PT = mm(PAPER_CONFIG.marginTopMm);
const INNER_OFFSET_X = (OUTER_WIDTH_PT - CARD_WIDTH_PT) / 2;
const INNER_OFFSET_Y = (OUTER_HEIGHT_PT - CARD_HEIGHT_PT) / 2;

const PAD_TOP_PT = mm(2.8);
const PAD_LEFT_PT = mm(4.0);
const CONTENT_WIDTH_PT = CARD_WIDTH_PT - mm(8.0);
const BAR_WIDTH_PT = mm(28.0);
const BAR_HEIGHT_PT = mm(8.0);
const BAR_LOCAL_X = PAD_LEFT_PT + (CONTENT_WIDTH_PT - BAR_WIDTH_PT) / 2;
const BAR_LOCAL_BOTTOM_Y = CARD_HEIGHT_PT - (PAD_TOP_PT + BAR_HEIGHT_PT);
const BARCODE_TEXT_BASELINE_LOCAL_Y =
  CARD_HEIGHT_PT - (PAD_TOP_PT + BAR_HEIGHT_PT + mm(0.6) + (HELVETICA_ASCENDER / 1000) * 6.8);

const BAR_Y_STR = n2(BAR_LOCAL_BOTTOM_Y);
const BAR_X_STR = n2(BAR_LOCAL_X);
const BAR_H_STR = n2(BAR_HEIGHT_PT);
const BAR_TEXT_Y_STR = n2(BARCODE_TEXT_BASELINE_LOCAL_Y);
const BAR_CENTER_X = BAR_LOCAL_X + BAR_WIDTH_PT / 2;

const PAGE_BG_BYTES = textEncoder.encode(`1 g 0 0 ${n2(PAPER_WIDTH_PT)} ${n2(PAPER_HEIGHT_PT)} re f\n`);

// Precomputed 21 slot prefix byte arrays: "q 1 0 0 1 <x> <y> cm /S Do 0 g BT /B 1 Tf "
const SLOT_PREFIX_BYTES: readonly Uint8Array[] = Array.from({ length: CARDS_PER_PAGE }, (_, i) => {
  const col = Math.floor(i / PAPER_CONFIG.rows);
  const row = i % PAPER_CONFIG.rows;
  const cardX = MARGIN_LEFT_PT + col * (OUTER_WIDTH_PT + GAP_X_PT) + INNER_OFFSET_X;
  const cardTopY = MARGIN_TOP_PT + row * (OUTER_HEIGHT_PT + GAP_Y_PT) + INNER_OFFSET_Y;
  const cardBottomPdfY = toPdfY(cardTopY + CARD_HEIGHT_PT);
  return textEncoder.encode(`q 1 0 0 1 ${n2(cardX)} ${n2(cardBottomPdfY)} cm /S Do 0 g BT /B 1 Tf `);
});

// Precomputed barcode matrix middle tokens cached by totalModules (e.g. 90..350)
const BAR_MATRIX_SUFFIX_BYTES = textEncoder.encode(` 0 0 ${BAR_H_STR} ${BAR_X_STR} ${BAR_Y_STR} Tm (`);
const BAR_FONT_TO_TEXT_BYTES = textEncoder.encode(') Tj /H 6.8 Tf 0.3 Tc 1 0 0 1 ');
const TEXT_TAIL_BYTES = textEncoder.encode(') Tj ET Q\n');
const PDF_HEADER_BYTES = new Uint8Array([
  0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a,
  0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a
]);
const OBJ_MID_STREAM = textEncoder.encode('\nstream\n');
const OBJ_END_STREAM = textEncoder.encode('\nendstream\nendobj\n');
const OBJ_END = textEncoder.encode('\nendobj\n');

const SX_BYTES_CACHE: Array<Uint8Array | undefined> = [];
function getSxBytes(totalModules: number): Uint8Array {
  let cached = SX_BYTES_CACHE[totalModules];
  if (!cached) {
    cached = textEncoder.encode((BAR_WIDTH_PT / totalModules).toFixed(5));
    SX_BYTES_CACHE[totalModules] = cached;
  }
  return cached;
}

// Precompile immutable Type3 Code 128 font definitions (107 glyphs) once per isolate
const TYPE3_GLYPH_NAMES = CODE128_PATTERNS.map((_, i) => `/g${i}`).join(' ');
const TYPE3_WIDTHS = CODE128_PATTERNS.map((_, i) => (i === 106 ? '13000' : '11000')).join(' ');
const TYPE3_CHARPROC_BYTES: readonly Uint8Array[] = CODE128_PATTERNS.map((pattern, idx) => {
  const w = idx === 106 ? 13000 : 11000;
  let x = 0;
  const rects: string[] = [];
  for (let k = 0; k < pattern.length; k++) {
    const modW = (pattern.charCodeAt(k) - 48) * 1000;
    if ((k & 1) === 0) {
      rects.push(`${x} 0 ${modW} 1000 re`);
    }
    x += modW;
  }
  return textEncoder.encode(`${w} 0 0 0 ${w} 1000 d1 ${rects.join(' ')} f`);
});

// Precompute embedded CIDFontType0C assets once per isolate
interface PreparedFont {
  data: EmbeddedFontData;
  cffBytes: Uint8Array;
  toUnicodeBytes: Uint8Array;
  widthsArrayStr: string;
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function buildToUnicodeCmap(font: EmbeddedFontData): Uint8Array {
  const entries: Array<[number, number]> = [];
  for (const [cpStr, gid] of Object.entries(font.cpToGid)) {
    entries.push([gid, Number(cpStr)]);
  }
  entries.sort((a, b) => a[0] - b[0]);

  const lines: string[] = [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def',
    '/CMapType 2 def',
    '1 begincodespacerange',
    '<0000> <FFFF>',
    'endcodespacerange'
  ];

  for (let i = 0; i < entries.length; i += 100) {
    const chunk = entries.slice(i, i + 100);
    lines.push(`${chunk.length} beginbfchar`);
    for (const [gid, cp] of chunk) {
      const gHex = gid.toString(16).toUpperCase().padStart(4, '0');
      const uHex = cp.toString(16).toUpperCase().padStart(4, '0');
      lines.push(`<${gHex}> <${uHex}>`);
    }
    lines.push('endbfchar');
  }

  lines.push('endcmap', 'CMapName currentdict /CMap defineresource pop', 'end', 'end');
  return textEncoder.encode(lines.join('\n'));
}

function prepareFont(font: EmbeddedFontData): PreparedFont {
  return {
    data: font,
    cffBytes: base64ToBytes(font.cffDeflatedBase64),
    toUnicodeBytes: buildToUnicodeCmap(font),
    widthsArrayStr: `[0 [${font.widths.join(' ')}]]`
  };
}

const FONT_REGULAR = prepareFont(KORZINKA_REGULAR);
const FONT_BOLD = prepareFont(KORZINKA_BOLD);

// Growable raw byte writer — zero per-card string concat or TextEncoder overhead
class ByteWriter {
  buf: Uint8Array;
  pos = 0;

  constructor(initialCapacity: number) {
    this.buf = new Uint8Array(Math.max(1024, initialCapacity));
  }

  ensure(extra: number): void {
    const needed = this.pos + extra;
    if (needed <= this.buf.length) return;
    let nextCap = this.buf.length * 2;
    while (nextCap < needed) nextCap *= 2;
    const grown = new Uint8Array(nextCap);
    grown.set(this.buf.subarray(0, this.pos));
    this.buf = grown;
  }

  writeBytes(src: Uint8Array): void {
    this.ensure(src.length);
    this.buf.set(src, this.pos);
    this.pos += src.length;
  }

  writeAscii(str: string): void {
    const len = str.length;
    this.ensure(len);
    const b = this.buf;
    let p = this.pos;
    for (let i = 0; i < len; i++) {
      b[p++] = str.charCodeAt(i);
    }
    this.pos = p;
  }

  writeByte(byte: number): void {
    this.ensure(1);
    this.buf[this.pos++] = byte;
  }

  /**
   * Write a non-negative integer as ASCII digits directly (zero allocations).
   */
  writeUint(val: number): void {
    this.ensure(12);
    const b = this.buf;
    let p = this.pos;
    if (val === 0) {
      b[p++] = 48;
      this.pos = p;
      return;
    }
    const start = p;
    let n = val | 0;
    while (n > 0) {
      const q = (n / 10) | 0;
      b[p++] = 48 + (n - q * 10);
      n = q;
    }
    // Reverse digits in place
    let l = start;
    let r = p - 1;
    while (l < r) {
      const tmp = b[l];
      b[l] = b[r];
      b[r] = tmp;
      l++;
      r--;
    }
    this.pos = p;
  }

  /**
   * Write a number with 1 decimal place (fast fixed formatting for coordinates).
   */
  writeFixed1(val: number): void {
    this.ensure(14);
    let tenths = Math.round(val * 10);
    if (tenths < 0) {
      this.buf[this.pos++] = 45; // '-'
      tenths = -tenths;
    }
    const intPart = (tenths / 10) | 0;
    const frac = tenths - intPart * 10;
    this.writeUint(intPart);
    if (frac !== 0) {
      this.buf[this.pos++] = 46; // '.'
      this.buf[this.pos++] = 48 + frac;
    }
  }

  /**
   * Write raw bytes escaped as a PDF literal string body (inside `(` ... `)`).
   */
  writeEscapedRawBytes(src: Uint8Array, len: number): void {
    this.ensure(len * 2);
    const b = this.buf;
    let p = this.pos;
    for (let i = 0; i < len; i++) {
      const v = src[i];
      if (v === 40 || v === 41 || v === 92) {
        // '(', ')', '\'
        b[p++] = 92;
        b[p++] = v;
      } else if (v === 13) {
        // '\r' -> \r
        b[p++] = 92;
        b[p++] = 114;
      } else if (v === 10) {
        // '\n' -> \n
        b[p++] = 92;
        b[p++] = 110;
      } else {
        b[p++] = v;
      }
    }
    this.pos = p;
  }

  /**
   * Write printable ASCII characters of `str` escaped for PDF literal string body.
   */
  writeEscapedAsciiText(str: string): void {
    const len = str.length;
    this.ensure(len * 2);
    const b = this.buf;
    let p = this.pos;
    for (let i = 0; i < len; i++) {
      const v = str.charCodeAt(i);
      if (v < 32 || v > 126) continue;
      if (v === 40 || v === 41 || v === 92) {
        b[p++] = 92;
      }
      b[p++] = v;
    }
    this.pos = p;
  }

  writeZeroPadded10(val: number): void {
    this.ensure(10);
    const b = this.buf;
    let n = val;
    for (let i = 9; i >= 0; i--) {
      const q = (n / 10) | 0;
      b[this.pos + i] = 48 + (n - q * 10);
      n = q;
    }
    this.pos += 10;
  }

  toUint8Array(): Uint8Array {
    return this.buf.subarray(0, this.pos);
  }
}

function encodeFontHex(text: string, font: EmbeddedFontData): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const gid = font.cpToGid[text.charCodeAt(i)] ?? 0;
    out += gid.toString(16).toUpperCase().padStart(4, '0');
  }
  return out;
}

function measureTextWidth(text: string, font: EmbeddedFontData, fontSize: number): number {
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    const gid = font.cpToGid[text.charCodeAt(i)] ?? 0;
    total += font.widths[gid] ?? 0;
  }
  return (total / 1000) * fontSize;
}

function measureHelveticaWidth68(text: string): number {
  let units = 0;
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 32 || code > 126) continue;
    units += HELVETICA_WIDTHS[code - 32];
    count++;
  }
  return units * 0.0068 + (count > 1 ? (count - 1) * 0.3 : 0);
}

function lineHeightPt(font: EmbeddedFontData, fontSize: number, lineGap: number): number {
  return ((font.ascender - font.descender) / 1000) * fontSize + lineGap;
}

function wrapText(text: string, font: EmbeddedFontData, fontSize: number, maxWidth: number): string[] {
  const result: string[] = [];
  for (const para of text.split('\n')) {
    if (!para) {
      result.push('');
      continue;
    }
    if (measureTextWidth(para, font, fontSize) <= maxWidth) {
      result.push(para);
      continue;
    }
    const words = para.split(' ');
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (measureTextWidth(candidate, font, fontSize) <= maxWidth) {
        line = candidate;
      } else {
        if (line) result.push(line);
        line = word;
      }
    }
    if (line) result.push(line);
  }
  return result;
}

function buildStaticCardBytes(texts: FormattedTexts): Uint8Array {
  const barHeightPt = mm(8.0);
  const textY = PAD_TOP_PT + barHeightPt + mm(0.6);

  const uzTitleY = textY + mm(3.4);
  const uzTitleBaseline = uzTitleY + (KORZINKA_BOLD.ascender / 1000) * 7.2;

  const uzBodyY = uzTitleY + mm(3.0);
  const uzLines = wrapText(texts.descUz, KORZINKA_REGULAR, 5.1, CONTENT_WIDTH_PT);
  const bodyLineHeight = lineHeightPt(KORZINKA_REGULAR, 5.1, 0.5);
  const uzHeight = uzLines.length * bodyLineHeight;

  const ruTitleY = uzBodyY + uzHeight + mm(1.3);
  const ruTitleBaseline = ruTitleY + (KORZINKA_BOLD.ascender / 1000) * 7.2;

  const ruBodyY = ruTitleY + mm(3.0);
  const ruLines = wrapText(texts.descRu, KORZINKA_REGULAR, 5.1, CONTENT_WIDTH_PT);

  const footerY = CARD_HEIGHT_PT - mm(3.6);
  const footerBaseline = footerY + (KORZINKA_REGULAR.ascender / 1000) * 5.2;
  const iconSizePt = mm(2.0);
  const iconScale = iconSizePt / 512;
  const iconTopY = footerY - 0.4;

  const webWidth = measureTextWidth(texts.website, KORZINKA_REGULAR, 5.2);
  const webX = PAD_LEFT_PT + (CONTENT_WIDTH_PT - webWidth) / 2;
  const phoneWidth = measureTextWidth(texts.phone, KORZINKA_REGULAR, 5.2);
  const phoneX = PAD_LEFT_PT + CONTENT_WIDTH_PT - phoneWidth;
  const handleX = PAD_LEFT_PT + iconSizePt * 3.3;

  const yFromTop = (ty: number) => CARD_HEIGHT_PT - ty;

  const ops: string[] = [
    '0 g',
    `BT /F2 7.2 Tf 1 0 0 1 ${n2(PAD_LEFT_PT)} ${n2(yFromTop(uzTitleBaseline))} Tm <${encodeFontHex(texts.titleUz, KORZINKA_BOLD)}> Tj ET`,
    'BT /F1 5.1 Tf'
  ];

  let curBaseline = uzBodyY + (KORZINKA_REGULAR.ascender / 1000) * 5.1;
  for (let i = 0; i < uzLines.length; i++) {
    ops.push(`1 0 0 1 ${n2(PAD_LEFT_PT)} ${n2(yFromTop(curBaseline))} Tm <${encodeFontHex(uzLines[i], KORZINKA_REGULAR)}> Tj`);
    curBaseline += bodyLineHeight;
  }
  ops.push('ET');

  ops.push(
    `BT /F2 7.2 Tf 1 0 0 1 ${n2(PAD_LEFT_PT)} ${n2(yFromTop(ruTitleBaseline))} Tm <${encodeFontHex(texts.titleRu, KORZINKA_BOLD)}> Tj ET`,
    'BT /F1 5.1 Tf'
  );
  curBaseline = ruBodyY + (KORZINKA_REGULAR.ascender / 1000) * 5.1;
  for (let i = 0; i < ruLines.length; i++) {
    ops.push(`1 0 0 1 ${n2(PAD_LEFT_PT)} ${n2(yFromTop(curBaseline))} Tm <${encodeFontHex(ruLines[i], KORZINKA_REGULAR)}> Tj`);
    curBaseline += bodyLineHeight;
  }
  ops.push('ET', '0 g');

  const drawIcon = (iconOps: string, xOffset: number) => {
    ops.push(
      `q ${iconScale.toFixed(6)} 0 0 ${(-iconScale).toFixed(6)} ${n2(xOffset)} ${n2(yFromTop(iconTopY))} cm`,
      iconOps,
      'f Q'
    );
  };
  drawIcon(FB_ICON_OPS, PAD_LEFT_PT);
  drawIcon(IG_ICON_OPS, PAD_LEFT_PT + iconSizePt * 0.95);
  drawIcon(TG_ICON_OPS, PAD_LEFT_PT + iconSizePt * 2.0);

  ops.push(
    'BT /F1 5.2 Tf',
    `1 0 0 1 ${n2(handleX)} ${n2(yFromTop(footerBaseline))} Tm <${encodeFontHex(texts.socialHandle, KORZINKA_REGULAR)}> Tj`,
    `1 0 0 1 ${n2(webX)} ${n2(yFromTop(footerBaseline))} Tm <${encodeFontHex(texts.website, KORZINKA_REGULAR)}> Tj`,
    `1 0 0 1 ${n2(phoneX)} ${n2(yFromTop(footerBaseline))} Tm <${encodeFontHex(texts.phone, KORZINKA_REGULAR)}> Tj`,
    'ET\n'
  );

  return textEncoder.encode(ops.join('\n'));
}

class PdfDocWriter {
  readonly out: ByteWriter;
  readonly offsets: number[] = [0]; // 1-indexed object IDs

  constructor(estimatedBytes: number) {
    this.out = new ByteWriter(estimatedBytes);
    this.out.writeBytes(PDF_HEADER_BYTES);
  }

  addObject(body: string): number {
    const id = this.offsets.length;
    this.offsets.push(this.out.pos);
    this.out.writeUint(id);
    this.out.writeAscii(' 0 obj\n');
    this.out.writeAscii(body);
    this.out.writeBytes(OBJ_END);
    return id;
  }

  addStreamObject(dict: string, data: Uint8Array): number {
    const id = this.offsets.length;
    this.offsets.push(this.out.pos);
    this.out.writeUint(id);
    this.out.writeAscii(' 0 obj\n');
    this.out.writeAscii(dict);
    this.out.writeBytes(OBJ_MID_STREAM);
    this.out.writeBytes(data);
    this.out.writeBytes(OBJ_END_STREAM);
    return id;
  }

  beginStreamObject(): { id: number; lenOffset: number; streamStart: number } {
    const id = this.offsets.length;
    this.offsets.push(this.out.pos);
    this.out.writeUint(id);
    this.out.writeAscii(' 0 obj\n<< /Length ');
    const lenOffset = this.out.pos;
    // Reserve fixed 10-digit length placeholder (valid PDF integer)
    this.out.writeAscii('0000000000 >>\nstream\n');
    const streamStart = this.out.pos;
    return { id, lenOffset, streamStart };
  }

  endStreamObject(lenOffset: number, streamStart: number): void {
    const streamLen = this.out.pos - streamStart;
    this.out.writeBytes(OBJ_END_STREAM);
    // Patch length placeholder in-place
    let n = streamLen;
    for (let i = 9; i >= 0; i--) {
      const q = (n / 10) | 0;
      this.out.buf[lenOffset + i] = 48 + (n - q * 10);
      n = q;
    }
  }

  reserveObject(): number {
    const id = this.offsets.length;
    this.offsets.push(0);
    return id;
  }

  writeReservedObject(id: number, body: string): void {
    this.offsets[id] = this.out.pos;
    this.out.writeUint(id);
    this.out.writeAscii(' 0 obj\n');
    this.out.writeAscii(body);
    this.out.writeBytes(OBJ_END);
  }

  finalize(rootId: number, infoId: number): Uint8Array {
    const xrefOffset = this.out.pos;
    const count = this.offsets.length;
    this.out.writeAscii('xref\n0 ');
    this.out.writeUint(count);
    this.out.writeAscii('\n0000000000 65535 f \n');
    for (let i = 1; i < count; i++) {
      this.out.writeZeroPadded10(this.offsets[i]);
      this.out.writeAscii(' 00000 n \n');
    }
    this.out.writeAscii('trailer\n<< /Size ');
    this.out.writeUint(count);
    this.out.writeAscii(' /Root ');
    this.out.writeUint(rootId);
    this.out.writeAscii(' 0 R /Info ');
    this.out.writeUint(infoId);
    this.out.writeAscii(' 0 R >>\nstartxref\n');
    this.out.writeUint(xrefOffset);
    this.out.writeAscii('\n%%EOF\n');
    return this.out.toUint8Array();
  }
}

function addEmbeddedCidFont(pdf: PdfDocWriter, prepared: PreparedFont): number {
  const { data, cffBytes, toUnicodeBytes, widthsArrayStr } = prepared;
  const fontFileId = pdf.addStreamObject(
    `<< /Length ${cffBytes.length} /Length1 ${data.cffLength} /Filter /FlateDecode /Subtype /CIDFontType0C >>`,
    cffBytes
  );
  const fontDescId = pdf.addObject(
    `<< /Type /FontDescriptor /FontName /${data.name} /Flags 4 ` +
      `/FontBBox [${data.bbox.join(' ')}] /ItalicAngle 0 ` +
      `/Ascent ${data.ascender} /Descent ${data.descender} ` +
      `/CapHeight ${data.capHeight} /StemV ${data.stemV} ` +
      `/FontFile3 ${fontFileId} 0 R >>`
  );
  const cidFontId = pdf.addObject(
    `<< /Type /Font /Subtype /CIDFontType0 /BaseFont /${data.name} ` +
      `/CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> ` +
      `/FontDescriptor ${fontDescId} 0 R /W ${widthsArrayStr} >>`
  );
  const toUnicodeId = pdf.addStreamObject(`<< /Length ${toUnicodeBytes.length} >>`, toUnicodeBytes);
  return pdf.addObject(
    `<< /Type /Font /Subtype /Type0 /BaseFont /${data.name} /Encoding /Identity-H ` +
      `/DescendantFonts [${cidFontId} 0 R] /ToUnicode ${toUnicodeId} 0 R >>`
  );
}

function addCode128Type3Font(pdf: PdfDocWriter): number {
  const charProcEntries: string[] = [];
  for (let i = 0; i < TYPE3_CHARPROC_BYTES.length; i++) {
    const procBytes = TYPE3_CHARPROC_BYTES[i];
    const procId = pdf.addStreamObject(`<< /Length ${procBytes.length} >>`, procBytes);
    charProcEntries.push(`/g${i} ${procId} 0 R`);
  }
  const charProcsId = pdf.addObject(`<< ${charProcEntries.join(' ')} >>`);
  const encodingId = pdf.addObject(
    `<< /Type /Encoding /Differences [0 ${TYPE3_GLYPH_NAMES}] >>`
  );
  return pdf.addObject(
    `<< /Type /Font /Subtype /Type3 /FontBBox [0 0 13000 1000] ` +
      `/FontMatrix [0.001 0 0 0.001 0 0] /CharProcs ${charProcsId} 0 R ` +
      `/Encoding ${encodingId} 0 R /FirstChar 0 /LastChar 106 /Widths [${TYPE3_WIDTHS}] >>`
  );
}

export class PdfGenerator {
  static formatNumber(val: number | string): string {
    const num = String(val).replace(/\D/g, '');
    if (!num) return '50 000';
    return num.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }

  static formatExpiryDate(dateStr: string): { dateUz: string; dateRu: string } {
    let year = 2027;
    let month = 11;
    let day = 31;

    if (dateStr) {
      if (dateStr.includes('-')) {
        const parts = dateStr.split('-');
        if (parts.length === 3) {
          year = parseInt(parts[0], 10) || 2027;
          month = (parseInt(parts[1], 10) || 12) - 1;
          day = parseInt(parts[2], 10) || 31;
        }
      } else if (dateStr.includes('.')) {
        const parts = dateStr.split('.');
        if (parts.length === 3) {
          day = parseInt(parts[0], 10) || 31;
          month = (parseInt(parts[1], 10) || 12) - 1;
          year = parseInt(parts[2], 10) || 2027;
        }
      }
    }

    const monthsUz = [
      'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
      'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'
    ];
    const monthsRu = [
      'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
      'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'
    ];

    const safeMonth = Math.max(0, Math.min(11, month));
    const safeDay = Math.max(1, Math.min(31, day));

    return {
      dateUz: `${year}-yilning ${safeDay}-${monthsUz[safeMonth]}gacha`,
      dateRu: `${safeDay} ${monthsRu[safeMonth]} ${year} г.`
    };
  }

  static getCardTexts(amount: number | string, expiryDate: string): FormattedTexts {
    const formattedAmount = this.formatNumber(amount);
    const { dateUz, dateRu } = this.formatExpiryDate(expiryDate);

    return {
      amountUz: `${formattedAmount} so‘m`,
      amountRu: `${formattedAmount} сум`,
      titleUz: `Karta qiymati — ${formattedAmount} so‘m`,
      titleRu: `Номинал карты — ${formattedAmount} сум`,
      descUz: `Karta Korzinka supermarketlar tarmog‘ida amal qiladi. Xaridlarga to‘lov\nsovg‘a kartasidan amalga oshirilganda, Korzinka kartasiga bonuslar\no‘tkazilmaydi. Karta ${dateUz} amal qiladi.\nKarta “Anglesey Food” MChJ XK xususiy mulki sanaladi.\nUshbu kartani avaylab saqlang.\nYo‘qotilgan taqdirda, uni qayta tiklab bera olmaymiz.`,
      descRu: `Карта принимается в сети супермаркетов «Корзинка». При оплате покупок\nподарочной картой, бонусы на накопительную карту не начисляются.\nКарта действительна до ${dateRu}\nКарта является собственностью ИП ООО «Anglesey Food».\nХраните эту карту бережно. В случае утери мы не сможем ее восстановить.`,
      socialHandle: '@korzinkauz',
      website: 'www.korzinka.uz',
      phone: '+998 78 140 14 14'
    };
  }

  /**
   * Generate a print-ready pure-vector PDF as Uint8Array.
   */
  static generatePdf(options: GiftCardOptions): Uint8Array {
    const barcodes = options.barcodes && options.barcodes.length > 0 ? options.barcodes : ['V0'];
    const totalCards = barcodes.length;
    const totalPages = Math.ceil(totalCards / CARDS_PER_PAGE);
    const texts = this.getCardTexts(options.amount, options.expiryDate);

    // Pre-allocate tight capacity to avoid reallocations (fonts ~95 KB + ~145 B/card + ~180 B/page)
    const pdf = new PdfDocWriter(100_000 + totalCards * 145 + totalPages * 200);

    const regularFontId = addEmbeddedCidFont(pdf, FONT_REGULAR);
    const boldFontId = addEmbeddedCidFont(pdf, FONT_BOLD);
    const helveticaFontId = pdf.addObject(
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
    );
    const barcodeFontId = addCode128Type3Font(pdf);

    const cardStaticBytes = buildStaticCardBytes(texts);
    const cardStaticXObjId = pdf.addStreamObject(
      `<< /Type /XObject /Subtype /Form /FormType 1 ` +
        `/BBox [0 0 ${n2(CARD_WIDTH_PT)} ${n2(CARD_HEIGHT_PT)}] ` +
        `/Resources << /Font << /F1 ${regularFontId} 0 R /F2 ${boldFontId} 0 R >> >> ` +
        `/Length ${cardStaticBytes.length} >>`,
      cardStaticBytes
    );

    const pageResourcesId = pdf.addObject(
      `<< /Font << /H ${helveticaFontId} 0 R /B ${barcodeFontId} 0 R >> ` +
        `/XObject << /S ${cardStaticXObjId} 0 R >> >>`
    );

    const pagesId = pdf.reserveObject();
    const pageIds: number[] = new Array(totalPages);
    const mediaBoxStr = `[0 0 ${n2(PAPER_WIDTH_PT)} ${n2(PAPER_HEIGHT_PT)}]`;
    const symBuf = new Uint8Array(128);
    const out = pdf.out;

    let cardIdx = 0;
    for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
      const { id: contentId, lenOffset, streamStart } = pdf.beginStreamObject();
      out.writeBytes(PAGE_BG_BYTES);

      const pageEnd = Math.min(totalCards, cardIdx + CARDS_PER_PAGE);
      let slot = 0;
      while (cardIdx < pageEnd) {
        const barcodeVal = barcodes[cardIdx++];
        const encoded = encodeCode128SymbolsInto(barcodeVal, symBuf);

        out.writeBytes(SLOT_PREFIX_BYTES[slot++]);
        out.writeBytes(getSxBytes(encoded.totalModules));
        out.writeBytes(BAR_MATRIX_SUFFIX_BYTES);
        out.writeEscapedRawBytes(symBuf, encoded.length);
        out.writeBytes(BAR_FONT_TO_TEXT_BYTES);

        const textWidth = measureHelveticaWidth68(barcodeVal);
        out.writeFixed1(BAR_CENTER_X - textWidth * 0.5);
        out.writeByte(32); // ' '
        out.writeAscii(BAR_TEXT_Y_STR);
        out.writeAscii(' Tm (');
        out.writeEscapedAsciiText(barcodeVal);
        out.writeBytes(TEXT_TAIL_BYTES);
      }

      pdf.endStreamObject(lenOffset, streamStart);
      pageIds[pageIdx] = pdf.addObject(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox ${mediaBoxStr} ` +
          `/Resources ${pageResourcesId} 0 R /Contents ${contentId} 0 R >>`
      );
    }

    const kidsStr = pageIds.map((id) => `${id} 0 R`).join(' ');
    pdf.writeReservedObject(pagesId, `<< /Type /Pages /Kids [${kidsStr}] /Count ${totalPages} >>`);

    const catalogId = pdf.addObject(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
    const infoId = pdf.addObject(
      '<< /Title (Korzinka Gift Cards) /Author (Korzinka Designer Service) /Subject (Print-ready gift card sheets) >>'
    );

    return pdf.finalize(catalogId, infoId);
  }
}
