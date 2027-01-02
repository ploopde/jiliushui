import { EntrySource, LedgerScope, SummaryPeriodType } from '../types';
import { todayIso } from './format';

export interface LocalParsedDraft {
  type: 'income' | 'expense';
  amount: number;
  category: string;
  title: string;
  date: string;
  source: Exclude<EntrySource, 'recurring'>;
  note: string;
  rawText: string;
  confidence: number;
  member: string;
  scope: LedgerScope;
  ledger: string;
  _dedupKey?: string;
}

const BANK_NAME_RE =
  /(工商银行|建设银行|农业银行|中国银行|招商银行|交通银行|邮储银行|邮政储蓄|兴业银行|浦发银行|民生银行|光大银行|中信银行|平安银行|华夏银行|广发银行|北京银行|上海银行|宁波银行|江苏银行|南京银行|微众银行|网商银行|农商行|工行|建行|农行|中行|招行|交行|邮储)/;

// IMPORTANT: Use (?:,\d{3})+ (NOT *) so eager alternation never truncates "1600" into "160"!
const AMOUNT_NUM = '(\\d{1,3}(?:,\\d{3})+(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?)';

function normalizeNumericText(input: string): string {
  return input
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/，/g, ',')
    .replace(/．/g, '.')
    .replace(/：/g, ':')
    .replace(/(\d)\s*\.\s*(\d{1,2})(?!\d)/g, '$1.$2')
    .replace(/(\d),(\d{3})\b/g, '$1,$2');
}

function detectSource(line: string, forcedSource?: Exclude<EntrySource, 'recurring'>): Exclude<EntrySource, 'recurring'> {
  if (forcedSource) return forcedSource;
  if (/微信支付|微信|零钱通|零钱|财付通/i.test(line)) return 'wechat';
  if (/支付宝|花呗|余额宝|借呗|蚂蚁/i.test(line)) return 'alipay';
  if (
    BANK_NAME_RE.test(line) ||
    /储蓄卡|信用卡|借记卡|动账提醒|动账通知|对方账户|对方户名|交易账号|交易渠道|尾号|账户|网银/.test(line)
  ) {
    return 'bank';
  }
  return 'sms';
}

function detectBankTag(line: string): string {
  const m = line.match(BANK_NAME_RE);
  return m?.[1] || '';
}

const COUNTERPARTY_LABEL_SRC =
  '(?:对方账户|对方户名|对方名称|对方单位|对手户名|对手账户|收款单位|付款单位|收款账户|付款账户|收款方|付款方|收款人|付款人|转入方|转出方|汇款人|汇出方|交易对方|交易对象|对方|商户名称|商户|来账|往账)';
const NEXT_FIELD_STOP_SRC =
  '(?:交易渠道|交易时间|交易类型|交易金额|动账类型|交易账号|交易卡号|账户余额|可用余额|活期余额|当前余额|余额|交易地点|交易摘要|摘要|附言|备注|用途|当前状态|流水号|订单号|商户单号|查看详情|账户管理|我要转账|活钱宝|如需|详询|如有疑问)';

