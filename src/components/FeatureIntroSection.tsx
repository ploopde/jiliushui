import { useState } from 'react';
import {
  BellRing,
  BookOpen,
  CalendarRange,
  ChevronRight,
  ShieldCheck,
  Smartphone,
  Users,
} from 'lucide-react';
import { HERO_IMAGE_URL } from '../constants';
import { APP_VERSION } from '../version';

interface FeatureIntroSectionProps {
  /** Compact heading shown when embedded on the Home screen */
  showSectionHeading?: boolean;
  /** Optional primary action buttons slot (used on WelcomeScreen) */
  actions?: React.ReactNode;
  /** Optional navigation callbacks when rendered inside the app */
  onOpenPending?: () => void;
  onOpenLedger?: () => void;
  onOpenAA?: () => void;
  onOpenAnalytics?: () => void;
  /** Hide the footer strip when parent renders its own */
  showFooter?: boolean;
}

export function FeatureIntroSection({
  showSectionHeading = false,
  actions,
  onOpenPending,
  onOpenLedger,
  onOpenAA,
  onOpenAnalytics,
  showFooter = true,
}: FeatureIntroSectionProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const cards = [
    {
      title: '四通道自动捕获 + 拍照识小票',
      desc: '内置安卓通知监听、短信捕获与离线中文识图引擎，免付费免联网自动提取账单。',
      icon: BellRing,
      tileClass: 'bg-[#E9F4EE] text-[#1B6B50]',
      onClick: onOpenPending,
    },
    {
      title: '家庭角色与长备注',
      desc: '涵盖买菜、育儿、教育、装修、买房、礼金等实用分类，每笔可记谁花的钱与家庭共同 / 个人自用。',
      icon: Smartphone,
      tileClass: 'bg-[#FEF6EC] text-[#B45309]',
      onClick: onOpenLedger,
    },
    {
      title: '多人出游聚餐 AA 清账',
      desc: '记录谁垫付、谁平摊，自动算出最少转账笔数的清账方案，一键复制发给朋友。',
      icon: Users,
      tileClass: 'bg-[#EEF6FF] text-[#1D4ED8]',
      onClick: onOpenAA,
    },
    {
      title: '季/半年/全年图解复盘',
      desc: '趋势柱图搭配占比环图，支持长辈大字模式与 CSV 报表备份。',
      icon: CalendarRange,
      tileClass: 'bg-[#EBF2FE] text-[#2563EB]',
      onClick: onOpenAnalytics,
    },
  ];

  return (
    <div className="space-y-4">
      {showSectionHeading && (
        <div className="flex items-baseline justify-between px-0.5">
          <h2 className="text-base font-bold tracking-tight text-[#16211C]">软件功能介绍</h2>
          <span className="text-[11px] text-[#6B7872] tabular-nums">家流水 {APP_VERSION}</span>
        </div>
      )}

      <div className="relative h-48 rounded-3xl overflow-hidden bg-[#E5EAE4] shadow-[0_18px_36px_-20px_rgba(22,33,28,0.28)]">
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
        <div className="absolute inset-x-0 bottom-0 h-22 bg-gradient-to-t from-black/70 via-black/25 to-transparent flex items-end p-4">
          <div className="text-white">
            <p className="text-[13px] font-semibold">每日自动归集 · 月度预算 · 四季复盘</p>
            <p className="text-[11px] text-white/85 mt-0.5">
              微信支付 · 支付宝 · 银行短信 · 拍照识小票
            </p>
          </div>
        </div>
      </div>

      <div className="px-0.5 pt-0.5">
        <h3 className="text-[18px] sm:text-[19px] font-semibold tracking-tight leading-relaxed text-[#16211C]">
          把一家人的每笔流水，
          <br />
          自动归集、清晰复盘
        </h3>
        <p className="mt-2 text-[13px] text-[#5F6C66] leading-relaxed">
          面向有娃家庭、年轻夫妻及各类人群。自动提取微信支付、支付宝、银行短信、银行 App 动账通知与小票截图，核实即入账。
        </p>
      </div>

      {actions}

      <section className="space-y-3 pt-1">
        {cards.map((card) => {
          const Icon = card.icon;
          const interactive = Boolean(card.onClick);
          const content = (
            <>
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${card.tileClass}`}
              >
                <Icon className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="text-sm font-semibold text-[#16211C]">{card.title}</h4>
                <p className="mt-1 text-xs text-[#5F6C66] leading-relaxed">{card.desc}</p>
              </div>
              {interactive && (
                <ChevronRight className="w-4 h-4 text-[#9AA6A0] shrink-0 self-center" />
              )}
            </>
          );

          if (interactive) {
            return (
              <button
                key={card.title}
                type="button"
                onClick={card.onClick}
                className="w-full card-elevated rounded-2xl p-4 flex items-start gap-3 text-left hover:bg-[#FAFBF9] active:scale-[0.99] transition-all cursor-pointer"
              >
                {content}
              </button>
            );
          }

          return (
            <div
              key={card.title}
              className="card-elevated rounded-2xl p-4 flex items-start gap-3"
            >
              {content}
            </div>
          );
        })}
      </section>

      {showFooter && (
        <div className="pt-2 pb-1 px-1 flex items-center justify-between gap-2 text-[11px] text-[#5F6C66]">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-[#1B6B50] shrink-0" />
            账目仅存本人设备或私有云
          </span>
          <span className="tabular-nums">家流水 {APP_VERSION}</span>
        </div>
      )}
    </div>
  );
}
