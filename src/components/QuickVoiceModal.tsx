import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Layers, Sparkles, SquarePen, X } from 'lucide-react';
import { parseVoiceUtterance, VoiceParsedResult } from '../lib/voiceParser';
import { formatMoney } from '../lib/format';
import { isNativeAndroid, showAndroidSoftKeyboard } from '../lib/autoCaptureBridge';
import { EntryDraftPrefill } from './LedgerEntrySheet';

interface QuickVoiceModalProps {
  open: boolean;
  onClose: () => void;
  members: string[];
  onPrefillEntry: (draft: EntryDraftPrefill) => void;
  onDirectSave: (draft: VoiceParsedResult) => void;
  onDirectSaveBatch?: (drafts: VoiceParsedResult[]) => void;
  onToast: (msg: string) => void;
}

const EXAMPLE_SENTENCES = [
  '买青菜2斤8毛6，豆腐两块半',
  '买羊肉8斤。452块3毛4',
  '昨天买菜35元。买水果20块。打车15块5。',
  '今天收到武警研究院讲课费两百元',
];

export const QuickVoiceModal: React.FC<QuickVoiceModalProps> = ({
  open,
  onClose,
  members,
  onPrefillEntry,
  onDirectSave,
  onDirectSaveBatch,
  onToast,
}) => {
  const [text, setText] = useState('');
  const [keyboardReadyTip, setKeyboardReadyTip] = useState(false);
  const [excludedIdx, setExcludedIdx] = useState<number[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const isAndroid = useMemo(() => isNativeAndroid(), []);

  useEffect(() => {
    if (!open) {
      setKeyboardReadyTip(false);
      setExcludedIdx([]);
      return;
    }
    const t = window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 120);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    setExcludedIdx([]);
  }, [text]);

  const utterance = useMemo(() => parseVoiceUtterance(text, members), [text, members]);

  const activeItems = useMemo(
    () => utterance.items.filter((_, idx) => !excludedIdx.includes(idx)),
    [utterance.items, excludedIdx]
  );

  const summary = useMemo(() => {
    let totalExpense = 0;
    let totalIncome = 0;
    const catSums = new Map<string, number>();
    for (const it of activeItems) {
      if (it.type === 'income') totalIncome += it.amount;
      else totalExpense += it.amount;
      catSums.set(it.category, (catSums.get(it.category) || 0) + it.amount);
    }
    totalExpense = Math.round(totalExpense * 100) / 100;
    totalIncome = Math.round(totalIncome * 100) / 100;
    const sameType =
      activeItems.length > 0 && activeItems.every((i) => i.type === activeItems[0].type)
        ? activeItems[0].type
        : null;
    const sameTypeTotal =
      sameType === 'income' ? totalIncome : sameType === 'expense' ? totalExpense : 0;

    let dominantCategory = activeItems[0]?.category || '其他支出';
    let maxVal = -1;
    for (const [cat, val] of catSums.entries()) {
      if (val > maxVal) {
        maxVal = val;
        dominantCategory = cat;
      }
    }

    return { totalExpense, totalIncome, sameType, sameTypeTotal, dominantCategory };
  }, [activeItems]);

  if (!open) return null;

  const handleStartSpeak = async () => {
    const el = textareaRef.current;
    if (el) {
      el.focus();
      const len = el.value.length;
      try {
        el.setSelectionRange(len, len);
      } catch {
        // ignore selection range errors
      }
    }
    if (isAndroid) {
      await showAndroidSoftKeyboard();
    }
    setKeyboardReadyTip(true);
  };

  const buildCombinedSumDraft = (): VoiceParsedResult | null => {
    if (activeItems.length === 0 || !summary.sameType) return null;
    const first = activeItems[0];
    const combinedNote = activeItems
      .map((it) => it.note)
      .filter(Boolean)
      .join('；')
      .slice(0, 260);
    return {
      type: summary.sameType,
      amount: summary.sameTypeTotal,
      category: summary.dominantCategory,
      title: summary.dominantCategory,
      date: first.date,
      member: first.member,
      scope: first.scope,
      note: combinedNote,
      ...(first.memoryMatched ? { memoryMatched: first.memoryMatched } : {}),
    };
  };

  const handlePrefill = () => {
    if (activeItems.length === 0) {
      onToast('请先说出或输入包含金额的一句话');
      return;
    }
    const target = activeItems.length === 1 ? activeItems[0] : buildCombinedSumDraft() || activeItems[0];
    onPrefillEntry({
      type: target.type,
      amount: target.amount,
      category: target.category,
      date: target.date,
      member: target.member,
      scope: target.scope,
      note: target.note,
    });
    setText('');
    onClose();
  };

  const handleDirectSaveSingleOrAll = () => {
    if (activeItems.length === 0) {
      onToast('请先说出或输入包含金额的一句话');
      return;
    }
    if (activeItems.length === 1) {
      onDirectSave(activeItems[0]);
    } else if (onDirectSaveBatch) {
      onDirectSaveBatch(activeItems);
    } else {
      for (const item of activeItems) {
        onDirectSave(item);
      }
    }
    setText('');
    onClose();
  };

  const handleDirectSaveCombinedSum = () => {
    const combined = buildCombinedSumDraft();
    if (!combined) return;
    onDirectSave(combined);
    setText('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0E1E17]/45 backdrop-blur-[2px] sm:items-center"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-t-3xl border border-[#CBD8D1] bg-[#F4F7F5] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#DCE5E0] bg-white px-5 py-3.5">
          <div>
            <h2 className="text-[16px] font-bold text-[#1A2B23]">语音记账（支持连续记多笔）</h2>
            <p className="text-[11px] text-[#667870]">一口气说出今天多笔消费，自动拆分并汇总</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EFF4F1] text-[#4C5F56] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3.5 p-4 pb-6 max-h-[82vh] overflow-y-auto">
          <div className="rounded-2xl border border-[#CBD8D1] bg-white p-3.5 shadow-xs">
            <textarea
              ref={textareaRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={3}
              placeholder="点右下角“开始说”唤出手机输入法，用键盘自带的语音图标直接说多笔账，例如：买菜35元。买水果20块。打车15块。"
              className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#1A2B23] outline-none placeholder:text-[#96A59D]"
            />
            <div className="mt-2 flex items-center justify-between border-t border-[#E6ECE8] pt-2.5 gap-2">
              <span className="text-[11px] text-[#5B6E65]">
                点右侧按钮唤出手机键盘，用输入法语音输入
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                {text.trim() ? (
                  <button
                    type="button"
                    onClick={() => setText('')}
                    className="rounded-full border border-[#D4DFD9] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#52655C] cursor-pointer"
                  >
                    清空
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={handleStartSpeak}
                  className="rounded-full bg-[#15805D] px-4 py-2 text-[12px] font-semibold text-white hover:bg-[#116A4C] active:scale-95 transition cursor-pointer"
                >
                  开始说
                </button>
              </div>
            </div>
          </div>

          {keyboardReadyTip && (
            <div className="rounded-xl border border-[#B5D6C5] bg-[#EAF6EF] px-3.5 py-2 text-[11.5px] text-[#14533E] leading-relaxed">
              已打开输入光标：请直接按<strong>手机输入法键盘上的语音图标</strong>说话（支持一口气说出多笔，逗号或句号断句都能自动识别加总）。
            </div>
          )}

          {/* Example chips */}
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLE_SENTENCES.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => setText(ex)}
                className="rounded-xl border border-[#CDD9D2] bg-white px-2.5 py-1.5 text-[11px] text-[#43564D] hover:border-[#15805D] hover:text-[#15805D] cursor-pointer text-left"
              >
                {ex}
              </button>
            ))}
          </div>

          {/* Live parse preview */}
          {activeItems.length === 1 ? (
            (() => {
              const single = activeItems[0];
              return (
                <div className="rounded-2xl border border-[#9CCAB4] bg-[#ECF7F1] p-3.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#146546]">
                      <Sparkles className="h-3.5 w-3.5" />
                      已识别为{single.type === 'income' ? '收入' : '支出'}
                      {single.memoryMatched ? (
                        <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] text-[#15805D]">
                          已命中记忆：{single.memoryMatched}
                        </span>
                      ) : null}
                    </div>
                    <span
                      className={`text-[18px] font-bold tabular-nums ${
                        single.type === 'income' ? 'text-[#15805D]' : 'text-[#D93829]'
                      }`}
                    >
                      {single.type === 'income' ? '+' : '-'}
                      {formatMoney(single.amount)}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-[12px] text-[#284035]">
                    <div>
                      <span className="text-[#637B70]">分类：</span>
                      <span className="font-semibold">{single.category}</span>
                    </div>
                    <div>
                      <span className="text-[#637B70]">日期：</span>
                      <span className="font-medium tabular-nums">{single.date.slice(5)}</span>
                    </div>
                    <div>
                      <span className="text-[#637B70]">成员：</span>
                      <span className="font-medium">{single.member}</span>
                    </div>
                  </div>
                  <div className="mt-1.5 truncate text-[11px] text-[#566C61]">备注：{single.note}</div>
                </div>
              );
            })()
          ) : activeItems.length >= 2 ? (
            <div className="rounded-2xl border border-[#9CCAB4] bg-[#ECF7F1] overflow-hidden">
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-[#CBE3D6]">
                <div className="flex items-center gap-1.5 text-[12px] font-bold text-[#14533E]">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  <span>已识别 {activeItems.length} 笔账目</span>
                </div>
                <div className="text-right text-[13px] font-bold tabular-nums">
                  {summary.totalIncome > 0 && (
                    <span className="text-[#15805D] mr-2">收 +{formatMoney(summary.totalIncome)}</span>
                  )}
                  {summary.totalExpense > 0 && (
                    <span className="text-[#D93829]">支 -{formatMoney(summary.totalExpense)}</span>
                  )}
                </div>
              </div>
              <div className="bg-white/85 divide-y divide-[#E3EFE8] max-h-[170px] overflow-y-auto">
                {utterance.items.map((item, idx) => {
                  if (excludedIdx.includes(idx)) return null;
                  return (
                    <div key={`${idx}_${item.amount}`} className="px-3.5 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#1A2B23]">
                          <span>{item.category}</span>
                          <span className="text-[10.5px] font-normal text-[#637B70] tabular-nums">
                            {item.date.slice(5)}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#5B6E65] truncate">{item.note}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`text-[13px] font-bold tabular-nums ${
                            item.type === 'income' ? 'text-[#15805D]' : 'text-[#D93829]'
                          }`}
                        >
                          {item.type === 'income' ? '+' : '-'}
                          {formatMoney(item.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setExcludedIdx((prev) => [...prev, idx])}
                          aria-label="剔除此笔"
                          className="p-1 text-[#7D8F87] hover:text-[#B42318] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : text.trim() ? (
            <div className="rounded-xl border border-[#E6D5B8] bg-[#FFF8EB] px-3 py-2 text-[12px] text-[#8F5B10]">
              还没识别到金额，请带上数字或中文金额（如“68元”“8毛6”“两块半”“5分钱”“两百五”）。
            </div>
          ) : null}

          {activeItems.length <= 1 ? (
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={handlePrefill}
                disabled={activeItems.length === 0}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#B5CAC0] bg-white py-3 text-[13px] font-semibold text-[#1A2B23] disabled:opacity-45 cursor-pointer"
              >
                <SquarePen className="h-4 w-4" />
                填入修改
              </button>
              <button
                type="button"
                onClick={handleDirectSaveSingleOrAll}
                disabled={activeItems.length === 0}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#15805D] py-3 text-[13px] font-semibold text-white hover:bg-[#116A4C] disabled:opacity-45 cursor-pointer"
              >
                <Check className="h-4 w-4" />
                直接入账
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleDirectSaveSingleOrAll}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#15805D] py-3 text-[13px] font-semibold text-white hover:bg-[#116A4C] cursor-pointer"
                >
                  <Check className="h-4 w-4" />
                  逐笔入账（{activeItems.length} 笔）
                </button>
                {summary.sameType && (
                  <button
                    type="button"
                    onClick={handleDirectSaveCombinedSum}
                    className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-[#96C3AE] bg-white py-3 px-2 text-[12.5px] font-semibold text-[#14533E] hover:bg-[#ECF7F1] cursor-pointer"
                  >
                    <Layers className="h-4 w-4 shrink-0" />
                    <span className="truncate">加总记一笔 {formatMoney(summary.sameTypeTotal)}</span>
                  </button>
                )}
              </div>
              {summary.sameType && (
                <button
                  type="button"
                  onClick={handlePrefill}
                  className="w-full flex items-center justify-center gap-1 rounded-xl border border-[#CBD8D1] bg-white py-2 text-xs font-medium text-[#475951] hover:bg-[#F3F8F5] cursor-pointer"
                >
                  <SquarePen className="h-3.5 w-3.5" />
                  将汇总金额（{formatMoney(summary.sameTypeTotal)}）填入详情页微调
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