function stripAccountNumberTokens(raw: string): string {
  return raw
    // Remove "(尾号1234)" / "（尾号1234）" / "尾号1234"
    .replace(/[（(]\s*(?:尾号|卡号|账号)?\s*[\d*＊•·\s-]{2,}\s*[)）]/g, '')
    .replace(/尾号\s*[:：]?\s*[\d*＊•·]+/g, '')
    // Remove masked account fragments like "0200****9648", "****9648", "6222******1234"
    .replace(/\d*\s*[*＊•·]{2,}\s*[\d*＊•·]*/g, '')
    // Remove standalone or trailing bank account numbers (4+ digits, or groups like 6222 0200 ...)
    .replace(/(?:\s+\d{3,})+$/g, '')
    .replace(/\b\d{4,}\b/g, '')
    .replace(/\d{4,}$/g, '')
    // Clean stray punctuation, line breaks and spaces
    .replace(/[\r\n\t]+/g, '')
    .replace(/^[-—:：/|,，。；;、()（）\s]+|[-—:：/|,，。；;、()（）\s]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function extractCounterpartyUnit(rawText: string): string {
  if (!rawText) return '';
  const normalized = normalizeNumericText(stripColorTags(rawText));

  // Match labeled counterparty field (supports wrapped continuation lines like "中国人民武装警察部队研究院0200\n****9648")
  const re = new RegExp(
    `${COUNTERPARTY_LABEL_SRC}\\s*[:：]?\\s*([^；;。|]{1,120}?)(?=\\s*${NEXT_FIELD_STOP_SRC}\\s*[:：]?|$)`,
    'i'
  );
  const m = normalized.match(re);
  if (m?.[1]) {
    // Take text up to any unrelated non-continuation newline (keep lines that only look like wrapped account tails)
    const parts = m[1].split(/\r?\n+/).map((p) => p.trim()).filter(Boolean);
    const merged: string[] = [];
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (i > 0) {
        if (new RegExp(`^${NEXT_FIELD_STOP_SRC}`, 'i').test(p)) break;
        // Stop on lines that clearly start another "Label: value" field
        if (/^[\u4e00-\u9fff]{2,8}\s*[:：]/.test(p)) break;
        // Keep wrapped account number tails so stripAccountNumberTokens discards them cleanly,
        // or short continuation of a unit name (not starting with boilerplate)
        if (/^[\d*＊•·\s-]+$/.test(p)) continue;
        if (p.length > 24) break;
      }
      merged.push(p);
    }
    const candidate = stripAccountNumberTokens(merged.join(''));
    if (
      candidate.length >= 2 &&
      !/^(?:柜台|手机银行|网银|小额普通|转入|转出|存入|支出|人民币|微信支付|支付宝|未知)$/.test(candidate)
    ) {
      return candidate.slice(0, 40);
    }
  }

  // Fallback for bank push / SMS phrasing like "向XXX转账" / "收到XXX转入" / "在XXX消费" / "跨行转入自XXX"
  const pushPatterns = [
    /(?:收到|由|来自|自)\s*([\u4e00-\u9fffA-Za-z0-9·（）()]{2,28}?)\s*(?:转入|汇入|转来|付款|发来|入账|代发)/,
    /(?:向|给)\s*([\u4e00-\u9fffA-Za-z0-9·（）()]{2,28}?)\s*(?:转账|汇款|转出|付款|支付)/,
    /(?:在|于)\s*([\u4e00-\u9fffA-Za-z0-9·（）()]{2,24}?)\s*(?:消费|付款|支出|支付|刷卡)/,
  ];
  for (const pp of pushPatterns) {
    const pm = normalized.match(pp);
    if (pm?.[1]) {
      const candidate = stripAccountNumberTokens(pm[1]);
      if (
        candidate.length >= 2 &&
        !/^(?:您的|您|本人|我行|本行|银行|借记卡|储蓄卡|信用卡|账户|对方|尾号|网上|手机|银联|跨行|微信|支付宝)/.test(candidate) &&
        !BANK_NAME_RE.test(candidate)
      ) {
        return candidate.slice(0, 40);
      }
    }
  }

  return '';
}

function splitBankAlertBlocks(rawInput: string): string[] {
  const parts = rawInput
    .split(/(?=借记卡动账提醒|信用卡动账提醒|储蓄卡动账提醒|账户变动提醒|银行动账提醒)/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  return parts.length > 0 ? parts : [rawInput.trim()];
}

function looksLikeBankAppDetailBlock(rawInput: string): boolean {
  if (!/[\r\n]/.test(rawInput)) return false;
  const hasDetailField =
    /(?:对方账户|对方户名|对方名称|对方单位|对手户名|动账类型|交易账号\/?卡号|借记卡动账提醒|信用卡动账提醒|动账提醒|动账通知)/.test(
      rawInput
    );
  if (!hasDetailField) return false;
  const balanceLines = rawInput
    .split(/\r?\n+/)
    .filter((l) => BALANCE_DETECT_RE.test(normalizeNumericText(stripColorTags(l)))).length;
  return balanceLines <= 1;
}

function detectType(line: string): 'income' | 'expense' {
  // Prioritize explicit bank app "动账类型" field when present
  const actionMatch = line.match(/动账类型\s*[:：]\s*([^\s\r\n]{1,10})/);
  if (actionMatch?.[1]) {
    const act = actionMatch[1];
    if (/转入|存入|汇入|收入|入账|收款|退款|退回|代发|来账|贷记/.test(act)) return 'income';
    if (/转出|支出|消费|扣款|扣费|付款|汇出|取现|还款/.test(act)) return 'expense';
  }
  // Handle signed bank statement amounts like "-328.00" or "+15800.00" (ignore dates like 2026-12-31)
  if (/(?:^|[\s,;:：])\+\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?(?![-\d])/.test(line) && !/消费|扣款|支出/.test(line)) {
    return 'income';
  }
  if (/(?:^|[\s,;:：])-\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?(?![-\d])/.test(line)) {
    return 'expense';
  }
  // Explicitly distinguish sending vs receiving WeChat/Alipay red packets
  const isSendingRedPacket = /(?:发红包|发出红包|发送红包|给.{0,8}发.{0,4}红包|红包付款|支付.{0,4}红包)/.test(line);
  if (isSendingRedPacket) return 'expense';

  const hasExpenseVerb = /(?:自动扣款|消费|支出|扣款|扣费|付款|转出|还款|取现|汇出|已支付)/.test(line);
  const hasIncomeVerb =
    /(?:入账|工资|薪资|收入|收款|转入|到账|退税|报销|返现|分红|利息|收钱码|收款助手|退款|退回|退还|代发|存入|已存入零钱|存入零钱|零钱入账|汇入|汇款来账|来账|转来|贷记|收到|已收款|已领取|领了|收益|讲课|课酬|授课|咨询费|讲座|专家费|评审费|稿费|顾问费)/.test(
      line
    );
  if (hasIncomeVerb && !hasExpenseVerb) {
    return 'income';
  }
  return 'expense';
}

function detectCategory(type: 'income' | 'expense', line: string): string {
  if (type === 'income') {
    if (/工资|薪资|月薪|发薪|代发|绩效|奖金|年终奖/.test(line)) return '工资薪金';
    if (/咨询|讲课|授课|课酬|讲座|专家费|评审费|顾问费|培训费|稿费/.test(line)) return '咨询讲课收入';
    if (/房租|租金/.test(line)) return '租金收入';
    if (/礼金|红包|随礼|已存入零钱|微信红包/.test(line)) return '人情礼金';
    if (/报销|补贴|退税|退款|退回|退还|返现/.test(line)) return '补贴报销';
    if (/理财|分红|利息|基金|余额宝|零钱通|收益/.test(line)) return '投资理财';
    if (/副业|兼职|经营|货款|收钱码|收款助手/.test(line)) return '经营副业';
    return '其他收入';
  }
  if (/超市|买菜|生鲜|菜场|菜市|水果|盒马|永辉|山姆|大润发|物美|多多买菜|美团优选|叮咚|朴朴|蔬菜|猪肉|排骨/.test(line))
    return '买菜做饭';
  if (/外卖|美团|饿了么|餐厅|饭店|餐馆|奶茶|咖啡|肯德基|麦当劳|星巴克|瑞幸|早餐|午餐|晚餐|面馆|火锅|小吃/.test(line))
    return '餐饮外卖';
  if (/滴滴|地铁|公交|打车|快车|高德|高铁|火车|12306|加油|充电|高速|停车|通行费|ETC|骑行|出租车|中石化|中石油/i.test(line))
    return '坐车交通';
  if (/房贷|房租|月供|按揭|住房公积金/.test(line)) return '住房房贷';
  if (/水费|电费|燃气|宽带|话费|物业|供暖|电网|联通|电信|移动/.test(line)) return '水电网气';
  if (/学费|培训|书本|辅导|教育|补习|兴趣班|幼儿园|学校|学杂费|书店/.test(line)) return '孩子教育';
  if (/奶粉|纸尿裤|母婴|玩具|育儿|童装|孩子王/.test(line)) return '母婴育儿';
  if (/医院|药店|门诊|挂号|体检|医疗|医保|牙科|诊所|大药房/.test(line)) return '医疗健康';
  if (/装修|家具|家电|建材|宜家|五金|灯具|红星美凯龙/.test(line)) return '装修家居';
  if (/旅游|酒店|机票|景区|门票|民宿|携程|去哪儿|飞猪|航旅/.test(line)) return '旅游出行';
  if (/红包|随礼|份子|礼物|聚餐|礼金|转账给/.test(line)) return '人情往来';
  if (/衣服|鞋|美妆|护肤|服装|化妆品|理发|美容|优衣库/.test(line)) return '服饰美妆';
  if (/购房|首付|契税|买房|定金|房产/.test(line)) return '买房大额';
  if (/日用|洗衣液|纸巾|百货|屈臣氏|名创|淘宝|京东|拼多多/.test(line)) return '日用百货';
  return '其他支出';
}

function extractAmount(rawLine: string): number {
  const line = normalizeNumericText(rawLine);
  // Strip dates (YYYY-MM-DD / MM-DD) before scanning so date digits never masquerade as amounts
  const withoutDates = line.replace(/\b\d{4}[-/年.]\d{1,2}[-/月.]\d{1,2}日?\b/g, ' ');
  const patterns = [
    new RegExp(
      `(?:人民币|交易金额|金额|消费|扣款|支出|入账|到账|转入|转出|转账|支付|实付|付款|收款|代扣|收入|存入|已存入零钱|存入零钱|零钱入账|零钱|汇入|汇款|来账|转来|收到|红包|领取|收益|贷记|退回|退还|CNY|RMB|¥|￥)\\s*[:：]?\\s*[+-]?\\s*${AMOUNT_NUM}`,
      'i'
    ),
    new RegExp(`${AMOUNT_NUM}\\s*元`),
    new RegExp(`(?:^|[\\s,;:])[+-]\\s*${AMOUNT_NUM}(?![-\\d])`),
  ];
  for (const p of patterns) {
    const m = withoutDates.match(p);
    if (m?.[1]) {
      const n = Number(m[1].replace(/,/g, ''));
      if (Number.isFinite(n) && n > 0 && n <= 100000000) {
        return Math.round(n * 100) / 100;
      }
    }
  }
  return 0;
}

function normalizeDateText(input: string): string {
  return normalizeNumericText(stripColorTags(input))
    .replace(/[–—－−〜～]/g, '-')
    .replace(/(\d{4})\s*-\s*(\d{1,2})\s*-\s*(\d{1,2})/g, '$1-$2-$3')
    .replace(/(\d{4})\s*\/\s*(\d{1,2})\s*\/\s*(\d{1,2})/g, '$1/$2/$3')
    .replace(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日?/g, '$1年$2月$3日')
    .replace(/(\d{4})\s*\.\s*(\d{1,2})\s*\.\s*(\d{1,2})/g, '$1.$2.$3');
}

function formatValidDate(y: string | number, m: string | number, d: string | number): string | null {
  const yn = Number(y);
  const mn = Number(m);
  const dn = Number(d);
  if (!Number.isInteger(yn) || !Number.isInteger(mn) || !Number.isInteger(dn)) return null;
  if (yn < 2015 || yn > 2035 || mn < 1 || mn > 12 || dn < 1 || dn > 31) return null;
  const probe = new Date(yn, mn - 1, dn);
  if (probe.getFullYear() !== yn || probe.getMonth() !== mn - 1 || probe.getDate() !== dn) {
    return null;
  }
  return `${yn}-${String(mn).padStart(2, '0')}-${String(dn).padStart(2, '0')}`;
}

function diffDaysLocal(isoA: string, isoB: string): number {
  const [ya, ma, da] = isoA.split('-').map(Number);
  const [yb, mb, db] = isoB.split('-').map(Number);
  const msA = Date.UTC(ya, ma - 1, da);
  const msB = Date.UTC(yb, mb - 1, db);
  return Math.round((msA - msB) / 86400000);
}

function resolveMonthDayYear(monthNum: number, dayNum: number, fallback: string): string | null {
  const baseYear = Number(fallback.slice(0, 4));
  if (!Number.isFinite(baseYear)) return null;
  let candidate = formatValidDate(baseYear, monthNum, dayNum);
  // Handle cross-year month-day strings (e.g. "12月31日" scanned on "2027-01-01" -> "2026-12-31")
  if (!candidate && monthNum === 2 && dayNum === 29) {
    const prevLeap = formatValidDate(baseYear - 1, monthNum, dayNum);
    if (prevLeap && diffDaysLocal(prevLeap, fallback) <= 7) return prevLeap;
  }
  if (!candidate) return null;
  if (diffDaysLocal(candidate, fallback) > 7) {
    const prevYearCandidate = formatValidDate(baseYear - 1, monthNum, dayNum);
    if (prevYearCandidate) return prevYearCandidate;
  }
  return candidate;
}

function extractDate(rawLine: string, fallback: string): string {
  const text = normalizeDateText(rawLine);

  // Priority 1: Explicitly labeled payment / trip dates (e.g. 开始时间 2026-12-27 09:07, 支付时间 ...)
  const labeledMatch = text.match(
    /(?:支付时间|交易时间|付款时间|扣款时间|结束时间|开始时间|下单时间|订单时间|乘车时间|出发时间|账单时间)\s*[:：|]?\s*(\d{4})[-/年.](\d{1,2})[-/月.](\d{1,2})日?/
  );
  if (labeledMatch) {
    const valid = formatValidDate(labeledMatch[1], labeledMatch[2], labeledMatch[3]);
    if (valid) return valid;
  }

  // Priority 2: Standard YYYY-MM-DD / YYYY/MM/DD / YYYY年MM月DD日 / YYYY.MM.DD
  const fullMatches = text.matchAll(/(\d{4})[-/年.](\d{1,2})[-/月.](\d{1,2})日?/g);
  for (const fm of fullMatches) {
    const valid = formatValidDate(fm[1], fm[2], fm[3]);
    if (valid) return valid;
  }

  // Priority 3: Compact YYYYMMDD embedded inside 服务单号 / 商户单号 / 交易单号 / 订单号
  const orderDateMatch = text.match(
    /(?:服务单号|商户单号|交易单号|订单号|流水号)[^\dA-Za-z]{0,8}[0-9A-Za-z]{0,12}?(20[123]\d)(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])/
  );
  if (orderDateMatch) {
    const valid = formatValidDate(orderDateMatch[1], orderDateMatch[2], orderDateMatch[3]);
    if (valid) return valid;
  }

  // Priority 4: MM月DD日 (with automatic cross-year rollover so Dec seen in Jan maps to previous year)
  const md = text.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
  if (md) {
    const valid = resolveMonthDayYear(Number(md[1]), Number(md[2]), fallback);
    if (valid) return valid;
  }
  return fallback;
}

function extractReceiptTime(rawText: string): string {
  const text = normalizeDateText(rawText);
  // Prefer labeled transaction / trip timestamps (never pick the phone status-bar clock)
  const labeled = text.match(
    /(?:支付时间|交易时间|付款时间|扣款时间|开始时间|结束时间|下单时间|订单时间|乘车时间|出发时间)[^\n]{0,24}?([01]?\d|2[0-3]):([0-5]\d)/
  );
  if (labeled) return `${labeled[1].padStart(2, '0')}:${labeled[2]}`;
  // Fallback: HH:MM right after a full YYYY-MM-DD date
  const afterDate = text.match(/\d{4}[-/年.]\d{1,2}[-/月.]\d{1,2}日?\s+([01]?\d|2[0-3]):([0-5]\d)/);
  if (afterDate) return `${afterDate[1].padStart(2, '0')}:${afterDate[2]}`;
  return '';
}

function extractOrderNumber(lines: string[], rawText: string): { full: string; tail: string } | null {
  for (let i = 0; i < lines.length; i++) {
    const clean = stripColorTags(lines[i]).trim();
    const m = clean.match(
      /(?:服务单号|商户单号|交易单号|订单号|订单编号|流水号)\s*[:：|]?\s*([0-9A-Za-z]{8,42})/
    );
    if (m?.[1]) {
      return { full: m[1], tail: m[1].slice(-4) };
    }
    if (/(?:服务单号|商户单号|交易单号|订单号|订单编号|流水号)\s*[:：|]?$/.test(clean) && lines[i + 1]) {
      const nextToken = stripColorTags(lines[i + 1]).trim().match(/^([0-9A-Za-z]{8,42})/);
      if (nextToken?.[1]) {
        return { full: nextToken[1], tail: nextToken[1].slice(-4) };
      }
    }
  }
  const fallbackMatch = stripColorTags(rawText).match(
    /(?:服务单号|商户单号|交易单号|订单号)\s*[:：|]?\s*([0-9A-Za-z]{8,42})/
  );
  if (fallbackMatch?.[1]) {
    return { full: fallbackMatch[1], tail: fallbackMatch[1].slice(-4) };
  }
  return null;
}

function extractTitle(line: string, category: string, bankTag: string): string {
  if (/微信红包|收到.{0,8}红包|已存入零钱|存入零钱/.test(line)) {
    return /红包/.test(line) ? '微信红包' : '微信零钱';
  }
  const summaryMatch = line.match(/(?:摘要|对方户名|商户|商品|交易对方|备注)[：:]\s*([^\s，。；;、|]{2,22})/);
  if (summaryMatch?.[1]) return summaryMatch[1].slice(0, 24);

  const merchantMatch = line.match(
    /(?:你在|在|向|花呗(?:自动)?扣款[：:]\s*|快捷支付[：:]?\s*|支付给|扫码支付[：:]?\s*|消费[-—\s]+)([^消费扣款付款\d，。；;|]{2,18})/
  );
  if (merchantMatch?.[1]) {
    const clean = merchantMatch[1].replace(/^[-—:：\s]+/, '').trim();
    if (clean.length >= 2 && !/人民币|元|余额|尾号/.test(clean)) return clean.slice(0, 20);
  }

  const colonMatch = line.match(/[：:]\s*([^\d，。；;¥￥元|]{2,16})/);
  if (colonMatch?.[1]) {
    const clean = colonMatch[1].trim();
    if (!/零钱|花呗|储蓄卡|信用卡|人民币|支付宝|微信/.test(clean)) return clean.slice(0, 20);
  }

  return bankTag ? `${bankTag}${category}` : category;
}

function stripColorTags(s: string): string {
  return s.replace(/\[(?:红|绿)\]/g, '').trim();
}

function parseAmountNum(raw: string): number {
  const n = Number(raw.replace(/,/g, ''));
  if (!Number.isFinite(n) || n <= 0 || n > 100000000) return 0;
  return Math.round(n * 100) / 100;
}

const CHANNEL_PREFIX_RE =
  /^(?:小额普通|网上快捷支付|快捷支付|银联代收|银联代付|跨行转入|跨行转出|同行转入|同行转出|网银转账|手机银行|代发代扣|ATM取款|POS消费|无卡消费|协议支付|财付通代扣|支付宝代扣)\s*$/;

const STATEMENT_NOISE_RE =
  /^(?:交易明细|收支明细|账单明细|流水明细|流水打印|筛选|全部|收入|支出|明细|借记卡|储蓄卡|信用卡|长城电子借记卡|电子借记卡|活期一本通|人民币元|人民币|CNY|RMB|返回|更多|查询|导出|\d{1,2}:\d{2}|[IⅠIIⅡⅢV]+\s*类账户|.*类账户.*|\d{4}\s*[*＊•·]{2,}\s*\d{4}|周[一二三四五六日天]|结息)$/i;

function detectBankFromCardOrHeader(text: string): string {
  const direct = detectBankTag(text);
  if (direct) return direct;
  if (/长城电子借记卡|长城卡|中银/.test(text)) return '中国银行';
  if (/牡丹卡|灵通卡|融e/.test(text)) return '工商银行';
  if (/龙卡/.test(text)) return '建设银行';
  if (/金穗/.test(text)) return '农业银行';
  if (/一卡通|葵花/.test(text)) return '招商银行';
  return '';
}

function extractHeaderCardTail(text: string): string {
  const masked = text.match(/\b\d{4}\s*[*＊•·]{2,}\s*(\d{4})\b/);
  if (masked?.[1]) return masked[1];
  const tail = text.match(/尾号\s*(\d{4})/);
  return tail?.[1] || '';
}

function looksLikeBankStatement(lines: string[], fullText: string): boolean {
  const balanceLineCount = lines.filter((l) => BALANCE_DETECT_RE.test(normalizeNumericText(stripColorTags(l)))).length;
  if (balanceLineCount >= 2) return true;
  if (
    /交易明细|收支明细|流水打印|人民币元|小额普通|网上快捷支付/.test(fullText) &&
    (balanceLineCount >= 1 || /\[(?:红|绿)\]/.test(fullText))
  ) {
    return true;
  }
  return false;
}

interface ParsedStatementRow {
  headerParts: string[];
  balance: number | null;
  amount: number;
  explicitSign: '+' | '-' | null;
  colorHint: 'red' | 'green' | null;
  yearMonth: string;
  day: number | null;
  rawLine: string;
}

function parseBankStatementAmountFromSegment(seg: string): {
  amount: number;
  explicitSign: '+' | '-' | null;
  colorHint: 'red' | 'green' | null;
} | null {
  if (isExplicitBalanceToken(seg)) return null;
  const colorHint: 'red' | 'green' | null = /\[红\]/.test(seg)
    ? 'red'
    : /\[绿\]/.test(seg)
      ? 'green'
      : null;
  const clean = normalizeNumericText(stripColorTags(seg));
  // Ignore masked card numbers or bare year/month strings like 2026.12
  if (/\d{4}\s*[*＊•·]{2,}\s*\d{4}/.test(clean)) return null;
  if (/^20\d{2}[./年-]\d{1,2}$/.test(clean.trim())) return null;

  const signedRe = new RegExp(`(?:人民币元?|CNY|RMB|¥|￥)?\\s*([+-])\\s*${AMOUNT_NUM}(?![-\\d])`, 'i');
  const sm = clean.match(signedRe);
  if (sm?.[2]) {
    const val = parseAmountNum(sm[2]);
    if (val > 0) {
      return { amount: val, explicitSign: sm[1] === '-' ? '-' : '+', colorHint };
    }
  }

  const currencyRe = new RegExp(`(?:人民币元?|CNY|RMB|¥|￥)\\s*${AMOUNT_NUM}`, 'i');
  const cm = clean.match(currencyRe);
  if (cm?.[1]) {
    const val = parseAmountNum(cm[1]);
    if (val > 0) return { amount: val, explicitSign: null, colorHint };
  }

  // Bare decimal amount in its own cell (e.g. "1,600.00" or "421.40")
  const bareRe = new RegExp(`^${AMOUNT_NUM}\\s*元?$`);
  const bm = clean.trim().match(bareRe);
  if (bm?.[1] && (bm[1].includes('.') || bm[1].includes(',') || colorHint !== null)) {
    const val = parseAmountNum(bm[1]);
    if (val > 0) return { amount: val, explicitSign: null, colorHint };
  }

  return null;
}

// Matches 余额 and common OCR misreads (余颜/余领/余颂/余颌/余額/余须/余顶/结余)
const BALANCE_LABEL_SRC = '(?:活期|可用|当前|账户)?(?:余\\s*[额颜领颂颌額须顶]|结余|balance)';
const BALANCE_STRIP_RE = new RegExp(
  `${BALANCE_LABEL_SRC}\\s*(?:为|人民币|RMB|CNY)?\\s*[:：]?\\s*[¥￥]?\\s*[\\d,]+(?:\\.\\d{1,2})?\\s*元?`,
  'gi'
);
const BALANCE_DETECT_RE = new RegExp(
  `${BALANCE_LABEL_SRC}\\s*[:：]?\\s*[¥￥]?\\s*${AMOUNT_NUM}`,
  'i'
);
const BALANCE_WORD_RE = new RegExp(BALANCE_LABEL_SRC, 'i');

export function stripBalanceText(s: string): string {
  return s
    .replace(BALANCE_STRIP_RE, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function isExplicitBalanceToken(raw: string): boolean {
  const t = normalizeNumericText(stripColorTags(raw || '')).trim();
  if (!t) return false;
  if (BALANCE_WORD_RE.test(t)) return true;
  // Catch OCR garble like "余颜136,856.28" where 额 became another single CJK char
  if (/^余[\u4e00-\u9fff]\s*[:：]?\s*[¥￥]?\s*\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?$/.test(t)) {
    return true;
  }
  return false;
}

export function isBalanceLikeTitle(rawTitle: string): boolean {
  const t = normalizeNumericText(stripColorTags(rawTitle || '')).trim();
  if (!t) return true;
  if (isExplicitBalanceToken(t)) return true;
  // Pure numeric / currency text has no meaningful counterparty label
  if (/^[¥￥+\-\d,.\s元]+$/.test(t)) return true;
  return false;
}

function truncateByVisualChars(s: string, maxUnits = 10): string {
  let units = 0;
  let out = '';
  for (const ch of s) {
    const cost = /[\u2E80-\u9FFF\uF900-\uFAFF]/.test(ch) ? 1 : 0.5;
    if (units + cost > maxUnits) break;
    out += ch;
    units += cost;
  }
  return out.trim();
}

function simplifyUnitTitle(rawTitle: string): string {
  let t = rawTitle
    .replace(/(?:\.{2,}|…+)$/g, '')
    .replace(/^[-—:：\s]+/, '')
    .trim();

  // Strip/simplify Chinese military & armed police prefixes (tolerating common OCR typos like 武式武装)
  if (/^中国?人民武[式装]*武装警察(?:部队)?/.test(t)) {
    const rest = t.replace(/^中国?人民武[式装]*武装警察(?:部队)?/, '').trim();
    t = rest ? `武警${rest}` : '武警';
  } else if (/^中国?人民武装警察(?:部队)?/.test(t)) {
    const rest = t.replace(/^中国?人民武装警察(?:部队)?/, '').trim();
    t = rest ? `武警${rest}` : '武警';
  } else if (/^中国?人民解放军/.test(t)) {
    const rest = t.replace(/^中国?人民解放军/, '').trim();
    t = rest || '';
  }

  // Keep up to 10 Chinese characters (ASCII counts as half-width)
  return truncateByVisualChars(t, 10);
}

const STATUS_BAR_NOISE_RE =
  /(?:^\d{1,2}:\d{2}\b|\b(?:HD|VoLTE|WiFi|WLAN|[3456]G|6E|LTE)\b|邻H|电量|\d{1,3}%)/i;

export function isOcrNoiseText(raw: string): boolean {
  const s = stripColorTags(raw || '').trim();
  if (!s) return true;
  if (STATUS_BAR_NOISE_RE.test(s) && !/(?:微信|支付宝|银行|红包|付款|超市|酒店|旅游|工资|武警|解放军|转账)/.test(s)) {
    return true;
  }
  if (STATEMENT_NOISE_RE.test(s)) return true;
  if (isBalanceLikeTitle(s)) return true;
  if (/^(?:人民币|CNY|RMB)/i.test(s)) return true;
  if (/^[\d,.\s+\-¥￥:：/]+$/.test(s)) return true;
  return false;
}

export function extractUsefulDetailText(rawParts: string[]): string {
  const useful: string[] = [];
  for (const part of rawParts) {
    const cleaned = stripBalanceText(stripColorTags(part || '')).trim();
    if (!cleaned) continue;
    if (isOcrNoiseText(cleaned)) continue;
    if (CHANNEL_PREFIX_RE.test(cleaned)) continue;
    const simplified = simplifyUnitTitle(cleaned);
    if (!simplified || isOcrNoiseText(simplified)) continue;
    if (!useful.includes(simplified)) useful.push(simplified);
  }
  return useful.join(' · ');
}

export function sanitizeEntryTitle(rawTitle: string, category: string): string {
  const fallback = (category || '其他支出').trim();
  const raw = stripColorTags(rawTitle || '').trim();
  if (!raw || isBalanceLikeTitle(raw) || isOcrNoiseText(raw)) return fallback;
  const cleaned = stripBalanceText(raw);
  if (!cleaned || isBalanceLikeTitle(cleaned) || isOcrNoiseText(cleaned)) return fallback;
  const simplified = simplifyUnitTitle(cleaned);
  return simplified || fallback;
}

function cleanCounterpartyNote(parts: string[]): string {
  const filtered = parts
    .map((p) => stripBalanceText(stripColorTags(p)).trim())
    .filter((p) => p.length > 0)
    .filter((p) => !isOcrNoiseText(p))
    .filter((p) => !CHANNEL_PREFIX_RE.test(p));

  const picked = filtered[filtered.length - 1] || filtered[0] || '';
  if (!picked) return '';
  return simplifyUnitTitle(picked);
}

function parseBankStatementScreenshot(
  rawLines: string[],
  members: string[],
  defaultLedger: string
): LocalParsedDraft[] {
  const fallbackDate = todayIso();
  const cleanFullText = stripColorTags(rawLines.join('\n'));
  const bankTag = detectBankFromCardOrHeader(cleanFullText);
  const cardTail = extractHeaderCardTail(cleanFullText);

  let currentYearMonth = fallbackDate.slice(0, 7);
  let currentDay: number | null = null;
  let pendingHeaderParts: string[] = [];
  let pendingChannelParts: string[] = [];
  const rows: ParsedStatementRow[] = [];

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const cleanLine = normalizeNumericText(stripColorTags(trimmed));

    // Update year-month header like "2026.12", "2026.12 | 筛选", "2026年12月"
    const ymMatch = cleanLine.match(/(20\d{2})\s*[./年-]\s*(\d{1,2})(?!\s*[./月\d-])/);
    if (ymMatch && !/余额|人民币|\d{1,2}:\d{2}/.test(cleanLine)) {
      const mNum = Number(ymMatch[2]);
      if (mNum >= 1 && mNum <= 12) {
        currentYearMonth = `${ymMatch[1]}-${String(mNum).padStart(2, '0')}`;
        // Reset day when entering a new month section
        currentDay = null;
      }
      continue;
    }

    // Ignore status bar / card header / top toolbar lines
    if (/^\d{1,2}:\d{2}\b/.test(cleanLine) || /\d{4}\s*[*＊•·]{2,}\s*\d{4}/.test(cleanLine)) {
      continue;
    }
    if (/长城电子借记卡|电子借记卡|I类账户|II类账户|交易明细|流水打印/.test(cleanLine)) {
      continue;
    }

    // Standalone day badge line, e.g. "23 周三", "23 | 周三", "23", "12-23", "12月23日"
    const fullMdLine = cleanLine.match(/^(\d{1,2})[-月/](\d{1,2})日?(?:\s*\|?\s*周[一二三四五六日天])?$/);
    if (fullMdLine) {
      const mNum = Number(fullMdLine[1]);
      const dNum = Number(fullMdLine[2]);
      if (mNum >= 1 && mNum <= 12 && dNum >= 1 && dNum <= 31) {
        const resolved = resolveMonthDayYear(mNum, dNum, `${currentYearMonth}-28` > fallbackDate ? fallbackDate : `${currentYearMonth}-28`);
        currentYearMonth = resolved ? resolved.slice(0, 7) : `${currentYearMonth.slice(0, 4)}-${String(mNum).padStart(2, '0')}`;
        currentDay = dNum;
        continue;
      }
    }
    const dayOnlyLine = cleanLine.match(/^(\d{1,2})(?:日)?(?:\s*[|·]?\s*周[一二三四五六日天])?$/);
    if (dayOnlyLine) {
      const dNum = Number(dayOnlyLine[1]);
      if (dNum >= 1 && dNum <= 31) {
        currentDay = dNum;
        continue;
      }
    }
    if (/^周[一二三四五六日天]$/.test(cleanLine)) continue;

    // Split row into columns by " | " emitted by AutoCapturePlugin
    const segments = trimmed.split(/\s*\|\s*/).map((s) => s.trim()).filter(Boolean);
    const workingSegs: string[] = [];
    for (let si = 0; si < segments.length; si++) {
      const sc = normalizeNumericText(stripColorTags(segments[si]));
      if (si <= 1) {
        const mdCell = sc.match(/^(\d{1,2})[-月/](\d{1,2})日?$/);
        if (mdCell) {
          const mNum = Number(mdCell[1]);
          const dNum = Number(mdCell[2]);
          if (mNum >= 1 && mNum <= 12 && dNum >= 1 && dNum <= 31) {
            const resolved = resolveMonthDayYear(mNum, dNum, `${currentYearMonth}-28` > fallbackDate ? fallbackDate : `${currentYearMonth}-28`);
            currentYearMonth = resolved ? resolved.slice(0, 7) : `${currentYearMonth.slice(0, 4)}-${String(mNum).padStart(2, '0')}`;
            currentDay = dNum;
            continue;
          }
        }
        const dayCell = sc.match(/^(\d{1,2})(?:日)?(?:\s*周[一二三四五六日天])?$/);
        if (dayCell && segments.length > 1) {
          const dNum = Number(dayCell[1]);
          if (dNum >= 1 && dNum <= 31) {
            currentDay = dNum;
            continue;
          }
        }
      }
      if (/^周[一二三四五六日天]$/.test(sc)) continue;
      if (/^(?:筛选|流水打印|交易明细|HD|5G|4G)$/i.test(sc)) continue;
      workingSegs.push(segments[si]);
    }
    if (workingSegs.length === 0) continue;

    // Extract balance internally for direction math & dedup (including OCR typos like 余颜), then strip it out completely
    let rowBalance: number | null = null;
    const nonBalanceSegs: string[] = [];
    for (const seg of workingSegs) {
      const sc = normalizeNumericText(stripColorTags(seg));
      const bm = sc.match(BALANCE_DETECT_RE);
      if (bm?.[1]) {
        const bVal = parseAmountNum(bm[1]);
        if (bVal > 0) rowBalance = bVal;
        const remainder = stripBalanceText(sc);
        if (remainder && !isBalanceLikeTitle(remainder)) nonBalanceSegs.push(remainder);
      } else if (isExplicitBalanceToken(sc)) {
        // Standalone balance token with stray OCR chars — never pass it to title/counterparty
        const numMatch = sc.match(new RegExp(AMOUNT_NUM));
        if (numMatch?.[1]) {
          const bVal = parseAmountNum(numMatch[1]);
          if (bVal > 0) rowBalance = bVal;
        }
      } else {
        nonBalanceSegs.push(seg);
      }
    }

    // Try extracting transaction amount from non-balance segments
    let foundAmount: {
      amount: number;
      explicitSign: '+' | '-' | null;
      colorHint: 'red' | 'green' | null;
    } | null = null;
    const textSegs: string[] = [];
    for (const seg of nonBalanceSegs) {
      if (!foundAmount) {
        const parsed = parseBankStatementAmountFromSegment(seg);
        if (parsed) {
          foundAmount = parsed;
          continue;
        }
      }
      const sc = stripColorTags(seg);
      if (sc && !/^(?:人民币元?|CNY|RMB|¥|￥)$/i.test(sc)) {
        textSegs.push(sc);
      }
    }

    if (foundAmount) {
      const combinedHeaders = [...pendingChannelParts, ...pendingHeaderParts, ...textSegs];
      rows.push({
        headerParts: combinedHeaders,
        balance: rowBalance,
        amount: foundAmount.amount,
        explicitSign: foundAmount.explicitSign,
        colorHint: foundAmount.colorHint,
        yearMonth: currentYearMonth,
        day: currentDay,
        rawLine: stripColorTags(
          [...pendingHeaderParts.slice(-2), workingSegs.join(' ')].filter(Boolean).join(' ')
        ),
      });
      pendingHeaderParts = [];
      pendingChannelParts = [];
    } else if (rowBalance !== null) {
      // Balance-only line right below an amount line
      if (rows.length > 0 && rows[rows.length - 1].balance === null) {
        rows[rows.length - 1].balance = rowBalance;
      }
    } else {
      // Header/counterparty line sitting right above the balance+amount row
      const meaningful = textSegs.filter(
        (s) => !isOcrNoiseText(s) && (s.length >= 2 || /^[\u4e00-\u9fff]$/.test(s))
      );
      if (meaningful.length > 0) {
        for (const m of meaningful) {
          if (CHANNEL_PREFIX_RE.test(m)) pendingChannelParts.push(m);
          else pendingHeaderParts.push(m);
        }
        // Keep buffer bounded so old headers never bleed across rows
        if (pendingHeaderParts.length > 3) pendingHeaderParts = pendingHeaderParts.slice(-3);
        if (pendingChannelParts.length > 2) pendingChannelParts = pendingChannelParts.slice(-2);
      }
    }
  }

  if (rows.length === 0) return [];

  // Backfill missing days for top rows whose day badge scrolled slightly above screen edge
  const firstSeenDay = rows.find((r) => r.day !== null)?.day ?? null;
  if (firstSeenDay !== null) {
    for (const r of rows) {
      if (r.day === null) r.day = firstSeenDay;
      else break;
    }
  }

  // Detect whether list is newest-first (standard in Chinese bank apps) using running balance votes
  let newestVotes = 0;
  let oldestVotes = 0;
  for (let i = 0; i < rows.length - 1; i++) {
    const cur = rows[i];
    const nxt = rows[i + 1];
    if (cur.balance === null || nxt.balance === null) continue;
    const diff = cur.balance - nxt.balance; // positive if newest-first income or oldest-first expense
    const knownSign: 1 | -1 | 0 =
      cur.explicitSign === '+'
        ? 1
        : cur.explicitSign === '-'
          ? -1
          : cur.colorHint === 'red'
            ? 1
            : cur.colorHint === 'green'
              ? -1
              : 0;
    if (knownSign !== 0) {
      if (Math.abs(diff - knownSign * cur.amount) <= 0.05) newestVotes++;
    }
    const nxtSign: 1 | -1 | 0 =
      nxt.explicitSign === '+'
        ? 1
        : nxt.explicitSign === '-'
          ? -1
          : nxt.colorHint === 'red'
            ? 1
            : nxt.colorHint === 'green'
              ? -1
              : 0;
    if (nxtSign !== 0) {
      if (Math.abs(nxt.balance - cur.balance - nxtSign * nxt.amount) <= 0.05) oldestVotes++;
    }
  }
  const newestFirst = oldestVotes > newestVotes ? false : true;

  const drafts: LocalParsedDraft[] = [];
  const member = members[0] || '公账';

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];

    // 4-layer income/expense direction:
    // (1) explicit +/- sign -> (2) running balance delta math -> (3) pixel color tag -> (4) keywords
    let type: 'income' | 'expense' | null = null;
    let verifiedByBalance = false;

    if (row.explicitSign === '-') type = 'expense';
    else if (row.explicitSign === '+') type = 'income';

    if (!type && row.balance !== null) {
      const refRow = newestFirst ? rows[i + 1] : rows[i - 1];
      if (refRow && refRow.balance !== null) {
        const delta = row.balance - refRow.balance;
        if (Math.abs(delta - row.amount) <= 0.05) {
          type = 'income';
          verifiedByBalance = true;
        } else if (Math.abs(delta + row.amount) <= 0.05) {
          type = 'expense';
          verifiedByBalance = true;
        }
      }
    }

    if (!type) {
      if (row.colorHint === 'red') type = 'income';
      else if (row.colorHint === 'green') type = 'expense';
    }

    const joinedHeader = row.headerParts.join(' ');
    if (!type) {
      if (
        /工资|薪资|入账|转入|到账|结息|利息|退税|报销|返现|分红|收款|退款|代发|解放军|武装警察|补贴|津贴/.test(
          joinedHeader
        ) &&
        !/支付|消费|扣款|红包|扫二维码|转出|还款|取现/.test(joinedHeader)
      ) {
        type = 'income';
      } else {
        type = 'expense';
      }
    }

    const date =
      row.day !== null
        ? `${row.yearMonth}-${String(row.day).padStart(2, '0')}`
        : fallbackDate;

    const category = detectCategory(type, joinedHeader);
    // Title (事项说明) always displays the main income/expense category; useful extracted text goes into note (备注)
    const title = category;
    const channelLabel = row.headerParts.find((p) => CHANNEL_PREFIX_RE.test(p)) || '';
    const detailText = cleanCounterpartyNote(row.headerParts);

    const noteParts: string[] = [];
    if (bankTag) noteParts.push(cardTail ? `${bankTag}(${cardTail})` : bankTag);
    else noteParts.push('银行截图识别');
    if (channelLabel) noteParts.push(channelLabel);
    if (detailText && detailText !== category && !noteParts.includes(detailText)) {
      noteParts.push(detailText);
    }

    let confidence = 0.84;
    if (verifiedByBalance || row.explicitSign !== null) confidence += 0.1;
    else if (row.colorHint !== null) confidence += 0.06;
    if (detailText) confidence += 0.03;
    confidence = Math.min(0.98, Math.round(confidence * 100) / 100);

    // Strip ALL balance data from displayed note & rawText, keeping balance only in internal _dedupKey
    const safeRawLine = stripBalanceText(row.rawLine).slice(0, 600);
    const dedupKey = row.balance !== null ? `bal:${row.balance.toFixed(2)}` : `row:${i}`;

    drafts.push({
      type,
      amount: row.amount,
      category,
      title: title.slice(0, 80),
      date,
      source: 'bank',
      note: stripBalanceText(noteParts.join(' · ')).slice(0, 300),
      rawText: safeRawLine,
      confidence,
      member,
      scope: 'public',
      ledger: defaultLedger || '日常家庭账',
      _dedupKey: dedupKey,
    });
  }

  return drafts;
}

