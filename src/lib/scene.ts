// 大衍起卦的風景：上卦在地平線上方（外面，藍線），下卦在地平線下方（你自己，金線）。
// 八種圖案都是同樣多條線、每條同樣多個點，所以任何一種都能順順地變成另一種——卦一變，風景就跟著變。
// 只有計算和畫布，不碰 React；減少動態時，呼叫端固定 t 就會是靜止的一張圖。

export const IMAGES = ['天', '澤', '火', '雷', '風', '水', '山', '地'] as const;
export type Image = (typeof IMAGES)[number];

/** 每條線的點數。雷的折角每 5 點一折，所以是 5 的倍數加 1 */
const M = 121;
const TAU = Math.PI * 2;

/** 透明度、線寬、虛線的實段、空段、位移（像素） */
type Style = [alpha: number, width: number, on: number, off: number, shift: number];

interface Region {
  w: number;
  h: number;
  /** true＝地平線上方 */
  up: boolean;
  /** 線的數量 */
  n: number;
}

/** 填入第 i 條線的點：x 由左到右，y 是離地平線多遠（0 到 h） */
type Pattern = (i: number, r: Region, t: number, out: Float32Array) => Style;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, e: number) => a + (b - a) * e;
const ease = (v: number) => (v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2);
const smooth = (v: number) => v * v * (3 - 2 * v);

/** 固定的亂數：同樣的輸入永遠得到同樣的值，畫面才不會每一格都跳 */
function rnd(i: number, k = 0): number {
  const v = Math.sin(i * 127.1 + k * 311.7 + 17.3) * 43758.5453;
  return v - Math.floor(v);
}

function noise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = smooth(x - xi);
  const v = smooth(y - yi);
  const at = (a: number, b: number) => rnd(a + b * 57, 9);
  return mix(mix(at(xi, yi), at(xi + 1, yi), u), mix(at(xi, yi + 1), at(xi + 1, yi + 1), u), v);
}

// ---------- 八種圖案 ----------

/** 天：星星繞著中心轉出來的軌跡。上下都是天時，會接成整圈 */
const sky: Pattern = (i, { w, h, up, n }, t, out) => {
  const r0 = h * 0.3;
  const r = r0 + (Math.hypot(w / 2, h) - r0) * ((i + 0.5) / n);
  for (let m = 0; m < M; m++) {
    const a = (Math.PI * m) / (M - 1);
    out[m * 2] = w / 2 - Math.cos(a) * r;
    out[m * 2 + 1] = Math.sin(a) * r;
  }
  const turn = r * (rnd(i, 3) * TAU + t * 0.05);
  return [0.35 + 0.65 * rnd(i, 4), rnd(i, 5) > 0.8 ? 1.8 : 1.1, r * (0.3 + 0.8 * rnd(i, 1)), r * (0.12 + 0.4 * rnd(i, 2)), up ? -turn : turn];
};

/** 地：上方是一層層平躺的地層；下方是往遠處收攏的田壟 */
const earth: Pattern = (i, { w, h, up, n }, t, out) => {
  const d = (i + 0.5) / n;
  if (up) {
    const y = h * d ** 1.3;
    const amp = h * (0.006 + 0.05 * d);
    for (let m = 0; m < M; m++) {
      const u = m / (M - 1);
      out[m * 2] = u * w;
      out[m * 2 + 1] = Math.max(0, y + amp * Math.sin(TAU * (u * 1.1 + d * 0.55) + t * 0.12) + amp * 0.5 * Math.sin(TAU * (u * 2.3 - d) - t * 0.09));
    }
    return [0.85 - 0.35 * d, 1.1, 60, 0, 0];
  }
  const k = d * 2 - 1;
  const spread = Math.max(w * 1.15, h * 2.2);
  for (let m = 0; m < M; m++) {
    const s = m / (M - 1);
    const p = s ** 1.7;
    out[m * 2] = w / 2 + k * (w * 0.17 + p * spread) + Math.sin(s * 3.2 + t * 0.2 + k) * h * 0.012 * p;
    out[m * 2 + 1] = h * s;
  }
  return [0.45 + 0.45 * (1 - Math.abs(k)), 1.1, 60, 0, 0];
};

