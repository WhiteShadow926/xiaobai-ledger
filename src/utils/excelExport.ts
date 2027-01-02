import * as XLSX from 'xlsx';
import { getPaymentLabel } from '../data/hkPreset';
import type { Lang, Transaction } from '../types/ledger';

export interface ExcelExportOptions {
  transactions: Transaction[];
  monthlyBudget: number;
  lang: Lang;
  rangeLabel: string;
  userName: string;
}

function applyCurrencyFormat(ws: XLSX.WorkSheet, colIndices: number[], startRow: number, endRow: number): void {
  for (let r = startRow; r <= endRow; r += 1) {
    for (const c of colIndices) {
      const ref = XLSX.utils.encode_cell({ r, c });
      const cell = ws[ref];
      if (cell && typeof cell.v === 'number') {
        cell.t = 'n';
        cell.z = '"HK$"#,##0.00';
      }
    }
  }
}

function applyPercentFormat(ws: XLSX.WorkSheet, colIndex: number, startRow: number, endRow: number): void {
  for (let r = startRow; r <= endRow; r += 1) {
    const ref = XLSX.utils.encode_cell({ r, c: colIndex });
    const cell = ws[ref];
    if (cell && typeof cell.v === 'number') {
      cell.t = 'n';
      cell.z = '0.0%';
    }
  }
}

