import { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BookOpen,
  ChevronLeft,
  Eye,
  EyeOff,
  Home,
  Plus,
  Settings,
  Users,
} from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  hasFirebaseConfig,
  OperationType,
  signInWithGoogle,
  signOutUser,
  testConnection,
} from './lib/firebase';
import {
  getSavedAppMode,
  hasExistingLocalDb,
  loadLocalDb,
  makeLocalId,
  saveLocalDb,
  setSavedAppMode,
} from './lib/localStore';
import {
  AppTab,
  EntrySource,
  EntryType,
  HouseholdSettings,
  LedgerScope,
  PendingItemRecord,
  PeriodSummaryRecord,
  RecurringBillRecord,
  ReimburseStatus,
  SummaryPeriodType,
  TransactionRecord,
} from './types';
import { buildDemoSeedData, FAMILY_TYPE_OPTIONS } from './constants';
import {
  clampDayToMonth,
  currentMonthKey,
  formatMoney,
  sanitizeId,
  timestampToLocalIso,
  todayIso,
} from './lib/format';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InitialLockConfig, WelcomeScreen } from './components/WelcomeScreen';
import { HomeView } from './components/HomeView';
import { TransactionListView } from './components/TransactionListView';
import { GroupSplitView } from './components/GroupSplitView';
import { PendingInboxView } from './components/PendingInboxView';
import { AnalyticsView } from './components/AnalyticsView';
import { SettingsSection, SettingsView } from './components/SettingsView';
import { EntryDraftPrefill, LedgerEntrySheet } from './components/LedgerEntrySheet';
import { TransactionDetailModal } from './components/TransactionDetailModal';
import { AccountsModal } from './components/AccountsModal';
import { QuickVoiceModal } from './components/QuickVoiceModal';
import { AppLockGate } from './components/AppLockGate';
import { SavingsGoalsModal } from './components/SavingsGoalsModal';
import {
  clearBiometricRegistration,
  shouldRequireUnlockOnOpen,
  wipeAllLocalLedgerStorage,
} from './lib/appLock';
import { loadSavingsGoals, saveSavingsGoals, SavingsGoal } from './lib/savingsGoals';
import {
  AAGroup,
  calculateAASettlement,
  loadAAGroups,
  saveAAGroups,
} from './lib/aaSettlement';
import {
  AccountRecord,
  calculateNetWorth,
  loadAccounts,
  saveAccounts,
} from './lib/accounts';
import {
  dismissBackupReminder,
  FullBackupPayload,
  restoreAuxBackupStores,
  shouldRemindBackup,
} from './lib/backup';
import {
  getActiveExpenseCategories,
  getActiveIncomeCategories,
  getAvailableTags,
  getNoteTemplates,
} from './lib/categories';
import { applyCounterpartyMemoryToDraft } from './lib/counterpartyMemory';
import { VoiceParsedResult } from './lib/voiceParser';
import { APP_VERSION } from './version';
import {
  consumePendingShortcut,
  exitAndroidToDesktop,
  isNativeAndroid,
  loadAutoCapturePrefs,
  pullNativeCapturedEvents,
  saveAutoCapturePrefs,
  setAndroidNotifyQuickJump,
  updateAndroidWidgetData,
} from './lib/autoCaptureBridge';
import { parseNotificationsLocally } from './lib/localParser';
import { DedupUpgrade, deduplicateDrafts } from './lib/dedup';

const LOGGED_OUT_KEY = 'jialiushui_logged_out_v1';

