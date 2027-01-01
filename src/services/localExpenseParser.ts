import type {
  AiParseResponse,
  Category,
  ParsedDraftItem,
  PaymentMethodId,
  TransactionType,
} from '../types/ledger';

function shiftIsoDate(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function detectClauseDate(clause: string, todayIso: string, inheritedDate: string): string {
  const lower = clause.toLowerCase();
  if (/前日|前天|day before yesterday/.test(lower)) return shiftIsoDate(todayIso, -2);
  if (/尋日|尋晚|琴日|琴晚|昨日|昨晚|昨天|yesterday/.test(lower)) return shiftIsoDate(todayIso, -1);
  if (/今日|今晚|今朝|朝早|今天|today/.test(lower)) return todayIso;

  const explicitIso = clause.match(/(20\d{2})[-/](\d{1,2})[-/](\d{1,2})/);
  if (explicitIso) {
    const [, yr, mo, dy] = explicitIso;
    return `${yr}-${mo.padStart(2, '0')}-${dy.padStart(2, '0')}`;
  }
  const monthDay = clause.match(/(\d{1,2})月(\d{1,2})[日號号]/);
  if (monthDay) {
    const yr = todayIso.slice(0, 4);
    return `${yr}-${monthDay[1].padStart(2, '0')}-${monthDay[2].padStart(2, '0')}`;
  }
  return inheritedDate;
}

const CN_DIGIT: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  兩: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

function parseChineseAmount(clause: string): number | null {
  // Cantonese slang: 半嚿 = 50, 一嚿水 / 兩嚿水 = 100 / 200, 三嚿半 = 350, 一草 = 10
  if (/半嚿/.test(clause)) return 50;
  const gauMatch = clause.match(/([一二兩两三四五六七八九])\s*嚿(半)?/);
  if (gauMatch) {
    const base = (CN_DIGIT[gauMatch[1]] || 0) * 100;
    return base + (gauMatch[2] ? 50 : 0);
  }
  const choMatch = clause.match(/([一二兩两三四五六七八九])\s*草/);
  if (choMatch) {
    return (CN_DIGIT[choMatch[1]] || 0) * 10;
  }

  // Standard Chinese numbers like 三百二 / 二百五十 / 八十五
  const cnMatch = clause.match(
    /([一二兩两三四五六七八九]?[千萬万百十][一二兩两三四五六七八九零〇千百十半]*)\s*(?:蚊|元|塊|块|港紙|港幣)/
  );
  if (cnMatch) {
    const s = cnMatch[1];
    let total = 0;
    let cur = 0;
    for (let i = 0; i < s.length; i += 1) {
      const ch = s[i];
      if (ch in CN_DIGIT) {
        cur = CN_DIGIT[ch];
      } else if (ch === '十') {
        total += (cur || 1) * 10;
        cur = 0;
      } else if (ch === '百') {
        total += (cur || 1) * 100;
        cur = 0;
      } else if (ch === '千') {
        total += (cur || 1) * 1000;
        cur = 0;
      } else if (ch === '萬' || ch === '万') {
        total = (total + (cur || 1)) * 10000;
        cur = 0;
      } else if (ch === '半') {
        total += total >= 100 ? 50 : 5;
      }
    }
    if (cur > 0) {
      if (s.endsWith(String(s[s.length - 1])) && /百[一二兩两三四五六七八九]$/.test(s)) {
        total += cur * 10;
      } else {
        total += cur;
      }
    }
    if (total > 0) return total;
  }
  return null;
}

function extractAmount(clause: string): number | null {
  // Strip explicit dates so we never confuse date numbers with amounts
  const withoutDates = clause
    .replace(/20\d{2}[-/]\d{1,2}[-/]\d{1,2}/g, ' ')
    .replace(/\d{1,2}月\d{1,2}[日號号]/g, ' ');

  // Priority 1: Explicit currency markers ($45, HK$45, 45蚊, 45.5元, 45 dollars)
  const currencyMatch =
    withoutDates.match(/(?:hk\$|\$|hkd\s*)\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)/i) ||
    withoutDates.match(/(\d+(?:,\d{3})*(?:\.\d{1,2})?)\s*(?:蚊|元|塊|块|港紙|港幣|hkd|dollars?|bucks?)/i);

  if (currencyMatch) {
    const val = Number(currencyMatch[1].replace(/,/g, ''));
    if (Number.isFinite(val) && val > 0) return Math.round(val * 100) / 100;
  }

  // Priority 2: Chinese / Cantonese slang numerals
  const cnVal = parseChineseAmount(withoutDates);
  if (cnVal !== null && cnVal > 0) return cnVal;

  // Priority 3: Standalone number (pick the last number in the clause)
  const allNums = [...withoutDates.matchAll(/(\d+(?:,\d{3})*(?:\.\d{1,2})?)/g)];
  if (allNums.length > 0) {
    const raw = allNums[allNums.length - 1][1].replace(/,/g, '');
    const val = Number(raw);
    if (Number.isFinite(val) && val > 0) return Math.round(val * 100) / 100;
  }

  return null;
}

