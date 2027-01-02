import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  Building2,
  Camera,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  FileSpreadsheet,
  Image as ImageIcon,
  Mail,
  MessageCircle,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
} from 'lucide-react';
import {
  EntrySource,
  EntryType,
  HouseholdSettings,
  LedgerScope,
  PendingItemRecord,
  TransactionRecord,
} from '../types';
import { getActiveExpenseCategories, getActiveIncomeCategories } from '../lib/categories';
import {
  applyCounterpartyMemoryToDraft,
  learnCounterpartyFromRecord,
} from '../lib/counterpartyMemory';
import { SAMPLE_NOTIFICATIONS, SOURCE_LABELS } from '../constants';
import { formatMoney, timestampToLocalIso, todayIso } from '../lib/format';
import { decodeBillFileBytes, parseOfficialBillCsv } from '../lib/billFileImport';
import { parseNotificationsLocally, parseReceiptOrScreenshotText } from '../lib/localParser';
import { DedupUpgrade, deduplicateDrafts, findDuplicateTransactions } from '../lib/dedup';
import {
  AutoCapturePrefs,
  AutoCaptureStatus,
  captureNativeImageBase64,
  getAutoCaptureStatus,
  isNativeAndroid,
  loadAutoCapturePrefs,
  openAndroidAppDetailsSettings,
  openAndroidNotificationSettings,
  pullNativeCapturedEvents,
  recognizeTextLocallyFromBase64,
  requestAndroidSmsPermission,
  saveAutoCapturePrefs,
  scanNativeRecentSms,
} from '../lib/autoCaptureBridge';
import { CategoryIcon } from './CategoryIcon';

interface ParsedDraft {
  type: EntryType;
  amount: number;
  category: string;
  title: string;
  date: string;
  source: Exclude<EntrySource, 'recurring'>;
  note: string;
  rawText: string;
  confidence: number;
  member: string;
  scope: LedgerScope;
  ledger: string;
}

interface PendingInboxViewProps {
  pendingItems: PendingItemRecord[];
  transactions: TransactionRecord[];
  settings: HouseholdSettings;
  localMode?: boolean;
  autoLaunchMode?: 'camera' | 'photos' | null;
  onClearAutoLaunch?: () => void;
  onAddPendingItems: (items: ParsedDraft[]) => Promise<void>;
  onDirectPostItems: (items: ParsedDraft[]) => Promise<void>;
  onConfirmItem: (item: PendingItemRecord, updates: Partial<PendingItemRecord>) => Promise<void>;
  onIgnoreItem: (item: PendingItemRecord) => Promise<void>;
  onDeleteTransaction: (id: string) => Promise<void>;
  onBatchConfirmAll: () => Promise<void>;
  onApplyDedupUpgrades?: (upgrades: DedupUpgrade[]) => Promise<void>;
}