function makeDefaultSettings(uid: string): HouseholdSettings {
  const preset = FAMILY_TYPE_OPTIONS[0];
  return {
    ownerId: uid,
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

function LedgerApp() {
  const isNativeApp = useMemo(() => {
    try {
      return Capacitor.isNativePlatform() || !hasFirebaseConfig;
    } catch {
      return true;
    }
  }, []);

  const [appMode, setAppMode] = useState<'local' | 'cloud' | null>(() => {
    const saved = getSavedAppMode();
    if (saved) return saved;
    // Upgrade path: existing APK users with saved ledger go straight home; brand-new installs see welcome page first
    if (isNativeApp && hasExistingLocalDb()) return 'local';
    return null;
  });
  const [showWelcomeIntro, setShowWelcomeIntro] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<AppTab>('home');
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey());
  const [ledgerSearchSeed, setLedgerSearchSeed] = useState<string>('');
  const [pendingAutoLaunch, setPendingAutoLaunch] = useState<'camera' | 'photos' | null>(null);

  const [aaGroups, setAAGroups] = useState<AAGroup[]>(() => loadAAGroups());
  useEffect(() => {
    saveAAGroups(aaGroups);
  }, [aaGroups]);

  const aaUnsettledCount = useMemo(() => {
    let count = 0;
    for (const g of aaGroups) {
      const s = calculateAASettlement(g);
      count += s.transfers.filter((t) => !t.settled).length;
    }
    return count;
  }, [aaGroups]);

  const [settings, setSettings] = useState<HouseholdSettings | null>(null);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [pendingItems, setPendingItems] = useState<PendingItemRecord[]>([]);
  const [recurring, setRecurring] = useState<RecurringBillRecord[]>([]);
  const [summaries, setSummaries] = useState<PeriodSummaryRecord[]>([]);

  const [accounts, setAccounts] = useState<AccountRecord[]>(() => loadAccounts());
  useEffect(() => {
    saveAccounts(accounts);
  }, [accounts]);

  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>(() => loadSavingsGoals());
  useEffect(() => {
    saveSavingsGoals(savingsGoals);
  }, [savingsGoals]);

  const [unlocked, setUnlocked] = useState(false);
  const [hasUnlockedOnce, setHasUnlockedOnce] = useState(false);
  const [loggedOut, setLoggedOut] = useState<boolean>(() => {
    try {
      return localStorage.getItem(LOGGED_OUT_KEY) === '1';
    } catch {
      return false;
    }
  });
  const lockInitCheckedRef = useRef(false);
  const hiddenAtRef = useRef<number>(0);
  const [settingsInitialSection, setSettingsInitialSection] = useState<SettingsSection | null>(null);
  const autoRecurringDoneRef = useRef(false);

  const [detailTx, setDetailTx] = useState<TransactionRecord | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionRecord | null>(null);
  const [entryPrefill, setEntryPrefill] = useState<EntryDraftPrefill | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [accountsOpen, setAccountsOpen] = useState(false);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [backupTick, setBackupTick] = useState(0);
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2600);
  };

  const localMode = appMode === 'local';

  // Persist local database whenever state mutates in local mode
  useEffect(() => {
    if (!localMode || !settings) return;
    saveLocalDb({
      settings,
      transactions,
      pendingItems,
      recurring,
      summaries,
    });
  }, [localMode, settings, transactions, pendingItems, recurring, summaries]);

  // Startup connection check & Auth subscription (skipped in native APK offline mode)
  useEffect(() => {
    if (isNativeApp || !auth) {
      setAuthReady(true);
      return;
    }
    testConnection();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        setAppMode('cloud');
        setSavedAppMode('cloud');
      }
      setAuthReady(true);
    });
    return unsub;
  }, [isNativeApp]);

  // Load local data immediately when local mode is active + auto-post due recurring bills once
  useEffect(() => {
    if (!localMode) return;
    const localDb = loadLocalDb();
    let loadedTx = localDb.transactions;
    let loadedRec = localDb.recurring;

    if (!autoRecurringDoneRef.current) {
      autoRecurringDoneRef.current = true;
      const curMonth = currentMonthKey();
      const todayDay = new Date().getDate();
      const dueAuto = loadedRec.filter(
        (r) => r.active && r.autoPost && r.lastPostedMonth !== curMonth && todayDay >= r.dayOfMonth
      );
      if (dueAuto.length > 0) {
        const autoTxs: TransactionRecord[] = dueAuto.map((b) => ({
          id: makeLocalId('tx'),
          ownerId: 'local_device',
          type: b.type,
          amount: b.amount,
          category: b.category,
          title: b.title,
          date: clampDayToMonth(curMonth, b.dayOfMonth),
          member: b.member,
          scope: b.scope,
          ledger: b.ledger,
          source: 'recurring',
          note: b.note ? `${b.note}（自动入账）` : '固定账单到日自动入账',
        }));
        const dueIds = new Set(dueAuto.map((d) => d.id));
        loadedTx = [...autoTxs, ...loadedTx];
        loadedRec = loadedRec.map((r) => (dueIds.has(r.id) ? { ...r, lastPostedMonth: curMonth } : r));
        window.setTimeout(() => {
          showToast(`已自动记入 ${autoTxs.length} 笔到期固定账单`);
        }, 900);
      }
    }

    setSettings(localDb.settings);
    setTransactions(loadedTx);
    setPendingItems(localDb.pendingItems.filter((p) => p.status === 'pending'));
    setRecurring(loadedRec);
    setSummaries(localDb.summaries);
  }, [localMode]);

  // Global background auto-sync on Android APK: pulls bank SMS inbox + queued notifications on open & resume
  const pendingRef = useRef<PendingItemRecord[]>(pendingItems);
  const txRef = useRef<TransactionRecord[]>(transactions);
  const settingsRef = useRef<HouseholdSettings | null>(settings);
  const globalSyncBusyRef = useRef(false);
  useEffect(() => {
    pendingRef.current = pendingItems;
  }, [pendingItems]);
  useEffect(() => {
    txRef.current = transactions;
  }, [transactions]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    if (!localMode || !isNativeAndroid()) return;

    const runGlobalSync = async () => {
      if (globalSyncBusyRef.current) return;
      const curSettings = settingsRef.current;
      if (!curSettings) return;
      globalSyncBusyRef.current = true;
      try {
        const events = await pullNativeCapturedEvents();
        if (events.length === 0) return;
        const prefs = loadAutoCapturePrefs();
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
        const drafts = allowed.flatMap((ev) =>
          parseNotificationsLocally(
            `${ev.title ? `${ev.title}\n` : ''}${ev.text}`,
            curSettings.members,
            curSettings.ledgers[0] || '日常家庭账',
            ev.source,
            timestampToLocalIso(ev.timestamp)
          ).map((d) => {
            const { _memoryMatched: _m, ...rest } = applyCounterpartyMemoryToDraft(d);
            return rest;
          })
        );
        saveAutoCapturePrefs({
          ...prefs,
          lastSyncedAt: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
        });
        if (drafts.length === 0) return;
        const { unique, upgrades } = deduplicateDrafts(drafts, pendingRef.current, txRef.current);
        if (upgrades.length > 0) {
          const pendingPatchMap = new Map(
            upgrades.filter((u) => u.targetType === 'pending').map((u) => [u.id, u.patch])
          );
          const txPatchMap = new Map(
            upgrades.filter((u) => u.targetType === 'transaction').map((u) => [u.id, u.patch])
          );
          if (pendingPatchMap.size > 0) {
            setPendingItems((prev) =>
              prev.map((item) => {
                const p = pendingPatchMap.get(item.id);
                if (!p) return item;
                return {
                  ...item,
                  ...(p.source ? { source: p.source } : {}),
                  note: p.note.slice(0, 300),
                  ...(p.rawText ? { rawText: p.rawText.slice(0, 600) } : {}),
                  ...(p.confidence !== undefined ? { confidence: p.confidence } : {}),
                };
              })
            );
          }
          if (txPatchMap.size > 0) {
            setTransactions((prev) =>
              prev.map((item) => {
                const p = txPatchMap.get(item.id);
                if (!p) return item;
                return {
                  ...item,
                  ...(p.source ? { source: p.source } : {}),
                  note: p.note.slice(0, 300),
                };
              })
            );
          }
        }
        if (unique.length === 0) {
          if (upgrades.length > 0) {
            showToast(`已用银行动账提醒补全 ${upgrades.length} 笔账单的对方单位`);
          }
          return;
        }
        const clean = unique.map(({ _dedupKey: _drop, ...rest }) => rest);

        if (prefs.autoPostHighConfidence) {
          const high = clean.filter((d) => d.confidence >= 0.9);
          const low = clean.filter((d) => d.confidence < 0.9);
          if (high.length > 0) {
            const txRows: TransactionRecord[] = high.map((item) => ({
              id: makeLocalId('tx'),
              ownerId: 'local_device',
              type: item.type,
              amount: Math.round(Math.max(0.01, Number(item.amount) || 0.01) * 100) / 100,
              category: item.category.slice(0, 30),
              title: (item.title || item.category).slice(0, 80),
              date: /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : todayIso(),
              member: item.member.slice(0, 30),
              scope: item.scope,
              ledger: item.ledger.slice(0, 30),
              source: item.source,
              note: (item.note || '').slice(0, 300),
            }));
            setTransactions((prev) => [...txRows, ...prev]);
          }
          if (low.length > 0) {
            const pendRows: PendingItemRecord[] = low.map((item) => ({
              id: makeLocalId('pend'),
              ownerId: 'local_device',
              ...item,
              status: 'pending',
            }));
            setPendingItems((prev) => [...pendRows, ...prev]);
          }
          showToast(
            high.length > 0
              ? `已自动记入 ${high.length} 笔新账单${low.length > 0 ? `，${low.length} 笔待核实` : ''}`
              : `捕获 ${low.length} 笔新账单待核实`
          );
        } else {
          const pendRows: PendingItemRecord[] = clean.map((item) => ({
            id: makeLocalId('pend'),
            ownerId: 'local_device',
            ...item,
            status: 'pending',
          }));
          setPendingItems((prev) => [...pendRows, ...prev]);
          showToast(`自动捕获 ${pendRows.length} 笔新账单，点击待核实确认`);
        }
      } finally {
        globalSyncBusyRef.current = false;
      }
    };

    const checkShortcut = async () => {
      const sc = await consumePendingShortcut();
      if (!sc) return;
      if (sc === 'add') {
        setEditingTx(null);
        setEntryPrefill(null);
        setSheetOpen(true);
      } else if (sc === 'voice') {
        setVoiceOpen(true);
      } else if (sc === 'camera') {
        setPendingAutoLaunch('camera');
        setTab('pending');
      } else if (sc === 'pending') {
        setTab('pending');
      }
    };

    const initTimer = window.setTimeout(() => {
      checkShortcut();
      runGlobalSync();
    }, 700);
    const onResume = () => {
      if (document.visibilityState === 'visible') {
        checkShortcut();
        runGlobalSync();
      }
    };
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', onResume);
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') runGlobalSync();
    }, 10000);

    return () => {
      window.clearTimeout(initTimer);
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', onResume);
      window.clearInterval(poll);
    };
  }, [localMode]);

  // Apply large-text accessibility toggle on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings?.largeText) root.classList.add('large-text');
    else root.classList.remove('large-text');
  }, [settings?.largeText]);

  // Evaluate optional app lock once when settings first load (default 'off' skips lock completely)
  useEffect(() => {
    if (!settings || lockInitCheckedRef.current) return;
    lockInitCheckedRef.current = true;
    const needsLock = shouldRequireUnlockOnOpen(settings.appLockMode, settings.appLockPinHash);
    setUnlocked(!needsLock);
    if (!needsLock) setHasUnlockedOnce(true);
    if (isNativeAndroid()) {
      setAndroidNotifyQuickJump(Boolean(settings.notifyQuickJump));
    }
  }, [settings]);

  // Re-lock automatically when the user leaves the app, switches tasks, or locks the phone screen
  useEffect(() => {
    const markHidden = () => {
      if (hiddenAtRef.current === 0) {
        hiddenAtRef.current = Date.now();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        markHidden();
      } else if (document.visibilityState === 'visible') {
        const cur = settingsRef.current;
        const awayMs = hiddenAtRef.current > 0 ? Date.now() - hiddenAtRef.current : 0;
        hiddenAtRef.current = 0;
        if (
          cur &&
          awayMs >= 1000 &&
          shouldRequireUnlockOnOpen(cur.appLockMode, cur.appLockPinHash)
        ) {
          setUnlocked(false);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', markHidden);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', markHidden);
    };
  }, []);

  const handleLockNow = () => {
    const cur = settingsRef.current;
    if (!cur || !shouldRequireUnlockOnOpen(cur.appLockMode, cur.appLockPinHash)) return;
    setDetailTx(null);
    setSheetOpen(false);
    setVoiceOpen(false);
    setAccountsOpen(false);
    setGoalsOpen(false);
    setUnlocked(false);
  };

  // Sync current month overview to Android home screen widget (excluding transfers & hidden private vault)
  useEffect(() => {
    if (!localMode || !settings || !isNativeAndroid()) return;
    const curMonth = currentMonthKey();
    let income = 0;
    let expense = 0;
    for (const t of transactions) {
      if (!t.date.startsWith(curMonth)) continue;
      if (t.type === 'transfer') continue;
      if (settings.hidePrivateLedger && t.scope === 'private') continue;
      if (t.type === 'income') income += t.amount;
      else if (t.type === 'expense') expense += t.amount;
    }
    updateAndroidWidgetData({
      monthLabel: `${Number(curMonth.slice(5, 7))}月收支`,
      expense: Math.round(expense * 100) / 100,
      budget: Number(settings.monthlyBudget || 0),
      net: Math.round((income - expense) * 100) / 100,
    });
  }, [localMode, settings, transactions]);

  // Load or initialize household settings + subscribe to user's private collections (cloud mode)
  const uid = user?.uid;
  useEffect(() => {
    if (localMode || !db) return;
    if (!authReady || !uid) {
      setSettings(null);
      setTransactions([]);
      setPendingItems([]);
      setRecurring([]);
      setSummaries([]);
      return;
    }

    const firestore = db;
    let cancelled = false;
    const settingsRef = doc(firestore, 'users', uid, 'settings', 'main');

    async function initSettings() {
      try {
        const snap = await getDoc(settingsRef);
        if (cancelled) return;
        if (snap.exists()) {
          setSettings(snap.data() as HouseholdSettings);
        } else {
          const defaults = makeDefaultSettings(uid!);
          await setDoc(settingsRef, {
            ...defaults,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          if (!cancelled) setSettings(defaults);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `users/${uid}/settings/main`);
      }
    }

    initSettings();

    const txPath = `users/${uid}/transactions`;
    const unsubTx = onSnapshot(
      query(collection(firestore, txPath), where('ownerId', '==', uid), limit(600)),
      (snap) => {
        const rows: TransactionRecord[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<TransactionRecord, 'id'>),
          id: d.id,
        }));
        setTransactions(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, txPath)
    );

    const pendPath = `users/${uid}/pendingItems`;
    const unsubPend = onSnapshot(
      query(
        collection(firestore, pendPath),
        where('ownerId', '==', uid),
        where('status', '==', 'pending'),
        limit(100)
      ),
      (snap) => {
        const rows: PendingItemRecord[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<PendingItemRecord, 'id'>),
          id: d.id,
        }));
        setPendingItems(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, pendPath)
    );

    const recPath = `users/${uid}/recurring`;
    const unsubRec = onSnapshot(
      query(collection(firestore, recPath), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        const rows: RecurringBillRecord[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<RecurringBillRecord, 'id'>),
          id: d.id,
        }));
        setRecurring(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, recPath)
    );

    const sumPath = `users/${uid}/summaries`;
    const unsubSum = onSnapshot(
      query(collection(firestore, sumPath), where('ownerId', '==', uid), limit(40)),
      (snap) => {
        const rows: PeriodSummaryRecord[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<PeriodSummaryRecord, 'id'>),
          id: d.id,
        }));
        setSummaries(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, sumPath)
    );

    return () => {
      cancelled = true;
      unsubTx();
      unsubPend();
      unsubRec();
      unsubSum();
    };
  }, [localMode, authReady, uid]);

  const ownerId = localMode ? 'local_device' : uid || '';
  const activeSettings = settings || (ownerId ? makeDefaultSettings(ownerId) : null);

  const activeExpenseCats = useMemo(
    () => getActiveExpenseCategories(activeSettings || undefined),
    [activeSettings]
  );
  const activeIncomeCats = useMemo(
    () => getActiveIncomeCategories(activeSettings || undefined),
    [activeSettings]
  );
  const noteTemplates = useMemo(
    () => getNoteTemplates(activeSettings || undefined),
    [activeSettings]
  );
  const availableTags = useMemo(
    () => getAvailableTags(activeSettings || undefined),
    [activeSettings]
  );
  const visibleTransactions = useMemo(
    () =>
      activeSettings?.hidePrivateLedger
        ? transactions.filter((t) => t.scope !== 'private')
        : transactions,
    [transactions, activeSettings?.hidePrivateLedger]
  );
  const accountsNetWorth = useMemo(() => {
    if (accounts.length === 0) return null;
    return calculateNetWorth(accounts, transactions).netWorth;
  }, [accounts, transactions]);
  const backupReminder = useMemo(
    () => shouldRemindBackup(transactions.length),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions.length, backupTick]
  );

  const quickExpenseCats = useMemo(() => {
    const preset = FAMILY_TYPE_OPTIONS.find((o) => o.value === activeSettings?.familyType);
    const base = preset?.quickExpenseCats || ['买菜做饭', '坐车交通', '餐饮外卖', '日用百货'];
    const filtered = base.filter((c) => activeExpenseCats.includes(c));
    return filtered.length > 0 ? filtered : activeExpenseCats.slice(0, 4);
  }, [activeSettings?.familyType, activeExpenseCats]);

  const clearLoggedOutState = () => {
    try {
      localStorage.removeItem(LOGGED_OUT_KEY);
    } catch {
      // ignore
    }
    setLoggedOut(false);
    setUnlocked(true);
    setHasUnlockedOnce(true);
  };

  const handleUseLocal = (lockConfig?: InitialLockConfig) => {
    if (lockConfig) {
      const localDb = loadLocalDb();
      localDb.settings = {
        ...localDb.settings,
        appLockMode: lockConfig.mode,
        appLockPinHash: lockConfig.pinHash,
        appLockHint: lockConfig.hint,
        appLockRecoveryHash: lockConfig.recoveryHash,
      };
      saveLocalDb(localDb);
      lockInitCheckedRef.current = true;
    }
    clearLoggedOutState();
    setAppMode('local');
    setSavedAppMode('local');
  };

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
      clearLoggedOutState();
      setAppMode('cloud');
      setSavedAppMode('cloud');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : '登录未完成，请重试。');
    }
  };

  const handleSignOut = async () => {
    setDetailTx(null);
    setSheetOpen(false);
    setVoiceOpen(false);
    setAccountsOpen(false);
    setGoalsOpen(false);

    if (localMode) {
      try {
        localStorage.setItem(LOGGED_OUT_KEY, '1');
      } catch {
        // ignore
      }
      const minimized = await exitAndroidToDesktop();
      setLoggedOut(true);
      setUnlocked(false);
      if (!minimized) {
        showToast('已退出登录');
      }
      return;
    }
    await signOutUser();
    setAppMode(null);
    setSavedAppMode(null);
    setTab('home');
  };

  const handleResetLockViaRecovery = async (next: {
    mode: 'off' | 'pin';
    pinHash?: string;
    hint?: string;
    recoveryHash?: string;
  }) => {
    if (next.mode === 'off') {
      clearBiometricRegistration();
      await handleUpdateSettings({
        appLockMode: 'off',
        appLockPinHash: '',
        appLockHint: '',
        appLockRecoveryHash: '',
      });
      clearLoggedOutState();
      showToast('已通过恢复码关闭密码锁，全部账目已完整保留');
      return;
    }
    await handleUpdateSettings({
      appLockMode: 'pin',
      appLockPinHash: next.pinHash || '',
      appLockHint: next.hint || '',
      appLockRecoveryHash: next.recoveryHash || '',
    });
    clearLoggedOutState();
    showToast('已重设 4 位密码并保留全部账目');
  };

  const handleSwitchToPasswordless = async () => {
    clearBiometricRegistration();
    await handleUpdateSettings({
      appLockMode: 'off',
      appLockPinHash: '',
      appLockHint: '',
      appLockRecoveryHash: '',
    });
    clearLoggedOutState();
    showToast('已验证身份并改回免密登录，以后打开不再需要密码');
  };

  const handleWipeResetAll = async () => {
    wipeAllLocalLedgerStorage();
    clearBiometricRegistration();
    autoRecurringDoneRef.current = false;
    lockInitCheckedRef.current = false;
    setDetailTx(null);
    setSheetOpen(false);
    setVoiceOpen(false);
    setAccountsOpen(false);
    setGoalsOpen(false);
    setTransactions([]);
    setPendingItems([]);
    setRecurring([]);
    setSummaries([]);
    setAAGroups([]);
    setAccounts([]);
    setSavingsGoals([]);
    setSettings(null);
    setLoggedOut(false);
    setUnlocked(false);
    setHasUnlockedOnce(false);
    setTab('home');
    setAppMode(null);
    setSavedAppMode(null);
    showToast('已清空本机全部账目，软件已恢复初始状态');
  };

  const handleUpdateSettings = async (patch: Partial<HouseholdSettings>) => {
    if (!activeSettings) return;
    const merged: HouseholdSettings = { ...activeSettings, ...patch, ownerId };
    setSettings(merged);
    if (localMode || !uid || !db) return;
    const path = `users/${uid}/settings/main`;
    try {
      await updateDoc(doc(db, path), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleSaveTransaction = async (payload: {
    id?: string;
    type: EntryType;
    amount: number;
    category: string;
    title: string;
    date: string;
    member: string;
    scope: LedgerScope;
    ledger: string;
    note: string;
    reimburseStatus?: ReimburseStatus;
    fromAccountId?: string;
    toAccountId?: string;
    subCategory?: string;
    tags?: string[];
  }) => {
    const cleanStatus: ReimburseStatus | undefined =
      payload.reimburseStatus && payload.reimburseStatus !== 'none'
        ? payload.reimburseStatus
        : undefined;
    const cleanTags =
      Array.isArray(payload.tags) && payload.tags.length > 0
        ? payload.tags.slice(0, 8)
        : undefined;
    const extraFields = {
      ...(payload.fromAccountId ? { fromAccountId: payload.fromAccountId } : { fromAccountId: undefined }),
      ...(payload.toAccountId ? { toAccountId: payload.toAccountId } : { toAccountId: undefined }),
      ...(payload.subCategory ? { subCategory: payload.subCategory } : { subCategory: undefined }),
      ...(cleanTags ? { tags: cleanTags } : { tags: undefined }),
    };
    if (localMode) {
      if (payload.id) {
        setTransactions((prev) =>
          prev.map((t) =>
            t.id === payload.id
              ? {
                  ...t,
                  type: payload.type,
                  amount: payload.amount,
                  category: payload.category,
                  title: payload.title,
                  date: payload.date,
                  member: payload.member,
                  scope: payload.scope,
                  ledger: payload.ledger,
                  note: payload.note,
                  reimburseStatus: cleanStatus,
                  ...extraFields,
                }
              : t
          )
        );
        showToast('已更新流水记录');
      } else {
        const next: TransactionRecord = {
          id: makeLocalId('tx'),
          ownerId: 'local_device',
          type: payload.type,
          amount: payload.amount,
          category: payload.category,
          title: payload.title,
          date: payload.date,
          member: payload.member,
          scope: payload.scope,
          ledger: payload.ledger,
          source: 'manual',
          note: payload.note,
          ...(cleanStatus ? { reimburseStatus: cleanStatus } : {}),
          ...(payload.fromAccountId ? { fromAccountId: payload.fromAccountId } : {}),
          ...(payload.toAccountId ? { toAccountId: payload.toAccountId } : {}),
          ...(payload.subCategory ? { subCategory: payload.subCategory } : {}),
          ...(cleanTags ? { tags: cleanTags } : {}),
        };
        setTransactions((prev) => [next, ...prev]);
        setSelectedMonth(payload.date.slice(0, 7));
        showToast(payload.type === 'transfer' ? '已记入内部转账' : '已记入本机账本');
      }
      return;
    }

    if (!uid || !db) return;
    if (payload.id) {
      const path = `users/${uid}/transactions/${payload.id}`;
      try {
        await updateDoc(doc(db, path), {
          type: payload.type,
          amount: payload.amount,
          category: payload.category,
          title: payload.title,
          date: payload.date,
          member: payload.member,
          scope: payload.scope,
          ledger: payload.ledger,
          note: payload.note,
          updatedAt: serverTimestamp(),
        });
        showToast('已更新流水记录');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    } else {
      const path = `users/${uid}/transactions`;
      try {
        await addDoc(collection(db, path), {
          ownerId: uid,
          type: payload.type,
          amount: payload.amount,
          category: payload.category,
          title: payload.title,
          date: payload.date,
          member: payload.member,
          scope: payload.scope,
          ledger: payload.ledger,
          source: 'manual',
          note: payload.note,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setSelectedMonth(payload.date.slice(0, 7));
        showToast('已记入账本');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    }
  };

  const handleDeleteTransaction = async (id: string) => {
    if (localMode) {
      setTransactions((prev) => prev.filter((t) => t.id !== id));
      showToast('已删除该笔记录');
      return;
    }
    if (!uid || !db) return;
    const path = `users/${uid}/transactions/${id}`;
    try {
      await deleteDoc(doc(db, path));
      showToast('已删除该笔记录');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleQuickSettleReimburse = async (tx: TransactionRecord) => {
    const nextStatus: ReimburseStatus =
      tx.reimburseStatus === 'lent_pending' ? 'lent_done' : 'reimburse_done';
    setTransactions((prev) =>
      prev.map((t) => (t.id === tx.id ? { ...t, reimburseStatus: nextStatus } : t))
    );
    showToast(nextStatus === 'lent_done' ? '已标记为已收回' : '已标记为已报销');
  };

  const handleVoiceDirectSave = async (draft: VoiceParsedResult) => {
    await handleSaveTransaction({
      type: draft.type,
      amount: draft.amount,
      category: draft.category,
      title: draft.category,
      date: draft.date,
      member: draft.member,
      scope: draft.scope,
      ledger: activeSettings?.ledgers[0] || '日常家庭账',
      note: draft.note,
    });
  };

  const handleVoiceBatchSave = async (drafts: VoiceParsedResult[]) => {
    if (drafts.length === 0) return;
    const defaultLedger = activeSettings?.ledgers[0] || '日常家庭账';
    let totalExpense = 0;
    let totalIncome = 0;
    for (const d of drafts) {
      if (d.type === 'income') totalIncome += d.amount;
      else totalExpense += d.amount;
    }
    totalExpense = Math.round(totalExpense * 100) / 100;
    totalIncome = Math.round(totalIncome * 100) / 100;

    if (localMode) {
      const records: TransactionRecord[] = drafts.map((d) => ({
        id: makeLocalId('tx'),
        ownerId: 'local_device',
        type: d.type,
        amount: d.amount,
        category: d.category,
        title: d.category,
        date: d.date,
        member: d.member,
        scope: d.scope,
        ledger: defaultLedger,
        source: 'manual',
        note: d.note,
      }));
      setTransactions((prev) => [...records, ...prev]);
      setSelectedMonth(drafts[0].date.slice(0, 7));
    } else if (uid && db) {
      const path = `users/${uid}/transactions`;
      try {
        const batch = writeBatch(db);
        for (const d of drafts) {
          const ref = doc(collection(db, path));
          batch.set(ref, {
            ownerId: uid,
            type: d.type,
            amount: d.amount,
            category: d.category,
            title: d.category,
            date: d.date,
            member: d.member,
            scope: d.scope,
            ledger: defaultLedger,
            source: 'manual',
            note: d.note,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        setSelectedMonth(drafts[0].date.slice(0, 7));
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
        return;
      }
    }

    if (totalIncome > 0 && totalExpense > 0) {
      showToast(
        `已记入 ${drafts.length} 笔账单（收入 ${formatMoney(totalIncome)}，支出 ${formatMoney(totalExpense)}）`
      );
    } else if (totalIncome > 0) {
      showToast(`已记入 ${drafts.length} 笔收入，共 ${formatMoney(totalIncome)}`);
    } else {
      showToast(`已记入 ${drafts.length} 笔支出，共 ${formatMoney(totalExpense)}`);
    }
  };

  const handleRestoreFullBackup = async (payload: FullBackupPayload, mode: 'replace' | 'merge') => {
    restoreAuxBackupStores(payload, mode);
    setAAGroups(loadAAGroups());
    setAccounts(loadAccounts());
    setSavingsGoals(loadSavingsGoals());

    if (mode === 'replace') {
      if (payload.settings) {
        setSettings({ ...payload.settings, ownerId: 'local_device' });
      }
      setTransactions(payload.transactions || []);
      setPendingItems((payload.pendingItems || []).filter((p) => p.status === 'pending'));
      setRecurring(payload.recurring || []);
      setSummaries(payload.summaries || []);
      return;
    }

    const mergeById = <T extends { id: string }>(cur: T[], inc: T[]): T[] => {
      const map = new Map<string, T>();
      for (const item of cur) map.set(item.id, item);
      for (const item of inc) if (!map.has(item.id)) map.set(item.id, item);
      return Array.from(map.values());
    };
    setTransactions((prev) => mergeById(prev, payload.transactions || []));
    setPendingItems((prev) =>
      mergeById(
        prev,
        (payload.pendingItems || []).filter((p) => p.status === 'pending')
      )
    );
    setRecurring((prev) => mergeById(prev, payload.recurring || []));
    setSummaries((prev) => mergeById(prev, payload.summaries || []));
  };

  const handleBatchDeleteTransactions = async (ids: string[]) => {
    if (ids.length === 0) return;
    if (localMode) {
      const dropSet = new Set(ids);
      setTransactions((prev) => prev.filter((t) => !dropSet.has(t.id)));
      showToast(`已删除 ${ids.length} 笔记录`);
      return;
    }
    if (!uid || !db) return;
    try {
      for (let i = 0; i < ids.length; i += 400) {
        const batch = writeBatch(db);
        const chunk = ids.slice(i, i + 400);
        for (const id of chunk) {
          batch.delete(doc(db, 'users', uid, 'transactions', id));
        }
        await batch.commit();
      }
      showToast(`已删除 ${ids.length} 笔记录`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}/transactions`);
    }
  };

  const handleAddPendingItems = async (
    items: Array<{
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
    }>
  ) => {
    if (items.length === 0) return;
    if (localMode) {
      const created: PendingItemRecord[] = items.slice(0, 30).map((item) => ({
        id: makeLocalId('pend'),
        ownerId: 'local_device',
        ...item,
        status: 'pending',
      }));
      setPendingItems((prev) => [...created, ...prev]);
      return;
    }

    if (!uid || !db) return;
    const path = `users/${uid}/pendingItems`;
    try {
      const batch = writeBatch(db);
      for (const item of items.slice(0, 30)) {
        const ref = doc(collection(db, path));
        batch.set(ref, {
          ownerId: uid,
          type: item.type,
          amount: item.amount,
          category: item.category.slice(0, 30),
          title: item.title.slice(0, 80),
          date: item.date,
          member: item.member.slice(0, 30),
          scope: item.scope,
          ledger: item.ledger.slice(0, 30),
          source: item.source,
          note: item.note.slice(0, 300),
          rawText: item.rawText.slice(0, 600),
          status: 'pending',
          confidence: item.confidence,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  const handleDirectPostItems = async (
    items: Array<{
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
    }>
  ) => {
    if (items.length === 0) return;
    if (localMode) {
      const created: TransactionRecord[] = items.slice(0, 30).map((item) => ({
        id: makeLocalId('tx'),
        ownerId: 'local_device',
        type: item.type,
        amount: Math.round(Math.max(0.01, Number(item.amount) || 0.01) * 100) / 100,
        category: item.category.slice(0, 30),
        title: (item.title || item.category).slice(0, 80),
        date: /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : todayIso(),
        member: item.member.slice(0, 30),
        scope: item.scope,
        ledger: item.ledger.slice(0, 30),
        source: item.source,
        note: (item.note || '').slice(0, 300),
      }));
      setTransactions((prev) => [...created, ...prev]);
      showToast(`已自动入账 ${created.length} 笔账单`);
      return;
    }

    if (!uid || !db) return;
    const path = `users/${uid}/transactions`;
    try {
      const batch = writeBatch(db);
      for (const item of items.slice(0, 30)) {
        const ref = doc(collection(db, path));
        batch.set(ref, {
          ownerId: uid,
          type: item.type,
          amount: Math.round(Math.max(0.01, Number(item.amount) || 0.01) * 100) / 100,
          category: item.category.slice(0, 30),
          title: (item.title || item.category).slice(0, 80),
          date: /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : todayIso(),
          member: item.member.slice(0, 30),
          scope: item.scope,
          ledger: item.ledger.slice(0, 30),
          source: item.source,
          note: (item.note || '').slice(0, 300),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      showToast(`已自动入账 ${items.slice(0, 30).length} 笔账单`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  const handleApplyDedupUpgrades = async (upgrades: DedupUpgrade[]) => {
    if (upgrades.length === 0) return;
    if (localMode) {
      const pendingPatchMap = new Map(
        upgrades.filter((u) => u.targetType === 'pending').map((u) => [u.id, u.patch])
      );
      const txPatchMap = new Map(
        upgrades.filter((u) => u.targetType === 'transaction').map((u) => [u.id, u.patch])
      );
      if (pendingPatchMap.size > 0) {
        setPendingItems((prev) =>
          prev.map((item) => {
            const p = pendingPatchMap.get(item.id);
            if (!p) return item;
            return {
              ...item,
              ...(p.source ? { source: p.source } : {}),
              note: p.note.slice(0, 300),
              ...(p.rawText ? { rawText: p.rawText.slice(0, 600) } : {}),
              ...(p.confidence !== undefined ? { confidence: p.confidence } : {}),
            };
          })
        );
      }
      if (txPatchMap.size > 0) {
        setTransactions((prev) =>
          prev.map((item) => {
            const p = txPatchMap.get(item.id);
            if (!p) return item;
            return {
              ...item,
              ...(p.source ? { source: p.source } : {}),
              note: p.note.slice(0, 300),
            };
          })
        );
      }
      return;
    }

    if (!uid || !db) return;
    try {
      const batch = writeBatch(db);
      for (const u of upgrades.slice(0, 40)) {
        const colName = u.targetType === 'pending' ? 'pendingItems' : 'transactions';
        const ref = doc(db, 'users', uid, colName, u.id);
        const payload: Record<string, unknown> = {
          note: u.patch.note.slice(0, 300),
          updatedAt: serverTimestamp(),
        };
        if (u.patch.source) payload.source = u.patch.source;
        if (u.targetType === 'pending') {
          if (u.patch.rawText) payload.rawText = u.patch.rawText.slice(0, 600);
          if (u.patch.confidence !== undefined) payload.confidence = u.patch.confidence;
        }
        batch.update(ref, payload);
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
    }
  };

  const handleConfirmPending = async (
    item: PendingItemRecord,
    updates: Partial<PendingItemRecord>
  ) => {
    const merged = { ...item, ...updates };
    const cleanAmount = Math.round(Math.max(0.01, Number(merged.amount) || item.amount) * 100) / 100;
    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(merged.date) ? merged.date : todayIso();

    if (localMode) {
      const tx: TransactionRecord = {
        id: makeLocalId('tx'),
        ownerId: 'local_device',
        type: merged.type,
        amount: cleanAmount,
        category: merged.category.slice(0, 30),
        title: (merged.title || merged.category).slice(0, 80),
        date: safeDate,
        member: merged.member.slice(0, 30),
        scope: merged.scope,
        ledger: merged.ledger.slice(0, 30),
        source: item.source,
        note: (merged.note || '').slice(0, 300),
      };
      setTransactions((prev) => [tx, ...prev]);
      setPendingItems((prev) => prev.filter((p) => p.id !== item.id));
      showToast('已核实并记入家庭流水');
      return;
    }

    if (!uid || !db) return;
    const pendRef = doc(db, 'users', uid, 'pendingItems', item.id);
    const txRef = doc(collection(db, 'users', uid, 'transactions'));
    try {
      const batch = writeBatch(db);
      batch.set(txRef, {
        ownerId: uid,
        type: merged.type,
        amount: cleanAmount,
        category: merged.category.slice(0, 30),
        title: (merged.title || merged.category).slice(0, 80),
        date: safeDate,
        member: merged.member.slice(0, 30),
        scope: merged.scope,
        ledger: merged.ledger.slice(0, 30),
        source: item.source,
        note: (merged.note || '').slice(0, 300),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(pendRef, {
        type: merged.type,
        amount: cleanAmount,
        category: merged.category.slice(0, 30),
        title: (merged.title || merged.category).slice(0, 80),
        date: safeDate,
        member: merged.member.slice(0, 30),
        scope: merged.scope,
        ledger: merged.ledger.slice(0, 30),
        note: (merged.note || '').slice(0, 300),
        status: 'confirmed',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      showToast('已核实并记入家庭流水');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/pendingItems/${item.id}`);
    }
  };

  const handleIgnorePending = async (item: PendingItemRecord) => {
    if (localMode) {
      setPendingItems((prev) => prev.filter((p) => p.id !== item.id));
      showToast('已忽略该条通知');
      return;
    }
    if (!uid || !db) return;
    const path = `users/${uid}/pendingItems/${item.id}`;
    try {
      await updateDoc(doc(db, path), {
        status: 'ignored',
        updatedAt: serverTimestamp(),
      });
      showToast('已忽略该条通知');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleBatchConfirmAll = async () => {
    if (pendingItems.length === 0) return;
    if (localMode) {
      const created: TransactionRecord[] = pendingItems.map((item) => ({
        id: makeLocalId('tx'),
        ownerId: 'local_device',
        type: item.type,
        amount: item.amount,
        category: item.category,
        title: item.title,
        date: /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : todayIso(),
        member: item.member,
        scope: item.scope,
        ledger: item.ledger,
        source: item.source,
        note: item.note,
      }));
      setTransactions((prev) => [...created, ...prev]);
      setPendingItems([]);
      showToast(`已批量确认 ${created.length} 笔账单`);
      return;
    }
    if (!uid || !db) return;
    try {
      const batch = writeBatch(db);
      for (const item of pendingItems.slice(0, 50)) {
        const txRef = doc(collection(db, 'users', uid, 'transactions'));
        const pendRef = doc(db, 'users', uid, 'pendingItems', item.id);
        batch.set(txRef, {
          ownerId: uid,
          type: item.type,
          amount: item.amount,
          category: item.category,
          title: item.title,
          date: item.date,
          member: item.member,
          scope: item.scope,
          ledger: item.ledger,
          source: item.source,
          note: item.note,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.update(pendRef, {
          status: 'confirmed',
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      showToast(`已批量确认 ${pendingItems.length} 笔账单`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/pendingItems`);
    }
  };

  const handleAddRecurring = async (bill: {
    type: EntryType;
    amount: number;
    category: string;
    title: string;
    dayOfMonth: number;
    member: string;
    scope: LedgerScope;
    ledger: string;
    note: string;
    autoPost?: boolean;
  }) => {
    if (localMode) {
      const created: RecurringBillRecord = {
        id: makeLocalId('rec'),
        ownerId: 'local_device',
        ...bill,
        lastPostedMonth: '',
        active: true,
      };
      setRecurring((prev) => [...prev, created]);
      return;
    }
    if (!uid || !db) return;
    const path = `users/${uid}/recurring`;
    try {
      await addDoc(collection(db, path), {
        ownerId: uid,
        ...bill,
        lastPostedMonth: '',
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleDeleteRecurring = async (id: string) => {
    if (localMode) {
      setRecurring((prev) => prev.filter((r) => r.id !== id));
      showToast('已删除固定项');
      return;
    }
    if (!uid || !db) return;
    const path = `users/${uid}/recurring/${id}`;
    try {
      await deleteDoc(doc(db, path));
      showToast('已删除固定项');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handlePostRecurring = async (bill: RecurringBillRecord) => {
    const monthKey = selectedMonth || currentMonthKey();
    const postDate = clampDayToMonth(monthKey, bill.dayOfMonth);

    if (localMode) {
      const tx: TransactionRecord = {
        id: makeLocalId('tx'),
        ownerId: 'local_device',
        type: bill.type,
        amount: bill.amount,
        category: bill.category,
        title: bill.title,
        date: postDate,
        member: bill.member,
        scope: bill.scope,
        ledger: bill.ledger,
        source: 'recurring',
        note: bill.note,
      };
      setTransactions((prev) => [tx, ...prev]);
      setRecurring((prev) =>
        prev.map((r) => (r.id === bill.id ? { ...r, lastPostedMonth: monthKey } : r))
      );
      showToast(`已记入本月：${bill.title}`);
      return;
    }

    if (!uid || !db) return;
    try {
      const batch = writeBatch(db);
      const txRef = doc(collection(db, 'users', uid, 'transactions'));
      batch.set(txRef, {
        ownerId: uid,
        type: bill.type,
        amount: bill.amount,
        category: bill.category,
        title: bill.title,
        date: postDate,
        member: bill.member,
        scope: bill.scope,
        ledger: bill.ledger,
        source: 'recurring',
        note: bill.note,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', uid, 'recurring', bill.id), {
        lastPostedMonth: monthKey,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      showToast(`已记入本月：${bill.title}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/recurring/${bill.id}`);
    }
  };

  const handleSaveSummary = async (payload: {
    periodKey: string;
    periodType: SummaryPeriodType;
    headline: string;
    overview: string;
    highlights: string[];
    suggestions: string[];
  }) => {
    const id = sanitizeId(payload.periodKey);
    if (localMode) {
      const record: PeriodSummaryRecord = {
        id,
        ownerId: 'local_device',
        periodKey: id,
        periodType: payload.periodType,
        headline: payload.headline,
        overview: payload.overview,
        highlights: payload.highlights,
        suggestions: payload.suggestions,
      };
      setSummaries((prev) => [...prev.filter((s) => s.id !== id), record]);
      showToast('复盘小结已保存');
      return;
    }

    if (!uid || !db) return;
    const ref = doc(db, 'users', uid, 'summaries', id);
    const exists = summaries.some((s) => s.id === id);
    try {
      if (exists) {
        await updateDoc(ref, {
          headline: payload.headline,
          overview: payload.overview,
          highlights: payload.highlights,
          suggestions: payload.suggestions,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: uid,
          periodKey: id,
          periodType: payload.periodType,
          headline: payload.headline,
          overview: payload.overview,
          highlights: payload.highlights,
          suggestions: payload.suggestions,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast('复盘小结已保存');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/summaries/${id}`);
    }
  };

  const handleSeedDemo = async () => {
    if (!activeSettings || activeSettings.demoSeeded) return;
    const now = new Date();
    const seed = buildDemoSeedData(ownerId || 'local_device', now.getFullYear(), now.getMonth());

    if (localMode) {
      const txs: TransactionRecord[] = seed.transactions.map((t) => ({
        id: makeLocalId('tx'),
        ownerId: 'local_device',
        ...t,
      }));
      const pends: PendingItemRecord[] = seed.pendingItems.map((p) => ({
        id: makeLocalId('pend'),
        ownerId: 'local_device',
        ...p,
      }));
      const recs: RecurringBillRecord[] = seed.recurring.map((r) => ({
        id: makeLocalId('rec'),
        ownerId: 'local_device',
        ...r,
      }));
      setTransactions((prev) => [...txs, ...prev]);
      setPendingItems((prev) => [...pends, ...prev]);
      setRecurring((prev) => [...recs, ...prev]);
      setSettings({ ...activeSettings, demoSeeded: true });
      showToast('已载入示例家庭全年流水与待核实账单');
      return;
    }

    if (!uid || !db) return;
    try {
      const batch = writeBatch(db);
      for (const tx of seed.transactions) {
        const ref = doc(collection(db, 'users', uid, 'transactions'));
        batch.set(ref, {
          ownerId: uid,
          ...tx,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const p of seed.pendingItems) {
        const ref = doc(collection(db, 'users', uid, 'pendingItems'));
        batch.set(ref, {
          ownerId: uid,
          ...p,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const r of seed.recurring) {
        const ref = doc(collection(db, 'users', uid, 'recurring'));
        batch.set(ref, {
          ownerId: uid,
          ...r,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      batch.update(doc(db, 'users', uid, 'settings', 'main'), {
        demoSeeded: true,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setSettings({ ...activeSettings, demoSeeded: true });
      showToast('已载入示例家庭全年流水与待核实账单');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F6F3] flex items-center justify-center">
        <p className="text-sm text-[#5D6963]">正在准备家流水 {APP_VERSION}…</p>
      </div>
    );
  }

  if ((!localMode && !user) || !activeSettings) {
    return (
      <WelcomeScreen
        onSignIn={handleSignIn}
        onUseLocal={handleUseLocal}
        isNativeApp={isNativeApp}
        error={authError}
      />
    );
  }

  if (showWelcomeIntro) {
    return (
      <WelcomeScreen
        isPreview
        onSignIn={handleSignIn}
        onUseLocal={handleUseLocal}
        onBackToHome={() => setShowWelcomeIntro(false)}
        onJumpTab={(nextTab) => {
          setShowWelcomeIntro(false);
          setTab(nextTab);
        }}
        isNativeApp={isNativeApp}
        error={authError}
      />
    );
  }

  const isAppLocked = Boolean(
    settings &&
      (loggedOut ||
        (!unlocked && shouldRequireUnlockOnOpen(settings.appLockMode, settings.appLockPinHash)))
  );

  // On cold start or after explicit Exit, avoid mounting sensitive ledger DOM until unlocked/entered
  if (isAppLocked && (!hasUnlockedOnce || loggedOut) && settings) {
    return (
      <AppLockGate
        mode={settings.appLockMode || 'off'}
        pinHash={settings.appLockPinHash}
        hint={settings.appLockHint}
        recoveryHash={settings.appLockRecoveryHash}
        householdName={settings.householdName}
        isLoggedOut={loggedOut}
        onUnlock={clearLoggedOutState}
        onEnablePinAndUnlock={async (pinHash, hint, recoveryHash) => {
          await handleUpdateSettings({
            appLockMode: 'pin',
            appLockPinHash: pinHash,
            appLockHint: hint,
            appLockRecoveryHash: recoveryHash,
          });
          clearLoggedOutState();
          showToast('已启用 4 位数字密码锁');
        }}
        onResetLockViaRecovery={handleResetLockViaRecovery}
        onSwitchToPasswordless={handleSwitchToPasswordless}
        onWipeResetAll={localMode ? handleWipeResetAll : undefined}
      />
    );
  }

  const subTabTitle: Partial<Record<AppTab, string>> = {
    ledger: '流水明细',
    aa: 'AA清账',
    pending: '自动记账',
    analytics: '统计复盘',
    settings: '家庭设置',
  };

  return (
    <div className="min-h-screen bg-[#DCE4DC] text-[#16211C] flex justify-center">
      <div className="w-full max-w-[460px] min-h-screen bg-[#EAEFE9] flex flex-col relative sm:shadow-[0_0_48px_-12px_rgba(22,33,28,0.22)]">
        {tab !== 'home' && (
          <header className="sticky top-0 z-30 h-14 bg-white border-b border-[#CBD5CC] no-print">
            <div className="h-full px-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-1 min-w-0">
                <button
                  type="button"
                  onClick={() => setTab('home')}
                  aria-label="返回首页"
                  className="min-h-[40px] min-w-[36px] flex items-center justify-center rounded-xl text-[#3E4944] hover:bg-[#F1F4F0] cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <span className="text-base font-bold tracking-tight text-[#16211C] truncate">
                  {subTabTitle[tab] || '家流水'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => handleUpdateSettings({ hideAmounts: !activeSettings.hideAmounts })}
                aria-label={activeSettings.hideAmounts ? '显示金额' : '隐藏金额'}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#5D6963] hover:bg-[#F1F4F0] cursor-pointer"
              >
                {activeSettings.hideAmounts ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
          </header>
        )}

        <main className="flex-1 w-full px-4 pt-4 pb-24">
          {tab === 'home' && (
            <HomeView
              transactions={visibleTransactions}
              pendingCount={pendingItems.length}
              aaGroupCount={aaGroups.length}
              aaUnsettledCount={aaUnsettledCount}
              settings={activeSettings}
              selectedMonth={selectedMonth}
              accountsNetWorth={accountsNetWorth}
              savingsGoalsCount={savingsGoals.length}
              backupReminder={backupReminder}
              onDismissBackupReminder={() => {
                dismissBackupReminder(7);
                setBackupTick((n) => n + 1);
              }}
              onChangeMonth={setSelectedMonth}
              onToggleHideAmounts={() =>
                handleUpdateSettings({ hideAmounts: !activeSettings.hideAmounts })
              }
              onToggleHidePrivate={() => {
                const next = !activeSettings.hidePrivateLedger;
                handleUpdateSettings({ hidePrivateLedger: next });
                showToast(next ? '已隐藏“个人自用”小金库账目' : '已恢复显示全部账目');
              }}
              onSearchJump={(q) => {
                setLedgerSearchSeed(q);
                setTab('ledger');
              }}
              onAddNew={() => {
                setEditingTx(null);
                setEntryPrefill(null);
                setSheetOpen(true);
              }}
              onOpenVoice={() => setVoiceOpen(true)}
              onOpenAccounts={() => setAccountsOpen(true)}
              onOpenGoals={() => setGoalsOpen(true)}
              onEdit={(tx) => setDetailTx(tx)}
              onOpenLedger={() => setTab('ledger')}
              onOpenPending={() => setTab('pending')}
              onOpenAA={() => setTab('aa')}
              onOpenAnalytics={() => setTab('analytics')}
              onOpenSettings={() => {
                setSettingsInitialSection('hub');
                setTab('settings');
              }}
              onOpenRecurring={() => {
                setSettingsInitialSection('recurring');
                setTab('settings');
              }}
              onOpenBackup={() => {
                setSettingsInitialSection('backup');
                setTab('settings');
              }}
              onLockNow={handleLockNow}
              onSignOut={handleSignOut}
              onOpenFeatureIntro={() => setShowWelcomeIntro(true)}
              onQuickCamera={() => {
                setPendingAutoLaunch('camera');
                setTab('pending');
              }}
              onQuickGallery={() => {
                setPendingAutoLaunch('photos');
                setTab('pending');
              }}
              onSeedDemo={handleSeedDemo}
            />
          )}

          {tab === 'ledger' && (
            <TransactionListView
              transactions={visibleTransactions}
              recurring={recurring}
              pendingCount={pendingItems.length}
              settings={activeSettings}
              selectedMonth={selectedMonth}
              initialSearch={ledgerSearchSeed}
              onClearInitialSearch={() => setLedgerSearchSeed('')}
              onChangeMonth={setSelectedMonth}
              onAddNew={() => {
                setEditingTx(null);
                setEntryPrefill(null);
                setSheetOpen(true);
              }}
              onEdit={(tx) => {
                setEditingTx(tx);
                setEntryPrefill(null);
                setSheetOpen(true);
              }}
              onDelete={handleDeleteTransaction}
              onBatchDelete={handleBatchDeleteTransactions}
              onOpenPending={() => setTab('pending')}
              onOpenAnalytics={() => setTab('analytics')}
              onPostRecurring={handlePostRecurring}
              onSeedDemo={handleSeedDemo}
              onQuickSettleReimburse={handleQuickSettleReimburse}
            />
          )}

          {tab === 'aa' && (
            <GroupSplitView
              groups={aaGroups}
              pendingItems={pendingItems}
              localMode={localMode}
              hideAmounts={activeSettings.hideAmounts}
              onChangeGroups={setAAGroups}
              onIgnorePending={handleIgnorePending}
              onOpenAutoCapturePage={() => setTab('pending')}
              onToast={showToast}
            />
          )}

          {tab === 'pending' && (
            <PendingInboxView
              pendingItems={pendingItems}
              transactions={transactions}
              settings={activeSettings}
              localMode={localMode}
              autoLaunchMode={pendingAutoLaunch}
              onClearAutoLaunch={() => setPendingAutoLaunch(null)}
              onAddPendingItems={handleAddPendingItems}
              onDirectPostItems={handleDirectPostItems}
              onConfirmItem={handleConfirmPending}
              onIgnoreItem={handleIgnorePending}
              onDeleteTransaction={handleDeleteTransaction}
              onBatchConfirmAll={handleBatchConfirmAll}
              onApplyDedupUpgrades={handleApplyDedupUpgrades}
            />
          )}

          {tab === 'analytics' && (
            <AnalyticsView
              transactions={visibleTransactions}
              summaries={summaries}
              settings={activeSettings}
              localMode={localMode}
              onOpenAccounts={() => setAccountsOpen(true)}
              onSaveSummary={handleSaveSummary}
            />
          )}

          {tab === 'settings' && (
            <SettingsView
              userEmail={localMode ? '本机离线存储（免费免登录）' : user?.email || ''}
              userName={localMode ? activeSettings.householdName : user?.displayName || ''}
              settings={activeSettings}
              transactions={transactions}
              pendingItems={pendingItems}
              summaries={summaries}
              recurring={recurring}
              localMode={localMode}
              onUpdateSettings={handleUpdateSettings}
              onAddRecurring={handleAddRecurring}
              onDeleteRecurring={handleDeleteRecurring}
              onPostRecurring={handlePostRecurring}
              onSeedDemo={handleSeedDemo}
              onSignOut={handleSignOut}
              onOpenAccounts={() => setAccountsOpen(true)}
              onOpenGoals={() => setGoalsOpen(true)}
              savingsGoalsCount={savingsGoals.length}
              onRestoreFullBackup={localMode ? handleRestoreFullBackup : undefined}
              onBackupCompleted={() => setBackupTick((n) => n + 1)}
              initialSection={settingsInitialSection}
              onConsumeInitialSection={() => setSettingsInitialSection(null)}
              onLockNow={handleLockNow}
            />
          )}
        </main>

        <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[460px] z-40 bg-white border-t border-[#CBD5CC] shadow-[0_-4px_16px_-10px_rgba(22,33,28,0.16)] pb-safe no-print">
          <div className="grid grid-cols-5 items-center h-[60px]">
            <button
              type="button"
              onClick={() => setTab('home')}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer whitespace-nowrap ${
                tab === 'home' ? 'text-[#1B6B50]' : 'text-[#5D6963]'
              }`}
            >
              <Home className="w-5 h-5" />
              <span className="text-[11px] font-medium">首页</span>
            </button>

            <button
              type="button"
              onClick={() => setTab('ledger')}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer whitespace-nowrap ${
                tab === 'ledger' ? 'text-[#1B6B50]' : 'text-[#5D6963]'
              }`}
            >
              <BookOpen className="w-5 h-5" />
              <span className="text-[11px] font-medium">流水</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingTx(null);
                setEntryPrefill(null);
                setSheetOpen(true);
              }}
              aria-label="记一笔"
              className="flex flex-col items-center justify-center cursor-pointer"
            >
              <span className="w-11 h-11 rounded-2xl bg-[#1B6B50] text-white flex items-center justify-center shadow-md active:scale-95 transition-transform">
                <Plus className="w-6 h-6" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTab('aa')}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer whitespace-nowrap ${
                tab === 'aa' ? 'text-[#1B6B50]' : 'text-[#5D6963]'
              }`}
            >
              <Users className="w-5 h-5" />
              <span className="text-[11px] font-medium">
                AA清账
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSettingsInitialSection('hub');
                setTab('settings');
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer whitespace-nowrap ${
                tab === 'settings' ? 'text-[#1B6B50]' : 'text-[#5D6963]'
              }`}
            >
              <Settings className="w-5 h-5" />
              <span className="text-[11px] font-medium">我的</span>
            </button>
          </div>
        </nav>

        <TransactionDetailModal
          transaction={detailTx}
          settings={activeSettings}
          onClose={() => setDetailTx(null)}
          onEdit={(tx) => {
            setDetailTx(null);
            setEditingTx(tx);
            setEntryPrefill(null);
            setSheetOpen(true);
          }}
        />

        <LedgerEntrySheet
          open={sheetOpen}
          editing={editingTx}
          initialDraft={entryPrefill}
          members={activeSettings.members}
          ledgers={activeSettings.ledgers}
          quickExpenseCats={quickExpenseCats}
          expenseCategories={activeExpenseCats}
          incomeCategories={activeIncomeCats}
          noteTemplates={noteTemplates}
          availableTags={availableTags}
          customSubCategories={activeSettings.customSubCategories}
          accounts={accounts}
          defaultLedger={activeSettings.ledgers[0]}
          onClose={() => {
            setSheetOpen(false);
            setEditingTx(null);
            setEntryPrefill(null);
          }}
          onOpenVoice={() => {
            setSheetOpen(false);
            setVoiceOpen(true);
          }}
          onSave={handleSaveTransaction}
          onDelete={handleDeleteTransaction}
        />

        <AccountsModal
          open={accountsOpen}
          onClose={() => setAccountsOpen(false)}
          accounts={accounts}
          transactions={transactions}
          onChangeAccounts={setAccounts}
          onToast={showToast}
        />

        <SavingsGoalsModal
          open={goalsOpen}
          onClose={() => setGoalsOpen(false)}
          goals={savingsGoals}
          hideAmounts={activeSettings.hideAmounts}
          onChangeGoals={setSavingsGoals}
          onToast={showToast}
        />

        <QuickVoiceModal
          open={voiceOpen}
          onClose={() => setVoiceOpen(false)}
          members={activeSettings.members}
          onPrefillEntry={(draft) => {
            setEditingTx(null);
            setEntryPrefill(draft);
            setSheetOpen(true);
          }}
          onDirectSave={handleVoiceDirectSave}
          onDirectSaveBatch={handleVoiceBatchSave}
          onToast={showToast}
        />

        {toast && (
          <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-[#17201C] text-white text-xs font-medium shadow-lg whitespace-nowrap no-print">
            {toast}
          </div>
        )}

        {isAppLocked && settings && (
          <AppLockGate
            mode={settings.appLockMode || 'off'}
            pinHash={settings.appLockPinHash}
            hint={settings.appLockHint}
            recoveryHash={settings.appLockRecoveryHash}
            householdName={settings.householdName}
            isLoggedOut={loggedOut}
            onUnlock={clearLoggedOutState}
            onEnablePinAndUnlock={async (pinHash, hint, recoveryHash) => {
              await handleUpdateSettings({
                appLockMode: 'pin',
                appLockPinHash: pinHash,
                appLockHint: hint,
                appLockRecoveryHash: recoveryHash,
              });
              clearLoggedOutState();
              showToast('已启用 4 位数字密码锁');
            }}
            onResetLockViaRecovery={handleResetLockViaRecovery}
            onSwitchToPasswordless={handleSwitchToPasswordless}
            onWipeResetAll={localMode ? handleWipeResetAll : undefined}
          />
        )}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LedgerApp />
    </ErrorBoundary>
  );
}
