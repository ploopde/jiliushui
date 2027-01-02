import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../constants';
import { HouseholdSettings, ReimburseStatus, TransactionRecord } from '../types';

export const DEFAULT_NOTE_TEMPLATES = [
  '菜市场买排骨',
  '超市日常采购',
  '单位公务垫付',
  '家庭聚餐',
  '高校咨询讲课',
];

export const REIMBURSE_STATUS_OPTIONS: Array<{
  value: ReimburseStatus;
  label: string;
  shortLabel: string;
  tone: string;
}> = [
  { value: 'none', label: '正常记账', shortLabel: '', tone: '' },
  {
    value: 'reimburse_pending',
    label: '待报销',
    shortLabel: '待报销',
    tone: 'bg-[#FEF3DF] text-[#B45309] border-[#F5D6A0]',
  },
  {
    value: 'reimburse_done',
    label: '已报销',
    shortLabel: '已报销',
    tone: 'bg-[#E3F3EA] text-[#146546] border-[#BDE0CD]',
  },
  {
    value: 'refunded',
    label: '已退款',
    shortLabel: '已退款',
    tone: 'bg-[#E7F1FE] text-[#1D4ED8] border-[#C2DAFA]',
  },
  {
    value: 'lent_pending',
    label: '待收回（借出）',
    shortLabel: '待收回',
    tone: 'bg-[#EFEAFE] text-[#5B21B6] border-[#D4C7FA]',
  },
  {
    value: 'lent_done',
    label: '已收回',
    shortLabel: '已收回',
    tone: 'bg-[#E3F3EA] text-[#146546] border-[#BDE0CD]',
  },
];

export function getReimburseMeta(status?: ReimburseStatus) {
  return REIMBURSE_STATUS_OPTIONS.find((o) => o.value === (status || 'none')) || REIMBURSE_STATUS_OPTIONS[0];
}

/**
 * Returns true when a transaction should be excluded from net household expense/income stats
 * because it has been reimbursed, refunded, or is a pass-through loan.
 */
export function isExcludedFromHouseholdStats(tx: Pick<TransactionRecord, 'reimburseStatus'>): boolean {
  const s = tx.reimburseStatus;
  return s === 'reimburse_done' || s === 'refunded' || s === 'lent_pending' || s === 'lent_done';
}

export function getAllExpenseCategories(settings?: Partial<HouseholdSettings>): string[] {
  const base: string[] = [...EXPENSE_CATEGORIES];
  const custom = Array.isArray(settings?.customExpenseCategories)
    ? settings.customExpenseCategories.filter((c) => c && !base.includes(c))
    : [];
  // Keep "其他支出" at the end for tidy ergonomics
  const othersIdx = base.indexOf('其他支出');
  if (othersIdx >= 0) {
    base.splice(othersIdx, 0, ...custom);
    return base;
  }
  return [...base, ...custom];
}

export function getAllIncomeCategories(settings?: Partial<HouseholdSettings>): string[] {
  const base: string[] = [...INCOME_CATEGORIES];
  const custom = Array.isArray(settings?.customIncomeCategories)
    ? settings.customIncomeCategories.filter((c) => c && !base.includes(c))
    : [];
  const othersIdx = base.indexOf('其他收入');
  if (othersIdx >= 0) {
    base.splice(othersIdx, 0, ...custom);
    return base;
  }
  return [...base, ...custom];
}

export function getActiveExpenseCategories(settings?: Partial<HouseholdSettings>): string[] {
  const hidden = new Set(settings?.hiddenCategories || []);
  const list = getAllExpenseCategories(settings).filter((c) => !hidden.has(c));
  return list.length > 0 ? list : ['其他支出'];
}

export function getActiveIncomeCategories(settings?: Partial<HouseholdSettings>): string[] {
  const hidden = new Set(settings?.hiddenCategories || []);
  const list = getAllIncomeCategories(settings).filter((c) => !hidden.has(c));
  return list.length > 0 ? list : ['其他收入'];
}

export function getNoteTemplates(settings?: Partial<HouseholdSettings>): string[] {
  const custom = Array.isArray(settings?.noteTemplates)
    ? settings.noteTemplates.map((s) => s.trim()).filter(Boolean)
    : [];
  return custom.length > 0 ? custom : DEFAULT_NOTE_TEMPLATES;
}
