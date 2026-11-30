// 紫微斗數排盤（欽天門・欽天四化）：輸入生日 → 十八星命盤、來因宮、宮干飛化與自化、大限流年疊宮、宮位轉換。
// 排盤規則在 src/lib/ziwei。
import { useEffect, useMemo, useState } from 'react';
import {
  BRANCHES,
  HUA,
  HOUR_RANGES,
  LUNAR_MONTHS,
  MAX_SOLAR,
  MAX_YEAR,
  MIN_SOLAR,
  MIN_YEAR,
  PALACE_NAMES,
  SIHUA,
  STEMS,
  chartFromLunar,
  chartFromSolar,
  horoscope,
  hourBranchOf,
  leapMonthOf,
  lunarDayText,
  lunarLabel,
  lunarMonthDays,
  palaceNameFrom,
  solarToLunar,
  turnPalace,
  type Chart,
  type Gender,
  type Hua,
  type HuaPlace,
  type PalaceName,
  type YearHuaMethod,
} from '../lib/ziwei';
import '../styles/ziwei.css';

type Mode = 'solar' | 'lunar';

interface Form {
  mode: Mode;
  gender: Gender;
  date: string; // 國曆 YYYY-MM-DD
  time: string; // HH:MM
  ly: string; // 農曆年
  lm: number;
  leap: boolean;
  ld: number;
  lh: number; // 時辰 0–11
}

const DEFAULT_FORM: Form = { mode: 'solar', gender: '男', date: '', time: '', ly: '', lm: 1, leap: false, ld: 1, lh: 0 };

/** 盤面位置：4×4 外圈，左下寅、順時針 */
const GRID: Record<number, [number, number]> = {
  5: [1, 1], 6: [1, 2], 7: [1, 3], 8: [1, 4],
  4: [2, 1], 9: [2, 4],
  3: [3, 1], 10: [3, 4],
  2: [4, 1], 1: [4, 2], 0: [4, 3], 11: [4, 4],
};
const SHORT: Record<PalaceName, string> = {
  命宮: '命', 兄弟: '兄', 夫妻: '夫', 子女: '子', 財帛: '財', 疾厄: '疾',
  遷移: '遷', 交友: '友', 官祿: '官', 田宅: '田', 福德: '福', 父母: '父',
};
const mod12 = (n: number) => ((n % 12) + 12) % 12;
const pad = (n: number) => String(n).padStart(2, '0');

function readUrl(): Form | null {
  const q = new URLSearchParams(window.location.search);
  const g = q.get('g') === '女' ? '女' : '男';
  if (q.get('d') && q.get('t')) return { ...DEFAULT_FORM, mode: 'solar', gender: g, date: q.get('d')!, time: q.get('t')! };
  const l = q.get('l')?.match(/^(\d{4})-(L?)(\d{1,2})-(\d{1,2})$/);
  const h = Number(q.get('h'));
  if (l && Number.isInteger(h)) {
    return { ...DEFAULT_FORM, mode: 'lunar', gender: g, ly: l[1], leap: l[2] === 'L', lm: Number(l[3]), ld: Number(l[4]), lh: mod12(h) };
  }
  return null;
}

function writeUrl(f: Form) {
  const q = new URLSearchParams();
  if (f.mode === 'solar') {
    q.set('d', f.date);
    q.set('t', f.time);
  } else {
    q.set('l', `${f.ly}-${f.leap ? 'L' : ''}${f.lm}-${f.ld}`);
    q.set('h', String(f.lh));
  }
  q.set('g', f.gender);
  window.history.replaceState(null, '', `${window.location.pathname}?${q}`);
}

