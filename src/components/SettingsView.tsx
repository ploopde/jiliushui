import React, { useState } from 'react';
import {
  Download,
  LogOut,
  Plus,
  Repeat,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  EntryType,
  FamilyType,
  HouseholdSettings,
  RecurringBillRecord,
  TransactionRecord,
} from '../types';
import { EXPENSE_CATEGORIES, FAMILY_TYPE_OPTIONS, INCOME_CATEGORIES } from '../constants';
import { currentMonthKey, exportTransactionsToCsv, formatMoney } from '../lib/format';
import { APP_BUILD_DATE, APP_VERSION, VERSION_HISTORY } from '../version';
import { HuaweiInstallCard } from './HuaweiInstallGuide';

interface SettingsViewProps {
  userEmail: string;
  userName: string;
  settings: HouseholdSettings;
  transactions: TransactionRecord[];
  recurring: RecurringBillRecord[];
  localMode?: boolean;
  onUpdateSettings: (patch: Partial<HouseholdSettings>) => Promise<void>;
  onAddRecurring: (bill: {
    type: EntryType;
    amount: number;
    category: string;
    title: string;
    dayOfMonth: number;
    member: string;
    scope: 'public' | 'private';
    ledger: string;
    note: string;
  }) => Promise<void>;
  onDeleteRecurring: (id: string) => Promise<void>;
  onPostRecurring: (bill: RecurringBillRecord) => Promise<void>;
  onSeedDemo: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function SettingsView({
  userEmail,
  userName,
  settings,
  transactions,
  recurring,
  localMode = false,
  onUpdateSettings,
  onAddRecurring,
  onDeleteRecurring,
  onPostRecurring,
  onSeedDemo,
  onSignOut,
}: SettingsViewProps) {
  const [householdName, setHouseholdName] = useState(settings.householdName);
  const [monthlyBudget, setMonthlyBudget] = useState(String(settings.monthlyBudget || ''));
  const [newMember, setNewMember] = useState('');
  const [newLedger, setNewLedger] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  // Recurring form
  const [showAddBill, setShowAddBill] = useState(false);
  const [billType, setBillType] = useState<EntryType>('expense');
  const [billTitle, setBillTitle] = useState('');
  const [billAmount, setBillAmount] = useState('');
  const [billCat, setBillCat] = useState<string>('住房房贷');
  const [billDay, setBillDay] = useState('20');
  const [billNote, setBillNote] = useState('');

  const curMonth = currentMonthKey();

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 2800);
  };

  const handleSaveBasic = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const budget = Number(monthlyBudget);
      await onUpdateSettings({
        householdName: householdName.trim().slice(0, 40) || '我的小家',
        monthlyBudget: Number.isFinite(budget) && budget >= 0 ? Math.min(budget, 100000000) : 0,
      });
      flash('已保存家庭基本信息与预算');
    } finally {
      setSaving(false);
    }
  };

  const handleFamilyTypeSelect = async (type: FamilyType) => {
    const preset = FAMILY_TYPE_OPTIONS.find((o) => o.value === type);
    await onUpdateSettings({
      familyType: type,
      ...(preset ? { members: preset.defaultMembers, ledgers: preset.defaultLedgers } : {}),
    });
    flash(`已切换为「${preset?.label || type}」模式`);
  };

  const handleAddMember = async () => {
    const m = newMember.trim().slice(0, 20);
    if (!m || settings.members.includes(m) || settings.members.length >= 10) return;
    await onUpdateSettings({ members: [...settings.members, m] });
    setNewMember('');
  };

  const handleRemoveMember = async (name: string) => {
    if (settings.members.length <= 1) return;
    await onUpdateSettings({ members: settings.members.filter((m) => m !== name) });
  };

  const handleAddLedger = async () => {
    const l = newLedger.trim().slice(0, 20);
    if (!l || settings.ledgers.includes(l) || settings.ledgers.length >= 10) return;
    await onUpdateSettings({ ledgers: [...settings.ledgers, l] });
    setNewLedger('');
  };

  const handleRemoveLedger = async (name: string) => {
    if (settings.ledgers.length <= 1) return;
    await onUpdateSettings({ ledgers: settings.ledgers.filter((l) => l !== name) });
  };

  const handleCreateBill = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(billAmount);
    const day = Math.max(1, Math.min(28, Number(billDay) || 1));
    if (!Number.isFinite(num) || num <= 0) return;
    await onAddRecurring({
      type: billType,
      amount: Math.round(num * 100) / 100,
      category: billCat,
      title: billTitle.trim().slice(0, 80) || billCat,
      dayOfMonth: Math.floor(day),
      member: settings.members[0] || '公账',
      scope: 'public',
      ledger: settings.ledgers[0] || '日常家庭账',
      note: billNote.trim().slice(0, 300),
    });
    setBillTitle('');
    setBillAmount('');
    setBillNote('');
    setShowAddBill(false);
    flash('已添加周期固定账单');
  };

  return (
    <div className="space-y-5 max-w-4xl">
      {notice && (
        <div className="bg-[#EAF3EF] border border-[#CBE0D6] text-[#1B6B50] text-sm font-medium rounded-xl px-4 py-2.5">
          {notice}
        </div>
      )}

      {/* Account & Household Basic Info */}
      <section className="card-elevated rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EDF1EC]">
          <div>
            <h2 className="text-base font-semibold text-[#16211C]">{userName || '家庭记账人'}</h2>
            <p className="text-xs text-[#5D6963] mt-0.5">{userEmail}</p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[38px] px-3.5 rounded-lg border border-[#E4E8E2] text-xs font-medium text-[#5D6963] hover:text-[#B42318] hover:border-[#FECDCA] flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            {localMode ? '返回首页' : '退出登录'}
          </button>
        </div>

        <form onSubmit={handleSaveBasic} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-[#5D6963] mb-1.5">账本家庭名称</label>
            <input
              type="text"
              maxLength={40}
              value={householdName}
              onChange={(e) => setHouseholdName(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#D5DBD2] focus:border-[#1F6E54] outline-none text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5D6963] mb-1.5">月度支出预算（元）</label>
            <input
              type="number"
              min="0"
              step="100"
              value={monthlyBudget}
              onChange={(e) => setMonthlyBudget(e.target.value)}
              placeholder="例如 8000"
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#D5DBD2] focus:border-[#1F6E54] outline-none text-sm tabular-nums"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[42px] px-4 rounded-xl bg-[#1B6B50] text-white text-sm font-medium hover:bg-[#14523D] transition-colors cursor-pointer"
          >
            {saving ? '保存中…' : '保存设置'}
          </button>
        </form>
      </section>

      {/* Household Profile Switcher */}
      <section className="card-elevated rounded-2xl p-5">
        <h2 className="text-base font-semibold text-[#16211C] mb-1">适用家庭模式</h2>
        <p className="text-xs text-[#5D6963] mb-4">
          切换后会自动匹配推荐的成员标签与常用账本，所有历史记录都会完整保留。
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {FAMILY_TYPE_OPTIONS.map((opt) => {
            const active = settings.familyType === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleFamilyTypeSelect(opt.value)}
                className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#EAF3EF] border-[#1F6E54]'
                    : 'bg-white border-[#E4E8E2] hover:bg-[#F7F8F6]'
                }`}
              >
                <p className={`text-sm font-semibold ${active ? 'text-[#1F6E54]' : 'text-[#17201C]'}`}>
                  {opt.label}
                </p>
                <p className="text-xs text-[#5D6963] mt-1 leading-relaxed">{opt.description}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Members & Ledgers */}
      <div className="grid grid-cols-1 gap-4">
        <section className="card-elevated rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#16211C]">家庭成员标签（最多 10 个）</h2>
          <div className="flex flex-wrap gap-2">
            {settings.members.map((m) => (
              <span
                key={m}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F1F3EF] text-xs font-medium text-[#17201C]"
              >
                {m}
                {settings.members.length > 1 && (
                  <button
                    type="button"
                    aria-label={`删除 ${m}`}
                    onClick={() => handleRemoveMember(m)}
                    className="text-[#5D6963] hover:text-[#B42318] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={20}
              placeholder="新增成员，如：爷爷、宝宝"
              value={newMember}
              onChange={(e) => setNewMember(e.target.value)}
              className="flex-1 min-h-[40px] px-3 rounded-lg border border-[#D5DBD2] text-xs outline-none focus:border-[#1F6E54]"
            />
            <button
              type="button"
              onClick={handleAddMember}
              className="min-h-[40px] px-3.5 rounded-lg bg-[#EAF3EF] text-[#1F6E54] text-xs font-medium hover:bg-[#DCECE5] cursor-pointer whitespace-nowrap"
            >
              添加
            </button>
          </div>
        </section>

        <section className="card-elevated rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#16211C]">多账本/专项标签（最多 10 个）</h2>
          <div className="flex flex-wrap gap-2">
            {settings.ledgers.map((l) => (
              <span
                key={l}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F1F3EF] text-xs font-medium text-[#17201C]"
              >
                {l}
                {settings.ledgers.length > 1 && (
                  <button
                    type="button"
                    aria-label={`删除 ${l}`}
                    onClick={() => handleRemoveLedger(l)}
                    className="text-[#5D6963] hover:text-[#B42318] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={20}
              placeholder="如：买房基金、装修专项"
              value={newLedger}
              onChange={(e) => setNewLedger(e.target.value)}
              className="flex-1 min-h-[40px] px-3 rounded-lg border border-[#D5DBD2] text-xs outline-none focus:border-[#1F6E54]"
            />
            <button
              type="button"
              onClick={handleAddLedger}
              className="min-h-[40px] px-3.5 rounded-lg bg-[#EAF3EF] text-[#1F6E54] text-xs font-medium hover:bg-[#DCECE5] cursor-pointer whitespace-nowrap"
            >
              添加
            </button>
          </div>
        </section>
      </div>

      {/* Recurring fixed bills */}
      <section className="card-elevated rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#16211C] flex items-center gap-1.5">
              <Repeat className="w-4 h-4 text-[#1B6B50]" />
              周期固定收支（房贷、物业、工资等）
            </h2>
            <p className="text-xs text-[#5D6963] mt-0.5">每月一键记入账本，不必重复填写</p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddBill((v) => !v)}
            className="min-h-[38px] px-3.5 rounded-lg bg-[#EAF3EF] text-[#1F6E54] text-xs font-semibold flex items-center gap-1 hover:bg-[#DCECE5] whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            新增固定项
          </button>
        </div>

        {showAddBill && (
          <form onSubmit={handleCreateBill} className="p-4 rounded-xl bg-[#F7F8F6] border border-[#E4E8E2] space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <select
                value={billType}
                onChange={(e) => {
                  const next = e.target.value as EntryType;
                  setBillType(next);
                  setBillCat(next === 'income' ? '工资薪金' : '住房房贷');
                }}
                className="min-h-[40px] px-2.5 rounded-lg border border-[#D5DBD2] bg-white text-xs"
              >
                <option value="expense">固定支出</option>
                <option value="income">固定收入</option>
              </select>
              <input
                type="text"
                maxLength={80}
                placeholder="名称，如：房贷月供"
                value={billTitle}
                onChange={(e) => setBillTitle(e.target.value)}
                required
                className="min-h-[40px] px-2.5 rounded-lg border border-[#D5DBD2] bg-white text-xs"
              />
              <input
                type="number"
                step="0.01"
                min="0.01"
                placeholder="金额"
                value={billAmount}
                onChange={(e) => setBillAmount(e.target.value)}
                required
                className="min-h-[40px] px-2.5 rounded-lg border border-[#D5DBD2] bg-white text-xs tabular-nums"
              />
              <input
                type="number"
                min="1"
                max="28"
                placeholder="每月几日"
                value={billDay}
                onChange={(e) => setBillDay(e.target.value)}
                className="min-h-[40px] px-2.5 rounded-lg border border-[#D5DBD2] bg-white text-xs tabular-nums"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={billCat}
                onChange={(e) => setBillCat(e.target.value)}
                className="min-h-[40px] px-2.5 rounded-lg border border-[#D5DBD2] bg-white text-xs"
              >
                {(billType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                type="text"
                maxLength={300}
                placeholder="备注（可选）"
                value={billNote}
                onChange={(e) => setBillNote(e.target.value)}
                className="min-h-[40px] px-2.5 rounded-lg border border-[#D5DBD2] bg-white text-xs"
              />
              <button
                type="submit"
                className="min-h-[40px] px-4 rounded-lg bg-[#1F6E54] text-white text-xs font-semibold hover:bg-[#185742] cursor-pointer"
              >
                保存固定项
              </button>
            </div>
          </form>
        )}

        {recurring.length === 0 ? (
          <p className="text-sm text-[#5D6963]">还没有设置固定周期收支。</p>
        ) : (
          <div className="divide-y divide-[#EFF2ED]">
            {recurring.map((b) => {
              const postedThisMonth = b.lastPostedMonth === curMonth;
              return (
                <div key={b.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#17201C]">{b.title}</p>
                    <p className="text-xs text-[#5D6963] mt-0.5 tabular-nums">
                      每月{b.dayOfMonth}日 · {b.category} · {b.type === 'income' ? '+' : '-'}
                      {formatMoney(b.amount, settings.hideAmounts)}
                      {b.note ? ` · ${b.note}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {postedThisMonth ? (
                      <span className="text-xs text-[#1F6E54]">本月已入账</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onPostRecurring(b)}
                        className="min-h-[34px] px-3 rounded-lg bg-[#EAF3EF] text-[#1F6E54] text-xs font-medium hover:bg-[#DCECE5] cursor-pointer"
                      >
                        记入本月
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`删除 ${b.title}`}
                      onClick={() => onDeleteRecurring(b.id)}
                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#5D6963] hover:text-[#B42318] hover:bg-[#FEF3F2] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Display & Data Ownership */}
      <section className="card-elevated rounded-2xl p-5 space-y-4">
        <h2 className="text-base font-semibold text-[#16211C]">显示关怀与数据管理</h2>
        <div className="divide-y divide-[#EFF2ED]">
          <div className="py-3 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#17201C]">大字关怀模式</p>
              <p className="text-xs text-[#5D6963]">放大文字和金额字号，方便父母或长辈查看</p>
            </div>
            <button
              type="button"
              onClick={() => onUpdateSettings({ largeText: !settings.largeText })}
              className={`min-h-[36px] px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                settings.largeText
                  ? 'bg-[#1F6E54] text-white'
                  : 'bg-[#F1F3EF] text-[#3E4944]'
              }`}
            >
              {settings.largeText ? '已开启' : '开启'}
            </button>
          </div>

          <div className="py-3 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#17201C]">金额隐私隐藏</p>
              <p className="text-xs text-[#5D6963]">在公共场合打开账本时将金额显示为 ¥ ****</p>
            </div>
            <button
              type="button"
              onClick={() => onUpdateSettings({ hideAmounts: !settings.hideAmounts })}
              className={`min-h-[36px] px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                settings.hideAmounts
                  ? 'bg-[#1F6E54] text-white'
                  : 'bg-[#F1F3EF] text-[#3E4944]'
              }`}
            >
              {settings.hideAmounts ? '已隐藏' : '隐藏'}
            </button>
          </div>
        </div>

        <div className="pt-2 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => exportTransactionsToCsv(transactions, '家流水-全部账目导出.csv')}
            disabled={transactions.length === 0}
            className="min-h-[42px] px-4 rounded-xl border border-[#D5DBD2] bg-white text-sm font-medium text-[#17201C] hover:bg-[#F7F8F6] flex items-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#1F6E54]" />
            导出全部 CSV（{transactions.length} 笔）
          </button>
          {!settings.demoSeeded && (
            <button
              type="button"
              onClick={onSeedDemo}
              className="min-h-[42px] px-4 rounded-xl border border-[#D5DBD2] bg-white text-sm font-medium text-[#16211C] hover:bg-[#F4F6F3] cursor-pointer"
            >
              载入示例家庭数据
            </button>
          )}
        </div>
      </section>

      {/* Huawei / HarmonyOS Install Steps */}
      <HuaweiInstallCard onToast={flash} />

      {/* Version & Release Notes */}
      <section className="card-elevated rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#EDF1EC]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#EAF3EF] text-[#1B6B50] flex items-center justify-center shrink-0">
              <Tag className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#16211C]">关于家流水与版本记录</h2>
              <p className="text-xs text-[#5D6963] mt-0.5 tabular-nums">
                当前版本：{APP_VERSION} · 更新于 {APP_BUILD_DATE}
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold text-[#1B6B50] tabular-nums">
            {localMode ? '本机离线版' : '云端同步版'} · {APP_VERSION}
          </span>
        </div>

        <div className="space-y-4">
          {VERSION_HISTORY.map((entry, idx) => (
            <div
              key={entry.version}
              className={`${idx > 0 ? 'pt-3.5 border-t border-[#EDF1EC]' : ''}`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-semibold text-[#16211C] tabular-nums">
                  {entry.version} · {entry.title}
                </p>
                <span className="text-xs text-[#5D6963] tabular-nums">{entry.date}</span>
              </div>
              <ul className="mt-2 space-y-1 text-xs text-[#4C5953] leading-relaxed">
                {entry.notes.map((note) => (
                  <li key={note} className="flex gap-2">
                    <span className="text-[#1B6B50] shrink-0">·</span>
                    <span>{note}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
