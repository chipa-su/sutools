# 開發計畫書：整合旅費記帳（`trip-expense`）BYOK AI 工具

> **計畫檔案**：`doc/dev/plan_trip_expense_integration.md`  
> **目標版次**：`v1.3.0`  
> **建立日期**：2026-12-07  
> **依據準則**：[AGENTS.md](../../AGENTS.md)、[DESIGN.md](../../DESIGN.md)、[doc/spec/00_overview.md](../spec/00_overview.md)

---

## 1. 開發目標與背景

將使用者新加入的旅費記帳 PWA 網頁應用（原資料夾 `trip-expense-app/`）正式重構並整合為「蘇的工具箱 / SU's TOOLBOX」第 6 張工具卡片，命名簡化為 **`trip-expense/`**。

本工具主打旅遊現場（特別是日本自由行）多張收據拍照 AI 辨識、預訂支出自動比對核銷、多幣別即時匯率換算與 Excel 範本匯入／匯出。本次整合將依使用者確認方針，全面修復資安弱點、統一串接工具箱集中式 Gemini BYOK 金鑰保險箱、新增最新 Gemini 4 模型（`gemini-4-hydrogen`、`gemini-4-neon`）選項，並將視覺風格對齊深藍專業儀表板風。

---

## 2. 需求確認與作業範疇 (Scope)

### ✅ 本次納入處理項目
1. **資料夾命名與檔案整理**：
   - 將 `trip-expense-app/` 更名為 `trip-expense/`（符合 `kebab-case` 規範）。
   - 保留 `exceljs.min.js`、`exceljs-LICENSE.txt`、`template.xlsx`、`manifest.webmanifest` 與 PWA 圖示。
   - `trip-expense/README.md` 移除私有部署資訊（NAS 型號與個人子網域），保留一般使用與分類說明（含既有「阿比」分類設定，不需去識別）。
2. **資安弱點全面修補**：
   - Gemini API Key 改以 HTTP Request Header `'x-goog-api-key'` 傳送，徹底移除 URL `?key=...` 查詢參數。
   - 移除多處 inline `onclick="fn('${...}')"` 拼接，改採 `data-*` 屬性與事件委派（`addEventListener`），消除 DOM XSS 風險。
   - 驗證縮圖 `src` 僅允許 `^data:image/` 前綴。
   - 收據原圖檢視移除 `window.open()` + `document.write()`，改為頁內安全 Lightbox 預覽（兼顧資安與 iOS PWA 體驗）。
   - 補齊 `<meta name="robots" content="noindex, nofollow" />`。
   - 調高 AI 回傳輸出上限（`maxOutputTokens: 4096`），避免單張照片拍多張收據時 JSON 被截斷。
3. **集中式 Gemini BYOK 金鑰連動 & 最新模型清單**：
   - 統一僅使用 Google Gemini 引擎，移除多餘的 Anthropic / OpenAI / OpenAI 相容端點與獨立明文 `localStorage['te-settings'].keys` 儲存。
   - 載入共用 `../assets/js/vault.js`，跨分頁即時連動首頁「金鑰保險箱 (`gemini_api_key`)」，監聽 `storage` 與 `focus` 事件。
   - 辨識引擎選單新增並支援最新 Gemini 4 系列模型：
     - `gemini-4-hydrogen`（最新主力／高速、含免費層級）
     - `gemini-4-neon`（最新進階推理／付費層級）
     - `gemini-2.5-flash`（穩定經典）
     - `gemini-2.5-flash-lite`（極速輕量）
     - `gemini-2.5-pro`（高精準推理）
   - 同步將 `invoice-scanner/index.html` 與 `copier-counter/index.html` 的模型選單一併加入 `gemini-4-hydrogen` 與 `gemini-4-neon`，保持全站 Gemini 工具選單一致。
