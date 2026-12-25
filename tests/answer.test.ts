// 依主題回覆、給 AI 的資料、防錯（src/lib/answer.ts）
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HEXAGRAMS } from '../src/lib/iching';
import { dayanReading, judge, movingLabel, readingFromLabel, type DayanReading, type LineNumber } from '../src/lib/dayan';
import { HEALTH_NOTE, TOPICS, askPayload, askPrompt, topicReplies, unverifiedQuotes, urgentHelp, type Notes } from '../src/lib/answer';
import { streamInterpretation } from '../src/lib/ai';
import replies from '../src/data/topic-replies.json';
import worker from '../backend/worker.js';
import { noteOf } from './helpers/notes';
import { ORIGIN, WORKER_URL, createTokenSigner, installFetch, streamOf, toSse, type FirestoreState } from './helpers/workerHarness';

const NOTES: Notes = Object.fromEntries(HEXAGRAMS.map((h) => [h.num, noteOf(h.num)]));

const ALL: DayanReading[] = [];
for (let n = 0; n < 4096; n++) ALL.push(dayanReading(Array.from({ length: 6 }, (_, i) => (6 + ((n >> (2 * i)) & 3)) as LineNumber)));

describe('依主題回覆的內容', () => {
  it('64 卦的卦辭與每一爻（含用九、用六）都有七個主題，沒有空白或重複', () => {
    expect(replies).toHaveLength(64);
    const all = replies.flatMap((g, i) => {
      expect(g, HEXAGRAMS[i].name).toHaveLength(HEXAGRAMS[i].yong ? 8 : 7);
      return g.flatMap((row) => {
        expect(row).toHaveLength(7);
        return row;
      });
    });
    expect(all).toHaveLength(3150);
    expect(new Set(all).size).toBe(all.length);
    for (const t of all) expect(t).toMatch(/^[^\sA-Za-z0-9]{8,60}[。？]$/);
  });

  it('不出現保證、用藥、買賣指示這類話', () => {
    for (const t of replies.flat(2)) expect(t).not.toMatch(/保證|必賺|穩賺|停藥|不必看醫生|股票|買進|賣出/);
  });
});

describe('topicReplies', () => {
  it('每一種卦、每一個方面都有回覆，句數和主要依據相同', () => {
    expect(TOPICS).toHaveLength(7);
    for (const r of ALL.filter((_, i) => i % 5 === 0)) {
      for (const topic of [...TOPICS, '整體'] as const) {
        const list = topicReplies(r, topic, NOTES);
        expect(list, `${r.base.name} ${movingLabel(r)} ${topic}`).not.toBeNull();
        expect(list).toHaveLength(judge(r).main.length);
      }
    }
  });

  it('回覆跟著變爻走：泰卦上六不會說適合擴張', () => {
    const r = readingFromLabel(11, '上六')!;
    expect(topicReplies(r, '財運', NOTES)![0].text).toBe(replies[10][6][2]);
    expect(replies[10][6][2]).toContain('停止擴張');
  });

  it('健康談取捨：有自己的回覆，不叫人停藥、不預測會不會好', () => {
    const r = readingFromLabel(21, '六五')!;
    expect(topicReplies(r, '健康', NOTES)![0].text).toBe(replies[20][5][6]);
    expect(replies[20][5][6]).toContain('風險');
    for (const row of replies.flat()) expect(row[6]).not.toMatch(/停藥|換藥|減藥|不(用|必)(看醫生|吃藥|開刀)|會好的|痊癒|癌|死/);
    expect(HEALTH_NOTE).toContain('和醫生一起決定');
  });

  it('家庭和人際各有自己的回覆，問家庭不會談朋友圈', () => {
    const r = readingFromLabel(3, '不變')!;
    expect(topicReplies(r, '家庭', NOTES)![0].text).toBe(replies[2][0][4]);
    expect(topicReplies(r, '人際', NOTES)![0].text).toBe(replies[2][0][5]);
    for (const row of replies.flat()) expect(row[4]).not.toMatch(/圈子|同事|客戶/);
  });

  it('解讀還沒載入時回傳 null', () => {
    const r = readingFromLabel(3, '初九')!;
    expect(topicReplies(r, '工作', null)).toBeNull();
    expect(topicReplies(r, '健康', null)).toBeNull();
  });
});

