# 第 03 章：資安防護與 Git 發布審查制度

> **章節狀態**：本地伺服器資安防護與 Git 發布審查規範已正式生效（同步寫入 [AGENTS.md](../../AGENTS.md)）。

---

## 3.1 本地開發伺服器 (`server.js`) 資安控制

為了確保在本地電腦測試時不會暴露風險，`server.js` 實作了以下五項縱深防禦：
1. **僅綁定本機迴路 (`127.0.0.1`)**：不對外網或區網 (`0.0.0.0`) 開放，防止同 Wi-Fi 下的其他裝置掃描存取。
2. **嚴格的目錄穿越與 NTFS 資料流防護 (Path Traversal & ADS Prevention)**：
   - 拒絕任何包含 `\0`（Null Byte）、`:`（Windows NTFS `::$DATA` 替代資料流或磁碟代號）、`..` 父目錄穿越或尾端句點/空白之請求。
   - 先透過 `path.resolve(ROOT_DIR, relativeReqPath)` 驗證邊界與黑名單，並透過 `fs.realpath.native` 解析真實路徑（防範 Symlink 與 Windows 8.3 短檔名繞過）後再次執行 `isBlockedRelativePath()` 二次驗證（徹底阻絕 `/.%2fserver.js` 等編碼與路徑繞過）；目錄 301 Redirect 一律以標準化 `canonicalRel` 組成相對路徑，杜絕 protocol-relative redirect (`//`)。
3. **敏感檔案黑名單 (Sensitive File Blocklist)**：禁止透過 HTTP 讀取任何以 `.` 開頭的隱藏檔或系統控制檔（如 `.git/`、`.env`、`.gitignore`、`.server.pid`、`server.js`、`*.ps1`、`*.bat`、`config.local.js`、`*.private.json`、`*secret*`、`*credentials*`、`*.sqlite*`、`*.db*` 及其 `-wal`/`-shm` 檔案）以及本機著作權備份目錄 `jpn-lyricbook/data/`。
4. **僅允許安全 HTTP 方法**：只接受 `GET` 與 `HEAD`，其餘方法一律回傳 `405 Method Not Allowed`。
5. **內建安全回應標頭 (Security Headers)**：
   - `X-Content-Type-Options: nosniff`
   - `X-Frame-Options: SAMEORIGIN`
   - `Referrer-Policy: strict-origin-when-cross-origin`
   - `Cross-Origin-Opener-Policy: same-origin`
   - `X-Robots-Tag: noindex, nofollow`
   - `Cache-Control: no-store, no-cache, must-revalidate`

---

## 3.2 靜態網站與未來 API / 權限控管四大防線

