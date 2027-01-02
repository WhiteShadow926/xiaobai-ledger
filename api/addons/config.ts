import type { IncomingMessage, ServerResponse } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import {
  decryptSecret,
  encryptSecret,
  generateWebhookToken,
  maskSecret,
  sha256Hex,
} from '../_crypto.js';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status?: (code: number) => VercelResponse;
  json?: (body: unknown) => void;
}

interface AddOnPostBody {
  action?:
    | 'generate_webhook_key'
    | 'toggle_webhook'
    | 'save_byok'
    | 'remove_byok'
    | 'test_webhook';
  enabled?: boolean;
  provider?: 'gemini' | 'openai_compat';
  apiKey?: string;
  baseUrl?: string;
  modelName?: string;
}

function sendJson(res: VercelResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readBody(req: VercelRequest): Promise<AddOnPostBody> {
  if (req.body && typeof req.body === 'object') return req.body as AddOnPostBody;
  if (typeof req.body === 'string' && req.body.trim()) return JSON.parse(req.body) as AddOnPostBody;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? (JSON.parse(raw) as AddOnPostBody) : {};
}

function getHkTodayIso(): string {
  const now = new Date();
  return new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

async function validateGeminiKey(apiKey: string): Promise<{ ok: boolean; error?: string }> {
  const models = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-lite-latest'];
  let lastMsg = 'Invalid Gemini API key';
  for (const m of models) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'Reply OK' }] }],
        }),
      });
      if (res.ok) return { ok: true };
      const errTxt = await res.text();
      lastMsg = `HTTP ${res.status}: ${errTxt.slice(0, 140)}`;
    } catch (err) {
      lastMsg = err instanceof Error ? err.message : String(err);
    }
  }
  return { ok: false, error: lastMsg };
}

