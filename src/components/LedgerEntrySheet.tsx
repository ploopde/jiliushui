import React, { useEffect, useState } from 'react';
import { Mic, Trash2, X } from 'lucide-react';
import { EntryType, LedgerScope, ReimburseStatus, TransactionRecord } from '../types';
import { todayIso } from '../lib/format';
import { mergeLegacyTitleIntoNote } from '../lib/localStore';
import {
  DEFAULT_NOTE_TEMPLATES,
  getSubCategoriesFor,
  REIMBURSE_STATUS_OPTIONS,
} from '../lib/categories';
import { AccountRecord } from '../lib/accounts';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../constants';
import { learnCounterpartyFromRecord } from '../lib/counterpartyMemory';
import { CategoryIcon } from './CategoryIcon';

export interface EntryDraftPrefill {
  type: EntryType;
  amount: number;
  category: string;
  date: string;
  member: string;
  scope: LedgerScope;
  note: string;
}

interface LedgerEntrySheetProps {
  open: boolean;
  editing: TransactionRecord | null;
  initialDraft?: EntryDraftPrefill | null;
  members: string[];
  ledgers: string[];
  quickExpenseCats: string[];
  expenseCategories?: string[];
  incomeCategories?: string[];
  noteTemplates?: string[];
  availableTags?: string[];
  customSubCategories?: Record<string, string[]>;
  accounts?: AccountRecord[];
  defaultLedger?: string;
  onClose: () => void;
  onOpenVoice?: () => void;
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
    reimburseStatus?: ReimburseStatus;
    fromAccountId?: string;
    toAccountId?: string;
    subCategory?: string;
    tags?: string[];
  }) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}

const QUICK_AMOUNTS = [20, 50, 100, 200, 500];

