import React, { useMemo, useRef, useState } from 'react';
import {
  BellRing,
  Brain,
  Download,
  Fingerprint,
  Lock,
  LogOut,
  Plus,
  Repeat,
  RotateCcw,
  ShieldCheck,
  Tag,
  Target,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import {
  AppLockMode,
  EntryType,
  FamilyType,
  HouseholdSettings,
  PendingItemRecord,
  PeriodSummaryRecord,
  RecurringBillRecord,
  TransactionRecord,
} from '../types';
import { EXPENSE_CATEGORIES, FAMILY_TYPE_OPTIONS, INCOME_CATEGORIES } from '../constants';
import { currentMonthKey, exportTransactionsToCsv, formatMoney } from '../lib/format';
import {
  buildFullBackupPayload,
  downloadOrShareBackup,
  FullBackupPayload,
  getLastBackupAt,
  isEncryptedBackupText,
  parseBackupFileText,
  serializeBackupFile,
} from '../lib/backup';
import {
  getActiveExpenseCategories,
  getActiveIncomeCategories,
  getAllExpenseCategories,
  getAllIncomeCategories,
  getNoteTemplates,
} from '../lib/categories';
import {
  CounterpartyRule,
  learnCounterpartyRule,
  loadCounterpartyRules,
  saveCounterpartyRules,
} from '../lib/counterpartyMemory';
import {
  clearBiometricRegistration,
  hashAppPin,
  hasRegisteredBiometric,
  isPlatformBiometricSupported,
  registerBiometricUnlock,
} from '../lib/appLock';
import { setAndroidNotifyQuickJump } from '../lib/autoCaptureBridge';
import { APP_BUILD_DATE, APP_VERSION, VERSION_HISTORY } from '../version';
import { HuaweiInstallCard } from './HuaweiInstallGuide';
import { PhoneKeepAliveGuide } from './PhoneKeepAliveGuide';

interface SettingsViewProps {
  userEmail: string;
  userName: string;
  settings: HouseholdSettings;
  transactions: TransactionRecord[];
  pendingItems?: PendingItemRecord[];
  summaries?: PeriodSummaryRecord[];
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
    autoPost?: boolean;
  }) => Promise<void>;
  onDeleteRecurring: (id: string) => Promise<void>;
  onPostRecurring: (bill: RecurringBillRecord) => Promise<void>;
  onSeedDemo: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onOpenAccounts?: () => void;
  onOpenGoals?: () => void;
  savingsGoalsCount?: number;
  onRestoreFullBackup?: (payload: FullBackupPayload, mode: 'replace' | 'merge') => Promise<void>;
  onBackupCompleted?: () => void;
}

