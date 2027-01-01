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
      T extends { title: string; category: string; date: string; note?: string; source?: string }
    >(
      item: T
    ): T => {
      const cleanNote = stripBalanceText(item.note || '');
      const fixedDate = repairCrossYearDate(item.date, item.source, refToday);
      const isScreenshot =
        item.source === 'receipt' ||
        /截图识别/.test(cleanNote) ||
        (item.source === 'bank' && isOcrNoiseText(item.title));

      if (isScreenshot) {
        const useful =
          item.title && item.title !== item.category
            ? extractUsefulDetailText([item.title])
            : '';
        const mergedNote =
          useful && useful !== item.category && !cleanNote.includes(useful)
            ? [cleanNote, useful].filter(Boolean).join(' · ')
            : cleanNote;
        return {
          ...item,
          date: fixedDate,
          title: item.category || sanitizeEntryTitle(item.title, item.category),
          note: mergedNote,
        };
      }

      return {
        ...item,
        date: fixedDate,
        title: sanitizeEntryTitle(item.title, item.category),
        note: cleanNote,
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
