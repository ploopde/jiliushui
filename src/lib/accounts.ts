import { TransactionRecord } from '../types';
import { todayIso } from './format';

export type AccountKind = 'asset' | 'liability';
export type AccountGroup = 'bank' | 'wechat' | 'alipay' | 'cash' | 'credit' | 'loan' | 'other';

export interface AccountRecord {
  id: string;
  name: string;
  kind: AccountKind;
  group: AccountGroup;
  cardTail?: string;
  matchKeyword?: string;
  snapshotBalance: number;
  snapshotDate: string; // YYYY-MM-DD
  note?: string;
  updatedAt: string;
}

const ACCOUNTS_KEY = 'jialiushui_accounts_v1';

export const ACCOUNT_GROUP_LABELS: Record<AccountGroup, string> = {
  bank: '银行卡',
  wechat: '微信零钱',
  alipay: '支付宝',
  cash: '现金',
  credit: '信用卡',
  loan: '房贷/车贷',
  other: '其他',
};

export function createPresetAccounts(): AccountRecord[] {
  const today = todayIso();
  const now = new Date().toISOString();
  return [
    {
      id: `acc_boc_${Date.now()}`,
      name: '中国银行储蓄卡',
      kind: 'asset',
      group: 'bank',
      matchKeyword: '中国银行',
      snapshotBalance: 0,
      snapshotDate: today,
      updatedAt: now,
    },
    {
      id: `acc_wx_${Date.now() + 1}`,
      name: '微信零钱',
      kind: 'asset',
      group: 'wechat',
      matchKeyword: '微信',
      snapshotBalance: 0,
      snapshotDate: today,
      updatedAt: now,
    },
    {
      id: `acc_ali_${Date.now() + 2}`,
      name: '支付宝余额',
      kind: 'asset',
      group: 'alipay',
      matchKeyword: '支付宝',
      snapshotBalance: 0,
      snapshotDate: today,
      updatedAt: now,
    },
    {
      id: `acc_cc_${Date.now() + 3}`,
      name: '信用卡欠款',
      kind: 'liability',
      group: 'credit',
      matchKeyword: '信用卡',
      snapshotBalance: 0,
      snapshotDate: today,
      updatedAt: now,
    },
  ];
}

export function loadAccounts(): AccountRecord[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((a) => a && typeof a.id === 'string' && typeof a.name === 'string')
      : [];
  } catch {
    return [];
  }
}

export function saveAccounts(accounts: AccountRecord[]): void {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts.slice(0, 40)));
  } catch {
    // ignore storage errors
  }
}

export function estimateAccountBalance(
  account: AccountRecord,
  transactions: TransactionRecord[]
): { estimated: number; delta: number; matchedCount: number } {
  const kw = (account.matchKeyword || '').trim().toLowerCase();
  const tail = (account.cardTail || '').trim();
  let delta = 0;
  let matchedCount = 0;

  for (const t of transactions) {
    if (t.date <= account.snapshotDate) continue;

    if (t.type === 'transfer') {
      if (t.fromAccountId === account.id) {
        matchedCount++;
        delta += account.kind === 'asset' ? -t.amount : t.amount;
      } else if (t.toAccountId === account.id) {
        matchedCount++;
        delta += account.kind === 'asset' ? t.amount : -t.amount;
      }
      continue;
    }

    const noteLower = (t.note || '').toLowerCase();
    let matched = false;
    if (t.fromAccountId === account.id || t.toAccountId === account.id) {
      matched = true;
    } else if (tail && noteLower.includes(tail)) {
      matched = true;
    } else if (kw && noteLower.includes(kw)) {
      matched = true;
    } else if (!tail && !kw) {
      if (account.group === 'wechat' && t.source === 'wechat') matched = true;
      else if (account.group === 'alipay' && t.source === 'alipay') matched = true;
    }
    if (!matched) continue;
    matchedCount++;
    if (account.kind === 'asset') {
      delta += t.type === 'income' ? t.amount : -t.amount;
    } else {
      // Liability: expense increases debt, income/repayment decreases debt
      delta += t.type === 'expense' ? t.amount : -t.amount;
    }
  }

  return {
    estimated: Math.round((account.snapshotBalance + delta) * 100) / 100,
    delta: Math.round(delta * 100) / 100,
    matchedCount,
  };
}

export function calculateNetWorth(accounts: AccountRecord[], transactions: TransactionRecord[]) {
  let totalAssets = 0;
  let totalLiabilities = 0;
  const rows = accounts.map((acc) => {
    const est = estimateAccountBalance(acc, transactions);
    if (acc.kind === 'asset') totalAssets += est.estimated;
    else totalLiabilities += Math.max(0, est.estimated);
    return { account: acc, ...est };
  });
  return {
    rows,
    totalAssets: Math.round(totalAssets * 100) / 100,
    totalLiabilities: Math.round(totalLiabilities * 100) / 100,
    netWorth: Math.round((totalAssets - totalLiabilities) * 100) / 100,
  };
}