export function parseNotificationsLocally(
  rawInput: string,
  members: string[],
  defaultLedger: string,
  forcedSource?: Exclude<EntrySource, 'recurring'>,
  fallbackDateOverride?: string
): LocalParsedDraft[] {
  const rawLines = rawInput
    .split(/\r?\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (!forcedSource && looksLikeBankStatement(rawLines, rawInput)) {
    const stmt = parseBankStatementScreenshot(rawLines, members, defaultLedger);
    if (stmt.length > 0) return stmt;
  }

  const fallbackDate =
    fallbackDateOverride && /^\d{4}-\d{2}-\d{2}$/.test(fallbackDateOverride)
      ? fallbackDateOverride
      : todayIso();
  const isBankDetailBlock = looksLikeBankAppDetailBlock(rawInput);
  const segments = isBankDetailBlock
    ? splitBankAlertBlocks(rawInput)
        .map((block) => stripColorTags(block).trim())
        .filter((s) => s.length >= 3)
    : rawLines
        .map((s) => stripColorTags(s).replace(/^\s*\d{1,2}(?:[、)）]|\.(?!\d))\s*/, '').trim())
        .filter((s) => s.length >= 3);

  const drafts: LocalParsedDraft[] = [];

  for (const seg of segments.slice(0, 40)) {
    if (/验证码|动态码|登录密码|校验码|取件码/.test(seg)) continue;

    // Strip balance and card tail digits so regex always captures transaction amount
    const cleaned = stripBalanceText(normalizeNumericText(seg))
      .replace(/尾号\s*\d{4}/g, '');

    const amount = extractAmount(cleaned);
    if (amount <= 0) continue;

    const type = detectType(cleaned);
    const source = detectSource(seg, forcedSource);
    const bankTag = detectBankTag(seg) || (isBankDetailBlock ? detectBankFromCardOrHeader(seg) : '');
    const category = detectCategory(type, cleaned);
    const date = extractDate(seg, fallbackDate);
    const txTime = extractReceiptTime(seg);
    const counterparty = extractCounterpartyUnit(seg);
    const detail = counterparty ? '' : extractTitle(cleaned, category, bankTag);
    const usefulDetail =
      detail && detail !== category && detail !== `${bankTag}${category}`
        ? detail
        : '';

    let member = members[0] || '公账';
    for (const m of members) {
      if (m && seg.includes(m)) {
        member = m;
        break;
      }
    }

    // Confidence scoring for optional high-confidence auto-post mode
    let confidence = 0.78;
    if (/(微信支付|支付宝|花呗|银行|尾号|动账提醒|动账通知)/.test(seg)) confidence += 0.1;
    if (counterparty) confidence += 0.04;
    if (category !== '其他支出' && category !== '其他收入') confidence += 0.06;
    if (/(\d{4}[-/年]\d{1,2}[-/月]\d{1,2})|(\d{1,2}月\d{1,2}日)/.test(seg)) confidence += 0.02;
    confidence = Math.min(0.98, Math.round(confidence * 100) / 100);

    const cardTailMatch = seg.match(/(?:尾号|账户|卡号)\s*[*＊•·]?\s*(\d{4})/);
    const noteParts: string[] = [];
    if (bankTag) noteParts.push(bankTag + (cardTailMatch ? `(${cardTailMatch[1]})` : ''));
    else if (source === 'bank') noteParts.push(`银行动账${cardTailMatch ? `(${cardTailMatch[1]})` : ''}`);
    else if (source === 'wechat') noteParts.push(/红包/.test(seg) ? '微信红包/钱包通知' : '微信支付通知');
    else if (source === 'alipay') noteParts.push('支付宝通知');
    else noteParts.push('短信通知');

    if (txTime) noteParts.push(txTime);

    // Place extracted counterparty unit / flow directly AFTER "自动识别"
    const flowLabel = type === 'income' ? '来源' : '去向';
    if (counterparty) {
      noteParts.push(`自动识别，${flowLabel}：${counterparty}`);
    } else if (usefulDetail && !noteParts.some((p) => p.includes(usefulDetail))) {
      noteParts.push(`自动识别，${flowLabel}：${usefulDetail}`);
    } else {
      noteParts.push('自动识别，请核实');
    }

    drafts.push({
      type,
      amount,
      category,
      title: category.slice(0, 80),
      date,
      source,
      note: stripBalanceText(noteParts.join(' · ')).slice(0, 300),
      rawText: stripBalanceText(seg.replace(/[\r\n]+/g, ' ')).slice(0, 600),
      confidence,
      member,
      scope: 'public',
      ledger: defaultLedger || '日常家庭账',
    });
  }

  return drafts;
}

