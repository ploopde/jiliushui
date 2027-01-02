import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Delete,
  Fingerprint,
  KeyRound,
  Lock,
  ShieldAlert,
  Unlock,
} from 'lucide-react';
import { AppLockMode } from '../types';
import { HERO_IMAGE_URL } from '../constants';
import {
  generateRecoveryCode,
  hashAppPin,
  hashRecoveryCode,
  hasRegisteredBiometric,
  verifyAppPin,
  verifyBiometricUnlock,
  verifyRecoveryCode,
} from '../lib/appLock';

interface AppLockGateProps {
  mode: AppLockMode;
  pinHash?: string;
  hint?: string;
  recoveryHash?: string;
  householdName: string;
  isLoggedOut?: boolean;
  onUnlock: () => void;
  onEnablePinAndUnlock?: (
    pinHash: string,
    hint: string,
    recoveryHash: string
  ) => void | Promise<void>;
  onResetLockViaRecovery?: (next: {
    mode: 'off' | 'pin';
    pinHash?: string;
    hint?: string;
    recoveryHash?: string;
  }) => void | Promise<void>;
  onSwitchToPasswordless?: () => void | Promise<void>;
  onWipeResetAll?: () => void | Promise<void>;
}

const AmbientBackdrop: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto px-5 py-6 bg-[#0F3B2D]">
    <img
      src={HERO_IMAGE_URL}
      alt=""
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 h-full w-full object-cover scale-105 blur-[10px] opacity-38"
    />
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 bg-gradient-to-b from-[#0E3A2B]/80 via-[#18523F]/70 to-[#DCE9E1]/88"
    />
    <div
      aria-hidden="true"
      className="pointer-events-none fixed -top-24 left-1/2 -translate-x-1/2 h-72 w-72 rounded-full bg-[#A7E3C6]/18 blur-3xl"
    />
    <div className="relative z-10 w-full max-w-[366px] my-auto">{children}</div>
  </div>
);

export const AppLockGate: React.FC<AppLockGateProps> = ({
  mode,
  pinHash,
  hint,
  recoveryHash,
  householdName,
  isLoggedOut = false,
  onUnlock,
  onEnablePinAndUnlock,
  onResetLockViaRecovery,
  onSwitchToPasswordless,
  onWipeResetAll,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [showForgot, setShowForgot] = useState(false);
  const [switchOffAfterVerify, setSwitchOffAfterVerify] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);

  // Logged-out password-free login chooser -> optional PIN setup
  const [showSetPinForm, setShowSetPinForm] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [newPinConfirm, setNewPinConfirm] = useState('');
  const [newHint, setNewHint] = useState('');
  const [setupError, setSetupError] = useState('');
  const [pendingSetup, setPendingSetup] = useState<{
    pinHash: string;
    hint: string;
    recoveryHash: string;
    recoveryCode: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Recovery code verification inside locked screen
  const [recoveryInput, setRecoveryInput] = useState('');
  const [recoveryErr, setRecoveryErr] = useState('');
  const [recoveryVerified, setRecoveryVerified] = useState(false);
  const [resetPin, setResetPin] = useState('');
  const [resetPinConfirm, setResetPinConfirm] = useState('');
  const [resetHint, setResetHint] = useState(hint || '');
  const [resetErr, setResetErr] = useState('');
  const [pendingReset, setPendingReset] = useState<{
    pinHash: string;
    hint: string;
    recoveryHash: string;
    recoveryCode: string;
  } | null>(null);

  // Last-resort wipe-reset confirmation
  const [showWipeConfirm, setShowWipeConfirm] = useState(false);
  const [wipePhrase, setWipePhrase] = useState('');
  const [wipeBusy, setWipeBusy] = useState(false);

  const bioReady = mode === 'biometric' && hasRegisteredBiometric();

  const tryBio = async () => {
    if (!bioReady || bioBusy) return;
    setBioBusy(true);
    setError('');
    try {
      const ok = await verifyBiometricUnlock();
      if (ok) {
        if (switchOffAfterVerify && onSwitchToPasswordless) {
          await onSwitchToPasswordless();
        } else {
          onUnlock();
        }
      } else {
        setError('未完成指纹/面容验证，可直接输入数字密码');
      }
    } finally {
      setBioBusy(false);
    }
  };

  useEffect(() => {
    if (bioReady) {
      const t = window.setTimeout(tryBio, 260);
      return () => window.clearTimeout(t);
    }
  }, [bioReady]);

  const checkPin = async (candidate: string) => {
    const ok = await verifyAppPin(candidate, pinHash);
    if (ok) {
      setError('');
      if (switchOffAfterVerify && onSwitchToPasswordless) {
        await onSwitchToPasswordless();
      } else {
        onUnlock();
      }
    } else {
      setError('密码不正确，请再试一次');
      setPin('');
    }
  };

  const handleDigit = (d: string) => {
    if (pin.length >= 4) return;
    const next = pin + d;
    setPin(next);
    setError('');
    if (next.length === 4) {
      window.setTimeout(() => checkPin(next), 90);
    }
  };

  const handleBackspace = () => {
    setPin((p) => p.slice(0, -1));
    setError('');
  };

  const copyText = async (val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedCode(true);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handlePreparePinAndEnter = async () => {
    if (!/^\d{4}$/.test(newPin)) {
      setSetupError('请输入 4 位纯数字密码');
      return;
    }
    if (newPin !== newPinConfirm) {
      setSetupError('两次输入的 4 位密码不一致');
      return;
    }
    setSetupError('');
    const hashed = await hashAppPin(newPin);
    const code = generateRecoveryCode();
    const recHash = await hashRecoveryCode(code);
    setCopiedCode(false);
    setPendingSetup({
      pinHash: hashed,
      hint: newHint.trim().slice(0, 30),
      recoveryHash: recHash,
      recoveryCode: code,
    });
  };

  const handleVerifyRecovery = async () => {
    setRecoveryErr('');
    const ok = await verifyRecoveryCode(recoveryInput, recoveryHash);
    if (!ok) {
      setRecoveryErr('安全恢复码不正确，请核对字母与数字（不分大小写）');
      return;
    }
    setRecoveryVerified(true);
  };

  const handleResetPinViaRecovery = async () => {
    if (!/^\d{4}$/.test(resetPin)) {
      setResetErr('请输入 4 位纯数字新密码');
      return;
    }
    if (resetPin !== resetPinConfirm) {
      setResetErr('两次输入的 4 位密码不一致');
      return;
    }
    setResetErr('');
    const hashed = await hashAppPin(resetPin);
    const nextCode = generateRecoveryCode();
    const nextRecHash = await hashRecoveryCode(nextCode);
    setCopiedCode(false);
    setPendingReset({
      pinHash: hashed,
      hint: resetHint.trim().slice(0, 30),
      recoveryHash: nextRecHash,
      recoveryCode: nextCode,
    });
  };

  const handleWipeReset = async () => {
    if (wipePhrase.trim() !== '确认清空' || wipeBusy) return;
    setWipeBusy(true);
    try {
      await onWipeResetAll?.();
    } finally {
      setWipeBusy(false);
    }
  };

  // Logged out in 'off' mode: password-free user never needs a password
  if (isLoggedOut && mode === 'off') {
    return (
      <AmbientBackdrop>
        <div className="rounded-3xl border border-white/75 bg-white/94 backdrop-blur-md p-6 text-center shadow-[0_24px_60px_-16px_rgba(11,42,31,0.38)] space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E7F4EE] p-1.5 shadow-sm">
            <img src="/app-icon.png" alt="家流水" className="h-full w-full rounded-xl object-cover" />
          </div>
          <div>
            <p className="text-[11px] font-semibold tracking-wider text-[#15805D]">家庭离线记账 · 欢迎回来</p>
            <h1 className="mt-1 text-lg font-bold text-[#1A2B23]">
              {!householdName || householdName === '我的小家' ? '家流水' : householdName} · 选择登录方式
            </h1>
            <p className="mt-1 text-xs text-[#5E7067] leading-relaxed">
              当前为免密模式，点一下即可继续记账；如需保护隐私，也可设置 4 位数字密码。
            </p>
          </div>

          {pendingSetup ? (
            <div className="rounded-2xl border border-[#E5C890] bg-[#FFF9ED] p-4 text-left space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#8A4D16]">
                <KeyRound className="w-4 h-4 shrink-0" />
                请立即抄写或截图「安全恢复码」
              </div>
              <p className="text-[11px] text-[#7C4408] leading-relaxed">
                设置密码后每次进入都必须验证，只有凭此恢复码才能在忘密码时不丢账本重设密码。
              </p>
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E4D1A7] bg-white px-3 py-2.5">
                <span className="font-mono text-sm font-bold tracking-wider text-[#16211C] select-all">
                  {pendingSetup.recoveryCode}
                </span>
                <button
                  type="button"
                  onClick={() => copyText(pendingSetup.recoveryCode)}
                  className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-[#EAF3EF] px-2.5 py-1 text-[11px] font-semibold text-[#146546] cursor-pointer"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedCode ? '已复制' : '复制'}
                </button>
              </div>
              <button
                type="button"
                onClick={() =>
                  onEnablePinAndUnlock?.(
                    pendingSetup.pinHash,
                    pendingSetup.hint,
                    pendingSetup.recoveryHash
                  )
                }
                className="w-full min-h-[42px] rounded-xl bg-[#15805D] text-white text-xs font-semibold cursor-pointer"
              >
                我已保存恢复码，进入账本
              </button>
            </div>
          ) : (
            <>
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={onUnlock}
                  className="w-full min-h-[46px] px-4 rounded-2xl bg-[#1B6B50] text-white text-sm font-semibold hover:bg-[#14533E] shadow-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Unlock className="w-4 h-4" />
                  免密直接进入（适合长辈）
                </button>

                {onEnablePinAndUnlock && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowSetPinForm((v) => !v);
                      setSetupError('');
                    }}
                    className="w-full min-h-[44px] px-4 rounded-2xl border border-[#BFD2C7] bg-white text-[#14533E] text-sm font-semibold hover:bg-[#F3F8F5] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                    启用 4 位密码登录
                  </button>
                )}
              </div>

              {showSetPinForm && onEnablePinAndUnlock && (
                <div className="rounded-2xl border border-[#CFE0D6] bg-[#F5F9F6] p-3.5 text-left space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={newPin}
                      onChange={(e) => {
                        setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                        setSetupError('');
                      }}
                      placeholder="设置 4 位密码"
                      className="min-h-[38px] px-3 rounded-xl border border-[#C3D8CD] bg-white text-xs tabular-nums outline-none"
                    />
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={newPinConfirm}
                      onChange={(e) => {
                        setNewPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 4));
                        setSetupError('');
                      }}
                      placeholder="确认 4 位密码"
                      className="min-h-[38px] px-3 rounded-xl border border-[#C3D8CD] bg-white text-xs tabular-nums outline-none"
                    />
                  </div>
                  <input
                    type="text"
                    maxLength={30}
                    value={newHint}
                    onChange={(e) => setNewHint(e.target.value)}
                    placeholder="可选：密码提示（如：家门牌号）"
                    className="w-full min-h-[38px] px-3 rounded-xl border border-[#C3D8CD] bg-white text-xs outline-none"
                  />
                  {setupError && <p className="text-xs font-medium text-[#B42318]">{setupError}</p>}
                  <button
                    type="button"
                    onClick={handlePreparePinAndEnter}
                    className="w-full min-h-[40px] rounded-xl bg-[#15805D] text-white text-xs font-semibold cursor-pointer"
                  >
                    下一步：生成安全恢复码
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </AmbientBackdrop>
    );
  }

  return (
    <AmbientBackdrop>
      <div className="rounded-3xl border border-white/75 bg-white/94 backdrop-blur-md p-6 text-center shadow-[0_24px_60px_-16px_rgba(11,42,31,0.38)]">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E7F4EE] p-1.5 shadow-sm">
          <img src="/app-icon.png" alt="家流水" className="h-full w-full rounded-xl object-cover" />
        </div>
        <h1 className="mt-3 text-lg font-bold text-[#1A2B23]">
          {!householdName || householdName === '我的小家' ? '家流水' : householdName}
          {isLoggedOut ? ' · 密码登录' : '已锁定'}
        </h1>
        <p className="mt-1 text-xs text-[#5E7067]">
          {isLoggedOut
            ? bioReady
              ? '请使用指纹或输入 4 位数字密码进入账本'
              : '请输入 4 位数字密码进入账本'
            : bioReady
              ? '可使用指纹解锁，或输入 4 位数字密码'
              : '请输入 4 位数字密码解锁账本'}
        </p>

        {/* 4 PIN dots */}
        <div className="mt-5 flex items-center justify-center gap-4">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={`h-4 w-4 rounded-full border-2 transition ${
                i < pin.length
                  ? 'border-[#15805D] bg-[#15805D] scale-110'
                  : 'border-[#B6C8BE] bg-[#F4F8F6]'
              }`}
            />
          ))}
        </div>

        {error && (
          <p className="mt-3 rounded-xl bg-[#FDF1F0] px-3 py-1.5 text-xs font-medium text-[#B42318]">
            {error}
          </p>
        )}

        {switchOffAfterVerify && (
          <div className="mt-3 rounded-xl border border-[#9CCAB4] bg-[#ECF7F1] px-3 py-2 text-[11.5px] text-[#14533E] leading-relaxed">
            请先输入当前 4 位密码{bioReady ? '（或指纹）' : ''}验证身份，通过后将自动改为<strong>免密登录</strong>并进入。
          </div>
        )}

        {/* Keypad */}
        <div className="mt-5 grid grid-cols-3 gap-2.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => handleDigit(digit)}
              className="h-13 rounded-2xl border border-[#DCE5E0] bg-[#F7FAF8] text-xl font-bold text-[#1A2B23] active:scale-95 active:bg-[#E4F2EB] transition cursor-pointer"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            onClick={bioReady ? tryBio : undefined}
            disabled={!bioReady || bioBusy}
            aria-label="指纹解锁"
            className={`h-13 rounded-2xl border flex items-center justify-center transition ${
              bioReady
                ? 'border-[#A7D2BC] bg-[#E9F5EE] text-[#15805D] active:scale-95 cursor-pointer'
                : 'border-transparent bg-transparent text-transparent pointer-events-none'
            }`}
          >
            <Fingerprint className="h-6 w-6" />
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="h-13 rounded-2xl border border-[#DCE5E0] bg-[#F7FAF8] text-xl font-bold text-[#1A2B23] active:scale-95 active:bg-[#E4F2EB] transition cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            aria-label="退格"
            className="h-13 rounded-2xl border border-[#DCE5E0] bg-[#F7FAF8] text-[#4D6057] flex items-center justify-center active:scale-95 active:bg-[#E7ECE9] transition cursor-pointer"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex items-center justify-center gap-4">
          {onSwitchToPasswordless && (
            <button
              type="button"
              onClick={() => {
                setSwitchOffAfterVerify((v) => !v);
                setError('');
              }}
              className={`text-xs font-medium underline underline-offset-4 cursor-pointer ${
                switchOffAfterVerify ? 'text-[#146546] font-semibold' : 'text-[#4F635A]'
              }`}
            >
              {switchOffAfterVerify ? '取消改回免密' : '改回免密登录'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setShowForgot((v) => !v);
              setRecoveryErr('');
            }}
            className="text-xs font-medium text-[#4F635A] underline underline-offset-4 cursor-pointer"
          >
            忘记密码了？
          </button>
        </div>

        {showForgot && (
          <div className="mt-3 space-y-2.5 text-left">
            <div className="rounded-2xl border border-[#DCE5E0] bg-[#F7FAF8] p-3 text-xs text-[#2E3F37] space-y-1.5">
              <p>
                {hint ? (
                  <>
                    密码提示：<span className="font-bold text-[#14533E]">{hint}</span>
                  </>
                ) : (
                  '未填写密码提示。为严格保护隐私，本软件不提供无验证直接进入账本的入口。'
                )}
              </p>
              {bioReady && (
                <p className="text-[11px] text-[#15805D]">
                  提示：也可点数字键盘左下角指纹图标尝试指纹/面容解锁。
                </p>
              )}
            </div>

            {onResetLockViaRecovery && recoveryHash ? (
              <div className="rounded-2xl border border-[#E5C890] bg-[#FFF9ED] p-3 text-xs space-y-2">
                {pendingReset ? (
                  <>
                    <p className="font-bold text-[#8A4D16]">已生成新的安全恢复码，请务必抄下：</p>
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E4D1A7] bg-white px-3 py-2">
                      <span className="font-mono text-sm font-bold tracking-wider text-[#16211C] select-all">
                        {pendingReset.recoveryCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText(pendingReset.recoveryCode)}
                        className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-[#EAF3EF] px-2 py-1 text-[11px] font-semibold text-[#146546] cursor-pointer"
                      >
                        {copiedCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedCode ? '已复制' : '复制'}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onResetLockViaRecovery({
                          mode: 'pin',
                          pinHash: pendingReset.pinHash,
                          hint: pendingReset.hint,
                          recoveryHash: pendingReset.recoveryHash,
                        })
                      }
                      className="w-full min-h-[38px] rounded-xl bg-[#15805D] text-white font-semibold cursor-pointer"
                    >
                      我已保存新恢复码，立即进入
                    </button>
                  </>
                ) : recoveryVerified ? (
                  <>
                    <p className="font-bold text-[#14533E]">恢复码核验通过，请选择处理方式：</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        value={resetPin}
                        onChange={(e) => {
                          setResetPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                          setResetErr('');
                        }}
                        placeholder="设新 4 位密码"
                        className="min-h-[36px] px-2.5 rounded-lg border border-[#C3D8CD] bg-white text-xs tabular-nums outline-none"
                      />
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        value={resetPinConfirm}
                        onChange={(e) => {
                          setResetPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 4));
                          setResetErr('');
                        }}
                        placeholder="确认新密码"
                        className="min-h-[36px] px-2.5 rounded-lg border border-[#C3D8CD] bg-white text-xs tabular-nums outline-none"
                      />
                    </div>
                    <input
                      type="text"
                      maxLength={30}
                      value={resetHint}
                      onChange={(e) => setResetHint(e.target.value)}
                      placeholder="可选：更新密码提示"
                      className="w-full min-h-[36px] px-2.5 rounded-lg border border-[#C3D8CD] bg-white text-xs outline-none"
                    />
                    {resetErr && <p className="text-[11px] font-medium text-[#B42318]">{resetErr}</p>}
                    <button
                      type="button"
                      onClick={handleResetPinViaRecovery}
                      className="w-full min-h-[36px] rounded-xl bg-[#15805D] text-white font-semibold cursor-pointer"
                    >
                      保存新密码并保留全部账目
                    </button>
                    <button
                      type="button"
                      onClick={() => onResetLockViaRecovery({ mode: 'off' })}
                      className="w-full min-h-[34px] rounded-xl border border-[#C7B384] bg-white text-[#7C4408] font-semibold cursor-pointer"
                    >
                      改回免密直接进入（保留全部账目）
                    </button>
                  </>
                ) : (
                  <>
                    <p className="font-semibold text-[#7C4408] flex items-center gap-1">
                      <KeyRound className="w-3.5 h-3.5 shrink-0" />
                      凭「安全恢复码」找回（保留全部账目）
                    </p>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={recoveryInput}
                        onChange={(e) => {
                          setRecoveryInput(e.target.value.toUpperCase());
                          setRecoveryErr('');
                        }}
                        placeholder="输入 JLS-XXXX-XXXX"
                        className="flex-1 min-h-[36px] px-2.5 rounded-lg border border-[#E0C896] bg-white font-mono text-xs outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleVerifyRecovery}
                        className="min-h-[36px] px-3 rounded-lg bg-[#B45309] text-white font-semibold shrink-0 cursor-pointer"
                      >
                        验证
                      </button>
                    </div>
                    {recoveryErr && <p className="text-[11px] font-medium text-[#B42318]">{recoveryErr}</p>}
                  </>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-[#E5C890] bg-[#FFF9ED] p-3 text-[11px] text-[#7C4408] leading-relaxed">
                当前密码设置时尚未生成安全恢复码。因纯单机无后台，为防止他人偷看私密账目，若实在想不起密码只能清空本机数据重新开始（若有加密备份，清空后可再导入恢复）。
              </div>
            )}

            {onWipeResetAll && (
              <div className="rounded-2xl border border-[#F2C7C4] bg-[#FDF2F2] p-3 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setShowWipeConfirm((v) => !v);
                    setWipePhrase('');
                  }}
                  className="w-full flex items-center justify-between gap-2 font-semibold text-[#B42318] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    实在无法找回？清空本机账目并重置软件
                  </span>
                  <span className="text-[10px]">{showWipeConfirm ? '收起' : '展开'}</span>
                </button>
                {showWipeConfirm && (
                  <div className="mt-2.5 pt-2.5 border-t border-[#F4D3D0] space-y-2 text-[11px] text-[#8E1C14]">
                    <p className="leading-relaxed flex items-start gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      此操作会彻底清除本机所有账目与密码，确保隐私绝不泄露给他人。若你导出过备份文件，重置后可在“我的 → 备份”导入恢复。
                    </p>
                    <input
                      type="text"
                      value={wipePhrase}
                      onChange={(e) => setWipePhrase(e.target.value)}
                      placeholder="请输入：确认清空"
                      className="w-full min-h-[34px] px-2.5 rounded-lg border border-[#E7B5B0] bg-white text-xs text-[#16211C] outline-none"
                    />
                    <button
                      type="button"
                      disabled={wipePhrase.trim() !== '确认清空' || wipeBusy}
                      onClick={handleWipeReset}
                      className="w-full min-h-[36px] rounded-xl bg-[#B42318] text-white font-semibold disabled:opacity-45 cursor-pointer"
                    >
                      {wipeBusy ? '正在清空…' : '清空全部本地账目并重置'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </AmbientBackdrop>
  );
};
