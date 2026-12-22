// 互動占卜（/interactive.html）：提問 → 聚焦（AI 幫忙把問題問具體）→ 卦象 → 解卦，一步一頁、左右翻。
// 起卦用 lib/iching.ts；登入、次數、紀錄、AI 由 backend.ts 提供。
import { QUESTION_TYPES, SITE } from '../config';
import { askedToday, rememberAsked } from '../lib/asked';
import type { StreamResult } from '../lib/ai';
import { castByNumbers, guaciBody, TRIGRAM_BINARY, TRIGRAM_NAMES, type Hexagram, type Reading } from '../lib/iching';
import { createBackend, type Backend, type Classification } from './backend';
import { baguaBg, guaSvg, h, miniTri, taiji } from './dom';
import { pageGesture, pageKey, paginate, paragraphs, randomNumbers, splitSections, tidyQuestion, type Section } from './reading';

type Step = 'ask' | 'focus' | 'result' | 'reading';
type Dir = 'fwd' | 'back' | 'none';
type FailReason = Extract<StreamResult, { ok: false }>['reason'];
type Ai = { status: 'idle' | 'streaming' | 'done' | 'error'; text: string; reason?: FailReason };
type Child = Parameters<typeof h>[2];

const STEP_ORDER: Step[] = ['ask', 'focus', 'result', 'reading'];
const EXAMPLES = ['他最近對我很冷淡，這段感情會怎麼走？', '我該換工作嗎？', '今年的財運如何？'];
const SENSITIVE_NOTE: Record<string, string> = {
  健康: '健康與醫療的重大決定，請以醫師的專業意見為主；占卜解讀只能作為反思參考。',
  財運: '投資與財務的重大決定，請諮詢專業顧問並審慎評估風險；占卜解讀只能作為反思參考。',
};
const LOGIN_URL = `/login.html?returnTo=${encodeURIComponent('/interactive.html')}`;
/** 去登入頁再回來時，保留寫到一半的問題 */
const DRAFT_KEY = 'fb-interactive-draft';
/** 與 TRIGRAM_NAMES 同順序（餘數 0 = 坤） */
const TRIGRAM_FULL = ['坤', '乾', '兌', '離', '震', '巽', '坎', '艮'];

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const root = document.getElementById('ix')!;
const deck = document.getElementById('deck')!;
const stepsEl = document.getElementById('steps')!;
const acct = document.getElementById('acct')!;

const fresh = () => ({
  step: 'ask' as Step,
  original: '',
  question: '',
  category: '',
  classify: null as Classification | null,
  reading: null as Reading | null,
  /** 這次占卜的紀錄 id（存檔中或失敗時解析為 null） */
  record: Promise.resolve(null) as Promise<string | null>,
  ctrl: null as AbortController | null,
  ai: { status: 'idle', text: '' } as Ai,
  aiCtrl: null as AbortController | null,
  onAi: null as ((ai: Ai) => void) | null,
});
let state = fresh();
let backend: Backend;
/** 解卦頁的鍵盤翻頁 */
let readerNav: ((d: number) => void) | null = null;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const guaUrl = (num: number) => `/gua/${String(num).padStart(2, '0')}.html`;
function newCtrl() {
  state.ctrl?.abort();
  state.ctrl = new AbortController();
  return state.ctrl;
}

// ---------- 帳號（登入用網站的登入頁） ----------
function renderAcct() {
  if (!backend.signedIn()) {
    acct.replaceChildren(h('button', { class: 'link-btn', type: 'button', onclick: goLogin }, '登入'));
    return;
  }
  const left = backend.remaining();
  acct.replaceChildren(
    ...(left === null ? [] : [h('span', { class: 'beta' }, `今日 AI 解卦剩 ${left} 次`)]),
    h('button', { class: 'link-btn', type: 'button', onclick: logout }, '登出'),
  );
}
function goLogin() {
  const q = deck.querySelector<HTMLTextAreaElement>('.page:last-child textarea')?.value || state.original;
  try {
    sessionStorage.setItem(DRAFT_KEY, q);
  } catch {
    /* 存不了就不保留 */
  }
  location.assign(LOGIN_URL);
}
function takeDraft(): string {
  try {
    const q = sessionStorage.getItem(DRAFT_KEY) ?? '';
    sessionStorage.removeItem(DRAFT_KEY);
    return q;
  } catch {
    return '';
  }
}
async function logout() {
  await backend.signOut().catch(() => {});
  restart();
}

