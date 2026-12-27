// Ultra-fast pure-vector PDF 1.4 generator built specifically for Cloudflare Workers.
// Zero runtime font parsing, zero PNG encoding, zero Node.js built-ins.
// Embeds real Korzinka-Regular & Korzinka-Bold CIDFontType0C fonts and vector Code 128 barcodes.

import { CARDS_PER_PAGE, PAPER_CONFIG } from '../config.js';
import { encodeCode128Bars } from './code128.js';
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

const encoder = new TextEncoder();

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

// Precompute immutable font assets once per isolate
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

  // PDF CMap spec allows at most 100 entries per beginbfchar block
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
  return encoder.encode(lines.join('\n'));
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

// Fast numeric formatting for PDF coordinates
function n2(v: number): string {
  const s = v.toFixed(2);
  return s.endsWith('.00') ? s.slice(0, -3) : s.replace(/(\.\d*?[1-9])0+$/, '$1');
}

function toPdfY(topDownY: number): number {
  return PAPER_HEIGHT_PT - topDownY;
}

function encodeFontHex(text: string, font: EmbeddedFontData): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const cp = text.charCodeAt(i);
    const gid = font.cpToGid[cp] ?? 0;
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

function measureHelveticaWidth(text: string, fontSize: number, charSpacing: number): number {
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const w = code >= 32 && code <= 126 ? HELVETICA_WIDTHS[code - 32] : 556;
    total += (w / 1000) * fontSize;
  }
  if (text.length > 1) {
    total += (text.length - 1) * charSpacing;
  }
  return total;
}

function escapePdfLiteral(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 32 || code > 126) continue;
    const ch = text[i];
    if (ch === '\\' || ch === '(' || ch === ')') {
      out += '\\' + ch;
    } else {
      out += ch;
    }
  }
  return out;
}

function lineHeightPt(font: EmbeddedFontData, fontSize: number, lineGap: number): number {
  return ((font.ascender - font.descender) / 1000) * fontSize + lineGap;
}

/**
 * Simple word-wrap matching PDFKit behavior for pre-segmented lines.
 */
