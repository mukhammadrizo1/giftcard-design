import { webhookCallback } from 'grammy';
import { CARDS_PER_PAGE, MAX_BARCODES_PER_REQUEST, MAX_UPLOAD_BYTES } from './config.js';
import { PdfGenerator } from './services/pdfGenerator.js';
import { BarcodeParser } from './services/barcodeParser.js';
import { createTelegramBot } from './bot/bot.js';

type WorkerEnv = Env & {
  readonly BOT_TOKEN?: string;
  readonly TELEGRAM_WEBHOOK_SECRET?: string;
};

const textEncoder = new TextEncoder();

function buildCorsHeaders(origin: string | undefined, requestOrigin: string | null): Record<string, string> {
  const configured = (origin || '*').trim();
  let allowOrigin = '*';
  if (configured !== '*') {
    const allowedList = configured.split(',').map((s) => s.trim()).filter(Boolean);
    if (requestOrigin && allowedList.includes(requestOrigin)) {
      allowOrigin = requestOrigin;
    } else if (allowedList.length > 0) {
      allowOrigin = allowedList[0];
    }
  }
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400'
  };
}

function jsonResponse(data: unknown, status: number, corsHeaders: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders
    }
  });
}

async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  const aBytes = textEncoder.encode(a);
  const bBytes = textEncoder.encode(b);
  const aHash = await crypto.subtle.digest('SHA-256', aBytes);
  const bHash = await crypto.subtle.digest('SHA-256', bBytes);
  return crypto.subtle.timingSafeEqual(aHash, bHash);
}

function isBodyTooLarge(request: Request): boolean {
  const lenHeader = request.headers.get('content-length');
  if (!lenHeader) return false;
  const parsed = Number(lenHeader);
  return Number.isFinite(parsed) && parsed > MAX_UPLOAD_BYTES;
}

async function readUploadPayload(request: Request): Promise<{
  amount: string;
  expiryDate: string;
  barcodes: string[];
}> {
  const contentType = (request.headers.get('content-type') || '').toLowerCase();

  if (contentType.includes('multipart/form-data')) {
    const formData = await request.formData();
    const amount = String(formData.get('amount') || '50000');
    const expiryDate = String(formData.get('expiryDate') || '2027-12-31');
    const file = formData.get('file') as unknown;
    let barcodes: string[] = [];

    if (file && typeof file === 'object' && 'arrayBuffer' in file && 'size' in file) {
      const upload = file as { size: number; name?: string; arrayBuffer(): Promise<ArrayBuffer> };
      if (upload.size > MAX_UPLOAD_BYTES) {
        throw new Error('File exceeds 10 MB limit');
      }
      const bytes = new Uint8Array(await upload.arrayBuffer());
      barcodes = await BarcodeParser.fromBytes(bytes, upload.name || 'barcodes.txt');
    } else {
      const raw = formData.get('barcodes') ?? formData.get('barcodesList') ?? formData.get('text');
      if (typeof raw === 'string') {
        barcodes = BarcodeParser.fromText(raw);
      }
    }

    return { amount, expiryDate, barcodes };
  }

  if (contentType.includes('application/x-www-form-urlencoded')) {
    const params = new URLSearchParams(await request.text());
    const amount = params.get('amount') || '50000';
    const expiryDate = params.get('expiryDate') || '2027-12-31';
    const raw = params.get('barcodes') ?? params.get('barcodesList') ?? params.get('text') ?? '';
    return { amount, expiryDate, barcodes: BarcodeParser.fromText(raw) };
  }

  const body = (await request.json().catch(() => ({}))) as {
    amount?: string | number;
    expiryDate?: string;
    barcodes?: string[] | string;
    barcodesList?: string;
    text?: string;
  };

  const amount = body.amount !== undefined ? String(body.amount) : '50000';
  const expiryDate = typeof body.expiryDate === 'string' ? body.expiryDate : '2027-12-31';
  let barcodes: string[] = [];

  if (Array.isArray(body.barcodes)) {
    barcodes = body.barcodes.map((v) => String(v).trim()).filter(Boolean);
  } else if (typeof body.barcodes === 'string') {
    barcodes = BarcodeParser.fromText(body.barcodes);
  } else if (typeof body.barcodesList === 'string') {
    barcodes = BarcodeParser.fromText(body.barcodesList);
  } else if (typeof body.text === 'string') {
    barcodes = BarcodeParser.fromText(body.text);
  }

  return { amount, expiryDate, barcodes };
}

