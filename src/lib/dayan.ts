// 大衍起卦（可以有零到六個變爻）。純函式，亂數可注入以便測試。
// - 起卦：〈繫辭上〉「大衍之數五十，其用四十有九」，三變得一爻，十八變得一卦；也接受自己擲銅錢的結果。
// - 斷法（judge）：動的少，聽爻；動的多，聽卦。這是本站整理的讀法，不是經文的規定；
//   有古代占例的與推論出來的分開標明（basis），畫面上要照實顯示。
import { fuHexagram, getHexagram, guaciBody, hexagramFromLines, huHexagram, linesOf, type Hexagram, type Yao } from './iching';

/** 6 老陰（變）、7 少陽、8 少陰、9 老陽（變） */
export type LineNumber = 6 | 7 | 8 | 9;

export const LINE_NAMES: Record<LineNumber, string> = { 6: '老陰', 7: '少陽', 8: '少陰', 9: '老陽' };
export const PLACES = ['初爻', '二爻', '三爻', '四爻', '五爻', '上爻'] as const;

const isYin = (n: LineNumber) => n % 2 === 0;
export const isMoving = (n: LineNumber) => n === 6 || n === 9;

// ---------- 起卦 ----------

/** 0（含）到 max（不含）的整數；優先用瀏覽器的加密亂數 */
export function randomInt(max: number, rng?: () => number): number {
  if (rng) return Math.floor(rng() * max);
  const limit = Math.floor(0x100000000 / max) * max; // 去掉尾段，避免取餘數造成偏差
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return buf[0] % max;
}

export interface CastLine {
  number: LineNumber;
  /** 三變後各剩幾根，例 [44, 40, 36] */
  remains: [number, number, number];
}

/** 一變：分成兩堆、從右堆掛一根、兩堆各四根四根數，零頭拿開。回傳剩下的根數。 */
function oneChange(stalks: number, rng?: () => number): number {
  // 人分蓍草大致分在中間。寬度取 4 的倍數，讓左堆除以 4 的餘數機率相等。
  const width = Math.floor(stalks / 8) * 4;
  const left = Math.floor(stalks / 2) - width / 2 + 1 + randomInt(width, rng);
  const right = stalks - left - 1; // 掛一
  const rem = (n: number) => n % 4 || 4; // 剛好數完時，取最後四根
  return stalks - 1 - rem(left) - rem(right);
}

/** 三變得一爻：剩下 24、28、32、36 根，除以四就是 6、7、8、9 */
export function castLine(rng?: () => number): CastLine {
  const a = oneChange(49, rng);
  const b = oneChange(a, rng);
  const c = oneChange(b, rng);
  return { number: (c / 4) as LineNumber, remains: [a, b, c] };
}

/** 三枚銅錢：背記 3、字記 2，加起來就是 6–9 */
export const numberFromCoins = (backs: number): LineNumber => (6 + backs) as LineNumber;

// ---------- 成卦 ----------

export interface DayanReading {
  /** 由初爻到上爻 */
  numbers: LineNumber[];
  /** 變爻位置，0 = 初爻，由下而上 */
  moving: number[];
  base: Hexagram;
  /** 之卦；沒有變爻時等於本卦 */
  changed: Hexagram;
  hu: Hexagram;
  fu: Hexagram;
}

export function dayanReading(numbers: readonly LineNumber[]): DayanReading {
  if (numbers.length !== 6 || numbers.some((n) => ![6, 7, 8, 9].includes(n))) throw new Error('需要六個 6–9 的數');
  const lines = numbers.map((n) => (isYin(n) ? 1 : 0));
  const moving = numbers.flatMap((n, i) => (isMoving(n) ? [i] : []));
  return {
    numbers: [...numbers],
    moving,
    base: hexagramFromLines(lines),
    changed: hexagramFromLines(lines.map((b, i) => (moving.includes(i) ? 1 - b : b))),
    hu: huHexagram(lines),
    fu: fuHexagram(lines),
  };
}

/** 紀錄與 AI 用的變爻標示：「不變」「九三」「初九、九五」 */
export function movingLabel(r: DayanReading): string {
  return r.moving.length ? r.moving.map((i) => r.base.yao[i].pos).join('、') : '不變';
}

/** 由紀錄（本卦＋變爻標示）還原；標示對不上時回傳 null */
export function readingFromLabel(baseNum: number, label: string): DayanReading | null {
  const base = getHexagram(baseNum);
  const parts = label === '不變' ? [] : label.split('、');
  const moving = parts.map((p) => base.yao.findIndex((y) => y.pos === p));
  if (moving.includes(-1)) return null;
  return dayanReading(
    linesOf(baseNum).map((kind, i) => {
      const old = moving.includes(i);
      return kind === 'yin' ? (old ? 6 : 8) : old ? 9 : 7;
    }),
  );
}

// ---------- 斷法 ----------

export interface Passage {
  /** 「本卦卦辭」「先」「後（結果）」… */
  role: string;
  hexagram: Hexagram;
  /** 'guaci'＝卦辭；0–5＝爻；6＝用九／用六 */
  part: 'guaci' | number;
  /** 卦名或爻位 */
  label: string;
  text: string;
  xiang?: string;
}

