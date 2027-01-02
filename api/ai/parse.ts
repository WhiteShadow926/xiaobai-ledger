import type { IncomingMessage, ServerResponse } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { decryptSecret } from '../_crypto.js';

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
  imageBase64?: string;
  imageMimeType?: string;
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
  if (req.body && typeof req.body === 'object') return req.body as ParseRequestBody;
  if (typeof req.body === 'string' && req.body.trim()) return JSON.parse(req.body) as ParseRequestBody;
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
Parse the user's Hong Kong Cantonese (廣東話), Putonghua (普通話), English text, voice audio, OR payment/receipt screenshot (e.g., Octopus App history, PayMe, FPS, AlipayHK, credit card statement, paper receipt) into structured financial transactions.

RULES:
1. Extract EVERY individual spending or income transaction visible/mentioned into separate objects in "items".
2. Understand HK slang & numerals: 蚊/元/塊/$ = HKD, 一嚿水 = 100, 兩嚿水 = 200, 半嚿 = 50, 一草 = 10.
3. Resolve relative dates relative to ${todayIso} (今日/today = ${todayIso}; 尋日/尋晚/yesterday = -1 day; 前日 = -2 days). On screenshots, read each row's exact date if shown (defaulting to ${todayIso} if omitted).
4. Distinguish "expense" vs "income" (出糧/人工/薪金/獎金/退款/增值/top-up is NOT an expense; skip balance/subtotal headers on receipts!).
5. Map "categorySlug" strictly to one of these user categories:
${catList}
6. Map "paymentMethod" strictly to one of: octopus, payme, fps, alipay_hk, wechat_pay_hk, credit_card, cash, bank_transfer.
7. Output STRICT JSON ONLY (no markdown fences) matching this exact schema:
{
  "transcript": "brief summary or verbatim transcript of what was read",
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

    const description =
      String(entry.description || '').trim() || (txType === 'income' ? '收入' : '日常消費');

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
  try {
    return JSON.parse(cleaned) as AiStructuredOutput;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as AiStructuredOutput;
    }
    throw new Error('Model returned non-JSON response');
  }
}

function supportsOpenAiCompatVision(baseUrl: string, model: string): boolean {
  const hay = `${baseUrl} ${model}`.toLowerCase();
  return (
    hay.includes('openrouter.ai') ||
    hay.includes('bigmodel.cn') ||
    hay.includes('openai.com') ||
    /vision|vl|4o|4v|gemini|claude|pixtral/.test(hay)
  );
}

