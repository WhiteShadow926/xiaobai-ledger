import type { IncomingMessage, ServerResponse } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { decryptSecret, sha256Hex } from '../_crypto.js';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
  url?: string;
}

interface VercelResponse extends ServerResponse {
  status?: (code: number) => VercelResponse;
  json?: (body: unknown) => void;
}

interface IngestPayload {
  token?: string;
  amount?: number | string;
  merchant?: string;
  card?: string;
  date?: string;
  rawText?: string;
  notificationText?: string;
  app?: string;
}

interface CategoryRow {
  id: string;
  slug: string;
  type: 'expense' | 'income';
  name_zh: string;
  name_en: string;
  icon_key: string;
  color_hex: string;
}

function sendJson(res: VercelResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readBody(req: VercelRequest): Promise<IngestPayload> {
  if (req.body && typeof req.body === 'object') return req.body as IngestPayload;
  if (typeof req.body === 'string' && req.body.trim()) return JSON.parse(req.body) as IngestPayload;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? (JSON.parse(raw) as IngestPayload) : {};
}

function getHkTodayIso(): string {
  const now = new Date();
  return new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function extractToken(req: VercelRequest, body: IngestPayload): string {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    const candidate = auth.slice(7).trim();
    if (candidate) return candidate;
  }
  if (body.token && typeof body.token === 'string' && body.token.trim()) {
    return body.token.trim();
  }
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'https://localhost');
      const qToken = parsed.searchParams.get('token');
      if (qToken) return qToken.trim();
    } catch {
      // ignore URL parse error
    }
  }
  return '';
}

function parseAmountFromAnything(val: unknown, fallbackText: string): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return Math.round(val * 100) / 100;
  }
  if (typeof val === 'string' && val.trim()) {
    const cleaned = val.replace(/[^0-9.]/g, '');
    const n = Number(cleaned);
    if (Number.isFinite(n) && n > 0) return Math.round(n * 100) / 100;
  }
  const text = fallbackText || '';
  const m =
    text.match(/(?:hk\$|hkd|\$)\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)/i) ||
    text.match(/(\d+(?:,\d{3})*(?:\.\d{1,2})?)\s*(?:蚊|元|港幣|hkd)/i) ||
    text.match(/\b(\d+(?:,\d{3})*\.\d{1,2})\b/);
  if (m) {
    const n = Number(m[1].replace(/,/g, ''));
    if (Number.isFinite(n) && n > 0) return Math.round(n * 100) / 100;
  }
  return null;
}

function inferPaymentMethod(card?: string, app?: string, text?: string): string {
  const hay = `${card || ''} ${app || ''} ${text || ''}`.toLowerCase();
  if (/octopus|八達通|八达通/.test(hay)) return 'octopus';
  if (/payme/.test(hay)) return 'payme';
  if (/fps|轉數快|转数快/.test(hay)) return 'fps';
  if (/alipay|支付寶|支付宝/.test(hay)) return 'alipay_hk';
  if (/wechat|微信支付/.test(hay)) return 'wechat_pay_hk';
  if (/visa|master|amex|unionpay|credit|apple\s*pay|google\s*wallet|hsbc|hang\s*seng|mox|za\s*bank|citi|dbs|scb|bochk/.test(hay)) {
    return 'credit_card';
  }
  return 'credit_card';
}

