export const APP_VERSION = 'v1.2.0';
export const APP_VERSION_CODE = 10200;
export const APP_SEMVER = '1.2.0';
export const APP_BUILD_DATE = '2026-12-31';

export interface VersionEntry {
  version: string;
  date: string;
  title: string;
  notes: string[];
}

export const VERSION_HISTORY: VersionEntry[] = [
  {
    version: 'v1.2.0',
    date: '2026-12-31',
    title: '视觉全面升级与安卓自动记账引擎',
    notes: [
      '全新翡翠绿渐变账本卡片、全分类专属图标、季度/半年/全年环形图表与精致排版',
      '新增安卓原生后台监听插件（微信支付、支付宝、银行短信、主流银行 App 动账通知自动提取）',
      '增强多银行动账明细文本解析、一键读取剪贴板识别与可选“高置信自动入账”',
      '新增全站版本号与更新记录，GitHub 打包产物自动带版本号',
    ],
  },
  {
    version: 'v1.1.0',
    date: '2026-12-31',
    title: '免登录离线版与 GitHub APK 打包',
    notes: [
      '新增免登录本机离线存储模式，无需付费发布即可在手机长期记账',
      '打通 GitHub Actions 自动打包安卓 APK 流程，修复依赖缺失问题',
    ],
  },
  {
    version: 'v1.0.0',
    date: '2026-12-30',
    title: '家流水初版上线',
    notes: [
      '支持家庭收支流水、成员与公私账标签、长备注、月度预算及固定周期账',
      '支持季度分析、半年小结、全年总结与 CSV 导入导出',
    ],
  },
];