// ---------- 翻頁 ----------
/** 每一步是一整頁（不用上下捲動）；往前左翻、往回右翻 */
function show(step: Step, card: HTMLElement, dir: Dir = 'fwd') {
  state.step = step;
  if (step !== 'reading') { state.onAi = null; readerNav = null; }
  const page = h('section', { class: 'page' }, card);
  for (const old of [...deck.children] as HTMLElement[]) {
    old.classList.add(dir === 'back' ? 'out-back' : 'out-fwd');
    old.inert = true;
    old.setAttribute('aria-hidden', 'true');
    setTimeout(() => old.remove(), reduceMotion || dir === 'none' ? 0 : 440);
  }
  if (dir !== 'none') page.classList.add(dir === 'back' ? 'in-back' : 'in-fwd');
  deck.append(page);
  const cur = STEP_ORDER.indexOf(step);
  [...stepsEl.children].forEach((li, i) => {
    li.className = i < cur ? 'done' : i === cur ? 'current' : '';
    if (i === cur) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
  });
  if (dir !== 'none') {
    const heading = card.querySelector('h2');
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
  }
}
/** 一張卡片＝頂列（返回、步驟名）＋內容（填滿剩餘高度）＋底部按鈕 */
function pageCard({ tag = 'article', back, eyebrow, body, foot, props }: {
  tag?: 'article' | 'form';
  back?: { label: string; go: () => void };
  eyebrow: string;
  body: Child;
  foot?: Child;
  props?: Parameters<typeof h>[1];
}): HTMLElement {
  return h(tag, { class: 'card', ...(props || {}) },
    h('div', { class: 'card-top' }, back ? h('button', { class: 'back', type: 'button', onclick: back.go }, back.label) : h('span'), h('span', { class: 'eyebrow' }, eyebrow)),
    h('div', { class: 'card-body' }, body),
    foot && h('div', { class: 'card-foot' }, foot));
}
const quoteEl = (q: string) => h('blockquote', { class: 'q-quote' }, h('span', { class: 'q-label' }, '你的問題'), q);
const loading = (text: string) => h('div', { class: 'loading', role: 'status' }, taiji(44), h('p', {}, text));
function toast(msg: string) {
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  root.append(t);
  setTimeout(() => t.classList.add('out'), 1800);
  setTimeout(() => t.remove(), 2300);
}
function restart() {
  state.aiCtrl?.abort();
  state.ctrl?.abort();
  state = fresh();
  show('ask', viewAsk(), 'back');
}

// ---------- 第一步：提問 ----------
function viewAsk() {
  const ta = h('textarea', { class: 'textarea', rows: 3, maxlength: 300, placeholder: '例如：我該接受這份新工作的邀約嗎？', 'aria-label': '你的問題' });
  ta.value = state.original;
  const count = h('p', { class: 'count', 'aria-hidden': 'true' });
  const err = h('p', { class: 'error', role: 'alert' });
  const dup = h('p', { class: 'notice', hidden: true }, '今天已經問過這個問題了。易經講「初筮告，再三瀆」，同一件事反覆占問容易失去意義。若仍想再問，請再按一次「下一步」。');
  let dupShown = false;
  const update = () => {
    count.textContent = `${ta.value.length} / 300`;
    err.textContent = '';
    if (dupShown) { dup.hidden = true; dupShown = false; }
  };
  ta.addEventListener('input', update);
  update();
  const chips = EXAMPLES.map((ex) => h('button', { class: 'chip', type: 'button', onclick: () => { ta.value = ex; update(); ta.focus(); } }, ex));
  return pageCard({
    tag: 'form',
    props: {
      novalidate: true,
      onsubmit: async (e: SubmitEvent) => {
        e.preventDefault();
        const q = tidyQuestion(ta.value);
        if (q.length < 2) { err.textContent = '請先寫下你想問的事（至少兩個字）。'; ta.focus(); return; }
        if (!dupShown && askedToday(q)) { dup.hidden = false; dupShown = true; return; }
        state.original = q;
        state.question = q;
        state.classify = null;
        await backend.ready;
        if (!backend.signedIn()) return goLogin();
        goFocus();
      },
    },
    eyebrow: '提問',
    body: [
      h('h2', { class: 'title' }, '靜下心，寫下你真正想問的事'),
      h('p', { class: 'sub' }, '不誠不占、不義不占、不疑不占。一次只問一件事，問得越具體，卦象越清楚。'),
      ta, count,
      h('div', { class: 'chips-wrap' }, h('p', { class: 'chips-label' }, '不知道怎麼問？試試看：'), h('div', { class: 'chips' }, chips)),
      dup, err,
    ],
    foot: h('div', { class: 'actions' }, h('button', { class: 'btn btn-primary', type: 'submit' }, '下一步 →')),
  });
}

