// 每日一卦頁與大衍起卦結果使用的白話摘要：/gua/note/01.json … 64.json
import type { APIRoute } from 'astro';
import { HEXAGRAMS } from '../../../lib/iching';
import { guaNote } from '../../../lib/guaNotes';
import { topicLeads, type DailyNote } from '../../../lib/dailyNote';
import { guaReading } from '../../../lib/yijing';

const RAW = import.meta.glob<string>('../../../content/gua/*.md', { query: '?raw', import: 'default', eager: true });

export function getStaticPaths() {
  return HEXAGRAMS.map((h) => ({ params: { nn: String(h.num).padStart(2, '0') } }));
}

export const GET: APIRoute = ({ params }) => {
  const nn = params.nn!;
  const note = guaNote(Number(nn));
  const raw = RAW[`../../../content/gua/${nn}.md`];
  if (!note || !raw) throw new Error(`第 ${nn} 卦沒有白話解讀`);
  const { guaci, yao } = guaReading(Number(nn));
  const body: DailyNote = {
    summary: note.summary,
    guaci: note.guaci,
    yao: note.yao.map(({ plain, advice }) => ({ plain, advice })),
    topics: topicLeads(raw),
    reading: { guaci, yao },
  };
  return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json; charset=utf-8' } });
};
