// 後台（admin.html）。React 渲染會自動跳脫資料內容，修掉舊版以 innerHTML 插入資料的 XSS。
// - 30 天趨勢：一次查詢後依日期分組（舊版 30 次查詢依回應順序排列，數字會錯位）
// - 設定：set(..., { merge: true })（舊版 update() 在文件不存在時會失敗）
// - 靈驗率（藍圖 B）：依回饋統計，並可發布匿名彙總到 stats/public
import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getCount,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore/lite';
import { db } from '../lib/firebase';
import { useAuth, useIsAdmin } from '../lib/useAuth';
import { taipeiDate } from '../lib/daily';
import { previousDate } from '../lib/streak';
import { getHexagram } from '../lib/iching';
import { fromSnap, guaNumFromKey, type DivinationRecord } from '../lib/records';
import { fullSync, incrementalSync, readAdminCache, type AdminCache } from '../lib/adminCache';
import { aggregate, toPublicStats, MIN_SAMPLE } from '../lib/stats';
import { DEFAULT_DAILY_LIMIT } from '../lib/usage';

type TabKey = 'overview' | 'records' | 'users' | 'accuracy' | 'settings';
const TABS: [TabKey, string][] = [
  ['overview', '總覽'],
  ['records', '紀錄'],
  ['users', '使用者'],
  ['accuracy', '靈驗率'],
  ['settings', '設定'],
];
const COL = collection(db, 'divinationRecords');
const pct = (r: number) => `${Math.round(r * 100)}%`;


export default function AdminApp() {
  const { user, loading } = useAuth();
  const admin = useIsAdmin(user, loading);
  const [tab, setTab] = useState<TabKey>('overview');
  const [cache, setCache] = useState<AdminCache | null>(null);
  const [allBusy, setAllBusy] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');
  const all = cache?.records ?? null;

  async function loadAll() {
    setAllBusy(true);
    try {
      const c = await fullSync();
      setCache(c);
      setSyncMsg(`已完整讀取 ${c.records.length} 筆（${c.records.length} 次讀取）。`);
    } catch {
      setSyncMsg('讀取失敗，請確認帳號具管理員權限。');
    } finally {
      setAllBusy(false);
    }
  }

  // 有快取就先顯示，再只抓變動的（通常個位數讀取）
  useEffect(() => {
    if (!admin) return;
    const c = readAdminCache();
    if (!c) return;
    setCache(c);
    setAllBusy(true);
    incrementalSync(c)
      .then(({ cache: next, changed }) => {
        setCache(next);
        setSyncMsg(`使用本機快取，已同步 ${changed} 筆變動。`);
      })
      .catch(() => setSyncMsg('增量同步失敗，顯示的是本機快取。'))
      .finally(() => setAllBusy(false));
  }, [admin]);

  if (loading || admin === undefined) return <p className="muted">檢查權限中…</p>;
  if (!user || !admin) {
    return (
      <div className="card card-lg">
        <p>此頁僅限管理員使用。</p>
        {!user && (
          <p>
            <a href={`/login.html?returnTo=${encodeURIComponent('/admin.html')}`}>登入</a>
          </p>
        )}
      </div>
    );
  }

  const needAll = (
    <div className="card stack" style={{ '--stack-gap': '10px' } as React.CSSProperties}>
      <p className="muted">此功能需要讀取全部占卜紀錄一次；之後會存在這台電腦，下次只讀有變動的幾筆。</p>
      <button type="button" className="btn btn-sm" onClick={loadAll} disabled={allBusy}>
        {allBusy ? '讀取中…' : '讀取全部紀錄'}
      </button>
    </div>
  );

  return (
    <div className="stack" style={{ '--stack-gap': '24px' } as React.CSSProperties}>
      {cache && (
        <p className="muted small" aria-live="polite">
          本機快取 {cache.records.length} 筆・上次完整讀取 {new Date(cache.fullAt).toLocaleString('zh-TW')}　{syncMsg}{' '}
          <button type="button" className="btn btn-sm btn-quiet" onClick={loadAll} disabled={allBusy}>
            {allBusy ? '同步中…' : '完整重新同步'}
          </button>
        </p>
      )}
      <div className="segmented" role="tablist" aria-label="後台功能">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === 'overview' && <Overview rows={all} />}
        {tab === 'records' && <Records all={all} />}
        {tab === 'users' && (all ? <Users rows={all} /> : needAll)}
        {tab === 'accuracy' && (all ? <Accuracy rows={all} /> : needAll)}
        {tab === 'settings' && <Settings />}
      </div>
    </div>
  );
}

