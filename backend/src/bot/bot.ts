import { Bot, session, Context, SessionFlavor, InputFile, InlineKeyboard } from 'grammy';
import { CARDS_PER_PAGE, MAX_BARCODES_PER_REQUEST, MAX_UPLOAD_BYTES } from '../config.js';
import { PdfGenerator } from '../services/pdfGenerator.js';
import { BarcodeParser } from '../services/barcodeParser.js';
import { CloudflareKvSessionStorage } from './kvSession.js';

type BotLanguage = 'uz' | 'ru' | 'en';

export interface SessionData {
  lang?: BotLanguage;
  step: 'idle' | 'waiting_lang' | 'waiting_amount' | 'waiting_expiry' | 'waiting_barcodes' | 'generating';
  amount: string;
  expiryDate: string;
  barcodes: string[];
}

export type MyContext = Context & SessionFlavor<SessionData>;

const botI18n = {
  uz: {
    welcome:
      `🛒 *Korzinka Sovg‘a Kartalari Generatoriga xush kelibsiz!*\n\n` +
      `Ushbu bot chop etish uchun standart formatdagi (*320×450 mm, 21 ta karta/varaq*) yuqori sifatli vektor PDF fayllarni bir zumda tayyorlab beradi.\n\n` +
      `1️⃣ *1-qadam:* Karta qiymatini (nominalini) tanlang yoki yozib yuboring:`,
    chooseLangTitle: `🌐 *Iltimos, muloqot tilini tanlang / Пожалуйста, выберите язык / Please choose language:*`,
    langChanged: `✅ Muloqot tili *O‘zbekcha*ga o‘zgartirildi!`,
    customAmountPrompt: `✍️ Iltimos, karta qiymatini raqamda kiriting (masalan: \`75000\` yoki \`150000\`):`,
    invalidAmount: `⚠️ Iltimos, to‘g‘ri summa kiriting (faqat raqamlar, masalan: \`100000\`):`,
    step2Title: (amount: string) =>
      `✅ Karta qiymati: *${amount} so‘m*\n\n` +
      `2️⃣ *2-qadam:* Karta amal qilish muddatini tanlang:`,
    customExpiryPrompt: `✍️ Iltimos, amal qilish sanasini kiriting (masalan: \`31.12.2027\` yoki \`2027-12-31\`):`,
    step3Title: (amount: string, date: string) =>
      `📋 *Karta parametrlari:*\n` +
      `• Qiymati: *${amount} so‘m*\n` +
      `• Amal qilish muddati: *${date}*\n\n` +
      `3️⃣ *3-qadam:* Endi barkod kodlarini yuboring:\n\n` +
      `📝 *Xabar ko‘rinishida* (har bir qatorda bittadan kod):\n` +
      `\`KZ000001\`\n\`KZ000002\`\n\`KZ000003\`\n\n` +
      `📁 *Yoki fayl yuklang:* (.txt, .xlsx, .csv formatida)`,
    fileReading: `📥 Fayl qabul qilindi, barkodlar o‘qilmoqda...`,
    fileTooLarge: `⚠️ Fayl hajmi juda katta (maksimum 10 MB).`,
    tooManyBarcodes: (max: number) =>
      `⚠️ Bir martada maksimum *${max}* ta barkod yuborish mumkin. Iltimos, ro‘yxatni bo‘lib yuboring.`,
    generatingQuick: (total: number, pages: number) =>
      `⏳ *PDF tayyorlanmoqda...* (${total} ta karta, ${pages} varaq)`,
    pdfReady: (cards: number, pages: number, amount: string, date: string) =>
      `✅ *PDF tayyor bo‘ldi!*\n\n` +
      `📊 *Statistika:*\n` +
      `• Kartalar soni: *${cards} ta*\n` +
      `• Varaqlar soni: *${pages} ta*\n` +
      `• Qiymati: *${amount} so‘m*\n` +
      `• Amal qilish muddati: *${date}*\n` +
      `• Varaq o‘lchami: *320 × 450 mm* (21 ta karta/varaq)\n\n` +
      `🖨 *Chop etish uchun to‘liq tayyor!*\n` +
      `Yangi karta yaratish uchun /new ni bosing.\n` +
      `Tilni o‘zgartirish uchun: /lang`,
    help:
      `📖 *Qo‘llanma:*\n\n` +
      `1. /new yoki /start bosing.\n` +
      `2. Karta nominalini tanlang (masalan: 50 000 so'm).\n` +
      `3. Amal qilish muddatini tanlang (masalan: 31.12.2027).\n` +
      `4. Barkodlar ro‘yxatini xabar shaklida yoki .txt / .xlsx / .csv fayl qilib yuboring.\n` +
      `5. Bot bir zumda tayyor vektor PDF faylni yuboradi!\n\n` +
      `• Tilni o‘zgartirish: /lang\n` +
      `• Bekor qilish: /cancel`,
    cancelled: `❌ Jarayon bekor qilindi. Yangisini boshlash uchun /new ni bosing.`,
    noBarcodes: `⚠️ Hech qanday barkod topilmadi. Qaytadan boshlash uchun /new ni bosing.`,
    error: (msg: string) => `❌ Xatolik yuz berdi: ${msg}`
  },
  ru: {
    welcome:
      `🛒 *Добро пожаловать в Генератор Подарочных Карт Korzinka!*\n\n` +
      `Бот мгновенно создаст векторный PDF для печати (*320×450 мм, 21 карта/лист*).\n\n` +
      `1️⃣ *Шаг 1:* Выберите номинал карты или введите сумму:`,
    chooseLangTitle: `🌐 *Пожалуйста, выберите язык / Iltimos, tilni tanlang / Please choose language:*`,
    langChanged: `✅ Язык общения изменен на *Русский*!`,
    customAmountPrompt: `✍️ Пожалуйста, введите номинал карты числом (например: \`75000\` или \`150000\`):`,
    invalidAmount: `⚠️ Пожалуйста, введите корректную сумму (только цифры, например: \`100000\`):`,
    step2Title: (amount: string) =>
      `✅ Номинал карты: *${amount} сум*\n\n` +
      `2️⃣ *Шаг 2:* Выберите срок действия карты:`,
    customExpiryPrompt: `✍️ Пожалуйста, введите дату (например: \`31.12.2027\` или \`2027-12-31\`):`,
    step3Title: (amount: string, date: string) =>
      `📋 *Параметры карты:*\n` +
      `• Номинал: *${amount} сум*\n` +
      `• Срок действия: *${date}*\n\n` +
      `3️⃣ *Шаг 3:* Отправьте список штрихкодов:\n\n` +
      `📝 *Текстом* (по одному коду на строку):\n` +
      `\`KZ000001\`\n\`KZ000002\`\n\`KZ000003\`\n\n` +
      `📁 *Или файлом:* (.txt, .xlsx, .csv)`,
    fileReading: `📥 Файл принят, считываем штрихкоды...`,
    fileTooLarge: `⚠️ Файл слишком большой (максимум 10 МБ).`,
    tooManyBarcodes: (max: number) =>
      `⚠️ За один раз можно отправить максимум *${max}* штрихкодов. Разделите список на части.`,
    generatingQuick: (total: number, pages: number) =>
      `⏳ *Генерация PDF...* (${total} карт, ${pages} лист.)`,
    pdfReady: (cards: number, pages: number, amount: string, date: string) =>
      `✅ *PDF готов к печати!*\n\n` +
      `📊 *Статистика:*\n` +
      `• Количество карт: *${cards} шт.*\n` +
      `• Количество листов: *${pages} шт.*\n` +
      `• Номинал: *${amount} сум*\n` +
      `• Срок действия: *${date}*\n` +
      `• Размер листа: *320 × 450 мм* (21 карта/лист)\n\n` +
      `🖨 *Полностью готов к печати!*\n` +
      `Для создания новых карт нажмите /new.\n` +
      `Сменить язык: /lang`,
    help:
      `📖 *Инструкция:*\n\n` +
      `1. Отправьте /new или /start.\n` +
      `2. Выберите номинал карты (например: 50 000 сум).\n` +
      `3. Укажите срок действия (например: 31.12.2027).\n` +
      `4. Отправьте список кодов текстом или файлом .txt / .xlsx / .csv.\n` +
      `5. Бот мгновенно отправит готовый векторный PDF!\n\n` +
      `• Сменить язык: /lang\n` +
      `• Отмена: /cancel`,
    cancelled: `❌ Процесс отменен. Чтобы начать заново, нажмите /new.`,
    noBarcodes: `⚠️ Штрихкоды не найдены. Для начала заново нажмите /new.`,
    error: (msg: string) => `❌ Произошла ошибка: ${msg}`
  },
  en: {
    welcome:
      `🛒 *Welcome to Korzinka Gift Card Generator!*\n\n` +
      `This bot instantly generates print-ready vector PDF sheets (*320×450 mm, 21 cards/sheet*).\n\n` +
      `1️⃣ *Step 1:* Choose card amount or type custom value:`,
    chooseLangTitle: `🌐 *Please choose language / Iltimos, tilni tanlang / Пожалуйста, выберите язык:*`,
    langChanged: `✅ Language changed to *English*!`,
    customAmountPrompt: `✍️ Please enter card amount in numbers (e.g. \`75000\` or \`150000\`):`,
    invalidAmount: `⚠️ Please enter a valid number (e.g. \`100000\`):`,
    step2Title: (amount: string) =>
      `✅ Card Amount: *${amount} UZS*\n\n` +
      `2️⃣ *Step 2:* Choose expiry date:`,
    customExpiryPrompt: `✍️ Please enter expiry date (e.g. \`31.12.2027\` or \`2027-12-31\`):`,
    step3Title: (amount: string, date: string) =>
      `📋 *Card Parameters:*\n` +
      `• Amount: *${amount} UZS*\n` +
      `• Expiry date: *${date}*\n\n` +
      `3️⃣ *Step 3:* Send barcodes list:\n\n` +
      `📝 *As text message* (one code per line):\n` +
      `\`KZ000001\`\n\`KZ000002\`\n\`KZ000003\`\n\n` +
      `📁 *Or upload file:* (.txt, .xlsx, .csv)`,
    fileReading: `📥 File received, parsing barcodes...`,
    fileTooLarge: `⚠️ File is too large (max 10 MB).`,
    tooManyBarcodes: (max: number) =>
      `⚠️ Maximum *${max}* barcodes per request. Please split your list into smaller batches.`,
    generatingQuick: (total: number, pages: number) =>
      `⏳ *Generating PDF...* (${total} cards, ${pages} sheet(s))`,
    pdfReady: (cards: number, pages: number, amount: string, date: string) =>
      `✅ *PDF is ready!*\n\n` +
      `📊 *Statistics:*\n` +
      `• Total cards: *${cards}*\n` +
      `• Total sheets: *${pages}*\n` +
      `• Amount: *${amount} UZS*\n` +
      `• Expiry date: *${date}*\n` +
      `• Sheet dimensions: *320 × 450 mm* (21 cards/sheet)\n\n` +
      `🖨 *Ready for print!*\n` +
      `To generate new cards send /new.\n` +
      `Change language: /lang`,
    help:
      `📖 *Help & Instructions:*\n\n` +
      `1. Send /new or /start.\n` +
      `2. Select card amount.\n` +
      `3. Select expiry date.\n` +
      `4. Upload codes via text or .txt / .xlsx / .csv file.\n` +
      `5. Get your print-ready vector PDF instantly!\n\n` +
      `• Change language: /lang\n` +
      `• Cancel: /cancel`,
    cancelled: `❌ Action cancelled. Start new with /new.`,
    noBarcodes: `⚠️ No barcodes found. Start new with /new.`,
    error: (msg: string) => `❌ Error occurred: ${msg}`
  }
};

