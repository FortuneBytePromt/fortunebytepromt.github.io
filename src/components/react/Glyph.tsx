// React 版卦象（與 HexagramGlyph.astro 相同的樣式與無障礙標記）
import { getHexagram, linesOf } from '../../lib/iching';

const SIZES = {
  sm: { '--glyph-w': '56px', '--glyph-h': '6px', '--glyph-gap': '5px' },
  md: { '--glyph-w': '96px', '--glyph-h': '10px', '--glyph-gap': '9px' },
  lg: { '--glyph-w': '132px', '--glyph-h': '13px', '--glyph-gap': '11px' },
} as const;

interface Props {
  num: number;
  /** 變爻位置（0 = 初爻）；大衍起卦可能有好幾個 */
  changeIndex?: number | readonly number[];
  size?: keyof typeof SIZES;
}

export default function Glyph({ num, changeIndex, size = 'md' }: Props) {
  const h = getHexagram(num);
  const bottomUp = linesOf(num);
  const label = `${h.name}卦象：由下而上為${bottomUp.map((l) => (l === 'yang' ? '陽' : '陰')).join('、')}`;
  const moving = typeof changeIndex === 'number' ? [changeIndex] : (changeIndex ?? []);
  const topDown = bottomUp.map((kind, i) => ({ kind, i })).reverse();
  return (
    <div className="glyph" role="img" aria-label={label} style={SIZES[size] as React.CSSProperties}>
      {topDown.map(({ kind, i }) => (
        <span
          key={i}
          className={`glyph-line ${kind === 'yang' ? 'glyph-yang' : 'glyph-yin'}${moving.includes(i) ? ' glyph-changing' : ''}`}
        />
      ))}
    </div>
  );
}
