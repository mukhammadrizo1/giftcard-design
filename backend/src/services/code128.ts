// Pure TypeScript ISO/IEC 15417 Code 128 barcode encoder (Set B + Set C optimization).
// Returns module run-lengths starting with a bar: [bar, space, bar, space, ...].
// Zero external dependencies, sub-microsecond execution per barcode.

const CODE128_PATTERNS: readonly string[] = [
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

// Precompute numeric run arrays for zero-allocation hot loop
const PATTERN_WIDTHS: readonly (readonly number[])[] = CODE128_PATTERNS.map((p) =>
  Array.from(p, (ch) => Number(ch))
);

const CODE_C_SWITCH = 99;
const CODE_B_SWITCH = 100;
const START_B = 104;
const START_C = 105;
const STOP = 106;

function isDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

function countDigitsFrom(str: string, index: number): number {
  let n = 0;
  while (index + n < str.length && isDigit(str.charCodeAt(index + n))) {
    n++;
  }
  return n;
}

/**
 * Encode printable ASCII text into optimal Code 128 symbol values (including start, checksum, stop).
 */
export function encodeCode128Symbols(rawText: string): number[] {
  // Replace non-printable ASCII characters safely; fallback to 'V0' if empty
  const text = (rawText || 'V0').replace(/[^\x20-\x7E]/g, '') || 'V0';
  const len = text.length;
  const symbols: number[] = [];

  let i = 0;
  let inCodeC = false;

  const startDigits = countDigitsFrom(text, 0);
  if (startDigits >= 4 || (startDigits === len && len >= 2 && len % 2 === 0)) {
    symbols.push(START_C);
    inCodeC = true;
  } else {
    symbols.push(START_B);
  }

  while (i < len) {
    if (inCodeC) {
      if (i + 1 < len && isDigit(text.charCodeAt(i)) && isDigit(text.charCodeAt(i + 1))) {
        symbols.push((text.charCodeAt(i) - 48) * 10 + (text.charCodeAt(i + 1) - 48));
        i += 2;
      } else {
        symbols.push(CODE_B_SWITCH);
        inCodeC = false;
      }
    } else {
      const digits = countDigitsFrom(text, i);
      if (digits >= 4 || (digits >= 2 && i + digits === len && digits % 2 === 0)) {
        // Odd digit run: encode one digit in Set B before switching to Set C
        if (digits % 2 === 1) {
          symbols.push(text.charCodeAt(i) - 32);
          i += 1;
        }
        symbols.push(CODE_C_SWITCH);
        inCodeC = true;
      } else {
        symbols.push(text.charCodeAt(i) - 32);
        i += 1;
      }
    }
  }

  // Mod 103 checksum
  let checksum = symbols[0];
  for (let pos = 1; pos < symbols.length; pos++) {
    checksum += symbols[pos] * pos;
  }
  symbols.push(checksum % 103);
  symbols.push(STOP);

  return symbols;
}

export interface Code128Bar {
  x: number; // in module units
  w: number; // in module units
}

export interface Code128Layout {
  totalModules: number;
  bars: Code128Bar[];
}

/**
 * Compute vector bar positions in module units for a Code 128 barcode.
 */
export function encodeCode128Bars(rawText: string): Code128Layout {
  const symbols = encodeCode128Symbols(rawText);
  const bars: Code128Bar[] = [];
  let cursor = 0;

  for (let s = 0; s < symbols.length; s++) {
    const widths = PATTERN_WIDTHS[symbols[s]];
    for (let k = 0; k < widths.length; k++) {
      const w = widths[k];
      if ((k & 1) === 0) {
        bars.push({ x: cursor, w });
      }
      cursor += w;
    }
  }

  return { totalModules: cursor, bars };
}
