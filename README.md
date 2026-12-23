# FortuneByte

易經數字卦占卜網站：<https://fortunebytepromt.github.io/>

Astro 7（靜態輸出）＋ React islands ＋ Firebase（Auth、Firestore lite），部署在 GitHub Pages。

## 開發

需要 Node.js 22 以上。

```bash
npm install
npm run dev       # 開發伺服器
npm test          # 單元測試（含起卦演算法與舊站 384 組結果的黃金測試）
npm run check     # 型別檢查
npm run build     # 建置到 dist/
node tools/check-urls.mjs   # 建置後：舊網址涵蓋、sitemap 與 canonical 一致性檢查
```

## 結構

| 位置 | 內容 |
|---|---|
| `src/pages/` | 頁面。`build.format: 'preserve'` 讓網址與舊站相同（`fortune.html`、`gua/01.html`、`Y_0001.html`） |
| `src/lib/dayan.ts` | 大衍起卦（零到六個變爻）與「變幾爻、看哪裡」的規則；沒有古代占例的格子標為推論 |
| `src/islands/` | React 互動元件：占卜、登入、紀錄、後台、每日一卦、靈驗率 |
| `src/interactive/` | 互動占卜頁 `/interactive.html`（提問 → 聚焦 → 卦象 → 解卦）。開發時開 `/interactive.html?demo` 可不登入、不呼叫 AI 看完整流程 |
| `src/lib/iching.ts` | 起卦演算法（純函式），`tests/iching.golden.test.ts` 保證與舊站結果一致 |
| `src/lib/ziwei/` | 紫微斗數排盤（欽天門・欽天四化，十八顆星，純函式）；規則見 `docs/ziwei-rules.md`，驗證見 `tests/ziwei.rules.test.ts`（規則表、手算範例、86,400 組不變量）與 `tests/ziwei.oracle.test.ts`（與 iztro 差分比對、逐日農曆比對）。大抽樣：`ZIWEI_ORACLE_N=10000 npx vitest run tests/ziwei.oracle.test.ts` |
| `src/data/` | 64 卦卦辭爻辭、京房八宮、文章內容（由 `tools/` 的一次性腳本自舊站轉出）；`yijing-reading.json`、`yizhuan.json` 是逐句解讀，直接改檔即可 |
| `src/lib/ics.ts`、`src/pages/daily.ics.ts` | 每日一卦行事曆訂閱檔 `/daily.ics`（教學頁 `/phone.html`）。建置時產生到約 13 個月後，每次部署往後延；超過一年沒部署，訂閱者會看不到新的卦 |
| `src/config.ts` | 網站設定：GA4 評估 ID、Search Console 驗證碼、AI Worker 網址 |
| `public/` | 靜態檔：OG 圖、圖示、PWA manifest 與 service worker、robots.txt、ads.txt |
| `backend/` | 站內 AI 解卦的 Cloudflare Worker（獨立部署，見 `backend/README-deploy.md`） |
| `firebase-rules.json` | Firestore 規則（需在 Firebase Console 手動發布） |

## 設定

`src/config.ts`：

- `gaId`：Google Analytics 4 評估 ID（`G-XXXXXXXXXX`）
- `gscVerification`：Google Search Console「HTML 標記」驗證碼
- `workerUrl`：AI Worker 網址；留空時占卜頁會改用「複製提示詞到 ChatGPT」（互動占卜頁一定要有）
- `classifyUrl`：互動占卜的問題分類 API；連不上時頁面會讓使用者直接用原本的問題起卦

## 工具

- `tools/gen-og.py`：重新產生 64 張卦的分享卡與預設 OG 圖（需 Windows 中文字型，本機執行後提交）
- `tools/gen-icons.py`：重新產生 favicon 與 PWA 圖示
- `tools/set-admin-claim.js`：設定管理員 custom claim（見 `tools/README.md`）
- `tools/convert-*.mjs`、`tools/gen-legacy-golden.mjs`：從舊站轉出資料的一次性腳本（舊檔已移除，保留作為來源紀錄）

## 部署

推送到 `main` 後，`.github/workflows/deploy.yml` 會建置並部署到 GitHub Pages（repo Settings → Pages → Source 需為「GitHub Actions」）。