describe('給 AI 的資料與提示詞', () => {
  // 與 backend/worker.js 的 FIELD_LIMITS 相同
  const LIMITS = { questionType: 20, guaCi: 200, yaoName: 10, yaoText: 200, yaoXiang: 200, how: 120, basis: 1800, directions: 800 };

  it('4096 種都在長度上限內，帶到每一句經文、解讀與八行方向', () => {
    for (const r of ALL) {
      const p = askPayload(r, '要不要換工作', NOTES);
      expect(p.questionType).toBe('工作');
      for (const [k, max] of Object.entries(LIMITS)) expect(p[k as keyof typeof p].length, `${k} ${r.base.name} ${movingLabel(r)}`).toBeLessThanOrEqual(max);
      for (const m of judge(r).main) expect(p.basis).toContain(m.text);
      expect(p.basis).toContain('本站解讀：');
      expect(p.directions.split('\n').map((s) => s.split('：')[0])).toEqual([...TOPICS, '整體']);
      expect(p.basis + p.directions).not.toMatch(/undefined|\[object/);
    }
  });

  it('複製用的提示詞完整；解讀沒載入也能用', () => {
    for (const r of ALL.filter((_, i) => i % 11 === 0)) {
      for (const notes of [NOTES, null]) {
        const text = askPrompt(r, '要不要換工作', notes);
        for (const s of [r.base.name, movingLabel(r), '要不要換工作', ...judge(r).main.map((m) => m.text)]) expect(text).toContain(s);
        expect(text).not.toMatch(/undefined|null|\[object/);
      }
    }
  });
});

describe('防錯', () => {
  const r = readingFromLabel(3, '初九、九五')!;

  it('原文裡有的引文不會被標記，標點或无／無不同也沒關係', () => {
    expect(unverifiedQuotes('爻辭「磐桓，利居貞，利建侯。」小象說「志行正也」。卦辭「元亨利貞」。', r, NOTES)).toEqual([]);
    expect(unverifiedQuotes('要記得「先把基礎打好」，也可以問自己「我真的想去嗎」。', r, NOTES)).toEqual([]);
  });

  it('不在這一卦的經文會被抓出來', () => {
    expect(unverifiedQuotes('爻辭說「飛龍在天，利見大人」。《繫辭》：「窮則變，變則通」', r, NOTES)).toEqual(['飛龍在天，利見大人', '窮則變，變則通']);
  });

  it('正在發生的急症請人就醫；一般的取捨、拿來形容壓力的話照常起卦', () => {
    for (const q of ['突然胸口很痛怎麼辦', '爸爸半邊身體沒力', '一直喘不過氣', '媽媽剛剛吐血了', '阿嬤叫不醒怎麼辦', '阿公早上叫不醒', '工作到一半突然喘不過氣', '爸爸咳到吐血', '妈妈突然喘不过气']) expect(urgentHelp(q), q).toContain('119');
    for (const q of ['膝蓋要不要開刀', '中風後要不要換一家復健', '化療還要不要繼續', '要不要做健檢', '背痛要不要看中醫'])
      expect(urgentHelp(q), q).toBeNull();
    for (const q of ['工作壓力大到喘不過氣，要離職嗎', '房貸壓得我喘不過氣', '加班到快吐血了要不要換工作', '兒子每天早上都叫不醒怎麼辦', '小孩叫不醒，上學一直遲到', '這段感情讓我喘不過氣', '被主管氣到吐血', '裝睡的人叫不醒'])
      expect(urgentHelp(q), q).toBeNull();
  });

  it('提到自己或別人有危險時給專線，一般問題不會誤觸', () => {
    expect(urgentHelp('我最近真的不想活了')).toContain('1925');
    expect(urgentHelp('先生會動手打我，要離開嗎')).toContain('113');
    expect(urgentHelp('我不想活了，结束生命')).toContain('1925');
    for (const q of ['一直被打擾怎麼辦', '他打我電話是什麼意思', '這份新工作適合我嗎？', '']) expect(urgentHelp(q)).toBeNull();
  });
});

describe('經 Worker 全流程', () => {
  const state: FirestoreState = { dailyLimit: 1000, count: 0, patches: [] };
  let sent: any;
  let token = '';
  let restore = () => {};
  const env = {
    ALLOWED_ORIGIN: ORIGIN,
    AI: {
      async run(_model: string, input: unknown) {
        sent = input;
        return streamOf([toSse('📘 完成', 'openai')]);
      },
    },
  };
  beforeAll(async () => {
    const signer = await createTokenSigner();
    token = await signer.sign();
    restore = installFetch({ jwk: signer.jwk, state, worker, env: () => env });
  });
  afterAll(() => restore());

  it('模型拿到主要依據、解讀與七個方面的方向，由它自己判斷；溫度較低', async () => {
    for (const label of ['不變', '初九', '初九、九五']) {
      const r = readingFromLabel(3, label)!;
      const res = await streamInterpretation(WORKER_URL, token, askPayload(r, '該不該換工作？', NOTES), () => {});
      expect(res).toEqual({ ok: true, text: '📘 完成' });
      const [system, user] = sent.messages.map((m: { content: string }) => m.content);
      expect(system).toContain('不可以另外解經');
      expect(system).toContain('先看他問的是哪方面的事');
      for (const m of judge(r).main) expect(user).toContain(m.text);
      for (const topic of [...TOPICS, '整體'] as const) for (const x of topicReplies(r, topic, NOTES)!) expect(user).toContain(x.text);
      expect(user).toContain('該不該換工作？');
      expect(user).not.toContain('互卦');
      expect(sent.temperature).toBe(0.3);
    }
  });

  it('健康的問題和其他題一樣：給經文、白話、解讀與全部方向，照爻辭解釋', async () => {
    const r = readingFromLabel(25, '九五')!;
    await streamInterpretation(WORKER_URL, token, askPayload(r, '膝蓋要不要開刀', NOTES), () => {});
    const user: string = sent.messages[1].content;
    for (const s of ['勿藥有喜', '白話：', '本站解讀：', topicReplies(r, '健康', NOTES)![0].text]) expect(user).toContain(s);
  });

  it('更新前打開的舊網頁只送一類的方向，也照樣能用', async () => {
    const { directions: _, ...p } = askPayload(readingFromLabel(3, '初九')!, '該不該換工作？', NOTES);
    expect((await streamInterpretation(WORKER_URL, token, { ...p, reply: '先把基礎打好。' }, () => {})).ok).toBe(true);
    expect(sent.messages[1].content).toContain('【各方面的方向】\n先把基礎打好。');
  });

  it('太長的解讀欄位會被退回', async () => {
    const p = { ...askPayload(readingFromLabel(3, '初九')!, 'Q', NOTES), basis: '長'.repeat(1801) };
    expect((await streamInterpretation(WORKER_URL, token, p, () => {})).ok).toBe(false);
  });
});