function getLanguageKeyboard() {
  return new InlineKeyboard()
    .text('🇺🇿 O‘zbekcha', 'setlang_uz')
    .row()
    .text('🇷🇺 Русский', 'setlang_ru')
    .row()
    .text('🇬🇧 English', 'setlang_en');
}

function getAmountKeyboard(lang: BotLanguage) {
  const currency = lang === 'ru' ? 'сум' : lang === 'en' ? 'UZS' : 'so‘m';
  const customTxt = lang === 'ru' ? '✍️ Другая сумма' : lang === 'en' ? '✍️ Custom amount' : '✍️ Boshqa summa';

  return new InlineKeyboard()
    .text(`50 000 ${currency}`, 'amount_50000')
    .text(`100 000 ${currency}`, 'amount_100000')
    .row()
    .text(`200 000 ${currency}`, 'amount_200000')
    .text(`400 000 ${currency}`, 'amount_400000')
    .row()
    .text(`500 000 ${currency}`, 'amount_500000')
    .text(customTxt, 'amount_custom');
}

function getExpiryKeyboard(lang: BotLanguage) {
  const defaultTxt = lang === 'ru' ? '📅 31.12.2027 (Стандарт)' : lang === 'en' ? '📅 31.12.2027 (Default)' : '📅 31.12.2027 (Standart)';
  const customTxt = lang === 'ru' ? '✍️ Другая дата' : lang === 'en' ? '✍️ Custom date' : '✍️ Boshqa sana';

  return new InlineKeyboard()
    .text(defaultTxt, 'expiry_2027')
    .row()
    .text('📅 31.12.2026', 'expiry_2026')
    .row()
    .text(customTxt, 'expiry_custom');
}

