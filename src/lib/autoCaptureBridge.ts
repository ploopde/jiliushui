import { Capacitor, registerPlugin } from '@capacitor/core';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';

export interface CapturedRawEvent {
  id: string;
  packageName: string;
  appLabel: string;
  source: 'wechat' | 'alipay' | 'sms' | 'bank';
  title: string;
  text: string;
  timestamp: number;
}

export interface DiagnosticEntry {
  source: 'wechat' | 'alipay' | 'sms' | 'bank';
  appLabel: string;
  status: string;
  preview: string;
  timestamp: number;
}

export interface AutoCaptureStatus {
  supported: boolean;
  notificationListenerEnabled: boolean;
  serviceConnected: boolean;
  smsPermissionGranted: boolean;
  queuedCount: number;
  seenCount: number;
  dedupCount: number;
  lastCapturedLabel: string;
  lastCapturedTime: number;
  diagLog: DiagnosticEntry[];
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
    serviceConnected: boolean;
    smsPermissionGranted: boolean;
    queuedCount: number;
    seenCount: number;
    dedupCount: number;
    lastCapturedLabel: string;
    lastCapturedTime: number;
    diagLog?: DiagnosticEntry[];
  }>;
  scanRecentSms(options?: { days?: number; forceRescan?: boolean }): Promise<{
    scanned: number;
    captured: number;
    queuedCount: number;
  }>;
  openNotificationSettings(): Promise<void>;
  openAppDetailsSettings(): Promise<void>;
  requestSmsPermission(): Promise<{ granted: boolean }>;
  requestMicPermission(): Promise<{ granted: boolean }>;
  getSpeechCapabilities(): Promise<{
    micPermissionGranted: boolean;
    hasSystemSpeech: boolean;
    recognizerAvailable: boolean;
  }>;
  startNativeSpeechInput(): Promise<{ text?: string; cancelled?: boolean }>;
  syncCapturedEvents(): Promise<{ events: CapturedRawEvent[] }>;
  clearQueue(): Promise<void>;
  getPendingShortcut(): Promise<{ action: string }>;
  recognizeTextFromImage(options: { base64: string }): Promise<{ text: string; lines: string[] }>;
  updateWidgetData(options: { monthLabel: string; expense: number; budget: number; net: number }): Promise<void>;
  setNotifyQuickJump(options: { enabled: boolean }): Promise<void>;
  exitToDesktop(): Promise<void>;
  showSoftKeyboard(): Promise<void>;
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
      serviceConnected: false,
      smsPermissionGranted: false,
      queuedCount: 0,
      seenCount: 0,
      dedupCount: 0,
      lastCapturedLabel: '',
      lastCapturedTime: 0,
      diagLog: [],
    };
  }
  try {
    const status = await NativeAutoCapture.getStatus();
    return {
      supported: true,
      notificationListenerEnabled: Boolean(status.notificationListenerEnabled),
      serviceConnected: Boolean(status.serviceConnected),
      smsPermissionGranted: Boolean(status.smsPermissionGranted),
      queuedCount: Number(status.queuedCount || 0),
      seenCount: Number(status.seenCount || 0),
      dedupCount: Number(status.dedupCount || 0),
      lastCapturedLabel: String(status.lastCapturedLabel || ''),
      lastCapturedTime: Number(status.lastCapturedTime || 0),
      diagLog: Array.isArray(status.diagLog) ? status.diagLog : [],
    };
  } catch {
    return {
      supported: false,
      notificationListenerEnabled: false,
      serviceConnected: false,
      smsPermissionGranted: false,
      queuedCount: 0,
      seenCount: 0,
      dedupCount: 0,
      lastCapturedLabel: '',
      lastCapturedTime: 0,
      diagLog: [],
    };
  }
}

