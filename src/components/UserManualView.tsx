import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  HelpCircle,
  Image as ImageIcon,
  Search,
  Sparkles,
  X,
  ZoomIn,
} from 'lucide-react';
import { APP_VERSION } from '../version';

export type ManualQuickTarget =
  | 'security'
  | 'backup'
  | 'keepalive'
  | 'recurring'
  | 'ledger'
  | 'categories'
  | 'display';

interface UserManualViewProps {
  onJumpSection?: (target: ManualQuickTarget) => void;
  onOpenAccounts?: () => void;
  onOpenGoals?: () => void;
}

interface ManualTopic {
  title: string;
  steps: string[];
}

interface ManualImage {
  badge: string;
  src: string;
  caption: string;
}

interface ManualChapter {
  id: string;
  badge: string;
  title: string;
  summary: string;
  topics: ManualTopic[];
  images?: ManualImage[];
  actionLabel?: string;
  actionTarget?: ManualQuickTarget | 'accounts' | 'goals';
}

const CHAPTERS: ManualChapter[] = [
  {
    id: 'quick',
    badge: '入门',
    title: '一、首页布局与日常快速记账',
    summary: '3 分钟看懂底部五键、小金库隐藏与单笔流水查看',
    topics: [
      {
        title: '1. 底部五个按钮各自管什么',
        steps: [
          '【首页】：看本月结余、预算进度条、8 个常用快捷入口，以及最新几笔“最近流水”。',
          '【流水】：查看全年/单月所有收入与支出明细，支持按分类、成员、公私账、标签搜索，也支持批量多选删除。',
          '【中间绿色 +】：随时手工“记一笔”，支持支出、收入和内部“转账”三大类。',
          '【自动记账】：读取微信支付、支付宝、银行 App 动账通知和银行短信，也可拍照识小票、选截图或导入账单。',
          '【统计】：看月度/季度/半年/全年收支趋势、分类占比环形图、对方单位排行与报销剔除开关。',
        ],
      },
      {
        title: '2. 首页“最近流水”先看详情、再决定改不改',
        steps: [
          '点击首页“最近流水”中的任意一笔，会先弹出【单笔流水详情】，清清楚楚显示这笔钱的来源/去向、完整备注、分类、成员和记账时间。',
          '如果只是想核对钱从哪来、给谁付的，看完点关闭即可；确认要修改时，再点卡片底部的【修改这笔记录】。',
        ],
      },
      {
        title: '3. 小金库一键隐藏 & 金额闭眼遮挡',
        steps: [
          '首页顶部可点【含个人 / 仅公账】一键切换：切换为“仅公账”后，个人私用账目会自动隐藏，方便给家人看家庭账本。',
          '首页右上角“眼睛”图标可一键把所有数字隐藏为 ****，在外面记账不怕旁人瞄到余额。',
        ],
      },
    ],
    images: [
      {
        badge: '图1',
        src: '/assets/aistudio/_1_aad990b0.jpg',
        caption: '首页顶部快捷栏、右上角“退出”与底部五键导航',
      },
      {
        badge: '图1-1',
        src: '/assets/aistudio/_1-1_6eae0e0f.jpg',
        caption: '首页本月结余、AA/复盘入口与“最近流水”列表',
      },
      {
        badge: '图2',
        src: '/assets/aistudio/_2_8287ee4f.jpg',
        caption: '点“最近流水”先看单笔详情，确定要改再点修改',
      },
    ],
    actionLabel: '去调整字号与显示设置',
    actionTarget: 'display',
  },
  {
    id: 'voice',
    badge: '语音',
    title: '二、语音记账（含角分、方言与多笔连说加总）',
    summary: '用手机自带键盘语音输入，自动识别元角分、方言和一口气多笔账',
    topics: [
      {
        title: '1. 怎么用“开始说”启动语音输入',
        steps: [
          '点首页【语音记账】打开弹窗后，点右下角绿色【开始说】按钮，软件会自动把焦点放到输入框并拉起手机键盘。',
          '接着按你手机输入法键盘自带的【语音/话筒图标】（如讯飞、搜狗、百度、微信或华为/三星自带键盘上的麦克风）直接说话即可，不卡麦克风授权、识别率更高。',
        ],
      },
      {
        title: '2. 支持元、角、分以及各地口语方言',
        steps: [
          '标准口语：“买青菜2斤8毛6”、“买豆腐2块半”、“10块零5分”、“十五分钱”、“半块钱”。',
          '各地常见方言词同样能懂：元/块/圆/蚊（粤语）/箍（闽南语）；角/毛/角子/毫/毫子（粤语如“3毫半”、“3蚊4毫”）；分/分钱/仙（如“8毫6仙”、“5仙”）。',
          '软件会自动忽略“2斤、8斤、500毫升、3月5号、8点15分、尾号5286”等数量和日期数字，不会误记成金额。',
        ],
      },
      {
        title: '3. 一口气连说多笔账，自动拆分并加总',
        steps: [
          '比如连续说：“超市买4斤鸡蛋18块5，两斤牛肉72块8。一斤。青菜2块5毛3”，哪怕语音转文字把逗号错打成句号，系统也会自动拼接并逐笔拆分。',
          '预览区会算好总支出/总收入，不想要某一条可点右侧 × 剔除；下方可点【逐笔入账（N笔）】，也可点【加总记一笔 ¥XX.XX】合并入账。',
        ],
      },
    ],
    images: [
      {
        badge: '图3',
        src: '/assets/aistudio/_3_a6e2da29.jpg',
        caption: '连说多笔消费（含角分与句号断句）自动拆分并加总',
      },
    ],
  },
  {
    id: 'auto',
    badge: '抓账',
    title: '三、自动记账、短信权限与截图/账单导入',
    summary: '动账通知优先、不漏短信、离线拍照识小票与微信支付宝 CSV 导入',
    topics: [
      {
        title: '1. 权限怎么一次开全（特别注意短信权限）',
        steps: [
          '进入底部【自动记账】，点上方指引开启【通知使用权】（让软件能读取通知栏里的微信、支付宝和银行 App 动账提醒）。',
          '开完通知使用权返回本页时，系统会自动提醒你开启【读取短信权限】——银行短信是用得最多的兜底渠道，请务必点击允许，不要跳过。',
          '华为/荣耀/小米/OPPO/vivo/三星手机若后台容易被杀，请在“我的 → 手机防漏抓向导”按步骤关闭省电限制。',
        ],
      },
      {
        title: '2. 为什么“银行 App 动账通知”优先于“短信”',
        steps: [
          '很多银行短信只写金额、不写收款/付款单位；而银行 App 动账通知通常会写明对方户名。',
          '系统同步时会优先读取通知栏里未划掉的银行 App、微信、支付宝通知；若同一笔钱先收到短信、后收到动账通知，会在 24 小时内自动用动账通知补全对方单位名称，绝不重复记两笔。',
          '注意：系统仅读取手机顶部通知栏弹窗，无法偷偷翻看银行 App 内部页面。如果短信没写对方单位，可在列表点【选截图识账】补录。',
        ],
      },
      {
        title: '3. 拍照识小票、选截图识账与导入官方账单',
        steps: [
          '纸质超市小票、微信/支付宝付款详情页、银行明细长图，都可以用【拍照识小票】或【选截图识账】离线识别，自动滤除“余额”隐私字样。',
          '换机或补录大批量历史账目时，可在微信/支付宝导出 CSV 账单文件，点【导入官方账单 CSV】批量导入，软件会自动识别编码并跳过已关闭订单。',
        ],
      },
    ],
    images: [
      {
        badge: '图4',
        src: '/assets/aistudio/_4_1f3bbac1.jpg',
        caption: '自动记账顶部绿卡：通知权、短信权、去重与立即同步',
      },
      {
        badge: '图4-1',
        src: '/assets/aistudio/_4-1_3836c1dc.jpg',
        caption: '微信支付、支付宝、银行通知与短信四大渠道状态',
      },
      {
        badge: '图4-2',
        src: '/assets/aistudio/_4-2_e0d1ba67.jpg',
        caption: '读剪贴板、拍照识小票、选截图与导入官方账单 CSV',
      },
    ],
    actionLabel: '查看手机防漏抓向导',
    actionTarget: 'keepalive',
  },
  {
    id: 'accounts',
    badge: '家底',
    title: '四、家底账户、借钱往来与内部转账',
    summary: '算清银行卡、微信、现金与亲友借贷后的真实家庭净资产',
    topics: [
      {
        title: '1. 怎么设置“家底账户”才能自动扣减/累加流水',
        steps: [
          '从首页【家底账户】或“我的”顶部蓝色卡片【家庭账户净资产】进入。',
          '默认推荐选择【按全部已记流水汇总】：比如你已经记了近一周中国银行卡流水，建卡后余额会自动算进去；如果你只想从今天手头余额往后算，可切换为【从某天余额起算】并填起始日期与底金。',
          '点任意账户卡片先打开【账户详情】，可核对底金、流水变动总额和匹配到的明细；需要改余额或关键词时，再点【修改这个账户】。',
        ],
      },
      {
        title: '2. 手头现金与亲友借钱怎么记进家底',
        steps: [
          '点右上角【+ 新增账户】，资产类除了银行卡、微信、支付宝，还支持【手头现金】（如家里放的现金）和【别人欠我（借出/待报销）】。',
          '负债类除了【信用卡】，还支持【我欠别人（私人借款）】，总净资产会自动用“总资产 - 总负债”实时算出。',
        ],
      },
      {
        title: '3. 微信提现、还信用卡请记为“转账”',
        steps: [
          '点击底部【+】记账时，顶部有【支出 / 收入 / 转账】三个页签。',
          '从微信零钱提现到银行卡、或从储蓄卡还信用卡时，选择【转账】并选好转出与转入账户，这样两个账户余额会一减一加，不会虚增家庭收入或支出。',
        ],
      },
    ],
    images: [
      {
        badge: '图5',
        src: '/assets/aistudio/_5_2175f0ba.jpg',
        caption: '家底账户与净资产：统一展示卡、微信、支付宝、现金与借贷',
      },
      {
        badge: '图6',
        src: '/assets/aistudio/_6_0eca818a.jpg',
        caption: '点账户先看“账户详情”，底金、流水变动与明细一目了然',
      },
    ],
    actionLabel: '打开家底账户与净资产',
    actionTarget: 'accounts',
  },
  {
    id: 'aa',
    badge: '进阶',
    title: '五、报销标记、AA 清账、固定账单与存钱目标',
    summary: '公司垫付报销剔除、出游多人分账与每月固定账单自动入账',
    topics: [
      {
        title: '1. 垫付报销 / 借出收回不污染家庭账统计',
        steps: [
          '记一笔账时，如果属于公司垫付、亲友代买或借出，可把报销状态设为【待报销】或【待收回】；收到钱后在流水页点一下【已报销 / 已收回】。',
          '在【统计】页打开“剔除报销/过账款”开关后，这类代垫钱不会算进你家的真实消费。',
        ],
      },
      {
        title: '2. 多人出游 / 聚餐 AA 清账',
        steps: [
          '从首页进入【AA 清账】，填写活动和参与人（不写活动名也会自动命名），支持手工录账，也支持直接拍照/选截图/从待核实账单一键导入。',
          '软件会自动算出“谁转给谁多少钱、最少转几笔就能结清”，点【复制清账单】即可直接发到微信群。',
        ],
      },
      {
        title: '3. 每月房贷/工资自动记账与存钱目标',
        steps: [
          '在“我的 → 固定账单”添加每月固定工资、房贷、物业费并勾选“到日自动入账”，到期打开软件会自动记好。',
          '在“我的 → 存钱目标”可建家庭应急金、旅游基金等心愿目标，随时记录存入进度。',
        ],
      },
    ],
    images: [
      {
        badge: '图7',
        src: '/assets/aistudio/_7_bbf54912.jpg',
        caption: '多人 AA 清账页：支持建活动、加人及拍照/截图记 AA 账',
      },
      {
        badge: '图7-1',
        src: '/assets/aistudio/_7-1_84655ae8.jpg',
        caption: '自动清账方案：最少转账清单，一键复制发微信群',
      },
    ],
    actionLabel: '去管理固定账单',
    actionTarget: 'recurring',
  },
  {
    id: 'security',
    badge: '隐私',
    title: '六、密码锁、安全恢复码、改回免密与真退出',
    summary: '兼顾长辈免密便利与严密私密保护，后悔随时可改回免密',
    topics: [
      {
        title: '1. 免密进入 vs 4 位密码 + 指纹锁',
        steps: [
          '软件默认“免密直接进入”，方便家里的长辈使用，不用每次记密码。',
          '如果需要保护账本隐私，可在“我的 → 密码锁与隐私”启用 4 位数字密码（支持的手机还可开启指纹/面容解锁）。开启后只要切回手机桌面超过 1 秒再回来，都会自动上锁。',
        ],
      },
      {
        title: '2. 务必保存好一次性「安全恢复码」',
        steps: [
          '首次设好 4 位密码时，屏幕会生成一个形如 JLS-XXXX-XXXX 的安全恢复码，请务必抄在纸上或点复制保存。',
          '万一忘记密码，在解锁页点【忘记密码了？】，输入安全恢复码就能在不丢失任何账目的前提下重设密码或直接改回免密。',
          '为确保隐私不被别人偷看，若既忘密码又没留恢复码，软件绝不提供免密后门，只能输入“确认清空”重置本机软件。',
        ],
      },
      {
        title: '3. 设了密码后悔了，怎么改回免密登录？',
        steps: [
          '方法一（在软件外解锁页）：输入密码页底部直接点【改回免密登录】，然后输入一次当前 4 位密码或按一次指纹验证身份，验证通过后自动切回免密并进入账本。',
          '方法二（已在账本内）：进入“我的 → 密码锁与隐私”，最上方点【立即改回免密登录】即可生效。',
        ],
      },
      {
        title: '4. “退出”按钮在哪？退出后去哪了？',
        steps: [
          '首页右上角和“我的”页面右上角均有【退出】按钮。点击后手机版会直接退回到手机桌面（后台监听不受影响），下次从桌面图标重新打开时进入登录页。',
        ],
      },
    ],
    images: [
      {
        badge: '图8',
        src: '/assets/aistudio/_8_944612db.jpg',
        caption: '退出回桌面后再次打开时的登录方式选择页（免密或设密码）',
      },
    ],
    actionLabel: '前往密码锁与隐私设置',
    actionTarget: 'security',
  },
  {
    id: 'backup',
    badge: '备份',
    title: '七、备份换机与智能记忆',
    summary: '单机数据安全保护、加密导出换机、对方单位记忆规则',
    topics: [
      {
        title: '1. 换手机、重装前一定要做的完整备份',
        steps: [
          '家流水默认离线单机运行，所有账本全部安全保存在你的手机本地，不上传他人服务器。',
          '因此建议每 14 天到“我的 → 备份与数据导出”点一次【导出完整备份文件】（可自设加密密码，通过微信文件传输助手发给自己电脑或另一台手机留存）。',
          '换新手机装好家流水后，在同一页面点【选择备份文件恢复】，选“覆盖恢复”或【合并导入】，历史流水、固定账单、存钱目标、家底账户和记忆规则全部一键回来。',
        ],
      },
      {
        title: '2. 越用越聪明的“对方单位记忆规则”',
        steps: [
          '当你修改或核对一笔自动抓取的账单（比如把“某某研究院”改为“咨询讲课收入”）后，软件会自动记住这条对应关系。',
          '下次语音记账、短信抓账或动账通知再出现同单位时，就会自动帮您归到对应分类和成员名下，也可在“我的 → 分类、模板与智能记忆”随时增删规则。',
        ],
      },
    ],
    actionLabel: '前往备份与数据导出',
    actionTarget: 'backup',
  },
];