function build(f: Form): Chart {
  if (f.mode === 'solar') {
    const d = f.date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const t = f.time.match(/^(\d{1,2}):(\d{2})$/);
    if (!d) throw new Error('請選擇國曆出生日期');
    if (!t) throw new Error('請輸入出生時間（不確定可先填 12:00 並留意時辰）');
    return chartFromSolar({ year: +d[1], month: +d[2], day: +d[3], hour: +t[1], minute: +t[2] }, f.gender);
  }
  const y = Number(f.ly);
  if (!Number.isInteger(y) || y < MIN_YEAR || y > MAX_YEAR) throw new Error(`農曆年份需在 ${MIN_YEAR}–${MAX_YEAR}`);
  // 換月份後閏月勾選可能已不適用；日期依畫面上顯示的（已截到該月天數）為準
  const isLeap = f.leap && leapMonthOf(y) === f.lm;
  const day = Math.min(f.ld, lunarMonthDays(y, f.lm, isLeap));
  return chartFromLunar({ year: y, month: f.lm, day, isLeap }, f.lh, f.gender);
}

/** 今天所在的農曆年 */
function thisLunarYear(): number {
  const now = new Date();
  try {
    return solarToLunar(now.getFullYear(), now.getMonth() + 1, now.getDate()).year;
  } catch {
    return now.getFullYear();
  }
}

/** 流年預設：今年；超出可排範圍或在出生前時改為出生年 */
function defaultYear(c: Chart): number {
  const y = thisLunarYear();
  const birth = c.lunar?.year ?? y;
  return Math.min(MAX_YEAR, Math.max(birth, y));
}

