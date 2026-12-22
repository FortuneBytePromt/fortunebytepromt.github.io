// backend/worker.js 單元與整合測試（全部本機替身，不需網路或金鑰）。
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../backend/worker.js';
import { streamInterpretation } from '../src/lib/ai';
import {
  ORIGIN,
  WORKER_URL,
  byteStream,
  createTokenSigner,
  installFetch,
  seededRandom,
  splitBytesRandomly,
  streamOf,
  toSse,
  type FirestoreState,
} from './helpers/workerHarness';

const payload = {
  questionType: '工作',
  question: '該不該接這個 offer？',
  baseLabel: '01_乾為天',
  guaCi: '乾為天：乾，元亨利貞。',
  yaoName: '九三',
  yaoText: '君子終日乾乾，夕惕若厲，无咎。',
  changedJson: '10_天澤履',
  huJson: '01_乾為天',
  fuJson: '01_乾為天',
};

const state: FirestoreState = { dailyLimit: 3, count: 0, patches: [] };
let signer: Awaited<ReturnType<typeof createTokenSigner>>;
let token = '';
let env: Record<string, unknown> = {};
let geminiBody: any = null;
let restore: () => void;

type Run = { model: string; input: any };
function fakeAI(chunks: string[] | (() => ReadableStream<Uint8Array>), opts: { rejectThinkingParam?: boolean } = {}) {
  const runs: Run[] = [];
  return {
    runs,
    async run(model: string, input: any) {
      runs.push({ model, input });
      if (opts.rejectThinkingParam && input.chat_template_kwargs) throw new Error('AiError: unknown field');
      return typeof chunks === 'function' ? chunks() : streamOf(chunks);
    },
  };
}