const RECEIPT_BOILERPLATE_RE =
  /(欢迎光临|谢谢惠顾|小票|消费明细|收银|机号|款台|流水号|交易单号|商户单号|当前状态|支付时间|交易时间|付款方式|支付方式|收单机构|由.{1,10}提供服务|扫码|开票|发票|联系客服|投诉|售后|电话|地址|Tel|No\.|日期|时间|单价|数量|小计|找零|优惠|折扣|积分|会员|打印)/i;

function looksLikeSingleReceipt(lines: string[], fullText: string): boolean {
  const receiptSignals =
    /(实付|实收|合计|应付|总计|支付成功|付款成功|收款成功|收款金额|交易金额|商户全称|交易单号|商户单号|支付方式|当前状态|收银员|欢迎光临|谢谢惠顾|找零|小票|订单金额|商品详情)/;
  if (receiptSignals.test(fullText)) return true;
  // Few lines with one prominent amount
  const moneyMatches = fullText.match(/[¥￥]\s*\d+(?:\.\d{1,2})?/g) || [];
  if (lines.length <= 22 && moneyMatches.length >= 1 && moneyMatches.length <= 4) {
    return true;
  }
  return false;
}

function extractReceiptTotalAmount(rawLines: string[], rawFullText: string): number {
  const lines = rawLines.map((l) => normalizeNumericText(stripColorTags(l)));
  const fullText = normalizeNumericText(stripColorTags(rawFullText));

  const numFrom = (s: string): number => {
    const m = s.match(new RegExp(AMOUNT_NUM));
    if (!m?.[1]) return 0;
    const n = Number(m[1].replace(/,/g, ''));
    return Number.isFinite(n) && n > 0 && n <= 100000000 ? Math.round(n * 100) / 100 : 0;
  };

  // Priority 1: explicit total / actual-paid line (e.g. 实付: ¥136.80, 合计 1600.00)
  const strongTotalRe = new RegExp(
    `(?:实付金额|实付|实际付款|实收金额|实收|应付金额|应付|合计金额|合计|总计|总额|支付金额|付款金额|收款金额|交易金额|账单金额|总价|应收)\\s*[:：]?\\s*[¥￥RMB元+-]*\\s*${AMOUNT_NUM}`,
    'i'
  );
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (/找零|原价|优惠|折扣|积分|卡号|余额|单号|电话/.test(line)) continue;
    const m = line.match(strongTotalRe);
    if (m?.[1]) {
      const n = Number(m[1].replace(/,/g, ''));
      if (Number.isFinite(n) && n > 0 && n <= 100000000) {
        return Math.round(n * 100) / 100;
      }
    }
    // Label on one line, number on next line (common on WeChat/Alipay detail screens)
    if (/(?:实付|合计|总计|实收|应付|交易金额|支付金额)$/.test(line.trim()) && lines[i + 1]) {
      const nextNum = numFrom(lines[i + 1]);
      if (nextNum > 0) return nextNum;
    }
  }

  // Priority 2: WeChat/Alipay big centered amount like "-1600.00" or "¥1600.00" or "+200.00"
  const bigCurrencyRe = new RegExp(`^[+-]?\\s*[¥￥]\\s*${AMOUNT_NUM}$`);
  const bigSignedRe = new RegExp(`^[+-]\\s*${AMOUNT_NUM}$`);
  for (const line of lines) {
    if (/找零|原价|优惠|折扣|积分|单价|余额|单号|尾号/.test(line)) continue;
    const bigMatch = line.trim().match(bigCurrencyRe);
    if (bigMatch?.[1]) {
      const n = Number(bigMatch[1].replace(/,/g, ''));
      if (Number.isFinite(n) && n > 0 && n <= 100000000) return Math.round(n * 100) / 100;
    }
    const signedMatch = line.trim().match(bigSignedRe);
    if (signedMatch?.[1]) {
      const n = Number(signedMatch[1].replace(/,/g, ''));
      if (Number.isFinite(n) && n > 0 && n <= 100000000) return Math.round(n * 100) / 100;
    }
  }

  // Priority 3: largest reasonable currency amount across receipt
  const candidates: number[] = [];
  const allMatchesRe = new RegExp(`[¥￥]\\s*${AMOUNT_NUM}|${AMOUNT_NUM}\\s*元`, 'g');
  const allMatches = fullText.matchAll(allMatchesRe);
  for (const m of allMatches) {
    const raw = (m[1] || m[2] || '').replace(/,/g, '');
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0 && n <= 100000000) {
      candidates.push(Math.round(n * 100) / 100);
    }
  }
  if (candidates.length > 0) {
    return Math.max(...candidates);
  }
  return extractAmount(fullText);
}

