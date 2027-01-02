import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Download, Hash, Printer, RefreshCw, Target, Wallet } from 'lucide-react';
import {
  HouseholdSettings,
  PeriodSummaryRecord,
  PeriodType,
  SummaryPeriodType,
  TransactionRecord,
} from '../types';
import { FAMILY_TYPE_OPTIONS } from '../constants';
import { exportTransactionsToCsv, formatMoney, getPeriodRange } from '../lib/format';
import { buildLocalPeriodSummary } from '../lib/localParser';
import { isExcludedFromHouseholdStats } from '../lib/categories';
import { extractCounterpartyFromNote } from '../lib/counterpartyMemory';
import { CategoryIcon, getCategoryColor } from './CategoryIcon';

interface AnalyticsViewProps {
  transactions: TransactionRecord[];
  summaries: PeriodSummaryRecord[];
  settings: HouseholdSettings;
  localMode?: boolean;
  onOpenAccounts?: () => void;
  onSaveSummary: (payload: {
    periodKey: string;
    periodType: SummaryPeriodType;
    headline: string;
    overview: string;
    highlights: string[];
    suggestions: string[];
  }) => Promise<void>;
}

function shiftYearInIso(iso: string, deltaYears: number): string {
  const y = Number(iso.slice(0, 4)) + deltaYears;
  return `${y}${iso.slice(4)}`;
}

function getLast12Months(endYear: number, endMonth: number): Array<{ key: string; label: string }> {
  const out: Array<{ key: string; label: string }> = [];
  for (let i = 11; i >= 0; i--) {
    const dt = new Date(endYear, endMonth - 1 - i, 1);
    const y = dt.getFullYear();
    const m = dt.getMonth() + 1;
    out.push({
      key: `${y}-${String(m).padStart(2, '0')}`,
      label: m === 1 || i === 11 ? `${String(y).slice(2)}/${m}月` : `${m}月`,
    });
  }
  return out;
}

