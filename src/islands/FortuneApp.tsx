// 占卜主程式（fortune.html）。
// - 數字起卦：iching.ts（與舊站結果一致，固定一個變爻）；三數皆空時依當下時間起卦
// - 大衍起卦：dayan.ts（零到六個變爻）；在頁面上分蓍草，或輸入自己擲銅錢的結果。網址加 #dayan 直接打開
// - AI 解卦：有設定 SITE.workerUrl 且已登入 → 串流；否則退回「複製提示詞到 ChatGPT」（舊站做法）
// - 責任設計（G）：健康／財運引導、三不占提醒、同日重複提問提醒（再三瀆）
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { useAuth } from '../lib/useAuth';
import { castByNumbers, guaciBody, validateNumbers, type Reading, type Hexagram } from '../lib/iching';
import { getTimeBasedNumbers, lunarString } from '../lib/time';
import { buildDayanPrompt, buildPrompt, chatGptUrl, dayanPayload, workerPayload } from '../lib/prompt';
import { PLACES, castLine, dayanReading, movingLabel, type CastLine, type DayanReading, type LineNumber } from '../lib/dayan';
import { cleanAiText, streamInterpretation } from '../lib/ai';
import { saveInterpretation, saveRecord } from '../lib/records';
import { getDailyLimit, getTodayCount, incrementUsage } from '../lib/usage';
import { askedToday, rememberAsked } from '../lib/asked';
import { QUESTION_TYPES, SENSITIVE_TYPES, SITE } from '../config';
import Glyph from '../components/react/Glyph';
import DayanCast, { castMissing, coinNumbers, type DayanMode } from '../components/react/DayanCast';
import DayanResult from '../components/react/DayanResult';