1. **前端零機密 (No Secrets in Frontend)**：GitHub Pages 上任何 HTML/JS/JSON 皆為公開可讀，嚴禁將任何 API Key 或密碼寫死於原始碼中。
2. **BYOK 本地金鑰保險箱 (`assets/js/vault.js`) 集中管理與 API Header 傳遞規範**：
   - **集中管理、原地彈出且相容 iOS 主畫面獨立沙盒**：所有需要外部 API 金鑰或雲端同步 Token（`gemini_api_key` 供 `personal-ledger`、`jpn-lyricbook`、`trip-expense`、`invoice-scanner`、`copier-counter` 使用；`github_sync_token` 供 `trip-planner`、`trip-expense`、`jpn-lyricbook` 與 `personal-ledger` 共用，並支援選配獨立 `github_ledger_token` 覆寫隔離 `su-private-data`）的小工具，**子工具頁面不各自重複實作金鑰輸入表單**，一律由 `assets/js/vault.js`（v1.3）集中管理（瀏覽器內跨分頁即時自動連動；點擊任何子工具之金鑰狀態按鈕或 `[data-vault-trigger]` 亦會以零 `innerHTML` 原生 Top-Layer `<dialog>` 原地開啟同一份共用金鑰保險箱，解決 iOS 主畫面獨立 App 無法讀取 Chrome/Safari 沙盒問題，並於 Standalone 模式自動預設 `Local 本機記憶`；同時首頁與次主題頁於 Standalone 模式下將站內卡片改為同視窗導覽，讓單一釘選工具箱也能全站共用同一份金鑰）。
   - **全站 BYOK 模型集中管理（強制規範）**：所有既有與未來新增之 BYOK Gemini 工具**嚴禁於子頁面硬編碼模型選單或私有白名單**，一律強制引入 `assets/js/gemini-models.js`（`SuGeminiModels`）動態渲染最新辨識引擎選擇器（`gemini-helium`、`gemini-4-neon`、`gemini-4-carbon`、`gemini-3.8-flash`、`gemini-3.5-flash-lite`），統一執行白名單防注入、舊版模型無痛自動遷移與思考型模型 `thought: true` 段落濾除（各工具專屬情境預設值亦集中登記於 `SuGeminiModels.DEFAULTS`）。
   - 呼叫 Google Gemini API 與 GitHub REST API 時，**嚴禁將金鑰串接於 URL Query String (`?key=...`)**，強制改由 HTTP Request Header（`x-goog-api-key` / `Authorization: Bearer`）傳遞；`trip-planner`、`trip-expense` 與 `personal-ledger` 皆將個人行程、帳目與壓縮憑證原圖完全隔離於獨立 **Private Repo (`su-private-data`)**（上傳／刪除前強制驗證 `private === true`、TTL 重驗、遠端 JSON 白名單消毒防原型污染與 XSS、同步互斥鎖與離線補刪機制；`trip-expense` 另嚴格校驗跨專案 `photoPath` 歸屬與防 Excel Formula Injection）；`personal-ledger` 另將 `jsQR.min.js` 本地化至 `vendor/` 杜絕外部 CDN 風險；`jpn-lyricbook` 亦將歌詞資料存於獨立 **Private Repo** 並採嚴格 CSP (`script-src 'self'`)。
3. **外部連結與防 XSS 規範**：
   - 所有外部連結（含 `https://s2design.com.tw/`）強制加上 `target="_blank" rel="noopener noreferrer"`，防止 Tabnabbing 釣魚劫持。
   - 渲染 JSON 卡片與搜尋過濾時，一律使用 `textContent` / `createElement` 等安全 DOM API，禁止將未過濾字串直接餵給 `innerHTML`。
4. **家人存取控管預留架構**：未來開放給家人且涉及私密功能時，可無縫接入 Cloudflare Pages + Cloudflare Zero Trust Access（Email 白名單 OTP 驗證）。

---

## 3.3 🚨 Git 發布前強制資安審查與人工授權制度 (Pre-Release Security Gate)

**所有協作 AI Agent 與開發者必須嚴格遵守以下鐵律**：
在執行任何 `git commit` 或 `git push` 發布更新之前，**必須先對新增或修改的內容執行 5 項資安檢查並向使用者提交報告，經使用者明確回覆同意後，方可執行 Git 發布**：

1. **🔑 機密與金鑰掃描 (Secret Scan)**：確認無殘留 API Key、Token、私鑰或硬編碼帳密。
2. **🕵️ 個人隱私資料檢查 (PII & Privacy Check)**：確認 HTML、JSON 與 Excel 樣板中無洩露真實個資（電話、身分證、護照、私人地址等）。
3. **💉 跨站腳本與注入風險 (XSS & Injection Check)**：確認無不安全的 `innerHTML`、`eval()` 或路徑穿越漏洞。
4. **📦 第三方套件與外部連結審查 (CDN & External Links)**：確認外部 CDN 來源可信，且外部連結皆具 `rel="noopener noreferrer"`。
5. **📝 版控範圍與文件同步檢查 (Git Scope & Docs Sync)**：確認 `.server.pid`、`.env` 等暫存/機密檔已排除於版控外，且 `README.md` 與 `doc/spec/` 已同步更新。
