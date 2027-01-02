import { useState } from 'react';
import { Check, Copy, ChevronLeft, KeyRound, Lock, ShieldCheck, Smartphone } from 'lucide-react';
import { AppTab } from '../types';
import { generateRecoveryCode, hashAppPin, hashRecoveryCode } from '../lib/appLock';
import { APP_VERSION } from '../version';
import { FeatureIntroSection } from './FeatureIntroSection';
import { HuaweiInstallModal, isHuaweiDevice } from './HuaweiInstallGuide';

export interface InitialLockConfig {
  mode: 'pin';
  pinHash: string;
  hint: string;
  recoveryHash: string;
}

interface WelcomeScreenProps {
  onSignIn: () => Promise<void>;
  onUseLocal: (lockConfig?: InitialLockConfig) => void;
  isNativeApp?: boolean;
  isPreview?: boolean;
  onBackToHome?: () => void;
  onJumpTab?: (tab: AppTab) => void;
  error: string | null;
}

export function WelcomeScreen({
  onSignIn,
  onUseLocal,
  isNativeApp = false,
  isPreview = false,
  onBackToHome,
  onJumpTab,
  error,
}: WelcomeScreenProps) {
  const [loading, setLoading] = useState(false);
  const [showPinSetup, setShowPinSetup] = useState(false);
  const [pin, setPin] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinHint, setPinHint] = useState('');
  const [pinErr, setPinErr] = useState('');
  const [generatedRecovery, setGeneratedRecovery] = useState('');
  const [pendingLockConfig, setPendingLockConfig] = useState<InitialLockConfig | null>(null);
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [showHuaweiGuide, setShowHuaweiGuide] = useState(false);
  const [guideToast, setGuideToast] = useState('');
  const huaweiDetected = isHuaweiDevice();

  const flashGuideToast = (msg: string) => {
    setGuideToast(msg);
    setTimeout(() => setGuideToast(''), 2400);
  };

  const handleLogin = async () => {
    setLoading(true);
    try {
      await onSignIn();
    } finally {
      setLoading(false);
    }
  };

  const handleStartWithPin = async () => {
    if (!/^\d{4}$/.test(pin)) {
      setPinErr('请输入 4 位纯数字密码');
      return;
    }
    if (pin !== pinConfirm) {
      setPinErr('两次输入的密码不一致');
      return;
    }
    setPinErr('');
    const pinHash = await hashAppPin(pin);
    const code = generateRecoveryCode();
    const recoveryHash = await hashRecoveryCode(code);
    setGeneratedRecovery(code);
    setCopiedRecovery(false);
    setPendingLockConfig({
      mode: 'pin',
      pinHash,
      hint: pinHint.trim().slice(0, 30),
      recoveryHash,
    });
  };

  const handleCopyRecovery = async () => {
    if (!generatedRecovery) return;
    try {
      await navigator.clipboard.writeText(generatedRecovery);
      setCopiedRecovery(true);
      flashGuideToast('已复制安全恢复码');
    } catch {
      flashGuideToast('请手动抄写或截图保存恢复码');
    }
  };

  return (
    <div className="min-h-screen bg-[#E6ECE5] text-[#16211C] flex justify-center">
      <div className="w-full max-w-[460px] min-h-screen bg-[#F4F6F3] flex flex-col sm:shadow-[0_0_48px_-12px_rgba(22,33,28,0.18)]">
        <header className="px-4 h-14 flex items-center justify-between gap-4 bg-white/95 border-b border-[#E5EAE4] sticky top-0 z-20">
          <div className="flex items-center gap-1.5 min-w-0">
            {isPreview && onBackToHome && (
              <button
                type="button"
                onClick={onBackToHome}
                aria-label="返回首页"
                className="min-h-[38px] min-w-[34px] -ml-1.5 flex items-center justify-center rounded-xl text-[#3E4944] hover:bg-[#F1F4F0] cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="text-lg font-bold tracking-tight text-[#16211C] whitespace-nowrap">
                {isPreview ? '功能介绍' : '家流水'}
              </span>
              <span className="text-[11px] font-medium text-[#6B7872] tabular-nums whitespace-nowrap">
                {APP_VERSION}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={
              isPreview && onBackToHome
                ? onBackToHome
                : isNativeApp
                  ? () => onUseLocal()
                  : handleLogin
            }
            disabled={loading}
            className="min-h-[36px] px-3.5 rounded-xl bg-[#1B6B50] text-white text-xs font-semibold hover:bg-[#14533E] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
          >
            {isPreview ? '返回首页' : loading ? '登录中…' : '免密进入'}
          </button>
        </header>

        <main className="flex-1 px-4 py-5">
          <FeatureIntroSection
            showFooter={false}
            onOpenPending={onJumpTab ? () => onJumpTab('pending') : undefined}
            onOpenLedger={onJumpTab ? () => onJumpTab('ledger') : undefined}
            onOpenAA={onJumpTab ? () => onJumpTab('aa') : undefined}
            onOpenAnalytics={onJumpTab ? () => onJumpTab('analytics') : undefined}
            actions={
              isPreview && onBackToHome ? (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={onBackToHome}
                    className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[#1B6B50] text-white text-sm font-semibold hover:bg-[#14533E] shadow-[0_12px_24px_-12px_rgba(27,107,80,0.65)] active:scale-[0.99] transition-all cursor-pointer"
                  >
                    返回首页继续记账
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowHuaweiGuide(true)}
                    className="w-full min-h-[42px] px-4 py-2.5 rounded-2xl bg-[#FFF8EB] border border-[#F5D9A6] text-[#8A4D16] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#FEF0D4] transition-colors cursor-pointer"
                  >
                    <Smartphone className="w-4 h-4 shrink-0" />
                    {huaweiDetected ? '华为手机安装步骤（当前设备推荐查看）' : '华为手机安装步骤指引'}
                  </button>
                  <p className="text-center text-xs text-[#5F6C66]">
                    点击下方任意介绍卡片，可直接进入对应功能
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => onUseLocal()}
                    className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[#1B6B50] text-white text-sm font-semibold hover:bg-[#14533E] shadow-[0_12px_24px_-12px_rgba(27,107,80,0.65)] active:scale-[0.99] transition-all cursor-pointer"
                  >
                    免密直接进入（适合长辈，打开即用）
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPinSetup((v) => !v);
                      setPinErr('');
                    }}
                    className="w-full min-h-[46px] px-5 py-3 rounded-2xl bg-white border border-[#BFD2C7] text-[#14533E] text-sm font-semibold hover:bg-[#F3F8F5] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Lock className="w-4 h-4 shrink-0" />
                    设置 4 位密码进入（保护个人账本）
                  </button>
                  {showPinSetup && !pendingLockConfig && (
                    <div className="rounded-2xl border border-[#C2D6CB] bg-[#F5F9F6] p-3.5 space-y-2.5 text-left">
                      <p className="text-xs font-semibold text-[#14533E]">
                        设置启动密码（之后每次打开或退出重登都需要验证）
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          value={pin}
                          onChange={(e) => {
                            setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                            setPinErr('');
                          }}
                          placeholder="输入 4 位数字密码"
                          className="min-h-[38px] px-3 rounded-xl border border-[#C3D8CD] bg-white text-xs tabular-nums outline-none"
                        />
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          value={pinConfirm}
                          onChange={(e) => {
                            setPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 4));
                            setPinErr('');
                          }}
                          placeholder="再次确认 4 位密码"
                          className="min-h-[38px] px-3 rounded-xl border border-[#C3D8CD] bg-white text-xs tabular-nums outline-none"
                        />
                      </div>
                      <input
                        type="text"
                        maxLength={30}
                        value={pinHint}
                        onChange={(e) => setPinHint(e.target.value)}
                        placeholder="可选：密码提示（如：门牌号，防遗忘）"
                        className="w-full min-h-[38px] px-3 rounded-xl border border-[#C3D8CD] bg-white text-xs outline-none"
                      />
                      {pinErr && <p className="text-xs font-medium text-[#B42318]">{pinErr}</p>}
                      <button
                        type="button"
                        onClick={handleStartWithPin}
                        className="w-full min-h-[40px] rounded-xl bg-[#15805D] text-white text-xs font-semibold cursor-pointer"
                      >
                        下一步：生成安全恢复码
                      </button>
                    </div>
                  )}
                  {showPinSetup && pendingLockConfig && generatedRecovery && (
                    <div className="rounded-2xl border border-[#E5C890] bg-[#FFF9ED] p-4 space-y-2.5 text-left">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#8A4D16]">
                        <KeyRound className="w-4 h-4 shrink-0" />
                        请立即抄写或截图你的「安全恢复码」
                      </div>
                      <p className="text-[11px] text-[#7C4408] leading-relaxed">
                        本软件为纯单机保护隐私，忘了密码时任何人都无法跳过密码偷看账本。只有凭这串恢复码，才能在不丢账本的前提下重设密码（仅显示这一次）。
                      </p>
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E4D1A7] bg-white px-3 py-2.5">
                        <span className="font-mono text-sm font-bold tracking-wider text-[#16211C] select-all">
                          {generatedRecovery}
                        </span>
                        <button
                          type="button"
                          onClick={handleCopyRecovery}
                          className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-[#EAF3EF] px-2.5 py-1 text-[11px] font-semibold text-[#146546] cursor-pointer"
                        >
                          {copiedRecovery ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedRecovery ? '已复制' : '复制'}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onUseLocal(pendingLockConfig)}
                        className="w-full min-h-[42px] rounded-xl bg-[#15805D] text-white text-xs font-semibold cursor-pointer"
                      >
                        我已妥善保存恢复码，进入账本
                      </button>
                    </div>
                  )}
                  {!isNativeApp && (
                    <button
                      type="button"
                      onClick={handleLogin}
                      disabled={loading}
                      className="w-full min-h-[46px] px-5 py-3 rounded-2xl bg-white border border-[#DCE2DA] text-[#16211C] text-sm font-medium hover:bg-[#F7F8F6] transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      {loading ? '正在连接 Google 账号…' : 'Google 账号云端同步'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowHuaweiGuide(true)}
                    className="w-full min-h-[42px] px-4 py-2.5 rounded-2xl bg-[#FFF8EB] border border-[#F5D9A6] text-[#8A4D16] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#FEF0D4] transition-colors cursor-pointer"
                  >
                    <Smartphone className="w-4 h-4 shrink-0" />
                    {huaweiDetected ? '华为手机安装步骤（当前设备推荐查看）' : '华为手机怎么安装？看分步指引'}
                  </button>
                  <p className="text-center text-xs text-[#5F6C66]">
                    免费无广告 · 离线可用 · 随时导出 CSV 备份
                  </p>
                  {error && (
                    <p className="text-xs text-[#B42318] bg-[#FEF3F2] border border-[#FECDCA] rounded-xl px-3.5 py-2.5">
                      {error}
                    </p>
                  )}
                </div>
              )
            }
          />
        </main>

        <footer className="px-4 py-4 border-t border-[#E6EAE4] flex items-center justify-between gap-2 text-[11px] text-[#5F6C66]">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-[#1B6B50] shrink-0" />
            账目仅存本人设备或私有云
          </span>
          <span className="tabular-nums">家流水 {APP_VERSION}</span>
        </footer>

        <HuaweiInstallModal
          open={showHuaweiGuide}
          onClose={() => setShowHuaweiGuide(false)}
          onToast={flashGuideToast}
        />

        {guideToast && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] bg-[#16211C] text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-lg whitespace-nowrap">
            {guideToast}
          </div>
        )}
      </div>
    </div>
  );
}
