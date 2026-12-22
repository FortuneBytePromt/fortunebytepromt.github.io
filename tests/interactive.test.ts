import { describe, expect, it } from 'vitest';
import { NAV } from '../src/config';
import { normalizeQuestion } from '../src/lib/asked';
import { pageGesture, pageKey, paginate, paragraphs, randomNumbers, splitSections, tidyQuestion } from '../src/interactive/reading';

const FULL = '📘 本卦解析\n澤山咸\n🔄 爻辭白話解釋 + 義理分析\n咸其股\n🔮 結合爻辭回答問題\n可以試試\n🧙‍♂️ 總結與建議\n1. 慢慢來';

describe('splitSections', () => {
  it('完整四段', () => {
    const parts = splitSections(FULL, true);
    expect(parts.map((p) => p.title)).toEqual(['本卦解析', '爻辭白話解釋 + 義理分析', '結合爻辭回答問題', '總結與建議']);
    expect(parts.map((p) => p.body)).toEqual(['澤山咸', '咸其股', '可以試試', '1. 慢慢來']);
    expect(parts.map((p) => p.final)).toEqual([false, false, false, true]);
  });
  it('串流中還沒收完的標題行不當內文', () => {
    expect(splitSections('', false)).toEqual([]);
    expect(splitSections('📘 本卦', false)[0].body).toBe('');
    expect(splitSections('📘 本卦解析\n澤山咸\n🔄 爻辭白', false).map((p) => p.body)).toEqual(['澤山咸', '']);
  });
  it('標題同行接內文、Markdown、前言、沒有段落符號', () => {
    const p = splitSections('**📘 本卦解析**：咸卦講感應\n🔄 爻辭白話解釋＋義理分析\n- 咸其股', true);
    expect(p.map((x) => x.body)).toEqual(['咸卦講感應', '• 咸其股']);
    expect(splitSections('以下是解讀。\n📘 本卦解析\n內容', true)[0].body).toBe('以下是解讀。\n\n內容');
    expect(splitSections('這個問題不適合占卜。', true)).toEqual([{ icon: '✦', title: 'AI 解卦', body: '這個問題不適合占卜。', final: false }]);
  });
});

it('paginate：依高度分頁，太高的段落自己一頁', () => {
  expect(paginate([], 100, 8)).toEqual([]);
  expect(paginate([30, 30, 30], 106, 8)).toEqual([[0, 1, 2]]);
  expect(paginate([30, 30, 30], 100, 8)).toEqual([[0, 1], [2]]);
  expect(paginate([20, 150, 20], 100, 8)).toEqual([[0], [1], [2]]);
});

it('起卦數字都在 100–999', () => {
  expect(randomNumbers(() => 0)).toEqual([100, 100, 100]);
  expect(randomNumbers(() => 899)).toEqual([999, 999, 999]);
  for (const n of randomNumbers()) expect(n >= 100 && n <= 999).toBe(true);
});

it('翻頁：點兩側、拖曳、鍵盤', () => {
  const tap = (x: number) => pageGesture({ dx: 0, dy: 0, dt: 120, x, width: 300 });
  expect([tap(290), tap(10), tap(150)]).toEqual(['next', 'prev', null]);
  const swipe = (dx: number, dy = 0) => pageGesture({ dx, dy, dt: 250, x: 150, width: 300 });
  expect([swipe(-80), swipe(80), swipe(-50, 90)]).toEqual(['next', 'prev', null]);
  expect(['ArrowRight', 'PageUp', 'a'].map(pageKey)).toEqual([1, -1, 0]);
});

it('文字整理', () => {
  expect(paragraphs('一\n\n 二 \n')).toEqual(['一', '二']);
  expect(tidyQuestion('  我該 \n 換工作嗎 ')).toBe('我該 換工作嗎');
  expect(normalizeQuestion('我該，換工作嗎？')).toBe(normalizeQuestion('我該換工作嗎'));
});

it('選單只連站內頁面', () => {
  for (const item of NAV) expect(item.href).toMatch(/^\/[^/]/);
});
