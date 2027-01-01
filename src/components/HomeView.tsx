import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BellRing,
  BookOpen,
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  Image as ImageIcon,
  PieChart,
  Plus,
  Repeat,
  Search,
  Users,
  Zap,
} from 'lucide-react';
import { HouseholdSettings, TransactionRecord } from '../types';
import { EMPTY_IMAGE_URL, SOURCE_LABELS } from '../constants';
import { exportTransactionsToCsv, formatMoney, formatShortDate } from '../lib/format';
import { APP_VERSION } from '../version';
import { CategoryIcon } from './CategoryIcon';

interface HomeViewProps {
  transactions: TransactionRecord[];
  pendingCount: number;
  aaGroupCount: number;
  aaUnsettledCount: number;
  settings: HouseholdSettings;
  selectedMonth: string;
  onChangeMonth: (nextMonth: string) => void;
  onToggleHideAmounts: () => void;
  onSearchJump: (query: string) => void;
  onAddNew: () => void;
  onEdit: (tx: TransactionRecord) => void;
  onOpenLedger: () => void;
  onOpenPending: () => void;
  onOpenAA: () => void;
  onOpenAnalytics: () => void;
  onOpenSettings: () => void;
  onOpenFeatureIntro: () => void;
  onQuickCamera: () => void;
  onQuickGallery: () => void;
  onSeedDemo: () => Promise<void>;
}