/** 山峰：離中線多遠、遠近、高度、寬度。單位是山區的高度，所以寬螢幕是兩旁多幾座山，不會把山拉扁 */
const PEAKS = [
  [-0.42, 0.5, 0.76, 0.46],
  [0.44, 0.62, 1, 0.55],
  [0.1, 0.88, 0.72, 0.44],
  [0.88, 0.22, 0.42, 0.36],
  [-0.9, 0.26, 0.46, 0.36],
  [-0.1, 0.08, 0.16, 0.3],
  [-1.42, 0.66, 0.92, 0.56],
  [1.5, 0.52, 0.8, 0.5],
  [1.16, 0.9, 0.66, 0.44],
  [-1.98, 0.3, 0.5, 0.44],
  [2.12, 0.72, 0.95, 0.56],
  [-2.5, 0.6, 0.78, 0.5],
  [2.7, 0.3, 0.45, 0.4],
] as const;

/** x 是離中線多遠（以高度為單位），d 是遠近 */
function mountainHeight(x: number, d: number): number {
  let z = 0;
  for (const [px, pd, ph, pr] of PEAKS) {
    const r = Math.hypot(x - px, (d - pd) * 0.75) / pr;
    if (r < 1) z = Math.max(z, ph * (1 - r) ** 1.15);
  }
  const ridge = 1 - Math.abs(noise(x * 7.2 + 40, d * 6) * 2 - 1);
  return z * (0.78 + 0.34 * ridge) + 0.018 * noise(x * 12 + 40, d * 12);
}

const mountainCache = new Map<string, Float32Array>();
/** 山不會動，算一次就好。由近到遠，被前面擋住的地方貼著前面的稜線走 */
function mountainLines({ w, h, n }: Region): Float32Array {
  const key = `${w}|${h}|${n}`;
  let all = mountainCache.get(key);
  if (!all) {
    all = new Float32Array(n * M);
    const front = new Float32Array(M);
    for (let i = 0; i < n; i++) {
      const d = i / (n - 1);
      for (let m = 0; m < M; m++) {
        front[m] = Math.max(front[m], h * (0.36 * d + 0.58 * mountainHeight(((m / (M - 1) - 0.5) * w) / h, d)));
        all[i * M + m] = front[m];
      }
    }
    if (mountainCache.size > 12) mountainCache.clear();
    mountainCache.set(key, all);
  }
  return all;
}

/** 山：一層疊一層的稜線 */
const mountain: Pattern = (i, r, _t, out) => {
  const all = mountainLines(r);
  for (let m = 0; m < M; m++) {
    const y = all[i * M + m];
    out[m * 2] = (m / (M - 1)) * r.w;
    out[m * 2 + 1] = r.up ? y : r.h - y;
  }
  const d = i / (r.n - 1);
  return [0.95 - 0.5 * d, 1.1, 60, 0, 0];
};