export function SettingsView({
  userEmail,
  userName,
  settings,
  transactions,
  pendingItems = [],
  summaries = [],
  recurring,
  localMode = false,
  onUpdateSettings,
  onAddRecurring,
  onDeleteRecurring,
  onPostRecurring,
  onSeedDemo,
  onSignOut,
  onOpenAccounts,
  onOpenGoals,
  savingsGoalsCount = 0,
  onRestoreFullBackup,
  onBackupCompleted,
}: SettingsViewProps) {
  const [householdName, setHouseholdName] = useState(settings.householdName);
  const [monthlyBudget, setMonthlyBudget] = useState(String(settings.monthlyBudget || ''));
  const [newMember, setNewMember] = useState('');
  const [newLedger, setNewLedger] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  // Backup & Restore state
  const [backupPwd, setBackupPwd] = useState('');
  const [lastBackupAt, setLastBackupAt] = useState(() => getLastBackupAt());
  const [pendingRawFile, setPendingRawFile] = useState('');
  const [restoreNeedsPwd, setRestoreNeedsPwd] = useState(false);
  const [restorePwd, setRestorePwd] = useState('');
  const [restorePreview, setRestorePreview] = useState<FullBackupPayload | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Custom categories & templates state
  const [catTab, setCatTab] = useState<EntryType>('expense');
  const [newCatName, setNewCatName] = useState('');
  const [newTemplate, setNewTemplate] = useState('');

  // Counterparty smart memory rules state
  const [cpRules, setCpRules] = useState<CounterpartyRule[]>(() => loadCounterpartyRules());
  const [ruleKw, setRuleKw] = useState('');
  const [ruleType, setRuleType] = useState<EntryType>('income');
  const [ruleCat, setRuleCat] = useState('咨询讲课收入');

  // App lock & privacy state (defaults to 'off' for elder-friendly zero-friction entry)
  const [lockDraftMode, setLockDraftMode] = useState<AppLockMode>(settings.appLockMode || 'off');
  const [lockPin, setLockPin] = useState('');
  const [lockPinConfirm, setLockPinConfirm] = useState('');
  const [lockHint, setLockHint] = useState(settings.appLockHint || '');
  const [bioSupported, setBioSupported] = useState(false);
  const [bioRegistered, setBioRegistered] = useState(() => hasRegisteredBiometric());
  React.useEffect(() => {
    isPlatformBiometricSupported().then(setBioSupported);
  }, []);

  // Category budgets draft
  const [budgetCat, setBudgetCat] = useState<string>('餐饮外卖');
  const [budgetVal, setBudgetVal] = useState('');

  // Recurring form
  const [showAddBill, setShowAddBill] = useState(false);
  const [billType, setBillType] = useState<EntryType>('expense');
  const [billTitle, setBillTitle] = useState('');
  const [billAmount, setBillAmount] = useState('');
  const [billCat, setBillCat] = useState<string>('住房房贷');
  const [billDay, setBillDay] = useState('20');
  const [billNote, setBillNote] = useState('');
  const [billAutoPost, setBillAutoPost] = useState(true);

  const curMonth = currentMonthKey();
  const activeExpCats = useMemo(() => getActiveExpenseCategories(settings), [settings]);
  const activeIncCats = useMemo(() => getActiveIncomeCategories(settings), [settings]);
  const allExpCats = useMemo(() => getAllExpenseCategories(settings), [settings]);
  const allIncCats = useMemo(() => getAllIncomeCategories(settings), [settings]);
  const noteTemplates = useMemo(() => getNoteTemplates(settings), [settings]);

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
      autoPost: billAutoPost,
    });
    setBillTitle('');
    setBillAmount('');
    setBillNote('');
    setBillAutoPost(true);
    setShowAddBill(false);
    flash('已添加周期固定账单');
  };

  const handleSaveAppLock = async (nextMode: AppLockMode) => {
    setLockDraftMode(nextMode);
    if (nextMode === 'off') {
      clearBiometricRegistration();
      setBioRegistered(false);
      setLockPin('');
      setLockPinConfirm('');
      await onUpdateSettings({
        appLockMode: 'off',
        appLockPinHash: '',
        appLockHint: '',
      });
      flash('已设为直接进入（免密码，方便长辈使用）');
      return;
    }
    const cleanPin = lockPin.trim();
    const hasExistingPin = Boolean(settings.appLockPinHash);
    if (cleanPin.length > 0) {
      if (!/^\d{4}$/.test(cleanPin)) {
        flash('请设置 4 位纯数字密码');
        return;
      }
      if (cleanPin !== lockPinConfirm.trim()) {
        flash('两次输入的 4 位数字密码不一致');
        return;
      }
    } else if (!hasExistingPin) {
      flash('请先输入并确认 4 位数字密码作为备用解锁');
      return;
    }

    const pinHash = cleanPin ? await hashAppPin(cleanPin) : settings.appLockPinHash || '';
    if (nextMode === 'biometric') {
      if (!hasRegisteredBiometric() && bioSupported) {
        const ok = await registerBiometricUnlock();
        setBioRegistered(ok);
        if (!ok) {
          flash('未能开启指纹/面容，已保留数字密码锁（可稍后再试）');
          await onUpdateSettings({
            appLockMode: 'pin',
            appLockPinHash: pinHash,
            appLockHint: lockHint.trim().slice(0, 30),
          });
          setLockDraftMode('pin');
          setLockPin('');
          setLockPinConfirm('');
          return;
        }
      }
    }
    await onUpdateSettings({
      appLockMode: nextMode,
      appLockPinHash: pinHash,
      appLockHint: lockHint.trim().slice(0, 30),
    });
    setLockPin('');
    setLockPinConfirm('');
    flash(nextMode === 'biometric' ? '已开启指纹 + 密码备用锁' : '已开启 4 位数字密码锁');
  };

  const handleSaveCategoryBudget = async () => {
    const num = Number(budgetVal);
    if (!Number.isFinite(num) || num <= 0) {
      flash('请输入大于 0 的月度预算金额');
      return;
    }
    const next = { ...(settings.categoryBudgets || {}), [budgetCat]: Math.round(num) };
    await onUpdateSettings({ categoryBudgets: next });
    setBudgetVal('');
    flash(`已设置「${budgetCat}」月预算 ¥${Math.round(num)}`);
  };

  const handleRemoveCategoryBudget = async (cat: string) => {
    const next = { ...(settings.categoryBudgets || {}) };
    delete next[cat];
    await onUpdateSettings({ categoryBudgets: next });
    flash(`已移除「${cat}」分项预算`);
  };

  const handleToggleNotifyJump = async () => {
    const next = !settings.notifyQuickJump;
    await onUpdateSettings({ notifyQuickJump: next });
    await setAndroidNotifyQuickJump(next);
    flash(next ? '已开启抓账后弹出快捷核对通知' : '已关闭抓账通知提醒（静默记账）');
  };

  const handleExportFullBackup = async () => {
    try {
      const payload = buildFullBackupPayload({
        settings,
        transactions,
        pendingItems,
        recurring,
        summaries,
      });
      const file = await serializeBackupFile(payload, backupPwd);
      const mode = await downloadOrShareBackup(file.content, file.fileName);
      setLastBackupAt(getLastBackupAt());
      onBackupCompleted?.();
      flash(
        `${mode === 'shared' ? '已调起分享' : '已导出'}${
          file.encrypted ? '加密' : ''
        }备份：${file.fileName}`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/abort|cancel/i.test(msg)) return;
      flash(msg || '导出备份失败，请重试');
    }
  };

  const handlePickBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const raw = await file.text();
      setPendingRawFile(raw);
      setRestorePwd('');
      setRestorePreview(null);
      if (isEncryptedBackupText(raw)) {
        setRestoreNeedsPwd(true);
        return;
      }
      setRestoreNeedsPwd(false);
      const parsed = await parseBackupFileText(raw);
      setRestorePreview(parsed);
    } catch (err) {
      flash(err instanceof Error ? err.message : '读取备份文件失败');
    }
  };

  const handleDecryptBackup = async () => {
    if (!pendingRawFile) return;
    try {
      const parsed = await parseBackupFileText(pendingRawFile, restorePwd);
      setRestoreNeedsPwd(false);
      setRestorePreview(parsed);
    } catch (err) {
      flash(err instanceof Error ? err.message : '解密失败，请核对密码');
    }
  };

  const handleConfirmRestore = async (mode: 'replace' | 'merge') => {
    if (!restorePreview || !onRestoreFullBackup) return;
    setRestoreBusy(true);
    try {
      await onRestoreFullBackup(restorePreview, mode);
      setCpRules(loadCounterpartyRules());
      setRestorePreview(null);
      setPendingRawFile('');
      setRestorePwd('');
      flash(mode === 'replace' ? '已按备份完整覆盖恢复' : '已将备份内容合并导入');
    } catch (err) {
      flash(err instanceof Error ? err.message : '恢复失败，请重试');
    } finally {
      setRestoreBusy(false);
    }
  };

  const handleAddCustomCategory = async () => {
    const name = newCatName.trim().slice(0, 16);
    if (!name) return;
    const allList = catTab === 'expense' ? allExpCats : allIncCats;
    const hidden = new Set(settings.hiddenCategories || []);
    if (allList.includes(name)) {
      if (hidden.has(name)) {
        hidden.delete(name);
        await onUpdateSettings({ hiddenCategories: Array.from(hidden) });
        flash(`已重新显示分类「${name}」`);
      }
      setNewCatName('');
      return;
    }
    if (catTab === 'expense') {
      await onUpdateSettings({
        customExpenseCategories: [...(settings.customExpenseCategories || []), name],
      });
    } else {
      await onUpdateSettings({
        customIncomeCategories: [...(settings.customIncomeCategories || []), name],
      });
    }
    setNewCatName('');
    flash(`已新增${catTab === 'expense' ? '支出' : '收入'}分类「${name}」`);
  };

  const handleToggleHideCategory = async (name: string, isBuiltin: boolean, type: EntryType) => {
    if (!isBuiltin) {
      if (type === 'expense') {
        await onUpdateSettings({
          customExpenseCategories: (settings.customExpenseCategories || []).filter((c) => c !== name),
        });
      } else {
        await onUpdateSettings({
          customIncomeCategories: (settings.customIncomeCategories || []).filter((c) => c !== name),
        });
      }
      flash(`已移除自定义分类「${name}」`);
      return;
    }
    const hidden = new Set(settings.hiddenCategories || []);
    if (hidden.has(name)) hidden.delete(name);
    else {
      const curActive = type === 'expense' ? activeExpCats : activeIncCats;
      if (curActive.length <= 2) {
        flash('至少需要保留 2 个可用分类');
        return;
      }
      hidden.add(name);
    }
    await onUpdateSettings({ hiddenCategories: Array.from(hidden) });
  };

  const handleAddTemplate = async () => {
    const t = newTemplate.trim().slice(0, 30);
    if (!t || noteTemplates.includes(t)) return;
    await onUpdateSettings({ noteTemplates: [...noteTemplates, t].slice(0, 15) });
    setNewTemplate('');
  };

  const handleRemoveTemplate = async (tpl: string) => {
    const next = noteTemplates.filter((s) => s !== tpl);
    await onUpdateSettings({ noteTemplates: next });
  };

  const handleAddRule = () => {
    const kw = ruleKw.trim();
    if (kw.length < 2) {
      flash('对方单位关键词至少填写 2 个字');
      return;
    }
    const next = learnCounterpartyRule({ keyword: kw, type: ruleType, category: ruleCat });
    setCpRules(next);
    setRuleKw('');
    flash(`已记住「${kw}」→「${ruleCat}」`);
  };

  const handleDeleteRule = (id: string) => {
    const next = cpRules.filter((r) => r.id !== id);
    saveCounterpartyRules(next);
    setCpRules(next);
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
                {(billType === 'income' ? activeIncCats : activeExpCats).map((c) => (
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
            <label className="inline-flex items-center gap-2 text-xs text-[#33483F] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={billAutoPost}
                onChange={(e) => setBillAutoPost(e.target.checked)}
                className="h-4 w-4 rounded accent-[#15805D]"
              />
              <span>到日自动入账（每月打开软件时自动记入一次，无需手动点）</span>
            </label>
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
                    <p className="text-sm font-medium text-[#17201C]">
                      {b.title}
                      {b.autoPost ? (
                        <span className="ml-1.5 text-[10.5px] font-semibold text-[#146546] bg-[#E7F4EE] px-1.5 py-0.5 rounded">
                          自动入账
                        </span>
                      ) : null}
                    </p>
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

          <div className="py-3 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#17201C]">默认隐藏“个人自用”小金库</p>
              <p className="text-xs text-[#5D6963]">开启后首页/流水/统计仅展示“家庭共同”账目，各自保留隐私</p>
            </div>
            <button
              type="button"
              onClick={() => onUpdateSettings({ hidePrivateLedger: !settings.hidePrivateLedger })}
              className={`min-h-[36px] px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                settings.hidePrivateLedger
                  ? 'bg-[#1F6E54] text-white'
                  : 'bg-[#F1F3EF] text-[#3E4944]'
              }`}
            >
              {settings.hidePrivateLedger ? '已隐藏' : '显示中'}
            </button>
          </div>

          <div className="py-3 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#17201C] flex items-center gap-1.5">
                <BellRing className="w-3.5 h-3.5 text-[#15805D]" />
                抓到账单后弹通知快捷核对
              </p>
              <p className="text-xs text-[#5D6963]">安卓端支付完成后弹一条轻提醒，点通知直达核对（免开无障碍）</p>
            </div>
            <button
              type="button"
              onClick={handleToggleNotifyJump}
              className={`min-h-[36px] px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                settings.notifyQuickJump
                  ? 'bg-[#1F6E54] text-white'
                  : 'bg-[#F1F3EF] text-[#3E4944]'
              }`}
            >
              {settings.notifyQuickJump ? '已开启' : '已关闭'}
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

      {/* Optional App Lock (Elder-friendly default OFF) */}
      <section className="card-elevated rounded-2xl p-5 space-y-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#16211C] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#15805D]" />
              打开软件密码锁（自愿选择）
            </h2>
            <p className="text-xs text-[#5D6963] mt-0.5 leading-relaxed">
              默认免密码直接进入，防止长辈忘记密码带来麻烦；如想保护小金库，也可随时开启数字密码或指纹解锁。
            </p>
          </div>
          <span className="text-[11px] font-semibold text-[#146546] whitespace-nowrap">
            当前：{settings.appLockMode === 'biometric' ? '指纹+密码' : settings.appLockMode === 'pin' ? '数字密码' : '免密码'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {(
            [
              {
                val: 'off' as AppLockMode,
                title: '直接进入（免密码）',
                desc: '推荐 50+ 长辈，打开即用不记密码',
              },
              {
                val: 'pin' as AppLockMode,
                title: '仅数字密码锁',
                desc: '打开时输入 4 位数字密码',
              },
              {
                val: 'biometric' as AppLockMode,
                title: '指纹 + 密码备用',
                desc: '优先指纹/面容，也可输密码',
              },
            ] as const
          ).map((opt) => {
            const active = lockDraftMode === opt.val;
            return (
              <button
                key={opt.val}
                type="button"
                onClick={() => {
                  setLockDraftMode(opt.val);
                  if (opt.val === 'off') handleSaveAppLock('off');
                }}
                className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                  active ? 'bg-[#EAF3EF] border-[#1F6E54]' : 'bg-white border-[#E4E8E2] hover:bg-[#F7F8F6]'
                }`}
              >
                <p className={`text-xs font-bold flex items-center gap-1 ${active ? 'text-[#14533E]' : 'text-[#17201C]'}`}>
                  {opt.val === 'biometric' ? <Fingerprint className="w-3.5 h-3.5" /> : null}
                  {opt.title}
                </p>
                <p className="text-[11px] text-[#5D6963] mt-0.5 leading-snug">{opt.desc}</p>
              </button>
            );
          })}
        </div>

        {lockDraftMode !== 'off' && (
          <div className="rounded-xl bg-[#F5F9F6] border border-[#CFE0D6] p-3.5 space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={lockPin}
                onChange={(e) => setLockPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder={settings.appLockPinHash ? '新 4 位密码（留空不改）' : '设置 4 位数字密码'}
                className="min-h-[38px] px-3 rounded-lg border border-[#C3D8CD] bg-white text-xs tabular-nums outline-none"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={lockPinConfirm}
                onChange={(e) => setLockPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="再次确认 4 位密码"
                className="min-h-[38px] px-3 rounded-lg border border-[#C3D8CD] bg-white text-xs tabular-nums outline-none"
              />
            </div>
            <input
              type="text"
              maxLength={30}
              value={lockHint}
              onChange={(e) => setLockHint(e.target.value)}
              placeholder="可选：密码提示（如：家门牌号 / 结婚月份，防遗忘）"
              className="w-full min-h-[38px] px-3 rounded-lg border border-[#C3D8CD] bg-white text-xs outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-[#52665D]">
                {lockDraftMode === 'biometric'
                  ? bioRegistered
                    ? '本机已登记指纹/面容快捷解锁'
                    : bioSupported
                      ? '点击保存后会弹出系统指纹/面容登记'
                      : '当前环境不支持指纹，将自动使用 4 位密码'
                  : '忘记密码时可看提示，或安全关闭应用锁且保留全部账目'}
              </span>
              <button
                type="button"
                onClick={() => handleSaveAppLock(lockDraftMode)}
                className="min-h-[36px] px-4 rounded-lg bg-[#15805D] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                保存锁定设置
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Category Budgets */}
      <section className="card-elevated rounded-2xl p-5 space-y-3">
        <div>
          <h2 className="text-base font-semibold text-[#16211C] flex items-center gap-1.5">
            <Target className="w-4 h-4 text-[#15805D]" />
            分项支出预算提醒
          </h2>
          <p className="text-xs text-[#5D6963] mt-0.5">给餐饮、买菜、交通等单独设月预算，用到 85% 自动在首页轻提醒</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={budgetCat}
            onChange={(e) => setBudgetCat(e.target.value)}
            className="min-h-[38px] px-2.5 rounded-lg border border-[#D5DBD2] bg-white text-xs"
          >
            {activeExpCats.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            type="number"
            min="1"
            step="100"
            value={budgetVal}
            onChange={(e) => setBudgetVal(e.target.value)}
            placeholder="每月预算金额（元）"
            className="flex-1 min-w-[120px] min-h-[38px] px-3 rounded-lg border border-[#D5DBD2] text-xs tabular-nums outline-none"
          />
          <button
            type="button"
            onClick={handleSaveCategoryBudget}
            className="min-h-[38px] px-4 rounded-lg bg-[#EAF3EF] text-[#146546] text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            添加/更新
          </button>
        </div>
        {Object.keys(settings.categoryBudgets || {}).length > 0 && (
          <div className="divide-y divide-[#EFF2ED] border-t border-[#EFF2ED]">
            {Object.entries(settings.categoryBudgets || {}).map(([cat, limit]) => (
              <div key={cat} className="py-2 flex items-center justify-between text-xs">
                <span className="font-medium text-[#1A2B23]">{cat}</span>
                <div className="flex items-center gap-2">
                  <span className="tabular-nums font-semibold text-[#146546]">
                    每月 ¥{formatMoney(Number(limit), settings.hideAmounts)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveCategoryBudget(cat)}
                    className="p-1 text-[#667870] hover:text-[#B42318] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* One-tap Full Backup & Restore (Offline + optional AES-GCM password) */}
      <section className="rounded-2xl border-[1.5px] border-[#9EC6B3] bg-gradient-to-br from-[#F2FAF6] to-white p-5 space-y-3.5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#14533E] flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-[#15805D]" />
              一键完整备份与换机恢复
            </h2>
            <p className="text-xs text-[#51665C] mt-0.5">
              含全部流水、待确认、固定账单、AA 群、家庭账户、自定义分类与智能记忆规则
            </p>
          </div>
          <span className="text-[11px] font-medium text-[#146546] tabular-nums">
            {lastBackupAt ? `上次备份 ${lastBackupAt.slice(0, 10)}` : '尚未备份过'}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="password"
            value={backupPwd}
            onChange={(e) => setBackupPwd(e.target.value)}
            placeholder="可选：设置加密密码（留空则普通导出）"
            className="flex-1 min-h-[40px] px-3 rounded-xl border border-[#C3D8CD] bg-white text-xs outline-none focus:border-[#15805D]"
          />
          <button
            type="button"
            onClick={handleExportFullBackup}
            className="min-h-[40px] px-4 rounded-xl bg-[#15805D] text-white text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[#116A4C] cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            导出完整备份
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handlePickBackupFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={!onRestoreFullBackup}
            className="min-h-[40px] px-4 rounded-xl border border-[#96BFA9] bg-white text-[#146546] text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[#EBF6F0] cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            从备份恢复
          </button>
        </div>

        {restoreNeedsPwd && (
          <div className="rounded-xl border border-[#E7DABF] bg-[#FFF9ED] p-3 space-y-2">
            <p className="text-xs font-medium text-[#7C4408]">检测到加密备份文件，请输入导出时设置的密码：</p>
            <div className="flex gap-2">
              <input
                type="password"
                value={restorePwd}
                onChange={(e) => setRestorePwd(e.target.value)}
                placeholder="输入备份密码"
                className="flex-1 min-h-[38px] px-3 rounded-lg border border-[#DCC89D] bg-white text-xs outline-none"
              />
              <button
                type="button"
                onClick={handleDecryptBackup}
                className="min-h-[38px] px-3.5 rounded-lg bg-[#B45309] text-white text-xs font-semibold cursor-pointer"
              >
                解密预览
              </button>
            </div>
          </div>
        )}

        {restorePreview && (
          <div className="rounded-xl border border-[#9EC6B3] bg-white p-3.5 space-y-2.5">
            <p className="text-xs font-bold text-[#14533E]">
              已读取备份（{restorePreview.exportedAt.slice(0, 10) || '未知日期'} · 版本{' '}
              {restorePreview.appVersion || '旧版'}）
            </p>
            <p className="text-xs text-[#4C6057] tabular-nums">
              包含流水 {restorePreview.transactions.length} 笔、待核实 {restorePreview.pendingItems.length}{' '}
              条、固定账单 {restorePreview.recurring.length} 项、账户 {restorePreview.accounts.length} 个、记忆规则{' '}
              {restorePreview.counterpartyRules.length} 条。
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={restoreBusy}
                onClick={() => handleConfirmRestore('merge')}
                className="flex-1 min-h-[38px] px-3 rounded-lg bg-[#15805D] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                合并导入（保留现有）
              </button>
              <button
                type="button"
                disabled={restoreBusy}
                onClick={() => handleConfirmRestore('replace')}
                className="flex-1 min-h-[38px] px-3 rounded-lg border border-[#E5B8B4] bg-[#FDF1F0] text-[#B42318] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                覆盖恢复（换新手机）
              </button>
              <button
                type="button"
                onClick={() => {
                  setRestorePreview(null);
                  setPendingRawFile('');
                }}
                className="min-h-[38px] px-3 rounded-lg border border-[#DCE2DA] text-xs text-[#5D6963] cursor-pointer"
              >
                取消
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Accounts Snapshot & Savings Goals Shortcuts */}
      {(onOpenAccounts || onOpenGoals) && (
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {onOpenAccounts && (
            <div className="card-elevated rounded-2xl p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#E7F1FE] text-[#1D4ED8] flex items-center justify-center shrink-0">
                  <Wallet className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-[#16211C]">家庭账户净资产</h2>
                  <p className="text-xs text-[#5D6963] truncate">银行卡/微信/支付宝/信用卡</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenAccounts}
                className="min-h-[34px] px-3 rounded-xl bg-[#1D4ED8] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                管理
              </button>
            </div>
          )}
          {onOpenGoals && (
            <div className="card-elevated rounded-2xl p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#EAF5EE] text-[#146546] flex items-center justify-center shrink-0">
                  <Target className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-[#16211C]">存钱目标（{savingsGoalsCount}）</h2>
                  <p className="text-xs text-[#5D6963] truncate">应急金/旅游/年度储蓄进度</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenGoals}
                className="min-h-[34px] px-3 rounded-xl bg-[#15805D] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                管理
              </button>
            </div>
          )}
        </section>
      )}

      {/* Custom Categories & Note Templates */}
      <section className="card-elevated rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#16211C]">自定义分类与常用备注模板</h2>
            <p className="text-xs text-[#5D6963] mt-0.5">
              点击内置分类可临时隐藏/恢复，点击 × 可删除自定义分类
            </p>
          </div>
          <div className="inline-flex p-0.5 rounded-lg bg-[#E8ECE6]">
            {(['expense', 'income'] as const).map((tp) => (
              <button
                key={tp}
                type="button"
                onClick={() => setCatTab(tp)}
                className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                  catTab === tp ? 'bg-white text-[#16211C] shadow-xs' : 'text-[#5F6C66]'
                }`}
              >
                {tp === 'expense' ? '支出分类' : '收入分类'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(catTab === 'expense' ? allExpCats : allIncCats).map((cat) => {
            const isBuiltin = (catTab === 'expense'
              ? (EXPENSE_CATEGORIES as readonly string[])
              : (INCOME_CATEGORIES as readonly string[])
            ).includes(cat);
            const hidden = (settings.hiddenCategories || []).includes(cat);
            return (
              <button
                key={cat}
                type="button"
                onClick={() => handleToggleHideCategory(cat, isBuiltin, catTab)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition ${
                  hidden
                    ? 'bg-[#F5F5F5] border-[#E0E0E0] text-[#94A09A] line-through'
                    : isBuiltin
                    ? 'bg-[#F4F7F4] border-[#DCE4DC] text-[#1A2B23]'
                    : 'bg-[#E9F5EE] border-[#A7D2BC] text-[#146546]'
                }`}
                title={hidden ? '点击恢复显示' : isBuiltin ? '点击隐藏' : '点击删除自定义分类'}
              >
                <span>{cat}</span>
                {hidden ? (
                  <RotateCcw className="w-3 h-3" />
                ) : !isBuiltin ? (
                  <X className="w-3 h-3" />
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            maxLength={16}
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder={`新增${catTab === 'expense' ? '支出' : '收入'}分类，如：养宠支出、评审费`}
            className="flex-1 min-h-[38px] px-3 rounded-lg border border-[#D5DBD2] text-xs outline-none focus:border-[#15805D]"
          />
          <button
            type="button"
            onClick={handleAddCustomCategory}
            className="min-h-[38px] px-3.5 rounded-lg bg-[#EAF3EF] text-[#146546] text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            添加分类
          </button>
        </div>

        <div className="pt-3 border-t border-[#EDF1EC] space-y-2.5">
          <h3 className="text-xs font-semibold text-[#44564E]">常用备注快捷模板（记账时一键填入）</h3>
          <div className="flex flex-wrap gap-1.5">
            {noteTemplates.map((tpl) => (
              <span
                key={tpl}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F1F3EF] text-xs text-[#22332B]"
              >
                {tpl}
                <button
                  type="button"
                  onClick={() => handleRemoveTemplate(tpl)}
                  className="text-[#667870] hover:text-[#B42318] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={30}
              value={newTemplate}
              onChange={(e) => setNewTemplate(e.target.value)}
              placeholder="新增备注模板，如：周末买菜"
              className="flex-1 min-h-[38px] px-3 rounded-lg border border-[#D5DBD2] text-xs outline-none focus:border-[#15805D]"
            />
            <button
              type="button"
              onClick={handleAddTemplate}
              className="min-h-[38px] px-3.5 rounded-lg bg-[#F1F3EF] text-[#1A2B23] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              添加模板
            </button>
          </div>
        </div>
      </section>

      {/* Smart Counterparty -> Category Memory Rules */}
      <section className="card-elevated rounded-2xl p-5 space-y-3.5">
        <div>
          <h2 className="text-base font-semibold text-[#16211C] flex items-center gap-1.5">
            <Brain className="w-4 h-4 text-[#15805D]" />
            对方单位智能记忆规则（{cpRules.length} 条）
          </h2>
          <p className="text-xs text-[#5D6963] mt-0.5">
            当你修改或确认某单位账单后，软件会自动记住归类，下次抓到同单位直接套用
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input
            type="text"
            value={ruleKw}
            onChange={(e) => setRuleKw(e.target.value)}
            placeholder="对方单位，如：武警研究院"
            className="sm:col-span-2 min-h-[38px] px-3 rounded-lg border border-[#D5DBD2] text-xs outline-none focus:border-[#15805D]"
          />
          <select
            value={ruleType}
            onChange={(e) => {
              const tp = e.target.value as EntryType;
              setRuleType(tp);
              setRuleCat(tp === 'income' ? activeIncCats[0] || '咨询讲课收入' : activeExpCats[0] || '买菜做饭');
            }}
            className="min-h-[38px] px-2.5 rounded-lg border border-[#D5DBD2] bg-white text-xs"
          >
            <option value="income">收入</option>
            <option value="expense">支出</option>
          </select>
          <select
            value={ruleCat}
            onChange={(e) => setRuleCat(e.target.value)}
            className="min-h-[38px] px-2.5 rounded-lg border border-[#D5DBD2] bg-white text-xs"
          >
            {(ruleType === 'income' ? activeIncCats : activeExpCats).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={handleAddRule}
          className="min-h-[36px] px-3.5 rounded-lg bg-[#EAF3EF] text-[#146546] text-xs font-semibold cursor-pointer"
        >
          新增记忆规则
        </button>

        {cpRules.length > 0 && (
          <div className="divide-y divide-[#EFF2ED] border-t border-[#EFF2ED]">
            {cpRules.map((r) => (
              <div key={r.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-semibold text-[#1A2B23]">{r.keyword}</span>
                  <span className="mx-1.5 text-[#8A9891]">→</span>
                  <span className={r.type === 'income' ? 'text-[#15805D] font-semibold' : 'text-[#C2410C] font-semibold'}>
                    {r.type === 'income' ? '收入' : '支出'} · {r.category}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteRule(r.id)}
                  className="p-1 text-[#667870] hover:text-[#B42318] cursor-pointer"
                  title="删除规则"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Per-brand Keep-Alive Guide */}
      <PhoneKeepAliveGuide onToast={flash} />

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