async function post(body: unknown, e = env) {
  const req = new Request(WORKER_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  const res = await worker.fetch(req, e);
  const isText = res.headers.get('content-type')?.startsWith('text/plain');
  return { res, body: isText ? await res.text() : await res.json() };
}

beforeAll(async () => {
  signer = await createTokenSigner();
  restore = installFetch({
    jwk: signer.jwk,
    state,
    worker,
    env: () => env,
    gemini: (b) => {
      geminiBody = b;
      return streamOf([
        'data: {"candidates":[{"content":{"parts":[{"text":"思考中","thought":true}]}}]}\n',
        'data: {"candidates":[{"content":{"parts":[{"text":"📘 本卦"}]}}]}\n\ndata: {"candidates":[{"con',
        'tent":{"parts":[{"text":"解析完畢"}]}}]}\n',
      ]);
    },
  });
});
afterAll(() => restore?.());
let uidSeq = 0;
beforeEach(async () => {
  // 每個測試用不同使用者：Worker 會在記憶體記住「退還的次數」，不能帶到下一個測試
  token = await signer.sign({ sub: `uid-${++uidSeq}` });
  state.count = 0;
  state.dailyLimit = 3;
  state.patches.length = 0;
  state.rejectWrites = undefined;
});

describe('Workers AI 串流', () => {
  const openaiChunks = [
    'data: {"choices":[{"delta":{"reasoning_content":"先想想"}}]}\n',
    'data: {"choices":[{"delta":{"content":"\\n\\n<thi"}}]}\n',
    'data: {"choices":[{"delta":{"content":"nk>內部推理</th"}}]}\n',
    'data: {"choices":[{"delta":{"content":"ink>📘 本卦解析：乾"}}]}\n\ndata: {"choi',
    'ces":[{"delta":{"content":"為天。"}}]}\n',
    'data: {"choices":[{"delta":{}}],"usage":{"total_tokens":10}}\n',
    'data: [DONE]\n',
  ];

  it('預設使用 gemma-4-26b-a4b-it、關閉思考、過濾 <think> 與 reasoning_content、計次 +1', async () => {
    const ai = fakeAI(openaiChunks);
    env = { AI: ai, ALLOWED_ORIGIN: ORIGIN };
    const { res, body } = await post({ idToken: token, payload });
    expect(res.status).toBe(200);
    expect(body).toBe('📘 本卦解析：乾為天。');
    expect(res.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(ai.runs[0].model).toBe('@cf/google/gemma-4-26b-a4b-it');
    expect(ai.runs[0].input).toMatchObject({
      stream: true,
      max_completion_tokens: 1500,
      chat_template_kwargs: { enable_thinking: false },
    });
    expect(state.patches).toEqual([{ fields: { count: { integerValue: '1' } } }]);
  });

  it('舊式 {response} 格式；第一組參數被拒時改用 max_tokens 重試；可換模型', async () => {
    const ai = fakeAI(['data: {"response":"卦象"}\n', 'data: {"response":"顯示吉"}\n', 'data: [DONE]'], {
      rejectThinkingParam: true,
    });
    env = { AI: ai, WORKERS_AI_MODEL: '@cf/zai-org/glm-4.7-flash' };
    const { res, body } = await post({ idToken: token, payload });
    expect(res.status).toBe(200);
    expect(body).toBe('卦象顯示吉');
    expect(ai.runs).toHaveLength(2);
    expect(ai.runs[1].model).toBe('@cf/zai-org/glm-4.7-flash');
    expect(ai.runs[1].input.max_tokens).toBe(1500);
    expect(ai.runs[1].input.chat_template_kwargs).toBeUndefined();
  });

  it('模型錯誤（例如當日額度用完）→ 502 並退還次數，重試直接抵用；細節只寫進 Worker Logs', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    env = { AI: { run: async () => Promise.reject(new Error('3036: daily free allocation exceeded')) } };
    const { res, body } = await post({ idToken: token, payload });
    expect(res.status).toBe(502);
    expect(body).toEqual({ error: 'LLMError' });
    expect(String(logged.mock.calls.flat().join(' '))).toContain('3036');
    logged.mockRestore();
    // 先扣的那一次在重試時抵用，總共只算 1 次
    env = { AI: fakeAI(['data: {"response":"ok"}\n']) };
    expect((await post({ idToken: token, payload })).res.status).toBe(200);
    expect(state.count).toBe(1);
  });

  it('只有思考內容的串流會正常結束（不會卡住）', async () => {
    env = { AI: fakeAI(['data: {"response":"<think>只有思考', '"}\n', 'data: {"response":"</think>"}\n']) };
    const { res, body } = await post({ idToken: token, payload });
    expect(res.status).toBe(200);
    expect(body).toBe('');
  });

  it('上游第一次只送半行也不會卡住（main 舊版會永久停住）', async () => {
    env = {
      AI: fakeAI(['data: {"choices":[{"delta":{"con', 'tent":"A"}}]}\n', 'data: [DONE]\n']),
    };
    const result = await Promise.race([
      post({ idToken: token, payload }).then((r) => r.body),
      new Promise((r) => setTimeout(() => r('TIMEOUT'), 2000)),
    ]);
    expect(result).toBe('A');
  });
});

describe('串流切段模糊測試（300 種隨機切法）', () => {
  const answers = [
    '📘 本卦解析：乾為天。\n🔄 九三：君子終日乾乾。\n🔮 宜持續努力。\n🧙‍♂️ 總結：自強不息。',
    '數學上 a<b 且 b>c，<thinking> 這個字不是標籤。',
    '結尾剛好是標籤開頭 <thi',
    '多段思考也要清掉：甲乙丙',
  ];
  const wrap = (a: string, i: number) =>
    i === 3 ? '<think>一</think>多段思考也要清掉：甲<think>二</think>乙丙' : `<think>思考 ${i}</think>\n\n${a}`;

  it.each(Array.from({ length: 300 }, (_, s) => [s] as const))('種子 %i', async (seed) => {
    const idx = seed % answers.length;
    const expected = answers[idx];
    const rand = seededRandom(seed + 1000);
    const sse = toSse(wrap(expected, idx), seed % 2 ? 'openai' : 'response', 1 + Math.floor(rand() * 9));
    env = { AI: fakeAI(() => byteStream(splitBytesRandomly(sse, rand, 1 + Math.floor(rand() * 20)))) };
    const { res, body } = await post({ idToken: token, payload });
    expect(res.status).toBe(200);
    expect(body).toBe(expected);
  });
});

describe('Gemini 備案', () => {
  it('新預設模型、略過 thought、限制輸出長度；LLM_PROVIDER 可覆寫 AI binding', async () => {
    env = { AI: fakeAI([]), LLM_PROVIDER: 'gemini', GEMINI_API_KEY: 'test-key' };
    const { res, body } = await post({ idToken: token, payload });
    expect(res.status).toBe(200);
    expect(body).toBe('📘 本卦解析完畢');
    expect(geminiBody.generationConfig.maxOutputTokens).toBe(1500);
    expect((env.AI as ReturnType<typeof fakeAI>).runs).toHaveLength(0);
  });

  it('沒有 AI binding 也沒有 key → 502；缺少的設定記在 Logs，不回傳給用戶端', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    env = {};
    const { res, body } = await post({ idToken: token, payload });
    expect(res.status).toBe(502);
    expect(body).toEqual({ error: 'LLMError' });
    expect(String(logged.mock.calls.flat().join(' '))).toContain('GEMINI_API_KEY not set');
    logged.mockRestore();
  });
});

