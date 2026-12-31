import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Plus,
  Repeat,
  Search,
} from 'lucide-react';
import {
  EntryType,
  HouseholdSettings,
  RecurringBillRecord,
  TransactionRecord,
} from '../types';
import { EMPTY_IMAGE_URL, EXPENSE_CATEGORIES, INCOME_CATEGORIES, SOURCE_LABELS } from '../constants';
import { exportTransactionsToCsv, formatMoney, formatShortDate } from '../lib/format';

interface TransactionListViewProps {
  transactions: TransactionRecord[];
  recurring: RecurringBillRecord[];
  pendingCount: number;
  settings: HouseholdSettings;
  selectedMonth: string; // YYYY-MM
  onChangeMonth: (nextMonth: string) => void;
  onAddNew: () => void;
  onEdit: (tx: TransactionRecord) => void;
  onOpenPending: () => void;
  onPostRecurring: (bill: RecurringBillRecord) => Promise<void>;
  onSeedDemo: () => Promise<void>;
}

function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function TransactionListView({
  transactions,
  recurring,
  pendingCount,
  settings,
  selectedMonth,
  onChangeMonth,
  onAddNew,
  onEdit,
  onOpenPending,
  onPostRecurring,
  onSeedDemo,
}: TransactionListViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | EntryType>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [memberFilter, setMemberFilter] = useState('all');
  const [ledgerFilter, setLedgerFilter] = useState('all');
  const [postingId, setPostingId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const [yearNum, monthNum] = selectedMonth.split('-').map(Number);

  const monthTransactions = useMemo(() => {
    return transactions.filter((t) => t.date.startsWith(selectedMonth));
  }, [transactions, selectedMonth]);

  const monthTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const t of monthTransactions) {
      if (t.type === 'income') income += t.amount;
      else expense += t.amount;
    }
    return {
      income,
      expense,
      net: income - expense,
    };
  }, [monthTransactions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthTransactions
      .filter((t) => {
        if (typeFilter !== 'all' && t.type !== typeFilter) return false;
        if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
        if (memberFilter !== 'all' && t.member !== memberFilter) return false;
        if (ledgerFilter !== 'all' && t.ledger !== ledgerFilter) return false;
        if (q) {
          const hay = `${t.title} ${t.category} ${t.note} ${t.member} ${t.ledger}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : -1));
  }, [monthTransactions, search, typeFilter, categoryFilter, memberFilter, ledgerFilter]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, { items: TransactionRecord[]; income: number; expense: number }>();
    for (const item of filtered) {
      const existing = map.get(item.date) || { items: [], income: 0, expense: 0 };
      existing.items.push(item);
      if (item.type === 'income') existing.income += item.amount;
      else existing.expense += item.amount;
      map.set(item.date, existing);
    }
    return Array.from(map.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [filtered]);

  const budgetRatio =
    settings.monthlyBudget > 0 ? Math.min(100, (monthTotals.expense / settings.monthlyBudget) * 100) : 0;
  const overBudget = settings.monthlyBudget > 0 && monthTotals.expense > settings.monthlyBudget;

  const dueRecurring = useMemo(
    () => recurring.filter((r) => r.active && r.lastPostedMonth !== selectedMonth),
    [recurring, selectedMonth]
  );

  const availableCategories = useMemo(() => {
    if (typeFilter === 'income') return [...INCOME_CATEGORIES];
    if (typeFilter === 'expense') return [...EXPENSE_CATEGORIES];
    return [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES];
  }, [typeFilter]);

  const handlePostRecurring = async (bill: RecurringBillRecord) => {
    setPostingId(bill.id);
    try {
      await onPostRecurring(bill);
    } finally {
      setPostingId(null);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedDemo();
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Pending auto-capture verification alert */}
      {pendingCount > 0 && (
        <button
          type="button"
          onClick={onOpenPending}
          className="w-full text-left bg-[#FEF6EC] border border-[#F4DFC0] rounded-2xl px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FCEFD9] transition-colors cursor-pointer"
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#92400E]">
              有 {pendingCount} 笔自动捕获账单待你核实
            </p>
            <p className="text-xs text-[#92400E]/80 mt-0.5 truncate">
              核对金额、类别和备注后再正式计入家庭流水
            </p>
          </div>
          <span className="flex items-center gap-1 text-xs font-semibold text-[#92400E] whitespace-nowrap shrink-0">
            去核实 <ArrowRight className="w-4 h-4" />
          </span>
        </button>
      )}

      {/* Main 2-column desktop split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-5 min-w-0">
          {/* Month summary card */}
          <section className="bg-white border border-[#E4E8E2] rounded-2xl p-5">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onChangeMonth(shiftMonth(selectedMonth, -1))}
                  aria-label="上个月"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-[#F1F3EF] text-[#3E4944] transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <h2 className="text-lg font-bold text-[#17201C] tabular-nums px-1 whitespace-nowrap">
                  {yearNum}年{monthNum}月
                </h2>
                <button
                  type="button"
                  onClick={() => onChangeMonth(shiftMonth(selectedMonth, 1))}
                  aria-label="下个月"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-[#F1F3EF] text-[#3E4944] transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
              <span className="text-xs text-[#5D6963] whitespace-nowrap tabular-nums">
                共 {monthTransactions.length} 笔
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3 sm:gap-5 pt-2 border-t border-[#EFF2ED]">
              <div>
                <p className="text-xs text-[#5D6963]">本月收入</p>
                <p className="mt-1 text-lg sm:text-2xl font-bold tabular-nums text-[#1F6E54] truncate">
                  {formatMoney(monthTotals.income, settings.hideAmounts)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#5D6963]">本月支出</p>
                <p className="mt-1 text-lg sm:text-2xl font-bold tabular-nums text-[#17201C] truncate">
                  {formatMoney(monthTotals.expense, settings.hideAmounts)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#5D6963]">本月结余</p>
                <p
                  className={`mt-1 text-lg sm:text-2xl font-bold tabular-nums truncate ${
                    monthTotals.net >= 0 ? 'text-[#1F6E54]' : 'text-[#B42318]'
                  }`}
                >
                  {formatMoney(monthTotals.net, settings.hideAmounts)}
                </p>
              </div>
            </div>

            {settings.monthlyBudget > 0 && (
              <div className="mt-4 pt-3 border-t border-[#EFF2ED]">
                <div className="flex items-center justify-between text-xs text-[#5D6963] mb-1.5">
                  <span>
                    月度支出预算{' '}
                    <span className="tabular-nums text-[#17201C] font-medium">
                      {formatMoney(settings.monthlyBudget, settings.hideAmounts)}
                    </span>
                  </span>
                  <span className={`tabular-nums font-medium ${overBudget ? 'text-[#B42318]' : 'text-[#1F6E54]'}`}>
                    {overBudget
                      ? `已超支 ${formatMoney(monthTotals.expense - settings.monthlyBudget, settings.hideAmounts)}`
                      : `已用 ${budgetRatio.toFixed(0)}%`}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#EFF2ED] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      overBudget ? 'bg-[#B42318]' : budgetRatio >= 80 ? 'bg-[#B45309]' : 'bg-[#1F6E54]'
                    }`}
                    style={{ width: `${Math.min(100, budgetRatio)}%` }}
                  />
                </div>
              </div>
            )}
          </section>

          {/* Search and filters */}
          <section className="space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#5D6963] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                placeholder="搜索事项、类别、备注或成员…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-white border border-[#E4E8E2] focus:border-[#1F6E54] outline-none text-sm text-[#17201C]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center p-1 bg-[#EAEFEA] rounded-lg">
                {(
                  [
                    ['all', '全部'],
                    ['expense', '支出'],
                    ['income', '收入'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setTypeFilter(val);
                      setCategoryFilter('all');
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      typeFilter === val
                        ? 'bg-white text-[#17201C] shadow-xs'
                        : 'text-[#5D6963] hover:text-[#17201C]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="按类别筛选"
                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-white border border-[#E4E8E2] text-xs text-[#17201C] outline-none"
              >
                <option value="all">全部分类</option>
                {availableCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={memberFilter}
                onChange={(e) => setMemberFilter(e.target.value)}
                aria-label="按成员筛选"
                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-white border border-[#E4E8E2] text-xs text-[#17201C] outline-none"
              >
                <option value="all">全部成员</option>
                {settings.members.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>

              <select
                value={ledgerFilter}
                onChange={(e) => setLedgerFilter(e.target.value)}
                aria-label="按账本筛选"
                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-white border border-[#E4E8E2] text-xs text-[#17201C] outline-none"
              >
                <option value="all">全部账本</option>
                {settings.ledgers.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </section>

          {/* Daily grouped transaction list */}
          {groupedByDate.length === 0 ? (
            <section className="bg-white border border-[#E4E8E2] rounded-2xl p-8 text-center">
              <div className="w-36 h-24 mx-auto mb-4 rounded-xl overflow-hidden bg-[#F1F3EF]">
                <img
                  src={EMPTY_IMAGE_URL}
                  alt="整洁的空白记账卡片"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <h3 className="text-base font-semibold text-[#17201C]">
                {transactions.length === 0 ? '还没有流水记录' : '本月暂无符合条件的账目'}
              </h3>
              <p className="mt-1.5 text-sm text-[#5D6963] max-w-sm mx-auto">
                {transactions.length === 0
                  ? '点下方按钮记下第一笔，也可以一键载入示例数据快速体验季度/半年/全年复盘。'
                  : '可以切换月份、放宽筛选条件，或立即记一笔新流水。'}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={onAddNew}
                  className="min-h-[44px] px-5 rounded-xl bg-[#1F6E54] text-white text-sm font-medium hover:bg-[#185742] transition-colors cursor-pointer"
                >
                  记一笔
                </button>
                {transactions.length === 0 && !settings.demoSeeded && (
                  <button
                    type="button"
                    onClick={handleSeed}
                    disabled={seeding}
                    className="min-h-[44px] px-5 rounded-xl bg-white border border-[#D5DBD2] text-[#17201C] text-sm font-medium hover:bg-[#F7F8F6] transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {seeding ? '载入中…' : '载入示例家庭流水'}
                  </button>
                )}
              </div>
            </section>
          ) : (
            <div className="space-y-4">
              {groupedByDate.map(([dateKey, group]) => (
                <section
                  key={dateKey}
                  className="bg-white border border-[#E4E8E2] rounded-2xl overflow-hidden"
                >
                  <div className="px-4 sm:px-5 py-2.5 bg-[#FAFBFA] border-b border-[#EFF2ED] flex items-center justify-between text-xs text-[#5D6963]">
                    <span className="font-medium text-[#3E4944] tabular-nums">
                      {formatShortDate(dateKey)}
                    </span>
                    <div className="flex items-center gap-3 tabular-nums">
                      {group.income > 0 && (
                        <span className="text-[#1F6E54]">
                          收 {formatMoney(group.income, settings.hideAmounts)}
                        </span>
                      )}
                      {group.expense > 0 && (
                        <span>支 {formatMoney(group.expense, settings.hideAmounts)}</span>
                      )}
                    </div>
                  </div>
                  <div className="divide-y divide-[#EFF2ED]">
                    {group.items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onEdit(item)}
                        className="w-full text-left px-4 sm:px-5 py-3.5 hover:bg-[#F9FAF8] active:bg-[#F1F3EF] transition-colors flex items-start justify-between gap-4 cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline gap-2">
                            <span className="text-sm font-medium text-[#17201C] truncate">
                              {item.title}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#5D6963]">
                            <span>{item.category}</span>
                            <span aria-hidden="true">·</span>
                            <span>{item.member}</span>
                            <span aria-hidden="true">·</span>
                            <span>{item.scope === 'public' ? '公账' : '私账'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{SOURCE_LABELS[item.source] || item.source}</span>
                            {item.ledger !== settings.ledgers[0] && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{item.ledger}</span>
                              </>
                            )}
                          </div>
                          {item.note && (
                            <p className="mt-1.5 text-xs text-[#4A5650] line-clamp-2">
                              备注：{item.note}
                            </p>
                          )}
                        </div>
                        <span
                          className={`text-sm sm:text-base font-semibold tabular-nums whitespace-nowrap shrink-0 pt-0.5 ${
                            item.type === 'income' ? 'text-[#1F6E54]' : 'text-[#17201C]'
                          }`}
                        >
                          {item.type === 'income' ? '+' : '-'}
                          {formatMoney(item.amount, settings.hideAmounts)}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>

        {/* Right contextual column on desktop */}
        <aside className="hidden lg:block lg:col-span-4 space-y-5 sticky top-20">
          <div className="bg-white border border-[#E4E8E2] rounded-2xl p-5">
            <h3 className="text-sm font-semibold text-[#17201C]">快捷操作</h3>
            <div className="mt-3 space-y-2.5">
              <button
                type="button"
                onClick={onAddNew}
                className="w-full min-h-[44px] px-4 rounded-xl bg-[#1F6E54] text-white text-sm font-medium flex items-center justify-center gap-2 hover:bg-[#185742] transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                记一笔收支
              </button>
              <button
                type="button"
                onClick={onOpenPending}
                className="w-full min-h-[44px] px-4 rounded-xl bg-[#F7F8F6] border border-[#E4E8E2] text-[#17201C] text-sm font-medium hover:bg-[#EFF2ED] transition-colors cursor-pointer"
              >
                粘贴/拍照识别账单{pendingCount > 0 ? `（${pendingCount} 待核实）` : ''}
              </button>
              <button
                type="button"
                onClick={() => exportTransactionsToCsv(filtered, `家流水-${selectedMonth}.csv`)}
                disabled={filtered.length === 0}
                className="w-full min-h-[42px] px-4 rounded-xl bg-white border border-[#E4E8E2] text-[#3E4944] text-sm font-medium flex items-center justify-center gap-2 hover:bg-[#F7F8F6] transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                导出本月 CSV
              </button>
            </div>
          </div>

          <div className="bg-white border border-[#E4E8E2] rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-[#17201C] flex items-center gap-1.5">
                <Repeat className="w-4 h-4 text-[#1F6E54]" />
                本月待入账固定项
              </h3>
              <span className="text-xs text-[#5D6963] tabular-nums">{dueRecurring.length} 项</span>
            </div>
            {dueRecurring.length === 0 ? (
              <p className="text-xs text-[#5D6963] leading-relaxed">
                本月设定的固定收支已全部入账，可在“家庭设置”中管理房贷、物业、工资等周期账。
              </p>
            ) : (
              <div className="divide-y divide-[#EFF2ED]">
                {dueRecurring.map((bill) => (
                  <div key={bill.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#17201C] truncate">{bill.title}</p>
                      <p className="text-xs text-[#5D6963] tabular-nums">
                        每月{bill.dayOfMonth}日 · {bill.type === 'income' ? '+' : '-'}
                        {formatMoney(bill.amount, settings.hideAmounts)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={postingId === bill.id}
                      onClick={() => handlePostRecurring(bill)}
                      className="min-h-[34px] px-3 rounded-lg bg-[#EAF3EF] text-[#1F6E54] text-xs font-medium hover:bg-[#DCECE5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {postingId === bill.id ? '记入中' : '入账'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
