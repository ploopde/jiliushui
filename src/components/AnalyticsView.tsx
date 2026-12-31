import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Printer, RefreshCw } from 'lucide-react';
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

interface AnalyticsViewProps {
  transactions: TransactionRecord[];
  summaries: PeriodSummaryRecord[];
  settings: HouseholdSettings;
  localMode?: boolean;
  onSaveSummary: (payload: {
    periodKey: string;
    periodType: SummaryPeriodType;
    headline: string;
    overview: string;
    highlights: string[];
    suggestions: string[];
  }) => Promise<void>;
}

export function AnalyticsView({
  transactions,
  summaries,
  settings,
  localMode = false,
  onSaveSummary,
}: AnalyticsViewProps) {
  const now = new Date();
  const [periodType, setPeriodType] = useState<PeriodType>('quarter');
  const [year, setYear] = useState<number>(now.getFullYear());
  const [subIndex, setSubIndex] = useState<number>(() => {
    const q = Math.floor(now.getMonth() / 3) + 1;
    return q;
  });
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

  const stats = useMemo(() => {
    const curRows = transactions.filter((t) => t.date >= range.start && t.date <= range.end);
    const prevRows = transactions.filter((t) => t.date >= range.prevStart && t.date <= range.prevEnd);

    let income = 0;
    let expense = 0;
    let publicExp = 0;
    let privateExp = 0;
    const expCatMap = new Map<string, number>();
    const incCatMap = new Map<string, number>();
    const memberMap = new Map<string, number>();
    const monthBucket = new Map<number, { income: number; expense: number }>();

    for (const m of range.months) {
      monthBucket.set(m, { income: 0, expense: 0 });
    }

    for (const t of curRows) {
      const mNum = Number(t.date.slice(5, 7));
      const b = monthBucket.get(mNum) || { income: 0, expense: 0 };
      if (t.type === 'income') {
        income += t.amount;
        b.income += t.amount;
        incCatMap.set(t.category, (incCatMap.get(t.category) || 0) + t.amount);
      } else {
        expense += t.amount;
        b.expense += t.amount;
        if (t.scope === 'public') publicExp += t.amount;
        else privateExp += t.amount;
        expCatMap.set(t.category, (expCatMap.get(t.category) || 0) + t.amount);
        memberMap.set(t.member, (memberMap.get(t.member) || 0) + t.amount);
      }
      monthBucket.set(mNum, b);
    }

    let prevIncome = 0;
    let prevExpense = 0;
    for (const t of prevRows) {
      if (t.type === 'income') prevIncome += t.amount;
      else prevExpense += t.amount;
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
        结余: Math.round((b.income - b.expense) * 100) / 100,
      };
    });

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
      publicExp,
      privateExp,
      expCats: toSortedList(expCatMap, expense),
      incCats: toSortedList(incCatMap, income),
      members: toSortedList(memberMap, expense),
      monthlySeries,
      notableNotes,
    };
  }, [transactions, range]);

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
      if (!resp.ok) {
        throw new Error(data.error || '生成复盘小结失败。');
      }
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

  const deltaLabel = (cur: number, prev: number) => {
    if (prev <= 0) return '上期无记录';
    const diff = cur - prev;
    const pct = Math.round((diff / prev) * 100);
    if (pct === 0) return '与上期持平';
    return `${pct > 0 ? '较上期上升' : '较上期下降'} ${Math.abs(pct)}%`;
  };

  return (
    <div className="space-y-6">
      {/* Period Selector */}
      <section className="bg-white border border-[#E4E8E2] rounded-2xl p-4 sm:p-5 space-y-3.5 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center p-1 bg-[#EAEFEA] rounded-xl overflow-x-auto max-w-full">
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
                    ? 'bg-white text-[#17201C] shadow-xs'
                    : 'text-[#5D6963] hover:text-[#17201C]'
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
              className="min-h-[38px] px-3 rounded-lg border border-[#D5DBD2] bg-white text-sm tabular-nums text-[#17201C] outline-none"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}年
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => exportTransactionsToCsv(stats.rows, `家流水-${range.periodKey}.csv`)}
              disabled={stats.rows.length === 0}
              className="min-h-[38px] px-3 rounded-lg border border-[#D5DBD2] bg-white text-xs font-medium text-[#3E4944] hover:bg-[#F7F8F6] flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              导出
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden sm:flex min-h-[38px] px-3 rounded-lg border border-[#D5DBD2] bg-white text-xs font-medium text-[#3E4944] hover:bg-[#F7F8F6] items-center gap-1.5 whitespace-nowrap cursor-pointer"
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
                className={`min-h-[36px] px-4 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  subIndex === q
                    ? 'bg-[#EAF3EF] border-[#1F6E54] text-[#1F6E54]'
                    : 'bg-white border-[#E4E8E2] text-[#5D6963] hover:text-[#17201C]'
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
                className={`min-h-[36px] px-4 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  subIndex === idx
                    ? 'bg-[#EAF3EF] border-[#1F6E54] text-[#1F6E54]'
                    : 'bg-white border-[#E4E8E2] text-[#5D6963] hover:text-[#17201C]'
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
                    ? 'bg-[#EAF3EF] border-[#1F6E54] text-[#1F6E54]'
                    : 'bg-white border-[#E4E8E2] text-[#5D6963] hover:text-[#17201C]'
                }`}
              >
                {m}月
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 4-column KPI summary strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-[#E4E8E2] rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[#5D6963]">{range.label}收入</p>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold tabular-nums text-[#1F6E54] truncate">
            {formatMoney(stats.income, settings.hideAmounts)}
          </p>
          <p className="mt-1 text-xs text-[#5D6963]">{deltaLabel(stats.income, stats.prevIncome)}</p>
        </div>
        <div className="bg-white border border-[#E4E8E2] rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[#5D6963]">{range.label}支出</p>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold tabular-nums text-[#17201C] truncate">
            {formatMoney(stats.expense, settings.hideAmounts)}
          </p>
          <p className="mt-1 text-xs text-[#5D6963]">{deltaLabel(stats.expense, stats.prevExpense)}</p>
        </div>
        <div className="bg-white border border-[#E4E8E2] rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[#5D6963]">期间净结余</p>
          <p
            className={`mt-1.5 text-xl sm:text-2xl font-bold tabular-nums truncate ${
              stats.net >= 0 ? 'text-[#1F6E54]' : 'text-[#B42318]'
            }`}
          >
            {formatMoney(stats.net, settings.hideAmounts)}
          </p>
          <p className="mt-1 text-xs text-[#5D6963] tabular-nums">共 {stats.rows.length} 笔流水</p>
        </div>
        <div className="bg-white border border-[#E4E8E2] rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[#5D6963]">家庭结余率</p>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold tabular-nums text-[#17201C]">
            {settings.hideAmounts ? '***' : `${stats.savingsRate.toFixed(1)}%`}
          </p>
          <p className="mt-1 text-xs text-[#5D6963]">
            公账 {stats.expense > 0 ? Math.round((stats.publicExp / stats.expense) * 100) : 0}%
          </p>
        </div>
      </section>

      {/* Quarterly / Semi-Annual / Annual Review Summary Card */}
      {periodType !== 'month' && (
        <section className="bg-white border border-[#E4E8E2] rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <h2 className="text-base font-semibold text-[#17201C]">
                {range.label}
                {periodType === 'quarter' ? '分析小结' : periodType === 'half' ? '半年度小结' : '年度总复盘'}
              </h2>
              <p className="text-xs text-[#5D6963] mt-0.5">
                结合本周期收支结构、环比变化和你的备注自动梳理并保存
              </p>
            </div>
            <button
              type="button"
              disabled={generating || stats.rows.length === 0}
              onClick={handleGenerateSummary}
              className="min-h-[40px] px-4 rounded-xl bg-[#1F6E54] text-white text-xs sm:text-sm font-medium hover:bg-[#185742] flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap no-print"
            >
              <RefreshCw className={`w-4 h-4 ${generating ? 'animate-spin' : ''}`} />
              {generating ? '正在生成…' : savedSummary ? '重新生成小结' : '生成本期复盘'}
            </button>
          </div>

          {genError && (
            <p className="mb-3 text-xs text-[#B42318] bg-[#FEF3F2] border border-[#FECDCA] rounded-lg px-3 py-2">
              {genError}
            </p>
          )}

          {savedSummary ? (
            <div className="space-y-4 pt-2 border-t border-[#EFF2ED]">
              <div>
                <h3 className="text-base font-semibold text-[#1F6E54]">{savedSummary.headline}</h3>
                <p className="mt-2 text-sm text-[#3E4944] leading-relaxed">
                  {savedSummary.overview}
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <div>
                  <h4 className="text-xs font-semibold text-[#17201C] mb-2">关键观察</h4>
                  <ul className="space-y-1.5 text-sm text-[#3E4944]">
                    {savedSummary.highlights.map((h, i) => (
                      <li key={i} className="leading-relaxed">
                        {i + 1}. {h}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-[#17201C] mb-2">生活优化建议</h4>
                  <ul className="space-y-1.5 text-sm text-[#3E4944]">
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
            <p className="text-sm text-[#5D6963] pt-2 border-t border-[#EFF2ED]">
              {stats.rows.length === 0
                ? '本周期暂无流水数据，记账后再点击生成复盘。'
                : '点击右上角“生成本期复盘”，为你总结本季/半年/全年的收支亮点与实用建议。'}
            </p>
          )}
        </section>
      )}

      {/* Trend chart */}
      {range.months.length > 1 && (
        <section className="bg-white border border-[#E4E8E2] rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-[#17201C]">月度收支趋势</h2>
            <div className="flex items-center gap-4 text-xs text-[#5D6963]">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#1F6E54]" />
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
                <CartesianGrid strokeDasharray="3 3" stroke="#EFF2ED" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#5D6963', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fill: '#5D6963', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => (settings.hideAmounts ? '*' : `${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`)}
                />
                <Tooltip
                  formatter={(value: unknown) =>
                    settings.hideAmounts ? '¥ ****' : `¥${Number(value).toLocaleString('zh-CN')}`
                  }
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E4E8E2',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="收入" fill="#1F6E54" radius={[6, 6, 0, 0]} maxBarSize={28} />
                <Bar dataKey="支出" fill="#D97706" radius={[6, 6, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Breakdown grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Expense Categories */}
        <section className="bg-white border border-[#E4E8E2] rounded-2xl p-5">
          <h2 className="text-base font-semibold text-[#17201C] mb-4">支出类别排行</h2>
          {stats.expCats.length === 0 ? (
            <p className="text-sm text-[#5D6963]">本周期暂无支出记录。</p>
          ) : (
            <div className="space-y-3">
              {stats.expCats.map((cat) => (
                <div key={cat.name}>
                  <div className="flex items-center justify-between text-sm mb-1">
                    <span className="text-[#17201C] font-medium">{cat.name}</span>
                    <span className="tabular-nums text-[#3E4944]">
                      {formatMoney(cat.value, settings.hideAmounts)}{' '}
                      <span className="text-xs text-[#5D6963] ml-1">{cat.percent}%</span>
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#F1F3EF] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#D97706]"
                      style={{ width: `${Math.max(2, cat.percent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Income Categories & Members */}
        <div className="space-y-6">
          <section className="bg-white border border-[#E4E8E2] rounded-2xl p-5">
            <h2 className="text-base font-semibold text-[#17201C] mb-4">收入来源构成</h2>
            {stats.incCats.length === 0 ? (
              <p className="text-sm text-[#5D6963]">本周期暂无收入记录。</p>
            ) : (
              <div className="space-y-3">
                {stats.incCats.map((cat) => (
                  <div key={cat.name}>
                    <div className="flex items-center justify-between text-sm mb-1">
                      <span className="text-[#17201C] font-medium">{cat.name}</span>
                      <span className="tabular-nums text-[#1F6E54]">
                        {formatMoney(cat.value, settings.hideAmounts)}{' '}
                        <span className="text-xs text-[#5D6963] ml-1">{cat.percent}%</span>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#F1F3EF] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#1F6E54]"
                        style={{ width: `${Math.max(2, cat.percent)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-white border border-[#E4E8E2] rounded-2xl p-5">
            <h2 className="text-base font-semibold text-[#17201C] mb-4">成员支出占比</h2>
            {stats.members.length === 0 ? (
              <p className="text-sm text-[#5D6963]">本周期暂无成员支出数据。</p>
            ) : (
              <div className="divide-y divide-[#EFF2ED]">
                {stats.members.map((m) => (
                  <div key={m.name} className="py-2.5 flex items-center justify-between text-sm">
                    <span className="text-[#17201C] font-medium">{m.name}</span>
                    <span className="tabular-nums text-[#3E4944]">
                      {formatMoney(m.value, settings.hideAmounts)}{' '}
                      <span className="text-xs text-[#5D6963] ml-1">{m.percent}%</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
