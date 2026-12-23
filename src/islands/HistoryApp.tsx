// 我的占卜紀錄（history.html）
// 讀取改走 recordCache：先秀本機快取（0 次讀取、立即顯示），再只向 Firestore 要有變動的幾筆。
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../lib/useAuth';
import { cleanAiText } from '../lib/ai';
import { deleteRecord, guaNumFromKey, setFeedback, type DivinationRecord, type Feedback } from '../lib/records';
import { clearCache, loadOlder, patchCached, readCache, syncMyRecords, type RecordCache } from '../lib/recordCache';
import { getHexagram, guaciBody } from '../lib/iching';
import { buildDayanPrompt, buildReviewPrompt, chatGptUrl } from '../lib/prompt';
import { judge, readingFromLabel } from '../lib/dayan';
import Glyph from '../components/react/Glyph';
import FollowUpCard from './FollowUpCard';

const pad = (n: number) => String(n).padStart(2, '0');

export default function HistoryApp() {
  const { user, loading } = useAuth();
  const [cache, setCache] = useState<RecordCache | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [keyword, setKeyword] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const records = cache?.records ?? [];

  async function sync(reset = false) {
    if (!user) return;
    if (reset) clearCache(user.uid);
    setBusy(true);
    setError('');
    try {
      setCache(await syncMyRecords(user.uid));
    } catch {
      setError('讀取紀錄失敗，請稍後再試。');
    } finally {
      setBusy(false);
    }
  }

  async function more() {
    if (!user || !cache || busy) return;
    setBusy(true);
    try {
      setCache(await loadOlder(user.uid, cache));
    } catch {
      setError('讀取紀錄失敗，請稍後再試。');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!user) return;
    setCache(readCache(user.uid)); // 先顯示快取
    sync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const shown = useMemo(() => {
    const k = keyword.trim();
    return k ? records.filter((r) => (r.question ?? '').includes(k) || r.tags?.some((t) => t.includes(k))) : records;
  }, [records, keyword]);

  function patch(id: string, p: Partial<DivinationRecord> | null) {
    if (!user) return;
    patchCached(user.uid, id, p);
    setCache(readCache(user.uid) ?? cache);
  }

  async function onFeedback(r: DivinationRecord, fb: Feedback) {
    const prev = r.feedback;
    patch(r.id, { feedback: fb });
    try {
      await setFeedback(r.id, fb);
    } catch {
      patch(r.id, { feedback: prev });
      setError('回饋未能儲存，請稍後再試。');
    }
  }

  async function onDelete(r: DivinationRecord) {
    if (!confirm(`確定要刪除這筆紀錄嗎？
「${r.question || '（無問題內容）'}」
刪除後無法復原。`)) return;
    try {
      await deleteRecord(r.id);
      patch(r.id, null);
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
      <FollowUpCard />
      <div className="field" style={{ maxWidth: 360 }}>
        <label htmlFor="h-search">搜尋問題</label>
        <input
          id="h-search"
          className="input"
          type="search"
          placeholder="輸入關鍵字或標籤"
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
          // 大衍起卦：沒有變爻或好幾個變爻（只有一個變爻時，和數字卦的顯示方式相同）
          const multi = baseNum && yaoIdx < 0 ? readingFromLabel(baseNum, r.yao) : null;
          const time = r.time ? new Date(r.time).toLocaleString('zh-TW') : '';
          const reviewUrl =
            base &&
            chatGptUrl(
              multi
                ? buildDayanPrompt(multi, r.question)
                : buildReviewPrompt({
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
                {base && <Glyph num={base.num} changeIndex={multi ? multi.moving : yaoIdx >= 0 ? yaoIdx : undefined} size="sm" />}
                <div className="stack" style={{ '--stack-gap': '4px', minWidth: 0 } as React.CSSProperties}>
                  <span className="muted small">
                    {r.questionType} · <time>{time}</time>
                  </span>
                  <p className="record-q">{r.question || '（未填問題）'}</p>
                  {r.tags && r.tags.length > 0 && (
                    <ul className="tag-list" aria-label="分類標籤">
                      {r.tags.map((t) => (
                        <li key={t} className="tag">
                          {t}
                        </li>
                      ))}
                    </ul>
                  )}
                  {base && (
                    <p className="small">
                      <a href={`/gua/${pad(base.num)}.html`}>{base.name}</a>（{r.yao}）
                      {changed && changedNum !== baseNum && (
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
                  {multi
                    ? judge(multi)
                        .main.map((p) => `${p.label}：${p.text}`)
                        .join('　')
                    : `卦辭：${guaciBody(base)}　爻辭：${yaoText}`}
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

      <div className="btn-row">
        {cache && !cache.complete && records.length > 0 && !keyword && (
          <button type="button" className="btn" onClick={more} disabled={busy}>
            {busy ? '載入中…' : '載入更多'}
          </button>
        )}
        <button type="button" className="btn btn-sm btn-quiet" onClick={() => sync(true)} disabled={busy}>
          重新整理
        </button>
      </div>
    </div>
  );
}
