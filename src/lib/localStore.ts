import {
  HouseholdSettings,
  PendingItemRecord,
  PeriodSummaryRecord,
  RecurringBillRecord,
  TransactionRecord,
} from '../types';
import { FAMILY_TYPE_OPTIONS } from '../constants';
import { sanitizeEntryTitle, stripBalanceText } from './localParser';

const STORAGE_KEY = 'jialiushui_local_v1';
const MODE_KEY = 'jialiushui_app_mode';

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
    return {
      settings: parsed.settings ? { ...createDefaultLocalSettings(), ...parsed.settings } : createDefaultLocalSettings(),
      transactions: rawTx.map((t) => ({
        ...t,
        title: sanitizeEntryTitle(t.title, t.category),
        note: stripBalanceText(t.note || ''),
      })),
      pendingItems: rawPend.map((p) => ({
        ...p,
        title: sanitizeEntryTitle(p.title, p.category),
        note: stripBalanceText(p.note || ''),
        rawText: stripBalanceText(p.rawText || ''),
      })),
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