export function PendingInboxView({
  pendingItems,
  transactions,
  settings,
  localMode = false,
  autoLaunchMode = null,
  onClearAutoLaunch,
  onAddPendingItems,
  onDirectPostItems,
  onConfirmItem,
  onIgnoreItem,
  onDeleteTransaction,
  onBatchConfirmAll,
  onApplyDedupUpgrades,
}: PendingInboxViewProps) {
  const [text, setText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [syncingNative, setSyncingNative] = useState(false);
  const [parseError, setParseError] = useState('');
  const [parseHint, setParseHint] = useState('');
  const [draftEdits, setDraftEdits] = useState<Record<string, Partial<PendingItemRecord>>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [cleaningDup, setCleaningDup] = useState(false);
  const [showDiag, setShowDiag] = useState(false);
  const [rescanningSms, setRescanningSms] = useState(false);
  const [selfTestResult, setSelfTestResult] = useState<{
    source: string;
    type: string;
    amount: number;
    category: string;
    date: string;
    note: string;
    memoryHit?: string;
  } | null>(null);

  const runSelfTestCapture = () => {
    const sample = `借记卡动账提醒
交易金额（人民币）
存入 200.00
交易账号/卡号：尾号5286
交易时间：${todayIso().replace(/-/g, '年').replace(/年(\d{2})年/, '年$1月')}日 09:30:18
交易类型：小额普通
动账类型：转入
交易金额：人民币 200.00
对方账户：中国人民武装警察部队研究院0200
****9648
交易渠道：柜台`;
    const parsed = parseNotificationsLocally(
      sample,
      settings.members,
      settings.ledgers[0] || '日常家庭账',
      'bank',
      todayIso()
    );
    if (parsed.length === 0) {
      setParseError('自检失败：未能识别测试样例。');
      return;
    }
    const withMem = applyCounterpartyMemoryToDraft(parsed[0]);
    setSelfTestResult({
      source: '银行 App 动账提醒（优先通道）',
      type: withMem.type === 'income' ? '收入' : '支出',
      amount: withMem.amount,
      category: withMem.category,
      date: withMem.date,
      note: withMem.note,
      memoryHit: withMem._memoryMatched,
    });
  };

  const [nativeStatus, setNativeStatus] = useState<AutoCaptureStatus>({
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
  });
  const [prefs, setPrefs] = useState<AutoCapturePrefs>(() => loadAutoCapturePrefs());

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const syncingRef = useRef(false);
  const promptSmsAfterNotifReturnRef = useRef(false);
  const [smsNeedsSettingsJump, setSmsNeedsSettingsJump] = useState(false);

  const refreshNativeStatus = useCallback(async (): Promise<AutoCaptureStatus> => {
    const s = await getAutoCaptureStatus();
    setNativeStatus(s);
    return s;
  }, []);

  const updatePrefs = (patch: Partial<AutoCapturePrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveAutoCapturePrefs(next);
      return next;
    });
  };

  const pendingRef = useRef<PendingItemRecord[]>(pendingItems);
  const txRef = useRef<TransactionRecord[]>(transactions);
  useEffect(() => {
    pendingRef.current = pendingItems;
  }, [pendingItems]);
  useEffect(() => {
    txRef.current = transactions;
  }, [transactions]);

  const duplicateGroups = React.useMemo(
    () => findDuplicateTransactions(transactions),
    [transactions]
  );

  const routeDrafts = async (
    drafts: Array<ParsedDraft & { _dedupKey?: string }>,
    originLabel: string
  ) => {
    let memoryHitCount = 0;
    const enrichedDrafts = drafts.map((d) => {
      const m = applyCounterpartyMemoryToDraft(d);
      if (m._memoryMatched) memoryHitCount++;
      const { _memoryMatched: _ignoreMem, ...cleanDraft } = m;
      return cleanDraft;
    });
    const { unique, skipped, upgrades } = deduplicateDrafts(
      enrichedDrafts,
      pendingRef.current,
      txRef.current
    );
    if (upgrades.length > 0 && onApplyDedupUpgrades) {
      await onApplyDedupUpgrades(upgrades);
    }
    // Strip internal _dedupKey before persisting to localStorage / Firestore
    const cleanUnique: ParsedDraft[] = unique.map(({ _dedupKey: _drop, ...rest }) => rest);
    const upgradeNote =
      upgrades.length > 0 ? `，已用动账提醒补全 ${upgrades.length} 笔对方单位` : '';
    const memNote = memoryHitCount > 0 ? `，${memoryHitCount} 笔按对方单位记忆自动归类` : '';
    const dedupNote =
      skipped > 0
        ? `（已自动拦截 ${skipped} 笔重复提醒${upgradeNote}，同笔只记一次）`
        : '';

    if (cleanUnique.length === 0) {
      setParseHint(
        upgrades.length > 0
          ? `${originLabel}：已用银行 App 动账提醒补全 ${upgrades.length} 笔已有账单的对方单位到备注，未重复记账。`
          : skipped > 0
            ? `${originLabel}：已自动拦截 ${skipped} 笔重复通知（金额、日期与已有记录相同），未重复记账。`
            : `${originLabel}：没有可入账的新记录。`
      );
      return;
    }

    if (prefs.autoPostHighConfidence) {
      const high = cleanUnique.filter((d) => d.confidence >= 0.9);
      const low = cleanUnique.filter((d) => d.confidence < 0.9);
      if (high.length > 0) await onDirectPostItems(high);
      if (low.length > 0) await onAddPendingItems(low);
      setParseHint(
        `${originLabel}：已自动入账 ${high.length} 笔高置信账单${
          low.length > 0 ? `，另有 ${low.length} 笔进入待核实队列` : ''
        }${memNote}${dedupNote}。`
      );
    } else {
      await onAddPendingItems(cleanUnique);
      setParseHint(
        `${originLabel}：已识别 ${cleanUnique.length} 笔账单并加入待核实队列${memNote}${dedupNote}。`
      );
    }
  };

  const handleRemoveDuplicateGroup = async (ids: string[]) => {
    setCleaningDup(true);
    setParseError('');
    try {
      for (const id of ids) {
        await onDeleteTransaction(id);
      }
      setParseHint(`已清理 ${ids.length} 笔重复记账记录。`);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : '清理重复记录失败。');
    } finally {
      setCleaningDup(false);
    }
  };

  const handleSyncNative = async (silentWhenEmpty = false) => {
    if (syncingRef.current) return;
    syncingRef.current = true;
    if (!silentWhenEmpty) {
      setSyncingNative(true);
      setParseError('');
      setParseHint('');
    }
    try {
      const events = await pullNativeCapturedEvents();
      if (events.length === 0) {
        if (!silentWhenEmpty) {
          const st = await refreshNativeStatus();
          if (st.supported && !st.notificationListenerEnabled) {
            setParseError('系统“通知使用权”尚未开启，后台无法自动抓账。请按下方两步完成授权。');
          } else if (st.supported && !st.serviceConnected && st.seenCount === 0) {
            setParseHint('监听权限已开，但系统尚未连接后台服务。建议重启一次通知权限开关，或在手机里放开「家流水」后台耗电限制。');
          } else {
            setParseHint('后台暂未捕获到新的支付或银行动账通知。');
          }
        } else {
          await refreshNativeStatus();
        }
        return;
      }
      const eventPriority = (s: string) => (s === 'wechat' || s === 'alipay' ? 3 : s === 'bank' ? 2 : 1);
      const allowed = events
        .filter((e) => {
          if (e.source === 'wechat' && !prefs.wechatEnabled) return false;
          if (e.source === 'alipay' && !prefs.alipayEnabled) return false;
          if (e.source === 'sms' && !prefs.smsEnabled) return false;
          if (e.source === 'bank' && !prefs.bankEnabled) return false;
          return true;
        })
        .sort((a, b) => eventPriority(b.source) - eventPriority(a.source));
      const collected: ParsedDraft[] = [];
      for (const ev of allowed) {
        const parsed = parseNotificationsLocally(
          `${ev.title ? `${ev.title}\n` : ''}${ev.text}`,
          settings.members,
          settings.ledgers[0] || '日常家庭账',
          ev.source,
          timestampToLocalIso(ev.timestamp)
        );
        collected.push(...parsed);
      }
      updatePrefs({ lastSyncedAt: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) });
      await refreshNativeStatus();
      if (collected.length === 0) {
        if (!silentWhenEmpty) {
          setParseHint(`已读取 ${events.length} 条系统通知，但未提取到明确金额。`);
        }
        return;
      }
      await routeDrafts(collected, '自动监听同步');
    } catch (err) {
      if (!silentWhenEmpty) {
        setParseError(err instanceof Error ? err.message : '同步后台通知失败。');
      }
    } finally {
      syncingRef.current = false;
      if (!silentWhenEmpty) setSyncingNative(false);
    }
  };

  // Initial check & auto-sync whenever user returns from Settings / WeChat / Alipay / Bank app
  useEffect(() => {
    refreshNativeStatus().then((st) => {
      if (st.supported && st.queuedCount > 0) {
        handleSyncNative(true);
      }
    });

    const onResume = () => {
      if (document.visibilityState === 'visible') {
        refreshNativeStatus().then(async (st) => {
          if (
            promptSmsAfterNotifReturnRef.current &&
            st.supported &&
            st.notificationListenerEnabled &&
            !st.smsPermissionGranted
          ) {
            promptSmsAfterNotifReturnRef.current = false;
            window.setTimeout(async () => {
              const granted = await requestAndroidSmsPermission();
              await refreshNativeStatus();
              if (granted) {
                setSmsNeedsSettingsJump(false);
                setParseHint('已顺便开启银行短信权限，后续收到银行动账短信将自动提取。');
              } else {
                setSmsNeedsSettingsJump(true);
                setParseHint('通知权限已开！请在系统弹窗或点上方“去权限页开短信”完成短信授权。');
              }
            }, 350);
          } else {
            promptSmsAfterNotifReturnRef.current = false;
          }
          if (st.supported && st.queuedCount > 0) {
            handleSyncNative(true);
          }
        });
      }
    };

    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', onResume);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && isNativeAndroid()) {
        refreshNativeStatus().then((st) => {
          if (st.queuedCount > 0) handleSyncNative(true);
        });
      }
    }, 6000);

    return () => {
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', onResume);
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshNativeStatus]);

  const handleOpenNotifSettings = async () => {
    if (!nativeStatus.smsPermissionGranted) {
      promptSmsAfterNotifReturnRef.current = true;
    }
    const ok = await openAndroidNotificationSettings();
    if (!ok) {
      promptSmsAfterNotifReturnRef.current = false;
      setParseHint('请在已安装的安卓版「家流水」APK 中点击此按钮，即可一键跳转系统“通知使用权”设置。');
    }
  };

  const handleOpenAppDetails = async () => {
    const ok = await openAndroidAppDetailsSettings();
    if (!ok) {
      setParseHint('请在手机“设置 → 应用 → 家流水 → 右上角⋮”中打开“允许受限制的设置”与“短信”权限。');
    }
  };

  const handleRequestSms = async () => {
    setParseError('');
    const granted = await requestAndroidSmsPermission();
    await refreshNativeStatus();
    if (granted) {
      setSmsNeedsSettingsJump(false);
      setParseHint('短信读取权限已开启，后续收到各银行动账短信将自动提取并可补扫近3天短信。');
    } else if (!nativeStatus.supported) {
      setParseHint('请在安卓版「家流水」安装包中授权短信权限。');
    } else {
      setSmsNeedsSettingsJump(true);
      setParseError(
        '系统未直接弹出/通过短信授权（安卓13+需先点“允许受限制的设置”或进“应用权限 → 短信”手动允许）。'
      );
    }
  };

  const handleForceRescanSms = async () => {
    if (!nativeStatus.supported) {
      setParseHint('补扫银行短信功能仅在安卓安装包内可用。');
      return;
    }
    setRescanningSms(true);
    setParseError('');
    setParseHint('');
    try {
      const res = await scanNativeRecentSms(3, true);
      if (res.captured > 0) {
        await handleSyncNative(false);
      } else {
        await refreshNativeStatus();
        setParseHint(
          res.scanned > 0
            ? `已补扫近 3 天 ${res.scanned} 条短信，未发现新的漏记银行动账（已有记录已自动去重）。`
            : '未读取到近 3 天内的新短信，请确认已开启“短信读取权限”。'
        );
      }
    } finally {
      setRescanningSms(false);
    }
  };

  const handleClipboardPaste = async () => {
    setParseError('');
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip || !clip.trim()) {
        setParseHint('剪贴板里暂时没有文字，请先复制一条微信、支付宝或银行短信。');
        return;
      }
      setText(clip.trim());
      await runParse({ text: clip.trim() });
    } catch {
      setParseError('当前环境不允许直接读取剪贴板，请在下方输入框长按粘贴。');
    }
  };

  const getField = <K extends keyof PendingItemRecord>(
    item: PendingItemRecord,
    key: K
  ): PendingItemRecord[K] => {
    const patch = draftEdits[item.id];
    if (patch && patch[key] !== undefined) {
      return patch[key] as PendingItemRecord[K];
    }
    return item[key];
  };

  const setField = <K extends keyof PendingItemRecord>(
    id: string,
    key: K,
    value: PendingItemRecord[K]
  ) => {
    setDraftEdits((prev) => ({
      ...prev,
      [id]: { ...(prev[id] || {}), [key]: value },
    }));
  };

  const runParse = async (payload: {
    text?: string;
    imageBase64?: string;
    imageMimeType?: string;
  }) => {
    setParsing(true);
    setParseError('');
    setParseHint('');
    try {
      if (localMode) {
        if (payload.imageBase64 && !payload.text) {
          if (isNativeAndroid()) {
            const ocr = await recognizeTextLocallyFromBase64(payload.imageBase64);
            const ocrText = (ocr.lines.length > 0 ? ocr.lines.join('\n') : ocr.text).trim();
            if (!ocrText) {
              setParseError('未能从图片中读出文字，请确保小票或截图文字清晰、光线充足。');
              return;
            }
            const drafts = parseReceiptOrScreenshotText(
              ocrText,
              settings.members,
              settings.ledgers[0] || '日常家庭账'
            );
            if (drafts.length === 0) {
              setText(ocrText.slice(0, 1200));
              setParseHint('已识出图片文字并填入输入框，但未自动定位到金额，请检查或手动调整后点“自动提取账单”。');
              return;
            }
            await routeDrafts(drafts, '离线识图');
            return;
          }
          setParseError('当前为网页离线预览，拍照/截图离线识别仅在安卓 APK 安装包内内置；你也可登录云端版使用在线识图。');
          return;
        }
        const drafts = parseNotificationsLocally(
          payload.text || '',
          settings.members,
          settings.ledgers[0] || '日常家庭账'
        );
        if (drafts.length === 0) {
          setParseHint('未识别到明确的收入或支出记录，请确认文字中包含金额（如 128.50元）。');
          return;
        }
        await routeDrafts(drafts, '动账识别');
        setText('');
        return;
      }

      const resp = await fetch('/api/parse-notification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          today: todayIso(),
          members: settings.members,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || '解析失败，请稍后重试。');
      const parsed: Array<Record<string, unknown>> = Array.isArray(data.items) ? data.items : [];
      if (parsed.length === 0) {
        setParseHint('未识别到明确的收入或支出记录，请确认内容中包含金额和交易事项。');
        return;
      }
      const drafts: ParsedDraft[] = parsed.map((row) => ({
        type: row.type === 'income' ? 'income' : 'expense',
        amount: Number(row.amount),
        category: String(row.category || '其他支出'),
        title: String(row.title || '待核实账单'),
        date: String(row.date || todayIso()),
        source: (row.source as Exclude<EntrySource, 'recurring'>) || 'sms',
        note: String(row.note || ''),
        rawText: String(row.rawText || ''),
        confidence: Number(row.confidence ?? 0.88),
        member: String(row.member || settings.members[0] || '公账'),
        scope: 'public',
        ledger: settings.ledgers[0] || '日常家庭账',
      }));
      await routeDrafts(drafts, '智能识别');
      setText('');
    } catch (err) {
      setParseError(err instanceof Error ? err.message : '智能解析失败，请稍后重试。');
    } finally {
      setParsing(false);
    }
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) {
      setParseError('请先粘贴微信、支付宝、短信或银行动账明细。');
      return;
    }
    await runParse({ text: text.trim() });
  };

  const handleCameraOrGallery = async (mode: 'camera' | 'photos') => {
    setParseError('');
    setParseHint('');
    if (isNativeAndroid()) {
      try {
        const picked = await captureNativeImageBase64(mode);
        if (!picked) return;
        await runParse({ imageBase64: picked.base64, imageMimeType: picked.mimeType });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (/cancel/i.test(msg)) return;
        setParseError(
          mode === 'camera'
            ? '无法打开相机，请确认已允许「家流水」使用相机权限。'
            : '读取相册图片失败，请重试。'
        );
      }
      return;
    }
    if (mode === 'camera') cameraInputRef.current?.click();
    else imageInputRef.current?.click();
  };

  // Trigger camera or gallery automatically when launched from HomeView quick buttons
  useEffect(() => {
    if (!autoLaunchMode) return;
    const mode = autoLaunchMode;
    onClearAutoLaunch?.();
    const timer = window.setTimeout(() => {
      handleCameraOrGallery(mode);
    }, 80);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLaunchMode]);

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setParseError('图片大小请控制在 10MB 以内。');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      if (!base64) {
        setParseError('无法读取所选图片，请重新选择。');
        return;
      }
      await runParse({ imageBase64: base64, imageMimeType: file.type || 'image/jpeg' });
    };
    reader.readAsDataURL(file);
  };

  const handleCsvPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setParseError('');
    setParseHint('');
    try {
      const buffer = await file.arrayBuffer();
      const content = await decodeBillFileBytes(buffer);
      const result = parseOfficialBillCsv(
        content,
        settings.members[0] || '公账',
        settings.ledgers[0] || '日常家庭账'
      );
      if (result.rows.length === 0) {
        setParseHint('未在账单 CSV 中解析到有效收支行。支持微信支付官方账单、支付宝官方账单（含 GBK 编码）及通用 CSV。');
        return;
      }
      const fmtLabel =
        result.format === 'wechat'
          ? '微信官方账单'
          : result.format === 'alipay'
            ? '支付宝官方账单'
            : '通用 CSV 账单';
      const batch = result.rows.slice(0, 80);
      await routeDrafts(batch, `${fmtLabel}导入${result.skippedCount > 0 ? `（跳过无效/关闭 ${result.skippedCount} 行）` : ''}`);
    } catch {
      setParseError('读取账单文件失败，请确认文件为微信/支付宝导出的 CSV 账单。');
    }
  };

  const handleConfirm = async (item: PendingItemRecord) => {
    setBusyId(item.id);
    setParseError('');
    try {
      const edits = draftEdits[item.id] || {};
      const finalCategory = edits.category || item.category;
      const finalType = edits.type || item.type;
      const finalNote = edits.note !== undefined ? edits.note : item.note;
      const finalMember = edits.member || item.member;
      const finalScope = edits.scope || item.scope;
      await onConfirmItem(item, { ...edits, category: finalCategory, title: finalCategory });
      learnCounterpartyFromRecord({
        type: finalType,
        category: finalCategory,
        note: finalNote,
        member: finalMember,
        scope: finalScope,
      });
      setDraftEdits((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
    } catch (err) {
      setParseError(err instanceof Error ? err.message : '确认入账失败。');
    } finally {
      setBusyId(null);
    }
  };

  const handleIgnore = async (item: PendingItemRecord) => {
    setBusyId(item.id);
    setParseError('');
    try {
      await onIgnoreItem(item);
      setDraftEdits((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
    } catch (err) {
      setParseError(err instanceof Error ? err.message : '操作失败。');
    } finally {
      setBusyId(null);
    }
  };

  const handleBatchConfirm = async () => {
    setBatchBusy(true);
    setParseError('');
    try {
      await onBatchConfirmAll();
      setDraftEdits({});
    } catch (err) {
      setParseError(err instanceof Error ? err.message : '批量确认失败。');
    } finally {
      setBatchBusy(false);
    }
  };

  const channels = [
    {
      key: 'wechatEnabled' as const,
      title: '微信支付与红包',
      desc: '消费、零钱/零钱通、微信红包、收款助手',
      icon: MessageCircle,
      iconBg: 'bg-[#E3F3EA] text-[#146546] border border-[#BDE0CD]',
      ready: nativeStatus.notificationListenerEnabled,
      actionLabel: nativeStatus.notificationListenerEnabled ? '已授权' : '去开启通知权限',
      onAction: handleOpenNotifSettings,
    },
    {
      key: 'alipayEnabled' as const,
      title: '支付宝',
      desc: '付款、花呗扣款、余额宝与收钱提醒',
      icon: Wallet,
      iconBg: 'bg-[#E7F1FE] text-[#1D4ED8] border border-[#C2DAFA]',
      ready: nativeStatus.notificationListenerEnabled,
      actionLabel: nativeStatus.notificationListenerEnabled ? '已授权' : '去开启通知权限',
      onAction: handleOpenNotifSettings,
    },
    {
      key: 'bankEnabled' as const,
      title: '银行通知栏提醒（优先）',
      desc: '仅读取系统通知栏弹窗，无法进入银行 App 内部读取历史详情；若弹窗含对方单位会自动提取，未含时可截图补全',
      icon: Building2,
      iconBg: 'bg-[#EFEAFE] text-[#5B21B6] border border-[#D4C7FA]',
      ready: nativeStatus.notificationListenerEnabled,
      actionLabel: nativeStatus.notificationListenerEnabled ? '已授权' : '去开启通知权限',
      onAction: handleOpenNotifSettings,
    },
    {
      key: 'smsEnabled' as const,
      title: '银行短信通知（最常用）',
      desc: nativeStatus.supported && !nativeStatus.smsPermissionGranted && nativeStatus.notificationListenerEnabled
        ? '通知栏已接通；请再开“短信权限”防漏抓并支持补扫近 3 天银行短信'
        : '无通知栏提醒或回扫近 3 天历史时自动补录；短信未含对方单位时，可拍/选银行 App 详情截图一键补全',
      icon: Mail,
      iconBg: 'bg-[#FEF3DF] text-[#B45309] border border-[#F5D6A0]',
      ready: nativeStatus.smsPermissionGranted,
      actionLabel: nativeStatus.smsPermissionGranted ? '已授权' : '一键开启短信权限',
      onAction: handleRequestSms,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Compact Harmonized 4-Channel Auto-Capture Hero Panel */}
      <section className="hero-ledger-surface rounded-2xl p-4 text-white">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold tracking-tight flex items-center gap-1.5">
              <BellRing className="w-4 h-4 shrink-0" />
              全渠道自动记账
            </h2>
            <p className="text-xs text-white/78 mt-1 leading-snug">
              {nativeStatus.supported
                ? '优先读取系统通知栏弹窗（无法读取银行 App 内部页面），无提醒时由银行短信补位'
                : '安卓安装包已内置原生监听；网页版可使用粘贴、剪贴板或导入 CSV'}
            </p>
          </div>
          <button
            type="button"
            disabled={syncingNative}
            onClick={() => handleSyncNative(false)}
            className="min-h-[38px] px-3 rounded-xl bg-white text-[#1B6B50] text-xs font-semibold hover:bg-white/95 flex items-center gap-1 transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-70"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingNative ? 'animate-spin' : ''}`} />
            {syncingNative ? '同步中…' : `立即同步${nativeStatus.queuedCount > 0 ? `(${nativeStatus.queuedCount})` : ''}`}
          </button>
        </div>

        {nativeStatus.supported && (
          <div className="mt-3 grid grid-cols-4 gap-1.5 text-[11px]">
            <div className="rounded-xl bg-white/12 px-2 py-1.5 text-center">
              <p className="text-white/70 truncate">通知权</p>
              <p className="font-semibold text-white mt-0.5 tabular-nums truncate">
                {nativeStatus.notificationListenerEnabled ? '已开' : '未开'}
              </p>
            </div>
            <div className="rounded-xl bg-white/12 px-2 py-1.5 text-center">
              <p className="text-white/70 truncate">后台连接</p>
              <p className="font-semibold text-white mt-0.5 tabular-nums truncate">
                {nativeStatus.serviceConnected ? '已连' : '待连'}
              </p>
            </div>
            <div className="rounded-xl bg-white/12 px-2 py-1.5 text-center">
              <p className="text-white/70 truncate">短信权</p>
              <p className="font-semibold text-white mt-0.5 tabular-nums truncate">
                {nativeStatus.smsPermissionGranted ? '已开' : '未开'}
              </p>
            </div>
            <div className="rounded-xl bg-white/12 px-2 py-1.5 text-center">
              <p className="text-white/70 truncate">收/去重</p>
              <p className="font-semibold text-white mt-0.5 tabular-nums truncate">
                {nativeStatus.seenCount}/{nativeStatus.dedupCount}
              </p>
            </div>
          </div>
        )}

        <div className="mt-3 pt-2.5 border-t border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={() => updatePrefs({ autoPostHighConfidence: !prefs.autoPostHighConfidence })}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              prefs.autoPostHighConfidence
                ? 'bg-white text-[#1B6B50]'
                : 'bg-white/15 hover:bg-white/22 text-white'
            }`}
          >
            {prefs.autoPostHighConfidence ? '自动直接入账：已开启' : '入账方式：先待核实（点此切自动）'}
          </button>

          <button
            type="button"
            onClick={runSelfTestCapture}
            className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/22 text-white text-[11px] font-medium whitespace-nowrap cursor-pointer"
          >
            测试抓取
          </button>

          {nativeStatus.supported && (
            <button
              type="button"
              disabled={rescanningSms}
              onClick={handleForceRescanSms}
              className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/22 text-white text-[11px] font-medium whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {rescanningSms ? '扫描中…' : '补扫近3天银行短信'}
            </button>
          )}
        </div>

        {nativeStatus.supported && (
          <div className="mt-2 flex items-center justify-between text-[11px] text-white/80">
            <span className="inline-flex items-center gap-1 truncate">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              银行动账优先 · 短信兜底去重
            </span>
            <button
              type="button"
              onClick={() => setShowDiag((v) => !v)}
              className="inline-flex items-center gap-0.5 text-white/95 hover:text-white whitespace-nowrap cursor-pointer"
            >
              最近监听记录
              {showDiag ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
        )}

        {nativeStatus.supported && showDiag && (
          <div className="mt-2.5 rounded-xl bg-black/20 p-2.5 space-y-1.5 max-h-48 overflow-y-auto text-[11px]">
            {nativeStatus.diagLog.length === 0 ? (
              <p className="text-white/75 text-center py-2">
                暂无银行或微信支付通知记录（仅记录含银行/零钱/红包关键词的消息，余额已自动隐藏）。
              </p>
            ) : (
              nativeStatus.diagLog.map((d, idx) => (
                <div
                  key={`${d.timestamp}_${idx}`}
                  className="rounded-lg bg-white/10 px-2.5 py-1.5 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-white font-medium truncate">
                      {d.appLabel || d.source} ·{' '}
                      <span
                        className={
                          d.status === '已捕获'
                            ? 'text-[#A7F3D0]'
                            : d.status === '已去重'
                              ? 'text-[#FDE68A]'
                              : 'text-white/75'
                        }
                      >
                        {d.status}
                      </span>
                    </p>
                    <p className="text-white/75 truncate mt-0.5">{d.preview}</p>
                  </div>
                  <span className="text-white/60 tabular-nums whitespace-nowrap shrink-0">
                    {new Date(d.timestamp).toLocaleTimeString('zh-CN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {selfTestResult && (
        <section className="rounded-2xl bg-[#EAF6EF] border border-[#96C3AE] p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#146546]">模拟自检成功（未写入真实账本）</h3>
            <button
              type="button"
              onClick={() => setSelfTestResult(null)}
              className="text-xs font-medium text-[#146546] hover:underline cursor-pointer"
            >
              关闭
            </button>
          </div>
          <div className="text-xs text-[#16211C] space-y-1 leading-relaxed">
            <p>识别通道：{selfTestResult.source}</p>
            <p>
              方向金额：{selfTestResult.type} ¥{selfTestResult.amount.toFixed(2)} · 日期 {selfTestResult.date}
            </p>
            <p>
              事项说明（类别）：<strong>{selfTestResult.category}</strong>
              {selfTestResult.memoryHit ? `（已命中记忆：${selfTestResult.memoryHit}）` : ''}
            </p>
            <p>备注（已剥离账号）：{selfTestResult.note}</p>
          </div>
        </section>
      )}

      {/* Existing Duplicate Transaction Cleaner */}
      {duplicateGroups.length > 0 && (
        <section className="rounded-2xl bg-[#FEF3F2] border border-[#FECDCA] p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#B42318]">
                检测到 {duplicateGroups.length} 组疑似重复记账
              </h3>
              <p className="text-xs text-[#912018] mt-0.5">
                可能是之前银行短信和银行动账通知重复入账，点击即可只保留较完整的一笔。
              </p>
            </div>
          </div>
          <div className="space-y-2">
            {duplicateGroups.map((g) => (
              <div
                key={g.key}
                className="bg-white rounded-xl border border-[#FECDCA] px-3 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#16211C] tabular-nums truncate">
                    {g.keep.date} · {g.keep.type === 'income' ? '+' : '-'}
                    {formatMoney(g.keep.amount, settings.hideAmounts)}
                  </p>
                  <p className="text-[11px] text-[#5F6C66] truncate mt-0.5">
                    保留「{SOURCE_LABELS[g.keep.source] || g.keep.source}」，移除{' '}
                    {g.duplicates.map((d) => SOURCE_LABELS[d.source] || d.source).join('、')}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={cleaningDup}
                  onClick={() => handleRemoveDuplicateGroup(g.duplicates.map((d) => d.id))}
                  className="min-h-[34px] px-3 rounded-lg bg-[#B42318] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  移除重复
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Unified Android Permission Setup Card (Notification Access + SMS Permission together) */}
      {nativeStatus.supported &&
        (!nativeStatus.notificationListenerEnabled ||
          !nativeStatus.serviceConnected ||
          !nativeStatus.smsPermissionGranted) && (
        <section className="rounded-2xl bg-[#FFF8EB] border border-[#F5D9A6] p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[#7C3A05]">
                {!nativeStatus.notificationListenerEnabled && !nativeStatus.smsPermissionGranted
                  ? '还差两项授权：请开启“通知使用权”和“银行短信权限”'
                  : !nativeStatus.notificationListenerEnabled
                    ? '还差一步：需在系统里开启“通知使用权”'
                    : !nativeStatus.smsPermissionGranted
                      ? '通知权已开！还差最常用的“短信读取权限”未开启'
                      : '权限已开但后台服务未连接'}
              </h3>
              <p className="text-xs text-[#8A4D16] leading-relaxed">
                {!nativeStatus.notificationListenerEnabled
                  ? '微信、支付宝和银行 App 弹窗共用“通知使用权”；银行短信需单独允许系统短信弹窗（安卓13+若灰显或无法弹出，请先点“允许受限制的设置”或进应用权限页开“短信”）。开启通知权返回后会自动弹出短信授权框。'
                  : !nativeStatus.smsPermissionGranted
                    ? '安卓系统把“通知权”和“短信权”分开了。点下方“一键开启短信权限”允许后，才能稳定抓取各银行动账短信并补扫近3天漏记短信。'
                    : '通知权限已开，但系统尚未连上后台服务。建议开关一次「家流水自动记账监听」，或到应用设置中关闭省电限制。'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {(!nativeStatus.notificationListenerEnabled || smsNeedsSettingsJump) && (
              <button
                type="button"
                onClick={handleOpenAppDetails}
                className="min-h-[38px] px-3 rounded-xl bg-white border border-[#EBC585] text-xs font-semibold text-[#8A4D16] flex items-center gap-1.5 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                {smsNeedsSettingsJump ? '去应用权限页开“短信”' : '1. 允许受限制的设置'}
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenNotifSettings}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                nativeStatus.notificationListenerEnabled
                  ? 'bg-[#E9F4EE] border border-[#BDE0CD] text-[#146546]'
                  : 'bg-[#B45309] text-white'
              }`}
            >
              <BellRing className="w-3.5 h-3.5" />
              {nativeStatus.notificationListenerEnabled ? '✓ 通知权已开启' : '2. 开启通知使用权'}
            </button>
            <button
              type="button"
              onClick={handleRequestSms}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                nativeStatus.smsPermissionGranted
                  ? 'bg-[#E9F4EE] border border-[#BDE0CD] text-[#146546]'
                  : 'bg-[#15805D] text-white'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              {nativeStatus.smsPermissionGranted ? '✓ 短信权已开启' : '一键开启短信权限'}
            </button>
          </div>
        </section>
      )}

      {/* 4 Channel Cards */}
      <section className="grid grid-cols-2 gap-3">
        {channels.map((ch) => {
          const Icon = ch.icon;
          const enabled = prefs[ch.key];
          const actuallyListening = ch.ready && enabled;
          const badgeLabel = !nativeStatus.supported
            ? enabled ? '已勾选' : '已暂停'
            : !ch.ready
              ? ch.key === 'smsEnabled'
                ? '待开短信权'
                : '待授权'
              : enabled
                ? '监听中'
                : '已暂停';
          const badgeClass = !nativeStatus.supported
            ? enabled ? 'bg-[#E9F4EE] text-[#1B6B50]' : 'bg-[#F1F3EF] text-[#5F6C66]'
            : !ch.ready
              ? 'bg-[#FFF3DC] text-[#B45309]'
              : actuallyListening
                ? 'bg-[#E9F4EE] text-[#1B6B50]'
                : 'bg-[#F1F3EF] text-[#5F6C66]';

          return (
            <div key={ch.key} className="card-elevated rounded-2xl p-4 flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-2">
                <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${ch.iconBg}`}>
                  <Icon className="w-5 h-5" />
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (nativeStatus.supported && !ch.ready) {
                      ch.onAction();
                    } else {
                      updatePrefs({ [ch.key]: !enabled });
                    }
                  }}
                  className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${badgeClass}`}
                >
                  {badgeLabel}
                </button>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#16211C]">{ch.title}</h3>
                <p className="text-xs text-[#5F6C66] mt-0.5 leading-relaxed">{ch.desc}</p>
              </div>
              <button
                type="button"
                onClick={ch.onAction}
                className={`w-full min-h-[34px] rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                  ch.ready
                    ? 'bg-[#F4F7F5] border-[#DFE7E2] text-[#1B6B50]'
                    : 'bg-[#FAFBF9] border-[#E6EAE4] text-[#33403A] hover:bg-[#F1F4F0]'
                }`}
              >
                {nativeStatus.supported ? ch.actionLabel : '安装包内可自动开启'}
              </button>
            </div>
          );
        })}
      </section>

      {/* Honest note on WeChat 1-on-1 red packets where WeChat hides amounts */}
      <div className="rounded-2xl bg-white border border-[#CFD8CF] px-3.5 py-2.5 text-xs text-[#3D4B44] leading-relaxed shadow-[0_1px_2px_rgba(22,33,28,0.04)] space-y-1.5">
        <p>
          <span className="font-semibold text-[#16211C]">关于银行动账提醒：</span>
          受安卓系统安全限制，本软件只能读取银行 App 弹到<strong>系统通知栏</strong>的文字，无法进入银行 App 内部翻阅“动账通知”详情页。若通知栏推送或短信未含对方单位，截一张详情页点下方<strong>选截图识账</strong>即可自动补全单位名称（不会重复记账）。
        </p>
        <p>
          <span className="font-semibold text-[#16211C]">关于微信红包小提示：</span>
          “微信支付/收款助手/已存入零钱”通知会自动抓取；若是私聊里收到的红包，微信系统通知默认隐藏金额，可顺手截一张“零钱明细”点下方<strong>选截图识账</strong>补齐。
        </p>
      </div>

      {/* Quick Clipboard / Bank Statement / CSV Input Card */}
      <section className="card-elevated rounded-2xl p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#16211C]">
              动账明细与快速提取
            </h2>
            <p className="text-xs text-[#5F6C66] mt-0.5">
              支持一次粘贴多条微信支付、支付宝、工/建/招/农/中行等短信或账单明细，自动拆解金额、日期、来源与分类
            </p>
          </div>
          <button
            type="button"
            onClick={handleClipboardPaste}
            disabled={parsing}
            className="min-h-[40px] px-4 rounded-xl bg-[#E9F4EE] text-[#1B6B50] text-xs font-semibold hover:bg-[#D8EDE1] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <ClipboardPaste className="w-4 h-4" />
            一键读取剪贴板
          </button>
        </div>

        <form onSubmit={handleTextSubmit} className="space-y-3">
          <textarea
            rows={4}
            maxLength={6000}
            placeholder="把银行动账短信、微信支付/支付宝账单文字粘贴到这里（可一次粘贴多行）：&#10;【招商银行】您尾号8826储蓄卡12月25日入账工资人民币15800.00元，活期余额32450.18元。&#10;【微信支付】你在永辉超市消费 136.80 元，零钱通扣款。"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full px-3.5 py-3 rounded-2xl border border-[#DCE2DA] focus:border-[#1B6B50] outline-none text-sm text-[#16211C] bg-[#FAFBF9] resize-y"
          />

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[#5F6C66]">快捷测试样例：</span>
            {SAMPLE_NOTIFICATIONS.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => {
                  setText(s.text);
                  setParseError('');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#EFF2ED] hover:bg-[#E2E7E0] text-xs text-[#33403A] transition-colors whitespace-nowrap cursor-pointer"
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="submit"
              disabled={parsing}
              className="min-w-0 w-full overflow-hidden min-h-[44px] px-2.5 rounded-xl bg-[#1B6B50] text-white text-[13px] font-semibold hover:bg-[#14533E] shadow-[0_8px_18px_-10px_rgba(27,107,80,0.6)] transition-all flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <span className="truncate">{parsing ? '正在提取…' : '提取文字账单'}</span>
            </button>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleImagePick}
              className="hidden"
            />
            <button
              type="button"
              disabled={parsing}
              onClick={() => handleCameraOrGallery('camera')}
              className="min-w-0 w-full overflow-hidden min-h-[44px] px-2.5 rounded-xl bg-[#E9F4EE] border border-[#CBE5D8] text-[#1B6B50] text-[13px] font-semibold hover:bg-[#D8EDE1] transition-colors flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span className="truncate">{parsing ? '识别中…' : '拍照识小票'}</span>
            </button>

            <input
              ref={imageInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleImagePick}
              className="hidden"
            />
            <button
              type="button"
              disabled={parsing}
              onClick={() => handleCameraOrGallery('photos')}
              className="min-w-0 w-full overflow-hidden min-h-[44px] px-2.5 rounded-xl bg-white border border-[#DCE2DA] text-[#16211C] text-[13px] font-medium hover:bg-[#F7F8F6] transition-colors flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              <ImageIcon className="w-4 h-4 text-[#1B6B50] shrink-0" />
              <span className="truncate">选截图/相册</span>
            </button>

            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,.txt"
              onChange={handleCsvPick}
              className="hidden"
            />
            <button
              type="button"
              disabled={parsing}
              onClick={() => csvInputRef.current?.click()}
              className="min-w-0 w-full overflow-hidden min-h-[44px] px-2.5 rounded-xl bg-white border border-[#DCE2DA] text-[#16211C] text-[13px] font-medium hover:bg-[#F7F8F6] transition-colors flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-[#1B6B50] shrink-0" />
              <span className="truncate">导入账单 CSV</span>
            </button>
          </div>
          <p className="text-[11px] text-[#6B7872] leading-relaxed">
            {nativeStatus.supported
              ? '已内置离线中文识别模型：拍照或选支付截图均在手机本地完成，免联网、免付费、不上传原图。'
              : '安卓 APK 安装包已内置免费离线中文识图模型，支持直接拍照识小票和读取微信/支付宝/银行截图。'}
          </p>
        </form>

        {parseError && (
          <p className="text-xs text-[#B42318] bg-[#FEF3F2] border border-[#FECDCA] rounded-xl px-3.5 py-2.5">
            {parseError}
          </p>
        )}
        {parseHint && (
          <p className="text-xs text-[#1B6B50] bg-[#E9F4EE] border border-[#CBE5D8] rounded-xl px-3.5 py-2.5">
            {parseHint}
          </p>
        )}
      </section>

      {/* Pending Verification Queue */}
      <section className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2">
            <h2 className="text-base font-semibold text-[#16211C]">待核实队列</h2>
            <span className="text-xs text-[#5F6C66] tabular-nums">
              {pendingItems.length} 笔待确认{prefs.lastSyncedAt ? ` · 上次同步 ${prefs.lastSyncedAt}` : ''}
            </span>
          </div>
          {pendingItems.length > 1 && (
            <button
              type="button"
              disabled={batchBusy}
              onClick={handleBatchConfirm}
              className="min-h-[38px] px-4 rounded-xl bg-[#E9F4EE] text-[#1B6B50] text-xs font-semibold hover:bg-[#D8EDE1] flex items-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <CheckCheck className="w-4 h-4" />
              {batchBusy ? '处理中…' : `全部确认入账（${pendingItems.length}）`}
            </button>
          )}
        </div>

        {pendingItems.length === 0 ? (
          <div className="card-elevated rounded-2xl p-8 text-center">
            <p className="text-sm font-medium text-[#16211C]">当前没有待核实的账单</p>
            <p className="text-xs text-[#5F6C66] mt-1">
              收到微信支付、支付宝或银行短信后会自动出现在这里，也可以点击上方“快捷测试样例”立即体验。
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5">
            {pendingItems.map((item) => {
              const type = getField(item, 'type');
              const amount = getField(item, 'amount');
              const category = getField(item, 'category');
              const title = getField(item, 'title');
              const date = getField(item, 'date');
              const member = getField(item, 'member');
              const scope = getField(item, 'scope');
              const note = getField(item, 'note');
              const catOptions =
                type === 'transfer'
                  ? ['内部转账']
                  : type === 'income'
                    ? getActiveIncomeCategories(settings)
                    : getActiveExpenseCategories(settings);
              const isBusy = busyId === item.id;

              return (
                <div key={item.id} className="card-elevated rounded-2xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <CategoryIcon category={category} size="md" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#16211C] truncate">{title}</p>
                        <p className="text-xs text-[#5F6C66] mt-0.5 tabular-nums">
                          {SOURCE_LABELS[item.source] || item.source} · 置信 {Math.round(item.confidence * 100)}% · 待核实
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-base font-bold tabular-nums whitespace-nowrap shrink-0 ${
                        type === 'transfer'
                          ? 'text-[#1D4ED8]'
                          : type === 'income'
                            ? 'text-[#1B6B50]'
                            : 'text-[#16211C]'
                      }`}
                    >
                      {type === 'transfer' ? '⇄ ' : type === 'income' ? '+' : '-'}
                      {formatMoney(Number(amount) || 0, settings.hideAmounts)}
                    </span>
                  </div>

                  {item.rawText && (
                    <p className="text-xs text-[#5F6C66] bg-[#F5F7F4] rounded-xl px-3 py-2 leading-relaxed break-words">
                      原文：{item.rawText}
                    </p>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <select
                      value={type}
                      onChange={(e) => {
                        const next = e.target.value as EntryType;
                        const nextCat =
                          next === 'transfer' ? '内部转账' : next === 'income' ? '工资薪金' : '买菜做饭';
                        setField(item.id, 'type', next);
                        setField(item.id, 'category', nextCat);
                        setField(item.id, 'title', nextCat);
                      }}
                      className="min-h-[38px] px-2 rounded-lg border border-[#C3CEC4] text-xs bg-white text-[#16211C]"
                    >
                      <option value="expense">支出</option>
                      <option value="income">收入</option>
                      <option value="transfer">转账</option>
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={amount}
                      onChange={(e) => setField(item.id, 'amount', Number(e.target.value))}
                      className="min-h-[38px] px-2.5 rounded-lg border border-[#C3CEC4] text-xs tabular-nums text-[#16211C]"
                    />
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setField(item.id, 'date', e.target.value)}
                      className="col-span-2 sm:col-span-1 min-h-[38px] px-2.5 rounded-lg border border-[#C3CEC4] text-xs tabular-nums text-[#16211C]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={category}
                      onChange={(e) => {
                        const nextCat = e.target.value;
                        setField(item.id, 'category', nextCat);
                        setField(item.id, 'title', nextCat);
                      }}
                      aria-label="选择收支类别"
                      className="min-h-[38px] px-2 rounded-lg border border-[#C3CEC4] text-xs bg-white text-[#16211C] font-medium"
                    >
                      {catOptions.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      readOnly
                      value={title || category}
                      aria-label="事项说明"
                      placeholder="随类别同步"
                      className="min-h-[38px] px-2.5 rounded-lg border border-[#C3CEC4] bg-[#F2F6F1] text-xs font-semibold text-[#16211C] cursor-default"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={member}
                      onChange={(e) => setField(item.id, 'member', e.target.value)}
                      className="min-h-[38px] px-2 rounded-lg border border-[#C3CEC4] text-xs bg-white text-[#16211C]"
                    >
                      {settings.members.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                    <select
                      value={scope}
                      onChange={(e) => setField(item.id, 'scope', e.target.value as LedgerScope)}
                      className="min-h-[38px] px-2 rounded-lg border border-[#C3CEC4] text-xs bg-white text-[#16211C]"
                    >
                      <option value="public">家庭共同</option>
                      <option value="private">个人自用</option>
                    </select>
                  </div>

                  <input
                    type="text"
                    maxLength={300}
                    value={note}
                    onChange={(e) => setField(item.id, 'note', e.target.value)}
                    placeholder="备注 / 具体说明（如：菜市场买排骨、商户名称）"
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#C3CEC4] text-xs text-[#16211C]"
                  />

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleIgnore(item)}
                      className="min-h-[40px] px-3.5 rounded-xl border border-[#E6EAE4] text-xs font-medium text-[#5F6C66] hover:bg-[#F5F7F4] flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      忽略
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleConfirm(item)}
                      className="flex-1 min-h-[40px] px-4 rounded-xl bg-[#1B6B50] text-white text-xs font-semibold hover:bg-[#14533E] flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      {isBusy ? '入账中…' : '确认入账'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
