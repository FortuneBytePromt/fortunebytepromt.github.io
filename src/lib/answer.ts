// 占卜結果的「依主題回覆」與 AI 解卦資料。
// - 每一條爻辭（與卦辭）都事先寫好七個方面的回覆（src/data/topic-replies.json），不用登入就看得到
// - 頁面先顯示哪一個方面，由 topic.ts 看問題的文字決定；AI 則拿到全部七個方面，自己判斷該用哪一個
// - AI 只負責把本站寫好的白話、解讀與方向接到使用者的問題上，不另外解經
import { judge, movingLabel, type DayanReading, type Passage } from './dayan';
import { REPLY_COLUMN, dailyNoteUrl, type DailyNote } from './dailyNote';
import { dayanPayload } from './prompt';
import { toTraditional } from './s2t';
import { questionTypeOf, type Topic } from './topic';

export type Notes = Record<number, DailyNote>;

export async function loadNotes(nums: number[]): Promise<Notes> {
  const list = await Promise.all(
    [...new Set(nums)].map(async (num) => {
      const res = await fetch(dailyNoteUrl(num));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return [num, (await res.json()) as DailyNote] as const;
    }),
  );
  return Object.fromEntries(list);
}

/** 這句話的白話與解讀；用九、用六沒有另寫白話，只有解讀 */
export function passageNote(p: Passage, notes: Notes | null): { plain?: string; reading?: string } {
  const note = notes?.[p.hexagram.num];
  if (!note) return {};
  return p.part === 'guaci'
    ? { plain: note.guaci, reading: note.reading.guaci }
    : { plain: note.yao[p.part]?.plain, reading: note.reading.yao[p.part] };
}

/** 健康的回覆談取捨，不談病情；這段說明固定附在回覆後面 */
export const HEALTH_NOTE =
  '這裡談的是取捨時怎麼想，不是判斷病情。經文裡的吉、凶、病、藥，講的是處境，不是你的身體。診斷、用藥和手術時機，請和醫生一起決定；症狀突然變嚴重，先就醫。';

/** 健康的問題，AI 一樣照爻辭解釋；這句警語固定放在 AI 的回答上面 */
export const AI_HEALTH_NOTE = '這是照爻辭解釋，不是醫療建議。用藥、停藥、開刀，請問醫生。';

export const TOPICS = Object.keys(REPLY_COLUMN) as Topic[];

/** 某個方面對主要依據每一句的回覆；「整體」是不分方面的提醒。資料還沒載入時回傳 null */
export function topicReplies(r: DayanReading, topic: Topic | '整體', notes: Notes | null): { role: string; text: string }[] | null {
  const { main } = judge(r);
  const list = main.map((p) => {
    const note = notes?.[p.hexagram.num];
    if (!note) return null;
    const i = p.part === 'guaci' ? 0 : p.part + 1;
    const text = topic === '整體' ? note.general[i] : note.replies[i]?.[REPLY_COLUMN[topic]];
    return text ? { role: main.length > 1 ? p.role : '', text } : null;
  });
  return list.includes(null) ? null : (list as { role: string; text: string }[]);
}

