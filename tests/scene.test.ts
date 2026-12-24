import { describe, expect, it } from 'vitest';
import { IMAGES, Scene, type Image, type Part } from '../src/lib/scene';
import { flatPainter, type Painter } from '../src/lib/scene-paint';

const PARTS: Part[] = ['outer', 'inner'];

/** 假畫布：只記下線條的座標 */
function drawn(scene: Scene, w: number, h: number, now: number): number[] {
  const points: number[] = [];
  const nothing = () => {};
  const paint: Painter = { resize: nothing, fill: nothing, half: nothing, line: (pts) => points.push(...pts), end: nothing, wait: nothing, drop: nothing };
  scene.draw(paint, w, h, now);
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

  it('地平線可以放在高一點的地方（手機第一屏），上下兩邊都還在自己的範圍裡', () => {
    for (const image of IMAGES) {
      const scene = new Scene();
      scene.horizon = 0.34;
      for (const part of PARTS) scene.morph(part, image, 0, 0);
      const points = drawn(scene, 390, 531, 9);
      expect(points.length).toBeGreaterThan(20 * 121 * 2);
      expect(points.every(Number.isFinite), image).toBe(true);
    }
  });

  it('沒有顯示卡可用時，一般畫布也畫得出來，而且每次裁切都有收回', () => {
    const calls: Record<string, number> = {};
    const ctx = new Proxy({} as Record<string | symbol, unknown>, {
      get: (_, key) => (key === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => void (calls[String(key)] = (calls[String(key)] ?? 0) + 1)),
      set: () => true,
    });
    const paint = flatPainter({ getContext: () => ctx } as unknown as HTMLCanvasElement)!;
    const scene = new Scene();
    for (const part of PARTS) scene.morph(part, '天', 0, 0);
    paint.resize(390, 400, 2);
    scene.draw(paint, 390, 400, 1);
    expect(calls.stroke).toBeGreaterThan(20);
    expect(calls.save).toBe(2);
    expect(calls.restore).toBe(2);
  });

  it('畫面大小改變時照樣畫得出來（手機轉橫）', () => {
    const scene = new Scene();
    for (const part of PARTS) scene.morph(part, '水', 0, 2);
    drawn(scene, 390, 400, 1);
    expect(drawn(scene, 800, 340, 1.1).every(Number.isFinite)).toBe(true);
  });
});
