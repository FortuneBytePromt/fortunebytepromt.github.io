# FortuneByte 產品潛力藍圖（ROADMAP）

> 易經數字卦占卜平台的成長方向與技術規劃。
> 最後更新：2026-06-28。本文件為長期參考，隨進度更新。

---

## 0. 目前狀態（基線）

- **產品**：使用者輸入問題類型 + 問題 + 三個數字 → 起卦（本卦／之卦／互卦／覆卦）→ 目前是**開新分頁丟給 ChatGPT** 解卦。
- **技術**：純前端 HTML/CSS/原生 JS + Firebase（Auth + Firestore）+ AdSense；GitHub Pages 託管；**無任何後端伺服器邏輯**。
- **已收集的資料**：`divinationRecords`（含使用者回饋 `準/不準`）、`userUsage`（每日次數）。
- **已完成的安全強化**（PR #1）：移除測試後門、修補 Stored XSS、後台改 Custom Claim、Firestore 規則對齊。

**最大兩個機會**：
1. 把 AI 解卦**搬進站內**（目前送出站外是體驗與商業的最大漏洞）。
2. 善用獨有的**準/不準驗證資料**形成護城河。

---

## A. 【最高優先】站內 AI 解卦（In-app AI Interpretation）

### 為什麼
目前 `fortune.html` 的 `openInChatGPT()` 與 `history.html` 的 `reopenChatGPT()` 都用
`window.open('https://chat.openai.com/?prompt=...')` 把使用者**送離站**。後果：

| 現在 | 站內解卦後 |
|---|---|
| 使用者離站、流失 | 留站，可追問、可導向付費 |
| 解讀品質/格式不可控 | 串流輸出、統一排版、可存檔 |
| 未登入也能用（繞過計次） | 後端強制，真正受控 |
| 無法變現那次解讀 | 可做 premium 深度解讀 |
| 解讀內容沒入庫 | `divinationRecords.interpretation` 完整保存，餵養護城河（B） |

這是**單一最高 CP 值**的升級，且一定要有後端（API key 不能進前端），順帶補掉「每日次數可繞過」的安全問題。

### 目標架構（供應商與後端皆可插拔）
```
瀏覽器 (fortune.html / history.html)
   │  POST { idToken, 卦象 payload }   ← 不再帶 prompt，prompt 在後端組
   ▼
後端代理（Cloudflare Worker 或 Firebase Function）
   1. 驗證 Firebase ID token → 取得 uid
   2. 伺服器端檢查/遞增每日次數（後端強制，修掉前端繞過）
   3. LLM Adapter → 呼叫供應商（串流）
   4. SSE / streaming 回傳解讀文字
   ▼
瀏覽器：串流渲染進 #result（取代彈窗）
        → 完成後寫回 divinationRecords.interpretation
```

**LLM Adapter 是關鍵設計**：後端只暴露一個 `interpret(payload) -> stream` 介面，
以環境變數切換底層供應商。→「先用免費測試、上線再升級 Claude」**零改碼**。

### AI 供應商比較（先免費、後升級）
| 供應商 | 免費額度 | 串流 | 定位 |
|---|---|---|---|
| **Cloudflare Workers AI** | ✅ 免費 tier（Llama 系列） | ✅ | 與 CF Workers 後端同生態，**MVP / 免費測試首選** |
| **Google Gemini Flash** | ✅ 免費 tier（額度大） | ✅ | 另一免費選項，品質不錯 |
| **Groq（Llama 等）** | ✅ 免費、極快 | ✅ | 免費測試備案 |
| **Anthropic Claude** | ⚠️ 無免費 tier（新帳號有試用額度） | ✅ | **正式品質首選**：`claude-opus-4-8`（深度）、`claude-sonnet-4-6`（快速） |
| OpenAI | 付費 | ✅ | 沿用現有提示詞的相容選項 |

> 建議路線：**MVP 用 Cloudflare Workers AI 或 Gemini 免費 tier 驗證體驗 → 上線品質切到 Claude**。
> 提示詞沿用 `fortune.html` 既有的「梅花易數專家」模板（搬到後端，集中維護）。

### 後端比較
| 方案 | 優點 | 成本 / 前提 | Token 驗證 |
|---|---|---|---|
| **Cloudflare Workers**（推薦） | 免費額度大、與 Workers AI 同生態、部署簡單快 | 免費 | 需自行驗（`firebase-admin` 或 JOSE 驗 Google 公鑰） |
| **Firebase Cloud Functions** | 與現有 Firebase/Firestore/Auth 最整合、程式碼最少 | 需升級 **Blaze** 付費方案（有免費額度） | 內建 `admin.auth().verifyIdToken()` |

### 需修改 / 新增
- **新增 `backend/`**：CF Worker（`worker.js` + `wrangler.toml`）或 Functions（`functions/index.js`）。
  **AI API key 只放後端 secret，絕不進前端。**