type AiState =
  | { status: 'idle' }
  | { status: 'streaming' | 'done' | 'interrupted'; text: string }
  | { status: 'error'; message: string };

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
  const [selfRead, setSelfRead] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [dupWarning, setDupWarning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState<Reading | null>(null);
  const [dayan, setDayan] = useState<DayanReading | null>(null);
  const [prompt, setPrompt] = useState('');
  const [ai, setAi] = useState<AiState>({ status: 'idle' });
  const [usage, setUsage] = useState<{ count: number; limit: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const [lunar] = useState(() => lunarString());
  const resultRef = useRef<HTMLHeadingElement>(null);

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

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    start(false);
  }

  /** all：蓍草剩下的爻一次完成 */
  function start(all: boolean) {
    setError('');
    setInfo('');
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
        setReading(null);
        setDayan(null);
        return;
      }
      numbers = next.map((c) => c.number);
    }

    if (numbers) {
      const r = dayanReading(numbers);
      setReading(null);
      setDayan(r);
      show({ base: r.base, changed: r.changed, yao: { pos: movingLabel(r) } }, buildDayanPrompt(r, q), dayanPayload(r, questionType, q), q);
    } else {
      const r = castByNumbers(...(n as [number, number, number]));
      setDayan(null);
      setReading(r);
      show(r, buildPrompt(r, q), workerPayload(r, questionType, q), q);
    }
  }

  /** 顯示結果、存紀錄、呼叫 AI */
  async function show(record: Parameters<typeof saveRecord>[1], promptText: string, payload: unknown, q: string) {
    setPrompt(promptText);
    setAi({ status: 'idle' });
    setCopied(false);
    setBusy(true);
    requestAnimationFrame(() => resultRef.current?.focus());

    try {
      let recordId: string | null = null;
      if (user) {
        try {
          recordId = await saveRecord(user, record, questionType, q);
        } catch {
          /* 儲存失敗不影響看結果 */
        }
      }

      if (user && SITE.workerUrl && !selfRead) {
        setAi({ status: 'streaming', text: '' });
        const token = await user.getIdToken();
        const res = await streamInterpretation(SITE.workerUrl, token, payload, (text) =>
          setAi({ status: 'streaming', text }),
        );
        if (res.ok) {
          setAi({ status: 'done', text: res.text });
          if (recordId) saveInterpretation(recordId, res.text).catch(() => {});
        } else if (res.text) {
          setAi({ status: 'interrupted', text: res.text });
        } else {
          const message =
            res.reason === 'limit'
              ? '今日的 AI 解卦次數已用完，明天再來吧。你仍可以用下方的提示詞到 ChatGPT 解卦。'
              : res.reason === 'unauthorized'
                ? '登入已過期，請重新登入後再試。'
                : 'AI 解卦暫時無法使用，請稍後再試，或用下方的提示詞到 ChatGPT 解卦。';
          setAi({ status: 'error', message });
        }
      } else if (user && !SITE.workerUrl) {
        // 未部署 Worker：由前端計次（僅供顯示剩餘次數）
        await incrementUsage(user.uid).catch(() => {});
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
  const result = dayan ?? reading;
  const showFallback = result && !selfRead && ai.status !== 'streaming' && ai.status !== 'done';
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

      <form className="card card-lg stack" onSubmit={onSubmit} noValidate>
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

        <label className="check">
          <input type="checkbox" checked={selfRead} onChange={(e) => setSelfRead(e.target.checked)} />
          自行解讀（只顯示卦象，不使用 AI）
        </label>

        <div aria-live="polite" className="stack" style={{ '--stack-gap': '8px' } as React.CSSProperties}>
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

      {result && (
        <section aria-labelledby="result-title" className="stack" style={{ '--stack-gap': '20px' } as React.CSSProperties}>
          <h2 id="result-title" className="section-title" tabIndex={-1} ref={resultRef}>
            占卜結果
          </h2>

          {dayan && <DayanResult reading={dayan} />}
          {reading && (
            <div className="card card-lg result-main">
              <div className="stack" style={{ '--stack-gap': '8px', alignItems: 'center' } as React.CSSProperties}>
                <Glyph num={reading.base.num} changeIndex={reading.changeIndex} size="lg" />
                <span className="muted legend">白色為變爻</span>
              </div>
              <div className="stack" style={{ '--stack-gap': '10px', flex: '1 1 300px', minWidth: 0 } as React.CSSProperties}>
                <p className="eyebrow">本卦 · 第 {reading.base.num} 卦</p>
                <h3 className="result-name">
                  <a href={`/gua/${pad(reading.base.num)}.html`}>{reading.base.name}</a>
                </h3>
                <p className="result-guaci">{guaciBody(reading.base)}</p>
                <p className="result-yao">
                  <span className="yao-pos">{reading.yao.pos}</span>
                  {reading.yao.text}
                </p>
                <p className="muted small">象曰：{reading.yao.xiang}</p>
              </div>
            </div>
          )}

          <div className="grid-cards">
            {(
              [
                ...(reading ? ([['之卦', '變爻陰陽互換，事情的發展方向', reading.changed]] as const) : []),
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

          {showAi && (
            <div className="card card-lg stack" style={{ '--stack-gap': '12px' } as React.CSSProperties}>
              <h3 className="card-title">AI 解卦</h3>
              <div className="ai-text" aria-live="polite" aria-busy={ai.status === 'streaming'}>
                {cleanAiText(ai.text) || '解卦中…'}
              </div>
              {ai.status === 'interrupted' && (
                <p className="notice" role="status">
                  連線中斷，以上是已經收到的部分。你可以用下方的提示詞到 ChatGPT 取得完整解讀。
                </p>
              )}
              <p className="muted small">解讀由 AI 依卦辭與爻辭產生，可能有誤，僅供反思參考。</p>
            </div>
          )}
          {ai.status === 'error' && <p className="notice">{ai.message}</p>}

          {showFallback && (
            <div className="card card-lg stack" style={{ '--stack-gap': '14px' } as React.CSSProperties}>
              <h3 className="card-title">取得白話解讀</h3>
              <p className="muted">
                {SITE.workerUrl && !user ? (
                  <>
                    <a href={loginHref}>登入</a>後可直接在站內由 AI 解卦；也可以複製下方提示詞，貼到 ChatGPT 解讀。
                  </>
                ) : (
                  '複製下方提示詞，貼到 ChatGPT 等 AI 工具，即可取得依卦辭與爻辭的白話解讀。'
                )}
              </p>
              <div className="btn-row">
                <button type="button" className="btn btn-primary btn-sm" onClick={copyPrompt}>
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
            </div>
          )}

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
