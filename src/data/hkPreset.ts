import type { Category, Lang, PaymentMethodId, SkinId } from '../types/ledger';

export const STARTER_CATEGORIES: Omit<Category, 'id'>[] = [
  // 10 HK Expense Categories
  { slug: 'food', type: 'expense', nameZh: '餐飲美食', nameEn: 'Food & Dining', iconKey: 'food', colorHex: '#EF4444', sortOrder: 10, isArchived: false },
  { slug: 'transport', type: 'expense', nameZh: '交通出行', nameEn: 'Transport', iconKey: 'transport', colorHex: '#0EA5E9', sortOrder: 20, isArchived: false },
  { slug: 'groceries', type: 'expense', nameZh: '超市買餸', nameEn: 'Groceries', iconKey: 'groceries', colorHex: '#10B981', sortOrder: 30, isArchived: false },
  { slug: 'shopping', type: 'expense', nameZh: '購物服飾', nameEn: 'Shopping', iconKey: 'shopping', colorHex: '#EC4899', sortOrder: 40, isArchived: false },
  { slug: 'entertainment', type: 'expense', nameZh: '娛樂消遣', nameEn: 'Entertainment', iconKey: 'entertainment', colorHex: '#8B5CF6', sortOrder: 50, isArchived: false },
  { slug: 'housing', type: 'expense', nameZh: '住屋水電', nameEn: 'Housing & Bills', iconKey: 'housing', colorHex: '#F59E0B', sortOrder: 60, isArchived: false },
  { slug: 'health', type: 'expense', nameZh: '醫療健康', nameEn: 'Health', iconKey: 'health', colorHex: '#14B8A6', sortOrder: 70, isArchived: false },
  { slug: 'education', type: 'expense', nameZh: '教育進修', nameEn: 'Education', iconKey: 'education', colorHex: '#3B82F6', sortOrder: 80, isArchived: false },
  { slug: 'gifts', type: 'expense', nameZh: '人情禮物', nameEn: 'Gifts & Social', iconKey: 'gifts', colorHex: '#F97316', sortOrder: 90, isArchived: false },
  { slug: 'other_expense', type: 'expense', nameZh: '其他支出', nameEn: 'Other Expense', iconKey: 'other', colorHex: '#64748B', sortOrder: 100, isArchived: false },
  // 6 HK Income Categories
  { slug: 'salary', type: 'income', nameZh: '糧單薪金', nameEn: 'Salary', iconKey: 'salary', colorHex: '#10B981', sortOrder: 110, isArchived: false },
  { slug: 'bonus', type: 'income', nameZh: '獎金花紅', nameEn: 'Bonus', iconKey: 'bonus', colorHex: '#F59E0B', sortOrder: 120, isArchived: false },
  { slug: 'side_income', type: 'income', nameZh: '兼職外快', nameEn: 'Side Income', iconKey: 'side_income', colorHex: '#06B6D4', sortOrder: 130, isArchived: false },
  { slug: 'investment', type: 'income', nameZh: '投資回報', nameEn: 'Investment', iconKey: 'investment', colorHex: '#6366F1', sortOrder: 140, isArchived: false },
  { slug: 'rebate', type: 'income', nameZh: '退稅/禮金', nameEn: 'Rebate & Gift', iconKey: 'rebate', colorHex: '#EC4899', sortOrder: 150, isArchived: false },
  { slug: 'other_income', type: 'income', nameZh: '其他收入', nameEn: 'Other Income', iconKey: 'other', colorHex: '#64748B', sortOrder: 160, isArchived: false },
];

export const PAYMENT_METHODS: Array<{
  id: PaymentMethodId;
  nameZh: string;
  nameEn: string;
  badgeColor: string;
}> = [
  { id: 'octopus', nameZh: '八達通', nameEn: 'Octopus', badgeColor: '#F97316' },
  { id: 'payme', nameZh: 'PayMe', nameEn: 'PayMe', badgeColor: '#EF4444' },
  { id: 'fps', nameZh: '轉數快 FPS', nameEn: 'FPS', badgeColor: '#10B981' },
  { id: 'alipay_hk', nameZh: 'AlipayHK', nameEn: 'AlipayHK', badgeColor: '#0EA5E9' },
  { id: 'wechat_pay_hk', nameZh: 'WeChat Pay', nameEn: 'WeChat Pay', badgeColor: '#22C55E' },
  { id: 'credit_card', nameZh: '信用卡', nameEn: 'Credit Card', badgeColor: '#6366F1' },
  { id: 'cash', nameZh: '現金', nameEn: 'Cash', badgeColor: '#CA8A04' },
  { id: 'bank_transfer', nameZh: '銀行轉賬', nameEn: 'Bank Transfer', badgeColor: '#64748B' },
];

export const HK_SKINS: Array<{
  id: SkinId;
  labelZh: string;
  labelEn: string;
  swatch: string;
}> = [
  { id: 'cct', labelZh: '茶記波普', labelEn: 'Cha Chaan Teng', swatch: '#FACC15' },
  { id: 'neon', labelZh: '霓虹夜市', labelEn: 'HK Neon Night', swatch: '#06B6D4' },
  { id: 'mtr', labelZh: '港鐵簡約', labelEn: 'MTR Modern', swatch: '#003057' },
];

