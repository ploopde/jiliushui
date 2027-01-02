import { EntryType, LedgerScope } from '../types';
import { todayIso } from './format';
import { loadCounterpartyRules, matchCounterpartyRule } from './counterpartyMemory';

export interface VoiceParsedResult {
  type: EntryType;
  amount: number;
  category: string;
  title: string;
  date: string;
  member: string;
  scope: LedgerScope;
  note: string;
  memoryMatched?: string;
}

export interface VoiceUtteranceResult {
  items: VoiceParsedResult[];
  totalExpense: number;
  totalIncome: number;
  netTotal: number;
  sameType: EntryType | null;
  sameTypeTotal: number;
  dominantCategory: string;
}

const CN_DIGITS: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

function chineseNumberToInt(intPart: string): number {
  const s = intPart.trim();
  if (!s) return 0;
  if (/^\d+$/.test(s)) return Number(s);

  // Shorthand like "一千二" -> 1200, "两百五" -> 250
  const shortMatch = s.match(/^([一二两三四五六七八九])(万|千|百)([一二两三四五六七八九])$/);
  if (shortMatch) {
    const unitMap: Record<string, number> = { 万: 10000, 千: 1000, 百: 100 };
    const unit = unitMap[shortMatch[2]];
    return CN_DIGITS[shortMatch[1]] * unit + CN_DIGITS[shortMatch[3]] * (unit / 10);
  }

  let total = 0;
  let section = 0;
  let num = 0;
  for (const ch of s) {
    if (ch in CN_DIGITS) {
      num = CN_DIGITS[ch];
    } else if (ch === '十') {
      section += (num === 0 ? 1 : num) * 10;
      num = 0;
    } else if (ch === '百') {
      section += (num === 0 ? 1 : num) * 100;
      num = 0;
    } else if (ch === '千') {
      section += (num === 0 ? 1 : num) * 1000;
      num = 0;
    } else if (ch === '万') {
      section = (section + num) * 10000;
      total += section;
      section = 0;
      num = 0;
    }
  }
  return total + section + num;
}

function chineseNumberToFloat(raw: string): number {
  const s = raw
    .replace(/块钱|蚊鸡|蚊纸|毛钱|角钱|角子|毫子|分钱/g, (m) => m[0])
    .replace(/块|元|圆|蚊|箍/g, '.')
    .replace(/毛|角|毫/g, '')
    .replace(/分|仙/g, '')
    .replace(/\.+$/, '');
  if (!s) return 0;

  if (/^\d+(?:\.\d{1,2})?$/.test(s)) return Number(s);

  const [intPart, fracPart] = s.split('.');
  const total = chineseNumberToInt(intPart);

  let frac = 0;
  if (fracPart) {
    const mapped = fracPart
      .split('')
      .map((c) => (c in CN_DIGITS ? String(CN_DIGITS[c]) : /\d/.test(c) ? c : ''))
      .join('');
    if (mapped) frac = Number(`0.${mapped.slice(0, 2)}`);
  }

  return Math.round((total + frac) * 100) / 100;
}

function singleCnDigit(ch: string | undefined): number {
  if (!ch) return 0;
  if (/^\d$/.test(ch)) return Number(ch);
  return ch in CN_DIGITS ? CN_DIGITS[ch] : 0;
}

const NON_MONEY_DATE_TIME_RE =
  /(?:\d{4}\s*年(?:\s*\d{1,2}\s*月)?(?:\s*\d{1,2}\s*[日号])?|\d{1,2}\s*月\s*\d{1,2}\s*[日号]?|\d{1,2}\s*[:：]\s*\d{2}|\d+\s*[点时]\s*(?:\d+\s*分)?)/g;

const NON_MONEY_QTY_RE =
  /(?:(?:\d+(?:\.\d+)?|[零〇一二两三四五六七八九十百千万]+)\s*(?:斤半|公斤|千克|毫克|毫升|毫米|厘米|分米|斤|两|克|kg|g|ml|升|个|只|条|双|件|套|箱|袋|盒|瓶|包|杯|碗|份|张|台|辆|次|天|周|个月|年|小时|分钟|公里|千米|米|平米|平方米|平方|度|岁|号|楼|室)|(?:尾号|卡号|后四位|单号)\s*\d+)/gi;

