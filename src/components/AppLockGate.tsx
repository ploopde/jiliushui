import React, { useEffect, useState } from 'react';
import { Delete, Fingerprint, Lock, ShieldCheck } from 'lucide-react';
import { AppLockMode } from '../types';
import { hasRegisteredBiometric, verifyAppPin, verifyBiometricUnlock } from '../lib/appLock';

interface AppLockGateProps {
  mode: AppLockMode;
  pinHash?: string;
  hint?: string;
  householdName: string;
  onUnlock: () => void;
  onDisableLockAfterForgot?: () => void;
}

export const AppLockGate: React.FC<AppLockGateProps> = ({
  mode,
  pinHash,
  hint,
  householdName,
  onUnlock,
  onDisableLockAfterForgot,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [showForgot, setShowForgot] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);
  const bioReady = mode === 'biometric' && hasRegisteredBiometric();

  const tryBio = async () => {
    if (!bioReady || bioBusy) return;
    setBioBusy(true);
    setError('');
    try {
      const ok = await verifyBiometricUnlock();
      if (ok) onUnlock();
      else setError('未完成指纹/面容验证，可直接输入数字密码');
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
      onUnlock();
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

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#EAF2ED] px-5">
      <div className="w-full max-w-[360px] rounded-3xl border border-[#C2D6CB] bg-white p-6 text-center shadow-xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E7F4EE] text-[#15805D]">
          <Lock className="h-7 w-7" />
        </div>
        <h1 className="mt-3 text-lg font-bold text-[#1A2B23]">{householdName || '家流水'}已锁定</h1>
        <p className="mt-1 text-xs text-[#64766E]">
          {bioReady
            ? '可使用指纹解锁，或输入 4 位数字密码'
            : '请输入 4 位数字密码进入账本（离开或锁定后自动上锁）'}
        </p>

        {/* 4 PIN dots */}
        <div className="mt-6 flex items-center justify-center gap-4">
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

        {/* Keypad */}
        <div className="mt-6 grid grid-cols-3 gap-3">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => handleDigit(digit)}
              className="h-14 rounded-2xl border border-[#DCE5E0] bg-[#F7FAF8] text-xl font-bold text-[#1A2B23] active:scale-95 active:bg-[#E4F2EB] transition cursor-pointer"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            onClick={bioReady ? tryBio : undefined}
            disabled={!bioReady || bioBusy}
            aria-label="指纹解锁"
            className={`h-14 rounded-2xl border flex items-center justify-center transition ${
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
            className="h-14 rounded-2xl border border-[#DCE5E0] bg-[#F7FAF8] text-xl font-bold text-[#1A2B23] active:scale-95 active:bg-[#E4F2EB] transition cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            aria-label="退格"
            className="h-14 rounded-2xl border border-[#DCE5E0] bg-[#F7FAF8] text-[#4D6057] flex items-center justify-center active:scale-95 active:bg-[#E7ECE9] transition cursor-pointer"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowForgot((v) => !v)}
          className="mt-5 text-xs font-medium text-[#5F736A] underline underline-offset-4 cursor-pointer"
        >
          忘记密码了？
        </button>

        {showForgot && (
          <div className="mt-3 rounded-2xl border border-[#E7DABF] bg-[#FFF9ED] p-3 text-left text-xs text-[#7C4408] space-y-2">
            {hint ? (
              <p>
                密码提示：<span className="font-bold">{hint}</span>
              </p>
            ) : (
              <p>未填写密码提示。为方便长辈免遗忘，你也可以随时关闭应用锁（账本数据不会丢失）。</p>
            )}
            {onDisableLockAfterForgot && (
              <button
                type="button"
                onClick={onDisableLockAfterForgot}
                className="w-full min-h-[34px] rounded-xl bg-white border border-[#DCC493] text-[#7C4408] font-semibold flex items-center justify-center gap-1 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                关闭应用锁并直接进入（保留全部账目）
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