const ALL_MANUAL_IMAGES: ManualImage[] = CHAPTERS.flatMap((c) => c.images || []);

const FAQ_LIST: Array<{ q: string; a: string }> = [
  {
    q: '点语音记账的“开始说”没有话筒图标怎么办？',
    a: '这是特意设计的：软件不会再自己弹出容易被系统拦截权限的假录音窗，而是直接帮你把手机输入法键盘调出来。你只需按键盘上方或左下角的“输入法自带话筒🎤”直接说话，说出“买青菜2斤8毛6”或多笔连说都能立即识别。',
  },
  {
    q: '为什么设置了密码，切出去微信回消息再回来也要输密码？',
    a: '为了防止手机借给别人看照片或不小心离开时账本暴露，开启密码锁后只要离开应用超过 1 秒就会自动锁屏；如果觉得频繁输密码麻烦，可随时到解锁页或“我的 → 密码锁与隐私”改回免密登录。',
  },
  {
    q: '自动记账把微信支付、银行通知都打开了，为什么银行短信没抓到？',
    a: '“通知使用权”和“读取短信权限”在安卓系统里是两项独立开关。开完通知使用权返回自动记账页时，系统会再次询问短信权限，请务必点“允许”，并在自动记账页点一下“补扫近 3 天银行短信”。',
  },
  {
    q: '数据都在手机本地，卸载软件会丢账吗？',
    a: '会！单机软件不连任何云端后台，卸载或清理应用数据会清掉本地账本。请务必定期在“我的 → 备份与数据导出”保存一份备份文件到微信收藏或文件管理里。',
  },
];

