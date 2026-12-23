// 每日一卦頁（藍圖 C）：今日卦象、變爻、之卦與白話重點、最近七天，並記錄連續造訪天數。
import { useEffect, useState } from 'react';
import { useAuth } from '../lib/useAuth';
import { dailyReading, taipeiDate } from '../lib/daily';
import { guaciBody } from '../lib/iching';
import { lunarString } from '../lib/time';
import { recordVisit } from '../lib/streakStore';
import type { Streak } from '../lib/streak';
import { TOPICS, dailyNoteUrl, pastDates, type DailyNote } from '../lib/dailyNote';
import { SITE } from '../config';
import Glyph from '../components/react/Glyph';

const pad = (n: number) => String(n).padStart(2, '0');

async function loadNote(num: number): Promise<DailyNote> {
  const res = await fetch(dailyNoteUrl(num));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export default function DailyGua() {
  const { user, loading } = useAuth();
  const [today] = useState(() => taipeiDate());
  const [lunar] = useState(() => lunarString());
  const [streak, setStreak] = useState<Streak | null>(null);
  const [info, setInfo] = useState('');
  const r = dailyReading(today);
  const [notes, setNotes] = useState<{ base: DailyNote; changed: DailyNote } | 'error' | null>(null);
  const baseNum = r.base.num;
  const changedNum = r.changed.num;
  const [y, m, d] = today.split('-').map(Number);

  useEffect(() => {
    if (loading) return;
    recordVisit(today, user).then(setStreak);
  }, [loading, user, today]);

  useEffect(() => {
    let alive = true;
    Promise.all([loadNote(baseNum), loadNote(changedNum)])
      .then(([base, changed]) => alive && setNotes({ base, changed }))
      .catch(() => alive && setNotes('error'));
    return () => {
      alive = false;
    };
  }, [baseNum, changedNum]);

  async function share() {
    const url = `${SITE.url}/gua/${pad(r.base.num)}.html`;
    const data = { title: `今日一卦・${r.base.name}`, text: `${m} 月 ${d} 日的今日一卦是「${r.base.name}」：`, url };
    if (navigator.share) {
      try {
        await navigator.share(data);
      } catch {
        /* 使用者取消 */
      }
    } else {
      try {
        await navigator.clipboard.writeText(`${data.text}${url}`);
        setInfo('已複製分享文字與連結。');
      } catch {
        window.prompt('複製分享連結：', url);
      }
    }
  }

  return (
    <div className="stack" style={{ '--stack-gap': '24px' } as React.CSSProperties}>
      <div className="status-bar">
        <span className="muted">
          {y} 年 {m} 月 {d} 日 · {lunar}
        </span>
        {streak && (
          <span className="tag" aria-live="polite">
            連續造訪 {streak.count} 天{streak.best > streak.count ? `（最長 ${streak.best} 天）` : ''}
          </span>
        )}
      </div>

      <div className="card card-lg result-main">
        <div className="stack" style={{ '--stack-gap': '8px', alignItems: 'center' } as React.CSSProperties}>
          <Glyph num={r.base.num} changeIndex={r.changeIndex} size="lg" />
          <span className="muted legend">白色為今日變爻</span>
        </div>
        <div className="stack" style={{ '--stack-gap': '10px', flex: '1 1 300px', minWidth: 0 } as React.CSSProperties}>
          <p className="eyebrow">今日一卦 · 第 {r.base.num} 卦</p>
          <h2 className="result-name">
            <a href={`/gua/${pad(r.base.num)}.html`}>{r.base.name}</a>
          </h2>
          <p className="result-guaci">{guaciBody(r.base)}</p>
          <p className="result-yao">
            <span className="yao-pos">{r.yao.pos}</span>
            {r.yao.text}
          </p>
          <p className="muted small">象曰：{r.yao.xiang}</p>
          <p className="muted small">
            變為 <a href={`/gua/${pad(r.changed.num)}.html`}>{r.changed.name}</a>
          </p>
        </div>
      </div>

      {notes === null && <div className="skeleton" aria-hidden="true" />}
      {notes === 'error' && (
        <p className="muted">白話解讀暫時載入不了，可以先看下方的{r.base.name}全文，或稍後重新整理。</p>
      )}
      {notes !== null && notes !== 'error' && (
        <>
          <section className="stack daily-note" aria-labelledby="daily-plain">
            <h2 id="daily-plain" className="section-title">
              今天的提醒
            </h2>
            <p className="daily-lead">{notes.base.summary}</p>
            <p>
              <strong>卦辭白話：</strong>
              {notes.base.guaci}
            </p>
            <p>
              <strong>今日變爻（{r.yao.pos}）：</strong>
              {notes.base.yao[r.changeIndex].plain}
            </p>
            <p>{notes.base.yao[r.changeIndex].advice}</p>
          </section>
          <section className="stack daily-note" aria-labelledby="daily-topics">
            <h2 id="daily-topics" className="section-title">
              感情、工作、財運怎麼看
            </h2>
            <dl className="daily-topics">
              {TOPICS.map((t) => (
                <div key={t} className="card">
                  <dt>{t}</dt>
                  <dd>{notes.base.topics[t]}</dd>
                </div>
              ))}
            </dl>
            <p>
              <strong>接下來的方向：</strong>
              變爻之後成為<a href={`/gua/${pad(r.changed.num)}.html`}>{r.changed.name}</a>。{notes.changed.summary}
            </p>
          </section>
        </>
      )}

      <div className="btn-row">
        <a className="btn btn-primary" href={`/gua/${pad(r.base.num)}.html`}>
          閱讀{r.base.name}全文
        </a>
        <button type="button" className="btn" onClick={share}>
          分享今日一卦
        </button>
        <a className="btn" href="/fortune.html">
          用自己的問題占卜
        </a>
      </div>
      <p aria-live="polite" className="muted small">
        {info}
      </p>
      {!loading && !user && (
        <p className="muted small">
          連續天數目前記在這台裝置的瀏覽器裡；<a href={`/login.html?returnTo=${encodeURIComponent('/daily.html')}`}>登入</a>
          後可在不同裝置延續。
        </p>
      )}

      <section className="stack daily-note" aria-labelledby="daily-week">
        <h2 id="daily-week" className="section-title">
          最近七天
        </h2>
        <ul className="daily-week">
          {pastDates(today, 7).map((date) => {
            const past = dailyReading(date);
            const [, pm, pd] = date.split('-').map(Number);
            return (
              <li key={date}>
                <span className="muted">
                  {pm} 月 {pd} 日
                </span>
                <a href={`/gua/${pad(past.base.num)}.html`}>{past.base.name}</a>
                <span className="muted">{past.yao.pos}</span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
