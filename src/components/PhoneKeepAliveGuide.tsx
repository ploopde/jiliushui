import React, { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, ShieldCheck } from 'lucide-react';

interface PhoneKeepAliveGuideProps {
  onToast: (msg: string) => void;
}

interface BrandGuide {
  id: string;
  label: string;
  steps: string[];
  tip: string;
}

const BRAND_GUIDES: BrandGuide[] = [
  {
    id: 'huawei',
    label: '华为/荣耀',
    steps: [
      '设置 → 安全 → 更多安全设置 → 关闭「外部来源应用检查」（或允许安装）',
      '设置 → 应用和服务 → 应用启动管理 → 找到「家流水」→ 改为手动管理（开启自启动、关联启动、后台活动）',
      '设置 → 应用和服务 → 权限管理 → 特殊访问权限 → 通知使用权 → 开启「家流水」',
      '电池优化：设置 → 应用 → 右上角更多 → 特殊访问权限 → 电池优化 → 选择「所有应用」→ 将「家流水」设为「不允许」',
      '多任务卡片下拉锁定「家流水」，防止一键清理时被杀掉后台',
    ],
    tip: '鸿蒙 4/5 用户若通知使用权显示灰色，先打开应用信息右上角「允许受限制的设置」。',
  },
  {
    id: 'samsung',
    label: '三星',
    steps: [
      '设置 → 应用程序 → 家流水 → 右上角「⋮」→ 点击「允许受限制的设置」',
      '设置 → 安全和隐私 → 更多安全设置 → 通知访问权限 → 开启「家流水」',
      '设置 → 常规管理/电池 → 后台使用限制 → 将「家流水」加入「从不自动休眠的应用」',
      '设置 → 应用程序 → 家流水 → 电池 → 选择「不受限制」',
      '银行 App 内开启「动账通知」与「手机银行推送」，系统会自动优先读取对方单位',
    ],
    tip: '三星 One UI 会默认休眠长期未点开的 App，加入「从不自动休眠」后抓账最稳定。',
  },
  {
    id: 'xiaomi',
    label: '小米/红米',
    steps: [
      '设置 → 应用设置 → 应用管理 → 家流水 → 右上角菜单允许「受限制的设置」',
      '设置 → 隐私保护 → 特殊权限设置 → 通知使用权 → 开启「家流水」',
      '应用管理 → 家流水 → 开启「自启动」，省电策略选「无限制」',
      '长按多任务卡片锁定「家流水」，并打开微信/支付宝/各银行 App 的通知权限',
    ],
    tip: '澎湃 OS 建议关闭「智能省电」对银行 App 通知的折叠隐藏。',
  },
  {
    id: 'oppo',
    label: 'OPPO/一加',
    steps: [
      '设置 → 应用 → 应用管理 → 家流水 → 耗电管理 → 开启「允许后台运行/完全允许后台行为」',
      '设置 → 权限与隐私 → 特殊应用权限 → 设备和应用通知 → 开启「家流水」',
      '设置 → 应用 → 自启动管理 → 开启「家流水」',
      '在最近任务中点击「家流水」右上角「⋮」→ 锁定',
    ],
    tip: '若银行通知只显示在锁屏且不弹出，请把银行 App 通知渠道设为「横幅通知」。',
  },
  {
    id: 'vivo',
    label: 'vivo/iQOO',
    steps: [
      '设置 → 应用与权限 → 权限管理 → 权限 → 通知使用权 → 开启「家流水」',
      '设置 → 电池 → 后台耗电管理 → 家流水 → 选择「允许后台高耗电」',
      'i管家 → 应用管理 → 自启动 → 开启「家流水」',
      '在多任务界面下拉「家流水」卡片加锁保护',
    ],
    tip: 'OriginOS 建议同时在银行 App 通知设置中打开「详情展示」，避免隐藏金额与对方户名。',
  },
];

export const PhoneKeepAliveGuide: React.FC<PhoneKeepAliveGuideProps> = ({ onToast }) => {
  const [expanded, setExpanded] = useState(false);
  const [brandId, setBrandId] = useState('samsung');
  const [checked, setChecked] = useState<Record<string, boolean>>({});

  const guide = BRAND_GUIDES.find((b) => b.id === brandId) || BRAND_GUIDES[0];

  const toggleStep = (key: string) => {
    setChecked((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleCopy = async () => {
    const text = `【${guide.label} · 家流水自动记账保活设置】\n${guide.steps
      .map((s, i) => `${i + 1}. ${s}`)
      .join('\n')}\n提示：${guide.tip}`;
    try {
      await navigator.clipboard.writeText(text);
      onToast(`已复制「${guide.label}」设置步骤`);
    } catch {
      onToast('复制失败，请截图保存');
    }
  };

  return (
    <div className="rounded-2xl border border-[#CBD8D1] bg-white shadow-xs">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-3.5 text-left"
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E7F4EE] text-[#15805D]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="text-[14px] font-bold text-[#1A2B23]">各品牌手机自动记账保活向导</div>
            <div className="text-[11px] text-[#667870]">华为/荣耀、三星、小米、OPPO、vivo 分步防漏抓</div>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 text-[#667870]" />
        ) : (
          <ChevronDown className="h-4 w-4 text-[#667870]" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-[#E4ECE7] px-4 pb-4 pt-3">
          <div className="flex flex-wrap gap-1.5">
            {BRAND_GUIDES.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setBrandId(b.id)}
                className={`rounded-xl px-2.5 py-1.5 text-[12px] font-semibold transition ${
                  brandId === b.id
                    ? 'bg-[#15805D] text-white'
                    : 'border border-[#CBD8D1] bg-[#F5F8F6] text-[#43564D]'
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>

          <div className="mt-3 space-y-2">
            {guide.steps.map((step, idx) => {
              const key = `${guide.id}_${idx}`;
              const done = Boolean(checked[key]);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => toggleStep(key)}
                  className={`flex w-full items-start gap-2.5 rounded-xl border px-3 py-2 text-left text-[12.5px] leading-relaxed transition ${
                    done
                      ? 'border-[#B6D9C7] bg-[#EEF8F2] text-[#146546]'
                      : 'border-[#DCE5E0] bg-[#FAFBFB] text-[#22332B]'
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold ${
                      done
                        ? 'border-[#15805D] bg-[#15805D] text-white'
                        : 'border-[#A8B8B0] bg-white text-[#52655C]'
                    }`}
                  >
                    {done ? <Check className="h-3 w-3" /> : idx + 1}
                  </span>
                  <span className={done ? 'line-through opacity-80' : ''}>{step}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-3 rounded-xl border border-[#E7DABF] bg-[#FFF9ED] px-3 py-2 text-[11.5px] leading-relaxed text-[#7A5416]">
            提示：{guide.tip}
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#B8CCC2] bg-white py-2 text-[12.5px] font-semibold text-[#15805D] hover:bg-[#F0F7F3]"
          >
            <Copy className="h-3.5 w-3.5" />
            复制「{guide.label}」设置清单
          </button>
        </div>
      )}
    </div>
  );
};