function maskSameLength(text: string): string {
  return text
    .replace(NON_MONEY_DATE_TIME_RE, (m) => ' '.repeat(m.length))
    .replace(NON_MONEY_QTY_RE, (m) => ' '.repeat(m.length));
}

function parseTailFraction(
  zeroFen?: string,
  jiaoDigit?: string,
  jiaoHalf?: string,
  fenDigit?: string,
  bareTrailingDigit?: string,
  yuanHalf?: string
): number {
  if (yuanHalf) return 0.5;
  if (zeroFen !== undefined) {
    return singleCnDigit(zeroFen) / 100;
  }
  if (jiaoDigit !== undefined) {
    const jiao = singleCnDigit(jiaoDigit);
    const fen = jiaoHalf ? 5 : fenDigit !== undefined ? singleCnDigit(fenDigit) : 0;
    return jiao / 10 + fen / 100;
  }
  if (bareTrailingDigit !== undefined) {
    return singleCnDigit(bareTrailingDigit) / 10;
  }
  return 0;
}

interface MoneySpan {
  start: number;
  end: number;
  amount: number;
}

function hasOverlap(claimed: MoneySpan[], start: number, end: number): boolean {
  return claimed.some((s) => start < s.end && end > s.start);
}

function pushNonOverlapping(spans: MoneySpan[], start: number, end: number, amount: number) {
  const rounded = Math.round(amount * 100) / 100;
  if (!Number.isFinite(rounded) || rounded <= 0 || rounded > 100000000) return;
  if (hasOverlap(spans, start, end)) return;
  spans.push({ start, end, amount: rounded });
}

/**
 * Finds all currency spans in sanitized text (preserving character offsets),
 * supporting Yuan/块/蚊/箍, Jiao/毛/角/毫/毫子, Fen/分/分钱/仙, and half units (块半/毛半/半块/半毛).
 */
