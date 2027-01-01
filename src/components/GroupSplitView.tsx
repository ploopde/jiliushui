import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BellRing,
  Camera,
  Check,
  CheckCheck,
  ClipboardPaste,
  Copy,
  FileSpreadsheet,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  AAExpenseItem,
  AAGroup,
  buildSampleAAGroup,
  buildSettlementShareText,
  calculateAASettlement,
  makeAAId,
} from '../lib/aaSettlement';
import { PendingItemRecord } from '../types';
import { formatMoney, parseCsvBills, timestampToLocalIso, todayIso } from '../lib/format';
import {
  parseNotificationsLocally,
  parseReceiptOrScreenshotText,
  stripBalanceText,
} from '../lib/localParser';
import {
  captureNativeImageBase64,
  getAutoCaptureStatus,
  isNativeAndroid,
  pullNativeCapturedEvents,
  recognizeTextLocallyFromBase64,
} from '../lib/autoCaptureBridge';

interface AADraftItem {
  draftId: string;
  title: string;
  amount: number;
  date: string;
  note: string;
  paidBy: string;
  participants: string[];
  originLabel: string;
  fromPendingId?: string;
}

interface GroupSplitViewProps {
  groups: AAGroup[];
  pendingItems: PendingItemRecord[];
  localMode?: boolean;
  hideAmounts: boolean;
  onChangeGroups: (next: AAGroup[]) => void;
  onIgnorePending?: (item: PendingItemRecord) => Promise<void>;
  onOpenAutoCapturePage?: () => void;
  onToast: (msg: string) => void;
}