// ---------- 第二步：聚焦（AI 分類＋建議） ----------
async function goFocus(dir: Dir = 'fwd') {
  const title = h('h2', { class: 'title' }, '正在理解你的問題…');
  const body = [title];
  const content = h('div', { class: 'card-body-inner' });
  const foot = h('div', { class: 'actions' });
  const card = pageCard({ back: { label: '← 修改問題', go: () => show('ask', viewAsk(), 'back') }, eyebrow: '聚焦', body: [body, content], foot });
  if (state.classify) {
    fillFocus(state.classify, title, content, foot);
    show('focus', card, dir);
    return;
  }
  content.append(loading('AI 正在看你的問題方向'));
  show('focus', card, dir);
  const ctrl = newCtrl();
  let c: Classification;
  try {
    [c] = await Promise.all([backend.classify(state.original, ctrl.signal), sleep(reduceMotion ? 0 : 700)]);
  } catch (e) {
    if (ctrl.signal.aborted || state.step !== 'focus') return;
    if ((e as { status?: number }).status === 401) return goLogin();
    title.textContent = '暫時無法分析你的問題';
    content.replaceChildren(h('p', { class: 'muted' }, '可能是網路不穩。你可以再試一次，或直接用原本的問題起卦。'), quoteEl(state.original));
    foot.replaceChildren(
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => cast(state.original) }, '直接起卦'),
      h('button', { class: 'btn', type: 'button', onclick: () => goFocus() }, '再試一次'));
    return;
  }
  if (ctrl.signal.aborted || state.step !== 'focus') return;
  state.classify = c;
  state.category = c.category;
  fillFocus(c, title, content, foot);
}

function bubble({ warn, badge, src, text, extra }: { warn?: boolean; badge: string; src: string; text: string; extra?: string }) {
  return h('div', { class: 'bubble' + (warn ? ' warn' : '') },
    h('div', { class: 'bubble-head' }, h('span', { class: 'badge' }, badge), h('span', { class: 'src' }, src)),
    h('p', { class: 'advice' }, text),
    extra && h('p', { class: 'muted small' }, extra));
}

function fillFocus(c: Classification, title: HTMLElement, content: HTMLElement, foot: HTMLElement) {
  const src = c.source === 'ai' ? 'AI 分析' : '快速分類';
  content.style.display = 'contents';
  if (c.refuse) {
    title.textContent = '這個問題可能不適合占卜';
    content.replaceChildren(
      bubble({ warn: true, badge: c.category, src, text: c.refuseReason, extra: '易經講「不誠不占、不義不占、不疑不占」。換個角度，想想自己能做些什麼，再來問。' }),
      quoteEl(state.original));
    foot.replaceChildren(
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => show('ask', viewAsk(), 'back') }, '換個問題'),
      h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => cast(state.original) }, '我是認真想問的，繼續'));
    return;
  }
  title.textContent = c.summary;
  content.replaceChildren(
    bubble({ badge: c.category, src, text: c.advice }),
    ...(SENSITIVE_NOTE[c.category] ? [h('p', { class: 'notice' }, SENSITIVE_NOTE[c.category])] : []),
    quoteEl(state.original),
  );
  if (c.specific) {
    const ta = h('textarea', { class: 'textarea', rows: 2, maxlength: 300, hidden: true, 'aria-label': '修改你的問題' });
    ta.value = state.original;
    content.append(ta);
    const edit = h('button', { class: 'btn btn-ghost', type: 'button' }, '我想修改問題');
    const go = h('button', { class: 'btn btn-primary', type: 'button', onclick: () => {
      const q = ta.hidden ? state.original : tidyQuestion(ta.value);
      if (q.length < 2) return ta.focus();
      cast(q);
    } }, '開始起卦');
    edit.addEventListener('click', () => { ta.hidden = false; edit.remove(); go.textContent = '用這個問題起卦'; ta.focus(); });
    foot.replaceChildren(go, edit);
    return;
  }
  content.append(h('p', { class: 'ask-line' }, '要不要換成更具體的問法？'));
  foot.replaceChildren(
    h('button', { class: 'btn btn-primary', type: 'button', onclick: () => goOptions(c.options) }, '好，給我幾個問法'),
    h('button', { class: 'btn', type: 'button', onclick: () => cast(state.original) }, '不用，照原本的問'));
}

