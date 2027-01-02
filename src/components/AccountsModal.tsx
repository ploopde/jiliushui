import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Banknote,
  Building2,
  Check,
  CheckCircle2,
  CreditCard,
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
import { formatMoney, formatShortDate, todayIso } from '../lib/format';
import { extractCounterpartyFromNote } from '../lib/counterpartyMemory';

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
  const [viewingId, setViewingId] = useState<string | null>(null);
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
    if (!open) {
      setViewingId(null);
      setFormOpen(false);
      setEditingId(null);
      setConfirmDeleteId(null);
    }
  }, [open]);

  useEffect(() => {
    if ((formOpen || viewingId) && scrollBodyRef.current) {
      scrollBodyRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
    if (formOpen) {
      window.setTimeout(() => {
        balanceInputRef.current?.focus();
      }, 60);
    }
  }, [formOpen, editingId, viewingId]);

  const viewingRow = useMemo(
    () => (viewingId ? summary.rows.find((r) => r.account.id === viewingId) || null : null),
    [viewingId, summary.rows]
  );

  if (!open) return null;

  const triggerBanner = (msg: string, highlightId?: string) => {
    setFeedbackBanner(msg);
    if (highlightId) setFlashId(highlightId);
    window.setTimeout(() => setFeedbackBanner(''), 2400);
    if (highlightId) {
      window.setTimeout(() => setFlashId(null), 2200);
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

  const openDetail = (acc: AccountRecord) => {
    setFormOpen(false);
    setEditingId(null);
    setConfirmDeleteId(null);
    setViewingId(acc.id);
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
    triggerBanner(`正在编辑：${acc.name}`);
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
      onToast('请填写账户名称');
      return;
    }
    if (!Number.isFinite(bal) || bal < 0) {
      onToast('请输入有效金额');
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
      triggerBanner(`已更新：${cleanName}`, savedId);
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
      triggerBanner(`已添加：${cleanName}`, newId);
      onToast(`已添加「${cleanName}」`);
    }
  };

  const handleInitPresets = () => {
    const presets = createPresetAccounts();
    onChangeAccounts(presets);
    triggerBanner('已建立常用账户');
    onToast('已建立常用账户');
  };

  const handleDelete = (id: string) => {
    onChangeAccounts(accounts.filter((a) => a.id !== id));
    setConfirmDeleteId(null);
    if (viewingId === id) setViewingId(null);
    triggerBanner('已删除账户');
    onToast('已删除账户');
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
        onClick={() => openDetail(account)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openDetail(account);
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
                    ? `初始 ${formatMoney(account.snapshotBalance)}`
                    : '按流水汇总'
                  : `${account.snapshotDate.slice(5)} ${formatMoney(account.snapshotBalance)}`}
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
              className={`text-[15px] font-bold tabular-nums ${
                isLiability ? 'text-[#D93829]' : 'text-[#1A2B23]'
              }`}
            >
              {formatMoney(estimated)}
            </div>
            <div
              className="mt-1 flex items-center justify-end gap-1.5"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => openEdit(account)}
                className="rounded-lg bg-[#EFF4F1] p-1 text-[#4C5F56] hover:bg-[#DFE9E3] cursor-pointer"
                title="编辑"
              >
                <Pencil className="h-3.5 w-3.5" />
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
                  title="删除"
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
        <div className="flex items-center justify-between border-b border-[#DCE5E0] bg-white px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {(formOpen || viewingRow) && (
              <button
                type="button"
                onClick={() => {
                  if (formOpen) resetForm();
                  else setViewingId(null);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EFF4F1] text-[#1A2B23] hover:bg-[#E1EAE5] cursor-pointer shrink-0"
                aria-label="返回"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <div className="min-w-0">
              <h2 className="text-[16px] font-bold text-[#1A2B23] truncate">
                {formOpen
                  ? editingId
                    ? '修改账户'
                    : '添加账户'
                  : viewingRow
                    ? '账户详情'
                    : '家底账户与净资产'}
              </h2>
              <p className="text-[11px] text-[#667870] truncate">
                {viewingRow && !formOpen
                  ? '查看当前余额构成与关联流水，如需调整可点下方修改'
                  : '自动结合流水推算当前余额'}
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

        {feedbackBanner && (
          <div className="bg-[#E5F6ED] border-b border-[#A8D6BE] px-4 py-2 flex items-center gap-2 text-xs font-semibold text-[#14533E] shrink-0">
            <CheckCircle2 className="h-4 w-4 text-[#15805D] shrink-0" />
            <span className="truncate">{feedbackBanner}</span>
          </div>
        )}

        <div ref={scrollBodyRef} className="flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5 pb-6">
          {formOpen ? (
            <form
              onSubmit={handleSave}
              className="space-y-3 rounded-2xl border border-[#CBD8D1] bg-white p-4 shadow-xs"
            >
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#52655C]">账户类型</label>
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
                  <label className="mb-1 block text-[11px] font-medium text-[#52655C]">账户性质</label>
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value as AccountKind)}
                    className="w-full rounded-xl border border-[#CBD8D1] bg-[#F8FAF9] px-3 py-2 text-[13px] text-[#1A2B23] outline-none focus:border-[#15805D]"
                  >
                    <option value="asset">资产</option>
                    <option value="liability">负债</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#52655C]">账户名称</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="如：中国银行卡、手头现金、亲友借款"
                  className="w-full rounded-xl border border-[#CBD8D1] bg-[#F8FAF9] px-3 py-2 text-[13px] text-[#1A2B23] outline-none focus:border-[#15805D]"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#52655C]">
                  {calcMode === 'all_history'
                    ? kind === 'asset'
                      ? '金额 / 初始底金（元）'
                      : '欠款金额（元）'
                    : kind === 'asset'
                      ? '基准日余额（元）'
                      : '基准日欠款（元）'}
                </label>
                <input
                  ref={balanceInputRef}
                  type="number"
                  step="0.01"
                  min="0"
                  value={snapshotBalance}
                  onChange={(e) => setSnapshotBalance(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-xl border border-[#CBD8D1] bg-[#F8FAF9] px-3 py-2 text-[16px] font-bold text-[#1A2B23] tabular-nums outline-none focus:border-[#15805D]"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-[11px] font-medium text-[#52655C]">流水统计方式</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleCalcModeChange('all_history')}
                    className={`rounded-xl px-2.5 py-2 text-xs font-medium border cursor-pointer transition ${
                      calcMode === 'all_history'
                        ? 'bg-[#EAF5EE] border-[#15805D] text-[#14533E]'
                        : 'bg-[#F8FAF9] border-[#D6DFDA] text-[#53665E]'
                    }`}
                  >
                    汇总全部流水
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCalcModeChange('after_snapshot')}
                    className={`rounded-xl px-2.5 py-2 text-xs font-medium border cursor-pointer transition ${
                      calcMode === 'after_snapshot'
                        ? 'bg-[#EAF5EE] border-[#15805D] text-[#14533E]'
                        : 'bg-[#F8FAF9] border-[#D6DFDA] text-[#53665E]'
                    }`}
                  >
                    从指定日期起算
                  </button>
                </div>
                {calcMode === 'after_snapshot' && (
                  <input
                    type="date"
                    value={snapshotDate || todayIso()}
                    onChange={(e) => setSnapshotDate(e.target.value)}
                    className="w-full rounded-xl border border-[#CBD8D1] bg-[#F8FAF9] px-3 py-2 text-[13px] text-[#1A2B23] outline-none"
                  />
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
                  <label className="mb-1 block text-[11px] font-medium text-[#52655C]">匹配词（逗号隔开）</label>
                  <input
                    value={matchKeyword}
                    onChange={(e) => setMatchKeyword(e.target.value)}
                    placeholder="如 中国银行,储蓄卡"
                    className="w-full rounded-xl border border-[#CBD8D1] bg-[#F8FAF9] px-3 py-2 text-[13px] text-[#1A2B23] outline-none focus:border-[#15805D]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#52655C]">备注（选填）</label>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="借款对象或存放位置等"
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
                  {editingId ? '保存修改' : '确认添加'}
                </button>
              </div>
            </form>
          ) : viewingRow ? (
            <div className="space-y-3.5">
              {(() => {
                const { account, estimated, delta, matchedCount, matchedTransactions } = viewingRow;
                const isLiability = account.kind === 'liability';
                const isAllHistory = account.calcMode === 'all_history' || !account.snapshotDate;
                return (
                  <>
                    <div
                      className={`rounded-2xl border p-4 text-white shadow-sm ${
                        isLiability
                          ? 'border-[#B93022] bg-gradient-to-br from-[#C83B2C] to-[#9E2A1E]'
                          : 'border-[#145D44] bg-gradient-to-br from-[#157B59] to-[#0F5B42]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-white/95 shrink-0">
                            {GROUP_ICONS[account.group] || GROUP_ICONS.other}
                          </span>
                          <div className="min-w-0">
                            <p className="text-[15px] font-bold truncate">{account.name}</p>
                            <p className="text-[11px] text-white/80 truncate">
                              {ACCOUNT_GROUP_LABELS[account.group]} · {isLiability ? '负债' : '资产'}
                              {account.cardTail ? ` · 尾号${account.cardTail}` : ''}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 text-[28px] font-bold tracking-tight tabular-nums">
                        {formatMoney(estimated)}
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-3 border-t border-white/15 pt-2.5 text-[12px]">
                        <div>
                          <div className="text-white/75">
                            {isAllHistory ? '初始底金' : `${account.snapshotDate} 基准`}
                          </div>
                          <div className="mt-0.5 font-semibold tabular-nums">
                            {formatMoney(account.snapshotBalance)}
                          </div>
                        </div>
                        <div>
                          <div className="text-white/75">流水变动（{matchedCount} 笔）</div>
                          <div className="mt-0.5 font-semibold tabular-nums">
                            {delta >= 0 ? '+' : '-'}
                            {formatMoney(Math.abs(delta))}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-[#CBD8D1] bg-white divide-y divide-[#EEF2EF] text-xs">
                      <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-[#5E7067] shrink-0">流水统计方式</span>
                        <span className="font-medium text-[#1A2B23] text-right">
                          {isAllHistory ? '汇总全部历史流水' : `从 ${account.snapshotDate} 后起算`}
                        </span>
                      </div>
                      <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-[#5E7067] shrink-0">匹配关键词</span>
                        <span className="font-medium text-[#1A2B23] text-right break-all">
                          {account.matchKeyword || '未设置（仅按来源或手动关联）'}
                        </span>
                      </div>
                      {account.note ? (
                        <div className="px-4 py-2.5 flex items-start justify-between gap-3">
                          <span className="text-[#5E7067] shrink-0">备注说明</span>
                          <span className="font-medium text-[#1A2B23] text-right leading-relaxed">
                            {account.note}
                          </span>
                        </div>
                      ) : null}
                    </div>

                    <div className="rounded-2xl border border-[#CBD8D1] bg-white overflow-hidden">
                      <div className="px-4 py-2.5 bg-[#F4F8F5] border-b border-[#E3EBE6] flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#1A2B23]">
                          计入此账户的流水明细（{matchedTransactions.length} 笔）
                        </span>
                      </div>
                      {matchedTransactions.length === 0 ? (
                        <div className="px-4 py-5 text-center text-xs text-[#64756D]">
                          暂未匹配到关联流水。可点击下方“修改账户”补充匹配关键词或卡尾号。
                        </div>
                      ) : (
                        <div className="divide-y divide-[#EEF2EF] max-h-[240px] overflow-y-auto">
                          {matchedTransactions.slice(0, 60).map(({ transaction: tx, signedDelta }) => {
                            const cp = extractCounterpartyFromNote(tx.note);
                            const sub = [formatShortDate(tx.date, true), cp || tx.note]
                              .filter(Boolean)
                              .join(' · ');
                            const positive = signedDelta >= 0;
                            return (
                              <div key={tx.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                  <p className="text-[13px] font-medium text-[#1A2B23] truncate">
                                    {tx.title || tx.category}
                                  </p>
                                  <p className="text-[11px] text-[#64756D] truncate mt-0.5">{sub}</p>
                                </div>
                                <span
                                  className={`text-[13px] font-bold tabular-nums shrink-0 ${
                                    isLiability
                                      ? positive
                                        ? 'text-[#D93829]'
                                        : 'text-[#15805D]'
                                      : positive
                                        ? 'text-[#15805D]'
                                        : 'text-[#1A2B23]'
                                  }`}
                                >
                                  {positive ? '+' : '-'}
                                  {formatMoney(Math.abs(signedDelta))}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => openEdit(account)}
                        className="flex-1 min-h-[42px] rounded-xl bg-[#15805D] text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 hover:bg-[#116A4C] cursor-pointer"
                      >
                        <Pencil className="h-4 w-4" />
                        修改这个账户
                      </button>
                      {confirmDeleteId === account.id ? (
                        <button
                          type="button"
                          onClick={() => handleDelete(account.id)}
                          className="min-h-[42px] px-3.5 rounded-xl bg-[#D93829] text-white text-xs font-semibold cursor-pointer shrink-0"
                        >
                          确定删除
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(account.id)}
                          className="min-h-[42px] px-3.5 rounded-xl border border-[#E5B8B4] bg-[#FDF1F0] text-[#D93829] text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          删除
                        </button>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-[#145D44] bg-gradient-to-br from-[#157B59] to-[#0F5B42] p-4 text-white shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] text-white/85">家庭净资产</span>
                  <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-medium">
                    {accounts.length} 个账户
                  </span>
                </div>
                <div className="mt-1 text-[28px] font-bold tracking-tight tabular-nums">
                  {summary.netWorth < 0 ? '-' : ''}
                  {formatMoney(Math.abs(summary.netWorth))}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 border-t border-white/15 pt-2.5 text-[12px]">
                  <div>
                    <div className="text-white/75">总资产</div>
                    <div className="mt-0.5 font-semibold tabular-nums">{formatMoney(summary.totalAssets)}</div>
                  </div>
                  <div>
                    <div className="text-white/75">总负债</div>
                    <div className="mt-0.5 font-semibold tabular-nums">
                      {formatMoney(summary.totalLiabilities)}
                    </div>
                  </div>
                </div>
              </div>

              {pendingReceivableInLedger.count > 0 && (
                <div className="rounded-xl border border-[#BFE0F5] bg-[#EFF8FF] px-3.5 py-2 text-[11.5px] text-[#075985] flex items-center justify-between gap-2">
                  <span>
                    待收回 / 待报销 {pendingReceivableInLedger.count} 笔 ·{' '}
                    <strong className="tabular-nums">{formatMoney(pendingReceivableInLedger.total)}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setGroup('receivable');
                      setKind('asset');
                      setName('待收回/待报销');
                      setSnapshotBalance(String(pendingReceivableInLedger.total));
                      setCalcMode('all_history');
                      setSnapshotDate('');
                      setNote('');
                      setFormOpen(true);
                    }}
                    className="shrink-0 rounded-lg bg-white border border-[#9CD0EE] px-2 py-0.5 text-[10.5px] font-semibold text-[#0369A1] cursor-pointer"
                  >
                    计入
                  </button>
                </div>
              )}

              {accounts.length === 0 && (
                <div className="rounded-2xl border border-[#CBD8D1] bg-white p-5 text-center shadow-xs">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E7F4EE] text-[#15805D]">
                    <Wallet className="h-5 w-5" />
                  </div>
                  <p className="mt-2.5 text-[14px] font-semibold text-[#1A2B23]">还没有添加家庭账户</p>
                  <p className="mt-1 text-[12px] text-[#64756D]">
                    可一键建立常用账户，或手动添加现金、银行卡及借贷项目
                  </p>
                  <div className="mt-4 flex gap-2">
                    <button
                      type="button"
                      onClick={handleInitPresets}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#15805D] px-3 py-2.5 text-[13px] font-semibold text-white hover:bg-[#116A4C] cursor-pointer"
                    >
                      <Sparkles className="h-4 w-4" />
                      一键建立常用账户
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

              {assetRows.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1 text-[12px] font-semibold text-[#475951]">
                    <span>资产账户</span>
                    <span className="tabular-nums text-[#15805D]">{formatMoney(summary.totalAssets)}</span>
                  </div>
                  {assetRows.map((row) => renderAccountCard(row, false))}
                </div>
              )}

              {liabilityRows.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1 text-[12px] font-semibold text-[#475951]">
                    <span>负债账户</span>
                    <span className="tabular-nums text-[#D93829]">{formatMoney(summary.totalLiabilities)}</span>
                  </div>
                  {liabilityRows.map((row) => renderAccountCard(row, true))}
                </div>
              )}

              <button
                type="button"
                onClick={() => setFormOpen(true)}
                className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[#9DB8AA] bg-white py-3 text-[13px] font-semibold text-[#15805D] hover:bg-[#EDF6F1] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                添加新账户
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
