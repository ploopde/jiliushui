import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const EXPENSE_CATEGORIES = [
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
];

const INCOME_CATEGORIES = [
  '工资薪金',
  '经营副业',
  '投资理财',
  '补贴报销',
  '人情礼金',
  '租金收入',
  '咨询讲课收入',
  '其他收入',
];

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('缺少 GEMINI_API_KEY 配置，请在 Settings > Secrets 中确认密钥已启用。');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getFriendlyGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) {
    return { status: 503, message: raw };
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return { status: 403, message: '智能识别服务授权失败，请检查 Settings > Secrets 中的 API 密钥配置。' };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return { status: 429, message: '智能识别请求过于频繁或额度已达上限，请稍后再试。' };
  }
  return { status: 500, message: `智能处理失败：${raw.slice(0, 160)}` };
}

function extractTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeDate(val: unknown, fallback: string): string {
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function normalizeCategory(type: 'income' | 'expense', category: unknown): string {
  const list = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  if (typeof category === 'string' && list.includes(category.trim())) {
    return category.trim();
  }
  return type === 'income' ? '其他收入' : '其他支出';
}

function normalizeSource(source: unknown): 'wechat' | 'alipay' | 'sms' | 'bank' | 'receipt' {
  const allowed = ['wechat', 'alipay', 'sms', 'bank', 'receipt'];
  if (typeof source === 'string' && allowed.includes(source.trim())) {
    return source.trim() as 'wechat' | 'alipay' | 'sms' | 'bank' | 'receipt';
  }
  return 'sms';
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/parse-notification', async (req, res) => {
    try {
      const body = req.body ?? {};
      const text = typeof body.text === 'string' ? body.text.trim().slice(0, 6000) : '';
      const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const imageMimeType = typeof body.imageMimeType === 'string' ? body.imageMimeType.trim() : 'image/jpeg';
      const today = normalizeDate(body.today, extractTodayIso());
      const allowedMembers: string[] = Array.isArray(body.members)
        ? body.members.filter((m: unknown): m is string => typeof m === 'string' && m.trim().length > 0).slice(0, 10)
        : ['公账'];

      if (!text && !imageBase64) {
        res.status(400).json({ error: '请粘贴至少一条微信/支付宝/短信/银行通知，或上传小票/账单截图。' });
        return;
      }

      const ai = getGeminiClient();

      const systemInstruction = [
        '你是中国家庭流水账本的智能账单解析助手。',
        `今天日期是 ${today}。若文本或图片中没有明确年份，请按最近合理年份补全 YYYY-MM-DD（若只有月日且晚于今天，例如今天是1月初而账单写12月31日，务必归为上一年）；没有日期则填 ${today}。`,
        `支出类别只能从以下选择：${EXPENSE_CATEGORIES.join('、')}。`,
        `收入类别只能从以下选择：${INCOME_CATEGORIES.join('、')}。`,
        `来源 source 只能从以下选择：wechat（微信）、alipay（支付宝）、sms（短信）、bank（银行通知）、receipt（小票/截图）。`,
        `成员建议 memberSuggestion 可从以下选择（不确定时选第一个）：${allowedMembers.join('、')}。`,
        '请准确识别每一笔真实发生的收入或支出，过滤掉验证码、广告、纯余额查询等非收支信息。',
        '若同时存在同一笔交易的银行 App 动账提醒与银行短信通知，优先以信息更完整的银行 App 动账提醒为准，不要重复提取同一笔。',
        '若银行动账提醒中包含“对方账户/对方户名/交易对方”等字段，请仅提取对方单位或姓名（去除后面的账号数字、星号和尾号），以“对方：单位名”的格式写入备注 note，并在 note 中保留银行来源。',
        '每条结果都要保留简短原始摘要 rawText（不超过120字）、清晰的事项 title（不超过20字）、以及帮助记账人核实的简短备注 note。',
      ].join('\n');

      const inputBlocks: Array<
        { type: 'image'; mime_type: string; data: string } | { type: 'text'; text: string }
      > = [];

      if (imageBase64) {
        inputBlocks.push({
          type: 'image',
          mime_type: ['image/png', 'image/jpeg', 'image/webp'].includes(imageMimeType)
            ? imageMimeType
            : 'image/jpeg',
          data: imageBase64,
        });
      }

      const userPrompt = text
        ? `请解析以下通知/账单内容，提取所有收支记录（JSON 数组）：\n\n${text}`
        : '请识别这张小票或支付截图中的收支记录，提取为 JSON 数组。';

      inputBlocks.push({ type: 'text', text: userPrompt });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: inputBlocks,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                type: { type: 'string', enum: ['income', 'expense'] },
                amount: { type: 'number' },
                category: { type: 'string' },
                title: { type: 'string' },
                date: { type: 'string' },
                source: { type: 'string', enum: ['wechat', 'alipay', 'sms', 'bank', 'receipt'] },
                note: { type: 'string' },
                rawText: { type: 'string' },
                confidence: { type: 'number' },
                memberSuggestion: { type: 'string' },
              },
              required: ['type', 'amount', 'category', 'title', 'date', 'source', 'note', 'rawText', 'confidence'],
            },
          },
        },
      });

      const rawJson = interaction.output_text?.trim() || '[]';
      let parsed: unknown = [];
      try {
        parsed = JSON.parse(rawJson);
      } catch {
        parsed = [];
      }

      const items = (Array.isArray(parsed) ? parsed : [])
        .slice(0, 20)
        .map((row: Record<string, unknown>) => {
          const type: 'income' | 'expense' = row.type === 'income' ? 'income' : 'expense';
          const num = Number(row.amount);
          if (!Number.isFinite(num) || num <= 0) return null;
          const amount = Math.round(Math.min(num, 100000000) * 100) / 100;
          const conf = Number(row.confidence);
          const confidence = Number.isFinite(conf) ? Math.max(0, Math.min(1, Math.round(conf * 100) / 100)) : 0.85;
          const memberCandidate = typeof row.memberSuggestion === 'string' ? row.memberSuggestion.trim() : '';
          const category = normalizeCategory(type, row.category);
          const rawTitle = String(row.title || '').trim();
          const rawNote = String(row.note || '').trim();
          const mergedNote =
            rawTitle && rawTitle !== category && !rawNote.includes(rawTitle)
              ? [rawTitle, rawNote].filter(Boolean).join(' · ')
              : rawNote;
          return {
            type,
            amount,
            category,
            title: category,
            date: normalizeDate(row.date, today),
            source: imageBase64 && !text ? 'receipt' : normalizeSource(row.source),
            note: mergedNote.slice(0, 300),
            rawText: String(row.rawText || text.slice(0, 120)).trim().slice(0, 600),
            confidence,
            member: allowedMembers.includes(memberCandidate) ? memberCandidate : allowedMembers[0] || '公账',
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      res.json({ items });
    } catch (err) {
      const friendly = getFriendlyGeminiError(err);
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  app.post('/api/analyze-period', async (req, res) => {
    try {
      const body = req.body ?? {};
      const periodLabel = String(body.periodLabel || '').trim().slice(0, 40);
      const periodType = ['quarter', 'half', 'year'].includes(body.periodType) ? body.periodType : 'quarter';
      const familyTypeLabel = String(body.familyTypeLabel || '家庭').trim().slice(0, 20);
      const incomeTotal = Number(body.incomeTotal) || 0;
      const expenseTotal = Number(body.expenseTotal) || 0;
      const netSavings = Number(body.netSavings) || 0;
      const prevIncome = Number(body.prevIncome) || 0;
      const prevExpense = Number(body.prevExpense) || 0;

      if (!periodLabel) {
        res.status(400).json({ error: '缺少统计周期信息。' });
        return;
      }

      const ai = getGeminiClient();

      const periodTypeCn =
        periodType === 'year' ? '全年总结' : periodType === 'half' ? '半年小结' : '季度分析';

      const promptPayload = JSON.stringify({
        periodLabel,
        periodType: periodTypeCn,
        familyType: familyTypeLabel,
        incomeTotal,
        expenseTotal,
        netSavings,
        savingsRate: incomeTotal > 0 ? `${(((incomeTotal - expenseTotal) / incomeTotal) * 100).toFixed(1)}%` : '0%',
        prevIncome,
        prevExpense,
        topExpenseCategories: Array.isArray(body.topExpenseCategories) ? body.topExpenseCategories.slice(0, 8) : [],
        topIncomeCategories: Array.isArray(body.topIncomeCategories) ? body.topIncomeCategories.slice(0, 6) : [],
        memberBreakdown: Array.isArray(body.memberBreakdown) ? body.memberBreakdown.slice(0, 6) : [],
        monthlySeries: Array.isArray(body.monthlySeries) ? body.monthlySeries.slice(0, 12) : [],
        notableNotes: Array.isArray(body.notableNotes) ? body.notableNotes.slice(0, 10) : [],
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `请根据以下中国家庭的真实流水汇总数据，撰写一份实用、温和、接地气的${periodTypeCn}：\n\n${promptPayload}`,
        system_instruction: [
          '你是一位懂中国家庭生活的贴心账本顾问，专门为家庭主妇、年轻夫妻和有娃家庭做清晰易懂的流水复盘。',
          '请用平实温暖的中文表达，不要使用晦涩金融术语，不要夸大焦虑。',
          '结合收入来源、支出大头、环比变化和备注亮点给出客观观察和 3 条可执行的小建议。',
          '输出严格符合 JSON Schema：headline（不超过32字）、overview（120-240字）、highlights（3-4条短句）、suggestions（3条具体建议）。',
        ].join('\n'),
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              headline: { type: 'string' },
              overview: { type: 'string' },
              highlights: {
                type: 'array',
                items: { type: 'string' },
              },
              suggestions: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: ['headline', 'overview', 'highlights', 'suggestions'],
          },
        },
      });

      const rawJson = interaction.output_text?.trim() || '{}';
      const data = JSON.parse(rawJson) as Record<string, unknown>;

      res.json({
        headline: String(data.headline || `${periodLabel}${periodTypeCn}`).trim().slice(0, 120),
        overview: String(data.overview || '本周期收支记录已汇总完成，建议持续关注固定开支与弹性支出比例。')
          .trim()
          .slice(0, 600),
        highlights: (Array.isArray(data.highlights) ? data.highlights : [])
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .slice(0, 6)
          .map((x) => x.trim().slice(0, 120)),
        suggestions: (Array.isArray(data.suggestions) ? data.suggestions : [])
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .slice(0, 6)
          .map((x) => x.trim().slice(0, 120)),
      });
    } catch (err) {
      const friendly = getFriendlyGeminiError(err);
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('App build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`家流水 server listening on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