function detectPaymentMethod(clause: string): PaymentMethodId {
  const lower = clause.toLowerCase();
  if (/payme/.test(lower)) return 'payme';
  if (/轉數快|转数快|\bfps\b/.test(lower)) return 'fps';
  if (/alipay|支付寶|支付宝/.test(lower)) return 'alipay_hk';
  if (/wechat\s*pay|微信支付/.test(lower)) return 'wechat_pay_hk';
  if (/信用卡|credit\s*card|visa|master|amex|碌卡|刷卡|apple\s*pay/.test(lower)) return 'credit_card';
  if (/銀行轉賬|银行转账|bank\s*transfer|過數|过数|出糧|人工|薪金|salary/.test(lower)) return 'bank_transfer';
  if (/現金|现金|cash|畀錢|俾現金/.test(lower)) return 'cash';
  if (/八達通|八达通|octopus|港鐵|地鐵|mtr|巴士|小巴|電車|輕鐵|天星小輪/.test(lower)) return 'octopus';
  return 'octopus';
}

function detectType(clause: string): TransactionType {
  const lower = clause.toLowerCase();
  if (
    /出糧|出粮|人工|薪金|工資|工资|獎金|奖金|花紅|花红|分紅|股息|利息|兼職|外快|退稅|退税|收利是|收錢|收入|退款|refund|salary|bonus|payroll|dividend|income|freelance/.test(
      lower
    )
  ) {
    return 'income';
  }
  return 'expense';
}

