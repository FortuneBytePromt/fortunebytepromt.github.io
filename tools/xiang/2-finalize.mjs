// Build the final 小象 text: source A (Wikisource 周易) corrected with evidence from
// B (四部叢刊本 王弼注, Song print) and C (周易正義, 十三經注疏). Every final line must
// appear verbatim (after normalization) in B or C.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
const UA = { 'User-Agent': 'fortunebyte-xiang-check/1.0 (text verification script)' };
mkdirSync('cache', { recursive: true });
async function api(params) {
  const key = 'cache/' + encodeURIComponent(JSON.stringify(params)).slice(0, 180) + '.json';
  if (existsSync(key)) return JSON.parse(readFileSync(key, 'utf8'));
  const u = new URL('https://zh.wikisource.org/w/api.php');
  u.search = new URLSearchParams({ format: 'json', formatversion: '2', ...params });
  for (let a = 0; ; a++) {
    const t = await (await fetch(u, { headers: UA })).text();
    if (t.startsWith('{')) { writeFileSync(key, t); await new Promise((r) => setTimeout(r, 1500)); return JSON.parse(t); }
    if (a > 5) throw new Error(t.slice(0, 100));
    await new Promise((r) => setTimeout(r, 15000 * (a + 1)));
  }
}

// ---- Source C: 周易正義 ----
const list = await api({ action: 'query', list: 'allpages', apprefix: '周易正義/', aplimit: '200' });
const titles = list.query.allpages.map((p) => p.title);
let C = '';
for (let i = 0; i < titles.length; i += 45) {
  const j = await api({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: titles.slice(i, i + 45).join('|') });
  for (const p of j.query.pages) C += p.revisions?.[0]?.slots?.main?.content || '';
}
C = C.replace(/-\{([^}]*)\}-/g, '$1');

const VARIANTS = JSON.parse(readFileSync('variants.json', 'utf8'));
Object.assign(VARIANTS, { 乗: '乘', 乆: '久', 舎: '舍', 逺: '遠', 宼: '寇', 愼: '慎', 𢘆: '恒', 𠮷: '吉', 歳: '歲', 賔: '賓', 聦: '聰', 顚: '顛', 曵: '曳', 朶: '朵', 䑕: '鼠', 冝: '宜', 㛰: '婚', 𥙿: '裕', 𣅳: '昃', 𡵨: '岐', 蔾: '藜', 薫: '薰', 閴: '闃', 絶: '絕', 徃: '往', 闚: '窺', 剋: '克', 祐: '佑', 屍: '尸', 鼔: '鼓' });
const norm = (s) => [...s.replace(/\{\{另\|([^|}]*)\|([^}]*)\}\}/g, '$1').replace(/[^\p{Script=Han}]/gu, '')].map((c) => VARIANTS[c] || c).join('');
const NB = readFileSync('b-normalized.txt', 'utf8');
const NBn = norm(NB); // re-normalize B with the extended variant table
const NC = norm(C);

const A = JSON.parse(readFileSync('xiang-a.json', 'utf8'));
// Simplified-conversion artifacts found in A, fixed with the reading of B (宋本) — per occurrence.
const FIXES = [
  [17, 1, '系小子', '係小子'], [17, 2, '系丈夫', '係丈夫'], [44, 0, '系于金柅', '繫于金柅'],
  [40, 2, '亦可丑也', '亦可醜也'], [53, 2, '離群丑也', '離群醜也'],
  [53, 4, '得所愿也', '得所願也'], [59, 1, '得愿也', '得願也'], [61, 1, '中心愿也', '中心願也'],
  [62, 4, '密云不雨', '密雲不雨'], [29, 3, '剛柔济也', '剛柔際也'],
  // A dropped a character / wrong word; B and C both read:
  [60, 1, '不出門庭，失時極也', '不出門庭凶，失時極也'],
  [4, 5, '利禦寇', '利用禦寇'], // B、C 皆作「利用禦寇」
  [14, 3, '明辨晰也', '明辯晢也'], // B、C 皆作「明辯晢也」
  [43, 1, '莫夜有戎，得中道也', '有戎勿恤，得中道也'], // B：象曰有戎勿恤得中道也
  [61, 2, '可鼓或罷', '或鼓或罷'], // B：或鼔或罷位不當也
];
// 經 B/C 比對後仍保留 A 的讀法（B 為抽取漏字、異體或轉錄錯誤；C 未收該卦）：
const KEEP_A = {
  '3/0': 'B 漏「桓」', '5/1': 'A、B 皆作「以吉終也」，C 為疏文改寫', '41/0': '「已／巳」古刻同形',
  '47/4': 'B 系統性漏抓「說」', '49/1': '「已／巳」古刻同形', '51/0': 'B 為異體字（𧈅、𥬇）且漏「也」',
  '59/0': 'B 該字無法辨識', '59/1': '王弼本作「机」，B 作「機」為異體', '61/5': 'B 轉錄錯誤「翰昔聲」',
  '62/4': '「已／巳」古刻同形', '62/5': '「已／巳」古刻同形',
};
const tpl = (s) => s.replace(/\{\{另\|([^|}]*)\|([^}]*)\}\}/g, '$2'); // 同人「墉」、大有「車」: take the reading B/C use

const final = {};
const log = [];
let inB = 0, inC = 0, both = 0, neither = [];
for (let n = 1; n <= 64; n++) {
  const g = A[n];
  const lines = [...g.xiang, ...(g.yong ? [g.yong] : [])].map(tpl);
  for (const [fn, k, from, to] of FIXES) if (fn === n) {
    if (!lines[k].includes(from)) throw new Error(`fix not applicable #${n}/${k}: ${from}`);
    lines[k] = lines[k].replace(from, to);
    log.push(`#${n}${g.name} 第${k + 1}條：「${from}」→「${to}」`);
  }
  final[n] = { name: g.name, xiang: lines.slice(0, 6), ...(g.yong ? { yong: lines[6] } : {}) };
  for (const [k, s] of lines.entries()) {
    const x = norm(s), b = NBn.includes(x), c = NC.includes(x);
    if (b) inB++; if (c) inC++; if (b && c) both++;
    if (!b && !c) {
      const why = KEEP_A[`${n}/${k}`];
      if (why) log.push(`#${n}${g.name} 第${k + 1}條 保留 A：${s}（${why}）`);
      else neither.push(`#${n}${g.name} 第${k + 1}條：${s}`);
    }
  }
}
writeFileSync('xiang-final.json', JSON.stringify(final, null, 1));
const total = Object.values(final).reduce((a, g) => a + g.xiang.length + (g.yong ? 1 : 0), 0);
console.log(`共 ${total} 條；B 吻合 ${inB}、C 吻合 ${inC}、B 與 C 都吻合 ${both}`);
console.log('修正：\n' + log.join('\n'));
console.log('B、C 都找不到：\n' + (neither.join('\n') || '（無）'));
