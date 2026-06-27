/**
 * 一次性腳本：為指定使用者設定管理員 Custom Claim（isAdmin = true）。
 *
 * Custom Claim 只能由 Firebase Admin SDK（後端 / 受信任環境）設定，
 * 用戶端無法竄改，因此可作為 admin.html / admin-articles.html / Firestore 規則
 * 的權限依據，取代原本硬編在前端的 UID 比對。
 *
 * 用法：
 *   1. 到 Firebase Console → 專案設定 → 服務帳戶 → 產生新的私密金鑰，
 *      下載 JSON 後存成本資料夾的 serviceAccountKey.json（切勿 commit 進 git）。
 *   2. npm install firebase-admin
 *   3. node set-admin-claim.js <使用者UID>
 *      例：node set-admin-claim.js fLhFeaiYwsVhDJ0O3ozFWbo2Qv22
 *
 *   設定後，該使用者需重新登入（或前端呼叫 getIdTokenResult(true) 強制刷新）
 *   才會在 token 內帶到新的 claim。
 *
 * 移除管理員：node set-admin-claim.js <UID> --remove
 */

const admin = require("firebase-admin");
const path = require("path");

const serviceAccount = require(path.join(__dirname, "serviceAccountKey.json"));

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

async function main() {
  const uid = process.argv[2];
  const remove = process.argv.includes("--remove");

  if (!uid) {
    console.error("請提供使用者 UID：node set-admin-claim.js <UID> [--remove]");
    process.exit(1);
  }

  await admin.auth().setCustomUserClaims(uid, remove ? { isAdmin: false } : { isAdmin: true });
  const user = await admin.auth().getUser(uid);

  console.log(
    `已${remove ? "移除" : "設定"}管理員權限：`,
    user.email || uid,
    "→ claims:",
    user.customClaims
  );
  console.log("提醒：該使用者需重新登入後才會生效。");
  process.exit(0);
}

main().catch((err) => {
  console.error("設定失敗：", err);
  process.exit(1);
});