const KEYWORD_MAP: Array<{ slug: string; type: TransactionType; pattern: RegExp }> = [
  // Income
  { slug: 'salary', type: 'income', pattern: /出糧|出粮|人工|薪金|工資|工资|salary|payroll/i },
  { slug: 'bonus', type: 'income', pattern: /獎金|奖金|花紅|花红|雙糧|bonus/i },
  { slug: 'side_income', type: 'income', pattern: /兼職|兼职|外快|補習|freelance|side/i },
  { slug: 'investment', type: 'income', pattern: /股息|投資|投资|股票|利息|基金|dividend|stock|invest/i },
  { slug: 'rebate', type: 'income', pattern: /退稅|退税|消費券|利是|退款|回贈|rebate|refund/i },
  // Expenses
  {
    slug: 'food',
    type: 'expense',
    pattern:
      /早餐|午餐|晚餐|宵夜|下午茶|茶記|茶餐廳|茶餐厅|點心|点心|飲茶|飲咖啡|咖啡|奶茶|珍奶|珍珠奶茶|手搖|燒味|烧味|車仔麵|车仔面|打邊爐|打边炉|火鍋|火锅|拉麵|壽司|刺身|糖水|甜品|麵包|蛋糕|外賣|外卖|飯|麵|食|吃|飲|喝|麥當勞|譚仔|大家樂|大快活|美心|星巴克|starbucks|coffee|breakfast|lunch|dinner|dim sum|hotpot|noodle|ramen|sushi|tea|cafe|restaurant|food|burger|pizza/i,
  },
  {
    slug: 'transport',
    type: 'expense',
    pattern:
      /港鐵|港铁|地鐵|地铁|巴士|小巴|的士|計程車|打車|打车|電車|輕鐵|渡輪|船飛|高鐵|機票|泊車|停車場|入油|隧道費|搭車|坐車|車費|mtr|bus|minibus|taxi|uber|tram|ferry|parking|petrol|fuel|transport/i,
  },
  {
    slug: 'groceries',
    type: 'expense',
    pattern:
      /超市|買餸|买菜|街市|百佳|惠康|hktvmall|aeon|donki|759|阿信屋|生果|水果|蔬菜|肉|牛奶|雞蛋|日用品|紙巾|洗頭水|wellcome|parknshop|supermarket|grocery|groceries|market/i,
  },
  {
    slug: 'shopping',
    type: 'expense',
    pattern:
      /買衫|买衣服|衫|褲|鞋|袋|手袋|波鞋|淘寶|淘宝|網購|网购|uniqlo|zara|muji|ikea|家電|手機|耳機|護膚品|化妝品|香水|購物|shopping|clothes|shoes|taobao|amazon|electronics/i,
  },
  {
    slug: 'entertainment',
    type: 'expense',
    pattern:
      /睇戲|看电影|電影|戲飛|唱k|卡拉ok|演唱會|netflix|spotify|disney|youtube|遊戲|打機|課金|旅行|酒店|酒吧|飲酒|派對|movie|cinema|concert|game|bar|pub|club|subscription|travel|hotel/i,
  },
  {
    slug: 'housing',
    type: 'expense',
    pattern:
      /租金|交租|管理費|差餉|電費|水費|煤氣|寬頻|電話費|上網費|手機月費|中電|港燈|rent|electricity|water|gas|internet|broadband|phone bill|utility|utilities/i,
  },
  {
    slug: 'health',
    type: 'expense',
    pattern:
      /醫生|医生|診所|醫院|牙醫|中醫|藥房|買藥|萬寧|屈臣氏|維他命|體檢|健身|gym|剪頭髮|理髮|美容|按摩|doctor|clinic|dentist|pharmacy|medicine|mannings|watsons|health|fitness|haircut/i,
  },
  {
    slug: 'education',
    type: 'expense',
    pattern:
      /學費|学费|課程|课程|書本|買書|文具|考試|報名費|進修|補習|tuition|course|book|books|exam|education|stationery/i,
  },
  {
    slug: 'gifts',
    type: 'expense',
    pattern:
      /利是|人情|請客|请客|禮物|礼物|家用|捐款|生日禮物|手信|gift|present|red packet|treat|donation/i,
  },
];

function matchCategorySlug(clause: string, txType: TransactionType, categories: Category[]): string {
  const lower = clause.toLowerCase();

  // First: check user's custom category names directly
  for (const cat of categories) {
    if (cat.type !== txType || cat.isArchived) continue;
    if (
      (cat.nameZh && lower.includes(cat.nameZh.toLowerCase())) ||
      (cat.nameEn && lower.includes(cat.nameEn.toLowerCase()))
    ) {
      return cat.slug;
    }
  }

  // Second: check HK built-in keyword map
  for (const rule of KEYWORD_MAP) {
    if (rule.type === txType && rule.pattern.test(clause)) {
      const exists = categories.some((c) => c.slug === rule.slug && c.type === txType && !c.isArchived);
      if (exists) return rule.slug;
    }
  }

  return txType === 'income' ? 'other_income' : 'other_expense';
}

