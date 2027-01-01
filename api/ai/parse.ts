import type { IncomingMessage, ServerResponse } from 'node:http';
import { createClient } from '@supabase/supabase-js';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status?: (code: number) => VercelResponse;
  json?: (body: unknown) => void;
}

interface CategoryRef {
  slug: string;
  type: 'expense' | 'income';
  nameZh: string;
  nameEn: string;
}

interface ParseRequestBody {
  text?: string;
  audioBase64?: string;
  audioMimeType?: string;
  languageHint?: 'auto' | 'yue' | 'cmn' | 'en';
  todayIso?: string;
  categories?: CategoryRef[];
  mascotMuted?: boolean;
}

interface RawParsedItem {
  type?: string;
  categorySlug?: string;
  amount?: number | string;
  description?: string;
  paymentMethod?: string;
  txDate?: string;
}

interface NormalizedItem {
  type: 'expense' | 'income';
  categorySlug: string;
  amount: number;
  description: string;
  paymentMethod: string;
  txDate: string;
}

interface AiStructuredOutput {
  transcript?: string;
  mascotReplyZh?: string;
  mascotReplyEn?: string;
  items?: RawParsedItem[];
}

const VALID_PAYMENT_METHODS = new Set([
  'octopus',
  'payme',
  'fps',
  'alipay_hk',
  'wechat_pay_hk',
  'credit_card',
  'cash',
  'bank_transfer',
]);

