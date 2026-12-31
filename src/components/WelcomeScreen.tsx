import { useState } from 'react';
import { BookOpen, CalendarRange, MessageSquareText, ShieldCheck } from 'lucide-react';
import { HERO_IMAGE_URL } from '../constants';

interface WelcomeScreenProps {
  onSignIn: () => Promise<void>;
  onUseLocal: () => void;
  isNativeApp?: boolean;
  error: string | null;
}

export function WelcomeScreen({ onSignIn, onUseLocal, isNativeApp = false, error }: WelcomeScreenProps) {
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
    <div className="min-h-screen bg-[#F7F8F6] text-[#17201C] flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
        <span className="text-xl font-bold tracking-tight text-[#17201C] whitespace-nowrap shrink-0">
          家流水
        </span>
        <nav className="hidden md:flex items-center gap-6 text-sm text-[#5D6963]">
          <a href="#features" className="hover:text-[#17201C] transition-colors whitespace-nowrap shrink-0">
            核心功能
          </a>
          <a href="#scenarios" className="hover:text-[#17201C] transition-colors whitespace-nowrap shrink-0">
            适用家庭
          </a>
          <a href="#privacy" className="hover:text-[#17201C] transition-colors whitespace-nowrap shrink-0">
            隐私安全
          </a>
        </nav>
        <button
          type="button"
          onClick={isNativeApp ? onUseLocal : handleLogin}
          disabled={loading}
          className="min-h-[40px] px-4 py-2 rounded-lg bg-[#1F6E54] text-white text-sm font-medium hover:bg-[#185742] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
        >
          {loading ? '登录中…' : '开始记账'}
        </button>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-8 lg:py-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight leading-[1.2] text-[#17201C] text-balance">
              把一家人的柴米油盐，
              <br />
              记得清清楚楚、轻轻松松
            </h1>
            <p className="mt-4 text-base text-[#5D6963] leading-relaxed max-w-xl">
              面向有娃家庭、年轻夫妻及各类人群的纯流水账本。收入支出随手记、每笔都能留备注；微信、支付宝、短信和银行通知粘贴即可智能提取，核实后再入账。
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onUseLocal}
                className="min-h-[48px] px-6 py-3 rounded-xl bg-[#1F6E54] text-white text-sm font-semibold hover:bg-[#185742] active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                免登录直接使用（存在本机）
              </button>
              {!isNativeApp && (
                <button
                  type="button"
                  onClick={handleLogin}
                  disabled={loading}
                  className="min-h-[48px] px-5 py-3 rounded-xl bg-white border border-[#D5DBD2] text-[#17201C] text-sm font-medium hover:bg-[#F7F8F6] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
                >
                  {loading ? '正在连接 Google 账号…' : 'Google 账号云端同步'}
                </button>
              )}
            </div>
            <p className="mt-3 text-xs text-[#5D6963]">
              免费无广告 · 本机数据离线可用，随时可导出 CSV 备份
            </p>

            {error && (
              <p className="mt-4 text-sm text-[#B42318] bg-[#FEF3F2] border border-[#FECDCA] rounded-xl px-4 py-3">
                {error}
              </p>
            )}
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[260px] sm:min-h-[340px] lg:min-h-[400px] rounded-2xl overflow-hidden bg-[#E9ECE7] border border-[#E4E8E2]">
              {!imgFailed ? (
                <img
                  src={HERO_IMAGE_URL}
                  alt="温馨的中国家庭餐桌与打开的记账本"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#EAF3EF] to-[#F7F8F6]">
                  <BookOpen className="w-10 h-10 text-[#1F6E54] mb-3" />
                  <p className="text-base font-semibold text-[#17201C]">家流水家庭账本</p>
                  <p className="text-sm text-[#5D6963] mt-1">清晰记录每一笔日常收支</p>
                </div>
              )}
            </div>
          </div>
        </div>

        <section
          id="features"
          className="mt-12 lg:mt-16 pt-10 border-t border-[#E4E8E2] grid grid-cols-1 md:grid-cols-3 gap-8"
        >
          <div>
            <div className="w-10 h-10 rounded-xl bg-[#EAF3EF] text-[#1F6E54] flex items-center justify-center mb-3">
              <MessageSquareText className="w-5 h-5" />
            </div>
            <h2 className="text-base font-semibold text-[#17201C]">自动识别，核实后入账</h2>
            <p className="mt-2 text-sm text-[#5D6963] leading-relaxed">
              粘贴微信、支付宝、银行短信或上传小票截图与账单 CSV，自动提取金额、日期和类别进入待核实列表，不漏记也不乱记。
            </p>
          </div>
          <div id="scenarios">
            <div className="w-10 h-10 rounded-xl bg-[#EAF3EF] text-[#1F6E54] flex items-center justify-center mb-3">
              <BookOpen className="w-5 h-5" />
            </div>
            <h2 className="text-base font-semibold text-[#17201C]">贴近家庭生活与备注</h2>
            <p className="mt-2 text-sm text-[#5D6963] leading-relaxed">
              内置买菜做饭、坐车交通、育儿教育、装修家居、买房大额、人情往来等实用分类，支持公账/私账、成员标签和长备注。
            </p>
          </div>
          <div id="privacy">
            <div className="w-10 h-10 rounded-xl bg-[#EAF3EF] text-[#1F6E54] flex items-center justify-center mb-3">
              <CalendarRange className="w-5 h-5" />
            </div>
            <h2 className="text-base font-semibold text-[#17201C]">季度、半年、全年复盘</h2>
            <p className="mt-2 text-sm text-[#5D6963] leading-relaxed">
              一季一分析、半年一小结、全年一总结，直观看到收入来源与支出大头，并可一键导出 CSV 报表自己留档。
            </p>
          </div>
        </section>

        <div className="mt-10 flex items-center gap-2 text-xs text-[#5D6963]">
          <ShieldCheck className="w-4 h-4 text-[#1F6E54] shrink-0" />
          <span>你的所有账目与备注仅保存在个人专属账号空间内，支持一键导出备份与大字关怀模式。</span>
        </div>
      </main>
    </div>
  );
}
