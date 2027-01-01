import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CalendarRange,
  CheckCircle2,
  FileSpreadsheet,
  Pencil,
} from 'lucide-react';
import { formatHkd, getHkTodayIso, UI_TEXT } from '../data/hkPreset';
import type { Lang, Transaction } from '../types/ledger';
import { exportLedgerToExcel } from '../utils/excelExport';
import { CategoryIcon } from './HkIcons';

interface AnalyticsExportTabProps {
  lang: Lang;
  userName: string;
  transactions: Transaction[];
  monthlyBudget: number;
  selectedMonth: string; // 'YYYY-MM' | 'year:YYYY' | 'all'
  onSelectMonth: (m: string) => void;
  onUpdateBudget: (nextBudget: number) => Promise<void>;
}

const MONTH_LABELS_ZH = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];
const MONTH_LABELS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function AnalyticsExportTab({
  lang,
  userName,
  transactions,
  monthlyBudget,
  selectedMonth,
  onSelectMonth,
  onUpdateBudget,
}: AnalyticsExportTabProps) {
  const t = UI_TEXT[lang];
  const todayIso = getHkTodayIso();

  const [viewMode, setViewMode] = useState<'monthly' | 'yearly'>(() =>
    selectedMonth.startsWith('year:') ? 'yearly' : 'monthly'
  );

  const activeMonth = selectedMonth.match(/^\d{4}-\d{2}$/)
    ? selectedMonth
    : todayIso.slice(0, 7);

  const [selectedYear, setSelectedYear] = useState<string>(() =>
    selectedMonth.startsWith('year:')
      ? selectedMonth.slice(5)
      : activeMonth.slice(0, 4)
  );

  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState(String(monthlyBudget));
  const [exportScope, setExportScope] = useState<'month' | 'year' | 'custom' | 'all'>('month');
  const [customFrom, setCustomFrom] = useState(`${activeMonth}-01`);
  const [customTo, setCustomTo] = useState(todayIso);

  const { monthOptions, yearOptions } = useMemo(() => {
    const mSet = new Set<string>([todayIso.slice(0, 7)]);
    const ySet = new Set<string>([todayIso.slice(0, 4)]);
    transactions.forEach((tx) => {
      mSet.add(tx.txDate.slice(0, 7));
      ySet.add(tx.txDate.slice(0, 4));
    });
    return {
      monthOptions: [...mSet].sort((a, b) => b.localeCompare(a)),
      yearOptions: [...ySet].sort((a, b) => b.localeCompare(a)),
    };
  }, [transactions, todayIso]);

  const activeYear = viewMode === 'yearly' ? selectedYear : activeMonth.slice(0, 4);

  const monthTxs = useMemo(
    () => transactions.filter((tx) => tx.txDate.startsWith(activeMonth)),
    [transactions, activeMonth]
  );

  const yearTxs = useMemo(
    () => transactions.filter((tx) => tx.txDate.startsWith(activeYear)),
    [transactions, activeYear]
  );

  const monthExpense = monthTxs
    .filter((tx) => tx.type === 'expense')
    .reduce((s, tx) => s + tx.amount, 0);
  const monthIncome = monthTxs
    .filter((tx) => tx.type === 'income')
    .reduce((s, tx) => s + tx.amount, 0);

  const yearExpense = yearTxs
    .filter((tx) => tx.type === 'expense')
    .reduce((s, tx) => s + tx.amount, 0);
  const yearIncome = yearTxs
    .filter((tx) => tx.type === 'income')
    .reduce((s, tx) => s + tx.amount, 0);

  // Scoped transactions for active mode (Monthly vs Yearly)
  const scopedTxs = viewMode === 'yearly' ? yearTxs : monthTxs;
  const scopedExpense = viewMode === 'yearly' ? yearExpense : monthExpense;
  const scopedIncome = viewMode === 'yearly' ? yearIncome : monthIncome;
  const scopedNet = scopedIncome - scopedExpense;

  const daysElapsed = useMemo(() => {
    if (todayIso.startsWith(activeMonth)) {
      return Math.max(1, Number(todayIso.slice(8, 10)));
    }
    const [y, m] = activeMonth.split('-').map(Number);
    return new Date(y, m, 0).getDate();
  }, [activeMonth, todayIso]);

  const monthsElapsedInYear = useMemo(() => {
    if (todayIso.startsWith(activeYear)) {
      return Math.max(1, Number(todayIso.slice(5, 7)));
    }
    return 12;
  }, [activeYear, todayIso]);

  const avgMetric =
    viewMode === 'yearly'
      ? yearExpense / monthsElapsedInYear
      : monthExpense / daysElapsed;

  const activeBudgetTarget = viewMode === 'yearly' ? monthlyBudget * 12 : monthlyBudget;
  const budgetPct =
    activeBudgetTarget > 0 ? Math.min(140, (scopedExpense / activeBudgetTarget) * 100) : 0;

  // Category Breakdown for Donut Chart (respects Monthly or Yearly mode)
  const categoryBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        slug: string;
        nameZh: string;
        nameEn: string;
        iconKey: string;
        colorHex: string;
        total: number;
        count: number;
      }
    >();
    for (const tx of scopedTxs) {
      if (tx.type !== 'expense') continue;
      const cur = map.get(tx.categorySlug) || {
        slug: tx.categorySlug,
        nameZh: tx.categoryNameZh,
        nameEn: tx.categoryNameEn,
        iconKey: tx.iconKey,
        colorHex: tx.colorHex,
        total: 0,
        count: 0,
      };
      cur.total += tx.amount;
      cur.count += 1;
      map.set(tx.categorySlug, cur);
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [scopedTxs]);

  // Monthly Mode: Daily Spending Bar Chart
  const dailySeries = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of monthTxs) {
      if (tx.type !== 'expense') continue;
      map.set(tx.txDate, (map.get(tx.txDate) || 0) + tx.amount);
    }
    const entries = [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-12);
    const maxVal = Math.max(1, ...entries.map(([, v]) => v));
    return { entries, maxVal };
  }, [monthTxs]);

  // Yearly Mode: 12-Month Expenditure & Income Bar Chart
  const yearlyMonthlySeries = useMemo(() => {
    const buckets = Array.from({ length: 12 }, (_, idx) => {
      const mm = String(idx + 1).padStart(2, '0');
      return {
        ym: `${activeYear}-${mm}`,
        label: lang === 'zh' ? MONTH_LABELS_ZH[idx] : MONTH_LABELS_EN[idx],
        expense: 0,
        income: 0,
      };
    });
    for (const tx of yearTxs) {
      const mIdx = Number(tx.txDate.slice(5, 7)) - 1;
      if (mIdx >= 0 && mIdx < 12) {
        if (tx.type === 'income') buckets[mIdx].income += tx.amount;
        else buckets[mIdx].expense += tx.amount;
      }
    }
    const maxExpense = Math.max(1, ...buckets.map((b) => b.expense));
    return { buckets, maxExpense };
  }, [yearTxs, activeYear, lang]);

  // SVG Donut geometry
  const donutSegments = useMemo(() => {
    const radius = 56;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;
    return categoryBreakdown.map((item) => {
      const ratio = scopedExpense > 0 ? item.total / scopedExpense : 0;
      const dash = ratio * circumference;
      const seg = {
        ...item,
        ratio,
        dashArray: `${dash} ${circumference - dash}`,
        dashOffset: -offset,
      };
      offset += dash;
      return seg;
    });
  }, [categoryBreakdown, scopedExpense]);

  async function saveBudget() {
    const num = Number(budgetDraft);
    if (Number.isFinite(num) && num >= 0) {
      await onUpdateBudget(Math.round(num * 100) / 100);
    }
    setEditingBudget(false);
  }

  function handleExportExcel() {
    let subset = transactions;
    let label = 'All_Time';

    if (exportScope === 'month') {
      subset = monthTxs;
      label = activeMonth;
    } else if (exportScope === 'year') {
      subset = yearTxs;
      label = `${activeYear}_FullYear`;
    } else if (exportScope === 'custom') {
      subset = transactions.filter((tx) => tx.txDate >= customFrom && tx.txDate <= customTo);
      label = `${customFrom}_to_${customTo}`;
    }

    exportLedgerToExcel({
      transactions: subset,
      monthlyBudget,
      lang,
      rangeLabel: label,
      userName,
    });
  }

  return (
    <div className="space-y-4 pb-8">
      {/* Always-Visible Dual Snapshot: Monthly Expenditure vs Yearly Expenditure */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setViewMode('monthly')}
          className="hk-card p-4 text-left transition cursor-pointer"
          style={{
            outline: viewMode === 'monthly' ? '3px solid var(--accent-primary)' : 'none',
          }}
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-black" style={{ color: 'var(--text-muted)' }}>
              <Calendar className="w-3.5 h-3.5" />
              {lang === 'zh' ? `${activeMonth} 月度支出` : `${activeMonth} Monthly Expense`}
            </span>
            <span
              className="text-[10px] font-black px-2 py-0.5 rounded-full"
              style={{
                backgroundColor:
                  viewMode === 'monthly' ? 'var(--accent-primary)' : 'var(--bg-card-subtle)',
                color: viewMode === 'monthly' ? 'var(--accent-primary-text)' : 'var(--text-muted)',
              }}
            >
              {lang === 'zh' ? '月度視圖' : 'Monthly'}
            </span>
          </div>
          <p className="text-2xl font-black mt-1.5" style={{ color: 'var(--accent-danger)' }}>
            {formatHkd(monthExpense)}
          </p>
          <p className="text-[11px] font-bold mt-1" style={{ color: 'var(--text-muted)' }}>
            {lang === 'zh' ? '月收入' : 'Income'} {formatHkd(monthIncome)} ·{' '}
            {lang === 'zh' ? '結餘' : 'Net'} {monthIncome - monthExpense >= 0 ? '+' : '-'}
            {formatHkd(Math.abs(monthIncome - monthExpense))}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setViewMode('yearly')}
          className="hk-card p-4 text-left transition cursor-pointer"
          style={{
            outline: viewMode === 'yearly' ? '3px solid var(--accent-primary)' : 'none',
          }}
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-black" style={{ color: 'var(--text-muted)' }}>
              <CalendarRange className="w-3.5 h-3.5" />
              {lang === 'zh' ? `${activeYear} 全年累計支出` : `${activeYear} Yearly Expense`}
            </span>
            <span
              className="text-[10px] font-black px-2 py-0.5 rounded-full"
              style={{
                backgroundColor:
                  viewMode === 'yearly' ? 'var(--accent-primary)' : 'var(--bg-card-subtle)',
                color: viewMode === 'yearly' ? 'var(--accent-primary-text)' : 'var(--text-muted)',
              }}
            >
              {lang === 'zh' ? '年度視圖' : 'Yearly'}
            </span>
          </div>
          <p className="text-2xl font-black mt-1.5" style={{ color: 'var(--accent-danger)' }}>
            {formatHkd(yearExpense)}
          </p>
          <p className="text-[11px] font-bold mt-1" style={{ color: 'var(--text-muted)' }}>
            {lang === 'zh' ? '年收入' : 'Income'} {formatHkd(yearIncome)} ·{' '}
            {lang === 'zh' ? '全年結餘' : 'Yearly Net'} {yearIncome - yearExpense >= 0 ? '+' : '-'}
            {formatHkd(Math.abs(yearIncome - yearExpense))}
          </p>
        </button>
      </div>

      {/* Mode Switcher + Period Picker */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="inline-flex p-1 rounded-xl gap-1"
          style={{
            backgroundColor: 'var(--bg-card-subtle)',
            border: '1.5px solid var(--border-subtle)',
          }}
        >
          <button
            type="button"
            onClick={() => setViewMode('monthly')}
            className="px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer"
            style={{
              backgroundColor: viewMode === 'monthly' ? 'var(--accent-primary)' : 'transparent',
              color: viewMode === 'monthly' ? 'var(--accent-primary-text)' : 'var(--text-muted)',
            }}
          >
            {lang === 'zh' ? '月度報表' : 'Monthly Report'}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('yearly')}
            className="px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer"
            style={{
              backgroundColor: viewMode === 'yearly' ? 'var(--accent-primary)' : 'transparent',
              color: viewMode === 'yearly' ? 'var(--accent-primary-text)' : 'var(--text-muted)',
            }}
          >
            {lang === 'zh' ? '年度報表' : 'Yearly Report'}
          </button>
        </div>

        {viewMode === 'monthly' ? (
          <select
            value={activeMonth}
            onChange={(e) => {
              onSelectMonth(e.target.value);
              setSelectedYear(e.target.value.slice(0, 4));
            }}
            className="hk-input px-3 py-1.5 text-sm font-black"
          >
            {monthOptions.map((ym) => (
              <option key={ym} value={ym}>
                {ym}
              </option>
            ))}
          </select>
        ) : (
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="hk-input px-3 py-1.5 text-sm font-black"
          >
            {yearOptions.map((yr) => (
              <option key={yr} value={yr}>
                {lang === 'zh' ? `${yr} 全年` : `${yr} Full Year`}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="hk-card p-3.5">
          <p className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
            {viewMode === 'yearly'
              ? lang === 'zh'
                ? `${activeYear} 全年總支出`
                : `${activeYear} Yearly Expense`
              : t.monthTotalExpense}
          </p>
          <p className="text-lg font-black mt-1" style={{ color: 'var(--accent-danger)' }}>
            {formatHkd(scopedExpense)}
          </p>
        </div>
        <div className="hk-card p-3.5">
          <p className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
            {viewMode === 'yearly'
              ? lang === 'zh'
                ? `${activeYear} 全年總收入`
                : `${activeYear} Yearly Income`
              : t.monthTotalIncome}
          </p>
          <p className="text-lg font-black mt-1" style={{ color: 'var(--accent-primary)' }}>
            {formatHkd(scopedIncome)}
          </p>
        </div>
        <div className="hk-card p-3.5">
          <p className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
            {viewMode === 'yearly'
              ? lang === 'zh'
                ? '全年淨結餘'
                : 'Yearly Net'
              : t.monthNet}
          </p>
          <p className="text-lg font-black mt-1">
            {scopedNet >= 0 ? '+' : '-'}
            {formatHkd(Math.abs(scopedNet))}
          </p>
        </div>
        <div className="hk-card p-3.5">
          <p className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
            {viewMode === 'yearly'
              ? lang === 'zh'
                ? '平均每月支出'
                : 'Avg / Month'
              : t.dailyAvg}
          </p>
          <p className="text-lg font-black mt-1">{formatHkd(Math.round(avgMetric * 100) / 100)}</p>
        </div>
      </div>

      {/* Budget Progress Card (Monthly or Yearly = Monthly x 12) */}
      <div className="hk-card p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-black">
              {viewMode === 'yearly'
                ? lang === 'zh'
                  ? `年度預算進度 (月預算 × 12)`
                  : `Yearly Budget (Monthly × 12)`
                : t.budgetTitle}
            </h3>
            {budgetPct >= 100 ? (
              <span
                className="inline-flex items-center gap-1 text-[11px] font-black px-2 py-0.5 rounded-full"
                style={{ backgroundColor: 'rgba(239,68,68,0.16)', color: 'var(--accent-danger)' }}
              >
                <AlertTriangle className="w-3 h-3" />
                {lang === 'zh' ? '已超支！' : 'Over Budget!'}
              </span>
            ) : budgetPct >= 80 ? (
              <span
                className="inline-flex items-center gap-1 text-[11px] font-black px-2 py-0.5 rounded-full"
                style={{ backgroundColor: 'var(--accent-warn)', color: 'var(--accent-warn-text)' }}
              >
                <AlertTriangle className="w-3 h-3" />
                {lang === 'zh' ? '接近預算 80%' : 'Near 80% Limit'}
              </span>
            ) : (
              <span
                className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full"
                style={{ backgroundColor: 'rgba(16,185,129,0.14)', color: 'var(--accent-primary)' }}
              >
                <CheckCircle2 className="w-3 h-3" />
                {lang === 'zh' ? '健康範圍' : 'On Track'}
              </span>
            )}
          </div>

          {!editingBudget ? (
            <button
              type="button"
              onClick={() => {
                setBudgetDraft(String(monthlyBudget));
                setEditingBudget(true);
              }}
              className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg cursor-pointer"
              style={{ backgroundColor: 'var(--bg-card-subtle)' }}
            >
              <Pencil className="w-3 h-3" />
              {viewMode === 'yearly'
                ? `${formatHkd(activeBudgetTarget)} (${formatHkd(monthlyBudget)}/mo)`
                : formatHkd(monthlyBudget)}
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
                {lang === 'zh' ? '月預算' : 'Monthly'}:
              </span>
              <input
                type="number"
                min="0"
                step="100"
                value={budgetDraft}
                onChange={(e) => setBudgetDraft(e.target.value)}
                className="hk-input w-24 px-2 py-1 text-xs font-black"
              />
              <button
                type="button"
                onClick={() => void saveBudget()}
                className="hk-btn px-2.5 py-1 text-xs font-black"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-primary-text)',
                }}
              >
                {t.save}
              </button>
            </div>
          )}
        </div>

        <div
          className="w-full h-4 rounded-full overflow-hidden border"
          style={{ backgroundColor: 'var(--bg-card-subtle)', borderColor: 'var(--border-color)' }}
        >
          <div
            className="h-full transition-all duration-300"
            style={{
              width: `${Math.min(100, budgetPct)}%`,
              backgroundColor:
                budgetPct >= 100
                  ? 'var(--accent-danger)'
                  : budgetPct >= 80
                    ? '#F59E0B'
                    : 'var(--accent-primary)',
            }}
          />
        </div>
        <div className="flex items-center justify-between text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
          <span>
            {lang === 'zh' ? '已使用' : 'Used'}: {budgetPct.toFixed(1)}%
          </span>
          <span>
            {activeBudgetTarget - scopedExpense >= 0
              ? `${lang === 'zh' ? '剩餘' : 'Left'} ${formatHkd(activeBudgetTarget - scopedExpense)}`
              : `${lang === 'zh' ? '超出' : 'Exceeded'} ${formatHkd(scopedExpense - activeBudgetTarget)}`}
          </span>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Category Breakdown Donut Chart */}
        <div className="hk-card p-4 space-y-3">
          <h3 className="text-sm font-black">
            {viewMode === 'yearly'
              ? lang === 'zh'
                ? `${activeYear} 全年支出分類分佈`
                : `${activeYear} Yearly Category Breakdown`
              : lang === 'zh'
                ? `${activeMonth} 支出分類分佈`
                : `${activeMonth} Category Breakdown`}
          </h3>
          {categoryBreakdown.length === 0 ? (
            <p className="text-xs py-10 text-center" style={{ color: 'var(--text-muted)' }}>
              {lang === 'zh' ? '此時段暫無支出紀錄' : 'No expenses recorded for this period.'}
            </p>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="relative w-36 h-36 shrink-0">
                <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                  <circle
                    cx="70"
                    cy="70"
                    r="56"
                    fill="none"
                    stroke="var(--border-subtle)"
                    strokeWidth="18"
                  />
                  {donutSegments.map((seg) => (
                    <circle
                      key={seg.slug}
                      cx="70"
                      cy="70"
                      r="56"
                      fill="none"
                      stroke={seg.colorHex}
                      strokeWidth="18"
                      strokeDasharray={seg.dashArray}
                      strokeDashoffset={seg.dashOffset}
                    />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[10px] font-bold" style={{ color: 'var(--text-muted)' }}>
                    {lang === 'zh' ? '總支出' : 'Total'}
                  </span>
                  <span className="text-xs font-black">{formatHkd(scopedExpense)}</span>
                </div>
              </div>

              <div className="flex-1 w-full space-y-2">
                {categoryBreakdown.slice(0, 6).map((cat) => {
                  const pct = scopedExpense > 0 ? (cat.total / scopedExpense) * 100 : 0;
                  return (
                    <div key={cat.slug} className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="flex items-center gap-1.5 truncate">
                          <span
                            className="w-5 h-5 rounded-md flex items-center justify-center text-white shrink-0"
                            style={{ backgroundColor: cat.colorHex }}
                          >
                            <CategoryIcon iconKey={cat.iconKey} className="w-3 h-3" />
                          </span>
                          <span className="truncate">
                            {lang === 'zh' ? cat.nameZh : cat.nameEn}
                          </span>
                        </span>
                        <span className="shrink-0">
                          {formatHkd(cat.total)} ({pct.toFixed(0)}%)
                        </span>
                      </div>
                      <div
                        className="h-1.5 rounded-full overflow-hidden"
                        style={{ backgroundColor: 'var(--bg-card-subtle)' }}
                      >
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${pct}%`, backgroundColor: cat.colorHex }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Trend Bar Chart: Daily (Monthly Mode) OR 12-Month Drill-Down (Yearly Mode) */}
        <div className="hk-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black">
              {viewMode === 'yearly'
                ? lang === 'zh'
                  ? `${activeYear} 各月支出趨勢 (點擊月份查看明細)`
                  : `${activeYear} 12-Month Trend (Tap a Month)`
                : lang === 'zh'
                  ? '每日支出趨勢'
                  : 'Daily Spending Trend'}
            </h3>
          </div>

          {viewMode === 'yearly' ? (
            <div className="h-44 flex items-end justify-between gap-1 pt-4">
              {yearlyMonthlySeries.buckets.map((m) => {
                const heightPct =
                  m.expense > 0
                    ? Math.max(10, (m.expense / yearlyMonthlySeries.maxExpense) * 100)
                    : 4;
                const isSelected = m.ym === activeMonth;
                return (
                  <button
                    key={m.ym}
                    type="button"
                    onClick={() => {
                      onSelectMonth(m.ym);
                      setViewMode('monthly');
                    }}
                    className="flex-1 flex flex-col items-center justify-end h-full gap-1 min-w-0 cursor-pointer group"
                    title={`${m.ym}: ${lang === 'zh' ? '支出' : 'Expense'} ${formatHkd(m.expense)} / ${lang === 'zh' ? '收入' : 'Income'} ${formatHkd(m.income)}`}
                  >
                    <span className="text-[9px] font-bold truncate max-w-full">
                      {m.expense > 0
                        ? m.expense >= 1000
                          ? `$${(m.expense / 1000).toFixed(1)}k`
                          : `$${Math.round(m.expense)}`
                        : ''}
                    </span>
                    <div
                      className="w-full max-w-[22px] rounded-t-md border transition-all group-hover:opacity-85"
                      style={{
                        height: `${heightPct}%`,
                        backgroundColor:
                          m.expense > 0
                            ? isSelected
                              ? 'var(--accent-warn)'
                              : 'var(--accent-primary)'
                            : 'var(--border-subtle)',
                        borderColor: 'var(--border-color)',
                      }}
                    />
                    <span className="text-[10px] font-bold" style={{ color: 'var(--text-muted)' }}>
                      {m.label}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : dailySeries.entries.length === 0 ? (
            <p className="text-xs py-10 text-center" style={{ color: 'var(--text-muted)' }}>
              {lang === 'zh' ? '本月暫無每日支出數據' : 'No daily spending data yet.'}
            </p>
          ) : (
            <div className="h-44 flex items-end justify-between gap-1.5 pt-4">
              {dailySeries.entries.map(([dateStr, value]) => {
                const heightPct = Math.max(8, (value / dailySeries.maxVal) * 100);
                return (
                  <div
                    key={dateStr}
                    className="flex-1 flex flex-col items-center justify-end h-full gap-1 min-w-0"
                    title={`${dateStr}: ${formatHkd(value)}`}
                  >
                    <span className="text-[9px] font-bold truncate max-w-full">
                      ${Math.round(value)}
                    </span>
                    <div
                      className="w-full max-w-[26px] rounded-t-md border transition-all"
                      style={{
                        height: `${heightPct}%`,
                        backgroundColor: 'var(--accent-primary)',
                        borderColor: 'var(--border-color)',
                      }}
                    />
                    <span className="text-[10px] font-bold" style={{ color: 'var(--text-muted)' }}>
                      {dateStr.slice(8, 10)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Multi-Sheet Excel Export Panel */}
      <div className="hk-card-lg p-5 space-y-4">
        <div className="flex items-start gap-3">
          <span
            className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-primary-text)',
              borderColor: 'var(--border-color)',
            }}
          >
            <FileSpreadsheet className="w-6 h-6" />
          </span>
          <div>
            <h3 className="text-base font-black">{t.exportTitle}</h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {lang === 'zh'
                ? '自動生成 3 個整理好的工作表：① 收支明細 (含篩選器及 HK$ 格式) ② 分類統計 (筆數/總額/佔比) ③ 月度總覽 (收入/支出/結餘/預算對比)。'
                : 'Generates 3 clean worksheets: (1) Transactions with AutoFilter & HK$ formatting, (2) Category Summary, and (3) Monthly Overview.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['month', lang === 'zh' ? `只導出 ${activeMonth}` : `Month (${activeMonth})`],
              ['year', lang === 'zh' ? `導出 ${activeYear} 全年` : `Full Year (${activeYear})`],
              ['custom', lang === 'zh' ? '自訂日期範圍' : 'Custom Date Range'],
              ['all', lang === 'zh' ? '導出全部紀錄 (完整備份)' : 'All-Time Full Backup'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setExportScope(id)}
              className="px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer"
              style={{
                backgroundColor:
                  exportScope === id ? 'var(--accent-warn)' : 'var(--bg-card-subtle)',
                color:
                  exportScope === id ? 'var(--accent-warn-text)' : 'var(--text-main)',
                borderColor: 'var(--border-color)',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {exportScope === 'custom' && (
          <div className="flex items-center gap-2 flex-wrap">
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="hk-input px-3 py-1.5 text-xs font-bold"
            />
            <span className="text-xs font-bold">→</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="hk-input px-3 py-1.5 text-xs font-bold"
            />
          </div>
        )}

        <button
          type="button"
          onClick={handleExportExcel}
          className="hk-btn px-5 py-3 text-sm font-black inline-flex items-center gap-2"
          style={{
            backgroundColor: 'var(--accent-primary)',
            color: 'var(--accent-primary-text)',
          }}
        >
          <FileSpreadsheet className="w-4 h-4" />
          {t.exportBtn}
        </button>
      </div>
    </div>
  );
}