export function exportLedgerToExcel(opts: ExcelExportOptions): void {
  const { transactions, monthlyBudget, lang, rangeLabel, userName } = opts;
  const sorted = [...transactions].sort((a, b) =>
    a.txDate === b.txDate ? b.createdAt.localeCompare(a.createdAt) : b.txDate.localeCompare(a.txDate)
  );

  const wb = XLSX.utils.book_new();
  wb.Props = {
    Title: `小白記賬 XiaoBai HK Ledger (${rangeLabel})`,
    Author: userName || '小白記賬',
    CreatedDate: new Date(),
  };

  // ==========================================================================
  // Sheet 1: 收支明細 (Detailed Transactions)
  // ==========================================================================
  const txHeaders =
    lang === 'zh'
      ? ['日期', '類型', '分類 (中文)', '分類 (EN)', '項目說明', '金額 (HKD)', '付款方式', '記賬方式', '原始對話/語音', '備註']
      : ['Date', 'Type', 'Category (ZH)', 'Category (EN)', 'Description', 'Amount (HKD)', 'Payment Method', 'Input Mode', 'Raw Input', 'Notes'];

  const txRows: (string | number)[][] = [
    txHeaders,
    ...sorted.map((tx) => [
      tx.txDate,
      tx.type === 'income' ? (lang === 'zh' ? '收入' : 'Income') : lang === 'zh' ? '支出' : 'Expense',
      tx.categoryNameZh,
      tx.categoryNameEn,
      tx.description,
      tx.type === 'income' ? tx.amount : -tx.amount,
      getPaymentLabel(tx.paymentMethod, lang),
      tx.inputMode === 'voice'
        ? lang === 'zh'
          ? '語音'
          : 'Voice'
        : tx.inputMode === 'webhook'
          ? lang === 'zh'
            ? '手機自動'
            : 'Auto-Tap'
          : tx.inputMode === 'screenshot'
            ? lang === 'zh'
              ? '截圖'
              : 'Screenshot'
            : tx.inputMode === 'chat'
              ? lang === 'zh'
                ? '對話'
                : 'Chat'
              : lang === 'zh'
                ? '手動'
                : 'Manual',
      tx.rawInput || '',
      tx.notes || '',
    ]),
  ];

  const totalExpense = sorted.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const totalIncome = sorted.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);

  txRows.push([
    lang === 'zh' ? '合計 (淨結餘)' : 'NET TOTAL',
    '',
    '',
    '',
    lang === 'zh' ? `共 ${sorted.length} 筆紀錄` : `${sorted.length} records`,
    Math.round((totalIncome - totalExpense) * 100) / 100,
    '',
    '',
    '',
    '',
  ]);

  const wsTx = XLSX.utils.aoa_to_sheet(txRows);
  wsTx['!cols'] = [
    { wch: 13 },
    { wch: 10 },
    { wch: 14 },
    { wch: 16 },
    { wch: 28 },
    { wch: 15 },
    { wch: 14 },
    { wch: 10 },
    { wch: 36 },
    { wch: 20 },
  ];
  wsTx['!autofilter'] = { ref: `A1:J${Math.max(2, sorted.length + 1)}` };
  applyCurrencyFormat(wsTx, [5], 1, txRows.length - 1);
  XLSX.utils.book_append_sheet(wb, wsTx, lang === 'zh' ? '收支明細' : 'Transactions');

  // ==========================================================================
  // Sheet 2: 分類統計 (Category Summary)
  // ==========================================================================
  const catMap = new Map<
    string,
    { type: 'expense' | 'income'; nameZh: string; nameEn: string; total: number; count: number }
  >();
  for (const tx of sorted) {
    const key = `${tx.type}::${tx.categorySlug}`;
    const existing = catMap.get(key) || {
      type: tx.type,
      nameZh: tx.categoryNameZh,
      nameEn: tx.categoryNameEn,
      total: 0,
      count: 0,
    };
    existing.total += tx.amount;
    existing.count += 1;
    catMap.set(key, existing);
  }

  const catSummaryRows: (string | number)[][] = [
    lang === 'zh'
      ? ['類型', '分類 (中文)', '分類 (EN)', '筆數', '總金額 (HKD)', '平均每筆 (HKD)', '佔比']
      : ['Type', 'Category (ZH)', 'Category (EN)', 'Count', 'Total (HKD)', 'Avg / Tx (HKD)', 'Share %'],
  ];

  const grouped = [...catMap.values()].sort((a, b) => {
    if (a.type !== b.type) return a.type === 'expense' ? -1 : 1;
    return b.total - a.total;
  });

  for (const row of grouped) {
    const denom = row.type === 'expense' ? totalExpense : totalIncome;
    catSummaryRows.push([
      row.type === 'expense' ? (lang === 'zh' ? '支出' : 'Expense') : lang === 'zh' ? '收入' : 'Income',
      row.nameZh,
      row.nameEn,
      row.count,
      Math.round(row.total * 100) / 100,
      Math.round((row.total / Math.max(1, row.count)) * 100) / 100,
      denom > 0 ? row.total / denom : 0,
    ]);
  }

  catSummaryRows.push([]);
  catSummaryRows.push([
    lang === 'zh' ? '總支出' : 'Total Expense',
    '',
    '',
    sorted.filter((t) => t.type === 'expense').length,
    Math.round(totalExpense * 100) / 100,
    '',
    1,
  ]);
  catSummaryRows.push([
    lang === 'zh' ? '總收入' : 'Total Income',
    '',
    '',
    sorted.filter((t) => t.type === 'income').length,
    Math.round(totalIncome * 100) / 100,
    '',
    1,
  ]);
  catSummaryRows.push([
    lang === 'zh' ? '淨結餘' : 'Net Balance',
    '',
    '',
    sorted.length,
    Math.round((totalIncome - totalExpense) * 100) / 100,
    '',
    '',
  ]);

  const wsCat = XLSX.utils.aoa_to_sheet(catSummaryRows);
  wsCat['!cols'] = [
    { wch: 14 },
    { wch: 16 },
    { wch: 18 },
    { wch: 10 },
    { wch: 16 },
    { wch: 16 },
    { wch: 12 },
  ];
  applyCurrencyFormat(wsCat, [4, 5], 1, catSummaryRows.length - 1);
  applyPercentFormat(wsCat, 6, 1, catSummaryRows.length - 1);
  XLSX.utils.book_append_sheet(wb, wsCat, lang === 'zh' ? '分類統計' : 'Category Summary');

  // ==========================================================================
  // Sheet 3: 月度總覽 (Monthly Overview)
  // ==========================================================================
  const monthMap = new Map<
    string,
    { income: number; expense: number; count: number; catSpend: Map<string, number> }
  >();
  for (const tx of sorted) {
    const ym = tx.txDate.slice(0, 7);
    const bucket = monthMap.get(ym) || {
      income: 0,
      expense: 0,
      count: 0,
      catSpend: new Map<string, number>(),
    };
    bucket.count += 1;
    if (tx.type === 'income') {
      bucket.income += tx.amount;
    } else {
      bucket.expense += tx.amount;
      const catLabel = lang === 'zh' ? tx.categoryNameZh : tx.categoryNameEn;
      bucket.catSpend.set(catLabel, (bucket.catSpend.get(catLabel) || 0) + tx.amount);
    }
    monthMap.set(ym, bucket);
  }

  const monthRows: (string | number)[][] = [
    lang === 'zh'
      ? ['月份', '總收入 (HKD)', '總支出 (HKD)', '淨結餘 (HKD)', '月度預算 (HKD)', '預算剩餘 (HKD)', '筆數', '最大支出分類']
      : ['Month', 'Income (HKD)', 'Expense (HKD)', 'Net Savings (HKD)', 'Budget (HKD)', 'Budget Left (HKD)', 'Count', 'Top Category'],
  ];

  const months = [...monthMap.keys()].sort((a, b) => b.localeCompare(a));
  for (const ym of months) {
    const m = monthMap.get(ym)!;
    let topCat = '-';
    let topVal = -1;
    for (const [label, val] of m.catSpend.entries()) {
      if (val > topVal) {
        topVal = val;
        topCat = label;
      }
    }
    monthRows.push([
      ym,
      Math.round(m.income * 100) / 100,
      Math.round(m.expense * 100) / 100,
      Math.round((m.income - m.expense) * 100) / 100,
      Math.round(monthlyBudget * 100) / 100,
      Math.round((monthlyBudget - m.expense) * 100) / 100,
      m.count,
      topCat,
    ]);
  }

  const wsMonth = XLSX.utils.aoa_to_sheet(monthRows);
  wsMonth['!cols'] = [
    { wch: 12 },
    { wch: 15 },
    { wch: 15 },
    { wch: 15 },
    { wch: 15 },
    { wch: 15 },
    { wch: 10 },
    { wch: 18 },
  ];
  applyCurrencyFormat(wsMonth, [1, 2, 3, 4, 5], 1, monthRows.length - 1);
  XLSX.utils.book_append_sheet(wb, wsMonth, lang === 'zh' ? '月度總覽' : 'Monthly Overview');

  const safeRange = rangeLabel.replace(/[^0-9A-Za-z_-]/g, '_');
  XLSX.writeFile(wb, `XiaoBai_Ledger_${safeRange}.xlsx`);
}
