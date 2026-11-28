// 一次性轉換：把舊站文章頁的內容逐字搬進新站資料檔。
//  - Y_0001、E_*、F_* → src/data/articles.json（內容 HTML，移除 inline style / script，保留 class 供樣式使用）
//  - Y_0002–Y_0009（八宮卦行）→ src/data/palaces.json（只存卦序與導言；卦辭爻辭改由 gua.json 產生）
// 八宮卦序以京房八宮演算法計算（本宮→一世…五世→遊魂→歸魂），並與舊頁比對：
// 舊站 Y_0004–Y_0009 與演算法完全一致；Y_0002、Y_0003 混用了「下卦相同」分法（有重複與遺漏），以演算法為準。
// 用法：node tools/convert-articles.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';

const root = fileURLToPath(new URL('..', import.meta.url));
const gua = JSON.parse(readFileSync(root + 'src/data/gua.json', 'utf8'));
const mapping = JSON.parse(readFileSync(root + 'src/data/hexagramsMapping.json', 'utf8'));
const byName = new Map(gua.map((h) => [h.name, h]));

const load = (f) => parse(readFileSync(root + f, 'utf8'));
const text = (el) => (el ? el.text.replace(/\s+/g, ' ').trim() : '');

function meta(doc) {
  const m = text(doc.querySelector('.article-meta'));
  return {
    date: (m.match(/\d{4}-\d{2}-\d{2}/) || [''])[0],
    category: ((m.match(/分類：\s*([^|]+)/) || [, ''])[1] || '').trim(),
  };
}

function clean(el) {
  el.querySelectorAll('script, style').forEach((n) => n.remove());
  el.querySelectorAll('[style]').forEach((n) => n.removeAttribute('style'));
  return el.innerHTML
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
}

// ---- 一般文章 ----
const ARTICLES = [
  { id: 'Y_0001', group: 'learn' },
  { id: 'E_0001', group: 'case' },
  { id: 'E_0002', group: 'case' },
  { id: 'F_0001', group: 'notes' },
  { id: 'F_0002', group: 'notes' },
];

const articles = ARTICLES.map(({ id, group }) => {
  const doc = load(`${id}.html`);
  const content = doc.querySelector('.article-content') || doc.querySelector('article');
  content.querySelectorAll('.navigation, .article-header').forEach((n) => n.remove());
  const firstP = text(content.querySelector('p'));
  let html = clean(content);
  if (id === 'Y_0001') {
    // 舊表頭標反了：內容是「列＝下卦、欄＝上卦」（例：乾列兌欄為夬＝澤天夬，上澤下天）
    const before = html;
    html = html.replace('上卦↓<br>下卦→', '下卦↓<br>上卦→');
    if (html === before) throw new Error('Y_0001 找不到預期的表頭文字');
    console.log('Y_0001：表頭「上卦↓下卦→」更正為「下卦↓上卦→」');
  }
  return {
    id,
    group,
    title: text(doc.querySelector('.article-title')) || text(doc.querySelector('title')).replace(/ - FortuneByte$/, ''),
    description: firstP.slice(0, 110),
    ...meta(doc),
    html,
  };
});

// ---- 八宮（京房八宮）----
// 三爻由下而上，1 = 陽（標準記法，與 iching.ts 的舊站記法相反，僅在此腳本內使用）
const STD = { 天: '111', 澤: '110', 火: '101', 雷: '100', 風: '011', 水: '010', 山: '001', 地: '000' };
const NAME_OF = Object.fromEntries(Object.entries(STD).map(([k, v]) => [v, k]));
const flip = (bits, idxs) => bits.map((b, i) => (idxs.includes(i) ? 1 - b : b));
const numOf = (bits) => {
  const lower = NAME_OF[bits.slice(0, 3).join('')];
  const upper = NAME_OF[bits.slice(3).join('')];
  return mapping[upper + lower].number;
};

/** 京房八宮：本宮 → 一世…五世 → 遊魂（五世的四爻變回）→ 歸魂（遊魂的下卦還原本宮） */
function jingFangPalace(trigram) {
  const base = [...STD[trigram], ...STD[trigram]].map(Number);
  const worlds = [0, 1, 2, 3, 4, 5].map((n) => flip(base, [...Array(n).keys()]));
  const youhun = flip(worlds[5], [3]);
  const guihun = flip(youhun, [0, 1, 2]);
  return [...worlds, youhun, guihun].map(numOf);
}

const PALACE_PAGES = [
  ['Y_0002', '天', '乾'], ['Y_0003', '澤', '兌'], ['Y_0004', '火', '離'], ['Y_0005', '雷', '震'],
  ['Y_0006', '風', '巽'], ['Y_0007', '水', '坎'], ['Y_0008', '山', '艮'], ['Y_0009', '地', '坤'],
];
const fmt = (arr) => arr.map((n) => gua.find((h) => h.num === n).name).join('、');
const corrections = [];
let matched = 0;

const palaces = PALACE_PAGES.map(([id, trigram, palace]) => {
  const doc = load(`${id}.html`);
  const legacy = doc.querySelectorAll('.hexagram-title').map((n) => {
    const h = byName.get(text(n));
    if (!h) throw new Error(`${id}：gua.json 找不到「${text(n)}」`);
    return h.num;
  });
  const hexagrams = jingFangPalace(trigram);
  if (JSON.stringify(legacy) === JSON.stringify(hexagrams)) matched++;
  else corrections.push(`${id}（${palace}宮）舊頁「${fmt(legacy)}」\n      → 京房八宮「${fmt(hexagrams)}」`);
  const content = doc.querySelector('.article-content') || doc;
  return {
    id,
    palace,
    trigram,
    title: text(doc.querySelector('.article-title')),
    intro: text(content.querySelector('p')),
    ...meta(doc),
    hexagrams,
    legacyHexagrams: legacy,
  };
});

// 八宮應恰好涵蓋 64 卦各一次
const all = palaces.flatMap((p) => p.hexagrams);
if (new Set(all).size !== 64) throw new Error(`八宮未完整涵蓋 64 卦：${new Set(all).size}`);
const warnings = [
  `京房八宮演算法重現舊頁 ${matched}/8 頁（其餘以演算法為準）`,
  ...corrections,
];

writeFileSync(root + 'src/data/articles.json', JSON.stringify(articles, null, 2) + '\n');
writeFileSync(root + 'src/data/palaces.json', JSON.stringify(palaces, null, 2) + '\n');
console.log(`文章 ${articles.length} 篇、卦行 ${palaces.length} 頁`);
for (const a of articles) console.log(` - ${a.id} ${a.title} | ${a.date} | ${a.category} | ${a.html.length} 字元`);
console.log(warnings.join('\n  '));
