# 站內 AI 解卦 Worker — 部署說明（不需本機 Node）

`worker.js` 是 Cloudflare Worker，負責驗證使用者、後端計次，並串流呼叫 LLM 做易經解卦。
預設使用 **Cloudflare Workers AI**：模型就在同一個 Worker 裡跑，**不需要申請任何外部 API key**。

| 供應商 | 需要什麼 | 免費額度 | 備註 |
|---|---|---|---|
| `workers-ai`（預設） | Worker 加一個 Workers AI binding | 每日 10,000 Neurons，UTC 00:00（台灣 08:00）重置；預設模型實測一次解卦約 34 Neurons，約 290 次／日 | 超過額度會回錯誤，網站顯示「AI 解卦暫時無法使用」並提供複製提示詞 |
| `gemini`（備案） | Google AI Studio 的 API key | 依 AI Studio 專案顯示 | 免費 tier 的內容**會被用於改進 Google 產品** |

## 步驟

### 1. 建立 Cloudflare Worker（網頁後台，免安裝）
1. 登入 https://dash.cloudflare.com/ → **Workers & Pages** → **Create** → **Create Worker**。
2. 取個名字（例：`fortunebyte-interpret`）→ **Deploy**（先用預設程式）。
3. 進入該 Worker → **Edit code** → 把 `backend/worker.js` 全部貼上 → **Deploy**。

### 2. 加上 Workers AI binding
該 Worker → **Settings** → **Bindings** → **Add** → **Workers AI**：
- Variable name 填 **`AI`**（必須是這個名字）→ **Save**。

### 3. 設定環境變數
該 Worker → **Settings** → **Variables and Secrets**：

| 名稱 | 類型 | 值 |
|---|---|---|
| `FIREBASE_PROJECT_ID` | Text | `fortunebyte-ed969` |
| `ALLOWED_ORIGIN` | Text | `https://fortunebytepromt.github.io` |

可選：

| 名稱 | 預設 | 說明 |
|---|---|---|
| `WORKERS_AI_MODEL` | `@cf/google/gemma-4-26b-a4b-it` | 想換模型時填，例如 `@cf/zai-org/glm-4.7-flash` |
| `LLM_PROVIDER` | 有 `AI` binding 時為 `workers-ai`，否則 `gemini` | 強制指定供應商 |
| `GEMINI_API_KEY` | — | **Secret**；只有用 `gemini` 時需要（到 https://aistudio.google.com/ 取得） |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | — |

> 換模型前，先到 https://developers.cloudflare.com/workers-ai/models/ 確認該模型沒有標示 **Deprecated**，
> 也不在 pricing 頁「requires a paid billing method」清單內，再用 `npm run test:live` 實測（見 `tests/live/README.md`）。

2026-11-29 同一組 8 卦實測（`npm run test:live`）：

| 模型 | 首字 | 整篇 | 每次 Neurons | 通過 |
|---|---|---|---|---|
| `@cf/google/gemma-4-26b-a4b-it`（預設） | 0.3–0.8 秒 | 10–19 秒 | 約 34 | 8 / 8 |
| `@cf/zai-org/glm-4.7-flash` | 0.4–30 秒 | 10–57 秒（另一輪最慢 174 秒） | 約 60 | 5 / 8（3 組首字超過 10 秒） |

兩者都是繁體、無思考段落；小模型偶爾會誤讀義理（例如節卦九二「不出門庭，凶」），頁面已註明「可能有誤，僅供反思參考」。

### 4. 填入 Worker URL 並重新部署網站
部署後網址形如 `https://fortunebyte-interpret.<你的帳號>.workers.dev`。
把它填進 `src/config.ts` 的 `workerUrl`（例：`workerUrl: 'https://fortunebyte-interpret.xxx.workers.dev/'`），推上 main 後 GitHub Actions 會自動重建。
未填時，占卜頁會自動退回「複製提示詞到 ChatGPT」，網站其他功能不受影響。

## 驗證
- 登入後占卜一次：結果應在頁面上逐字出現，且為繁體中文、沒有「思考過程」。
- 瀏覽器 DevTools → Network：對 Worker 的回應應為串流文字。
- 連續占卜到超過每日上限 → Worker 回 `429 DailyLimitReached`。
- 未帶有效 token → Worker 回 `401 Unauthorized`。
- 次數在**呼叫模型之前**先扣（避免同時送出多個請求繞過每日上限）。模型出錯（含 Workers AI 當日額度用完）→ Worker 回 `502 LLMError`，並退還這一次：退還記在 Worker 記憶體，馬上重試會直接抵用；Worker 實例剛好重啟時抵用不到。
- 同一人同時送出太多請求、搶不到扣次數 → `503 TooManyConcurrentRequests`。
- 用量：Cloudflare 後台 → **AI** → **Workers AI** 可看每日 Neurons 使用量。

## 本機測試（可選）
`npx wrangler dev --remote`（Workers AI 需連到 Cloudflare 才能跑）；`ALLOWED_ORIGIN` 暫時改成你的本機網址。

## 日後升級到 Claude
在 `worker.js` 的 `callLLM()` 加一個 `callClaude()` 分支（呼叫 Anthropic Messages API，
例如 `claude-haiku-5-5` 或 `claude-sonnet-5-5`），`extractText()` 加上對應的串流解析，
把 `LLM_PROVIDER` 設為 `claude` 並新增 `ANTHROPIC_API_KEY` secret 即可。前端無需改動。