/** 水：上方是斜斜落下的雨；下方是一層層推過來的浪 */
const water: Pattern = (i, { w, h, up, n }, t, out) => {
  if (up) {
    const x = w * (((i + rnd(i, 1)) / n) * 1.16 - 0.04);
    const slant = h * 0.16;
    for (let m = 0; m < M; m++) {
      const s = m / (M - 1);
      out[m * 2] = x - slant * s;
      out[m * 2 + 1] = h * (1 - s);
    }
    const on = h * (0.08 + 0.22 * rnd(i, 2));
    return [0.4 + 0.6 * rnd(i, 3), rnd(i, 5) > 0.7 ? 1.7 : 1.1, on, on * (0.5 + 1.1 * rnd(i, 4)), -(t * h * (0.55 + 0.4 * rnd(i, 6)) + 900 * rnd(i, 7))];
  }
  const d = (i + 0.6) / n;
  const y0 = h * (0.02 + 0.96 * d ** 1.5);
  const amp = h * (0.006 + 0.075 * d ** 1.25);
  const wave = (w * 0.35 + h * 0.65) * (0.16 + 0.5 * d);
  for (let m = 0; m < M; m++) {
    const x = (m / (M - 1)) * w;
    const a = (TAU * (x - w / 2)) / wave + i * 0.62 - t * (0.9 - 0.35 * d);
    const crest = 1 - 2 * Math.abs(Math.sin(a / 2)) ** 1.25;
    out[m * 2] = x;
    out[m * 2 + 1] = Math.max(0, y0 - amp * crest);
  }
  return [0.4 + 0.55 * d, 1 + 0.5 * d, 60, 0, 0];
};

/** 漣漪的中心：x、離地平線多遠、大小 */
const DROPS = [
  [0.5, 0.52, 1],
  [0.16, 0.3, 0.42],
  [0.83, 0.72, 0.5],
] as const;

/** 澤：平靜的湖面，漣漪一圈圈散開 */
const lake: Pattern = (i, { w, h, n }, t, out) => {
  const g = i % 5 < 3 ? 0 : (i % 5) - 2;
  const per = g ? n / 5 : (n * 3) / 5;
  const k = g ? Math.floor(i / 5) : Math.floor(i / 5) * 3 + (i % 5);
  const phase = (k / per + t * (g ? 0.05 : 0.028) + g * 0.31) % 1;
  const [cx, cy, size] = DROPS[g];
  const rx = (w * 0.42 + h * 0.5) * size * phase ** 0.9;
  for (let m = 0; m < M; m++) {
    const a = (TAU * m) / (M - 1) + 0.6;
    out[m * 2] = w * cx + Math.cos(a) * rx;
    out[m * 2 + 1] = h * cy + Math.sin(a) * rx * 0.27;
  }
  return [Math.sin(Math.PI * phase ** 0.7) ** 0.8, 1.2, 60, 0, 0];
};

/** 火舌：離中線多遠、高度、寬度（以高度為單位，由中間往兩旁排） */
const TONGUES = [
  [0.02, 1, 0.3],
  [-0.4, 0.66, 0.22],
  [0.46, 0.74, 0.23],
  [-0.84, 0.86, 0.26],
  [0.92, 0.58, 0.2],
  [-1.3, 0.56, 0.2],
  [1.36, 0.88, 0.27],
  [-1.76, 0.8, 0.25],
  [1.84, 0.6, 0.21],
  [-2.22, 0.6, 0.21],
  [2.3, 0.82, 0.26],
] as const;

