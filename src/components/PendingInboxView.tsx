import React, { useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCheck,
  FileSpreadsheet,
  Info,
  MessageSquareText,
  X,
} from 'lucide-react';
import {
  EntrySource,
  HouseholdSettings,
  LedgerScope,
  PendingItemRecord,
} from '../types';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  SAMPLE_NOTIFICATIONS,
  SOURCE_LABELS,
} from '../constants';
import { formatMoney, parseCsvBills, todayIso } from '../lib/format';
import { parseNotificationsLocally } from '../lib/localParser';

interface ParsedDraft {
  type: 'income' | 'expense';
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
  settings: HouseholdSettings;
  localMode?: boolean;
  onAddPendingItems: (items: ParsedDraft[]) => Promise<void>;
  onConfirmItem: (item: PendingItemRecord, updates: Partial<PendingItemRecord>) => Promise<void>;
  onIgnoreItem: (item: PendingItemRecord) => Promise<void>;
  onBatchConfirmAll: () => Promise<void>;
}

export function PendingInboxView({
  pendingItems,
  settings,
  localMode = false,
  onAddPendingItems,
  onConfirmItem,
  onIgnoreItem,
  onBatchConfirmAll,
}: PendingInboxViewProps) {
  const [text, setText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState('');
  const [parseHint, setParseHint] = useState('');
  const [showGuide, setShowGuide] = useState(false);
  const [draftEdits, setDraftEdits] = useState<Record<string, Partial<PendingItemRecord>>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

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

  const runServerParse = async (payload: {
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
          setParseError('本机离线版暂不支持拍照识图，请复制通知文字粘贴，或使用“导入账单 CSV”。');
          return;
        }
        const drafts = parseNotificationsLocally(
          payload.text || '',
          settings.members,
          settings.ledgers[0] || '日常家庭账'
        );
        if (drafts.length === 0) {
          setParseHint('未识别到明确的收入或支出记录，请确认文字中包含金额（如 128.50元）和交易信息。');
          return;
        }
        await onAddPendingItems(drafts);
        setText('');
        setParseHint(`已通过本地规则识别 ${drafts.length} 笔账单并加入待核实队列，请核对后点击“确认入账”。`);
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
      if (!resp.ok) {
        throw new Error(data.error || '解析失败，请检查内容后重试。');
      }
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
        confidence: Number(row.confidence ?? 0.85),
        member: String(row.member || settings.members[0] || '公账'),
        scope: 'public',
        ledger: settings.ledgers[0] || '日常家庭账',
      }));
      await onAddPendingItems(drafts);
      setText('');
      setParseHint(`已识别 ${drafts.length} 笔账单并加入下方待核实队列，请核对后点击“确认入账”。`);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : '智能解析失败，请稍后重试。');
    } finally {
      setParsing(false);
    }
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) {
      setParseError('请先粘贴微信、支付宝、短信或银行通知内容。');
      return;
    }
    await runServerParse({ text: text.trim() });
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      setParseError('图片大小请控制在 6MB 以内。');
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
      await runServerParse({
        imageBase64: base64,
        imageMimeType: file.type || 'image/jpeg',
      });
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
      const content = await file.text();
      const parsed = parseCsvBills(
        content,
        settings.members[0] || '公账',
        settings.ledgers[0] || '日常家庭账'
      );
      if (parsed.length === 0) {
        setParseHint('未在 CSV 中解析到有效的收支行，请确保包含日期、金额和事项列。');
        return;
      }
      const drafts: ParsedDraft[] = parsed.slice(0, 30).map((p) => ({
        ...p,
        source: 'csv',
      }));
      await onAddPendingItems(drafts);
      setParseHint(`已从账单 CSV 导入 ${drafts.length} 笔待核实记录，请逐条核对。`);
    } catch {
      setParseError('读取 CSV 文件失败，请确认文件编码为 UTF-8。');
    }
  };

  const handleConfirm = async (item: PendingItemRecord) => {
    setBusyId(item.id);
    setParseError('');
    try {
      await onConfirmItem(item, draftEdits[item.id] || {});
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

  return (
    <div className="space-y-6">
      {/* Capture / Import Card */}
      <section className="bg-white border border-[#E4E8E2] rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div>
            <h2 className="text-base font-semibold text-[#17201C]">
              自动捕获账单解析
            </h2>
            <p className="text-xs text-[#5D6963] mt-1 leading-relaxed">
              粘贴微信、支付宝、短信或银行动账通知，或上传小票截图与账单 CSV。解析结果会先进入待核实列表，经你确认后才计入正式流水。
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="min-h-[38px] px-3 rounded-lg border border-[#E4E8E2] text-xs font-medium text-[#3E4944] hover:bg-[#F7F8F6] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Info className="w-3.5 h-3.5 text-[#1F6E54]" />
            手机自动联动说明
          </button>
        </div>

        {showGuide && (
          <div className="mb-4 p-4 rounded-xl bg-[#F7F8F6] border border-[#E4E8E2] text-xs text-[#3E4944] space-y-2 leading-relaxed">
            <p className="font-semibold text-[#17201C]">如何把手机上的动账通知更省事地同步进来？</p>
            <p>
              网页版受浏览器安全限制，无法在后台静默读取其他 App 的通知；当前最稳妥的方式是：
            </p>
            <p>
              1. <strong>直接粘贴或截图</strong>：收到微信、支付宝或银行短信后复制文本（可一次粘贴多条）或截小票图上传，系统会自动提取金额、日期、类别和事项。
            </p>
            <p>
              2. <strong>账单 CSV 批量导入</strong>：在微信/支付宝导出月度 CSV 账单后一键导入待核实队列。
            </p>
            <p>
              3. <strong>手机快捷方式</strong>：在 iPhone 可配合“快捷指令”抓取短信/截图，在安卓端未来打包为独立手机 App 时可接入系统通知监听权限实现自动推送到待核实队列。
            </p>
          </div>
        )}

        <form onSubmit={handleTextSubmit} className="space-y-3">
          <textarea
            rows={4}
            maxLength={6000}
            placeholder="粘贴一条或多条通知，例如：&#10;【微信支付】你在永辉超市消费 136.80 元，零钱通扣款，2026-12-28 17:42。&#10;【招商银行】您尾号8826账户12月25日入账工资15800.00元。"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full px-3.5 py-3 rounded-xl border border-[#D5DBD2] focus:border-[#1F6E54] outline-none text-sm text-[#17201C] resize-y"
          />

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[#5D6963]">填入示例通知：</span>
            {SAMPLE_NOTIFICATIONS.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => {
                  setText(s.text);
                  setParseError('');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#F1F3EF] hover:bg-[#E4E8E2] text-xs text-[#3E4944] transition-colors whitespace-nowrap cursor-pointer"
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={parsing}
              className="min-h-[44px] px-5 rounded-xl bg-[#1F6E54] text-white text-sm font-medium hover:bg-[#185742] transition-colors flex items-center gap-2 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <MessageSquareText className="w-4 h-4" />
              {parsing ? '正在智能识别…' : '解析文本通知'}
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
              onClick={() => imageInputRef.current?.click()}
              className="min-h-[44px] px-4 rounded-xl bg-white border border-[#D5DBD2] text-[#17201C] text-sm font-medium hover:bg-[#F7F8F6] transition-colors flex items-center gap-2 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Camera className="w-4 h-4 text-[#1F6E54]" />
              识别小票/截图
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
              className="min-h-[44px] px-4 rounded-xl bg-white border border-[#D5DBD2] text-[#17201C] text-sm font-medium hover:bg-[#F7F8F6] transition-colors flex items-center gap-2 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 text-[#1F6E54]" />
              导入账单 CSV
            </button>
          </div>
        </form>

        {parseError && (
          <p className="mt-3 text-xs text-[#B42318] bg-[#FEF3F2] border border-[#FECDCA] rounded-lg px-3 py-2">
            {parseError}
          </p>
        )}
        {parseHint && (
          <p className="mt-3 text-xs text-[#1F6E54] bg-[#EAF3EF] border border-[#CBE0D6] rounded-lg px-3 py-2">
            {parseHint}
          </p>
        )}
      </section>

      {/* Pending verification queue */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2">
            <h2 className="text-base font-semibold text-[#17201C]">待核实队列</h2>
            <span className="text-xs text-[#5D6963] tabular-nums">
              {pendingItems.length} 笔待确认
            </span>
          </div>
          {pendingItems.length > 1 && (
            <button
              type="button"
              disabled={batchBusy}
              onClick={handleBatchConfirm}
              className="min-h-[38px] px-3.5 rounded-lg bg-[#EAF3EF] text-[#1F6E54] text-xs font-semibold hover:bg-[#DCECE5] flex items-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <CheckCheck className="w-4 h-4" />
              {batchBusy ? '处理中…' : `全部确认入账（${pendingItems.length}）`}
            </button>
          )}
        </div>

        {pendingItems.length === 0 ? (
          <div className="bg-white border border-[#E4E8E2] rounded-2xl p-8 text-center">
            <p className="text-sm font-medium text-[#17201C]">目前没有待核实的账单</p>
            <p className="text-xs text-[#5D6963] mt-1">
              在上方粘贴微信、支付宝、银行短信或点击示例通知试试智能解析。
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {pendingItems.map((item) => {
              const type = getField(item, 'type');
              const amount = getField(item, 'amount');
              const category = getField(item, 'category');
              const title = getField(item, 'title');
              const date = getField(item, 'date');
              const member = getField(item, 'member');
              const scope = getField(item, 'scope');
              const note = getField(item, 'note');
              const catOptions = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
              const isBusy = busyId === item.id;

              return (
                <div
                  key={item.id}
                  className="bg-white border border-[#E4E8E2] rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="text-xs text-[#5D6963] flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-[#3E4944]">
                        {SOURCE_LABELS[item.source] || item.source}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        置信度 {Math.round(item.confidence * 100)}%
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#B45309] font-medium">请核实</span>
                    </div>
                    <span
                      className={`text-base font-bold tabular-nums whitespace-nowrap ${
                        type === 'income' ? 'text-[#1F6E54]' : 'text-[#17201C]'
                      }`}
                    >
                      {type === 'income' ? '+' : '-'}
                      {formatMoney(Number(amount) || 0, settings.hideAmounts)}
                    </span>
                  </div>

                  {item.rawText && (
                    <p className="text-xs text-[#5D6963] bg-[#F7F8F6] rounded-lg px-3 py-2 leading-relaxed break-words">
                      原文：{item.rawText}
                    </p>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <select
                      value={type}
                      onChange={(e) => {
                        const next = e.target.value as 'income' | 'expense';
                        setField(item.id, 'type', next);
                        setField(item.id, 'category', next === 'income' ? '工资薪金' : '买菜做饭');
                      }}
                      className="min-h-[38px] px-2 rounded-lg border border-[#E4E8E2] text-xs bg-white text-[#17201C]"
                    >
                      <option value="expense">支出</option>
                      <option value="income">收入</option>
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={amount}
                      onChange={(e) => setField(item.id, 'amount', Number(e.target.value))}
                      className="min-h-[38px] px-2.5 rounded-lg border border-[#E4E8E2] text-xs tabular-nums text-[#17201C]"
                    />
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setField(item.id, 'date', e.target.value)}
                      className="col-span-2 sm:col-span-1 min-h-[38px] px-2.5 rounded-lg border border-[#E4E8E2] text-xs tabular-nums text-[#17201C]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      maxLength={80}
                      value={title}
                      onChange={(e) => setField(item.id, 'title', e.target.value)}
                      placeholder="事项名称"
                      className="min-h-[38px] px-2.5 rounded-lg border border-[#E4E8E2] text-xs text-[#17201C]"
                    />
                    <select
                      value={category}
                      onChange={(e) => setField(item.id, 'category', e.target.value)}
                      className="min-h-[38px] px-2 rounded-lg border border-[#E4E8E2] text-xs bg-white text-[#17201C]"
                    >
                      {catOptions.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={member}
                      onChange={(e) => setField(item.id, 'member', e.target.value)}
                      className="min-h-[38px] px-2 rounded-lg border border-[#E4E8E2] text-xs bg-white text-[#17201C]"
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
                      className="min-h-[38px] px-2 rounded-lg border border-[#E4E8E2] text-xs bg-white text-[#17201C]"
                    >
                      <option value="public">公账</option>
                      <option value="private">私账</option>
                    </select>
                  </div>

                  <input
                    type="text"
                    maxLength={300}
                    value={note}
                    onChange={(e) => setField(item.id, 'note', e.target.value)}
                    placeholder="核实备注（可选）"
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#E4E8E2] text-xs text-[#17201C]"
                  />

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleIgnore(item)}
                      className="min-h-[40px] px-3.5 rounded-xl border border-[#E4E8E2] text-xs font-medium text-[#5D6963] hover:bg-[#F7F8F6] flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      忽略
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleConfirm(item)}
                      className="flex-1 min-h-[40px] px-4 rounded-xl bg-[#1F6E54] text-white text-xs font-semibold hover:bg-[#185742] flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer"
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
