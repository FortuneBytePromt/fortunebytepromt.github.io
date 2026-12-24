// 卦變怎麼讀：下卦是你，上卦是外面。先看誰變了，再看從哪裡走到哪裡。
// 64 卦變 64 卦共 4096 種，都由「下卦怎麼變」和「上卦怎麼變」組成；八卦互變只有 56 種，逐條寫在 guabian.json。
// 這是本站整理的讀法：9 種互變在《左傳》《國語》有占例，其餘照〈說卦傳〉的八卦形象推。
import data from '../data/guabian.json';
import { TRIGRAM_BINARY, TRIGRAM_NAMES, getHexagram, linesOf } from './iching';
import type { DayanReading } from './dayan';
import { shortName } from './mirror';
import type { Image } from './scene';

interface PairText {
  image: string;
  inner: string;
  innerGuard: string;
  outer: string;
  outerGuard: string;
}
const PAIRS = data.pairs as Record<string, PairText>;
const STILL = data.still as Record<Image, { inner: string; outer: string }>;
/** 依卦序：[當起點（眼前）, 當終點（往後）] */
const ENDS = data.ends as [string, string][];

/** 三爻（由下而上，1＝陰）→ 八卦的象 */
export const imageOf = (bits: readonly number[]): Image => TRIGRAM_NAMES[(TRIGRAM_BINARY as readonly string[]).indexOf(bits.join(''))];

/** 還沒起卦時輪流展示的卦：蒙、晉、益、同人、恆、咸、節、泰。八種象在上面、下面各出現一次 */
export const SHOWCASE = [4, 35, 42, 13, 32, 31, 60, 11].map((num) => {
  const { name } = getHexagram(num);
  const bits = linesOf(num).map((x) => (x === 'yin' ? 1 : 0));
  return { name, short: shortName(name), bits, inner: imageOf(bits.slice(0, 3)), outer: imageOf(bits.slice(3)), says: ENDS[num - 1][0] };
});

export interface Side {
  from: Image;
  to: Image;
  changed: boolean;
  /** 這個變化的樣子，例「雷聲收進土裡」；沒變時沒有 */
  image?: string;
  text: string;
  /** 要防什麼；沒變時沒有 */
  guard?: string;
}

export interface Change {
  /** 下卦：你自己 */
  inner: Side;
  /** 上卦：外面 */
  outer: Side;
  startLabel: string;
  start: string;
  endLabel: string;
  end: string;
  headline: string;
  detail: string;
  /** 兩卦之間的特別關係；多半是空的 */
  notes: string[];
  /** 和卦爻辭怎麼分主從 */
  rule: string;
}

function side(which: 'inner' | 'outer', from: Image, to: Image): Side {
  if (from === to) return { from, to, changed: false, text: STILL[from][which] };
  const p = PAIRS[from + to];
  return { from, to, changed: true, image: p.image, text: p[which], guard: p[`${which}Guard`] };
}

function whoMoved(inner: boolean, outer: boolean): [string, string] {
  if (inner && outer) return ['裡外一起換，等於換了一個場。', '以前有用的做法，要重新試過。'];
  if (inner) return ['外面沒換，換的是你。', '這種變化，主動權在你手上，先把自己調好，局面會跟著走。'];
  if (outer) return ['你沒換，換的是外面。', '先別急著改自己，看清楚外面變成什麼樣，再調整步調。'];
  return ['裡外都沒動，局面已經定住。', '看眼前這一卦就好。'];
}

const RULES = [
  '六爻都沒動，吉凶看下面的本卦卦辭。',
  '只動一爻，吉凶看下面那條爻辭。這一段是背景，兩邊說法不同時，以爻辭為準。',
  '動了兩爻，吉凶看下面兩條爻辭。這一段是背景，兩邊說法不同時，以爻辭為準。',
  '六爻動了一半，卦怎麼變，這時候最要緊。下面兩卦的卦辭也要一起看。',
  '局面大半換過了，重點在已經走到的這一卦。吉凶看它的卦辭。',
  '局面大半換過了，重點在已經走到的這一卦。吉凶看它的卦辭。',
  '六爻全動，整個翻到另一面。吉凶看下面那一段。',
];

export function readChange(r: DayanReading): Change {
  const before = r.numbers.map((n) => (n % 2 === 0 ? 1 : 0));
  const after = before.map((b, i) => (r.moving.includes(i) ? 1 - b : b));
  const li = imageOf(before.slice(0, 3));
  const uo = imageOf(before.slice(3));
  const lt = imageOf(after.slice(0, 3));
  const ut = imageOf(after.slice(3));
  const k = r.moving.length;
  const [headline, detail] = whoMoved(li !== lt, uo !== ut);
  const a = shortName(r.base.name);
  const z = shortName(r.changed.name);

  const notes: string[] = [];
  if (k === 6) notes.push('六爻全部相反，是整個翻面。');
  if (k && r.fu.num === r.changed.num) notes.push(`把「${a}」整個倒過來，剛好得到「${z}」：同一件事，換成另一頭的人來看。`);
  if (li !== uo) {
    if (lt === uo && ut === li) notes.push('下面和上面剛好對調：你走到對方的位置，對方走到你的位置。');
    else if (ut === li) notes.push(`原本在下面的「${li}」，跑到上面去了：你放在心裡的，變成外面真的在發生的。`);
    else if (lt === uo) notes.push(`原本在上面的「${uo}」，跑到下面來了：外面的事，變成你自己的事。`);
  }

  return {
    inner: side('inner', li, lt),
    outer: side('outer', uo, ut),
    startLabel: k >= 4 ? '從這裡來' : '眼前',
    start: ENDS[r.base.num - 1][0],
    endLabel: k >= 4 ? '已經走到' : '往後',
    end: ENDS[r.changed.num - 1][1],
    headline,
    detail,
    notes,
    rule: RULES[k],
  };
}
