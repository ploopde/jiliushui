import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, Mic, MicOff, Settings, Sparkles, SquarePen, X } from 'lucide-react';
import { parseVoiceSentence, VoiceParsedResult } from '../lib/voiceParser';
import { formatMoney } from '../lib/format';
import {
  getAndroidSpeechCapabilities,
  isNativeAndroid,
  openAndroidAppDetailsSettings,
  requestAndroidMicPermission,
  startAndroidNativeSpeech,
} from '../lib/autoCaptureBridge';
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
  '买羊肉8斤，452块3毛4',
  '今天收到武警研究院讲课费两百元',
  '打车去医院花了35块5',
  '前天发工资一万二',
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

type MicGuideState = 'none' | 'android-denied' | 'android-service' | 'web-denied';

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
  const [micGuide, setMicGuide] = useState<MicGuideState>('none');
  const recRef = useRef<SpeechRecLike | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const supported = useMemo(() => Boolean(getSpeechCtor()), []);
  const isAndroid = useMemo(() => isNativeAndroid(), []);

  useEffect(() => {
    if (!open) {
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      setMicGuide('none');
    }
  }, [open]);

  const parsed = useMemo(() => parseVoiceSentence(text, members), [text, members]);

  if (!open) return null;

  const focusTextareaForKeyboardMic = () => {
    window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 60);
  };

  const tryAndroidNativeFallback = async (): Promise<'ok' | 'cancelled' | 'unsupported'> => {
    const res = await startAndroidNativeSpeech();
    if (!res.supported) return 'unsupported';
    if (res.text) {
      setText((prev) => (prev.trim() ? `${prev.trim()}，${res.text}` : res.text));
      setMicGuide('none');
      return 'ok';
    }
    return 'cancelled';
  };

  const toggleMic = async () => {
    if (listening) {
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }

    setMicGuide('none');

    // On Android APK, verify real OS permission separately from system speech-engine availability
    if (isAndroid) {
      let granted = await requestAndroidMicPermission();
      const caps = await getAndroidSpeechCapabilities();
      if (!granted) granted = caps.micPermissionGranted;

      if (!granted) {
        setMicGuide('android-denied');
        onToast('需要先在系统设置中允许“麦克风”权限');
        return;
      }

      // If system speech Intent exists on this phone, use it first (avoids WebView blocking)
      if (caps.hasSystemSpeech) {
        const nativeRes = await tryAndroidNativeFallback();
        if (nativeRes !== 'unsupported') {
          return;
        }
      }

      // Mic permission IS granted, but phone lacks standalone Google/system RecognizerIntent.
      // Never falsely claim "权限未打开" — try WebView SpeechRecognition only if present, else guide keyboard mic.
      const CtorAndroid = getSpeechCtor();
      if (!CtorAndroid) {
        setMicGuide('android-service');
        focusTextareaForKeyboardMic();
        onToast('已为你点开输入框，直接按键盘上的话筒🎤说话即可');
        return;
      }
    }

    const Ctor = getSpeechCtor();
    if (!Ctor) {
      setMicGuide('web-denied');
      focusTextareaForKeyboardMic();
      onToast('当前环境不支持网页直连录音，可直接点键盘话筒🎤或打字');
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
      rec.onerror = async (ev) => {
        setListening(false);
        const errCode = ev.error || '';
        if (isAndroid) {
          // On Android we ALREADY verified RECORD_AUDIO above; WebView 'not-allowed' means WebView lacks Google speech service, NOT denied OS permission.
          const nativeRes = await tryAndroidNativeFallback();
          if (nativeRes === 'unsupported' && errCode !== 'no-speech' && errCode !== 'aborted') {
            setMicGuide('android-service');
            focusTextareaForKeyboardMic();
          }
          return;
        }
        if (errCode === 'not-allowed') {
          setMicGuide('web-denied');
          onToast('麦克风权限未开启，请看上方一键指引');
        } else if (errCode !== 'no-speech' && errCode !== 'aborted') {
          onToast('语音识别暂不可用，请用手机输入法语音或直接打字');
        }
      };
      rec.onend = () => setListening(false);
      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
      if (isAndroid) {
        const nativeRes = await tryAndroidNativeFallback();
        if (nativeRes === 'unsupported') {
          setMicGuide('android-service');
          focusTextareaForKeyboardMic();
        }
      } else {
        setMicGuide('web-denied');
      }
    }
  };

  const handleOpenAndroidPerms = async () => {
    const opened = await openAndroidAppDetailsSettings();
    if (!opened) {
      onToast('请在手机“设置 → 应用管理 → 家流水 → 权限”里开启“麦克风”');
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
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EFF4F1] text-[#4C5F56] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3.5 p-4 pb-6 max-h-[80vh] overflow-y-auto">
          <div className="rounded-2xl border border-[#CBD8D1] bg-white p-3.5 shadow-xs">
            <textarea
              ref={textareaRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={3}
              placeholder="例如：昨天菜市场买排骨68元，或：今天收到讲课费一千二"
              className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#1A2B23] outline-none placeholder:text-[#96A59D]"
            />
            <div className="mt-2 flex items-center justify-between border-t border-[#E6ECE8] pt-2.5 gap-2">
              <span className="text-[11px] text-[#667870]">
                {listening
                  ? '正在聆听，请说一句话…'
                  : supported || isAndroid
                  ? '点右侧按钮说话，或用键盘语音'
                  : '可用手机输入法麦克风直接转文字'}
              </span>
              <button
                type="button"
                onClick={toggleMic}
                className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[12px] font-semibold transition shrink-0 cursor-pointer ${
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

          {/* Inline 1-tap microphone permission guidance when blocked or unavailable */}
          {micGuide !== 'none' && (
            <div className="rounded-2xl border border-[#E7CFA2] bg-[#FFF8EB] p-3.5 space-y-2.5">
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-[#B45309] shrink-0 mt-0.5" />
                <div className="text-xs text-[#7C4408] space-y-1 leading-relaxed">
                  {micGuide === 'android-denied' ? (
                    <>
                      <p className="font-bold">麦克风权限未打开，按下面 2 步一步到位开启：</p>
                      <p>
                        点下方按钮直接进入本应用设置 → 点 <strong>「权限」</strong> → 点{' '}
                        <strong>「麦克风」</strong> → 选 <strong>「仅使用期间允许」</strong>。
                      </p>
                    </>
                  ) : micGuide === 'android-service' ? (
                    <>
                      <p className="font-bold">麦克风权限已开启，可用手机输入法直接语音输入</p>
                      <p>
                        本机未安装系统内置独立语音弹窗（华为/荣耀等常见），已为你点开上方输入框：直接按<strong>手机键盘上的小话筒🎤按键</strong>说“买羊肉8斤，452块3毛4”，会自动转成文字并精准识别出 <strong>452.34 元 · 买菜做饭</strong>。
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-bold">浏览器未开启麦克风权限</p>
                      <p>
                        请点浏览器网址栏左侧的<strong>权限/锁图标</strong>，把「麦克风」改成「允许」后重试；在手机上也可直接点输入框，用输入法小话筒🎤语音输入。
                      </p>
                    </>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {isAndroid && micGuide === 'android-denied' ? (
                  <>
                    <button
                      type="button"
                      onClick={handleOpenAndroidPerms}
                      className="flex-1 min-h-[36px] px-3 rounded-xl bg-[#B45309] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Settings className="w-3.5 h-3.5" />
                      一键直达权限设置
                    </button>
                    <button
                      type="button"
                      onClick={toggleMic}
                      className="min-h-[36px] px-3.5 rounded-xl border border-[#DEC18C] bg-white text-[#7C4408] text-xs font-semibold cursor-pointer"
                    >
                      已开启，再试一次
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMicGuide('none');
                      focusTextareaForKeyboardMic();
                    }}
                    className="flex-1 min-h-[36px] px-3.5 rounded-xl bg-[#15805D] text-white text-xs font-semibold cursor-pointer"
                  >
                    知道了，去点输入框键盘话筒🎤
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Example chips */}
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLE_SENTENCES.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => setText(ex)}
                className="rounded-xl border border-[#CDD9D2] bg-white px-2.5 py-1.5 text-[11px] text-[#43564D] hover:border-[#15805D] hover:text-[#15805D] cursor-pointer"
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
                  {parsed.type === 'income' ? '+' : '-'}
                  {formatMoney(parsed.amount)}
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
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#B5CAC0] bg-white py-3 text-[13px] font-semibold text-[#1A2B23] disabled:opacity-45 cursor-pointer"
            >
              <SquarePen className="h-4 w-4" />
              填入修改
            </button>
            <button
              type="button"
              onClick={handleDirectSave}
              disabled={!parsed}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#15805D] py-3 text-[13px] font-semibold text-white hover:bg-[#116A4C] disabled:opacity-45 cursor-pointer"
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
