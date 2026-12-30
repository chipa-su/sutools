# 📘 蘇的工具箱 (SU's TOOLBOX) — 系統規格書總目錄 (Spec Index)

> **最後同步日期**：2026-12-30  
> **目前專案階段**：`Phase 1.13 (v1.13.1) — 全站 v2.2 Material Design 3 卡片 Icon／iOS 主畫面 Logo 升級＋共用 vault.js v1.3 原地金鑰保險箱彈窗與主畫面獨立模式同視窗導覽`

---

## 📑 分章節規格書導覽

本目錄 (`doc/spec/`) 記載系統之**正式規格與當下真實狀態（Single Source of Truth）**。依據專案治理規範（詳見 [AGENTS.md](../../AGENTS.md)），當你在不同電腦環境切換維護本專案時，只需閱讀本目錄即可 100% 理解專案現況；任何新功能開發前須先於 `doc/dev/plan_<功能名稱>.md` 撰寫開發計畫，待功能開發與測試完成後，再回寫更新至本目錄各章節。

1. **[第 01 章：系統架構與目錄命名規範](01_architecture_and_naming.md)**
   - 雙層導覽架構（主入口 + `learning-language` 次主題頁）、`kebab-case` 英文命名系統、活文件（`guide.html` / `history.html`）與 `_archive/`、`_skills/` 管理規範。
2. **[第 02 章：入口介面與視覺設計規格](02_portal_and_ui_design.md)**
   - 深藍專業儀表板風（Navy Professional Dashboard）、Google Material Symbols Outlined 圖示系統、`tools.json` 與 `topics.json` 資料結構。
3. **[第 03 章：資安防護與 Git 發布審查制度](03_security_and_release_gate.md)**
   - 靜態網站零機密原則、BYOK 本地金鑰保險箱 (`vault.js`)、本地伺服器防禦機制、強制 5 項資安檢查與使用者授權發布流程。
4. **[第 04 章：擴充 SOP、文件生命周期、BYOK 統一管理與資料庫策略](04_workflow_and_database_policy.md)**
   - 工具與次主題擴充步驟、`doc/dev` → `doc/spec` 與 `README.md` 同步生命周期、**所有 BYOK AI 應用強制統一串接 `vault.js`（金鑰）與 `gemini-models.js`（模型）之集中管理規範**，以及**未來涉及資料庫時開立新分支並採用 SQLite 之強制規範**。

---

## 🔍 Spec 與專案實作成果落差盤點表 (Implementation Status & Gap Analysis)

> **核對結論**：所有模組之「目前實作現況 (As-Is)」與「目標規格狀態 (To-Be)」已 **100% 同步吻合（零落差）**。

