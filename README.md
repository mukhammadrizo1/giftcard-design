# Korzinka Gift Card Designer & Vector PDF Generator

High-performance gift card print layout generator and Telegram Bot for Korzinka supermarket gift cards, running **100% free** on **Cloudflare Workers + Workers KV** (backend & bot) and **Vercel** (frontend).

---

## Key Features

* **Ultra-Fast Pure-Vector PDF Engine (Edge-Native)**:
  * Zero runtime `pdfkit` / `fontkit` / PNG overhead — generates pure PDF 1.4 directly in Cloudflare Workers.
  * Embedded `Korzinka-Regular` and `Korzinka-Bold` CID-keyed OpenType CFF fonts (`CIDFontType0C`, pre-compressed at build time).
  * Pure vector ISO/IEC 15417 Code 128 barcodes encoded as a 107-glyph PDF Type3 vector font (up to 10,000 cards per request) and vector SVG social icons.
  * Shared PDF Form XObject template for static card elements so multi-page PDFs stay tiny and generate in a few milliseconds (well within Cloudflare Workers Free 10 ms CPU limit).
  * Exact print dimensions: `320mm × 450mm` sheets, `3×7` grid (21 cards/sheet), `86mm × 54mm` card die-cuts.
* **Integrated Telegram Bot (`grammY` Webhook + Workers KV)**:
  * Step-by-step interactive wizard (Language → Amount → Expiry Date → Barcodes).
  * Persistent sessions stored in Cloudflare Workers KV (with automatic 7-day TTL).
  * Direct file upload support (`.txt`, `.csv`, `.xlsx` parsed via built-in `DecompressionStream('deflate-raw')`).
  * Instant delivery of print-ready vector `.pdf` files.
* **Modern Web Application (`frontend/`)**:
  * Vite + TypeScript live browser preview hosted on Vercel.
  * Real-time typography and barcode preview, pagination, responsive zoom, and drag-and-drop barcode importer.

---

## Project Structure

```
giftcard-design/
├── backend/                     # Cloudflare Worker API & Telegram Bot
│   ├── scripts/
│   │   └── extractFonts.mjs     # Build script converting Korzinka OTF -> fontData.ts
│   ├── src/
│   │   ├── assets/fonts/        # Source Korzinka OTF fonts
│   │   ├── bot/
│   │   │   ├── bot.ts           # grammY webhook wizard & file handler
│   │   │   └── kvSession.ts     # Cloudflare KV session storage adapter
│   │   ├── services/
│   │   │   ├── barcodeParser.ts # Zero-dep .txt/.csv/.xlsx parser
│   │   │   ├── code128.ts       # Pure vector Code 128 encoder
│   │   │   ├── fontData.ts      # Pre-compressed CIDFontType0C font assets
│   │   │   ├── pdfGenerator.ts  # Pure-vector PDF 1.4 generator
│   │   │   └── svgPath.ts       # SVG path -> PDF operator converter
│   │   ├── config.ts            # Print sheet dimensions & limits
│   │   └── worker.ts            # Cloudflare Worker fetch entrypoint
│   ├── wrangler.jsonc           # Wrangler configuration & KV bindings
│   └── package.json
├── frontend/                    # Vite + TypeScript Web App (Vercel)
├── vercel.json                  # API proxy rewrite to Cloudflare Worker
└── package.json                 # Workspace scripts
```

---

## Local Development

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Secrets (Optional for local bot testing)
Create `backend/.dev.vars`:
```env
BOT_TOKEN=your_telegram_bot_token
TELEGRAM_WEBHOOK_SECRET=optional_random_secret
```

### 3. Run Both Services
```bash
npm run dev
```

* **Frontend:** http://localhost:5173
* **Backend Worker:** http://localhost:8787

---

## Deployment (Cloudflare Workers)

Live backend URL: `https://giftcard-design-api.mukhammadrizo19.workers.dev`

### 1. Deploy Worker
```bash
cd backend
npm run deploy
```

### 2. Set Telegram Bot Secret
```bash
cd backend
npx wrangler secret put BOT_TOKEN
# Optional: protect webhook requests with a secret header
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
```

### 3. Register Telegram Webhook
```bash
curl -X POST "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://giftcard-design-api.mukhammadrizo19.workers.dev/webhook"}'
```
*(If you set `TELEGRAM_WEBHOOK_SECRET`, include `"secret_token":"<SECRET>"` in the JSON payload.)*

---

## REST API Endpoints

* `GET /api/health` — Service status & whether `BOT_TOKEN` is configured.
* `GET /api/card-info?amount=50000&expiryDate=2027-12-31` — Formatted Uzbek/Russian card texts.
* `POST /api/parse-barcodes` — Parses `.txt`, `.csv`, `.xlsx` upload (`file`) or JSON `{ "text": "..." }`.
* `POST /api/generate-pdf` — Generates and returns print-ready vector PDF (`application/pdf`).
* `POST /webhook` — Telegram Bot webhook endpoint.

---

## Regenerating Embedded Font Assets

If the `.otf` files in `backend/src/assets/fonts/` change, run:
```bash
cd backend && npm run extract:fonts
```
