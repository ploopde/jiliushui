import { useState } from 'react';
import { BellRing, BookOpen, CalendarRange, ShieldCheck, Smartphone } from 'lucide-react';
import { HERO_IMAGE_URL } from '../constants';
import { APP_VERSION } from '../version';

interface WelcomeScreenProps {
  onSignIn: () => Promise<void>;
  onUseLocal: () => void;
  isNativeApp?: boolean;
  error: string | null;
}

export function WelcomeScreen({
  onSignIn,
  onUseLocal,
  isNativeApp = false,
  error,
}: WelcomeScreenProps) {
  const [loading, setLoading] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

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
        <header className="px-4 h-14 flex items-center justify-between gap-4 bg-white/95 border-b border-[#E5EAE4]">
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-bold tracking-tight text-[#16211C]">家流水</span>
            <span className="text-[11px] font-medium text-[#6B7872] tabular-nums">{APP_VERSION}</span>
          </div>
          <button
            type="button"
            onClick={isNativeApp ? onUseLocal : handleLogin}
            disabled={loading}
            className="min-h-[36px] px-3.5 rounded-xl bg-[#1B6B50] text-white text-xs font-semibold hover:bg-[#14533E] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
          >
            {loading ? '登录中…' : '立即开始'}
          </button>
        </header>

        <main className="flex-1 px-4 py-5 space-y-5">
          <div className="relative h-52 rounded-3xl overflow-hidden bg-[#E5EAE4] shadow-[0_18px_36px_-20px_rgba(22,33,28,0.28)]">
            {!imgFailed ? (
              <img
                src={HERO_IMAGE_URL}
                alt="温馨的中国家庭餐桌与记账本"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-[#E9F4EE] to-[#F4F6F3]">
                <BookOpen className="w-10 h-10 text-[#1B6B50] mb-2" />
                <p className="text-base font-semibold text-[#16211C]">家流水家庭账本</p>
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/68 via-black/25 to-transparent flex items-end p-4">
              <div className="text-white">
                <p className="text-sm font-semibold">每日自动归集 · 月度预算 · 四季复盘</p>
                <p className="text-[11px] text-white/80 mt-0.5">
                  微信支付 · 支付宝 · 银行短信 · 拍照识小票
                </p>
              </div>
            </div>
          </div>

          <div>
            <h1 className="text-2xl font-bold tracking-tight leading-snug text-[#16211C]">
              把一家人的每笔流水，
              <br />
              自动归集、清晰复盘
            </h1>
            <p className="mt-2.5 text-sm text-[#5F6C66] leading-relaxed">
              面向有娃家庭、年轻夫妻及各类人群。自动提取微信支付、支付宝、银行短信、银行 App 动账通知与小票截图，核实即入账。
            </p>
          </div>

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
          </div>

          {error && (
            <p className="text-xs text-[#B42318] bg-[#FEF3F2] border border-[#FECDCA] rounded-xl px-3.5 py-2.5">
              {error}
            </p>
          )}

          <section className="space-y-3 pt-1">
            <div className="card-elevated rounded-2xl p-4 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#E9F4EE] text-[#1B6B50] flex items-center justify-center shrink-0">
                <BellRing className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#16211C]">四通道自动捕获 + 拍照识小票</h2>
                <p className="mt-1 text-xs text-[#5F6C66] leading-relaxed">
                  内置安卓通知监听、短信捕获与离线中文识图引擎，免付费免联网自动提取账单。
                </p>
              </div>
            </div>

            <div className="card-elevated rounded-2xl p-4 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FEF6EC] text-[#B45309] flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#16211C]">家庭角色与长备注</h2>
                <p className="mt-1 text-xs text-[#5F6C66] leading-relaxed">
                  涵盖买菜、育儿、教育、装修、买房、礼金等实用分类，每笔可记成员与公私账。
                </p>
              </div>
            </div>

            <div className="card-elevated rounded-2xl p-4 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#EBF2FE] text-[#2563EB] flex items-center justify-center shrink-0">
                <CalendarRange className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#16211C]">季/半年/全年图解复盘</h2>
                <p className="mt-1 text-xs text-[#5F6C66] leading-relaxed">
                  趋势柱图搭配占比环图，支持长辈大字模式与 CSV 报表备份。
                </p>
              </div>
            </div>
          </section>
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
