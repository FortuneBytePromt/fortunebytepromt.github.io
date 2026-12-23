// 大衍起卦：蓍草機率、變卦、斷法、紀錄還原。
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import worker from '../backend/worker.js';
import {
  castLine,
  dayanReading,
  judge,
  movingLabel,
  numberFromCoins,
  randomInt,
  readingFromLabel,
  type LineNumber,
} from '../src/lib/dayan';
import { HEXAGRAMS, castByNumbers, linesOf } from '../src/lib/iching';
import { buildDayanPrompt, dayanPayload } from '../src/lib/prompt';
import { streamInterpretation } from '../src/lib/ai';
import {
  ORIGIN,
  WORKER_URL,
  createTokenSigner,
  installFetch,
  seededRandom,
  streamOf,
  toSse,
  type FirestoreState,
} from './helpers/workerHarness';

const NUMS: LineNumber[] = [6, 7, 8, 9];
/** 全部 4096 種（64 卦 × 64 種變法） */
const ALL = Array.from({ length: 4096 }, (_, n) =>
  dayanReading(Array.from({ length: 6 }, (_, i) => NUMS[(n >> (i * 2)) & 3])),
);

/** 由「卦名、變爻位置（1–6）」起卦 */
function cast(num: number, moving: number[]) {
  const label = moving.length ? moving.map((m) => HEXAGRAMS[num - 1].yao[m - 1].pos).join('、') : '不變';
  return readingFromLabel(num, label)!;
}

describe('蓍草起卦', () => {
  it('三變後只會剩 24、28、32、36 根，第一變拿掉 5 或 9 根，後兩變拿掉 4 或 8 根', () => {
    const rng = seededRandom(1);
    for (let i = 0; i < 3000; i++) {
      const { number, remains } = castLine(rng);
      expect([44, 40]).toContain(remains[0]);
      expect([4, 8]).toContain(remains[0] - remains[1]);
      expect([4, 8]).toContain(remains[1] - remains[2]);
      expect(remains[2]).toBe(number * 4);
    }
  });

  it('機率符合傳統算法：6、7、8、9 為 1/16、5/16、7/16、3/16', () => {
    const rng = seededRandom(20261223);
    const N = 160_000;
    const count: Record<number, number> = { 6: 0, 7: 0, 8: 0, 9: 0 };
    for (let i = 0; i < N; i++) count[castLine(rng).number]++;
    expect(count[6] / N).toBeCloseTo(1 / 16, 2);
    expect(count[7] / N).toBeCloseTo(5 / 16, 2);
    expect(count[8] / N).toBeCloseTo(7 / 16, 2);
    expect(count[9] / N).toBeCloseTo(3 / 16, 2);
  });

  it('不給亂數時用加密亂數，結果在範圍內', () => {
    for (let i = 0; i < 200; i++) expect(NUMS).toContain(castLine().number);
    expect(new Set(Array.from({ length: 300 }, () => randomInt(4)))).toEqual(new Set([0, 1, 2, 3]));
  });

  it('銅錢：三字 6、一背 7、兩背 8、三背 9', () => {
    expect([0, 1, 2, 3].map(numberFromCoins)).toEqual([6, 7, 8, 9]);
  });
});

describe('成卦', () => {
  it('4096 種涵蓋每一組「本卦 → 之卦」', () => {
    expect(new Set(ALL.map((r) => `${r.base.num}-${r.changed.num}`)).size).toBe(4096);
  });

  it('之卦與本卦不同的爻，剛好就是變爻', () => {
    for (const r of ALL) {
      const [a, b] = [linesOf(r.base.num), linesOf(r.changed.num)];
      expect([0, 1, 2, 3, 4, 5].filter((i) => a[i] !== b[i])).toEqual(r.moving);
    }
  });

  it('只動一爻時，本卦、之卦、互卦、覆卦都和數字卦相同', () => {
    for (let lower = 1; lower <= 8; lower++)
      for (let upper = 1; upper <= 8; upper++)
        for (let c = 1; c <= 6; c++) {
          const n = castByNumbers(lower, upper, c);
          const r = cast(n.base.num, [c]);
          expect([r.base.num, r.changed.num, r.hu.num, r.fu.num]).toEqual([n.base.num, n.changed.num, n.hu.num, n.fu.num]);
        }
  });

  it('變爻標示可以還原成同一卦；對不上的標示回傳 null', () => {
    for (const r of ALL) expect(readingFromLabel(r.base.num, movingLabel(r))).toEqual(r);
    expect(readingFromLabel(1, '初六')).toBeNull();
    expect(readingFromLabel(1, '')).toBeNull();
  });

  it('輸入不是六個 6–9 時丟出錯誤', () => {
    expect(() => dayanReading([7, 7, 7])).toThrow();
    expect(() => dayanReading([7, 7, 7, 7, 7, 5 as LineNumber])).toThrow();
  });
});

