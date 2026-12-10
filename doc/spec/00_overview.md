# 📘 蘇的工具箱 (SU's TOOLBOX) — 系統規格書總目錄 (Spec Index)

> **最後同步日期**：2026-12-10  
> **目前專案階段**：`Phase 1.8 (v1.8.0) — 個人日常記帳實戰回饋強化（財政部對獎本地智慧解析＋末3~8碼／增開六獎、內帳＝全部＋外帳標籤、預設10分類獨立內外帳設定、1/2/6/12月多區間切換、Excel 單檔雙分頁點擊放大原圖、「拍發票」FAB）完工`

---

## 📑 分章節規格書導覽

本目錄 (`doc/spec/`) 記載系統之**正式規格與當下真實狀態（Single Source of Truth）**。依據專案治理規範（詳見 [AGENTS.md](../../AGENTS.md)），當你在不同電腦環境切換維護本專案時，只需閱讀本目錄即可 100% 理解專案現況；任何新功能開發前須先於 `doc/dev/plan_<功能名稱>.md` 撰寫開發計畫，待功能開發與測試完成後，再回寫更新至本目錄各章節。

1. **[第 01 章：系統架構與目錄命名規範](01_architecture_and_naming.md)**
   - 雙層導覽架構（主入口 + `learning-language` 次主題頁）、`kebab-case` 英文命名系統、活文件（`guide.html` / `history.html`）與 `_archive/`、`_skills/` 管理規範。
2. **[第 02 章：入口介面與視覺設計規格](02_portal_and_ui_design.md)**
   - 深藍專業儀表板風（Navy Professional Dashboard）、Google Material Symbols Outlined 圖示系統、`tools.json` 與 `topics.json` 資料結構。
3. **[第 03 章：資安防護與 Git 發布審查制度](03_security_and_release_gate.md)**
   - 靜態網站零機密原則、BYOK 本地金鑰保險箱 (`vault.js`)、本地伺服器防禦機制、強制 5 項資安檢查與使用者授權發布流程。
4. **[第 04 章：擴充 SOP、文件生命周期與資料庫策略](04_workflow_and_database_policy.md)**
   - 工具與次主題擴充步驟、`doc/dev` → `doc/spec` 與 `README.md` 同步生命周期、**未來涉及資料庫時開立新分支並採用 SQLite 之強制規範**。

---

## 🔍 Spec 與專案實作成果落差盤點表 (Implementation Status & Gap Analysis)

> **核對結論**：所有模組之「目前實作現況 (As-Is)」與「目標規格狀態 (To-Be)」已 **100% 同步吻合（零落差）**。

