import { useState } from 'react';
import { ChevronLeft, ShieldCheck } from 'lucide-react';
import { AppTab } from '../types';
import { APP_VERSION } from '../version';
import { FeatureIntroSection } from './FeatureIntroSection';

interface WelcomeScreenProps {
  onSignIn: () => Promise<void>;
  onUseLocal: () => void;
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

  const handleLogin = async () => {
    setLoading(true);
    try {
      await onSignIn();
    } finally {
      setLoading(false);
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
            onClick={isPreview && onBackToHome ? onBackToHome : isNativeApp ? onUseLocal : handleLogin}
            disabled={loading}
            className="min-h-[36px] px-3.5 rounded-xl bg-[#1B6B50] text-white text-xs font-semibold hover:bg-[#14533E] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
          >
            {isPreview ? '返回首页' : loading ? '登录中…' : '立即开始'}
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
                  <p className="text-center text-xs text-[#5F6C66]">
                    点击下方任意介绍卡片，可直接进入对应功能
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={onUseLocal}
                    className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[#1B6B50] text-white text-sm font-semibold hover:bg-[#14533E] shadow-[0_12px_24px_-12px_rgba(27,107,80,0.65)] active:scale-[0.99] transition-all cursor-pointer"
                  >
                    免登录直接使用（存在本机）
                  </button>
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
      </div>
    </div>
  );
}
