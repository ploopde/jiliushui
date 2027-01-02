export type EntryType = 'income' | 'expense';
export type LedgerScope = 'public' | 'private';
export type FamilyType = 'couple' | 'family_kids' | 'extended' | 'general';
export type EntrySource =
  | 'manual'
  | 'wechat'
  | 'alipay'
  | 'sms'
  | 'bank'
  | 'receipt'
  | 'csv'
  | 'recurring';

export type PendingStatus = 'pending' | 'confirmed' | 'ignored';
export type PeriodType = 'month' | 'quarter' | 'half' | 'year';
export type SummaryPeriodType = 'quarter' | 'half' | 'year';
export type ReimburseStatus =
  | 'none'
  | 'reimburse_pending'
  | 'reimburse_done'
  | 'refunded'
  | 'lent_pending'
  | 'lent_done';

export interface HouseholdSettings {
  ownerId: string;
  familyType: FamilyType;
  householdName: string;
  monthlyBudget: number;
  largeText: boolean;
  hideAmounts: boolean;
  members: string[];
  ledgers: string[];
  demoSeeded: boolean;
  customExpenseCategories?: string[];
  customIncomeCategories?: string[];
  hiddenCategories?: string[];
  noteTemplates?: string[];
}

export interface TransactionRecord {
  id: string;
  ownerId: string;
  type: EntryType;
  amount: number;
  category: string;
  title: string;
  date: string; // YYYY-MM-DD
  member: string;
  scope: LedgerScope;
  ledger: string;
  source: EntrySource;
  note: string;
  reimburseStatus?: ReimburseStatus;
  reimbursedAmount?: number;
}

export interface PendingItemRecord {
  id: string;
  ownerId: string;
  type: EntryType;
  amount: number;
  category: string;
  title: string;
  date: string;
  member: string;
  scope: LedgerScope;
  ledger: string;
  source: Exclude<EntrySource, 'recurring'>;
  note: string;
  rawText: string;
  status: PendingStatus;
  confidence: number;
}

export interface RecurringBillRecord {
  id: string;
  ownerId: string;
  type: EntryType;
  amount: number;
  category: string;
  title: string;
  dayOfMonth: number;
  member: string;
  scope: LedgerScope;
  ledger: string;
  note: string;
  lastPostedMonth: string; // "" or YYYY-MM
  active: boolean;
}

export interface PeriodSummaryRecord {
  id: string;
  ownerId: string;
  periodKey: string;
  periodType: SummaryPeriodType;
  headline: string;
  overview: string;
  highlights: string[];
  suggestions: string[];
}

export type AppTab = 'home' | 'ledger' | 'aa' | 'pending' | 'analytics' | 'settings';
