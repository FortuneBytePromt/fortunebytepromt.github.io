import { describe, expect, it } from 'vitest';
import { IMAGES, Scene, type Image, type Part } from '../src/lib/scene';

const PARTS: Part[] = ['outer', 'inner'];

/** 假畫布：只記下線條的座標 */
function fakeCanvas() {
  const points: number[] = [];
  const nothing = () => {};
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get(target, key) {
      if (key === 'createLinearGradient') return () => ({ addColorStop: nothing });
      if (key === 'moveTo' || key === 'lineTo') return (x: number, y: number) => points.push(x, y);
      return key in target ? target[key] : nothing;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, points };
}

function drawn(scene: Scene, w: number, h: number, now: number): number[] {
  const { ctx, points } = fakeCanvas();
  scene.draw(ctx, w, h, now);
  return points;
}

describe('起卦的風景', () => {
  it('八種景、上下兩邊、手機到寬螢幕，畫出來的座標都是正常的數字', () => {
    for (const [w, h] of [[320, 358], [375, 260], [730, 300], [1080, 480]])
      for (const image of IMAGES)
        for (const part of PARTS)
          for (const now of [0, 7.7, 3600]) {
            const scene = new Scene();
            scene.morph(part, image, now, 0);
            const points = drawn(scene, w, h, now);
            const where = `${image} ${part} ${w}x${h} 第 ${now} 秒`;
            expect(points.length, where).toBeGreaterThan(5 * 121 * 2);
            expect(points.every(Number.isFinite), where).toBe(true);
          }
  });

  it('任何一種景都能變成另一種，變到一半也畫得出來', () => {
    for (const from of IMAGES)
      for (const to of IMAGES)
        for (const p of [0, 0.3, 0.7, 1]) {
          const scene = new Scene();
          for (const part of PARTS) scene.scrub(part, from, to, p);
          const points = drawn(scene, 390, 400, 5);
          expect(points.length > 0 && points.every(Number.isFinite), `${from}→${to} ${p}`).toBe(true);
        }
  });

  it('變到一半改變目標，會從現在的樣子接下去，不會跳一下', () => {
    const scene = new Scene();
    const go = (image: Image | null, now: number) => PARTS.forEach((part) => scene.morph(part, image, now, 2));
    go('山', 0);
    drawn(scene, 390, 400, 0);
    const before = drawn(scene, 390, 400, 1.2);
    go('火', 1.2);
    const after = drawn(scene, 390, 400, 1.2);
    expect(after).toHaveLength(before.length);
    expect(Math.max(...after.map((v, i) => Math.abs(v - before[i])))).toBeLessThan(0.01);
  });

  it('畫面大小改變時照樣畫得出來（手機轉橫）', () => {
    const scene = new Scene();
    for (const part of PARTS) scene.morph(part, '水', 0, 2);
    drawn(scene, 390, 400, 1);
    expect(drawn(scene, 800, 340, 1.1).every(Number.isFinite)).toBe(true);
  });
});
