// backend/worker.js 的本機測試替身：自簽 Firebase ID token、模擬 JWK / Firestore / Gemini，
// 以及可控制 chunk 切法的 Workers AI 串流。只在測試中使用，不需要網路與任何金鑰。

export const PROJECT_ID = 'fortunebyte-ed969';
export const ORIGIN = 'https://fortunebytepromt.github.io';
export const WORKER_URL = 'https://worker.test/interpret';

const enc = new TextEncoder();
const b64u = (buf: ArrayBuffer | Uint8Array | string) =>
  Buffer.from(typeof buf === 'string' ? buf : new Uint8Array(buf as ArrayBuffer)).toString('base64url');

/** 產生一把 RSA 金鑰，回傳簽 token 的函式與對應的 JWK（模擬 Google securetoken 公鑰） */
export async function createTokenSigner() {
  const { publicKey, privateKey } = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  );
  const jwk = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'test-key', alg: 'RS256', use: 'sig' };
  async function sign(claims: Record<string, unknown> = {}) {
    const now = Math.floor(Date.now() / 1000);
    const header = b64u(JSON.stringify({ alg: 'RS256', kid: 'test-key', typ: 'JWT' }));
    const payload = b64u(
      JSON.stringify({
        aud: PROJECT_ID,
        iss: 'https://securetoken.google.com/' + PROJECT_ID,
        sub: 'test-uid',
        iat: now,
        exp: now + 3600,
        ...claims,
      }),
    );
    const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, enc.encode(`${header}.${payload}`));
    return `${header}.${payload}.${b64u(sig)}`;
  }
  return { jwk, sign };
}

/** 把字串陣列變成 ReadableStream（每個字串一個 chunk） */
export function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(c) {
      for (const ch of chunks) c.enqueue(enc.encode(ch));
      c.close();
    },
  });
}

/** 決定性的亂數（mulberry32），讓「隨機切 chunk」每次跑都一樣，失敗可重現 */
export function seededRandom(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 依 UTF-8 位元組隨機切段（會切在中文字或 emoji 的中間，考驗 TextDecoder 串流解碼） */
export function splitBytesRandomly(text: string, rand: () => number, maxLen = 12): Uint8Array[] {
  const bytes = enc.encode(text);
  const out: Uint8Array[] = [];
  let i = 0;
  while (i < bytes.length) {
    const n = 1 + Math.floor(rand() * maxLen);
    out.push(bytes.slice(i, i + n));
    i += n;
  }
  return out;
}

export function byteStream(parts: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(c) {
      for (const p of parts) c.enqueue(p);
      c.close();
    },
  });
}

/** 把一段要輸出的文字包成 Workers AI 的 SSE（OpenAI 相容格式或舊式 {response}），每 n 字一個事件 */
export function toSse(text: string, format: 'openai' | 'response', perEvent = 7): string {
  const chars = [...text];
  let s = '';
  for (let i = 0; i < chars.length; i += perEvent) {
    const piece = chars.slice(i, i + perEvent).join('');
    const obj = format === 'openai' ? { choices: [{ delta: { content: piece } }] } : { response: piece };
    s += `data: ${JSON.stringify(obj)}\n\n`;
  }
  return s + 'data: [DONE]\n\n';
}

/** 替身 Firestore 的文件版本：次數變了，updateTime 就變 */
const versionOf = (count: number) => `2026-01-01T00:00:00.${String(count).padStart(6, '0')}Z`;

export interface FirestoreState {
  dailyLimit: number;
  count: number;
  patches: unknown[];
  /** 設定後，每次寫入都回這個狀態碼（模擬一直搶不到） */
  rejectWrites?: number;
}

/**
 * 安裝全域 fetch 替身：JWK、Firestore、Gemini 走假回應；WORKER_URL 直接交給 worker.fetch，
 * 讓前端 src/lib/ai.ts 的 streamInterpretation 與 Worker 在同一個行程裡端對端相連。
 */
export function installFetch(opts: {
  jwk: JsonWebKey;
  state: FirestoreState;
  worker: { fetch(req: Request, env: unknown): Promise<Response> };
  env: () => Record<string, unknown>;
  gemini?: (body: unknown) => ReadableStream<Uint8Array>;
  /** 回傳 true 的網址改走真實網路（只給 live 測試呼叫真實模型用） */
  passthrough?: (url: string) => boolean;
}) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input instanceof Request ? input.url : input);
    if (opts.passthrough?.(url)) return realFetch(input, init);
    if (url === WORKER_URL) return opts.worker.fetch(new Request(url, init), opts.env());
    if (url.includes('service_accounts/v1/jwk')) {
      return new Response(JSON.stringify({ keys: [opts.jwk] }), { headers: { 'cache-control': 'max-age=3600' } });
    }
    if (url.includes('/documents/settings/system')) {
      return new Response(JSON.stringify({ fields: { dailyLimit: { integerValue: String(opts.state.dailyLimit) } } }));
    }
    if (url.includes('/documents/userUsage/')) {
      if (init.method === 'PATCH') {
        // 比照正式環境：前置條件不符回 400／409，規則只准每次 +1，否則 403
        if (opts.state.rejectWrites) return new Response('', { status: opts.state.rejectWrites });
        const q = new URL(url).searchParams;
        if (q.get('currentDocument.exists') === 'false' && opts.state.count) return new Response('', { status: 409 });
        const seen = q.get('currentDocument.updateTime');
        if (seen && seen !== versionOf(opts.state.count)) return new Response('', { status: 400 });
        const body = JSON.parse(String(init.body));
        const next = Number(body.fields.count.integerValue);
        if (next !== opts.state.count + 1) return new Response('', { status: 403 });
        opts.state.count = next;
        opts.state.patches.push(body);
        return new Response('{}');
      }
      return opts.state.count
        ? new Response(
            JSON.stringify({
              fields: { count: { integerValue: String(opts.state.count) } },
              updateTime: versionOf(opts.state.count),
            }),
          )
        : new Response('', { status: 404 });
    }
    if (url.includes('generativelanguage.googleapis.com') && opts.gemini) {
      return new Response(opts.gemini(JSON.parse(String(init.body))));
    }
    throw new Error('測試中出現未預期的網路請求：' + url);
  }) as typeof fetch;
  return () => {
    globalThis.fetch = realFetch;
  };
}