export interface Judgement {
  /** 「不變」「一爻變」… */
  title: string;
  /** 看哪裡、為什麼 */
  how: string;
  /** 'case'＝有古代占例或經文可以對照；'inferred'＝推論 */
  basis: 'case' | 'inferred';
  basisNote: string;
  /** 判斷吉凶的主要依據 */
  main: Passage[];
  /** 只當背景，不拿來斷吉凶 */
  background: Passage[];
  /** 四、五爻變時附上朱熹的看法 */
  zhuxi?: { note: string; passages: Passage[] };
  /** 四、五爻變時還沒動的爻 */
  still?: string;
}

const guaci = (role: string, h: Hexagram): Passage => ({ role, hexagram: h, part: 'guaci', label: h.name, text: guaciBody(h) });
const line = (role: string, h: Hexagram, i: number): Passage => {
  const y: Yao = h.yao[i];
  return { role, hexagram: h, part: i, label: `${h.name} ${y.pos}`, text: y.text, xiang: y.xiang };
};

const COUNT = ['不變', '一爻變', '兩爻變', '三爻變', '四爻變', '五爻變', '六爻全變'] as const;

export function judge(r: DayanReading): Judgement {
  const { base, changed, moving } = r;
  const k = moving.length;
  const title = COUNT[k];
  const process = moving.map((i) => line('過程', base, i));
  const from = guaci('從這裡來', base);

  switch (k) {
    case 0:
      return {
        title,
        how: '六爻都沒有動，局面已經定住，看本卦卦辭。',
        basis: 'case',
        basisNote: '《左傳》有這樣的占例：孔成子要立衛國國君，遇屯卦，用的就是卦辭「元亨」。',
        main: [guaci('本卦卦辭', base)],
        background: [],
      };
    case 1:
      return {
        title,
        how: '只動一爻，事情的關鍵就在這一處，看這條爻辭。本卦是現在的處境，之卦是接下來的方向。',
        basis: 'case',
        basisNote: '《左傳》裡這種占例最多，例如陳敬仲遇觀之否，用的是觀卦六四的爻辭。',
        main: [line('變爻', base, moving[0])],
        background: [guaci('現在的處境', base), guaci('接下來的方向', changed)],
      };
    case 2:
      return {
        title,
        how: '動了兩爻，兩條爻辭都看。卦由下往上長，下面那爻先發生，上面那爻是結果。',
        basis: 'inferred',
        basisNote: '經傳沒有兩爻變的占例，這一格是推論。朱熹也說「經傳無文」，他以上面那爻為主。',
        main: [line('先', base, moving[0]), line('後，也是結果', base, moving[1])],
        background: [guaci('現在的處境', base), guaci('接下來的方向', changed)],
      };
    case 3:
      return {
        title,
        how: '六爻動了一半，正在轉折點上。本卦和之卦的卦辭一起看，兩邊一樣重。',
        basis: 'case',
        basisNote: '《國語》記晉公子重耳占得屯、豫兩卦，司空季子就是合看兩卦的卦辭。也有人認為那是占了兩次。',
        main: [guaci('現在', base), guaci('往後', changed)],
        background: process,
      };
    case 4:
    case 5: {
      const still = [0, 1, 2, 3, 4, 5].filter((i) => !moving.includes(i));
      return {
        title,
        how: '局面大半換過了，看之卦卦辭。本卦是事情的來處。',
        basis: k === 5 ? 'case' : 'inferred',
        basisNote:
          k === 5
            ? '《左傳》記穆姜占得艮之隨，動了五爻，史官用隨卦來解，她自己引的也是隨卦卦辭。'
            : '經傳沒有四爻變的占例，這一格是推論，依據是五爻變的占例。',
        main: [guaci('之卦卦辭', changed)],
        background: [from, ...process],
        still: `還沒動的是${still.map((i) => PLACES[i]).join('和')}，這是新局面裡留下來的舊東西。`,
        zhuxi: {
          note:
            k === 5
              ? '朱熹的看法不同：他看之卦裡唯一沒動的那一爻。'
              : '朱熹的看法不同：他看之卦裡沒動的兩爻，以下面那爻為主。',
          passages: still.map((i, n) => line(k === 4 ? (n ? '參考' : '為主') : '沒動的爻', changed, i)),
        },
      };
    }
    default: {
      if (base.yong) {
        return {
          title,
          how: `六爻全動。${base.name.slice(-1)}卦在這時候另外有一句話，叫「${base.yong.pos}」，就看這一句。`,
          basis: 'case',
          basisNote: '經文只替乾、坤兩卦寫了六爻全動時看的話。',
          main: [
            { role: base.yong.pos, hexagram: base, part: 6, label: `${base.name} ${base.yong.pos}`, text: base.yong.text, xiang: base.yong.xiang },
          ],
          background: [from, guaci('走向', changed)],
        };
      }
      return {
        title,
        how: '六爻全動，整個局面翻到相反的一面，看之卦卦辭。',
        basis: 'inferred',
        basisNote: '經文只替乾、坤寫了用九、用六，其他各卦依同樣的道理類推。',
        main: [guaci('之卦卦辭', changed)],
        background: [from],
      };
    }
  }
}
