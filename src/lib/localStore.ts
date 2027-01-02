import {
  HouseholdSettings,
  PendingItemRecord,
  PeriodSummaryRecord,
  RecurringBillRecord,
  TransactionRecord,
} from '../types';
import { FAMILY_TYPE_OPTIONS } from '../constants';
import { todayIso } from './format';
import {
  extractUsefulDetailText,
  isOcrNoiseText,
  sanitizeEntryTitle,
  stripBalanceText,
} from './localParser';

const STORAGE_KEY = 'jialiushui_local_v1';
const MODE_KEY = 'jialiushui_app_mode';

const AUTO_REPAIR_SOURCES = new Set(['sms', 'bank', 'wechat', 'alipay', 'receipt', 'csv']);

function diffDaysFromIso(isoA: string, isoB: string): number {
  const [ya, ma, da] = isoA.split('-').map(Number);
  const [yb, mb, db] = isoB.split('-').map(Number);
  return Math.round((Date.UTC(ya, ma - 1, da) - Date.UTC(yb, mb - 1, db)) / 86400000);
}

/**
 * Idempotently fixes automated records whose MM月DD日 date was mistakenly assigned
 * to the new calendar year (e.g. "2027-12-30" / "2027-12-31" scanned on "2027-01-01"
 * -> repaired back to "2026-12-30" / "2026-12-31").
 */
export function repairCrossYearDate(
  dateStr: string,
  source?: string,
  referenceToday: string = todayIso()
): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '')) return dateStr;
  if (!source || !AUTO_REPAIR_SOURCES.has(source)) return dateStr;
  if (diffDaysFromIso(dateStr, referenceToday) <= 7) return dateStr;

  const [y, m, d] = dateStr.split('-').map(Number);
  const prevYear = y - 1;
  if (prevYear < 2015) return dateStr;
  const maxDay = new Date(prevYear, m, 0).getDate();
  const safeDay = Math.min(d, maxDay);
  const shifted = `${prevYear}-${String(m).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;

  // Only roll back if the shifted date is actually in the past (or within 7 days of referenceToday)
  if (diffDaysFromIso(shifted, referenceToday) <= 7) {
    return shifted;
  }
  return dateStr;
}

export interface LocalDatabase {
  settings: HouseholdSettings;
  transactions: TransactionRecord[];
  pendingItems: PendingItemRecord[];
  recurring: RecurringBillRecord[];
  summaries: PeriodSummaryRecord[];
}

export function createDefaultLocalSettings(): HouseholdSettings {
  const preset = FAMILY_TYPE_OPTIONS[0];
  return {
    ownerId: 'local_device',
    familyType: preset.value,
    householdName: '我的小家',
    monthlyBudget: 8000,
    largeText: false,
    hideAmounts: false,
    members: preset.defaultMembers,
    ledgers: preset.defaultLedgers,
    demoSeeded: false,
  };
}

const BANK_CATEGORY_PREFIX_RE =
  /^(?:工商银行|建设银行|农业银行|中国银行|招商银行|交通银行|邮储银行|邮政储蓄|兴业银行|浦发银行|民生银行|光大银行|中信银行|平安银行|华夏银行|广发银行|北京银行|上海银行|宁波银行|江苏银行|南京银行|微众银行|网商银行|农商行|工行|建行|农行|中行|招行|交行|邮储)(.+)$/;

/**
 * Keeps 事项说明 (title) strictly equal to the category while migrating any useful
 * legacy title text (e.g. "菜市场买排骨" or "永辉超市") into 备注 (note) without duplication.
 */
export function mergeLegacyTitleIntoNote(
  rawTitle: string | undefined,
  category: string,
  existingNote: string | undefined
): string {
  const cleanNote = stripBalanceText(existingNote || '').trim();
  const safeCategory = (category || '').trim();
  const trimmedTitle = stripBalanceText(rawTitle || '').trim();
  if (!trimmedTitle || trimmedTitle === safeCategory || isOcrNoiseText(trimmedTitle)) {
    return cleanNote;
  }

  // Handle legacy "${bank}${category}" titles (e.g. "中国银行其他收入")
  const bankMatch = trimmedTitle.match(BANK_CATEGORY_PREFIX_RE);
  if (bankMatch && bankMatch[1].trim() === safeCategory) {
    const bankOnly = trimmedTitle.slice(0, trimmedTitle.length - safeCategory.length).trim();
    if (!bankOnly || cleanNote.includes(bankOnly)) return cleanNote;
    return [bankOnly, cleanNote].filter(Boolean).join(' · ').slice(0, 300);
  }

  const useful = extractUsefulDetailText([trimmedTitle]);
  if (!useful || useful === safeCategory || cleanNote.includes(useful)) {
    return cleanNote;
  }
  return [useful, cleanNote].filter(Boolean).join(' · ').slice(0, 300);
}

export function loadLocalDb(): LocalDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        settings: createDefaultLocalSettings(),
        transactions: [],
        pendingItems: [],
        recurring: [],
        summaries: [],
      };
    }
    const parsed = JSON.parse(raw) as Partial<LocalDatabase>;
    const rawTx = Array.isArray(parsed.transactions) ? parsed.transactions : [];
    const rawPend = Array.isArray(parsed.pendingItems) ? parsed.pendingItems : [];
    const refToday = todayIso();
    const normalizeRecord = <
      T extends { title: string; category: string; date: string; note?: string; source?: string; type?: string }
    >(
      item: T
    ): T => {
      const safeCategory =
        (item.category || '').trim() ||
        (item.type === 'transfer'
          ? '内部转账'
          : item.type === 'income'
          ? '其他收入'
          : '其他支出');
      const fixedDate = repairCrossYearDate(item.date, item.source, refToday);
      const mergedNote = mergeLegacyTitleIntoNote(item.title, safeCategory, item.note);

      return {
        ...item,
        date: fixedDate,
        category: safeCategory,
        title: safeCategory,
        note: mergedNote,
      };
    };

    return {
      settings: parsed.settings
        ? { ...createDefaultLocalSettings(), ...parsed.settings }
        : createDefaultLocalSettings(),
      transactions: rawTx.map((t) => normalizeRecord(t)),
      pendingItems: rawPend.map((p) => {
        const normalized = normalizeRecord(p);
        return {
          ...normalized,
          rawText: stripBalanceText(p.rawText || ''),
        };
      }),
      recurring: Array.isArray(parsed.recurring) ? parsed.recurring : [],
      summaries: Array.isArray(parsed.summaries) ? parsed.summaries : [],
    };
  } catch {
    return {
      settings: createDefaultLocalSettings(),
      transactions: [],
      pendingItems: [],
      recurring: [],
      summaries: [],
    };
  }
}

export function saveLocalDb(db: LocalDatabase): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch (err) {
    console.error('Failed to persist local ledger data:', err);
  }
}

export function getSavedAppMode(): 'local' | 'cloud' | null {
  try {
    const v = localStorage.getItem(MODE_KEY);
    if (v === 'local' || v === 'cloud') return v;
    return null;
  } catch {
    return null;
  }
}

export function setSavedAppMode(mode: 'local' | 'cloud' | null): void {
  try {
    if (mode === null) localStorage.removeItem(MODE_KEY);
    else localStorage.setItem(MODE_KEY, mode);
  } catch {
    // ignore storage quota failures
  }
}

export function hasExistingLocalDb(): boolean {
  try {
    return Boolean(localStorage.getItem(STORAGE_KEY));
  } catch {
    return false;
  }
}

export function makeLocalId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}
