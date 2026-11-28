# 站內 AI 解卦 Worker — 部署說明（不需本機 Node）

`worker.js` 是 Cloudflare Worker，負責驗證使用者、後端計次、並串流呼叫 Gemini 做易經解卦。
Gemini API key 只存在 Worker secret，**絕不進前端**。

## 步驟

### 1. 取得免費 Gemini API key
- 到 https://aistudio.google.com/ → 「Get API key」→ 建立一把免費 key（免費 tier 額度足夠測試）。

### 2. 建立 Cloudflare Worker（網頁後台，免安裝）
1. 登入 https://dash.cloudflare.com/ → **Workers & Pages** → **Create** → **Create Worker**。
2. 取個名字（例：`fortunebyte-interpret`）→ Deploy（先用預設）。
3. 進入該 Worker → **Edit code** → 把 `backend/worker.js` 全部貼上 → **Deploy**。

### 3. 設定環境變數
在該 Worker → **Settings** → **Variables and Secrets**：
| 名稱 | 類型 | 值 |
|---|---|---|
| `GEMINI_API_KEY` | **Secret** | 步驟 1 的 key |
| `FIREBASE_PROJECT_ID` | Text | `fortunebyte-ed969` |
| `ALLOWED_ORIGIN` | Text | `https://fortunebytepromt.github.io` |

（可選）`GEMINI_MODEL`（預設 `gemini-1.5-flash`）、`LLM_PROVIDER`（預設 `gemini`）。

### 4. 取得 Worker URL
部署後網址形如 `https://fortunebyte-interpret.<你的帳號>.workers.dev`。
把它填進 `src/config.ts` 的 `workerUrl`（例：`workerUrl: 'https://fortunebyte-interpret.xxx.workers.dev/'`），重新建置部署即可。
未填時，占卜頁會自動退回「複製提示詞到 ChatGPT」，網站其他功能不受影響。

## 本機測試（可選，需 Node）
若日後裝了 Node，可用 `npx wrangler dev` 在本機跑；`ALLOWED_ORIGIN` 暫時加上你的本機網址即可。

## 驗證
- 用瀏覽器 DevTools 觀察占卜時對 Worker 的請求：回應應為串流文字，且請求/原始碼中**看不到 Gemini key**。
- 連續占卜到超過每日上限 → Worker 回 `429 DailyLimitReached`。
- 未帶有效 token → Worker 回 `401 Unauthorized`。

## 日後升級到 Claude
把 `worker.js` 的 `callLLM()` 增加一個 `callClaude()` 分支（呼叫 Anthropic Messages API，
`claude-sonnet-4-6` 或 `claude-opus-4-8`），並把 `LLM_PROVIDER` 變數設為 `claude`、
新增 `ANTHROPIC_API_KEY` secret 即可。前端無需改動。
