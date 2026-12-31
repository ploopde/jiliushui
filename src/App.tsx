import { useEffect, useMemo, useState } from 'react';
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
  BarChart3,
  BookOpen,
  Eye,
  EyeOff,
  Inbox,
  Plus,
  Settings,
} from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
  testConnection,
} from './lib/firebase';
import {
  AppTab,
  EntrySource,
  EntryType,
  HouseholdSettings,
  LedgerScope,
  PendingItemRecord,
  PeriodSummaryRecord,
  RecurringBillRecord,
  SummaryPeriodType,
  TransactionRecord,
} from './types';
import { buildDemoSeedData, FAMILY_TYPE_OPTIONS } from './constants';
import { currentMonthKey, sanitizeId, todayIso } from './lib/format';
import { ErrorBoundary } from './components/ErrorBoundary';
import { WelcomeScreen } from './components/WelcomeScreen';
import { TransactionListView } from './components/TransactionListView';
import { PendingInboxView } from './components/PendingInboxView';
import { AnalyticsView } from './components/AnalyticsView';
import { SettingsView } from './components/SettingsView';
import { LedgerEntrySheet } from './components/LedgerEntrySheet';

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
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<AppTab>('ledger');
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey());

  const [settings, setSettings] = useState<HouseholdSettings | null>(null);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [pendingItems, setPendingItems] = useState<PendingItemRecord[]>([]);
  const [recurring, setRecurring] = useState<RecurringBillRecord[]>([]);
  const [summaries, setSummaries] = useState<PeriodSummaryRecord[]>([]);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionRecord | null>(null);
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2600);
  };

  // Startup connection check & Auth subscription
  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Apply large-text accessibility toggle on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings?.largeText) root.classList.add('large-text');
    else root.classList.remove('large-text');
  }, [settings?.largeText]);

  // Load or initialize household settings + subscribe to user's private collections
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) {
      setSettings(null);
      setTransactions([]);
      setPendingItems([]);
      setRecurring([]);
      setSummaries([]);
      return;
    }

    let cancelled = false;
    const settingsRef = doc(db, 'users', uid, 'settings', 'main');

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
      query(collection(db, txPath), where('ownerId', '==', uid), limit(600)),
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
        collection(db, pendPath),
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
      query(collection(db, recPath), where('ownerId', '==', uid), limit(50)),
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
      query(collection(db, sumPath), where('ownerId', '==', uid), limit(40)),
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
  }, [authReady, uid]);

  const activeSettings = settings || (uid ? makeDefaultSettings(uid) : null);

  const quickExpenseCats = useMemo(() => {
    const preset = FAMILY_TYPE_OPTIONS.find((o) => o.value === activeSettings?.familyType);
    return preset?.quickExpenseCats || ['买菜做饭', '坐车交通', '餐饮外卖', '日用百货'];
  }, [activeSettings?.familyType]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : '登录未完成，请重试。');
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setTab('ledger');
  };

  const handleUpdateSettings = async (patch: Partial<HouseholdSettings>) => {
    if (!uid || !activeSettings) return;
    const merged: HouseholdSettings = { ...activeSettings, ...patch, ownerId: uid };
    setSettings(merged);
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
  }) => {
    if (!uid) return;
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
    if (!uid) return;
    const path = `users/${uid}/transactions/${id}`;
    try {
      await deleteDoc(doc(db, path));
      showToast('已删除该笔记录');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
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
    if (!uid || items.length === 0) return;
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

  const handleConfirmPending = async (
    item: PendingItemRecord,
    updates: Partial<PendingItemRecord>
  ) => {
    if (!uid) return;
    const merged = { ...item, ...updates };
    const cleanAmount = Math.round(Math.max(0.01, Number(merged.amount) || item.amount) * 100) / 100;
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
        date: /^\d{4}-\d{2}-\d{2}$/.test(merged.date) ? merged.date : todayIso(),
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
        date: /^\d{4}-\d{2}-\d{2}$/.test(merged.date) ? merged.date : todayIso(),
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
    if (!uid) return;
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
    if (!uid || pendingItems.length === 0) return;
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
  }) => {
    if (!uid) return;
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
    if (!uid) return;
    const path = `users/${uid}/recurring/${id}`;
    try {
      await deleteDoc(doc(db, path));
      showToast('已删除固定项');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handlePostRecurring = async (bill: RecurringBillRecord) => {
    if (!uid) return;
    const monthKey = selectedMonth || currentMonthKey();
    const dayStr = String(bill.dayOfMonth).padStart(2, '0');
    const postDate = `${monthKey}-${dayStr}`;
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
    if (!uid) return;
    const id = sanitizeId(payload.periodKey);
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
    if (!uid || !activeSettings || activeSettings.demoSeeded) return;
    const now = new Date();
    const seed = buildDemoSeedData(uid, now.getFullYear(), now.getMonth());
    try {
      // Chunk batches to stay safely under 500 writes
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
      <div className="min-h-screen bg-[#F7F8F6] flex items-center justify-center">
        <p className="text-sm text-[#5D6963]">正在准备家流水…</p>
      </div>
    );
  }

  if (!user || !activeSettings) {
    return <WelcomeScreen onSignIn={handleSignIn} error={authError} />;
  }

  const navItems: Array<{ key: AppTab; label: string }> = [
    { key: 'ledger', label: '流水明细' },
    { key: 'pending', label: pendingItems.length > 0 ? `待核实 (${pendingItems.length})` : '待核实' },
    { key: 'analytics', label: '统计复盘' },
    { key: 'settings', label: '家庭设置' },
  ];

  return (
    <div className="min-h-screen bg-[#F7F8F6] text-[#17201C] flex flex-col">
      {/* Clean Top Bar Contract (desktop: 3 zones; mobile: compact h-14) */}
      <header className="sticky top-0 z-30 h-14 lg:h-16 bg-white/95 backdrop-blur-md border-b border-[#E4E8E2] no-print">
        <div className="w-full max-w-6xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setTab('ledger')}
            className="text-lg font-bold tracking-tight text-[#17201C] whitespace-nowrap shrink-0 cursor-pointer"
          >
            家流水
          </button>

          {/* Zone 2: Desktop single-line nav links */}
          <nav className="hidden lg:flex items-center gap-7 text-sm font-medium">
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === item.key
                    ? 'border-[#1F6E54] text-[#1F6E54]'
                    : 'border-transparent text-[#5D6963] hover:text-[#17201C]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 primary action (desktop) / privacy toggle (mobile) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleUpdateSettings({ hideAmounts: !activeSettings.hideAmounts })}
              aria-label={activeSettings.hideAmounts ? '显示金额' : '隐藏金额'}
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#5D6963] hover:bg-[#F1F3EF] cursor-pointer"
            >
              {activeSettings.hideAmounts ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingTx(null);
                setSheetOpen(true);
              }}
              className="hidden lg:inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-lg bg-[#1F6E54] text-white text-sm font-medium hover:bg-[#185742] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              记一笔
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-24 lg:pb-12">
        {tab === 'ledger' && (
          <TransactionListView
            transactions={transactions}
            recurring={recurring}
            pendingCount={pendingItems.length}
            settings={activeSettings}
            selectedMonth={selectedMonth}
            onChangeMonth={setSelectedMonth}
            onAddNew={() => {
              setEditingTx(null);
              setSheetOpen(true);
            }}
            onEdit={(tx) => {
              setEditingTx(tx);
              setSheetOpen(true);
            }}
            onOpenPending={() => setTab('pending')}
            onPostRecurring={handlePostRecurring}
            onSeedDemo={handleSeedDemo}
          />
        )}

        {tab === 'pending' && (
          <PendingInboxView
            pendingItems={pendingItems}
            settings={activeSettings}
            onAddPendingItems={handleAddPendingItems}
            onConfirmItem={handleConfirmPending}
            onIgnoreItem={handleIgnorePending}
            onBatchConfirmAll={handleBatchConfirmAll}
          />
        )}

        {tab === 'analytics' && (
          <AnalyticsView
            transactions={transactions}
            summaries={summaries}
            settings={activeSettings}
            onSaveSummary={handleSaveSummary}
          />
        )}

        {tab === 'settings' && (
          <SettingsView
            userEmail={user.email || ''}
            userName={user.displayName || ''}
            settings={activeSettings}
            transactions={transactions}
            recurring={recurring}
            onUpdateSettings={handleUpdateSettings}
            onAddRecurring={handleAddRecurring}
            onDeleteRecurring={handleDeleteRecurring}
            onPostRecurring={handlePostRecurring}
            onSeedDemo={handleSeedDemo}
            onSignOut={handleSignOut}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Navigation Bar (56px header + 60px bottom = 116px <= 15% of mobile viewport) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E4E8E2] pb-safe no-print">
        <div className="grid grid-cols-5 items-center h-[60px]">
          <button
            type="button"
            onClick={() => setTab('ledger')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              tab === 'ledger' ? 'text-[#1F6E54]' : 'text-[#5D6963]'
            }`}
          >
            <BookOpen className="w-5 h-5" />
            <span className="text-[11px] font-medium">流水</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('pending')}
            className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              tab === 'pending' ? 'text-[#1F6E54]' : 'text-[#5D6963]'
            }`}
          >
            <Inbox className="w-5 h-5" />
            <span className="text-[11px] font-medium">
              待核实{pendingItems.length > 0 ? `(${pendingItems.length})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingTx(null);
              setSheetOpen(true);
            }}
            aria-label="记一笔"
            className="flex flex-col items-center justify-center cursor-pointer"
          >
            <span className="w-11 h-11 rounded-2xl bg-[#1F6E54] text-white flex items-center justify-center shadow-sm active:scale-95 transition-transform">
              <Plus className="w-6 h-6" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setTab('analytics')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              tab === 'analytics' ? 'text-[#1F6E54]' : 'text-[#5D6963]'
            }`}
          >
            <BarChart3 className="w-5 h-5" />
            <span className="text-[11px] font-medium">统计</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('settings')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              tab === 'settings' ? 'text-[#1F6E54]' : 'text-[#5D6963]'
            }`}
          >
            <Settings className="w-5 h-5" />
            <span className="text-[11px] font-medium">我的</span>
          </button>
        </div>
      </nav>

      {/* Ledger Entry Bottom Sheet / Modal */}
      <LedgerEntrySheet
        open={sheetOpen}
        editing={editingTx}
        members={activeSettings.members}
        ledgers={activeSettings.ledgers}
        quickExpenseCats={quickExpenseCats}
        defaultLedger={activeSettings.ledgers[0]}
        onClose={() => {
          setSheetOpen(false);
          setEditingTx(null);
        }}
        onSave={handleSaveTransaction}
        onDelete={handleDeleteTransaction}
      />

      {/* Lightweight toast confirmation */}
      {toast && (
        <div className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-[#17201C] text-white text-xs font-medium shadow-lg whitespace-nowrap no-print">
          {toast}
        </div>
      )}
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
