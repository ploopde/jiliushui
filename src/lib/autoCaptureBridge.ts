import { Capacitor, registerPlugin } from '@capacitor/core';

export interface CapturedRawEvent {
  id: string;
  packageName: string;
  appLabel: string;
  source: 'wechat' | 'alipay' | 'sms' | 'bank';
  title: string;
  text: string;
  timestamp: number;
}

export interface AutoCaptureStatus {
  supported: boolean;
  notificationListenerEnabled: boolean;
  smsPermissionGranted: boolean;
  queuedCount: number;
}

export interface AutoCapturePrefs {
  wechatEnabled: boolean;
  alipayEnabled: boolean;
  smsEnabled: boolean;
  bankEnabled: boolean;
  autoPostHighConfidence: boolean;
  lastSyncedAt: string;
}

const PREFS_KEY = 'jialiushui_autocapture_prefs_v1';

interface AutoCapturePluginInterface {
  getStatus(): Promise<{
    notificationListenerEnabled: boolean;
    smsPermissionGranted: boolean;
    queuedCount: number;
  }>;
  openNotificationSettings(): Promise<void>;
  requestSmsPermission(): Promise<{ granted: boolean }>;
  syncCapturedEvents(): Promise<{ events: CapturedRawEvent[] }>;
  clearQueue(): Promise<void>;
}

const NativeAutoCapture = registerPlugin<AutoCapturePluginInterface>('AutoCapture');

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export function loadAutoCapturePrefs(): AutoCapturePrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) {
      return {
        wechatEnabled: true,
        alipayEnabled: true,
        smsEnabled: true,
        bankEnabled: true,
        autoPostHighConfidence: false,
        lastSyncedAt: '',
      };
    }
    const parsed = JSON.parse(raw) as Partial<AutoCapturePrefs>;
    return {
      wechatEnabled: parsed.wechatEnabled ?? true,
      alipayEnabled: parsed.alipayEnabled ?? true,
      smsEnabled: parsed.smsEnabled ?? true,
      bankEnabled: parsed.bankEnabled ?? true,
      autoPostHighConfidence: parsed.autoPostHighConfidence ?? false,
      lastSyncedAt: parsed.lastSyncedAt || '',
    };
  } catch {
    return {
      wechatEnabled: true,
      alipayEnabled: true,
      smsEnabled: true,
      bankEnabled: true,
      autoPostHighConfidence: false,
      lastSyncedAt: '',
    };
  }
}

export function saveAutoCapturePrefs(prefs: AutoCapturePrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export async function getAutoCaptureStatus(): Promise<AutoCaptureStatus> {
  if (!isNativeAndroid()) {
    return {
      supported: false,
      notificationListenerEnabled: false,
      smsPermissionGranted: false,
      queuedCount: 0,
    };
  }
  try {
    const status = await NativeAutoCapture.getStatus();
    return {
      supported: true,
      notificationListenerEnabled: Boolean(status.notificationListenerEnabled),
      smsPermissionGranted: Boolean(status.smsPermissionGranted),
      queuedCount: Number(status.queuedCount || 0),
    };
  } catch {
    return {
      supported: false,
      notificationListenerEnabled: false,
      smsPermissionGranted: false,
      queuedCount: 0,
    };
  }
}

export async function openAndroidNotificationSettings(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    await NativeAutoCapture.openNotificationSettings();
    return true;
  } catch {
    return false;
  }
}

export async function requestAndroidSmsPermission(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const res = await NativeAutoCapture.requestSmsPermission();
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function pullNativeCapturedEvents(): Promise<CapturedRawEvent[]> {
  if (!isNativeAndroid()) return [];
  try {
    const res = await NativeAutoCapture.syncCapturedEvents();
    const list = Array.isArray(res?.events) ? res.events : [];
    if (list.length > 0) {
      await NativeAutoCapture.clearQueue();
    }
    return list;
  } catch {
    return [];
  }
}
