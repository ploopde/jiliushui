import React, { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { EntryType, LedgerScope, TransactionRecord } from '../types';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../constants';
import { todayIso } from '../lib/format';
import { mergeLegacyTitleIntoNote } from '../lib/localStore';
import { CategoryIcon } from './CategoryIcon';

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
      setTitle(editing.category);
      setDate(editing.date);
      setMember(editing.member);
      setScope(editing.scope);
      setLedger(editing.ledger);
      setNote(mergeLegacyTitleIntoNote(editing.title, editing.category, editing.note));
    } else {
      const initialCat = quickExpenseCats[0] || '买菜做饭';
      setType('expense');
      setAmount('');
      setCategory(initialCat);
      setTitle(initialCat);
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
      setTitle('工资薪金');
    } else if (next === 'expense' && !EXPENSE_CATEGORIES.includes(category as (typeof EXPENSE_CATEGORIES)[number])) {
      const nextCat = quickExpenseCats[0] || '买菜做饭';
      setCategory(nextCat);
      setTitle(nextCat);
    } else {
      setTitle(category);
    }
  };

  const handleSelectCategory = (cat: string) => {
    setCategory(cat);
    setTitle(cat);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0 || num > 100000000) {
      setError('请输入大于 0 的有效金额。');
      return;
    }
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
        // 事项说明 strictly matches the selected category so list & analytics always stay consistent
        title: category.slice(0, 80),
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
        className="w-full sm:max-w-lg max-h-[92vh] bg-white rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-[#D5DBD2]" />
        </div>

        <div className="px-5 py-3.5 border-b border-[#EEF1EC] flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-[#16211C]">
            {editing ? '修改流水记录' : '记一笔'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#5F6C66] hover:bg-[#F1F3EF] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#EFF2ED] rounded-2xl">
            <button
              type="button"
              onClick={() => handleTypeChange('expense')}
              className={`min-h-[42px] rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                type === 'expense'
                  ? 'bg-white text-[#B45309] shadow-xs'
                  : 'text-[#5F6C66] hover:text-[#16211C]'
              }`}
            >
              支出
            </button>
            <button
              type="button"
              onClick={() => handleTypeChange('income')}
              className={`min-h-[42px] rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                type === 'income'
                  ? 'bg-white text-[#1B6B50] shadow-xs'
                  : 'text-[#5F6C66] hover:text-[#16211C]'
              }`}
            >
              收入
            </button>
          </div>

          <div className="rounded-2xl bg-[#F7F9F6] border border-[#E6EAE4] px-4 py-3">
            <label className="block text-xs font-medium text-[#5F6C66] mb-1">金额（元）</label>
            <div className="flex items-center">
              <span className="text-2xl font-bold text-[#5F6C66] mr-2">¥</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                inputMode="decimal"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
                className="w-full text-3xl font-bold tabular-nums text-[#16211C] bg-transparent outline-none"
              />
            </div>
            {!editing && (
              <div className="flex flex-wrap gap-2 mt-2.5">
                {QUICK_AMOUNTS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setAmount(String(v))}
                    className="px-3 py-1 text-xs font-medium tabular-nums rounded-lg bg-white border border-[#E6EAE4] text-[#3E4944] hover:border-[#1B6B50] transition-colors cursor-pointer"
                  >
                    ¥{v}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5F6C66] mb-2">
              {type === 'income' ? '选择收入类别' : '选择支出类别'}
            </label>
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
              {categories.map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => handleSelectCategory(cat)}
                    className={`py-2 px-0.5 rounded-2xl flex flex-col items-center gap-1 border transition-all cursor-pointer ${
                      active
                        ? type === 'income'
                          ? 'bg-[#E3F3EA] border-[#1B6B50]'
                          : 'bg-[#FEF3DF] border-[#B45309]'
                        : 'bg-white border-transparent hover:bg-[#F5F7F4]'
                    }`}
                  >
                    <CategoryIcon category={cat} size="sm" />
                    <span className="text-[10.5px] leading-tight tracking-tight font-medium text-[#16211C] text-center whitespace-nowrap">
                      {cat}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#52615A] mb-1.5">
                事项说明（随类别自动同步）
              </label>
              <input
                type="text"
                readOnly
                value={title || category}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#C3CEC4] bg-[#F2F6F1] outline-none text-sm font-semibold text-[#16211C] cursor-default"
              />
              <p className="mt-1 text-[11px] text-[#52615A]">
                点击上方类别会自动切换；具体内容（如菜市场买排骨）请填在下方“备注”
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5F6C66] mb-1.5">日期</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#DCE2DA] focus:border-[#1B6B50] outline-none text-sm tabular-nums text-[#16211C]"
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-[#5F6C66] mb-1.5">谁花的钱</label>
                <select
                  value={member}
                  onChange={(e) => setMember(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#DCE2DA] focus:border-[#1B6B50] outline-none text-sm bg-white text-[#16211C]"
                >
                  {members.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5F6C66] mb-1.5">归属方式</label>
                <select
                  value={scope}
                  onChange={(e) => setScope(e.target.value as LedgerScope)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#DCE2DA] focus:border-[#1B6B50] outline-none text-sm bg-white text-[#16211C]"
                >
                  <option value="public">家庭共同</option>
                  <option value="private">个人自用</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5F6C66] mb-1.5">所属账本</label>
              <select
                value={ledger}
                onChange={(e) => setLedger(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#DCE2DA] focus:border-[#1B6B50] outline-none text-sm bg-white text-[#16211C]"
              >
                {ledgers.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-[11px] text-[#6B7872] leading-relaxed">
                家庭共同＝大家一起分摊（买菜/水电/房贷）；个人自用＝自己单花。多人出行或聚餐平摊请用底部「AA清账」。
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#52615A] mb-1.5">
              备注 / 具体说明（可选，最多 300 字）
            </label>
            <textarea
              rows={2}
              maxLength={300}
              placeholder="比如：菜市场买排骨、上班地铁、中国银行入账、表哥结婚随礼..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-[#C3CEC4] focus:border-[#1B6B50] outline-none text-sm text-[#16211C] resize-none"
            />
          </div>

          {error && (
            <p className="text-xs text-[#B42318] bg-[#FEF3F2] border border-[#FECDCA] rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <div className="pt-2 pb-safe flex items-center gap-2.5">
            {editing && onDelete && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={saving}
                className={`min-h-[46px] px-4 rounded-xl text-sm font-medium border flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  confirmDelete
                    ? 'bg-[#B42318] border-[#B42318] text-white'
                    : 'bg-white border-[#E6EAE4] text-[#B42318] hover:bg-[#FEF3F2]'
                }`}
              >
                <Trash2 className="w-4 h-4" />
                {confirmDelete ? '确认删除' : '删除'}
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[46px] px-5 rounded-xl bg-[#1B6B50] text-white text-sm font-semibold hover:bg-[#14533E] shadow-[0_8px_18px_-8px_rgba(27,107,80,0.65)] active:scale-[0.98] transition-all disabled:opacity-60 cursor-pointer"
            >
              {saving ? '保存中…' : editing ? '保存修改' : '记入账本'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
