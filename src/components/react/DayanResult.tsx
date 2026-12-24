// 大衍起卦的主畫面：本卦的風景變成之卦的風景，可以自己拖著看；下面說你和外面各變了什麼。
// 斷吉凶該看哪一句見 Answer.tsx。
import { useRef } from 'react';
import { judge, movingLabel, type DayanReading } from '../../lib/dayan';
import { readChange, type Side } from '../../lib/guabian';
import { shortName } from '../../lib/mirror';
import type { Scene } from '../../lib/scene';
import { guaHref } from './Answer';
import StageGlyph from './StageGlyph';
import { prefersStill, useScene } from './useScene';

/** 自動播放（秒）：線條浮現 → 停一下 → 變過去 →（動的爻少時）停一下再變回來 */
const APPEAR = 1.5;
const GO = 2.6;
const THERE = 5.6;
const RETURN = 8;
const HOME = 10.4;

/** 動一、兩爻以本卦為主，播完回到本卦；動三爻以上停在之卦 */
function progress(s: number, stay: boolean): number {
  if (s < GO) return 0;
  if (s < THERE) return (s - GO) / (THERE - GO);
  if (stay || s < RETURN) return 1;
  return Math.max(0, 1 - (s - RETURN) / (HOME - RETURN));
}

const Images = ({ side }: { side: Side }) => (
  <b>
    {side.from}
    {side.changed && (
      <>
        <span className="gs-arrow"> → </span>
        {side.to}
      </>
    )}
  </b>
);

/** 換行時斷在標點後面，不要把一個詞拆開 */
const Phrases = ({ text }: { text: string }) => (
  <>
    {(text.match(/[^，：]+[，：]?/g) ?? [text]).map((x, i) => (
      <span key={i} className="gs-phrase">
        {x}
      </span>
    ))}
  </>
);

function SideCard({ who, side, className }: { who: string; side: Side; className: string }) {
  return (
    <article className={`gs-side ${className}`}>
      <h4>
        {who}
        {side.changed ? '變了' : '沒變'}
        <Images side={side} />
      </h4>
      {side.image && (
        <p className="gs-image">
          <Phrases text={side.image} />
        </p>
      )}
      <p>{side.text}</p>
      {side.guard && (
        <p className="gs-guard">
          <strong>要防</strong>
          {side.guard}
        </p>
      )}
    </article>
  );
}

