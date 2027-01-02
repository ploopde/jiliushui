import React, { useState } from 'react';
import { Check, Minus, Plus, Target, Trash2, X } from 'lucide-react';
import { calculateGoalProgress, SavingsGoal } from '../lib/savingsGoals';
import { formatMoney, todayIso } from '../lib/format';

interface SavingsGoalsModalProps {
  open: boolean;
  onClose: () => void;
  goals: SavingsGoal[];
  hideAmounts?: boolean;
  onChangeGoals: (next: SavingsGoal[]) => void;
  onToast: (msg: string) => void;
}

export const SavingsGoalsModal: React.FC<SavingsGoalsModalProps> = ({
  open,
  onClose,
  goals,
  hideAmounts = false,
  onChangeGoals,
  onToast,
}) => {
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [currentAmount, setCurrentAmount] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [adjustId, setAdjustId] = useState<string | null>(null);
  const [adjustAmount, setAdjustAmount] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (!open) return null;

  const today = todayIso();
  const totalSaved = goals.reduce((s, g) => s + Math.max(0, g.currentAmount), 0);
  const totalTarget = goals.reduce((s, g) => s + Math.max(0, g.targetAmount), 0);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim().slice(0, 24);
    const target = Number(targetAmount);
    const cur = Number(currentAmount || 0);
    if (!cleanName || !Number.isFinite(target) || target <= 0) {
      onToast('请填写目标名称和目标金额');
      return;
    }
    const created: SavingsGoal = {
      id: `goal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      targetAmount: Math.round(target * 100) / 100,
      currentAmount: Number.isFinite(cur) && cur >= 0 ? Math.round(cur * 100) / 100 : 0,
      targetDate: targetDate || undefined,
      updatedAt: new Date().toISOString(),
    };
    onChangeGoals([created, ...goals]);
    setName('');
    setTargetAmount('');
    setCurrentAmount('');
    setTargetDate('');
    setFormOpen(false);
    onToast(`已创建存钱目标「${cleanName}」`);
  };

  const handleAdjust = (goal: SavingsGoal, delta: number) => {
    const val = Math.abs(delta);
    if (!Number.isFinite(val) || val <= 0) return;
    const nextVal = Math.max(0, Math.round((goal.currentAmount + delta) * 100) / 100);
    onChangeGoals(
      goals.map((g) =>
        g.id === goal.id ? { ...g, currentAmount: nextVal, updatedAt: new Date().toISOString() } : g
      )
    );
    setAdjustId(null);
    setAdjustAmount('');
    onToast(delta > 0 ? `已存入 ¥${formatMoney(val)}` : `已取出 ¥${formatMoney(val)}`);
  };

  const handleDelete = (id: string) => {
    onChangeGoals(goals.filter((g) => g.id !== id));
    setConfirmDeleteId(null);
    onToast('已删除该存钱目标');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0E1E17]/45 backdrop-blur-[2px] sm:items-center"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[#CBD8D1] bg-[#F4F7F5] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#DCE5E0] bg-white px-5 py-3.5">
          <div>
            <h2 className="text-[16px] font-bold text-[#1A2B23]">存钱目标与心愿进度</h2>
            <p className="text-[11px] text-[#667870]">年度储蓄、应急备用金、旅游基金或提前还贷</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EFF4F1] text-[#4C5F56] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5 pb-6">
          <div className="rounded-2xl border border-[#145D44] bg-gradient-to-br from-[#157B59] to-[#0F5B42] p-4 text-white">
            <div className="flex items-center justify-between text-xs text-white/80">
              <span>累计已攒</span>
              <span>{goals.length} 个目标</span>
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums">
              ¥{formatMoney(totalSaved, hideAmounts)}
              {totalTarget > 0 ? (
                <span className="ml-2 text-xs font-normal text-white/75">
                  / 目标 ¥{formatMoney(totalTarget, hideAmounts)}
                </span>
              ) : null}
            </div>
          </div>

          {goals.length === 0 && !formOpen && (
            <div className="rounded-2xl border border-[#CBD8D1] bg-white p-5 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E7F4EE] text-[#15805D]">
                <Target className="h-5 w-5" />
              </div>
              <p className="mt-2.5 text-sm font-semibold text-[#1A2B23]">还没有设定存钱目标</p>
              <p className="mt-1 text-xs text-[#64756D]">比如“2027年存够 5 万元”、“父母医疗备用金”</p>
              <button
                type="button"
                onClick={() => setFormOpen(true)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#15805D] px-4 py-2.5 text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                新建第一个目标
              </button>
            </div>
          )}

          {formOpen && (
            <form
              onSubmit={handleCreate}
              className="space-y-2.5 rounded-2xl border border-[#B8D4C6] bg-white p-4 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-[#1A2B23]">新建存钱目标</span>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="text-xs text-[#64756D] cursor-pointer"
                >
                  取消
                </button>
              </div>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="目标名称，如：全家旅游基金、应急金"
                className="w-full rounded-xl border border-[#CBD8D1] bg-[#F8FAF9] px-3 py-2 text-xs outline-none focus:border-[#15805D]"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min="1"
                  step="100"
                  value={targetAmount}
                  onChange={(e) => setTargetAmount(e.target.value)}
                  placeholder="目标金额（元）"
                  className="w-full rounded-xl border border-[#CBD8D1] bg-[#F8FAF9] px-3 py-2 text-xs tabular-nums outline-none focus:border-[#15805D]"
                />
                <input
                  type="number"
                  min="0"
                  step="100"
                  value={currentAmount}
                  onChange={(e) => setCurrentAmount(e.target.value)}
                  placeholder="当前已攒（选填）"
                  className="w-full rounded-xl border border-[#CBD8D1] bg-[#F8FAF9] px-3 py-2 text-xs tabular-nums outline-none focus:border-[#15805D]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-[#5D6963]">期望达成日期（选填，用于估算每月存多少）</label>
                <input
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  className="w-full rounded-xl border border-[#CBD8D1] bg-[#F8FAF9] px-3 py-2 text-xs outline-none focus:border-[#15805D]"
                />
              </div>
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-1 rounded-xl bg-[#15805D] py-2.5 text-xs font-semibold text-white cursor-pointer"
              >
                <Check className="h-4 w-4" />
                保存目标
              </button>
            </form>
          )}

          {goals.map((g) => {
            const prog = calculateGoalProgress(g, today);
            return (
              <div key={g.id} className="rounded-2xl border border-[#CBD8D1] bg-white p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-[#1A2B23]">{g.name}</span>
                      {prog.completed && (
                        <span className="rounded-md bg-[#E3F3EA] px-1.5 py-0.5 text-[10px] font-semibold text-[#146546]">
                          已达成
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#667870] tabular-nums">
                      已攒 ¥{formatMoney(g.currentAmount, hideAmounts)} / ¥{formatMoney(g.targetAmount, hideAmounts)}（
                      {prog.percent}%）
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setAdjustId(adjustId === g.id ? null : g.id);
                        setAdjustAmount('');
                      }}
                      className="rounded-lg bg-[#EAF5EE] px-2 py-1 text-[11px] font-semibold text-[#146546] cursor-pointer"
                    >
                      存/取
                    </button>
                    {confirmDeleteId === g.id ? (
                      <button
                        type="button"
                        onClick={() => handleDelete(g.id)}
                        className="rounded-lg bg-[#D93829] px-1.5 py-1 text-[10px] font-semibold text-white cursor-pointer"
                      >
                        确定删
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(g.id)}
                        className="rounded-lg bg-[#FDF1F0] p-1 text-[#D93829] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="h-2 rounded-full bg-[#E6ECE8] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      prog.completed ? 'bg-[#15805D]' : 'bg-[#1D7A5C]'
                    }`}
                    style={{ width: `${Math.max(2, prog.percent)}%` }}
                  />
                </div>

                {!prog.completed && (
                  <p className="text-[11px] text-[#5B6E65] tabular-nums">
                    还差 ¥{formatMoney(prog.remaining, hideAmounts)}
                    {prog.monthlySuggested !== null && prog.monthsLeft !== null
                      ? ` · 距 ${g.targetDate} 还有 ${prog.monthsLeft} 个月，建议每月存 ¥${formatMoney(
                          prog.monthlySuggested,
                          hideAmounts
                        )}`
                      : ''}
                  </p>
                )}

                {adjustId === g.id && (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="number"
                      min="0.01"
                      step="100"
                      value={adjustAmount}
                      onChange={(e) => setAdjustAmount(e.target.value)}
                      placeholder="输入金额（元）"
                      className="flex-1 min-h-[34px] rounded-lg border border-[#CBD8D1] bg-[#F8FAF9] px-2.5 text-xs tabular-nums outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleAdjust(g, Number(adjustAmount))}
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#15805D] text-white text-xs font-semibold flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      存入
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAdjust(g, -Number(adjustAmount))}
                      className="min-h-[34px] px-2.5 rounded-lg border border-[#E5C1BD] bg-[#FDF1F0] text-[#B42318] text-xs font-semibold flex items-center gap-0.5 cursor-pointer"
                    >
                      <Minus className="h-3.5 w-3.5" />
                      取出
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {!formOpen && goals.length > 0 && (
            <button
              type="button"
              onClick={() => setFormOpen(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[#9DB8AB] bg-white py-2.5 text-xs font-semibold text-[#15805D] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              再添加一个存钱目标
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