/** 火：上方是貼著地平線的太陽，光往外燒；下方是往上竄的火焰 */
const fire: Pattern = (i, { w, h, up, n }, t, out) => {
  if (up) {
    const r0 = h * 0.5;
    const rings = Math.round(n * 0.22);
    if (i < rings) {
      const r = r0 * (1 - 0.045 * i);
      for (let m = 0; m < M; m++) {
        const a = (Math.PI * m) / (M - 1);
        out[m * 2] = w / 2 - Math.cos(a) * r;
        out[m * 2 + 1] = Math.sin(a) * r;
      }
      return [1 - (0.75 * i) / rings, 1.2, 60, 0, 0];
    }
    const k = (i - rings + 0.5) / (n - rings);
    const a = Math.PI * k;
    const reach = (0.55 + 0.45 * rnd(i, 1)) * (0.9 + 0.1 * Math.sin(t * 1.7 + i * 2.1));
    const lx = (w / 2 - r0) * reach;
    const ly = h * 0.52 * reach;
    for (let m = 0; m < M; m++) {
      const s = m / (M - 1);
      const b = a + Math.sin(s * 6 - t * 1.6 + i * 1.7) * 0.045 * s;
      out[m * 2] = w / 2 - Math.cos(b) * (r0 * 1.07 + lx * s);
      out[m * 2 + 1] = Math.max(0, Math.sin(b) * (r0 * 1.07 + ly * s));
    }
    return [0.55 + 0.45 * rnd(i, 2), 1.3, 60, 0, 0];
  }
  const sparks = Math.round(n / 9);
  if (i < sparks) {
    // 火星：很短的虛線，順著熱氣往上飄
    const x = w * (0.1 + 0.8 * ((i + rnd(i, 1)) / sparks));
    for (let m = 0; m < M; m++) {
      const s = m / (M - 1);
      out[m * 2] = x + h * 0.09 * Math.sin(s * 7 + i * 2 + t * 0.4);
      out[m * 2 + 1] = h * (1 - s);
    }
    return [0.75, 1.8, 2.5, h * (0.3 + 0.35 * rnd(i, 2)), -(t * h * (0.16 + 0.12 * rnd(i, 3)) + 500 * rnd(i, 4))];
  }
  const count = TONGUES.filter(([x]) => Math.abs(x) * h < w / 2 + h * 0.2).length;
  const g = (i - sparks) % count;
  const [x0, tall, wide] = TONGUES[g];
  // 同一條火舌由外到內畫好幾層輪廓
  const layer = Math.floor((i - sparks) / count) / Math.ceil((n - sparks) / count);
  const size = 1 - 0.86 * layer;
  const top = h * 0.96 * tall * size ** 0.8 * (0.95 + 0.05 * Math.sin(t * 2.3 + g * 2.1 + layer * 2));
  for (let m = 0; m < M; m++) {
    const s = (m / (M - 1)) * 2 - 1;
    const v = 1 - Math.abs(s) ** 1.1;
    const belly = 2.7 * (v + 0.03) ** 0.5 * (1 - v) ** 1.45 * size ** 0.85 * wide;
    const lean = wide * (0.95 * Math.sin(v * 4.3 - t * 1.5 + g * 1.9 + layer * 0.35) + 0.14 * Math.sin(v * 8 - t * 2.9 + g)) * v ** 1.25 * (0.55 + 0.45 * size);
    out[m * 2] = w / 2 + h * (x0 + lean + Math.sign(s) * belly);
    out[m * 2 + 1] = h - top * v;
  }
  return [0.95 - 0.35 * layer, 1.2, 60, 0, 0];
};

const BOLTS = [0.2, 0.74, 0.94, 0.4, 0.06];
const KNOTS = 8;

