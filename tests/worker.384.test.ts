// 384 組（64 卦 × 6 爻）全流程測試：起卦 → 前端 workerPayload → 前端 streamInterpretation
// → backend/worker.js（驗 token、計次、組提示詞、呼叫模型、解析串流）→ 回到前端的文字。
// 模型用替身：依卦象產生一段固定答案，外面包 <think> 思考段落，再把 SSE 依 UTF-8 位元組隨機切段
// （會切在中文字、emoji、JSON、data: 行與 <think> 標籤中間）。每組的亂數種子固定，失敗可重現。
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import golden from './fixtures/legacy-golden.json';
import worker from '../backend/worker.js';
import { castByNumbers, type Reading } from '../src/lib/iching';
import { workerPayload } from '../src/lib/prompt';
import { streamInterpretation } from '../src/lib/ai';
import { QUESTION_TYPES } from '../src/config';
import {
  ORIGIN,
  WORKER_URL,
  byteStream,
  createTokenSigner,
  installFetch,
  seededRandom,
  splitBytesRandomly,
  toSse,
  type FirestoreState,
} from './helpers/workerHarness';

type Case = { n: [number, number, number] };
const cases = (golden as unknown as Case[]).map((c, i) => ({ i, n: c.n }));

/** 替身模型要回的答案（不含思考段落）；用卦象資料組成，才能驗證每組都對得上 */
function fakeAnswer(r: Reading): string {
  return [
    `📘 本卦解析：${r.base.name}。`,
    `🔄 爻辭白話：${r.yao.pos}「${r.yao.text}」`,
    `🔮 回答問題：之卦${r.changed.name}，互卦${r.hu.name}，覆卦${r.fu.name}。`,
    '🧙‍♂️ 總結與建議：保持中正，循序而行。',
  ].join('\n');
}

const VALID_POS = /^(初九|初六|九二|六二|九三|六三|九四|六四|九五|六五|上九|上六)$/;
// Workers AI 免費額度估算用（官方 pricing 頁：gemma-4-26b-a4b-it 每百萬 token 9,091 / 27,273 Neurons；
// 實測一篇解卦約輸出 1,000–1,100 tokens）
const NEURONS_PER_M_IN = 9091;
const NEURONS_PER_M_OUT = 27273;
const MAX_OUTPUT_TOKENS = 1500;

const state: FirestoreState = { dailyLimit: 1_000_000, count: 0, patches: [] };
let token = '';
let restore: () => void;
let current: { input?: any; sse: Uint8Array[] } = { sse: [] };
const promptChars: number[] = [];
const seenBase = new Set<string>();
const seenPair = new Set<string>();

const env = {
  ALLOWED_ORIGIN: ORIGIN,
  AI: {
    async run(_model: string, input: unknown) {
      current.input = input;
      return byteStream(current.sse);
    },
  },
};

beforeAll(async () => {
  const signer = await createTokenSigner();
  token = await signer.sign();
  restore = installFetch({ jwk: signer.jwk, state, worker, env: () => env });
});
afterAll(() => restore?.());

describe('384 組卦象經 Worker 全流程都能正常產生解卦', () => {
  it('涵蓋 384 組', () => expect(cases).toHaveLength(384));

  it.each(cases.map((c) => [c.n.join(','), c] as const))('%s', async (_label, c) => {
    const r = castByNumbers(...c.n);
    seenBase.add(r.base.key);
    seenPair.add(`${r.base.key}/${r.yao.pos}`);

    // 卦象資料本身完整
    expect(r.base.guaci.trim()).not.toBe('');
    expect(r.yao.text.trim()).not.toBe('');
    expect(r.yao.pos).toMatch(VALID_POS);
    expect(r.yao.pos.startsWith('初')).toBe(r.changeIndex === 0);
    expect(r.yao.pos.startsWith('上')).toBe(r.changeIndex === 5);

    const questionType = QUESTION_TYPES[c.i % QUESTION_TYPES.length];
    const question = `第 ${c.i + 1} 組測試問題：這件事該怎麼做？`;
    const answer = fakeAnswer(r);
    const rand = seededRandom(c.i + 1);
    const format = c.i % 2 ? 'openai' : 'response';
    current = { sse: splitBytesRandomly(toSse(`<think>先分析${r.base.name}的卦象……</think>\n\n${answer}`, format), rand) };

    const chunks: string[] = [];
    const res = await streamInterpretation(WORKER_URL, token, workerPayload(r, questionType, question), (t) => chunks.push(t));

    // 前端拿到的就是乾淨的答案：沒有思考段落、沒有亂碼、沒有遺失或重複
    expect(res).toEqual({ ok: true, text: answer });
    expect(chunks.length).toBeGreaterThan(0);
    for (let k = 1; k < chunks.length; k++) expect(chunks[k].startsWith(chunks[k - 1])).toBe(true);
    expect(chunks.at(-1)).toBe(answer);

    // 送進模型的提示詞：卦辭、爻辭、之互覆卦都是這一組的原文，沒有漏欄位
    const input = current.input;
    expect(input.stream).toBe(true);
    const [sys, user] = input.messages;
    expect(sys.role).toBe('system');
    expect(sys.content).toContain('台灣繁體中文');
    expect(user.role).toBe('user');
    expect(user.content).toContain(`「${questionType}」`);
    expect(user.content).toContain(question);
    expect(user.content).toContain(`卦辭：${r.base.guaci}`);
    expect(user.content).toContain(`爻辭：${r.base.key} ${r.yao.pos} ${r.yao.text}\n小象：${r.yao.xiang}`);
    expect(sys.content).toContain('小象');
    expect(user.content).toContain(`之卦：${r.changed.key}`);
    expect(user.content).toContain(`互卦：${r.hu.key}`);
    expect(user.content).toContain(`覆卦：${r.fu.key}`);
    expect(user.content).not.toMatch(/undefined|null|NaN|\[object/);
    promptChars.push(sys.content.length + user.content.length);
  });

  it('64 卦都出現過、384 組（卦 × 變爻）互不重複', () => {
    expect(seenBase.size).toBe(64);
    expect(seenPair.size).toBe(384);
  });

  it('每組都成功遞增一次後端計次', () => {
    expect(state.patches).toHaveLength(384);
  });

  it('提示詞長度與 Workers AI 免費額度估算', () => {
    const max = Math.max(...promptChars);
    const min = Math.min(...promptChars);
    const avg = Math.round(promptChars.reduce((a, b) => a + b, 0) / promptChars.length);
    // 中文約 1 字 ≈ 1 token 以內，用字數當 token 上限估算（偏保守）
    const worstNeurons = (max * NEURONS_PER_M_IN + MAX_OUTPUT_TOKENS * NEURONS_PER_M_OUT) / 1e6;
    const typicalNeurons = (avg * NEURONS_PER_M_IN + 1100 * NEURONS_PER_M_OUT) / 1e6;
    console.log(
      `[提示詞] 最短 ${min} 字、平均 ${avg} 字、最長 ${max} 字\n` +
        `[額度估算] 一般回答（約 1,100 tokens）≈ ${typicalNeurons.toFixed(1)} Neurons → 每日約 ${Math.floor(10000 / typicalNeurons)} 次；` +
        `最壞（輸出滿 ${MAX_OUTPUT_TOKENS} tokens）≈ ${worstNeurons.toFixed(1)} Neurons → 每日至少 ${Math.floor(10000 / worstNeurons)} 次`,
    );
    expect(max).toBeLessThan(2000); // 遠小於模型上下文，也不會吃掉太多額度
    expect(Math.floor(10000 / worstNeurons)).toBeGreaterThanOrEqual(150);
  });
});
