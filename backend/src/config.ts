// Pure layout configuration for Korzinka Gift Card print sheets (no Node.js APIs).
export const PAPER_CONFIG = {
  widthMm: 320,
  heightMm: 450,
  marginLeftMm: 17.5,
  marginRightMm: 14.5,
  marginTopMm: 18.0,
  marginBottomMm: 14.0,
  columns: 3,
  rows: 7,
  outerCardWidthMm: 95,
  outerCardHeightMm: 59,
  cardWidthMm: 86,
  cardHeightMm: 54,
  horizontalGapMm: 0.5,
  verticalGapMm: 0.5,
  borderRadiusMm: 4
} as const;

export const CARDS_PER_PAGE = PAPER_CONFIG.columns * PAPER_CONFIG.rows; // 21
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_BARCODES_PER_REQUEST = 10000;
