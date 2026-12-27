// Pure TypeScript ISO/IEC 15417 Code 128 barcode encoder (Set B + Set C optimization).
// Exports raw symbol patterns (for PDF Type3 vector font) and a zero-allocation symbol encoder.

export const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112'
];

const CODE_C_SWITCH = 99;
const CODE_B_SWITCH = 100;
const START_B = 104;
const START_C = 105;
const STOP = 106;

function isDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

function countDigitsFrom(str: string, index: number, len: number): number {
  let n = 0;
  while (index + n < len && isDigit(str.charCodeAt(index + n))) {
    n++;
  }
  return n;
}

export interface Code128Encoded {
  length: number;       // number of symbols written to outBuf
  totalModules: number; // total bar+space module width (11 * (len-1) + 13)
}

/**
 * Zero-allocation Code 128 encoder writing symbol bytes (0..106) into `outBuf`.
 * Returns symbol count and total module width.
 */
export function encodeCode128SymbolsInto(rawText: string, outBuf: Uint8Array): Code128Encoded {
  const src = rawText || 'V0';
  const srcLen = src.length;
  let symLen = 0;
  const maxPayload = outBuf.length - 2; // reserve space for checksum + stop

  // Check if input has at least one printable ASCII char
  let startIdx = 0;
  while (startIdx < srcLen) {
    const c = src.charCodeAt(startIdx);
    if (c >= 32 && c <= 126) break;
    startIdx++;
  }

  if (startIdx === srcLen) {
    // Fallback to 'V0'
    outBuf[0] = START_B;
    outBuf[1] = 86 - 32; // 'V'
    outBuf[2] = 48 - 32; // '0'
    symLen = 3;
  } else {
    // Count leading digits quickly (only optimize fast path when all printable ASCII)
    let allPrintable = true;
    for (let k = startIdx; k < srcLen; k++) {
      const c = src.charCodeAt(k);
      if (c < 32 || c > 126) {
        allPrintable = false;
        break;
      }
    }
    const text = allPrintable ? (startIdx === 0 ? src : src.slice(startIdx)) : src.replace(/[^\x20-\x7E]/g, '') || 'V0';
    const len = text.length;

    let i = 0;
    let inCodeC = false;
    const startDigits = countDigitsFrom(text, 0, len);
    if (startDigits >= 4 || (startDigits === len && len >= 2 && (len & 1) === 0)) {
      outBuf[symLen++] = START_C;
      inCodeC = true;
    } else {
      outBuf[symLen++] = START_B;
    }

    while (i < len && symLen < maxPayload) {
      const c = text.charCodeAt(i);
      if (inCodeC) {
        if (i + 1 < len && isDigit(c) && isDigit(text.charCodeAt(i + 1))) {
          outBuf[symLen++] = (c - 48) * 10 + (text.charCodeAt(i + 1) - 48);
          i += 2;
        } else {
          outBuf[symLen++] = CODE_B_SWITCH;
          inCodeC = false;
        }
      } else {
        const digits = countDigitsFrom(text, i, len);
        if (digits >= 4 || (digits >= 2 && i + digits === len && (digits & 1) === 0)) {
          if ((digits & 1) === 1) {
            outBuf[symLen++] = c - 32;
            i += 1;
            if (symLen >= maxPayload) break;
          }
          outBuf[symLen++] = CODE_C_SWITCH;
          inCodeC = true;
        } else {
          outBuf[symLen++] = c - 32;
          i += 1;
        }
      }
    }
  }

  let checksum = outBuf[0];
  for (let pos = 1; pos < symLen; pos++) {
    checksum += outBuf[pos] * pos;
  }
  outBuf[symLen++] = checksum % 103;
  outBuf[symLen++] = STOP;

  return {
    length: symLen,
    totalModules: (symLen - 1) * 11 + 13
  };
}
