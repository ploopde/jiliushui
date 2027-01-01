import { EntrySource, FamilyType } from './types';
import heroImageAsset from './assets/images/family_ledger_hero_1798685553926.jpg';
import emptyImageAsset from './assets/images/empty_receipt_desk_1798685554232.jpg';

export const EXPENSE_CATEGORIES = [
  '买菜做饭',
  '日用百货',
  '餐饮外卖',
  '坐车交通',
  '孩子教育',
  '母婴育儿',
  '医疗健康',
  '住房房贷',
  '水电网气',
  '装修家居',
  '旅游出行',
  '人情往来',
  '服饰美妆',
  '买房大额',
  '其他支出',
] as const;

export const INCOME_CATEGORIES = [
  '工资薪金',
  '经营副业',
  '投资理财',
  '补贴报销',
  '人情礼金',
  '租金收入',
  '咨询讲课收入',
  '其他收入',
] as const;

export const FAMILY_TYPE_OPTIONS: Array<{
  value: FamilyType;
  label: string;
  description: string;
  defaultMembers: string[];
  defaultLedgers: string[];
  quickExpenseCats: string[];
}> = [
  {
    value: 'family_kids',
    label: '有娃家庭',
    description: '重点关注买菜、育儿、教育与固定房贷',
    defaultMembers: ['公账', '妈妈', '爸爸', '孩子'],
    defaultLedgers: ['日常家庭账', '育儿专项', '装修家居', '旅游基金'],
    quickExpenseCats: ['买菜做饭', '母婴育儿', '孩子教育', '坐车交通', '日用百货', '餐饮外卖'],
  },
  {
    value: 'couple',
    label: '年轻夫妻',
    description: '兼顾共同生活公账、房租房贷与二人出行',
    defaultMembers: ['公账', '我', '另一半'],
    defaultLedgers: ['日常家庭账', '买房装修', '旅游基金'],
    quickExpenseCats: ['餐饮外卖', '买菜做饭', '坐车交通', '住房房贷', '旅游出行', '人情往来'],
  },
  {
    value: 'extended',
    label: '三代同堂',
    description: '清晰记录菜金、医疗关怀与人情礼金',
    defaultMembers: ['公账', '我', '伴侣', '爸妈', '孩子'],
    defaultLedgers: ['日常家庭账', '父母关怀', '人情礼金', '装修家居'],
    quickExpenseCats: ['买菜做饭', '医疗健康', '水电网气', '人情往来', '孩子教育', '日用百货'],
  },
  {
    value: 'general',
    label: '通用/个人',
    description: '简洁记录日常收支流水，灵活适用各类人群',
    defaultMembers: ['我', '公账'],
    defaultLedgers: ['日常流水', '专项备用'],
    quickExpenseCats: ['餐饮外卖', '买菜做饭', '坐车交通', '日用百货', '服饰美妆', '旅游出行'],
  },
];

export const SOURCE_LABELS: Record<EntrySource, string> = {
  manual: '手工记账',
  wechat: '微信',
  alipay: '支付宝',
  sms: '短信',
  bank: '银行通知',
  receipt: '小票截图',
  csv: '账单导入',
  recurring: '周期固定',
};

export const SAMPLE_NOTIFICATIONS: Array<{ label: string; text: string }> = [
  {
    label: '微信买菜',
    text: '【微信支付】你在永辉超市消费 136.80 元，支付方式：零钱通，交易时间：2026-12-28 17:42。',
  },
  {
    label: '银行短信',
    text: '【招商银行】您尾号8826的储蓄卡12月25日入账工资人民币15800.00元，活期余额32450.18元。',
  },
  {
    label: '支付宝打车',
    text: '【支付宝】花呗自动扣款：滴滴出行 38.50 元，2026-12-29 08:25。',
  },
  {
    label: '多条混发',
    text: '1. 【建设银行】12月20日您尾号3109账户扣款4850.00元，摘要：房贷月供。\n2. 【微信支付】美团外卖 62.40 元，2026-12-27 19:15。\n3. 【短信】山姆会员店消费 328.00 元，12月26日。',
  },
];

export const HERO_IMAGE_URL = heroImageAsset;
export const EMPTY_IMAGE_URL = emptyImageAsset;