/** 雷：上方是劈下來的閃電；下方是從中間震開的折線 */
const thunder: Pattern = (i, { w, h, up, n }, t, out) => {
  if (up) {
    const count = w > h * 2.6 ? 5 : 3;
    const g = i % count;
    const k = Math.floor(i / count);
    const lane = (k / Math.max(1, n / count - 1)) * 2 - 1;
    // 每三條有一條在半路岔開
    const branch = k % 3 === 2 ? 1 + Math.floor(rnd(i, 8) * 5) : KNOTS;
    const side = rnd(i, 7) > 0.5 ? 1 : -1;
    const knot = (j: number): [number, number] => {
      let x = w * BOLTS[g];
      for (let q = 1; q <= j; q++) {
        const turn = rnd(g * 9 + q, 6) > 0.78 ? -1 : 1; // 偶爾同一個方向連折兩次
        x += (q % 2 ? 1 : -1) * turn * h * (0.03 + 0.19 * rnd(g * 9 + q, 1) ** 1.6);
        if (q > branch) x += side * h * (0.05 + 0.08 * rnd(i * 5 + q, 3));
      }
      const y = j === 0 || j === KNOTS ? j / KNOTS : (j + 0.7 * (rnd(g * 9 + j, 2) - 0.5)) / KNOTS;
      return [x + lane * (0.6 + 5 * (j / KNOTS) ** 1.4), h * (1 - y)];
    };
    const path = Array.from({ length: KNOTS + 1 }, (_, j) => knot(j));
    for (let m = 0; m < M; m++) {
      const s = (m / (M - 1)) * KNOTS;
      const j = Math.min(KNOTS - 1, Math.floor(s));
      out[m * 2] = mix(path[j][0], path[j + 1][0], s - j);
      out[m * 2 + 1] = mix(path[j][1], path[j + 1][1], s - j);
    }
    const beat = (t * 0.42 + rnd(g, 2) * 3) % 3;
    const flash = beat < 0.5 ? Math.abs(Math.sin(beat * TAU * 1.5)) * (1 - beat) : 0;
    return [(k % 3 === 2 ? 0.34 : 0.55) + 0.45 * flash, 1.2 + flash, 60, 0, 0];
  }
  const d = (i + 0.5) / n;
  const amp = h * 0.15 * (0.5 + 0.8 * d);
  const wave = (t * 0.38) % 1.4;
  for (let m = 0; m < M; m++) {
    const u = m / (M - 1);
    const off = Math.abs(u - 0.5) * 2;
    const j = m / 5;
    const j0 = Math.floor(j);
    const at = (q: number) => (q % 2 ? 1 : -1) * (0.25 + 0.75 * rnd(q + Math.floor(i / 2) * 31, 4));
    const zig = mix(at(j0), at(j0 + 1), j - j0);
    const env = 0.95 * Math.exp(-((off / 0.5) ** 2)) + 0.75 * Math.exp(-(((off - wave) / 0.13) ** 2));
    out[m * 2] = u * w;
    out[m * 2 + 1] = clamp(h * (0.04 + 0.93 * d ** 1.15) + amp * env * zig, 0, h);
  }
  return [0.4 + 0.5 * d, 1.2, 60, 0, 0];
};

/** 風：一匹會翻轉的綢帶，順著風往右飄 */
const wind: Pattern = (i, { w, h, n }, t, out) => {
  const band = i % 3 === 2 ? 1 : 0;
  const k = band ? Math.floor(i / 3) / (n / 3 - 1) : (Math.floor(i / 3) * 2 + (i % 3)) / ((n * 2) / 3 - 1);
  const d = k - 0.5;
  const turns = 0.55 + (w / h) * 0.13;
  for (let m = 0; m < M; m++) {
    const u = m / (M - 1);
    const a = TAU * u * turns + (band ? 2.4 : 0.4);
    const mid = 0.5 + 0.24 * Math.sin(a - t * 0.32) + (band ? 0.06 : -0.02);
    const wide = (band ? 0.34 : 0.62) * Math.cos(a * 0.8 - t * 0.22 + 0.9);
    out[m * 2] = u * w;
    out[m * 2 + 1] = clamp(h * (mid + d * wide), 0, h);
  }
  return [(band ? 0.35 : 0.55) + 0.4 * rnd(i, 1), 1.1, w * (0.18 + 0.3 * rnd(i, 2)), w * (0.015 + 0.05 * rnd(i, 3)), -(t * w * 0.05 + w * rnd(i, 4))];
};

const PATTERNS: Record<Image, Pattern> = { 天: sky, 地: earth, 山: mountain, 水: water, 澤: lake, 火: fire, 雷: thunder, 風: wind };

/** 靠近地平線、遠離地平線的濃淡 */
const FADE: Record<Image, { up: [number, number]; down: [number, number] }> = {
  天: { up: [0.95, 0.6], down: [0.95, 0.6] },
  地: { up: [1, 0.35], down: [0.3, 1] },
  山: { up: [1, 0.75], down: [0.75, 1] },
  水: { up: [0.75, 0.55], down: [0.55, 0.95] },
  澤: { up: [0.9, 0.7], down: [0.8, 0.9] },
  火: { up: [1, 0.35], down: [0.8, 0.8] },
  雷: { up: [0.95, 0.6], down: [0.75, 0.9] },
  風: { up: [0.85, 0.7], down: [0.8, 0.85] },
};

