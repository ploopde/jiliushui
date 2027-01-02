import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Baby,
  BadgeDollarSign,
  Banknote,
  Briefcase,
  Building2,
  Bus,
  Gift,
  GraduationCap,
  Hammer,
  HeartPulse,
  Home,
  MoreHorizontal,
  Plane,
  Presentation,
  ReceiptText,
  Shirt,
  ShoppingBasket,
  ShoppingBag,
  TrendingUp,
  Utensils,
  Zap,
  type LucideIcon,
} from 'lucide-react';

interface CategoryStyle {
  icon: LucideIcon;
  bg: string;
  fg: string;
  chart: string;
}

const CATEGORY_MAP: Record<string, CategoryStyle> = {
  // Expense
  买菜做饭: { icon: ShoppingBasket, bg: 'bg-[#E7F4EE]', fg: 'text-[#1F6E54]', chart: '#1F6E54' },
  日用百货: { icon: ShoppingBag, bg: 'bg-[#EEF2F6]', fg: 'text-[#475569]', chart: '#475569' },
  餐饮外卖: { icon: Utensils, bg: 'bg-[#FEF3E7]', fg: 'text-[#C2410C]', chart: '#EA580C' },
  坐车交通: { icon: Bus, bg: 'bg-[#EBF2FE]', fg: 'text-[#2563EB]', chart: '#2563EB' },
  孩子教育: { icon: GraduationCap, bg: 'bg-[#F0EEFE]', fg: 'text-[#5B21B6]', chart: '#7C3AED' },
  母婴育儿: { icon: Baby, bg: 'bg-[#FDECF3]', fg: 'text-[#BE185D]', chart: '#DB2777' },
  医疗健康: { icon: HeartPulse, bg: 'bg-[#FDECEC]', fg: 'text-[#B42318]', chart: '#DC2626' },
  住房房贷: { icon: Home, bg: 'bg-[#E8F1F2]', fg: 'text-[#0F5257]', chart: '#0D9488' },
  水电网气: { icon: Zap, bg: 'bg-[#FEF7E0]', fg: 'text-[#B45309]', chart: '#D97706' },
  装修家居: { icon: Hammer, bg: 'bg-[#F5EFE6]', fg: 'text-[#854D0E]', chart: '#A16207' },
  旅游出行: { icon: Plane, bg: 'bg-[#E6F4F9]', fg: 'text-[#0369A1]', chart: '#0284C7' },
  人情往来: { icon: Gift, bg: 'bg-[#FDF0F0]', fg: 'text-[#B91C1C]', chart: '#E11D48' },
  服饰美妆: { icon: Shirt, bg: 'bg-[#F4EFF8]', fg: 'text-[#7E22CE]', chart: '#9333EA' },
  买房大额: { icon: Building2, bg: 'bg-[#EAECEF]', fg: 'text-[#334155]', chart: '#334155' },
  其他支出: { icon: ArrowUpRight, bg: 'bg-[#F6EDE2]', fg: 'text-[#9A5316]', chart: '#B45309' },
  // Income
  工资薪金: { icon: Briefcase, bg: 'bg-[#E7F4EE]', fg: 'text-[#1F6E54]', chart: '#1F6E54' },
  经营副业: { icon: BadgeDollarSign, bg: 'bg-[#E6F4EA]', fg: 'text-[#15803D]', chart: '#16A34A' },
  投资理财: { icon: TrendingUp, bg: 'bg-[#E8F3F1]', fg: 'text-[#0F766E]', chart: '#0D9488' },
  补贴报销: { icon: ReceiptText, bg: 'bg-[#EBF2FE]', fg: 'text-[#1D4ED8]', chart: '#2563EB' },
  人情礼金: { icon: Gift, bg: 'bg-[#FEF3E7]', fg: 'text-[#B45309]', chart: '#D97706' },
  租金收入: { icon: Banknote, bg: 'bg-[#E9F4EE]', fg: 'text-[#166534]', chart: '#15803D' },
  咨询讲课收入: { icon: Presentation, bg: 'bg-[#EEF2FF]', fg: 'text-[#4338CA]', chart: '#4F46E5' },
  其他收入: { icon: ArrowDownLeft, bg: 'bg-[#E3F3EA]', fg: 'text-[#146546]', chart: '#1B6B50' },
  // Neutral transfer
  内部转账: { icon: ArrowLeftRight, bg: 'bg-[#EBF2FE]', fg: 'text-[#1D4ED8]', chart: '#2563EB' },
};

const CUSTOM_PALETTE: CategoryStyle[] = [
  { icon: ReceiptText, bg: 'bg-[#E6F4F1]', fg: 'text-[#0F766E]', chart: '#0F766E' },
  { icon: BadgeDollarSign, bg: 'bg-[#EEF2FF]', fg: 'text-[#4338CA]', chart: '#4338CA' },
  { icon: ShoppingBag, bg: 'bg-[#FEF3E7]', fg: 'text-[#C2410C]', chart: '#EA580C' },
  { icon: GraduationCap, bg: 'bg-[#F3EEFE]', fg: 'text-[#6D28D9]', chart: '#7C3AED' },
  { icon: Briefcase, bg: 'bg-[#E7F1FE]', fg: 'text-[#1D4ED8]', chart: '#2563EB' },
  { icon: Gift, bg: 'bg-[#FDECF3]', fg: 'text-[#BE185D]', chart: '#DB2777' },
];

const DEFAULT_STYLE: CategoryStyle = {
  icon: MoreHorizontal,
  bg: 'bg-[#F1F3EF]',
  fg: 'text-[#5D6963]',
  chart: '#64748B',
};

function resolveCategoryStyle(category: string): CategoryStyle {
  if (CATEGORY_MAP[category]) return CATEGORY_MAP[category];
  if (!category) return DEFAULT_STYLE;
  let hash = 0;
  for (let i = 0; i < category.length; i++) {
    hash = (hash * 31 + category.charCodeAt(i)) >>> 0;
  }
  return CUSTOM_PALETTE[hash % CUSTOM_PALETTE.length];
}

export function getCategoryColor(category: string): string {
  return resolveCategoryStyle(category).chart;
}

export function CategoryIcon({
  category,
  size = 'md',
}: {
  category: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const style = resolveCategoryStyle(category);
  const Icon = style.icon;
  const boxCls =
    size === 'sm'
      ? 'w-8 h-8 rounded-lg'
      : size === 'lg'
        ? 'w-11 h-11 rounded-2xl'
        : 'w-10 h-10 rounded-xl';
  const iconCls = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-5 h-5' : 'w-[18px] h-[18px]';
  return (
    <span className={`${boxCls} ${style.bg} ${style.fg} ring-1 ring-inset ring-black/[0.08] inline-flex items-center justify-center shrink-0`}>
      <Icon className={iconCls} strokeWidth={2.1} />
    </span>
  );
}