- `fortune.html`：`openInChatGPT()`（約 :533）改為呼叫後端串流並渲染；完成後把解讀併入既有
  `divinationRecords` 寫入（約 :641）。
- `history.html`：`reopenChatGPT()`（約 :197）若已有 `interpretation` 直接顯示，否則重新請求。
- `firebase-rules.json`：`divinationRecords` 的 create/update 允許 `interpretation` 字串欄位。
- **可重用資產**：起卦運算（`fortune.html` 的 `calculateHexagram`）、卦資料（`64gua.js`）、
  提示詞模板、`userUsage` 計次。

### 安全
- 後端必驗 Firebase ID token；計次在後端強制。
- 每使用者速率限制 + 基本濫用防護（避免 AI 成本被刷）。

### 驗收
- 登入占卜 → `#result` 串流顯示站內解讀（不開新分頁）、`interpretation` 入庫。
- 未登入 / 超量 → 後端 401 / 429，前端正確提示。
- 前端原始碼與網路請求**不含 AI API key**。
- history 重看已存解讀 → 直接顯示、不重打 API。

---

## B. 資料護城河：準確率回饋

- **資產**：`divinationRecords.feedback`（`準` / `不準`）綁定卦象、爻、問題類型——
  這是全網罕見的「占卜結果 + 真實驗證」標註集。
- **做什麼**：在 admin 後台（與去識別化後的前端）呈現「各卦／各問題類型的靈驗率」統計；
  長期累積可優化提示詞、甚至微調專屬解卦模型。
- **依賴**：A 完成後解讀也入庫，資料更完整。
- **難度**：低～中（後台統計用既有 Chart.js）。

---

## C. 留存：把一次性使用者變回頭客

占卜天生是日常習慣型產品。
- **每日一卦 / 今日運勢**：重用 `lunarFun.js`（農曆/干支）+ 起卦引擎。
- **連續天數 streak**、Email / 推播提醒。
- **PWA**（manifest + service worker）：加到手機桌面、離線看歷史。
- **難度**：中。每日一卦低、PWA 中。

---

## D. 變現（已有計次基礎建設）

- **會員制**：免費每日 5 次 → 付費「無限 + 深度 AI 解讀 + 占卜日記」。
  直接用 `settings/system.dailyLimit` 做分級。
- 降低對 **AdSense** 依賴（廣告在「焦慮求問」情境扣分）。
- **難度**：中～高（需金流串接）。**依賴 A**（深度解讀是付費賣點）。

---

## E. 廣度 / 個人化

- `fortune_yarrow.html` 是空占位頁 → **多種起卦法**（蓍草 / 銅錢 / 時間卦）。
- 結合**生日 / 八字**（`lunarFun.js` 已有干支）做個人化解讀；AI 解卦可參考使用者歷史。
- 相鄰市場：塔羅、籤詩。
- **難度**：中。

---

## F. 成長 / SEO

- **64 卦各做一個內容頁**作為長尾搜尋入口（重用 `articles/template.html` 架構）。
- 補 `<meta description>` / Open Graph / `sitemap.xml`（接續安全強化未做的 Phase D）。
- **可分享占卜卡**（動態 OG 圖）促成社群傳播。
- **難度**：低～中。內容頁工程量取決於是否導入模板/靜態產生器。

---

## G. 責任設計（底線，貫穿全程）

- 定位為「**反思與啟發工具**」而非決定論預言。
- 對 `健康` / `財運` 等敏感主題加入適度引導與「尋求專業協助」提示。
- 強化既有「僅供參考」免責；避免造成使用者過度依賴或焦慮。

---

## 落地節奏

| 階段 | 項目 |
|---|---|
| **Now** | **A** 站內 AI 解卦 MVP（免費供應商）+ 後端計次強制 |
| **Next** | **B** 準確率呈現、**C** 每日一卦 + PWA、**F** SEO 補強 |
| **Later** | **D** 會員制、**E** 多起卦法 / 個人化、**A** 升級 Claude、**G** 持續落實 |

> 開始 A 之前需確認：選定的**免費供應商**（CF Workers AI / Gemini）與**後端方案**（CF Workers / Firebase Functions）。

---

## 附錄：相關檔案速查
- 起卦與解卦觸發：`fortune.html`（`calculateHexagram`、`openInChatGPT`）
- 卦資料：`64gua.js`
- 農曆 / 干支：`lunarFun.js`、`time.js`
- 歷史與回饋：`history.html`
- 後台與統計：`admin.html`（Chart.js）、`admin-articles.html`
- 計次：`userlimit.js`、`userUsage` collection
- 規則：`firebase-rules.json`
- 安全強化與部署說明：`tools/README.md`
