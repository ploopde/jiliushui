import { EntrySource, PeriodType, TransactionRecord } from '../types';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, SOURCE_LABELS } from '../constants';
import { extractCounterpartyFromNote } from './counterpartyMemory';

export function formatLedgerNoteWithFlow(item: TransactionRecord): string {
  const raw = (item.note || '').trim();
  if (!raw) return '';
  if (!raw.includes('自动识别')) return raw;
  if (/自动识别\s*[，,]\s*(?:来源|去向)\s*[:：]/.test(raw)) return raw;

  const flowLabel = item.type === 'income' ? '来源' : item.type === 'expense' ? '去向' : '';
  if (!flowLabel) return raw;

  const cp = extractCounterpartyFromNote(raw);
  const parts = raw
    .split(/\s*·\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (cp) {
    const cleaned = parts.filter((p) => !/^(?:对方单位|对方|来源|去向)\s*[:：]/.test(p));
    const idx = cleaned.findIndex((p) => p.includes('自动识别'));
    if (idx >= 0) {
      cleaned[idx] = `自动识别，${flowLabel}：${cp}`;
      return cleaned.join(' · ');
    }
  }

  if (item.source === 'sms') {
    const idx = parts.findIndex((p) => p.includes('自动识别'));
    if (idx >= 0) {
      parts[idx] = `自动识别，${flowLabel}：短信未附对方单位`;
      return parts.join(' · ');
    }
  }

  return raw;
}

export function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function timestampToLocalIso(timestamp?: number): string {
  if (!timestamp || !Number.isFinite(timestamp) || timestamp <= 0) {
    return todayIso();
  }
  const dt = new Date(timestamp);
  if (Number.isNaN(dt.getTime())) return todayIso();
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function clampDayToMonth(monthKey: string, dayOfMonth: number): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return todayIso();
  const [y, m] = monthKey.split('-').map(Number);
  const maxDay = new Date(y, m, 0).getDate();
  const safeDay = Math.max(1, Math.min(maxDay, Math.floor(dayOfMonth) || 1));
  return `${monthKey}-${String(safeDay).padStart(2, '0')}`;
}

export function currentMonthKey(): string {
  return todayIso().slice(0, 7);
}

export function formatMoney(value: number, hideAmounts = false, showSign = false): string {
  if (hideAmounts) return '¥ ****';
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString('zh-CN', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  if (showSign) {
    if (value > 0) return `+¥${formatted}`;
    if (value < 0) return `-¥${formatted}`;
  }
  return value < 0 ? `-¥${formatted}` : `¥${formatted}`;
}

export function formatShortDate(dateStr: string, showYearIfDifferent = false): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const currentYear = new Date().getFullYear();
  if (showYearIfDifferent && y !== currentYear) {
    return `${y}年${m}月${d}日 ${weekDays[dt.getDay()]}`;
  }
  return `${m}月${d}日 ${weekDays[dt.getDay()]}`;
}

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned || `item_${Date.now()}`;
}

export function getPeriodRange(
  type: PeriodType,
  year: number,
  index: number
): {
  start: string;
  end: string;
  prevStart: string;
  prevEnd: string;
  label: string;
  periodKey: string;
  months: number[];
} {
  if (type === 'month') {
    const m = Math.max(1, Math.min(12, index));
    const mm = String(m).padStart(2, '0');
    const prevY = m === 1 ? year - 1 : year;
    const prevM = m === 1 ? 12 : m - 1;
    const pmm = String(prevM).padStart(2, '0');
    return {
      start: `${year}-${mm}-01`,
      end: `${year}-${mm}-31`,
      prevStart: `${prevY}-${pmm}-01`,
      prevEnd: `${prevY}-${pmm}-31`,
      label: `${year}年${m}月`,
      periodKey: `${year}-M${mm}`,
      months: [m],
    };
  }

  if (type === 'quarter') {
    const q = Math.max(1, Math.min(4, index));
    const startM = (q - 1) * 3 + 1;
    const endM = q * 3;
    const prevQ = q === 1 ? 4 : q - 1;
    const prevY = q === 1 ? year - 1 : year;
    const prevStartM = (prevQ - 1) * 3 + 1;
    const prevEndM = prevQ * 3;
    return {
      start: `${year}-${String(startM).padStart(2, '0')}-01`,
      end: `${year}-${String(endM).padStart(2, '0')}-31`,
      prevStart: `${prevY}-${String(prevStartM).padStart(2, '0')}-01`,
      prevEnd: `${prevY}-${String(prevEndM).padStart(2, '0')}-31`,
      label: `${year}年第${q}季度`,
      periodKey: `${year}-Q${q}`,
      months: [startM, startM + 1, endM],
    };
  }

  if (type === 'half') {
    const h = index === 2 ? 2 : 1;
    const startM = h === 1 ? 1 : 7;
    const endM = h === 1 ? 6 : 12;
    const prevH = h === 1 ? 2 : 1;
    const prevY = h === 1 ? year - 1 : year;
    const prevStartM = prevH === 1 ? 1 : 7;
    const prevEndM = prevH === 1 ? 6 : 12;
    return {
      start: `${year}-${String(startM).padStart(2, '0')}-01`,
      end: `${year}-${String(endM).padStart(2, '0')}-31`,
      prevStart: `${prevY}-${String(prevStartM).padStart(2, '0')}-01`,
      prevEnd: `${prevY}-${String(prevEndM).padStart(2, '0')}-31`,
      label: `${year}年${h === 1 ? '上半年' : '下半年'}`,
      periodKey: `${year}-H${h}`,
      months: Array.from({ length: 6 }, (_, i) => startM + i),
    };
  }

  return {
    start: `${year}-01-01`,
    end: `${year}-12-31`,
    prevStart: `${year - 1}-01-01`,
    prevEnd: `${year - 1}-12-31`,
    label: `${year}年全年`,
    periodKey: `${year}-YEAR`,
    months: Array.from({ length: 12 }, (_, i) => i + 1),
  };
}

