import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Banknote,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  HelpCircle,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { TransactionRecord } from '../types';
import {
  ACCOUNT_GROUP_LABELS,
  AccountCalcMode,
  AccountGroup,
  AccountKind,
  AccountRecord,
  calculateNetWorth,
  createPresetAccounts,
} from '../lib/accounts';
import { formatMoney, todayIso } from '../lib/format';

interface AccountsModalProps {
  open: boolean;
  onClose: () => void;
  accounts: AccountRecord[];
  transactions: TransactionRecord[];
  onChangeAccounts: (next: AccountRecord[]) => void;
  onToast: (msg: string) => void;
}

const GROUP_ICONS: Record<AccountGroup, React.ReactNode> = {
  bank: <Building2 className="h-4 w-4 text-[#15805D]" />,
  wechat: <Wallet className="h-4 w-4 text-[#16A34A]" />,
  alipay: <Wallet className="h-4 w-4 text-[#2563EB]" />,
  cash: <Banknote className="h-4 w-4 text-[#B45309]" />,
  receivable: <ArrowUpRight className="h-4 w-4 text-[#0284C7]" />,
  credit: <CreditCard className="h-4 w-4 text-[#D93829]" />,
  loan: <Building2 className="h-4 w-4 text-[#7C3AED]" />,
  payable: <ArrowDownLeft className="h-4 w-4 text-[#DC2626]" />,
  other: <Wallet className="h-4 w-4 text-[#5E6D66]" />,
};