export function LedgerEntrySheet({
  open,
  editing,
  initialDraft,
  members,
  ledgers,
  quickExpenseCats,
  expenseCategories,
  incomeCategories,
  noteTemplates,
  availableTags = [],
  customSubCategories,
  accounts = [],
  defaultLedger,
  onClose,
  onOpenVoice,
  onSave,
  onDelete,
}: LedgerEntrySheetProps) {
  const activeExpCats =
    expenseCategories && expenseCategories.length > 0 ? expenseCategories : [...EXPENSE_CATEGORIES];
  const activeIncCats =
    incomeCategories && incomeCategories.length > 0 ? incomeCategories : [...INCOME_CATEGORIES];
  const templates =
    noteTemplates && noteTemplates.length > 0 ? noteTemplates : DEFAULT_NOTE_TEMPLATES;

  const [type, setType] = useState<EntryType>('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<string>('买菜做饭');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayIso());
  const [member, setMember] = useState(members[0] || '公账');
  const [scope, setScope] = useState<LedgerScope>('public');
  const [ledger, setLedger] = useState(defaultLedger || ledgers[0] || '日常家庭账');
  const [reimburseStatus, setReimburseStatus] = useState<ReimburseStatus>('none');
  const [fromAccountId, setFromAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [subCategory, setSubCategory] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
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
      setReimburseStatus(editing.reimburseStatus || 'none');
      setFromAccountId(editing.fromAccountId || '');
      setToAccountId(editing.toAccountId || '');
      setSubCategory(editing.subCategory || '');
      setTags(Array.isArray(editing.tags) ? editing.tags : []);
      setTagInput('');
      setNote(mergeLegacyTitleIntoNote(editing.title, editing.category, editing.note));
    } else if (initialDraft) {
      setType(initialDraft.type);
      setAmount(initialDraft.amount > 0 ? String(initialDraft.amount) : '');
      setCategory(initialDraft.category);
      setTitle(initialDraft.category);
      setDate(initialDraft.date || todayIso());
      setMember(initialDraft.member || members[0] || '公账');
      setScope(initialDraft.scope || 'public');
      setLedger(defaultLedger || ledgers[0] || '日常家庭账');
      setReimburseStatus('none');
      setFromAccountId('');
      setToAccountId('');
      setSubCategory('');
      setTags([]);
      setTagInput('');
      setNote(initialDraft.note || '');
    } else {
      const initialCat = quickExpenseCats[0] || activeExpCats[0] || '买菜做饭';
      setType('expense');
      setAmount('');
      setCategory(initialCat);
      setTitle(initialCat);
      setDate(todayIso());
      setMember(members[0] || '公账');
      setScope('public');
      setLedger(defaultLedger || ledgers[0] || '日常家庭账');
      setReimburseStatus('none');
      setFromAccountId(accounts[0]?.id || '');
      setToAccountId(accounts[1]?.id || '');
      setSubCategory('');
      setTags([]);
      setTagInput('');
      setNote('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing, initialDraft, members, ledgers, quickExpenseCats, defaultLedger]);

  if (!open) return null;

  const baseCategories = type === 'income' ? activeIncCats : activeExpCats;
  const categories = baseCategories.includes(category)
    ? baseCategories
    : [category, ...baseCategories];
  const subCats =
    type === 'transfer'
      ? []
      : getSubCategoriesFor(category, { customSubCategories });

  const handleTypeChange = (next: EntryType) => {
    setType(next);
    setSubCategory('');
    if (next === 'transfer') {
      setCategory('内部转账');
      setTitle('内部转账');
      setReimburseStatus('none');
      if (!fromAccountId && accounts[0]) setFromAccountId(accounts[0].id);
      if (!toAccountId && accounts[1]) setToAccountId(accounts[1].id);
    } else if (next === 'income' && !activeIncCats.includes(category)) {
      const nextCat = activeIncCats[0] || '工资薪金';
      setCategory(nextCat);
      setTitle(nextCat);
    } else if (next === 'expense' && !activeExpCats.includes(category)) {
      const nextCat = quickExpenseCats[0] || activeExpCats[0] || '买菜做饭';
      setCategory(nextCat);
      setTitle(nextCat);
    } else {
      setTitle(category);
    }
  };

  const handleSelectCategory = (cat: string) => {
    setCategory(cat);
    setTitle(cat);
    setSubCategory('');
  };

  const toggleTag = (t: string) => {
    const clean = t.trim().replace(/^#/, '').slice(0, 12);
    if (!clean) return;
    setTags((prev) => (prev.includes(clean) ? prev.filter((x) => x !== clean) : [...prev, clean].slice(0, 6)));
  };

  const handleAddInlineTag = () => {
    if (!tagInput.trim()) return;
    toggleTag(tagInput);
    setTagInput('');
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
    if (type === 'transfer' && fromAccountId && toAccountId && fromAccountId === toAccountId) {
      setError('转出账户和转入账户不能是同一个。');
      return;
    }
    setSaving(true);
    try {
      let cleanNote = note.trim().slice(0, 300);
      if (type === 'transfer') {
        const fromName = accounts.find((a) => a.id === fromAccountId)?.name;
        const toName = accounts.find((a) => a.id === toAccountId)?.name;
        if (!cleanNote && fromName && toName) {
          cleanNote = `${fromName} → ${toName}`;
        }
      }
      const safeCat = type === 'transfer' ? '内部转账' : category;
      await onSave({
        id: editing?.id,
        type,
        amount: Math.round(num * 100) / 100,
        category: safeCat,
        // 事项说明 strictly matches the selected category so list & analytics always stay consistent
        title: safeCat.slice(0, 80),
        date,
        member: (member || members[0] || '公账').slice(0, 30),
        scope,
        ledger: (ledger || ledgers[0] || '日常家庭账').slice(0, 30),
        note: cleanNote,
        reimburseStatus: type === 'transfer' ? 'none' : reimburseStatus,
        ...(fromAccountId ? { fromAccountId } : {}),
        ...(type === 'transfer' && toAccountId ? { toAccountId } : {}),
        ...(subCategory && type !== 'transfer' ? { subCategory } : {}),
        ...(tags.length > 0 ? { tags } : {}),
      });
      if (type !== 'transfer') {
        learnCounterpartyFromRecord({
          type,
          category: safeCat,
          note: cleanNote,
          member: (member || members[0] || '公账').slice(0, 30),
          scope,
        });
      }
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

        <div className="px-5 py-3.5 border-b border-[#EEF1EC] flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#16211C]">
            {editing ? '修改流水记录' : '记一笔'}
          </h2>
          <div className="flex items-center gap-1.5">
            {!editing && onOpenVoice && (
              <button
                type="button"
                onClick={onOpenVoice}
                className="min-h-[34px] px-2.5 rounded-xl bg-[#E9F4EE] border border-[#BDE0CD] text-[#146546] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Mic className="w-3.5 h-3.5" />
                语音记账
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#5F6C66] hover:bg-[#F1F3EF] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <div className="grid grid-cols-3 gap-1 p-1 bg-[#EFF2ED] rounded-2xl">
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
            <button
              type="button"
              onClick={() => handleTypeChange('transfer')}
              className={`min-h-[42px] rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                type === 'transfer'
                  ? 'bg-white text-[#1D4ED8] shadow-xs'
                  : 'text-[#5F6C66] hover:text-[#16211C]'
              }`}
            >
              转账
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

          {type === 'transfer' ? (
            <div className="rounded-2xl border border-[#BFD6F5] bg-[#F2F7FF] p-3.5 space-y-2.5">
              <p className="text-xs font-semibold text-[#1E40AF]">
                账户间内部转账不计入收支统计，仅同步调整对应账户快照余额
              </p>
              {accounts.length > 0 ? (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-[#3B5998] mb-1">转出账户</label>
                    <select
                      value={fromAccountId}
                      onChange={(e) => setFromAccountId(e.target.value)}
                      className="w-full min-h-[40px] px-2.5 rounded-xl border border-[#B9D0F0] bg-white text-xs text-[#16211C]"
                    >
                      <option value="">不指定</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#3B5998] mb-1">转入账户</label>
                    <select
                      value={toAccountId}
                      onChange={(e) => setToAccountId(e.target.value)}
                      className="w-full min-h-[40px] px-2.5 rounded-xl border border-[#B9D0F0] bg-white text-xs text-[#16211C]"
                    >
                      <option value="">不指定</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-[#3B5998]">
                  提示：先在「家底账户」添加银行卡/微信/信用卡，即可在转账时自动更新余额。
                </p>
              )}
            </div>
          ) : (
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

              {subCats.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-[#667870]">细分：</span>
                  {subCats.map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      onClick={() => setSubCategory((prev) => (prev === sc ? '' : sc))}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                        subCategory === sc
                          ? 'bg-[#15805D] border-[#15805D] text-white'
                          : 'bg-[#F5F8F6] border-[#D8E2DC] text-[#4C5F56]'
                      }`}
                    >
                      {sc}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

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

          {type !== 'transfer' && (
            <div>
              <label className="block text-xs font-medium text-[#52615A] mb-1.5">
                报销 / 退款 / 借出状态
              </label>
              <div className="flex flex-wrap gap-1.5">
                {REIMBURSE_STATUS_OPTIONS.map((opt) => {
                  const active = reimburseStatus === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setReimburseStatus(opt.value)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#1B6B50] border-[#1B6B50] text-white'
                          : 'bg-white border-[#D5DBD2] text-[#4C5953] hover:bg-[#F5F7F4]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-[11px] text-[#6B7872]">
                已报销、已退款、待收回/已收回的账单可在统计页自动剔除，避免拉高实际家庭开销
              </p>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#52615A] mb-1.5">
              自由标签（选填，方便跨分类汇总某件事花销）
            </label>
            <div className="flex flex-wrap gap-1.5">
              {Array.from(new Set([...tags, ...availableTags])).slice(0, 12).map((tg) => {
                const active = tags.includes(tg);
                return (
                  <button
                    key={tg}
                    type="button"
                    onClick={() => toggleTag(tg)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                      active
                        ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white'
                        : 'bg-[#F4F7FC] border-[#D3E0F2] text-[#35507D]'
                    }`}
                  >
                    #{tg}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex gap-2">
              <input
                type="text"
                maxLength={12}
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddInlineTag();
                  }
                }}
                placeholder="自定义标签，如：老家装修"
                className="flex-1 min-h-[34px] px-2.5 rounded-lg border border-[#D5DBD2] text-xs outline-none focus:border-[#1B6B50]"
              />
              <button
                type="button"
                onClick={handleAddInlineTag}
                className="min-h-[34px] px-3 rounded-lg bg-[#EFF4F1] text-[#1A2B23] text-xs font-semibold cursor-pointer"
              >
                + 添加
              </button>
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
            {templates.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {templates.slice(0, 6).map((tpl) => (
                  <button
                    key={tpl}
                    type="button"
                    onClick={() =>
                      setNote((prev) =>
                        prev.includes(tpl) ? prev : prev.trim() ? `${prev.trim()} · ${tpl}` : tpl
                      )
                    }
                    className="px-2 py-1 rounded-md bg-[#F2F5F1] border border-[#DCE4DC] text-[11px] text-[#4C5953] hover:border-[#1B6B50] hover:text-[#146546] cursor-pointer"
                  >
                    + {tpl}
                  </button>
                ))}
              </div>
            )}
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
