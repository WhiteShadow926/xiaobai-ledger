import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getHkTodayIso, STARTER_CATEGORIES } from '../data/hkPreset';
import type {
  AddOnConfigResponse,
  AdminDashboardResponse,
  AiParseResponse,
  Category,
  ChatMessage,
  InputMode,
  LanguageHint,
  ParsedDraftItem,
  PaymentMethodId,
  PlanTier,
  SkinId,
  Transaction,
  UserProfile,
} from '../types/ledger';
import { parseExpensesLocally } from './localExpenseParser';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

let cachedClient: SupabaseClient | null = null;

export function isCloudConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  if (!cachedClient) {
    cachedClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return cachedClient;
}

const SANDBOX_STORAGE_KEY = 'xiaobai_sandbox_state_v1';

interface SandboxState {
  profile: UserProfile;
  categories: Category[];
  transactions: Transaction[];
  chatMessages: ChatMessage[];
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function buildStarterCategories(): Category[] {
  return STARTER_CATEGORIES.map((c) => ({
    ...c,
    id: `cat-${c.slug}`,
  }));
}

function shiftDate(iso: string, delta: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

export function loadSandboxState(): SandboxState {
  try {
    const raw = window.localStorage.getItem(SANDBOX_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SandboxState;
      if (parsed?.profile && Array.isArray(parsed.categories)) {
        return {
          ...parsed,
          profile: {
            ...parsed.profile,
            isAdmin: Boolean(parsed.profile.isAdmin),
            planTier: parsed.profile.planTier || 'free_trial',
            dailyAiLimit: parsed.profile.dailyAiLimit ?? 50,
            dailyScreenshotLimit: parsed.profile.dailyScreenshotLimit ?? 5,
          },
        };
      }
    }
  } catch {
    // Ignore corrupt localStorage
  }

  const today = getHkTodayIso();
  const yesterday = shiftDate(today, -1);
  const categories = buildStarterCategories();

  const tx1: Transaction = {
    id: makeUuid(),
    type: 'expense',
    categoryId: 'cat-food',
    categorySlug: 'food',
    categoryNameZh: '餐飲美食',
    categoryNameEn: 'Food & Dining',
    iconKey: 'food',
    colorHex: '#EF4444',
    amount: 48,
    description: '沙嗲牛肉麵 + 凍奶茶',
    paymentMethod: 'octopus',
    txDate: today,
    inputMode: 'chat',
    rawInput: '朝早茶記食沙嗲牛肉麵加凍奶茶48蚊，搭港鐵12.5用八達通',
    createdAt: new Date().toISOString(),
  };

  const tx2: Transaction = {
    id: makeUuid(),
    type: 'expense',
    categoryId: 'cat-transport',
    categorySlug: 'transport',
    categoryNameZh: '交通出行',
    categoryNameEn: 'Transport',
    iconKey: 'transport',
    colorHex: '#0EA5E9',
    amount: 12.5,
    description: '搭港鐵返工',
    paymentMethod: 'octopus',
    txDate: today,
    inputMode: 'chat',
    rawInput: '朝早茶記食沙嗲牛肉麵加凍奶茶48蚊，搭港鐵12.5用八達通',
    createdAt: new Date().toISOString(),
  };

  const tx3: Transaction = {
    id: makeUuid(),
    type: 'expense',
    categoryId: 'cat-food',
    categorySlug: 'food',
    categoryNameZh: '餐飲美食',
    categoryNameEn: 'Food & Dining',
    iconKey: 'food',
    colorHex: '#EF4444',
    amount: 320,
    description: '旺角打邊爐',
    paymentMethod: 'payme',
    txDate: yesterday,
    inputMode: 'voice',
    rawInput: '尋晚旺角打邊爐320用PayMe',
    createdAt: new Date(Date.now() - 86400_000).toISOString(),
  };

  const tx4: Transaction = {
    id: makeUuid(),
    type: 'income',
    categoryId: 'cat-salary',
    categorySlug: 'salary',
    categoryNameZh: '糧單薪金',
    categoryNameEn: 'Salary',
    iconKey: 'salary',
    colorHex: '#10B981',
    amount: 28000,
    description: '月薪出糧',
    paymentMethod: 'bank_transfer',
    txDate: shiftDate(today, -2),
    inputMode: 'manual',
    createdAt: new Date(Date.now() - 172800_000).toISOString(),
  };

  const initial: SandboxState = {
    profile: {
      id: 'local-sandbox-user',
      email: 'preview@xiaobai.hk',
      displayName: '小白試玩用戶',
      preferredLang: 'zh',
      skin: 'cct',
      mascotMuted: false,
      monthlyBudget: 8000,
      isApproved: true,
      isAdmin: false,
      planTier: 'free_trial',
      dailyAiLimit: 50,
      dailyScreenshotLimit: 5,
    },
    categories,
    transactions: [tx1, tx2, tx3, tx4],
    chatMessages: [
      {
        id: makeUuid(),
        role: 'user',
        content: '朝早茶記食沙嗲牛肉麵加凍奶茶48蚊，搭港鐵12.5用八達通',
        inputMode: 'chat',
        transactionIds: [],
        createdAt: new Date(Date.now() - 120_000).toISOString(),
      },
      {
        id: makeUuid(),
        role: 'assistant',
        content: '一箭雙鵰！幫你拆分咗餐飲 HK$48 同交通 HK$12.5，點下面張單可以隨時改分類～',
        inputMode: 'chat',
        provider: 'local',
        transactionIds: [tx1.id, tx2.id],
        createdAt: new Date(Date.now() - 115_000).toISOString(),
      },
    ],
  };

  saveSandboxState(initial);
  return initial;
}

export function saveSandboxState(state: SandboxState): void {
  try {
    window.localStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function getQueueKey(userId: string): string {
  return `xiaobai_unsent_queue_${userId}`;
}

export function loadOfflineQueue(userId: string): Transaction[] {
  try {
    const raw = window.localStorage.getItem(getQueueKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Transaction[]) : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(userId: string, items: Transaction[]): void {
  try {
    window.localStorage.setItem(getQueueKey(userId), JSON.stringify(items));
  } catch {
    // Ignore storage errors
  }
}

export async function signUpWithInviteCode(params: {
  email: string;
  password: string;
  displayName: string;
  inviteCode: string;
}): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch('/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || `HTTP ${res.status}` };
  }
  return { ok: true };
}

export async function loadCloudUserData(userId: string, email: string): Promise<{
  profile: UserProfile;
  categories: Category[];
  transactions: Transaction[];
  chatMessages: ChatMessage[];
}> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client not initialized');

  let { data: prof } = await client.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (!prof) {
    const fallbackName = email.split('@')[0] || '小白用戶';
    await client.from('profiles').insert({ id: userId, display_name: fallbackName });
    const reloaded = await client.from('profiles').select('*').eq('id', userId).maybeSingle();
    prof = reloaded.data;
  }

  let { data: catRows } = await client
    .from('categories')
    .select('*')
    .eq('user_id', userId)
    .order('sort_order', { ascending: true });

  if (!catRows || catRows.length === 0) {
    await client.rpc('seed_default_categories_for_user', { p_user_id: userId });
    const seeded = await client
      .from('categories')
      .select('*')
      .eq('user_id', userId)
      .order('sort_order', { ascending: true });
    catRows = seeded.data || [];
  }

  const queued = loadOfflineQueue(userId);
  if (queued.length > 0) {
    const stillQueued: Transaction[] = [];
    for (const tx of queued) {
      const { error } = await client.from('transactions').upsert({
        id: tx.id,
        user_id: userId,
        type: tx.type,
        category_id: tx.categoryId,
        category_slug_snapshot: tx.categorySlug,
        category_name_zh_snapshot: tx.categoryNameZh,
        category_name_en_snapshot: tx.categoryNameEn,
        icon_key_snapshot: tx.iconKey,
        color_hex_snapshot: tx.colorHex,
        amount: tx.amount,
        description: tx.description,
        payment_method: tx.paymentMethod,
        tx_date: tx.txDate,
        input_mode: tx.inputMode,
        raw_input: tx.rawInput ?? null,
        notes: tx.notes ?? null,
      });
      if (error) stillQueued.push(tx);
    }
    saveOfflineQueue(userId, stillQueued);
  }

  const allTxRows: Array<Record<string, unknown>> = [];
  const pageSize = 1000;
  for (let page = 0; page < 10; page += 1) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const { data: batch, error: batchErr } = await client
      .from('transactions')
      .select('*')
      .eq('user_id', userId)
      .order('tx_date', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (batchErr || !batch || batch.length === 0) break;
    allTxRows.push(...(batch as Array<Record<string, unknown>>));
    if (batch.length < pageSize) break;
  }

  const { data: chatRows } = await client
    .from('chat_messages')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
    .limit(150);

  const validTier = (['owner', 'vip', 'pro', 'free_trial'].includes(prof?.plan_tier)
    ? prof.plan_tier
    : 'free_trial') as PlanTier;

  const profile: UserProfile = {
    id: userId,
    email,
    displayName: prof?.display_name || email.split('@')[0] || '小白用戶',
    preferredLang: prof?.preferred_lang === 'en' ? 'en' : 'zh',
    skin: (['cct', 'neon', 'mtr'].includes(prof?.skin) ? prof.skin : 'cct') as SkinId,
    mascotMuted: Boolean(prof?.mascot_muted),
    monthlyBudget: Number(prof?.monthly_budget ?? 8000),
    isApproved: Boolean(prof?.is_approved),
    isAdmin: Boolean(prof?.is_admin),
    planTier: validTier,
    dailyAiLimit: Number(prof?.daily_ai_limit ?? 50),
    dailyScreenshotLimit: Number(prof?.daily_screenshot_limit ?? 5),
    planExpiresAt: prof?.plan_expires_at ?? null,
  };

  const categories: Category[] = (catRows || []).map((r) => ({
    id: r.id,
    slug: r.slug,
    type: r.type,
    nameZh: r.name_zh,
    nameEn: r.name_en,
    iconKey: r.icon_key,
    colorHex: r.color_hex,
    sortOrder: r.sort_order ?? 0,
    isArchived: Boolean(r.is_archived),
  }));

  const transactions: Transaction[] = allTxRows.map((r) => ({
    id: String(r.id),
    type: r.type === 'income' ? 'income' : 'expense',
    categoryId: (r.category_id as string | null) ?? null,
    categorySlug: String(r.category_slug_snapshot || 'other_expense'),
    categoryNameZh: String(r.category_name_zh_snapshot || '其他支出'),
    categoryNameEn: String(r.category_name_en_snapshot || 'Other Expense'),
    iconKey: String(r.icon_key_snapshot || 'other'),
    colorHex: String(r.color_hex_snapshot || '#64748B'),
    amount: Number(r.amount),
    description: String(r.description || ''),
    paymentMethod: String(r.payment_method || 'octopus') as PaymentMethodId,
    txDate: String(r.tx_date),
    inputMode: String(r.input_mode || 'chat') as InputMode,
    rawInput: r.raw_input ? String(r.raw_input) : undefined,
    notes: r.notes ? String(r.notes) : undefined,
    createdAt: String(r.created_at),
  }));

  const chatMessages: ChatMessage[] = (chatRows || []).map((r) => ({
    id: r.id,
    role: r.role,
    content: r.content,
    inputMode: (r.input_mode || 'chat') as InputMode,
    provider: r.provider ?? undefined,
    transactionIds: Array.isArray(r.transaction_ids) ? r.transaction_ids : [],
    createdAt: r.created_at,
  }));

  return { profile, categories, transactions, chatMessages };
}

export async function parseInputWithAiOrFallback(params: {
  text?: string;
  audioBase64?: string;
  audioMimeType?: string;
  imageBase64?: string;
  imageMimeType?: string;
  languageHint: LanguageHint;
  categories: Category[];
  mascotMuted: boolean;
  isSandbox: boolean;
}): Promise<AiParseResponse> {
  const todayIso = getHkTodayIso();

  if (!params.isSandbox && isCloudConfigured()) {
    const client = getSupabaseClient();
    const session = client ? (await client.auth.getSession()).data.session : null;
    if (session?.access_token) {
      try {
        const res = await fetch('/api/ai/parse', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({
            text: params.text,
            audioBase64: params.audioBase64,
            audioMimeType: params.audioMimeType,
            imageBase64: params.imageBase64,
            imageMimeType: params.imageMimeType,
            languageHint: params.languageHint,
            todayIso,
            mascotMuted: params.mascotMuted,
            categories: params.categories
              .filter((c) => !c.isArchived)
              .map((c) => ({
                slug: c.slug,
                type: c.type,
                nameZh: c.nameZh,
                nameEn: c.nameEn,
              })),
          }),
        });
        const data = (await res.json().catch(() => ({}))) as AiParseResponse & { error?: string };
        if (res.ok && Array.isArray(data.items)) {
          return data;
        }
        if (params.imageBase64) {
          return {
            provider: 'local',
            transcript: '截圖掃描',
            mascotReplyZh: data.error || '截圖解析暫時未能完成，請稍後再試或改用打字／自備免費 Gemini Key。',
            mascotReplyEn: data.error || 'Screenshot scan unavailable right now. Try text or link your own free Gemini key.',
            items: [],
            quotaNotice: data.error,
          };
        }
        if (res.status === 429 && data.error) {
          const localRes = parseExpensesLocally(params.text || '', params.categories, todayIso, params.mascotMuted);
          return {
            ...localRes,
            quotaNotice: data.error,
          };
        }
      } catch {
        if (params.imageBase64) {
          return {
            provider: 'local',
            transcript: '截圖掃描',
            mascotReplyZh: '網絡連線異常，未能上傳截圖分析，請稍後再試。',
            mascotReplyEn: 'Network error while uploading screenshot.',
            items: [],
          };
        }
      }
    }
  }

  if (params.imageBase64) {
    return {
      provider: 'local',
      transcript: '截圖掃描',
      mascotReplyZh: '截圖 AI 識單需要雲端登入模式。',
      mascotReplyEn: 'Screenshot AI scanning requires a signed-in cloud account.',
      items: [],
    };
  }

  return parseExpensesLocally(params.text || '', params.categories, todayIso, params.mascotMuted);
}

export function materializeTransactionFromDraft(
  draft: ParsedDraftItem,
  categories: Category[],
  inputMode: InputMode,
  rawInput?: string
): Transaction {
  const cat =
    categories.find((c) => c.slug === draft.categorySlug && c.type === draft.type) ||
    categories.find((c) => c.slug === (draft.type === 'income' ? 'other_income' : 'other_expense')) ||
    categories[0];

  return {
    id: makeUuid(),
    type: draft.type,
    categoryId: cat?.id ?? null,
    categorySlug: cat?.slug ?? draft.categorySlug,
    categoryNameZh: cat?.nameZh ?? (draft.type === 'income' ? '其他收入' : '其他支出'),
    categoryNameEn: cat?.nameEn ?? (draft.type === 'income' ? 'Other Income' : 'Other Expense'),
    iconKey: cat?.iconKey ?? 'other',
    colorHex: cat?.colorHex ?? '#64748B',
    amount: Math.round(draft.amount * 100) / 100,
    description: draft.description,
    paymentMethod: draft.paymentMethod,
    txDate: draft.txDate,
    inputMode,
    rawInput,
    createdAt: new Date().toISOString(),
  };
}

async function getAuthHeader(): Promise<string> {
  const client = getSupabaseClient();
  const session = client ? (await client.auth.getSession()).data.session : null;
  if (!session?.access_token) throw new Error('Not signed in');
  return `Bearer ${session.access_token}`;
}

export async function fetchAdminDashboard(): Promise<AdminDashboardResponse> {
  const auth = await getAuthHeader();
  const res = await fetch('/api/admin/manage', {
    method: 'GET',
    headers: { Authorization: auth },
  });
  const data = (await res.json().catch(() => ({}))) as AdminDashboardResponse & { error?: string };
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export async function postAdminAction(
  payload: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  const auth = await getAuthHeader();
  const res = await fetch('/api/admin/manage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: auth },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!res.ok || !data.ok) return { ok: false, error: data.error || `HTTP ${res.status}` };
  return { ok: true };
}

export async function fetchAddOnConfig(): Promise<AddOnConfigResponse> {
  const auth = await getAuthHeader();
  const res = await fetch('/api/addons/config', {
    method: 'GET',
    headers: { Authorization: auth },
  });
  const data = (await res.json().catch(() => ({}))) as AddOnConfigResponse & { error?: string };
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export async function postAddOnAction(
  payload: Record<string, unknown>
): Promise<{ ok: boolean; error?: string; token?: string }> {
  const auth = await getAuthHeader();
  const res = await fetch('/api/addons/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: auth },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; token?: string };
  if (!res.ok || !data.ok) return { ok: false, error: data.error || `HTTP ${res.status}` };
  return { ok: true, token: data.token };
}
