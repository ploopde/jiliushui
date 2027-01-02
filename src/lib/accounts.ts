import { TransactionRecord } from '../types';

export type AccountKind = 'asset' | 'liability';
export type AccountGroup =
  | 'bank'
  | 'wechat'
  | 'alipay'
  | 'cash'
  | 'receivable'
  | 'credit'
  | 'loan'
  | 'payable'
  | 'other';

export type AccountCalcMode = 'all_history' | 'after_snapshot';

export interface AccountRecord {
  id: string;
  name: string;
  kind: AccountKind;
  group: AccountGroup;
  cardTail?: string;
  matchKeyword?: string;
  snapshotBalance: number;
  snapshotDate: string; // '' when calcMode === 'all_history', or YYYY-MM-DD
  calcMode?: AccountCalcMode;
  note?: string;
  updatedAt: string;
}

const ACCOUNTS_KEY = 'jialiushui_accounts_v1';

export const ACCOUNT_GROUP_LABELS: Record<AccountGroup, string> = {
  bank: '银行卡/存单',
  wechat: '微信零钱',
  alipay: '支付宝',
  cash: '手头现金',
  receivable: '别人欠我（借出/待报销）',
  credit: '信用卡欠款',
  loan: '房贷/车贷',
  payable: '我欠别人（私人借款）',
  other: '其他资产/负债',
};

export function createPresetAccounts(): AccountRecord[] {
  const now = new Date().toISOString();
  const base = Date.now();
  return [
    {
      id: `acc_boc_${base}`,
      name: '中国银行储蓄卡',
      kind: 'asset',
      group: 'bank',
      matchKeyword: '中国银行',
      snapshotBalance: 0,
      snapshotDate: '',
      calcMode: 'all_history',
      updatedAt: now,
    },
    {
      id: `acc_wx_${base + 1}`,
      name: '微信零钱',
      kind: 'asset',
      group: 'wechat',
      matchKeyword: '微信,零钱',
      snapshotBalance: 0,
      snapshotDate: '',
      calcMode: 'all_history',
      updatedAt: now,
    },
    {
      id: `acc_ali_${base + 2}`,
      name: '支付宝余额',
      kind: 'asset',
      group: 'alipay',
      matchKeyword: '支付宝,余额宝',
      snapshotBalance: 0,
      snapshotDate: '',
      calcMode: 'all_history',
      updatedAt: now,
    },
    {
      id: `acc_cash_${base + 3}`,
      name: '手头现金',
      kind: 'asset',
      group: 'cash',
      matchKeyword: '现金',
      snapshotBalance: 0,
      snapshotDate: '',
      calcMode: 'all_history',
      updatedAt: now,
    },
    {
      id: `acc_cc_${base + 4}`,
      name: '信用卡欠款',
      kind: 'liability',
      group: 'credit',
      matchKeyword: '信用卡,花呗',
      snapshotBalance: 0,
      snapshotDate: '',
      calcMode: 'all_history',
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

export interface AccountMatchedTransaction {
  transaction: TransactionRecord;
  signedDelta: number;
}

export function estimateAccountBalance(
  account: AccountRecord,
  transactions: TransactionRecord[]
): {
  estimated: number;
  delta: number;
  matchedCount: number;
  matchedTransactions: AccountMatchedTransaction[];
} {
  const kwList = (account.matchKeyword || '')
    .split(/[,，、\s]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const tail = (account.cardTail || '').trim();
  const useAllHistory = account.calcMode === 'all_history' || !account.snapshotDate;
  let delta = 0;
  let matchedCount = 0;
  const matchedTransactions: AccountMatchedTransaction[] = [];

  for (const t of transactions) {
    if (!useAllHistory && account.snapshotDate && t.date <= account.snapshotDate) continue;

    if (t.type === 'transfer') {
      if (t.fromAccountId === account.id) {
        const sd = account.kind === 'asset' ? -t.amount : t.amount;
        matchedCount++;
        delta += sd;
        matchedTransactions.push({ transaction: t, signedDelta: sd });
      } else if (t.toAccountId === account.id) {
        const sd = account.kind === 'asset' ? t.amount : -t.amount;
        matchedCount++;
        delta += sd;
        matchedTransactions.push({ transaction: t, signedDelta: sd });
      }
      continue;
    }

    // If user explicitly linked this transaction to another account, respect it
    if (
      (t.fromAccountId && t.fromAccountId !== account.id) ||
      (t.toAccountId && t.toAccountId !== account.id)
    ) {
      continue;
    }

    const haystack = `${t.title || ''} ${t.category || ''} ${t.note || ''} ${t.ledger || ''}`.toLowerCase();
    let matched = false;
    if (t.fromAccountId === account.id || t.toAccountId === account.id) {
      matched = true;
    } else if (tail && haystack.includes(tail)) {
      matched = true;
    } else if (account.group === 'wechat' && t.source === 'wechat') {
      matched = true;
    } else if (account.group === 'alipay' && t.source === 'alipay') {
      matched = true;
    } else if (kwList.length > 0 && kwList.some((kw) => haystack.includes(kw))) {
      matched = true;
    }

    if (!matched) continue;
    const sd =
      account.kind === 'asset'
        ? t.type === 'income'
          ? t.amount
          : -t.amount
        : // Liability: expense increases debt, income/repayment decreases debt
          t.type === 'expense'
          ? t.amount
          : -t.amount;
    matchedCount++;
    delta += sd;
    matchedTransactions.push({ transaction: t, signedDelta: sd });
  }

  matchedTransactions.sort((a, b) =>
    a.transaction.date < b.transaction.date
      ? 1
      : a.transaction.date > b.transaction.date
        ? -1
        : a.transaction.id < b.transaction.id
          ? 1
          : -1
  );

  return {
    estimated: Math.round((account.snapshotBalance + delta) * 100) / 100,
    delta: Math.round(delta * 100) / 100,
    matchedCount,
    matchedTransactions,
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
