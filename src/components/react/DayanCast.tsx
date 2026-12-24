// 大衍起卦的操作區：一爻一爻分蓍草，或輸入自己擲銅錢的結果。
import { LINE_NAMES, PLACES, castLine, isMoving, numberFromCoins, type CastLine, type LineNumber } from '../../lib/dayan';
import CastStage from './CastStage';

export type DayanMode = 'stalks' | 'coins';

const COINS = [
  [3, '三個背'],
  [2, '兩背一字'],
  [1, '一背兩字'],
  [0, '三個字'],
] as const;

interface Props {
  mode: DayanMode;
  onMode: (m: DayanMode) => void;
  /** 蓍草：已經得到的爻，由初爻開始 */
  cast: CastLine[];
  /** 起到一半：不能換方式 */
  casting: boolean;
  /** 銅錢：六次各有幾個背；空字串＝還沒選 */
  coins: string[];
  onCoin: (i: number, v: string) => void;
}

export const castMissing = (cast: CastLine[]): CastLine[] => [...cast, ...Array.from({ length: 6 - cast.length }, () => castLine())];
export const coinNumbers = (coins: string[]): LineNumber[] | null =>
  coins.every((c) => c !== '') ? coins.map((c) => numberFromCoins(Number(c))) : null;

export default function DayanCast({ mode, onMode, cast, casting, coins, onCoin }: Props) {
  return (
    <fieldset className="numbers">
      <legend className="field-label">用什麼起卦</legend>
      <div className="segmented" role="group" aria-label="大衍起卦方式">
        {(
          [
            ['stalks', '分蓍草'],
            ['coins', '自己擲銅錢'],
          ] as const
        ).map(([m, label]) => (
          <button key={m} type="button" aria-pressed={mode === m} disabled={casting && mode !== m} onClick={() => onMode(m)}>
            {label}
          </button>
        ))}
      </div>

      <CastStage
        key={mode}
        numbers={mode === 'stalks' ? PLACES.map((_, i) => cast[i]?.number ?? null) : coins.map((c) => (c === '' ? null : numberFromCoins(Number(c))))}
      />

      {mode === 'stalks' ? (
        <>
          <p className="muted small">
            照〈繫辭〉的說法，用四十九根蓍草，分、掛、數三次得一爻，共十八次得一卦。心裡想著要問的事，一爻一爻來。
          </p>
          <ol className="cast-lines" aria-live="polite" aria-label="已經得到的爻，由下往上">
            {PLACES.map((place, i) => {
              const c = cast[i];
              return (
                <li key={place} className={c ? undefined : 'cast-empty'}>
                  <span className="cast-place">{place}</span>
                  {c ? (
                    <>
                      <span className={`cast-bar ${c.number % 2 ? 'cast-yang' : 'cast-yin'}${isMoving(c.number) ? ' cast-moving' : ''}`} aria-hidden="true" />
                      <span className="cast-name">
                        {c.number} {LINE_NAMES[c.number]}
                        {isMoving(c.number) && <strong>・會變</strong>}
                      </span>
                      <span className="muted cast-remain">49 → {c.remains.join(' → ')} 根</span>
                    </>
                  ) : (
                    <span className="cast-bar" aria-hidden="true" />
                  )}
                </li>
              );
            })}
          </ol>
        </>
      ) : (
        <>
          <p className="muted small">
            三枚一樣的銅錢擲六次，第一次是初爻，最後一次是上爻。先決定好哪一面算「背」，中途不要換。
          </p>
          <div className="coin-rows">
            {PLACES.map((place, i) => (
              <div className="field" key={place}>
                <label htmlFor={`f-c${i}`}>
                  第{'一二三四五六'[i]}次（{place}）
                </label>
                <select id={`f-c${i}`} className="select" value={coins[i]} onChange={(e) => onCoin(i, e.target.value)}>
                  <option value="">請選擇…</option>
                  {COINS.map(([backs, label]) => {
                    const n = numberFromCoins(backs);
                    return (
                      <option key={backs} value={backs}>
                        {label}：{n} {LINE_NAMES[n]}
                        {isMoving(n) ? '（變）' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
            ))}
          </div>
        </>
      )}
    </fieldset>
  );
}