export function GroupSplitView({
  groups,
  pendingItems,
  localMode = true,
  hideAmounts,
  onChangeGroups,
  onIgnorePending,
  onOpenAutoCapturePage,
  onToast,
}: GroupSplitViewProps) {
  const [selectedId, setSelectedId] = useState<string>(() => groups[0]?.id || '');
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupMembers, setNewGroupMembers] = useState('');
  const [newGroupError, setNewGroupError] = useState('');

  const [newMemberName, setNewMemberName] = useState('');
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expPaidBy, setExpPaidBy] = useState('');
  const [expDate, setExpDate] = useState(todayIso());
  const [expNote, setExpNote] = useState('');
  const [expParticipants, setExpParticipants] = useState<string[]>([]);
  const [expError, setExpError] = useState('');

  // Auto-capture states for AA
  const [showTextImport, setShowTextImport] = useState(false);
  const [showPendingPicker, setShowPendingPicker] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoHint, setAutoHint] = useState('');
  const [autoError, setAutoError] = useState('');
  const [drafts, setDrafts] = useState<AADraftItem[]>([]);

  const [confirmDeleteExpId, setConfirmDeleteExpId] = useState<string | null>(null);
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === selectedId) || groups[0] || null,
    [groups, selectedId]
  );

  const settlement = useMemo(
    () => (activeGroup ? calculateAASettlement(activeGroup) : null),
    [activeGroup]
  );

  const updateActiveGroup = (updater: (g: AAGroup) => AAGroup) => {
    if (!activeGroup) return;
    onChangeGroups(groups.map((g) => (g.id === activeGroup.id ? updater(g) : g)));
  };

  const stageParsedDrafts = (
    items: Array<{
      type: 'income' | 'expense';
      amount: number;
      category: string;
      title: string;
      date: string;
      note: string;
    }>,
    originLabel: string
  ) => {
    if (!activeGroup) return;
    const expenseOnly = items.filter((it) => it.type === 'expense' && it.amount > 0);
    const sourceList = expenseOnly.length > 0 ? expenseOnly : items.filter((it) => it.amount > 0);
    if (sourceList.length === 0) {
      setAutoHint(`${originLabel}：未识别到可用于 AA 分摊的消费金额。`);
      return;
    }
    const defaultPayer = activeGroup.members[0] || '我';
    const nextDrafts: AADraftItem[] = sourceList.map((it) => ({
      draftId: makeAAId('aad'),
      title: (it.title || it.category || 'AA共同消费').slice(0, 40),
      amount: Math.round(it.amount * 100) / 100,
      date: /^\d{4}-\d{2}-\d{2}$/.test(it.date) ? it.date : todayIso(),
      note: stripBalanceText(it.note || '').slice(0, 120),
      paidBy: defaultPayer,
      participants: [...activeGroup.members],
      originLabel,
    }));
    setDrafts((prev) => [...nextDrafts, ...prev]);
    const skippedIncome = items.length - expenseOnly.length;
    setAutoHint(
      `${originLabel}：已识别 ${nextDrafts.length} 笔待加入 AA，请核对垫付人与平摊人后点“加入清账”。${
        skippedIncome > 0 && expenseOnly.length > 0
          ? `（已自动跳过 ${skippedIncome} 笔收入记录）`
          : ''
      }`
    );
  };

  const runAutoParse = async (payload: {
    text?: string;
    imageBase64?: string;
    imageMimeType?: string;
    originLabel?: string;
  }) => {
    if (!activeGroup) return;
    const origin = payload.originLabel || '自动识别';
    setAutoBusy(true);
    setAutoError('');
    setAutoHint('');
    try {
      if (localMode) {
        if (payload.imageBase64 && !payload.text) {
          if (isNativeAndroid()) {
            const ocr = await recognizeTextLocallyFromBase64(payload.imageBase64);
            const ocrText = (ocr.lines.length > 0 ? ocr.lines.join('\n') : ocr.text).trim();
            if (!ocrText) {
              setAutoError('未能从图片中读出文字，请确保小票或截图清晰、光线充足。');
              return;
            }
            const parsed = parseReceiptOrScreenshotText(
              ocrText,
              activeGroup.members,
              activeGroup.name
            );
            if (parsed.length === 0) {
              setShowTextImport(true);
              setPasteText(ocrText.slice(0, 1200));
              setAutoHint('已识别出图片文字并填入下方，未自动定位到金额，可手动调整后点“提取账单”。');
              return;
            }
            stageParsedDrafts(parsed, origin);
            return;
          }
          setAutoError(
            '当前为网页离线预览，拍照/截图离线识图仅在安卓 APK 安装包内内置；你也可粘贴文字或登录云端版识图。'
          );
          return;
        }
        const parsed = parseNotificationsLocally(
          payload.text || '',
          activeGroup.members,
          activeGroup.name
        );
        if (parsed.length === 0) {
          setAutoHint('未识别到明确的消费金额，请确认文字中包含金额（如 128.50元）。');
          return;
        }
        stageParsedDrafts(parsed, origin);
        setPasteText('');
        setShowTextImport(false);
        return;
      }

      const resp = await fetch('/api/parse-notification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: payload.text,
          imageBase64: payload.imageBase64,
          imageMimeType: payload.imageMimeType,
          today: todayIso(),
          members: activeGroup.members,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || '解析失败，请稍后重试。');
      const parsed: Array<Record<string, unknown>> = Array.isArray(data.items) ? data.items : [];
      if (parsed.length === 0) {
        setAutoHint('未识别到明确的消费记录，请确认图片/文字清晰且包含金额。');
        return;
      }
      stageParsedDrafts(
        parsed.map((row) => ({
          type: row.type === 'income' ? 'income' : 'expense',
          amount: Number(row.amount),
          category: String(row.category || '其他支出'),
          title: String(row.category || row.title || 'AA共同消费'),
          date: String(row.date || todayIso()),
          note: stripBalanceText(String(row.note || row.title || '')),
        })),
        origin
      );
      setPasteText('');
      setShowTextImport(false);
    } catch (err) {
      setAutoError(err instanceof Error ? err.message : '自动识别失败，请稍后重试。');
    } finally {
      setAutoBusy(false);
    }
  };

  const handleCameraOrGallery = async (mode: 'camera' | 'photos') => {
    setAutoError('');
    setAutoHint('');
    if (isNativeAndroid()) {
      try {
        const picked = await captureNativeImageBase64(mode);
        if (!picked) return;
        await runAutoParse({
          imageBase64: picked.base64,
          imageMimeType: picked.mimeType,
          originLabel: mode === 'camera' ? '拍小票识图' : '选截图识图',
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (/cancel/i.test(msg)) return;
        setAutoError(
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

  const handleWebFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>,
    originLabel: string
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAutoError('');
    const reader = new FileReader();
    reader.onload = async () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      if (!base64) return;
      await runAutoParse({
        imageBase64: base64,
        imageMimeType: file.type || 'image/jpeg',
        originLabel,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleCsvSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeGroup) return;
    setAutoError('');
    setAutoHint('');
    try {
      const raw = await file.text();
      const rows = parseCsvBills(raw, activeGroup.members[0] || '我', activeGroup.name);
      if (rows.length === 0) {
        setAutoHint('账单文件中没有找到可识别的消费记录。');
        return;
      }
      stageParsedDrafts(
        rows.slice(0, 30).map((r) => ({
          type: r.type,
          amount: r.amount,
          category: r.category,
          title: r.category || r.title,
          date: r.date,
          note: r.note || r.title,
        })),
        'CSV导入'
      );
    } catch {
      setAutoError('读取账单文件失败，请确认文件为 UTF-8 编码 CSV。');
    }
  };

  const handleClipboardPaste = async () => {
    setAutoError('');
    setAutoHint('');
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip || !clip.trim()) {
        setAutoHint('剪贴板里暂时没有文字，请先复制一条微信、支付宝或银行消费通知。');
        return;
      }
      setPasteText(clip.trim());
      await runAutoParse({ text: clip.trim(), originLabel: '剪贴板识别' });
    } catch {
      setShowTextImport(true);
      setAutoError('当前环境不允许直接读取剪贴板，请在下方输入框长按粘贴。');
    }
  };

  const handleSyncNative = async () => {
    if (!activeGroup) return;
    setAutoBusy(true);
    setAutoError('');
    setAutoHint('');
    try {
      const events = await pullNativeCapturedEvents();
      if (events.length === 0) {
        const st = await getAutoCaptureStatus();
        if (st.supported && !st.notificationListenerEnabled) {
          setAutoError('系统“通知使用权”尚未开启，可点下方“前往自动记账设置”一键授权。');
        } else if (!st.supported) {
          setAutoHint('后台通知监听仅在安卓 APK 内可用；网页版可使用上方“粘贴文字”或“导入 CSV”。');
        } else {
          setAutoHint('后台暂未捕获到新的消费通知。');
        }
        return;
      }
      const collected: Array<{
        type: 'income' | 'expense';
        amount: number;
        category: string;
        title: string;
        date: string;
        note: string;
      }> = [];
      for (const ev of events) {
        const parsed = parseNotificationsLocally(
          `${ev.title ? `${ev.title} ` : ''}${ev.text}`,
          activeGroup.members,
          activeGroup.name,
          ev.source,
          timestampToLocalIso(ev.timestamp)
        );
        collected.push(...parsed);
      }
      stageParsedDrafts(collected, '自动监听同步');
    } catch (err) {
      setAutoError(err instanceof Error ? err.message : '同步后台通知失败。');
    } finally {
      setAutoBusy(false);
    }
  };

  const handleImportPendingItem = (item: PendingItemRecord) => {
    if (!activeGroup) return;
    const defaultPayer = activeGroup.members.includes(item.member)
      ? item.member
      : activeGroup.members[0] || '我';
    const nextDraft: AADraftItem = {
      draftId: makeAAId('aad'),
      title: (item.title || item.category || 'AA共同消费').slice(0, 40),
      amount: item.amount,
      date: item.date,
      note: stripBalanceText(item.note || '').slice(0, 120),
      paidBy: defaultPayer,
      participants: [...activeGroup.members],
      originLabel: '待核实导入',
      fromPendingId: item.id,
    };
    setDrafts((prev) => [nextDraft, ...prev]);
    setAutoHint(`已将「${nextDraft.title} ¥${nextDraft.amount}」放入待加入列表，确认后点“加入清账”。`);
  };

  const updateDraft = (draftId: string, patch: Partial<AADraftItem>) => {
    setDrafts((prev) => prev.map((d) => (d.draftId === draftId ? { ...d, ...patch } : d)));
  };

  const toggleDraftParticipant = (draftId: string, member: string) => {
    setDrafts((prev) =>
      prev.map((d) => {
        if (d.draftId !== draftId) return d;
        const exists = d.participants.includes(member);
        return {
          ...d,
          participants: exists
            ? d.participants.filter((x) => x !== member)
            : [...d.participants, member],
        };
      })
    );
  };

  const commitDraft = async (draft: AADraftItem) => {
    if (!activeGroup) return;
    if (!Number.isFinite(draft.amount) || draft.amount <= 0) {
      setAutoError('金额需大于 0。');
      return;
    }
    if (draft.participants.length === 0) {
      setAutoError('请至少选择 1 位参与平摊的人。');
      return;
    }
    const item: AAExpenseItem = {
      id: makeAAId('exp'),
      title: (draft.title.trim() || 'AA共同消费').slice(0, 40),
      amount: Math.round(draft.amount * 100) / 100,
      paidBy: draft.paidBy || activeGroup.members[0] || '我',
      participants: draft.participants,
      date: draft.date || todayIso(),
      note: stripBalanceText(draft.note.trim()).slice(0, 120),
    };
    updateActiveGroup((g) => ({
      ...g,
      expenses: [item, ...g.expenses],
    }));
    setDrafts((prev) => prev.filter((d) => d.draftId !== draft.draftId));
    if (draft.fromPendingId && onIgnorePending) {
      const target = pendingItems.find((p) => p.id === draft.fromPendingId);
      if (target) await onIgnorePending(target);
    }
    onToast(`已自动加入 AA：${item.title}`);
  };

  const commitAllDrafts = async () => {
    if (!activeGroup || drafts.length === 0) return;
    const valid = drafts.filter((d) => d.amount > 0 && d.participants.length > 0);
    if (valid.length === 0) {
      setAutoError('请确认每笔金额大于 0 且至少有 1 位平摊人。');
      return;
    }
    const newItems: AAExpenseItem[] = valid.map((draft) => ({
      id: makeAAId('exp'),
      title: (draft.title.trim() || 'AA共同消费').slice(0, 40),
      amount: Math.round(draft.amount * 100) / 100,
      paidBy: draft.paidBy || activeGroup.members[0] || '我',
      participants: draft.participants,
      date: draft.date || todayIso(),
      note: stripBalanceText(draft.note.trim()).slice(0, 120),
    }));
    updateActiveGroup((g) => ({
      ...g,
      expenses: [...newItems, ...g.expenses],
    }));
    const pendingIds = valid.map((d) => d.fromPendingId).filter(Boolean) as string[];
    if (pendingIds.length > 0 && onIgnorePending) {
      for (const pid of pendingIds) {
        const target = pendingItems.find((p) => p.id === pid);
        if (target) await onIgnorePending(target);
      }
    }
    setDrafts([]);
    onToast(`已批量加入 ${newItems.length} 笔 AA 账单`);
  };

  const submitCreateGroup = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setNewGroupError('');
    const cleanName = newGroupName.trim();
    const parsedMembers = Array.from(
      new Set(
        newGroupMembers
          .split(/[,，、;；\s]+/)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );
    if (!cleanName && parsedMembers.length < 2) {
      setNewGroupError('请填写活动名称，或至少输入 2 位参与人姓名（用逗号或空格隔开）。');
      return;
    }
    const members = parsedMembers.length >= 2 ? parsedMembers : ['我', '朋友A'];
    const autoName = `${members[0]}等${members.length}人AA`;
    const created: AAGroup = {
      id: makeAAId('aa'),
      name: (cleanName || autoName).slice(0, 30),
      members,
      expenses: [],
      settledKeys: [],
      createdAt: todayIso(),
    };
    onChangeGroups([created, ...groups]);
    setSelectedId(created.id);
    setNewGroupName('');
    setNewGroupMembers('');
    setNewGroupError('');
    setShowNewGroup(false);
    setShowAddExpense(false);
    setShowTextImport(false);
    setShowPendingPicker(false);
    setConfirmDeleteGroup(false);
    setDrafts([]);
    setAutoHint('');
    setAutoError('');
    onToast(`已创建「${created.name}」（${members.length}人）`);
  };

  const handleLoadSample = () => {
    const sample = buildSampleAAGroup(todayIso());
    onChangeGroups([sample, ...groups]);
    setSelectedId(sample.id);
    onToast('已载入三人周末出游示例');
  };

  const handleDeleteGroup = () => {
    if (!activeGroup) return;
    if (!confirmDeleteGroup) {
      setConfirmDeleteGroup(true);
      return;
    }
    const next = groups.filter((g) => g.id !== activeGroup.id);
    onChangeGroups(next);
    setSelectedId(next[0]?.id || '');
    setConfirmDeleteGroup(false);
    setShowAddExpense(false);
    setDrafts([]);
    onToast(`已删除「${activeGroup.name}」`);
  };

  const handleAddMember = () => {
    const clean = newMemberName.trim();
    if (!activeGroup) return;
    if (!clean) {
      onToast('请输入要加入的参与人姓名');
      return;
    }
    if (activeGroup.members.includes(clean)) {
      onToast('该成员已在列表里');
      return;
    }
    updateActiveGroup((g) => ({ ...g, members: [...g.members, clean] }));
    setNewMemberName('');
    onToast(`已加入「${clean}」`);
  };

  const openExpenseForm = () => {
    if (!activeGroup) return;
    setExpTitle('');
    setExpAmount('');
    setExpPaidBy(activeGroup.members[0] || '我');
    setExpParticipants([...activeGroup.members]);
    setExpDate(todayIso());
    setExpNote('');
    setExpError('');
    setShowAddExpense(true);
  };

  const toggleParticipant = (m: string) => {
    setExpParticipants((prev) =>
      prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]
    );
  };

  const handleSaveExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;
    const amt = Number(expAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setExpError('请输入大于 0 的金额');
      return;
    }
    if (expParticipants.length === 0) {
      setExpError('至少选择 1 位参与平摊的人');
      return;
    }
    const item: AAExpenseItem = {
      id: makeAAId('exp'),
      title: (expTitle.trim() || 'AA共同消费').slice(0, 40),
      amount: Math.round(amt * 100) / 100,
      paidBy: expPaidBy || activeGroup.members[0] || '我',
      participants: expParticipants,
      date: expDate || todayIso(),
      note: expNote.trim().slice(0, 120),
    };
    updateActiveGroup((g) => ({
      ...g,
      expenses: [item, ...g.expenses],
    }));
    setShowAddExpense(false);
    onToast(`已记入 AA：${item.title}`);
  };

  const handleDeleteExpense = (expId: string) => {
    updateActiveGroup((g) => ({
      ...g,
      expenses: g.expenses.filter((x) => x.id !== expId),
    }));
    setConfirmDeleteExpId(null);
    onToast('已移除该笔 AA 支出');
  };

  const handleToggleSettled = (key: string) => {
    if (!activeGroup) return;
    const set = new Set(activeGroup.settledKeys || []);
    if (set.has(key)) set.delete(key);
    else set.add(key);
    updateActiveGroup((g) => ({ ...g, settledKeys: Array.from(set) }));
  };

  const handleCopySummary = async () => {
    if (!activeGroup) return;
    const text = buildSettlementShareText(activeGroup);
    try {
      await navigator.clipboard.writeText(text);
      onToast('已复制清账单，可直接粘贴发给朋友群');
    } catch {
      onToast('当前环境不支持自动复制，请截屏发到群里');
    }
  };

  return (
    <div className="space-y-4">
      {/* Hidden web file inputs for camera / screenshot / CSV */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleWebFileSelected(e, '拍小票识图')}
      />
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleWebFileSelected(e, '选截图识图')}
      />
      <input
        ref={csvInputRef}
        type="file"
        accept=".csv,text/csv,text/plain"
        className="hidden"
        onChange={handleCsvSelected}
      />

      {/* Intro & Group Selector */}
      <section className="hero-ledger-surface rounded-3xl p-5 text-white">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Users className="w-5 h-5" />
              多人 AA 与清账
            </h2>
            <p className="text-xs text-white/80 mt-1 leading-relaxed">
              支持拍小票、选截图、读剪贴板与后台监听自动记账，自动算清最少转账笔数的清账方案
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setNewGroupError('');
              setShowNewGroup((v) => !v);
            }}
            className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              showNewGroup
                ? 'bg-white/20 text-white hover:bg-white/30'
                : 'bg-white text-[#1B6B50]'
            }`}
          >
            {showNewGroup ? (
              <>
                <X className="w-3.5 h-3.5" />
                收起
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" />
                新建活动
              </>
            )}
          </button>
        </div>

        {showNewGroup && (
          <form onSubmit={submitCreateGroup} className="mt-4 pt-3.5 border-t border-white/20 space-y-2.5">
            <div>
              <label className="block text-[11px] text-white/85 mb-1">
                活动名称（选填，不填将按参与人自动命名）
              </label>
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => {
                  setNewGroupName(e.target.value);
                  if (newGroupError) setNewGroupError('');
                }}
                placeholder="如：五一三亚行、周末聚餐"
                maxLength={30}
                className="w-full h-10 px-3 rounded-xl bg-white text-sm text-[#16211C] placeholder:text-[#8C9891] outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] text-white/85 mb-1">
                参与人姓名（用逗号、顿号或空格隔开）
              </label>
              <input
                type="text"
                value={newGroupMembers}
                onChange={(e) => {
                  setNewGroupMembers(e.target.value);
                  if (newGroupError) setNewGroupError('');
                }}
                placeholder="如：刘一，刘二，刘三"
                className="w-full h-10 px-3 rounded-xl bg-white text-sm text-[#16211C] placeholder:text-[#8C9891] outline-none"
              />
            </div>
            {newGroupError && (
              <p className="text-xs text-[#7F1D1D] bg-[#FEE2E2] rounded-xl px-3 py-2 leading-relaxed">
                {newGroupError}
              </p>
            )}
            <div className="flex items-center justify-end gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  setNewGroupError('');
                  setShowNewGroup(false);
                }}
                className="min-h-[38px] px-3.5 rounded-lg bg-white/15 text-xs font-medium text-white cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => submitCreateGroup()}
                className="min-h-[38px] px-4 rounded-lg bg-white text-[#1B6B50] text-xs font-semibold cursor-pointer active:scale-[0.98] transition-transform"
              >
                创建活动
              </button>
            </div>
          </form>
        )}

        {groups.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {groups.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  setSelectedId(g.id);
                  setConfirmDeleteGroup(false);
                  setShowAddExpense(false);
                  setShowTextImport(false);
                  setShowPendingPicker(false);
                  setDrafts([]);
                  setAutoHint('');
                  setAutoError('');
                }}
                className={`min-h-[34px] px-3 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeGroup?.id === g.id
                    ? 'bg-white text-[#1B6B50] font-semibold'
                    : 'bg-white/15 text-white hover:bg-white/25'
                }`}
              >
                {g.name}
              </button>
            ))}
          </div>
        )}
      </section>

      {!activeGroup || !settlement ? (
        <section className="card-elevated rounded-3xl p-7 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#EBF3FE] text-[#2563EB] flex items-center justify-center">
            <Users className="w-6 h-6" />
          </div>
          <h3 className="text-base font-semibold text-[#16211C]">还没创建多人 AA 活动</h3>
          <p className="text-xs text-[#6B7872] leading-relaxed">
            无论是朋友自驾游、同事聚餐还是家庭结伴出行，建一个活动就能拍照、选截图或自动抓账，算清谁该转给谁多少钱。
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setNewGroupError('');
                setShowNewGroup(true);
              }}
              className="min-h-[42px] px-4 rounded-xl bg-[#1B6B50] text-white text-xs font-semibold cursor-pointer"
            >
              新建第一个 AA 活动
            </button>
            <button
              type="button"
              onClick={handleLoadSample}
              className="min-h-[42px] px-4 rounded-xl bg-white border border-[#DCE2DA] text-[#16211C] text-xs font-medium cursor-pointer"
            >
              试试三人出游示例
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Summary KPI Card */}
          <section className="card-elevated rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[#16211C] truncate">{activeGroup.name}</h3>
                <p className="text-xs text-[#6B7872] mt-0.5 tabular-nums">
                  {activeGroup.members.length} 人参与 · 共 {activeGroup.expenses.length} 笔消费
                </p>
              </div>
              <button
                type="button"
                onClick={handleDeleteGroup}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                  confirmDeleteGroup
                    ? 'bg-[#B42318] text-white'
                    : 'text-[#6B7872] hover:bg-[#FEF3F2] hover:text-[#B42318]'
                }`}
              >
                {confirmDeleteGroup ? '确认删除' : '删除活动'}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#F0F3EE]">
              <div>
                <p className="text-[11px] text-[#6B7872]">活动总花销</p>
                <p className="text-base font-bold text-[#16211C] tabular-nums mt-0.5 truncate">
                  {formatMoney(settlement.total, hideAmounts)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#6B7872]">人均参考</p>
                <p className="text-base font-bold text-[#1B6B50] tabular-nums mt-0.5 truncate">
                  {formatMoney(
                    activeGroup.members.length > 0
                      ? settlement.total / activeGroup.members.length
                      : 0,
                    hideAmounts
                  )}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#6B7872]">待清账笔数</p>
                <p className="text-base font-bold text-[#B45309] tabular-nums mt-0.5">
                  {settlement.transfers.filter((t) => !t.settled).length} 笔
                </p>
              </div>
            </div>

            {/* Participant adder */}
            <div className="pt-2 border-t border-[#F0F3EE] space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#33403A]">
                <span className="text-[#6B7872]">参与人：</span>
                <span>{activeGroup.members.join(' · ')}</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  placeholder="新增参与人姓名"
                  maxLength={12}
                  className="flex-1 h-9 px-3 rounded-xl border border-[#DCE2DA] text-xs outline-none focus:border-[#1B6B50]"
                />
                <button
                  type="button"
                  onClick={handleAddMember}
                  className="h-9 px-3 rounded-xl bg-[#E9F4EE] text-[#1B6B50] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  加人
                </button>
              </div>
            </div>
          </section>

          {/* Auto-Capture Toolbox right inside AA */}
          <section className="card-elevated rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#16211C]">自动记 AA 账</h3>
              {onOpenAutoCapturePage && (
                <button
                  type="button"
                  onClick={onOpenAutoCapturePage}
                  className="text-[11px] font-medium text-[#1B6B50] hover:underline whitespace-nowrap cursor-pointer"
                >
                  前往监听权限设置 ›
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={autoBusy}
                onClick={() => handleCameraOrGallery('camera')}
                className="min-h-[42px] px-3 rounded-xl bg-[#E9F4EE] text-[#1B6B50] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#DCF0E5] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
              >
                <Camera className="w-4 h-4 shrink-0" />
                <span className="truncate">拍照识小票</span>
              </button>
              <button
                type="button"
                disabled={autoBusy}
                onClick={() => handleCameraOrGallery('photos')}
                className="min-h-[42px] px-3 rounded-xl bg-[#E6F6F5] text-[#0F766E] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#D5EEEC] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
              >
                <ImageIcon className="w-4 h-4 shrink-0" />
                <span className="truncate">选截图识账</span>
              </button>
              <button
                type="button"
                disabled={autoBusy}
                onClick={handleClipboardPaste}
                className="min-h-[42px] px-3 rounded-xl bg-[#FEF3E2] text-[#B45309] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#FDE8C8] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
              >
                <ClipboardPaste className="w-4 h-4 shrink-0" />
                <span className="truncate">读剪贴板</span>
              </button>
              <button
                type="button"
                disabled={autoBusy}
                onClick={handleSyncNative}
                className="min-h-[42px] px-3 rounded-xl bg-[#EBF3FE] text-[#1D4ED8] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#DCE9FD] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 shrink-0 ${autoBusy ? 'animate-spin' : ''}`} />
                <span className="truncate">同步后台监听</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => setShowTextImport((v) => !v)}
                className="min-h-[32px] px-2.5 rounded-lg bg-[#F4F6F3] text-[#33403A] text-xs font-medium cursor-pointer"
              >
                {showTextImport ? '收起文字输入' : '粘贴动账文字'}
              </button>
              <button
                type="button"
                onClick={() => csvInputRef.current?.click()}
                className="min-h-[32px] px-2.5 rounded-lg bg-[#F4F6F3] text-[#33403A] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                导入 CSV
              </button>
              {pendingItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowPendingPicker((v) => !v)}
                  className="min-h-[32px] px-2.5 rounded-lg bg-[#FFF6E5] border border-[#F5DCB0] text-[#92400E] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  从待核实导入 ({pendingItems.length})
                </button>
              )}
            </div>

            {showTextImport && (
              <div className="space-y-2 pt-1">
                <textarea
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  rows={3}
                  placeholder="粘贴微信支付、支付宝、银行短信或多行账单文字，点下方即可自动提取…"
                  className="w-full p-3 rounded-xl border border-[#DCE2DA] bg-[#FAFBF9] text-xs leading-relaxed outline-none focus:border-[#1B6B50]"
                />
                <button
                  type="button"
                  disabled={autoBusy || !pasteText.trim()}
                  onClick={() => runAutoParse({ text: pasteText.trim(), originLabel: '文字识别' })}
                  className="w-full h-9 rounded-xl bg-[#1B6B50] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {autoBusy ? '正在识别…' : '自动提取账单到 AA'}
                </button>
              </div>
            )}

            {showPendingPicker && pendingItems.length > 0 && (
              <div className="rounded-xl bg-[#FAFBF9] border border-[#E6EAE4] p-2.5 space-y-1.5 max-h-56 overflow-y-auto">
                <div className="flex items-center justify-between px-1 pb-1">
                  <span className="text-[11px] font-medium text-[#5F6C66]">点选要转入本 AA 活动的账单</span>
                  <button
                    type="button"
                    onClick={() => setShowPendingPicker(false)}
                    className="text-[#6B7872] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {pendingItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleImportPendingItem(item)}
                    className="w-full px-2.5 py-2 rounded-lg bg-white border border-[#E6EAE4] flex items-center justify-between gap-2 text-left hover:border-[#1B6B50] cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#16211C] truncate">{item.title}</p>
                      <p className="text-[11px] text-[#6B7872] truncate">
                        {item.date} · {item.note || item.category}
                      </p>
                    </div>
                    <span className="text-xs font-bold text-[#1B6B50] tabular-nums shrink-0">
                      + 导入 {formatMoney(item.amount, hideAmounts)}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {autoBusy && (
              <p className="text-xs text-[#1B6B50] bg-[#E9F4EE] rounded-xl px-3 py-2">
                正在本机离线识别账单，请稍候…
              </p>
            )}
            {autoError && (
              <p className="text-xs text-[#B42318] bg-[#FEF3F2] border border-[#FECDCA] rounded-xl px-3 py-2">
                {autoError}
              </p>
            )}
            {autoHint && (
              <p className="text-xs text-[#166534] bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl px-3 py-2 leading-relaxed">
                {autoHint}
              </p>
            )}

            {/* Staged Auto-Captured Drafts awaiting payer/split confirmation */}
            {drafts.length > 0 && (
              <div className="pt-2 border-t border-[#EFF2EE] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#16211C]">
                    待加入 AA 核对（{drafts.length} 笔）
                  </span>
                  {drafts.length > 1 && (
                    <button
                      type="button"
                      onClick={commitAllDrafts}
                      className="min-h-[30px] px-2.5 rounded-lg bg-[#1B6B50] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      全部加入
                    </button>
                  )}
                </div>

                {drafts.map((d) => (
                  <div
                    key={d.draftId}
                    className="rounded-xl bg-[#F7F9F6] border border-[#DCE2DA] p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-[#1B6B50]">
                        {d.originLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => setDrafts((prev) => prev.filter((x) => x.draftId !== d.draftId))}
                        aria-label="丢弃"
                        className="text-[#8C9891] hover:text-[#B42318] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={d.title}
                        onChange={(e) => updateDraft(d.draftId, { title: e.target.value })}
                        placeholder="事项类别"
                        className="h-9 px-2.5 rounded-lg bg-white border border-[#DCE2DA] text-xs outline-none"
                      />
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        inputMode="decimal"
                        value={d.amount}
                        onChange={(e) =>
                          updateDraft(d.draftId, { amount: Number(e.target.value) || 0 })
                        }
                        className="h-9 px-2.5 rounded-lg bg-white border border-[#DCE2DA] text-xs font-semibold tabular-nums outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-[#6B7872] mb-0.5">谁垫付</label>
                        <select
                          value={d.paidBy}
                          onChange={(e) => updateDraft(d.draftId, { paidBy: e.target.value })}
                          className="w-full h-9 px-2 rounded-lg bg-white border border-[#DCE2DA] text-xs outline-none"
                        >
                          {activeGroup.members.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-[#6B7872] mb-0.5">日期</label>
                        <input
                          type="date"
                          value={d.date}
                          onChange={(e) => updateDraft(d.draftId, { date: e.target.value })}
                          className="w-full h-9 px-2 rounded-lg bg-white border border-[#DCE2DA] text-xs tabular-nums outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] text-[#6B7872] mb-1">
                        参与平摊（已选 {d.participants.length} 人）
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {activeGroup.members.map((m) => {
                          const picked = d.participants.includes(m);
                          return (
                            <button
                              key={m}
                              type="button"
                              onClick={() => toggleDraftParticipant(d.draftId, m)}
                              className={`min-h-[28px] px-2.5 rounded-md text-[11px] font-medium border cursor-pointer ${
                                picked
                                  ? 'bg-[#E9F4EE] border-[#1B6B50] text-[#1B6B50]'
                                  : 'bg-white border-[#DCE2DA] text-[#6B7872]'
                              }`}
                            >
                              {picked ? '✓ ' : ''}
                              {m}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <input
                      type="text"
                      value={d.note}
                      onChange={(e) => updateDraft(d.draftId, { note: e.target.value })}
                      placeholder="备注（自动保留有用截取信息）"
                      className="w-full h-8 px-2.5 rounded-lg bg-white border border-[#DCE2DA] text-xs outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => commitDraft(d)}
                      className="w-full h-9 rounded-lg bg-[#1B6B50] text-white text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      确认加入清账
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Auto Settlement Card */}
          <section className="card-elevated rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#16211C]">自动清账方案</h3>
              <button
                type="button"
                onClick={handleCopySummary}
                className="min-h-[34px] px-3 rounded-xl bg-[#E9F4EE] text-[#1B6B50] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                复制清账单
              </button>
            </div>

            {/* Per-member net balance */}
            <div className="divide-y divide-[#F0F3EE]">
              {settlement.balances.map((b) => (
                <div key={b.member} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-[#16211C]">{b.member}</span>
                    <span className="text-[#6B7872] ml-2 tabular-nums">
                      垫付 {formatMoney(b.paid, hideAmounts)} · 应摊 {formatMoney(b.owed, hideAmounts)}
                    </span>
                  </div>
                  <span
                    className={`font-bold tabular-nums whitespace-nowrap shrink-0 ${
                      b.net > 0.005
                        ? 'text-[#1B6B50]'
                        : b.net < -0.005
                          ? 'text-[#B42318]'
                          : 'text-[#6B7872]'
                    }`}
                  >
                    {b.net > 0.005
                      ? `应收 ${formatMoney(b.net, hideAmounts)}`
                      : b.net < -0.005
                        ? `应付 ${formatMoney(Math.abs(b.net), hideAmounts)}`
                        : '已持平'}
                  </span>
                </div>
              ))}
            </div>

            {/* Minimum-transfer instructions */}
            <div className="pt-2.5 border-t border-[#EFF2EE] space-y-2">
              <p className="text-xs font-medium text-[#5F6C66]">最少转账清单</p>
              {settlement.transfers.length === 0 ? (
                <p className="text-xs text-[#6B7872] py-2">账目已持平，暂无需转账清账。</p>
              ) : (
                settlement.transfers.map((t) => (
                  <div
                    key={t.key}
                    className={`rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 border ${
                      t.settled
                        ? 'bg-[#F5F7F4] border-[#E6EAE4] opacity-75'
                        : 'bg-[#FAFBF9] border-[#E6EAE4]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 text-sm">
                      <span className="font-semibold text-[#16211C] truncate">{t.from}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#6B7872] shrink-0" />
                      <span className="font-semibold text-[#16211C] truncate">{t.to}</span>
                      <span className="font-bold text-[#1B6B50] tabular-nums ml-1 whitespace-nowrap">
                        {formatMoney(t.amount, hideAmounts)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleSettled(t.key)}
                      className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                        t.settled
                          ? 'bg-[#E9F4EE] text-[#1B6B50]'
                          : 'bg-[#1B6B50] text-white'
                      }`}
                    >
                      {t.settled && <Check className="w-3 h-3" />}
                      {t.settled ? '已清账' : '标已清'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* AA Expense List */}
          <section className="card-elevated rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#16211C]">AA 消费明细</h3>
              <button
                type="button"
                onClick={openExpenseForm}
                className="min-h-[36px] px-3.5 rounded-xl bg-[#1B6B50] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                手工记一笔
              </button>
            </div>

            {showAddExpense && (
              <form
                onSubmit={handleSaveExpense}
                className="rounded-2xl bg-[#F7F9F6] border border-[#E6EAE4] p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#16211C]">新增垫付消费</span>
                  <button
                    type="button"
                    onClick={() => setShowAddExpense(false)}
                    className="text-[#6B7872] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="事项，如：晚饭/民宿"
                    value={expTitle}
                    onChange={(e) => setExpTitle(e.target.value)}
                    className="h-10 px-3 rounded-xl bg-white border border-[#DCE2DA] text-xs outline-none"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    inputMode="decimal"
                    placeholder="总金额 ¥"
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    className="h-10 px-3 rounded-xl bg-white border border-[#DCE2DA] text-xs tabular-nums outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-[#6B7872] mb-1">谁垫付的钱</label>
                    <select
                      value={expPaidBy}
                      onChange={(e) => setExpPaidBy(e.target.value)}
                      className="w-full h-10 px-2.5 rounded-xl bg-white border border-[#DCE2DA] text-xs outline-none"
                    >
                      {activeGroup.members.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#6B7872] mb-1">日期</label>
                    <input
                      type="date"
                      value={expDate}
                      onChange={(e) => setExpDate(e.target.value)}
                      className="w-full h-10 px-2.5 rounded-xl bg-white border border-[#DCE2DA] text-xs tabular-nums outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] text-[#6B7872] mb-1.5">
                    谁参与平摊（已选 {expParticipants.length} 人）
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {activeGroup.members.map((m) => {
                      const picked = expParticipants.includes(m);
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => toggleParticipant(m)}
                          className={`min-h-[32px] px-3 rounded-lg text-xs font-medium border cursor-pointer ${
                            picked
                              ? 'bg-[#E9F4EE] border-[#1B6B50] text-[#1B6B50]'
                              : 'bg-white border-[#DCE2DA] text-[#6B7872]'
                          }`}
                        >
                          {picked ? '✓ ' : ''}
                          {m}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <input
                  type="text"
                  placeholder="备注（可选）"
                  value={expNote}
                  onChange={(e) => setExpNote(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl bg-white border border-[#DCE2DA] text-xs outline-none"
                />
                {expError && <p className="text-xs text-[#B42318]">{expError}</p>}
                <button
                  type="submit"
                  className="w-full h-10 rounded-xl bg-[#1B6B50] text-white text-xs font-semibold cursor-pointer"
                >
                  保存并自动重算清账单
                </button>
              </form>
            )}

            {activeGroup.expenses.length === 0 ? (
              <p className="text-xs text-[#6B7872] py-4 text-center">
                还没有 AA 支出，可用上方“拍照识小票 / 选截图识账”，或点“手工记一笔”。
              </p>
            ) : (
              <div className="divide-y divide-[#F0F3EE]">
                {activeGroup.expenses.map((exp) => {
                  const perPerson =
                    exp.participants.length > 0 ? exp.amount / exp.participants.length : exp.amount;
                  const isConfirming = confirmDeleteExpId === exp.id;
                  return (
                    <div key={exp.id} className="py-3 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#16211C] truncate">
                            {exp.title}
                          </p>
                          <p className="text-xs text-[#6B7872] mt-0.5 tabular-nums">
                            {exp.paidBy} 垫付 · {exp.participants.length}人平摊（每人{' '}
                            {formatMoney(perPerson, hideAmounts)}）
                          </p>
                          {exp.note && (
                            <p className="text-xs text-[#4C5953] mt-0.5">{exp.note}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-sm font-bold text-[#16211C] tabular-nums">
                            {formatMoney(exp.amount, hideAmounts)}
                          </span>
                          {!isConfirming && (
                            <button
                              type="button"
                              aria-label="删除"
                              onClick={() => setConfirmDeleteExpId(exp.id)}
                              className="min-w-[30px] min-h-[30px] flex items-center justify-center rounded-lg text-[#8C9891] hover:text-[#B42318] hover:bg-[#FEF3F2] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      {isConfirming && (
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteExpId(null)}
                            className="min-h-[30px] px-2.5 rounded-lg border border-[#DCE2DA] text-xs cursor-pointer"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(exp.id)}
                            className="min-h-[30px] px-2.5 rounded-lg bg-[#B42318] text-white text-xs font-semibold cursor-pointer"
                          >
                            确认删除
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