| 模組 / 項目 | 目前實作現況 (As-Is Reality) | 目標規格狀態 (To-Be Target) | 狀態標記 | 對應開發計畫 |
| :--- | :--- | :--- | :--- | :--- |
| **本地開發伺服器** | 已建立 `server.js` (v1.4 紅隊加固版：含 `realpath.native` 二次黑名單驗證、301 Redirect 路徑正規化、`.webmanifest`/`.yml`/`.webp` MIME 與 `jpn-lyricbook/data/` 阻擋)、`start-server.ps1/.bat`、`stop-server.ps1/.bat` | 本地 `127.0.0.1:8080` 預覽與健康檢查 `/__health` | ✅ **已實作完成** | [plan_personal_ledger_mvp.md](../dev/plan_personal_ledger_mvp.md) |
| **文件與治理架構** | 已建立 `doc/spec/`、`doc/dev/`、`DESIGN.md`（含 4.3 手機優先 PWA 儀表板設計原則）、`AGENTS.md` | 計畫先行、完工回寫 Spec、README 同步更新 | ✅ **已實作完成** | [plan_personal_ledger_ui_revamp.md](../dev/plan_personal_ledger_ui_revamp.md) |
| **主入口首頁與共用核心** | 已建立 `index.html` (含 `?v=2.2` 防快取與三金鑰保險箱)、`data/tools.json` (7 張工具卡片)、`assets/css/dashboard.css`、`assets/js/portal.js`、`assets/js/vault.js`、`assets/js/gemini-models.js`、`assets/icons/` (全套 11 款 v2.2 `card-svg`、`ios-svg` 與 `180/512px` PNG) | 深藍專業儀表板首頁 + 上白下滿版灰兩截式緊湊卡片 + Material Design 3 分層向量卡片 Icon 與全站 11 頁滿版 iOS 主畫面 Logo／Favicon + 集中式 BYOK 金鑰保險箱 (`gemini_api_key`、`github_ledger_token`、`github_sync_token`) + 全站 Gemini 模型集中註冊表 (`SuGeminiModels`) | ✅ **已實作完成** | [plan_trip_planner_cloud_sync.md](../dev/plan_trip_planner_cloud_sync.md) |
| **工具 1：行程規劃板** | 位於 `trip-planner/index.html` (v6.1) 與 `template-london-35-v4.xlsx`，舊版已歸檔於 `trip-planner/_archive/` | `trip-planner/` 標準化結構（首頁卡片點擊開啟新分頁）；串接 `vault.js` 自動沿用 `github_sync_token` 與個人私有倉儲 `su-private-data` (`trip-planner/trips/<id>.json`) 雙向自動同步（2 秒防抖上雲、SHA 差異拉取、雙端衝突自動備份、可選同步刪雲端、一鍵備份既有本機行程、示範行程不主動上傳），並完成跨模型紅隊 DOM XSS 與分享連結消毒加固 | ✅ **已實作完成** | [plan_trip_planner_cloud_sync.md](../dev/plan_trip_planner_cloud_sync.md) |
| **工具 2：旅費記帳 (PWA)** | 位於 `trip-expense/index.html`、`manifest.webmanifest`、`exceljs.min.js`（按需載入）、`template.xlsx`、`README.md` | 深藍儀表板風＋Material Icons、明細卡片右下角迴紋針附件圖示、單一去重旅行專案清單、明細升降冪排序（時間／金額／類型）、串接 `vault.js` 與 `gemini-models.js`（預設 `gemini-helium`）、改存個人私有倉儲 `su-private-data` 同步帳務與 `1024px/Q0.78` 清晰收據原圖（結案一併清雲端收據）及雙分頁含圖超連結 Excel 匯出 | ✅ **已實作完成** | [plan_trip_expense_v2_private_photos_and_ux.md](../dev/plan_trip_expense_v2_private_photos_and_ux.md) |
| **工具 3：個人日常記帳 (PWA)** | 位於 `personal-ledger/index.html`、`app.css`、`app.js`、`manifest.webmanifest`、`vendor/jsQR.min.js`、`github-action-template/fetch-invoice-lottery.yml`、PWA 圖示（防快取 `?v=1.10.0`） | 遵循 `DESIGN.md` 4.3 清爽單欄儀表板（720px）、合併式頂部導覽卡（月份＋1個月/2個月/半年/1年）、清爽 `內帳 / 外帳` 切換、10 類可編修分類獨立預設內外帳與專屬代表色、3 顆等寬功能鈕、底部懸浮「拍發票」FAB（5 張批次連拍→`jsQR`＋集中式 `gemini-models.js` 預設 `gemini-helium` 拆卡核對，生活用品優先歸類「禮品」與明確付款方式判讀）、Bottom Sheet 手動新增／跨月安全編輯／對獎（本地智慧解析優先＋僅顯示中獎發票）／分類編修／設定、私有 Repo 同步（1280px/Q0.8 憑證原圖＋500MB 提醒）及 ExcelJS 單檔雙分頁點擊放大原圖匯出 | ✅ **已實作完成** | [plan_gemini_models_unification.md](../dev/plan_gemini_models_unification.md) |
| **工具 4：語言學習中心（含日文歌詞對讀簿）** | 位於 `learning-language/index.html` + `topics.json`（3 主題），連結 `../jpn-lyricbook/`、`japanese.html` 與 `english.html`；`jpn-lyricbook/` 為免編譯純前端（`index.html`、`app.css`、`byok-shim.js`、`app.js`、`vendor/`） | 主頁點擊原頁進入次主題頁；次主題卡點擊開新分頁；`jpn-lyricbook` 採嚴格 CSP (`script-src 'self'`)、串接 `vault.js` 與 `gemini-models.js`（歌詞翻譯解析預設 `gemini-4-neon`、查單字造句預設 `gemini-helium`）及 GitHub Private Repo (`lyrics-data`) 跨裝置同步 | ✅ **已實作完成** | [plan_gemini_models_unification.md](../dev/plan_gemini_models_unification.md) |
| **工具 5：純淨網頁列印** | 位於 `web-print/index.html`，活文件 `guide.html` 與 `history.html` 均保留在 `web-print/` 主目錄 | `web-print/` 標準化結構（首頁卡片點擊開啟新分頁）、活文件保留於第一層目錄且工具內建頂部導覽 | ✅ **已實作完成** | [plan_portal_initial_setup.md](../dev/plan_portal_initial_setup.md) |
| **工具 6：智能發票報帳辨識** | 位於 `invoice-scanner/index.html` | 深藍專業儀表板視覺、Google Material Icons、串接 `vault.js` 與 `gemini-models.js`（預設 `gemini-helium`、思考模型 `thought` 濾除）、`x-goog-api-key` Header 傳遞與 DOM XSS 跳脫 | ✅ **已實作完成** | [plan_gemini_models_unification.md](../dev/plan_gemini_models_unification.md) |
| **工具 7：影印機計數清單擷取** | 位於 `copier-counter/index.html` | 深藍專業儀表板視覺、Google Material Icons、串接 `vault.js` 與 `gemini-models.js`（預設 `gemini-helium`、思考模型 `thought` 濾除）、`x-goog-api-key` Header 傳遞與 DOM XSS 跳脫 | ✅ **已實作完成** | [plan_gemini_models_unification.md](../dev/plan_gemini_models_unification.md) |
| **AI Skill 規範檔** | 位於 `_skills/gemini-code-1795498926267.md` | 獨立收納至根目錄 `_skills/` | ✅ **已實作完成** | [plan_portal_initial_setup.md](../dev/plan_portal_initial_setup.md) |