export default function DayanResult({ reading: r }: { reading: DayanReading }) {
  const c = readChange(r);
  const k = r.moving.length;
  const from = shortName(r.base.name);
  const to = shortName(r.changed.name);
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  /** begin：這一輪從什麼時候算起，null＝還沒開始；p：畫面上的進度；goal：拉桿拖到的位置 */
  const play = useRef({ scene: null as Scene | null, begin: null as number | null, auto: true, p: 0, goal: 0, shown: -1 });

  useScene(
    canvas,
    (scene: Scene, now: number) => {
      const s = play.current;
      const still = prefersStill();
      if (s.begin === null || s.scene !== scene) {
        s.scene = scene;
        s.begin = now;
        s.auto = !still && k > 0;
        scene.morph('inner', c.inner.from, now, still ? 0 : APPEAR);
        scene.morph('outer', c.outer.from, now, still ? 0 : APPEAR);
      }
      const t = now - s.begin;
      if (s.auto) s.p = progress(t, k >= 3);
      else if (still || Math.abs(s.goal - s.p) < 0.002) s.p = s.goal;
      else s.p += (s.goal - s.p) * 0.35; // 拖得再快，線條也是滑過去
      if (k && (t > GO || !s.auto)) {
        scene.scrub('inner', c.inner.from, c.inner.to, s.p);
        scene.scrub('outer', c.outer.from, c.outer.to, s.p);
      }
      if (s.p === s.shown) return false;
      s.shown = s.p;
      root.current?.style.setProperty('--p', s.p.toFixed(3));
      if (slider.current) {
        if (s.auto) slider.current.value = String(Math.round(s.p * 100));
        slider.current.setAttribute('aria-valuetext', s.p < 0.1 ? `${c.startLabel}，${r.base.name}` : s.p > 0.9 ? `${c.endLabel}，${r.changed.name}` : '正在變');
      }
    },
    0.4,
  );

  const where = (who: string, side: Side) => (side.changed ? `${who}從${side.from}變成${side.to}` : `${who}是${side.from}，沒有變`);
  const picture = `${k ? `${r.base.name}變成${r.changed.name}` : `${r.base.name}，沒有變爻`}。${where('外面', c.outer)}；${where('你', c.inner)}。`;

  return (
    <div className="gs" ref={root} style={{ '--p': 0 } as React.CSSProperties}>
      <div className="gs-stage" role="img" aria-label={picture}>
        <canvas ref={canvas} />
        <span className="gs-tag gs-tag-out">
          外面
          <Images side={c.outer} />
        </span>
        <span className="gs-tag gs-tag-in">
          你
          <Images side={c.inner} />
        </span>
        <div className="gs-center">
          <StageGlyph lines={r.numbers.map((n) => (n % 2 ? 0 : 1))} moving={r.moving} />
          <div className="gs-names">
            <span className={`gs-name gs-name-a gs-name-${from.length}`}>{from}</span>
            {k > 0 && <span className={`gs-name gs-name-b gs-name-${to.length}`}>{to}</span>}
          </div>
        </div>
      </div>

      <div className={k ? 'gs-track' : 'gs-track gs-track-still'}>
        <div className="gs-end">
          <p className="eyebrow">{c.startLabel}</p>
          <h3>
            <a href={guaHref(r.base.num)}>{r.base.name}</a>
          </h3>
          <p>
            <Phrases text={c.start} />
          </p>
        </div>
        {k > 0 && (
          <>
            <div className="gs-slide">
              <input
                ref={slider}
                type="range"
                min={0}
                max={100}
                defaultValue={0}
                aria-label={`從${r.base.name}變到${r.changed.name}`}
                // 手指一碰到就停止自動播放，不會和人搶拉桿
                onPointerDown={() => Object.assign(play.current, { auto: false, goal: play.current.p })}
                onChange={(e) => {
                  play.current.auto = false;
                  play.current.goal = Number(e.target.value) / 100;
                }}
              />
              <button
                type="button"
                className="link-btn small"
                onClick={() => {
                  // 減少動態時不播放，直接在兩卦之間切換
                  if (prefersStill()) {
                    play.current.goal = play.current.goal > 0.5 ? 0 : 1;
                    if (slider.current) slider.current.value = String(play.current.goal * 100);
                  } else Object.assign(play.current, { begin: null, auto: true, p: 0 });
                }}
              >
                再看一次怎麼變
              </button>
            </div>
            <div className="gs-end gs-end-b">
              <p className="eyebrow">{c.endLabel}</p>
              <h3>
                <a href={guaHref(r.changed.num)}>{r.changed.name}</a>
              </h3>
              <p>
                <Phrases text={c.end} />
              </p>
            </div>
          </>
        )}
      </div>

      <div className="gs-read">
        <div className="gs-who">
          <p className="gs-lead">
            <Phrases text={c.headline} />
          </p>
          <p>{c.detail}</p>
          {c.notes.map((x) => (
            <p key={x}>{x}</p>
          ))}
        </div>
        <div className="gs-sides">
          <SideCard who="你" side={c.inner} className="gs-side-in" />
          <SideCard who="外面" side={c.outer} className="gs-side-out" />
        </div>
        <p className="gs-rule">
          <span className="tag">{judge(r).title}</span>
          {k > 0 && `畫面上的白線是變爻：${movingLabel(r)}。`}
          {c.rule}
        </p>
      </div>
    </div>
  );
}