const KNOWN_MERCHANT_RE =
  /(携程旅行|携程|滴滴出行|滴滴快车|滴滴|高德打车|T3出行|曹操出行|美团打车|哈啰出行|哈啰|花小猪|铁路12306|12306|去哪儿旅行|去哪儿|飞猪旅行|飞猪|同程旅行|同程|美团外卖|美团|饿了么|瑞幸咖啡|星巴克|永辉超市|山姆会员商店|山姆|盒马鲜生|盒马|大润发|京东|淘宝|拼多多)/i;

const RECEIPT_IGNORE_LINE_RE =
  /(?:支付成功|付款成功|全部账单|账单详情|交易详情|已完成|计入按时支付记录|先乘后付|服务内容|支付金额|对订单有疑惑|管理扣费服务|在此商户的服务记录|到达目的地后|自动支付实际)/;

function extractReceiptMerchant(lines: string[], category: string, bankTag: string): string {
  // Explicit labels common on WeChat Pay / Alipay / Bank receipt screenshots
  for (let i = 0; i < lines.length; i++) {
    const line = stripColorTags(lines[i]).trim();
    const labelMatch = line.match(
      /^(?:商户全称|收款方|交易对方|商户名称|商品|门店|商家)\s*[:：]?\s*(.*)$/
    );
    if (labelMatch) {
      const inline = (labelMatch[1] || '').trim();
      if (inline.length >= 2 && inline.length <= 28 && !RECEIPT_BOILERPLATE_RE.test(inline)) {
        return simplifyUnitTitle(inline);
      }
      const next = stripColorTags(lines[i + 1] || '').trim();
      if (next.length >= 2 && next.length <= 28 && !RECEIPT_BOILERPLATE_RE.test(next)) {
        return simplifyUnitTitle(next);
      }
    }
  }

  // Known travel / ride-hailing / grocery brands anywhere on the receipt screenshot
  for (const raw of lines) {
    const clean = stripColorTags(raw).trim();
    const km = clean.match(KNOWN_MERCHANT_RE);
    if (km?.[1]) return simplifyUnitTitle(km[1]);
  }

  // Top 1..12 lines on a paper receipt or order screenshot usually contain the merchant name
  for (const raw of lines.slice(0, 12)) {
    const clean = stripColorTags(raw).trim().replace(/[•·]+/g, ' ').trim();
    if (
      clean.length >= 2 &&
      clean.length <= 22 &&
      !isOcrNoiseText(clean) &&
      !RECEIPT_BOILERPLATE_RE.test(clean) &&
      !RECEIPT_IGNORE_LINE_RE.test(clean) &&
      !/^[+-]?[¥￥\d.,:\s/-]+$/.test(clean)
    ) {
      return simplifyUnitTitle(clean);
    }
  }

  return bankTag ? `${bankTag}${category}` : category;
}

