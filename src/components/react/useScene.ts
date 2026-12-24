// 讓畫布跟著時間重畫：看不到時停下來、最多每秒三十格（畫得慢的手機自動再放慢）、螢幕倍率最多算到 2，手機才不會發燙。
import { useEffect, useRef, type RefObject } from 'react';
import { Scene } from '../../lib/scene';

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
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const scene = new Scene();
    const still = prefersStill();
    let raf = 0;
    let before = 0;
    let now = 0;
    /** 最近畫一格要多少毫秒 */
    let cost = 0;
    let w = 0;
    let h = 0;

    const draw = (always = false) => {
      const changed = latest.current(scene, now) !== false;
      if (w && h && (changed || always || !still)) scene.draw(ctx, w, h, now, still ? 3 : now + 3);
    };
    const frame = (ms: number) => {
      raf = requestAnimationFrame(frame);
      if (before && ms - before < Math.max(30, cost * 2.5)) return;
      now += before ? Math.min(0.1, (ms - before) / 1000) : 0;
      before = ms;
      const began = performance.now();
      draw();
      cost += (performance.now() - began - cost) * 0.1;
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
    const ro = new ResizeObserver(() => {
      const d = Math.min(2, window.devicePixelRatio || 1);
      w = el.clientWidth;
      h = el.clientHeight;
      el.width = Math.round(w * d);
      el.height = Math.round(h * d);
      ctx.setTransform(d, 0, 0, d, 0, 0);
      draw(true);
    });
    const onHide = () => run(seen && !document.hidden);
    io.observe(el);
    ro.observe(el);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      run(false);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [canvas, near]);
}