async function validateOpenAiCompatKey(
  apiKey: string,
  baseUrl: string,
  modelName: string
): Promise<{ ok: boolean; error?: string }> {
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
        max_tokens: 12,
        messages: [{ role: 'user', content: 'Reply OK' }],
      }),
    });
    if (res.ok) return { ok: true };
    const txt = await res.text();
    return { ok: false, error: `HTTP ${res.status}: ${txt.slice(0, 140)}` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const supabaseAnonKey = (process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    sendJson(res, 503, { error: 'Cloud backend not configured.' });
    return;
  }

  const authHeader = req.headers.authorization || '';
  const jwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!jwt) {
    sendJson(res, 401, { error: 'Authentication required.' });
    return;
  }

  const authClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });

  const { data: userData, error: userErr } = await authClient.auth.getUser(jwt);
  if (userErr || !userData.user) {
    sendJson(res, 401, { error: 'Invalid or expired session.' });
    return;
  }

  const userId = userData.user.id;
  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('is_approved, is_admin, plan_tier, daily_ai_limit, daily_screenshot_limit')
    .eq('id', userId)
    .maybeSingle();

  if (!profile?.is_approved) {
    sendJson(res, 403, { error: 'Account not approved.' });
    return;
  }

  const hkTodayIso = getHkTodayIso();

  if (req.method === 'GET') {
    const [
      { data: webhookRow },
      { data: byokRow },
      { count: aiUsedToday },
      { count: screenshotsUsedToday },
      { data: recentAutoRows },
    ] = await Promise.all([
      supabaseAdmin.from('user_webhooks').select('*').eq('user_id', userId).maybeSingle(),
      supabaseAdmin
        .from('user_ai_keys')
        .select('provider, key_preview, base_url, model_name, is_enabled, last_tested_at')
        .eq('user_id', userId)
        .maybeSingle(),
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
        .from('transactions')
        .select('id, description, amount, category_name_zh_snapshot, category_name_en_snapshot, payment_method, tx_date, created_at')
        .eq('user_id', userId)
        .eq('input_mode', 'webhook')
        .order('created_at', { ascending: false })
        .limit(5),
    ]);

    let decryptedWebhookToken: string | null = null;
    if (webhookRow?.encrypted_token) {
      try {
        decryptedWebhookToken = decryptSecret(webhookRow.encrypted_token, serviceRoleKey);
      } catch {
        decryptedWebhookToken = null;
      }
    }

    const isUnlimited =
      Boolean(profile.is_admin) ||
      profile.plan_tier === 'owner' ||
      profile.plan_tier === 'vip' ||
      Boolean(byokRow?.is_enabled);

    sendJson(res, 200, {
      webhook: {
        enabled: Boolean(webhookRow?.is_enabled),
        token: decryptedWebhookToken,
        tokenPreview: webhookRow?.token_preview ?? null,
        totalTriggers: Number(webhookRow?.total_triggers ?? 0),
        zeroAiTriggers: Number(webhookRow?.zero_ai_triggers ?? 0),
        lastTriggeredAt: webhookRow?.last_triggered_at ?? null,
      },
      byok: {
        enabled: Boolean(byokRow?.is_enabled),
        provider: byokRow?.provider ?? null,
        keyPreview: byokRow?.key_preview ?? null,
        baseUrl: byokRow?.base_url ?? null,
        modelName: byokRow?.model_name ?? null,
        lastTestedAt: byokRow?.last_tested_at ?? null,
      },
      quotas: {
        aiUsedToday: aiUsedToday ?? 0,
        dailyAiLimit: Number(profile.daily_ai_limit ?? 50),
        screenshotsUsedToday: screenshotsUsedToday ?? 0,
        dailyScreenshotLimit: Number(profile.daily_screenshot_limit ?? 5),
        isUnlimited,
      },
      recentAutoLogs: (recentAutoRows || []).map((r) => ({
        id: r.id,
        description: r.description,
        amount: Number(r.amount),
        categoryNameZh: r.category_name_zh_snapshot,
        categoryNameEn: r.category_name_en_snapshot,
        paymentMethod: r.payment_method,
        txDate: r.tx_date,
        createdAt: r.created_at,
      })),
    });
    return;
  }

  let body: AddOnPostBody;
  try {
    body = await readBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON payload.' });
    return;
  }

  if (body.action === 'generate_webhook_key') {
    const rawToken = generateWebhookToken();
    const { error } = await supabaseAdmin.from('user_webhooks').upsert(
      {
        user_id: userId,
        token_hash: sha256Hex(rawToken),
        encrypted_token: encryptSecret(rawToken, serviceRoleKey),
        token_preview: maskSecret(rawToken),
        is_enabled: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
    if (error) {
      sendJson(res, 500, { error: error.message });
      return;
    }
    sendJson(res, 200, { ok: true, token: rawToken, tokenPreview: maskSecret(rawToken) });
    return;
  }

  if (body.action === 'toggle_webhook') {
    const { data: existing } = await supabaseAdmin
      .from('user_webhooks')
      .select('user_id')
      .eq('user_id', userId)
      .maybeSingle();

    if (!existing && body.enabled) {
      const rawToken = generateWebhookToken();
      const { error } = await supabaseAdmin.from('user_webhooks').insert({
        user_id: userId,
        token_hash: sha256Hex(rawToken),
        encrypted_token: encryptSecret(rawToken, serviceRoleKey),
        token_preview: maskSecret(rawToken),
        is_enabled: true,
      });
      if (error) {
        sendJson(res, 500, { error: error.message });
        return;
      }
      sendJson(res, 200, { ok: true, token: rawToken });
      return;
    }

    const { error } = await supabaseAdmin
      .from('user_webhooks')
      .update({ is_enabled: Boolean(body.enabled), updated_at: new Date().toISOString() })
      .eq('user_id', userId);
    if (error) {
      sendJson(res, 500, { error: error.message });
      return;
    }
    sendJson(res, 200, { ok: true });
    return;
  }

  if (body.action === 'test_webhook') {
    const { data: catRow } = await supabaseAdmin
      .from('categories')
      .select('id, slug, name_zh, name_en, icon_key, color_hex')
      .eq('user_id', userId)
      .eq('slug', 'transport')
      .maybeSingle();

    const { data: insertedTx, error: txErr } = await supabaseAdmin
      .from('transactions')
      .insert({
        user_id: userId,
        type: 'expense',
        category_id: catRow?.id ?? null,
        category_slug_snapshot: catRow?.slug ?? 'transport',
        category_name_zh_snapshot: catRow?.name_zh ?? '交通出行',
        category_name_en_snapshot: catRow?.name_en ?? 'Transport',
        icon_key_snapshot: catRow?.icon_key ?? 'transport',
        color_hex_snapshot: catRow?.color_hex ?? '#0EA5E9',
        amount: 12.5,
        description: '港鐵 MTR (自動記賬測試)',
        payment_method: 'octopus',
        tx_date: hkTodayIso,
        input_mode: 'webhook',
        raw_input: 'Test Tap: MTR HK$12.50 Octopus',
      })
      .select('id')
      .single();

    if (txErr) {
      sendJson(res, 500, { error: txErr.message });
      return;
    }

    const { data: wh } = await supabaseAdmin
      .from('user_webhooks')
      .select('total_triggers, zero_ai_triggers')
      .eq('user_id', userId)
      .maybeSingle();

    if (wh) {
      await supabaseAdmin
        .from('user_webhooks')
        .update({
          total_triggers: Number(wh.total_triggers ?? 0) + 1,
          zero_ai_triggers: Number(wh.zero_ai_triggers ?? 0) + 1,
          last_triggered_at: new Date().toISOString(),
        })
        .eq('user_id', userId);
    }

    if (insertedTx?.id) {
      await supabaseAdmin.from('chat_messages').insert({
        user_id: userId,
        role: 'assistant',
        content: '⚡ 手機自動記賬測試成功！已自動記低：港鐵 MTR HK$12.5（0 AI 配額，你可隨時點卡片刪除測試紀錄）',
        input_mode: 'chat',
        provider: 'local',
        transaction_ids: [insertedTx.id],
      });
    }

    sendJson(res, 200, { ok: true, transactionId: insertedTx?.id });
    return;
  }

  if (body.action === 'save_byok') {
    const provider = body.provider === 'openai_compat' ? 'openai_compat' : 'gemini';
    const apiKey = (body.apiKey || '').trim();
    if (apiKey.length < 10) {
      sendJson(res, 400, { error: '請貼上完整的 API Key / Please enter a valid API Key.' });
      return;
    }

    let baseUrl: string | null = null;
    let modelName: string | null = null;

    if (provider === 'gemini') {
      const check = await validateGeminiKey(apiKey);
      if (!check.ok) {
        sendJson(res, 400, {
          error: `Gemini 密鑰測試失敗，請檢查是否複製完整 (${check.error})`,
        });
        return;
      }
    } else {
      baseUrl = (body.baseUrl || 'https://api.deepseek.com/v1').trim();
      modelName = (body.modelName || 'deepseek-chat').trim();
      const check = await validateOpenAiCompatKey(apiKey, baseUrl, modelName);
      if (!check.ok) {
        sendJson(res, 400, {
          error: `自訂 AI 密鑰測試失敗，請檢查網址、模型及密鑰 (${check.error})`,
        });
        return;
      }
    }

    const { error } = await supabaseAdmin.from('user_ai_keys').upsert(
      {
        user_id: userId,
        provider,
        encrypted_key: encryptSecret(apiKey, serviceRoleKey),
        key_preview: maskSecret(apiKey),
        base_url: baseUrl,
        model_name: modelName,
        is_enabled: true,
        last_tested_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );

    if (error) {
      sendJson(res, 500, { error: error.message });
      return;
    }

    sendJson(res, 200, { ok: true, keyPreview: maskSecret(apiKey), provider });
    return;
  }

  if (body.action === 'remove_byok') {
    await supabaseAdmin.from('user_ai_keys').delete().eq('user_id', userId);
    sendJson(res, 200, { ok: true });
    return;
  }

  sendJson(res, 400, { error: 'Unsupported add-on action.' });
}
