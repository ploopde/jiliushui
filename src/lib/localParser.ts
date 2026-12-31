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
}

const BANK_NAME_RE =
  /(工商银行|建设银行|农业银行|中国银行|招商银行|交通银行|邮储银行|邮政储蓄|兴业银行|浦发银行|民生银行|光大银行|中信银行|平安银行|华夏银行|广发银行|北京银行|上海银行|宁波银行|江苏银行|南京银行|微众银行|网商银行|农商行|工行|建行|农行|中行|招行|交行|邮储)/;

function detectSource(line: string, forcedSource?: Exclude<EntrySource, 'recurring'>): Exclude<EntrySource, 'recurring'> {
  if (forcedSource) return forcedSource;
  if (/微信支付|微信|零钱通|零钱|财付通/i.test(line)) return 'wechat';
  if (/支付宝|花呗|余额宝|借呗|蚂蚁/i.test(line)) return 'alipay';
  if (BANK_NAME_RE.test(line) || /储蓄卡|信用卡|借记卡|尾号|账户|网银/.test(line)) return 'bank';
  return 'sms';
}

function detectBankTag(line: string): string {
  const m = line.match(BANK_NAME_RE);
  return m?.[1] || '';
}

function detectType(line: string): 'income' | 'expense' {
  // Handle signed bank statement amounts like "-328.00" or "+15800.00"
  if (/(?:^|[\s,，])\+[\d,]+(?:\.\d{1,2})?/.test(line) && !/消费|扣款|支出/.test(line)) {
    return 'income';
  }
  if (/(?:^|[\s,，])-[\d,]+(?:\.\d{1,2})?/.test(line)) {
    return 'expense';
  }
  if (
    /入账|工资|薪资|收入|收款|转入|到账|退税|报销|返现|分红|利息|收钱码|退款|代发/.test(line) &&
    !/自动扣款|消费|支出|扣款|付款|转出|还款|取现/.test(line)
  ) {
    return 'income';
  }
  return 'expense';
}

function detectCategory(type: 'income' | 'expense', line: string): string {
  if (type === 'income') {
    if (/工资|薪资|月薪|发薪|代发|绩效|奖金|年终奖/.test(line)) return '工资薪金';
    if (/房租|租金/.test(line)) return '租金收入';
    if (/礼金|红包|随礼/.test(line)) return '人情礼金';
    if (/报销|补贴|退税|退款|返现/.test(line)) return '补贴报销';
    if (/理财|分红|利息|基金|余额宝|收益/.test(line)) return '投资理财';
    if (/副业|兼职|经营|货款|收钱码/.test(line)) return '经营副业';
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

function extractAmount(line: string): number {
  // Priority 1: explicit keyword + amount
  const patterns = [
    /(?:人民币|交易金额|金额|消费|扣款|支出|入账|到账|转入|转出|转账|支付|实付|付款|收款|代扣|CNY|RMB|¥|￥)\s*[:：]?\s*[+-]?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i,
    /[+-]\s*(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*元?/,
    /(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*元/,
  ];
  for (const p of patterns) {
    const m = line.match(p);
    if (m?.[1]) {
      const n = Number(m[1].replace(/,/g, ''));
      if (Number.isFinite(n) && n > 0 && n <= 100000000) {
        return Math.round(n * 100) / 100;
      }
    }
  }
  return 0;
}

function extractDate(line: string, fallback: string): string {
  const full = line.match(/(\d{4})[-/年.](\d{1,2})[-/月.](\d{1,2})日?/);
  if (full) {
    return `${full[1]}-${full[2].padStart(2, '0')}-${full[3].padStart(2, '0')}`;
  }
  const md = line.match(/(\d{1,2})月(\d{1,2})日/);
  if (md) {
    return `${fallback.slice(0, 4)}-${md[1].padStart(2, '0')}-${md[2].padStart(2, '0')}`;
  }
  return fallback;
}

function extractTitle(line: string, category: string, bankTag: string): string {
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

export function parseNotificationsLocally(
  rawInput: string,
  members: string[],
  defaultLedger: string,
  forcedSource?: Exclude<EntrySource, 'recurring'>
): LocalParsedDraft[] {
  const fallbackDate = todayIso();
  const segments = rawInput
    .split(/\r?\n+/)
    .map((s) => s.replace(/^\s*\d+[.、)）]\s*/, '').trim())
    .filter((s) => s.length >= 4);

  const drafts: LocalParsedDraft[] = [];

  for (const seg of segments.slice(0, 40)) {
    if (/验证码|动态码|登录密码|校验码|取件码/.test(seg)) continue;

    // Strip balance and card tail digits so regex always captures transaction amount
    const cleaned = seg
      .replace(/(?:活期|可用|当前|账户)?余额\s*(?:为|人民币|RMB)?\s*[:：]?\s*¥?￥?[\d,]+(?:\.\d{1,2})?\s*元?/gi, '')
      .replace(/尾号\s*\d{4}/g, '');

    const amount = extractAmount(cleaned);
    if (amount <= 0) continue;

    const type = detectType(cleaned);
    const source = detectSource(seg, forcedSource);
    const bankTag = detectBankTag(seg);
    const category = detectCategory(type, cleaned);
    const date = extractDate(seg, fallbackDate);
    const title = extractTitle(cleaned, category, bankTag);

    let member = members[0] || '公账';
    for (const m of members) {
      if (m && seg.includes(m)) {
        member = m;
        break;
      }
    }

    // Confidence scoring for optional high-confidence auto-post mode
    let confidence = 0.78;
    if (/(微信支付|支付宝|花呗|银行|尾号)/.test(seg)) confidence += 0.1;
    if (category !== '其他支出' && category !== '其他收入') confidence += 0.08;
    if (/(\d{4}[-/年]\d{1,2}[-/月]\d{1,2})|(\d{1,2}月\d{1,2}日)/.test(seg)) confidence += 0.02;
    confidence = Math.min(0.98, Math.round(confidence * 100) / 100);

    const cardTailMatch = seg.match(/尾号\s*(\d{4})/);
    const noteParts: string[] = [];
    if (bankTag) noteParts.push(bankTag + (cardTailMatch ? `(${cardTailMatch[1]})` : ''));
    else if (source === 'wechat') noteParts.push('微信支付通知');
    else if (source === 'alipay') noteParts.push('支付宝通知');
    else noteParts.push('短信通知');
    noteParts.push('自动识别，请核实');

    drafts.push({
      type,
      amount,
      category,
      title: title.slice(0, 80),
      date,
      source,
      note: noteParts.join(' · ').slice(0, 300),
      rawText: seg.slice(0, 600),
      confidence,
      member,
      scope: 'public',
      ledger: defaultLedger || '日常家庭账',
    });
  }

  return drafts;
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
