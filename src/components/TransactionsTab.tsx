import React, { useMemo, useState } from 'react';
import {
  Archive,
  Edit3,
  FolderCog,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  CATEGORY_COLOR_SWATCHES,
  formatHkd,
  getHkTodayIso,
  getPaymentLabel,
  PAYMENT_METHODS,
  UI_TEXT,
} from '../data/hkPreset';
import type {
  Category,
  Lang,
  PaymentMethodId,
  Transaction,
  TransactionType,
} from '../types/ledger';
import { CategoryIcon } from './HkIcons';

interface TransactionsTabProps {
  lang: Lang;
  categories: Category[];
  transactions: Transaction[];
  selectedMonth: string; // 'YYYY-MM' | 'year:YYYY' | 'all'
  onSelectMonth: (m: string) => void;
  onAddManual: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (id: string) => void;
  onCreateCategory: (cat: {
    type: TransactionType;
    nameZh: string;
    nameEn: string;
    colorHex: string;
  }) => Promise<void>;
  onToggleArchiveCategory: (catId: string, archived: boolean) => Promise<void>;
}

export function TransactionsTab({
  lang,
  categories,
  transactions,
  selectedMonth,
  onSelectMonth,
  onAddManual,
  onEditTransaction,
  onDeleteTransaction,
  onCreateCategory,
  onToggleArchiveCategory,
}: TransactionsTabProps) {
  const t = UI_TEXT[lang];
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [payFilter, setPayFilter] = useState<'all' | PaymentMethodId>('all');
  const [showCatManager, setShowCatManager] = useState(false);

  // New Category form state
  const [newCatType, setNewCatType] = useState<TransactionType>('expense');
  const [newCatZh, setNewCatZh] = useState('');
  const [newCatEn, setNewCatEn] = useState('');
  const [newCatColor, setNewCatColor] = useState(CATEGORY_COLOR_SWATCHES[0]);
  const [savingCat, setSavingCat] = useState(false);

  const { yearOptions, monthOptions } = useMemo(() => {
    const nowIso = getHkTodayIso();
    const years = new Set<string>([nowIso.slice(0, 4)]);
    const months = new Set<string>([nowIso.slice(0, 7)]);
    transactions.forEach((tx) => {
      years.add(tx.txDate.slice(0, 4));
      months.add(tx.txDate.slice(0, 7));
    });
    return {
      yearOptions: [...years].sort((a, b) => b.localeCompare(a)),
      monthOptions: [...months].sort((a, b) => b.localeCompare(a)),
    };
  }, [transactions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (selectedMonth.startsWith('year:')) {
          const yr = selectedMonth.slice(5);
          if (!tx.txDate.startsWith(yr)) return false;
        } else if (selectedMonth !== 'all' && !tx.txDate.startsWith(selectedMonth)) {
          return false;
        }
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (catFilter !== 'all' && tx.categorySlug !== catFilter) return false;
        if (payFilter !== 'all' && tx.paymentMethod !== payFilter) return false;
        if (q) {
          const hay =
            `${tx.description} ${tx.categoryNameZh} ${tx.categoryNameEn} ${tx.notes || ''} ${tx.rawInput || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        a.txDate === b.txDate ? b.createdAt.localeCompare(a.createdAt) : b.txDate.localeCompare(a.txDate)
      );
  }, [transactions, selectedMonth, typeFilter, catFilter, payFilter, search]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const tx of filtered) {
      const list = map.get(tx.txDate) || [];
      list.push(tx);
      map.set(tx.txDate, list);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [filtered]);

  const totalExpense = filtered
    .filter((tx) => tx.type === 'expense')
    .reduce((s, tx) => s + tx.amount, 0);
  const totalIncome = filtered
    .filter((tx) => tx.type === 'income')
    .reduce((s, tx) => s + tx.amount, 0);

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!newCatZh.trim()) return;
    setSavingCat(true);
    try {
      await onCreateCategory({
        type: newCatType,
        nameZh: newCatZh.trim(),
        nameEn: newCatEn.trim() || newCatZh.trim(),
        colorHex: newCatColor,
      });
      setNewCatZh('');
      setNewCatEn('');
    } finally {
      setSavingCat(false);
    }
  }

  return (
    <div className="space-y-4 pb-8">
      {/* Action & Summary Header */}
      <div className="hk-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedMonth}
              onChange={(e) => onSelectMonth(e.target.value)}
              className="hk-input px-3 py-1.5 text-sm font-black"
            >
              <option value="all">{lang === 'zh' ? '全部年份 / 紀錄' : 'All Time'}</option>
              <optgroup label={lang === 'zh' ? '按年度查看 (全年)' : 'Full Year'}>
                {yearOptions.map((yr) => (
                  <option key={`year:${yr}`} value={`year:${yr}`}>
                    {lang === 'zh' ? `${yr} 全年` : `${yr} Full Year`}
                  </option>
                ))}
              </optgroup>
              <optgroup label={lang === 'zh' ? '按月份查看' : 'By Month'}>
                {monthOptions.map((ym) => (
                  <option key={ym} value={ym}>
                    {ym}
                  </option>
                ))}
              </optgroup>
            </select>
            <div className="text-xs font-black flex items-center gap-2.5">
              <span style={{ color: 'var(--accent-danger)' }}>
                {t.expense} -{formatHkd(totalExpense)}
              </span>
              <span style={{ color: 'var(--accent-primary)' }}>
                {t.income} +{formatHkd(totalIncome)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCatManager(true)}
              className="hk-btn px-3 py-1.5 text-xs font-bold flex items-center gap-1.5"
              style={{ backgroundColor: 'var(--bg-card-subtle)', color: 'var(--text-main)' }}
            >
              <FolderCog className="w-3.5 h-3.5" />
              {t.manageCategories}
            </button>
            <button
              type="button"
              onClick={onAddManual}
              className="hk-btn px-3 py-1.5 text-xs font-black flex items-center gap-1"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-primary-text)',
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              {t.addManual}
            </button>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <div className="relative sm:col-span-2">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={lang === 'zh' ? '搜尋項目、分類或備註…' : 'Search items, categories…'}
              className="hk-input w-full pl-9 pr-3 py-1.5 text-xs font-medium"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | TransactionType)}
            className="hk-input px-2.5 py-1.5 text-xs font-bold"
          >
            <option value="all">{lang === 'zh' ? '全部類型' : 'All Types'}</option>
            <option value="expense">{t.expense}</option>
            <option value="income">{t.income}</option>
          </select>

          <select
            value={payFilter}
            onChange={(e) => setPayFilter(e.target.value as 'all' | PaymentMethodId)}
            className="hk-input px-2.5 py-1.5 text-xs font-bold"
          >
            <option value="all">{lang === 'zh' ? '全部付款方式' : 'All Payments'}</option>
            {PAYMENT_METHODS.map((pm) => (
              <option key={pm.id} value={pm.id}>
                {lang === 'zh' ? pm.nameZh : pm.nameEn}
              </option>
            ))}
          </select>
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
          <button
            type="button"
            onClick={() => setCatFilter('all')}
            className="px-2.5 py-1 rounded-full text-xs font-bold shrink-0 border cursor-pointer"
            style={{
              backgroundColor: catFilter === 'all' ? 'var(--accent-warn)' : 'var(--bg-card-subtle)',
              color: catFilter === 'all' ? 'var(--accent-warn-text)' : 'var(--text-main)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {lang === 'zh' ? '全部分類' : 'All Categories'}
          </button>
          {categories
            .filter((c) => !c.isArchived)
            .map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCatFilter(cat.slug === catFilter ? 'all' : cat.slug)}
                className="px-2.5 py-1 rounded-full text-xs font-bold shrink-0 border flex items-center gap-1 cursor-pointer"
                style={{
                  backgroundColor:
                    catFilter === cat.slug ? cat.colorHex : 'var(--bg-card-subtle)',
                  color: catFilter === cat.slug ? '#FFFFFF' : 'var(--text-main)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <CategoryIcon iconKey={cat.iconKey} className="w-3 h-3" />
                {lang === 'zh' ? cat.nameZh : cat.nameEn}
              </button>
            ))}
        </div>
      </div>

      {/* Daily Grouped Ledger List */}
      {groupedByDate.length === 0 ? (
        <div className="hk-card p-8 text-center">
          <p className="text-sm font-bold" style={{ color: 'var(--text-muted)' }}>
            {t.noRecords}
          </p>
        </div>
      ) : (
        groupedByDate.map(([dateStr, items]) => {
          const dayExpense = items
            .filter((i) => i.type === 'expense')
            .reduce((s, i) => s + i.amount, 0);
          const dayIncome = items
            .filter((i) => i.type === 'income')
            .reduce((s, i) => s + i.amount, 0);

          return (
            <div key={dateStr} className="hk-card overflow-hidden">
              <div
                className="px-4 py-2 flex items-center justify-between text-xs font-black border-b"
                style={{
                  backgroundColor: 'var(--bg-card-subtle)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <span>{dateStr}</span>
                <div className="flex items-center gap-3">
                  {dayExpense > 0 && (
                    <span style={{ color: 'var(--accent-danger)' }}>
                      {t.expense} {formatHkd(dayExpense)}
                    </span>
                  )}
                  {dayIncome > 0 && (
                    <span style={{ color: 'var(--accent-primary)' }}>
                      {t.income} {formatHkd(dayIncome)}
                    </span>
                  )}
                </div>
              </div>

              <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {items.map((tx) => (
                  <div
                    key={tx.id}
                    className="px-4 py-3 flex items-center justify-between gap-3 hover:opacity-95"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 border"
                        style={{
                          backgroundColor: tx.colorHex,
                          borderColor: 'var(--border-color)',
                        }}
                      >
                        <CategoryIcon iconKey={tx.iconKey} className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-black truncate">{tx.description}</p>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
                          <span>{lang === 'zh' ? tx.categoryNameZh : tx.categoryNameEn}</span>
                          <span>·</span>
                          <span>{getPaymentLabel(tx.paymentMethod, lang)}</span>
                          {tx.pendingSync && (
                            <span
                              className="px-1.5 py-0.2 rounded text-[10px]"
                              style={{
                                backgroundColor: 'var(--accent-warn)',
                                color: 'var(--accent-warn-text)',
                              }}
                            >
                              {lang === 'zh' ? '待同步' : 'Queued'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className="text-sm font-black"
                        style={{
                          color:
                            tx.type === 'income'
                              ? 'var(--accent-primary)'
                              : 'var(--accent-danger)',
                        }}
                      >
                        {tx.type === 'income' ? '+' : '-'}
                        {formatHkd(tx.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onEditTransaction(tx)}
                        className="p-1.5 rounded-lg hover:opacity-80 cursor-pointer"
                        style={{ backgroundColor: 'var(--bg-card-subtle)' }}
                        title={t.edit}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTransaction(tx.id)}
                        className="p-1.5 rounded-lg hover:opacity-80 cursor-pointer"
                        style={{
                          backgroundColor: 'rgba(239,68,68,0.12)',
                          color: 'var(--accent-danger)',
                        }}
                        title={t.delete}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })
      )}

      {/* Custom Category Manager Modal */}
      {showCatManager && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 bg-black/50 backdrop-blur-xs"
          onClick={() => setShowCatManager(false)}
        >
          <div
            className="hk-card-lg w-full max-w-lg max-h-[88dvh] overflow-y-auto p-5 space-y-4 animate-pop-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-black">
                  {lang === 'zh' ? '自訂收支分類 (AI 會自動識別新分類)' : 'Custom Categories (Auto-Used by AI)'}
                </h3>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {lang === 'zh'
                    ? '封存舊分類不會影響任何歷史賬目紀錄。'
                    : 'Archiving a category never alters or deletes past transactions.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCatManager(false)}
                className="p-1.5 rounded-lg cursor-pointer"
                style={{ backgroundColor: 'var(--bg-card-subtle)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Add Category Form */}
            <form onSubmit={handleAddCategory} className="hk-subtle p-3.5 space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={newCatType}
                  onChange={(e) => setNewCatType(e.target.value as TransactionType)}
                  className="hk-input px-2 py-1.5 text-xs font-bold"
                >
                  <option value="expense">{t.expense}</option>
                  <option value="income">{t.income}</option>
                </select>
                <input
                  type="text"
                  value={newCatZh}
                  onChange={(e) => setNewCatZh(e.target.value)}
                  placeholder={lang === 'zh' ? '中文名 (如：寵物)' : 'Chinese Name'}
                  className="hk-input px-2.5 py-1.5 text-xs font-bold"
                  required
                />
                <input
                  type="text"
                  value={newCatEn}
                  onChange={(e) => setNewCatEn(e.target.value)}
                  placeholder="English (e.g. Pets)"
                  className="hk-input px-2.5 py-1.5 text-xs font-bold"
                />
              </div>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  {CATEGORY_COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setNewCatColor(hex)}
                      className={`w-5 h-5 rounded-full border-2 cursor-pointer ${
                        newCatColor === hex ? 'scale-125' : 'opacity-70'
                      }`}
                      style={{ backgroundColor: hex, borderColor: 'var(--border-color)' }}
                    />
                  ))}
                </div>
                <button
                  type="submit"
                  disabled={savingCat || !newCatZh.trim()}
                  className="hk-btn px-3 py-1.5 text-xs font-black"
                  style={{
                    backgroundColor: 'var(--accent-primary)',
                    color: 'var(--accent-primary-text)',
                  }}
                >
                  + {lang === 'zh' ? '新增分類' : 'Add Category'}
                </button>
              </div>
            </form>

            {/* Category List */}
            <div className="space-y-1.5">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className={`flex items-center justify-between px-3 py-2 rounded-xl border ${
                    cat.isArchived ? 'opacity-50' : ''
                  }`}
                  style={{
                    backgroundColor: 'var(--bg-card-subtle)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-white"
                      style={{ backgroundColor: cat.colorHex }}
                    >
                      <CategoryIcon iconKey={cat.iconKey} className="w-3.5 h-3.5" />
                    </span>
                    <div>
                      <p className="text-xs font-black">
                        {cat.nameZh} <span className="opacity-65">/ {cat.nameEn}</span>
                      </p>
                      <p className="text-[10px] font-bold" style={{ color: 'var(--text-muted)' }}>
                        {cat.type === 'expense' ? t.expense : t.income}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onToggleArchiveCategory(cat.id, !cat.isArchived)}
                    className="text-[11px] font-bold px-2.5 py-1 rounded-lg border inline-flex items-center gap-1 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <Archive className="w-3 h-3" />
                    {cat.isArchived
                      ? lang === 'zh'
                        ? '恢復'
                        : 'Restore'
                      : lang === 'zh'
                        ? '封存'
                        : 'Archive'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