describe('HTTP 與驗證', () => {
  beforeEach(() => {
    env = { AI: fakeAI(['data: {"response":"ok"}\n']) };
  });

  it('OPTIONS 預檢 → 204 並帶 CORS 標頭', async () => {
    const res = await worker.fetch(new Request(WORKER_URL, { method: 'OPTIONS' }), env);
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-methods')).toContain('POST');
  });

  it('GET → 405；壞 JSON → 400；缺欄位 → 400', async () => {
    expect((await worker.fetch(new Request(WORKER_URL), env)).status).toBe(405);
    expect((await post('{不是 JSON')).res.status).toBe(400);
    expect((await post({ idToken: token })).res.status).toBe(400);
    expect((await post({ payload })).res.status).toBe(400);
    expect((await post({ idToken: 123, payload })).res.status).toBe(400);
  });

  it('請求超過 16 KB → 413，不驗 token、不呼叫模型', async () => {
    const ai = fakeAI(['data: {"response":"ok"}\n']);
    env = { AI: ai };
    const { res, body } = await post({ idToken: token, payload: { ...payload, question: '問'.repeat(6000) } });
    expect(res.status).toBe(413);
    expect(body).toEqual({ error: 'PayloadTooLarge' });
    expect(ai.runs).toHaveLength(0);
  });

  it.each([
    ['問題超過 500 字', { question: 'x'.repeat(501) }, 'question'],
    ['爻辭不是字串', { yaoText: ['陣列'] }, 'yaoText'],
    ['小象過長', { yaoXiang: '象'.repeat(201) }, 'yaoXiang'],
  ])('%s → 400 InvalidPayload，不呼叫模型、不扣次數', async (_name, extra, field) => {
    const ai = fakeAI(['data: {"response":"ok"}\n']);
    env = { AI: ai };
    const { res, body } = await post({ idToken: token, payload: { ...payload, ...extra } });
    expect(res.status).toBe(400);
    expect(body).toEqual({ error: 'InvalidPayload', field });
    expect(ai.runs).toHaveLength(0);
    expect(state.patches).toHaveLength(0);
  });

  it('token 驗證失敗不回傳原因（原因只記在 Logs）', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { res, body } = await post({ idToken: 'x.y.z', payload });
    expect(res.status).toBe(401);
    expect(body).toEqual({ error: 'Unauthorized' });
    expect(warned).toHaveBeenCalled();
    warned.mockRestore();
  });

  it.each([
    ['別的 Firebase 專案', { aud: 'other-project' }],
    ['錯誤的簽發者', { iss: 'https://evil.example' }],
    ['已過期', { exp: Math.floor(Date.now() / 1000) - 10 }],
    ['沒有 uid', { sub: '' }],
  ])('token %s → 401', async (_name, claims) => {
    const { res, body } = await post({ idToken: await signer.sign(claims), payload });
    expect(res.status).toBe(401);
    expect(body.error).toBe('Unauthorized');
  });

  it('用別把金鑰簽的 token → 401；格式錯誤 → 401', async () => {
    const other = await createTokenSigner();
    expect((await post({ idToken: await other.sign(), payload })).res.status).toBe(401);
    expect((await post({ idToken: 'abc.def', payload })).res.status).toBe(401);
  });

  it('達每日上限 → 429，不呼叫模型', async () => {
    const ai = fakeAI(['data: {"response":"ok"}\n']);
    env = { AI: ai };
    state.count = 3;
    const { res, body } = await post({ idToken: token, payload });
    expect(res.status).toBe(429);
    expect(body).toMatchObject({ error: 'DailyLimitReached', limit: 3 });
    expect(ai.runs).toHaveLength(0);
  });
});

