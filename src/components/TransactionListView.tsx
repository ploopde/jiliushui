import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BellRing,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Download,
  Lock,
  PieChart,
  Plus,
  Repeat,
  Search,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  EntryType,
  HouseholdSettings,
  RecurringBillRecord,
  TransactionRecord,
} from '../types';
import {
  getActiveExpenseCategories,
  getActiveIncomeCategories,
  getReimburseMeta,
} from '../lib/categories';
import { EMPTY_IMAGE_URL, SOURCE_LABELS } from '../constants';
import { exportTransactionsToCsv, formatMoney, formatShortDate } from '../lib/format';
import { extractCounterpartyFromNote } from '../lib/counterpartyMemory';
import { CategoryIcon } from './CategoryIcon';

function formatLedgerNoteWithFlow(item: TransactionRecord): string {
  const raw = (item.note || '').trim();
  if (!raw) return '';
  if (!raw.includes('自动识别')) return raw;
  if (/自动识别\s*[，,]\s*(?:来源|去向)\s*[:：]/.test(raw)) return raw;

  const flowLabel = item.type === 'income' ? '来源' : item.type === 'expense' ? '去向' : '';
  if (!flowLabel) return raw;

  const cp = extractCounterpartyFromNote(raw);
  const parts = raw
    .split(/\s*·\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (cp) {
    const cleaned = parts.filter((p) => !/^(?:对方单位|对方|来源|去向)\s*[:：]/.test(p));
    const idx = cleaned.findIndex((p) => p.includes('自动识别'));
    if (idx >= 0) {
      cleaned[idx] = `自动识别，${flowLabel}：${cp}`;
      return cleaned.join(' · ');
    }
  }

  if (item.source === 'sms') {
    const idx = parts.findIndex((p) => p.includes('自动识别'));
    if (idx >= 0) {
      parts[idx] = `自动识别，${flowLabel}：短信未附对方单位`;
      return parts.join(' · ');
    }
  }

  return raw;
}

interface TransactionListViewProps {
  transactions: TransactionRecord[];
  recurring: RecurringBillRecord[];
  pendingCount: number;
  settings: HouseholdSettings;
  selectedMonth: string;
  initialSearch?: string;
  onClearInitialSearch?: () => void;
  onChangeMonth: (nextMonth: string) => void;
  onAddNew: () => void;
  onEdit: (tx: TransactionRecord) => void;
  onDelete: (id: string) => Promise<void>;
  onBatchDelete: (ids: string[]) => Promise<void>;
  onOpenPending: () => void;
  onOpenAnalytics: () => void;
  onPostRecurring: (bill: RecurringBillRecord) => Promise<void>;
  onSeedDemo: () => Promise<void>;
  onQuickSettleReimburse?: (tx: TransactionRecord) => Promise<void>;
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
  initialSearch,
  onClearInitialSearch,
  onChangeMonth,
  onAddNew,
  onEdit,
  onDelete,
  onBatchDelete,
  onOpenPending,
  onOpenAnalytics,
  onPostRecurring,
  onSeedDemo,
  onQuickSettleReimburse,
}: TransactionListViewProps) {
  const [search, setSearch] = useState(initialSearch || '');
  useEffect(() => {
    if (initialSearch !== undefined && initialSearch !== '') {
      setSearch(initialSearch);
      onClearInitialSearch?.();
    }
  }, [initialSearch, onClearInitialSearch]);
  const [typeFilter, setTypeFilter] = useState<'all' | EntryType>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [memberFilter, setMemberFilter] = useState('all');
  const [ledgerFilter, setLedgerFilter] = useState('all');
  const [tagFilter, setTagFilter] = useState('all');
  const [reimburseOnly, setReimburseOnly] = useState(false);
  const [postingId, setPostingId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [yearNum, monthNum] = selectedMonth.split('-').map(Number);

  const monthTransactions = useMemo(
    () => transactions.filter((t) => t.date.startsWith(selectedMonth)),
    [transactions, selectedMonth]
  );

  const monthTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    const catMap = new Map<string, number>();
    for (const t of monthTransactions) {
      if (t.type === 'transfer') continue;
      if (t.type === 'income') income += t.amount;
      else {
        expense += t.amount;
        catMap.set(t.category, (catMap.get(t.category) || 0) + t.amount);
      }
    }
    const topCats = Array.from(catMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([name, value]) => ({
        name,
        value,
        percent: expense > 0 ? Math.round((value / expense) * 100) : 0,
      }));
    return { income, expense, net: income - expense, topCats };
  }, [monthTransactions]);

  const availableTagsInLedger = useMemo(() => {
    const s = new Set<string>(settings.customTags || []);
    for (const t of transactions) {
      if (Array.isArray(t.tags)) {
        for (const tg of t.tags) if (tg) s.add(tg);
      }
    }
    return Array.from(s);
  }, [transactions, settings.customTags]);

  const openReimburseItems = useMemo(
    () =>
      transactions.filter(
        (t) => t.reimburseStatus === 'reimburse_pending' || t.reimburseStatus === 'lent_pending'
      ),
    [transactions]
  );

  const openReimburseTotal = useMemo(
    () => openReimburseItems.reduce((sum, t) => sum + t.amount, 0),
    [openReimburseItems]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = reimburseOnly ? openReimburseItems : monthTransactions;
    return base
      .filter((t) => {
        if (typeFilter !== 'all' && t.type !== typeFilter) return false;
        if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
        if (memberFilter !== 'all' && t.member !== memberFilter) return false;
        if (ledgerFilter !== 'all' && t.ledger !== ledgerFilter) return false;
        if (tagFilter !== 'all' && !(t.tags || []).includes(tagFilter)) return false;
        if (q) {
          const hay = `${t.title} ${t.category} ${t.subCategory || ''} ${(t.tags || []).join(' ')} ${t.note} ${t.member} ${t.ledger}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : -1));
  }, [
    monthTransactions,
    openReimburseItems,
    reimburseOnly,
    search,
    typeFilter,
    categoryFilter,
    memberFilter,
    ledgerFilter,
    tagFilter,
  ]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, { items: TransactionRecord[]; income: number; expense: number }>();
    for (const item of filtered) {
      const existing = map.get(item.date) || { items: [], income: 0, expense: 0 };
      existing.items.push(item);
      if (item.type === 'income') existing.income += item.amount;
      else if (item.type === 'expense') existing.expense += item.amount;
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
    const inc = getActiveIncomeCategories(settings);
    const exp = getActiveExpenseCategories(settings);
    if (typeFilter === 'transfer') return ['内部转账'];
    if (typeFilter === 'income') return inc;
    if (typeFilter === 'expense') return exp;
    return Array.from(new Set([...exp, ...inc, '内部转账']));
  }, [typeFilter, settings]);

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

  const toggleSelectMode = () => {
    setSelectMode((prev) => {
      const next = !prev;
      setSelectedIds(new Set());
      setConfirmBatchDelete(false);
      setConfirmDeleteId(null);
      return next;
    });
  };

  const toggleSelectOne = (id: string) => {
    setConfirmBatchDelete(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((t) => selectedIds.has(t.id));

  const toggleSelectAllFiltered = () => {
    setConfirmBatchDelete(false);
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((t) => t.id)));
    }
  };

  const handleConfirmSingleDelete = async (id: string) => {
    setDeleting(true);
    try {
      await onDelete(id);
      setConfirmDeleteId(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmBatchDelete = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setDeleting(true);
    try {
      await onBatchDelete(ids);
      setSelectedIds(new Set());
      setConfirmBatchDelete(false);
      setSelectMode(false);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className={`space-y-4 ${selectMode && selectedIds.size > 0 ? 'pb-20' : ''}`}>
      <div className="space-y-4 min-w-0">
          {/* Compact Hero Emerald Balance Card proportioned for portrait mobile */}
          <section className="hero-ledger-surface relative rounded-2xl p-4 text-white overflow-hidden">
            {/* Subtle decorative ledger arcs */}
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute -right-8 -top-10 w-44 h-44 opacity-[0.1]"
              viewBox="0 0 200 200"
              fill="none"
            >
              <circle cx="115" cy="85" r="74" stroke="white" strokeWidth="1.5" />
              <circle cx="115" cy="85" r="50" stroke="white" strokeWidth="1.5" />
              <circle cx="115" cy="85" r="28" stroke="white" strokeWidth="1.5" />
            </svg>

            <div className="relative flex items-center justify-between gap-2">
              <div className="flex items-center gap-0.5 bg-white/14 border border-white/25 rounded-xl p-0.5">
                <button
                  type="button"
                  onClick={() => onChangeMonth(shiftMonth(selectedMonth, -1))}
                  aria-label="上个月"
                  className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-2 text-xs sm:text-sm font-semibold tabular-nums whitespace-nowrap">
                  {yearNum}年{monthNum}月
                </span>
                <button
                  type="button"
                  onClick={() => onChangeMonth(shiftMonth(selectedMonth, 1))}
                  aria-label="下个月"
                  className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <span className="text-xs text-white/85 tabular-nums whitespace-nowrap">
                {settings.householdName} · {monthTransactions.length} 笔
              </span>
            </div>

            <div className="relative mt-3 flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] text-white/78">本月结余</p>
                <p className="mt-0.5 text-2xl sm:text-3xl font-bold tracking-tight tabular-nums truncate">
                  {formatMoney(monthTotals.net, settings.hideAmounts)}
                </p>
              </div>
              <div className="flex items-center gap-4 text-right shrink-0">
                <div>
                  <p className="text-[11px] text-white/75">收入</p>
                  <p className="text-sm sm:text-base font-semibold tabular-nums text-[#D1FAE5]">
                    {formatMoney(monthTotals.income, settings.hideAmounts)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-white/75">支出</p>
                  <p className="text-sm sm:text-base font-semibold tabular-nums text-white">
                    {formatMoney(monthTotals.expense, settings.hideAmounts)}
                  </p>
                </div>
              </div>
            </div>

            {settings.monthlyBudget > 0 && (
              <div className="relative mt-3 pt-2.5 border-t border-white/18">
                <div className="flex items-center justify-between text-[11px] text-white/85 mb-1">
                  <span>
                    月度预算{' '}
                    <span className="tabular-nums font-medium text-white">
                      {formatMoney(settings.monthlyBudget, settings.hideAmounts)}
                    </span>
                  </span>
                  <span className={`tabular-nums font-semibold ${overBudget ? 'text-[#FDE68A]' : 'text-white'}`}>
                    {overBudget
                      ? `超支 ${formatMoney(monthTotals.expense - settings.monthlyBudget, settings.hideAmounts)}`
                      : `已用 ${budgetRatio.toFixed(0)}%`}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-white/22 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      overBudget ? 'bg-[#FCD34D]' : 'bg-white'
                    }`}
                    style={{ width: `${Math.min(100, budgetRatio)}%` }}
                  />
                </div>
              </div>
            )}
          </section>

          {/* Compact 4-action tactile dock */}
          <section className="grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={onAddNew}
              className="card-elevated rounded-2xl py-2.5 px-1.5 flex flex-col items-center gap-1.5 hover:bg-[#F7FAF7] active:scale-[0.98] transition-all cursor-pointer"
            >
              <span className="w-9 h-9 rounded-xl bg-[#E3F3EA] border border-[#BDE0CD] text-[#146546] flex items-center justify-center">
                <Plus className="w-4 h-4" />
              </span>
              <span className="text-xs font-medium text-[#16211C] whitespace-nowrap">记一笔</span>
            </button>
            <button
              type="button"
              onClick={onOpenPending}
              className="card-elevated rounded-2xl py-2.5 px-1.5 flex flex-col items-center gap-1.5 hover:bg-[#F7FAF7] active:scale-[0.98] transition-all cursor-pointer"
            >
              <span className="w-9 h-9 rounded-xl bg-[#FEF3DF] border border-[#F5D6A0] text-[#B45309] flex items-center justify-center">
                <Zap className="w-4 h-4" />
              </span>
              <span className="text-xs font-medium text-[#16211C] whitespace-nowrap">
                自动记账{pendingCount > 0 ? `(${pendingCount})` : ''}
              </span>
            </button>
            <button
              type="button"
              onClick={onOpenAnalytics}
              className="card-elevated rounded-2xl py-2.5 px-1.5 flex flex-col items-center gap-1.5 hover:bg-[#F7FAF7] active:scale-[0.98] transition-all cursor-pointer"
            >
              <span className="w-9 h-9 rounded-xl bg-[#E7F1FE] border border-[#C2DAFA] text-[#1D4ED8] flex items-center justify-center">
                <PieChart className="w-4 h-4" />
              </span>
              <span className="text-xs font-medium text-[#16211C] whitespace-nowrap">季度复盘</span>
            </button>
            <button
              type="button"
              onClick={() => exportTransactionsToCsv(filtered, `家流水-${selectedMonth}.csv`)}
              disabled={filtered.length === 0}
              className="card-elevated rounded-2xl py-2.5 px-1.5 flex flex-col items-center gap-1.5 hover:bg-[#F7FAF7] active:scale-[0.98] transition-all disabled:opacity-50 cursor-pointer"
            >
              <span className="w-9 h-9 rounded-xl bg-[#ECEFF3] border border-[#CBD5E1] text-[#334155] flex items-center justify-center">
                <Download className="w-4 h-4" />
              </span>
              <span className="text-xs font-medium text-[#16211C] whitespace-nowrap">导出账单</span>
            </button>
          </section>

          {/* Pending auto-capture banner */}
          {pendingCount > 0 && (
            <button
              type="button"
              onClick={onOpenPending}
              className="w-full text-left bg-[#FEF6EC] border border-[#F3DCBA] rounded-2xl px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FCEFD9] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[#B45309] text-white flex items-center justify-center shrink-0">
                  <BellRing className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#92400E]">
                    有 {pendingCount} 笔自动提取账单待核实
                  </p>
                  <p className="text-xs text-[#92400E]/80 mt-0.5 truncate">
                    优先来自银行 App 动账提醒、微信支付、支付宝（无提醒时由银行短信补位）
                  </p>
                </div>
              </div>
              <span className="flex items-center gap-1 text-xs font-semibold text-[#92400E] whitespace-nowrap shrink-0">
                去核实 <ArrowRight className="w-4 h-4" />
              </span>
            </button>
          )}

          {/* Search & filter bar */}
          <section className="space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-[#52615A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                placeholder="搜索事项、类别、备注或成员…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full min-h-[42px] pl-10 pr-4 rounded-2xl bg-white border border-[#C3CEC4] focus:border-[#1B6B50] outline-none text-sm text-[#16211C] shadow-[0_1px_2px_rgba(22,33,28,0.04)]"
              />
            </div>

            {settings.hidePrivateLedger && (
              <div className="rounded-xl border border-[#C2D6CB] bg-[#EFF7F3] px-3 py-1.5 text-[11px] font-medium text-[#146546] inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>已隐藏“个人自用”小金库账目（首页或设置中可切换）</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center p-0.5 bg-[#DCE4DC] border border-[#C8D3C9] rounded-xl">
                {(
                  [
                    ['all', '全部'],
                    ['expense', '支出'],
                    ['income', '收入'],
                    ['transfer', '转账'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setTypeFilter(val);
                      setCategoryFilter('all');
                    }}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      typeFilter === val
                        ? 'bg-white text-[#16211C] shadow-xs font-semibold'
                        : 'text-[#44524B] hover:text-[#16211C]'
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
                className="min-h-[34px] px-2.5 py-1 rounded-xl bg-white border border-[#C3CEC4] text-xs text-[#16211C] outline-none"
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
                className="min-h-[34px] px-2.5 py-1 rounded-xl bg-white border border-[#C3CEC4] text-xs text-[#16211C] outline-none"
              >
                <option value="all">全部成员</option>
                {settings.members.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>

              {(openReimburseItems.length > 0 || reimburseOnly) && (
                <button
                  type="button"
                  onClick={() => setReimburseOnly((v) => !v)}
                  className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    reimburseOnly
                      ? 'bg-[#B45309] border-[#B45309] text-white'
                      : 'bg-[#FEF3DF] border-[#F5D6A0] text-[#B45309]'
                  }`}
                >
                  {reimburseOnly
                    ? `待报销/待收回（${openReimburseItems.length}）×`
                    : `待报销/待收回 ${openReimburseItems.length}笔 · ${formatMoney(openReimburseTotal, settings.hideAmounts)}`}
                </button>
              )}

              <select
                value={ledgerFilter}
                onChange={(e) => setLedgerFilter(e.target.value)}
                aria-label="按账本筛选"
                className="min-h-[34px] px-2.5 py-1 rounded-xl bg-white border border-[#C3CEC4] text-xs text-[#16211C] outline-none"
              >
                <option value="all">全部账本</option>
                {settings.ledgers.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>

              {availableTagsInLedger.length > 0 && (
                <select
                  value={tagFilter}
                  onChange={(e) => setTagFilter(e.target.value)}
                  aria-label="按标签筛选"
                  className="min-h-[34px] px-2.5 py-1 rounded-xl bg-white border border-[#C3CEC4] text-xs text-[#16211C] outline-none"
                >
                  <option value="all">全部标签</option>
                  {availableTagsInLedger.map((tg) => (
                    <option key={tg} value={tg}>
                      #{tg}
                    </option>
                  ))}
                </select>
              )}

              {filtered.length > 0 && (
                <button
                  type="button"
                  onClick={toggleSelectMode}
                  className={`min-h-[34px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 cursor-pointer ml-auto ${
                    selectMode
                      ? 'bg-[#FEF3F2] border-[#FECDCA] text-[#B42318]'
                      : 'bg-white border-[#C3CEC4] text-[#33403A] hover:bg-[#F5F8F5]'
                  }`}
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  {selectMode ? '退出多选' : '多选删除'}
                </button>
              )}
            </div>

            {selectMode && filtered.length > 0 && (
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#FEF3F2] border border-[#FECDCA]">
                <button
                  type="button"
                  onClick={toggleSelectAllFiltered}
                  className="inline-flex items-center gap-2 text-xs font-semibold text-[#912018] cursor-pointer min-h-[32px]"
                >
                  <span
                    className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                      allFilteredSelected
                        ? 'bg-[#B42318] border-[#B42318] text-white'
                        : 'bg-white border-[#F04438]/50'
                    }`}
                  >
                    {allFilteredSelected && <Check className="w-3.5 h-3.5" />}
                  </span>
                  {allFilteredSelected ? '取消全选' : `全选当前 (${filtered.length})`}
                </button>
                <span className="text-xs font-medium text-[#B42318] tabular-nums">
                  已选 {selectedIds.size} 笔
                </span>
              </div>
            )}
          </section>

          {/* Daily grouped transaction stream with CategoryIcon tiles */}
          {groupedByDate.length === 0 ? (
            <section className="card-elevated rounded-3xl p-8 text-center">
              <div className="w-36 h-24 mx-auto mb-4 rounded-2xl overflow-hidden bg-[#F1F3EF]">
                <img
                  src={EMPTY_IMAGE_URL}
                  alt="整洁的空白记账卡片"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <h3 className="text-base font-semibold text-[#16211C]">
                {transactions.length === 0 ? '开启你的第一份家庭流水' : '本月暂无符合条件的账目'}
              </h3>
              <p className="mt-1.5 text-sm text-[#5F6C66] max-w-sm mx-auto">
                {transactions.length === 0
                  ? '可直接记一笔、进入“自动记账”开启通知监听，或一键载入示例数据体验完整报表。'
                  : '试试切换月份、清空搜索词，或马上补记一笔。'}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={onAddNew}
                  className="min-h-[44px] px-5 rounded-xl bg-[#1B6B50] text-white text-sm font-medium hover:bg-[#14533E] transition-colors cursor-pointer"
                >
                  记一笔
                </button>
                {transactions.length === 0 && !settings.demoSeeded && (
                  <button
                    type="button"
                    onClick={handleSeed}
                    disabled={seeding}
                    className="min-h-[44px] px-5 rounded-xl bg-white border border-[#DCE2DA] text-[#16211C] text-sm font-medium hover:bg-[#F7F8F6] transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {seeding ? '载入中…' : '载入示例家庭流水'}
                  </button>
                )}
              </div>
            </section>
          ) : (
            <div className="space-y-4">
              {groupedByDate.map(([dateKey, group]) => (
                <section key={dateKey} className="card-elevated rounded-2xl overflow-hidden">
                  <div className="px-4 sm:px-5 py-2.5 bg-[#F2F6F1] border-b border-[#D5DFD6] flex items-center justify-between text-xs text-[#4A5952]">
                    <span className="font-semibold text-[#1F2D27] tabular-nums">
                      {formatShortDate(dateKey)}
                    </span>
                    <div className="flex items-center gap-3 tabular-nums">
                      {group.income > 0 && (
                        <span className="text-[#146546] font-semibold">
                          收 {formatMoney(group.income, settings.hideAmounts)}
                        </span>
                      )}
                      {group.expense > 0 && (
                        <span className="font-medium text-[#33403A]">
                          支 {formatMoney(group.expense, settings.hideAmounts)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="divide-y divide-[#DCE4DC]">
                    {group.items.map((item) => {
                      const isSelected = selectedIds.has(item.id);
                      const isConfirming = confirmDeleteId === item.id;

                      return (
                        <div
                          key={item.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            if (selectMode) {
                              toggleSelectOne(item.id);
                            } else if (!isConfirming) {
                              onEdit(item);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              if (selectMode) toggleSelectOne(item.id);
                              else if (!isConfirming) onEdit(item);
                            }
                          }}
                          className={`w-full text-left px-3.5 sm:px-5 py-3.5 transition-colors flex items-start gap-3 cursor-pointer ${
                            isSelected
                              ? 'bg-[#FEF3F2]/75'
                              : 'hover:bg-[#F9FAF8] active:bg-[#F1F4F0]'
                          }`}
                        >
                          {selectMode && (
                            <div className="pt-2 pr-0.5 shrink-0">
                              <span
                                className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                                  isSelected
                                    ? 'bg-[#B42318] border-[#B42318] text-white'
                                    : 'bg-white border-[#CBD3CC]'
                                }`}
                              >
                                {isSelected && <Check className="w-3.5 h-3.5" />}
                              </span>
                            </div>
                          )}

                          <div className="pt-0.5 shrink-0">
                            <CategoryIcon category={item.category} size="md" />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-sm font-semibold text-[#16211C] truncate">
                                {item.title}
                                {item.subCategory ? (
                                  <span className="ml-1.5 text-[11px] font-medium text-[#52655C]">
                                    · {item.subCategory}
                                  </span>
                                ) : null}
                              </span>
                              <span
                                className={`text-sm sm:text-base font-bold tabular-nums whitespace-nowrap shrink-0 ${
                                  item.type === 'transfer'
                                    ? 'text-[#1D4ED8]'
                                    : item.type === 'income'
                                      ? 'text-[#1B6B50]'
                                      : 'text-[#16211C]'
                                }`}
                              >
                                {item.type === 'transfer' ? '⇄ ' : item.type === 'income' ? '+' : '-'}
                                {formatMoney(item.amount, settings.hideAmounts)}
                              </span>
                            </div>

                            <div className="mt-1 flex items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#5F6C66] min-w-0">
                                {item.title !== item.category && (
                                  <>
                                    <span>{item.category}</span>
                                    <span aria-hidden="true">·</span>
                                  </>
                                )}
                                <span>{item.member}</span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {item.type === 'transfer'
                                    ? '不计收支'
                                    : item.scope === 'public'
                                      ? '家庭共同'
                                      : '个人自用'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{SOURCE_LABELS[item.source] || item.source}</span>
                                {item.ledger !== settings.ledgers[0] && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{item.ledger}</span>
                                  </>
                                )}
                              </div>

                              {!selectMode && !isConfirming && (
                                <button
                                  type="button"
                                  aria-label={`删除 ${item.title}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setConfirmDeleteId(item.id);
                                  }}
                                  className="min-w-[32px] min-h-[32px] -mr-1.5 rounded-lg flex items-center justify-center text-[#8C9891] hover:text-[#B42318] hover:bg-[#FEF3F2] transition-colors shrink-0 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>

                            {item.reimburseStatus && item.reimburseStatus !== 'none' && (() => {
                              const meta = getReimburseMeta(item.reimburseStatus);
                              const isOpen =
                                item.reimburseStatus === 'reimburse_pending' ||
                                item.reimburseStatus === 'lent_pending';
                              return (
                                <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${meta.tone}`}
                                  >
                                    {meta.shortLabel}
                                  </span>
                                  {isOpen && onQuickSettleReimburse && !selectMode && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onQuickSettleReimburse(item);
                                      }}
                                      className="text-[11px] font-semibold text-[#146546] hover:underline cursor-pointer"
                                    >
                                      {item.reimburseStatus === 'reimburse_pending'
                                        ? '标记已报销'
                                        : '标记已收回'}
                                    </button>
                                  )}
                                </div>
                              );
                            })()}

                            {item.tags && item.tags.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                {item.tags.map((tg) => (
                                  <button
                                    key={tg}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setTagFilter((cur) => (cur === tg ? 'all' : tg));
                                    }}
                                    className="px-1.5 py-0.5 rounded bg-[#EBF3EE] border border-[#C5DDD0] text-[10.5px] font-medium text-[#146546] cursor-pointer"
                                  >
                                    #{tg}
                                  </button>
                                ))}
                              </div>
                            )}

                            {item.note && (
                              <p className="mt-1 text-xs text-[#4C5953] line-clamp-2">
                                {formatLedgerNoteWithFlow(item)}
                              </p>
                            )}

                            {!selectMode && isConfirming && (
                              <div
                                className="mt-2.5 flex items-center justify-end gap-2"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <span className="text-xs text-[#B42318] mr-auto">确认删除这笔记录？</span>
                                <button
                                  type="button"
                                  disabled={deleting}
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="min-h-[34px] px-3 rounded-lg border border-[#DCE2DA] bg-white text-xs font-medium text-[#33403A] cursor-pointer"
                                >
                                  取消
                                </button>
                                <button
                                  type="button"
                                  disabled={deleting}
                                  onClick={() => handleConfirmSingleDelete(item.id)}
                                  className="min-h-[34px] px-3 rounded-lg bg-[#B42318] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                                >
                                  {deleting ? '删除中…' : '确认删除'}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
          {/* Compact due recurring bills card when applicable */}
          {dueRecurring.length > 0 && (
            <section className="card-elevated rounded-2xl p-4">
              <div className="flex items-center justify-between mb-2.5">
                <h3 className="text-sm font-semibold text-[#16211C] flex items-center gap-1.5">
                  <Repeat className="w-4 h-4 text-[#1B6B50]" />
                  本月待入账固定项
                </h3>
                <span className="text-xs text-[#5F6C66] tabular-nums">{dueRecurring.length} 项</span>
              </div>
              <div className="divide-y divide-[#F0F3EE]">
                {dueRecurring.map((bill) => (
                  <div key={bill.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CategoryIcon category={bill.category} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#16211C] truncate">{bill.title}</p>
                        <p className="text-xs text-[#5F6C66] tabular-nums">
                          每月{bill.dayOfMonth}日 · {bill.type === 'income' ? '+' : '-'}
                          {formatMoney(bill.amount, settings.hideAmounts)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={postingId === bill.id}
                      onClick={() => handlePostRecurring(bill)}
                      className="min-h-[34px] px-3 rounded-lg bg-[#E9F4EE] text-[#1B6B50] text-xs font-medium hover:bg-[#D8EDE1] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {postingId === bill.id ? '记入中' : '入账'}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
      </div>

      {/* Sticky batch delete action bar positioned cleanly above bottom 5-tab navigation */}
      {selectMode && selectedIds.size > 0 && (
        <div className="fixed bottom-[64px] left-1/2 -translate-x-1/2 w-full max-w-[460px] px-4 z-30 no-print">
          <div className="rounded-2xl bg-[#16211C] text-white px-4 py-3 shadow-xl flex items-center justify-between gap-2">
            <span className="text-xs font-medium tabular-nums truncate">
              {confirmBatchDelete
                ? `确认永久删除这 ${selectedIds.size} 笔？`
                : `已选 ${selectedIds.size} 笔账目`}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  if (confirmBatchDelete) setConfirmBatchDelete(false);
                  else toggleSelectMode();
                }}
                className="min-h-[36px] px-3 rounded-xl bg-white/12 text-xs font-medium text-white cursor-pointer"
              >
                {confirmBatchDelete ? '返回' : '取消'}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  if (confirmBatchDelete) handleConfirmBatchDelete();
                  else setConfirmBatchDelete(true);
                }}
                className="min-h-[36px] px-3.5 rounded-xl bg-[#D92D20] text-xs font-semibold text-white cursor-pointer disabled:opacity-60 inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deleting
                  ? '删除中…'
                  : confirmBatchDelete
                    ? `确认删除(${selectedIds.size})`
                    : `删除(${selectedIds.size})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