export function exportTransactionsToCsv(rows: TransactionRecord[], filename = '家流水导出.csv') {
  const header = ['日期', '类型', '金额', '类别', '事项', '成员', '账务属性', '账本', '来源', '备注'];
  const escape = (s: string) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const lines = [
    header.join(','),
    ...rows.map((r) =>
      [
        r.date,
        r.type === 'income' ? '收入' : '支出',
        r.amount.toFixed(2),
        r.category,
        r.title,
        r.member,
        r.scope === 'public' ? '公账' : '私账',
        r.ledger,
        SOURCE_LABELS[r.source] || r.source,
        r.note,
      ]
        .map(escape)
        .join(',')
    ),
  ];

  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function guessCategoryFromText(type: 'income' | 'expense', text: string): string {
  const lower = text.toLowerCase();
  if (type === 'income') {
    if (/工资|薪资|发薪|奖金|绩效/.test(lower)) return '工资薪金';
    if (/咨询|讲课|授课|课酬|讲座|专家费|评审费|顾问费|培训费|稿费/.test(lower)) return '咨询讲课收入';
    if (/房租|租金/.test(lower)) return '租金收入';
    if (/礼金|红包|随礼/.test(lower)) return '人情礼金';
    if (/报销|补贴|退税/.test(lower)) return '补贴报销';
    if (/理财|分红|利息|基金/.test(lower)) return '投资理财';
    return INCOME_CATEGORIES[INCOME_CATEGORIES.length - 1];
  }
  if (/超市|买菜|生鲜|菜场|水果|盒马|永辉|山姆/.test(lower)) return '买菜做饭';
  if (/外卖|美团|饿了么|餐厅|饭店|奶茶|咖啡|肯德基|麦当劳/.test(lower)) return '餐饮外卖';
  if (/滴滴|地铁|公交|打车|高铁|火车|加油|充电|高速|停车/.test(lower)) return '坐车交通';
  if (/房贷|房租|月供/.test(lower)) return '住房房贷';
  if (/水费|电费|燃气|宽带|话费|物业/.test(lower)) return '水电网气';
  if (/学费|培训|书本|辅导|教育/.test(lower)) return '孩子教育';
  if (/奶粉|纸尿裤|母婴|玩具|育儿/.test(lower)) return '母婴育儿';
  if (/医院|药店|门诊|挂号|体检|医疗/.test(lower)) return '医疗健康';
  if (/装修|家具|家电|建材|宜家/.test(lower)) return '装修家居';
  if (/旅游|酒店|机票|景区|门票/.test(lower)) return '旅游出行';
  if (/红包|随礼|份子|礼物|聚餐/.test(lower)) return '人情往来';
  if (/衣服|鞋|美妆|护肤/.test(lower)) return '服饰美妆';
  if (/购房|首付|契税|买房/.test(lower)) return '买房大额';
  return EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1];
}

export function parseCsvBills(content: string, defaultMember: string, defaultLedger: string) {
  const lines = content
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const results: Array<{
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
    rawText: string;
    confidence: number;
  }> = [];

  for (const line of lines.slice(0, 80)) {
    const cols = line
      .split(',')
      .map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length < 3) continue;

    // Skip header line
    if (/日期|时间|交易时间/.test(cols[0]) || /金额|收\/支/.test(line)) {
      if (!/\d{4}-\d{2}-\d{2}/.test(line)) continue;
    }

    const dateMatch = line.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    const date = dateMatch
      ? `${dateMatch[1]}-${dateMatch[2].padStart(2, '0')}-${dateMatch[3].padStart(2, '0')}`
      : todayIso();

    let amount = 0;
    let type: 'income' | 'expense' = /收入|收款|转入|入账/.test(line) ? 'income' : 'expense';
    for (const c of cols) {
      const cleaned = c.replace(/[¥￥,\s元]/g, '');
      if (/^-?\d+(\.\d{1,2})?$/.test(cleaned)) {
        const num = Number(cleaned);
        if (Math.abs(num) > 0 && Math.abs(num) < 100000000) {
          if (num < 0) type = 'expense';
          amount = Math.round(Math.abs(num) * 100) / 100;
          break;
        }
      }
    }
    if (amount <= 0) continue;

    const textJoined = cols.filter((c) => !/^\d{4}[-/]/.test(c)).join(' ');
    const title = (cols.find((c) => c.length >= 2 && c.length <= 24 && !/^\d+(\.\d+)?$/.test(c.replace(/[¥￥,]/g, ''))) || '账单导入记录').slice(0, 40);
    const category = guessCategoryFromText(type, textJoined);

    results.push({
      type,
      amount,
      category,
      title,
      date,
      member: defaultMember,
      scope: 'public',
      ledger: defaultLedger,
      source: 'csv',
      note: '来自账单 CSV 导入，请核实',
      rawText: line.slice(0, 300),
      confidence: 0.78,
    });
  }

  return results;
}
