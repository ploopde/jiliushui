import { EntrySource, EntryType, LedgerScope } from '../types';
import { todayIso } from './format';

export interface ImportedBillRow {
  type: EntryType;
  amount: number;
  category: string;
  title: string;
  date: string;
  member: string;
  scope: LedgerScope;
  ledger: string;
  source: Exclude<EntrySource, 'recurring'>;
  note: string;
  rawText: string;
  confidence: number;
  _dedupKey?: string;
}

export interface BillImportResult {
  format: 'wechat' | 'alipay' | 'generic' | 'unknown';
  rows: ImportedBillRow[];
  skippedCount: number;
}

/**
 * Decode an uploaded CSV File preferring UTF-8, automatically falling back to
 * GB18030/GBK (Alipay official exported CSVs are commonly encoded in GBK).
 */
export async function decodeBillFileBytes(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  // UTF-8 BOM check
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  const replacementCount = (utf8.match(/\uFFFD/g) || []).length;
  if (replacementCount === 0 && (utf8.includes('交易时间') || utf8.includes('金额') || utf8.includes('微信'))) {
    return utf8;
  }
  try {
    const gbk = new TextDecoder('gb18030', { fatal: false }).decode(bytes);
    if (gbk.includes('交易时间') || gbk.includes('金额') || gbk.includes('支付宝')) {
      return gbk;
    }
  } catch {
    // gb18030 unavailable in very old runtimes
  }
  return utf8;
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseAmountValue(raw: string): number {
  const cleaned = raw.replace(/[¥￥,\s元+"]/g, '').replace(/^-/, '');
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 && n <= 100000000 ? Math.round(n * 100) / 100 : 0;
}

function extractIsoDate(raw: string): string {
  const m = raw.match(/(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (!m) return todayIso();
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

function guessCategoryFromText(type: EntryType, text: string): string {
  if (type === 'transfer') return '内部转账';
  if (type === 'income') {
    if (/工资|薪资|奖金/.test(text)) return '工资薪金';
    if (/咨询|讲课|课酬|稿费|培训|专家费/.test(text)) return '咨询讲课收入';
    if (/红包|礼金/.test(text)) return '人情礼金';
    if (/退款|报销|补贴|返现/.test(text)) return '补贴报销';
    if (/理财|利息|余额宝|零钱通|分红|收益/.test(text)) return '投资理财';
    if (/租金|房租/.test(text)) return '租金收入';
    return '其他收入';
  }
  if (/菜|生鲜|排骨|永辉|盒马|超市|沃尔玛|山姆/.test(text)) return '买菜做饭';
  if (/餐饮|外卖|美团|饿了么|饭店|餐厅|奶茶|咖啡|肯德基|麦当劳/.test(text)) return '餐饮外卖';
  if (/滴滴|打车|高德|地铁|公交|火车|12306|加油|停车|高速/.test(text)) return '坐车交通';
  if (/水费|电费|燃气|话费|宽带|物业|通信|移动|联通|电信/.test(text)) return '水电网气';
  if (/医院|药房|药店|诊所|体检|医疗/.test(text)) return '医疗健康';
  if (/红包|转账给|随礼/.test(text)) return '人情往来';
  if (/淘宝|京东|拼多多|日用|百货|亚马逊/.test(text)) return '日用百货';
  if (/酒店|携程|机票|飞猪|去哪儿|旅游/.test(text)) return '旅游出行';
  if (/教育|学费|书店|图书|培训/.test(text)) return '孩子教育';
  if (/房贷|房租|月供/.test(text)) return '住房房贷';
  if (/服饰|衣服|优衣库|理发|美容/.test(text)) return '服饰美妆';
  return '其他支出';
}

export function parseOfficialBillCsv(
  rawText: string,
  member: string,
  ledger: string
): BillImportResult {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return { format: 'unknown', rows: [], skippedCount: 0 };
  }

  // Locate actual header row (WeChat & Alipay put 10-25 lines of summary metadata before the table)
  let headerIdx = -1;
  let format: 'wechat' | 'alipay' | 'generic' = 'generic';
  for (let i = 0; i < Math.min(lines.length, 40); i++) {
    const l = lines[i];
    if (l.includes('交易时间') && l.includes('收/支') && (l.includes('金额') || l.includes('金额(元)'))) {
      headerIdx = i;
      if (l.includes('商品说明') || l.includes('收/付款方式') || l.includes('交易分类')) {
        format = 'alipay';
      } else if (l.includes('金额(元)') || l.includes('当前状态') || l.includes('支付方式')) {
        format = 'wechat';
      }
      break;
    }
  }

  if (headerIdx < 0) {
    // Generic fallback: look for Date, Type/Direction, Amount
    for (let i = 0; i < Math.min(lines.length, 15); i++) {
      if (lines[i].includes('日期') && lines[i].includes('金额')) {
        headerIdx = i;
        format = 'generic';
        break;
      }
    }
  }

  if (headerIdx < 0) {
    return { format: 'unknown', rows: [], skippedCount: 0 };
  }

  const headers = parseCsvLine(lines[headerIdx]);
  const col = (names: string[]) => {
    for (const n of names) {
      const exact = headers.findIndex((h) => h.trim() === n);
      if (exact >= 0) return exact;
    }
    for (const n of names) {
      const partial = headers.findIndex((h) => h.includes(n));
      if (partial >= 0) return partial;
    }
    return -1;
  };

  const timeIdx = col(['交易时间', '日期']);
  const dirIdx = col(['收/支', '收支', '类型']);
  const amountIdx = col(['金额(元)', '金额']);
  const cpIdx = col(['交易对方', '对方', '商户']);
  const goodsIdx = col(['商品说明', '商品', '备注', '说明']);
  const payIdx = col(['收/付款方式', '支付方式', '账户']);
  const statusIdx = col(['交易状态', '当前状态', '状态']);
  const catIdx = col(['交易分类', '交易类型', '分类']);
  const orderIdx = col(['交易单号', '交易订单号']);

  const rows: ImportedBillRow[] = [];
  let skippedCount = 0;

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i]);
    if (cells.length < 3) continue;

    const status = statusIdx >= 0 ? (cells[statusIdx] || '').trim() : '';
    if (status && /(?:交易关闭|已关闭|支付失败|已撤销|未支付|已全额退款)/.test(status)) {
      skippedCount++;
      continue;
    }

    const dirRaw = dirIdx >= 0 ? (cells[dirIdx] || '').trim() : '';
    const amount = amountIdx >= 0 ? parseAmountValue(cells[amountIdx] || '') : 0;
    if (amount <= 0) {
      skippedCount++;
      continue;
    }

    let type: EntryType = 'expense';
    if (/收入/.test(dirRaw)) {
      type = 'income';
    } else if (/支出/.test(dirRaw)) {
      type = 'expense';
    } else if (dirRaw === '/' || dirRaw === '-' || dirRaw === '' || /不计收支|中性交易|其他/.test(dirRaw)) {
      const textHint = `${cells[catIdx] || ''} ${cells[goodsIdx] || ''} ${cells[cpIdx] || ''}`;
      if (/零钱通|余额宝|提现|充值|还信用卡|信用卡还款|银行卡转|转入|转出/.test(textHint)) {
        type = 'transfer';
      } else {
        skippedCount++;
        continue;
      }
    }

    const date = timeIdx >= 0 ? extractIsoDate(cells[timeIdx] || '') : todayIso();
    const cp = cpIdx >= 0 ? (cells[cpIdx] || '').replace(/^\/$/, '').trim() : '';
    const goods = goodsIdx >= 0 ? (cells[goodsIdx] || '').replace(/^\/$/, '').trim() : '';
    const payMethod = payIdx >= 0 ? (cells[payIdx] || '').replace(/^\/$/, '').trim() : '';
    const rawCat = catIdx >= 0 ? (cells[catIdx] || '').replace(/^\/$/, '').trim() : '';
    const orderId = orderIdx >= 0 ? (cells[orderIdx] || '').replace(/^\/$/, '').trim() : '';

    const combined = `${rawCat} ${cp} ${goods}`.trim();
    const category = guessCategoryFromText(type, combined);

    const noteParts: string[] = [];
    noteParts.push(format === 'wechat' ? '微信账单导入' : format === 'alipay' ? '支付宝账单导入' : '账单导入');
    if (payMethod) noteParts.push(payMethod);
    if (cp) noteParts.push(`对方：${cp}`);
    if (goods && goods !== cp) noteParts.push(goods.slice(0, 60));
    if (orderId) noteParts.push(`单号${orderId.slice(-4)}`);

    const source: Exclude<EntrySource, 'recurring'> =
      format === 'wechat' ? 'wechat' : format === 'alipay' ? 'alipay' : 'csv';

    rows.push({
      type,
      amount,
      category,
      title: category,
      date,
      member,
      scope: 'public',
      ledger,
      source,
      note: noteParts.join(' · ').slice(0, 300),
      rawText: `${date} ${dirRaw} ¥${amount} ${cp} ${goods}`.slice(0, 500),
      confidence: 0.92,
      _dedupKey: orderId ? `order:${orderId.slice(-8)}` : `${date}|${type}|${amount}|${cp.slice(0, 8)}`,
    });
  }

  return { format, rows, skippedCount };
}
