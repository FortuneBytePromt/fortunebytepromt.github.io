// 〈小象傳〉資料完整性。文字來源與三方校勘紀錄見 tools/xiang/README.md。
import { describe, expect, it } from 'vitest';
import { HEXAGRAMS, getHexagram } from '../src/lib/iching';
import { workerPayload } from '../src/lib/prompt';
import { castByNumbers } from '../src/lib/iching';

// 常見「只有簡體才用」的字；系、丑、愿、云、济 是原始來源繁簡轉換殘留、已校正過的字
const SIMPLIFIED = [...'们这说时国为对会过还没从让发现问题关应该经爱见长门东书马头实点总认识计划业学习写间运气财帮动态显变断专际处虑权极灵验确证难选择师顺欢乐觉观势虽两当进远达务职场绝结给续统维网项预测页系丑愿云济'];

describe('小象傳', () => {
  const all = HEXAGRAMS.flatMap((h) => [...h.yao, ...(h.yong ? [h.yong] : [])].map((y) => ({ h, y })));

  it('384 爻 + 用九 + 用六 都有小象', () => {
    expect(all).toHaveLength(386);
    for (const { y } of all) expect(y.xiang.trim().length).toBeGreaterThan(3);
  });

  it('只有乾有用九、坤有用六', () => {
    expect(getHexagram(1).yong).toEqual({ pos: '用九', text: '見群龍无首，吉。', xiang: '用九，天德不可為首也。' });
    expect(getHexagram(2).yong).toEqual({ pos: '用六', text: '利永貞。', xiang: '用六永貞，以大終也。' });
    expect(HEXAGRAMS.filter((h) => h.yong).map((h) => h.num)).toEqual([1, 2]);
  });

  it('以句號結尾；除兩條原文本即如此外，皆以「也。」作結', () => {
    const notYe = all.filter(({ y }) => !y.xiang.endsWith('也。')).map(({ y }) => y.xiang);
    expect(notYe).toEqual(['比之匪人，不亦傷乎！', '革言三就，又何之矣。']);
  });

  it('沒有簡體字殘留', () => {
    for (const { h, y } of all) {
      const bad = [...y.xiang].filter((c) => SIMPLIFIED.includes(c));
      expect(bad, `${h.name} ${y.pos}：${y.xiang}`).toEqual([]);
    }
  });

  it('經三方校勘修正的條目（抽查）', () => {
    const x = (num: number, i: number) => getHexagram(num).yao[i].xiang;
    expect(x(60, 1)).toBe('不出門庭凶，失時極也。'); // 節九二：來源 A 漏「凶」
    expect(x(43, 1)).toBe('有戎勿恤，得中道也。'); // 夬九二：來源 A 誤作「莫夜有戎」
    expect(x(61, 2)).toBe('或鼓或罷，位不當也。'); // 中孚六三：來源 A 誤作「可鼓或罷」
    expect(x(4, 5)).toBe('利用禦寇，上下順也。'); // 蒙上九：來源 A 漏「用」
    expect(x(44, 0)).toBe('繫于金柅，柔道牽也。'); // 姤初六：來源 A 簡體殘留「系」
  });

  it('給 AI 的資料帶入變爻小象', () => {
    const r = castByNumbers(106, 110, 104); // 節九二
    expect(workerPayload(r, '工作', '測試').yaoXiang).toBe('不出門庭凶，失時極也。');
  });
});
