import { EntryType, LedgerScope } from '../types';

export interface CounterpartyRule {
  id: string;
  keyword: string; // e.g. "中国人民武装警察部队研究院"
  type: EntryType;
  category: string;
  member?: string;
  scope?: LedgerScope;
  hits: number;
  updatedAt: string;
}

const RULES_KEY = 'jialiushui_cp_rules_v1';

export function extractCounterpartyFromNote(note?: string): string {
  if (!note) return '';
  const m = note.match(/(?:对方单位|对方|来源|去向)\s*[:：]\s*([^·|;，,\n]{2,40})/);
  return m?.[1]?.trim() || '';
}

export function loadCounterpartyRules(): CounterpartyRule[] {
  try {
    const raw = localStorage.getItem(RULES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter(
          (r) => r && typeof r.keyword === 'string' && r.keyword.trim().length >= 2 && typeof r.category === 'string'
        )
      : [];
  } catch {
    return [];
  }
}

export function saveCounterpartyRules(rules: CounterpartyRule[]): void {
  try {
    localStorage.setItem(RULES_KEY, JSON.stringify(rules.slice(0, 120)));
  } catch {
    // ignore storage errors
  }
}

export function learnCounterpartyRule(params: {
  keyword: string;
  type: EntryType;
  category: string;
  member?: string;
  scope?: LedgerScope;
}): CounterpartyRule[] {
  const kw = params.keyword.trim().slice(0, 40);
  const cat = params.category.trim().slice(0, 30);
  // Avoid memorizing generic fallback categories as automatic overrides
  if (!kw || kw.length < 2 || !cat) return loadCounterpartyRules();

  const rules = loadCounterpartyRules();
  const norm = kw.toLowerCase();
  const existingIdx = rules.findIndex((r) => r.keyword.toLowerCase() === norm && r.type === params.type);
  const now = new Date().toISOString();

  let next: CounterpartyRule[];
  if (existingIdx >= 0) {
    const prev = rules[existingIdx];
    const updated: CounterpartyRule = {
      ...prev,
      keyword: kw,
      category: cat,
      ...(params.member ? { member: params.member } : {}),
      ...(params.scope ? { scope: params.scope } : {}),
      hits: (prev.hits || 0) + 1,
      updatedAt: now,
    };
    next = [updated, ...rules.filter((_, i) => i !== existingIdx)];
  } else {
    const created: CounterpartyRule = {
      id: `cp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      keyword: kw,
      type: params.type,
      category: cat,
      ...(params.member ? { member: params.member } : {}),
      ...(params.scope ? { scope: params.scope } : {}),
      hits: 1,
      updatedAt: now,
    };
    next = [created, ...rules];
  }
  saveCounterpartyRules(next);
  return next;
}

export function learnCounterpartyFromRecord(record: {
  type: EntryType;
  category: string;
  note?: string;
  member?: string;
  scope?: LedgerScope;
}): void {
  const cp = extractCounterpartyFromNote(record.note);
  if (!cp) return;
  if (record.category === '其他收入' || record.category === '其他支出') return;
  learnCounterpartyRule({
    keyword: cp,
    type: record.type,
    category: record.category,
    member: record.member,
    scope: record.scope,
  });
}

export function matchCounterpartyRule(
  text: string,
  type: EntryType,
  rules: CounterpartyRule[] = loadCounterpartyRules()
): CounterpartyRule | null {
  if (!text || rules.length === 0) return null;
  const lower = text.toLowerCase();
  // Prefer longer exact matches
  const candidates = rules
    .filter((r) => r.type === type && lower.includes(r.keyword.toLowerCase()))
    .sort((a, b) => b.keyword.length - a.keyword.length || (b.hits || 0) - (a.hits || 0));
  return candidates[0] || null;
}

export function applyCounterpartyMemoryToDraft<
  T extends {
    type: EntryType;
    category: string;
    title: string;
    note: string;
    rawText?: string;
    confidence: number;
    member: string;
    scope: LedgerScope;
  }
>(draft: T, rules: CounterpartyRule[] = loadCounterpartyRules()): T & { _memoryMatched?: string } {
  const cp = extractCounterpartyFromNote(draft.note);
  const haystack = cp ? `${cp} ${draft.note}` : `${draft.note} ${draft.rawText || ''}`;
  const matched = matchCounterpartyRule(haystack, draft.type, rules);
  if (!matched) return draft;
  const noteHasHint = draft.note.includes('记忆归类');
  return {
    ...draft,
    category: matched.category,
    title: matched.category,
    member: matched.member || draft.member,
    scope: matched.scope || draft.scope,
    confidence: Math.max(draft.confidence, 0.96),
    note: noteHasHint ? draft.note : `${draft.note} · 记忆归类`.slice(0, 300),
    _memoryMatched: matched.keyword,
  };
}