export default {
  async fetch(request: Request, env: WorkerEnv, _ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    const method = request.method.toUpperCase();
    const corsHeaders = buildCorsHeaders(env.CORS_ORIGIN, request.headers.get('Origin'));

    if (method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    // Telegram Bot Webhook
    if ((pathname === '/webhook' || pathname === '/telegram/webhook') && method === 'POST') {
      if (!env.BOT_TOKEN) {
        return new Response('BOT_TOKEN is not configured', { status: 503 });
      }
      if (env.TELEGRAM_WEBHOOK_SECRET) {
        const received = request.headers.get('X-Telegram-Bot-Api-Secret-Token') || '';
        const valid = await constantTimeEqual(received, env.TELEGRAM_WEBHOOK_SECRET);
        if (!valid) {
          return new Response('Unauthorized', { status: 401 });
        }
      }
      try {
        const bot = createTelegramBot(env.BOT_TOKEN, env.BOT_SESSIONS);
        const handler = webhookCallback(bot, 'cloudflare-mod', { timeoutMilliseconds: 25000 });
        return await handler(request);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Webhook error';
        console.error(JSON.stringify({ event: 'webhook_error', error: message }));
        return new Response('Internal Server Error', { status: 500 });
      }
    }

    // Root service info
    if (pathname === '/' && (method === 'GET' || method === 'HEAD')) {
      return jsonResponse(
        {
          service: 'Korzinka Gift Card Designer API & Bot',
          runtime: 'Cloudflare Workers',
          status: 'running',
          version: '2.0.0',
          endpoints: {
            health: '/api/health',
            cardInfo: '/api/card-info',
            parseBarcodes: '/api/parse-barcodes',
            generatePdf: '/api/generate-pdf',
            telegramWebhook: '/webhook'
          }
        },
        200,
        corsHeaders
      );
    }

    // Health check
    if (pathname === '/api/health') {
      return jsonResponse(
        {
          status: 'ok',
          runtime: 'cloudflare-workers',
          botConfigured: Boolean(env.BOT_TOKEN),
          timestamp: new Date().toISOString()
        },
        200,
        corsHeaders
      );
    }

    // Card info
    if (pathname === '/api/card-info' && method === 'GET') {
      const amount = url.searchParams.get('amount') || '50000';
      const expiryDate = url.searchParams.get('expiryDate') || '2027-12-31';
      const texts = PdfGenerator.getCardTexts(amount, expiryDate);
      return jsonResponse({ success: true, amount, expiryDate, texts }, 200, corsHeaders);
    }

    // Parse barcodes
    if (pathname === '/api/parse-barcodes' && method === 'POST') {
      if (isBodyTooLarge(request)) {
        return jsonResponse({ success: false, error: 'Payload exceeds 10 MB limit' }, 413, corsHeaders);
      }
      try {
        const { barcodes: parsed } = await readUploadPayload(request);
        const barcodes = parsed.length > 0 ? parsed : ['V0'];
        if (barcodes.length > MAX_BARCODES_PER_REQUEST) {
          return jsonResponse(
            {
              success: false,
              maxBarcodes: MAX_BARCODES_PER_REQUEST,
              received: barcodes.length,
              error: `Maksimal ${MAX_BARCODES_PER_REQUEST} ta barkod bir so‘rovda qabul qilinadi (yuborildi: ${barcodes.length})`
            },
            400,
            corsHeaders
          );
        }
        return jsonResponse(
          {
            success: true,
            total: barcodes.length,
            pages: Math.ceil(barcodes.length / CARDS_PER_PAGE),
            cardsPerPage: CARDS_PER_PAGE,
            barcodes
          },
          200,
          corsHeaders
        );
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to parse barcodes';
        console.error(JSON.stringify({ event: 'parse_barcodes_error', error: message }));
        return jsonResponse({ success: false, error: message }, 400, corsHeaders);
      }
    }

    // Generate pure vector PDF
    if (pathname === '/api/generate-pdf' && method === 'POST') {
      if (isBodyTooLarge(request)) {
        return jsonResponse({ success: false, error: 'Payload exceeds 10 MB limit' }, 413, corsHeaders);
      }
      try {
        const { amount, expiryDate, barcodes: parsed } = await readUploadPayload(request);
        const barcodes = parsed.length > 0 ? parsed : ['V0'];
        if (barcodes.length > MAX_BARCODES_PER_REQUEST) {
          return jsonResponse(
            {
              success: false,
              maxBarcodes: MAX_BARCODES_PER_REQUEST,
              received: barcodes.length,
              error: `Maksimal ${MAX_BARCODES_PER_REQUEST} ta barkod bir so‘rovda qabul qilinadi (yuborildi: ${barcodes.length})`
            },
            400,
            corsHeaders
          );
        }

        const startMs = Date.now();
        const pdfBytes = PdfGenerator.generatePdf({ amount, expiryDate, barcodes });
        const durationMs = Date.now() - startMs;

        console.log(
          JSON.stringify({
            event: 'pdf_generated',
            cards: barcodes.length,
            pages: Math.ceil(barcodes.length / CARDS_PER_PAGE),
            bytes: pdfBytes.byteLength,
            durationMs
          })
        );

        return new Response(pdfBytes, {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="korzinka-gift-cards-${barcodes.length}cards.pdf"`,
            'Content-Length': String(pdfBytes.byteLength),
            'X-Generation-Ms': String(durationMs),
            'Cache-Control': 'no-store',
            ...corsHeaders
          }
        });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to generate PDF';
        console.error(JSON.stringify({ event: 'pdf_generation_error', error: message }));
        return jsonResponse({ success: false, error: message }, 500, corsHeaders);
      }
    }

    return jsonResponse({ success: false, error: 'Not Found' }, 404, corsHeaders);
  }
} satisfies ExportedHandler<WorkerEnv>;
