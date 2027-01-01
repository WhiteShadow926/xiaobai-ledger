import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Pencil } from 'lucide-react';
import { formatHkd, getHkTodayIso, UI_TEXT } from '../data/hkPreset';
import type { Lang, Transaction } from '../types/ledger';
import { exportLedgerToExcel } from '../utils/excelExport';
import { CategoryIcon } from './HkIcons';

interface AnalyticsExportTabProps {
  lang: Lang;
  userName: string;
  transactions: Transaction[];
  monthlyBudget: number;
  selectedMonth: string; // YYYY-MM or 'all'
  onSelectMonth: (m: string) => void;
  onUpdateBudget: (nextBudget: number) => Promise<void>;
}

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
  const activeMonth = selectedMonth === 'all' ? getHkTodayIso().slice(0, 7) : selectedMonth;

  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState(String(monthlyBudget));
  const [exportScope, setExportScope] = useState<'month' | 'custom' | 'all'>('month');
  const [customFrom, setCustomFrom] = useState(`${activeMonth}-01`);
  const [customTo, setCustomTo] = useState(getHkTodayIso());

  const monthOptions = useMemo(() => {
    const set = new Set<string>([getHkTodayIso().slice(0, 7)]);
    transactions.forEach((tx) => set.add(tx.txDate.slice(0, 7)));
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [transactions]);

  const monthTxs = useMemo(
    () => transactions.filter((tx) => tx.txDate.startsWith(activeMonth)),
    [transactions, activeMonth]
  );

  const totalExpense = monthTxs
    .filter((tx) => tx.type === 'expense')
    .reduce((s, tx) => s + tx.amount, 0);
  const totalIncome = monthTxs
    .filter((tx) => tx.type === 'income')
    .reduce((s, tx) => s + tx.amount, 0);
  const netBalance = totalIncome - totalExpense;

  const daysElapsed = useMemo(() => {
    const today = getHkTodayIso();
    if (today.startsWith(activeMonth)) {
      return Math.max(1, Number(today.slice(8, 10)));
    }
    const [y, m] = activeMonth.split('-').map(Number);
    return new Date(y, m, 0).getDate();
  }, [activeMonth]);

  const dailyAvg = totalExpense / daysElapsed;
  const budgetPct = monthlyBudget > 0 ? Math.min(140, (totalExpense / monthlyBudget) * 100) : 0;

  // Category Breakdown for Donut Chart
  const categoryBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { slug: string; nameZh: string; nameEn: string; iconKey: string; colorHex: string; total: number; count: number }
    >();
    for (const tx of monthTxs) {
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
  }, [monthTxs]);

  // Daily Spending Bar Chart (last 14 active days or days of month)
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

  // SVG Donut geometry
  const donutSegments = useMemo(() => {
    const radius = 56;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;
    return categoryBreakdown.map((item) => {
      const ratio = totalExpense > 0 ? item.total / totalExpense : 0;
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
  }, [categoryBreakdown, totalExpense]);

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
      {/* Month Switcher + 4 KPI Summary Cards */}
      <div className="flex items-center justify-between">
        <h2 className="text-base font-black">
          {lang === 'zh' ? '收支分析報表' : 'Monthly Analytics'}
        </h2>
        <select
          value={activeMonth}
          onChange={(e) => onSelectMonth(e.target.value)}
          className="hk-input px-3 py-1.5 text-sm font-black"
        >
          {monthOptions.map((ym) => (
            <option key={ym} value={ym}>
              {ym}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="hk-card p-3.5">
          <p className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
            {t.monthTotalExpense}
          </p>
          <p className="text-lg font-black mt-1" style={{ color: 'var(--accent-danger)' }}>
            {formatHkd(totalExpense)}
          </p>
        </div>
        <div className="hk-card p-3.5">
          <p className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
            {t.monthTotalIncome}
          </p>
          <p className="text-lg font-black mt-1" style={{ color: 'var(--accent-primary)' }}>
            {formatHkd(totalIncome)}
          </p>
        </div>
        <div className="hk-card p-3.5">
          <p className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
            {t.monthNet}
          </p>
          <p className="text-lg font-black mt-1">
            {netBalance >= 0 ? '+' : '-'}
            {formatHkd(Math.abs(netBalance))}
          </p>
        </div>
        <div className="hk-card p-3.5">
          <p className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
            {t.dailyAvg}
          </p>
          <p className="text-lg font-black mt-1">{formatHkd(Math.round(dailyAvg * 100) / 100)}</p>
        </div>
      </div>

      {/* Monthly Budget Progress Card */}
      <div className="hk-card p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-black">{t.budgetTitle}</h3>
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
              {formatHkd(monthlyBudget)}
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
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
            {monthlyBudget - totalExpense >= 0
              ? `${lang === 'zh' ? '剩餘' : 'Left'} ${formatHkd(monthlyBudget - totalExpense)}`
              : `${lang === 'zh' ? '超出' : 'Exceeded'} ${formatHkd(totalExpense - monthlyBudget)}`}
          </span>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Category Breakdown Donut Chart */}
        <div className="hk-card p-4 space-y-3">
          <h3 className="text-sm font-black">
            {lang === 'zh' ? '支出分類分佈' : 'Expense Breakdown by Category'}
          </h3>
          {categoryBreakdown.length === 0 ? (
            <p className="text-xs py-10 text-center" style={{ color: 'var(--text-muted)' }}>
              {lang === 'zh' ? '本月暫無支出紀錄' : 'No expenses recorded for this month.'}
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
                  <span className="text-xs font-black">{formatHkd(totalExpense)}</span>
                </div>
              </div>

              <div className="flex-1 w-full space-y-2">
                {categoryBreakdown.slice(0, 6).map((cat) => {
                  const pct = totalExpense > 0 ? (cat.total / totalExpense) * 100 : 0;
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

        {/* Daily Spending Bar Chart */}
        <div className="hk-card p-4 space-y-3">
          <h3 className="text-sm font-black">
            {lang === 'zh' ? '每日支出趨勢' : 'Daily Spending Trend'}
          </h3>
          {dailySeries.entries.length === 0 ? (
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
              ['month', lang === 'zh' ? `只導出 ${activeMonth}` : `Current Month (${activeMonth})`],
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