export default function ZiweiApp() {
  const [form, setForm] = useState<Form>(DEFAULT_FORM);
  const [chart, setChart] = useState<Chart | null>(null);
  const [error, setError] = useState('');

  function show(c: Chart) {
    setChart(c);
    setError('');
  }

  useEffect(() => {
    const f = readUrl();
    if (!f) return;
    setForm(f);
    try {
      show(build(f));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  function submit(e: React.SyntheticEvent) {
    e.preventDefault();
    try {
      show(build(form));
      writeUrl(form);
      requestAnimationFrame(() => document.getElementById('zw-chart')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="stack" style={{ '--stack-gap': '32px' } as React.CSSProperties}>
      <ZiweiForm form={form} set={set} onSubmit={submit} error={error} />
      {/* key：換一張盤就重設流年、選取等檢視狀態 */}
      {chart && <ChartView key={JSON.stringify([chart.lunar, chart.hourBranch, chart.gender])} chart={chart} />}
    </div>
  );
}

// ── 輸入表單 ────────────────────────────────────────────────

function ZiweiForm({
  form,
  set,
  onSubmit,
  error,
}: {
  form: Form;
  set: <K extends keyof Form>(k: K, v: Form[K]) => void;
  onSubmit: (e: React.SyntheticEvent) => void;
  error: string;
}) {
  const ly = Number(form.ly);
  const validYear = Number.isInteger(ly) && ly >= MIN_YEAR && ly <= MAX_YEAR;
  const leapMonth = validYear ? leapMonthOf(ly) : 0;
  const days = validYear ? lunarMonthDays(ly, form.lm, form.leap && leapMonth === form.lm) : 30;
  const hourHint = useMemo(() => {
    const t = form.time.match(/^(\d{1,2}):(\d{2})$/);
    if (!t) return '';
    const h = +t[1];
    return `${BRANCHES[hourBranchOf(h)]}時${h === 23 ? '（晚子時，以隔天排盤）' : h === 0 ? '（早子時）' : ''}`;
  }, [form.time]);

  return (
    <form className="card card-lg stack zw-form" style={{ '--stack-gap': '22px' } as React.CSSProperties} onSubmit={onSubmit} noValidate>
      <div className="field">
        <span className="field-label" id="zw-mode">曆法</span>
        <div className="segmented" role="tablist" aria-labelledby="zw-mode">
          {(['solar', 'lunar'] as Mode[]).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={form.mode === m} onClick={() => set('mode', m)}>
              {m === 'solar' ? '國曆' : '農曆'}
            </button>
          ))}
        </div>
      </div>

      {form.mode === 'solar' ? (
        <div className="field-row">
          <div className="field">
            <label htmlFor="zw-date">出生日期（國曆）</label>
            <input
              id="zw-date"
              className="input"
              type="date"
              min={MIN_SOLAR}
              max={MAX_SOLAR}
              value={form.date}
              onChange={(e) => set('date', e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="zw-time">出生時間</label>
            <input id="zw-time" className="input" type="time" value={form.time} onChange={(e) => set('time', e.target.value)} required />
            <span className="zw-hint" aria-live="polite">{hourHint || '依出生地當時的鐘錶時間填寫'}</span>
          </div>
        </div>
      ) : (
        <div className="field-row">
          <div className="field">
            <label htmlFor="zw-ly">農曆年（西元）</label>
            <input
              id="zw-ly"
              className="input"
              inputMode="numeric"
              placeholder="例 1990"
              value={form.ly}
              onChange={(e) => set('ly', e.target.value.replace(/\D/g, '').slice(0, 4))}
            />
          </div>
          <div className="field">
            <label htmlFor="zw-lm">月</label>
            <select id="zw-lm" className="select" value={form.lm} onChange={(e) => set('lm', Number(e.target.value))}>
              {LUNAR_MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}月
                </option>
              ))}
            </select>
            {leapMonth > 0 && leapMonth === form.lm && (
              <label className="zw-check">
                <input type="checkbox" checked={form.leap} onChange={(e) => set('leap', e.target.checked)} /> 閏{LUNAR_MONTHS[leapMonth - 1]}月
              </label>
            )}
          </div>
          <div className="field">
            <label htmlFor="zw-ld">日</label>
            <select id="zw-ld" className="select" value={Math.min(form.ld, days)} onChange={(e) => set('ld', Number(e.target.value))}>
              {Array.from({ length: days }, (_, i) => (
                <option key={i} value={i + 1}>
                  {lunarDayText(i + 1)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="zw-lh">時辰</label>
            <select id="zw-lh" className="select" value={form.lh} onChange={(e) => set('lh', Number(e.target.value))}>
              {BRANCHES.map((b, i) => (
                <option key={b} value={i}>
                  {b}時 {HOUR_RANGES[i]}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      <div className="field">
        <span className="field-label" id="zw-gender">性別</span>
        <div className="segmented zw-gender" role="tablist" aria-labelledby="zw-gender">
          {(['男', '女'] as Gender[]).map((g) => (
            <button key={g} type="button" role="tab" aria-selected={form.gender === g} onClick={() => set('gender', g)}>
              {g}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="btn-row">
        <button type="submit" className="btn btn-primary">
          排盤
        </button>
      </div>
    </form>
  );
}

// ── 命盤 ────────────────────────────────────────────────────

type Layer = 'natal' | 'decade' | 'year';
const LAYER_LABEL: Record<Layer, string> = { natal: '本命', decade: '大限', year: '流年' };

/** 四化落點 → 每顆星的化（同一顆星可能同時化兩種，例如戊干右弼科、天機忌各一） */
function huaByStar(h: HuaPlace | null): Map<string, Hua[]> {
  const m = new Map<string, Hua[]>();
  if (h) for (const x of HUA) m.set(h[x].star, [...(m.get(h[x].star) ?? []), x]);
  return m;
}

function ChartView({ chart }: { chart: Chart }) {
  const birthYear = chart.lunar?.year ?? MIN_YEAR;
  const [selected, setSelected] = useState<number>(chart.ming);
  const [year, setYear] = useState<number>(() => defaultYear(chart));
  const [method, setMethod] = useState<YearHuaMethod>('taisui');
  const [showDecade, setShowDecade] = useState(true);
  const [showYear, setShowYear] = useState(true);
  // 宮位轉換：〔層〕的〔甲宮〕的〔乙宮〕
  const [tLayer, setTLayer] = useState<Layer>('natal');
  const [tFirst, setTFirst] = useState<PalaceName>('夫妻');
  const [tSecond, setTSecond] = useState<PalaceName>('夫妻');
  const [turnOn, setTurnOn] = useState(false);

  const h = useMemo(() => horoscope(chart, year, method), [chart, year, method]);
  const sel = chart.palaces[selected];

  const layerBase: Record<Layer, number | null> = { natal: chart.ming, decade: h.decade, year: h.ming };
  const tBase = layerBase[tLayer];
  const tPivot = tBase === null ? null : turnPalace(tBase, tFirst);
  const tResult = tBase === null ? null : turnPalace(tBase, tFirst, tSecond);

  // 選取宮位的飛化落點：地支 → 化
  const fliesInto = new Map<number, Hua[]>();
  for (const x of HUA) fliesInto.set(sel.flies[x], [...(fliesInto.get(sel.flies[x]) ?? []), x]);
  const sanfang = new Set([sel.branch, mod12(sel.branch + 4), mod12(sel.branch + 8), mod12(sel.branch + 6)]);
  const decadeHua = huaByStar(showDecade ? h.decadeHua : null);
  const yearHua = huaByStar(showYear ? h.yearHua : null);
  const yinYang = chart.yearStem % 2 === 0 ? '陽' : '陰';
  const solar = chart.solar;
  const laiyin = chart.palaces[chart.laiyin];
  const decadePalace = h.decade === null ? null : chart.palaces[h.decade];

  return (
    <section id="zw-chart" className="stack" style={{ '--stack-gap': '20px' } as React.CSSProperties} aria-label="命盤">
      <YearBar
        year={year}
        setYear={setYear}
        birthYear={birthYear}
        h={h}
        method={method}
        setMethod={setMethod}
        showDecade={showDecade}
        setShowDecade={setShowDecade}
        showYear={showYear}
        setShowYear={setShowYear}
        decadeLabel={decadePalace ? `${decadePalace.decade[0]}–${decadePalace.decade[1]}（${decadePalace.name}）` : '尚未起運'}
      />

      <div className="zw-board" role="grid" aria-label="紫微斗數命盤十二宮">
        {chart.palaces.map((p) => {
          const [r, c] = GRID[p.branch];
          const into = fliesInto.get(p.branch);
          const cls = [
            'zw-cell',
            p.branch === selected ? 'is-selected' : '',
            sanfang.has(p.branch) && p.branch !== selected ? 'is-sanfang' : '',
            turnOn && p.branch === tResult ? 'is-turn' : '',
          ].join(' ');
          return (
            <button
              key={p.branch}
              type="button"
              className={cls}
              style={{ gridRow: r, gridColumn: c }}
              onClick={() => setSelected(p.branch)}
              aria-pressed={p.branch === selected}
              aria-label={`${p.name}，${STEMS[p.stem]}${BRANCHES[p.branch]}，${p.stars.map((s) => s.name + (s.hua ? `化${s.hua}` : '')).join('、') || '無主星'}`}
            >
              <span className="zw-stars">
                {p.stars.map((s) => (
                  <span key={s.name} className={`zw-star k-${s.kind}`}>
                    {s.name}
                    {s.hua && <i className={`zw-hua h-${s.hua}`} title="生年四化">{s.hua}</i>}
                    {decadeHua.get(s.name)?.map((x) => (
                      <i key={`d${x}`} className={`zw-hua zw-hua-d h-${x}`} title="大限四化">{x}</i>
                    ))}
                    {yearHua.get(s.name)?.map((x) => (
                      <i key={`y${x}`} className={`zw-hua zw-hua-y h-${x}`} title="流年四化">{x}</i>
                    ))}
                  </span>
                ))}
              </span>
              {(p.selfHua.length > 0 || p.inwardHua.length > 0) && (
                <span className="zw-self">
                  {p.selfHua.map((x) => (
                    <i key={`s${x}`} className={`h-${x}`} title="離心自化">↑{x}</i>
                  ))}
                  {p.inwardHua.map((x) => (
                    <i key={`n${x}`} className={`h-${x}`} title="向心自化（對宮化入）">↓{x}</i>
                  ))}
                </span>
              )}
              {into && (
                <span className="zw-into" aria-hidden="true">
                  {into.map((x) => (
                    <i key={x} className={`h-${x}`}>{x}入</i>
                  ))}
                </span>
              )}
              <span className="zw-foot">
                <span className="zw-name">
                  {p.name}
                  {p.isShen && <em className="zw-tag">身</em>}
                  {p.isLaiyin && <em className="zw-tag zw-tag-li">來因</em>}
                </span>
                <span className="zw-gz">
                  {STEMS[p.stem]}
                  {BRANCHES[p.branch]}
                </span>
                <span className="zw-layers">
                  {showDecade && h.decade !== null && <span className="zw-l-d">大{SHORT[palaceNameFrom(h.decade, p.branch)]}</span>}
                  {showYear && <span className="zw-l-y">年{SHORT[palaceNameFrom(h.ming, p.branch)]}</span>}
                  {turnOn && tPivot !== null && <span className="zw-l-t">{SHORT[tFirst]}之{SHORT[palaceNameFrom(tPivot, p.branch)]}</span>}
                </span>
                <span className={`zw-age${p.branch === h.decade ? ' is-now' : ''}`}>
                  {p.decade[0]}–{p.decade[1]}
                </span>
              </span>
            </button>
          );
        })}
        <div className="zw-center">
          <p className="zw-center-title">欽天四化命盤</p>
          <dl>
            {solar && (
              <>
                <dt>國曆</dt>
                <dd>
                  {solar.year}-{pad(solar.month)}-{pad(solar.day)} {pad(solar.hour)}:{pad(solar.minute)}
                </dd>
              </>
            )}
            {chart.lunar && (
              <>
                <dt>農曆</dt>
                <dd>
                  {lunarLabel(chart.lunar)} {BRANCHES[chart.hourBranch]}時
                  {chart.lunar.isLeap ? `（以${chart.chartMonth}月排盤）` : ''}
                </dd>
              </>
            )}
            <dt>性別</dt>
            <dd>
              {yinYang}
              {chart.gender}・{chart.bureau.name}・大限{chart.forward ? '順' : '逆'}行
            </dd>
            <dt>來因宮</dt>
            <dd>
              {laiyin.name}（{STEMS[laiyin.stem]}
              {BRANCHES[laiyin.branch]}）
            </dd>
            <dt>流年</dt>
            <dd>
              {year} {STEMS[h.stem]}
              {BRANCHES[h.branch]}・虛歲 {h.age}
            </dd>
          </dl>
        </div>
      </div>

      <div className="zw-legend" aria-label="圖例">
        <span>
          <i className="zw-hua h-祿">祿</i> 生年
        </span>
        <span>
          <i className="zw-hua zw-hua-d h-祿">祿</i> 大限
        </span>
        <span>
          <i className="zw-hua zw-hua-y h-祿">祿</i> 流年
        </span>
        <span>
          <i className="h-忌">↑忌</i> 離心自化　<i className="h-忌">↓忌</i> 向心自化
        </span>
        <span className="zw-l-d">大＝大限宮名</span>
        <span className="zw-l-y">年＝流年宮名</span>
      </div>

      <TurnPanel
        layer={tLayer}
        setLayer={setTLayer}
        first={tFirst}
        setFirst={setTFirst}
        second={tSecond}
        setSecond={setTSecond}
        on={turnOn}
        setOn={setTurnOn}
        result={tResult === null ? null : chart.palaces[tResult]}
        decadeReady={h.decade !== null}
        overlay={(b) => [
          h.decade !== null ? `大限${palaceNameFrom(h.decade, b)}` : null,
          `流年${palaceNameFrom(h.ming, b)}`,
        ]}
        onPick={setSelected}
      />

      <div className="card stack" style={{ '--stack-gap': '14px' } as React.CSSProperties}>
        <h2 className="zw-panel-title">大限</h2>
        <div className="zw-decades" role="group" aria-label="選擇大限">
          {[...chart.palaces]
            .sort((a, b) => a.decade[0] - b.decade[0])
            .map((p) => {
              const firstYear = birthYear + p.decade[0] - 1;
              const usable = firstYear <= MAX_YEAR;
              return (
                <button
                  key={p.branch}
                  type="button"
                  className={`zw-chip${h.decade === p.branch ? ' is-on' : ''}`}
                  aria-pressed={h.decade === p.branch}
                  disabled={!usable}
                  onClick={() => {
                    setYear(firstYear);
                    setSelected(p.branch);
                  }}
                >
                  {p.decade[0]}–{p.decade[1]}
                  <small>{p.name}</small>
                </button>
              );
            })}
        </div>
        <p className="muted zw-small">歲數為虛歲。點大限會把流年跳到該大限第一年；大限四化取大限命宮的宮干。</p>
      </div>

      <FlyPanel chart={chart} branch={sel.branch} />
    </section>
  );
}

function YearBar(props: {
  year: number;
  setYear: (y: number) => void;
  birthYear: number;
  h: ReturnType<typeof horoscope>;
  method: YearHuaMethod;
  setMethod: (m: YearHuaMethod) => void;
  showDecade: boolean;
  setShowDecade: (v: boolean) => void;
  showYear: boolean;
  setShowYear: (v: boolean) => void;
  decadeLabel: string;
}) {
  const { year, setYear, birthYear, h, method, setMethod } = props;
  const min = Math.max(MIN_YEAR, birthYear);
  const clamp = (y: number) => Math.min(MAX_YEAR, Math.max(min, y));
  return (
    <div className="card zw-yearbar">
      <div className="zw-year-step">
        <button type="button" className="btn btn-sm" onClick={() => setYear(clamp(year - 1))} disabled={year <= min} aria-label="前一年">
          ‹
        </button>
        <label className="zw-year-input">
          <input
            className="input"
            inputMode="numeric"
            value={year}
            onChange={(e) => {
              const v = Number(e.target.value.replace(/\D/g, '').slice(0, 4));
              if (v >= min && v <= MAX_YEAR) setYear(v);
            }}
            aria-label="流年（西元）"
          />
        </label>
        <button type="button" className="btn btn-sm" onClick={() => setYear(clamp(year + 1))} disabled={year >= MAX_YEAR} aria-label="下一年">
          ›
        </button>
        <span className="zw-year-info">
          {STEMS[h.stem]}
          {BRANCHES[h.branch]}年・虛歲 {h.age}・大限 {props.decadeLabel}
        </span>
      </div>
      <div className="zw-year-opts">
        <label className="zw-check">
          <input type="checkbox" checked={props.showDecade} onChange={(e) => props.setShowDecade(e.target.checked)} /> 疊大限
        </label>
        <label className="zw-check">
          <input type="checkbox" checked={props.showYear} onChange={(e) => props.setShowYear(e.target.checked)} /> 疊流年
        </label>
        <label className="zw-check">
          流年四化
          <select className="select zw-select-sm" value={method} onChange={(e) => setMethod(e.target.value as YearHuaMethod)}>
            <option value="taisui">太歲天干（{STEMS[h.stem]}）</option>
            <option value="palace">宮干法（流年命宮宮干）</option>
          </select>
        </label>
      </div>
    </div>
  );
}

function TurnPanel(props: {
  layer: Layer;
  setLayer: (l: Layer) => void;
  first: PalaceName;
  setFirst: (n: PalaceName) => void;
  second: PalaceName;
  setSecond: (n: PalaceName) => void;
  on: boolean;
  setOn: (v: boolean) => void;
  result: Chart['palaces'][number] | null;
  decadeReady: boolean;
  overlay: (branch: number) => (string | null)[];
  onPick: (b: number) => void;
}) {
  const { layer, first, second, result } = props;
  const layers: Layer[] = ['natal', 'decade', 'year'];
  return (
    <div className="card stack" style={{ '--stack-gap': '14px' } as React.CSSProperties}>
      <h2 className="zw-panel-title">宮位轉換（立太極）</h2>
      <div className="zw-turn">
        <select className="select zw-select-sm" value={layer} onChange={(e) => props.setLayer(e.target.value as Layer)} aria-label="層">
          {layers.map((l) => (
            <option key={l} value={l} disabled={l === 'decade' && !props.decadeReady}>
              {LAYER_LABEL[l]}
            </option>
          ))}
        </select>
        <span>的</span>
        <select className="select zw-select-sm" value={first} onChange={(e) => props.setFirst(e.target.value as PalaceName)} aria-label="立太極的宮">
          {PALACE_NAMES.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <span>的</span>
        <select className="select zw-select-sm" value={second} onChange={(e) => props.setSecond(e.target.value as PalaceName)} aria-label="要看的宮">
          {PALACE_NAMES.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <label className="zw-check">
          <input type="checkbox" checked={props.on} onChange={(e) => props.setOn(e.target.checked)} /> 在盤上標出
        </label>
      </div>
      {result ? (
        <p className="zw-turn-result" aria-live="polite">
          {LAYER_LABEL[layer]}
          {first}的{second} ＝
          <button type="button" className="zw-link" onClick={() => props.onPick(result.branch)}>
            {STEMS[result.stem]}
            {BRANCHES[result.branch]}宮
          </button>
          ，本命{result.name}
          {props
            .overlay(result.branch)
            .filter(Boolean)
            .map((t) => `、${t}`)
            .join('')}
          。
        </p>
      ) : (
        <p className="muted zw-small">此流年尚未起運，沒有大限可轉。</p>
      )}
      <p className="muted zw-small">
        以某宮為「命」重新逆數十二宮。例：夫妻的夫妻＝本命財帛、夫妻的官祿＝本命福德。勾選「在盤上標出」會在每宮顯示「{SHORT[first]}之X」。
      </p>
    </div>
  );
}

function FlyPanel({ chart, branch }: { chart: Chart; branch: number }) {
  const p = chart.palaces[branch];
  const opp = chart.palaces[mod12(branch + 6)];
  return (
    <div className="card stack" style={{ '--stack-gap': '12px' } as React.CSSProperties} aria-live="polite">
      <h2 className="zw-panel-title">
        {p.name}（{STEMS[p.stem]}
        {BRANCHES[p.branch]}）宮干飛化
        {p.isLaiyin && <em className="zw-tag zw-tag-li">來因宮・生年四化由此飛出</em>}
      </h2>
      <ul className="zw-fly">
        {HUA.map((x) => {
          const to = chart.palaces[p.flies[x]];
          return (
            <li key={x}>
              <i className={`zw-hua h-${x}`}>{x}</i>
              {STEMS[p.stem]}干化{x}在<strong>{SIHUA[p.stem][HUA.indexOf(x)]}</strong>，飛入<strong>{to.name}</strong>
              {to.branch === p.branch ? '（離心自化）' : to.branch === opp.branch ? '（入對宮）' : ''}
            </li>
          );
        })}
      </ul>
      <p className="muted zw-small">
        三方四正：
        {[p.branch, mod12(p.branch + 6), mod12(p.branch + 4), mod12(p.branch + 8)].map((b) => chart.palaces[b].name).join('、')}。
        {p.inwardHua.length > 0 && `對宮${opp.name}（${STEMS[opp.stem]}干）化${p.inwardHua.join('、')}入本宮，為向心自化。`}
      </p>
    </div>
  );
}
