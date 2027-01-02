import React, { useMemo, useState } from 'react';
import {
  Banknote,
  Building2,
  CreditCard,
  Plus,
  Sparkles,
  Trash2,
  Wallet,
  X,
  Pencil,
  Check,
} from 'lucide-react';
import { TransactionRecord } from '../types';
import {
  ACCOUNT_GROUP_LABELS,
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
  credit: <CreditCard className="h-4 w-4 text-[#D93829]" />,
  loan: <Building2 className="h-4 w-4 text-[#7C3AED]" />,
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
  const [snapshotDate, setSnapshotDate] = useState(todayIso());
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const summary = useMemo(() => calculateNetWorth(accounts, transactions), [accounts, transactions]);

  if (!open) return null;

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setKind('asset');
    setGroup('bank');
    setCardTail('');
    setMatchKeyword('');
    setSnapshotBalance('');
    setSnapshotDate(todayIso());
    setFormOpen(false);
  };

  const openEdit = (acc: AccountRecord) => {
    setEditingId(acc.id);
    setName(acc.name);
    setKind(acc.kind);
    setGroup(acc.group);
    setCardTail(acc.cardTail || '');
    setMatchKeyword(acc.matchKeyword || '');
    setSnapshotBalance(String(acc.snapshotBalance));
    setSnapshotDate(acc.snapshotDate || todayIso());
    setFormOpen(true);
  };

  const handleGroupChange = (g: AccountGroup) => {
    setGroup(g);
    if (g === 'credit' || g === 'loan') setKind('liability');
    else if (!editingId) setKind('asset');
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
      onToast('请输入有效的金额');
      return;
    }
    const now = new Date().toISOString();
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
              snapshotBalance: Math.round(bal * 100) / 100,
              snapshotDate: snapshotDate || todayIso(),
              updatedAt: now,
            }
          : a
      );
      onChangeAccounts(next);
      onToast(`已更新「${cleanName}」`);
    } else {
      const created: AccountRecord = {
        id: `acc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        kind,
        group,
        cardTail: cardTail.trim(),
        matchKeyword: matchKeyword.trim(),
        snapshotBalance: Math.round(bal * 100) / 100,
        snapshotDate: snapshotDate || todayIso(),
        updatedAt: now,
      };
      onChangeAccounts([...accounts, created]);
      onToast(`已添加账户「${cleanName}」`);
    }
    resetForm();
  };

  const handleInitPresets = () => {
    const presets = createPresetAccounts();
    onChangeAccounts(presets);
    onToast('已创建常用账户，点击编辑填写当前余额即可');
  };

  const handleDelete = (id: string) => {
    onChangeAccounts(accounts.filter((a) => a.id !== id));
    setConfirmDeleteId(null);
    onToast('已移除该账户');
  };

  const assetRows = summary.rows.filter((r) => r.account.kind === 'asset');
  const liabilityRows = summary.rows.filter((r) => r.account.kind === 'liability');

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0E1E17]/45 backdrop-blur-[2px] sm:items-center"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[#CBD8D1] bg-[#F4F7F5] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#DCE5E0] bg-white px-5 py-3.5">
          <div>
            <h2 className="text-[16px] font-bold text-[#1A2B23]">家庭账户与净资产快照</h2>
            <p className="text-[11px] text-[#667870]">记下基准余额后，按备注/卡尾号自动估算当前结余</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EFF4F1] text-[#4C5F56] hover:bg-[#E1EAE5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5 pb-6">
          {/* Net worth hero card */}
          <div className="rounded-2xl border border-[#145D44] bg-gradient-to-br from-[#157B59] to-[#0F5B42] p-4 text-white shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[12px] text-white/80">预估家庭净资产（元）</span>
              <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-medium">
                {accounts.length} 个账户
              </span>
            </div>
            <div className="mt-1 text-[28px] font-bold tracking-tight tabular-nums">
              {summary.netWorth < 0 ? '-' : ''}¥{formatMoney(Math.abs(summary.netWorth))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-white/15 pt-2.5 text-[12px]">
              <div>
                <div className="text-white/70">总资产</div>
                <div className="mt-0.5 font-semibold tabular-nums">¥{formatMoney(summary.totalAssets)}</div>
              </div>
              <div>
                <div className="text-white/70">总负债</div>
                <div className="mt-0.5 font-semibold tabular-nums">¥{formatMoney(summary.totalLiabilities)}</div>
              </div>
            </div>
          </div>

          {/* Empty state */}
          {accounts.length === 0 && !formOpen && (
            <div className="rounded-2xl border border-[#CBD8D1] bg-white p-5 text-center shadow-xs">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E7F4EE] text-[#15805D]">
                <Wallet className="h-5 w-5" />
              </div>
              <p className="mt-2.5 text-[14px] font-semibold text-[#1A2B23]">还没有添加家庭账户</p>
              <p className="mt-1 text-[12px] leading-relaxed text-[#64756D]">
                可一键添加中国银行卡、微信零钱、支付宝和信用卡，填写当日余额后就能随时查看家庭家底变化。
              </p>
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={handleInitPresets}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#15805D] px-3 py-2.5 text-[13px] font-semibold text-white hover:bg-[#116A4C]"
                >
                  <Sparkles className="h-4 w-4" />
                  一键建立常用账户
                </button>
                <button
                  type="button"
                  onClick={() => setFormOpen(true)}
                  className="rounded-xl border border-[#C6D4CD] bg-white px-3.5 py-2.5 text-[13px] font-medium text-[#2A3D34]"
                >
                  手动添加
                </button>
              </div>
            </div>
          )}

          {/* Add/Edit form */}
          {formOpen && (
            <form
              onSubmit={handleSave}
              className="space-y-2.5 rounded-2xl border border-[#B8D4C6] bg-white p-4 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-[14px] font-bold text-[#1A2B23]">
                  {editingId ? '更新账户快照' : '新增账户'}
                </span>
                <button type="button" onClick={resetForm} className="text-[12px] text-[#64756D]">
                  取消
                </button>
              </div>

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
                  <label className="mb-1 block text-[11px] font-medium text-[#52655C]">计入方式</label>
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value as AccountKind)}
                    className="w-full rounded-xl border border-[#CBD8D1] bg-[#F8FAF9] px-3 py-2 text-[13px] text-[#1A2B23] outline-none focus:border-[#15805D]"
                  >
                    <option value="asset">资产（余额）</option>
                    <option value="liability">负债（欠款）</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#52655C]">账户名称</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例如：中国银行储蓄卡、工资卡"
                  className="w-full rounded-xl border border-[#CBD8D1] bg-[#F8FAF9] px-3 py-2 text-[13px] text-[#1A2B23] outline-none focus:border-[#15805D]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#52655C]">
                    {kind === 'asset' ? '快照余额（元）' : '当前欠款（元）'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={snapshotBalance}
                    onChange={(e) => setSnapshotBalance(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-xl border border-[#CBD8D1] bg-[#F8FAF9] px-3 py-2 text-[13px] text-[#1A2B23] tabular-nums outline-none focus:border-[#15805D]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#52655C]">快照日期</label>
                  <input
                    type="date"
                    value={snapshotDate}
                    onChange={(e) => setSnapshotDate(e.target.value)}
                    className="w-full rounded-xl border border-[#CBD8D1] bg-[#F8FAF9] px-3 py-2 text-[13px] text-[#1A2B23] outline-none focus:border-[#15805D]"
                  />
                </div>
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
                  <label className="mb-1 block text-[11px] font-medium text-[#52655C]">备注匹配词（选填）</label>
                  <input
                    value={matchKeyword}
                    onChange={(e) => setMatchKeyword(e.target.value)}
                    placeholder="如 中国银行 / 微信"
                    className="w-full rounded-xl border border-[#CBD8D1] bg-[#F8FAF9] px-3 py-2 text-[13px] text-[#1A2B23] outline-none focus:border-[#15805D]"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#15805D] py-2.5 text-[13px] font-semibold text-white hover:bg-[#116A4C]"
              >
                <Check className="h-4 w-4" />
                {editingId ? '保存修改' : '添加账户'}
              </button>
            </form>
          )}

          {/* Assets list */}
          {assetRows.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1 text-[12px] font-semibold text-[#475951]">
                <span>资产账户（{assetRows.length}）</span>
                <span className="tabular-nums text-[#15805D]">¥{formatMoney(summary.totalAssets)}</span>
              </div>
              {assetRows.map(({ account, estimated, delta, matchedCount }) => (
                <div
                  key={account.id}
                  className="rounded-2xl border border-[#CBD8D1] bg-white px-3.5 py-3 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EFF5F2]">
                        {GROUP_ICONS[account.group]}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-[14px] font-semibold text-[#1A2B23]">
                          {account.name}
                          {account.cardTail ? (
                            <span className="ml-1.5 text-[11px] font-normal text-[#6B7E75]">
                              尾号{account.cardTail}
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#6B7E75]">
                          基准 {account.snapshotDate.slice(5)} ¥{formatMoney(account.snapshotBalance)}
                          {matchedCount > 0 ? (
                            <span className={delta >= 0 ? 'ml-1.5 text-[#15805D]' : 'ml-1.5 text-[#D93829]'}>
                              ({delta >= 0 ? '+' : ''}
                              {formatMoney(delta)} / {matchedCount}笔)
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[15px] font-bold tabular-nums text-[#1A2B23]">
                        ¥{formatMoney(estimated)}
                      </div>
                      <div className="mt-1 flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(account)}
                          className="rounded-lg bg-[#EFF4F1] p-1 text-[#4A5E55] hover:bg-[#DFE9E3]"
                          title="编辑或更新余额"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {confirmDeleteId === account.id ? (
                          <button
                            type="button"
                            onClick={() => handleDelete(account.id)}
                            className="rounded-lg bg-[#D93829] px-1.5 py-0.5 text-[10px] font-semibold text-white"
                          >
                            确定删
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(account.id)}
                            className="rounded-lg bg-[#FDF1F0] p-1 text-[#D93829] hover:bg-[#F9DDD9]"
                            title="删除账户"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Liabilities list */}
          {liabilityRows.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1 text-[12px] font-semibold text-[#475951]">
                <span>负债账户（{liabilityRows.length}）</span>
                <span className="tabular-nums text-[#D93829]">¥{formatMoney(summary.totalLiabilities)}</span>
              </div>
              {liabilityRows.map(({ account, estimated, delta, matchedCount }) => (
                <div
                  key={account.id}
                  className="rounded-2xl border border-[#DFC9C7] bg-white px-3.5 py-3 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FDF1F0]">
                        {GROUP_ICONS[account.group]}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-[14px] font-semibold text-[#1A2B23]">
                          {account.name}
                          {account.cardTail ? (
                            <span className="ml-1.5 text-[11px] font-normal text-[#6B7E75]">
                              尾号{account.cardTail}
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#6B7E75]">
                          基准 {account.snapshotDate.slice(5)} ¥{formatMoney(account.snapshotBalance)}
                          {matchedCount > 0 ? (
                            <span className="ml-1.5 text-[#D93829]">
                              ({delta >= 0 ? '+' : ''}
                              {formatMoney(delta)} / {matchedCount}笔)
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[15px] font-bold tabular-nums text-[#D93829]">
                        ¥{formatMoney(estimated)}
                      </div>
                      <div className="mt-1 flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(account)}
                          className="rounded-lg bg-[#EFF4F1] p-1 text-[#4A5E55]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {confirmDeleteId === account.id ? (
                          <button
                            type="button"
                            onClick={() => handleDelete(account.id)}
                            className="rounded-lg bg-[#D93829] px-1.5 py-0.5 text-[10px] font-semibold text-white"
                          >
                            确定删
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(account.id)}
                            className="rounded-lg bg-[#FDF1F0] p-1 text-[#D93829]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {!formOpen && accounts.length > 0 && (
            <button
              type="button"
              onClick={() => setFormOpen(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[#9DB8AB] bg-white py-2.5 text-[13px] font-semibold text-[#15805D] hover:bg-[#EDF6F1]"
            >
              <Plus className="h-4 w-4" />
              再添加一个账户
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
