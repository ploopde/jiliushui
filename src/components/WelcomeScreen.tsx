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
    <div className="min-h-screen bg-[#F4F6F3] text-[#16211C] flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
        <span className="text-xl font-bold tracking-tight text-[#16211C] whitespace-nowrap shrink-0">
          家流水
        </span>
        <nav className="hidden md:flex items-center gap-6 text-sm text-[#5F6C66]">
          <a href="#features" className="hover:text-[#16211C] transition-colors whitespace-nowrap shrink-0">
            核心亮点
          </a>
          <a href="#autocapture" className="hover:text-[#16211C] transition-colors whitespace-nowrap shrink-0">
            自动记账
          </a>
          <a href="#privacy" className="hover:text-[#16211C] transition-colors whitespace-nowrap shrink-0">
            隐私安全
          </a>
        </nav>
        <button
          type="button"
          onClick={isNativeApp ? onUseLocal : handleLogin}
          disabled={loading}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-[#1B6B50] text-white text-sm font-medium hover:bg-[#14533E] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
        >
          {loading ? '登录中…' : '立即开始'}
        </button>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-6 lg:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <h1 className="text-3xl sm:text-4xl lg:text-[44px] font-bold tracking-tight leading-[1.18] text-[#16211C] text-balance">
              把一家人的每笔流水，
              <br />
              自动归集、清晰复盘
            </h1>
            <p className="mt-4 text-base text-[#5F6C66] leading-relaxed max-w-xl">
              面向有娃家庭、年轻夫妻及各类人群。主打对接微信支付、支付宝、银行短信与主流银行 App 动账通知自动提取，核实即入账；季度、半年、全年收支一目了然。
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onUseLocal}
                className="min-h-[50px] px-6 py-3 rounded-2xl bg-[#1B6B50] text-white text-sm font-semibold hover:bg-[#14533E] shadow-[0_12px_24px_-12px_rgba(27,107,80,0.65)] active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                免登录直接使用（存在本机）
              </button>
              {!isNativeApp && (
                <button
                  type="button"
                  onClick={handleLogin}
                  disabled={loading}
                  className="min-h-[50px] px-5 py-3 rounded-2xl bg-white border border-[#DCE2DA] text-[#16211C] text-sm font-medium hover:bg-[#F7F8F6] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
                >
                  {loading ? '正在连接 Google 账号…' : 'Google 账号云端同步'}
                </button>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5F6C66]">
              <span>免费无广告</span>
              <span aria-hidden="true">·</span>
              <span>离线可用</span>
              <span aria-hidden="true">·</span>
              <span>随时导出 CSV 备份</span>
            </div>

            {error && (
              <p className="mt-4 text-sm text-[#B42318] bg-[#FEF3F2] border border-[#FECDCA] rounded-xl px-4 py-3">
                {error}
              </p>
            )}
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[260px] sm:min-h-[340px] lg:min-h-[410px] rounded-3xl overflow-hidden bg-[#E5EAE4] shadow-[0_24px_48px_-24px_rgba(22,33,28,0.28)]">
              {!imgFailed ? (
                <img
                  src={HERO_IMAGE_URL}
                  alt="温馨的中国家庭餐桌与记账本"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#E9F4EE] to-[#F4F6F3]">
                  <BookOpen className="w-10 h-10 text-[#1B6B50] mb-3" />
                  <p className="text-base font-semibold text-[#16211C]">家流水家庭账本</p>
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/65 via-black/25 to-transparent flex items-end p-5">
                <div className="text-white">
                  <p className="text-sm font-semibold">每日自动归集 · 月度预算 · 四季复盘</p>
                  <p className="text-xs text-white/80 mt-0.5 tabular-nums">
                    支持微信支付、支付宝、银行短信与动账明细
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <section
          id="features"
          className="mt-12 lg:mt-14 grid grid-cols-1 md:grid-cols-3 gap-5"
        >
          <div id="autocapture" className="card-elevated rounded-2xl p-6">
            <div className="w-11 h-11 rounded-2xl bg-[#E9F4EE] text-[#1B6B50] flex items-center justify-center mb-4">
              <BellRing className="w-5 h-5" />
            </div>
            <h2 className="text-base font-semibold text-[#16211C]">四通道自动捕获记账</h2>
            <p className="mt-2 text-sm text-[#5F6C66] leading-relaxed">
              安卓安装包内置通知监听与短信捕获能力，自动对接微信支付、支付宝、各银行短信与动账 App，识别后提醒你核实或一键入账。
            </p>
          </div>

          <div className="card-elevated rounded-2xl p-6">
            <div className="w-11 h-11 rounded-2xl bg-[#FEF6EC] text-[#B45309] flex items-center justify-center mb-4">
              <Smartphone className="w-5 h-5" />
            </div>
            <h2 className="text-base font-semibold text-[#16211C]">家庭角色与长备注</h2>
            <p className="mt-2 text-sm text-[#5F6C66] leading-relaxed">
              涵盖买菜、坐车、育儿、教育、装修、买房、人情礼金等实用图标分类，每笔可记成员、公账/私账与详细备注。
            </p>
          </div>

          <div id="privacy" className="card-elevated rounded-2xl p-6">
            <div className="w-11 h-11 rounded-2xl bg-[#EBF2FE] text-[#2563EB] flex items-center justify-center mb-4">
              <CalendarRange className="w-5 h-5" />
            </div>
            <h2 className="text-base font-semibold text-[#16211C]">季/半年/全年图解复盘</h2>
            <p className="mt-2 text-sm text-[#5F6C66] leading-relaxed">
              一季一分析、半年一小结、全年一总结，收支趋势柱图搭配类别占比环图，还能一键导出报表或开启长辈大字模式。
            </p>
          </div>
        </section>

        <footer className="mt-10 pt-6 border-t border-[#E6EAE4] flex flex-wrap items-center justify-between gap-3 text-xs text-[#5F6C66]">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#1B6B50] shrink-0" />
            账目数据仅归你本人所有，本地离线版本无需联网也能安全保存。
          </span>
          <span className="tabular-nums">家流水 {APP_VERSION}</span>
        </footer>
      </main>
    </div>
  );
}
