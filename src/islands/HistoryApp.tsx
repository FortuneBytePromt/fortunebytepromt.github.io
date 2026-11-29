// 我的占卜紀錄（history.html）
import { useEffect, useMemo, useState } from 'react';
import type { DocumentSnapshot } from 'firebase/firestore/lite';
import { useAuth } from '../lib/useAuth';
import { cleanAiText } from '../lib/ai';
import {
  deleteRecord,
  guaNumFromKey,
  listMyRecords,
  setFeedback,
  type DivinationRecord,
  type Feedback,
} from '../lib/records';
import { getHexagram, guaciBody } from '../lib/iching';
import { buildReviewPrompt, chatGptUrl } from '../lib/prompt';
import Glyph from '../components/react/Glyph';

const pad = (n: number) => String(n).padStart(2, '0');

export default function HistoryApp() {
  const { user, loading } = useAuth();
  const [records, setRecords] = useState<DivinationRecord[]>([]);
  const [last, setLast] = useState<DocumentSnapshot | undefined>();
  const [hasMore, setHasMore] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [keyword, setKeyword] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  async function loadMore(reset = false) {
    if (!user || busy) return;
    setBusy(true);
    setError('');
    try {
      const page = await listMyRecords(user.uid, reset ? undefined : last);
      setRecords((prev) => (reset ? page.records : [...prev, ...page.records]));
      setLast(page.last);
      setHasMore(page.records.length > 0 && Boolean(page.last));
    } catch {
      setError('讀取紀錄失敗，請稍後再試。');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (user) loadMore(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const shown = useMemo(() => {
    const k = keyword.trim();
    return k ? records.filter((r) => (r.question ?? '').includes(k)) : records;
  }, [records, keyword]);

  async function onFeedback(r: DivinationRecord, fb: Feedback) {
    const prev = r.feedback;
    setRecords((list) => list.map((x) => (x.id === r.id ? { ...x, feedback: fb } : x)));
    try {
      await setFeedback(r.id, fb);
    } catch {
      setRecords((list) => list.map((x) => (x.id === r.id ? { ...x, feedback: prev } : x)));
      setError('回饋未能儲存，請稍後再試。');
    }
  }

  async function onDelete(r: DivinationRecord) {
    if (!confirm(`確定要刪除這筆紀錄嗎？\n「${r.question || '（無問題內容）'}」\n刪除後無法復原。`)) return;
    try {
      await deleteRecord(r.id);
      setRecords((list) => list.filter((x) => x.id !== r.id));
    } catch {
      setError('刪除失敗，請稍後再試。');
    }
  }

  if (loading) return <p className="muted">載入中…</p>;
  if (!user) {
    return (
      <div className="card card-lg stack" style={{ '--stack-gap': '14px' } as React.CSSProperties}>
        <p>請先登入，才能查看你的占卜紀錄。</p>
        <div className="btn-row">
          <a className="btn btn-primary" href={`/login.html?returnTo=${encodeURIComponent('/history.html')}`}>
            登入
          </a>
          <a className="btn" href="/fortune.html">
            先去占卜
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="stack" style={{ '--stack-gap': '20px' } as React.CSSProperties}>
      <div className="field" style={{ maxWidth: 360 }}>
        <label htmlFor="h-search">搜尋問題</label>
        <input
          id="h-search"
          className="input"
          type="search"
          placeholder="輸入關鍵字"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
        />
      </div>

      <div aria-live="polite">{error && <p className="field-error">{error}</p>}</div>

      {records.length === 0 && !busy && (
        <p className="muted">
          還沒有紀錄。<a href="/fortune.html">去占一卦</a>吧。
        </p>
      )}

      <ol className="records">
        {shown.map((r) => {
          const baseNum = guaNumFromKey(r.baseGua);
          const changedNum = guaNumFromKey(r.changedGua);
          const base = baseNum ? getHexagram(baseNum) : null;
          const changed = changedNum ? getHexagram(changedNum) : null;
          const yaoIdx = base ? base.yao.findIndex((y) => y.pos === r.yao) : -1;
          const yaoText = base && yaoIdx >= 0 ? base.yao[yaoIdx].text : '';
          const time = r.timestamp?.toDate().toLocaleString('zh-TW') ?? '';
          const reviewUrl =
            base &&
            chatGptUrl(
              buildReviewPrompt({
                question: r.question,
                baseKey: r.baseGua,
                guaci: base.guaci,
                yaoPos: r.yao,
                yaoText,
                changedKey: r.changedGua,
              }),
            );
          return (
            <li key={r.id} className="card stack record" style={{ '--stack-gap': '12px' } as React.CSSProperties}>
              <div className="record-head">
                {base && <Glyph num={base.num} changeIndex={yaoIdx >= 0 ? yaoIdx : undefined} size="sm" />}
                <div className="stack" style={{ '--stack-gap': '4px', minWidth: 0 } as React.CSSProperties}>
                  <span className="muted small">
                    {r.questionType} · <time>{time}</time>
                  </span>
                  <p className="record-q">{r.question || '（未填問題）'}</p>
                  {base && (
                    <p className="small">
                      <a href={`/gua/${pad(base.num)}.html`}>{base.name}</a>（{r.yao}）
                      {changed && (
                        <>
                          {' '}→ <a href={`/gua/${pad(changed.num)}.html`}>{changed.name}</a>
                        </>
                      )}
                    </p>
                  )}
                </div>
              </div>
              {base && (
                <p className="muted small">
                  卦辭：{guaciBody(base)}　爻辭：{yaoText}
                </p>
              )}
              {openId === r.id && r.interpretation && (
                <div className="ai-text record-ai">{cleanAiText(r.interpretation)}</div>
              )}
              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-pressed={r.feedback === '準'}
                  onClick={() => onFeedback(r, '準')}
                  data-active={r.feedback === '準'}
                >
                  靈驗
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-pressed={r.feedback === '不準'}
                  onClick={() => onFeedback(r, '不準')}
                  data-active={r.feedback === '不準'}
                >
                  未應
                </button>
                {r.interpretation ? (
                  <button type="button" className="btn btn-sm" onClick={() => setOpenId(openId === r.id ? null : r.id)}>
                    {openId === r.id ? '收起解讀' : '看解讀'}
                  </button>
                ) : (
                  reviewUrl && (
                    <a className="btn btn-sm" href={reviewUrl} target="_blank" rel="noopener">
                      到 ChatGPT 重看解析
                    </a>
                  )
                )}
                <button type="button" className="btn btn-sm" onClick={() => onDelete(r)}>
                  刪除
                </button>
              </div>
            </li>
          );
        })}
      </ol>

      {hasMore && records.length > 0 && !keyword && (
        <button type="button" className="btn" onClick={() => loadMore()} disabled={busy}>
          {busy ? '載入中…' : '載入更多'}
        </button>
      )}
    </div>
  );
}
