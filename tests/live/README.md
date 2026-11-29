# 真實模型抽樣測試（tests/live）

`npm test` 只跑本機替身測試，不連網、不需金鑰；這個資料夾的測試在沒有環境變數時會自動略過。
要確認**真的模型**輸出是否為繁體中文、沒有思考過程、四段格式齊全，執行：

## Cloudflare Workers AI（預設模型 `@cf/google/gemma-4-26b-a4b-it`）

1. Cloudflare 後台右上角帳號 → **Account home**，網址列 `dash.cloudflare.com/<這一串>` 就是 Account ID。
2. **My Profile → API Tokens → Create Token** → 在「Permission policies」選 **Workers AI** 卡片
   → Client IP address filtering 留空、到期日設 7–30 天 → 建立並複製（只顯示一次）。測完可刪除。
3. 在專案資料夾的終端機（Git Bash）執行：

```bash
CF_ACCOUNT_ID=你的帳號ID CF_API_TOKEN=你的token npm run test:live
```

PowerShell：

```powershell
$env:CF_ACCOUNT_ID="你的帳號ID"; $env:CF_API_TOKEN="你的token"; npm run test:live
```

可選變數：

| 變數 | 預設 | 說明 |
|---|---|---|
| `AI_LIVE_COUNT` | `8` | 從 384 組平均抽幾組；每組約 30–60 Neurons，全跑 384 組會超過每日 10,000 免費額度 |
| `AI_LIVE_MODEL` | Worker 預設模型 | 例如 `@cf/zai-org/glm-4.7-flash` |
| `AI_LIVE_PROVIDER` | `workers-ai` | 設 `gemini` 並提供 `GEMINI_API_KEY` 改測 Gemini |

## 報告

每次執行會在 `.ai-live/report-<時間>.md` 產生報告（已加入 .gitignore）：
每組的秒數、字數、檢查結果、第一組的原始串流樣本，以及每組完整的解卦內容，方便人工判讀品質。

自動檢查項目：請求成功、內容至少 80 字、沒有 `<think>`、沒有常見簡體字、四個段落符號 📘🔄🔮🧙 都在、
首字 ≤ 10 秒、整篇 ≤ 60 秒。含 Markdown 符號只列為提醒（前端 `cleanAiText` 會清掉）。
「解得好不好」仍需要人看報告判斷。

token 只放在環境變數，不要寫進任何檔案或提交到 git。