4. **視覺風格對齊與 UX／效能優化**：
   - 導入 [DESIGN.md](../../DESIGN.md) 深藍專業儀表板 Header、網點背景、`Noto Sans TC` + `IBM Plex Mono` 字體與 **Google Material Symbols Outlined** 圖示系統，同時保留單手好操作的手機卡片與 Bottom Sheet 互動。
   - 辨識結果逐張完成時改為**局部更新該張 `.rcard` DOM**，避免整頁重畫導致輸入失焦與 iOS 鍵盤收合。
   - `exceljs.min.js` 改為按需動態載入（點擊匯入／匯出／範本功能時才載入），提升首屏開啟速度。
   - 優化細節：`toast()` 防重疊、`loadImg()` 失敗釋放 ObjectURL、API 非 JSON 錯誤友善提示、`manifest.webmanifest` 補齊 `"scope": "./"`。
5. **入口網、伺服器與文件同步**：
   - `data/tools.json` 新增 `trip-expense` 卡片（`openInNewTab: true`）。
   - `server.js` 補上 `'.webmanifest': 'application/manifest+json; charset=utf-8'` MIME Type。
   - `index.html` 與 `learning-language/index.html` 靜態資源防快取參數升級至 `?v=1.3.0`。
   - 完工後同步回寫 `doc/spec/00_overview.md` ~ `03_security_and_release_gate.md` 與 `README.md`。

### ⏭️ 明確不修改項目（依使用者確認）
- 保留既有的 Excel 匯入／匯出公式、版面偵測邏輯與 `template.xlsx`，不更動既有 Excel 範本結構與歷史試算表相容性。
- 保留預設分類中的「阿比」名稱。

---

## 3. 預計修改檔案清單

| 檔案路徑 | 變更類型 | 說明 |
| :--- | :--- | :--- |
| `trip-expense/`（原 `trip-expense-app/`） | 更名並重構 | `index.html`、`manifest.webmanifest`、`README.md` 更新；保留 `exceljs.min.js`、`exceljs-LICENSE.txt`、`template.xlsx`、圖示 |
| `invoice-scanner/index.html` | 微調 | 模型選單同步新增 `gemini-4-hydrogen` 與 `gemini-4-neon` |
| `copier-counter/index.html` | 微調 | 模型選單同步新增 `gemini-4-hydrogen` 與 `gemini-4-neon` |
| `data/tools.json` | 更新 | 新增第 6 張工具卡片 `trip-expense` |
| `index.html` | 更新 | 防快取參數升級 `?v=1.3.0`、更新金鑰保險箱說明涵蓋旅費記帳 |
| `learning-language/index.html` | 更新 | 防快取參數升級 `?v=1.3.0` |
| `server.js` | 更新 | `MIME_TYPES` 新增 `.webmanifest` |
| `doc/spec/00_overview.md` ~ `03_security_and_release_gate.md` | 同步回寫 | 反映 v1.3.0 與 6 張工具卡片現況 |
| `README.md` | 同步更新 | 工具清單、目錄樹與 v1.3.0 更新日誌 |

---

## 4. 驗證與發布關卡

1. **冒煙測試**：以 `start-server.ps1` 啟動本地伺服器，驗證 `/__health`、`index.html`、`trip-expense/`、`trip-expense/manifest.webmanifest`（檢查正確 Content-Type）與 `trip-expense/template.xlsx` 皆回傳 HTTP 200，最後以 `stop-server.ps1` 乾淨關閉。
2. **回歸測試**：檢查所有既有工具頁面（`trip-planner`、`learning-language`、`web-print` 含活文件、`invoice-scanner`、`copier-counter`）連結與靜態資源完整無損。
3. **跨模型紅隊資安審查**：委派切換模型（`flash`）之獨立紅隊子代理檢查 `trip-expense/index.html` 與 `server.js`，確認零 Blocker。
4. **人工授權關卡**：向使用者呈報《發布前 5 項資安檢查報告》，取得明確同意後始得執行 `git commit` / `git push`。
