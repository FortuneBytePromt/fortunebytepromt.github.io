// @ts-check
import { defineConfig } from 'astro/config';

import react from '@astrojs/react';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';

// 不應出現在搜尋結果的功能頁（需登入、後台、離線頁）
const NOINDEX = /\/(admin|history|login|register|offline)\.html$/;
// 以 src/pages/<dir>/index.astro 輸出的路由
const DIR_INDEXES = new Set(['/gua', '/yizhuan']);

/**
 * @astrojs/sitemap 在 build.format 'preserve' 下會輸出不含副檔名的網址（/gua/01），
 * 但頁面實際檔案與 canonical 都是 /gua/01.html。轉成一致的形式，避免 sitemap 與 canonical 不符。
 * @param {string} url
 */
function toCanonicalUrl(url) {
  const u = new URL(url);
  if (u.pathname === '/') return u.href;
  // 子資料夾的 index.astro（sitemap 會輸出成 /gua，實際檔案是 /gua/index.html）
  if (DIR_INDEXES.has(u.pathname.replace(/\/$/, ''))) u.pathname = u.pathname.replace(/\/?$/, '/index.html');
  else if (u.pathname.endsWith('/')) u.pathname += 'index.html';
  else if (!/\.[a-z0-9]+$/i.test(u.pathname)) u.pathname += '.html';
  return u.href;
}

// https://astro.build/config
export default defineConfig({
  site: 'https://fortunebytepromt.github.io',
  // 'preserve'：about.astro → about.html、gua/index.astro → gua/index.html、gua/[nn].astro → gua/01.html
  // 與舊站網址完全一致，避免 SEO 斷層。
  build: { format: 'preserve' },
  integrations: [
    react(),
    mdx(),
    sitemap({
      serialize(item) {
        const url = toCanonicalUrl(item.url);
        return NOINDEX.test(url) ? undefined : { ...item, url };
      },
    }),
  ],
});
