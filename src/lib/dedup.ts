import { EntrySource, PendingItemRecord, TransactionRecord } from '../types';

export interface DedupCandidate {
  type: 'income' | 'expense';
  amount: number;
  category: string;
  title: string;
  date: string;
  source: Exclude<EntrySource, 'recurring'>;
  note: string;
  rawText: string;
  _dedupKey?: string;
}

const AUTO_SOURCES = new Set<string>(['sms', 'bank', 'wechat', 'alipay', 'receipt']);

const GENERIC_TITLE_RE =
  /^(其他支出|其他收入|待核实账单|银行动账|银行通知|短信通知|微信支付|支付宝|工资薪金|消费|支出|收入|转账|入账|付款|收款|(?:工商银行|建设银行|农业银行|中国银行|招商银行|交通银行|邮储银行|邮政储蓄|兴业银行|浦发银行|民生银行|光大银行|中信银行|平安银行|华夏银行|广发银行|工行|建行|农行|中行|招行|交行|邮储)(?:其他支出|其他收入|工资薪金|转账|收入|支出|消费|动账)?)$/;

function norm(s: string | undefined): string {
  return (s || '').replace(/\s+/g, '').toLowerCase();
}

function extractCardTail(text: string): string {
  const m = text.match(/尾号\s*(\d{4})|\((\d{4})\)/);
  return m?.[1] || m?.[2] || '';
}

function sourcePriority(source: string): number {
  if (source === 'wechat' || source === 'alipay') return 3;
  if (source === 'bank') return 2;
  if (source === 'receipt') return 2;
  return 1; // sms
}

function isGenericTitle(title: string): boolean {
  const t = title.trim();
  if (t.length <= 2) return true;
  return GENERIC_TITLE_RE.test(t);
}

export function isLikelyDuplicatePair(
  a: {
    type: 'income' | 'expense';
    amount: number;
    date: string;
    source: string;
    title: string;
    note?: string;
    rawText?: string;
    _dedupKey?: string;
  },
  b: {
    type: 'income' | 'expense';
    amount: number;
    date: string;
    source: string;
    title: string;
    note?: string;
    rawText?: string;
    _dedupKey?: string;
  }
): boolean {
  if (a.date !== b.date) return false;
  if (a.type !== b.type) return false;
  if (Math.abs(Number(a.amount) - Number(b.amount)) >= 0.005) return false;

  // 1) Exact same raw text on same day
  const ra = norm(a.rawText);
  const rb = norm(b.rawText);
  if (ra.length >= 6 && rb.length >= 6 && ra === rb) {
    return true;
  }

  // Only perform semantic cross-channel dedup for automated sources
  if (!AUTO_SOURCES.has(a.source) || !AUTO_SOURCES.has(b.source)) {
    return false;
  }

  // Do NOT merge if clearly two different 4-digit bank card tails
  const tailA = extractCardTail(`${a.rawText || ''} ${a.note || ''}`);
  const tailB = extractCardTail(`${b.rawText || ''} ${b.note || ''}`);
  if (tailA && tailB && tailA !== tailB) {
    return false;
  }

  // Do NOT merge if both records carry DIFFERENT internal balance/row keys (or legacy balance text)
  if (a._dedupKey && b._dedupKey && a._dedupKey !== b._dedupKey) {
    return false;
  }
  const balRe = /余额\s*[:：]?\s*[¥￥]?\s*([\d,]+(?:\.\d{1,2})?)/;
  const balA = `${a.rawText || ''} ${a.note || ''}`.match(balRe)?.[1];
  const balB = `${b.rawText || ''} ${b.note || ''}`.match(balRe)?.[1];
  if (balA && balB) {
    const numA = Number(balA.replace(/,/g, ''));
    const numB = Number(balB.replace(/,/g, ''));
    if (Number.isFinite(numA) && Number.isFinite(numB) && Math.abs(numA - numB) > 0.01) {
      return false;
    }
  }

  // Do NOT merge if both have distinct, specific (non-generic) merchant titles
  const titleA = a.title.trim();
  const titleB = b.title.trim();
  if (
    !isGenericTitle(titleA) &&
    !isGenericTitle(titleB) &&
    !titleA.includes(titleB) &&
    !titleB.includes(titleA)
  ) {
    return false;
  }

  // 2) Cross-channel duplicate (e.g. bank App push + bank SMS, or WeChat/Alipay + bank SMS/push)
  if (a.source !== b.source) {
    return true;
  }

  // 3) Same channel SMS/bank duplicate (e.g. dual SMS listener or repeated bank push with slightly different wording)
  if (a.source === 'sms' || a.source === 'bank') {
    if (tailA && tailB && tailA === tailB) return true;
    if (isGenericTitle(titleA) || isGenericTitle(titleB) || titleA === titleB) {
      return true;
    }
  }

  return false;
}

export function deduplicateDrafts<T extends DedupCandidate>(
  incoming: T[],
  existingPending: PendingItemRecord[],
  existingTransactions: TransactionRecord[]
): { unique: T[]; skipped: number } {
  const unique: T[] = [];
  let skipped = 0;

  for (const cand of incoming) {
    // First check against already-selected items in THIS batch (keep the richer record!)
    const batchIdx = unique.findIndex((u) => isLikelyDuplicatePair(u, cand));
    if (batchIdx >= 0) {
      skipped++;
      const prev = unique[batchIdx];
      const candRicher =
        sourcePriority(cand.source) > sourcePriority(prev.source) ||
        (sourcePriority(cand.source) === sourcePriority(prev.source) &&
          (cand.rawText || '').length > (prev.rawText || '').length);
      if (candRicher) {
        unique[batchIdx] = cand;
      }
      continue;
    }

    // Next check against pendingItems queue
    const dupInPending = existingPending.some((p) => isLikelyDuplicatePair(p, cand));
    if (dupInPending) {
      skipped++;
      continue;
    }

    // Finally check against already-recorded transactions
    const dupInTx = existingTransactions.some((t) => isLikelyDuplicatePair(t, cand));
    if (dupInTx) {
      skipped++;
      continue;
    }

    unique.push(cand);
  }

  return { unique, skipped };
}

export interface DuplicateTxGroup {
  key: string;
  keep: TransactionRecord;
  duplicates: TransactionRecord[];
}

export function findDuplicateTransactions(transactions: TransactionRecord[]): DuplicateTxGroup[] {
  const visited = new Set<string>();
  const groups: DuplicateTxGroup[] = [];

  for (let i = 0; i < transactions.length; i++) {
    const a = transactions[i];
    if (visited.has(a.id) || !AUTO_SOURCES.has(a.source)) continue;

    const cluster: TransactionRecord[] = [a];
    for (let j = i + 1; j < transactions.length; j++) {
      const b = transactions[j];
      if (visited.has(b.id) || !AUTO_SOURCES.has(b.source)) continue;
      if (isLikelyDuplicatePair(a, b)) {
        cluster.push(b);
      }
    }

    if (cluster.length > 1) {
      // Keep the highest-priority / richest transaction
      cluster.sort((x, y) => {
        const pDiff = sourcePriority(y.source) - sourcePriority(x.source);
        if (pDiff !== 0) return pDiff;
        return (y.note || '').length - (x.note || '').length;
      });
      for (const item of cluster) visited.add(item.id);
      groups.push({
        key: `${cluster[0].date}_${cluster[0].type}_${cluster[0].amount}_${cluster[0].id}`,
        keep: cluster[0],
        duplicates: cluster.slice(1),
      });
    }
  }

  return groups;
}
