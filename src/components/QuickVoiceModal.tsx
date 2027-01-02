import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Mic, MicOff, Sparkles, SquarePen, X } from 'lucide-react';
import { parseVoiceSentence, VoiceParsedResult } from '../lib/voiceParser';
import { formatMoney } from '../lib/format';
import { EntryDraftPrefill } from './LedgerEntrySheet';

interface QuickVoiceModalProps {
  open: boolean;
  onClose: () => void;
  members: string[];
  onPrefillEntry: (draft: EntryDraftPrefill) => void;
  onDirectSave: (draft: VoiceParsedResult) => void;
  onToast: (msg: string) => void;
}

const EXAMPLE_SENTENCES = [
  '昨天菜市场买排骨68元',
  '今天收到武警研究院讲课费两百元',
  '打车去医院花了35块5',
  '前天发工资8500元',
];

interface SpeechRecLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<{ 0?: { transcript?: string } }> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

function getSpeechCtor(): (new () => SpeechRecLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecLike;
    webkitSpeechRecognition?: new () => SpeechRecLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export const QuickVoiceModal: React.FC<QuickVoiceModalProps> = ({
  open,
  onClose,
  members,
  onPrefillEntry,
  onDirectSave,
  onToast,
}) => {
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const recRef = useRef<SpeechRecLike | null>(null);
  const supported = useMemo(() => Boolean(getSpeechCtor()), []);

  useEffect(() => {
    if (!open) {
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
    }
  }, [open]);

  const parsed = useMemo(() => parseVoiceSentence(text, members), [text, members]);

  if (!open) return null;

  const toggleMic = () => {
    if (listening) {
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }
    const Ctor = getSpeechCtor();
    if (!Ctor) {
      onToast('当前浏览器/手机内核不支持直接语音识别，可直接点键盘麦克风或打字输入');
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = 'zh-CN';
      rec.interimResults = true;
      rec.continuous = false;
      rec.onresult = (ev) => {
        const chunks: string[] = [];
        for (let i = 0; i < ev.results.length; i++) {
          const t = ev.results[i]?.[0]?.transcript;
          if (t) chunks.push(t);
        }
        if (chunks.length > 0) setText(chunks.join(''));
      };
      rec.onerror = (ev) => {
        setListening(false);
        if (ev.error === 'not-allowed') onToast('请先允许麦克风权限后再试');
        else if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
          onToast('语音识别暂不可用，请用手机输入法语音或直接打字');
        }
      };
      rec.onend = () => setListening(false);
      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
      onToast('启动麦克风失败，请直接使用输入法语音或打字');
    }
  };

  const handlePrefill = () => {
    if (!parsed) {
      onToast('请先说出或输入包含金额的一句话');
      return;
    }
    onPrefillEntry({
      type: parsed.type,
      amount: parsed.amount,
      category: parsed.category,
      date: parsed.date,
      member: parsed.member,
      scope: parsed.scope,
      note: parsed.note,
    });
    setText('');
    onClose();
  };

  const handleDirectSave = () => {
    if (!parsed) {
      onToast('请先说出或输入包含金额的一句话');
      return;
    }
    onDirectSave(parsed);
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
            <h2 className="text-[16px] font-bold text-[#1A2B23]">一句话语音记账</h2>
            <p className="text-[11px] text-[#667870]">完全离线解析金额、日期、分类与对方单位</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EFF4F1] text-[#4C5F56]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3.5 p-4 pb-6">
          <div className="rounded-2xl border border-[#CBD8D1] bg-white p-3.5 shadow-xs">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={3}
              placeholder="例如：昨天菜市场买排骨68元，或：今天收到讲课费一千二"
              className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#1A2B23] outline-none placeholder:text-[#96A59D]"
            />
            <div className="mt-2 flex items-center justify-between border-t border-[#E6ECE8] pt-2.5">
              <span className="text-[11px] text-[#667870]">
                {listening
                  ? '正在聆听，请说一句话…'
                  : supported
                  ? '点右侧按钮说话，或用键盘语音'
                  : '可用手机输入法麦克风直接转文字'}
              </span>
              <button
                type="button"
                onClick={toggleMic}
                className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[12px] font-semibold transition ${
                  listening
                    ? 'animate-pulse bg-[#D93829] text-white'
                    : 'bg-[#15805D] text-white hover:bg-[#116A4C]'
                }`}
              >
                {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                {listening ? '停止' : '开始说'}
              </button>
            </div>
          </div>

          {/* Example chips */}
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLE_SENTENCES.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => setText(ex)}
                className="rounded-xl border border-[#CDD9D2] bg-white px-2.5 py-1.5 text-[11px] text-[#43564D] hover:border-[#15805D] hover:text-[#15805D]"
              >
                {ex}
              </button>
            ))}
          </div>

          {/* Live parse preview */}
          {parsed ? (
            <div className="rounded-2xl border border-[#9CCAB4] bg-[#ECF7F1] p-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#146546]">
                  <Sparkles className="h-3.5 w-3.5" />
                  已识别为{parsed.type === 'income' ? '收入' : '支出'}
                  {parsed.memoryMatched ? (
                    <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] text-[#15805D]">
                      已命中记忆：{parsed.memoryMatched}
                    </span>
                  ) : null}
                </div>
                <span
                  className={`text-[18px] font-bold tabular-nums ${
                    parsed.type === 'income' ? 'text-[#15805D]' : 'text-[#D93829]'
                  }`}
                >
                  {parsed.type === 'income' ? '+' : '-'}¥{formatMoney(parsed.amount)}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2 text-[12px] text-[#284035]">
                <div>
                  <span className="text-[#637B70]">分类：</span>
                  <span className="font-semibold">{parsed.category}</span>
                </div>
                <div>
                  <span className="text-[#637B70]">日期：</span>
                  <span className="font-medium tabular-nums">{parsed.date.slice(5)}</span>
                </div>
                <div>
                  <span className="text-[#637B70]">成员：</span>
                  <span className="font-medium">{parsed.member}</span>
                </div>
              </div>
              <div className="mt-1.5 truncate text-[11px] text-[#566C61]">备注：{parsed.note}</div>
            </div>
          ) : text.trim() ? (
            <div className="rounded-xl border border-[#E6D5B8] bg-[#FFF8EB] px-3 py-2 text-[12px] text-[#8F5B10]">
              还没识别到金额，请带上数字或中文金额（如“68元”“两百五”“一千二”）。
            </div>
          ) : null}

          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={handlePrefill}
              disabled={!parsed}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#B5CAC0] bg-white py-3 text-[13px] font-semibold text-[#1A2B23] disabled:opacity-45"
            >
              <SquarePen className="h-4 w-4" />
              填入修改
            </button>
            <button
              type="button"
              onClick={handleDirectSave}
              disabled={!parsed}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#15805D] py-3 text-[13px] font-semibold text-white hover:bg-[#116A4C] disabled:opacity-45"
            >
              <Check className="h-4 w-4" />
              直接入账
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
