// 傳給 AI Worker 的卦象欄位。占卜頁的提示詞、本站解讀與主題回覆見 answer.ts。
import type { Reading } from './iching';
import type { DayanReading } from './dayan';

export function chatGptUrl(prompt: string): string {
  return `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`;
}

/** 傳給 Cloudflare Worker 的卦象資料（欄位與 backend/worker.js 的 buildPrompt 對應） */
export function workerPayload(r: Reading, questionType: string, question: string) {
  return {
    questionType,
    question,
    baseLabel: r.base.key,
    guaCi: r.base.guaci,
    yaoName: r.yao.pos,
    yaoText: r.yao.text,
    yaoXiang: r.yao.xiang,
    changedJson: r.changed.key,
    huJson: r.hu.key,
    fuJson: r.fu.key,
  };
}

/**
 * 大衍起卦傳給 Worker 的資料。沿用同一組欄位與長度上限（backend/worker.js 的 FIELD_LIMITS），後端不必改：
 * 把「該看哪幾句、怎麼看」寫進卦辭與爻辭欄位。
 */
export function dayanPayload(r: DayanReading, questionType: string, question: string) {
  const k = r.moving.length;
  const lines = r.moving.map((i) => r.base.yao[i]);
  const yong = k === 6 ? r.base.yong : undefined;
  const [guaCi, yaoName, yaoText, yaoXiang] = ((): [string, string, string, string] => {
    if (k === 0) return [r.base.guaci, '不變', '六爻都不變，沒有變爻。請只依本卦卦辭回答，爻辭白話那一段改為解釋卦辭。', ''];
    if (k === 1) return [r.base.guaci, lines[0].pos, lines[0].text, lines[0].xiang];
    if (k === 2) {
      const [a, b] = lines;
      return [
        r.base.guaci,
        `${a.pos}、${b.pos}`,
        `${a.pos}「${a.text}」${b.pos}「${b.text}」（兩爻都變：${a.pos}先發生，${b.pos}是結果）`,
        `${a.pos}：${a.xiang}　${b.pos}：${b.xiang}`,
      ];
    }
    if (yong) return [r.base.guaci, yong.pos, `${yong.text}（六爻全變，以這一句為主）`, yong.xiang];
    if (k === 3)
      return [
        `本卦「${r.base.guaci}」之卦「${r.changed.guaci}」（兩卦的卦辭合看，一樣重）`,
        '三爻變',
        '六爻動了一半。請以本卦與之卦的卦辭合看，不要逐爻斷吉凶，爻辭白話那一段改為解釋兩卦的卦辭。',
        '',
      ];
    return [
      `之卦「${r.changed.guaci}」（主要依據）本卦「${r.base.guaci}」（事情的來處）`,
      `${k === 6 ? '六' : k === 5 ? '五' : '四'}爻變`,
      '局面大半已經換過。請以之卦卦辭為主，不要逐爻斷吉凶，爻辭白話那一段改為解釋之卦卦辭。',
      '',
    ];
  })();
  return {
    questionType,
    question,
    baseLabel: r.base.key,
    guaCi,
    yaoName,
    yaoText,
    yaoXiang,
    changedJson: k ? r.changed.key : '無（六爻不變）',
    huJson: r.hu.key,
    fuJson: r.fu.key,
  };
}