// Tier 2: Built-In HK 150+ Merchant & Keyword Dictionary (0 AI tokens!)
const HK_MERCHANT_RULES: Array<{ slug: string; pattern: RegExp }> = [
  {
    slug: 'transport',
    pattern:
      /mtr|港鐵|地鐵|kmb|九巴|citybus|城巴|nwfb|新巴|minibus|小巴|tram|電車|star\s*ferry|天星|sun\s*ferry|uber|taxi|的士|hk\s*taxi|airport\s*express|機場快綫|parking|泊車|停車場|wilson\s*parking|shell|esso|caltex|sinopec|入油|tunnel|隧道/i,
  },
  {
    slug: 'food',
    pattern:
      /cafe\s*de\s*coral|大家樂|fairwood|大快活|maxim|美心|mx|tamjai|譚仔|三哥|tsui\s*wah|翠華|mcdonald|麥當勞|kfc|肯德基|starbucks|星巴克|pacific\s*coffee|arabica|pret|sushiro|壽司郎|genki|元気|yoshinoya|吉野家|saizeriya|薩莉亞|pizza\s*hut|phd|jollibee|five\s*guys|shake\s*shack|heytea|喜茶|chicha|吃茶|come\s*buy|天仁|tenren|sharetea|貢茶|gong\s*cha|kee\s*wah|奇華|saint\s*honore|聖安娜|arome|東海堂|foodpanda|keeta|deliveroo|openrice|tea|coffee|cafe|bakery|restaurant|noodle|ramen|sushi|hotpot|茶餐廳|茶記|點心|燒味|打邊爐|拉麵|壽司|糖水|麵包|咖啡|奶茶/i,
  },
  {
    slug: 'groceries',
    pattern:
      /wellcome|惠康|market\s*place|parknshop|百佳|fusion|taste|hktvmall|aeon|donki|don\s*don|759|阿信屋|優品360|best\s*mart|7-eleven|7-11|circle\s*k|ok便利店|marks\s*&\s*spencer|citysuper|yatasuper|一田|sogo\s*fresh|街市|超市|買餸/i,
  },
  {
    slug: 'health',
    pattern:
      /mannings|萬寧|watsons|屈臣氏|sasa|莎莎|bonjour|卓悅|pharmacy|藥房|clinic|診所|hospital|醫院|dental|牙醫|doctor|醫生|physical|pure\s*fitness|24\/7\s*fitness|anytime\s*fitness|gym|健身/i,
  },
  {
    slug: 'shopping',
    pattern:
      /uniqlo|gu\s|zara|h&m|muji|無印|ikea|宜家|decathlon|迪卡儂|log-on|fortress|豐澤|broadway|百老滙|apple\s*store|taobao|淘寶|amazon|zalora|nike|adidas|cotton\s*on|daiso|living\s*plaza|miniso|名創/i,
  },
  {
    slug: 'entertainment',
    pattern:
      /netflix|spotify|disney\+|youtube|apple\.com\/bill|google\s*play|steam|playstation|nintendo|cinema|mcl|broadway\s*circuit|emperor\s*cinema|英皇戲院|電影|睇戲|klook|kkday|trip\.com|agoda|booking\.com|expedia|cathay|國泰|hk\s*express|快運|disneyland|ocean\s*park|海洋公園/i,
  },
  {
    slug: 'housing',
    pattern:
      /clp|中電|hk\s*electric|港燈|towngas|煤氣|wsd|水務署|csl|smartone|數碼通|3hk|cmhk|中國移動|hkbn|香港寬頻|netvigator|網上行|pccw|電訊盈科|management\s*fee|管理費|rent|交租/i,
  },
  {
    slug: 'education',
    pattern:
      /eslite|誠品|commercial\s*press|商務印書館|joint\s*publishing|三聯|chung\s*hwa|中華書局|coursera|udemy|duolingo|tuition|學費|書局|文具/i,
  },
];

function matchLocalMerchant(text: string, categories: CategoryRow[]): CategoryRow | null {
  for (const rule of HK_MERCHANT_RULES) {
    if (rule.pattern.test(text)) {
      const found = categories.find((c) => c.slug === rule.slug && c.type === 'expense');
      if (found) return found;
    }
  }
  return null;
}

async function classifyUnknownWithGeminiLite(
  apiKey: string,
  merchantText: string,
  categories: CategoryRow[]
): Promise<{ categorySlug: string; cleanDescription: string } | null> {
  const catList = categories
    .filter((c) => c.type === 'expense')
    .map((c) => `${c.slug} (${c.name_zh}/${c.name_en})`)
    .join(', ');

  const prompt = `Classify this Hong Kong payment merchant/text into one slug from [${catList}] and return short clean description.
Input: "${merchantText}"
Return STRICT JSON ONLY: {"categorySlug":"food","cleanDescription":"..."}`;

  for (const model of ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-lite-latest']) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
          }),
        }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (raw) {
          const parsed = JSON.parse(raw.replace(/^```json\s*|\s*```$/g, '').trim()) as {
            categorySlug?: string;
            cleanDescription?: string;
          };
          if (parsed.categorySlug) {
            return {
              categorySlug: parsed.categorySlug,
              cleanDescription: (parsed.cleanDescription || merchantText).slice(0, 60),
            };
          }
        }
      }
    } catch {
      // try next model
    }
  }
  return null;
}

