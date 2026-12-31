import React, { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { EntryType, LedgerScope, TransactionRecord } from '../types';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../constants';
import { todayIso } from '../lib/format';

interface LedgerEntrySheetProps {
  open: boolean;
  editing: TransactionRecord | null;
  members: string[];
  ledgers: string[];
  quickExpenseCats: string[];
  defaultLedger?: string;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    type: EntryType;
    amount: number;
    category: string;
    title: string;
    date: string;
    member: string;
    scope: LedgerScope;
    ledger: string;
    note: string;
  }) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}

const QUICK_AMOUNTS = [20, 50, 100, 200, 500];

export function LedgerEntrySheet({
  open,
  editing,
  members,
  ledgers,
  quickExpenseCats,
  defaultLedger,
  onClose,
  onSave,
  onDelete,
}: LedgerEntrySheetProps) {
  const [type, setType] = useState<EntryType>('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<string>('买菜做饭');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayIso());
  const [member, setMember] = useState(members[0] || '公账');
  const [scope, setScope] = useState<LedgerScope>('public');
  const [ledger, setLedger] = useState(defaultLedger || ledgers[0] || '日常家庭账');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setConfirmDelete(false);
    if (editing) {
      setType(editing.type);
      setAmount(String(editing.amount));
      setCategory(editing.category);
      setTitle(editing.title);
      setDate(editing.date);
      setMember(editing.member);
      setScope(editing.scope);
      setLedger(editing.ledger);
      setNote(editing.note);
    } else {
      setType('expense');
      setAmount('');
      setCategory(quickExpenseCats[0] || '买菜做饭');
      setTitle('');
      setDate(todayIso());
      setMember(members[0] || '公账');
      setScope('public');
      setLedger(defaultLedger || ledgers[0] || '日常家庭账');
      setNote('');
    }
  }, [open, editing, members, ledgers, quickExpenseCats, defaultLedger]);

  if (!open) return null;

  const categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  const handleTypeChange = (next: EntryType) => {
    setType(next);
    if (next === 'income' && !INCOME_CATEGORIES.includes(category as (typeof INCOME_CATEGORIES)[number])) {
      setCategory('工资薪金');
    } else if (next === 'expense' && !EXPENSE_CATEGORIES.includes(category as (typeof EXPENSE_CATEGORIES)[number])) {
      setCategory(quickExpenseCats[0] || '买菜做饭');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0 || num > 100000000) {
      setError('请输入大于 0 的有效金额。');
      return;
    }
    const cleanTitle = title.trim() || category;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('请选择有效的日期。');
      return;
    }
    setSaving(true);
    try {
      await onSave({
        id: editing?.id,
        type,
        amount: Math.round(num * 100) / 100,
        category,
        title: cleanTitle.slice(0, 80),
        date,
        member: (member || members[0] || '公账').slice(0, 30),
        scope,
        ledger: (ledger || ledgers[0] || '日常家庭账').slice(0, 30),
        note: note.trim().slice(0, 300),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败，请稍后重试。');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editing || !onDelete) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    try {
      await onDelete(editing.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败，请稍后重试。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[92vh] bg-white rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-[#D5DBD2]" />
        </div>

        <div className="px-5 py-3.5 border-b border-[#E4E8E2] flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-[#17201C]">
            {editing ? '修改流水记录' : '记一笔'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#5D6963] hover:bg-[#F1F3EF] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Income / Expense segmented toggle */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#F1F3EF] rounded-xl">
            <button
              type="button"
              onClick={() => handleTypeChange('expense')}
              className={`min-h-[42px] rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                type === 'expense'
                  ? 'bg-white text-[#B45309] shadow-sm'
                  : 'text-[#5D6963] hover:text-[#17201C]'
              }`}
            >
              支出
            </button>
            <button
              type="button"
              onClick={() => handleTypeChange('income')}
              className={`min-h-[42px] rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                type === 'income'
                  ? 'bg-white text-[#1F6E54] shadow-sm'
                  : 'text-[#5D6963] hover:text-[#17201C]'
              }`}
            >
              收入
            </button>
          </div>

          {/* Amount input */}
          <div>
            <label className="block text-xs font-medium text-[#5D6963] mb-1.5">金额（元）</label>
            <div className="flex items-center border border-[#D5DBD2] focus-within:border-[#1F6E54] rounded-xl px-4 py-2.5 bg-white">
              <span className="text-xl font-semibold text-[#5D6963] mr-2">¥</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                inputMode="decimal"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
                className="w-full text-2xl font-bold tabular-nums text-[#17201C] bg-transparent outline-none"
              />
            </div>
            {!editing && (
              <div className="flex flex-wrap gap-2 mt-2">
                {QUICK_AMOUNTS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setAmount(String(v))}
                    className="px-3 py-1.5 text-xs font-medium tabular-nums rounded-lg bg-[#F1F3EF] text-[#3E4944] hover:bg-[#E4E8E2] transition-colors cursor-pointer"
                  >
                    ¥{v}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Category grid */}
          <div>
            <label className="block text-xs font-medium text-[#5D6963] mb-1.5">
              {type === 'income' ? '收入类别' : '支出类别'}
            </label>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {categories.map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`min-h-[40px] px-2 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap truncate cursor-pointer ${
                      active
                        ? type === 'income'
                          ? 'bg-[#EAF3EF] border-[#1F6E54] text-[#1F6E54]'
                          : 'bg-[#FEF6EC] border-[#B45309] text-[#B45309]'
                        : 'bg-white border-[#E4E8E2] text-[#3E4944] hover:bg-[#F7F8F6]'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Title & Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#5D6963] mb-1.5">事项说明</label>
              <input
                type="text"
                maxLength={80}
                placeholder="例如：菜市场买排骨、上班地铁"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#D5DBD2] focus:border-[#1F6E54] outline-none text-sm text-[#17201C]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5D6963] mb-1.5">日期</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#D5DBD2] focus:border-[#1F6E54] outline-none text-sm tabular-nums text-[#17201C]"
              />
            </div>
          </div>

          {/* Member, Scope, Ledger */}
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-medium text-[#5D6963] mb-1.5">成员</label>
              <select
                value={member}
                onChange={(e) => setMember(e.target.value)}
                className="w-full min-h-[44px] px-2.5 py-2 rounded-xl border border-[#D5DBD2] focus:border-[#1F6E54] outline-none text-sm bg-white text-[#17201C]"
              >
                {members.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5D6963] mb-1.5">公/私账</label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as LedgerScope)}
                className="w-full min-h-[44px] px-2.5 py-2 rounded-xl border border-[#D5DBD2] focus:border-[#1F6E54] outline-none text-sm bg-white text-[#17201C]"
              >
                <option value="public">公账</option>
                <option value="private">私账</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5D6963] mb-1.5">账本</label>
              <select
                value={ledger}
                onChange={(e) => setLedger(e.target.value)}
                className="w-full min-h-[44px] px-2.5 py-2 rounded-xl border border-[#D5DBD2] focus:border-[#1F6E54] outline-none text-sm bg-white text-[#17201C]"
              >
                {ledgers.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Note / Remark */}
          <div>
            <label className="block text-xs font-medium text-[#5D6963] mb-1.5">
              备注（可选，最多 300 字）
            </label>
            <textarea
              rows={2}
              maxLength={300}
              placeholder="比如：给爸妈带的草莓、表哥结婚随礼、物业费含车位..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-[#D5DBD2] focus:border-[#1F6E54] outline-none text-sm text-[#17201C] resize-none"
            />
          </div>

          {error && (
            <p className="text-xs text-[#B42318] bg-[#FEF3F2] border border-[#FECDCA] rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          {/* Footer actions */}
          <div className="pt-2 pb-safe flex items-center gap-2.5">
            {editing && onDelete && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={saving}
                className={`min-h-[46px] px-4 rounded-xl text-sm font-medium border flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  confirmDelete
                    ? 'bg-[#B42318] border-[#B42318] text-white'
                    : 'bg-white border-[#E4E8E2] text-[#B42318] hover:bg-[#FEF3F2]'
                }`}
              >
                <Trash2 className="w-4 h-4" />
                {confirmDelete ? '确认删除' : '删除'}
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[46px] px-5 rounded-xl bg-[#1F6E54] text-white text-sm font-semibold hover:bg-[#185742] active:scale-[0.98] transition-all disabled:opacity-60 cursor-pointer"
            >
              {saving ? '保存中…' : editing ? '保存修改' : '记入账本'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