export function createTelegramBot(token: string, kv: KVNamespace): Bot<MyContext> {
  const bot = new Bot<MyContext>(token);

  bot.use(
    session({
      initial: (): SessionData => ({
        step: 'idle',
        amount: '50000',
        expiryDate: '2027-12-31',
        barcodes: []
      }),
      storage: new CloudflareKvSessionStorage<SessionData>(kv)
    })
  );

  const t = (ctx: MyContext) => botI18n[ctx.session.lang || 'uz'];

  async function startNewGeneration(ctx: MyContext) {
    const lang = ctx.session.lang || 'uz';
    ctx.session.step = 'waiting_amount';
    ctx.session.amount = '50000';
    ctx.session.expiryDate = '2027-12-31';
    ctx.session.barcodes = [];

    await ctx.reply(t(ctx).welcome, {
      parse_mode: 'Markdown',
      reply_markup: getAmountKeyboard(lang)
    });
  }

  async function promptExpiryDate(ctx: MyContext) {
    ctx.session.step = 'waiting_expiry';
    const lang = ctx.session.lang || 'uz';
    const formattedAmount = PdfGenerator.formatNumber(ctx.session.amount);

    await ctx.reply(t(ctx).step2Title(formattedAmount), {
      parse_mode: 'Markdown',
      reply_markup: getExpiryKeyboard(lang)
    });
  }

  async function promptBarcodes(ctx: MyContext) {
    ctx.session.step = 'waiting_barcodes';
    const formattedAmount = PdfGenerator.formatNumber(ctx.session.amount);

    await ctx.reply(t(ctx).step3Title(formattedAmount, ctx.session.expiryDate), {
      parse_mode: 'Markdown'
    });
  }

  async function generateAndSendPdf(ctx: MyContext, barcodes: string[]) {
    if (barcodes.length === 0) {
      await ctx.reply(t(ctx).noBarcodes);
      return;
    }

    if (barcodes.length > MAX_BARCODES_PER_REQUEST) {
      await ctx.reply(t(ctx).tooManyBarcodes(MAX_BARCODES_PER_REQUEST), { parse_mode: 'Markdown' });
      return;
    }

    const cardsCount = barcodes.length;
    const pagesCount = Math.ceil(cardsCount / CARDS_PER_PAGE);
    const formattedAmount = PdfGenerator.formatNumber(ctx.session.amount);

    const statusMsg = await ctx.reply(t(ctx).generatingQuick(cardsCount, pagesCount), {
      parse_mode: 'Markdown'
    });

    try {
      const pdfBytes = PdfGenerator.generatePdf({
        amount: ctx.session.amount,
        expiryDate: ctx.session.expiryDate,
        barcodes
      });

      await ctx.replyWithDocument(
        new InputFile(pdfBytes, `korzinka-gift-cards-${cardsCount}cards.pdf`),
        {
          caption: t(ctx).pdfReady(cardsCount, pagesCount, formattedAmount, ctx.session.expiryDate),
          parse_mode: 'Markdown'
        }
      );

      ctx.session.step = 'idle';
      try {
        await ctx.api.deleteMessage(ctx.chat!.id, statusMsg.message_id);
      } catch {
        // Ignore cleanup failure
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'PDF generation error';
      console.error(JSON.stringify({ event: 'bot_pdf_error', error: message }));
      await ctx.reply(t(ctx).error(message));
      ctx.session.step = 'idle';
    }
  }

  bot.command('start', async (ctx) => {
    if (!ctx.session.lang) {
      ctx.session.step = 'waiting_lang';
      await ctx.reply(botI18n.uz.chooseLangTitle, {
        parse_mode: 'Markdown',
        reply_markup: getLanguageKeyboard()
      });
      return;
    }
    await startNewGeneration(ctx);
  });

  bot.command(['lang', 'language'], async (ctx) => {
    ctx.session.step = 'waiting_lang';
    await ctx.reply(botI18n[ctx.session.lang || 'uz'].chooseLangTitle, {
      parse_mode: 'Markdown',
      reply_markup: getLanguageKeyboard()
    });
  });

  bot.callbackQuery(/^setlang_(uz|ru|en)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.lang = ctx.match[1] as BotLanguage;
    await ctx.reply(t(ctx).langChanged, { parse_mode: 'Markdown' });
    await startNewGeneration(ctx);
  });

  bot.command('new', async (ctx) => {
    if (!ctx.session.lang) ctx.session.lang = 'uz';
    await startNewGeneration(ctx);
  });

  bot.command('help', async (ctx) => {
    await ctx.reply(t(ctx).help, { parse_mode: 'Markdown' });
  });

  bot.command('cancel', async (ctx) => {
    ctx.session.step = 'idle';
    await ctx.reply(t(ctx).cancelled);
  });

  bot.callbackQuery(/^amount_(\w+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const val = ctx.match[1];
    if (val === 'custom') {
      ctx.session.step = 'waiting_amount';
      await ctx.reply(t(ctx).customAmountPrompt, { parse_mode: 'Markdown' });
      return;
    }
    ctx.session.amount = val;
    await promptExpiryDate(ctx);
  });

  bot.callbackQuery(/^expiry_(\w+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const val = ctx.match[1];
    if (val === '2027') {
      ctx.session.expiryDate = '2027-12-31';
    } else if (val === '2026') {
      ctx.session.expiryDate = '2026-12-31';
    } else if (val === 'custom') {
      ctx.session.step = 'waiting_expiry';
      await ctx.reply(t(ctx).customExpiryPrompt, { parse_mode: 'Markdown' });
      return;
    }
    await promptBarcodes(ctx);
  });

  bot.on('message:document', async (ctx) => {
    const doc = ctx.message.document;
    if (!doc) return;

    if (doc.file_size && doc.file_size > MAX_UPLOAD_BYTES) {
      await ctx.reply(t(ctx).fileTooLarge);
      return;
    }

    try {
      await ctx.reply(t(ctx).fileReading);
      const file = await ctx.api.getFile(doc.file_id);
      if (!file.file_path) {
        throw new Error('Could not resolve Telegram file path');
      }
      const fileUrl = `https://api.telegram.org/file/bot${token}/${file.file_path}`;
      const response = await fetch(fileUrl);
      if (!response.ok) {
        throw new Error(`Telegram file download failed (${response.status})`);
      }

      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength > MAX_UPLOAD_BYTES) {
        await ctx.reply(t(ctx).fileTooLarge);
        return;
      }

      const barcodes = await BarcodeParser.fromBytes(bytes, doc.file_name || 'barcodes.txt');
      await generateAndSendPdf(ctx, barcodes);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'File parsing error';
      console.error(JSON.stringify({ event: 'bot_file_error', error: message }));
      await ctx.reply(t(ctx).error(message));
    }
  });

  bot.on('message:text', async (ctx) => {
    const text = ctx.message.text.trim();
    if (text.startsWith('/')) return;

    if (ctx.session.step === 'waiting_amount') {
      const numeric = text.replace(/\D/g, '');
      if (!numeric) {
        await ctx.reply(t(ctx).invalidAmount, { parse_mode: 'Markdown' });
        return;
      }
      ctx.session.amount = numeric;
      await promptExpiryDate(ctx);
      return;
    }

    if (ctx.session.step === 'waiting_expiry') {
      ctx.session.expiryDate = text;
      await promptBarcodes(ctx);
      return;
    }

    if (ctx.session.step === 'waiting_barcodes' || ctx.session.step === 'idle') {
      const barcodes = BarcodeParser.fromText(text);
      if (barcodes.length > 0) {
        await generateAndSendPdf(ctx, barcodes);
      } else {
        await ctx.reply(t(ctx).noBarcodes);
      }
    }
  });

  bot.catch((err) => {
    console.error(JSON.stringify({ event: 'bot_unhandled_error', error: String(err.error) }));
  });

  return bot;
}
