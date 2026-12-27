import fs from 'node:fs';
import path from 'node:path';
import { PdfGenerator } from '../services/pdfGenerator.js';

function runTest() {
  console.log('Testing Pure-Vector Cloudflare Worker PDF Engine...');

  // Warm up (isolate init)
  PdfGenerator.generatePdf({ amount: '50000', expiryDate: '2027-12-31', barcodes: ['WARM01'] });

  const cases = [1, 21, 42, 105, 210, 500];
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
    console.log(`  ${String(count).padStart(3)} cards -> ${ms.toFixed(2)} ms | ${(pdf.byteLength / 1024).toFixed(1)} KB`);
    if (count === 42) samplePdf = pdf;
  }

  if (samplePdf) {
    const outputDir = path.join(process.cwd(), 'temp');
    fs.mkdirSync(outputDir, { recursive: true });
    const outputPath = path.join(outputDir, 'test_output.pdf');
    fs.writeFileSync(outputPath, samplePdf);
    console.log(`✅ Saved 42-card sample PDF to ${outputPath}`);
  }
}

runTest();
