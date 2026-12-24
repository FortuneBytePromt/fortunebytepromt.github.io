// 把風景畫到畫布上。平常用顯示卡（WebGL）畫：手機也順、不發燙；不支援的瀏覽器退回一般畫布，畫面一樣，只是比較吃力。
// 座標和長度都是 CSS 像素。

/** 透明度、粗細、虛線的實段、空段、位移 */
export type Style = [alpha: number, width: number, on: number, off: number, shift: number];
/** 紅綠藍 0 到 255，透明度 0 到 1 */
export type Color = readonly [r: number, g: number, b: number, a: number];

export interface Painter {
  resize(w: number, h: number, dpr: number): void;
  /** 一塊長方形，顏色由上往下從 a 變成 b；across＝由左往右 */
  fill(x: number, y: number, w: number, h: number, a: Color, b?: Color, across?: boolean): void;
  /** 接下來的線只畫在地平線到 edge 之間，濃淡由 fade[0] 變到 fade[1] */
  half(horizon: number, edge: number, color: readonly number[], fade: readonly [number, number]): void;
  /** 一條線，疊在一起的地方會變亮。pts 是 x、y 交錯 */
  line(pts: Float32Array, style: Style): void;
  /** 這一格畫完了 */
  end(): void;
  /** 等到真的畫完才回來，量速度用 */
  wait(): void;
  /** 不再使用 */
  drop(): void;
}

/** 大螢幕最多三百萬個點 */
const density = (w: number, h: number, dpr: number, most: number) => Math.min(dpr, most, Math.sqrt(3e6 / Math.max(1, w * h)));

export function flatPainter(canvas: HTMLCanvasElement): Painter | null {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  let clipped = false;
  const unclip = () => {
    if (clipped) ctx.restore();
    clipped = false;
  };
  const rgba = ([r, g, b]: readonly number[], a: number) => `rgba(${r},${g},${b},${a})`;
  return {
    resize(w, h, dpr) {
      const d = density(w, h, dpr, 2);
      canvas.width = Math.round(w * d);
      canvas.height = Math.round(h * d);
      ctx.setTransform(d, 0, 0, d, 0, 0);
    },
    fill(x, y, w, h, a, b = a, across = false) {
      unclip();
      const g = across ? ctx.createLinearGradient(x, 0, x + w, 0) : ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, rgba(a, a[3]));
      g.addColorStop(1, rgba(b, b[3]));
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w, h);
    },
    half(horizon, edge, color, fade) {
      unclip();
      ctx.save();
      clipped = true;
      ctx.beginPath();
      ctx.rect(-10, Math.min(horizon, edge), 1e4, Math.abs(edge - horizon));
      ctx.clip();
      const ink = ctx.createLinearGradient(0, horizon, 0, edge);
      ink.addColorStop(0, rgba(color, fade[0]));
      ink.addColorStop(1, rgba(color, fade[1]));
      ctx.strokeStyle = ink;
      ctx.lineJoin = 'round';
      ctx.globalCompositeOperation = 'lighter';
    },
    line(pts, [alpha, width, on, off, shift]) {
      ctx.globalAlpha = alpha;
      ctx.lineWidth = width;
      ctx.setLineDash(off ? [on, off] : []);
      ctx.lineDashOffset = off ? shift % (on + off) : 0;
      ctx.beginPath();
      ctx.moveTo(pts[0], pts[1]);
      for (let k = 2; k < pts.length; k += 2) ctx.lineTo(pts[k], pts[k + 1]);
      ctx.stroke();
    },
    end: unclip,
    wait() {
      const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      probe?.drawImage(canvas, 0, 0, 1, 1, 0, 0, 1, 1);
      probe?.getImageData(0, 0, 1, 1);
    },
    drop() {},
  };
}

const PLACE = 'uniform vec2 size; attribute vec2 a; vec4 place() { return vec4(a.x / size.x * 2. - 1., 1. - a.y / size.y * 2., 0., 1.); }';
const PRECISE = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;

const FILL = [
  `${PLACE} attribute vec4 b; varying vec4 color; void main() { color = b; gl_Position = place(); }`,
  `${PRECISE} varying vec4 color; void main() { gl_FragColor = color; }`,
];

/** b 是離線的中心多遠、沿著線走了多遠；band 是地平線、到邊緣的距離、兩端的濃淡；pen 是半寬、實段、週期、位移 */
const LINE = [
  `${PLACE} attribute vec2 b; uniform vec4 band; varying vec2 at; varying float fade;
  void main() { at = b; fade = mix(band.z, band.w, clamp((a.y - band.x) / band.y, 0., 1.)); gl_Position = place(); }`,
  `${PRECISE} uniform vec3 ink; uniform vec4 pen; uniform float alpha; uniform float dots; varying vec2 at; varying float fade;
  void main() {
    float c = clamp((pen.x - abs(at.x)) * dots + .5, 0., 1.);
    if (pen.z > 0.) { float d = mod(at.y + pen.w, pen.z); c *= clamp(min(d, pen.y - d) * dots + .5, 0., 1.); }
    gl_FragColor = vec4(ink * (c * fade * alpha), 1.);
  }`,
];