export const UserManualView: React.FC<UserManualViewProps> = ({
  onJumpSection,
  onOpenAccounts,
  onOpenGoals,
}) => {
  const [keyword, setKeyword] = useState('');
  const [activeChapterId, setActiveChapterId] = useState<string>('all');
  const [collapsedChapters, setCollapsedChapters] = useState<Record<string, boolean>>({});
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const filteredChapters = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return CHAPTERS.filter((ch) => {
      if (!q && activeChapterId !== 'all' && ch.id !== activeChapterId) return false;
      if (!q) return true;
      const inHeader =
        ch.title.toLowerCase().includes(q) || ch.summary.toLowerCase().includes(q);
      const inTopics = ch.topics.some(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.steps.some((s) => s.toLowerCase().includes(q))
      );
      const inImgs = (ch.images || []).some(
        (img) =>
          img.badge.toLowerCase().includes(q) || img.caption.toLowerCase().includes(q)
      );
      return inHeader || inTopics || inImgs;
    });
  }, [keyword, activeChapterId]);

  const toggleChapter = (id: string) => {
    setCollapsedChapters((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const triggerAction = (target?: ManualQuickTarget | 'accounts' | 'goals') => {
    if (!target) return;
    if (target === 'accounts') {
      onOpenAccounts?.();
      return;
    }
    if (target === 'goals') {
      onOpenGoals?.();
      return;
    }
    onJumpSection?.(target);
  };

  const openLightbox = (src: string) => {
    const idx = ALL_MANUAL_IMAGES.findIndex((i) => i.src === src);
    setLightboxIdx(idx >= 0 ? idx : 0);
  };

  const activeImg = lightboxIdx !== null ? ALL_MANUAL_IMAGES[lightboxIdx] : null;

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <section className="rounded-2xl border border-[#B5D6C5] bg-gradient-to-br from-[#EAF6EF] to-white p-4 space-y-3">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-xl bg-[#15805D] text-white flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[#14533E]">家流水使用手册（{APP_VERSION}）</h2>
            <p className="text-xs text-[#435D52] mt-0.5 leading-relaxed">
              图文对照版：收录新手入门、语音角分方言加总、自动抓账与短信、家底借贷、密码恢复码与备份换机指南，所有配图均可点击放大查看。
            </p>
          </div>
        </div>

        {/* Search input */}
        <div className="relative">
          <Search className="w-4 h-4 text-[#6B7E74] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜你想找的功能，如：角分、免密、短信、恢复码、家底…"
            className="w-full min-h-[40px] pl-9 pr-9 rounded-xl border border-[#C6D9CE] bg-white text-xs text-[#1A2B23] outline-none focus:border-[#15805D]"
          />
          {keyword && (
            <button
              type="button"
              onClick={() => setKeyword('')}
              aria-label="清空搜索"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6B7E74] hover:text-[#1A2B23] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Chapter quick tabs */}
        {!keyword.trim() && (
          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={() => setActiveChapterId('all')}
              className={`min-h-[32px] px-2 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                activeChapterId === 'all'
                  ? 'bg-[#15805D] border-[#15805D] text-white'
                  : 'bg-white border-[#D3DFD8] text-[#354940] hover:border-[#15805D]'
              }`}
            >
              全部章节
            </button>
            {CHAPTERS.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => setActiveChapterId(ch.id)}
                className={`min-h-[32px] px-2 rounded-lg text-[11px] font-semibold border transition cursor-pointer truncate ${
                  activeChapterId === ch.id
                    ? 'bg-[#15805D] border-[#15805D] text-white'
                    : 'bg-white border-[#D3DFD8] text-[#354940] hover:border-[#15805D]'
                }`}
              >
                {ch.badge}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Chapters */}
      {filteredChapters.length === 0 ? (
        <section className="card-elevated rounded-2xl p-6 text-center space-y-2">
          <p className="text-sm font-semibold text-[#1A2B23]">没有找到包含“{keyword}”的说明</p>
          <p className="text-xs text-[#607169]">
            可以换个词试试，比如“语音”“短信”“家底”“恢复码”“免密”或“备份”。
          </p>
        </section>
      ) : (
        filteredChapters.map((ch) => {
          const collapsed =
            Boolean(collapsedChapters[ch.id]) && !keyword.trim() && activeChapterId === 'all';
          return (
            <section
              key={ch.id}
              className="card-elevated rounded-2xl overflow-hidden border border-[#D4DFD8]"
            >
              <button
                type="button"
                onClick={() => toggleChapter(ch.id)}
                className="w-full px-4 py-3.5 bg-[#F6FAF7] border-b border-[#E4EDE7] flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="shrink-0 rounded-md bg-[#E1F1E8] px-1.5 py-0.5 text-[10px] font-bold text-[#146546]">
                      {ch.badge}
                    </span>
                    <h3 className="text-[14px] font-bold text-[#16211C] truncate">{ch.title}</h3>
                  </div>
                  <p className="text-[11.5px] text-[#5B6D64] mt-1">{ch.summary}</p>
                </div>
                {collapsed ? (
                  <ChevronDown className="w-4 h-4 text-[#5B6D64] shrink-0" />
                ) : (
                  <ChevronUp className="w-4 h-4 text-[#5B6D64] shrink-0" />
                )}
              </button>

              {!collapsed && (
                <div className="p-4 space-y-4 bg-white">
                  {ch.topics.map((topic) => (
                    <div key={topic.title} className="space-y-1.5">
                      <h4 className="text-[13px] font-bold text-[#14533E] flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-[#15805D] shrink-0" />
                        <span>{topic.title}</span>
                      </h4>
                      <ul className="space-y-1.5 pl-1">
                        {topic.steps.map((step) => (
                          <li
                            key={step}
                            className="text-[12.5px] text-[#32423B] leading-relaxed flex items-start gap-2"
                          >
                            <span className="text-[#15805D] font-bold mt-0.5 shrink-0">·</span>
                            <span>{step}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}

                  {ch.images && ch.images.length > 0 && (
                    <div className="pt-2 border-t border-[#EEF3EF] space-y-2">
                      <div className="flex items-center justify-between text-[11.5px] font-semibold text-[#14533E]">
                        <span className="inline-flex items-center gap-1">
                          <ImageIcon className="w-3.5 h-3.5" />
                          实拍界面示例（点击图片可放大）
                        </span>
                        <span className="text-[11px] font-normal text-[#5B6D64]">
                          共 {ch.images.length} 张
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        {ch.images.map((img) => (
                          <button
                            key={img.src}
                            type="button"
                            onClick={() => openLightbox(img.src)}
                            className="group text-left rounded-xl border border-[#D4DFD8] bg-[#F7FAF8] overflow-hidden hover:border-[#15805D] transition cursor-pointer flex flex-col"
                          >
                            <div className="relative w-full h-44 bg-[#EAF0EC] flex items-center justify-center overflow-hidden">
                              <img
                                src={img.src}
                                alt={img.caption}
                                loading="lazy"
                                className="h-full w-full object-contain"
                              />
                              <span className="absolute top-1.5 left-1.5 rounded-md bg-[#14533E]/88 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                {img.badge}
                              </span>
                              <span className="absolute bottom-1.5 right-1.5 rounded-full bg-black/55 p-1 text-white group-hover:bg-[#15805D] transition">
                                <ZoomIn className="w-3 h-3" />
                              </span>
                            </div>
                            <p className="p-2 text-[11px] text-[#354940] leading-snug line-clamp-2">
                              {img.caption}
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {ch.actionLabel && ch.actionTarget && (onJumpSection || onOpenAccounts || onOpenGoals) && (
                    <div className="pt-2 border-t border-[#EEF3EF]">
                      <button
                        type="button"
                        onClick={() => triggerAction(ch.actionTarget)}
                        className="w-full min-h-[38px] px-3 rounded-xl bg-[#EAF3EF] hover:bg-[#DCECE4] text-[#14533E] text-xs font-semibold flex items-center justify-between cursor-pointer transition"
                      >
                        <span>{ch.actionLabel}</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          );
        })
      )}

      {/* Common Q&A */}
      <section className="card-elevated rounded-2xl p-4 space-y-2.5">
        <div className="flex items-center gap-2 pb-2 border-b border-[#EDF1EC]">
          <HelpCircle className="w-4 h-4 text-[#15805D] shrink-0" />
          <h3 className="text-sm font-bold text-[#16211C]">高频疑问快速解答</h3>
        </div>
        <div className="divide-y divide-[#EEF2EE]">
          {FAQ_LIST.map((item, idx) => {
            const isOpen = openFaqIdx === idx;
            return (
              <div key={item.q} className="py-2">
                <button
                  type="button"
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  className="w-full flex items-center justify-between gap-2 text-left text-xs font-semibold text-[#1A2B23] py-1 cursor-pointer"
                >
                  <span>{item.q}</span>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-[#5D6963] shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#5D6963] shrink-0" />
                  )}
                </button>
                {isOpen && (
                  <p className="mt-1.5 text-[12px] text-[#4A5C53] leading-relaxed bg-[#F7FAF8] rounded-xl px-3 py-2.5 border border-[#E5EDE8]">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Fullscreen Image Lightbox */}
      {activeImg && lightboxIdx !== null && (
        <div
          className="fixed inset-0 z-[120] bg-black/90 flex flex-col justify-between p-3 sm:p-5"
          onClick={() => setLightboxIdx(null)}
        >
          <div
            className="flex items-center justify-between gap-2 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="rounded-lg bg-white/15 px-2.5 py-1 text-xs font-semibold">
              {activeImg.badge}（{lightboxIdx + 1}/{ALL_MANUAL_IMAGES.length}）
            </span>
            <button
              type="button"
              onClick={() => setLightboxIdx(null)}
              aria-label="关闭大图"
              className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div
            className="relative flex-1 min-h-0 flex items-center justify-center my-2"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={activeImg.src}
              alt={activeImg.caption}
              className="max-h-full max-w-full rounded-xl object-contain shadow-2xl"
            />
            {ALL_MANUAL_IMAGES.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="上一张"
                  onClick={() =>
                    setLightboxIdx(
                      (lightboxIdx - 1 + ALL_MANUAL_IMAGES.length) % ALL_MANUAL_IMAGES.length
                    )
                  }
                  className="absolute left-1 sm:left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  aria-label="下一张"
                  onClick={() =>
                    setLightboxIdx((lightboxIdx + 1) % ALL_MANUAL_IMAGES.length)
                  }
                  className="absolute right-1 sm:right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>

          <div
            className="rounded-xl bg-white/12 px-3.5 py-2.5 text-center text-xs text-white/95 leading-relaxed"
            onClick={(e) => e.stopPropagation()}
          >
            {activeImg.caption}
          </div>
        </div>
      )}
    </div>
  );
};
