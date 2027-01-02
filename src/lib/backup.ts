import {
  HouseholdSettings,
  PendingItemRecord,
  PeriodSummaryRecord,
  RecurringBillRecord,
  TransactionRecord,
} from '../types';
import { APP_VERSION } from '../version';
import { AAGroup, loadAAGroups, saveAAGroups } from './aaSettlement';
import { AccountRecord, loadAccounts, saveAccounts } from './accounts';
import { AutoCapturePrefs, loadAutoCapturePrefs, saveAutoCapturePrefs } from './autoCaptureBridge';
import { CounterpartyRule, loadCounterpartyRules, saveCounterpartyRules } from './counterpartyMemory';
import { loadSavingsGoals, saveSavingsGoals, SavingsGoal } from './savingsGoals';

const LAST_BACKUP_KEY = 'jialiushui_last_backup_at';
const REMIND_DISMISS_KEY = 'jialiushui_backup_remind_dismiss_until';

export interface FullBackupPayload {
  magic: 'jialiushui-backup';
  schemaVersion: 1;
  appVersion: string;
  exportedAt: string;
  settings: HouseholdSettings;
  transactions: TransactionRecord[];
  pendingItems: PendingItemRecord[];
  recurring: RecurringBillRecord[];
  summaries: PeriodSummaryRecord[];
  aaGroups: AAGroup[];
  accounts: AccountRecord[];
  counterpartyRules: CounterpartyRule[];
  savingsGoals?: SavingsGoal[];
  autoCapturePrefs?: AutoCapturePrefs;
}

interface EncryptedBackupEnvelope {
  magic: 'jialiushui-backup-enc';
  schemaVersion: 1;
  salt: string;
  iv: string;
  data: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveAesKey(passphrase: string, salt: BufferSource): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function buildFullBackupPayload(data: {
  settings: HouseholdSettings;
  transactions: TransactionRecord[];
  pendingItems: PendingItemRecord[];
  recurring: RecurringBillRecord[];
  summaries: PeriodSummaryRecord[];
}): FullBackupPayload {
  return {
    magic: 'jialiushui-backup',
    schemaVersion: 1,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    settings: data.settings,
    transactions: data.transactions,
    pendingItems: data.pendingItems,
    recurring: data.recurring,
    summaries: data.summaries,
    aaGroups: loadAAGroups(),
    accounts: loadAccounts(),
    counterpartyRules: loadCounterpartyRules(),
    savingsGoals: loadSavingsGoals(),
    autoCapturePrefs: loadAutoCapturePrefs(),
  };
}

export async function serializeBackupFile(
  payload: FullBackupPayload,
  passphrase?: string
): Promise<{ content: string; fileName: string; encrypted: boolean }> {
  const datePart = payload.exportedAt.slice(0, 10);
  const pwd = (passphrase || '').trim();
  if (!pwd) {
    return {
      content: JSON.stringify(payload, null, 2),
      fileName: `jialiushui-backup-${datePart}.json`,
      encrypted: false,
    };
  }
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('当前环境不支持加密导出，请留空密码直接导出普通备份文件。');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(pwd, salt);
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  const envelope: EncryptedBackupEnvelope = {
    magic: 'jialiushui-backup-enc',
    schemaVersion: 1,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(cipherBuf)),
  };
  return {
    content: JSON.stringify(envelope, null, 2),
    fileName: `jialiushui-backup-${datePart}.jlsbak.json`,
    encrypted: true,
  };
}

export async function downloadOrShareBackup(content: string, fileName: string): Promise<'shared' | 'downloaded'> {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  try {
    const file = new File([blob], fileName, { type: 'application/json' });
    if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
      await navigator.share({
        title: '家流水完整备份',
        text: '请保存到文件管理或发送到微信“文件传输助手”留存。',
        files: [file],
      });
      markBackupCompleted();
      return 'shared';
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/abort|cancel/i.test(msg)) throw err;
    // fall through to download
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  markBackupCompleted();
  return 'downloaded';
}

export function isEncryptedBackupText(rawText: string): boolean {
  try {
    const obj = JSON.parse(rawText);
    return obj && obj.magic === 'jialiushui-backup-enc';
  } catch {
    return false;
  }
}