| 模組 / 項目 | 目前實作現況 (As-Is Reality) | 目標規格狀態 (To-Be Target) | 狀態標記 | 對應開發計畫 |
| :--- | :--- | :--- | :--- | :--- |
| **本地開發伺服器** | 已建立 `server.js` (v1.4 紅隊加固版：含 `realpath.native` 二次黑名單驗證、301 Redirect 路徑正規化、`.webmanifest`/`.yml`/`.webp` MIME 與 `jpn-lyricbook/data/` 阻擋)、`start-server.ps1/.bat`、`stop-server.ps1/.bat` | 本地 `127.0.0.1:8080` 預覽與健康檢查 `/__health` | ✅ **已實作完成** | [plan_personal_ledger_mvp.md](../dev/plan_personal_ledger_mvp.md) |
| **文件與治理架構** | 已建立 `doc/spec/`、`doc/dev/`、`DESIGN.md`（含 4.3 手機優先 PWA 儀表板設計原則）、`AGENTS.md` | 計畫先行、完工回寫 Spec、README 同步更新 | ✅ **已實作完成** | [plan_personal_ledger_ui_revamp.md](../dev/plan_personal_ledger_ui_revamp.md) |
| **主入口首頁** | 已建立 `index.html` (含 `?v=1.6.0` 防快取與三金鑰保險箱)、`data/tools.json` (7 張工具卡片)、`assets/css/dashboard.css`、`assets/js/portal.js`、`assets/js/vault.js` | 深藍專業儀表板首頁 + 上白下滿版灰兩截式緊湊卡片 + 集中式 BYOK 金鑰保險箱 (`gemini_api_key`、`github_ledger_token`、`github_sync_token`) | ✅ **已實作完成** | [plan_personal_ledger_mvp.md](../dev/plan_personal_ledger_mvp.md) |
| **工具 1：行程規劃板** | 位於 `trip-planner/index.html` 與 `template-london-35-v4.xlsx`，舊版已歸檔於 `trip-planner/_archive/` | `trip-planner/` 標準化結構（首頁卡片點擊開啟新分頁），並已完成紅隊 XSS 跳脫加固 | ✅ **已實作完成** | [plan_portal_initial_setup.md](../dev/plan_portal_initial_setup.md) |
| **工具 2：旅費記帳 (PWA)** | 位於 `trip-expense/index.html`、`manifest.webmanifest`、`exceljs.min.js`（按需載入）、`template.xlsx`、`README.md` | 深藍儀表板風＋Material Icons、串接 `vault.js`（Gemini 4 + GitHub 獨立分支 `trip-expense-data` 跨裝置智慧合併同步與結案刪除雲端檔案） | ✅ **已實作完成** | [plan_trip_expense_cloud_sync.md](../dev/plan_trip_expense_cloud_sync.md) |
| **工具 3：個人日常記帳 (PWA)** | 位於 `personal-ledger/index.html`、`app.css`、`app.js`、`manifest.webmanifest`、`vendor/jsQR.min.js`、`github-action-template/fetch-invoice-lottery.yml`、PWA 圖示（防快取 `?v=1.8.0`） | 遵循 `DESIGN.md` 4.3 清爽單欄儀表板（720px）、1個月/2個月/半年/1年多區間檢視、內帳（全部）vs 外帳 2 顆切換、10 類可編修分類獨立預設內外帳、底部懸浮「拍發票」FAB（5 張批次連拍→`jsQR`＋Gemini 拆卡核對）、Bottom Sheet 手動新增／跨月安全編輯／對獎（本地智慧解析優先＋末 3~8 碼與增開六獎 3 碼）／分類編修／設定、私有 Repo 同步（1600px/Q0.8 憑證原圖＋500MB 提醒）及 ExcelJS 單檔雙分頁點擊放大原圖匯出 | ✅ **已實作完成** | [plan_personal_ledger_v18_enhancements.md](../dev/plan_personal_ledger_v18_enhancements.md) |
| **工具 4：語言學習中心（含日文歌詞對讀簿）** | 位於 `learning-language/index.html` + `topics.json`（3 主題），連結 `../jpn-lyricbook/`、`japanese.html` 與 `english.html`；`jpn-lyricbook/` 為免編譯純前端（`index.html`、`app.css`、`byok-shim.js`、`app.js`、`vendor/`） | 主頁點擊原頁進入次主題頁；次主題卡點擊開新分頁；`jpn-lyricbook` 採嚴格 CSP (`script-src 'self'`)、串接 `vault.js` 共用 Gemini 4 與 GitHub Private Repo (`lyrics-data`) 跨裝置同步 | ✅ **已實作完成** | [plan_jpn_lyricbook_integration.md](../dev/plan_jpn_lyricbook_integration.md) |
| **工具 5：純淨網頁列印** | 位於 `web-print/index.html`，活文件 `guide.html` 與 `history.html` 均保留在 `web-print/` 主目錄 | `web-print/` 標準化結構（首頁卡片點擊開啟新分頁）、活文件保留於第一層目錄且工具內建頂部導覽 | ✅ **已實作完成** | [plan_portal_initial_setup.md](../dev/plan_portal_initial_setup.md) |
| **工具 6：智能發票報帳辨識** | 位於 `invoice-scanner/index.html` | 深藍專業儀表板視覺、Google Material Icons、串接 `vault.js` BYOK 金鑰保險箱（含 Gemini 4 Hydrogen/Neon）、`x-goog-api-key` Header 傳遞與 DOM XSS 跳脫 | ✅ **已實作完成** | [plan_ai_ocr_tools_integration.md](../dev/plan_ai_ocr_tools_integration.md) |
| **工具 7：影印機計數清單擷取** | 位於 `copier-counter/index.html` | 深藍專業儀表板視覺、Google Material Icons、串接 `vault.js` BYOK 金鑰保險箱（含 Gemini 4 Hydrogen/Neon）、`x-goog-api-key` Header 傳遞與 DOM XSS 跳脫 | ✅ **已實作完成** | [plan_ai_ocr_tools_integration.md](../dev/plan_ai_ocr_tools_integration.md) |
| **AI Skill 規範檔** | 位於 `_skills/gemini-code-1795498926267.md` | 獨立收納至根目錄 `_skills/` | ✅ **已實作完成** | [plan_portal_initial_setup.md](../dev/plan_portal_initial_setup.md) |
