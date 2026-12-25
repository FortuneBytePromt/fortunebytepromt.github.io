// 從問題文字看出是哪方面的事（src/lib/topic.ts），以及結果頁怎麼顯示
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Answer from '../src/components/react/Answer';
import { QUESTION_TYPES } from '../src/config';
import { HEALTH_NOTE, TOPICS, topicReplies } from '../src/lib/answer';
import { readingFromLabel } from '../src/lib/dayan';
import { toTraditional } from '../src/lib/s2t';
import { guessTopics, questionTypeOf, type Topic } from '../src/lib/topic';
import { noteOf } from './helpers/notes';

describe('guessTopics', () => {
  const CASES: Record<Topic, string[]> = {
    工作: ['這份新工作適合我嗎？', '老闆要調我去越南，該去嗎', '要不要把店收起來', '想從會計轉做設計，現在是時候嗎', '面試會上嗎', '年底前會升官嗎', '約滿後會留任嗎', '當主播有機會嗎'],
    感情: ['他還愛我嗎', '我們還有可能嗎', '曖昧三個月要不要告白', '他為什麼已讀不回', '那個男生對我有意思嗎', '什麼時候會遇到對的人', '他是真心的嗎', '我該不該等他', '遠距離會修成正果嗎'],
    財運: ['這檔股票要不要賣', '現在適合買房嗎', '手上的基金要停損嗎', '中古車賣得掉嗎', '借出去的錢拿得回來嗎', '開銷一直很大怎麼辦', '儲蓄險適合我嗎', '台股會崩盤嗎'],
    學業: ['要不要重考', '研究所面試會錄取嗎', '這個科目會過嗎', '論文寫不出來要不要延畢', '微積分會被當嗎', '書一直讀不進去', '該選自然組還是社會組'],
    家庭: ['婆婆一直插手帶小孩', '要不要把爸媽接來同住', '跟家裡鬧翻了該回去嗎', '女兒叛逆期怎麼溝通', '大姑一直管我們家的事', '兩個小孩一直打架'],
    人際: ['好朋友突然不理我', '室友很吵要不要講', '被群組排擠怎麼辦', '跟大學同學還能聯絡嗎', '跟好姐妹吵架了', '為什麼大家都不喜歡我', '團體裡有人針對我'],
    健康: ['膝蓋要不要開刀', '最近一直睡不好怎麼辦', '想懷孕兩年了還有機會嗎', '減肥要不要繼續打針', '切片結果會是良性的嗎', '生理期不順', '壓力大到一直掉頭髮'],
  };
  for (const [topic, list] of Object.entries(CASES)) {
    it(`${topic}：排在第一個`, () => {
      for (const q of list) expect(guessTopics(q)[0], q).toBe(topic);
    });
  }

  it('跨兩方面的事，兩個都給；提到健康時健康排第一', () => {
    expect(guessTopics('朋友跟我借五萬該借嗎')).toEqual(['財運', '人際']);
    expect(guessTopics('同事一直針對我')).toEqual(['人際', '工作']);
    expect(guessTopics('爸媽身體不好，要不要搬回家裡住')).toEqual(['健康', '家庭']);
    expect(guessTopics('是否辭掉工作專心準備國考').sort()).toEqual(['學業', '工作'].sort());
  });

  it('中文字黏在一起撞出別的詞，不會分錯', () => {
    const cases: [string, Topic[]][] = [
      ['目前任職的單位穩定嗎', []], // 目「前任」職
      ['跟心儀的女孩子有機會嗎', ['感情']], // 女「孩子」
      ['有機會和前男友重修舊好嗎', ['感情']], // 「重修」舊好
      ['想和男朋友談談', ['感情']], // 男「朋友」
      ['他會考慮我嗎', ['感情']], // 「會考」慮
      ['我思考過很久，該不該離職', ['工作']], // 思「考過」
      ['今年終於要結婚了，會順利嗎', ['感情']], // 今「年終」於
      ['國外公司的工作適合我嗎', ['工作']], // 國「外公」司
      ['分手痛苦什麼時候會過去', ['感情']], // 分「手痛」苦
      ['人生經驗不夠怎麼辦', []], // 人「生經」驗
      ['他已經理解我的想法了嗎', ['感情']], // 已「經理」解
      ['這個投資其中風險大嗎', ['財運']], // 其「中風」險
      ['這件事會不會出差錯', []], // 「出差」錯
      ['要不要繼續約她', ['感情']], // 繼「續約」她
      ['土地公會保佑我嗎', []],
      ['這個客戶讓我很頭痛', ['工作']],
      ['我們公司未來發展如何', ['工作']],
      ['要不要跟公婆住在一起', ['家庭']],
      ['公司的鑰匙掉在哪裡', []],
    ];
    for (const [q, topics] of cases) expect(guessTopics(q), q).toEqual(topics);
  });

  it('看不出來就不分', () => {
    for (const q of ['', '這件事會成嗎', '今天運勢如何', '我該不該搬家', '官司會贏嗎', '手機掉在哪裡', 'abc', 'will i be happy']) expect(guessTopics(q), q).toEqual([]);
  });

  it('簡體字也看得懂', () => {
    expect(toTraditional('他还爱我吗')).toBe('他還愛我嗎');
    const cases: [string, Topic][] = [['他还爱我吗', '感情'], ['跟领导关系不好', '工作'], ['该不该买房', '財運'], ['妈妈身体不好怎么办', '健康'], ['论文写不出来', '學業'], ['头疼一直不好', '健康'], ['跟婆婆处不来', '家庭']];
    for (const [q, topic] of cases) expect(guessTopics(q), q).toContain(topic);
  });
});

