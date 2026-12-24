// 起卦時的風景。還沒起卦，風景一直在變；得到三爻，地平線下的景先定下來；六爻齊了，上面的景也定下來。
import { useRef } from 'react';
import { LINE_NAMES, isMoving, type LineNumber } from '../../lib/dayan';
import { imageOf } from '../../lib/guabian';
import type { Image, Part, Scene } from '../../lib/scene';
import StageGlyph from './StageGlyph';
import { prefersStill, useScene } from './useScene';

/** 還沒起卦時輪流出現的景 */
const IDLE: [Image, Image][] = [
  ['山', '水'],
  ['天', '地'],
  ['火', '澤'],
  ['風', '山'],
  ['雷', '火'],
  ['澤', '風'],
  ['水', '雷'],
  ['地', '天'],
];
const IDLE_SECONDS = 5.5;
const IDLE_DIM = 0.6;

/** numbers：由初爻到上爻，還沒得到的是 null */
export default function CastStage({ numbers }: { numbers: (LineNumber | null)[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const lines = numbers.map((n) => (n === null ? null : n % 2 ? 0 : 1));
  const trigram = (from: number): Image | null => {
    const bits = lines.slice(from, from + 3);
    return bits.includes(null) ? null : imageOf(bits as number[]);
  };
  const want: Record<Part, Image | null> = { inner: trigram(0), outer: trigram(3) };
  const started = numbers.some((n) => n !== null);
  /** shown：畫布上已經有的景（undefined＝還在輪流換景）；換了一張新的畫布就重來 */
  const state = useRef({ scene: null as Scene | null, turn: 0, next: 0, shown: {} as Partial<Record<Part, Image | null>> });

  useScene(canvas, (scene: Scene, now: number) => {
    const s = state.current;
    const still = prefersStill();
    const fresh = s.scene !== scene;
    if (fresh) Object.assign(s, { scene, shown: {} });
    scene.dim = still ? (started ? 1 : IDLE_DIM) : scene.dim + ((started ? 1 : IDLE_DIM) - scene.dim) * 0.08;
    if (!started) {
      if (fresh || s.shown.inner !== undefined || (now >= s.next && !still)) {
        const [outer, inner] = IDLE[s.turn++ % IDLE.length];
        scene.morph('outer', outer, now, still ? 0 : 2.6);
        scene.morph('inner', inner, now, still ? 0 : 2.6);
        s.next = now + IDLE_SECONDS;
        s.shown = {};
        return true;
      }
      return false;
    }
    let changed = false;
    for (const part of ['inner', 'outer'] as const) {
      if (s.shown[part] === want[part]) continue;
      // 六爻一次完成時，下面的景先出來，上面的晚一點
      const wait = part === 'outer' && changed && want.outer ? 0.6 : 0;
      scene.morph(part, want[part], now + wait, still ? 0 : want[part] ? 1.8 : 1);
      s.shown[part] = want[part];
      changed = true;
    }
    return changed;
  });

  /** 還沒成三爻時，顯示這一半最新得到的那一爻 */
  const cell = (part: Part, from: number) => {
    const image = want[part];
    if (image) return <span className="gs-cell-image">{image}</span>;
    const n = numbers.slice(from, from + 3).filter((x) => x !== null).at(-1);
    return n ? (
      <span className="gs-cell-line">
        {LINE_NAMES[n]}
        {isMoving(n) && <em>會變</em>}
      </span>
    ) : null;
  };

  return (
    <div className="gs-stage gs-stage-cast" aria-hidden="true">
      <canvas ref={canvas} />
      <div className="gs-center">
        <StageGlyph lines={lines} moving={numbers.flatMap((n, i) => (n !== null && isMoving(n) ? [i] : []))} />
        {started ? (
          <div className="gs-cells">
            <div className="gs-cell gs-out" key={`o${want.outer}${numbers[3]}${numbers[4]}`}>
              {cell('outer', 3)}
            </div>
            <div className="gs-cell gs-in" key={`i${want.inner}${numbers[0]}${numbers[1]}`}>
              {cell('inner', 0)}
            </div>
          </div>
        ) : (
          <p className="gs-hint">
            心裡想著
            <br />
            要問的事
          </p>
        )}
      </div>
    </div>
  );
}
