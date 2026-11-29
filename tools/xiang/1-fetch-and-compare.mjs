// Fetch 小象傳 from Wikisource 周易 (source A, punctuated) and the 四部叢刊本 王弼注 edition
// (source B, transcribed from Song-dynasty print scans), then cross-verify every line.
import { writeFileSync, existsSync, readFileSync, mkdirSync } from 'node:fs';

const UA = { 'User-Agent': 'fortunebyte-xiang-check/1.0 (text verification script)' };
const NAMES = ('乾 坤 屯 蒙 需 訟 師 比 小畜 履 泰 否 同人 大有 謙 豫 隨 蠱 臨 觀 噬嗑 賁 剝 復 无妄 大畜 頤 大過 坎 離 ' +
  '咸 恒 遯 大壯 晉 明夷 家人 睽 蹇 解 損 益 夬 姤 萃 升 困 井 革 鼎 震 艮 漸 歸妹 豐 旅 巽 兌 渙 節 中孚 小過 既濟 未濟').split(' ');
mkdirSync('cache', { recursive: true });

async function api(params) {
  const key = 'cache/' + encodeURIComponent(JSON.stringify(params)).slice(0, 180) + '.json';
  if (existsSync(key)) return JSON.parse(readFileSync(key, 'utf8'));
  const u = new URL('https://zh.wikisource.org/w/api.php');
  u.search = new URLSearchParams({ format: 'json', formatversion: '2', ...params });
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(u, { headers: UA });
    const body = await r.text();
    if (body.startsWith('{')) {
      writeFileSync(key, body);
      await new Promise((res) => setTimeout(res, 1500)); // be polite
      return JSON.parse(body);
    }
    if (attempt >= 5) throw new Error('Wikisource: ' + body.slice(0, 120));
    await new Promise((res) => setTimeout(res, 15000 * (attempt + 1))); // rate limited: back off
  }
}

const clean = (s) =>
  s.replace(/-\{([^}]*)\}-/g, '$1').replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1').replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(/<[^>]+>/g, '').replace(/'''/g, '').trim();

// ---------- Source A ----------
const A = {};
const wikitext = {};
for (const chunk of [NAMES.slice(0, 40), NAMES.slice(40)]) {
  const j = await api({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: chunk.map((n) => `周易/${n}`).join('|') });
  for (const p of j.query.pages) {
    if (p.missing) throw new Error('missing page ' + p.title);
    wikitext[p.title.replace('周易/', '')] = p.revisions[0].slots.main.content;
  }
}
for (let i = 0; i < 64; i++) {
  if (!wikitext[NAMES[i]]) throw new Error('no wikitext for ' + NAMES[i]);
  const lines = wikitext[NAMES[i]].split('\n');
  const start = lines.findIndex((l) => /^\*'''象曰：'''/.test(l));
  const block = [];
  for (let k = start + 1; k < lines.length; k++) {
    if (/^\*'''/.test(lines[k]) || /^\{\{/.test(lines[k]) || /^;/.test(lines[k])) break;
    if (lines[k].trim()) block.push(lines[k]);
  }
  const big = block.filter((l) => /^\*\*(?!\*)/.test(l)).map((l) => clean(l.replace(/^\*+/, '')));
  const small = block.filter((l) => /^\*#/.test(l)).map((l) => clean(l.replace(/^\*#+/, '')));
  A[i + 1] = { name: NAMES[i], big, small };
}

// ---------- Source B ----------
let B = '';
for (const v of ['卷一', '卷二', '卷三', '卷四', '卷五', '卷六']) {
  const j = await api({ action: 'parse', page: `周易 (四部叢刊本)/${v}`, prop: 'text', variant: 'zh-hant' });
  B += j.parse.text
    .replace(/<small[\s\S]*?<\/small>/g, '') // 王弼注
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&#?\w+;/g, '');
}

// ---------- normalize & verify ----------
const VARIANTS = { 隂: '陰', 无: '無', 于: '於', 恆: '恒', 濳: '潛', 潜: '潛', 脩: '修', 爲: '為', 衆: '眾', 遯: '遁', 旣: '既', 筭: '算', 閒: '間', 嘗: '嘗', 冺: '泯', 敎: '教', 黃: '黃', 寔: '實', 卽: '即', 説: '說', 兊: '兌', 决: '決', 凖: '準', 甞: '嘗', 羣: '群', 歴: '歷', 姦: '奸', 婬: '淫', 盃: '杯', 綫: '線', 着: '著', 甯: '寧', 啓: '啟', 戸: '戶', 槀: '稿', 㝠: '冥', 隣: '鄰', 鄉: '鄉', 德: '德', 悳: '德', 眞: '真', 淸: '清', 亾: '亡', 秊: '年', 竝: '並', 虛: '虛', 噐: '器', 祕: '秘', 晉: '晉', 晋: '晉', 頥: '頤', 蹇: '蹇', 夬: '夬', 録: '錄', 暱: '昵', 峯: '峰', 昬: '昏', 皐: '皋', 剛: '剛', 鬬: '鬥', 鬭: '鬥', 欵: '款' };
const norm = (s) => [...s.replace(/[^\p{Script=Han}]/gu, '')].map((c) => VARIANTS[c] || c).join('');
const NB = norm(B);

const report = [];
let ok = 0, total = 0;
const out = {};
for (let n = 1; n <= 64; n++) {
  const { name, big, small } = A[n];
  const expected = n <= 2 ? 7 : 6;
  if (small.length !== expected) report.push(`#${n} ${name}: 小象 ${small.length} 條（應為 ${expected}）`);
  out[n] = { name, daxiang: big[0] || '', xiang: small.slice(0, 6), yong: n <= 2 ? small[6] : undefined };
  for (const [k, s] of small.entries()) {
    total++;
    if (NB.includes(norm(s))) ok++;
    else report.push(`#${n} ${name} 第${k + 1}條 B 中找不到：${s}`);
  }
  if (big[0] && !NB.includes(norm(big[0]))) report.push(`#${n} ${name} 大象 B 中找不到：${big[0]}`);
}
writeFileSync('xiang-a.json', JSON.stringify(out, null, 1));
writeFileSync('b-normalized.txt', NB);
console.log(`小象：${ok} / ${total} 條在來源 B 逐字吻合（正規化後）`);
console.log(report.join('\n') || '（全部吻合）');