function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function HomeView({
  transactions,
  pendingCount,
  aaGroupCount,
  aaUnsettledCount,
  settings,
  selectedMonth,
  onChangeMonth,
  onToggleHideAmounts,
  onSearchJump,
  onAddNew,
  onEdit,
  onOpenLedger,
  onOpenPending,
  onOpenAA,
  onOpenAnalytics,
  onOpenSettings,
  onOpenFeatureIntro,
  onQuickCamera,
  onQuickGallery,
  onSeedDemo,
}: HomeViewProps) {
  const [searchText, setSearchText] = useState('');
  const [seeding, setSeeding] = useState(false);

  const [yearNum, monthNum] = selectedMonth.split('-').map(Number);

  const monthTransactions = useMemo(
    () => transactions.filter((t) => t.date.startsWith(selectedMonth)),
    [transactions, selectedMonth]
  );

  const monthTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const t of monthTransactions) {
      if (t.type === 'income') income += t.amount;
      else expense += t.amount;
    }
    return { income, expense, net: income - expense };
  }, [monthTransactions]);

  const recentItems = useMemo(
    () =>
      [...transactions]
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : -1))
        .slice(0, 4),
    [transactions]
  );

  const budgetRatio =
    settings.monthlyBudget > 0 ? Math.min(100, (monthTotals.expense / settings.monthlyBudget) * 100) : 0;
  const overBudget = settings.monthlyBudget > 0 && monthTotals.expense > settings.monthlyBudget;

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchJump(searchText.trim());
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedDemo();
    } finally {
      setSeeding(false);
    }
  };

  const gridActions = [
    {
      label: '全部流水',
      icon: BookOpen,
      tile: 'bg-[#E9F4EE] text-[#1B6B50]',
      onClick: onOpenLedger,
    },
    {
      label: '自动记账',
      icon: Zap,
      tile: 'bg-[#FBF3E7] text-[#A15C1B]',
      onClick: onOpenPending,
    },
    {
      label: '多人AA',
      icon: Users,
      tile: 'bg-[#EBF3F2] text-[#1F5E5B]',
      onClick: onOpenAA,
    },
    {
      label: '统计复盘',
      icon: PieChart,
      tile: 'bg-[#EEF2F0] text-[#355248]',
      onClick: onOpenAnalytics,
    },
    {
      label: '拍小票',
      icon: Camera,
      tile: 'bg-[#FBF3E7] text-[#A15C1B]',
      onClick: onQuickCamera,
    },
    {
      label: '识截图',
      icon: ImageIcon,
      tile: 'bg-[#E9F4EE] text-[#1B6B50]',
      onClick: onQuickGallery,
    },
    {
      label: '固定账单',
      icon: Repeat,
      tile: 'bg-[#EBF3F2] text-[#1F5E5B]',
      onClick: onOpenSettings,
    },
    {
      label: '导出账单',
      icon: Download,
      tile: 'bg-[#F2F4F1] text-[#47544D]',
      onClick: () => exportTransactionsToCsv(monthTransactions, `家流水-${selectedMonth}.csv`),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Top Integrated Emerald Header Band (inspired by 图1 & 图2 flagship utility layout) */}
      <section className="hero-ledger-surface -mx-4 -mt-4 px-4 pt-3 pb-6 rounded-b-[28px] text-white">
        {/* Brand row */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/app-icon.png"
              alt="家流水"
              className="w-7 h-7 rounded-lg object-cover shrink-0 shadow-xs"
            />
            <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap">
              家流水
            </span>
            <span className="text-[11px] text-white/70 tabular-nums whitespace-nowrap">
              {APP_VERSION}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onOpenFeatureIntro}
              className="min-h-[34px] px-2.5 rounded-xl text-xs font-medium text-white/95 hover:bg-white/15 transition-colors whitespace-nowrap cursor-pointer"
            >
              功能介绍
            </button>
            <button
              type="button"
              onClick={onToggleHideAmounts}
              aria-label={settings.hideAmounts ? '显示金额' : '隐藏金额'}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-white/90 hover:bg-white/15 transition-colors cursor-pointer"
            >
              {settings.hideAmounts ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Search input bar */}
        <form onSubmit={handleSearchSubmit} className="mt-3 relative">
          <Search className="w-4 h-4 text-[#6B7872] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="搜索账单、商户、分类或成员…"
            className="w-full h-11 pl-10 pr-4 rounded-full bg-white text-sm text-[#16211C] placeholder:text-[#7A8780] outline-none shadow-xs"
          />
        </form>

        {/* 4 White Quick Action Icons (exact clean rhythm of 图2 top row) */}
        <div className="mt-4 grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={onAddNew}
            className="flex flex-col items-center gap-1.5 py-1.5 rounded-xl hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
          >
            <Plus className="w-6 h-6 stroke-[2]" />
            <span className="text-xs font-medium text-white whitespace-nowrap">记一笔</span>
          </button>
          <button
            type="button"
            onClick={onQuickCamera}
            className="flex flex-col items-center gap-1.5 py-1.5 rounded-xl hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
          >
            <Camera className="w-6 h-6 stroke-[1.9]" />
            <span className="text-xs font-medium text-white whitespace-nowrap">拍小票</span>
          </button>
          <button
            type="button"
            onClick={onQuickGallery}
            className="flex flex-col items-center gap-1.5 py-1.5 rounded-xl hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
          >
            <ImageIcon className="w-6 h-6 stroke-[1.9]" />
            <span className="text-xs font-medium text-white whitespace-nowrap">识截图</span>
          </button>
          <button
            type="button"
            onClick={onOpenPending}
            className="relative flex flex-col items-center gap-1.5 py-1.5 rounded-xl hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
          >
            <div className="relative">
              <BellRing className="w-6 h-6 stroke-[1.9]" />
              {pendingCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#F59E0B] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {pendingCount > 99 ? '99+' : pendingCount}
                </span>
              )}
            </div>
            <span className="text-xs font-medium text-white whitespace-nowrap">自动同步</span>
          </button>
        </div>
      </section>

      {/* Notice strip when pending bills await confirmation */}
      {pendingCount > 0 && (
        <button
          type="button"
          onClick={onOpenPending}
          className="w-full -mt-1 px-3.5 py-2.5 rounded-2xl bg-[#FFF6E5] border border-[#F5DCB0] flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <BellRing className="w-4 h-4 text-[#B45309] shrink-0" />
            <span className="text-xs font-medium text-[#92400E] truncate">
              有 {pendingCount} 笔自动提取账单待核实，点此一键入账
            </span>
          </div>
          <ArrowRight className="w-4 h-4 text-[#B45309] shrink-0" />
        </button>
      )}

      {/* 4x2 Clean Flagship Service Grid (matches 图2's beloved layout) */}
      <section className="card-elevated rounded-3xl px-3 py-4">
        <div className="grid grid-cols-4 gap-y-4 gap-x-1">
          {gridActions.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className="flex flex-col items-center gap-2 py-1 rounded-xl hover:bg-[#F7F9F6] active:scale-95 transition-all cursor-pointer min-w-0"
              >
                <span className={`w-11 h-11 rounded-2xl flex items-center justify-center ${item.tile}`}>
                  <Icon className="w-5 h-5" />
                </span>
                <span className="text-xs font-medium text-[#1F2D27] whitespace-nowrap truncate max-w-full">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Clean White Monthly Summary Anchor Card */}
      <section className="card-elevated rounded-3xl p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-[#6B7872]">{settings.householdName} · 本月结余</p>
            <p
              className={`mt-1 text-3xl font-bold tracking-tight tabular-nums truncate ${
                monthTotals.net >= 0 ? 'text-[#16211C]' : 'text-[#B42318]'
              }`}
            >
              {formatMoney(monthTotals.net, settings.hideAmounts)}
            </p>
          </div>
          <div className="flex items-center gap-0.5 bg-[#F2F5F1] rounded-xl p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onChangeMonth(shiftMonth(selectedMonth, -1))}
              aria-label="上个月"
              className="min-h-[34px] min-w-[30px] flex items-center justify-center rounded-lg text-[#3E4944] hover:bg-white cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-1 text-xs font-semibold text-[#16211C] tabular-nums whitespace-nowrap">
              {yearNum}.{String(monthNum).padStart(2, '0')}
            </span>
            <button
              type="button"
              onClick={() => onChangeMonth(shiftMonth(selectedMonth, 1))}
              aria-label="下个月"
              className="min-h-[34px] min-w-[30px] flex items-center justify-center rounded-lg text-[#3E4944] hover:bg-white cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="mt-4 pt-3.5 border-t border-[#EFF2EE] grid grid-cols-2 gap-4">
          <div>
            <p className="text-xs text-[#6B7872]">本月收入</p>
            <p className="mt-0.5 text-lg font-bold text-[#1B6B50] tabular-nums truncate">
              {formatMoney(monthTotals.income, settings.hideAmounts)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6B7872]">本月支出</p>
            <p className="mt-0.5 text-lg font-bold text-[#16211C] tabular-nums truncate">
              {formatMoney(monthTotals.expense, settings.hideAmounts)}
            </p>
          </div>
        </div>

        {settings.monthlyBudget > 0 && (
          <div className="mt-3.5">
            <div className="flex items-center justify-between text-xs text-[#6B7872] mb-1.5">
              <span className="tabular-nums">
                预算 {formatMoney(settings.monthlyBudget, settings.hideAmounts)}
              </span>
              <span className={`tabular-nums font-medium ${overBudget ? 'text-[#B42318]' : 'text-[#1B6B50]'}`}>
                {overBudget
                  ? `超支 ${formatMoney(monthTotals.expense - settings.monthlyBudget, settings.hideAmounts)}`
                  : `已用 ${budgetRatio.toFixed(0)}%`}
              </span>
            </div>
            <div className="h-2 rounded-full bg-[#EEF1EC] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  overBudget ? 'bg-[#D92D20]' : 'bg-[#1B6B50]'
                }`}
                style={{ width: `${Math.min(100, budgetRatio)}%` }}
              />
            </div>
          </div>
        )}
      </section>

      {/* 2 Highlight Cards harmonized to Ink & Jade palette */}
      <section className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onOpenAA}
          className="card-elevated rounded-2xl p-4 text-left flex flex-col justify-between gap-2.5 hover:bg-[#FAFBF9] active:scale-[0.98] transition-all cursor-pointer"
        >
          <span className="w-9 h-9 rounded-xl bg-[#EBF3F2] text-[#1F5E5B] flex items-center justify-center">
            <Users className="w-4 h-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-[#16211C]">多人AA清账</p>
            <p className="text-xs text-[#6B7872] mt-0.5 leading-snug">
              {aaGroupCount === 0
                ? '出游聚餐平摊算账'
                : aaUnsettledCount > 0
                  ? `${aaUnsettledCount} 笔转账待清账`
                  : `${aaGroupCount} 个群已全部结清`}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenAnalytics}
          className="card-elevated rounded-2xl p-4 text-left flex flex-col justify-between gap-2.5 hover:bg-[#FAFBF9] active:scale-[0.98] transition-all cursor-pointer"
        >
          <span className="w-9 h-9 rounded-xl bg-[#EEF2F0] text-[#355248] flex items-center justify-center">
            <PieChart className="w-4 h-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-[#16211C]">季度与年度复盘</p>
            <p className="text-xs text-[#6B7872] mt-0.5 leading-snug">
              图表看清钱花去哪了
            </p>
          </div>
        </button>
      </section>

      {/* Clean Recent Transactions Preview */}
      <section className="card-elevated rounded-3xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#F0F3EE] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#16211C]">最近流水</h2>
          <button
            type="button"
            onClick={onOpenLedger}
            className="text-xs font-medium text-[#1B6B50] inline-flex items-center gap-0.5 cursor-pointer"
          >
            全部明细 <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentItems.length === 0 ? (
          <div className="p-6 text-center">
            <div className="w-28 h-20 mx-auto mb-3 rounded-2xl overflow-hidden bg-[#F1F3EF]">
              <img
                src={EMPTY_IMAGE_URL}
                alt="空白记账本"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <p className="text-sm font-semibold text-[#16211C]">还没有记账记录</p>
            <p className="text-xs text-[#6B7872] mt-1">
              可点上方“拍小票/识截图”自动导入，或先载入示例体验
            </p>
            <div className="mt-4 flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onAddNew}
                className="min-h-[40px] px-4 rounded-xl bg-[#1B6B50] text-white text-xs font-semibold cursor-pointer"
              >
                记一笔
              </button>
              {!settings.demoSeeded && (
                <button
                  type="button"
                  onClick={handleSeed}
                  disabled={seeding}
                  className="min-h-[40px] px-4 rounded-xl bg-white border border-[#DCE2DA] text-[#16211C] text-xs font-medium cursor-pointer disabled:opacity-60"
                >
                  {seeding ? '载入中…' : '载入示例'}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="divide-y divide-[#F0F3EE]">
            {recentItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onEdit(item)}
                className="w-full px-5 py-3.5 text-left flex items-center gap-3 hover:bg-[#FAFBF9] active:bg-[#F1F4F0] transition-colors cursor-pointer"
              >
                <CategoryIcon category={item.category} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#16211C] truncate">{item.title}</p>
                  <p className="text-xs text-[#6B7872] mt-0.5 truncate">
                    {formatShortDate(item.date)} · {item.category} · {SOURCE_LABELS[item.source] || item.source}
                  </p>
                </div>
                <span
                  className={`text-sm font-bold tabular-nums whitespace-nowrap shrink-0 ${
                    item.type === 'income' ? 'text-[#1B6B50]' : 'text-[#16211C]'
                  }`}
                >
                  {item.type === 'income' ? '+' : '-'}
                  {formatMoney(item.amount, settings.hideAmounts)}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
