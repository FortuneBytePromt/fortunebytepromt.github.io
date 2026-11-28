// 產生起卦演算法的「黃金標準答案」：
// 直接從舊站 fortune.html 擷取 calculateHexagram() 的原始程式碼（不手抄），
// 搭配舊站 64gua.js 執行，跑遍所有有效組合，輸出 tests/fixtures/legacy-golden.json。
// 起卦結果只取決於 n1%8、n2%8、n3%6，所以 8×8×6 = 384 組即涵蓋全部情況。
// 用法：node tools/gen-legacy-golden.mjs（需在舊檔仍存在時執行；fixture 已提交，之後不必重跑）
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'fortune.html', 'utf8');
const guaSrc = readFileSync(root + '64gua.js', 'utf8');

const start = html.indexOf('const lower = n1 % 8');
const fuLine = html.indexOf('const fuJson = ', start);
if (start < 0 || fuLine < 0) throw new Error('在 fortune.html 找不到舊起卦程式碼');
const body = html.slice(start, html.indexOf('\n', fuLine));

const legacy = vm.runInContext(
  `${guaSrc}\n;(function legacy(n1, n2, n3) {\n${body}\n` +
    `return { baseJsonKey, baseYaoName, yaoText, changedJson, huJson, fuJson };\n})`,
  vm.createContext({}),
);

// 104%8=0、102%6=0：用真實三位數覆蓋每個餘數
const cases = [];
for (let a = 0; a < 8; a++)
  for (let b = 0; b < 8; b++)
    for (let c = 0; c < 6; c++) {
      const n = [104 + a, 104 + b, 102 + c];
      cases.push({ n, out: legacy(...n) });
    }

mkdirSync(root + 'tests/fixtures', { recursive: true });
writeFileSync(root + 'tests/fixtures/legacy-golden.json', JSON.stringify(cases) + '\n');
console.log(`已輸出 ${cases.length} 組舊演算法結果`);