/** 聚焦的第二頁：選一個改寫好的問法（翻到下一頁，不往下長） */
function goOptions(options: string[], dir: Dir = 'fwd') {
  let chosen: string | null = null;
  const list = h('div', { class: 'options' });
  const ta = h('textarea', { class: 'textarea', rows: 2, maxlength: 300, hidden: true, 'aria-label': '自己改寫問題' });
  const err = h('p', { class: 'error', role: 'alert' });
  const go = h('button', { class: 'btn btn-primary', type: 'button', disabled: true }, '就問這個，開始起卦');
  const buttons: HTMLButtonElement[] = [];
  const optionBtn = (text: string, i: number, value: string | null, custom: boolean) => {
    const b = h('button', { class: 'option' + (custom ? ' option-custom' : ''), type: 'button', 'aria-pressed': 'false' },
      h('span', { class: 'option-mark', 'aria-hidden': 'true' }), h('span', { class: 'option-text' }, text));
    b.style.setProperty('--i', String(i));
    b.addEventListener('click', () => {
      for (const x of buttons) x.setAttribute('aria-pressed', String(x === b));
      chosen = value;
      err.textContent = '';
      ta.hidden = !custom;
      if (custom) { if (!ta.value) ta.value = state.original; ta.focus(); }
      go.disabled = false;
    });
    buttons.push(b);
    return b;
  };
  options.forEach((opt, i) => list.append(optionBtn(opt, i, opt, false)));
  list.append(optionBtn('✎ 我想自己改寫', options.length, null, true), ta);
  go.addEventListener('click', () => {
    const q = tidyQuestion(chosen == null ? ta.value : chosen);
    if (q.length < 2) { err.textContent = '請寫下你想問的問題。'; ta.focus(); return; }
    cast(q);
  });
  show('focus', pageCard({
    back: { label: '← 上一頁', go: () => goFocus('back') },
    eyebrow: '聚焦',
    body: [h('h2', { class: 'title' }, '選一個最貼近你心意的問法'), list, err],
    foot: h('div', { class: 'actions' }, go),
  }), dir);
}

// ---------- 起卦（沒有動畫：直接取三個數字算出卦象） ----------
function cast(q: string) {
  state.question = q;
  if (!(QUESTION_TYPES as readonly string[]).includes(state.category)) state.category = '其他';
  state.aiCtrl?.abort();
  state.ai = { status: 'idle', text: '' };
  state.reading = castByNumbers(...randomNumbers());
  rememberAsked(q);
  state.record = backend.save(state.reading, state.category, q);
  goResult();
}

