// 一次性轉換：把舊站的 64gua.js（全域 const）轉成 Astro 可 import 的 JSON。
// 用 vm 直接執行原檔，確保卦辭/爻辭逐字一致、爻的順序與原本 Object.keys 順序相同。
// 用法：node tools/convert-gua.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = fileURLToPath(new URL('..', import.meta.url));
const src = readFileSync(root + '64gua.js', 'utf8');

const ctx = vm.createContext({});
const { guaData, hexagramsMapping } = vm.runInContext(
  src + '\n;({ guaData, hexagramsMapping })',
  ctx,
);

const hexagrams = Object.entries(guaData)
  .map(([key, v]) => ({
    num: Number(key.split('_')[0]),
    key,
    name: key.split('_').slice(1).join('_'),
    guaci: v['卦辭'],
    yao: Object.entries(v['爻辭']).map(([pos, text]) => ({ pos, text })),
  }))
  .sort((a, b) => a.num - b.num);

if (hexagrams.length !== 64) throw new Error(`預期 64 卦，實得 ${hexagrams.length}`);
for (const h of hexagrams) {
  if (h.yao.length !== 6) throw new Error(`${h.key} 爻數不是 6`);
}

mkdirSync(root + 'src/data', { recursive: true });
writeFileSync(root + 'src/data/gua.json', JSON.stringify(hexagrams, null, 2) + '\n');
writeFileSync(
  root + 'src/data/hexagramsMapping.json',
  JSON.stringify(hexagramsMapping, null, 2) + '\n',
);
console.log(`已輸出 ${hexagrams.length} 卦、${Object.keys(hexagramsMapping).length} 筆上下卦對照`);
