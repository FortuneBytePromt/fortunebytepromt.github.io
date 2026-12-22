// 互動占卜頁的 DOM／SVG 小工具與圖形。文字一律走 text node，不用 innerHTML。
type Attrs = Record<string, string | number>;
type Kid = Node | string | number | null | undefined | false | Kid[];
type Props = Record<string, string | number | boolean | null | undefined | ((e: any) => unknown)>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, kids);
  return el;
}
export function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs?: Attrs, ...kids: Kid[]): SVGElementTagNameMap[K] {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs ?? {})) el.setAttribute(k, String(v));
  append(el, kids);
  return el;
}
function append(el: Element, kids: Kid[]) {
  for (const c of kids) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(typeof c === 'object' ? c : String(c));
  }
}

function taijiG(cx: number, cy: number, r: number) {
  return s('g', { transform: `translate(${cx - r} ${cy - r}) scale(${r / 50})` },
    s('circle', { cx: 50, cy: 50, r: 49, fill: '#0e1120', stroke: '#d4b062', 'stroke-width': 2 }),
    s('path', { d: 'M50 1 A49 49 0 0 1 50 99 A24.5 24.5 0 0 1 50 50 A24.5 24.5 0 0 0 50 1 Z', fill: '#d4b062' }),
    s('circle', { cx: 50, cy: 25.5, r: 7, fill: '#d4b062' }),
    s('circle', { cx: 50, cy: 74.5, r: 7, fill: '#0e1120' }));
}
export const taiji = (size: number) => s('svg', { viewBox: '0 0 100 100', width: size, height: size, class: 'taiji', 'aria-hidden': 'true' }, taijiG(50, 50, 50));
export function baguaBg() {
  const ORDER = [1, 5, 6, 7, 0, 4, 3, 2];
  const BIN = ['111', '000', '001', '010', '011', '100', '101', '110'];
  const ring = s('g', { fill: '#d4b062' });
  ORDER.forEach((t, k) => {
    const g = s('g', { transform: `rotate(${k * 45} 50 50)` });
    [...BIN[t]].forEach((bit, j) => {
      const y = 50 - 31 - j * 4.6;
      if (bit === '0') g.append(s('rect', { x: 41, y, width: 18, height: 2.5, rx: 0.6 }));
      else g.append(s('rect', { x: 41, y, width: 7.6, height: 2.5, rx: 0.6 }), s('rect', { x: 51.4, y, width: 7.6, height: 2.5, rx: 0.6 }));
    });
    ring.append(g);
  });
  return s('svg', { viewBox: '0 0 100 100', class: 'bagua-bg', 'aria-hidden': 'true' },
    s('circle', { cx: 50, cy: 50, r: 46, fill: 'none', stroke: '#d4b062', 'stroke-width': 0.5 }),
    s('circle', { cx: 50, cy: 50, r: 24, fill: 'none', stroke: '#d4b062', 'stroke-width': 0.4 }),
    ring, taijiG(50, 50, 15));
}
export function miniTri(lines: readonly number[]) {
  const svg = s('svg', { viewBox: '0 0 16 14', class: 'mini-tri', 'aria-hidden': 'true' });
  lines.forEach((bit, j) => {
    const y = 11 - j * 5.2;
    if (bit === 1) svg.append(s('rect', { x: 0, y, width: 6.6, height: 2.8, rx: 0.8 }), s('rect', { x: 9.4, y, width: 6.6, height: 2.8, rx: 0.8 }));
    else svg.append(s('rect', { x: 0, y, width: 16, height: 2.8, rx: 0.8 }));
  });
  return svg;
}
let svgSeq = 0;
/** 卦象圖：lines 由下而上（1 = 陰），changeIndex 為動爻（0 = 初爻） */
export function guaSvg(lines: readonly number[], changeIndex: number, label: string) {
  const id = 'g' + (++svgSeq);
  const W = 200, H = 236, x0 = 44, w = 112, th = 13, gap = 14;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'gua-svg', role: 'img', 'aria-label': label },
    s('defs', {},
      s('linearGradient', { id: id + 'bg', x1: 0, y1: 0, x2: 0, y2: 1 }, s('stop', { offset: 0, 'stop-color': '#252c4a' }), s('stop', { offset: 1, 'stop-color': '#11152a' })),
      s('linearGradient', { id: id + 'au', x1: 0, y1: 0, x2: 0, y2: 1 }, s('stop', { offset: 0, 'stop-color': '#f3dc9e' }), s('stop', { offset: 1, 'stop-color': '#c49a45' })),
      s('filter', { id: id + 'gl', x: '-30%', y: '-200%', width: '160%', height: '500%' },
        s('feGaussianBlur', { stdDeviation: 4, result: 'b' }), s('feMerge', {}, s('feMergeNode', { in: 'b' }), s('feMergeNode', { in: 'SourceGraphic' })))),
    s('rect', { x: 1, y: 1, width: W - 2, height: H - 2, rx: 20, fill: `url(#${id}bg)`, stroke: 'rgba(212,176,98,.5)' }),
    s('rect', { x: 9, y: 9, width: W - 18, height: H - 18, rx: 14, fill: 'none', stroke: 'rgba(212,176,98,.16)' }));
  for (let row = 0; row < 6; row++) {
    const k = 5 - row;
    const y = 36 + row * 28 + (row >= 3 ? 10 : 0);
    const moving = k === changeIndex;
    const attrs: Attrs = { y, height: th, rx: 3, fill: moving ? '#fff6df' : `url(#${id}au)`, class: 'ln' + (moving ? ' ln-move' : '') };
    if (moving) attrs.filter = `url(#${id}gl)`;
    const segs = lines[k] === 1
      ? [s('rect', { ...attrs, x: x0, width: (w - gap) / 2 }), s('rect', { ...attrs, x: x0 + (w + gap) / 2, width: (w - gap) / 2 })]
      : [s('rect', { ...attrs, x: x0, width: w })];
    for (const seg of segs) { seg.style.setProperty('--k', String(6 - row)); svg.append(seg); }
    if (moving) {
      svg.append(s('g', { class: 'ln-mark' },
        s('circle', { cx: x0 + w + 19, cy: y + th / 2, r: 10, fill: 'none', stroke: 'rgba(235,207,138,.75)' }),
        s('text', { x: x0 + w + 19, y: y + th / 2 + 4.5, 'text-anchor': 'middle', 'font-size': 13, fill: '#ebcf8a', 'font-family': 'Noto Serif TC, serif' }, '動')));
    }
  }
  return svg;
}
