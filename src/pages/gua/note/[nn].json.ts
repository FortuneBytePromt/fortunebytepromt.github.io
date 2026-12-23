// 每日一卦頁與占卜結果使用的白話摘要：/gua/note/01.json … 64.json
import type { APIRoute } from 'astro';
import { HEXAGRAMS } from '../../../lib/iching';
import { guaNote } from '../../../lib/guaNotes';
import { composeNote } from '../../../lib/dailyNote';
import { guaReading } from '../../../lib/yijing';
import replies from '../../../data/topic-replies.json';

const RAW = import.meta.glob<string>('../../../content/gua/*.md', { query: '?raw', import: 'default', eager: true });

export function getStaticPaths() {
  return HEXAGRAMS.map((h) => ({ params: { nn: String(h.num).padStart(2, '0') } }));
}

export const GET: APIRoute = ({ params }) => {
  const nn = params.nn!;
  const num = Number(nn);
  const note = guaNote(num);
  const raw = RAW[`../../../content/gua/${nn}.md`];
  if (!note || !raw) throw new Error(`第 ${nn} 卦沒有白話解讀`);
  const body = composeNote(num, note, raw, guaReading(num), replies[num - 1]);
  return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json; charset=utf-8' } });
};
