// 讓畫布跟著時間重畫：看不到時停下來、最多每秒三十格、畫得慢的手機自動少畫幾格，才不會發燙或卡住捲動。
import { useEffect, useRef, type RefObject } from 'react';
import { Scene } from '../../lib/scene';
import { flatPainter, glPainter } from '../../lib/scene-paint';

export const prefersStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * tick 在每一格畫之前呼叫。now 只在看得到的時候前進，所以捲出畫面再回來，動畫會接著播。
 * 減少動態時畫面不動，tick 回傳 false 代表這一格不用重畫。near：畫面露出多少才開始計時。
 */
export function useScene(canvas: RefObject<HTMLCanvasElement | null>, tick: (scene: Scene, now: number) => boolean | void, near = 0.01) {
  const latest = useRef(tick);
  latest.current = tick;

  useEffect(() => {
    const el = canvas.current;
    let paint = el && (glPainter(el) ?? flatPainter(el));
    if (!el || !paint) return;
    const scene = new Scene();
    const still = prefersStill();
    let raf = 0;
    let before = 0;
    let now = 0;
    /** 兩格至少隔多少毫秒 */
    let gap = 30;
    let count = 0;
    let w = 0;
    let h = 0;

    const draw = (always = false) => {
      const changed = latest.current(scene, now) !== false;
      if (paint && w && h && (changed || always || !still)) scene.draw(paint, w, h, now, still ? 3 : now + 3);
    };
    const frame = (ms: number) => {
      raf = requestAnimationFrame(frame);
      if (before && ms - before < gap) return;
      now += before ? Math.min(0.25, (ms - before) / 1000) : 0;
      before = ms;
      const began = performance.now();
      draw();
      count++;
      // 量兩次真正的時間：線條是排隊等顯示卡畫的，要等它畫完才算
      if (count === 45 || count === 150) {
        paint?.wait();
        gap = Math.max(gap, Math.min(110, (performance.now() - began) * 3));
      }
    };
    const run = (on: boolean) => {
      cancelAnimationFrame(raf);
      before = 0;
      if (on) raf = requestAnimationFrame(frame);
    };

    let seen = false;
    const io = new IntersectionObserver(
      ([e]) => {
        seen = e.isIntersecting && e.intersectionRatio >= (now ? 0 : near);
        run(seen && !document.hidden);
      },
      { threshold: [0, near] },
    );
    const fit = () => {
      w = el.clientWidth;
      h = el.clientHeight;
      paint?.resize(w, h, window.devicePixelRatio || 1);
      draw(true);
    };
    const ro = new ResizeObserver(fit);
    const onHide = () => run(seen && !document.hidden);
    // 手機把分頁丟到背景太久，顯示卡會把畫布收回去；還回來時重畫
    const onLost = (e: Event) => {
      e.preventDefault();
      paint = null;
    };
    const onBack = () => {
      paint = glPainter(el);
      fit();
    };
    io.observe(el);
    ro.observe(el);
    document.addEventListener('visibilitychange', onHide);
    el.addEventListener('webglcontextlost', onLost);
    el.addEventListener('webglcontextrestored', onBack);
    return () => {
      run(false);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onHide);
      el.removeEventListener('webglcontextlost', onLost);
      el.removeEventListener('webglcontextrestored', onBack);
      if (!el.isConnected) paint?.drop();
    };
  }, [canvas, near]);
}