async function extractWithOpenAiCompat(
  apiKey: string,
  baseUrl: string,
  model: string,
  text: string,
  systemPrompt: string,
  opts?: { imageBase64?: string; imageMimeType?: string }
): Promise<{ output: AiStructuredOutput; model: string }> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const lowerBase = cleanBase.toLowerCase();

  // Auto-upgrade Zhipu BigModel free text model -> free vision model for screenshots!
  let effectiveModel = model;
  if (opts?.imageBase64 && lowerBase.includes('bigmodel.cn') && model.toLowerCase() === 'glm-4-flash') {
    effectiveModel = 'glm-4v-flash';
  }

  const userContent = opts?.imageBase64
    ? [
        {
          type: 'text',
          text:
            text?.trim() ||
            'Read this Hong Kong payment screenshot or receipt carefully. Extract every individual expense/income transaction into "items" (ignore balances/subtotals). Return STRICT JSON ONLY matching the system schema.',
        },
        {
          type: 'image_url',
          image_url: {
            url: `data:${opts.imageMimeType || 'image/jpeg'};base64,${opts.imageBase64}`,
          },
        },
      ]
    : text;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'HTTP-Referer': 'https://xiaobai-ledger-peach.vercel.app',
    'X-Title': 'XiaoBai HK Ledger',
  };

  // Free routers (OpenRouter / Zhipu / SiliconFlow) may reject response_format on certain free models
  const skipJsonFormat =
    lowerBase.includes('openrouter.ai') ||
    lowerBase.includes('bigmodel.cn') ||
    lowerBase.includes('siliconflow') ||
    Boolean(opts?.imageBase64);

  const callOnce = async (useResponseFormat: boolean) => {
    const payload: Record<string, unknown> = {
      model: effectiveModel,
      temperature: 0.15,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
    };
    if (useResponseFormat) {
      payload.response_format = { type: 'json_object' };
    }
    return fetch(`${cleanBase}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
  };

  let res = await callOnce(!skipJsonFormat);
  if (!res.ok && !skipJsonFormat && res.status === 400) {
    res = await callOnce(false);
  }

  if (!res.ok) {
    throw new Error(`AI API HTTP ${res.status}: ${(await res.text()).slice(0, 180)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('Empty completion');
  return { output: parseJsonSafe(content), model: effectiveModel };
}

async function extractWithGemini(
  geminiKey: string,
  systemPrompt: string,
  text: string,
  opts: {
    audioBase64?: string;
    audioMimeType?: string;
    imageBase64?: string;
    imageMimeType?: string;
    preferLite?: boolean;
  }
): Promise<{ output: AiStructuredOutput; model: string }> {
  const parts: Array<Record<string, unknown>> = [];
  if (opts.imageBase64) {
    parts.push({
      inline_data: {
        mime_type: opts.imageMimeType || 'image/jpeg',
        data: opts.imageBase64,
      },
    });
    parts.push({
      text:
        text?.trim() ||
        'Read this Hong Kong payment screenshot or receipt carefully. Extract every individual expense/income transaction into "items" (ignore account balances, top-ups, and totals). Summarize briefly in "transcript".',
    });
  } else if (opts.audioBase64) {
    parts.push({
      inline_data: {
        mime_type: opts.audioMimeType || 'audio/webm',
        data: opts.audioBase64,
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

  const models = opts.preferLite
    ? ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-lite-latest', 'gemini-flash-latest']
    : ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-latest', 'gemini-flash-lite-latest'];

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
    .select('is_approved, is_admin, plan_tier, daily_ai_limit, daily_screenshot_limit, plan_expires_at')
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

  let body: ParseRequestBody;
  try {
    body = await readBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON request body.' });
    return;
  }

  const hkTodayIso = getHkTodayIso();
  const todayIso = sanitizeDate(body.todayIso, hkTodayIso);
  const categories = Array.isArray(body.categories) ? body.categories : [];
  const mascotMuted = Boolean(body.mascotMuted);
  const inputText = (body.text || '').trim();
  const audioBase64 = (body.audioBase64 || '').trim();
  const audioMimeType = (body.audioMimeType || 'audio/webm').trim();
  const imageBase64 = (body.imageBase64 || '').trim();
  const imageMimeType = (body.imageMimeType || 'image/jpeg').trim();

  if (!inputText && !audioBase64 && !imageBase64) {
    sendJson(res, 400, { error: 'Please provide text, voice audio, or screenshot input.' });
    return;
  }

  const inputType: 'voice' | 'text' | 'screenshot' = imageBase64
    ? 'screenshot'
    : audioBase64
      ? 'voice'
      : 'text';

  // Check if user linked their own personal AI key (BYOK — 0% owner quota!)
  let byokConfig: {
    provider: 'gemini' | 'openai_compat';
    apiKey: string;
    baseUrl: string;
    modelName: string;
  } | null = null;

  if (supabaseAdmin && serviceRoleKey) {
    const { data: byokRow } = await supabaseAdmin
      .from('user_ai_keys')
      .select('provider, encrypted_key, base_url, model_name, is_enabled')
      .eq('user_id', userId)
      .maybeSingle();

    if (byokRow?.is_enabled && byokRow.encrypted_key) {
      try {
        byokConfig = {
          provider: byokRow.provider === 'openai_compat' ? 'openai_compat' : 'gemini',
          apiKey: decryptSecret(byokRow.encrypted_key, serviceRoleKey),
          baseUrl: byokRow.base_url || 'https://api.deepseek.com/v1',
          modelName: byokRow.model_name || 'deepseek-chat',
        };
      } catch {
        byokConfig = null;
      }
    }
  }

  const keySource: 'platform' | 'user_byok' = byokConfig ? 'user_byok' : 'platform';
  const isUnlimited =
    Boolean(profile.is_admin) ||
    profile.plan_tier === 'owner' ||
    profile.plan_tier === 'vip' ||
    keySource === 'user_byok';

  // Enforce platform quotas ONLY when consuming shared owner quota
  if (supabaseAdmin && keySource === 'platform' && !isUnlimited) {
    const [
      { count: userUsedToday },
      { count: userScreenshotsToday },
      { count: platformUsedToday },
      { data: settings },
    ] = await Promise.all([
      supabaseAdmin
        .from('ai_usage_logs')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('usage_date', hkTodayIso)
        .eq('key_source', 'platform'),
      supabaseAdmin
        .from('ai_usage_logs')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('usage_date', hkTodayIso)
        .eq('input_type', 'screenshot')
        .eq('key_source', 'platform'),
      supabaseAdmin
        .from('ai_usage_logs')
        .select('id', { count: 'exact', head: true })
        .eq('usage_date', hkTodayIso)
        .eq('key_source', 'platform'),
      supabaseAdmin
        .from('platform_settings')
        .select('platform_daily_ai_cap')
        .eq('id', 1)
        .maybeSingle(),
    ]);

    const dailyAiLimit = Number(profile.daily_ai_limit ?? 50);
    const dailyScreenshotLimit = Number(profile.daily_screenshot_limit ?? 5);
    const platformCap = Number(settings?.platform_daily_ai_cap ?? 1200);

    if (inputType === 'screenshot' && (userScreenshotsToday ?? 0) >= dailyScreenshotLimit) {
      sendJson(res, 429, {
        code: 'SCREENSHOT_LIMIT_REACHED',
        error: `今日免費截圖額度 (${dailyScreenshotLimit} 張) 已用完；你可在右上角「⚡ 自動記賬 → 自備免費 AI 密鑰」綁定個人 Gemini Key 繼續無限使用！`,
      });
      return;
    }

    if ((userUsedToday ?? 0) >= dailyAiLimit) {
      sendJson(res, 429, {
        code: 'DAILY_AI_LIMIT_REACHED',
        error: '今日免費 AI 額度已達上限，已切換本地記賬；可綁定個人免費 Gemini Key 解鎖無限額度。',
      });
      return;
    }

    if ((platformUsedToday ?? 0) >= platformCap) {
      sendJson(res, 429, {
        code: 'PLATFORM_CAP_REACHED',
        error: '平台今日公共免費 AI 額度已滿，已自動切換本地記賬；你亦可綁定個人免費 Gemini Key 繼續使用！',
      });
      return;
    }
  }

  const systemPrompt = buildSystemPrompt(categories, todayIso, mascotMuted);
  const estTokens = imageBase64
    ? 650
    : audioBase64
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
      key_source: keySource,
    });
  };

  // ==========================================================================
  // Path A: User's Own AI Key (BYOK — Zero Owner Quota Consumed!)
  // ==========================================================================
  if (byokConfig) {
    try {
      if (byokConfig.provider === 'gemini') {
        const { output, model } = await extractWithGemini(byokConfig.apiKey, systemPrompt, inputText, {
          audioBase64: audioBase64 || undefined,
          audioMimeType,
          imageBase64: imageBase64 || undefined,
          imageMimeType,
          preferLite: inputType === 'screenshot',
        });
        const normalized = normalizeResult(output, inputText, categories, todayIso);
        await logUsage('gemini', model, normalized.items.length);
        sendJson(res, 200, { provider: 'gemini', keySource: 'user_byok', ...normalized });
        return;
      }

      // OpenAI / OpenRouter / Zhipu GLM / SiliconFlow / DeepSeek compatible key
      if (audioBase64) {
        sendJson(res, 400, {
          error:
            '你目前綁定的供應商不支援網頁內置 🎙️ 原生錄音檔；建議直接用「微信輸入法」鍵盤語音轉字（免費支援！），或改綁方案 1「Google Vertex AI / Gemini 密鑰」即可啟用內置錄音。',
        });
        return;
      }

      if (imageBase64 && !supportsOpenAiCompatVision(byokConfig.baseUrl, byokConfig.modelName)) {
        sendJson(res, 400, {
          error:
            '此免費模型只支援文字記賬；如需「📷 截圖識單」，請在右上角「⚡ 自動記賬 → 自備免費 AI 密鑰」改選 Google Vertex Gemini、OpenRouter (openrouter/free) 或 智譜 BigModel (GLM-4V-Flash)。',
        });
        return;
      }

      const { output, model } = await extractWithOpenAiCompat(
        byokConfig.apiKey,
        byokConfig.baseUrl,
        byokConfig.modelName,
        inputText,
        systemPrompt,
        imageBase64 ? { imageBase64, imageMimeType } : undefined
      );
      const normalized = normalizeResult(output, inputText, categories, todayIso);
      await logUsage('openai_compat', model, normalized.items.length);
      sendJson(res, 200, { provider: 'byok_openai', keySource: 'user_byok', ...normalized });
      return;
    } catch (err) {
      sendJson(res, 502, {
        error: `個人 AI 密鑰呼叫失敗 (${err instanceof Error ? err.message.slice(0, 120) : 'Error'})`,
      });
      return;
    }
  }

  // ==========================================================================
  // Path B: Shared Platform Free Gemini 3.5 Flash / Flash-Lite
  // ==========================================================================
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (geminiKey) {
    try {
      const { output, model } = await extractWithGemini(geminiKey, systemPrompt, inputText, {
        audioBase64: audioBase64 || undefined,
        audioMimeType,
        imageBase64: imageBase64 || undefined,
        imageMimeType,
        preferLite: inputType === 'screenshot',
      });
      const normalized = normalizeResult(output, inputText, categories, todayIso);
      await logUsage('gemini', model, normalized.items.length);
      sendJson(res, 200, { provider: 'gemini', keySource: 'platform', ...normalized });
      return;
    } catch (err) {
      sendJson(res, 503, {
        error: 'Cloud AI temporarily unavailable; falling back to local HK parser.',
        details: [err instanceof Error ? err.message : String(err)],
      });
      return;
    }
  }

  sendJson(res, 503, { error: 'Cloud AI key not configured.' });
}
