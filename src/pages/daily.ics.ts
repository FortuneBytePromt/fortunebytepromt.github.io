// 每日一卦的行事曆訂閱檔：/daily.ics（教學在 /phone.html）
import type { APIRoute } from 'astro';
import { taipeiDate } from '../lib/daily';
import { guaNote } from '../lib/guaNotes';
import { dailyCalendar } from '../lib/ics';

export const GET: APIRoute = () => {
  const body = dailyCalendar(taipeiDate(), (num) => {
    const note = guaNote(num);
    if (!note) throw new Error(`第 ${num} 卦沒有白話解讀`);
    return note;
  });
  return new Response(body, { headers: { 'content-type': 'text/calendar; charset=utf-8' } });
};
