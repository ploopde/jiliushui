import { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  HelpCircle,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { APP_VERSION } from '../version';

interface InstallStep {
  step: number;
  title: string;
  detail: string;
  tip?: string;
}

const HUAWEI_STEPS: InstallStep[] = [
  {
    step: 1,
    title: '先暂时关闭“增强防护”',
    detail:
      '打开手机【设置】→【系统和更新】→【纯净模式】，关闭【增强防护】（部分机型点【退出】并验证锁屏密码）。',
    tip: '旧款 EMUI 机型路径：【设置】→【安全】→【更多安全设置】→ 开启【外部来源应用下载】。',
  },
  {
    step: 2,
    title: '打开自带“文件管理”找安装包',
    detail:
      `打开华为自带的【文件管理】→【浏览】→【Download（下载）】，点击刚下载的 jialiushui-${APP_VERSION}-apk 开始安装。`,
    tip: '尽量不要直接在微信里点开安装，若是从微信接收的，先点右上角“⋮”选“用其他应用打开”→“文件管理”。',
  },
  {
    step: 3,
    title: '勾选风险确认并点“仍然安装”',
    detail:
      '出现“应用备案状态未知”或“未在华为应用市场检测到”提示时，勾选【已了解此应用可能存在的风险】，点击【仍然安装】或【继续安装】，按提示输入锁屏密码。',
    tip: '这是个人免费工具未花钱上架应用市场的正常提示，不代表软件有病毒。',
  },
  {
    step: 4,
    title: '装好后重新打开“增强防护”',
    detail:
      '看到“安装完成”后，回到【设置】→【系统和更新】→【纯净模式】，把【增强防护】重新打开即可。已装好的「家流水」仍可正常使用，手机更安心。',
  },
  {
    step: 5,
    title: '如需自动记账，顺手开一次权限',
    detail:
      '打开「家流水」后，到【首页】→【自动记账】按提示开启【通知使用权】（仅本机离线识别支付提醒文字，不读取或上传任何银行卡密码）。',
  },
];

const HUAWEI_FAQ = [
  {
    q: '界面上根本找不到“仍然安装”按钮怎么办？',
    a: '说明“增强防护”还没关掉。请先回到【设置】→【系统和更新】→【纯净模式】确认关闭；若是极少数新款鸿蒙系统仍拦截，可先暂时开启【飞行模式】（断开网络）后再点击安装包，装完再关闭飞行模式。',
  },
  {
    q: '华为 nova / HarmonyOS 装完后找不到图标？',
    a: '安装完成后通常出现在桌面最后一屏；也可在桌面中间下滑搜索“家流水”。本软件采用东方留白深绿屋檐图标，辨识度很高。',
  },
  {
    q: '关闭“增强防护”会不会不安全？',
    a: '只在安装这 1 分钟内暂时关闭，装完立刻按第 4 步开回来即可。请只安装您信任的「家流水」安装包，不要顺手装来历不明的软件。',
  },
];

export function isHuaweiDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /huawei|honor|harmonyos|emui|nova|hw-|hmscore|arkweb/i.test(ua);
}

export function buildHuaweiGuideCopyText(): string {
  const lines = [
    `【华为手机安装「家流水 ${APP_VERSION}」步骤】`,
    '',
    ...HUAWEI_STEPS.map(
      (s) => `${s.step}. ${s.title}\n   ${s.detail}${s.tip ? `\n   小提示：${s.tip}` : ''}`
    ),
    '',
    '补充：若依然看不到“仍然安装”，可暂时开启飞行模式（断网）再点安装包，装完关闭飞行模式并恢复“增强防护”。',
  ];
  return lines.join('\n');
}

interface HuaweiGuideBodyProps {
  onToast?: (msg: string) => void;
}

