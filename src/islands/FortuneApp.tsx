// 占卜主程式（fortune.html）。
// - 數字起卦：iching.ts（與舊站結果一致，固定一個變爻）；三數皆空時依當下時間起卦
// - 大衍起卦：dayan.ts（零到六個變爻）；在頁面上分蓍草，或輸入自己擲銅錢的結果。網址加 #dayan 直接打開
// - 回答：先給事先寫好的依主題回覆（answer.ts，不用登入）；想問得更細，再按鈕請 AI 接著問題說
// - AI 解卦：有設定 SITE.workerUrl 且已登入 → 串流；否則退回「複製提示詞到 ChatGPT」（舊站做法）
// - 責任設計（G）：健康／財運引導、三不占提醒、同日重複提問提醒（再三瀆）
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { useAuth } from '../lib/useAuth';
import { castByNumbers, guaciBody, validateNumbers, type Hexagram } from '../lib/iching';
import { getTimeBasedNumbers, lunarString } from '../lib/time';
import { chatGptUrl } from '../lib/prompt';
import { PLACES, castLine, dayanReading, movingLabel, readingFromLabel, type CastLine, type DayanReading, type LineNumber } from '../lib/dayan';
import { askPayload, askPrompt, loadNotes, unverifiedQuotes, urgentHelp, type Notes } from '../lib/answer';
import { cleanAiText, streamInterpretation } from '../lib/ai';
import { saveInterpretation, saveRecord } from '../lib/records';
import { getDailyLimit, getTodayCount, incrementUsage } from '../lib/usage';
import { askedToday, rememberAsked } from '../lib/asked';
import { QUESTION_TYPES, SENSITIVE_TYPES, SITE } from '../config';
import Glyph from '../components/react/Glyph';
import DayanCast, { castMissing, coinNumbers, type DayanMode } from '../components/react/DayanCast';
import DayanResult from '../components/react/DayanResult';
import Answer from '../components/react/Answer';

type AiState =
  | { status: 'idle' }
  | { status: 'streaming' | 'done' | 'interrupted'; text: string }
  | { status: 'error'; message: string };

