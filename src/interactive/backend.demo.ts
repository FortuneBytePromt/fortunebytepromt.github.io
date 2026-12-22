// 開發用的假後端：npm run dev 後開 /interactive.html?demo，不登入、不呼叫 AI，只看流程與畫面。
// 只有開發伺服器會載入（app.ts 以 import.meta.env.DEV 判斷），不會進到正式網站。
import type { Backend } from './backend';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const LONG = '這是示範文字，用來檢查一頁放不下時會不會自動分成好幾頁。內容不是真正的解卦，請不要當成占卜結果。';

export function createDemoBackend(onChange: () => void): Backend {
  let left = 5;
  return {
    ready: Promise.resolve(),
    signedIn: () => true,
    remaining: () => left,
    refresh: async () => onChange(),
    signOut: async () => {},
    async classify(question) {
      await sleep(500);
      const refuse = question.includes('準不準');
      const specific = question.includes('該');
      return {
        category: question.includes('財') ? '財運' : '工作',
        refuse,
        refuseReason: refuse ? '（示範）這看起來像是在測試準不準。' : '',
        specific,
        summary: '（示範）看來你想問的是工作問題。',
        advice: specific ? '（示範）你的問題已經有明確的行動，可以直接起卦。' : '（示範）建議把問題聚焦在一個自己可以做的行動。',
        options: refuse || specific ? [] : ['（示範）問法一：這個月主動去談，會順利嗎？', '（示範）問法二：三個月內換個做法好嗎？', '（示範）問法三：我先觀察一陣子好嗎？'],
        source: 'rules',
      };
    },
    save: async () => null,
    saveText: async () => {},
    async interpret(r, _category, question, onText, signal) {
      const body = Array(5).fill(LONG).join('\n');
      const full = `📘 本卦解析\n${r.base.guaci}\n${body}\n🔄 爻辭白話解釋 + 義理分析\n${r.yao.text}\n${body}\n🔮 結合爻辭回答問題\n${question}\n${LONG}\n🧙‍♂️ 總結與建議\n1. ${LONG}`;
      for (let i = 0; i < full.length; i += 24) {
        if (signal.aborted) return { ok: false, reason: 'network' };
        await sleep(20);
        onText(full.slice(0, i + 24));
      }
      left = Math.max(0, left - 1);
      return { ok: true, text: full };
    },
  };
}
