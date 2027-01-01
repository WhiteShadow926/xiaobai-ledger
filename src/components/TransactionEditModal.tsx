import React, { useState } from 'react';
import { X } from 'lucide-react';
import { getHkTodayIso, PAYMENT_METHODS } from '../data/hkPreset';
import type {
  Category,
  Lang,
  PaymentMethodId,
  Transaction,
  TransactionType,
} from '../types/ledger';
import { CategoryIcon } from './HkIcons';

interface TransactionEditModalProps {
  lang: Lang;
  categories: Category[];
  initial?: Transaction | null;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    type: TransactionType;
    category: Category;
    amount: number;
    description: string;
    paymentMethod: PaymentMethodId;
    txDate: string;
    notes: string;
  }) => void;
}

export function TransactionEditModal({
  lang,
  categories,
  initial,
  onClose,
  onSave,
}: TransactionEditModalProps) {
  const [type, setType] = useState<TransactionType>(initial?.type ?? 'expense');
  const activeCategories = categories.filter((c) => c.type === type && !c.isArchived);
  const initialCat =
    categories.find((c) => c.slug === initial?.categorySlug && c.type === type) ||
    activeCategories[0] ||
    categories[0];

  const [selectedSlug, setSelectedSlug] = useState<string>(initialCat?.slug || 'food');
  const [amount, setAmount] = useState<string>(initial ? String(initial.amount) : '');
  const [description, setDescription] = useState<string>(initial?.description ?? '');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodId>(
    initial?.paymentMethod ?? 'octopus'
  );
  const [txDate, setTxDate] = useState<string>(initial?.txDate ?? getHkTodayIso());
  const [notes, setNotes] = useState<string>(initial?.notes ?? '');

  function handleTypeSwitch(nextType: TransactionType) {
    setType(nextType);
    const first = categories.find((c) => c.type === nextType && !c.isArchived);
    if (first) setSelectedSlug(first.slug);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) return;

    const chosenCategory =
      categories.find((c) => c.slug === selectedSlug && c.type === type) ||
      activeCategories[0] ||
      categories[0];
    if (!chosenCategory) return;

    onSave({
      id: initial?.id,
      type,
      category: chosenCategory,
      amount: Math.round(parsedAmount * 100) / 100,
      description:
        description.trim() || (lang === 'zh' ? chosenCategory.nameZh : chosenCategory.nameEn),
      paymentMethod,
      txDate,
      notes: notes.trim(),
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="hk-card-lg w-full max-w-md max-h-[90dvh] overflow-y-auto p-5 animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-black">
            {initial
              ? lang === 'zh'
                ? '編輯賬目'
                : 'Edit Transaction'
              : lang === 'zh'
                ? '手動記一筆'
                : 'Manual Entry'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:opacity-80 cursor-pointer"
            style={{ backgroundColor: 'var(--bg-card-subtle)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Expense / Income Toggle */}
          <div
            className="grid grid-cols-2 gap-2 p-1 rounded-xl"
            style={{ backgroundColor: 'var(--bg-card-subtle)', border: '1.5px solid var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => handleTypeSwitch('expense')}
              className="py-2 rounded-lg text-sm font-black cursor-pointer"
              style={{
                backgroundColor: type === 'expense' ? 'var(--accent-danger)' : 'transparent',
                color: type === 'expense' ? '#FFFFFF' : 'var(--text-muted)',
              }}
            >
              {lang === 'zh' ? '支出 Expense' : 'Expense'}
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch('income')}
              className="py-2 rounded-lg text-sm font-black cursor-pointer"
              style={{
                backgroundColor: type === 'income' ? 'var(--accent-primary)' : 'transparent',
                color: type === 'income' ? 'var(--accent-primary-text)' : 'var(--text-muted)',
              }}
            >
              {lang === 'zh' ? '收入 Income' : 'Income'}
            </button>
          </div>

          {/* Amount + Date */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold mb-1">
                {lang === 'zh' ? '金額 (HK$)' : 'Amount (HK$)'}
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="45.00"
                className="hk-input w-full px-3 py-2 text-base font-black"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">
                {lang === 'zh' ? '日期' : 'Date'}
              </label>
              <input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="hk-input w-full px-3 py-2 text-sm font-bold"
                required
              />
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-bold mb-1">
              {lang === 'zh' ? '項目說明' : 'Description'}
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={lang === 'zh' ? '例如：茶記午餐 / 搭港鐵' : 'e.g. Lunch / MTR'}
              className="hk-input w-full px-3 py-2 text-sm font-medium"
              required
            />
          </div>

          {/* Categories Grid */}
          <div>
            <label className="block text-xs font-bold mb-1.5">
              {lang === 'zh' ? '分類' : 'Category'}
            </label>
            <div className="grid grid-cols-3 gap-1.5 max-h-40 overflow-y-auto pr-1">
              {activeCategories.map((cat) => {
                const active = cat.slug === selectedSlug;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedSlug(cat.slug)}
                    className="flex items-center gap-1.5 px-2 py-2 rounded-lg text-xs font-bold border text-left transition cursor-pointer"
                    style={{
                      backgroundColor: active ? cat.colorHex : 'var(--bg-card-subtle)',
                      color: active ? '#FFFFFF' : 'var(--text-main)',
                      borderColor: active ? 'var(--border-color)' : 'var(--border-subtle)',
                    }}
                  >
                    <CategoryIcon iconKey={cat.iconKey} className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{lang === 'zh' ? cat.nameZh : cat.nameEn}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* HK Payment Methods */}
          <div>
            <label className="block text-xs font-bold mb-1.5">
              {lang === 'zh' ? '付款方式' : 'Payment Method'}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {PAYMENT_METHODS.map((pm) => {
                const active = pm.id === paymentMethod;
                return (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => setPaymentMethod(pm.id)}
                    className="px-2.5 py-1 rounded-full text-xs font-bold border transition cursor-pointer"
                    style={{
                      backgroundColor: active ? pm.badgeColor : 'var(--bg-card-subtle)',
                      color: active ? '#FFFFFF' : 'var(--text-main)',
                      borderColor: active ? 'var(--border-color)' : 'var(--border-subtle)',
                    }}
                  >
                    {lang === 'zh' ? pm.nameZh : pm.nameEn}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-bold mb-1">
              {lang === 'zh' ? '備註 (選填)' : 'Notes (optional)'}
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={lang === 'zh' ? '例如：同朋友AA制' : 'e.g. Split bill'}
              className="hk-input w-full px-3 py-2 text-sm"
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="hk-btn flex-1 py-2.5 text-sm font-bold"
              style={{ backgroundColor: 'var(--bg-card-subtle)', color: 'var(--text-main)' }}
            >
              {lang === 'zh' ? '取消' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="hk-btn flex-1 py-2.5 text-sm font-black"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-primary-text)',
              }}
            >
              {lang === 'zh' ? '儲存紀錄' : 'Save Entry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
