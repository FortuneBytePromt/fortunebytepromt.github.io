// 每日一卦的白話：以當天的變爻為主，整卦只當背景。
import { yaoTopics, type DailyNote } from '../../lib/dailyNote';
import type { Reading } from '../../lib/iching';

interface Props {
  reading: Reading;
  notes: { base: DailyNote; changed: DailyNote };
}

export default function DailyAdvice({ reading: r, notes: { base, changed } }: Props) {
  const i = r.changeIndex;
  return (
    <>
      <section className="stack daily-note" aria-labelledby="daily-plain">
        <h2 id="daily-plain" className="section-title">
          今天的提醒
        </h2>
        <p className="daily-lead">{base.yao[i].advice}</p>
        <p>
          <strong>今日變爻（{r.yao.pos}）：</strong>
          {base.yao[i].plain}
        </p>
        <p>
          <strong>解讀：</strong>
          {base.reading.yao[i]}
        </p>
      </section>

      <section className="stack daily-note" aria-labelledby="daily-topics">
        <h2 id="daily-topics" className="section-title">
          感情、工作、財運怎麼看
        </h2>
        <p className="muted">照今天的變爻{r.yao.pos}來說。</p>
        <dl className="daily-topics">
          {yaoTopics(base, i).map(({ topic, text }) => (
            <div key={topic} className="card">
              <dt>{topic}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="stack daily-note" aria-labelledby="daily-gua">
        <h2 id="daily-gua" className="section-title">
          整卦的背景
        </h2>
        <p>
          <strong>{r.base.name}：</strong>
          {base.summary}
        </p>
        <p>
          <strong>卦辭白話：</strong>
          {base.guaci}
        </p>
        <p>
          <strong>接下來的方向：</strong>
          變爻之後成為<a href={`/gua/${String(r.changed.num).padStart(2, '0')}.html`}>{r.changed.name}</a>。{changed.summary}
        </p>
      </section>
    </>
  );
}
