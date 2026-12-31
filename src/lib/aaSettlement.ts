export interface AAExpenseItem {
  id: string;
  title: string;
  amount: number;
  paidBy: string;
  participants: string[];
  date: string;
  note: string;
}

export interface AAGroup {
  id: string;
  name: string;
  members: string[];
  expenses: AAExpenseItem[];
  settledKeys: string[]; // `${from}->${to}`
  createdAt: string;
}

export interface MemberBalance {
  member: string;
  paid: number;
  owed: number;
  net: number; // positive = should receive, negative = should pay
}

export interface SettlementTransfer {
  key: string;
  from: string;
  to: string;
  amount: number;
  settled: boolean;
}

const AA_STORAGE_KEY = 'jialiushui_aa_groups_v1';

export function makeAAId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function loadAAGroups(): AAGroup[] {
  try {
    const raw = localStorage.getItem(AA_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAAGroups(groups: AAGroup[]): void {
  try {
    localStorage.setItem(AA_STORAGE_KEY, JSON.stringify(groups));
  } catch (err) {
    console.error('Failed to save AA groups:', err);
  }
}

export function calculateAASettlement(group: AAGroup): {
  total: number;
  balances: MemberBalance[];
  transfers: SettlementTransfer[];
} {
  const paidMap = new Map<string, number>();
  const owedMap = new Map<string, number>();

  for (const m of group.members) {
    paidMap.set(m, 0);
    owedMap.set(m, 0);
  }

  let total = 0;
  for (const exp of group.expenses) {
    const amt = Math.max(0, Number(exp.amount) || 0);
    if (amt <= 0) continue;
    total += amt;

    if (!paidMap.has(exp.paidBy)) {
      paidMap.set(exp.paidBy, 0);
      owedMap.set(exp.paidBy, 0);
    }
    paidMap.set(exp.paidBy, (paidMap.get(exp.paidBy) || 0) + amt);

    const validParts = exp.participants.filter((p) => p.trim().length > 0);
    const splitMembers = validParts.length > 0 ? validParts : group.members;
    if (splitMembers.length === 0) continue;

    // Distribute exact cents so rounding never loses 0.01
    const totalCents = Math.round(amt * 100);
    const baseCents = Math.floor(totalCents / splitMembers.length);
    let remainder = totalCents - baseCents * splitMembers.length;

    for (const p of splitMembers) {
      if (!owedMap.has(p)) {
        owedMap.set(p, 0);
        if (!paidMap.has(p)) paidMap.set(p, 0);
      }
      const shareCents = baseCents + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder--;
      owedMap.set(p, (owedMap.get(p) || 0) + shareCents / 100);
    }
  }

  const allMembers = Array.from(new Set([...group.members, ...paidMap.keys(), ...owedMap.keys()]));
  const balances: MemberBalance[] = allMembers.map((member) => {
    const paid = Math.round((paidMap.get(member) || 0) * 100) / 100;
    const owed = Math.round((owedMap.get(member) || 0) * 100) / 100;
    const net = Math.round((paid - owed) * 100) / 100;
    return { member, paid, owed, net };
  });

  // Greedy minimum-transfer debt simplification
  const debtors = balances
    .filter((b) => b.net < -0.005)
    .map((b) => ({ member: b.member, amt: Math.round(-b.net * 100) }))
    .sort((a, b) => b.amt - a.amt);

  const creditors = balances
    .filter((b) => b.net > 0.005)
    .map((b) => ({ member: b.member, amt: Math.round(b.net * 100) }))
    .sort((a, b) => b.amt - a.amt);

  const settledSet = new Set(group.settledKeys || []);
  const transfers: SettlementTransfer[] = [];

  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const moveCents = Math.min(d.amt, c.amt);
    if (moveCents > 0) {
      const key = `${d.member}->${c.member}`;
      transfers.push({
        key,
        from: d.member,
        to: c.member,
        amount: moveCents / 100,
        settled: settledSet.has(key),
      });
    }
    d.amt -= moveCents;
    c.amt -= moveCents;
    if (d.amt <= 0) i++;
    if (c.amt <= 0) j++;
  }

  return {
    total: Math.round(total * 100) / 100,
    balances,
    transfers,
  };
}

export function buildSettlementShareText(group: AAGroup): string {
  const { total, balances, transfers } = calculateAASettlement(group);
  const lines: string[] = [
    `【${group.name}】AA清账单`,
    `总花费：¥${total.toFixed(2)}（${group.members.length}人，共${group.expenses.length}笔）`,
    '',
    '每人明细：',
  ];
  for (const b of balances) {
    const netText =
      b.net > 0.005
        ? `应收 ¥${b.net.toFixed(2)}`
        : b.net < -0.005
          ? `应付 ¥${Math.abs(b.net).toFixed(2)}`
          : '已持平';
    lines.push(`- ${b.member}：垫付 ¥${b.paid.toFixed(2)}，应摊 ¥${b.owed.toFixed(2)}（${netText}）`);
  }
  lines.push('');
  lines.push('清账转账建议：');
  if (transfers.length === 0) {
    lines.push('大家账目已完全持平，无需转账。');
  } else {
    for (const t of transfers) {
      lines.push(
        `- ${t.from} → ${t.to}：¥${t.amount.toFixed(2)}${t.settled ? '（已清账）' : ''}`
      );
    }
  }
  return lines.join('\n');
}

export function buildSampleAAGroup(today: string): AAGroup {
  return {
    id: makeAAId('aa'),
    name: '周末三人出游（示例）',
    members: ['我', '张三', '李四'],
    settledKeys: [],
    createdAt: today,
    expenses: [
      {
        id: makeAAId('exp'),
        title: '民宿住宿两晚',
        amount: 900,
        paidBy: '我',
        participants: ['我', '张三', '李四'],
        date: today,
        note: '海边标间+家庭房',
      },
      {
        id: makeAAId('exp'),
        title: '海鲜聚餐',
        amount: 480,
        paidBy: '张三',
        participants: ['我', '张三', '李四'],
        date: today,
        note: '',
      },
      {
        id: makeAAId('exp'),
        title: '加油与高速费',
        amount: 300,
        paidBy: '李四',
        participants: ['我', '张三', '李四'],
        date: today,
        note: '往返过路费',
      },
    ],
  };
}
