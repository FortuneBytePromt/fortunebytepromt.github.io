// 網址對照：改版前舊站（清單凍結在 legacy-urls.json，取自 commit bfbe3e3）的每個 .html，新站 dist/ 都必須有對應檔案，避免 SEO 斷層。
// 用法：npm run build && node tools/check-urls.mjs   （有缺漏時以非 0 結束）
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

// 刻意不保留的舊網址（皆未被連結、未列入 sitemap）
const RETIRED = new Map([
  ['fortune_yarrow.html', '空檔案（0 bytes）；蓍草版程式碼留在 git 歷史，屬藍圖 E'],
  ['articles/template.html', '內容為佔位範本'],
  ['admin-articles.html', '後台文章 CRUD 退役：公開頁從未讀取 articles 集合，文章改由 repo 管理'],
]);

const legacy = JSON.parse(readFileSync(root + 'tools/legacy-urls.json', 'utf8'));

const missing = [];
let ok = 0;
for (const f of legacy) {
  if (RETIRED.has(f)) continue;
  const p = root + 'dist/' + f;
  if (existsSync(p) && statSync(p).size > 0) ok++;
  else missing.push(f);
}

console.log(`舊站網頁 ${legacy.length} 個：新站已涵蓋 ${ok}、刻意退役 ${RETIRED.size}、缺少 ${missing.length}`);
for (const [f, why] of RETIRED) console.log(`  退役 ${f}：${why}`);
if (missing.length) console.log('缺少：\n  ' + missing.join('\n  '));

// ---- sitemap：每筆網址都要有實際檔案、與該頁 canonical 一致、且不是 noindex 頁 ----
const SITE = 'https://fortunebytepromt.github.io';
const sitemap = readFileSync(root + 'dist/sitemap-0.xml', 'utf8');
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const sitemapProblems = [];
for (const loc of locs) {
  const path = loc.slice(SITE.length);
  const file = root + 'dist' + (path === '/' ? '/index.html' : path);
  if (!existsSync(file)) {
    sitemapProblems.push(`${loc} → 找不到檔案`);
    continue;
  }
  const html = readFileSync(file, 'utf8');
  const canonical = (html.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
  if (canonical !== loc) sitemapProblems.push(`${loc} → canonical 為 ${canonical}`);
  if (/<meta name="robots" content="noindex"/.test(html)) sitemapProblems.push(`${loc} → noindex 頁不應列入`);
}
console.log(`sitemap ${locs.length} 筆：問題 ${sitemapProblems.length}`);
if (sitemapProblems.length) console.log('  ' + sitemapProblems.join('\n  '));

if (missing.length || sitemapProblems.length) process.exit(1);