function basisText(r: DayanReading, notes: Notes | null): string {
  return judge(r)
    .main.map((p) => {
      const { plain, reading } = passageNote(p, notes);
      return [
        `${p.role}：${p.label}${p.part === 'guaci' ? '卦辭' : ''}「${p.text}」`,
        p.xiang && `小象：「${p.xiang}」`,
        plain && `白話：${plain}`,
        reading && `本站解讀：${reading}`,
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n\n');
}

/** 七個方面加上整體，一行一個，讓 AI 自己挑 */
const directionsText = (r: DayanReading, notes: Notes | null) =>
  ([...TOPICS, '整體'] as const)
    .flatMap((topic) => {
      const lines = topicReplies(r, topic, notes);
      return lines ? [`${topic}：${lines.map((x) => (x.role ? `（${x.role}）${x.text}` : x.text)).join('')}`] : [];
    })
    .join('\n');

/** 傳給 Worker 的資料。後端看到 basis 就改用「照本站解讀回答」的提示詞，並由 AI 從 directions 挑出相關的方面 */
export function askPayload(r: DayanReading, question: string, notes: Notes | null) {
  return {
    ...dayanPayload(r, questionTypeOf(question), question),
    how: `${judge(r).title}。${judge(r).how}`,
    basis: basisText(r, notes),
    directions: directionsText(r, notes),
  };
}

/** 給使用者複製到 ChatGPT 的提示詞；規則與 backend/worker.js 的提示詞一致 */
export function askPrompt(r: DayanReading, question: string, notes: Notes | null): string {
  const directions = directionsText(r, notes);
  return `我用《易經》占了一卦。經文和解讀都在下面，請你只做一件事：把這些意思接到我的問題上。

我想問：${question || '（沒有寫下問題，請談一般的提醒）'}

📘 占得
本卦：${r.base.name}（第 ${r.base.num} 卦）
變爻：${movingLabel(r)}
之卦：${r.moving.length ? `${r.changed.name}（第 ${r.changed.num} 卦）` : '無'}
怎麼看：${judge(r).how}

📖 主要依據
${basisText(r, notes)}
${directions ? `\n🧭 各方面的方向（先看我問的是哪方面的事，只用那一方面；牽涉兩方面就都用，都不像就用「整體」）\n${directions}\n` : ''}
請遵守：
1. 吉凶和條件只照「主要依據」，不要另外解經，也不要加上沒有寫的意思。上面的話我都看過了，不要整句照抄，請換成我這件事來說；經文沒有直接說到的，就老實說沒有說到。
2. 引用經文要逐字照抄，不要引用上面沒有的經文或典故。
3. 我沒有說的事不要猜，不要預言日期、金額或一定會發生的結果。
4. 健康的問題，可以談怎麼取捨、該問醫生什麼、怎麼安排生活；不要判斷病情，不要叫我停藥、換藥、拒絕或延後治療，也不要預測會不會好。
5. 法律、投資的問題，請提醒我找專業人士，不要替我判斷。
6. 如果這件事不正當，或只是同一件事反覆再問，請直接告訴我不適合占。

請用台灣繁體中文，精簡回答：
📘 這句話在說什麼
🔮 放到我的問題上
⚖️ 要配得上這句話，我得做到什麼
👣 現在可以做的一件事
`;
}

// ---------- 防錯 ----------

const plainChars = (s: string) => s.replace(/[^\u3400-\u9fff]/g, '').replace(/无/g, '無').replace(/于/g, '於');

/** AI 說是經文、實際上不在這一卦資料裡的引文 */
export function unverifiedQuotes(aiText: string, r: DayanReading, notes: Notes | null): string[] {
  const j = judge(r);
  const known = plainChars(
    [r.base, r.changed]
      .flatMap((h) => [h.guaci, ...h.yao.flatMap((y) => [y.text, y.xiang])])
      .concat(j.main.map((p) => `${p.text}${p.xiang ?? ''}`), basisText(r, notes))
      .join('｜'),
  );
  const found = aiText.matchAll(/(?:卦辭|爻辭|小象|大象|象曰|象傳|彖曰|彖傳|繫辭|經文|原文|初[九六]|[九六][二三四五]|上[九六]|用[九六]|》|〉)[^。！？\n「」]{0,10}「([^」]{4,60})」/g);
  return [...new Set([...found].map((m) => m[1]).filter((q) => {
    const c = plainChars(q);
    return c.length >= 4 && !known.includes(c);
  }))];
}

/** 形容壓力大、很累、賴床的說法，不是急症；先拿掉再看剩下的字 */
const FIGURATIVE = new RegExp(
  [
    '(壓力|[壓逼管忙多]|大)[得到][^。？]{0,6}喘不[過上]氣',
    '壓力[^。？]{0,8}喘不[過上]氣',
    '(工作|公司|老闆|主管|錢|債|房貸|課業|考試|感情|關係|家裡|生活|婚姻)[^，。？]{0,6}[讓令][我人][^。？]{0,4}喘不[過上]氣',
    '(快要?|[氣累忙貴做寫改讀念唸背班][得到])[我人快要]{0,3}吐血',
    '(每天|每次|常常|總是|老是|賴床|鬧鐘|起床|上[學課班]|裝睡)[^。？]{0,8}叫不醒',
    '叫不醒[^。？]{0,10}(起床|賴床|遲到|上[學課班]|裝睡)',
    '(公司|股|基金|財務|荷包|錢|店)[^。？]{0,6}(大量出血|血流不止)',
  ].join('|'),
  'g',
);

/** 問題裡提到自己或別人有危險、或有正在發生的急症：給求助專線，不起卦 */
export function urgentHelp(text: string): string | null {
  const question = toTraditional(text);
  if (/自殺|自殘|輕生|想死|不想活|活不下去|結束(自己的)?生命|傷害自己/.test(question))
    return '這件事比占卜重要。請現在就打 1925 安心專線（24 小時、免費），或告訴身邊信得過的人；有立即危險請打 119 或 110。';
  if (/家暴|性侵|性騷擾|被虐待|虐待我|動手打|打我(?!電話)|跟蹤我|威脅我/.test(question))
    return '安全最要緊。請打 113 保護專線（24 小時、免費）找人幫忙；有立即危險請打 110。';
  if (
    /胸口?[^，。？]{0,3}痛|喘不[過上]氣|呼吸困難|大量出血|血流不止|吐血|意識不清|叫不醒|嘴歪|(半邊|單側)[^，。？]{0,4}(無力|沒力|不能動|麻)/.test(question.replace(FIGURATIVE, ''))
  )
    return '這聽起來可能是急症，不要等占卜。如果是現在正在發生，或是突然出現的，請馬上打 119 或去急診；如果已經有一段時間，也請盡快看醫生。';
  return null;
}