// ---------- 第三步：卦象（左圖右文，只列動爻） ----------
function goResult(dir: Dir = 'fwd') {
  const r = state.reading!;
  const [lower, upper] = [r.numbers[0] % 8, r.numbers[1] % 8];
  const left = backend.remaining();
  const tri = (i: number) => [miniTri([...TRIGRAM_BINARY[i]].map(Number)), `${TRIGRAM_FULL[i]}（${TRIGRAM_NAMES[i]}）`];
  const rel = (label: string, g: Hexagram) => h('span', {}, label + ' ', h('a', { href: guaUrl(g.num), target: '_blank', rel: 'noopener' }, g.name));
  const block = (label: string, content: HTMLElement, cls: string, i: number) => {
    const el = h('div', { class: 'tb' + (cls ? ' ' + cls : '') }, h('p', { class: 'tb-label' }, label), content);
    el.style.setProperty('--i', String(i));
    return el;
  };
  const q = quoteEl(state.question);
  q.classList.add('q-compact');
  q.title = state.question;
  show('result', pageCard({
    eyebrow: '卦象',
    body: [
      q,
      h('div', { class: 'result-grid' },
        h('figure', { class: 'gua-figure' },
          guaSvg(r.lines, r.changeIndex, `${r.base.name}卦象，${r.yao.pos}為動爻`),
          h('figcaption', { class: 'gua-cap' }, '上', tri(upper), h('br'), '下', tri(lower))),
        h('div', { class: 'gua-head' },
          h('p', { class: 'eyebrow' }, `本卦・第 ${r.base.num} 卦`),
          h('h2', { class: 'gua-name' }, r.base.name),
          h('p', { class: 'gua-nums' }, `起卦數字 ${r.numbers.join('・')}`)),
        h('div', { class: 'gua-body' },
          block('卦辭', h('p', { class: 'tb-main' }, guaciBody(r.base)), '', 0),
          block(`動爻・${r.yao.pos}`, h('p', { class: 'tb-main' }, r.yao.text), 'yao', 1),
          block('小象', h('p', { class: 'tb-sub' }, `象曰：${r.yao.xiang}`), '', 2),
          h('p', { class: 'related' }, rel('之卦', r.changed), rel('互卦', r.hu), rel('覆卦', r.fu)))),
    ],
    foot: h('div', { class: 'actions' },
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => goReading() },
        state.ai.status !== 'idle' ? '查看 AI 解卦 →'
          : left === null ? '請 AI 解卦 →' : `請 AI 解卦（今日剩 ${left} 次）→`),
      h('button', { class: 'btn btn-ghost', type: 'button', onclick: restart }, '重新開始')),
  }), dir);
}


// ---------- 第四步：AI 解卦（串流；一段一頁，左右翻） ----------
async function startAi() {
  state.aiCtrl?.abort();
  const ctrl = new AbortController();
  state.aiCtrl = ctrl;
  const { record } = state;
  const update = (ai: Ai) => {
    if (state.aiCtrl !== ctrl) return;
    state.ai = ai;
    state.onAi?.(ai);
  };
  update({ status: 'streaming', text: '' });
  const res = await backend.interpret(state.reading!, state.category, state.question, (text) => update({ status: 'streaming', text }), ctrl.signal);
  if (ctrl.signal.aborted) return;
  if (res.ok && res.text.trim()) {
    update({ status: 'done', text: res.text });
    record.then((id) => (id ? backend.saveText(id, res.text) : undefined)).catch(() => {});
  } else {
    update({ status: 'error', text: state.ai.text, reason: res.ok ? 'server' : res.reason });
  }
  void backend.refresh(); // 更新右上角的剩餘次數
}
const AI_ERROR: Record<FailReason, string> = {
  limit: '今日的 AI 解卦次數已用完，明天再來吧。',
  unauthorized: '登入已過期，請重新登入後再試一次。',
  network: '連線中斷了，請檢查網路後再試一次。',
  server: 'AI 解卦暫時無法使用，請稍後再試。',
};