export function glPainter(canvas: HTMLCanvasElement): Painter | null {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, failIfMajorPerformanceCaveat: true, powerPreference: 'low-power' });
  if (!gl) return null;

  const build = ([vertex, fragment]: string[]) => {
    const program = gl.createProgram();
    for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(kind);
      if (!shader) continue;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, 'a');
    gl.bindAttribLocation(program, 1, 'b');
    gl.linkProgram(program);
    const seen = new Map<string, WebGLUniformLocation | null>();
    const at = (name: string) => {
      if (!seen.has(name)) seen.set(name, gl.getUniformLocation(program, name));
      return seen.get(name) ?? null;
    };
    return { program, at };
  };
  const fills = build(FILL);
  const lines = build(LINE);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.enableVertexAttribArray(0);
  gl.enableVertexAttribArray(1);
  gl.enable(gl.BLEND);

  let w = 1;
  let h = 1;
  let dots = 1;
  /** 還沒送去畫的東西：不是長方形就是線，換另一種之前先送出去 */
  let data = new Float32Array(1 << 14);
  let used = 0;
  let pens: number[] = [];
  let band: { horizon: number; edge: number; color: readonly number[]; fade: readonly [number, number] } | null = null;

  const room = (more: number) => {
    if (used + more <= data.length) return;
    const bigger = new Float32Array(Math.max(data.length * 2, used + more));
    bigger.set(data);
    data = bigger;
  };
  const use = ({ program, at }: typeof fills, second: number) => {
    gl.useProgram(program);
    gl.uniform2f(at('size'), w, h);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, used), gl.STREAM_DRAW);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, (2 + second) * 4, 0);
    gl.vertexAttribPointer(1, second, gl.FLOAT, false, (2 + second) * 4, 8);
  };
  const send = () => {
    if (used && band) {
      const { horizon, edge, color, fade } = band;
      use(lines, 2);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, Math.round((h - Math.max(horizon, edge)) * dots), canvas.width, Math.round(Math.abs(edge - horizon) * dots));
      gl.uniform4f(lines.at('band'), horizon, edge - horizon, fade[0], fade[1]);
      gl.uniform3f(lines.at('ink'), color[0] / 255, color[1] / 255, color[2] / 255);
      gl.uniform1f(lines.at('dots'), dots);
      const pen = lines.at('pen');
      const alpha = lines.at('alpha');
      for (let k = 0; k < pens.length; k += 7) {
        gl.uniform4f(pen, pens[k + 3], pens[k + 4], pens[k + 5], pens[k + 6]);
        gl.uniform1f(alpha, pens[k + 2]);
        gl.drawArrays(gl.TRIANGLE_STRIP, pens[k], pens[k + 1]);
      }
      gl.disable(gl.SCISSOR_TEST);
    } else if (used) {
      use(fills, 4);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, used / 6);
    }
    used = 0;
    pens = [];
    band = null;
  };

  return {
    resize(width, height, dpr) {
      w = width;
      h = height;
      dots = density(w, h, dpr, 3);
      canvas.width = Math.round(w * dots);
      canvas.height = Math.round(h * dots);
      gl.viewport(0, 0, canvas.width, canvas.height);
    },
    fill(x, y, wide, high, a, b = a, across = false) {
      if (band) send();
      room(36);
      for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 0], [0, 1], [1, 1]]) {
        const c = (across ? u : v) ? b : a;
        data[used++] = x + u * wide;
        data[used++] = y + v * high;
        for (let k = 0; k < 3; k++) data[used++] = c[k] / 255;
        data[used++] = c[3];
      }
    },
    half(horizon, edge, color, fade) {
      send();
      band = { horizon, edge, color, fade };
    },
    line(pts, [alpha, width, on, off, shift]) {
      const count = pts.length / 2;
      room(count * 8);
      pens.push(used / 4, count * 2, alpha, width / 2, on, off ? on + off : 0, off ? shift % (on + off) : 0);
      // 把線攤成一條細帶子：每個點往兩側各推出一點，轉折的地方兩段接在一起，不重疊也不留縫
      const reach = width / 2 + 0.5 / dots;
      let along = 0;
      let nx = 0;
      let ny = 0;
      for (let m = 0; m < count; m++) {
        const x = pts[m * 2];
        const y = pts[m * 2 + 1];
        let ax = nx;
        let ay = ny;
        let step = 0;
        if (m < count - 1) {
          const dx = pts[m * 2 + 2] - x;
          const dy = pts[m * 2 + 3] - y;
          step = Math.sqrt(dx * dx + dy * dy);
          if (step > 1e-6) {
            ax = -dy / step;
            ay = dx / step;
          }
        }
        const sx = m ? nx + ax : ax * 2;
        const sy = m ? ny + ay : ay * 2;
        const push = (2 * reach) / Math.max(0.6, sx * sx + sy * sy);
        data[used++] = x + sx * push;
        data[used++] = y + sy * push;
        data[used++] = reach;
        data[used++] = along;
        data[used++] = x - sx * push;
        data[used++] = y - sy * push;
        data[used++] = -reach;
        data[used++] = along;
        along += step;
        nx = ax;
        ny = ay;
      }
    },
    end: send,
    wait: () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)),
    drop: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}