function wrapText(text: string, font: EmbeddedFontData, fontSize: number, maxWidth: number): string[] {
  const result: string[] = [];
  const paragraphs = text.split('\n');

  for (const para of paragraphs) {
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

/**
 * Pre-render all static card elements (texts + vector social icons) relative to (0, 0) card origin
 * so every card in a batch only emits a translation matrix + dynamic barcode!
 */
function buildStaticCardTemplate(texts: FormattedTexts): {
  uzTitleOps: string;
  footerOps: string;
} {
  const cardWidthPt = mm(PAPER_CONFIG.cardWidthMm);
  const cardHeightPt = mm(PAPER_CONFIG.cardHeightMm);
  const padTopPt = mm(2.8);
  const padLeftPt = mm(4.0);
  const contentWidthPt = cardWidthPt - mm(8.0);

  const barHeightPt = mm(8.0);
  const textY = padTopPt + barHeightPt + mm(0.6);

  // 2. Uzbek section
  const uzTitleY = textY + mm(3.4);
  const uzTitleBaseline = uzTitleY + (KORZINKA_BOLD.ascender / 1000) * 7.2;

  const uzBodyY = uzTitleY + mm(3.0);
  const uzLines = wrapText(texts.descUz, KORZINKA_REGULAR, 5.1, contentWidthPt);
  const bodyLineHeight = lineHeightPt(KORZINKA_REGULAR, 5.1, 0.5);
  const uzHeight = uzLines.length * bodyLineHeight;

  // 3. Russian section
  const ruTitleY = uzBodyY + uzHeight + mm(1.3);
  const ruTitleBaseline = ruTitleY + (KORZINKA_BOLD.ascender / 1000) * 7.2;

  const ruBodyY = ruTitleY + mm(3.0);
  const ruLines = wrapText(texts.descRu, KORZINKA_REGULAR, 5.1, contentWidthPt);

  // 4. Footer section
  const footerY = cardHeightPt - mm(3.6);
  const footerBaseline = footerY + (KORZINKA_REGULAR.ascender / 1000) * 5.2;
  const iconSizePt = mm(2.0);
  const iconScale = iconSizePt / 512;
  const iconTopY = footerY - 0.4;

  const webWidth = measureTextWidth(texts.website, KORZINKA_REGULAR, 5.2);
  const webX = padLeftPt + (contentWidthPt - webWidth) / 2;

  const phoneWidth = measureTextWidth(texts.phone, KORZINKA_REGULAR, 5.2);
  const phoneX = padLeftPt + contentWidthPt - phoneWidth;

  const handleX = padLeftPt + iconSizePt * 3.3;

  // Build text stream relative to card top-left (card origin shifted via `cm` transform)
  // Inside the card transform, (0, 0) is bottom-left of card, height is cardHeightPt.
  const yFromTop = (ty: number) => cardHeightPt - ty;

  const ops: string[] = ['0 g'];

  // Uzbek title
  ops.push(`BT /F2 7.2 Tf 1 0 0 1 ${n2(padLeftPt)} ${n2(yFromTop(uzTitleBaseline))} Tm <${encodeFontHex(texts.titleUz, KORZINKA_BOLD)}> Tj ET`);

  // Uzbek body
  let curBaseline = uzBodyY + (KORZINKA_REGULAR.ascender / 1000) * 5.1;
  ops.push('BT /F1 5.1 Tf');
  for (let i = 0; i < uzLines.length; i++) {
    ops.push(`1 0 0 1 ${n2(padLeftPt)} ${n2(yFromTop(curBaseline))} Tm <${encodeFontHex(uzLines[i], KORZINKA_REGULAR)}> Tj`);
    curBaseline += bodyLineHeight;
  }
  ops.push('ET');

  // Russian title
  ops.push(`BT /F2 7.2 Tf 1 0 0 1 ${n2(padLeftPt)} ${n2(yFromTop(ruTitleBaseline))} Tm <${encodeFontHex(texts.titleRu, KORZINKA_BOLD)}> Tj ET`);

  // Russian body
  curBaseline = ruBodyY + (KORZINKA_REGULAR.ascender / 1000) * 5.1;
  ops.push('BT /F1 5.1 Tf');
  for (let i = 0; i < ruLines.length; i++) {
    ops.push(`1 0 0 1 ${n2(padLeftPt)} ${n2(yFromTop(curBaseline))} Tm <${encodeFontHex(ruLines[i], KORZINKA_REGULAR)}> Tj`);
    curBaseline += bodyLineHeight;
  }
  ops.push('ET');

  // Social icons (SVG Y-down -> PDF Y-up flip using negative Y scale)
  const fOps: string[] = ['0 g'];
  const drawIcon = (iconOps: string, xOffset: number) => {
    fOps.push(
      `q ${iconScale.toFixed(6)} 0 0 ${(-iconScale).toFixed(6)} ${n2(xOffset)} ${n2(yFromTop(iconTopY))} cm`,
      iconOps,
      'f Q'
    );
  };
  drawIcon(FB_ICON_OPS, padLeftPt);
  drawIcon(IG_ICON_OPS, padLeftPt + iconSizePt * 0.95);
  drawIcon(TG_ICON_OPS, padLeftPt + iconSizePt * 2.0);

  // Footer texts
  fOps.push(
    `BT /F1 5.2 Tf`,
    `1 0 0 1 ${n2(handleX)} ${n2(yFromTop(footerBaseline))} Tm <${encodeFontHex(texts.socialHandle, KORZINKA_REGULAR)}> Tj`,
    `1 0 0 1 ${n2(webX)} ${n2(yFromTop(footerBaseline))} Tm <${encodeFontHex(texts.website, KORZINKA_REGULAR)}> Tj`,
    `1 0 0 1 ${n2(phoneX)} ${n2(yFromTop(footerBaseline))} Tm <${encodeFontHex(texts.phone, KORZINKA_REGULAR)}> Tj`,
    'ET'
  );

  return {
    uzTitleOps: ops.join('\n'),
    footerOps: fOps.join('\n')
  };
}

class PdfBuilder {
  private chunks: Uint8Array[] = [];
  private offset = 0;
  private objOffsets: number[] = [0]; // index 0 unused

  constructor() {
    // Raw binary header: "%PDF-1.4\n%" followed by 4 high-bit bytes (0xE2 0xE3 0xCF 0xD3)
    this.pushBytes(new Uint8Array([
      0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a,
      0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a
    ]));
  }

  private pushBytes(bytes: Uint8Array): void {
    this.chunks.push(bytes);
    this.offset += bytes.length;
  }

  private pushAscii(str: string): void {
    this.pushBytes(encoder.encode(str));
  }

  /**
   * Append a binary-safe string as raw single bytes (used for PDF header marker).
   */
  addObject(body: string): number {
    const id = this.objOffsets.length;
    this.objOffsets.push(this.offset);
    this.pushAscii(`${id} 0 obj\n${body}\nendobj\n`);
    return id;
  }

  addStreamObject(dict: string, data: Uint8Array): number {
    const id = this.objOffsets.length;
    this.objOffsets.push(this.offset);
    this.pushAscii(`${id} 0 obj\n${dict}\nstream\n`);
    this.pushBytes(data);
    this.pushAscii('\nendstream\nendobj\n');
    return id;
  }

  reserveObject(): number {
    const id = this.objOffsets.length;
    this.objOffsets.push(0);
    return id;
  }

  writeReservedObject(id: number, body: string): void {
    this.objOffsets[id] = this.offset;
    this.pushAscii(`${id} 0 obj\n${body}\nendobj\n`);
  }

  finalize(rootId: number, infoId: number): Uint8Array {
    const xrefOffset = this.offset;
    const count = this.objOffsets.length;
    const xrefLines: string[] = [`xref\n0 ${count}\n0000000000 65535 f \n`];
    for (let i = 1; i < count; i++) {
      xrefLines.push(`${String(this.objOffsets[i]).padStart(10, '0')} 00000 n \n`);
    }
    this.pushAscii(
      xrefLines.join('') +
        `trailer\n<< /Size ${count} /Root ${rootId} 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
    );

    const out = new Uint8Array(this.offset);
    let pos = 0;
    for (const chunk of this.chunks) {
      out.set(chunk, pos);
      pos += chunk.length;
    }
    return out;
  }
}

function addEmbeddedCidFont(pdf: PdfBuilder, prepared: PreparedFont): number {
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

  const toUnicodeId = pdf.addStreamObject(
    `<< /Length ${toUnicodeBytes.length} >>`,
    toUnicodeBytes
  );

  return pdf.addObject(
    `<< /Type /Font /Subtype /Type0 /BaseFont /${data.name} /Encoding /Identity-H ` +
      `/DescendantFonts [${cidFontId} 0 R] /ToUnicode ${toUnicodeId} 0 R >>`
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
   * Generate a complete print-ready vector PDF as Uint8Array.
   * Uses a shared PDF Form XObject for the static card text/icons so each card instance
   * only stores a translation matrix + crisp vector Code 128 bars + barcode text.
   */
  static generatePdf(options: GiftCardOptions): Uint8Array {
    const barcodes = options.barcodes && options.barcodes.length > 0 ? options.barcodes : ['V0'];
    const texts = this.getCardTexts(options.amount, options.expiryDate);

    const pdf = new PdfBuilder();
    const regularFontId = addEmbeddedCidFont(pdf, FONT_REGULAR);
    const boldFontId = addEmbeddedCidFont(pdf, FONT_BOLD);
    const helveticaFontId = pdf.addObject(
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
    );

    const cardWidthPt = mm(PAPER_CONFIG.cardWidthMm);
    const cardHeightPt = mm(PAPER_CONFIG.cardHeightMm);

    // Build shared Form XObject containing the static card text and social icons once!
    // Massive speedup & tiny file size even for hundreds of cards.
    const staticTpl = buildStaticCardTemplate(texts);
    const cardStaticBytes = encoder.encode(`${staticTpl.uzTitleOps}\n${staticTpl.footerOps}\n`);
    const cardStaticXObjId = pdf.addStreamObject(
      `<< /Type /XObject /Subtype /Form /FormType 1 ` +
        `/BBox [0 0 ${n2(cardWidthPt)} ${n2(cardHeightPt)}] ` +
        `/Resources << /Font << /F1 ${regularFontId} 0 R /F2 ${boldFontId} 0 R >> >> ` +
        `/Length ${cardStaticBytes.length} >>`,
      cardStaticBytes
    );

    const pageResourcesId = pdf.addObject(
      `<< /Font << /F1 ${regularFontId} 0 R /F2 ${boldFontId} 0 R /F3 ${helveticaFontId} 0 R >> ` +
        `/XObject << /CardStatic ${cardStaticXObjId} 0 R >> >>`
    );

    const pagesId = pdf.reserveObject();
    const pageIds: number[] = [];

    const outerWidthPt = mm(PAPER_CONFIG.outerCardWidthMm);
    const outerHeightPt = mm(PAPER_CONFIG.outerCardHeightMm);
    const gapXPt = mm(PAPER_CONFIG.horizontalGapMm);
    const gapYPt = mm(PAPER_CONFIG.verticalGapMm);
    const marginLeftPt = mm(PAPER_CONFIG.marginLeftMm);
    const marginTopPt = mm(PAPER_CONFIG.marginTopMm);
    const innerOffsetX = (outerWidthPt - cardWidthPt) / 2;
    const innerOffsetY = (outerHeightPt - cardHeightPt) / 2;

    const padTopPt = mm(2.8);
    const padLeftPt = mm(4.0);
    const contentWidthPt = cardWidthPt - mm(8.0);
    const barWidthPt = mm(28.0);
    const barHeightPt = mm(8.0);
    const barLocalX = padLeftPt + (contentWidthPt - barWidthPt) / 2;
    const barLocalBottomY = cardHeightPt - (padTopPt + barHeightPt);
    const barcodeTextBaselineLocalY =
      cardHeightPt - (padTopPt + barHeightPt + mm(0.6) + (HELVETICA_ASCENDER / 1000) * 6.8);

    const totalPages = Math.ceil(barcodes.length / CARDS_PER_PAGE);

    for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
      const startIdx = pageIdx * CARDS_PER_PAGE;
      const pageBarcodes = barcodes.slice(startIdx, startIdx + CARDS_PER_PAGE);
      const streamParts: string[] = [
        // White page background
        `1 g 0 0 ${n2(PAPER_WIDTH_PT)} ${n2(PAPER_HEIGHT_PT)} re f`
      ];

      for (let i = 0; i < pageBarcodes.length; i++) {
        const barcodeVal = pageBarcodes[i];
        const col = Math.floor(i / PAPER_CONFIG.rows);
        const row = i % PAPER_CONFIG.rows;

        const outerX = marginLeftPt + col * (outerWidthPt + gapXPt);
        const outerY = marginTopPt + row * (outerHeightPt + gapYPt);
        const cardX = outerX + innerOffsetX;
        const cardTopY = outerY + innerOffsetY;
        const cardBottomPdfY = toPdfY(cardTopY + cardHeightPt);

        // Place static card template via translation matrix
        streamParts.push(`q 1 0 0 1 ${n2(cardX)} ${n2(cardBottomPdfY)} cm /CardStatic Do 0 g`);

        // Vector Code 128 barcode rectangles
        const layout = encodeCode128Bars(barcodeVal);
        const moduleW = barWidthPt / layout.totalModules;
        for (let b = 0; b < layout.bars.length; b++) {
          const bar = layout.bars[b];
          const bx = barLocalX + bar.x * moduleW;
          const bw = bar.w * moduleW;
          streamParts.push(`${n2(bx)} ${n2(barLocalBottomY)} ${n2(bw)} ${n2(barHeightPt)} re`);
        }
        streamParts.push('f');

        // Barcode label text centered below bars (Helvetica 6.8pt, charSpacing 0.3)
        const safeLabel = escapePdfLiteral(barcodeVal);
        const textWidth = measureHelveticaWidth(barcodeVal, 6.8, 0.3);
        const textLocalX = barLocalX + (barWidthPt - textWidth) / 2;
        streamParts.push(
          `BT /F3 6.8 Tf 0.3 Tc 1 0 0 1 ${n2(textLocalX)} ${n2(barcodeTextBaselineLocalY)} Tm (${safeLabel}) Tj 0 Tc ET Q`
        );
      }

      const contentBytes = encoder.encode(streamParts.join('\n'));
      const contentId = pdf.addStreamObject(`<< /Length ${contentBytes.length} >>`, contentBytes);
      const pageId = pdf.addObject(
        `<< /Type /Page /Parent ${pagesId} 0 R ` +
          `/MediaBox [0 0 ${n2(PAPER_WIDTH_PT)} ${n2(PAPER_HEIGHT_PT)}] ` +
          `/Resources ${pageResourcesId} 0 R /Contents ${contentId} 0 R >>`
      );
      pageIds.push(pageId);
    }

    const kidsStr = pageIds.map((id) => `${id} 0 R`).join(' ');
    pdf.writeReservedObject(pagesId, `<< /Type /Pages /Kids [${kidsStr}] /Count ${pageIds.length} >>`);

    const catalogId = pdf.addObject(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
    const infoId = pdf.addObject(
      '<< /Title (Korzinka Gift Cards) /Author (Korzinka Designer Service) /Subject (Print-ready gift card sheets) >>'
    );

    return pdf.finalize(catalogId, infoId);
  }
}
