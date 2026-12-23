// 解卦提示詞與 Worker payload。
// 未部署 AI Worker 時，沿用舊站做法：產生提示詞讓使用者複製到 ChatGPT（模板文字與舊站一致）。
import type { Reading } from './iching';
import { judge, movingLabel, type DayanReading, type Passage } from './dayan';

/** 舊站 fortune.html 的提示詞模板 */
export function buildPrompt(r: Reading, question: string): string {
  return `你現在是熟悉易經梅花易數的專家，請根據我的問題進行解析
嚴格遵循不誠不占、不義不占、不疑不占
如果有上述三不占情況，請不要幫我占卜

我想問 ${question || '...'} 這件事，

📘 占得
卦辭：${r.base.guaci}
爻辭：${r.base.key} ${r.yao.pos} ${r.yao.text}
小象：${r.yao.xiang}
之卦：${r.changed.key} 互卦：${r.hu.key} 覆卦：${r.fu.key}

👉請參考小象對爻辭的解釋判斷吉凶方向，並以下列的格式回答，請精簡扼要，依據實際資料，不要加油添醋

📘 本卦解析
🔄 爻辭白話解釋 + 義理分析
🔮 結合爻辭回答問題
🧙‍♂️ 總結與建議
`;
}

const cite = (p: Passage) =>
  `${p.role}：${p.label}${p.part === 'guaci' ? ' 卦辭' : ''}「${p.text}」${p.xiang ? `（小象：${p.xiang}）` : ''}`;

/** 大衍起卦（可能有零到六個變爻）的提示詞：把該看哪幾句、怎麼看一起交代清楚 */
export function buildDayanPrompt(r: DayanReading, question: string): string {
  const j = judge(r);
  const background = j.background.map(cite).join('\n');
  return `你現在是熟悉《易經》的專家，請根據我的問題解析這一卦。這一卦用大衍筮法起出，可能有好幾個變爻，也可能沒有。
嚴格遵循不誠不占、不義不占、不疑不占
如果有上述三不占情況，請不要幫我占卜

我想問 ${question || '...'} 這件事，

📘 占得
本卦：${r.base.key}
變爻：${movingLabel(r)}（${j.title}）
之卦：${r.moving.length ? r.changed.key : '無'}

📖 主要依據（吉凶只看這裡）
${j.main.map(cite).join('\n')}

🧭 怎麼看
${j.how}
${background ? `\n背景（不拿來斷吉凶）\n${background}\n` : ''}
👉請依下列的格式回答，請精簡扼要，依據上面的原文，不要加油添醋，也不要改寫經文

📘 主要依據的白話解釋
🔮 結合問題回答
⚖️ 這段話要求什麼條件，我要做到什麼才配得上
🧙‍♂️ 總結與建議
`;
}

/** 舊站 history.html「重看解析」的提示詞模板 */
export function buildReviewPrompt(o: {
  question: string;
  baseKey: string;
  guaci: string;
  yaoPos: string;
  yaoText: string;
  changedKey: string;
}): string {
  return `你現在是熟悉易經梅花易數數字卦的專家，請重新解析：

🔮問題：「${o.question}」
📘本卦：${o.baseKey}
卦辭：${o.guaci}
爻辭：${o.yaoText}
🔁變爻：${o.yaoPos}
📙之卦：${o.changedKey}

請依以下格式回覆：
🔮問題解析
📘本卦解釋
🔁變爻解析
📙之卦說明
🧙‍♂️總結與建議`;
}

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
