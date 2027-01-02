export type SkinId = 'cct' | 'neon' | 'mtr';
export type Lang = 'zh' | 'en';
export type TransactionType = 'expense' | 'income';
export type InputMode = 'chat' | 'voice' | 'manual' | 'webhook' | 'screenshot';
export type LanguageHint = 'auto' | 'yue' | 'cmn' | 'en';
export type AiProvider = 'groq' | 'gemini' | 'byok_openai' | 'local';
export type PlanTier = 'owner' | 'vip' | 'pro' | 'free_trial';

export type PaymentMethodId =
  | 'octopus'
  | 'payme'
  | 'fps'
  | 'alipay_hk'
  | 'wechat_pay_hk'
  | 'credit_card'
  | 'cash'
  | 'bank_transfer';

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  preferredLang: Lang;
  skin: SkinId;
  mascotMuted: boolean;
  monthlyBudget: number;
  isApproved: boolean;
  isAdmin: boolean;
  planTier: PlanTier;
  dailyAiLimit: number;
  dailyScreenshotLimit: number;
  planExpiresAt?: string | null;
}

export interface Category {
  id: string;
  slug: string;
  type: TransactionType;
  nameZh: string;
  nameEn: string;
  iconKey: string;
  colorHex: string;
  sortOrder: number;
  isArchived: boolean;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  categoryId: string | null;
  categorySlug: string;
  categoryNameZh: string;
  categoryNameEn: string;
  iconKey: string;
  colorHex: string;
  amount: number;
  description: string;
  paymentMethod: PaymentMethodId;
  txDate: string; // YYYY-MM-DD
  inputMode: InputMode;
  rawInput?: string;
  notes?: string;
  createdAt: string;
  pendingSync?: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  inputMode: InputMode;
  provider?: AiProvider;
  keySource?: 'platform' | 'user_byok';
  transactionIds: string[];
  createdAt: string;
}

export interface ParsedDraftItem {
  type: TransactionType;
  categorySlug: string;
  amount: number;
  description: string;
  paymentMethod: PaymentMethodId;
  txDate: string;
}

export interface AiParseResponse {
  provider: AiProvider;
  keySource?: 'platform' | 'user_byok';
  transcript: string;
  mascotReplyZh: string;
  mascotReplyEn: string;
  items: ParsedDraftItem[];
  quotaNotice?: string;
}

export interface AddOnConfigResponse {
  webhook: {
    enabled: boolean;
    token: string | null;
    tokenPreview: string | null;
    totalTriggers: number;
    zeroAiTriggers: number;
    lastTriggeredAt: string | null;
  };
  byok: {
    enabled: boolean;
    provider: 'gemini' | 'openai_compat' | null;
    keyPreview: string | null;
    baseUrl: string | null;
    modelName: string | null;
    lastTestedAt: string | null;
  };
  quotas: {
    aiUsedToday: number;
    dailyAiLimit: number;
    screenshotsUsedToday: number;
    dailyScreenshotLimit: number;
    isUnlimited: boolean;
  };
  recentAutoLogs: Array<{
    id: string;
    description: string;
    amount: number;
    categoryNameZh: string;
    categoryNameEn: string;
    paymentMethod: PaymentMethodId;
    txDate: string;
    createdAt: string;
  }>;
}

export interface PlatformSettings {
  inviteCodeRequired: boolean;
  inviteCode: string;
  defaultPlanTier: PlanTier;
  defaultDailyAiLimit: number;
  defaultDailyScreenshotLimit: number;
  platformDailyAiCap: number;
}

export interface AdminUserRecord {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
  lastSignInAt: string | null;
  isApproved: boolean;
  isAdmin: boolean;
  planTier: PlanTier;
  dailyAiLimit: number;
  dailyScreenshotLimit: number;
  planExpiresAt: string | null;
  adminNotes: string;
  txCount: number;
  aiUsedToday: number;
  aiUsedMonth: number;
  screenshotsUsedToday: number;
  hasByok: boolean;
  webhookEnabled: boolean;
}

export interface AdminDashboardResponse {
  summary: {
    totalUsers: number;
    approvedUsers: number;
    activeUsers7d: number;
    activeUsers30d: number;
    byokUsersCount: number;
    aiCallsToday: number;
    aiOwnerCallsToday: number;
    aiByokCallsToday: number;
    aiVoiceCallsToday: number;
    aiTextCallsToday: number;
    screenshotsToday: number;
    aiCallsThisMonth: number;
    aiCallsAllTime: number;
    platformDailyAiCap: number;
    webhookTotalTriggers: number;
    webhookZeroAiTriggers: number;
    totalTransactionsStored: number;
    estimatedDbCapacityLimit: number;
    hkTodayIso: string;
  };
  settings: PlatformSettings;
  users: AdminUserRecord[];
}
