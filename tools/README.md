# 安全強化部署說明（Phase B）

前端與規則的程式碼已改好，但以下兩步**必須由你在受信任環境執行一次**才會生效。

## 1. 設定管理員 Custom Claim

`admin.html`、`admin-articles.html` 和 Firestore 規則現在都改以 `isAdmin` custom claim 判斷管理員，
而非硬編 UID。請替原管理員帳號設定 claim：

```bash
cd tools
# 從 Firebase Console → 專案設定 → 服務帳戶 → 產生新的私密金鑰，存成 serviceAccountKey.json
npm install firebase-admin
node set-admin-claim.js fLhFeaiYwsVhDJ0O3ozFWbo2Qv22
```

設定後該帳號**重新登入**即可進入後台。

> `serviceAccountKey.json` 含機密金鑰，請勿 commit。專案根目錄的 `.gitignore` 已排除它。

### 本機沒有 Node 怎麼辦？

可改用瀏覽器版的 **Google Cloud Shell**（內建 Node 與權限，免下載金鑰）：
1. 開 https://console.cloud.google.com/ → 右上角啟動 Cloud Shell。
2. 執行：
   ```bash
   npm install firebase-admin
   node -e "const a=require('firebase-admin');a.initializeApp();a.auth().setCustomUserClaims('fLhFeaiYwsVhDJ0O3ozFWbo2Qv22',{isAdmin:true}).then(()=>{console.log('done');process.exit()})"
   ```
   （Cloud Shell 會自動帶入專案的應用程式預設憑證，無需金鑰檔。）

**在設好 claim 之前**：`admin.html` / `admin-articles.html` 與 Firestore 規則都保留了已知管理員 UID
後援，後台與資料存取不會中斷。claim 設定生效後，請把前端兩處的 `ADMIN_UID_FALLBACK`
與規則 `isAdmin()` 裡那行硬編 UID 一併移除，使權限完全以 claim 為準。

## 2. 部署 Firestore 規則

`firebase-rules.json` 已重寫並補上程式實際使用的集合（`divinationRecords`、`userUsage`、
`settings`、`articles` 等），且收緊權限。請部署到線上：

```bash
# 若尚未安裝：npm install -g firebase-tools && firebase login
firebase deploy --only firestore:rules
```

部署前可在 Firebase Console → Firestore → 規則 → Playground 模擬下列情境驗證：
- 非管理員讀取**他人**的 `divinationRecords` → 應被拒絕
- 管理員（已設 claim）讀取全部 `divinationRecords` → 應允許
- 任意登入者讀 `settings/system` → 允許；寫 `settings/system` → 僅管理員允許
- 竄改 `userUsage/<uid>_<date>` 的 count 歸 0 → 應被拒絕

## 3.（過渡期）移除規則中的硬編 UID 後援

`firebase-rules.json` 的 `isAdmin()` 函式目前保留一個 UID 後援，讓你在設定 claim 前後台不致中斷。
**確認步驟 1 的 claim 生效後**，請刪除該行，使權限完全以 claim 為準：

```
request.auth.uid == 'fLhFeaiYwsVhDJ0O3ozFWbo2Qv22'   // ← 確認 claim 生效後刪此行
```

## 注意：每日次數限制的既有不一致（建議後續處理）

程式中存在三套不一致的計次資料：`userlimit.js` 讀 `user_limits`、`fortune.html` 寫 `userUsage`、
而間隔檢查查的是從未被寫入的 `fortune_records`。規則已就各集合做了防竄改強化，但
**應用層的上限判斷本身仍不一致**（`user_limits.dailyCount` 不會被 `fortune.html` 累加）。
建議後續統一為單一來源（例如全部走 `userUsage`，或改由 Cloud Function 於寫入時驗證並計次）。
此屬功能邏輯問題，未在本次安全修正範圍內更動，以免影響現有行為。
