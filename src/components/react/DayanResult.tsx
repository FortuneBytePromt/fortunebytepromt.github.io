// 大衍起卦的結果：站在哪裡（卦）→ 動在哪裡（爻）→ 配不配得上（人）。
import { useEffect, useState } from 'react';
import { guaciBody } from '../../lib/iching';
import { judge, movingLabel, type DayanReading, type Passage } from '../../lib/dayan';
import { dailyNoteUrl, type DailyNote } from '../../lib/dailyNote';
import Glyph from './Glyph';

const pad = (n: number) => String(n).padStart(2, '0');
const guaHref = (num: number) => `/gua/${pad(num)}.html`;
type Notes = Record<number, DailyNote>;

async function loadNote(num: number): Promise<[number, DailyNote]> {
  const res = await fetch(dailyNoteUrl(num));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return [num, await res.json()];
}

function PassageBlock({ p, notes }: { p: Passage; notes: Notes | null }) {
  const note = notes?.[p.hexagram.num];
  const plain = p.part === 'guaci' ? note?.guaci : note?.yao[p.part]?.plain;
  const reading = p.part === 'guaci' ? note?.reading.guaci : note?.reading.yao[p.part];
  return (
    <article className="passage">
      <p className="eyebrow">{p.role}</p>
      <h4 className="passage-title">
        <a href={guaHref(p.hexagram.num)}>{p.label}</a>
        {p.part === 'guaci' && <span className="muted small"> 卦辭</span>}
      </h4>
      <p className="result-guaci">{p.text}</p>
      {p.xiang && <p className="muted small">象曰：{p.xiang}</p>}
      {plain && (
        <p>
          <strong>白話：</strong>
          {plain}
        </p>
      )}
      {reading && (
        <p>
          <strong>解讀：</strong>
          {reading}
        </p>
      )}
    </article>
  );
}

const Brief = ({ p }: { p: Passage }) => (
  <li>
    <span className="muted">{p.role}　</span>
    <a href={guaHref(p.hexagram.num)}>{p.label}</a>：{p.text}
  </li>
);

export default function DayanResult({ reading: r }: { reading: DayanReading }) {
  const j = judge(r);
  const same = r.moving.length === 0;
  const [notes, setNotes] = useState<Notes | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setNotes(null);
    setFailed(false);
    Promise.all([...new Set([r.base.num, r.changed.num])].map(loadNote))
      .then((list) => alive && setNotes(Object.fromEntries(list)))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [r]);

  return (
    <>
      <div className="card card-lg result-main dayan-pair">
        <div className="dayan-gua">
          <Glyph num={r.base.num} changeIndex={r.moving} size="lg" />
          <p className="eyebrow">本卦 · 第 {r.base.num} 卦</p>
          <h3 className="result-name">
            <a href={guaHref(r.base.num)}>{r.base.name}</a>
          </h3>
          <p className="muted small">{guaciBody(r.base)}</p>
        </div>
        {!same && (
          <>
            <span className="dayan-arrow" aria-hidden="true">
              →
            </span>
            <div className="dayan-gua">
              <Glyph num={r.changed.num} size="lg" />
              <p className="eyebrow">之卦 · 第 {r.changed.num} 卦</p>
              <h3 className="result-name">
                <a href={guaHref(r.changed.num)}>{r.changed.name}</a>
              </h3>
              <p className="muted small">{guaciBody(r.changed)}</p>
            </div>
          </>
        )}
        <p className="dayan-moving">
          <span className="tag">{j.title}</span>
          {!same && <span className="muted small">白色為變爻：{movingLabel(r)}</span>}
        </p>
      </div>

      <section className="card card-lg stack dayan-judge" aria-labelledby="judge-title" style={{ '--stack-gap': '18px' } as React.CSSProperties}>
        <h3 id="judge-title" className="card-title">
          先看這裡
        </h3>
        <p>{j.how}</p>
        <div className={j.main.length > 1 ? 'passages passages-2' : 'passages'}>
          {j.main.map((p) => (
            <PassageBlock key={p.role} p={p} notes={notes} />
          ))}
        </div>
        {failed && <p className="muted small">白話與解讀暫時載入不了，可以點卦名看全文。</p>}
        {j.still && <p>{j.still}</p>}
        <div className="notice" role="note">
          <strong>最後問自己：配不配得上？</strong>
          <br />
          卦裡的好話都有條件。南蒯占到「黃裳元吉」，以為大吉，子服惠伯提醒他：忠信的事才行，不然一定失敗。回頭看上面這段話要求什麼，自己做得到嗎？
        </div>
        <p className="muted small">
          <span className="tag">{j.basis === 'case' ? '有前例' : '推論'}</span> {j.basisNote}
        </p>
        {j.zhuxi && (
          <details>
            <summary>朱熹怎麼看</summary>
            <p className="muted small">{j.zhuxi.note}</p>
            <ul className="briefs">
              {j.zhuxi.passages.map((p) => (
                <Brief key={p.label} p={p} />
              ))}
            </ul>
          </details>
        )}
        {j.background.length > 0 && (
          <details>
            <summary>其他相關的卦爻辭（當背景，不拿來斷吉凶）</summary>
            <ul className="briefs">
              {j.background.map((p) => (
                <Brief key={p.role + p.label} p={p} />
              ))}
            </ul>
          </details>
        )}
      </section>
    </>
  );
}