describe('斷法', () => {
  const where = (r: ReturnType<typeof dayanReading>) => judge(r).main.map((p) => `${p.hexagram.num}:${p.part}`);

  it('每種變爻數看的地方', () => {
    for (const r of ALL) {
      const [b, c, m] = [r.base.num, r.changed.num, r.moving];
      const expected = [
        [`${b}:guaci`],
        [`${b}:${m[0]}`],
        [`${b}:${m[0]}`, `${b}:${m[1]}`],
        [`${b}:guaci`, `${c}:guaci`],
        [`${c}:guaci`],
        [`${c}:guaci`],
        [b <= 2 ? `${b}:6` : `${c}:guaci`],
      ][m.length];
      expect(where(r)).toEqual(expected);
    }
  });

  // 《左傳》《國語》的占例：[本卦, 變爻, 之卦, 當時引用的字句]
  it.each([
    ['陳敬仲 觀之否', 20, [4], 12, '觀國之光'],
    ['晉文公 大有之睽', 14, [3], 38, '公用亨于天子'],
    ['崔武子 困之大過', 47, [3], 28, '困于石'],
    ['叔孫莊叔 明夷之謙', 36, [1], 15, '明夷于飛'],
    ['南蒯 坤之比', 2, [5], 8, '黃裳'],
    ['陽虎 泰之需', 11, [5], 5, '帝乙歸妹'],
    ['重耳 屯之豫', 3, [1, 4, 5], 16, '利建侯'],
    ['穆姜 艮之隨', 52, [1, 3, 4, 5, 6], 17, '元亨利貞'],
    ['孔成子 屯', 3, [], 3, '元亨'],
    ['董因 泰', 11, [], 11, '小往大來'],
  ] as const)('%s：看的就是當時引用的那一句', (_name, base, moving, changed, quote) => {
    const r = cast(base, [...moving]);
    expect(r.changed.num).toBe(changed);
    const text = judge(r)
      .main.map((p) => p.text)
      .join('')
      .replace(/[，。]/g, '');
    expect(text).toContain(quote);
  });

  it('乾、坤六爻全動看用九、用六', () => {
    expect(judge(cast(1, [1, 2, 3, 4, 5, 6])).main[0].text).toContain('見群龍无首');
    expect(judge(cast(2, [1, 2, 3, 4, 5, 6])).main[0].text).toContain('利永貞');
  });

  it('只有四、五爻變附朱熹的看法，看的是之卦沒動的爻', () => {
    for (const r of ALL) {
      const z = judge(r).zhuxi;
      const k = r.moving.length;
      if (k !== 4 && k !== 5) expect(z).toBeUndefined();
      else {
        expect(z!.passages.map((p) => p.part)).toEqual([0, 1, 2, 3, 4, 5].filter((i) => !r.moving.includes(i)));
        expect(z!.passages.every((p) => p.hexagram.num === r.changed.num)).toBe(true);
      }
    }
  });

  it('沒有占例的兩爻變、四爻變標為推論', () => {
    expect([[], [1], [1, 2], [1, 2, 3], [1, 2, 3, 4], [1, 2, 3, 4, 5], [1, 2, 3, 4, 5, 6]].map((m) => judge(cast(3, m)).basis)).toEqual([
      'case',
      'case',
      'inferred',
      'case',
      'inferred',
      'case',
      'inferred',
    ]);
  });
});

describe('提示詞與 AI 資料', () => {
  // 與 backend/worker.js 的 FIELD_LIMITS 相同：超過就會被後端退回
  const LIMITS = { questionType: 20, question: 500, baseLabel: 40, guaCi: 200, yaoName: 10, yaoText: 200, yaoXiang: 200, changedJson: 40, huJson: 40, fuJson: 40 };

  it('4096 種都在後端的欄位長度內，而且帶到該看的每一句', () => {
    for (const r of ALL) {
      const p = dayanPayload(r, '工作', '問題');
      for (const [k, max] of Object.entries(LIMITS)) expect(p[k as keyof typeof p].length, `${k} ${movingLabel(r)}`).toBeLessThanOrEqual(max);
      for (const m of judge(r).main) expect(p.guaCi + p.yaoText).toContain(m.text);
    }
  });

  it('複製用的提示詞含本卦、變爻、該看的句子與問題', () => {
    for (const r of ALL.filter((_, i) => i % 7 === 0)) {
      const text = buildDayanPrompt(r, '要不要換工作');
      for (const s of [r.base.key, movingLabel(r), '要不要換工作', ...judge(r).main.map((m) => m.text)]) expect(text).toContain(s);
      expect(text).not.toMatch(/undefined|\[object/);
    }
  });
});

describe('大衍起卦經 Worker 全流程', () => {
  const state: FirestoreState = { dailyLimit: 1000, count: 0, patches: [] };
  let sent: any;
  const env = {
    ALLOWED_ORIGIN: ORIGIN,
    AI: {
      async run(_model: string, input: unknown) {
        sent = input;
        return streamOf([toSse('📘 解析完成', 'openai')]);
      },
    },
  };
  let token = '';
  let restore = () => {};
  beforeAll(async () => {
    const signer = await createTokenSigner();
    token = await signer.sign();
    restore = installFetch({ jwk: signer.jwk, state, worker, env: () => env });
  });
  afterAll(() => restore());

  it.each([[[]], [[2]], [[1, 5]], [[1, 4, 5]], [[1, 2, 3, 4]], [[1, 3, 4, 5, 6]], [[1, 2, 3, 4, 5, 6]]])(
    '變爻 %j：後端收下，模型看得到該看的每一句',
    async (moving) => {
      for (const num of [1, 3, 52]) {
        const r = cast(num, moving);
        const res = await streamInterpretation(WORKER_URL, token, dayanPayload(r, '工作', '該不該換工作？'), () => {});
        expect(res).toEqual({ ok: true, text: '📘 解析完成' });
        for (const m of judge(r).main) expect(sent.messages[1].content).toContain(m.text);
        expect(sent.messages[1].content).toContain('該不該換工作？');
      }
    },
  );
});
