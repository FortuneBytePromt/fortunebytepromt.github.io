// 紫微斗數排盤（北派・飛星四化）：輸入生日 → 命盤、宮干飛化、大限。排盤規則在 src/lib/ziwei。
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
  SIHUA,
  STEMS,
  chartFromLunar,
  chartFromSolar,
  hourBranchOf,
  leapMonthOf,
  lunarDayText,
  lunarLabel,
  lunarMonthDays,
  solarToLunar,
  type Chart,
  type Gender,
  type Hua,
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
const SHORT = ['命', '兄', '夫', '子', '財', '疾', '遷', '友', '官', '田', '福', '父'];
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

/** 今年虛歲（以今天的農曆年計） */
function currentNominalAge(c: Chart): number | null {
  if (!c.lunar) return null;
  const now = new Date();
  try {
    return solarToLunar(now.getFullYear(), now.getMonth() + 1, now.getDate()).year - c.lunar.year + 1;
  } catch {
    return null;
  }
}

export default function ZiweiApp() {
  const [form, setForm] = useState<Form>(DEFAULT_FORM);
  const [chart, setChart] = useState<Chart | null>(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<number | null>(null);
  const [decade, setDecade] = useState<number | null>(null);

  useEffect(() => {
    const f = readUrl();
    if (!f) return;
    setForm(f);
    try {
      const c = build(f);
      setChart(c);
      setSelected(c.ming);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  function submit(e: React.SyntheticEvent) {
    e.preventDefault();
    try {
      const c = build(form);
      setChart(c);
      setError('');
      setSelected(c.ming);
      setDecade(null);
      writeUrl(form);
      requestAnimationFrame(() => document.getElementById('zw-chart')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="stack" style={{ '--stack-gap': '32px' } as React.CSSProperties}>
      <ZiweiForm form={form} set={set} onSubmit={submit} error={error} />
      {chart && (
        <ChartView
          chart={chart}
          selected={selected}
          onSelect={setSelected}
          decade={decade}
          onDecade={setDecade}
        />
      )}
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

function ChartView({
  chart,
  selected,
  onSelect,
  decade,
  onDecade,
}: {
  chart: Chart;
  selected: number | null;
  onSelect: (b: number) => void;
  decade: number | null;
  onDecade: (b: number | null) => void;
}) {
  const age = currentNominalAge(chart);
  const currentDecade = age ? chart.palaces.find((p) => age >= p.decade[0] && age <= p.decade[1])?.branch ?? null : null;
  const sel = selected === null ? null : chart.palaces[selected];
  // 選取宮位的飛化落點：地支 → 化
  const fliesInto = new Map<number, Hua[]>();
  if (sel) for (const h of HUA) fliesInto.set(sel.flies[h], [...(fliesInto.get(sel.flies[h]) ?? []), h]);
  // 三方四正
  const sanfang = sel ? new Set([sel.branch, mod12(sel.branch + 4), mod12(sel.branch + 8), mod12(sel.branch + 6)]) : new Set<number>();
  // 大限四化：大限命宮宮干
  const decadeHua = new Map<string, Hua>();
  if (decade !== null) HUA.forEach((h, k) => decadeHua.set(SIHUA[chart.palaces[decade].stem][k], h));

  const yinYang = chart.yearStem % 2 === 0 ? '陽' : '陰';
  const solar = chart.solar;

  return (
    <section id="zw-chart" className="stack" style={{ '--stack-gap': '20px' } as React.CSSProperties} aria-label="命盤">
      <div className="zw-board" role="grid" aria-label="紫微斗數命盤十二宮">
        {chart.palaces.map((p) => {
          const [r, c] = GRID[p.branch];
          const into = fliesInto.get(p.branch);
          const cls = [
            'zw-cell',
            p.branch === selected ? 'is-selected' : '',
            sanfang.has(p.branch) && p.branch !== selected ? 'is-sanfang' : '',
            p.branch === decade ? 'is-decade' : '',
          ].join(' ');
          return (
            <button
              key={p.branch}
              type="button"
              className={cls}
              style={{ gridRow: r, gridColumn: c }}
              onClick={() => onSelect(p.branch)}
              aria-pressed={p.branch === selected}
              aria-label={`${p.name}，${STEMS[p.stem]}${BRANCHES[p.branch]}，${p.stars.map((s) => s.name + (s.hua ? `化${s.hua}` : '')).join('、') || '無主星'}`}
            >
              <span className="zw-stars">
                {p.stars.map((s) => (
                  <span key={s.name} className={`zw-star k-${s.kind}`}>
                    {s.name}
                    {s.hua && <i className={`zw-hua h-${s.hua}`}>{s.hua}</i>}
                    {decadeHua.has(s.name) && <i className={`zw-hua zw-hua-d h-${decadeHua.get(s.name)}`}>{decadeHua.get(s.name)}</i>}
                  </span>
                ))}
              </span>
              {p.selfHua.length > 0 && (
                <span className="zw-self" title="離心自化">
                  {p.selfHua.map((h) => (
                    <i key={h} className={`h-${h}`}>↑{h}</i>
                  ))}
                </span>
              )}
              {into && (
                <span className="zw-into" aria-hidden="true">
                  {into.map((h) => (
                    <i key={h} className={`h-${h}`}>{h}入</i>
                  ))}
                </span>
              )}
              <span className="zw-foot">
                <span className="zw-name">
                  {p.name}
                  {p.isShen && <em className="zw-shen">身</em>}
                </span>
                {decade !== null && <span className="zw-dname">大{SHORT[mod12(decade - p.branch)]}</span>}
                <span className="zw-gz">
                  {STEMS[p.stem]}
                  {BRANCHES[p.branch]}
                </span>
                <span className={`zw-age${p.branch === currentDecade ? ' is-now' : ''}`}>
                  {p.decade[0]}–{p.decade[1]}
                </span>
              </span>
            </button>
          );
        })}
        <div className="zw-center">
          <p className="zw-center-title">紫微斗數命盤</p>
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
                </dd>
              </>
            )}
            <dt>性別</dt>
            <dd>
              {yinYang}
              {chart.gender}（大限{chart.forward ? '順' : '逆'}行）
            </dd>
            <dt>五行局</dt>
            <dd>{chart.bureau.name}</dd>
            <dt>命主／身主</dt>
            <dd>
              {chart.mingZhu}／{chart.shenZhu}
            </dd>
            {chart.lunar?.isLeap && (
              <>
                <dt>閏月</dt>
                <dd>以{chart.chartMonth}月排盤</dd>
              </>
            )}
          </dl>
        </div>
      </div>

      <div className="zw-legend" aria-label="圖例">
        <span><i className="zw-hua h-祿">祿</i><i className="zw-hua h-權">權</i><i className="zw-hua h-科">科</i><i className="zw-hua h-忌">忌</i> 生年四化</span>
        {decade !== null && <span><i className="zw-hua zw-hua-d h-祿">祿</i> 大限四化</span>}
        <span><i className="h-忌">↑忌</i> 離心自化</span>
        <span className="zw-legend-sel">粗框：所選宮位；細框：三方四正</span>
      </div>

      <div className="card stack" style={{ '--stack-gap': '14px' } as React.CSSProperties}>
        <h2 className="zw-panel-title">大限</h2>
        <div className="zw-decades" role="group" aria-label="選擇大限">
          {[...chart.palaces]
            .sort((a, b) => a.decade[0] - b.decade[0])
            .map((p) => (
              <button
                key={p.branch}
                type="button"
                className={`zw-chip${decade === p.branch ? ' is-on' : ''}${p.branch === currentDecade ? ' is-now' : ''}`}
                aria-pressed={decade === p.branch}
                onClick={() => {
                  onDecade(decade === p.branch ? null : p.branch);
                  onSelect(p.branch);
                }}
              >
                {p.decade[0]}–{p.decade[1]}
                <small>{p.name}</small>
              </button>
            ))}
        </div>
        <p className="muted zw-small">
          歲數為虛歲。{age ? `今年虛歲 ${age}${currentDecade !== null ? '，金色框為目前大限' : ''}。` : ''}點選大限可看大限十二宮與大限四化（大限命宮宮干飛化）。
        </p>
      </div>

      {sel && <FlyPanel chart={chart} branch={sel.branch} />}
    </section>
  );
}


function FlyPanel({ chart, branch }: { chart: Chart; branch: number }) {
  const p = chart.palaces[branch];
  return (
    <div className="card stack" style={{ '--stack-gap': '12px' } as React.CSSProperties} aria-live="polite">
      <h2 className="zw-panel-title">
        {p.name}（{STEMS[p.stem]}
        {BRANCHES[p.branch]}）宮干飛化
      </h2>
      <ul className="zw-fly">
        {HUA.map((h) => {
          const to = chart.palaces[p.flies[h]];
          return (
            <li key={h}>
              <i className={`zw-hua h-${h}`}>{h}</i>
              {STEMS[p.stem]}干化{h}在<strong>{SIHUA[p.stem][HUA.indexOf(h)]}</strong>，飛入<strong>{to.name}</strong>
              {to.branch === p.branch ? '（自化）' : ''}
            </li>
          );
        })}
      </ul>
      <p className="muted zw-small">
        小限：{p.minorAges.slice(0, 8).join('、')}… 歲。三方四正：
        {[p.branch, mod12(p.branch + 6), mod12(p.branch + 4), mod12(p.branch + 8)].map((b) => chart.palaces[b].name).join('、')}。
      </p>
    </div>
  );
}

