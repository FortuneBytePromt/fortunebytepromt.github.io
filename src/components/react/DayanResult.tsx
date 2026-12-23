// 大衍起卦的卦象：本卦 → 之卦，標出變爻。該看哪一句見 Answer.tsx。
import { guaciBody } from '../../lib/iching';
import { judge, movingLabel, type DayanReading } from '../../lib/dayan';
import Glyph from './Glyph';
import { guaHref } from './Answer';

export default function DayanResult({ reading: r }: { reading: DayanReading }) {
  const same = r.moving.length === 0;
  return (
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
        <span className="tag">{judge(r).title}</span>
        {!same && <span className="muted small">白色為變爻：{movingLabel(r)}</span>}
      </p>
    </div>
  );
}