export async function parseBackupFileText(
  rawText: string,
  passphrase?: string
): Promise<FullBackupPayload> {
  let obj: unknown;
  try {
    obj = JSON.parse(rawText);
  } catch {
    throw new Error('备份文件格式不正确，请确认选择的是「家流水」导出的 .json 备份文件。');
  }
  if (!obj || typeof obj !== 'object') {
    throw new Error('备份文件内容为空。');
  }
  const rec = obj as Record<string, unknown>;
  if (rec.magic === 'jialiushui-backup-enc') {
    const pwd = (passphrase || '').trim();
    if (!pwd) throw new Error('NEED_PASSPHRASE');
    if (typeof crypto === 'undefined' || !crypto.subtle) {
      throw new Error('当前环境不支持解密备份文件。');
    }
    try {
      const salt = base64ToBytes(String(rec.salt || ''));
      const iv = base64ToBytes(String(rec.iv || ''));
      const cipher = base64ToBytes(String(rec.data || ''));
      const key = await deriveAesKey(pwd, salt as BufferSource);
      const plainBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv as BufferSource },
        key,
        cipher as BufferSource
      );
      obj = JSON.parse(new TextDecoder().decode(plainBuf));
    } catch {
      throw new Error('备份密码不正确，或文件已损坏。');
    }
  }

  const payload = obj as Partial<FullBackupPayload>;
  if (payload.magic !== 'jialiushui-backup' || !Array.isArray(payload.transactions)) {
    throw new Error('这不是有效的「家流水」完整备份文件。');
  }
  return {
    magic: 'jialiushui-backup',
    schemaVersion: 1,
    appVersion: String(payload.appVersion || ''),
    exportedAt: String(payload.exportedAt || ''),
    settings: payload.settings as HouseholdSettings,
    transactions: payload.transactions,
    pendingItems: Array.isArray(payload.pendingItems) ? payload.pendingItems : [],
    recurring: Array.isArray(payload.recurring) ? payload.recurring : [],
    summaries: Array.isArray(payload.summaries) ? payload.summaries : [],
    aaGroups: Array.isArray(payload.aaGroups) ? payload.aaGroups : [],
    accounts: Array.isArray(payload.accounts) ? payload.accounts : [],
    counterpartyRules: Array.isArray(payload.counterpartyRules) ? payload.counterpartyRules : [],
    savingsGoals: Array.isArray(payload.savingsGoals) ? payload.savingsGoals : [],
    autoCapturePrefs: payload.autoCapturePrefs,
  };
}

export function restoreAuxBackupStores(payload: FullBackupPayload, mode: 'replace' | 'merge'): void {
  if (mode === 'replace') {
    saveAAGroups(payload.aaGroups || []);
    saveAccounts(payload.accounts || []);
    saveCounterpartyRules(payload.counterpartyRules || []);
    saveSavingsGoals(payload.savingsGoals || []);
    if (payload.autoCapturePrefs) saveAutoCapturePrefs(payload.autoCapturePrefs);
    return;
  }

  const mergeById = <T extends { id: string }>(cur: T[], inc: T[]): T[] => {
    const map = new Map<string, T>();
    for (const item of cur) map.set(item.id, item);
    for (const item of inc) if (!map.has(item.id)) map.set(item.id, item);
    return Array.from(map.values());
  };

  saveAAGroups(mergeById(loadAAGroups(), payload.aaGroups || []));
  saveAccounts(mergeById(loadAccounts(), payload.accounts || []));
  saveCounterpartyRules(mergeById(loadCounterpartyRules(), payload.counterpartyRules || []));
  saveSavingsGoals(mergeById(loadSavingsGoals(), payload.savingsGoals || []));
}

export function getLastBackupAt(): string {
  try {
    return localStorage.getItem(LAST_BACKUP_KEY) || '';
  } catch {
    return '';
  }
}

export function markBackupCompleted(): void {
  try {
    localStorage.setItem(LAST_BACKUP_KEY, new Date().toISOString());
    localStorage.removeItem(REMIND_DISMISS_KEY);
  } catch {
    // ignore
  }
}

export function dismissBackupReminder(days = 7): void {
  try {
    const until = Date.now() + days * 24 * 60 * 60 * 1000;
    localStorage.setItem(REMIND_DISMISS_KEY, String(until));
  } catch {
    // ignore
  }
}

export function shouldRemindBackup(transactionCount: number): {
  shouldRemind: boolean;
  daysSince: number | null;
} {
  if (transactionCount < 5) return { shouldRemind: false, daysSince: null };
  try {
    const dismissUntil = Number(localStorage.getItem(REMIND_DISMISS_KEY) || 0);
    if (dismissUntil > Date.now()) return { shouldRemind: false, daysSince: null };
    const last = getLastBackupAt();
    if (!last) return { shouldRemind: true, daysSince: null };
    const diffDays = Math.floor((Date.now() - new Date(last).getTime()) / 86400000);
    return { shouldRemind: diffDays >= 14, daysSince: diffDays };
  } catch {
    return { shouldRemind: false, daysSince: null };
  }
}
