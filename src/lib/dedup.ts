import { EntrySource, EntryType, PendingItemRecord, TransactionRecord } from '../types';

export interface DedupCandidate {
  type: EntryType;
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
  /^(其他支出|其他收入|内部转账|咨询讲课收入|经营副业|投资理财|补贴报销|人情礼金|租金收入|旅游出行|坐车交通|餐饮外卖|买菜做饭|人情往来|日用百货|服饰美妆|医疗健康|孩子教育|母婴育儿|水电网气|装修家居|住房房贷|买房大额|待核实账单|银行动账|银行通知|短信通知|微信支付|支付宝|工资薪金|消费|支出|收入|转账|入账|付款|收款|(?:工商银行|建设银行|农业银行|中国银行|招商银行|交通银行|邮储银行|邮政储蓄|兴业银行|浦发银行|民生银行|光大银行|中信银行|平安银行|华夏银行|广发银行|工行|建行|农行|中行|招行|交行|邮储)(?:其他支出|其他收入|工资薪金|转账|收入|支出|消费|动账)?)$/;

function norm(s: string | undefined): string {
  return (s || '').replace(/\s+/g, '').toLowerCase();
}

function extractCardTail(text: string): string {
  const m = text.match(/(?:尾号|账户|卡号)\s*[*＊•·]?\s*(\d{4})|\((\d{4})\)/);
  return m?.[1] || m?.[2] || '';
}

function extractOrderId(text: string): string {
  const longMatch = text.match(
    /(?:服务单号|商户单号|交易单号|订单号|订单编号)\s*[:：|]?\s*([0-9A-Za-z]{8,42})/
  );
  if (longMatch?.[1]) return longMatch[1].toLowerCase();
  const tailMatch = text.match(/单号\s*([0-9A-Za-z]{4,42})/);
  if (tailMatch?.[1]) return tailMatch[1].toLowerCase();
  return '';
}

function extractTxTime(text: string): string {
  const labeled = text.match(
    /(?:支付时间|交易时间|付款时间|开始时间|结束时间|下单时间)[^\n]{0,24}?([01]?\d|2[0-3]):([0-5]\d)/
  );
  if (labeled) return `${labeled[1].padStart(2, '0')}:${labeled[2]}`;
  const noteTime = text.match(/·\s*([01]?\d|2[0-3]):([0-5]\d)(?:\s|$|·)/);
  if (noteTime) return `${noteTime[1].padStart(2, '0')}:${noteTime[2]}`;
  return '';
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
    type: EntryType;
    amount: number;
    date: string;
    source: string;
    title: string;
    note?: string;
    rawText?: string;
    _dedupKey?: string;
  },
  b: {
    type: EntryType;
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

  // Do NOT merge if both records carry DIFFERENT order numbers (e.g. two separate ride-hailing tickets)
  const ordA = extractOrderId(`${a.rawText || ''} ${a.note || ''}`);
  const ordB = extractOrderId(`${b.rawText || ''} ${b.note || ''}`);
  if (ordA && ordB) {
    // Compare full IDs when both long, or trailing 4 chars when one is compact note form
    const sameOrder =
      ordA === ordB ||
      (ordA.length >= 4 && ordB.length >= 4 && ordA.slice(-4) === ordB.slice(-4));
    if (!sameOrder) return false;
    return true;
  }

  // Do NOT merge if both records carry DIFFERENT transaction / trip timestamps (HH:MM)
  const timeA = extractTxTime(`${a.rawText || ''} ${a.note || ''}`);
  const timeB = extractTxTime(`${b.rawText || ''} ${b.note || ''}`);
  if (timeA && timeB && timeA !== timeB) {
    return false;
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

  // Two distinct receipt/ticket screenshots on the same day should NOT merge unless order/time/rawText match
  if (a.source === 'receipt' && b.source === 'receipt') {
    if (timeA && timeB && timeA === timeB) return true;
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

export interface DedupUpgrade {
  targetType: 'pending' | 'transaction';
  id: string;
  patch: {
    source?: Exclude<EntrySource, 'recurring'>;
    note: string;
    rawText?: string;
    confidence?: number;
  };
}

export function extractCounterpartyLabel(note: string | undefined): string {
  if (!note) return '';
  const m = note.match(/(?:对方单位|对方|来源|去向)\s*[:：]\s*([^·|;，,\n]{2,42})/);
  return m?.[1]?.trim() || '';
}

export function mergeCounterpartyIntoNote(
  existingNote: string | undefined,
  incomingNote: string | undefined,
  txType: EntryType = 'expense'
): string {
  const cur = (existingNote || '').trim();
  const cp = extractCounterpartyLabel(incomingNote);
  const incomingParts = (incomingNote || '')
    .split(/\s*·\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  const parts = cur
    .split(/\s*·\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  // Replace generic "短信通知" prefix with richer incoming bank prefix if available
  const bankPrefix = incomingParts.find((p) => /银行|动账/.test(p) && !/(?:对方|来源|去向)/.test(p));
  if (bankPrefix) {
    const smsIdx = parts.findIndex((p) => p === '短信通知');
    const hasSpecificBank = parts.some((p) =>
      /(?:工商|建设|农业|中国|招商|交通|邮储|邮政|兴业|浦发|民生|光大|中信|平安|华夏|广发|北京|上海|宁波|江苏|南京|微众|网商|农商|工行|建行|农行|中行|招行|交行|邮储|银行|动账)/.test(
        p
      )
    );
    if (smsIdx >= 0) parts[smsIdx] = bankPrefix;
    else if (!hasSpecificBank) {
      parts.unshift(bankPrefix);
    }
  }

  if (!cp) return parts.join(' · ').slice(0, 300) || (incomingNote || '').trim();
  if (cur.includes(cp)) return parts.join(' · ').slice(0, 300);

  const flowLabel = txType === 'income' ? '来源' : '去向';
  const flowSuffix = `${flowLabel}：${cp}`;
  const verifyIdx = parts.findIndex((p) => p.includes('自动识别'));
  if (verifyIdx >= 0) {
    parts[verifyIdx] = `自动识别，${flowSuffix}`;
  } else {
    parts.push(`自动识别，${flowSuffix}`);
  }
  return parts.join(' · ').slice(0, 300);
}

export function deduplicateDrafts<T extends DedupCandidate>(
  incoming: T[],
  existingPending: PendingItemRecord[],
  existingTransactions: TransactionRecord[]
): { unique: T[]; skipped: number; upgrades: DedupUpgrade[] } {
  // Always process richer channels (WeChat/Alipay/Bank App push) BEFORE SMS
  const ordered = [...incoming].sort((a, b) => {
    const pDiff = sourcePriority(b.source) - sourcePriority(a.source);
    if (pDiff !== 0) return pDiff;
    const cpDiff = Number(Boolean(extractCounterpartyLabel(b.note))) - Number(Boolean(extractCounterpartyLabel(a.note)));
    if (cpDiff !== 0) return cpDiff;
    return (b.rawText || '').length - (a.rawText || '').length;
  });

  const unique: T[] = [];
  const upgrades: DedupUpgrade[] = [];
  const upgradedKeys = new Set<string>();
  let skipped = 0;

  for (const cand of ordered) {
    // First check against already-selected items in THIS batch (keep the richer record!)
    const batchIdx = unique.findIndex((u) => isLikelyDuplicatePair(u, cand));
    if (batchIdx >= 0) {
      skipped++;
      const prev = unique[batchIdx];
      const candCp = extractCounterpartyLabel(cand.note);
      const prevCp = extractCounterpartyLabel(prev.note);
      const candRicher =
        sourcePriority(cand.source) > sourcePriority(prev.source) ||
        (Boolean(candCp) && !prevCp) ||
        (sourcePriority(cand.source) === sourcePriority(prev.source) &&
          (cand.rawText || '').length > (prev.rawText || '').length);
      if (candRicher) {
        unique[batchIdx] = cand;
      }
      continue;
    }

    // Next check against pendingItems queue — upgrade SMS entry when a richer bank alert arrives
    const pendingMatch = existingPending.find((p) => isLikelyDuplicatePair(p, cand));
    if (pendingMatch) {
      skipped++;
      const key = `pending:${pendingMatch.id}`;
      const candCp = extractCounterpartyLabel(cand.note);
      const prevCp = extractCounterpartyLabel(pendingMatch.note);
      const shouldUpgrade =
        !upgradedKeys.has(key) &&
        ((sourcePriority(cand.source) > sourcePriority(pendingMatch.source) && pendingMatch.source === 'sms') ||
          (Boolean(candCp) && !prevCp));
      if (shouldUpgrade) {
        upgradedKeys.add(key);
        const nextNote = mergeCounterpartyIntoNote(pendingMatch.note, cand.note, cand.type);
        upgrades.push({
          targetType: 'pending',
          id: pendingMatch.id,
          patch: {
            source:
              sourcePriority(cand.source) > sourcePriority(pendingMatch.source)
                ? cand.source
                : pendingMatch.source,
            note: nextNote,
            rawText: (cand.rawText || pendingMatch.rawText || '').slice(0, 600),
            confidence: Math.max(pendingMatch.confidence || 0, sourcePriority(cand.source) >= 2 ? 0.92 : 0.85),
          },
        });
      }
      continue;
    }

    // Finally check against already-recorded transactions — enrich SMS tx with counterparty unit
    const txMatch = existingTransactions.find((t) => isLikelyDuplicatePair(t, cand));
    if (txMatch) {
      skipped++;
      const key = `transaction:${txMatch.id}`;
      const candCp = extractCounterpartyLabel(cand.note);
      const prevCp = extractCounterpartyLabel(txMatch.note);
      const shouldUpgrade =
        !upgradedKeys.has(key) &&
        ((txMatch.source === 'sms' && sourcePriority(cand.source) > sourcePriority(txMatch.source)) ||
          (Boolean(candCp) && !prevCp));
      if (shouldUpgrade) {
        upgradedKeys.add(key);
        const nextNote = mergeCounterpartyIntoNote(txMatch.note, cand.note, cand.type);
        const upgradeSource =
          txMatch.source === 'sms' && sourcePriority(cand.source) > sourcePriority(txMatch.source)
            ? cand.source
            : undefined;
        if (nextNote !== (txMatch.note || '').trim() || upgradeSource) {
          upgrades.push({
            targetType: 'transaction',
            id: txMatch.id,
            patch: {
              ...(upgradeSource ? { source: upgradeSource } : {}),
              note: nextNote,
            },
          });
        }
      }
      continue;
    }

    unique.push(cand);
  }

  return { unique, skipped, upgrades };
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
