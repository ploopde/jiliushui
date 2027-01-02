import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BellRing,
  BookOpen,
  Camera,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Lock,
  LogOut,
  Mic,
  PieChart,
  Plus,
  Repeat,
  Search,
  ShieldAlert,
  Target,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { HouseholdSettings, TransactionRecord } from '../types';
import { EMPTY_IMAGE_URL } from '../constants';
import { formatMoney, formatShortDate } from '../lib/format';
import { extractCounterpartyFromNote } from '../lib/counterpartyMemory';
import { APP_VERSION } from '../version';
import { CategoryIcon } from './CategoryIcon';

interface HomeViewProps {
  transactions: TransactionRecord[];
  pendingCount: number;
  aaGroupCount: number;
  aaUnsettledCount: number;
  settings: HouseholdSettings;
  selectedMonth: string;
  accountsNetWorth?: number | null;
  savingsGoalsCount?: number;
  backupReminder?: { shouldRemind: boolean; daysSince: number | null };
  onDismissBackupReminder?: () => void;
  onChangeMonth: (nextMonth: string) => void;
  onToggleHideAmounts: () => void;
  onToggleHidePrivate?: () => void;
  onSearchJump: (query: string) => void;
  onAddNew: () => void;
  onOpenVoice?: () => void;
  onOpenAccounts?: () => void;
  onOpenGoals?: () => void;
  onEdit: (tx: TransactionRecord) => void;
  onOpenLedger: () => void;
  onOpenPending: () => void;
  onOpenAA: () => void;
  onOpenAnalytics: () => void;
  onOpenSettings: () => void;
  onOpenRecurring?: () => void;
  onOpenBackup?: () => void;
  onLockNow?: () => void;
  onSignOut?: () => void;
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
  accountsNetWorth = null,
  savingsGoalsCount = 0,
  backupReminder,
  onDismissBackupReminder,
  onChangeMonth,
  onToggleHideAmounts,
  onToggleHidePrivate,
  onSearchJump,
  onAddNew,
  onOpenVoice,
  onOpenAccounts,
  onOpenGoals,
  onEdit,
  onOpenLedger,
  onOpenPending,
  onOpenAA,
  onOpenAnalytics,
  onOpenSettings,
  onOpenRecurring,
  onOpenBackup,
  onLockNow,
  onSignOut,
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
    const catExp = new Map<string, number>();
    for (const t of monthTransactions) {
      if (t.type === 'transfer') continue;
      if (t.type === 'income') income += t.amount;
      else {
        expense += t.amount;
        catExp.set(t.category, (catExp.get(t.category) || 0) + t.amount);
      }
    }
    return { income, expense, net: income - expense, catExp };
  }, [monthTransactions]);

  const budgetAlerts = useMemo(() => {
    const map = settings.categoryBudgets || {};
    return Object.entries(map)
      .filter(([, limit]) => Number(limit) > 0)
      .map(([cat, limit]) => {
        const spent = monthTotals.catExp.get(cat) || 0;
        const pct = Math.round((spent / Number(limit)) * 100);
        return { cat, spent, limit: Number(limit), pct, over: spent > Number(limit) };
      })
      .filter((a) => a.pct >= 85)
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 2);
  }, [settings.categoryBudgets, monthTotals.catExp]);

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
      tile: 'bg-[#E3F3EA] text-[#146546] border border-[#BDE0CD]',
      onClick: onOpenLedger,
    },
    {
      label: '自动记账',
      icon: Zap,
      tile: 'bg-[#FEF3DF] text-[#B45309] border border-[#F5D6A0]',
      onClick: onOpenPending,
    },
    {
      label: '语音记账',
      icon: Mic,
      tile: 'bg-[#E3F4F3] text-[#0F766E] border border-[#B7E1DE]',
      onClick: onOpenVoice || onAddNew,
    },
    {
      label: '家底账户',
      icon: Wallet,
      tile: 'bg-[#E7F1FE] text-[#1D4ED8] border border-[#C2DAFA]',
      onClick: onOpenAccounts || onOpenAnalytics,
    },
    {
      label: '多人AA',
      icon: Users,
      tile: 'bg-[#FBEBF2] text-[#BE185D] border border-[#F1C4D7]',
      onClick: onOpenAA,
    },
    {
      label: '统计复盘',
      icon: PieChart,
      tile: 'bg-[#EFEAFE] text-[#5B21B6] border border-[#D4C7FA]',
      onClick: onOpenAnalytics,
    },
    {
      label: '拍小票',
      icon: Camera,
      tile: 'bg-[#FDECE7] text-[#C2410C] border border-[#F7CBBF]',
      onClick: onQuickCamera,
    },
    {
      label: '固定账单',
      icon: Repeat,
      tile: 'bg-[#ECEFF3] text-[#334155] border border-[#CBD5E1]',
      onClick: onOpenRecurring || onOpenSettings,
    },
  ];

  return (
    <div className="space-y-3.5">
      {/* Top Integrated Emerald Header Band */}
      <section className="hero-ledger-surface -mx-4 -mt-4 px-4 pt-2.5 pb-4 rounded-b-[24px] text-white">
        {/* Brand row */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <img
              src="/app-icon.png"
              alt="家流水"
              className="w-7 h-7 rounded-lg object-cover shrink-0 shadow-xs"
            />
            <span className="text-[17px] font-bold tracking-tight text-white whitespace-nowrap">
              家流水
            </span>
            <span className="text-[10.5px] text-white/70 tabular-nums whitespace-nowrap">
              {APP_VERSION}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onToggleHidePrivate && (
              <button
                type="button"
                onClick={onToggleHidePrivate}
                title="一键隐藏/显示“个人自用”小金库账目"
                className={`min-h-[30px] px-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-0.5 transition-colors whitespace-nowrap cursor-pointer ${
                  settings.hidePrivateLedger
                    ? 'bg-white text-[#146546]'
                    : 'bg-white/14 text-white/95 hover:bg-white/22'
                }`}
              >
                <Lock className="w-3 h-3" />
                {settings.hidePrivateLedger ? '仅公账' : '含个人'}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenFeatureIntro}
              className="min-h-[30px] px-1.5 rounded-lg text-[11px] font-medium text-white/95 hover:bg-white/15 transition-colors whitespace-nowrap cursor-pointer"
            >
              介绍
            </button>
            {onLockNow && settings.appLockMode && settings.appLockMode !== 'off' && settings.appLockPinHash && (
              <button
                type="button"
                onClick={onLockNow}
                title="立即锁定软件"
                aria-label="立即锁定软件"
                className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg bg-white/14 text-white hover:bg-white/25 transition-colors cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onToggleHideAmounts}
              aria-label={settings.hideAmounts ? '显示金额' : '隐藏金额'}
              className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-white/90 hover:bg-white/15 transition-colors cursor-pointer"
            >
              {settings.hideAmounts ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                title="退出软件回到桌面"
                className="min-h-[30px] px-2 rounded-lg bg-white/14 text-white text-[11px] font-medium hover:bg-white/25 inline-flex items-center gap-0.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3 h-3" />
                退出
              </button>
            )}
          </div>
        </div>

        {/* Search input bar */}
        <form onSubmit={handleSearchSubmit} className="mt-2.5 relative">
          <Search className="w-4 h-4 text-[#52615A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="搜索账单、商户、分类或成员…"
            className="w-full h-10 pl-10 pr-4 rounded-full bg-white text-sm text-[#16211C] placeholder:text-[#6B7872] outline-none shadow-sm"
          />
        </form>

        {/* 4 White Quick Action Icons */}
        <div className="mt-3 grid grid-cols-4 gap-2">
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

      {/* Gentle 14-day backup reminder banner */}
      {backupReminder?.shouldRemind && (
        <div className="w-full -mt-1 px-3.5 py-2.5 rounded-2xl bg-[#EEF6FF] border border-[#BFD8F6] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOpenBackup || onOpenSettings}
            className="flex items-center gap-2 min-w-0 text-left flex-1 cursor-pointer"
          >
            <ShieldAlert className="w-4 h-4 text-[#1D4ED8] shrink-0" />
            <span className="text-xs font-medium text-[#1E3A8A] truncate">
              {backupReminder.daysSince === null
                ? '账本已记录多笔流水，建议导出一次完整备份防丢失'
                : `距上次备份已过 ${backupReminder.daysSince} 天，点此一键备份`}
            </span>
          </button>
          {onDismissBackupReminder && (
            <button
              type="button"
              onClick={onDismissBackupReminder}
              aria-label="暂不提醒"
              className="p-1 text-[#3B6DD8] hover:bg-white/70 rounded-lg shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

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

      {/* 4x2 Clean Service Grid */}
      <section className="card-elevated rounded-2xl px-2.5 py-3.5">
        <div className="grid grid-cols-4 gap-y-3.5 gap-x-1">
          {gridActions.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className="flex flex-col items-center gap-1.5 py-1 rounded-xl hover:bg-[#F3F7F2] active:scale-95 transition-all cursor-pointer min-w-0"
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

      {/* Focal Monthly Summary Card (Circle 1: compact height + crisp jade-tinted frame) */}
      <section className="rounded-2xl p-3.5 bg-gradient-to-br from-[#EAF6EF] via-[#F4FAF6] to-white border-[1.5px] border-[#96C3AE] shadow-[0_3px_12px_-4px_rgba(20,101,70,0.2)]">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-bold text-[#14533E] inline-flex items-center gap-1.5 min-w-0 truncate">
            <span className="w-1 h-3.5 rounded-full bg-[#1B6B50] shrink-0" aria-hidden="true" />
            {settings.householdName} · 本月结余
          </p>
          <div className="flex items-center gap-0.5 bg-white border border-[#9EC3B1] rounded-xl p-0.5 shrink-0 shadow-[0_1px_2px_rgba(20,101,70,0.08)]">
            <button
              type="button"
              onClick={() => onChangeMonth(shiftMonth(selectedMonth, -1))}
              aria-label="上个月"
              className="min-h-[28px] min-w-[26px] flex items-center justify-center rounded-lg text-[#14533E] hover:bg-[#E7F4EE] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-1.5 text-xs font-bold text-[#0F3B2D] tabular-nums whitespace-nowrap">
              {yearNum}.{String(monthNum).padStart(2, '0')}
            </span>
            <button
              type="button"
              onClick={() => onChangeMonth(shiftMonth(selectedMonth, 1))}
              aria-label="下个月"
              className="min-h-[28px] min-w-[26px] flex items-center justify-center rounded-lg text-[#14533E] hover:bg-[#E7F4EE] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="mt-2.5 flex items-end justify-between gap-3">
          <p
            className={`text-2xl sm:text-[26px] leading-none font-extrabold tracking-tight tabular-nums truncate ${
              monthTotals.net >= 0 ? 'text-[#0F3B2D]' : 'text-[#B42318]'
            }`}
          >
            {formatMoney(monthTotals.net, settings.hideAmounts)}
          </p>
          <div className="flex items-center gap-3.5 text-right shrink-0">
            <div>
              <p className="text-[11px] text-[#4C6459] leading-tight">收入</p>
              <p className="text-sm font-bold text-[#146546] tabular-nums leading-tight mt-0.5">
                {formatMoney(monthTotals.income, settings.hideAmounts)}
              </p>
            </div>
            <div className="h-6 w-px bg-[#CBE0D5]" aria-hidden="true" />
            <div>
              <p className="text-[11px] text-[#4C6459] leading-tight">支出</p>
              <p className="text-sm font-bold text-[#16211C] tabular-nums leading-tight mt-0.5">
                {formatMoney(monthTotals.expense, settings.hideAmounts)}
              </p>
            </div>
          </div>
        </div>

        {settings.monthlyBudget > 0 && (
          <div className="mt-2.5 pt-2 border-t border-[#CDE2D7]">
            <div className="flex items-center justify-between text-[11px] text-[#3F594D] mb-1">
              <span className="tabular-nums font-medium">
                月度预算 {formatMoney(settings.monthlyBudget, settings.hideAmounts)}
              </span>
              <span className={`tabular-nums font-bold ${overBudget ? 'text-[#B42318]' : 'text-[#146546]'}`}>
                {overBudget
                  ? `超支 ${formatMoney(monthTotals.expense - settings.monthlyBudget, settings.hideAmounts)}`
                  : `已用 ${budgetRatio.toFixed(0)}%`}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-[#CEE2D7] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  overBudget ? 'bg-[#D92D20]' : 'bg-[#1B6B50]'
                }`}
                style={{ width: `${Math.min(100, budgetRatio)}%` }}
              />
            </div>
          </div>
        )}

        {budgetAlerts.length > 0 && (
          <div className="mt-2 pt-2 border-t border-[#CDE2D7] space-y-1">
            {budgetAlerts.map((a) => (
              <button
                key={a.cat}
                type="button"
                onClick={onOpenAnalytics}
                className="w-full flex items-center justify-between text-[11px] cursor-pointer"
              >
                <span className={`font-semibold truncate ${a.over ? 'text-[#B42318]' : 'text-[#B45309]'}`}>
                  分项提醒：{a.cat} {a.over ? '已超支' : `已用 ${a.pct}%`}
                </span>
                <span className="tabular-nums text-[#3F594D] whitespace-nowrap ml-2">
                  {formatMoney(a.spent, settings.hideAmounts)} / {formatMoney(a.limit, settings.hideAmounts)}
                </span>
              </button>
            ))}
          </div>
        )}

        {(accountsNetWorth !== null && onOpenAccounts) || onOpenGoals ? (
          <div className="mt-2.5 pt-2 border-t border-[#CDE2D7] flex items-center justify-between gap-2 text-[11.5px] text-[#14533E]">
            {accountsNetWorth !== null && onOpenAccounts ? (
              <button
                type="button"
                onClick={onOpenAccounts}
                className="inline-flex items-center gap-1 font-medium cursor-pointer truncate"
              >
                <Wallet className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  净资产{' '}
                  <strong className="tabular-nums">
                    {accountsNetWorth < 0 ? '-' : ''}
                    {formatMoney(Math.abs(accountsNetWorth), settings.hideAmounts)}
                  </strong>
                </span>
              </button>
            ) : (
              <span />
            )}
            {onOpenGoals && (
              <button
                type="button"
                onClick={onOpenGoals}
                className="inline-flex items-center gap-1 font-semibold text-[#14533E] bg-white border border-[#9EC3B1] rounded-lg px-2 py-0.5 whitespace-nowrap cursor-pointer shrink-0"
              >
                <Target className="w-3 h-3" />
                存钱目标{savingsGoalsCount > 0 ? `(${savingsGoalsCount})` : ''}
              </button>
            )}
          </div>
        ) : null}
      </section>

      {/* 2 Highlight Feature Cards (Circles 2 & 3: compact horizontal, tinted surface & crisp colored borders) */}
      <section className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={onOpenAA}
          className="rounded-2xl p-3 bg-gradient-to-br from-[#EAF3FF] to-[#F7FAFF] border-[1.5px] border-[#9EC2F3] shadow-[0_2px_10px_-4px_rgba(29,78,216,0.2)] hover:border-[#6EA2EA] active:scale-[0.98] transition-all text-left flex items-center gap-2.5 cursor-pointer min-w-0"
        >
          <span className="w-9 h-9 rounded-xl bg-[#1D4ED8] text-white flex items-center justify-center shrink-0 shadow-xs">
            <Users className="w-[18px] h-[18px]" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-bold text-[#153175] truncate flex items-center justify-between gap-0.5">
              <span className="truncate">多人AA清账</span>
              <ChevronRight className="w-3.5 h-3.5 text-[#3B6DD8] shrink-0" />
            </p>
            <p className="text-[11px] text-[#3F5888] mt-0.5 truncate">
              {aaGroupCount === 0
                ? '聚餐出游平摊'
                : aaUnsettledCount > 0
                  ? `${aaUnsettledCount} 笔待清账`
                  : `${aaGroupCount} 群已结清`}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenAnalytics}
          className="rounded-2xl p-3 bg-gradient-to-br from-[#F2EEFF] to-[#FAF8FF] border-[1.5px] border-[#BCA9F2] shadow-[0_2px_10px_-4px_rgba(91,33,182,0.2)] hover:border-[#977EE9] active:scale-[0.98] transition-all text-left flex items-center gap-2.5 cursor-pointer min-w-0"
        >
          <span className="w-9 h-9 rounded-xl bg-[#5B21B6] text-white flex items-center justify-center shrink-0 shadow-xs">
            <PieChart className="w-[18px] h-[18px]" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-bold text-[#37176D] truncate flex items-center justify-between gap-0.5">
              <span className="truncate">季度与年度</span>
              <ChevronRight className="w-3.5 h-3.5 text-[#6D3EC7] shrink-0" />
            </p>
            <p className="text-[11px] text-[#574382] mt-0.5 truncate">
              看清钱花去哪
            </p>
          </div>
        </button>
      </section>

      {/* Recent Transactions Preview with clear borders and cross-year dates */}
      <section className="card-elevated rounded-2xl overflow-hidden">
        <div className="px-4 py-3 bg-[#F2F6F1] border-b border-[#D5DFD6] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#16211C]">最近流水</h2>
          <button
            type="button"
            onClick={onOpenLedger}
            className="text-xs font-semibold text-[#146546] inline-flex items-center gap-0.5 cursor-pointer"
          >
            全部明细 <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentItems.length === 0 ? (
          <div className="p-6 text-center">
            <div className="w-28 h-20 mx-auto mb-3 rounded-2xl overflow-hidden bg-[#E6ECE5] border border-[#CFD8CF]">
              <img
                src={EMPTY_IMAGE_URL}
                alt="空白记账本"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <p className="text-sm font-semibold text-[#16211C]">还没有记账记录</p>
            <p className="text-xs text-[#52615A] mt-1">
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
                  className="min-h-[40px] px-4 rounded-xl bg-white border border-[#C3CEC4] text-[#16211C] text-xs font-medium cursor-pointer disabled:opacity-60"
                >
                  {seeding ? '载入中…' : '载入示例'}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="divide-y divide-[#DCE4DC]">
            {recentItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onEdit(item)}
                className="w-full px-4 py-3 text-left flex items-center gap-3 hover:bg-[#F5F8F5] active:bg-[#EBF0EA] transition-colors cursor-pointer"
              >
                <CategoryIcon category={item.category} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#16211C] truncate">{item.title}</p>
                  <p className="text-xs text-[#52615A] mt-0.5 truncate">
                    {(() => {
                      const cp = extractCounterpartyFromNote(item.note);
                      return [
                        formatShortDate(item.date, true),
                        item.title !== item.category ? item.category : '',
                        cp,
                      ]
                        .filter(Boolean)
                        .join(' · ');
                    })()}
                  </p>
                </div>
                <span
                  className={`text-sm font-bold tabular-nums whitespace-nowrap shrink-0 ${
                    item.type === 'transfer'
                      ? 'text-[#1D4ED8]'
                      : item.type === 'income'
                        ? 'text-[#146546]'
                        : 'text-[#16211C]'
                  }`}
                >
                  {item.type === 'transfer' ? '⇄ ' : item.type === 'income' ? '+' : '-'}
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
