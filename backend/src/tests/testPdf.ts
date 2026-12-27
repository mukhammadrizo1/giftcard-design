import fs from 'node:fs';
import path from 'node:path';
import { PdfGenerator } from '../services/pdfGenerator.js';

function runTest() {
  console.log('Testing Type3 Code 128 Pure-Vector PDF Engine...');

  // Warm up (isolate init)
  PdfGenerator.generatePdf({ amount: '50000', expiryDate: '2027-12-31', barcodes: ['WARM01'] });

  const cases = [1, 21, 42, 105, 500, 1000, 5000, 10000];
  let samplePdf: Uint8Array | null = null;

  for (const count of cases) {
    const barcodes = Array.from({ length: count }, (_, i) => `KZ${String(i + 1).padStart(6, '0')}`);
    const t0 = performance.now();
    const pdf = PdfGenerator.generatePdf({
      amount: '50000',
      expiryDate: '2027-12-31',
      barcodes
    });
    const ms = performance.now() - t0;
    console.log(
      `  ${String(count).padStart(5)} cards -> ${ms.toFixed(2).padStart(6)} ms | ${(pdf.byteLength / 1024).toFixed(1).padStart(8)} KB (${(pdf.byteLength / (1024 * 1024)).toFixed(2)} MB)`
    );
    if (count === 42) samplePdf = pdf;
  }

  if (samplePdf) {
    const outputDir = path.join(process.cwd(), 'temp');
    fs.mkdirSync(outputDir, { recursive: true });
    const outputPath = path.join(outputDir, 'test_type3.pdf');
    fs.writeFileSync(outputPath, samplePdf);
    console.log(`✅ Saved 42-card Type3 sample PDF to ${outputPath}`);
  }
}

runTest();
