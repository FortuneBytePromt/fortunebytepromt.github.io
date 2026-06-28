/**
 * FortuneByte 站內 AI 解卦 — Cloudflare Worker
 *
 * 端點：POST /interpret
 *   body: { idToken: string, payload: { questionType, question, baseLabel,
 *            guaCi, yaoName, yaoText, changedJson, huJson, fuJson } }
 *   回傳：text/plain 串流（解卦內容）
 *
 * 職責：
 *   1. 驗證 Firebase ID token（RS256，Google JWK）→ 取得 uid
 *   2. 以使用者 token 經 Firestore REST 檢查每日次數（settings/system 的 dailyLimit
 *      與 userUsage/<uid>_<YYYYMMDD> 的 count）→ 超量回 429
 *   3. 後端組 system prompt + 使用者卦象 → 呼叫 LLM（Gemini 串流）
 *   4. 串流回傳；成功後遞增 userUsage（後端計次，封住前端繞過）
 *
 * 環境變數（在 Cloudflare 後台設定）：
 *   - GEMINI_API_KEY  （secret）   Google AI Studio 免費取得
 *   - FIREBASE_PROJECT_ID （var）   預設 fortunebyte-ed969
 *   - ALLOWED_ORIGIN （var，可選）  預設 https://fortunebytepromt.github.io
 *   - LLM_PROVIDER （var，可選）    預設 "gemini"；日後可改 "claude"
 *   - GEMINI_MODEL （var，可選）    預設 "gemini-1.5-flash"
 *
 * 部署不需本機 Node：見 backend/README-deploy.md。
 */

const DEFAULT_PROJECT_ID = "fortunebyte-ed969";
const DEFAULT_ORIGIN = "https://fortunebytepromt.github.io";
const DEFAULT_MODEL = "gemini-1.5-flash";
const JWK_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

// 公鑰快取（跨請求重用，降低延遲）
let jwkCache = { keys: null, exp: 0 };

export default {
  async fetch(request, env) {
    const origin = env.ALLOWED_ORIGIN || DEFAULT_ORIGIN;

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (request.method !== "POST") {
      return json({ error: "Method not allowed" }, 405, origin);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Invalid JSON" }, 400, origin);
    }
    const { idToken, payload } = body || {};
    if (!idToken || !payload) {
      return json({ error: "Missing idToken or payload" }, 400, origin);
    }

    const projectId = env.FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID;

    // 1. 驗證 token
    let claims;
    try {
      claims = await verifyFirebaseToken(idToken, projectId);
    } catch (e) {
      return json({ error: "Unauthorized", detail: String(e.message || e) }, 401, origin);
    }
    const uid = claims.sub;

    // 2. 後端計次檢查
    try {
      const { count, limit, docId } = await checkUsage(idToken, projectId, uid);
      if (count >= limit) {
        return json({ error: "DailyLimitReached", limit }, 429, origin);
      }
      // 通過 → 先記住要遞增的目標（成功取得 LLM 回應後再寫）
      request._usage = { docId, nextCount: count + 1, idToken, projectId };
    } catch (e) {
      return json({ error: "UsageCheckFailed", detail: String(e.message || e) }, 500, origin);
    }

    // 3. 組 prompt → 呼叫 LLM（串流）
    const { systemPrompt, userContent } = buildPrompt(payload);
    let upstream;
    try {
      upstream = await callLLM(env, systemPrompt, userContent);
    } catch (e) {
      return json({ error: "LLMError", detail: String(e.message || e) }, 502, origin);
    }

    // 4. 取得 200 後先遞增計次，再把文字串流回瀏覽器
    try {
      await incrementUsage(request._usage);
    } catch (e) {
      // 計次寫入失敗不阻斷使用者體驗，但記錄
      console.error("incrementUsage failed:", e);
    }

    const textStream = parseProviderStream(upstream, env.LLM_PROVIDER || "gemini");
    return new Response(textStream, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        ...corsHeaders(origin),
      },
    });
  },
};

// ---------- CORS ----------
function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}
function json(obj, status, origin) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders(origin) },
  });
}

// ---------- Firebase ID token 驗證（RS256 / JWK / Web Crypto） ----------
async function getJwks() {
  const now = Date.now();
  if (jwkCache.keys && now < jwkCache.exp) return jwkCache.keys;
  const res = await fetch(JWK_URL);
  if (!res.ok) throw new Error("Failed to fetch JWKs");
  const data = await res.json();
  // 依 Cache-Control max-age 決定快取時間（預設 1 小時）
  const cc = res.headers.get("cache-control") || "";
  const m = cc.match(/max-age=(\d+)/);
  const ttl = m ? parseInt(m[1], 10) * 1000 : 3600 * 1000;
  jwkCache = { keys: data.keys || [], exp: now + ttl };
  return jwkCache.keys;
}

function b64urlToUint8(b64url) {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/").padEnd(
    Math.ceil(b64url.length / 4) * 4,
    "="
  );
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}
function b64urlToString(b64url) {
  return new TextDecoder().decode(b64urlToUint8(b64url));
}

