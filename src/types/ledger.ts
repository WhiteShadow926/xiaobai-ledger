export type SkinId = 'cct' | 'neon' | 'mtr';
export type Lang = 'zh' | 'en';
export type TransactionType = 'expense' | 'income';
export type InputMode = 'chat' | 'voice' | 'manual';
export type LanguageHint = 'auto' | 'yue' | 'cmn' | 'en';
export type AiProvider = 'groq' | 'gemini' | 'local';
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
  transcript: string;
  mascotReplyZh: string;
  mascotReplyEn: string;
  items: ParsedDraftItem[];
}

export interface PlatformSettings {
  inviteCodeRequired: boolean;
  inviteCode: string;
  defaultPlanTier: PlanTier;
  defaultDailyAiLimit: number;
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
  planExpiresAt: string | null;
  adminNotes: string;
  txCount: number;
  aiUsedToday: number;
  aiUsedMonth: number;
}

export interface AdminDashboardResponse {
  summary: {
    totalUsers: number;
    approvedUsers: number;
    activeUsers7d: number;
    activeUsers30d: number;
    aiCallsToday: number;
    aiVoiceCallsToday: number;
    aiTextCallsToday: number;
    aiCallsThisMonth: number;
    aiCallsAllTime: number;
    platformDailyAiCap: number;
    totalTransactionsStored: number;
    estimatedDbCapacityLimit: number;
    hkTodayIso: string;
  };
  settings: PlatformSettings;
  users: AdminUserRecord[];
}
