// 網址對照：線上舊站（origin/main）的每個 .html，新站 dist/ 都必須有對應檔案，避免 SEO 斷層。
// 用法：npm run build && node tools/check-urls.mjs   （有缺漏時以非 0 結束）
import { execSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

// 刻意不保留的舊網址（皆未被連結、未列入 sitemap）
const RETIRED = new Map([
  ['fortune_yarrow.html', '空檔案（0 bytes）；蓍草版程式碼留在 git 歷史，屬藍圖 E'],
  ['articles/template.html', '內容為佔位範本'],
  ['admin-articles.html', '後台文章 CRUD 退役：公開頁從未讀取 articles 集合，文章改由 repo 管理'],
]);

const legacy = execSync('git ls-tree -r --name-only origin/main', { cwd: root, encoding: 'utf8' })
  .split('\n')
  .filter((f) => f.endsWith('.html'))
  // 舊站根目錄以外、非網頁的工具檔不在對照範圍
  .filter((f) => !f.startsWith('tools/') && !f.startsWith('node_modules/'));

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
if (missing.length) {
  console.log('缺少：\n  ' + missing.join('\n  '));
  process.exit(1);
}
