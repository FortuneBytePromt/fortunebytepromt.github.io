// 真實模型抽樣測試：用 Cloudflare REST API 讓 backend/worker.js 呼叫真的 Workers AI 模型，
// 檢查輸出是繁體中文、沒有思考過程、四段格式齊全。只有 Firebase 驗證與 Firestore 計次是替身。
//
// 沒設定環境變數時整組自動略過，`npm test` 不受影響。執行方式見 tests/live/README.md：
//   CF_ACCOUNT_ID=... CF_API_TOKEN=... npm run test:live
// 可選：AI_LIVE_COUNT（抽樣組數，預設 8，上限 384）、AI_LIVE_MODEL（換模型）、
//       AI_LIVE_PROVIDER=gemini 搭配 GEMINI_API_KEY（改測 Gemini）。
// 每組約消耗 30–60 Neurons（免費額度每日 10,000），384 組全跑約 1.2–2.3 萬，會超過單日免費額度。
import { mkdirSync, writeFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import golden from '../fixtures/legacy-golden.json';
import worker from '../../backend/worker.js';
import { castByNumbers } from '../../src/lib/iching';
import { workerPayload } from '../../src/lib/prompt';
import { streamInterpretation } from '../../src/lib/ai';
import { QUESTION_TYPES } from '../../src/config';
import { ORIGIN, WORKER_URL, createTokenSigner, installFetch, type FirestoreState } from '../helpers/workerHarness';

const { CF_ACCOUNT_ID, CF_API_TOKEN, GEMINI_API_KEY } = process.env;
const provider = process.env.AI_LIVE_PROVIDER === 'gemini' ? 'gemini' : 'workers-ai';
const enabled = provider === 'gemini' ? Boolean(GEMINI_API_KEY) : Boolean(CF_ACCOUNT_ID && CF_API_TOKEN);
const count = Math.min(384, Math.max(1, Number(process.env.AI_LIVE_COUNT) || 8));
// 使用者等太久就算失敗：第一個字超過 10 秒，或整篇超過 60 秒
const MAX_TTFT_MS = 10_000;
const MAX_TOTAL_MS = 60_000;

// 只有簡體才用的常見字（不含「无」：《易經》經文本來就寫「无咎」）
const SIMPLIFIED_ONLY = [
  ...'们这说时国为对会过还没从让发现问题关应该经爱见长门东书马头实点总认识计划业学习写间运气财帮动态显变断专际处虑权极灵验确证难选择师顺欢乐觉观势虽两当进远达务职场绝结给续统维网项预测页',
];
const QUESTIONS = [
  '我該不該接受這個新的工作機會？',
  '我主動聯絡他，會有好結果嗎？',
  '最近睡不好，要調整作息嗎？',
  '這個月適合談加薪嗎？',
  '下個月的考試能順利通過嗎？',
  '要不要搬回家跟父母住？',
  '這個副業計畫值得開始嗎？',
];

type Row = {
  label: string;
  base: string;
  yao: string;
  ms: number;
  ttftMs: number | null;
  chars: number;
  warnings: string[];
  ok: boolean;
  problems: string[];
  text: string;
};
const rows: Row[] = [];
let rawSample = '';
let lastError = '';
let token = '';
let restore: () => void;
const state: FirestoreState = { dailyLimit: 1_000_000, count: 0, patches: [] };

// 用 REST API 模擬 Workers AI binding：env.AI.run(model, input) → POST /ai/run/{model}
const restAI = {
  async run(model: string, input: unknown) {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/ai/run/${model}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${CF_API_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok || !res.body) {
      lastError = `Cloudflare ${res.status}: ${(await res.text()).slice(0, 200)}`;
      throw new Error(lastError);
    }
    if (rawSample) return res.body;
    // 第一次呼叫保留一份原始 SSE，報告裡用來確認真實串流格式
    const [a, b] = res.body.tee();
    new Response(b).text().then((t) => (rawSample = t.slice(0, 3000)));
    return a;
  },
};

const env: Record<string, unknown> =
  provider === 'gemini'
    ? { LLM_PROVIDER: 'gemini', GEMINI_API_KEY, GEMINI_MODEL: process.env.AI_LIVE_MODEL, ALLOWED_ORIGIN: ORIGIN }
    : { AI: restAI, WORKERS_AI_MODEL: process.env.AI_LIVE_MODEL, ALLOWED_ORIGIN: ORIGIN };

// 步長 67 與 384 互質：前幾組的本卦與變爻都不重複，AI_LIVE_COUNT=384 時剛好每組跑一次
const picks = Array.from({ length: count }, (_, k) => (k * 67) % 384);
const cases = picks.map((i) => ({ i, n: (golden as unknown as { n: [number, number, number] }[])[i].n }));

describe.skipIf(!enabled)(`真實模型抽樣（${provider}，${count} 組）`, () => {
  beforeAll(async () => {
    const signer = await createTokenSigner();
    token = await signer.sign();
    restore = installFetch({
      jwk: signer.jwk,
      state,
      worker,
      env: () => env,
      passthrough: (url) => url.startsWith('https://api.cloudflare.com/') || url.includes('generativelanguage.googleapis.com'),
    });
  });

  afterAll(() => {
    restore?.();
    const model =
      provider === 'gemini'
        ? process.env.AI_LIVE_MODEL || 'Worker 預設 Gemini 模型'
        : process.env.AI_LIVE_MODEL || 'Worker 預設模型（實際名稱見下方原始串流的 model 欄位）';
    const passed = rows.filter((r) => r.ok).length;
    const avgMs = Math.round(rows.reduce((a, r) => a + r.ms, 0) / Math.max(1, rows.length));
    const ttfts = rows.map((r) => r.ttftMs).filter((x): x is number => x !== null);
    const avgTtft = Math.round(ttfts.reduce((a, b) => a + b, 0) / Math.max(1, ttfts.length));
    const speed = `平均首字 ${(avgTtft / 1000).toFixed(1)} 秒、平均完成 ${(avgMs / 1000).toFixed(1)} 秒`;
    const lines = [
      `# AI 解卦真實模型抽樣報告`,
      '',
      `- 時間：${new Date().toISOString()}`,
      `- 供應商／模型：${provider} / ${model}`,
      `- 結果：${passed} / ${rows.length} 組通過；${speed}`,
      `- 速度門檻：首字 ≤ ${MAX_TTFT_MS / 1000} 秒、完成 ≤ ${MAX_TOTAL_MS / 1000} 秒`,
      '',
      '| 組合 | 本卦 | 變爻 | 首字秒數 | 完成秒數 | 字數 | 結果 | 提醒 |',
      '|---|---|---|---|---|---|---|---|',
      ...rows.map(
        (r) =>
          `| ${r.label} | ${r.base} | ${r.yao} | ${r.ttftMs === null ? '—' : (r.ttftMs / 1000).toFixed(1)} | ${(r.ms / 1000).toFixed(1)} | ${r.chars} | ${r.ok ? '✅' : '❌ ' + r.problems.join('；')} | ${r.warnings.join('；')} |`,
      ),
      '',
      ...(rawSample ? ['## 原始串流樣本（第一組前 3000 字元）', '', '```text', rawSample, '```', ''] : []),
      '## 完整輸出',
      '',
      ...rows.flatMap((r) => [`### ${r.label}　${r.base} ${r.yao}`, '', r.text || '（無輸出）', '']),
    ];
    mkdirSync('.ai-live', { recursive: true });
    const file = `.ai-live/report-${new Date().toISOString().replace(/[:.]/g, '-')}.md`;
    writeFileSync(file, lines.join('\n'));
    console.log(`\n${passed} / ${rows.length} 組通過；${speed}。完整報告：${file}\n`);
  });

  it.each(cases.map((c) => [c.n.join(','), c] as const))(
    '%s',
    async (label, c) => {
      const r = castByNumbers(...c.n);
      const questionType = QUESTION_TYPES[c.i % QUESTION_TYPES.length];
      const question = QUESTIONS[c.i % QUESTIONS.length];
      const t0 = Date.now();
      let ttftMs: number | null = null;
      lastError = '';
      const res = await streamInterpretation(WORKER_URL, token, workerPayload(r, questionType, question), () => {
        if (ttftMs === null) ttftMs = Date.now() - t0;
      });
      const ms = Date.now() - t0;
      const text = res.ok ? res.text : '';
      const problems: string[] = [];
      if (!res.ok) problems.push(`請求失敗 ${res.reason}${res.status ? ' ' + res.status : ''}${lastError ? `（${lastError.replace(/\|/g, '/')}）` : ''}`);
      if (res.ok && text.trim().length < 80) problems.push(`內容太短（${text.trim().length} 字）`);
      if (/<\/?think>/i.test(text)) problems.push('出現 <think> 思考段落');
      const simp = [...new Set([...text].filter((ch) => SIMPLIFIED_ONLY.includes(ch)))];
      if (simp.length) problems.push(`出現簡體字：${simp.join('')}`);
      for (const mark of ['📘', '🔄', '🔮', '🧙']) if (res.ok && !text.includes(mark)) problems.push(`缺少「${mark}」段落`);
      if (res.ok && ttftMs !== null && ttftMs > MAX_TTFT_MS) problems.push(`首字太慢（${(ttftMs / 1000).toFixed(1)} 秒）`);
      if (res.ok && ms > MAX_TOTAL_MS) problems.push(`完成太慢（${(ms / 1000).toFixed(1)} 秒）`);
      // 前端會用 cleanAiText 清掉 Markdown，所以只列為提醒
      const warnings = /\*\*|^#{1,6}\s|^\s*[*-]\s/m.test(text) ? ['含 Markdown 符號（前端會清除）'] : [];
      rows.push({ label, base: r.base.name, yao: r.yao.pos, ms, ttftMs, chars: text.length, ok: problems.length === 0, problems, warnings, text });
      expect(problems).toEqual([]);
    },
    300_000,
  );
});