async function verifyFirebaseToken(token, projectId) {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Malformed token");
  const header = JSON.parse(b64urlToString(parts[0]));
  const payload = JSON.parse(b64urlToString(parts[1]));

  if (header.alg !== "RS256") throw new Error("Unexpected alg");
  const jwks = await getJwks();
  const jwk = jwks.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error("Signing key not found");

  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const signed = new TextEncoder().encode(parts[0] + "." + parts[1]);
  const sig = b64urlToUint8(parts[2]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, signed);
  if (!ok) throw new Error("Bad signature");

  // 驗 claims
  const now = Math.floor(Date.now() / 1000);
  if (payload.exp <= now) throw new Error("Token expired");
  if (payload.iat > now + 300) throw new Error("Token issued in future");
  if (payload.aud !== projectId) throw new Error("Wrong audience");
  if (payload.iss !== "https://securetoken.google.com/" + projectId)
    throw new Error("Wrong issuer");
  if (!payload.sub) throw new Error("Missing subject");
  return payload;
}

// ---------- Firestore REST 計次 ----------
function todayDocId(uid) {
  const d = new Date();
  const ymd =
    d.getUTCFullYear().toString() +
    String(d.getUTCMonth() + 1).padStart(2, "0") +
    String(d.getUTCDate()).padStart(2, "0");
  return `${uid}_${ymd}`;
}
function fsDoc(projectId, path) {
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${path}`;
}

async function checkUsage(idToken, projectId, uid) {
  const auth = { Authorization: "Bearer " + idToken };

  // 每日上限（settings/system.dailyLimit），讀不到則預設 5
  let limit = 5;
  const sres = await fetch(fsDoc(projectId, "settings/system"), { headers: auth });
  if (sres.ok) {
    const sdoc = await sres.json();
    const v = sdoc.fields && sdoc.fields.dailyLimit;
    if (v) limit = parseInt(v.integerValue ?? v.doubleValue ?? limit, 10);
  }

  // 今日已用次數
  const docId = todayDocId(uid);
  let count = 0;
  const ures = await fetch(fsDoc(projectId, "userUsage/" + docId), { headers: auth });
  if (ures.ok) {
    const udoc = await ures.json();
    const v = udoc.fields && udoc.fields.count;
    if (v) count = parseInt(v.integerValue ?? v.doubleValue ?? 0, 10);
  } else if (ures.status !== 404) {
    throw new Error("Firestore read failed: " + ures.status);
  }
  return { count, limit, docId };
}

async function incrementUsage(usage) {
  if (!usage) return;
  const { docId, nextCount, idToken, projectId } = usage;
  const url =
    fsDoc(projectId, "userUsage/" + docId) + "?updateMask.fieldPaths=count";
  const res = await fetch(url, {
    method: "PATCH",
    headers: { Authorization: "Bearer " + idToken, "Content-Type": "application/json" },
    body: JSON.stringify({ fields: { count: { integerValue: String(nextCount) } } }),
  });
  if (!res.ok) throw new Error("Firestore write failed: " + res.status);
}

// ---------- Prompt 組合 ----------
function buildPrompt(p) {
  const systemPrompt = `你現在是熟悉易經梅花易數的專家，請根據使用者的問題進行解析。
嚴格遵循不誠不占、不義不占、不疑不占；若有上述三不占情況，請婉拒占卜。
請精簡扼要、依據實際資料，不要加油添醋。
請以下列格式回答：
📘 本卦解析
🔄 爻辭白話解釋 + 義理分析
🔮 結合爻辭回答問題
🧙‍♂️ 總結與建議

提醒：本解讀僅供反思與啟發參考，並非決定論預言；涉及健康、財務等重大決定，建議尋求專業協助。`;

  const userContent = `我想問「${p.questionType || ""}」相關的事：${p.question || "（未填問題）"}

📘 占得
卦辭：${p.guaCi || ""}
爻辭：${p.baseLabel || ""} ${p.yaoName || ""} ${p.yaoText || ""}
之卦：${p.changedJson || ""}　互卦：${p.huJson || ""}　覆卦：${p.fuJson || ""}`;

  return { systemPrompt, userContent };
}

// ---------- LLM Adapter ----------
async function callLLM(env, systemPrompt, userContent) {
  const provider = env.LLM_PROVIDER || "gemini";
  if (provider === "gemini") return callGemini(env, systemPrompt, userContent);
  // 日後新增："claude" → callClaude(env, ...)
  throw new Error("Unsupported LLM_PROVIDER: " + provider);
}

async function callGemini(env, systemPrompt, userContent) {
  if (!env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY not set");
  const model = env.GEMINI_MODEL || DEFAULT_MODEL;
  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=` +
    env.GEMINI_API_KEY;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: userContent }] }],
      generationConfig: { temperature: 0.8 },
    }),
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Gemini ${res.status}: ${t.slice(0, 300)}`);
  }
  return res;
}

// 把供應商的 SSE 串流轉成「純文字增量」串流回瀏覽器
function parseProviderStream(upstream, provider) {
  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";

  return new ReadableStream({
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) {
        controller.close();
        return;
      }
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || ""; // 保留未完成的一行
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const dataStr = trimmed.slice(5).trim();
        if (dataStr === "[DONE]") continue;
        try {
          const obj = JSON.parse(dataStr);
          const text = extractText(obj, provider);
          if (text) controller.enqueue(encoder.encode(text));
        } catch {
          // 忽略無法解析的片段
        }
      }
    },
    cancel() {
      reader.cancel();
    },
  });
}

function extractText(obj, provider) {
  if (provider === "gemini") {
    const parts = obj?.candidates?.[0]?.content?.parts;
    if (Array.isArray(parts)) return parts.map((p) => p.text || "").join("");
    return "";
  }
  return "";
}