/** 由紀錄算出總覽數字（有快取時不必再查 Firestore） */
function summarize(rows: { time: number; uid: string }[], total: number) {
  const today = taipeiDate();
  const dates = [today];
  for (let i = 0; i < 29; i++) dates.unshift(previousDate(dates[0]));
  const perDay = new Map(dates.map((d) => [d, 0]));
  const activeToday = new Set<string>();
  let todayCount = 0;
  for (const r of rows) {
    if (!r.time) continue;
    const day = taipeiDate(new Date(r.time));
    if (perDay.has(day)) perDay.set(day, (perDay.get(day) ?? 0) + 1);
    if (day === today) {
      todayCount++;
      activeToday.add(r.uid);
    }
  }
  return {
    total,
    today: todayCount,
    activeToday: activeToday.size,
    days: dates.map((date) => ({ date, count: perDay.get(date) ?? 0 })),
  };
}

function Overview({ rows }: { rows: DivinationRecord[] | null }) {
  const [data, setData] = useState<{
    total: number;
    today: number;
    activeToday: number;
    days: { date: string; count: number }[];
  } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (rows) {
      setData(summarize(rows, rows.length));
      return;
    }
    (async () => {
      try {
        const start = new Date(`${taipeiDate()}T00:00:00+08:00`).getTime() - 29 * 86_400_000;
        const [total, recent] = await Promise.all([
          getCount(COL),
          getDocs(query(COL, where('timestamp', '>=', Timestamp.fromMillis(start)))),
        ]);
        setData(summarize(recent.docs.map(fromSnap), total.data().count));
      } catch {
        setError('讀取統計失敗（請確認 Firestore 規則已部署、帳號具管理員權限）。');
      }
    })();
  }, [rows]);

  if (error) return <p className="field-error">{error}</p>;
  if (!data) return <p className="muted">讀取中…</p>;
  const max = Math.max(1, ...data.days.map((d) => d.count));

  return (
    <div className="stack" style={{ '--stack-gap': '24px' } as React.CSSProperties}>
      <div className="grid-cards">
        {(
          [
            ['今日占卜', data.today],
            ['今日活躍使用者', data.activeToday],
            ['累計占卜', data.total],
          ] as const
        ).map(([label, v]) => (
          <div key={label} className="card stack" style={{ '--stack-gap': '4px' } as React.CSSProperties}>
            <span className="muted small">{label}</span>
            <span className="kpi">{v.toLocaleString('zh-TW')}</span>
          </div>
        ))}
      </div>
      <figure className="card stack" style={{ '--stack-gap': '12px', margin: 0 } as React.CSSProperties}>
        <figcaption className="card-title">近 30 天占卜次數</figcaption>
        <div className="bars" role="img" aria-label={`近 30 天每日占卜次數，最多 ${max} 次`}>
          {data.days.map((d) => (
            <div key={d.date} className="bar-col" title={`${d.date}：${d.count} 次`}>
              <div className="bar" style={{ height: `${(d.count / max) * 100}%` }} />
            </div>
          ))}
        </div>
        <div className="bars-axis muted small">
          <span>{data.days[0].date.slice(5)}</span>
          <span>{data.days[data.days.length - 1].date.slice(5)}</span>
        </div>
        <details>
          <summary>數據表</summary>
          <table className="data-table">
            <thead>
              <tr>
                <th>日期</th>
                <th>次數</th>
              </tr>
            </thead>
            <tbody>
              {data.days.map((d) => (
                <tr key={d.date}>
                  <td>{d.date}</td>
                  <td>{d.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </figure>
    </div>
  );
}

function Records({ all }: { all: DivinationRecord[] | null }) {
  const [rows, setRows] = useState<DivinationRecord[]>([]);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function load(byEmail?: string) {
    if (all) {
      // 有快取：本機篩選，不讀 Firestore
      setRows((byEmail ? all.filter((r) => r.email === byEmail) : all).slice(0, byEmail ? 100 : 50));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const q = byEmail
        ? query(COL, where('email', '==', byEmail), orderBy('timestamp', 'desc'), limit(100))
        : query(COL, orderBy('timestamp', 'desc'), limit(50));
      const snap = await getDocs(q);
      setRows(snap.docs.map(fromSnap));
    } catch {
      setError('讀取失敗。依電子郵件搜尋需要 Firestore 複合索引（email + timestamp），請依錯誤訊息中的連結建立。');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all]);

  return (
    <div className="stack" style={{ '--stack-gap': '16px' } as React.CSSProperties}>
      <form
        className="admin-search"
        onSubmit={(e) => {
          e.preventDefault();
          load(email.trim() || undefined);
        }}
      >
        <div className="field" style={{ flex: '1 1 260px' }}>
          <label htmlFor="ad-email">依電子郵件搜尋（留空＝最新 50 筆）</label>
          <input id="ad-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-sm" disabled={busy}>
          搜尋
        </button>
      </form>
      {error && <p className="field-error">{error}</p>}
      <RecordTable rows={rows} />
    </div>
  );
}

function RecordTable({ rows }: { rows: DivinationRecord[] }) {
  if (rows.length === 0) return <p className="muted">沒有資料。</p>;
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th>時間</th>
            <th>電子郵件</th>
            <th>類型</th>
            <th>標籤</th>
            <th>問題</th>
            <th>本卦</th>
            <th>回饋</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const n = guaNumFromKey(r.baseGua);
            return (
              <tr key={r.id}>
                <td>{r.time ? new Date(r.time).toLocaleString('zh-TW') : ''}</td>
                <td>{r.email}</td>
                <td>{r.questionType}</td>
                <td>{r.tags?.join('、') ?? ''}</td>
                <td className="cell-wrap">{r.question}</td>
                <td>{n ? `${getHexagram(n).name}（${r.yao}）` : r.baseGua}</td>
                <td>{r.feedback ?? '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Users({ rows }: { rows: DivinationRecord[] }) {
  const users = useMemo(() => {
    const m = new Map<string, { email: string; total: number; last: number; types: Set<string> }>();
    for (const r of rows) {
      const u = m.get(r.uid) ?? { email: r.email ?? '', total: 0, last: 0, types: new Set<string>() };
      u.total++;
      u.last = Math.max(u.last, r.time);
      if (r.questionType) u.types.add(r.questionType);
      m.set(r.uid, u);
    }
    return [...m.entries()].sort((a, b) => b[1].total - a[1].total);
  }, [rows]);

  return (
    <div className="table-scroll">
      <p className="muted small">共 {users.length} 位使用者、{rows.length} 筆紀錄</p>
      <table className="data-table">
        <thead>
          <tr>
            <th>電子郵件</th>
            <th>占卜次數</th>
            <th>最後使用</th>
            <th>問題類型</th>
          </tr>
        </thead>
        <tbody>
          {users.map(([uid, u]) => (
            <tr key={uid}>
              <td>{u.email || uid}</td>
              <td>{u.total}</td>
              <td>{u.last ? new Date(u.last).toLocaleDateString('zh-TW') : ''}</td>
              <td>{[...u.types].join('、')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Accuracy({ rows }: { rows: DivinationRecord[] }) {
  const a = useMemo(() => aggregate(rows), [rows]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const gua = [...a.byGua].sort((x, y) => y[1].total - x[1].total);
  const types = [...a.byType].sort((x, y) => y[1].total - x[1].total);

  async function publish() {
    setBusy(true);
    setMsg('');
    try {
      const stats = toPublicStats(rows, MIN_SAMPLE);
      await setDoc(doc(db, 'stats', 'public'), { ...stats, updatedAt: serverTimestamp() });
      setMsg(`已發布：共 ${stats.totalFeedback} 筆回饋，公開 ${Object.keys(stats.byGua).length} 卦、${Object.keys(stats.byType).length} 類問題。`);
    } catch {
      setMsg('發布失敗：請確認 Firestore 規則已加入 stats 集合（見 firebase-rules.json）。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ '--stack-gap': '20px' } as React.CSSProperties}>
      <div className="card stack" style={{ '--stack-gap': '10px' } as React.CSSProperties}>
        <p>
          共 <strong>{a.overall.total}</strong> 筆回饋，整體靈驗率 <strong>{pct(a.overall.rate)}</strong>（{rows.length} 筆紀錄中有回饋的比例{' '}
          {rows.length ? pct(a.overall.total / rows.length) : '0%'}）。
        </p>
        <p className="muted small">
          發布到公開的「靈驗率統計」頁時，只會包含匿名彙總數字，回饋少於 {MIN_SAMPLE} 筆的卦與類型不公開。
        </p>
        <div className="btn-row">
          <button type="button" className="btn btn-primary btn-sm" onClick={publish} disabled={busy}>
            {busy ? '發布中…' : '發布公開統計'}
          </button>
        </div>
        <p aria-live="polite" className="small">
          {msg}
        </p>
      </div>
      <TallyTable title="依問題類型" rows={types.map(([k, t]) => [k, t])} />
      <TallyTable
        title="依本卦"
        rows={gua.map(([n, t]) => [`${n}. ${getHexagram(n).name}`, t])}
      />
    </div>
  );
}

function TallyTable({
  title,
  rows,
}: {
  title: string;
  rows: [string, { accurate: number; inaccurate: number; total: number; rate: number }][];
}) {
  return (
    <section className="table-scroll" aria-label={title}>
      <h3 className="card-title">{title}</h3>
      {rows.length === 0 ? (
        <p className="muted">尚無回饋資料。</p>
      ) : (
        <table className="data-table">
          <thead>
            <tr>
              <th>項目</th>
              <th>靈驗</th>
              <th>未應</th>
              <th>回饋數</th>
              <th>靈驗率</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([k, t]) => (
              <tr key={k}>
                <td>{k}</td>
                <td>{t.accurate}</td>
                <td>{t.inaccurate}</td>
                <td>{t.total}</td>
                <td>{t.total >= MIN_SAMPLE ? pct(t.rate) : `${pct(t.rate)}（樣本不足）`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Settings() {
  const [limitValue, setLimitValue] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    getDoc(doc(db, 'settings', 'system'))
      .then((s) => setLimitValue(String(s.data()?.dailyLimit ?? DEFAULT_DAILY_LIMIT)))
      .catch(() => setLimitValue(String(DEFAULT_DAILY_LIMIT)));
  }, []);

  async function save() {
    const n = Number(limitValue);
    if (!Number.isInteger(n) || n < 1 || n > 100) return setMsg('每日上限需為 1–100 的整數');
    try {
      await setDoc(doc(db, 'settings', 'system'), { dailyLimit: n, updatedAt: serverTimestamp() }, { merge: true });
      setMsg('已儲存。');
    } catch {
      setMsg('儲存失敗，請確認帳號具管理員權限。');
    }
  }

  return (
    <div className="card stack" style={{ '--stack-gap': '14px', maxWidth: 420 } as React.CSSProperties}>
      <div className="field">
        <label htmlFor="ad-limit">每位使用者每日 AI 解卦上限</label>
        <input
          id="ad-limit"
          className="input"
          type="number"
          min={1}
          max={100}
          value={limitValue}
          onChange={(e) => setLimitValue(e.target.value)}
        />
      </div>
      <div className="btn-row">
        <button type="button" className="btn btn-primary btn-sm" onClick={save}>
          儲存
        </button>
      </div>
      <p aria-live="polite" className="small">
        {msg}
      </p>
    </div>
  );
}