function findMoneySpans(sanitized: string): MoneySpan[] {
  const spans: MoneySpan[] = [];

  // 1. Arabic decimal explicitly followed by Yuan unit (e.g. "452.34元", "35.5块", "0.86元")
  for (const m of sanitized.matchAll(
    /(\d{1,3}(?:,\d{3})+|\d+)\.(\d{1,2})\s*(?:块钱|块|元|圆|蚊鸡|蚊纸|蚊|箍)/g
  )) {
    if (m.index === undefined) continue;
    const val = Number(`${m[1].replace(/,/g, '')}.${m[2]}`);
    pushNonOverlapping(spans, m.index, m.index + m[0].length, val);
  }

  // 2. Arabic integer + Yuan unit + optional tail (e.g. "452块3毛4", "10块零5分", "10块零5", "3块半", "3蚊4毫6仙", "68元")
  const arabicYuanRe =
    /(\d{1,3}(?:,\d{3})+|\d+)\s*(?:块钱|块|元|圆|蚊鸡|蚊纸|蚊|箍)(?:\s*(?:(半)|[零〇]\s*([0-9零〇一二两三四五六七八九])\s*(?:分钱|分|仙)?(?![毛角毫])|([0-9零〇一二两三四五六七八九])\s*(?:毛钱|毛|角钱|角子|角|毫子|毫)(?:\s*(?:(半)|([0-9零〇一二两三四五六七八九])\s*(?:分钱|分|仙)?))?|([0-9零〇一二两三四五六七八九])(?![\d十百千万块钱元圆蚊箍毛角毫分仙])))?/g;
  for (const m of sanitized.matchAll(arabicYuanRe)) {
    if (m.index === undefined) continue;
    const intVal = Number(m[1].replace(/,/g, ''));
    const frac = parseTailFraction(m[3], m[4], m[5], m[6], m[7], m[2]);
    pushNonOverlapping(spans, m.index, m.index + m[0].length, intVal + frac);
  }

  // 3. Pure Chinese + Yuan unit + optional tail (e.g. "两百元", "两块半", "三十五块八毛五", "一块零五", "半块钱")
  for (const m of sanitized.matchAll(/半\s*(?:块钱|块|元|圆|蚊|箍)/g)) {
    if (m.index === undefined) continue;
    pushNonOverlapping(spans, m.index, m.index + m[0].length, 0.5);
  }
  const cnYuanRe =
    /([零〇一二两三四五六七八九十百千万]+)\s*(?:块钱|块|元|圆|蚊鸡|蚊纸|蚊|箍)(?:\s*(?:(半)|[零〇]\s*([0-9零〇一二两三四五六七八九])\s*(?:分钱|分|仙)?(?![毛角毫])|([0-9零〇一二两三四五六七八九])\s*(?:毛钱|毛|角钱|角子|角|毫子|毫)(?:\s*(?:(半)|([0-9零〇一二两三四五六七八九])\s*(?:分钱|分|仙)?))?|([0-9零〇一二两三四五六七八九])(?![\d十百千万块钱元圆蚊箍毛角毫分仙])))?/g;
  for (const m of sanitized.matchAll(cnYuanRe)) {
    if (m.index === undefined) continue;
    const intVal = chineseNumberToInt(m[1]);
    const frac = parseTailFraction(m[3], m[4], m[5], m[6], m[7], m[2]);
    pushNonOverlapping(spans, m.index, m.index + m[0].length, intVal + frac);
  }

  // 4. Sub-Yuan Jiao/Mao/Hao + optional Fen/Xian/Half (e.g. "8毛6", "8角6分", "8毫6仙", "八毛六", "3毛半", "半毛", "12毛")
  for (const m of sanitized.matchAll(/半\s*(?:毛钱|毛|角钱|角子|角|毫子|毫)/g)) {
    if (m.index === undefined) continue;
    pushNonOverlapping(spans, m.index, m.index + m[0].length, 0.05);
  }
  const subYuanJiaoRe =
    /([0-9零〇一二两三四五六七八九])\s*(?:毛钱|角钱|角子|毫子|毛(?![豆巾衣笔刷线球坯])|角(?![度落])|毫(?![克升米秒]))(?:\s*(?:(半)|([0-9零〇一二两三四五六七八九])\s*(?:分钱|分|仙)?))?/g;
  for (const m of sanitized.matchAll(subYuanJiaoRe)) {
    if (m.index === undefined) continue;
    const start = m.index;
    const end = start + m[0].length;
    if (hasOverlap(spans, start, end)) continue;
    const jiao = singleCnDigit(m[1]);
    const fen = m[2] ? 5 : m[3] !== undefined ? singleCnDigit(m[3]) : 0;
    pushNonOverlapping(spans, start, end, jiao / 10 + fen / 100);
  }
  // Two-digit colloquial Jiao like "12毛", "十五毛" (= 1.2 / 1.5 元)
  for (const m of sanitized.matchAll(
    /(1\d|20|十[一二两三四五六七八九]?)\s*(?:毛钱|毛|角钱|角子|角|毫子|毫)/g
  )) {
    if (m.index === undefined) continue;
    const jiaoVal = /^\d+$/.test(m[1]) ? Number(m[1]) : chineseNumberToInt(m[1]);
    pushNonOverlapping(spans, m.index, m.index + m[0].length, jiaoVal / 10);
  }

  // 5. Sub-Jiao Fen/Xian only (e.g. "5分钱", "25分钱", "十五分钱", "8仙", "5分", "八分", "零5分")
  for (const m of sanitized.matchAll(/[零〇]\s*([1-9一二两三四五六七八九])\s*(?:分钱|分|仙)/g)) {
    if (m.index === undefined) continue;
    pushNonOverlapping(spans, m.index, m.index + m[0].length, singleCnDigit(m[1]) / 100);
  }
  for (const m of sanitized.matchAll(
    /(\d{1,2}|[一二两三四五六七八九十]+)\s*(?:分钱|仙)/g
  )) {
    if (m.index === undefined) continue;
    const val = /^\d+$/.test(m[1]) ? Number(m[1]) : chineseNumberToInt(m[1]);
    if (val >= 1 && val <= 99) {
      pushNonOverlapping(spans, m.index, m.index + m[0].length, val / 100);
    }
  }
  for (const m of sanitized.matchAll(
    /(?<![0-9一二两三四五六七八九十百千万])([1-9一二两三四五六七八九])\s*分(?![钟之别手开期段层])/g
  )) {
    if (m.index === undefined) continue;
    pushNonOverlapping(spans, m.index, m.index + m[0].length, singleCnDigit(m[1]) / 100);
  }

  // 6. Bare Chinese magnitude without currency word (e.g. "两百五", "一千二", "两千")
  for (const m of sanitized.matchAll(
    /[零〇一二两三四五六七八九]*[十百千万][零〇一二两三四五六七八九十百千万]*/g
  )) {
    if (m.index === undefined) continue;
    const start = m.index;
    const end = start + m[0].length;
    if (hasOverlap(spans, start, end)) continue;
    const val = chineseNumberToFloat(m[0]);
    pushNonOverlapping(spans, start, end, val);
  }

  // 7. Bare Arabic fallback (e.g. "买羊肉8斤，452.34")
  for (const m of sanitized.matchAll(/(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?/g)) {
    if (m.index === undefined) continue;
    const start = m.index;
    const end = start + m[0].length;
    if (hasOverlap(spans, start, end)) continue;
    const val = Number(m[0].replace(/,/g, ''));
    pushNonOverlapping(spans, start, end, val);
  }

  return spans.sort((a, b) => a.start - b.start);
}

export function extractVoiceAmount(text: string): number {
  const sanitized = maskSameLength(text);
  const spans = findMoneySpans(sanitized);
  if (spans.length === 0) return 0;
  return spans[spans.length - 1].amount;
}

/**
 * Splits a punctuation-free breath containing multiple items (e.g. "早饭12块午饭35块晚饭48块"
 * or "买青菜2斤8毛6买豆腐2块半") right after each completed money span.
 */
function splitMultipleMoneyClauses(chunk: string): string[] {
  const masked = maskSameLength(chunk);
  const spans = findMoneySpans(masked);
  if (spans.length <= 1) return [chunk];

  const pieces: string[] = [];
  let cursor = 0;
  for (let i = 0; i < spans.length - 1; i++) {
    const end = spans[i].end;
    const seg = chunk.slice(cursor, end).trim();
    if (seg) pieces.push(seg);
    cursor = end;
  }
  const tail = chunk.slice(cursor).trim();
  if (tail) pieces.push(tail);
  return pieces.length > 0 ? pieces : [chunk];
}

function isSummaryQuestionOrFiller(text: string): boolean {
  const s = text.trim();
  if (!s) return true;
  return /^(?:一共|总共|合计|总计|共)?(?:多少|几)?(?:钱|元|块)?$/.test(s);
}

function shiftDays(baseIso: string, delta: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function extractExplicitVoiceDate(text: string, refToday: string): string | null {
  if (/前天/.test(text)) return shiftDays(refToday, -2);
  if (/昨天/.test(text)) return shiftDays(refToday, -1);
  if (/今天/.test(text)) return refToday;
  const md = text.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/);
  if (md) {
    const baseYear = Number(refToday.slice(0, 4));
    const m = Number(md[1]);
    const d = Number(md[2]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const candidate = `${baseYear}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (candidate > shiftDays(refToday, 7)) {
        return `${baseYear - 1}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
      return candidate;
    }
  }
  return null;
}

function detectVoiceCategory(type: EntryType, text: string): string {
  if (type === 'income') {
    if (/工资|发薪|薪资|奖金|绩效/.test(text)) return '工资薪金';
    if (/咨询|讲课|授课|课酬|讲座|专家费|评审费|稿费|培训费/.test(text)) return '咨询讲课收入';
    if (/房租|租金/.test(text)) return '租金收入';
    if (/红包|礼金|随礼/.test(text)) return '人情礼金';
    if (/报销|退款|退税|补贴|返现/.test(text)) return '补贴报销';
    if (/理财|利息|分红|基金|收益/.test(text)) return '投资理财';
    if (/副业|兼职|经营|货款/.test(text)) return '经营副业';
    return '其他收入';
  }
  if (
    /买菜|买肉|鲜肉|五花肉|瘦肉|肋排|羊排|牛排|猪蹄|猪肚|里脊|鸡翅|鸡腿|鸡胸|肉馅|腊肉|香肠|熟食|卤味|菜场|菜市|排骨|猪肉|羊肉|牛肉|鸡肉|鸭肉|鹅肉|肉类|海鲜|鱼|虾|螃蟹|鸡蛋|鸭蛋|豆腐|毛豆|豆角|四季豆|豇豆|扁豆|豌豆|青豆|花生|蔬菜|青菜|白菜|萝卜|黄瓜|茄子|辣椒|冬瓜|南瓜|丝瓜|莲藕|山药|芹菜|菠菜|生菜|油菜|韭菜|豆芽|蘑菇|香菇|木耳|洋葱|玉米|红薯|土豆|西红柿|大米|白面|面粉|挂面|馒头|食用油|粮油|调料|酱油|醋|买盐|白糖|牛奶|酸奶|葱姜蒜|葱|蒜|姜|香菜|超市|水果|苹果|香蕉|橙子|橘子|葡萄|西瓜|草莓|梨|桃|芒果|柚子|菠萝|樱桃|猕猴桃|蓝莓|哈密瓜|盒马|永辉|生鲜/.test(
      text
    )
  ) {
    return '买菜做饭';
  }
  if (/外卖|吃饭|午餐|晚餐|早餐|早饭|午饭|晚饭|餐厅|饭店|奶茶|咖啡|火锅|面馆|请客|夜宵|烧烤|饺子|包子|早点|点心/.test(text)) {
    return '餐饮外卖';
  }
  if (/打车|滴滴|地铁|公交|高铁|火车|加油|停车|高速|出租|车费|油费/.test(text)) return '坐车交通';
  if (/房贷|房租|月供/.test(text)) return '住房房贷';
  if (/水费|电费|燃气|话费|宽带|物业|供暖/.test(text)) return '水电网气';
  if (/学费|培训|书本|学校|辅导|教育|补习/.test(text)) return '孩子教育';
  if (/奶粉|纸尿裤|玩具|母婴|育儿/.test(text)) return '母婴育儿';
  if (/医院|药店|看病|买药|开药|体检|牙科|牙医|挂号|打针|住院/.test(text)) return '医疗健康';
  if (/装修|家具|家电|五金/.test(text)) return '装修家居';
  if (/旅游|酒店|机票|门票|携程/.test(text)) return '旅游出行';
  if (/红包|随礼|份子|礼物|聚餐/.test(text)) return '人情往来';
  if (/衣服|鞋子|化妆品|理发|美妆/.test(text)) return '服饰美妆';
  if (/买房|首付|契税/.test(text)) return '买房大额';
  if (/日用|纸巾|抽纸|洗衣液|洗发水|牙膏|淘宝|京东|拼多多|百货/.test(text)) return '日用百货';
  return '其他支出';
}

function buildParsedItem(
  clause: string,
  members: string[],
  dateToUse: string,
  rules: ReturnType<typeof loadCounterpartyRules>
): VoiceParsedResult | null {
  const clean = clause
    .trim()
    .replace(/^[，,。！？!?;；、\s]+|[，,。！？!?;；、\s]+$/g, '')
    .replace(/^(?:然后|接着|另外|还有|以及|并且|再就是|和)\s*/, '');
  if (!clean) return null;

  const amount = extractVoiceAmount(clean);
  if (amount <= 0) return null;

  const isIncome =
    /(?:收到|收入|进账|入账|到账|赚了|发工资|发了工资|报销了|退回|退款|转入|讲课费|咨询费|稿费|收红包|收了)/.test(
      clean
    ) && !/(?:发红包|花了|支出|买了|付了|交了|给了)/.test(clean);
  const type: EntryType = isIncome ? 'income' : 'expense';

  let member = members[0] || '公账';
  for (const m of members) {
    if (m && clean.includes(m)) {
      member = m;
      break;
    }
  }

  let category = detectVoiceCategory(type, clean);
  let scope: LedgerScope = /自己|个人|私用/.test(clean) ? 'private' : 'public';
  let memoryMatched: string | undefined;

  const rule = matchCounterpartyRule(clean, type, rules);
  if (rule) {
    category = rule.category;
    if (rule.member) member = rule.member;
    if (rule.scope) scope = rule.scope;
    memoryMatched = rule.keyword;
  }

  return {
    type,
    amount,
    category,
    title: category,
    date: dateToUse,
    member,
    scope,
    note: clean.slice(0, 260),
    ...(memoryMatched ? { memoryMatched } : {}),
  };
}

/**
 * Parses a full spoken utterance (supporting 1 or many items, irregular "。" breaks
 * mid-sentence from voice dictation, Yuan/Jiao/Fen + Chinese dialects, and totals across all items).
 */
export function parseVoiceUtterance(
  utterance: string,
  members: string[],
  refToday: string = todayIso()
): VoiceUtteranceResult {
  const empty: VoiceUtteranceResult = {
    items: [],
    totalExpense: 0,
    totalIncome: 0,
    netTotal: 0,
    sameType: null,
    sameTypeTotal: 0,
    dominantCategory: '其他支出',
  };
  const trimmed = (utterance || '').trim();
  if (!trimmed) return empty;

  const roughChunks = trimmed
    .split(/[，,。！？!?;；\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const fineChunks = roughChunks.flatMap(splitMultipleMoneyClauses);

  // Repair voice dictation breaks where a clause without money (e.g. "买羊肉8斤。")
  // got separated by "。" from its amount ("452块3毛4")
  const mergedClauses: string[] = [];
  let pendingPrefix: string[] = [];
  let runningAmountSum = 0;

  for (const chunk of fineChunks) {
    if (isSummaryQuestionOrFiller(chunk)) continue;
    const amt = extractVoiceAmount(chunk);
    if (amt <= 0) {
      pendingPrefix.push(chunk);
      continue;
    }
    // Skip trailing explicit spoken total like "一共80元" when it equals already-parsed items
    if (
      mergedClauses.length >= 2 &&
      pendingPrefix.length === 0 &&
      /^(?:一共|总共|合计|总计|共花了?|总共花了?)/.test(chunk) &&
      Math.abs(amt - runningAmountSum) < 0.05
    ) {
      continue;
    }
    const combined =
      pendingPrefix.length > 0 ? `${pendingPrefix.join('，')}，${chunk}` : chunk;
    pendingPrefix = [];
    mergedClauses.push(combined);
    runningAmountSum += amt;
  }

  // Trailing descriptive clause without money (e.g. "买菜35元。在永辉超市")
  if (pendingPrefix.length > 0 && mergedClauses.length > 0) {
    const tailText = pendingPrefix.filter((s) => !isSummaryQuestionOrFiller(s)).join('，');
    if (tailText) {
      mergedClauses[mergedClauses.length - 1] = `${mergedClauses[mergedClauses.length - 1]}，${tailText}`;
    }
  }

  const rules = loadCounterpartyRules();
  const items: VoiceParsedResult[] = [];
  let inheritedDate = refToday;

  for (const clause of mergedClauses) {
    const explicitDate = extractExplicitVoiceDate(clause, refToday);
    if (explicitDate) inheritedDate = explicitDate;
    const item = buildParsedItem(clause, members, explicitDate || inheritedDate, rules);
    if (item) items.push(item);
  }

  let totalExpense = 0;
  let totalIncome = 0;
  const catSums = new Map<string, number>();

  for (const it of items) {
    if (it.type === 'income') totalIncome += it.amount;
    else totalExpense += it.amount;
    catSums.set(it.category, (catSums.get(it.category) || 0) + it.amount);
  }

  totalExpense = Math.round(totalExpense * 100) / 100;
  totalIncome = Math.round(totalIncome * 100) / 100;
  const netTotal = Math.round((totalIncome - totalExpense) * 100) / 100;

  let sameType: EntryType | null = null;
  if (items.length > 0) {
    const firstType = items[0].type;
    if (items.every((i) => i.type === firstType)) {
      sameType = firstType;
    }
  }
  const sameTypeTotal =
    sameType === 'income' ? totalIncome : sameType === 'expense' ? totalExpense : 0;

  let dominantCategory = items[0]?.category || '其他支出';
  let maxCatAmt = -1;
  for (const [cat, val] of catSums.entries()) {
    if (val > maxCatAmt) {
      maxCatAmt = val;
      dominantCategory = cat;
    }
  }

  return {
    items,
    totalExpense,
    totalIncome,
    netTotal,
    sameType,
    sameTypeTotal,
    dominantCategory,
  };
}

export function parseVoiceSentence(
  sentence: string,
  members: string[],
  refToday: string = todayIso()
): VoiceParsedResult | null {
  const res = parseVoiceUtterance(sentence, members, refToday);
  return res.items[0] || null;
}
