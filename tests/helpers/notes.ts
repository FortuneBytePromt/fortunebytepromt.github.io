import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { composeNote, type DailyNote } from '../../src/lib/dailyNote';
import replies from '../../src/data/topic-replies.json';
import readings from '../../src/data/yijing-reading.json';

/** 和建置時一樣組出 /gua/note/NN.json（這裡直接讀 frontmatter，不經 Astro） */
export function noteOf(num: number): DailyNote {
  const md = readFileSync(`src/content/gua/${String(num).padStart(2, '0')}.md`, 'utf8').replace(/\r\n/g, '\n');
  const fm = parse(md.split('---\n')[1]);
  if (fm.yao?.length !== 6) throw new Error(`第 ${num} 卦的白話不是 6 爻`);
  return composeNote(num, fm, readings[num - 1], replies[num - 1]);
}
