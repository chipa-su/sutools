# 🎵 日文歌詞對讀簿（蘇的工具箱整合版）

專為日文學習打造的 BYOK 歌詞翻譯教學與生字複習工具：貼上日文歌詞即可透過 **Google Gemini AI** 自動分詞、標註漢字假名讀音、拍節／連寫羅馬拼音、八大詞性色標與繁體中文翻譯；並可點選單字即時查義、收入生字簿自動生成 JLPT N5 例句、進行遮字默寫測驗，以及匯出 A4 PDF／可列印 HTML／CSV。

---

## 📂 檔案架構

| 檔案／目錄 | 用途說明 |
|---|---|
| `index.html` | 主頁面入口（深藍儀表板導覽列、嚴格 CSP、零 inline script） |
| `app.css` | 獨立樣式表（深藍頂部列 + 日文閱讀紙張排版 + 暗黑模式 + 列印樣式） |
| `byok-shim.js` | BYOK 平台層：串接首頁 `SuVault`、Google Gemini REST API 與 GitHub Private Repo 同步 |
| `app.js` | 核心應用邏輯（分段、拼音、編輯、生字簿、PDF/HTML/CSV 輸出、JSON 備份） |
| `vendor/` | 離線產生 PDF 用之本地套件（`html2canvas.min.js`、`jspdf.umd.min.js`），按需載入 |

---

## ⚙️ 初次使用與跨裝置同步設定

本工具完全遵循「蘇的工具箱」**集中式金鑰保險箱（BYOK Vault）**規範，子頁面不存放任何明文金鑰輸入框：

1. **建立私人歌詞 Repo（務必為 Private）**
   - 於 GitHub 建立私人儲存庫（預設為 `chipa-su/lyrics-data`，建議勾選 `Add a README file` 初始化 `main` 分支）。
   - 因商業歌曲歌詞具有著作權，此資料儲存庫必須維持 **Private**。
2. **在工具箱首頁設定金鑰（一次設定全站共用）**
   - 回到「蘇的工具箱」首頁 → 右上角 **「🔑 金鑰保險箱 (BYOK)」**：
     - **`gemini_api_key`**：填入 Google AI Studio 金鑰（由全站共用 `assets/js/gemini-models.js` 集中管理，支援 `gemini-helium`、`gemini-4-neon`、`gemini-4-carbon`、`gemini-3.8-flash`、`gemini-3.5-flash-lite`；預設歌詞翻譯解析用 `gemini-4-neon`、查單字造句用 `gemini-helium`）。
     - **`github_sync_token`**：填入 GitHub Fine-grained PAT（`Only select repositories` 複選 `sutools` 與 `lyrics-data`，權限僅開 `Contents: Read and write`）。
3. **驗證連線與匯入既有備份**
   - 打開本頁後，點右上角 **「連線與引擎」** → 按 **「測試連線」** 確認 Gemini 與 Private Repo 皆為 ✓。
   - 若本機有既有備份檔（`.json`），點工具列 **「歌曲庫 → 匯入資料」** 即可一鍵匯入並自動同步至您的 Private Repo。

---

## 🔒 資安設計重點

- **零前端機密**：程式碼與公開儲存庫中絕不包含 API Key、Token 或商業版權歌詞；本機暫存備份路徑 `jpn-lyricbook/data/` 已納入 `.gitignore` 與本地伺服器禁止存取黑名單。
- **Header 傳遞與嚴格 CSP**：Gemini Key 一律走 `x-goog-api-key` Header（不寫入 URL）；頁面採 `script-src 'self'` 封鎖內嵌腳本，`connect-src` 僅允許連線 Google Gemini 與 GitHub API。
- **Private 檢查與衝突保護**：測試連線時會主動檢核目標 Repo 是否為 Private；多裝置同時編輯同一首歌發生 SHA 衝突時，會自動保留雙版本避免覆蓋遺失。