export function parseReceiptOrScreenshotText(
  rawOcrText: string,
  members: string[],
  defaultLedger: string
): LocalParsedDraft[] {
  const lines = rawOcrText
    .split(/\r?\n+/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return [];

  const fullText = lines.join('\n');
  const cleanFullText = stripColorTags(fullText);

  // Priority 1: Multi-row bank statement screenshot (e.g. Bank of China / ICBC / CCB / ABC / CMB)
  if (looksLikeBankStatement(lines, fullText)) {
    const stmt = parseBankStatementScreenshot(lines, members, defaultLedger);
    if (stmt.length > 0) return stmt;
  }

  // Priority 1.5: Single bank app transaction alert screenshot (e.g. 借记卡动账提醒 / 对方账户)
  if (looksLikeBankAppDetailBlock(cleanFullText)) {
    const bankAlert = parseNotificationsLocally(cleanFullText, members, defaultLedger);
    if (bankAlert.length > 0) {
      return bankAlert.map((d) => ({
        ...d,
        title: d.category,
        source: 'bank',
        note: d.note.replace('自动识别，请核实', '截图离线识别'),
      }));
    }
  }

  // Priority 2: Multi-line notification/bill list
  if (!looksLikeSingleReceipt(lines, cleanFullText)) {
    const multi = parseNotificationsLocally(fullText, members, defaultLedger);
    if (multi.length > 0) {
      return multi.map((d) => {
        const useful = d.title && d.title !== d.category ? extractUsefulDetailText([d.title]) : '';
        const baseNote = d.note.replace(' · 自动识别，请核实', '');
        const noteParts = [baseNote, '截图离线识别'];
        if (useful && !baseNote.includes(useful)) noteParts.push(useful);
        return {
          ...d,
          title: d.category,
          source: d.source === 'sms' ? 'receipt' : d.source,
          note: stripBalanceText(noteParts.join(' · ')).slice(0, 300),
        };
      });
    }
  }

  // Priority 3: Single paper receipt or WeChat/Alipay payment detail screenshot
  const amount = extractReceiptTotalAmount(lines, fullText);
  if (amount <= 0) {
    return parseNotificationsLocally(fullText, members, defaultLedger);
  }

  const fallbackDate = todayIso();
  const date = extractDate(cleanFullText, fallbackDate);

  const hasRedAmount = /\[红\][^\d|\n]{0,10}\d/.test(fullText);
  const hasGreenAmount = /\[绿\][^\d|\n]{0,10}[-+]?\d/.test(fullText);
  const isIncome =
    /(?:收款成功|已收款|收到转账|已入账|存入|动账类型\s*[:：]\s*(?:转入|存入|汇入|收入)|工资条|实发工资|入账金额|\+\s*\d+\.\d{2})/.test(cleanFullText) ||
    (hasRedAmount && !hasGreenAmount && !/(?:支付成功|付款成功|实付|应付|消费|扣款|找零)/.test(cleanFullText));
  const type: 'income' | 'expense' =
    isIncome && !/(?:支付成功|付款成功|实付|应付|消费|扣款|找零)/.test(cleanFullText)
      ? 'income'
      : 'expense';

  const bankTag = detectBankTag(cleanFullText);
  const source: Exclude<EntrySource, 'recurring'> = /微信支付|零钱通|零钱|财付通|微信转账/.test(cleanFullText)
    ? 'wechat'
    : /支付宝|花呗|余额宝|蚂蚁/.test(cleanFullText)
      ? 'alipay'
      : (bankTag || /动账提醒|动账通知|对方账户/.test(cleanFullText)) && /交易明细|动账|电子回单|对方账户/.test(cleanFullText)
        ? 'bank'
        : 'receipt';

  const category = detectCategory(type, cleanFullText);
  const counterparty = extractCounterpartyUnit(cleanFullText);
  const merchantDetail = counterparty
    ? ''
    : extractUsefulDetailText([extractReceiptMerchant(lines, category, bankTag)]);
  const receiptTime = extractReceiptTime(cleanFullText);
  const orderInfo = extractOrderNumber(lines, cleanFullText);

  const member = members[0] || '公账';
  const noteParts: string[] = [];
  if (source === 'wechat') noteParts.push('微信截图识别');
  else if (source === 'alipay') noteParts.push('支付宝截图识别');
  else if (source === 'bank') noteParts.push(`${bankTag || '银行'}截图识别`);
  else noteParts.push('小票拍照/截图识别');
  if (counterparty) {
    noteParts.push(`对方：${counterparty}`);
  } else if (merchantDetail && merchantDetail !== category && merchantDetail !== `${bankTag}${category}`) {
    noteParts.push(merchantDetail);
  }
  if (receiptTime) noteParts.push(receiptTime);
  if (orderInfo) noteParts.push(`单号${orderInfo.tail}`);

  let confidence = 0.76;
  if (/(实付|实收|合计|总计|支付成功|付款成功|已完成|支付金额)/.test(cleanFullText)) confidence += 0.12;
  if (category !== '其他支出' && category !== '其他收入') confidence += 0.06;
  confidence = Math.min(0.95, Math.round(confidence * 100) / 100);

  const dedupKey = orderInfo
    ? `ord:${orderInfo.full}`
    : receiptTime
      ? `dt:${date}_${receiptTime}`
      : undefined;

  return [
    {
      type,
      amount,
      category,
      title: category.slice(0, 80),
      date,
      source,
      note: stripBalanceText(noteParts.join(' · ')).slice(0, 300),
      rawText: stripBalanceText(lines.slice(0, 18).map(stripColorTags).join(' / ')).slice(0, 600),
      confidence,
      member,
      scope: 'public',
      ledger: defaultLedger || '日常家庭账',
      ...(dedupKey ? { _dedupKey: dedupKey } : {}),
    },
  ];
}

export function buildLocalPeriodSummary(params: {
  periodLabel: string;
  periodType: SummaryPeriodType;
  incomeTotal: number;
  expenseTotal: number;
  netSavings: number;
  prevIncome: number;
  prevExpense: number;
  expCats: Array<{ name: string; value: number; percent: number }>;
  incCats: Array<{ name: string; value: number; percent: number }>;
}): {
  headline: string;
  overview: string;
  highlights: string[];
  suggestions: string[];
} {
  const {
    periodLabel,
    periodType,
    incomeTotal,
    expenseTotal,
    netSavings,
    prevIncome,
    prevExpense,
    expCats,
    incCats,
  } = params;

  const periodCn =
    periodType === 'year' ? '年度总结' : periodType === 'half' ? '半年小结' : '季度分析';
  const savingsRate = incomeTotal > 0 ? Math.round((netSavings / incomeTotal) * 100) : 0;
  const topExp = expCats[0];
  const secondExp = expCats[1];
  const topInc = incCats[0];

  const headline =
    netSavings >= 0
      ? `${periodLabel}收支健康，净结余 ${savingsRate}%`
      : `${periodLabel}支出高于收入，建议梳理大额开支`;

  const expDeltaText =
    prevExpense > 0
      ? expenseTotal > prevExpense
        ? `总支出较上期增加 ${Math.round(((expenseTotal - prevExpense) / prevExpense) * 100)}%。`
        : `总支出较上期减少 ${Math.round(((prevExpense - expenseTotal) / prevExpense) * 100)}%。`
      : '';

  const incDeltaText =
    prevIncome > 0
      ? incomeTotal >= prevIncome
        ? `收入较上期稳中有升（+${Math.round(((incomeTotal - prevIncome) / prevIncome) * 100)}%）。`
        : `收入较上期有所回落（-${Math.round(((prevIncome - incomeTotal) / prevIncome) * 100)}%）。`
      : '';

  const overview = `${periodLabel}${periodCn}已完成统计：总收入 ¥${incomeTotal.toLocaleString('zh-CN')}，总支出 ¥${expenseTotal.toLocaleString('zh-CN')}，净结余 ¥${netSavings.toLocaleString('zh-CN')}。${incDeltaText}${expDeltaText}${
    topExp ? `本周期最大支出项为「${topExp.name}」，占比 ${topExp.percent}%。` : ''
  }`;

  const highlights: string[] = [];
  if (topInc) {
    highlights.push(`主要收入来源为「${topInc.name}」（¥${topInc.value.toLocaleString('zh-CN')}，占 ${topInc.percent}%）`);
  }
  if (topExp) {
    highlights.push(`支出第一大头是「${topExp.name}」（¥${topExp.value.toLocaleString('zh-CN')}，占 ${topExp.percent}%）`);
  }
  if (secondExp) {
    highlights.push(`其次是「${secondExp.name}」（¥${secondExp.value.toLocaleString('zh-CN')}，占 ${secondExp.percent}%）`);
  }
  highlights.push(
    netSavings >= 0
      ? `本周期保持正向结余 ¥${netSavings.toLocaleString('zh-CN')}（结余率 ${savingsRate}%）`
      : `本周期超支 ¥${Math.abs(netSavings).toLocaleString('zh-CN')}，可重点核查是否有一次性大额开销`
  );

  const suggestions: string[] = [];
  if (topExp && topExp.percent >= 35) {
    suggestions.push(`「${topExp.name}」占总支出超过三成，可区分固定刚需与弹性部分，设定单月上限提醒。`);
  } else {
    suggestions.push('各项支出分布比较均衡，建议保持当前节奏并坚持给大额开支写备注。');
  }
  suggestions.push('每周末花 2 分钟清空“待核实”队列，避免忘记微信/支付宝零散消费的用途。');
  suggestions.push(
    netSavings > 0
      ? '可把本期结余的一部分划入“旅游基金”或“育儿/装修专项”，用起来更有计划感。'
      : '下个周期可优先列出房贷、水电、菜金等必花预算，控制非必要外卖与临时消费。'
  );

  return {
    headline: headline.slice(0, 120),
    overview: overview.slice(0, 600),
    highlights: highlights.slice(0, 4),
    suggestions: suggestions.slice(0, 3),
  };
}
