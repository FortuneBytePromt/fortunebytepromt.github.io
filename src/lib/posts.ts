// Markdown 文章（src/content/articles/*.md）。新增文章只要放一個 .md 檔：
// 網址為 /articles/<檔名>.html，會自動出現在文章列表與 sitemap；
// frontmatter 的 faq 會顯示成「常見問題」區塊並輸出 FAQPage 結構化資料。
import type { AstroComponentFactory } from 'astro/runtime/server/index.js';

export interface FaqItem {
  q: string;
  a: string;
}

export interface PostFrontmatter {
  title: string;
  description: string;
  /** 發布日 YYYY-MM-DD */
  date: string;
  /** 最後更新日 YYYY-MM-DD（選填） */
  updated?: string;
  /** 文章頁上方的小標，例「易經教學」 */
  category: string;
  /** 文章列表的分區：learn＝易經內容深度學習、case＝占卜實例、notes＝隨手記 */
  group: 'learn' | 'case' | 'notes';
  faq?: FaqItem[];
}

export interface Post {
  slug: string;
  frontmatter: PostFrontmatter;
  Content: AstroComponentFactory;
}

interface MarkdownModule {
  frontmatter: PostFrontmatter;
  Content: AstroComponentFactory;
}

const modules = import.meta.glob<MarkdownModule>('../content/articles/*.md', { eager: true });

/** YAML 會把未加引號的 2026-11-29 解析成 Date（Astro 再轉成 ISO 字串）；統一轉回 YYYY-MM-DD */
function ymd(v: unknown): string {
  const s = v instanceof Date ? v.toISOString() : String(v ?? '');
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : s;
}

/** 所有文章，新到舊 */
export const POSTS: Post[] = Object.entries(modules)
  .map(([path, mod]) => ({
    slug: path.split('/').pop()!.replace(/\.md$/, ''),
    frontmatter: {
      ...mod.frontmatter,
      date: ymd(mod.frontmatter.date),
      ...(mod.frontmatter.updated ? { updated: ymd(mod.frontmatter.updated) } : {}),
    },
    Content: mod.Content,
  }))
  .sort((a, b) => b.frontmatter.date.localeCompare(a.frontmatter.date));

/** F_0001、F_0002 沿用舊站根目錄網址，其餘在 /articles/ 底下 */
export const isRootPost = (slug: string) => /^F_\d{4}$/.test(slug);

export const postPath = (slug: string) => (isRootPost(slug) ? `/${slug}.html` : `/articles/${slug}.html`);