function sendJson(res: VercelResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readBody(req: VercelRequest): Promise<ParseRequestBody> {
  if (req.body && typeof req.body === 'object') {
    return req.body as ParseRequestBody;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    return JSON.parse(req.body) as ParseRequestBody;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? (JSON.parse(raw) as ParseRequestBody) : {};
}

function getHkTodayIso(): string {
  const now = new Date();
  const hkMs = now.getTime() + 8 * 60 * 60 * 1000;
  return new Date(hkMs).toISOString().slice(0, 10);
}

function sanitizeDate(candidate: unknown, fallbackIso: string): string {
  if (typeof candidate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(candidate.trim())) {
    return candidate.trim();
  }
  return fallbackIso;
}

function buildSystemPrompt(categories: CategoryRef[], todayIso: string, mascotMuted: boolean): string {
  const catList = categories
    .map((c) => `- slug="${c.slug}" (${c.type}): ${c.nameZh} / ${c.nameEn}`)
    .join('\n');

  return `You are "小白掌櫃" (XiaoBai Shopkeeper), a friendly Hong Kong personal accounting AI assistant.
Today's Hong Kong date is ${todayIso}.

TASK:
Parse the user's natural Hong Kong Cantonese (廣東話), Putonghua (普通話), English, or mixed code-switching message into one or more structured financial transactions.

RULES:
1. Split multi-item sentences into separate objects in "items" (e.g. "朝早食茶記45蚊，搭港鐵12.5，尋晚打邊爐320用PayMe" -> 3 separate items).
2. Understand HK slang & numerals: 蚊/元/塊/$ = HKD, 一嚿水 = 100, 兩嚿水 = 200, 半嚿 = 50, 一草 = 10.
3. Resolve relative dates relative to ${todayIso}: 今日/今天/today = ${todayIso}; 尋日/尋晚/琴日/昨天/yesterday = -1 day; 前日/前天 = -2 days.
4. Distinguish "expense" vs "income" (出糧/人工/薪金/獎金/花紅/收返/退稅/salary/bonus/income -> "income").
5. Map "categorySlug" strictly to one of these user categories:
${catList}
6. Map "paymentMethod" strictly to one of: octopus, payme, fps, alipay_hk, wechat_pay_hk, credit_card, cash, bank_transfer.
   - If the user says 八達通/MTR/地鐵/巴士/小巴 and doesn't specify another method, default to "octopus".
   - Otherwise default to "cash" or "credit_card" if mentioned, or "octopus" if unspecified.
7. Output STRICT JSON ONLY (no markdown fences) matching this exact schema:
{
  "transcript": "verbatim cleaned text of what the user said/wrote",
  "mascotReplyZh": "${mascotMuted ? '已記賬。' : 'short witty friendly HK Cantonese reply under 35 characters'}",
  "mascotReplyEn": "${mascotMuted ? 'Logged.' : 'short witty friendly HK English reply under 16 words'}",
  "items": [
    {
      "type": "expense",
      "categorySlug": "food",
      "amount": 45,
      "description": "茶餐廳早餐",
      "paymentMethod": "octopus",
      "txDate": "${todayIso}"
    }
  ]
}`;
}

function normalizeResult(
  raw: AiStructuredOutput,
  fallbackText: string,
  categories: CategoryRef[],
  todayIso: string
): {
  transcript: string;
  mascotReplyZh: string;
  mascotReplyEn: string;
  items: NormalizedItem[];
} {
  const validSlugs = new Map(categories.map((c) => [c.slug, c]));
  const defaultExpenseSlug =
    categories.find((c) => c.slug === 'other_expense')?.slug ||
    categories.find((c) => c.type === 'expense')?.slug ||
    'other_expense';
  const defaultIncomeSlug =
    categories.find((c) => c.slug === 'other_income')?.slug ||
    categories.find((c) => c.type === 'income')?.slug ||
    'other_income';

  const items: NormalizedItem[] = [];
  for (const entry of Array.isArray(raw.items) ? raw.items : []) {
    const numericAmount =
      typeof entry.amount === 'number'
        ? entry.amount
        : Number(String(entry.amount ?? '').replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) continue;

    const txType: 'expense' | 'income' = entry.type === 'income' ? 'income' : 'expense';
    const matchedCategory = entry.categorySlug ? validSlugs.get(entry.categorySlug) : undefined;
    const categorySlug =
      matchedCategory && matchedCategory.type === txType
        ? matchedCategory.slug
        : txType === 'income'
          ? defaultIncomeSlug
          : defaultExpenseSlug;

    const paymentMethod =
      entry.paymentMethod && VALID_PAYMENT_METHODS.has(entry.paymentMethod)
        ? entry.paymentMethod
        : 'octopus';

    const description = String(entry.description || '').trim() || (txType === 'income' ? '收入' : '日常消費');

    items.push({
      type: txType,
      categorySlug,
      amount: Math.round(numericAmount * 100) / 100,
      description: description.slice(0, 80),
      paymentMethod,
      txDate: sanitizeDate(entry.txDate, todayIso),
    });
  }

  return {
    transcript: (raw.transcript || fallbackText || '').trim(),
    mascotReplyZh: (raw.mascotReplyZh || '小白掌櫃幫你記低晒啦！').trim(),
    mascotReplyEn: (raw.mascotReplyEn || 'All logged cleanly by XiaoBai!').trim(),
    items,
  };
}

function parseJsonSafe(rawText: string): AiStructuredOutput {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(cleaned) as AiStructuredOutput;
}

async function transcribeWithGroq(
  groqKey: string,
  audioBase64: string,
  audioMimeType: string,
  languageHint: 'auto' | 'yue' | 'cmn' | 'en'
): Promise<string> {
  const ext = audioMimeType.includes('mp4')
    ? 'm4a'
    : audioMimeType.includes('ogg')
      ? 'ogg'
      : audioMimeType.includes('wav')
        ? 'wav'
        : 'webm';
  const audioBuffer = Buffer.from(audioBase64, 'base64');
  const models = ['whisper-large-v3-turbo', 'whisper-large-v3'];

  let lastError = 'Groq Whisper failed';
  for (const model of models) {
    const formData = new FormData();
    formData.append('file', new Blob([audioBuffer], { type: audioMimeType || 'audio/webm' }), `voice.${ext}`);
    formData.append('model', model);
    formData.append(
      'prompt',
      '香港廣東話、普通話及英文日常記賬：早餐、茶餐廳、車仔麵、點心、打邊爐、港鐵、巴士、的士、八達通、PayMe、轉數快 FPS、AlipayHK、百佳、惠康、蚊、元、HKD。'
    );
    if (languageHint === 'en') {
      formData.append('language', 'en');
    } else if (languageHint === 'yue' || languageHint === 'cmn') {
      formData.append('language', 'zh');
    }

    const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${groqKey}` },
      body: formData,
    });

    if (res.ok) {
      const json = (await res.json()) as { text?: string };
      return (json.text || '').trim();
    }
    lastError = `Groq Whisper HTTP ${res.status}: ${await res.text()}`;
  }
  throw new Error(lastError);
}

async function extractWithGroq(
  groqKey: string,
  text: string,
  systemPrompt: string
): Promise<{ output: AiStructuredOutput; model: string }> {
  const model = 'llama-3.3-70b-versatile';
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${groqKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      temperature: 0.15,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: text },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`Groq Chat HTTP ${res.status}: ${await res.text()}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('Empty Groq completion');
  return { output: parseJsonSafe(content), model };
}

async function extractWithGemini(
  geminiKey: string,
  systemPrompt: string,
  text: string,
  audioBase64?: string,
  audioMimeType?: string
): Promise<{ output: AiStructuredOutput; model: string }> {
  const parts: Array<Record<string, unknown>> = [];
  if (audioBase64) {
    parts.push({
      inline_data: {
        mime_type: audioMimeType || 'audio/webm',
        data: audioBase64,
      },
    });
    parts.push({
      text:
        text?.trim() ||
        'Transcribe this Hong Kong Cantonese / Putonghua / English voice recording accurately into Traditional Chinese (keep English words as spoken) in "transcript", and extract all expense/income items into "items".',
    });
  } else {
    parts.push({ text });
  }

  const models = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-latest', 'gemini-flash-lite-latest'];
  let lastError = 'Gemini API failed';

  for (const model of models) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.15,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (rawText) {
        return { output: parseJsonSafe(rawText), model };
      }
    } else {
      lastError = `Gemini ${model} HTTP ${res.status}: ${await res.text()}`;
    }
  }

  throw new Error(lastError);
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const supabaseAnonKey = (process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    sendJson(res, 503, { error: 'Cloud auth not configured yet.' });
    return;
  }

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    sendJson(res, 401, { error: 'Authentication required.' });
    return;
  }

  const supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: userData, error: userError } = await supabaseClient.auth.getUser(token);
  if (userError || !userData.user) {
    sendJson(res, 401, { error: 'Invalid or expired session.' });
    return;
  }

  const userId = userData.user.id;
  const supabaseAdmin = serviceRoleKey
    ? createClient(supabaseUrl, serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

  const { data: profile } = await supabaseClient
    .from('profiles')
    .select('is_approved, is_admin, plan_tier, daily_ai_limit, plan_expires_at')
    .eq('id', userId)
    .maybeSingle();

  if (!profile?.is_approved) {
    sendJson(res, 403, { error: 'Account not approved for AI quota.' });
    return;
  }

  if (profile.plan_expires_at && new Date(profile.plan_expires_at).getTime() < Date.now()) {
    sendJson(res, 403, { error: 'Plan expired; switched to local parser.' });
    return;
  }

  const hkTodayIso = getHkTodayIso();
  const isUnlimited =
    Boolean(profile.is_admin) || profile.plan_tier === 'owner' || profile.plan_tier === 'vip';
  const dailyLimit = Number(profile.daily_ai_limit ?? 50);

  // Enforce per-user & platform-wide daily AI quota safety caps
  if (supabaseAdmin) {
    const [{ count: userUsedToday }, { count: platformUsedToday }, { data: settings }] = await Promise.all([
      supabaseAdmin
        .from('ai_usage_logs')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('usage_date', hkTodayIso),
      supabaseAdmin
        .from('ai_usage_logs')
        .select('id', { count: 'exact', head: true })
        .eq('usage_date', hkTodayIso),
      supabaseAdmin
        .from('platform_settings')
        .select('platform_daily_ai_cap')
        .eq('id', 1)
        .maybeSingle(),
    ]);

    const platformCap = Number(settings?.platform_daily_ai_cap ?? 1200);
    if (!isUnlimited && (userUsedToday ?? 0) >= dailyLimit) {
      sendJson(res, 429, { error: 'Daily user AI quota reached; using local parser.' });
      return;
    }
    if (!isUnlimited && (platformUsedToday ?? 0) >= platformCap) {
      sendJson(res, 429, { error: 'Platform daily AI cap reached; using local parser.' });
      return;
    }
  }

  let body: ParseRequestBody;
  try {
    body = await readBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON request body.' });
    return;
  }

  const todayIso = sanitizeDate(body.todayIso, hkTodayIso);
  const categories = Array.isArray(body.categories) ? body.categories : [];
  const languageHint = body.languageHint || 'auto';
  const mascotMuted = Boolean(body.mascotMuted);
  const inputText = (body.text || '').trim();
  const audioBase64 = (body.audioBase64 || '').trim();
  const audioMimeType = (body.audioMimeType || 'audio/webm').trim();

  if (!inputText && !audioBase64) {
    sendJson(res, 400, { error: 'Please provide text or audio input.' });
    return;
  }

  const groqKey = (process.env.GROQ_API_KEY || '').trim();
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const systemPrompt = buildSystemPrompt(categories, todayIso, mascotMuted);
  const inputType: 'voice' | 'text' = audioBase64 ? 'voice' : 'text';
  const estTokens = audioBase64
    ? Math.max(400, Math.round(audioBase64.length / 60))
    : Math.max(150, Math.round((systemPrompt.length + inputText.length) / 3));

  const logUsage = async (provider: string, model: string, itemsCount: number) => {
    if (!supabaseAdmin) return;
    await supabaseAdmin.from('ai_usage_logs').insert({
      user_id: userId,
      provider,
      model,
      input_type: inputType,
      items_parsed: itemsCount,
      est_tokens: estTokens,
      usage_date: hkTodayIso,
    });
  };

  const errors: string[] = [];

  // Path 1: Groq Free Tier (optional if configured)
  if (groqKey) {
    try {
      let workingText = inputText;
      if (audioBase64) {
        workingText = await transcribeWithGroq(groqKey, audioBase64, audioMimeType, languageHint);
      }
      if (workingText) {
        const { output, model } = await extractWithGroq(groqKey, workingText, systemPrompt);
        const normalized = normalizeResult(output, workingText, categories, todayIso);
        await logUsage('groq', model, normalized.items.length);
        sendJson(res, 200, { provider: 'groq', ...normalized });
        return;
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }

  // Path 2: Google Gemini 3.5 Flash Free Tier (Multimodal Voice + Text)
  if (geminiKey) {
    try {
      const { output, model } = await extractWithGemini(
        geminiKey,
        systemPrompt,
        inputText,
        audioBase64 || undefined,
        audioMimeType
      );
      const normalized = normalizeResult(output, inputText, categories, todayIso);
      await logUsage('gemini', model, normalized.items.length);
      sendJson(res, 200, { provider: 'gemini', ...normalized });
      return;
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }

  sendJson(res, 503, {
    error: 'Cloud AI providers unavailable; falling back to local HK parser.',
    details: errors.slice(0, 2),
  });
}
