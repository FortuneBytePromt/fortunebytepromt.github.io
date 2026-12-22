// 卦頁的白話解讀（src/content/gua/<卦序兩位數>.md）。有檔案的卦才會顯示解讀區塊，其餘維持只有原文。
// 內文寫「卦象、感情、工作、財運」等段落；六爻白話與常見問題寫在 frontmatter。欄位缺漏時建置會失敗。
import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import type { FaqItem } from './posts';

export interface GuaNoteFrontmatter {
  title: string;
  description: string;
  /** 發布日 YYYY-MM-DD */
  date: string;
  /** 一句話重點 */
  summary: string;
  /** 卦辭白話 */
  guaci: string;
  /** 由初爻到上爻，共 6 筆 */
  yao: { plain: string; advice: string }[];
  faq: FaqItem[];
}
export interface GuaNote extends GuaNoteFrontmatter {
  Content: AstroComponentFactory;
}

const modules = import.meta.glob<{ frontmatter: GuaNoteFrontmatter; Content: AstroComponentFactory }>(
  '../content/gua/*.md',
  { eager: true },
);

const NOTES = new Map(
  Object.entries(modules).map(([path, { frontmatter: fm, Content }]) => {
    const num = Number(path.match(/(\d{2})\.md$/)?.[1]);
    const missing = (['title', 'description', 'date', 'summary', 'guaci'] as const).filter((k) => !fm[k]);
    if (!(num >= 1 && num <= 64) || missing.length || fm.yao?.length !== 6 || !fm.faq?.length) {
      throw new Error(`${path} 格式不完整（缺：${missing.join('、') || '檔名、6 個爻或 faq'}）`);
    }
    // YAML 會把未加引號的日期解析成 Date
    const d: unknown = fm.date;
    const date = (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);
    return [num, { ...fm, date, Content } satisfies GuaNote] as const;
  }),
);

export const guaNote = (num: number): GuaNote | undefined => NOTES.get(num);
