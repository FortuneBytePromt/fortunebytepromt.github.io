// 互動占卜頁的純函式（不碰 DOM），測試見 tests/interactive.test.ts。
import { cleanAiText } from '../lib/ai';

const SECTIONS = [
  { re: /📘/u, icon: '📘', title: '本卦解析', variants: ['本卦解析'] },
  { re: /🔄/u, icon: '🔄', title: '爻辭白話解釋 + 義理分析', variants: ['爻辭白話解釋 + 義理分析', '爻辭白話解釋＋義理分析', '爻辭白話解釋+義理分析', '爻辭白話解釋', '爻辭解析'] },
  { re: /🔮/u, icon: '🔮', title: '結合爻辭回答問題', variants: ['結合爻辭回答問題', '回答問題'] },
  { re: /🧙/u, icon: '🧙‍♂️', title: '總結與建議', variants: ['總結與建議', '總結'] },
];

function lineStart(t: string, i: number) {
  const p = t.lastIndexOf('\n', i - 1);
  return p === -1 ? 0 : p + 1;
}

export interface Section {
  icon: string;
  title: string;
  body: string;
  final: boolean;
}

/**
 * 把 AI 解卦切成四段（📘🔄🔮🧙）。串流中呼叫也安全：done=false 時，還沒收完的標題行先不當內文。
 * 回傳 [{ icon, title, body, final }]；沒有任何段落符號時整篇當一段。
 */
export function splitSections(raw: string, done: boolean): Section[] {
  const t = cleanAiText(raw).replace(/\r/g, '');
  if (!t.trim()) return [];
  const found: { m: (typeof SECTIONS)[number]; idx: number }[] = [];
  for (const m of SECTIONS) {
    const idx = t.search(m.re);
    if (idx !== -1) found.push({ m, idx: lineStart(t, idx) });
  }
  found.sort((a, b) => a.idx - b.idx);
  const marks = found.filter((f, i) => i === 0 || f.idx !== found[i - 1].idx);
  if (!marks.length) return [{ icon: '✦', title: 'AI 解卦', body: t.trim(), final: false }];
  const out = marks.map((f, i) => {
    const chunk = t.slice(f.idx, i + 1 < marks.length ? marks[i + 1].idx : t.length);
    const nl = chunk.indexOf('\n');
    let tail = (nl === -1 ? chunk : chunk.slice(0, nl)).replace(/^[\s\p{Extended_Pictographic}‍️]+/u, '');
    for (const v of f.m.variants) {
      if (tail.startsWith(v)) {
        tail = tail.slice(v.length);
        break;
      }
    }
    tail = tail.replace(/^[\s:：、，。]+/, '');
    if (nl === -1 && !done) tail = '';
    const rest = nl === -1 ? '' : chunk.slice(nl + 1);
    return { icon: f.m.icon, title: f.m.title, body: ((tail ? tail + '\n' : '') + rest).trim(), final: f.m.icon === '🧙‍♂️' };
  });
  const pre = t.slice(0, marks[0].idx).trim();
  if (pre) out[0].body = (pre + '\n\n' + out[0].body).trim();
  return out;
}

/** 內文拆成段落（空行不算） */
export function paragraphs(body: string): string[] {
  return body.split(/\n+/).map((s) => s.trim()).filter(Boolean);
}

/**
 * 段落分頁：heights[i] 是第 i 段的高度，max 是一頁可用高度，gap 是段落間距。
 * 依序裝頁，裝不下就換頁；單一段落比一頁還高時自己一頁。回傳每頁的段落索引。
 */
export function paginate(heights: number[], max: number, gap: number): number[][] {
  const pages: number[][] = [];
  let cur: number[] = [];
  let used = 0;
  heights.forEach((ht, i) => {
    const need = cur.length ? used + gap + ht : ht;
    if (cur.length && need > max) {
      pages.push(cur);
      cur = [i];
      used = ht;
    } else {
      cur.push(i);
      used = need;
    }
  });
  if (cur.length) pages.push(cur);
  return pages;
}

/** 使用者輸入的問題整理：空白合併、去頭尾 */
export function tidyQuestion(q: string): string {
  return q.replace(/\s+/g, ' ').trim();
}

/** 三個 100–999 的亂數（rand 回傳 0 以上的整數，預設用 crypto） */
export function randomNumbers(rand?: () => number): [number, number, number] {
  const next = rand || (() => crypto.getRandomValues(new Uint32Array(1))[0]);
  const n = () => 100 + (next() % 900);
  return [n(), n(), n()];
}

/**
 * 解卦翻頁手勢：滑動（水平移動夠多）或點一下（幾乎沒移動），回傳 'next'、'prev' 或 null。
 * 點右邊 40% 下一頁、左邊 40% 上一頁，中間不翻（留給選字、閱讀）。
 * dx/dy 是放開時相對按下的位移，dt 是按住多久（毫秒），x 是點的位置（相對翻頁區左邊），width 是翻頁區寬度。
 */
export function pageGesture({ dx, dy, dt, x, width }: { dx: number; dy: number; dt: number; x: number; width: number }): 'next' | 'prev' | null {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax >= 40 && ax > ay * 1.2) return dx < 0 ? 'next' : 'prev';
  if (ax < 10 && ay < 10 && dt < 600 && width > 0) {
    if (x > width * 0.6) return 'next';
    if (x < width * 0.4) return 'prev';
  }
  return null;
}

/** 鍵盤翻頁：回傳 +1、-1 或 0 */
export function pageKey(key: string): -1 | 0 | 1 {
  if (key === 'ArrowRight' || key === 'PageDown') return 1;
  if (key === 'ArrowLeft' || key === 'PageUp') return -1;
  return 0;
}