function goReading(dir: Dir = 'fwd') {
  const r = state.reading!;
  const track = h('div', { class: 'track' });
  const pager = h('div', { class: 'pager', 'aria-live': 'polite', 'aria-roledescription': '翻頁' }, track);
  const prevB = h('button', { class: 'pg-btn', type: 'button', 'aria-label': '上一頁' }, '‹');
  const nextB = h('button', { class: 'pg-btn', type: 'button', 'aria-label': '下一頁' }, '›');
  const dots = h('div', { class: 'pg-dots', 'aria-hidden': 'true' });
  const count = h('p', { class: 'pg-count' });
  const status = h('div', { class: 'pg-status' });
  const card = pageCard({
    back: { label: '← 回到卦象', go: () => goResult('back') },
    eyebrow: '解卦',
    body: [
      h('div', { class: 'reading-head' },
        guaSvg(r.lines, r.changeIndex, `${r.base.name}卦象`),
        h('div', { class: 'reading-meta' }, h('p', { class: 'eyebrow' }, `${r.base.name}・${r.yao.pos}`), h('p', { class: 'reading-q' }, state.question))),
      pager, status,
      h('div', { class: 'pg-nav' }, prevB, h('div', {}, dots, count), nextB),
    ],
    foot: [
      h('button', { class: 'btn btn-primary', type: 'button', onclick: restart }, '再問一件事'),
      h('button', { class: 'btn', type: 'button', onclick: () => share(r.base) }, '分享此卦'),
    ],
  });
  card.classList.add('reading-card');
  card.querySelector<HTMLElement>('.card-body')!.style.overflow = 'hidden';
  show('reading', card, dir);

  interface Page { el: HTMLElement; body: HTMLElement; si: number }
  let pages: Page[] = []; // si：屬於第幾段
  let idx = 0;
  let parts: Section[] = [];
  let paginated = false;

  function secPage(part: Pick<Section, 'icon' | 'title'> & { final?: boolean }, cont: boolean) {
    const body = h('div', { class: 'sec-body' });
    const el = h('section', { class: 'rpage' + (part.final ? ' sec-final' : '') },
      h('div', { class: 'sec-head' }, h('span', { class: 'sec-icon', 'aria-hidden': 'true' }, part.icon),
        h('h3', { class: 'sec-title' }, part.title, cont ? h('span', { class: 'sec-cont' }, '（續）') : null)),
      body);
    return { el, body };
  }
  const fillBody = (body: HTMLElement, paras: string[]) => body.replaceChildren(...paras.map((t) => h('p', {}, t)));
  function go(i: number) {
    if (!pages.length) return;
    idx = Math.max(0, Math.min(pages.length - 1, i));
    track.style.transform = `translateX(${-idx * 100}%)`;
    prevB.disabled = idx === 0;
    nextB.disabled = idx === pages.length - 1;
    dots.replaceChildren(...pages.map((_, k) => h('span', { class: 'pg-dot' + (k === idx ? ' on' : '') })));
    count.textContent = `${idx + 1} / ${pages.length}・AI 解讀僅供參考`;
  }
  // 串流中：一段一頁（內容太長時該頁內可捲動），收完再依實際高度重新分頁
  function renderStreaming() {
    while (pages.length > parts.length) pages.pop()!.el.remove();
    parts.forEach((p, i) => {
      if (!pages[i]) { pages[i] = { ...secPage(p, false), si: i }; track.append(pages[i].el); }
      fillBody(pages[i].body, paragraphs(p.body));
      pages[i].el.classList.toggle('typing', i === parts.length - 1);
    });
    go(idx); // 停在使用者正在看的那頁，後面的段落出現時頁點會變多
  }
  function renderPaginated() {
    const first = pages[idx] ? pages[idx].si : 0; // 重新分頁後停在同一段
    const probe = secPage({ icon: '📘', title: '量測' }, true);
    probe.el.classList.add('probe');
    probe.el.style.width = pager.clientWidth + 'px';
    probe.el.style.height = pager.clientHeight + 'px';
    pager.append(probe.el);
    const max = probe.body.clientHeight;
    const next: Page[] = [];
    parts.forEach((p, si) => {
      const paras = paragraphs(p.body);
      let groups = [paras.map((_, i) => i)];
      if (max > 40 && paras.length > 1) {
        const heights = paras.map((t) => { fillBody(probe.body, [t]); return (probe.body.firstChild as HTMLElement).offsetHeight; });
        groups = paginate(heights, max, 8);
      }
      groups.forEach((g, gi) => {
        const pg = { ...secPage(p, gi > 0), si };
        fillBody(pg.body, g.map((i) => paras[i]));
        next.push(pg);
      });
    });
    probe.el.remove();
    track.replaceChildren(...next.map((p) => p.el));
    pages = next;
    paginated = true;
    go(Math.max(0, pages.findIndex((p) => p.si === first)));
  }

  prevB.addEventListener('click', () => go(idx - 1));
  nextB.addEventListener('click', () => go(idx + 1));
  readerNav = (d) => go(idx + d); // 鍵盤 ← → 在整頁都有效（見檔案最後的 keydown）

  // 滑鼠點右邊／左邊翻頁；手指或滑鼠拖曳時頁面跟著移動，放開後翻過去或彈回來
  let g: { x: number; y: number; t: number; id: number; drag: boolean } | null = null;
  pager.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !pages.length) return;
    g = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, drag: false };
  });
  pager.addEventListener('pointermove', (e) => {
    const r = pager.getBoundingClientRect();
    const rel = (e.clientX - r.left) / r.width;
    pager.classList.toggle('at-next', !g && rel > 0.6 && idx < pages.length - 1);
    pager.classList.toggle('at-prev', !g && rel < 0.4 && idx > 0);
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x;
    if (!g.drag && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.clientY - g.y)) {
      g.drag = true;
      track.style.transition = 'none';
      try { pager.setPointerCapture(e.pointerId); } catch { /* 略過 */ }
    }
    if (g.drag) {
      const atEdge = (idx === 0 && dx > 0) || (idx === pages.length - 1 && dx < 0);
      track.style.transform = `translateX(calc(${-idx * 100}% + ${(atEdge ? dx * 0.3 : dx).toFixed(1)}px))`;
    }
  });
  pager.addEventListener('pointerleave', () => pager.classList.remove('at-next', 'at-prev'));
  pager.addEventListener('pointerup', (e) => {
    if (!g || e.pointerId !== g.id) return;
    const r = pager.getBoundingClientRect();
    const action = pageGesture({ dx: e.clientX - g.x, dy: e.clientY - g.y, dt: performance.now() - g.t, x: e.clientX - r.left, width: r.width });
    const tapOnLink = !g.drag && !!(e.target as Element).closest('a, button');
    const selecting = !g.drag && String(window.getSelection() || '').length > 0;
    g = null;
    track.style.transition = '';
    if (action && !tapOnLink && !selecting) go(idx + (action === 'next' ? 1 : -1));
    else go(idx); // 彈回原位
  });
  pager.addEventListener('pointercancel', () => { g = null; track.style.transition = ''; go(idx); });
  let resizeTimer: ReturnType<typeof setTimeout> | undefined;
  const ro = new ResizeObserver(() => {
    if (!pager.isConnected) return ro.disconnect();
    clearTimeout(resizeTimer);
    if (paginated) resizeTimer = setTimeout(renderPaginated, 150);
  });
  ro.observe(pager);

  state.onAi = (ai) => {
    parts = splitSections(ai.text, ai.status !== 'streaming');
    if (ai.status === 'done') renderPaginated();
    else renderStreaming();
    if (ai.status === 'streaming' && !parts.length) {
      status.replaceChildren(loading('正在解卦…'));
      pager.hidden = true;
    } else {
      pager.hidden = false;
      status.replaceChildren(...(ai.status === 'error' && ai.reason ? [h('p', { class: 'notice' }, AI_ERROR[ai.reason], ' ',
        // 新分頁登入：這一頁的卦象不會不見，登入狀態會自動同步回來
        ai.reason === 'unauthorized' && [h('a', { href: LOGIN_URL, target: '_blank' }, '重新登入'), '　'],
        ai.reason !== 'limit' && h('button', { class: 'link-btn', type: 'button', onclick: startAi }, '再試一次'))] : []));
    }
  };
  if (state.ai.status === 'idle') startAi();
  else state.onAi(state.ai);
}

async function share(g: Hexagram) {
  const url = SITE.url + guaUrl(g.num);
  if (navigator.share) {
    try { await navigator.share({ title: `易經・${g.name}`, text: `我占得「${g.name}」，來看看這個卦：`, url }); } catch { /* 使用者取消 */ }
    return;
  }
  try { await navigator.clipboard.writeText(url); toast('已複製此卦連結'); } catch { window.prompt('複製此卦連結：', url); }
}

// 解卦頁的鍵盤翻頁：不用先點頁面，← → PageUp PageDown 都可以
document.addEventListener('keydown', (e) => {
  if (state.step !== 'reading' || !readerNav || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.target instanceof Element && e.target.closest('input, textarea')) return;
  const d = pageKey(e.key);
  if (d) { e.preventDefault(); readerNav(d); }
});

async function start() {
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('demo')) {
    backend = (await import('./backend.demo')).createDemoBackend(renderAcct);
    renderAcct();
  } else {
    backend = createBackend(renderAcct);
  }
  root.prepend(baguaBg());
  state.original = takeDraft();
  show('ask', viewAsk(), 'none');
}
void start();
