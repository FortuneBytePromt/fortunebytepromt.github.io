// @ts-check
import { defineConfig } from 'astro/config';

import react from '@astrojs/react';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';

// 不應出現在搜尋結果的功能頁（需登入或後台）
const NOINDEX = /\/(admin|history|login|register)\.html$/;

// https://astro.build/config
export default defineConfig({
  site: 'https://fortunebytepromt.github.io',
  // 'preserve'：about.astro → about.html、gua/index.astro → gua/index.html、gua/[nn].astro → gua/01.html
  // 與舊站網址完全一致，避免 SEO 斷層。
  build: { format: 'preserve' },
  integrations: [
    react(),
    mdx(),
    sitemap({ filter: (page) => !NOINDEX.test(page) }),
  ],
});
