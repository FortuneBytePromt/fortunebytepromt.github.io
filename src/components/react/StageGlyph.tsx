// 疊在風景上的六爻：上三爻藍、下三爻金，變爻是白的。
// 變爻的陰陽跟著外層的 --p（0＝本卦，1＝之卦）慢慢打開或合起來，不必每一格都重新渲染。
interface Props {
  /** 由初爻到上爻：1＝陰、0＝陽、null＝還沒得到 */
  lines: (number | null)[];
  moving: readonly number[];
}

export default function StageGlyph({ lines, moving }: Props) {
  return (
    <div className="gs-glyph" aria-hidden="true">
      {lines
        .map((b, i) => {
          const kind = b === null ? 'gs-empty' : b ? 'gs-yin' : 'gs-yang';
          return (
            <span key={`${i}${kind}`} className={`gs-line ${i < 3 ? 'gs-in' : 'gs-out'} ${kind}${moving.includes(i) ? ' gs-moving' : ''}`}>
              <i />
              <i />
            </span>
          );
        })
        .reverse()}
    </div>
  );
}