describe('questionTypeOf', () => {
  it('存進紀錄的類型都在清單裡，看不出方面時分成生活、運勢或其他', () => {
    const cases: [string, string][] = [['面試會上嗎', '工作'], ['我該不該搬家', '生活'], ['公司的鑰匙掉在哪裡', '生活'], ['下半年運勢如何', '運勢'], ['這件事會成嗎', '其他'], ['', '其他']];
    for (const [q, type] of cases) {
      expect(questionTypeOf(q), q).toBe(type);
      expect(QUESTION_TYPES).toContain(type);
    }
  });
});

describe('結果頁的回覆', () => {
  const notes = { 3: noteOf(3), 8: noteOf(8) };
  const reading = readingFromLabel(3, '初九')!;
  const text = (topic: Topic | '整體') => topicReplies(reading, topic, notes)![0].text;
  /** 「其他方面」之前與之後的文字 */
  const render = (topics: Topic[]) => {
    const html = renderToStaticMarkup(createElement(Answer, { reading, byNumbers: true, topics, notes, failed: false }));
    const [main, more] = html.split('class="topic-reply"')[1].split('</details>')[0].split('<details');
    return { main, more, open: more.startsWith(' open') };
  };

  it('先給看出來的方面，其他方面收在下面', () => {
    const { main, more, open } = render(['工作', '家庭']);
    expect(main).toContain('放到「工作」和「家庭」來看');
    for (const t of TOPICS) {
      const shown = t === '工作' || t === '家庭';
      expect(main.includes(text(t)), t).toBe(shown);
      expect(more.includes(text(t)), t).toBe(!shown);
    }
    expect(more).toContain(text('整體'));
    expect(open).toBe(false);
  });

  it('看不出來時給整體的提醒，七個方面直接攤開', () => {
    const { main, more, open } = render([]);
    expect(main).toContain('整體的提醒');
    expect(main).toContain(text('整體'));
    for (const t of TOPICS) expect(more, t).toContain(text(t));
    expect(open).toBe(true);
  });

  it('健康的回覆不管放在哪裡，後面都接著就醫說明', () => {
    expect(render(['健康']).main).toContain(HEALTH_NOTE);
    expect(render(['工作']).more).toContain(HEALTH_NOTE);
    expect(render(['財運']).main).toContain('重大的財務決定請先問過專業人士');
  });
});
