// 公開靈驗率統計（藍圖 B）：讀取管理員發布的 stats/public（只含匿名彙總）。
import { useEffect, useState } from 'react';
import { doc, getDoc, type Timestamp } from 'firebase/firestore/lite';
import { db } from '../lib/firebase';
import { getHexagram } from '../lib/iching';
import type { PublicStats, Tally } from '../lib/stats';

type Loaded = PublicStats & { updatedAt?: Timestamp };
const pct = (r: number) => `${Math.round(r * 100)}%`;
const pad = (n: number) => String(n).padStart(2, '0');

function RateBar({ t }: { t: Tally }) {
  return (
    <span className="rate">
      <span className="rate-track" aria-hidden="true">
        <span className="rate-fill" style={{ width: pct(t.rate) }} />
      </span>
      <span>{pct(t.rate)}</span>
    </span>
  );
}

export default function StatsView() {
  const [data, setData] = useState<Loaded | null | undefined>(undefined);

  useEffect(() => {
    getDoc(doc(db, 'stats', 'public'))
      .then((s) => setData(s.exists() ? (s.data() as Loaded) : null))
      .catch(() => setData(null));
  }, []);

  if (data === undefined) return <p className="muted">讀取統計中…</p>;
  if (data === null || !data.totalFeedback) {
    return (
      <div className="card card-lg stack" style={{ '--stack-gap': '10px' } as React.CSSProperties}>
        <p>統計資料尚未發布，或目前回饋還太少。</p>
        <p className="muted small">
          占卜後到<a href="/history.html">我的占卜紀錄</a>回饋「靈驗」或「未應」，累積足夠的回饋後就會出現在這裡。
        </p>
      </div>
    );
  }

  const types = Object.entries(data.byType).sort((a, b) => b[1].total - a[1].total);
  const guas = Object.entries(data.byGua)
    .map(([k, t]) => [Number(k), t] as const)
    .sort((a, b) => b[1].total - a[1].total);

  return (
    <div className="stack" style={{ '--stack-gap': '28px' } as React.CSSProperties}>
      <div className="grid-cards">
        <div className="card stack" style={{ '--stack-gap': '4px' } as React.CSSProperties}>
          <span className="muted small">累計回饋</span>
          <span className="kpi">{data.totalFeedback.toLocaleString('zh-TW')}</span>
        </div>
        <div className="card stack" style={{ '--stack-gap': '4px' } as React.CSSProperties}>
          <span className="muted small">回饋為「靈驗」的比例</span>
          <span className="kpi">{pct(data.totalAccurate / data.totalFeedback)}</span>
        </div>
      </div>

      <section className="stack" style={{ '--stack-gap': '12px' } as React.CSSProperties} aria-labelledby="by-type">
        <h2 id="by-type" className="section-title">
          依問題類型
        </h2>
        {types.length === 0 ? (
          <p className="muted">各類型的回饋都還少於 {data.minSample} 筆，暫不公開。</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>問題類型</th>
                  <th>回饋數</th>
                  <th>靈驗比例</th>
                </tr>
              </thead>
              <tbody>
                {types.map(([k, t]) => (
                  <tr key={k}>
                    <td>{k}</td>
                    <td>{t.total}</td>
                    <td>
                      <RateBar t={t} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="stack" style={{ '--stack-gap': '12px' } as React.CSSProperties} aria-labelledby="by-gua">
        <h2 id="by-gua" className="section-title">
          依本卦
        </h2>
        {guas.length === 0 ? (
          <p className="muted">各卦的回饋都還少於 {data.minSample} 筆，暫不公開。</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>卦</th>
                  <th>回饋數</th>
                  <th>靈驗比例</th>
                </tr>
              </thead>
              <tbody>
                {guas.map(([n, t]) => (
                  <tr key={n}>
                    <td>
                      <a href={`/gua/${pad(n)}.html`}>
                        {n}. {getHexagram(n).name}
                      </a>
                    </td>
                    <td>{t.total}</td>
                    <td>
                      <RateBar t={t} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {data.updatedAt && (
        <p className="muted small">最後更新：{data.updatedAt.toDate().toLocaleDateString('zh-TW')}</p>
      )}
    </div>
  );
}
