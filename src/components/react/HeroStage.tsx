// 占卜頁最上面的風景：八個卦輪流出現，一個變成下一個。要變的那幾爻先亮成白色，然後整片風景跟著變。
import { useRef, useState } from 'react';
import { SHOWCASE } from '../../lib/guabian';
import type { Scene } from '../../lib/scene';
import { prefersStill, useScene } from './useScene';

/** 秒：第一個卦停多久、之後每個卦停多久、要變的爻提早多久亮起來、風景變過去要多久 */
const FIRST = 4.6;
const STAY = 8;
const LIGHT = 1;
const CHANGE = 2.6;

const after = (at: number) => (at + 1) % SHOWCASE.length;
const differ = (a: number, b: number) => SHOWCASE[a].bits.flatMap((x, i) => (x === SHOWCASE[b].bits[i] ? [] : [i]));

const Name = ({ at, className }: { at: number; className: string }) => {
  const { short } = SHOWCASE[at];
  return <span className={`gs-name gs-name-${short.length} ${className}`}>{short}</span>;
};

export default function HeroStage() {
  const canvas = useRef<HTMLCanvasElement>(null);
  /** at：現在的卦；from：剛剛的卦（名字要淡出）；moving：亮成白色的爻 */
  const [view, setView] = useState<{ at: number; from: number | null; moving: number[] }>({ at: 0, from: null, moving: [] });
  const state = useRef({ scene: null as Scene | null, at: 0, next: 0, phase: 'rest' as 'rest' | 'lit' | 'changing' });

  useScene(canvas, (scene: Scene, now: number) => {
    const s = state.current;
    const still = prefersStill();
    // 窄螢幕的字放在下面，地平線要高一點；數字和 .gs-hero-gua 的 top 一致
    scene.horizon = innerWidth <= 760 ? 0.34 : 0.5;
    const show = (seconds: number) => {
      scene.morph('outer', SHOWCASE[s.at].outer, now, seconds);
      scene.morph('inner', SHOWCASE[s.at].inner, now, seconds);
    };
    if (s.scene !== scene) {
      s.scene = scene;
      s.next = now + FIRST;
      show(still ? 0 : 1.6);
      return true;
    }
    if (still) return false;
    if (s.phase === 'rest' && now >= s.next - LIGHT) {
      s.phase = 'lit';
      const moving = differ(s.at, after(s.at));
      setView((v) => ({ ...v, moving }));
    } else if (s.phase === 'lit' && now >= s.next) {
      s.phase = 'changing';
      const from = s.at;
      s.at = after(from);
      s.next = now + STAY;
      show(CHANGE);
      setView({ at: s.at, from, moving: differ(from, s.at) });
    } else if (s.phase === 'changing' && now >= s.next - STAY + CHANGE) {
      s.phase = 'rest';
      setView((v) => ({ ...v, moving: [] }));
    }
  });

  const { bits, name, says } = SHOWCASE[view.at];
  // 第一個卦一進來就看得到；之後的才淡入
  const enter = view.from === null ? '' : 'gs-enter';
  return (
    <div className="gs-hero-art" aria-hidden="true">
      <canvas ref={canvas} />
      <div className="gs-hero-gua">
        <div className="gs-glyph gs-glyph-live">
          {bits
            .map((b, i) => (
              <span key={i} className={`gs-line ${i < 3 ? 'gs-in' : 'gs-out'} ${b ? 'gs-yin' : 'gs-yang'}${view.moving.includes(i) ? ' gs-moving' : ''}`}>
                <i />
                <i />
              </span>
            ))
            .reverse()}
        </div>
        <div className="gs-names">
          {view.from !== null && <Name key={view.from} at={view.from} className="gs-leave" />}
          <Name key={view.at} at={view.at} className={enter} />
        </div>
      </div>
      <p className={`gs-hero-says ${enter}`} key={name}>
        <b>{name}</b>
        {says}
      </p>
    </div>
  );
}