export const CATEGORY_COLOR_SWATCHES = [
  '#EF4444',
  '#F97316',
  '#F59E0B',
  '#10B981',
  '#14B8A6',
  '#06B6D4',
  '#0EA5E9',
  '#3B82F6',
  '#6366F1',
  '#8B5CF6',
  '#EC4899',
  '#64748B',
];

export const QUICK_EXAMPLES: Record<Lang, string[]> = {
  zh: [
    '朝早茶記食早餐45蚊，搭港鐵12.5用八達通',
    '尋晚打邊爐320用PayMe，買珍珠奶茶34蚊',
    '惠康買餸168蚊用信用卡',
    '今日出糧28000銀行轉賬',
  ],
  en: [
    'Cha chaan teng breakfast $45, MTR $12.5 by Octopus',
    'Yesterday hotpot $320 via PayMe, bubble tea $34',
    'Wellcome groceries $168 credit card',
    'Monthly salary 28000 bank transfer',
  ],
};

export function getPaymentLabel(id: PaymentMethodId, lang: Lang): string {
  const found = PAYMENT_METHODS.find((m) => m.id === id);
  if (!found) return id;
  return lang === 'zh' ? found.nameZh : found.nameEn;
}

export function getHkTodayIso(): string {
  const now = new Date();
  const hkDate = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  return hkDate.toISOString().slice(0, 10);
}

export function formatHkd(amount: number): string {
  return `HK$${amount.toLocaleString('en-HK', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export const UI_TEXT = {
  zh: {
    appName: '小白記賬',
    appSub: '港式 AI 對話記賬本',
    tabChat: '對話記賬',
    tabLedger: '賬單明細',
    tabAnalytics: '統計與導出',
    muteMascot: '靜音掌櫃',
    unmuteMascot: '開啟掌櫃',
    logout: '登出',
    sandboxBadge: '本地預覽模式（尚未連接雲端密鑰）',
    cloudBadge: '雲端同步已開啟',
    pendingQueue: '筆待同步',
    chatPlaceholder: '講句嘢就記好！例如：朝早茶記食早餐45蚊，搭地鐵12.5用八達通…',
    send: '記低',
    voiceStart: '點擊說話（粵/普/英）',
    voiceStop: '完成並分析',
    voiceCancel: '取消',
    wechatTipBtn: '微信語音貼士',
    mascotWelcome:
      '哈囉！我係小白掌櫃 🐾 你可以直接打字、用微信輸入法語音、或者撳咪高峰講一句話，一次過記多筆都得！',
    edit: '編輯',
    delete: '刪除',
    save: '儲存',
    cancel: '取消',
    expense: '支出',
    income: '收入',
    monthTotalExpense: '本月總支出',
    monthTotalIncome: '本月總收入',
    monthNet: '本月結餘',
    dailyAvg: '日均支出',
    budgetTitle: '每月支出預算',
    exportTitle: '導出專業多工作表 Excel (.xlsx)',
    exportBtn: '下載 Excel 報表',
    addManual: '手動記賬',
    manageCategories: '管理分類',
    noRecords: '暫時未有記賬紀錄，去「對話記賬」試下講一句話啦！',
  },
  en: {
    appName: 'XiaoBai Ledger',
    appSub: 'HK AI Chat & Voice Accounting',
    tabChat: 'Chat Log',
    tabLedger: 'Ledger',
    tabAnalytics: 'Analytics & Excel',
    muteMascot: 'Mute Mascot',
    unmuteMascot: 'Mascot On',
    logout: 'Sign Out',
    sandboxBadge: 'Local Preview Mode (Cloud Keys Pending)',
    cloudBadge: 'Cloud RLS Synced',
    pendingQueue: 'queued',
    chatPlaceholder: 'Type or dictate naturally… e.g. Breakfast $45, MTR $12.5 by Octopus',
    send: 'Log',
    voiceStart: 'Tap to Speak (Cantonese / Mandarin / EN)',
    voiceStop: 'Stop & Parse',
    voiceCancel: 'Cancel',
    wechatTipBtn: 'WeChat Input Tip',
    mascotWelcome:
      'Hi! I am XiaoBai 🐾 Type, dictate via WeChat Keyboard, or tap the AI mic to log multiple expenses in a single sentence!',
    edit: 'Edit',
    delete: 'Delete',
    save: 'Save',
    cancel: 'Cancel',
    expense: 'Expense',
    income: 'Income',
    monthTotalExpense: 'Monthly Expense',
    monthTotalIncome: 'Monthly Income',
    monthNet: 'Net Balance',
    dailyAvg: 'Daily Avg',
    budgetTitle: 'Monthly Spending Budget',
    exportTitle: 'Export Styled 3-Sheet Excel (.xlsx)',
    exportBtn: 'Download Excel Report',
    addManual: 'Manual Entry',
    manageCategories: 'Categories',
    noRecords: 'No transactions yet — try logging one sentence in Chat Log!',
  },
} as const;
