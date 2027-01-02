import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createClient } from '@supabase/supabase-js';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status?: (code: number) => VercelResponse;
  json?: (body: unknown) => void;
}

interface SignupPayload {
  email?: string;
  password?: string;
  displayName?: string;
  inviteCode?: string;
}

function sendJson(res: VercelResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readBody(req: VercelRequest): Promise<SignupPayload> {
  if (req.body && typeof req.body === 'object') {
    return req.body as SignupPayload;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    return JSON.parse(req.body) as SignupPayload;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? (JSON.parse(raw) as SignupPayload) : {};
}

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function isConfiguredAdminEmail(email: string): boolean {
  const list = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.toLowerCase());
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!supabaseUrl || !serviceRoleKey) {
    sendJson(res, 503, {
      error: '雲端資料庫尚未設定 / Cloud database is not configured yet.',
    });
    return;
  }

  let body: SignupPayload;
  try {
    body = await readBody(req);
  } catch {
    sendJson(res, 400, { error: '無效請求格式 / Invalid JSON payload.' });
    return;
  }

  const email = (body.email || '').trim().toLowerCase();
  const password = body.password || '';
  const displayName = (body.displayName || '').trim() || email.split('@')[0] || '小白用戶';
  const inviteCode = (body.inviteCode || '').trim();

  if (!email || !email.includes('@')) {
    sendJson(res, 400, { error: '請輸入有效電郵地址 / Please enter a valid email address.' });
    return;
  }

  if (password.length < 6) {
    sendJson(res, 400, { error: '密碼最少需要 6 個字元 / Password must be at least 6 characters.' });
    return;
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Load dynamic platform settings (managed via Admin Console) with env fallback
  const { data: settings } = await supabaseAdmin
    .from('platform_settings')
    .select('invite_code_required, invite_code, default_plan_tier, default_daily_ai_limit, default_daily_screenshot_limit')
    .eq('id', 1)
    .maybeSingle();

  const inviteRequired = settings ? Boolean(settings.invite_code_required) : Boolean((process.env.INVITE_CODE || '').trim());
  const activeInviteCode = (settings?.invite_code || process.env.INVITE_CODE || '').trim();

  if (inviteRequired && activeInviteCode && !safeCompare(inviteCode.toLowerCase(), activeInviteCode.toLowerCase())) {
    sendJson(res, 403, { error: '邀請碼不正確，請向管理員索取 / Invalid invite code.' });
    return;
  }

  const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: displayName },
  });

  if (createError || !created.user) {
    const msg = createError?.message || 'Unable to create user';
    const isDuplicate = msg.toLowerCase().includes('already') || msg.toLowerCase().includes('registered');
    sendJson(res, isDuplicate ? 409 : 400, {
      error: isDuplicate
        ? '此電郵已被註冊，請直接登入 / This email is already registered. Please sign in.'
        : msg,
    });
    return;
  }

  const userId = created.user.id;
  const adminFlag = isConfiguredAdminEmail(email);
  const planTier = adminFlag ? 'owner' : (settings?.default_plan_tier || 'free_trial');
  const dailyAiLimit = adminFlag ? 999999 : Number(settings?.default_daily_ai_limit ?? 50);
  const dailyScreenshotLimit = adminFlag ? 999999 : Number(settings?.default_daily_screenshot_limit ?? 5);

  const { error: profileError } = await supabaseAdmin.from('profiles').upsert(
    {
      id: userId,
      display_name: displayName,
      is_approved: true,
      is_admin: adminFlag,
      plan_tier: planTier,
      daily_ai_limit: dailyAiLimit,
      daily_screenshot_limit: dailyScreenshotLimit,
    },
    { onConflict: 'id' }
  );

  if (profileError) {
    sendJson(res, 500, { error: `Profile setup failed: ${profileError.message}` });
    return;
  }

  await supabaseAdmin.rpc('seed_default_categories_for_user', { p_user_id: userId });

  sendJson(res, 200, {
    ok: true,
    userId,
    displayName,
  });
}