/** 還沒成形：所有的線都收在地平線上 */
const still: Pattern = (i, { w }, _t, out) => {
  for (let m = 0; m < M; m++) {
    out[m * 2] = (m / (M - 1)) * w;
    out[m * 2 + 1] = 0;
  }
  return [i % 6 ? 0 : 0.35, 1, 60, 0, 0];
};

// ---------- 畫出來 ----------

const OUTER = [128, 194, 236] as const;
const INNER = [226, 186, 104] as const;
/** 變的時候，每條線最多晚多久出發（佔全程的比例） */
const LATE = 0.38;

/** 上一格畫出來的樣子；下一次變化從這裡接下去，中途改變也不會跳一下 */
interface Snapshot {
  n: number;
  w: number;
  h: number;
  pts: Float32Array;
  styles: Float32Array;
  fade: [number, number];
}

type Source = Image | Snapshot | null;
interface HalfState {
  from: Source;
  to: Image | null;
  /** 0＝from，1＝to */
  p: number;
  /** 自動進行的變化：開始時間與長度（秒） */
  start?: number;
  seconds?: number;
  last: Snapshot | null;
}

const isSnapshot = (s: Source): s is Snapshot => typeof s === 'object' && s !== null;
const A = new Float32Array(M * 2);
const B = new Float32Array(M * 2);

function drawHalf(ctx: CanvasRenderingContext2D, half: HalfState, region: Region, horizon: number, t: number, dim: number) {
  const { up, w, h, n } = region;
  const { to } = half;
  let { from } = half;
  let p = clamp(half.p);
  if (isSnapshot(from) && (from.n !== n || from.w !== w || from.h !== h)) from = to; // 畫面大小變了，舊的座標不能用
  if (from === to) p = 1;
  const fadeOf = (s: Source): [number, number] => (isSnapshot(s) ? s.fade : s ? FADE[s][up ? 'up' : 'down'] : [0.6, 0.6]);
  const fa = fadeOf(from);
  const fb = fadeOf(to);
  const fade: [number, number] = [mix(fa[0], fb[0], p), mix(fa[1], fb[1], p)];
  // 正在變的那一半會亮一點
  const glow = p < 1 ? Math.sin(Math.PI * p) * 0.45 : 0;
  const [r, g, b] = (up ? OUTER : INNER).map((c) => Math.round(mix(c, 255, glow)));
  const ink = ctx.createLinearGradient(0, horizon, 0, horizon + (up ? -h : h));
  ink.addColorStop(0, `rgba(${r},${g},${b},${fade[0]})`);
  ink.addColorStop(1, `rgba(${r},${g},${b},${fade[1]})`);

  let last = half.last;
  if (!last || last.n !== n || last === from) last = { n, w, h, fade, pts: new Float32Array(n * M * 2), styles: new Float32Array(n * 5) };
  Object.assign(last, { w, h, fade });
  half.last = last;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, up ? horizon - h : horizon, w, h);
  ctx.clip();
  ctx.strokeStyle = ink;
  ctx.lineJoin = 'round';
  const dir = up ? -1 : 1;
  const plot = (s: Source, i: number, out: Float32Array): Style => {
    if (!isSnapshot(s)) return (s ? PATTERNS[s] : still)(i, region, t, out);
    out.set(s.pts.subarray(i * M * 2, (i + 1) * M * 2));
    return Array.from(s.styles.subarray(i * 5, (i + 1) * 5)) as Style;
  };
  for (let i = 0; i < n; i++) {
    // 每條線出發的時間略有先後，看起來像一陣風掃過去
    const e = p >= 1 ? 1 : ease(clamp((p - rnd(i, 21) * LATE) / (1 - LATE)));
    let style = plot(e === 1 ? to : from, i, A);
    if (e > 0 && e < 1) {
      const next = plot(to, i, B);
      style = style.map((v, k) => mix(v, next[k], e)) as Style;
      for (let k = 0; k < M * 2; k++) A[k] = mix(A[k], B[k], e);
    }
    last.pts.set(A, i * M * 2);
    last.styles.set(style, i * 5);
    const [alpha, width, on, off, shift] = style;
    if (alpha * dim < 0.02) continue;
    ctx.globalAlpha = clamp(alpha * dim);
    ctx.lineWidth = width;
    ctx.setLineDash(off > 0.5 ? [on, off] : []);
    ctx.lineDashOffset = off > 0.5 ? shift % (on + off) : 0;
    ctx.beginPath();
    for (let m = 0; m < M; m++) ctx[m ? 'lineTo' : 'moveTo'](A[m * 2], horizon + dir * A[m * 2 + 1]);
    ctx.stroke();
  }
  ctx.restore();
}