export const AccountsModal: React.FC<AccountsModalProps> = ({
  open,
  onClose,
  accounts,
  transactions,
  onChangeAccounts,
  onToast,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<AccountKind>('asset');
  const [group, setGroup] = useState<AccountGroup>('bank');
  const [cardTail, setCardTail] = useState('');
  const [matchKeyword, setMatchKeyword] = useState('');
  const [snapshotBalance, setSnapshotBalance] = useState('');
  const [calcMode, setCalcMode] = useState<AccountCalcMode>('all_history');
  const [snapshotDate, setSnapshotDate] = useState('');
  const [note, setNote] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState('');
  const [flashId, setFlashId] = useState<string | null>(null);

  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const balanceInputRef = useRef<HTMLInputElement | null>(null);

  const summary = useMemo(() => calculateNetWorth(accounts, transactions), [accounts, transactions]);

  // Summarize pending loans / reimbursements recorded in ledger for transparent cross-reference
  const pendingReceivableInLedger = useMemo(() => {
    let total = 0;
    let count = 0;
    for (const t of transactions) {
      if (t.reimburseStatus === 'lent_pending' || t.reimburseStatus === 'reimburse_pending') {
        total += t.amount;
        count++;
      }
    }
    return { total: Math.round(total * 100) / 100, count };
  }, [transactions]);

  useEffect(() => {
    if (formOpen && scrollBodyRef.current) {
      scrollBodyRef.current.scrollTo({ top: 0, behavior: 'auto' });
      window.setTimeout(() => {
        balanceInputRef.current?.focus();
      }, 60);
    }
  }, [formOpen, editingId]);

  if (!open) return null;

  const triggerBanner = (msg: string, highlightId?: string) => {
    setFeedbackBanner(msg);
    if (highlightId) setFlashId(highlightId);
    window.setTimeout(() => setFeedbackBanner(''), 2800);
    if (highlightId) {
      window.setTimeout(() => setFlashId(null), 2400);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setKind('asset');
    setGroup('bank');
    setCardTail('');
    setMatchKeyword('');
    setSnapshotBalance('');
    setCalcMode('all_history');
    setSnapshotDate('');
    setNote('');
    setFormOpen(false);
  };

  const openEdit = (acc: AccountRecord) => {
    setEditingId(acc.id);
    setName(acc.name);
    setKind(acc.kind);
    setGroup(acc.group);
    setCardTail(acc.cardTail || '');
    setMatchKeyword(acc.matchKeyword || '');
    setSnapshotBalance(acc.snapshotBalance ? String(acc.snapshotBalance) : '0');
    const isAll = acc.calcMode === 'all_history' || !acc.snapshotDate;
    setCalcMode(isAll ? 'all_history' : 'after_snapshot');
    setSnapshotDate(acc.snapshotDate || '');
    setNote(acc.note || '');
    setFormOpen(true);
    triggerBanner(`已打开「${acc.name}」修改页，请填写金额后保存`);
  };

  const openQuickNew = (preset: {
    group: AccountGroup;
    kind: AccountKind;
    name: string;
    matchKeyword: string;
    noteHint?: string;
  }) => {
    setEditingId(null);
    setGroup(preset.group);
    setKind(preset.kind);
    setName(preset.name);
    setMatchKeyword(preset.matchKeyword);
    setCardTail('');
    setSnapshotBalance('');
    setCalcMode('all_history');
    setSnapshotDate('');
    setNote(preset.noteHint || '');
    setFormOpen(true);
    triggerBanner(`正在添加「${preset.name}」，填写金额后保存`);
  };

  const handleGroupChange = (g: AccountGroup) => {
    setGroup(g);
    if (g === 'credit' || g === 'loan' || g === 'payable') {
      setKind('liability');
    } else {
      setKind('asset');
    }
  };

  const handleCalcModeChange = (mode: AccountCalcMode) => {
    setCalcMode(mode);
    if (mode === 'all_history') {
      setSnapshotDate('');
    } else if (!snapshotDate) {
      setSnapshotDate(todayIso());
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const bal = Number(snapshotBalance || 0);
    if (!cleanName) {
      onToast('请填写账户或款项名称');
      return;
    }
    if (!Number.isFinite(bal) || bal < 0) {
      onToast('请输入有效的金额');
      return;
    }
    const now = new Date().toISOString();
    const effectiveDate = calcMode === 'all_history' ? '' : snapshotDate || todayIso();
    const cleanBal = Math.round(bal * 100) / 100;

    if (editingId) {
      const next = accounts.map((a) =>
        a.id === editingId
          ? {
              ...a,
              name: cleanName,
              kind,
              group,
              cardTail: cardTail.trim(),
              matchKeyword: matchKeyword.trim(),
              snapshotBalance: cleanBal,
              snapshotDate: effectiveDate,
              calcMode,
              note: note.trim(),
              updatedAt: now,
            }
          : a
      );
      const savedId = editingId;
      onChangeAccounts(next);
      resetForm();
      triggerBanner(`已成功更新「${cleanName}」（初始/基准 ¥${formatMoney(cleanBal)}）`, savedId);
      onToast(`已更新「${cleanName}」`);
    } else {
      const newId = `acc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const created: AccountRecord = {
        id: newId,
        name: cleanName,
        kind,
        group,
        cardTail: cardTail.trim(),
        matchKeyword: matchKeyword.trim(),
        snapshotBalance: cleanBal,
        snapshotDate: effectiveDate,
        calcMode,
        note: note.trim(),
        updatedAt: now,
      };
      onChangeAccounts([...accounts, created]);
      resetForm();
      triggerBanner(`已添加「${cleanName}」¥${formatMoney(cleanBal)}`, newId);
      onToast(`已添加「${cleanName}」`);
    }
  };

  const handleInitPresets = () => {
    const presets = createPresetAccounts();
    onChangeAccounts(presets);
    triggerBanner('已建立 5 个常用账户并自动统计已导入流水，点击任意一项可补充底金');
    onToast('已创建常用账户并汇总已记流水');
  };

  const handleDelete = (id: string) => {
    onChangeAccounts(accounts.filter((a) => a.id !== id));
    setConfirmDeleteId(null);
    triggerBanner('已移除该账户');
    onToast('已移除该账户');
  };

  const assetRows = summary.rows.filter((r) => r.account.kind === 'asset');
  const liabilityRows = summary.rows.filter((r) => r.account.kind === 'liability');

  const renderAccountCard = (row: (typeof summary.rows)[number], isLiability: boolean) => {
    const { account, estimated, delta, matchedCount } = row;
    const isFlashed = flashId === account.id;
    const isAllHistory = account.calcMode === 'all_history' || !account.snapshotDate;
    return (
      <div
        key={account.id}
        role="button"
        tabIndex={0}
        onClick={() => openEdit(account)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openEdit(account);
          }
        }}
        className={`w-full text-left rounded-2xl border px-3.5 py-3 shadow-xs transition-all active:scale-[0.985] cursor-pointer ${
          isFlashed
            ? 'border-[#15805D] bg-[#E8F7EF] ring-2 ring-[#15805D]/40'
            : isLiability
              ? 'border-[#DFC9C7] bg-white hover:border-[#D93829]'
              : 'border-[#CBD8D1] bg-white hover:border-[#15805D]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5 flex-1">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                isLiability ? 'bg-[#FDF1F0]' : 'bg-[#EFF5F2]'
              }`}
            >
              {GROUP_ICONS[account.group] || GROUP_ICONS.other}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="truncate text-[14px] font-semibold text-[#1A2B23]">{account.name}</span>
                {account.cardTail ? (
                  <span className="shrink-0 text-[11px] font-normal text-[#6B7E75]">
                    尾号{account.cardTail}
                  </span>
                ) : null}
                {isFlashed && (
                  <span className="shrink-0 rounded-md bg-[#15805D] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    已更新
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-[11px] text-[#6B7E75] truncate">
                {isAllHistory
                  ? account.snapshotBalance > 0
                    ? `底金 ¥${formatMoney(account.snapshotBalance)}`
                    : '全期流水汇总'
                  : `${account.snapshotDate.slice(5)}基准 ¥${formatMoney(account.snapshotBalance)}`}
                {matchedCount > 0 ? (
                  <span
                    className={
                      isLiability
                        ? 'ml-1.5 text-[#D93829]'
                        : delta >= 0
                          ? 'ml-1.5 text-[#15805D]'
                          : 'ml-1.5 text-[#D93829]'
                    }
                  >
                    ({delta >= 0 ? '+' : ''}
                    {formatMoney(delta)} / {matchedCount}笔)
                  </span>
                ) : null}
                {account.note ? <span className="ml-1.5 text-[#7B8B83]">· {account.note}</span> : null}
              </div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div
              className={`text-[15px] font-bold tabular-nums flex items-center justify-end gap-0.5 ${
                isLiability ? 'text-[#D93829]' : 'text-[#1A2B23]'
              }`}
            >
              <span>¥{formatMoney(estimated)}</span>
              <ChevronRight className="h-3.5 w-3.5 text-[#9AA8A1]" />
            </div>
            <div
              className="mt-1 flex items-center justify-end gap-1.5"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => openEdit(account)}
                className="rounded-lg bg-[#EFF4F1] px-2 py-0.5 text-[10.5px] font-medium text-[#3A5247] hover:bg-[#DFE9E3] inline-flex items-center gap-1 cursor-pointer"
                title="点击填改金额"
              >
                <Pencil className="h-3 w-3" />
                改金额
              </button>
              {confirmDeleteId === account.id ? (
                <button
                  type="button"
                  onClick={() => handleDelete(account.id)}
                  className="rounded-lg bg-[#D93829] px-1.5 py-0.5 text-[10px] font-semibold text-white cursor-pointer"
                >
                  确定删
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(account.id)}
                  className="rounded-lg bg-[#FDF1F0] p-1 text-[#D93829] hover:bg-[#F9DDD9] cursor-pointer"
                  title="删除账户"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0E1E17]/45 backdrop-blur-[2px] sm:items-center"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[#CBD8D1] bg-[#F4F7F5] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-[#DCE5E0] bg-white px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {formOpen && (
              <button
                type="button"
                onClick={resetForm}
                className="flex h-8 px-2.5 items-center gap-1 rounded-xl bg-[#EFF4F1] text-xs font-semibold text-[#1A2B23] hover:bg-[#E1EAE5] cursor-pointer shrink-0"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                返回
              </button>
            )}
            <div className="min-w-0">
              <h2 className="text-[16px] font-bold text-[#1A2B23] truncate">
                {formOpen ? (editingId ? `修改：${name}` : '新增家底/借款项目') : '家底账户与净资产'}
              </h2>
              <p className="text-[11px] text-[#667870] truncate">
                {formOpen
                  ? '输入当前实际金额，保存后自动回到账户总览'
                  : '含银行卡/微信/支付宝/现金/借出与负债，点击任意项直接填改'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EFF4F1] text-[#4C5F56] hover:bg-[#E1EAE5] cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Dynamic confirmation / transition toast banner inside modal (always visible above scroll!) */}
        {feedbackBanner && (
          <div className="bg-[#E5F6ED] border-b border-[#A8D6BE] px-4 py-2 flex items-center gap-2 text-xs font-semibold text-[#14533E] shrink-0">
            <CheckCircle2 className="h-4 w-4 text-[#15805D] shrink-0" />
            <span className="truncate">{feedbackBanner}</span>
          </div>
        )}

        <div ref={scrollBodyRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5 pb-6">
          {formOpen ? (
            /* === DEDICATED EDIT / ADD SCREEN (no scrolling away!) === */
            <form
              onSubmit={handleSave}
              className="space-y-3 rounded-2xl border border-[#B8D4C6] bg-white p-4 shadow-sm"
            >
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#52655C]">账户/款项类型</label>
                  <select
                    value={group}
                    onChange={(e) => handleGroupChange(e.target.value as AccountGroup)}
                    className="w-full rounded-xl border border-[#CBD8D1] bg-[#F8FAF9] px-3 py-2 text-[13px] text-[#1A2B23] outline-none focus:border-[#15805D]"
                  >
                    {(Object.keys(ACCOUNT_GROUP_LABELS) as AccountGroup[]).map((g) => (
                      <option key={g} value={g}>
                        {ACCOUNT_GROUP_LABELS[g]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#52655C]">计入净资产方式</label>
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value as AccountKind)}
                    className="w-full rounded-xl border border-[#CBD8D1] bg-[#F8FAF9] px-3 py-2 text-[13px] text-[#1A2B23] outline-none focus:border-[#15805D]"
                  >
                    <option value="asset">资产（算作家里有的钱）</option>
                    <option value="liability">负债（算作欠别人的钱）</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#52655C]">名称</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="如：手头现金、中国银行卡、借给表弟、向亲戚借钱"
                  className="w-full rounded-xl border border-[#CBD8D1] bg-[#F8FAF9] px-3 py-2 text-[13px] text-[#1A2B23] outline-none focus:border-[#15805D]"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#52655C]">
                  {group === 'cash'
                    ? '当前手头现金金额（元，如 150000）'
                    : group === 'receivable'
                      ? '别人欠我的总金额（元）'
                      : group === 'payable'
                        ? '我欠别人总金额（元）'
                        : calcMode === 'all_history'
                          ? kind === 'asset'
                            ? '导入前初始底金（元，若全靠流水汇总填 0）'
                            : '初始欠款（元，若全靠流水汇总填 0）'
                          : kind === 'asset'
                            ? '该日期当天的账户实际余额（元）'
                            : '该日期当天的实际欠款（元）'}
                </label>
                <input
                  ref={balanceInputRef}
                  type="number"
                  step="0.01"
                  min="0"
                  value={snapshotBalance}
                  onChange={(e) => setSnapshotBalance(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-xl border-[1.5px] border-[#9EC6B3] bg-[#F7FBF9] px-3 py-2.5 text-[18px] font-bold text-[#1A2B23] tabular-nums outline-none focus:border-[#15805D]"
                />
              </div>

              {/* Calculation mode switcher */}
              <div className="rounded-xl bg-[#F6F9F7] border border-[#DCE6E0] p-3 space-y-2">
                <span className="block text-[11px] font-semibold text-[#3C5248]">如何结合“流水”计算？</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleCalcModeChange('all_history')}
                    className={`rounded-xl px-2.5 py-2 text-left text-[11.5px] border cursor-pointer transition ${
                      calcMode === 'all_history'
                        ? 'bg-[#EAF5EE] border-[#15805D] text-[#14533E] font-semibold'
                        : 'bg-white border-[#D6DFDA] text-[#53665E]'
                    }`}
                  >
                    <div>汇总全部已记流水</div>
                    <div className="text-[10px] font-normal opacity-80 mt-0.5">导入的历史账单自动算入</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCalcModeChange('after_snapshot')}
                    className={`rounded-xl px-2.5 py-2 text-left text-[11.5px] border cursor-pointer transition ${
                      calcMode === 'after_snapshot'
                        ? 'bg-[#EAF5EE] border-[#15805D] text-[#14533E] font-semibold'
                        : 'bg-white border-[#D6DFDA] text-[#53665E]'
                    }`}
                  >
                    <div>从指定日期往后算</div>
                    <div className="text-[10px] font-normal opacity-80 mt-0.5">核对今日余额后只加减新账</div>
                  </button>
                </div>
                {calcMode === 'after_snapshot' && (
                  <div className="pt-1">
                    <label className="mb-1 block text-[11px] text-[#52655C]">基准起算日期（该日之后的流水才计入）</label>
                    <input
                      type="date"
                      value={snapshotDate || todayIso()}
                      onChange={(e) => setSnapshotDate(e.target.value)}
                      className="w-full rounded-xl border border-[#CBD8D1] bg-white px-3 py-2 text-[13px] text-[#1A2B23] outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#52655C]">卡尾号（选填）</label>
                  <input
                    value={cardTail}
                    onChange={(e) => setCardTail(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="如 5286"
                    className="w-full rounded-xl border border-[#CBD8D1] bg-[#F8FAF9] px-3 py-2 text-[13px] text-[#1A2B23] outline-none focus:border-[#15805D]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#52655C]">自动匹配词（逗号分隔）</label>
                  <input
                    value={matchKeyword}
                    onChange={(e) => setMatchKeyword(e.target.value)}
                    placeholder="如 中国银行,储蓄卡"
                    className="w-full rounded-xl border border-[#CBD8D1] bg-[#F8FAF9] px-3 py-2 text-[13px] text-[#1A2B23] outline-none focus:border-[#15805D]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#52655C]">备注说明（如借款对象/存放地点，选填）</label>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="例如：家中保险柜现金 / 借给张叔明年还"
                  className="w-full rounded-xl border border-[#CBD8D1] bg-[#F8FAF9] px-3 py-2 text-[13px] text-[#1A2B23] outline-none focus:border-[#15805D]"
                />
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-xl border border-[#CBD8D1] bg-white px-4 py-2.5 text-[13px] font-medium text-[#475951] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#15805D] py-2.5 text-[13px] font-semibold text-white hover:bg-[#116A4C] cursor-pointer"
                >
                  <Check className="h-4 w-4" />
                  {editingId ? '保存并更新金额' : '保存添加'}
                </button>
              </div>
            </form>
          ) : (
            /* === OVERVIEW & ACCOUNT LIST === */
            <>
              {/* Net worth hero card */}
              <div className="rounded-2xl border border-[#145D44] bg-gradient-to-br from-[#157B59] to-[#0F5B42] p-4 text-white shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] text-white/85">家庭净资产（资产 - 负债）</span>
                  <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-medium">
                    {accounts.length} 项
                  </span>
                </div>
                <div className="mt-1 text-[28px] font-bold tracking-tight tabular-nums">
                  {summary.netWorth < 0 ? '-' : ''}¥{formatMoney(Math.abs(summary.netWorth))}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-white/15 pt-2.5 text-[12px]">
                  <div>
                    <div className="text-white/75">总资产（卡/微信/现金/别人欠我）</div>
                    <div className="mt-0.5 font-semibold tabular-nums">¥{formatMoney(summary.totalAssets)}</div>
                  </div>
                  <div>
                    <div className="text-white/75">总负债（信用卡/房贷/私人借款）</div>
                    <div className="mt-0.5 font-semibold tabular-nums">¥{formatMoney(summary.totalLiabilities)}</div>
                  </div>
                </div>
              </div>

              {/* Plain-language guide explaining what this tracks and how data flows in */}
              <div className="rounded-2xl border border-[#D4E2DA] bg-white px-3.5 py-2.5 text-[11.5px] leading-relaxed text-[#485C53] flex items-start gap-2">
                <HelpCircle className="h-4 w-4 text-[#15805D] shrink-0 mt-0.5" />
                <div>
                  <strong className="text-[#1A2B23]">家底账户怎么用？</strong>
                  已导入或自动抓到的微信/支付宝/银行卡流水会自动算入余额；像<strong>15万现金</strong>、<strong>别人欠我的钱</strong>、<strong>我欠亲友的钱</strong>，直接点击下方卡片即可填写修改。
                </div>
              </div>

              {pendingReceivableInLedger.count > 0 && (
                <div className="rounded-xl border border-[#BFE0F5] bg-[#EFF8FF] px-3.5 py-2 text-[11.5px] text-[#075985] flex items-center justify-between gap-2">
                  <span>
                    流水中另有 {pendingReceivableInLedger.count} 笔「待收回/待报销」合计{' '}
                    <strong className="tabular-nums">¥{formatMoney(pendingReceivableInLedger.total)}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      openQuickNew({
                        group: 'receivable',
                        kind: 'asset',
                        name: '待收回/待报销款',
                        matchKeyword: '',
                        noteHint: '对应流水中借出与待报销款',
                      })
                    }
                    className="shrink-0 rounded-lg bg-white border border-[#9CD0EE] px-2 py-1 text-[10.5px] font-semibold text-[#0369A1] cursor-pointer"
                  >
                    记入家底
                  </button>
                </div>
              )}

              {/* Empty state */}
              {accounts.length === 0 && (
                <div className="rounded-2xl border border-[#CBD8D1] bg-white p-5 text-center shadow-xs">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E7F4EE] text-[#15805D]">
                    <Wallet className="h-5 w-5" />
                  </div>
                  <p className="mt-2.5 text-[14px] font-semibold text-[#1A2B23]">还没有建立家底账户</p>
                  <p className="mt-1 text-[12px] leading-relaxed text-[#64756D]">
                    一键建立后会自动把您已导入/记录的微信、支付宝、银行卡流水汇总出来，并可随时添加现金与亲友借贷。
                  </p>
                  <div className="mt-4 flex gap-2">
                    <button
                      type="button"
                      onClick={handleInitPresets}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#15805D] px-3 py-2.5 text-[13px] font-semibold text-white hover:bg-[#116A4C] cursor-pointer"
                    >
                      <Sparkles className="h-4 w-4" />
                      一键建立并汇总流水
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormOpen(true)}
                      className="rounded-xl border border-[#C6D4CD] bg-white px-3.5 py-2.5 text-[13px] font-medium text-[#2A3D34] cursor-pointer"
                    >
                      手动添加
                    </button>
                  </div>
                </div>
              )}

              {/* Assets list */}
              {assetRows.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1 text-[12px] font-semibold text-[#475951]">
                    <span>资产账户（点任意一项可直接填改）</span>
                    <span className="tabular-nums text-[#15805D]">¥{formatMoney(summary.totalAssets)}</span>
                  </div>
                  {assetRows.map((row) => renderAccountCard(row, false))}
                </div>
              )}

              {/* Liabilities list */}
              {liabilityRows.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1 text-[12px] font-semibold text-[#475951]">
                    <span>负债账户（信用卡/贷款/欠私人钱）</span>
                    <span className="tabular-nums text-[#D93829]">¥{formatMoney(summary.totalLiabilities)}</span>
                  </div>
                  {liabilityRows.map((row) => renderAccountCard(row, true))}
                </div>
              )}

              {/* Quick-add buttons covering Cash, Receivable (别人欠我), Payable (我欠别人), Bank */}
              <div className="pt-1 space-y-2">
                <p className="px-1 text-[11px] font-semibold text-[#5E6D66]">快捷新增家底 / 借贷项目：</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      openQuickNew({
                        group: 'cash',
                        kind: 'asset',
                        name: '手头现金',
                        matchKeyword: '现金',
                        noteHint: '家里/随身现金',
                      })
                    }
                    className="rounded-xl border border-[#E6CFA2] bg-[#FFFBEB] px-3 py-2 text-left text-xs font-semibold text-[#92400E] hover:bg-[#FEF3C7] flex items-center gap-1.5 cursor-pointer"
                  >
                    <Banknote className="h-3.5 w-3.5 shrink-0" />
                    + 手头现金（如15万）
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openQuickNew({
                        group: 'receivable',
                        kind: 'asset',
                        name: '别人欠我（借出款）',
                        matchKeyword: '借出,借给',
                        noteHint: '亲友借款/待收款',
                      })
                    }
                    className="rounded-xl border border-[#BAE6FD] bg-[#F0F9FF] px-3 py-2 text-left text-xs font-semibold text-[#0369A1] hover:bg-[#E0F2FE] flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                    + 别人欠我（借出）
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openQuickNew({
                        group: 'payable',
                        kind: 'liability',
                        name: '私人借款（我欠别人）',
                        matchKeyword: '借入,私人借款',
                        noteHint: '向亲戚/朋友借入',
                      })
                    }
                    className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-left text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2] flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowDownLeft className="h-3.5 w-3.5 shrink-0" />
                    + 我欠别人（私人借款）
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormOpen(true)}
                    className="rounded-xl border border-[#C6D4CD] bg-white px-3 py-2 text-left text-xs font-semibold text-[#15805D] hover:bg-[#EDF6F1] flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5 shrink-0" />
                    + 其他银行卡/贷款
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
