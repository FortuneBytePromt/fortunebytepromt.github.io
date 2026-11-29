// 解卦提示詞與 Worker payload。
// 未部署 AI Worker 時，沿用舊站做法：產生提示詞讓使用者複製到 ChatGPT（模板文字與舊站一致）。
import type { Reading } from './iching';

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