export function buildDemoSeedData(ownerId: string, year: number, currentMonthIdx: number) {
  // Generate realistic 12 months / up-to-current-month data for quarterly, half-year, and annual analysis
  const maxMonth = Math.max(0, Math.min(11, currentMonthIdx));
  const transactions: Array<{
    type: 'income' | 'expense';
    amount: number;
    category: string;
    title: string;
    date: string;
    member: string;
    scope: 'public' | 'private';
    ledger: string;
    source: EntrySource;
    note: string;
  }> = [];

  for (let m = 0; m <= maxMonth; m++) {
    const mm = String(m + 1).padStart(2, '0');
    const qMonth = m + 1;

    transactions.push({
      type: 'income',
      amount: 16500,
      category: '工资薪金',
      title: '爸爸月薪入账',
      date: `${year}-${mm}-10`,
      member: '爸爸',
      scope: 'public',
      ledger: '日常家庭账',
      source: 'bank',
      note: '税后打卡工资',
    });

    transactions.push({
      type: 'income',
      amount: 6800,
      category: '工资薪金',
      title: '妈妈月度收入',
      date: `${year}-${mm}-15`,
      member: '妈妈',
      scope: 'public',
      ledger: '日常家庭账',
      source: 'bank',
      note: m % 3 === 0 ? '含季度绩效' : '常规入账',
    });

    transactions.push({
      type: 'expense',
      amount: 4600,
      category: '住房房贷',
      title: '住宅房贷月供',
      date: `${year}-${mm}-20`,
      member: '公账',
      scope: 'public',
      ledger: '日常家庭账',
      source: 'recurring',
      note: '建设银行自动代扣',
    });

    transactions.push({
      type: 'expense',
      amount: 1380 + (m % 4) * 140,
      category: '买菜做饭',
      title: '菜市场与商超生鲜',
      date: `${year}-${mm}-08`,
      member: '妈妈',
      scope: 'public',
      ledger: '日常家庭账',
      source: 'wechat',
      note: '肉蛋奶、应季水果和蔬菜',
    });

    transactions.push({
      type: 'expense',
      amount: 420 + (m % 3) * 85,
      category: '坐车交通',
      title: '通勤地铁与周末打车',
      date: `${year}-${mm}-18`,
      member: '爸爸',
      scope: 'public',
      ledger: '日常家庭账',
      source: 'alipay',
      note: '包含加油或充电',
    });

    transactions.push({
      type: 'expense',
      amount: 340 + (m === 0 || m === 7 ? 260 : 0),
      category: '水电网气',
      title: '水电燃气宽带物业',
      date: `${year}-${mm}-22`,
      member: '公账',
      scope: 'public',
      ledger: '日常家庭账',
      source: 'sms',
      note: m === 7 ? '夏季空调用电偏高' : '月度固定公用事业费',
    });

    transactions.push({
      type: 'expense',
      amount: 880 + (m % 2) * 160,
      category: '母婴育儿',
      title: '奶粉纸尿裤与绘本',
      date: `${year}-${mm}-12`,
      member: '孩子',
      scope: 'public',
      ledger: '育儿专项',
      source: 'alipay',
      note: '线上囤货活动价',
    });

    if (qMonth % 3 === 0) {
      transactions.push({
        type: 'expense',
        amount: 2400,
        category: '孩子教育',
        title: '兴趣班季度学费',
        date: `${year}-${mm}-05`,
        member: '孩子',
        scope: 'public',
        ledger: '育儿专项',
        source: 'wechat',
        note: '每周六上午美术与体能课',
      });
    }

    if (m === 4 || m === 9) {
      transactions.push({
        type: 'expense',
        amount: m === 4 ? 3600 : 4800,
        category: '旅游出行',
        title: m === 4 ? '五一周边亲子游' : '国庆全家出游',
        date: `${year}-${mm}-03`,
        member: '公账',
        scope: 'public',
        ledger: '旅游基金',
        source: 'alipay',
        note: '住宿、门票与高铁往返',
      });
    }

    if (m === 1 || m === 8 || m === 11) {
      transactions.push({
        type: 'expense',
        amount: m === 1 ? 1600 : 800,
        category: '人情往来',
        title: m === 1 ? '春节长辈红包与拜年礼' : '亲友随礼聚餐',
        date: `${year}-${mm}-14`,
        member: '公账',
        scope: 'public',
        ledger: '日常家庭账',
        source: 'wechat',
        note: '记下人情往来备忘',
      });
    }
  }

  const recentDate = `${year}-${String(maxMonth + 1).padStart(2, '0')}-28`;

  const pendingItems = [
    {
      type: 'expense' as const,
      amount: 128.5,
      category: '买菜做饭',
      title: '菜市场买排骨与水果',
      date: recentDate,
      member: '妈妈',
      scope: 'public' as const,
      ledger: '日常家庭账',
      source: 'wechat' as const,
      note: '待核实是否含给爸妈带的草莓',
      rawText: '【微信支付】你在鑫润生鲜超市消费 128.50 元，零钱通扣款。',
      status: 'pending' as const,
      confidence: 0.94,
    },
    {
      type: 'expense' as const,
      amount: 46.2,
      category: '坐车交通',
      title: '滴滴打车去医院',
      date: recentDate,
      member: '爸爸',
      scope: 'public' as const,
      ledger: '日常家庭账',
      source: 'alipay' as const,
      note: '接孩子体检返程',
      rawText: '【支付宝】花呗扣款：滴滴快车 46.20 元，2026-12-28。',
      status: 'pending' as const,
      confidence: 0.91,
    },
  ];

  const recurring = [
    {
      type: 'expense' as const,
      amount: 4600,
      category: '住房房贷',
      title: '住宅房贷月供',
      dayOfMonth: 20,
      member: '公账',
      scope: 'public' as const,
      ledger: '日常家庭账',
      note: '建设银行每月20日自动代扣',
      lastPostedMonth: `${year}-${String(maxMonth + 1).padStart(2, '0')}`,
      active: true,
    },
    {
      type: 'expense' as const,
      amount: 260,
      category: '水电网气',
      title: '小区物业费',
      dayOfMonth: 5,
      member: '公账',
      scope: 'public' as const,
      ledger: '日常家庭账',
      note: '每月固定物业管理费',
      lastPostedMonth: '',
      active: true,
    },
    {
      type: 'income' as const,
      amount: 16500,
      category: '工资薪金',
      title: '爸爸月薪',
      dayOfMonth: 10,
      member: '爸爸',
      scope: 'public' as const,
      ledger: '日常家庭账',
      note: '常规税后工资入账',
      lastPostedMonth: `${year}-${String(maxMonth + 1).padStart(2, '0')}`,
      active: true,
    },
  ];

  return { transactions, pendingItems, recurring, ownerId };
}