describe('每日次數不能用並發繞過', () => {
  it('同時 30 個請求：呼叫模型的次數等於扣掉的次數，且不超過上限', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ai = fakeAI(['data: {"response":"ok"}\n']);
    env = { AI: ai };
    const all = await Promise.all(Array.from({ length: 30 }, () => post({ idToken: token, payload })));
    const ok = all.filter((r) => r.res.status === 200).length;
    expect(ok).toBeGreaterThan(0);
    expect(ok).toBeLessThanOrEqual(state.dailyLimit);
    expect(ai.runs).toHaveLength(ok);
    expect(state.count).toBe(ok);
    expect(all.every((r) => [200, 429, 503].includes(r.res.status))).toBe(true);
    warned.mockRestore();
  });

  it.each([
    [403, 503],
    [500, 500],
  ])('扣次數一直回 %i → %i，不呼叫模型', async (reject, expected) => {
    const mutes = [vi.spyOn(console, 'warn'), vi.spyOn(console, 'error')].map((m) => m.mockImplementation(() => {}));
    const ai = fakeAI(['data: {"response":"ok"}\n']);
    env = { AI: ai };
    state.rejectWrites = reject;
    expect((await post({ idToken: token, payload })).res.status).toBe(expected);
    expect(ai.runs).toHaveLength(0);
    mutes.forEach((m) => m.mockRestore());
  });
});

describe('前端 streamInterpretation 與 Worker 的錯誤對應', () => {
  it('串流途中斷線：回報 network 並交還已收到的文字', async () => {
    let n = 0;
    const broken = () =>
      new ReadableStream<Uint8Array>({
        pull(c) {
          if (n++ === 0) c.enqueue(new TextEncoder().encode('data: {"response":"前半段"}\n'));
          else c.error(new TypeError('network error'));
        },
      });
    env = { AI: fakeAI(broken) };
    expect(await streamInterpretation(WORKER_URL, token, payload, () => {})).toEqual({
      ok: false,
      reason: 'network',
      text: '前半段',
    });
  });

  it('成功時逐步回報並回傳全文', async () => {
    env = { AI: fakeAI(['data: {"response":"第一段"}\n', 'data: {"response":"第二段"}\n']) };
    const seen: string[] = [];
    const r = await streamInterpretation(WORKER_URL, token, payload, (t) => seen.push(t));
    expect(r).toEqual({ ok: true, text: '第一段第二段' });
    expect(seen.at(-1)).toBe('第一段第二段');
  });

  it('429 → limit、401 → unauthorized、502 → server', async () => {
    env = { AI: fakeAI(['data: {"response":"ok"}\n']) };
    state.count = 3;
    expect(await streamInterpretation(WORKER_URL, token, payload, () => {})).toMatchObject({ ok: false, reason: 'limit' });
    state.count = 0;
    expect(await streamInterpretation(WORKER_URL, 'bad.token.x', payload, () => {})).toMatchObject({
      ok: false,
      reason: 'unauthorized',
    });
    env = {};
    expect(await streamInterpretation(WORKER_URL, token, payload, () => {})).toMatchObject({ ok: false, reason: 'server' });
  });
});