async function classifyUnknownWithOpenAiCompat(
  apiKey: string,
  baseUrl: string,
  modelName: string,
  merchantText: string,
  categories: CategoryRow[]
): Promise<{ categorySlug: string; cleanDescription: string } | null> {
  const catList = categories
    .filter((c) => c.type === 'expense')
    .map((c) => `${c.slug} (${c.name_zh}/${c.name_en})`)
    .join(', ');
  const prompt = `Classify this Hong Kong payment merchant/text into one slug from [${catList}] and return short clean description.
Input: "${merchantText}"
Return STRICT JSON ONLY: {"categorySlug":"food","cleanDescription":"..."}`;
  try {
    const cleanBase = baseUrl.replace(/\/+$/, '');
    const res = await fetch(`${cleanBase}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://xiaobai-ledger-peach.vercel.app',
        'X-Title': 'XiaoBai HK Ledger',
      },
      body: JSON.stringify({
        model: modelName,
        temperature: 0.1,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = data.choices?.[0]?.message?.content || '';
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start >= 0 && end > start) {
      const parsed = JSON.parse(raw.slice(start, end + 1)) as {
        categorySlug?: string;
        cleanDescription?: string;
      };
      if (parsed.categorySlug) {
        return {
          categorySlug: parsed.categorySlug,
          cleanDescription: (parsed.cleanDescription || merchantText).slice(0, 60),
        };
      }
    }
  } catch {
    return null;
  }
  return null;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!supabaseUrl || !serviceRoleKey) {
    sendJson(res, 503, { error: 'Cloud backend not configured.' });
    return;
  }

  let body: IngestPayload;
  try {
    body = await readBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON body.' });
    return;
  }

  const rawToken = extractToken(req, body);
  if (!rawToken) {
    sendJson(res, 401, { error: 'Missing webhook token.' });
    return;
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: webhook } = await supabaseAdmin
    .from('user_webhooks')
    .select('user_id, is_enabled, total_triggers, zero_ai_triggers')
    .eq('token_hash', sha256Hex(rawToken))
    .maybeSingle();

  if (!webhook || !webhook.is_enabled) {
    sendJson(res, 401, { error: 'Invalid or disabled webhook token.' });
    return;
  }

  const userId = webhook.user_id;
  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('is_approved, is_admin, plan_tier, daily_ai_limit, plan_expires_at')
    .eq('id', userId)
    .maybeSingle();

  if (!profile?.is_approved) {
    sendJson(res, 403, { error: 'Account suspended.' });
    return;
  }

  const combinedText = [body.merchant, body.rawText, body.notificationText, body.app]
    .filter(Boolean)
    .join(' ')
    .trim();

  const amount = parseAmountFromAnything(body.amount, combinedText);
  if (!amount || amount <= 0) {
    sendJson(res, 400, { error: 'Could not extract a positive payment amount.' });
    return;
  }

  const hkTodayIso = getHkTodayIso();
  const txDate =
    typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date.trim())
      ? body.date.trim()
      : hkTodayIso;

  let description = (body.merchant || '').trim();
  if (!description) {
    description = combinedText
      .replace(/(?:hk\$|hkd|\$)\s*\d+(?:,\d{3})*(?:\.\d{1,2})?/gi, '')
      .replace(/\d+(?:,\d{3})*(?:\.\d{1,2})?\s*(?:蚊|元|港幣|hkd)/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60) || '手機自動記賬';
  }

  const paymentMethod = inferPaymentMethod(body.card, body.app, combinedText);

  // 3-Minute Duplicate Guard (avoids duplicate Android notifications or double triggers)
  const threeMinsAgoIso = new Date(Date.now() - 180_000).toISOString();
  const { data: dupRows } = await supabaseAdmin
    .from('transactions')
    .select('id, description')
    .eq('user_id', userId)
    .eq('tx_date', txDate)
    .eq('amount', amount)
    .gte('created_at', threeMinsAgoIso)
    .limit(5);

  const normDesc = description.toLowerCase().trim();
  if ((dupRows || []).some((r) => String(r.description || '').toLowerCase().trim() === normDesc)) {
    sendJson(res, 200, { ok: true, duplicateSkipped: true });
    return;
  }

  const { data: catRows } = await supabaseAdmin
    .from('categories')
    .select('id, slug, type, name_zh, name_en, icon_key, color_hex')
    .eq('user_id', userId)
    .eq('is_archived', false);

  const categories = (catRows || []) as CategoryRow[];
  const fallbackCat =
    categories.find((c) => c.slug === 'other_expense') ||
    categories.find((c) => c.type === 'expense') ||
    categories[0];

  // ==========================================================================
  // 3-Tier "Zero-AI-First" Categorization Waterfall
  // ==========================================================================
  let matchedCategory: CategoryRow | null = null;
  let usedAi = false;
  let keySource: 'platform' | 'user_byok' = 'platform';

  // Tier 1: User's Personal Merchant Memory (0 AI tokens!)
  if (normDesc.length >= 2) {
    const { data: historyRows } = await supabaseAdmin
      .from('transactions')
      .select('description, category_slug_snapshot')
      .eq('user_id', userId)
      .eq('type', 'expense')
      .order('created_at', { ascending: false })
      .limit(200);

    for (const h of historyRows || []) {
      const hDesc = String(h.description || '').toLowerCase().trim();
      if (hDesc.length >= 2 && (hDesc === normDesc || hDesc.includes(normDesc) || normDesc.includes(hDesc))) {
        const found = categories.find((c) => c.slug === h.category_slug_snapshot);
        if (found) {
          matchedCategory = found;
          break;
        }
      }
    }
  }

  // Tier 2: Built-In HK Merchant & Keyword Dictionary (0 AI tokens!)
  if (!matchedCategory) {
    matchedCategory = matchLocalMerchant(`${description} ${combinedText}`, categories);
  }

  // Tier 3: AI Fallback ONLY for brand-new unknown merchants (supports Gemini & OpenAI-compat BYOK!)
  if (!matchedCategory) {
    const { data: byokRow } = await supabaseAdmin
      .from('user_ai_keys')
      .select('provider, encrypted_key, base_url, model_name, is_enabled')
      .eq('user_id', userId)
      .maybeSingle();

    let aiPick: { categorySlug: string; cleanDescription: string } | null = null;
    let usedProvider = 'gemini';
    let usedModel = 'gemini-3.5-flash-lite';

    if (byokRow?.is_enabled && byokRow.encrypted_key) {
      try {
        const decryptedKey = decryptSecret(byokRow.encrypted_key, serviceRoleKey);
        keySource = 'user_byok';
        if (byokRow.provider === 'openai_compat') {
          usedProvider = 'openai_compat';
          usedModel = byokRow.model_name || 'openrouter/free';
          aiPick = await classifyUnknownWithOpenAiCompat(
            decryptedKey,
            byokRow.base_url || 'https://openrouter.ai/api/v1',
            usedModel,
            `${description} ${combinedText}`,
            categories
          );
        } else {
          aiPick = await classifyUnknownWithGeminiLite(
            decryptedKey,
            `${description} ${combinedText}`,
            categories
          );
        }
      } catch {
        aiPick = null;
      }
    } else {
      const isUnlimited =
        Boolean(profile.is_admin) || profile.plan_tier === 'owner' || profile.plan_tier === 'vip';
      const { count: usedToday } = await supabaseAdmin
        .from('ai_usage_logs')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('usage_date', hkTodayIso)
        .eq('key_source', 'platform');

      const ownerGeminiKey = (process.env.GEMINI_API_KEY || '').trim();
      if (ownerGeminiKey && (isUnlimited || (usedToday ?? 0) < Number(profile.daily_ai_limit ?? 50))) {
        keySource = 'platform';
        aiPick = await classifyUnknownWithGeminiLite(
          ownerGeminiKey,
          `${description} ${combinedText}`,
          categories
        );
      }
    }

    if (aiPick) {
      usedAi = true;
      matchedCategory = categories.find((c) => c.slug === aiPick.categorySlug) || null;
      if (!body.merchant && aiPick.cleanDescription) {
        description = aiPick.cleanDescription;
      }
      await supabaseAdmin.from('ai_usage_logs').insert({
        user_id: userId,
        provider: usedProvider,
        model: usedModel,
        input_type: 'text',
        items_parsed: 1,
        est_tokens: 160,
        usage_date: hkTodayIso,
        key_source: keySource,
      });
    }
  }

  const finalCat = matchedCategory || fallbackCat;

  const { data: insertedTx, error: insertErr } = await supabaseAdmin
    .from('transactions')
    .insert({
      user_id: userId,
      type: 'expense',
      category_id: finalCat?.id ?? null,
      category_slug_snapshot: finalCat?.slug ?? 'other_expense',
      category_name_zh_snapshot: finalCat?.name_zh ?? '其他支出',
      category_name_en_snapshot: finalCat?.name_en ?? 'Other Expense',
      icon_key_snapshot: finalCat?.icon_key ?? 'other',
      color_hex_snapshot: finalCat?.color_hex ?? '#64748B',
      amount,
      description,
      payment_method: paymentMethod,
      tx_date: txDate,
      input_mode: 'webhook',
      raw_input: combinedText.slice(0, 240),
    })
    .select('id')
    .single();

  if (insertErr) {
    sendJson(res, 500, { error: insertErr.message });
    return;
  }

  await supabaseAdmin
    .from('user_webhooks')
    .update({
      total_triggers: Number(webhook.total_triggers ?? 0) + 1,
      zero_ai_triggers: Number(webhook.zero_ai_triggers ?? 0) + (usedAi ? 0 : 1),
      last_triggered_at: new Date().toISOString(),
    })
    .eq('user_id', userId);

  if (insertedTx?.id) {
    await supabaseAdmin.from('chat_messages').insert({
      user_id: userId,
      role: 'assistant',
      content: `⚡ 手機自動記賬：${description} HK$${amount}（${finalCat?.name_zh ?? '其他支出'}${usedAi ? '' : ' · 0 AI配額'}）`,
      input_mode: 'chat',
      provider: usedAi ? 'gemini' : 'local',
      transaction_ids: [insertedTx.id],
    });
  }

  sendJson(res, 200, {
    ok: true,
    usedAi,
    keySource: usedAi ? keySource : 'zero_ai_local',
    item: {
      id: insertedTx?.id,
      amount,
      description,
      categorySlug: finalCat?.slug ?? 'other_expense',
      paymentMethod,
      txDate,
    },
  });
}