export async function scanNativeRecentSms(
  days = 3,
  forceRescan = false
): Promise<{ scanned: number; captured: number; queuedCount: number }> {
  if (!isNativeAndroid()) return { scanned: 0, captured: 0, queuedCount: 0 };
  try {
    const res = await NativeAutoCapture.scanRecentSms({ days, forceRescan });
    return {
      scanned: Number(res?.scanned || 0),
      captured: Number(res?.captured || 0),
      queuedCount: Number(res?.queuedCount || 0),
    };
  } catch {
    return { scanned: 0, captured: 0, queuedCount: 0 };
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

export async function openAndroidAppDetailsSettings(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    await NativeAutoCapture.openAppDetailsSettings();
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

export async function requestAndroidMicPermission(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const res = await NativeAutoCapture.requestMicPermission();
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function getAndroidSpeechCapabilities(): Promise<{
  micPermissionGranted: boolean;
  hasSystemSpeech: boolean;
  recognizerAvailable: boolean;
}> {
  if (!isNativeAndroid()) {
    return { micPermissionGranted: false, hasSystemSpeech: false, recognizerAvailable: false };
  }
  try {
    const res = await NativeAutoCapture.getSpeechCapabilities();
    return {
      micPermissionGranted: Boolean(res?.micPermissionGranted),
      hasSystemSpeech: Boolean(res?.hasSystemSpeech),
      recognizerAvailable: Boolean(res?.recognizerAvailable),
    };
  } catch {
    return { micPermissionGranted: true, hasSystemSpeech: false, recognizerAvailable: false };
  }
}

export async function startAndroidNativeSpeech(): Promise<{
  supported: boolean;
  text: string;
  cancelled?: boolean;
}> {
  if (!isNativeAndroid()) return { supported: false, text: '' };
  try {
    const res = await NativeAutoCapture.startNativeSpeechInput();
    return {
      supported: true,
      text: String(res?.text || '').trim(),
      cancelled: Boolean(res?.cancelled),
    };
  } catch {
    return { supported: false, text: '' };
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

export async function captureNativeImageBase64(
  mode: 'camera' | 'photos'
): Promise<{ base64: string; mimeType: string } | null> {
  if (!isNativeAndroid()) return null;
  const photo = await Camera.getPhoto({
    quality: 88,
    allowEditing: false,
    resultType: CameraResultType.Base64,
    source: mode === 'camera' ? CameraSource.Camera : CameraSource.Photos,
    correctOrientation: true,
    width: 1800,
    promptLabelHeader: '选择账单来源',
    promptLabelPhoto: '从相册选择截图',
    promptLabelPicture: '立即拍照',
    promptLabelCancel: '取消',
  });
  if (!photo?.base64String) return null;
  const fmt = (photo.format || 'jpeg').toLowerCase();
  const mimeType = fmt === 'png' ? 'image/png' : fmt === 'webp' ? 'image/webp' : 'image/jpeg';
  return { base64: photo.base64String, mimeType };
}

export async function recognizeTextLocallyFromBase64(
  base64: string
): Promise<{ text: string; lines: string[] }> {
  if (!isNativeAndroid()) {
    throw new Error('离线中文识图仅在安卓安装包内可用。');
  }
  const res = await NativeAutoCapture.recognizeTextFromImage({ base64 });
  return {
    text: String(res?.text || ''),
    lines: Array.isArray(res?.lines) ? res.lines.map(String) : [],
  };
}

export async function consumePendingShortcut(): Promise<string> {
  if (!isNativeAndroid()) return '';
  try {
    const res = await NativeAutoCapture.getPendingShortcut();
    return String(res?.action || '').trim();
  } catch {
    return '';
  }
}

export async function updateAndroidWidgetData(payload: {
  monthLabel: string;
  expense: number;
  budget: number;
  net: number;
}): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await NativeAutoCapture.updateWidgetData(payload);
  } catch {
    // ignore on older APK builds
  }
}

export async function setAndroidNotifyQuickJump(enabled: boolean): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await NativeAutoCapture.setNotifyQuickJump({ enabled });
  } catch {
    // ignore on older APK builds
  }
}

export async function exitAndroidToDesktop(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    await NativeAutoCapture.exitToDesktop();
    return true;
  } catch {
    return false;
  }
}

export async function showAndroidSoftKeyboard(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await NativeAutoCapture.showSoftKeyboard();
  } catch {
    // ignore on older APK builds
  }
}