function cleanDescription(clause: string): string {
  const cleaned = clause
    .replace(/(?:hk\$|\$|hkd\s*)\s*\d+(?:,\d{3})*(?:\.\d{1,2})?/gi, '')
    .replace(/\d+(?:,\d{3})*(?:\.\d{1,2})?\s*(?:蚊|元|塊|块|港紙|港幣|hkd|dollars?|bucks?)/gi, '')
    .replace(/\b\d+(?:,\d{3})*(?:\.\d{1,2})?\b/g, '')
    .replace(
      /(?:用|以|透過|via|by)?\s*(?:八達通|八达通|octopus|payme|轉數快|转数快|fps|alipayhk|alipay|支付寶|支付宝|wechat\s*pay|微信支付|信用卡|credit\s*card|現金|现金|cash|銀行轉賬|银行转账|bank\s*transfer)/gi,
      ''
    )
    .replace(/(?:今日|今晚|今朝|朝早|今天|尋日|尋晚|琴日|琴晚|昨日|昨晚|昨天|前日|前天|today|yesterday)/gi, '')
    .replace(/(?:使咗|洗咗|俾咗|畀咗|花了|付了|spent|paid|for)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned || clause.trim().slice(0, 40);
}

export function parseExpensesLocally(
  input: string,
  categories: Category[],
  todayIso: string,
  mascotMuted = false
): AiParseResponse {
  const normalizedInput = input.trim();
  const clauses = normalizedInput
    .split(/(?:[，,；;\n]+|\s*(?:同埋|仲有|順便|顺便|另外|以及)\s*|\s+and\s+then\s+|\s+and\s+)/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const items: ParsedDraftItem[] = [];
  let rollingDate = todayIso;

  for (const clause of clauses) {
    const clauseDate = detectClauseDate(clause, todayIso, rollingDate);
    rollingDate = clauseDate;

    const amount = extractAmount(clause);
    if (amount === null || amount <= 0) continue;

    const type = detectType(clause);
    const categorySlug = matchCategorySlug(clause, type, categories);
    const paymentMethod = detectPaymentMethod(clause);
    const description = cleanDescription(clause);

    items.push({
      type,
      categorySlug,
      amount,
      description,
      paymentMethod,
      txDate: clauseDate,
    });
  }

  const totalExpense = items.filter((i) => i.type === 'expense').reduce((s, i) => s + i.amount, 0);
  const totalIncome = items.filter((i) => i.type === 'income').reduce((s, i) => s + i.amount, 0);

  let mascotReplyZh = '唔好意思呀，我捉唔到金額，試下講「茶記早餐45蚊」～';
  let mascotReplyEn = 'I did not catch an amount — try something like "Breakfast $45, MTR $12.5"!';

  if (items.length > 0) {
    if (mascotMuted) {
      mascotReplyZh = `已紀錄 ${items.length} 筆賬目。`;
      mascotReplyEn = `Logged ${items.length} item(s).`;
    } else if (totalIncome > 0 && totalExpense === 0) {
      mascotReplyZh = `恭喜發財！小白幫你記低 HK$${totalIncome} 收入啦 🎉`;
      mascotReplyEn = `Cha-ching! Logged HK$${totalIncome} income cleanly 🎉`;
    } else if (items.length > 1) {
      mascotReplyZh = `一箭多鵰！小白自動拆分咗 ${items.length} 筆紀錄，點卡片可以隨時微調～`;
      mascotReplyEn = `Split into ${items.length} tidy entries! Tap any card to tweak details.`;
    } else {
      mascotReplyZh = `收到！記低咗 HK$${items[0].amount}，幫你分好類啦 🐾`;
      mascotReplyEn = `Got it! Logged HK$${items[0].amount} and categorized it for you 🐾`;
    }
  }

  return {
    provider: 'local',
    transcript: normalizedInput,
    mascotReplyZh,
    mascotReplyEn,
    items,
  };
}