export type Part = 'outer' | 'inner';

export class Scene {
  /** 整體亮度；還沒起卦時調暗 */
  dim = 1;
  private halves: Record<Part, HalfState> = {
    outer: { from: null, to: null, p: 1, last: null },
    inner: { from: null, to: null, p: 1, last: null },
  };

  /** 從現在的樣子變成 to，花 seconds 秒；0 秒就是直接換 */
  morph(part: Part, to: Image | null, now: number, seconds: number) {
    const half = this.halves[part];
    const from = seconds > 0 ? half.last : to;
    this.halves[part] = { from, to, p: seconds > 0 ? 0 : 1, start: now, seconds, last: half.last };
  }

  /** 由外面決定進度（拉桿） */
  scrub(part: Part, from: Image, to: Image, p: number) {
    this.halves[part] = { from, to, p, last: this.halves[part].last };
  }

  /** w、h 是 CSS 像素；ctx 要先依螢幕倍率放大。t 是秒，固定不動就是靜止的圖 */
  draw(ctx: CanvasRenderingContext2D, w: number, h: number, now: number, t = now) {
    const hy = Math.round(h / 2);
    const n = w < 560 ? 34 : 52;
    for (const half of Object.values(this.halves)) if (half.start !== undefined && half.seconds) half.p = clamp((now - half.start) / half.seconds);

    const above = ctx.createLinearGradient(0, 0, 0, hy);
    above.addColorStop(0, '#0a0e1d');
    above.addColorStop(1, '#13203c');
    ctx.fillStyle = above;
    ctx.fillRect(0, 0, w, hy);
    const below = ctx.createLinearGradient(0, hy, 0, h);
    below.addColorStop(0, '#1d1a22');
    below.addColorStop(1, '#0e1020');
    ctx.fillStyle = below;
    ctx.fillRect(0, hy, w, h - hy);

    ctx.fillStyle = '#cfe0f5';
    for (let i = 0; i < Math.round(w / 14); i++) {
      ctx.globalAlpha = 0.12 + 0.3 * rnd(i, 13) * (0.7 + 0.3 * Math.sin(t * 0.8 + i));
      const s = rnd(i, 12) > 0.85 ? 1.6 : 1;
      ctx.fillRect(rnd(i, 10) * w, rnd(i, 11) ** 1.2 * hy * 0.92, s, s);
    }
    ctx.globalAlpha = 1;

    ctx.globalCompositeOperation = 'lighter';
    drawHalf(ctx, this.halves.outer, { w, h: hy, up: true, n }, hy, t, this.dim);
    drawHalf(ctx, this.halves.inner, { w, h: h - hy, up: false, n }, hy, t, this.dim);
    ctx.globalCompositeOperation = 'source-over';

    const line = ctx.createLinearGradient(0, 0, w, 0);
    line.addColorStop(0, 'rgba(235,207,138,0)');
    line.addColorStop(0.5, 'rgba(255,240,205,.95)');
    line.addColorStop(1, 'rgba(235,207,138,0)');
    ctx.fillStyle = line;
    ctx.fillRect(0, hy - 0.75, w, 1.5);
  }
}