export function AnalyticsView({
  transactions,
  summaries,
  settings,
  localMode = false,
  onOpenAccounts,
  onSaveSummary,
}: AnalyticsViewProps) {
  const now = new Date();
  const [periodType, setPeriodType] = useState<PeriodType>('quarter');
  const [year, setYear] = useState<number>(now.getFullYear());
  const [subIndex, setSubIndex] = useState<number>(() => Math.floor(now.getMonth() / 3) + 1);
  const [excludePassThrough, setExcludePassThrough] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');

  const availableYears = useMemo(() => {
    const set = new Set<number>([now.getFullYear(), now.getFullYear() - 1]);
    for (const t of transactions) {
      const y = Number(t.date.slice(0, 4));
      if (Number.isFinite(y) && y > 2000) set.add(y);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [transactions, now]);

  const handlePeriodTypeChange = (next: PeriodType) => {
    setPeriodType(next);
    setGenError('');
    if (next === 'month') setSubIndex(now.getMonth() + 1);
    else if (next === 'quarter') setSubIndex(Math.floor(now.getMonth() / 3) + 1);
    else if (next === 'half') setSubIndex(now.getMonth() < 6 ? 1 : 2);
    else setSubIndex(1);
  };

  const range = useMemo(
    () => getPeriodRange(periodType, year, subIndex),
    [periodType, year, subIndex]
  );

  const effectiveTransactions = useMemo(
    () =>
      transactions.filter(
        (t) => t.type !== 'transfer' && (!excludePassThrough || !isExcludedFromHouseholdStats(t))
      ),
    [transactions, excludePassThrough]
  );

  const excludedCount = useMemo(
    () =>
      transactions.filter(
        (t) => t.date >= range.start && t.date <= range.end && isExcludedFromHouseholdStats(t)
      ).length,
    [transactions, range]
  );

  const stats = useMemo(() => {
    const curRows = effectiveTransactions.filter((t) => t.date >= range.start && t.date <= range.end);
    const prevRows = effectiveTransactions.filter((t) => t.date >= range.prevStart && t.date <= range.prevEnd);
    const yoyStart = shiftYearInIso(range.start, -1);
    const yoyEnd = shiftYearInIso(range.end, -1);
    const yoyRows = effectiveTransactions.filter((t) => t.date >= yoyStart && t.date <= yoyEnd);

    let income = 0;
    let expense = 0;
    let publicExp = 0;
    const expCatMap = new Map<string, number>();
    const incCatMap = new Map<string, number>();
    const expCpMap = new Map<string, number>();
    const incCpMap = new Map<string, number>();
    const memberMap = new Map<string, number>();
    const tagMap = new Map<string, number>();
    const monthBucket = new Map<number, { income: number; expense: number }>();
    const expenseItems: TransactionRecord[] = [];

    for (const m of range.months) {
      monthBucket.set(m, { income: 0, expense: 0 });
    }

    for (const t of curRows) {
      const mNum = Number(t.date.slice(5, 7));
      const b = monthBucket.get(mNum) || { income: 0, expense: 0 };
      const cp = extractCounterpartyFromNote(t.note);
      if (t.type === 'income') {
        income += t.amount;
        b.income += t.amount;
        incCatMap.set(t.category, (incCatMap.get(t.category) || 0) + t.amount);
        if (cp) incCpMap.set(cp, (incCpMap.get(cp) || 0) + t.amount);
      } else if (t.type === 'expense') {
        expense += t.amount;
        b.expense += t.amount;
        expenseItems.push(t);
        if (t.scope === 'public') publicExp += t.amount;
        expCatMap.set(t.category, (expCatMap.get(t.category) || 0) + t.amount);
        memberMap.set(t.member, (memberMap.get(t.member) || 0) + t.amount);
        if (cp) expCpMap.set(cp, (expCpMap.get(cp) || 0) + t.amount);
        if (Array.isArray(t.tags)) {
          for (const tg of t.tags) {
            if (tg && tg.trim()) tagMap.set(tg.trim(), (tagMap.get(tg.trim()) || 0) + t.amount);
          }
        }
      }
      monthBucket.set(mNum, b);
    }

    let prevIncome = 0;
    let prevExpense = 0;
    for (const t of prevRows) {
      if (t.type === 'income') prevIncome += t.amount;
      else if (t.type === 'expense') prevExpense += t.amount;
    }

    let yoyIncome = 0;
    let yoyExpense = 0;
    for (const t of yoyRows) {
      if (t.type === 'income') yoyIncome += t.amount;
      else if (t.type === 'expense') yoyExpense += t.amount;
    }

    const toSortedList = (map: Map<string, number>, total: number) =>
      Array.from(map.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([name, value]) => ({
          name,
          value,
          percent: total > 0 ? Math.round((value / total) * 1000) / 10 : 0,
        }));

    const monthlySeries = range.months.map((m) => {
      const b = monthBucket.get(m) || { income: 0, expense: 0 };
      return {
        label: `${m}月`,
        收入: Math.round(b.income * 100) / 100,
        支出: Math.round(b.expense * 100) / 100,
      };
    });

    // 12-month rolling trend ending at the latest month of the selected period
    const endMonth = range.months[range.months.length - 1] || now.getMonth() + 1;
    const months12 = getLast12Months(year, endMonth);
    const bucket12 = new Map<string, { income: number; expense: number }>();
    for (const mk of months12) bucket12.set(mk.key, { income: 0, expense: 0 });
    for (const t of effectiveTransactions) {
      const mk = t.date.slice(0, 7);
      const b = bucket12.get(mk);
      if (!b) continue;
      if (t.type === 'income') b.income += t.amount;
      else b.expense += t.amount;
    }
    const trend12Series = months12.map((mk) => {
      const b = bucket12.get(mk.key) || { income: 0, expense: 0 };
      return {
        label: mk.label,
        收入: Math.round(b.income * 100) / 100,
        支出: Math.round(b.expense * 100) / 100,
        净结余: Math.round((b.income - b.expense) * 100) / 100,
      };
    });

    // Top-3 large expense anomalies (>= 2x average and >= 200 yuan)
    const avgExpense = expenseItems.length > 0 ? expense / expenseItems.length : 0;
    const anomalyThreshold = Math.max(200, avgExpense * 2);
    const anomalies = expenseItems
      .filter((t) => t.amount >= anomalyThreshold)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 3);

    const notableNotes = curRows
      .filter((t) => t.note.trim().length > 0)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 8)
      .map((t) => `${t.date} ${t.category} ¥${t.amount}: ${t.note}`);

    return {
      rows: curRows,
      income,
      expense,
      net: income - expense,
      savingsRate: income > 0 ? ((income - expense) / income) * 100 : 0,
      prevIncome,
      prevExpense,
      yoyIncome,
      yoyExpense,
      publicExp,
      expCats: toSortedList(expCatMap, expense),
      incCats: toSortedList(incCatMap, income),
      expCounterparties: toSortedList(expCpMap, expense).slice(0, 6),
      incCounterparties: toSortedList(incCpMap, income).slice(0, 6),
      tagTotals: toSortedList(tagMap, expense).slice(0, 10),
      members: toSortedList(memberMap, expense),
      monthlySeries,
      trend12Series,
      avgExpense,
      anomalies,
      notableNotes,
    };
  }, [effectiveTransactions, range, year, now]);

  const categoryBudgetProgress = useMemo(() => {
    const entries = Object.entries(settings.categoryBudgets || {}).filter(
      ([, v]) => Number.isFinite(v) && Number(v) > 0
    );
    if (entries.length === 0) return [];
    const monthsCount = Math.max(1, range.months.length);
    const spentMap = new Map(stats.expCats.map((c) => [c.name, c.value]));
    return entries
      .map(([cat, monthlyLimit]) => {
        const limit = Number(monthlyLimit) * monthsCount;
        const spent = spentMap.get(cat) || 0;
        const percent = limit > 0 ? Math.round((spent / limit) * 100) : 0;
        return { cat, spent, limit, percent, over: spent > limit, warn: spent >= limit * 0.85 };
      })
      .sort((a, b) => b.percent - a.percent);
  }, [settings.categoryBudgets, stats.expCats, range.months.length]);

  const savedSummary = useMemo(
    () => summaries.find((s) => s.periodKey === range.periodKey) || null,
    [summaries, range.periodKey]
  );

  const familyTypeLabel =
    FAMILY_TYPE_OPTIONS.find((o) => o.value === settings.familyType)?.label || '家庭';

  const handleGenerateSummary = async () => {
    if (periodType === 'month') return;
    setGenerating(true);
    setGenError('');
    try {
      if (localMode) {
        const summary = buildLocalPeriodSummary({
          periodLabel: range.label,
          periodType: periodType as SummaryPeriodType,
          incomeTotal: Math.round(stats.income * 100) / 100,
          expenseTotal: Math.round(stats.expense * 100) / 100,
          netSavings: Math.round(stats.net * 100) / 100,
          prevIncome: Math.round(stats.prevIncome * 100) / 100,
          prevExpense: Math.round(stats.prevExpense * 100) / 100,
          expCats: stats.expCats,
          incCats: stats.incCats,
        });
        await onSaveSummary({
          periodKey: range.periodKey,
          periodType: periodType as SummaryPeriodType,
          ...summary,
        });
        return;
      }

      const resp = await fetch('/api/analyze-period', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          periodLabel: range.label,
          periodType,
          familyTypeLabel,
          incomeTotal: Math.round(stats.income * 100) / 100,
          expenseTotal: Math.round(stats.expense * 100) / 100,
          netSavings: Math.round(stats.net * 100) / 100,
          prevIncome: Math.round(stats.prevIncome * 100) / 100,
          prevExpense: Math.round(stats.prevExpense * 100) / 100,
          topExpenseCategories: stats.expCats.slice(0, 8),
          topIncomeCategories: stats.incCats.slice(0, 6),
          memberBreakdown: stats.members.slice(0, 6),
          monthlySeries: stats.monthlySeries,
          notableNotes: stats.notableNotes,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || '生成复盘小结失败。');
      await onSaveSummary({
        periodKey: range.periodKey,
        periodType: periodType as SummaryPeriodType,
        headline: String(data.headline || `${range.label}复盘`),
        overview: String(data.overview || ''),
        highlights: Array.isArray(data.highlights) ? data.highlights : [],
        suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
      });
    } catch (err) {
      setGenError(err instanceof Error ? err.message : '生成复盘小结失败，请稍后重试。');
    } finally {
      setGenerating(false);
    }
  };

  const deltaLabel = (cur: number, prev: number, prefix = '环比') => {
    if (prev <= 0) return `${prefix}暂无`;
    const pct = Math.round(((cur - prev) / prev) * 100);
    if (pct === 0) return `${prefix}持平`;
    return `${prefix} ${pct > 0 ? '↑+' : '↓'}${pct}%`;
  };

  const donutData = stats.expCats.slice(0, 6);

  return (
    <div className="space-y-5">
      {/* Period Selector */}
      <section className="card-elevated rounded-2xl p-4 sm:p-5 space-y-3.5 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center p-1 bg-[#E8ECE6] rounded-xl overflow-x-auto max-w-full">
            {(
              [
                ['month', '月度'],
                ['quarter', '季度分析'],
                ['half', '半年小结'],
                ['year', '全年总结'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => handlePeriodTypeChange(val)}
                className={`px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  periodType === val
                    ? 'bg-white text-[#16211C] shadow-xs'
                    : 'text-[#5F6C66] hover:text-[#16211C]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              aria-label="选择年份"
              className="min-h-[38px] px-3 rounded-xl border border-[#DCE2DA] bg-white text-sm tabular-nums text-[#16211C] outline-none"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}年
                </option>
              ))}
            </select>
            {onOpenAccounts && (
              <button
                type="button"
                onClick={onOpenAccounts}
                className="min-h-[38px] px-3 rounded-xl border border-[#BBD3C7] bg-[#EFF7F3] text-xs font-semibold text-[#146546] flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Wallet className="w-3.5 h-3.5" />
                净资产
              </button>
            )}
            <button
              type="button"
              onClick={() => exportTransactionsToCsv(stats.rows, `家流水-${range.periodKey}.csv`)}
              disabled={stats.rows.length === 0}
              className="min-h-[38px] px-3 rounded-xl border border-[#DCE2DA] bg-white text-xs font-medium text-[#33403A] hover:bg-[#F5F7F4] flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              导出
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden sm:flex min-h-[38px] px-3 rounded-xl border border-[#DCE2DA] bg-white text-xs font-medium text-[#33403A] hover:bg-[#F5F7F4] items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              打印
            </button>
          </div>
        </div>

        {periodType === 'quarter' && (
          <div className="flex flex-wrap gap-2">
            {[1, 2, 3, 4].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setSubIndex(q)}
                className={`min-h-[36px] px-4 rounded-xl text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  subIndex === q
                    ? 'bg-[#E9F4EE] border-[#1B6B50] text-[#1B6B50]'
                    : 'bg-white border-[#E6EAE4] text-[#5F6C66] hover:text-[#16211C]'
                }`}
              >
                第{q}季度（{(q - 1) * 3 + 1}-{q * 3}月）
              </button>
            ))}
          </div>
        )}

        {periodType === 'half' && (
          <div className="flex flex-wrap gap-2">
            {[
              [1, '上半年（1-6月）'],
              [2, '下半年（7-12月）'],
            ].map(([idx, label]) => (
              <button
                key={idx}
                type="button"
                onClick={() => setSubIndex(Number(idx))}
                className={`min-h-[36px] px-4 rounded-xl text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  subIndex === idx
                    ? 'bg-[#E9F4EE] border-[#1B6B50] text-[#1B6B50]'
                    : 'bg-white border-[#E6EAE4] text-[#5F6C66] hover:text-[#16211C]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {periodType === 'month' && (
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setSubIndex(m)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-medium border transition-colors tabular-nums cursor-pointer ${
                  subIndex === m
                    ? 'bg-[#E9F4EE] border-[#1B6B50] text-[#1B6B50]'
                    : 'bg-white border-[#E6EAE4] text-[#5F6C66] hover:text-[#16211C]'
                }`}
              >
                {m}月
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EDF1EC]">
          <label className="inline-flex items-center gap-2 text-xs text-[#44564E] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={excludePassThrough}
              onChange={(e) => setExcludePassThrough(e.target.checked)}
              className="h-4 w-4 rounded accent-[#15805D]"
            />
            <span>剔除已报销 / 已退款 / 借出过账</span>
          </label>
          {excludedCount > 0 && (
            <span className="text-[11px] font-medium text-[#B45309] tabular-nums">
              {excludePassThrough ? `已剔除 ${excludedCount} 笔` : `当前包含 ${excludedCount} 笔`}
            </span>
          )}
        </div>
      </section>

      {/* 2x2 KPI strip with MoM + YoY deltas */}
      <section className="grid grid-cols-2 gap-3">
        <div className="card-elevated rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[#5F6C66]">{range.label}收入</p>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold tabular-nums text-[#1B6B50] truncate">
            {formatMoney(stats.income, settings.hideAmounts)}
          </p>
          <p className="mt-1 text-[11px] text-[#5F6C66] tabular-nums">
            {deltaLabel(stats.income, stats.prevIncome, '环比')}
          </p>
          <p className="text-[11px] text-[#788880] tabular-nums">
            {deltaLabel(stats.income, stats.yoyIncome, '同比')}
          </p>
        </div>
        <div className="card-elevated rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[#5F6C66]">{range.label}支出</p>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold tabular-nums text-[#16211C] truncate">
            {formatMoney(stats.expense, settings.hideAmounts)}
          </p>
          <p className="mt-1 text-[11px] text-[#5F6C66] tabular-nums">
            {deltaLabel(stats.expense, stats.prevExpense, '环比')}
          </p>
          <p className="text-[11px] text-[#788880] tabular-nums">
            {deltaLabel(stats.expense, stats.yoyExpense, '同比')}
          </p>
        </div>
        <div className="card-elevated rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[#5F6C66]">期间净结余</p>
          <p
            className={`mt-1.5 text-xl sm:text-2xl font-bold tabular-nums truncate ${
              stats.net >= 0 ? 'text-[#1B6B50]' : 'text-[#B42318]'
            }`}
          >
            {formatMoney(stats.net, settings.hideAmounts)}
          </p>
          <p className="mt-1 text-xs text-[#5F6C66] tabular-nums">共 {stats.rows.length} 笔流水</p>
        </div>
        <div className="card-elevated rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[#5F6C66]">家庭结余率</p>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold tabular-nums text-[#16211C]">
            {settings.hideAmounts ? '***' : `${stats.savingsRate.toFixed(1)}%`}
          </p>
          <p className="mt-1 text-xs text-[#5F6C66] tabular-nums">
            公账占 {stats.expense > 0 ? Math.round((stats.publicExp / stats.expense) * 100) : 0}%
          </p>
        </div>
      </section>

      {/* Editorial Quarterly / Semi-Annual / Annual Review */}
      {periodType !== 'month' && (
        <section className="hero-ledger-surface rounded-3xl p-5 sm:p-6 text-white">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold">
                {range.label}
                {periodType === 'quarter' ? '分析小结' : periodType === 'half' ? '半年度小结' : '年度总复盘'}
              </h2>
              <p className="text-xs text-white/75 mt-0.5">
                汇总收支结构、环比变化与家庭备注，自动为你梳理一份清晰小结
              </p>
            </div>
            <button
              type="button"
              disabled={generating || stats.rows.length === 0}
              onClick={handleGenerateSummary}
              className="min-h-[40px] px-4 rounded-xl bg-white text-[#1B6B50] text-xs sm:text-sm font-semibold hover:bg-white/95 flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap no-print"
            >
              <RefreshCw className={`w-4 h-4 ${generating ? 'animate-spin' : ''}`} />
              {generating ? '正在生成…' : savedSummary ? '重新生成小结' : '生成本期复盘'}
            </button>
          </div>

          {genError && (
            <p className="mb-3 text-xs text-[#FEE4E2] bg-white/15 rounded-xl px-3.5 py-2">
              {genError}
            </p>
          )}

          {savedSummary ? (
            <div className="space-y-4 pt-3 border-t border-white/15">
              <div>
                <h3 className="text-base font-semibold text-white">{savedSummary.headline}</h3>
                <p className="mt-1.5 text-sm text-white/85 leading-relaxed">{savedSummary.overview}</p>
              </div>
              <div className="grid grid-cols-1 gap-3">
                <div className="bg-white/10 rounded-2xl p-4">
                  <h4 className="text-xs font-semibold text-white/90 mb-2">关键观察</h4>
                  <ul className="space-y-1.5 text-xs sm:text-sm text-white/85">
                    {savedSummary.highlights.map((h, i) => (
                      <li key={i} className="leading-relaxed">
                        {i + 1}. {h}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="bg-white/10 rounded-2xl p-4">
                  <h4 className="text-xs font-semibold text-white/90 mb-2">实用建议</h4>
                  <ul className="space-y-1.5 text-xs sm:text-sm text-white/85">
                    {savedSummary.suggestions.map((s, i) => (
                      <li key={i} className="leading-relaxed">
                        {i + 1}. {s}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-sm text-white/80 pt-3 border-t border-white/15">
              {stats.rows.length === 0
                ? '本周期暂无流水记录，记账后即可一键生成复盘。'
                : '点击右上角“生成本期复盘”，自动总结本季/半年/全年的花钱规律与优化建议。'}
            </p>
          )}
        </section>
      )}

      {/* Charts stack: Bar trend + Donut category share */}
      <div className="grid grid-cols-1 gap-4">
        {range.months.length > 1 && (
          <section className="card-elevated rounded-2xl p-4">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-[#16211C]">月度收支趋势</h2>
              <div className="flex items-center gap-4 text-xs text-[#5F6C66]">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#1B6B50]" />
                  收入
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#D97706]" />
                  支出
                </span>
              </div>
            </div>
            <div className="w-full h-64 sm:h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.monthlySeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EEF1EC" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: '#5F6C66', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fill: '#5F6C66', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) =>
                      settings.hideAmounts ? '*' : `${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`
                    }
                  />
                  <Tooltip
                    formatter={(value: unknown) =>
                      settings.hideAmounts ? '¥ ****' : `¥${Number(value).toLocaleString('zh-CN')}`
                    }
                    contentStyle={{
                      borderRadius: '14px',
                      border: '1px solid #E6EAE4',
                      boxShadow: '0 8px 24px -12px rgba(22,33,28,0.18)',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="收入" fill="#1B6B50" radius={[7, 7, 0, 0]} maxBarSize={26} />
                  <Bar dataKey="支出" fill="#D97706" radius={[7, 7, 0, 0]} maxBarSize={26} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        )}

        <section
          className="card-elevated rounded-2xl p-4"
        >
          <h2 className="text-base font-semibold text-[#16211C] mb-3">支出占比分布</h2>
          {donutData.length === 0 ? (
            <p className="text-sm text-[#5F6C66] py-12 text-center">本周期暂无支出数据</p>
          ) : (
            <div className="flex flex-col items-center">
              <div className="w-full h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={82}
                      paddingAngle={2}
                    >
                      {donutData.map((entry) => (
                        <Cell key={entry.name} fill={getCategoryColor(entry.name)} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: unknown) =>
                        settings.hideAmounts ? '¥ ****' : `¥${Number(value).toLocaleString('zh-CN')}`
                      }
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid #E6EAE4',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="w-full grid grid-cols-2 gap-x-4 gap-y-2 mt-2">
                {donutData.map((d) => (
                  <div key={d.name} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: getCategoryColor(d.name) }}
                      />
                      <span className="text-[#33403A] truncate">{d.name}</span>
                    </span>
                    <span className="tabular-nums text-[#5F6C66] ml-1">{d.percent}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Category ranking with CategoryIcon tiles */}
      <div className="grid grid-cols-1 gap-4">
        <section className="card-elevated rounded-2xl p-5">
          <h2 className="text-base font-semibold text-[#16211C] mb-4">支出类别排行</h2>
          {stats.expCats.length === 0 ? (
            <p className="text-sm text-[#5F6C66]">本周期暂无支出记录。</p>
          ) : (
            <div className="space-y-3.5">
              {stats.expCats.map((cat) => (
                <div key={cat.name} className="flex items-center gap-3">
                  <CategoryIcon category={cat.name} size="sm" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between text-sm mb-1">
                      <span className="text-[#16211C] font-medium truncate">{cat.name}</span>
                      <span className="tabular-nums text-[#33403A] whitespace-nowrap ml-2">
                        {formatMoney(cat.value, settings.hideAmounts)}{' '}
                        <span className="text-xs text-[#5F6C66]">{cat.percent}%</span>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#EEF1EC] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(3, cat.percent)}%`,
                          backgroundColor: getCategoryColor(cat.name),
                        }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="space-y-5">
          <section className="card-elevated rounded-2xl p-5">
            <h2 className="text-base font-semibold text-[#16211C] mb-4">收入来源构成</h2>
            {stats.incCats.length === 0 ? (
              <p className="text-sm text-[#5F6C66]">本周期暂无收入记录。</p>
            ) : (
              <div className="space-y-3.5">
                {stats.incCats.map((cat) => (
                  <div key={cat.name} className="flex items-center gap-3">
                    <CategoryIcon category={cat.name} size="sm" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between text-sm mb-1">
                        <span className="text-[#16211C] font-medium truncate">{cat.name}</span>
                        <span className="tabular-nums text-[#1B6B50] font-medium whitespace-nowrap ml-2">
                          {formatMoney(cat.value, settings.hideAmounts)}{' '}
                          <span className="text-xs text-[#5F6C66]">{cat.percent}%</span>
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#EEF1EC] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#1B6B50]"
                          style={{ width: `${Math.max(3, cat.percent)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card-elevated rounded-2xl p-5">
            <h2 className="text-base font-semibold text-[#16211C] mb-3">成员支出占比</h2>
            {stats.members.length === 0 ? (
              <p className="text-sm text-[#5F6C66]">本周期暂无成员支出数据。</p>
            ) : (
              <div className="divide-y divide-[#F0F3EE]">
                {stats.members.map((m) => (
                  <div key={m.name} className="py-2.5 flex items-center justify-between text-sm">
                    <span className="text-[#16211C] font-medium">{m.name}</span>
                    <span className="tabular-nums text-[#33403A]">
                      {formatMoney(m.value, settings.hideAmounts)}{' '}
                      <span className="text-xs text-[#5F6C66] ml-1">{m.percent}%</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {categoryBudgetProgress.length > 0 && (
            <section className="card-elevated rounded-2xl p-5">
              <div className="flex items-center gap-1.5 mb-3">
                <Target className="w-4 h-4 text-[#15805D]" />
                <h2 className="text-base font-semibold text-[#16211C]">
                  分项预算执行（{range.months.length > 1 ? `按${range.months.length}个月折算` : '本月'}）
                </h2>
              </div>
              <div className="space-y-3">
                {categoryBudgetProgress.map((b) => (
                  <div key={b.cat}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-semibold text-[#1A2B23]">{b.cat}</span>
                      <span
                        className={`tabular-nums font-semibold ${
                          b.over ? 'text-[#B42318]' : b.warn ? 'text-[#B45309]' : 'text-[#146546]'
                        }`}
                      >
                        {formatMoney(b.spent, settings.hideAmounts)} / {formatMoney(b.limit, settings.hideAmounts)}（
                        {b.percent}%）
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#EEF1EC] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          b.over ? 'bg-[#D92D20]' : b.warn ? 'bg-[#D97706]' : 'bg-[#15805D]'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(3, b.percent))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {stats.tagTotals.length > 0 && (
            <section className="card-elevated rounded-2xl p-5">
              <div className="flex items-center gap-1.5 mb-3">
                <Hash className="w-4 h-4 text-[#1D4ED8]" />
                <h2 className="text-base font-semibold text-[#16211C]">自由标签花销排行</h2>
              </div>
              <div className="space-y-2.5">
                {stats.tagTotals.map((tg) => (
                  <div key={tg.name} className="flex items-center justify-between gap-2 text-xs">
                    <span className="px-2 py-0.5 rounded-md bg-[#EBF3EE] text-[#146546] font-semibold">
                      #{tg.name}
                    </span>
                    <div className="flex-1 mx-2 h-1.5 rounded-full bg-[#EEF1EC] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#1D4ED8]"
                        style={{ width: `${Math.max(4, tg.percent)}%` }}
                      />
                    </div>
                    <span className="tabular-nums font-semibold text-[#16211C] whitespace-nowrap">
                      {formatMoney(tg.value, settings.hideAmounts)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* 12-Month Rolling Trend (Bar + Net Balance Line) */}
      <section className="card-elevated rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-base font-semibold text-[#16211C]">近 12 个月收支与净结余趋势</h2>
            <p className="text-[11px] text-[#667870] mt-0.5">跨月跨年一眼看清家庭存钱节奏</p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-[#5F6C66]">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#1B6B50]" />
              收入
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#E08A2E]" />
              支出
            </span>
            <span className="flex items-center gap-1">
              <span className="w-3 h-0.5 bg-[#2563EB]" />
              净结余
            </span>
          </div>
        </div>
        <div className="w-full h-60">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={stats.trend12Series} margin={{ top: 8, right: 6, left: -14, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF1EC" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: '#5F6C66', fontSize: 10 }}
                axisLine={false}
                tickLine={false}
                interval={1}
              />
              <YAxis
                tick={{ fill: '#5F6C66', fontSize: 10 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) =>
                  settings.hideAmounts ? '*' : `${Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`
                }
              />
              <Tooltip
                formatter={(value: unknown) =>
                  settings.hideAmounts ? '¥ ****' : `¥${Number(value).toLocaleString('zh-CN')}`
                }
                contentStyle={{
                  borderRadius: '12px',
                  border: '1px solid #E6EAE4',
                  fontSize: '12px',
                }}
              />
              <Bar dataKey="收入" fill="#1B6B50" radius={[4, 4, 0, 0]} maxBarSize={16} />
              <Bar dataKey="支出" fill="#E08A2E" radius={[4, 4, 0, 0]} maxBarSize={16} />
              <Line
                type="monotone"
                dataKey="净结余"
                stroke="#2563EB"
                strokeWidth={2}
                dot={{ r: 2.5, fill: '#2563EB' }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Top Counterparties extracted from notes */}
      {(stats.incCounterparties.length > 0 || stats.expCounterparties.length > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {stats.incCounterparties.length > 0 && (
            <section className="card-elevated rounded-2xl p-4 sm:p-5">
              <h2 className="text-sm font-semibold text-[#16211C] mb-2.5">主要转入对方单位</h2>
              <div className="divide-y divide-[#F0F3EE]">
                {stats.incCounterparties.map((cp) => (
                  <div key={cp.name} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <span className="truncate text-[#25362E] font-medium">{cp.name}</span>
                    <span className="tabular-nums font-semibold text-[#15805D] whitespace-nowrap">
                      +{formatMoney(cp.value, settings.hideAmounts)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
          {stats.expCounterparties.length > 0 && (
            <section className="card-elevated rounded-2xl p-4 sm:p-5">
              <h2 className="text-sm font-semibold text-[#16211C] mb-2.5">主要转出对方单位</h2>
              <div className="divide-y divide-[#F0F3EE]">
                {stats.expCounterparties.map((cp) => (
                  <div key={cp.name} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <span className="truncate text-[#25362E] font-medium">{cp.name}</span>
                    <span className="tabular-nums font-semibold text-[#16211C] whitespace-nowrap">
                      -{formatMoney(cp.value, settings.hideAmounts)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Large Expense Anomaly Alerts (Top 3) */}
      {stats.anomalies.length > 0 && (
        <section className="rounded-2xl border border-[#F3D7A6] bg-[#FFF9ED] p-4 sm:p-5">
          <div className="flex items-center gap-2 mb-2.5">
            <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0" />
            <h2 className="text-sm font-bold text-[#7C4408]">本期大额异常单笔提醒</h2>
          </div>
          <p className="text-[11px] text-[#8F5B10] mb-2">
            以下支出明显高于本期单笔均值（¥{formatMoney(stats.avgExpense, settings.hideAmounts)}）
          </p>
          <div className="space-y-2">
            {stats.anomalies.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[#EEDBB8] bg-white px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[#1A2B23] truncate">{item.category}</p>
                  <p className="text-[11px] text-[#6B7A72] truncate">
                    {item.date}
                    {item.note ? ` · ${item.note}` : ''}
                  </p>
                </div>
                <span className="text-sm font-bold tabular-nums text-[#C2410C] whitespace-nowrap">
                  -{formatMoney(item.amount, settings.hideAmounts)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
