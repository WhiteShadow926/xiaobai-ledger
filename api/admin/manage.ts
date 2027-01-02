import type { IncomingMessage, ServerResponse } from 'node:http';
import { createClient } from '@supabase/supabase-js';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status?: (code: number) => VercelResponse;
  json?: (body: unknown) => void;
}

type PlanTier = 'owner' | 'vip' | 'pro' | 'free_trial';

interface AdminPostBody {
  action?: 'update_settings' | 'update_user' | 'reset_password' | 'create_user';
  inviteCodeRequired?: boolean;
  inviteCode?: string;
  defaultPlanTier?: PlanTier;
  defaultDailyAiLimit?: number;
  defaultDailyScreenshotLimit?: number;
  platformDailyAiCap?: number;
  userId?: string;
  planTier?: PlanTier;
  dailyAiLimit?: number;
  dailyScreenshotLimit?: number;
  isApproved?: boolean;
  planExpiresAt?: string | null;
  adminNotes?: string;
  displayName?: string;
  newPassword?: string;
  email?: string;
  password?: string;
}

const VALID_TIERS = new Set<PlanTier>(['owner', 'vip', 'pro', 'free_trial']);

function sendJson(res: VercelResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readBody(req: VercelRequest): Promise<AdminPostBody> {
  if (req.body && typeof req.body === 'object') return req.body as AdminPostBody;
  if (typeof req.body === 'string' && req.body.trim()) return JSON.parse(req.body) as AdminPostBody;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? (JSON.parse(raw) as AdminPostBody) : {};
}

function getHkTodayIso(): string {
  const now = new Date();
  return new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function isConfiguredAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const list = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.trim().toLowerCase());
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
    sendJson(res, 503, { error: 'Cloud admin backend not configured.' });
    return;
  }

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    sendJson(res, 401, { error: 'Authentication required.' });
    return;
  }

  const authClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: callerData, error: callerErr } = await authClient.auth.getUser(token);
  if (callerErr || !callerData.user) {
    sendJson(res, 401, { error: 'Invalid or expired session.' });
    return;
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const callerId = callerData.user.id;
  const callerEmail = callerData.user.email || '';

  const { data: callerProfile } = await supabaseAdmin
    .from('profiles')
    .select('is_admin')
    .eq('id', callerId)
    .maybeSingle();

  const isAdmin = Boolean(callerProfile?.is_admin) || isConfiguredAdminEmail(callerEmail);
  if (!isAdmin) {
    sendJson(res, 403, { error: 'Admin access required.' });
    return;
  }

  if (!callerProfile?.is_admin && isConfiguredAdminEmail(callerEmail)) {
    await supabaseAdmin
      .from('profiles')
      .update({ is_admin: true, plan_tier: 'owner', daily_ai_limit: 999999, daily_screenshot_limit: 999999 })
      .eq('id', callerId);
  }

  if (req.method === 'GET') {
    const todayIso = getHkTodayIso();
    const monthPrefix = todayIso.slice(0, 7);
    const nowMs = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

    const [
      { data: authUsersData, error: listUsersErr },
      { data: profileRows },
      { data: settingsRow },
      { data: txUserRows },
      { data: aiUsageRows },
      { data: byokRows },
      { data: webhookRows },
    ] = await Promise.all([
      supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 500 }),
      supabaseAdmin
        .from('profiles')
        .select('id, display_name, is_approved, is_admin, plan_tier, daily_ai_limit, daily_screenshot_limit, plan_expires_at, admin_notes, updated_at'),
      supabaseAdmin
        .from('platform_settings')
        .select('invite_code_required, invite_code, default_plan_tier, default_daily_ai_limit, default_daily_screenshot_limit, platform_daily_ai_cap')
        .eq('id', 1)
        .maybeSingle(),
      supabaseAdmin.from('transactions').select('user_id').limit(50000),
      supabaseAdmin
        .from('ai_usage_logs')
        .select('user_id, input_type, usage_date, key_source')
        .limit(50000),
      supabaseAdmin.from('user_ai_keys').select('user_id, provider, is_enabled'),
      supabaseAdmin.from('user_webhooks').select('user_id, is_enabled, total_triggers, zero_ai_triggers'),
    ]);

    if (listUsersErr) {
      sendJson(res, 500, { error: listUsersErr.message });
      return;
    }

    const profileMap = new Map((profileRows || []).map((p) => [p.id, p]));
    const byokMap = new Map((byokRows || []).filter((r) => r.is_enabled).map((r) => [r.user_id, r.provider]));
    const webhookMap = new Map((webhookRows || []).map((w) => [w.user_id, w]));

    const txCountByUser = new Map<string, number>();
    for (const row of txUserRows || []) {
      txCountByUser.set(row.user_id, (txCountByUser.get(row.user_id) || 0) + 1);
    }

    let aiCallsToday = 0;
    let aiOwnerCallsToday = 0;
    let aiByokCallsToday = 0;
    let aiVoiceCallsToday = 0;
    let aiTextCallsToday = 0;
    let screenshotsToday = 0;
    let aiCallsThisMonth = 0;
    const aiCallsAllTime = (aiUsageRows || []).length;

    const aiTodayByUser = new Map<string, number>();
    const aiMonthByUser = new Map<string, number>();
    const shotsTodayByUser = new Map<string, number>();

    for (const log of aiUsageRows || []) {
      const uDate = String(log.usage_date || '');
      const isByok = log.key_source === 'user_byok';
      if (uDate === todayIso) {
        aiCallsToday += 1;
        if (isByok) aiByokCallsToday += 1;
        else aiOwnerCallsToday += 1;

        if (log.input_type === 'voice') aiVoiceCallsToday += 1;
        else if (log.input_type === 'screenshot') {
          screenshotsToday += 1;
          shotsTodayByUser.set(log.user_id, (shotsTodayByUser.get(log.user_id) || 0) + 1);
        } else {
          aiTextCallsToday += 1;
        }
        aiTodayByUser.set(log.user_id, (aiTodayByUser.get(log.user_id) || 0) + 1);
      }
      if (uDate.startsWith(monthPrefix)) {
        aiCallsThisMonth += 1;
        aiMonthByUser.set(log.user_id, (aiMonthByUser.get(log.user_id) || 0) + 1);
      }
    }

    let webhookTotalTriggers = 0;
    let webhookZeroAiTriggers = 0;
    for (const w of webhookRows || []) {
      webhookTotalTriggers += Number(w.total_triggers ?? 0);
      webhookZeroAiTriggers += Number(w.zero_ai_triggers ?? 0);
    }

    const authUsers = authUsersData?.users || [];
    let approvedUsers = 0;
    let activeUsers7d = 0;
    let activeUsers30d = 0;

    const users = authUsers
      .map((u) => {
        const prof = profileMap.get(u.id);
        const approved = Boolean(prof?.is_approved ?? false);
        if (approved) approvedUsers += 1;

        const lastActiveIso = u.last_sign_in_at || prof?.updated_at || u.created_at;
        const lastActiveMs = lastActiveIso ? new Date(lastActiveIso).getTime() : 0;
        if (nowMs - lastActiveMs <= sevenDaysMs) activeUsers7d += 1;
        if (nowMs - lastActiveMs <= thirtyDaysMs) activeUsers30d += 1;

        const wh = webhookMap.get(u.id);

        return {
          id: u.id,
          email: u.email || '',
          displayName: prof?.display_name || (u.user_metadata?.display_name as string) || u.email?.split('@')[0] || 'User',
          createdAt: u.created_at,
          lastSignInAt: u.last_sign_in_at || null,
          isApproved: approved,
          isAdmin: Boolean(prof?.is_admin),
          planTier: (prof?.plan_tier || 'free_trial') as PlanTier,
          dailyAiLimit: Number(prof?.daily_ai_limit ?? 50),
          dailyScreenshotLimit: Number(prof?.daily_screenshot_limit ?? 5),
          planExpiresAt: prof?.plan_expires_at || null,
          adminNotes: prof?.admin_notes || '',
          txCount: txCountByUser.get(u.id) || 0,
          aiUsedToday: aiTodayByUser.get(u.id) || 0,
          aiUsedMonth: aiMonthByUser.get(u.id) || 0,
          screenshotsUsedToday: shotsTodayByUser.get(u.id) || 0,
          hasByok: byokMap.has(u.id),
          webhookEnabled: Boolean(wh?.is_enabled),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const platformDailyAiCap = Number(settingsRow?.platform_daily_ai_cap ?? 1200);

    sendJson(res, 200, {
      summary: {
        totalUsers: users.length,
        approvedUsers,
        activeUsers7d,
        activeUsers30d,
        byokUsersCount: byokMap.size,
        aiCallsToday,
        aiOwnerCallsToday,
        aiByokCallsToday,
        aiVoiceCallsToday,
        aiTextCallsToday,
        screenshotsToday,
        aiCallsThisMonth,
        aiCallsAllTime,
        platformDailyAiCap,
        webhookTotalTriggers,
        webhookZeroAiTriggers,
        totalTransactionsStored: (txUserRows || []).length,
        estimatedDbCapacityLimit: 600000,
        hkTodayIso: todayIso,
      },
      settings: {
        inviteCodeRequired: Boolean(settingsRow?.invite_code_required ?? true),
        inviteCode: settingsRow?.invite_code || process.env.INVITE_CODE || 'White',
        defaultPlanTier: (settingsRow?.default_plan_tier || 'free_trial') as PlanTier,
        defaultDailyAiLimit: Number(settingsRow?.default_daily_ai_limit ?? 50),
        defaultDailyScreenshotLimit: Number(settingsRow?.default_daily_screenshot_limit ?? 5),
        platformDailyAiCap,
      },
      users,
    });
    return;
  }

  let body: AdminPostBody;
  try {
    body = await readBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON payload.' });
    return;
  }

  if (body.action === 'update_settings') {
    const tier: PlanTier =
      body.defaultPlanTier && VALID_TIERS.has(body.defaultPlanTier)
        ? body.defaultPlanTier
        : 'free_trial';
    const defaultLimit = Math.max(0, Math.min(999999, Math.round(Number(body.defaultDailyAiLimit ?? 50))));
    const defaultShotLimit = Math.max(0, Math.min(999999, Math.round(Number(body.defaultDailyScreenshotLimit ?? 5))));
    const platformCap = Math.max(10, Math.min(100000, Math.round(Number(body.platformDailyAiCap ?? 1200))));
    const inviteCode = (body.inviteCode || '').trim() || 'White';

    const { error } = await supabaseAdmin.from('platform_settings').upsert(
      {
        id: 1,
        invite_code_required: Boolean(body.inviteCodeRequired),
        invite_code: inviteCode,
        default_plan_tier: tier,
        default_daily_ai_limit: defaultLimit,
        default_daily_screenshot_limit: defaultShotLimit,
        platform_daily_ai_cap: platformCap,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );

    if (error) {
      sendJson(res, 500, { error: error.message });
      return;
    }
    sendJson(res, 200, { ok: true });
    return;
  }

  if (body.action === 'update_user') {
    const targetId = (body.userId || '').trim();
    if (!targetId) {
      sendJson(res, 400, { error: 'Missing userId.' });
      return;
    }

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body.planTier && VALID_TIERS.has(body.planTier)) patch.plan_tier = body.planTier;
    if (body.dailyAiLimit !== undefined) {
      patch.daily_ai_limit = Math.max(0, Math.min(999999, Math.round(Number(body.dailyAiLimit))));
    }
    if (body.dailyScreenshotLimit !== undefined) {
      patch.daily_screenshot_limit = Math.max(0, Math.min(999999, Math.round(Number(body.dailyScreenshotLimit))));
    }
    if (body.isApproved !== undefined) {
      if (targetId === callerId && !body.isApproved) {
        sendJson(res, 400, { error: '不能停用自己的管理員賬戶 / Cannot suspend your own admin account.' });
        return;
      }
      patch.is_approved = Boolean(body.isApproved);
    }
    if (body.planExpiresAt !== undefined) {
      patch.plan_expires_at = body.planExpiresAt ? new Date(body.planExpiresAt).toISOString() : null;
    }
    if (body.adminNotes !== undefined) {
      patch.admin_notes = String(body.adminNotes).slice(0, 300);
    }
    if (body.displayName !== undefined && body.displayName.trim()) {
      patch.display_name = body.displayName.trim().slice(0, 60);
    }

    const { error } = await supabaseAdmin.from('profiles').update(patch).eq('id', targetId);
    if (error) {
      sendJson(res, 500, { error: error.message });
      return;
    }
    sendJson(res, 200, { ok: true });
    return;
  }

  if (body.action === 'reset_password') {
    const targetId = (body.userId || '').trim();
    const newPassword = body.newPassword || '';
    if (!targetId || newPassword.length < 6) {
      sendJson(res, 400, { error: '新密碼最少需要 6 個字元 / Password must be at least 6 characters.' });
      return;
    }
    const { error } = await supabaseAdmin.auth.admin.updateUserById(targetId, {
      password: newPassword,
    });
    if (error) {
      sendJson(res, 500, { error: error.message });
      return;
    }
    sendJson(res, 200, { ok: true });
    return;
  }

  if (body.action === 'create_user') {
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';
    const displayName = (body.displayName || '').trim() || email.split('@')[0] || '小白用戶';
    const planTier: PlanTier =
      body.planTier && VALID_TIERS.has(body.planTier) ? body.planTier : 'free_trial';
    const dailyAiLimit = Math.max(0, Math.min(999999, Math.round(Number(body.dailyAiLimit ?? 50))));
    const dailyScreenshotLimit = Math.max(0, Math.min(999999, Math.round(Number(body.dailyScreenshotLimit ?? 5))));

    if (!email || !email.includes('@') || password.length < 6) {
      sendJson(res, 400, { error: '請填寫有效電郵及最少 6 位密碼 / Provide valid email and 6+ char password.' });
      return;
    }

    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: displayName },
    });

    if (createErr || !created.user) {
      sendJson(res, 400, { error: createErr?.message || 'Unable to create account.' });
      return;
    }

    const { error: profErr } = await supabaseAdmin.from('profiles').upsert(
      {
        id: created.user.id,
        display_name: displayName,
        is_approved: true,
        is_admin: false,
        plan_tier: planTier,
        daily_ai_limit: dailyAiLimit,
        daily_screenshot_limit: dailyScreenshotLimit,
        admin_notes: (body.adminNotes || '').slice(0, 300),
      },
      { onConflict: 'id' }
    );

    if (profErr) {
      sendJson(res, 500, { error: profErr.message });
      return;
    }

    await supabaseAdmin.rpc('seed_default_categories_for_user', { p_user_id: created.user.id });
    sendJson(res, 200, { ok: true, userId: created.user.id });
    return;
  }

  sendJson(res, 400, { error: 'Unsupported admin action.' });
}
