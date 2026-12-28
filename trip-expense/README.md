# 旅費記帳（SU's TOOLBOX — BYOK AI ＋ GitHub 雲端同步 PWA）

拍日本收據 → Gemini AI 辨識日期／時間／項目／金額／分類 → 自動跨裝置同步至 GitHub Repo 獨立資料分支 → 旅行結束下載最新版 Excel 並一鍵清理雲端行程。

## 檔案清單

| 檔案 | 用途 |
| :--- | :--- |
| `index.html` | 主程式（深藍專業儀表板風，整合工具箱 BYOK 金鑰保險箱與 GitHub 雲端同步） |
| `exceljs.min.js` | 讀寫 Excel 的函式庫（MIT 授權，按需動態載入，無須連外網） |
| `exceljs-LICENSE.txt` | ExcelJS MIT 授權宣告 |
| `manifest.webmanifest`、`icon-*.png`、`apple-touch-icon.png` | 加入 iPhone／Android 主畫面（PWA）圖示與設定 |
| `template.xlsx` | 匯出範本（匯率、統計、分類小計、明細），放在同一資料夾時所有匯出皆會自動套用 |

## 首次使用（BYOK 金鑰與雲端同步設定）

1. 先於「蘇的工具箱 / SU's TOOLBOX」首頁右上角開啟 **金鑰保險箱 (BYOK)**：
   - 設定 **`gemini_api_key`**：供收據照片 AI 辨識使用（由全站共用 `assets/js/gemini-models.js` 集中管理，預設最新 `gemini-helium`，並支援 `gemini-4-neon`、`gemini-4-carbon`、`gemini-3.8-flash`、`gemini-3.5-flash-lite`）。
   - 設定 **`github_sync_token`**（選用，啟用跨裝置寫入／刪除雲端）：至 GitHub 建立一把 **Fine-grained Personal Access Token**，Repository access 選 **Only select repositories → `sutools`**，Permissions 僅勾選 **Contents: Read and write** 即可。
2. iPhone 使用者可用 Safari 開啟本頁 → 分享 → **加入主畫面**，之後從桌面圖示開啟即可像原生 App 般使用（同網域下自動共享首頁設定之金鑰）。

## 跨裝置雲端同步運作方式

- **獨立資料分支**：所有同步檔案皆存放於目前 Repo（`chipa-su/sutools`）的獨立資料分支 **`trip-expense-data`**（路徑 `projects/<id>.json`），不干擾 `main` 程式碼分支與 GitHub Pages 部署。
- **行前（電腦端）**：點「**從 Excel 建立**」或匯入已預訂支出 `.xlsx`，匯入完成即自動上傳至雲端。
- **旅途中（手機 ⇄ 電腦）**：手機開啟本工具時自動顯示「**Repo 雲端行程**」，點一下立即載入；拍收據、編輯或標記已付時會自動背景同步回雲端，並以每筆明細 ID 智慧合併防覆蓋（雲端僅存文字與金額，不上傳收據照片，各裝置本地縮圖完整保留）。
- **行程結束（電腦端收尾與清理雲端）**：
  1. 回到電腦打開專案，確認已拉取手機最新一筆帳務（或按「**立即同步**」）。
  2. 點擊「**匯出 Excel**」下載完整最新版 `.xlsx` 留存電腦。
  3. 點擊「**刪除雲端**」（或於專案設定內點「刪除雲端這份資料」），即可將已完成行程自雲端分支移除（可選擇僅刪雲端保留本機，或雲端與本機一併移除）。

## 注意事項

- 雲端資料存放於目前公開 Repo 的 `trip-expense-data` 分支，**請勿於備註欄填寫信用卡號或私密個資**。
- 本機收據縮圖僅留存於目前裝置的瀏覽器（IndexedDB）中；清除瀏覽器網站資料會清掉本機快取。