function HuaweiGuideBody({ onToast }: HuaweiGuideBodyProps) {
  const [doneSteps, setDoneSteps] = useState<number[]>([]);
  const [showFaq, setShowFaq] = useState(false);
  const [copied, setCopied] = useState(false);

  const toggleStep = (num: number) => {
    setDoneSteps((prev) =>
      prev.includes(num) ? prev.filter((n) => n !== num) : [...prev, num]
    );
  };

  const handleCopy = async () => {
    const text = buildHuaweiGuideCopyText();
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onToast?.('已复制华为安装步骤，可发给家人照着装');
      setTimeout(() => setCopied(false), 2200);
    } catch {
      onToast?.('当前环境不支持自动复制，请直接截屏保存');
    }
  };

  const currentStep = useMemo(() => {
    const next = HUAWEI_STEPS.find((s) => !doneSteps.includes(s.step));
    return next?.step ?? null;
  }, [doneSteps]);

  return (
    <div className="space-y-3">
      <div className="rounded-xl bg-[#FFF8EB] border border-[#F5D9A6] px-3.5 py-2.5 flex items-start gap-2">
        <ShieldCheck className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
        <p className="text-xs text-[#7C3A05] leading-relaxed">
          华为/荣耀手机（HarmonyOS）默认会拦截未上架应用市场的个人安装包，照下面 5 步操作，1 分钟即可装好。点每一步可打勾记录进度。
        </p>
      </div>

      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-[#5F6C66] tabular-nums">
          已完成 <strong className="text-[#1B6B50]">{doneSteps.length}</strong> / {HUAWEI_STEPS.length} 步
        </span>
        {doneSteps.length > 0 && (
          <button
            type="button"
            onClick={() => setDoneSteps([])}
            className="text-[#6B7872] hover:text-[#16211C] cursor-pointer"
          >
            重置勾选
          </button>
        )}
      </div>

      <div className="space-y-2">
        {HUAWEI_STEPS.map((s) => {
          const checked = doneSteps.includes(s.step);
          const isNext = currentStep === s.step;
          return (
            <button
              key={s.step}
              type="button"
              onClick={() => toggleStep(s.step)}
              className={`w-full text-left rounded-xl border p-3 transition-colors cursor-pointer ${
                checked
                  ? 'bg-[#F0F7F3] border-[#CBE0D6]'
                  : isNext
                    ? 'bg-white border-[#1B6B50] shadow-[0_6px_18px_-14px_rgba(27,107,80,0.45)]'
                    : 'bg-white border-[#E4E8E2]'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 tabular-nums ${
                    checked
                      ? 'bg-[#1B6B50] text-white'
                      : isNext
                        ? 'bg-[#E9F4EE] text-[#1B6B50] border border-[#1B6B50]'
                        : 'bg-[#F1F3EF] text-[#5F6C66]'
                  }`}
                >
                  {checked ? <Check className="w-3.5 h-3.5" /> : s.step}
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p
                      className={`text-sm font-semibold leading-snug ${
                        checked ? 'text-[#1B6B50] line-through opacity-80' : 'text-[#16211C]'
                      }`}
                    >
                      {s.title}
                    </p>
                    {isNext && !checked && (
                      <span className="text-[11px] font-semibold text-[#1B6B50] whitespace-nowrap shrink-0">
                        当前
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#4C5953] leading-relaxed">{s.detail}</p>
                  {s.tip && (
                    <p className="text-[11px] text-[#6B7872] leading-relaxed pt-0.5">
                      提示：{s.tip}
                    </p>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {doneSteps.length === HUAWEI_STEPS.length && (
        <div className="rounded-xl bg-[#E9F4EE] border border-[#CBE0D6] px-3.5 py-2.5 text-xs font-medium text-[#1B6B50] text-center">
          全部 5 步已完成，祝您家庭记账顺心省力！
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => setShowFaq((v) => !v)}
          className="min-h-[38px] px-3 rounded-xl bg-[#F4F6F3] text-[#33403A] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
        >
          <HelpCircle className="w-3.5 h-3.5 text-[#1B6B50]" />
          {showFaq ? '收起常见问题' : '遇到其他提示？'}
          {showFaq ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={handleCopy}
          className="min-h-[38px] px-3.5 rounded-xl bg-[#1B6B50] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#14533E] cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? '已复制步骤' : '复制步骤发给家人'}
        </button>
      </div>

      {showFaq && (
        <div className="rounded-xl bg-[#FAFBF9] border border-[#E4E8E2] p-3 space-y-2.5">
          {HUAWEI_FAQ.map((item) => (
            <div key={item.q} className="space-y-0.5">
              <p className="text-xs font-semibold text-[#16211C]">{item.q}</p>
              <p className="text-xs text-[#5F6C66] leading-relaxed">{item.a}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface HuaweiInstallModalProps {
  open: boolean;
  onClose: () => void;
  onToast?: (msg: string) => void;
}

export function HuaweiInstallModal({ open, onClose, onToast }: HuaweiInstallModalProps) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[460px] max-h-[88vh] bg-[#F4F6F3] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-white border-b border-[#E5EAE4] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#FFF3DC] text-[#B45309] flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-[#16211C] truncate">华为手机安装步骤</h3>
              <p className="text-[11px] text-[#6B7872] truncate">
                适用华为 nova / Mate / Pura 及荣耀鸿蒙机型
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#5F6C66] hover:bg-[#F1F3EF] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex-1">
          <HuaweiGuideBody onToast={onToast} />
        </div>

        <div className="p-4 pt-2 bg-white border-t border-[#E5EAE4] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] rounded-2xl bg-[#1B6B50] text-white text-sm font-semibold hover:bg-[#14533E] cursor-pointer"
          >
            我知道了
          </button>
        </div>
      </div>
    </div>
  );
}

interface HuaweiInstallCardProps {
  defaultExpanded?: boolean;
  onToast?: (msg: string) => void;
}

export function HuaweiInstallCard({ defaultExpanded, onToast }: HuaweiInstallCardProps) {
  const detected = useMemo(() => isHuaweiDevice(), []);
  const [expanded, setExpanded] = useState<boolean>(defaultExpanded ?? detected);

  return (
    <section className="card-elevated rounded-2xl p-5 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-[#FFF3DC] text-[#B45309] flex items-center justify-center shrink-0">
            <Smartphone className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-semibold text-[#16211C]">华为手机安装步骤</h2>
              {detected && (
                <span className="text-[11px] font-medium text-[#B45309]">当前设备适用</span>
              )}
            </div>
            <p className="text-xs text-[#5D6963] mt-0.5 truncate">
              鸿蒙纯净模式关闭、安装与恢复增强防护指引
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="min-h-[36px] px-3 rounded-lg bg-[#F4F6F3] text-[#1B6B50] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {expanded ? '收起' : '查看步骤'}
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {expanded && <HuaweiGuideBody onToast={onToast} />}
    </section>
  );
}
