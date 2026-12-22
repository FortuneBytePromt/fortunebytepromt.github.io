// 八宮文章的白話解讀（src/content/palaces/<Y_000n>.md）。有檔案的宮才會顯示解讀，其餘維持原樣。
// 內文寫整宮的說明；各卦在宮裡的角色與常見問題寫在 frontmatter。欄位缺漏時建置會失敗。
import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import type { FaqItem } from './posts';

export interface PalaceNoteFrontmatter {
  title: string;
  description: string;
  /** 最後更新日 YYYY-MM-DD */
  updated: string;
  /** 一句話重點 */
  summary: string;
  /** 本宮、一世…歸魂，共 8 筆 */
  roles: string[];
  faq: FaqItem[];
}
export interface PalaceNote extends PalaceNoteFrontmatter {
  Content: AstroComponentFactory;
}

const modules = import.meta.glob<{ frontmatter: PalaceNoteFrontmatter; Content: AstroComponentFactory }>(
  '../content/palaces/*.md',
  { eager: true },
);

const NOTES = new Map(
  Object.entries(modules).map(([path, { frontmatter: fm, Content }]) => {
    const id = path.split('/').pop()!.replace(/\.md$/, '');
    const missing = (['title', 'description', 'updated', 'summary'] as const).filter((k) => !fm[k]);
    if (!/^Y_000[2-9]$/.test(id) || missing.length || fm.roles?.length !== 8 || !fm.faq?.length) {
      throw new Error(`${path} 格式不完整（缺：${missing.join('、') || '檔名、8 個 roles 或 faq'}）`);
    }
    // YAML 會把未加引號的日期解析成 Date
    const d: unknown = fm.updated;
    const updated = (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);
    return [id, { ...fm, updated, Content } satisfies PalaceNote] as const;
  }),
);

export const palaceNote = (id: string): PalaceNote | undefined => NOTES.get(id);
