import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Plus,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  AAExpenseItem,
  AAGroup,
  buildSampleAAGroup,
  buildSettlementShareText,
  calculateAASettlement,
  makeAAId,
} from '../lib/aaSettlement';
import { formatMoney, todayIso } from '../lib/format';

interface GroupSplitViewProps {
  groups: AAGroup[];
  hideAmounts: boolean;
  onChangeGroups: (next: AAGroup[]) => void;
  onToast: (msg: string) => void;
}

export function GroupSplitView({
  groups,
  hideAmounts,
  onChangeGroups,
  onToast,
}: GroupSplitViewProps) {
  const [selectedId, setSelectedId] = useState<string>(() => groups[0]?.id || '');
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupMembers, setNewGroupMembers] = useState('我, 朋友A, 朋友B');

  const [newMemberName, setNewMemberName] = useState('');
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expPaidBy, setExpPaidBy] = useState('');
  const [expDate, setExpDate] = useState(todayIso());
  const [expNote, setExpNote] = useState('');
  const [expParticipants, setExpParticipants] = useState<string[]>([]);
  const [expError, setExpError] = useState('');

  const [confirmDeleteExpId, setConfirmDeleteExpId] = useState<string | null>(null);
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState(false);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === selectedId) || groups[0] || null,
    [groups, selectedId]
  );

  const settlement = useMemo(
    () => (activeGroup ? calculateAASettlement(activeGroup) : null),
    [activeGroup]
  );

  const updateActiveGroup = (updater: (g: AAGroup) => AAGroup) => {
    if (!activeGroup) return;
    onChangeGroups(groups.map((g) => (g.id === activeGroup.id ? updater(g) : g)));
  };

  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newGroupName.trim();
    if (!cleanName) return;
    const parsedMembers = Array.from(
      new Set(
        newGroupMembers
          .split(/[,，、\s]+/)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );
    const members = parsedMembers.length >= 2 ? parsedMembers : ['我', '朋友A'];
    const created: AAGroup = {
      id: makeAAId('aa'),
      name: cleanName.slice(0, 30),
      members,
      expenses: [],
      settledKeys: [],
      createdAt: todayIso(),
    };
    onChangeGroups([created, ...groups]);
    setSelectedId(created.id);
    setNewGroupName('');
    setNewGroupMembers('我, 朋友A, 朋友B');
    setShowNewGroup(false);
    onToast(`已创建「${created.name}」`);
  };

  const handleLoadSample = () => {
    const sample = buildSampleAAGroup(todayIso());
    onChangeGroups([sample, ...groups]);
    setSelectedId(sample.id);
    onToast('已载入三人周末出游示例');
  };

  const handleDeleteGroup = () => {
    if (!activeGroup) return;
    if (!confirmDeleteGroup) {
      setConfirmDeleteGroup(true);
      return;
    }
    const next = groups.filter((g) => g.id !== activeGroup.id);
    onChangeGroups(next);
    setSelectedId(next[0]?.id || '');
    setConfirmDeleteGroup(false);
    onToast(`已删除「${activeGroup.name}」`);
  };

  const handleAddMember = () => {
    const clean = newMemberName.trim();
    if (!clean || !activeGroup) return;
    if (activeGroup.members.includes(clean)) {
      onToast('该成员已在列表里');
      return;
    }
    updateActiveGroup((g) => ({ ...g, members: [...g.members, clean] }));
    setNewMemberName('');
  };

  const openExpenseForm = () => {
    if (!activeGroup) return;
    setExpTitle('');
    setExpAmount('');
    setExpPaidBy(activeGroup.members[0] || '我');
    setExpParticipants([...activeGroup.members]);
    setExpDate(todayIso());
    setExpNote('');
    setExpError('');
    setShowAddExpense(true);
  };

  const toggleParticipant = (m: string) => {
    setExpParticipants((prev) =>
      prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]
    );
  };

  const handleSaveExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;
    const amt = Number(expAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setExpError('请输入大于 0 的金额');
      return;
    }
    if (expParticipants.length === 0) {
      setExpError('至少选择 1 位参与平摊的人');
      return;
    }
    const item: AAExpenseItem = {
      id: makeAAId('exp'),
      title: (expTitle.trim() || 'AA共同消费').slice(0, 40),
      amount: Math.round(amt * 100) / 100,
      paidBy: expPaidBy || activeGroup.members[0] || '我',
      participants: expParticipants,
      date: expDate || todayIso(),
      note: expNote.trim().slice(0, 120),
    };
    updateActiveGroup((g) => ({
      ...g,
      expenses: [item, ...g.expenses],
    }));
    setShowAddExpense(false);
    onToast(`已记入 AA：${item.title}`);
  };

  const handleDeleteExpense = (expId: string) => {
    updateActiveGroup((g) => ({
      ...g,
      expenses: g.expenses.filter((x) => x.id !== expId),
    }));
    setConfirmDeleteExpId(null);
    onToast('已移除该笔 AA 支出');
  };

  const handleToggleSettled = (key: string) => {
    if (!activeGroup) return;
    const set = new Set(activeGroup.settledKeys || []);
    if (set.has(key)) set.delete(key);
    else set.add(key);
    updateActiveGroup((g) => ({ ...g, settledKeys: Array.from(set) }));
  };

  const handleCopySummary = async () => {
    if (!activeGroup) return;
    const text = buildSettlementShareText(activeGroup);
    try {
      await navigator.clipboard.writeText(text);
      onToast('已复制清账单，可直接粘贴发给朋友群');
    } catch {
      onToast('当前环境不支持自动复制，请截屏发到群里');
    }
  };

  return (
    <div className="space-y-4">
      {/* Intro & Group Selector */}
      <section className="hero-ledger-surface rounded-3xl p-5 text-white">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Users className="w-5 h-5" />
              多人 AA 与清账
            </h2>
            <p className="text-xs text-white/80 mt-1 leading-relaxed">
              出游、聚餐、拼车时记下「谁垫付、谁平摊」，自动算清最少转账笔数的清账方案
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowNewGroup((v) => !v)}
            className="min-h-[38px] px-3.5 rounded-xl bg-white text-[#1B6B50] text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            新建活动
          </button>
        </div>

        {showNewGroup && (
          <form onSubmit={handleCreateGroup} className="mt-4 pt-3.5 border-t border-white/20 space-y-2.5">
            <input
              type="text"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="活动名称，如：五一三亚行、周末聚餐"
              maxLength={30}
              className="w-full h-10 px-3 rounded-xl bg-white text-sm text-[#16211C] outline-none"
            />
            <input
              type="text"
              value={newGroupMembers}
              onChange={(e) => setNewGroupMembers(e.target.value)}
              placeholder="参与人（用逗号或空格隔开）：我, 张三, 李四"
              className="w-full h-10 px-3 rounded-xl bg-white text-sm text-[#16211C] outline-none"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewGroup(false)}
                className="min-h-[36px] px-3 rounded-lg bg-white/15 text-xs font-medium text-white cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                className="min-h-[36px] px-4 rounded-lg bg-white text-[#1B6B50] text-xs font-semibold cursor-pointer"
              >
                创建活动
              </button>
            </div>
          </form>
        )}

        {groups.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {groups.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  setSelectedId(g.id);
                  setConfirmDeleteGroup(false);
                  setShowAddExpense(false);
                }}
                className={`min-h-[34px] px-3 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeGroup?.id === g.id
                    ? 'bg-white text-[#1B6B50] font-semibold'
                    : 'bg-white/15 text-white hover:bg-white/25'
                }`}
              >
                {g.name}
              </button>
            ))}
          </div>
        )}
      </section>

      {!activeGroup || !settlement ? (
        <section className="card-elevated rounded-3xl p-7 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#EBF3FE] text-[#2563EB] flex items-center justify-center">
            <Users className="w-6 h-6" />
          </div>
          <h3 className="text-base font-semibold text-[#16211C]">还没创建多人 AA 活动</h3>
          <p className="text-xs text-[#6B7872] leading-relaxed">
            无论是朋友自驾游、同事聚餐还是家庭结伴出行，建一个活动就能自动算出谁该转给谁多少钱。
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowNewGroup(true)}
              className="min-h-[42px] px-4 rounded-xl bg-[#1B6B50] text-white text-xs font-semibold cursor-pointer"
            >
              新建第一个 AA 活动
            </button>
            <button
              type="button"
              onClick={handleLoadSample}
              className="min-h-[42px] px-4 rounded-xl bg-white border border-[#DCE2DA] text-[#16211C] text-xs font-medium cursor-pointer"
            >
              试试三人出游示例
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Summary KPI Card */}
          <section className="card-elevated rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[#16211C] truncate">{activeGroup.name}</h3>
                <p className="text-xs text-[#6B7872] mt-0.5 tabular-nums">
                  {activeGroup.members.length} 人参与 · 共 {activeGroup.expenses.length} 笔消费
                </p>
              </div>
              <button
                type="button"
                onClick={handleDeleteGroup}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                  confirmDeleteGroup
                    ? 'bg-[#B42318] text-white'
                    : 'text-[#6B7872] hover:bg-[#FEF3F2] hover:text-[#B42318]'
                }`}
              >
                {confirmDeleteGroup ? '确认删除' : '删除活动'}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#F0F3EE]">
              <div>
                <p className="text-[11px] text-[#6B7872]">活动总花销</p>
                <p className="text-base font-bold text-[#16211C] tabular-nums mt-0.5 truncate">
                  {formatMoney(settlement.total, hideAmounts)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#6B7872]">人均参考</p>
                <p className="text-base font-bold text-[#1B6B50] tabular-nums mt-0.5 truncate">
                  {formatMoney(
                    activeGroup.members.length > 0
                      ? settlement.total / activeGroup.members.length
                      : 0,
                    hideAmounts
                  )}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#6B7872]">待清账笔数</p>
                <p className="text-base font-bold text-[#B45309] tabular-nums mt-0.5">
                  {settlement.transfers.filter((t) => !t.settled).length} 笔
                </p>
              </div>
            </div>

            {/* Participant adder */}
            <div className="pt-2 border-t border-[#F0F3EE] space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#33403A]">
                <span className="text-[#6B7872]">参与人：</span>
                <span>{activeGroup.members.join(' · ')}</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  placeholder="新增参与人姓名"
                  maxLength={12}
                  className="flex-1 h-9 px-3 rounded-xl border border-[#DCE2DA] text-xs outline-none focus:border-[#1B6B50]"
                />
                <button
                  type="button"
                  onClick={handleAddMember}
                  className="h-9 px-3 rounded-xl bg-[#E9F4EE] text-[#1B6B50] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  加人
                </button>
              </div>
            </div>
          </section>

          {/* Auto Settlement Card */}
          <section className="card-elevated rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#16211C]">自动清账方案</h3>
              <button
                type="button"
                onClick={handleCopySummary}
                className="min-h-[34px] px-3 rounded-xl bg-[#E9F4EE] text-[#1B6B50] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                复制清账单
              </button>
            </div>

            {/* Per-member net balance */}
            <div className="divide-y divide-[#F0F3EE]">
              {settlement.balances.map((b) => (
                <div key={b.member} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-[#16211C]">{b.member}</span>
                    <span className="text-[#6B7872] ml-2 tabular-nums">
                      垫付 {formatMoney(b.paid, hideAmounts)} · 应摊 {formatMoney(b.owed, hideAmounts)}
                    </span>
                  </div>
                  <span
                    className={`font-bold tabular-nums whitespace-nowrap shrink-0 ${
                      b.net > 0.005
                        ? 'text-[#1B6B50]'
                        : b.net < -0.005
                          ? 'text-[#B42318]'
                          : 'text-[#6B7872]'
                    }`}
                  >
                    {b.net > 0.005
                      ? `应收 ${formatMoney(b.net, hideAmounts)}`
                      : b.net < -0.005
                        ? `应付 ${formatMoney(Math.abs(b.net), hideAmounts)}`
                        : '已持平'}
                  </span>
                </div>
              ))}
            </div>

            {/* Minimum-transfer instructions */}
            <div className="pt-2.5 border-t border-[#EFF2EE] space-y-2">
              <p className="text-xs font-medium text-[#5F6C66]">最少转账清单</p>
              {settlement.transfers.length === 0 ? (
                <p className="text-xs text-[#6B7872] py-2">账目已持平，暂无需转账清账。</p>
              ) : (
                settlement.transfers.map((t) => (
                  <div
                    key={t.key}
                    className={`rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 border ${
                      t.settled
                        ? 'bg-[#F5F7F4] border-[#E6EAE4] opacity-75'
                        : 'bg-[#FAFBF9] border-[#E6EAE4]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 text-sm">
                      <span className="font-semibold text-[#16211C] truncate">{t.from}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#6B7872] shrink-0" />
                      <span className="font-semibold text-[#16211C] truncate">{t.to}</span>
                      <span className="font-bold text-[#1B6B50] tabular-nums ml-1 whitespace-nowrap">
                        {formatMoney(t.amount, hideAmounts)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleSettled(t.key)}
                      className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                        t.settled
                          ? 'bg-[#E9F4EE] text-[#1B6B50]'
                          : 'bg-[#1B6B50] text-white'
                      }`}
                    >
                      {t.settled && <Check className="w-3 h-3" />}
                      {t.settled ? '已清账' : '标已清'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* AA Expense List */}
          <section className="card-elevated rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#16211C]">AA 消费明细</h3>
              <button
                type="button"
                onClick={openExpenseForm}
                className="min-h-[36px] px-3.5 rounded-xl bg-[#1B6B50] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                记一笔 AA
              </button>
            </div>

            {showAddExpense && (
              <form
                onSubmit={handleSaveExpense}
                className="rounded-2xl bg-[#F7F9F6] border border-[#E6EAE4] p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#16211C]">新增垫付消费</span>
                  <button
                    type="button"
                    onClick={() => setShowAddExpense(false)}
                    className="text-[#6B7872] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="事项，如：晚饭/民宿"
                    value={expTitle}
                    onChange={(e) => setExpTitle(e.target.value)}
                    className="h-10 px-3 rounded-xl bg-white border border-[#DCE2DA] text-xs outline-none"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    inputMode="decimal"
                    placeholder="总金额 ¥"
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    className="h-10 px-3 rounded-xl bg-white border border-[#DCE2DA] text-xs tabular-nums outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-[#6B7872] mb-1">谁垫付的钱</label>
                    <select
                      value={expPaidBy}
                      onChange={(e) => setExpPaidBy(e.target.value)}
                      className="w-full h-10 px-2.5 rounded-xl bg-white border border-[#DCE2DA] text-xs outline-none"
                    >
                      {activeGroup.members.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#6B7872] mb-1">日期</label>
                    <input
                      type="date"
                      value={expDate}
                      onChange={(e) => setExpDate(e.target.value)}
                      className="w-full h-10 px-2.5 rounded-xl bg-white border border-[#DCE2DA] text-xs tabular-nums outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] text-[#6B7872] mb-1.5">
                    谁参与平摊（已选 {expParticipants.length} 人）
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {activeGroup.members.map((m) => {
                      const picked = expParticipants.includes(m);
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => toggleParticipant(m)}
                          className={`min-h-[32px] px-3 rounded-lg text-xs font-medium border cursor-pointer ${
                            picked
                              ? 'bg-[#E9F4EE] border-[#1B6B50] text-[#1B6B50]'
                              : 'bg-white border-[#DCE2DA] text-[#6B7872]'
                          }`}
                        >
                          {picked ? '✓ ' : ''}
                          {m}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <input
                  type="text"
                  placeholder="备注（可选）"
                  value={expNote}
                  onChange={(e) => setExpNote(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl bg-white border border-[#DCE2DA] text-xs outline-none"
                />
                {expError && <p className="text-xs text-[#B42318]">{expError}</p>}
                <button
                  type="submit"
                  className="w-full h-10 rounded-xl bg-[#1B6B50] text-white text-xs font-semibold cursor-pointer"
                >
                  保存并自动重算清账单
                </button>
              </form>
            )}

            {activeGroup.expenses.length === 0 ? (
              <p className="text-xs text-[#6B7872] py-4 text-center">
                还没有 AA 支出，点右上角“记一笔 AA”开始记录谁垫付了多少钱。
              </p>
            ) : (
              <div className="divide-y divide-[#F0F3EE]">
                {activeGroup.expenses.map((exp) => {
                  const perPerson =
                    exp.participants.length > 0 ? exp.amount / exp.participants.length : exp.amount;
                  const isConfirming = confirmDeleteExpId === exp.id;
                  return (
                    <div key={exp.id} className="py-3 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#16211C] truncate">
                            {exp.title}
                          </p>
                          <p className="text-xs text-[#6B7872] mt-0.5 tabular-nums">
                            {exp.paidBy} 垫付 · {exp.participants.length}人平摊（每人{' '}
                            {formatMoney(perPerson, hideAmounts)}）
                          </p>
                          {exp.note && (
                            <p className="text-xs text-[#4C5953] mt-0.5">{exp.note}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-sm font-bold text-[#16211C] tabular-nums">
                            {formatMoney(exp.amount, hideAmounts)}
                          </span>
                          {!isConfirming && (
                            <button
                              type="button"
                              aria-label="删除"
                              onClick={() => setConfirmDeleteExpId(exp.id)}
                              className="min-w-[30px] min-h-[30px] flex items-center justify-center rounded-lg text-[#8C9891] hover:text-[#B42318] hover:bg-[#FEF3F2] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      {isConfirming && (
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteExpId(null)}
                            className="min-h-[30px] px-2.5 rounded-lg border border-[#DCE2DA] text-xs cursor-pointer"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(exp.id)}
                            className="min-h-[30px] px-2.5 rounded-lg bg-[#B42318] text-white text-xs font-semibold cursor-pointer"
                          >
                            确认删除
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
