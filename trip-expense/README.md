# 旅費記帳（SU's TOOLBOX — BYOK AI ＋ 私有倉儲雲端同步與含圖 Excel PWA）

拍日本收據 → Gemini AI 辨識日期／時間／項目／金額／分類 → 帳務與清晰收據附件（`1024px / Q0.78`）自動同步至個人私有 Repo `su-private-data` → 跨裝置隨時點擊右下角迴紋針檢視清晰收據 → 旅行結束一鍵下載**含收據附件雙分頁**的最新版 Excel 並徹底清理雲端資料與照片。

## 檔案清單

| 檔案 | 用途 |
| :--- | :--- |
| `index.html` | 主程式（深藍專業儀表板風，整合工具箱 BYOK 金鑰保險箱、`gemini-models.js`、私有 Repo 同步、明細排序與雙分頁含圖 Excel 匯出） |
| `exceljs.min.js` | 讀寫 Excel 的函式庫（MIT 授權，按需動態載入，無須連外網） |
| `exceljs-LICENSE.txt` | ExcelJS MIT 授權宣告 |
| `manifest.webmanifest`、`icon-*.png`、`apple-touch-icon.png` | 加入 iPhone／Android 主畫面（PWA）圖示與設定 |
| `template.xlsx` | 匯出範本（匯率、統計、分類小計、明細），放在同一資料夾時所有匯出皆會自動套用並於最右側自動附加「收據附件」超連結欄與《收據附件》分頁 |

## 首次使用（BYOK 金鑰與私有雲端同步設定）

1. 先於「蘇的工具箱 / SU's TOOLBOX」首頁右上角開啟 **金鑰保險箱 (BYOK)**：
   - 設定 **`gemini_api_key`**：供收據照片 AI 辨識使用（由全站共用 `assets/js/gemini-models.js` 集中管理，預設最新 `gemini-helium`，並支援 `gemini-4-neon`、`gemini-4-carbon`、`gemini-3.8-flash`、`gemini-3.5-flash-lite`）。
   - 設定 **`github_sync_token`**（或選配獨立 `github_ledger_token`）：於 GitHub Fine-grained PAT 的 Repository access 勾選個人私有倉儲 **`su-private-data`**，Permissions 開啟 **Contents: Read and write** 即可。
2. iPhone 使用者可用 Safari 開啟本頁 → 分享 → **加入主畫面**，之後從桌面圖示開啟即可像原生 App 般使用（同網域下自動共享首頁設定之金鑰）。

## 跨裝置雲端同步、明細排序與含圖匯出

- **私有倉儲隔離儲存（100% Private Repo）**：帳務 JSON 存放於 `chipa-su/su-private-data` 的 `trip-expense/projects/<id>.json`，清晰收據附件（`1024px / JPEG 0.78`）獨立存放於 `trip-expense/receipts/<projectId>/<rowId>.jpg`，上傳前程式會主動驗證倉儲為 Private。
- **單一去重行程清單**：本機與私有雲端行程以專案 ID 自動去重整合於單一清單，並以膠囊標示 `☁️ 已同步`、`☁️ 雲端`、`僅本機` 或 `☁️ 雲端已移除`。
- **明細排序與清晰附件預覽**：明細列支援依 **時間、金額（折合台幣）、類型** 自由切換升冪／降冪排列；有拍照之項目於卡片右下角顯示迴紋針圖示，手機或電腦點擊皆可即時載入清晰原圖預覽。
- **行程結束（匯出含圖 Excel 並清理雲端）**：
  1. 回到電腦或手機打開專案，點 **「匯出 Excel」**：系統會自動備齊所有收據附件（本機缺圖自動從私有 Repo 下載），產出單檔雙分頁 `.xlsx`（主表最右側「收據附件」提供 `📎 點此檢視收據` 原生超連結跳轉至《收據附件》清晰原圖，並附 `↩ 返回明細`）。
  2. 存檔留底後點擊 **「刪除雲端」**，系統會將專案 JSON 與該旅程底下所有雲端收據 `.jpg` 一併徹底清除（可選僅刪雲端或雲端＋本機一併移除）。