/** 起卦當下的卦、問題與類型；之後改表單不影響已經出來的結果 */
interface Asked {
  /** 每次起卦不同，讓結果畫面從頭播放 */
  id: number;
  r: DayanReading;
  byNumbers: boolean;
  type: string;
  question: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
const NO_COINS = ['', '', '', '', '', ''];

export default function FortuneApp() {
  const { user, loading } = useAuth();
  const [questionType, setQuestionType] = useState('');
  const [question, setQuestion] = useState('');
  const [nums, setNums] = useState<[string, string, string]>(['', '', '']);
  const [method, setMethod] = useState<'number' | 'dayan'>(() => (location.hash === '#dayan' ? 'dayan' : 'number'));
  const [dayanMode, setDayanMode] = useState<DayanMode>('stalks');
  const [cast, setCast] = useState<CastLine[]>([]);
  const [coins, setCoins] = useState<string[]>(NO_COINS);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [dupWarning, setDupWarning] = useState(false);
  const [help, setHelp] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [notes, setNotes] = useState<Notes | null>(null);
  const [notesFailed, setNotesFailed] = useState(false);
  const [ai, setAi] = useState<AiState>({ status: 'idle' });
  const [usage, setUsage] = useState<{ count: number; limit: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const [lunar] = useState(() => lunarString());
  const formRef = useRef<HTMLFormElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);
  /** 這次占卜的紀錄；AI 解卦要等它存好才寫得進去 */
  const recordRef = useRef<Promise<string | null>>(Promise.resolve(null));
  /** 連續起卦時，只採用最後一次載入的解讀 */
  const latest = useRef<symbol | null>(null);

  const refreshUsage = async () => {
    if (!user) return setUsage(null);
    try {
      const [count, limit] = await Promise.all([getTodayCount(user.uid), getDailyLimit()]);
      setUsage({ count, limit });
    } catch {
      setUsage(null);
    }
  };
  useEffect(() => {
    refreshUsage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const setNum = (i: number, v: string) => setNums((prev) => prev.map((p, j) => (j === i ? v : p)) as typeof prev);

  const stalks = method === 'dayan' && dayanMode === 'stalks';
  /** 蓍草分到一半：問題與起卦方式先鎖住 */
  const casting = stalks && cast.length > 0 && cast.length < 6;

  // 頁面最上面的兩個按鈕：選好起卦方式，直接帶到表單
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const hash = (e.target as Element | null)?.closest('a[href="#number"], a[href="#dayan"]')?.getAttribute('href');
      if (!hash) return;
      e.preventDefault();
      if (!casting) setMethod(hash === '#dayan' ? 'dayan' : 'number');
      formRef.current?.focus({ preventScroll: true });
      formRef.current?.scrollIntoView({ block: 'start' });
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [casting]);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    start(false);
  }

  /** all：蓍草剩下的爻一次完成 */
  function start(all: boolean) {
    setError('');
    setInfo('');
    const urgent = urgentHelp(question, questionType);
    setHelp(urgent);
    if (urgent) {
      setAsked(null);
      return;
    }
    if (!questionType) return setError('請選擇問題類型');

    let n = nums.map((s) => (s.trim() === '' ? null : Number(s)));
    let numbers: LineNumber[] | null = null;
    if (method === 'number') {
      if (n.every((x) => x === null)) {
        const t = getTimeBasedNumbers();
        n = t;
        setNums(t.map(String) as [string, string, string]);
        setInfo('未輸入數字，已依當下時間起卦。');
      }
      const invalid = validateNumbers(n);
      if (invalid) return setError(invalid);
    } else if (dayanMode === 'coins') {
      numbers = coinNumbers(coins);
      if (!numbers) return setError('請把六次銅錢的結果都選好');
    }

    const q = question.trim();
    if (!casting) {
      if (q && !dupWarning && askedToday(q)) {
        setDupWarning(true);
        return;
      }
      setDupWarning(false);
      if (q) rememberAsked(q);
    }

    if (stalks) {
      const done = casting ? cast : []; // 已經滿六爻時，重新起一卦
      const next = all ? castMissing(done) : [...done, castLine()];
      setCast(next);
      if (next.length < 6) {
        setAsked(null);
        return;
      }
      numbers = next.map((c) => c.number);
    }

    if (numbers) {
      show({ id: Date.now(), r: dayanReading(numbers), byNumbers: false, type: questionType, question: q });
    } else {
      const { base, yao } = castByNumbers(...(n as [number, number, number]));
      show({ id: Date.now(), r: readingFromLabel(base.num, yao.pos)!, byNumbers: true, type: questionType, question: q });
    }
  }

  /** 顯示結果、存紀錄 */
  function show(next: Asked) {
    const { r } = next;
    setAsked(next);
    setAi({ status: 'idle' });
    setCopied(false);
    setNotes(null);
    setNotesFailed(false);
    requestAnimationFrame(() => {
      const title = resultRef.current;
      if (next.byNumbers) return title?.focus();
      // 大衍的主畫面很高：把標題帶到最上面，整個風景才看得到
      title?.focus({ preventScroll: true });
      title?.scrollIntoView({ block: 'start' });
    });

    const token = Symbol();
    latest.current = token;
    loadNotes([r.base.num, r.changed.num])
      .then((loaded) => latest.current === token && setNotes(loaded))
      .catch(() => latest.current === token && setNotesFailed(true));
    // 儲存失敗不影響看結果
    recordRef.current = user
      ? saveRecord(user, { base: r.base, changed: r.changed, yao: { pos: movingLabel(r) } }, next.type, next.question).catch(() => null)
      : Promise.resolve(null);
    // 未部署 Worker：由前端計次（僅供顯示剩餘次數）
    if (user && !SITE.workerUrl) incrementUsage(user.uid).then(refreshUsage, () => {});
  }

  /** 使用者按了才呼叫 AI（每天有次數上限） */
  async function askAi() {
    if (!asked || !user || busy) return;
    const { r, type, question: q } = asked;
    const record = recordRef.current;
    setBusy(true);
    setAi({ status: 'streaming', text: '' });
    try {
      const token = await user.getIdToken();
      const res = await streamInterpretation(SITE.workerUrl, token, askPayload(r, type, q, notes), (text) => setAi({ status: 'streaming', text }));
      if (res.ok) {
        setAi({ status: 'done', text: res.text });
        record.then((id) => (id ? saveInterpretation(id, res.text) : undefined)).catch(() => {});
      } else if (res.text) {
        setAi({ status: 'interrupted', text: res.text });
      } else {
        const message =
          res.reason === 'limit'
            ? '今日的 AI 解卦次數已用完，明天再來吧。上面的回覆不受影響，也可以用下方的提示詞到 ChatGPT 解卦。'
            : res.reason === 'unauthorized'
              ? '登入已過期，請重新登入後再試。'
              : 'AI 解卦暫時無法使用，請稍後再試，或用下方的提示詞到 ChatGPT 解卦。';
        setAi({ status: 'error', message });
      }
      refreshUsage();
    } catch {
      // 例如離線時換不到登入憑證：不能讓畫面停在「解卦中」
      setAi({ status: 'error', message: 'AI 解卦暫時無法使用，請稍後再試，或用下方的提示詞到 ChatGPT 解卦。' });
    } finally {
      setBusy(false);
    }
  }

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
    } catch {
      window.prompt('請複製以下提示詞：', prompt);
    }
  }

  async function share(h: Hexagram) {
    const url = `${SITE.url}/gua/${pad(h.num)}.html`;
    const data = { title: `易經・${h.name}`, text: `我占得「${h.name}」，來看看這個卦：`, url };
    if (navigator.share) {
      try {
        await navigator.share(data);
      } catch {
        /* 使用者取消 */
      }
    } else {
      try {
        await navigator.clipboard.writeText(url);
        setInfo('已複製此卦連結。');
      } catch {
        window.prompt('複製此卦連結：', url);
      }
    }
  }

  const sensitive = SENSITIVE_TYPES.includes(questionType);
  const showAi = ai.status === 'streaming' || ai.status === 'done' || ai.status === 'interrupted';
  const result = asked?.r ?? null;
  const canAskAi = Boolean(user && SITE.workerUrl);
  const showMore = asked && ai.status !== 'streaming' && ai.status !== 'done';
  const prompt = asked ? askPrompt(asked.r, asked.type, asked.question, notes) : '';
  const badQuotes = asked && ai.status === 'done' ? unverifiedQuotes(ai.text, asked.r, notes) : [];
  const single = asked?.byNumbers ? asked.r.base.yao[asked.r.moving[0]] : null;
  const loginHref = `/login.html?returnTo=${encodeURIComponent('/fortune.html')}`;

  return (
    <div className="stack" style={{ '--stack-gap': '28px' } as React.CSSProperties}>
      <div className="status-bar">
        <span className="muted">{lunar}</span>
        {loading ? null : user ? (
          <span className="status-user">
            <span className="muted">{user.email}</span>
            {usage && (
              <span className="tag">
                今日{SITE.workerUrl ? ' AI 解卦' : '占卜'} {usage.count} / {usage.limit} 次
              </span>
            )}
            <a href="/history.html">我的紀錄</a>
            <button type="button" className="link-btn" onClick={() => signOut(auth)}>
              登出
            </button>
          </span>
        ) : (
          <span className="status-user">
            <a href={loginHref}>登入</a>
            <span className="muted">後可儲存紀錄、回饋靈驗與否</span>
          </span>
        )}
      </div>

      <form className="card card-lg stack" onSubmit={onSubmit} noValidate tabIndex={-1} ref={formRef} style={{ scrollMarginTop: 14 }}>
        <p className="muted">不誠不占、不義不占、不疑不占。靜下心，想清楚一件真正想問的事。</p>

        <div className="field">
          <label htmlFor="f-type">問題類型</label>
          <select id="f-type" className="select" value={questionType} onChange={(e) => setQuestionType(e.target.value)} disabled={casting} required>
            <option value="">請選擇…</option>
            {QUESTION_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        {sensitive && (
          <p className="notice" role="note">
            {questionType === '健康'
              ? '健康與醫療的重大決定，請以醫師的專業意見為主；占卜解讀只能作為反思參考。'
              : '投資與財務的重大決定，請諮詢專業顧問並審慎評估風險；占卜解讀只能作為反思參考。'}
          </p>
        )}

        <div className="field">
          <label htmlFor="f-q">你的問題</label>
          <textarea
            id="f-q"
            className="textarea"
            rows={3}
            maxLength={300}
            placeholder="例如：這份新工作適合我嗎？"
            value={question}
            disabled={casting}
            onChange={(e) => {
              setQuestion(e.target.value);
              setDupWarning(false);
            }}
          />
        </div>

        <div className="field">
          <span className="field-label" id="f-method">
            起卦方式
          </span>
          <div className="segmented" role="group" aria-labelledby="f-method">
            {(
              [
                ['number', '數字起卦'],
                ['dayan', '大衍起卦'],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                aria-pressed={method === m}
                disabled={casting && method !== m}
                onClick={() => {
                  setMethod(m);
                  setError('');
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="muted small">
            {method === 'number' ? '最簡單，固定一個變爻，適合單純問一件事。' : '每一爻都可能變，變爻從沒有到六個都有可能。'}
          </p>
        </div>

        {method === 'dayan' && (
          <DayanCast
            mode={dayanMode}
            onMode={setDayanMode}
            cast={cast}
            casting={casting}
            coins={coins}
            onCoin={(i, v) => setCoins((prev) => prev.map((c, j) => (j === i ? v : c)))}
          />
        )}

        {method === 'number' && (
          <fieldset className="numbers">
            <legend className="field-label">三個數字（100–999，可留空依時間起卦）</legend>
            <div className="field-row">
              {(['第一個數字（下卦）', '第二個數字（上卦）', '第三個數字（變爻）'] as const).map((label, i) => (
                <div className="field" key={label}>
                  <label htmlFor={`f-n${i}`}>{label}</label>
                  <input
                    id={`f-n${i}`}
                    className="input"
                    type="number"
                    inputMode="numeric"
                    min={100}
                    max={999}
                    placeholder="100–999"
                    value={nums[i]}
                    onChange={(e) => setNum(i, e.target.value)}
                  />
                </div>
              ))}
            </div>
          </fieldset>
        )}

        <div aria-live="polite" className="stack" style={{ '--stack-gap': '8px' } as React.CSSProperties}>
          {help && (
            <p className="notice" role="alert">
              {help}
              <br />
              這個問題先不起卦。如果你不是這個意思，換個說法再問一次就好。
            </p>
          )}
          {error && <p className="field-error">{error}</p>}
          {info && <p className="muted">{info}</p>}
          {dupWarning && (
            <p className="notice">
              今天已經問過這個問題了。易經講「初筮告，再三瀆」，同一件事反覆占問容易失去意義。若仍想再占一次，請再按一次起卦。
            </p>
          )}
        </div>

        <div className="btn-row">
          {method === 'number' && (
            <button type="button" className="btn" onClick={() => setNums(getTimeBasedNumbers().map(String) as [string, string, string])}>
              隨機生成
            </button>
          )}
          {stalks && cast.length < 6 && (
            <button type="button" className="btn" onClick={() => start(true)} disabled={busy}>
              {casting ? '剩下的一次完成' : '六爻一次完成'}
            </button>
          )}
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? '起卦中…' : !stalks ? '啟動占卜' : cast.length < 6 ? `分蓍草，得${PLACES[cast.length]}` : '重新起一卦'}
          </button>
        </div>
      </form>

      {asked && result && (
        <section aria-labelledby="result-title" className="stack" style={{ '--stack-gap': '20px' } as React.CSSProperties}>
          <h2 id="result-title" className={single ? 'section-title' : 'section-title gs-title'} tabIndex={-1} ref={resultRef} style={{ scrollMarginTop: 14 }}>
            占卜結果
          </h2>

          {!single && <DayanResult key={asked.id} reading={result} />}
          {single && (
            <div className="card card-lg result-main">
              <div className="stack" style={{ '--stack-gap': '8px', alignItems: 'center' } as React.CSSProperties}>
                <Glyph num={result.base.num} changeIndex={result.moving} size="lg" />
                <span className="muted legend">白色為變爻</span>
              </div>
              <div className="stack" style={{ '--stack-gap': '10px', flex: '1 1 300px', minWidth: 0 } as React.CSSProperties}>
                <p className="eyebrow">本卦 · 第 {result.base.num} 卦</p>
                <h3 className="result-name">
                  <a href={`/gua/${pad(result.base.num)}.html`}>{result.base.name}</a>
                </h3>
                <p className="result-guaci">{guaciBody(result.base)}</p>
                <p className="result-yao">
                  <span className="yao-pos">{single.pos}</span>
                  {single.text}
                </p>
              </div>
            </div>
          )}

          <Answer reading={result} byNumbers={asked.byNumbers} type={asked.type} notes={notes} failed={notesFailed} />

          {showAi && (
            <div className="card card-lg stack" style={{ '--stack-gap': '12px' } as React.CSSProperties}>
              <h3 className="card-title">AI 接著你的問題說</h3>
              <div className="ai-text" aria-live="polite" aria-busy={ai.status === 'streaming'}>
                {cleanAiText(ai.text) || '解卦中…'}
              </div>
              {ai.status === 'interrupted' && (
                <p className="notice" role="status">
                  連線中斷，以上是已經收到的部分。你可以用下方的提示詞到 ChatGPT 取得完整解讀。
                </p>
              )}
              {badQuotes.length > 0 && (
                <p className="notice" role="status">
                  AI 引用的{badQuotes.map((q) => `「${q}」`).join('、')}不在這一卦的原文裡，請以上面的經文為準。
                </p>
              )}
              <p className="muted small">這一段由 AI 產生，可能有誤。和上面的經文、解讀不一樣時，以上面為準。</p>
            </div>
          )}
          {ai.status === 'error' && <p className="notice">{ai.message}</p>}

          {showMore && (
            <div className="card card-lg stack" style={{ '--stack-gap': '14px' } as React.CSSProperties}>
              <h3 className="card-title">想問得更細？</h3>
              {!asked.question ? (
                <p className="muted">這次沒有寫下問題，看上面的回覆就可以。想讓 AI 接著你的事說，下次起卦前先把問題寫下來。</p>
              ) : (
                <>
                  <p className="muted">
                    {canAskAi ? (
                      '上面的回覆是照經文寫好的。AI 可以把它接到你寫的問題上，不會另外解經。'
                    ) : SITE.workerUrl ? (
                      <>
                        <a href={loginHref}>登入</a>後可以請 AI 把上面的意思接到你寫的問題上；也可以複製提示詞，貼到 ChatGPT。
                      </>
                    ) : (
                      '複製提示詞，貼到 ChatGPT 等 AI 工具，就能把上面的意思接到你寫的問題上。'
                    )}
                  </p>
                  <div className="btn-row">
                    {canAskAi && (
                      <button type="button" className="btn btn-primary btn-sm" onClick={askAi} disabled={busy || (!notes && !notesFailed)}>
                        請 AI 接著說{usage ? `（今日 ${usage.count} / ${usage.limit} 次）` : ''}
                      </button>
                    )}
                    <button type="button" className={canAskAi ? 'btn btn-sm' : 'btn btn-primary btn-sm'} onClick={copyPrompt}>
                      {copied ? '已複製' : '複製提示詞'}
                    </button>
                    <a className="btn btn-sm" href={chatGptUrl(prompt)} target="_blank" rel="noopener">
                      在 ChatGPT 開啟
                    </a>
                  </div>
                  <details>
                    <summary>查看提示詞</summary>
                    <pre className="prompt">{prompt}</pre>
                  </details>
                </>
              )}
            </div>
          )}

          <div className="grid-cards">
            {(
              [
                ...(single ? ([['之卦', '變爻陰陽互換，事情的發展方向', result.changed]] as const) : []),
                ['互卦', '取二至五爻，過程中的內在狀態', result.hu],
                ['覆卦', '上下顛倒，換個立場看同一件事', result.fu],
              ] as const
            ).map(([label, desc, h]) => (
              <a key={label} href={`/gua/${pad(h.num)}.html`} className="card related-gua">
                <Glyph num={h.num} size="sm" />
                <span className="stack" style={{ '--stack-gap': '2px' } as React.CSSProperties}>
                  <span className="eyebrow">{label}</span>
                  <span className="card-title">{h.name}</span>
                  <span className="card-desc">{desc}</span>
                </span>
              </a>
            ))}
          </div>

          <div className="btn-row">
            <a className="btn btn-sm" href={`/gua/${pad(result.base.num)}.html`}>
              閱讀{result.base.name}全文
            </a>
            <button type="button" className="btn btn-sm" onClick={() => share(result.base)}>
              分享此卦
            </button>
          </div>

          {!user && (
            <p className="muted small">
              想保存這次結果、日後回饋是否靈驗？<a href={loginHref}>登入</a>後占卜會自動記錄。
            </p>
          )}
        </section>
      )}
    </div>
  );
}
