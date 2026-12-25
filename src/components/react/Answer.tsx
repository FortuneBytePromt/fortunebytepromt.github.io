// 占卜結果的主要回答：該看哪一句 → 依主題回覆 → 配不配得上。數字起卦與大衍起卦共用。
import { judge, type DayanReading, type Passage } from '../../lib/dayan';
import { HEALTH_NOTE, TOPICS, passageNote, topicReplies, type Notes } from '../../lib/answer';
import type { Topic } from '../../lib/topic';

export const guaHref = (num: number) => `/gua/${String(num).padStart(2, '0')}.html`;

function PassageBlock({ p, notes }: { p: Passage; notes: Notes | null }) {
  const { plain, reading } = passageNote(p, notes);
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

const Lines = ({ list }: { list: { role: string; text: string }[] | null }) => (
  <>
    {list?.map((x) => (
      <p key={x.role + x.text}>
        {x.role && <strong>{x.role}：</strong>}
        {x.text}
      </p>
    ))}
  </>
);

/** 先回覆問題看起來在問的方面，其他方面收在下面；看不出來就給整體的提醒，並把各方面攤開 */
function TopicReply({ r, topics, notes }: { r: DayanReading; topics: Topic[]; notes: Notes }) {
  const shown: (Topic | '整體')[] = topics.length ? topics : ['整體'];
  const rest = [...TOPICS, '整體' as const].filter((t) => !shown.includes(t));
  return (
    <div className="topic-reply">
      <h4 className="passage-title">{topics.length ? `放到${topics.map((t) => `「${t}」`).join('和')}來看` : '整體的提醒'}</h4>
      {shown.map((t) => (
        <div key={t} className="topic-lines">
          {shown.length > 1 && <p className="eyebrow">{t}</p>}
          <Lines list={topicReplies(r, t, notes)} />
        </div>
      ))}
      <p className="muted small">
        {topics.includes('健康') ? HEALTH_NOTE : '這是照上面的經文推出來的方向，不是保證。'}
        {topics.includes('財運') && '重大的財務決定請先問過專業人士。'}
      </p>
      <details open={!topics.length}>
        <summary>{topics.length ? '看其他方面' : '分方面來看'}</summary>
        <dl className="topic-list">
          {rest.map((t) => (
            <div key={t}>
              <dt>{t}</dt>
              <dd className="topic-lines">
                <Lines list={topicReplies(r, t, notes)} />
                {t === '健康' && <p className="muted small">{HEALTH_NOTE}</p>}
              </dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}

interface Props {
  reading: DayanReading;
  /** 數字起卦固定一個變爻，不顯示大衍斷法的依據 */
  byNumbers: boolean;
  /** 從問題看出來的方面；空的就給整體的提醒 */
  topics: Topic[];
  notes: Notes | null;
  failed: boolean;
}

export default function Answer({ reading: r, byNumbers, topics, notes, failed }: Props) {
  const j = judge(r);
  return (
    <section className="card card-lg stack dayan-judge" aria-labelledby="judge-title" style={{ '--stack-gap': '18px' } as React.CSSProperties}>
      <h3 id="judge-title" className="card-title">
        {byNumbers ? '先看這裡' : '斷吉凶看這裡'}
      </h3>
      <p>{byNumbers ? '數字起卦固定動一爻，看這條爻辭。本卦是現在的處境，之卦是接下來的方向。' : j.how}</p>
      <div className={j.main.length > 1 ? 'passages passages-2' : 'passages'}>
        {j.main.map((p) => (
          <PassageBlock key={p.role} p={p} notes={notes} />
        ))}
      </div>
      {failed && <p className="muted small">白話與解讀暫時載入不了，可以點卦名看全文。</p>}
      {j.still && <p>{j.still}</p>}

      {notes && <TopicReply r={r} topics={topics} notes={notes} />}

      <div className="notice" role="note">
        <strong>最後問自己：配不配得上？</strong>
        <br />
        卦裡的好話都有條件。
        {!byNumbers && '南蒯占到「黃裳元吉」，以為大吉，子服惠伯提醒他：忠信的事才行，不然一定失敗。'}
        回頭看上面這段話要求什麼，自己做得到嗎？
      </div>
      {!byNumbers && (
        <p className="muted small">
          <span className="tag">{j.basis === 'case' ? '有前例' : '推論'}</span> {j.basisNote}
        </p>
      )}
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
      {!byNumbers && j.background.length > 0 && (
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
  );
}
