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

export const DEFAULT_TAGS = [
  '春节',
  '父母体检',
  '五一出行',
  '招待客人',
  '孩子学习',
  '单位报销',
];

export const DEFAULT_SUB_CATEGORIES: Record<string, string[]> = {
  买菜做饭: ['蔬菜水果', '肉蛋水产', '米面粮油', '调味干货'],
  餐饮外卖: ['早餐', '午餐', '晚餐', '聚餐请客', '奶茶咖啡'],
  坐车交通: ['地铁公交', '打车网约', '高铁机票', '加油停车'],
  医疗健康: ['挂号门诊', '药店买药', '体检', '牙科眼科'],
  水电网气: ['水费', '电费', '燃气费', '话费宽带', '物业费'],
  孩子教育: ['学费托管', '课外兴趣', '书籍文具'],
  咨询讲课收入: ['高校讲课', '评审咨询', '稿费课酬', '专题讲座'],
};

export function getAvailableTags(settings?: Partial<HouseholdSettings>): string[] {
  const custom = Array.isArray(settings?.customTags)
    ? settings.customTags.map((t) => t.trim().replace(/^#/, '')).filter(Boolean)
    : [];
  const merged = [...custom];
  for (const t of DEFAULT_TAGS) {
    if (!merged.includes(t)) merged.push(t);
  }
  return merged.slice(0, 24);
}

export function getSubCategoriesFor(category: string, settings?: Partial<HouseholdSettings>): string[] {
  const base = DEFAULT_SUB_CATEGORIES[category] || [];
  const custom = settings?.customSubCategories?.[category] || [];
  const merged = [...base];
  for (const c of custom) {
    if (c && !merged.includes(c)) merged.push(c);
  }
  return merged;
}
