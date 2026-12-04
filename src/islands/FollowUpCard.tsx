// 隔天回訪卡片：登入使用者再回來時，關心他之前問過、還沒回饋的事（規則見 lib/followup.ts）。
// 資料來自 recordCache（通常只多 1 次 Firestore 讀取）；沒有要問的就什麼都不顯示。
import { useEffect, useState } from 'react';
import { useAuth } from '../lib/useAuth';
import { patchCached, syncMyRecords } from '../lib/recordCache';
import { guaNumFromKey, setFeedback, setRemindAfter, type DivinationRecord, type Feedback } from '../lib/records';
import { addDismissed, careLine, daysAgoLabel, pickFollowUp, readDismissed, snoozeUntil } from '../lib/followup';
import { getHexagram } from '../lib/iching';

type Done = '' | 'thanks-hit' | 'thanks-miss' | 'snoozed' | 'off';

export default function FollowUpCard() {
  const { user } = useAuth();
  const [rec, setRec] = useState<DivinationRecord | null>(null);
  const [done, setDone] = useState<Done>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return setRec(null);
    let alive = true;
    syncMyRecords(user.uid)
      .then((c) => alive && setRec(pickFollowUp(c.records, Date.now(), readDismissed(Date.now()))))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [user]);

  if (!user || !rec) return null;

  const now = Date.now();
  const n = guaNumFromKey(rec.baseGua);
  const gua = n ? getHexagram(n).name : '';

  async function act(kind: Exclude<Done, ''>) {
    if (!user || !rec) return;
    setBusy(true);
    setError('');
    try {
      if (kind === 'thanks-hit' || kind === 'thanks-miss') {
        const fb: Feedback = kind === 'thanks-hit' ? '準' : '不準';
        await setFeedback(rec.id, fb);
        patchCached(user.uid, rec.id, { feedback: fb });
      } else {
        const when = kind === 'snoozed' ? snoozeUntil(Date.now()) : -1;
        await setRemindAfter(rec.id, when);
        patchCached(user.uid, rec.id, { remindAfter: when });
      }
      setDone(kind);
    } catch {
      setError('沒能儲存，請稍後再試。');
    } finally {
      setBusy(false);
    }
  }

  function close() {
    if (rec) addDismissed(Date.now(), rec.id);
    setRec(null);
  }

  if (done) {
    const msg: Record<Exclude<Done, ''>, string> = {
      'thanks-hit': '謝謝你回來告訴我們。你的回饋會讓靈驗率統計更可靠。',
      'thanks-miss': '謝謝你的誠實回饋。卦象是參考，最後的路還是由你決定。',
      snoozed: `好，我們 ${3} 天後再來問候你。`,
      off: '好的，這一題不會再提醒你。',
    };
    return (
      <aside className="card followup" aria-live="polite">
        <p>{msg[done]}</p>
        <div className="btn-row">
          <a className="btn btn-sm" href="/history.html">
            看我的紀錄
          </a>
          <button type="button" className="btn btn-sm" onClick={() => setRec(null)}>
            關閉
          </button>
        </div>
      </aside>
    );
  }

  return (
    <aside className="card followup stack" aria-label="回訪：之前的問題" style={{ '--stack-gap': '10px' } as React.CSSProperties}>
      <div className="followup-head">
        <span className="eyebrow">還記得嗎</span>
        <button type="button" className="followup-close" aria-label="今天先不要問" onClick={close}>
          ×
        </button>
      </div>
      <p>
        你{daysAgoLabel(rec.time, now)}問了：
        <strong className="followup-q">「{rec.question}」</strong>
        {gua && <span className="muted small">（得{gua}・{rec.yao}）</span>}
      </p>
      <p>{careLine(rec.questionType)}這一卦後來應驗了嗎？</p>
      <div className="btn-row">
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => act('thanks-hit')}>
          應驗了
        </button>
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => act('thanks-miss')}>
          沒有應驗
        </button>
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => act('snoozed')}>
          還沒有結果，過幾天再問我
        </button>
        <button type="button" className="btn btn-sm btn-quiet" disabled={busy} onClick={() => act('off')}>
          不用再問這題
        </button>
      </div>
      {error && <p className="field-error">{error}</p>}
    </aside>
  );
}
