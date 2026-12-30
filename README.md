# 🛠️ 蘇的工具箱 / SU's TOOLBOX

個人與家庭跨平台 Web 小工具入口平台。採用 **深藍專業儀表板風（Navy Professional Dashboard）** 與 **Google Material Symbols Outlined** 圖示系統，結合本地零相依安全開發伺服器、嚴謹的文件治理（`doc/spec` & `doc/dev`）、BYOK 本地金鑰保險箱與 Git 發布前強制資安審查機制。

- **官方品牌連結**：[S2 Design (https://s2design.com.tw/)](https://s2design.com.tw/)
- **設計規範**：[DESIGN.md](DESIGN.md)
- **AI 協作與資安準則**：[AGENTS.md](AGENTS.md)
- **系統規格書總覽**：[doc/spec/00_overview.md](doc/spec/00_overview.md)
- **開發計畫紀錄**：[doc/dev/plan_portal_initial_setup.md](doc/dev/plan_portal_initial_setup.md)、[doc/dev/plan_card_layout_refinement.md](doc/dev/plan_card_layout_refinement.md)、[doc/dev/plan_ai_ocr_tools_integration.md](doc/dev/plan_ai_ocr_tools_integration.md)、[doc/dev/plan_trip_expense_integration.md](doc/dev/plan_trip_expense_integration.md)、[doc/dev/plan_trip_expense_cloud_sync.md](doc/dev/plan_trip_expense_cloud_sync.md)、[doc/dev/plan_jpn_lyricbook_integration.md](doc/dev/plan_jpn_lyricbook_integration.md)、[doc/dev/plan_personal_ledger_architecture.md](doc/dev/plan_personal_ledger_architecture.md)、[doc/dev/plan_personal_ledger_mvp.md](doc/dev/plan_personal_ledger_mvp.md)、[doc/dev/plan_personal_ledger_ui_revamp.md](doc/dev/plan_personal_ledger_ui_revamp.md)、[doc/dev/plan_personal_ledger_v18_enhancements.md](doc/dev/plan_personal_ledger_v18_enhancements.md)、[doc/dev/plan_personal_ledger_v19_ui_polish.md](doc/dev/plan_personal_ledger_v19_ui_polish.md)、[doc/dev/plan_gemini_models_unification.md](doc/dev/plan_gemini_models_unification.md)、[doc/dev/plan_trip_expense_row_attachment_icon.md](doc/dev/plan_trip_expense_row_attachment_icon.md)、[doc/dev/plan_trip_expense_v2_private_photos_and_ux.md](doc/dev/plan_trip_expense_v2_private_photos_and_ux.md)、[doc/dev/plan_trip_planner_cloud_sync.md](doc/dev/plan_trip_planner_cloud_sync.md)

---

## 🚀 本地伺服器快速啟停 (Local Dev Server)

本專案內建經紅隊資安加固的零相依 Node.js 本地伺服器（嚴格綁定本機 `http://127.0.0.1:8080/`）：

### 方式 A：PowerShell 指令啟停
```powershell
# 啟動本地伺服器（加 -OpenBrowser 可自動開啟瀏覽器）
.\start-server.ps1

# 關閉本地伺服器
.\stop-server.ps1
```

### 方式 B：Windows 檔案總管雙擊啟停
- 雙擊 **`start-server.bat`**：背景啟動伺服器並自動開啟瀏覽器預覽 `http://127.0.0.1:8080/`。
- 雙擊 **`stop-server.bat`**：安全關閉背景伺服器並清理暫存 PID。

---

## 🧰 工具箱收錄清單 (Tools Inventory)

| 卡片名稱 | 標準路徑 | 版本 / 類型 | 開啟方式 | Google Icon | 功能簡介與活文件連結 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **蘇的工具箱 (主入口)** | [`/index.html`](index.html) | `v1.6.0` | 主頁面 | `home_repair_service` | 跨平台緊湊工具卡片總覽（7 張工具卡）、分類篩選、即時搜尋、右上角 S2 Design 官網連結與 BYOK 三金鑰保險箱（設定檔：[`data/tools.json`](data/tools.json)） |
| **行程規劃板** | [`/trip-planner/`](trip-planner/index.html) | `v6.1` | **新分頁** | `map` | 多日行程排程、Leaflet 互動地圖、QR Code 分享與個人私有倉儲 (`su-private-data`) 跨裝置自動雙向同步（連動 `vault.js`）。目錄內含樣板：[`template-london-35-v4.xlsx`](trip-planner/template-london-35-v4.xlsx) |
| **旅費記帳** | [`/trip-expense/`](trip-expense/index.html) | `BYOK AI` | **新分頁** | `account_balance_wallet` | 手機優先的旅遊記帳 PWA，支援多張收據拍照由集中式 Gemini AI 拆卡辨識、個人私有倉儲 (`su-private-data`) 跨裝置同步帳務與 `1024px` 清晰收據原圖、單一去重行程清單、明細升降冪排序、匯出雙分頁含收據照片 Excel 與結案一併清理雲端資料及照片 |
| **個人日常記帳** | [`/personal-ledger/`](personal-ledger/index.html) | `BYOK PWA` | **新分頁** | `savings` | 日常與執行業務記帳 PWA，支援合併式多區間導覽（1個月／2個月／半年／1年）、清爽 `內帳 / 外帳` 切換、10 類可編修分類獨立預設內外帳與專屬配色、本地 `jsQR` ＋ Gemini AI 批次「拍發票」拆卡、財政部對獎（本地智慧解析優先＋僅列中獎發票）、私有 Repo 同步（1280px/Q0.8 憑證與 500MB 容量提醒）與單檔雙分頁點擊放大原圖 Excel 匯出 |
| **語言學習中心** | [`/learning-language/`](learning-language/index.html) | `3 主題` | **原頁面** (次主題卡開新分頁) | `translate` | 次主題入口頁（設定檔：[`learning-language/topics.json`](learning-language/topics.json)），內含三張開啟新分頁之主題卡：<br/>• [日文歌詞對讀簿 (`../jpn-lyricbook/`)](jpn-lyricbook/index.html) — BYOK Gemini AI 歌詞分詞、假名、羅馬拼音、詞性、生字簿 N5 例句與 Private Repo 同步<br/>• [冬季旅遊日文實戰手冊 (`japanese.html`)](learning-language/japanese.html)<br/>• [美東旅遊英文實戰手冊 (`english.html`)](learning-language/english.html) |
| **純淨網頁列印** | [`/web-print/`](web-print/index.html) | `v2.2` | **新分頁** | `print` | 多通道正文擷取、1:1 A4 分頁格線模擬與無干擾列印。工具頂部內建活文件導覽按鈕（保留於主目錄）：<br/>• [互動操作說明 (`guide.html`)](web-print/guide.html)<br/>• [版本演進日誌 (`history.html`)](web-print/history.html) |
| **智能發票報帳辨識** | [`/invoice-scanner/`](invoice-scanner/index.html) | `BYOK AI` | **新分頁** | `receipt_long` | 台灣電子發票 QR Code 本地條碼直讀結合 Gemini AI 店名與報帳分類辨識，支援單筆編輯與一鍵匯出 Excel 報帳表（連動 `vault.js` 金鑰保險箱） |
| **影印機計數清單擷取** | [`/copier-counter/`](copier-counter/index.html) | `BYOK AI` | **新分頁** | `document_scanner` | 批次上傳事務機計數清單照片，透過 Gemini AI 自動擷取右上角日期與黑白/全彩讀數，一鍵複製貼入 Excel（連動 `vault.js` 金鑰保險箱） |

---

## ➕ 如何擴充新工具或新語言主題？

1. **新增第一層工具卡片**：
   - 先於 `doc/dev/plan_<功能名稱>.md` 建立計畫。
   - 在根目錄建立英文 `kebab-case` 資料夾（如 `expense-splitter/`），主檔命名為 `index.html`（若有手冊或歷史紀錄則命名為 `guide.html`、`history.html` 並留在該工具第一層目錄）。
   - 於 [`data/tools.json`](data/tools.json) 的 `tools` 陣列新增一筆設定（圖示名稱從 [Google Material Symbols](https://fonts.google.com/icons) 選用）。
   - 若屬於 **BYOK AI 工具**：強制串接共用 `assets/js/vault.js`（金鑰保險箱）與 `assets/js/gemini-models.js`（全站 Gemini 模型集中註冊表），嚴禁子頁面自建金鑰輸入框或硬編碼模型選單。
   - 完工後同步回寫 `doc/spec/` 與本 `README.md`。
2. **在「語言學習中心」新增次主題卡片**：
   - 將新語言手冊 HTML 放入 `learning-language/`（如 `korean.html`）。
   - 於 [`learning-language/topics.json`](learning-language/topics.json) 的 `topics` 陣列新增一筆主題卡片設定，並同步更新本 `README.md`。
3. **若未來工具需要後端資料庫**：
   - 依據 [AGENTS.md 規則三](AGENTS.md)，**強制先開立新的 Git 分支**（如 `git checkout -b feat/sqlite-<功能>`），並**統一採用 SQLite**。

---

## 📂 專案目錄樹 (Directory Tree)

```text
tools/
├── index.html                          # 【主入口首頁】蘇的工具箱 / SU's TOOLBOX
├── assets/                             # 全站共用靜態資源
│   ├── css/
│   │   └── dashboard.css               # 深藍專業儀表板共用樣式表
│   ├── icons/                          # ★ 全套 11 款 v2.2 圖示與 iOS 主畫面 Logo 設計系統
│   │   ├── card-svg/                   # 11 支 48×48 Material Design 3 分層純向量卡片 SVG
│   │   ├── ios-svg/                    # 11 支 180×180 滿版向量原始檔
│   │   └── sutools-*-{180,512}.png     # 22 張 180×180 iOS 主畫面滿版圖示與 512×512 Favicon/PWA 圖示
│   └── js/
│       ├── portal.js                   # 資料驅動卡片渲染、白名單 SVG 圖示、分類篩選與搜尋引擎 (Zero-innerHTML)
│       ├── vault.js                    # 本地 API Key 保險箱模組 (BYOK 資安防護)
│       └── gemini-models.js            # 全站共用 Gemini 模型集中管理註冊表（單一真相來源＋自動遷移＋思考濾除）
├── data/
│   └── tools.json                      # 【主入口註冊表】首頁所有工具卡片設定
├── _skills/                            # 【AI Skills 與開發提示詞專區】
│   └── gemini-code-1795498926267.md
├── trip-planner/                       # 【工具 1】行程規劃板
│   ├── index.html                      # 主程式 (v6.1，含私有倉儲跨裝置自動同步)
│   ├── template-london-35-v4.xlsx      # 倫敦 35 點匯入樣板
│   └── _archive/                       # 歷史舊版備份區 (v4, v5, v6)
├── trip-expense/                       # 【工具 2】旅費記帳 PWA (BYOK Gemini AI + 離線 ExcelJS)
│   ├── index.html                      # 主程式 (深藍儀表板風 + 連動 vault.js)
│   ├── exceljs.min.js                  # 按需動態載入之 ExcelJS (含 exceljs-LICENSE.txt)
│   ├── template.xlsx                   # 旅費統計預設匯出範本
│   ├── manifest.webmanifest            # PWA 主畫面安裝設定與圖示 (icon-*.png)
│   └── README.md                       # 使用操作說明
├── personal-ledger/                    # 【工具 3】個人日常記帳 PWA (BYOK AI + Private Repo 按月同步)
│   ├── index.html                      # 主程式 (深藍儀表板風、多區間內外帳、發票對獎、零 inline onclick)
│   ├── app.css                         # 清爽單欄 720px PWA 樣式表 (全圓角膠囊、底部懸浮拍發票 FAB、Bottom Sheet)
│   ├── app.js                          # 核心引擎 (IndexedDB、Mutex 同步鎖、對獎智慧解析、雙分頁超連結 Excel)
│   ├── manifest.webmanifest            # PWA 主畫面安裝設定與深藍記帳圖示 (icon-*.png)
│   ├── vendor/jsQR.min.js              # 本地離線台灣電子發票 QR Code 解析庫
│   └── github-action-template/         # 選配單數月 25 日自動抓取財政部開獎號碼排程範本
│       └── fetch-invoice-lottery.yml
├── learning-language/                  # 【工具 4】語言學習中心
│   ├── index.html                      # ★ 次主題選擇入口頁
│   ├── topics.json                     # ★ 次主題卡片設定檔 (3 主題)
│   ├── japanese.html                   # 冬季旅遊日文實戰手冊
│   └── english.html                    # 美東旅遊英文實戰手冊
├── jpn-lyricbook/                      # 【語言學習次主題】日文歌詞對讀簿 (BYOK Gemini AI + Private Repo)
│   ├── index.html                      # 主程式 (深藍儀表板頂部列 + 嚴格 CSP)
│   ├── app.css                         # 獨立樣式表 (保留日文排版紙張與暗黑模式)
│   ├── byok-shim.js                    # 串接 vault.js (Gemini 4 + GitHub Private Repo 同步層)
│   ├── app.js                          # 歌詞對讀、生字簿、默寫、PDF/HTML/CSV 輸出主引擎
│   ├── vendor/                         # 本地離線 PDF 套件 (html2canvas.min.js, jspdf.umd.min.js)
│   └── README.md                       # 使用與設定說明（註：本機 data/ 備份已由 .gitignore 排除）
├── web-print/                          # 【工具 4】純淨網頁列印
│   ├── index.html                      # 主程式 (v2.2)
│   ├── guide.html                      # ★ 互動操作手冊 (活文件，保留於主目錄)
│   └── history.html                    # ★ 版本演進日誌 (活文件，保留於主目錄)
├── invoice-scanner/                    # 【工具 5】智能發票報帳辨識 (BYOK Gemini AI + QR 直讀)
│   └── index.html
├── copier-counter/                     # 【工具 6】影印機計數清單擷取 (BYOK Gemini AI 批次擷取)
│   └── index.html
├── doc/
│   ├── spec/                           # 【正式規格書】(分章節撰寫，跨電腦無縫接續基準)
│   │   ├── 00_overview.md
│   │   ├── 01_architecture_and_naming.md
│   │   ├── 02_portal_and_ui_design.md
│   │   ├── 03_security_and_release_gate.md
│   │   └── 04_workflow_and_database_policy.md
│   └── dev/                            # 【開發計畫區】(plan_<功能名稱>.md)
│       ├── plan_portal_initial_setup.md
│       ├── plan_card_layout_refinement.md
│       ├── plan_ai_ocr_tools_integration.md
│       ├── plan_trip_expense_integration.md
│       ├── plan_trip_expense_cloud_sync.md
│       ├── plan_jpn_lyricbook_integration.md
│       ├── plan_personal_ledger_architecture.md
│       ├── plan_personal_ledger_mvp.md
│       ├── plan_personal_ledger_ui_revamp.md
│       ├── plan_personal_ledger_v18_enhancements.md
│       ├── plan_personal_ledger_v19_ui_polish.md
│       ├── plan_gemini_models_unification.md
│       ├── plan_trip_expense_row_attachment_icon.md
│       ├── plan_trip_expense_v2_private_photos_and_ux.md
│       └── plan_trip_planner_cloud_sync.md
├── server.js                           # 本地安全開發伺服器 (Node.js 127.0.0.1:8080)
├── start-server.ps1 / start-server.bat # 啟動伺服器腳本
├── stop-server.ps1  / stop-server.bat  # 關閉伺服器腳本
├── DESIGN.md                           # 視覺、圖示與系統架構設計規範
├── AGENTS.md                           # AI 代理開發、SQLite 分支與 Git 資安審查最高準則
├── .gitignore                          # Git 機密與暫存檔過濾清單
└── README.md                           # 專案總覽與操作手冊（每次異動強制同步更新）
```

---

## 📝 更新日誌 (Changelog)

- **2026-12-30 (v1.13.1)**：
  - **iOS 主畫面獨立 App（Standalone）金鑰保險箱原地設定與同視窗導覽升級**：
    1. **共用 `vault.js` v1.3 內建原生 `<dialog>` 原地彈窗**：解決 iOS 系統隔離 Chrome／Safari 與主畫面獨立 App 儲存空間的限制，於任何子工具（日常記帳、旅費記帳、行程規劃、日文歌詞、發票報帳、影印計數）點擊金鑰按鈕即可原地設定並即時廣播更新狀態（Standalone 模式自動預設「Local 本機記憶」），不跳離 App；全程純 DOM API（零 `innerHTML`），100% 相容 `jpn-lyricbook` 嚴格 CSP。
    2. **主畫面工具箱同視窗切換**：於 `portal.js` 偵測 Standalone 獨立模式時，站內工具卡片自動改採同視窗導覽（外部連結維持新分頁＋`noopener noreferrer`），只釘選一顆「蘇的工具箱」也能全站共用同一份金鑰。
    3. **跨模型（Flash）紅隊審查修補**：補齊 `trip-expense` 原地存完 Token 後自動拉取雲端與重繪已開啟彈窗、`vault.js` 按 `Esc` 關閉即時清空輸入框、`jpn-lyricbook` 連線視窗即時刷新與 `personal-ledger` 更換新 Token 自動同步。
- **2026-12-30 (v1.13.0)**：
  - **全站 v2.2 Material Design 3 圖示與 iOS 主畫面 Logo 系統全面升級**：
    1. **統一收納全套 11 款視覺資產 (`assets/icons/`)**：匯入 11 支 48×48 卡片純向量 SVG（`card-svg/`）、11 支 180×180 原始向量檔（`ios-svg/`）與 22 張滿版無透明角 `180×180`／`512×512` PNG。
    2. **首頁與語言學習中心全面換裝**：更新 `index.html`、`learning-language/index.html` 頂欄品牌 Logo、`data/tools.json`、`learning-language/topics.json`（含協調卡片強調色）、`assets/js/portal.js`（新增嚴格白名單 `isSafeIconSvg()` 以 `<img>` 安全渲染，零 `innerHTML`）與 `assets/css/dashboard.css`。
    3. **全站 13 頁 iOS 主畫面 Logo、Favicon 與 PWA Manifest 一次補齊**：為所有 11 個主入口／工具頁（及 `web-print` 2 支活文件）加上 `apple-touch-icon`（`180×180` `?v=2.2` 防快取）、`icon`（`512×512`）、`apple-mobile-web-app-title` 與 `theme-color`，並同步更新 `personal-ledger`、`trip-expense` 之 `manifest.webmanifest` 與相容舊圖檔（含 `192×192`）。
    4. **全站 61/61 靜態資源實測與跨模型（Flash）紅隊審查**：0 Blocker / 0 Medium，22 支 SVG 零腳本與外部連線風險。
- **2026-12-30 (v1.12.0)**：
  - **「行程規劃板 (`trip-planner` v6.1)」跨裝置私有雲雙向同步**（詳見 [`doc/dev/plan_trip_planner_cloud_sync.md`](doc/dev/plan_trip_planner_cloud_sync.md)）：
    1. **零重複設定**：引入 `assets/js/vault.js`，自動沿用首頁金鑰保險箱之 `github_sync_token`（並備援 `github_ledger_token`），子頁面零明文金鑰輸入框。
    2. **一趟行程一檔隔離於私有倉儲**：存放於 `chipa-su/su-private-data`（`trip-planner/trips/<tripId>.json`），每次同步強制驗證 `private === true`（具 60 秒 TTL 重驗），多趟行程互不干擾。
    3. **自動雙向同步＋頂欄同步視窗**：開頁依 GitHub SHA 差異高效拉取、編輯或於手機「今天模式」勾選待辦後 2 秒防抖背景上雲、支援離線暫存與連網補傳；未改過的預設示範行程與空白行程不主動上傳，既有本機舊行程提供「一鍵全部上傳」備份提示。
    4. **防誤刪復活與衝突零遺失**：刪除已同步行程時可勾選「同時刪除雲端備份」（支援離線補刪佇列）；雙端同時修改且遠端較新時自動保留本機版本為 `（本機衝突備份）`。
    5. **跨模型（Flash）紅隊審計全數修補**：補齊 `normalizeNotes` ID 白名單、`data-nid` 與列印 `pChip` HTML 跳脫、分享連結 `readHashPayload` 完整消毒、`syncDlg` 開啟時即時刷新不脫鉤、非同步 `fetchCloudTrip` 後二次檢查防刪除復活與編輯覆蓋，以及 `Object.prototype` 鍵名防護。
- **2026-12-29 (v1.11.0)**：
  - **「旅費記帳 (`trip-expense`)」4 大實戰升級**（詳見 [`doc/dev/plan_trip_expense_v2_private_photos_and_ux.md`](doc/dev/plan_trip_expense_v2_private_photos_and_ux.md)）：
    1. **私有倉儲清晰收據同步（`1024px / Q0.78`）**：將雲端同步遷移至個人私有倉儲 **`chipa-su/su-private-data`**（自動沿用 `github_sync_token`、上傳前強制驗證 `private === true`），收據附件以清晰可讀的 `1024px / Q0.78` 存於本機 IndexedDB 並獨立同步至私有倉儲，手機與電腦端點右下角迴紋針皆可檢視清晰原圖，刪單或結案刪除雲端時自動連同收據一併徹底清除。
    2. **專案結案匯出連同收據照片一起匯出（單檔雙分頁雙向超連結）**：匯出 Excel 前自動從本機與私有雲端備齊所有收據附件，於明細表最右側加入原生 `HYPERLINK` 超連結欄（`📎 點此檢視收據`）並新增第 2 分頁《收據附件》嵌入等比例原圖與 `↩ 返回明細`，同時相容預設與自訂 `template.xlsx` 範本。
    3. **明細支援排序**：新增 `時間`、`金額`（折合台幣）、`類型` 圓角排序列，支援升冪／降冪切換。
    4. **單一去重行程清單**：將「本機專案」與「雲端行程」以 ID 去重合併為單一清單，標示 `☁️ 已同步`／`☁️ 雲端`／`僅本機`／`☁️ 雲端已移除`，消除重複顯示。
    5. **跨模型（Flash）紅隊審計與全數修補**：補齊全表 Excel Formula Injection 與雙引號跳脫、跨專案 `photoPath` 歸屬把關、連點重入鎖、背景上傳與刪單競態保護、離線補刪遠端照片與自訂範本邊界相容。
- **2026-12-29 (v1.10.1)**：
  - **「旅費記帳 (`trip-expense`)」明細卡片附件圖示調整**（詳見 [`doc/dev/plan_trip_expense_row_attachment_icon.md`](doc/dev/plan_trip_expense_row_attachment_icon.md)）：取消明細卡片最左端單據縮圖，改為於卡片右下角顯示迴紋針圖示 (`attach_file`) 表示有影像附件，並支援點擊直接開啟頁內 Lightbox 預覽原圖。
- **2026-12-28 (v1.10.0)**：
  - **全站 Gemini 模型集中管理與最新世代全面升級**（詳見 [`doc/dev/plan_gemini_models_unification.md`](doc/dev/plan_gemini_models_unification.md)）：
    1. **建立全站單一真相來源 [`assets/js/gemini-models.js`](assets/js/gemini-models.js)**（`window.SuGeminiModels`）：日後 Google 發布或迭代 Gemini 模型，全站僅需修改此 1 檔即可同步更新 5 支 BYOK AI 工具。
    2. **全面升級最新 2026/12 官方模型清單**：`gemini-helium`（最新主力／取代 Hydrogen／含免費）、`gemini-4-neon`（進階深度推理／付費）、`gemini-4-carbon`（旗艦重度推理／付費）、`gemini-3.8-flash`（均衡高速／取代 2.5 Pro／含免費）、`gemini-3.5-flash-lite`（極速輕量／取代 2.5 Flash 系列／含免費），並內建舊版 `localStorage` 設定無痛自動遷移對照表。
    3. **日文歌詞對讀簿 (`jpn-lyricbook`) 雙層預設分離**：歌詞翻譯與結構解析主力模型預設採用進階模型 **`gemini-4-neon`**，查單字與 N5 例句快速模型預設採用高速主力 **`gemini-helium`**，並透過 `modelSchemaVer: 2` 一次性平滑升級舊版預設、完整保留使用者後續手動調整。
    4. **統一修補思考型模型回應解析與跨分頁同步**：5 支 BYOK 工具（`personal-ledger`、`trip-expense`、`jpn-lyricbook`、`invoice-scanner`、`copier-counter`）全面改用 `SuGeminiModels.extractResponseText()` 自動濾除 `thought: true` 段落（同步修補舊版 `invoice-scanner`、`copier-counter`、`trip-expense` 解析隱患），並完成跨模型（Flash）紅隊審計（0 Blocker）與全數 4 Medium / 4 Low 修補（防截斷草稿誤解析、降級載入失敗不覆寫使用者偏好、全站跨分頁選單同步與深色模式 `<option>` 配色保護）。
- **2026-12-10 (v1.9.1)**：
  - **「個人日常記帳 (`personal-ledger`)」AI 分類與付款方式辨識規則強化**（詳見 [`doc/dev/plan_personal_ledger_v19_ui_polish.md`](doc/dev/plan_personal_ledger_v19_ui_polish.md)）：
    1. 於 Gemini 收據辨識 Prompt 加入**生活用品歸類規則**：非外帳報帳範圍之日常／生活用品優先設定標籤為「**禮品**」。
    2. 強化**付款方式 (`account`) 視覺判讀規則**：明文化信用卡（VISA／Master／JCB／卡號末四碼／簽帳單）、行動支付（LINE Pay／街口／全支付／Apple Pay／悠遊付）、現金（收現／找零）與銀行轉帳關鍵字辨識，未標示時回落帳戶清單第一項，防快取版號升至 `?v=1.9.1`。
- **2026-12-10 (v1.9.0)**：
  - **「個人日常記帳 (`personal-ledger`)」畫質與 7 項介面細節微調**（詳見 [`doc/dev/plan_personal_ledger_v19_ui_polish.md`](doc/dev/plan_personal_ledger_v19_ui_polish.md)）：
    1. **憑證壓縮調整為 `1280px / JPEG 0.8`**：大幅減少單張照片體積、加速手機上傳並讓年度含圖 Excel 更輕快流暢，同步更新所有介面規格文案。
    2. **財政部對獎結果區只顯示中獎發票**：保留上方統計張數與獎金總計，下方明細僅呈獻中獎發票（全未中獎或未填號時顯示簡潔提示）。
    3. **精簡「內帳」按鈕文字**：移除「（全部）」括號，總覽切換與 Excel 匯出檔名統一呈現清爽的 `內帳 / 外帳`。
    4. **編輯／新增／核對卡恢復直覺 `內帳 / 外帳` 雙選分段切換**：取代「計入外帳」按鈕並保留手動覆寫不遭換分類蓋回之保護機制。
    5. **分類標籤點選呈現各分類專屬代表色**：未選取時於左側顯示專屬小圓點，點選後以該分類 `catColor()` 專屬代表色高亮呈現（經跨模型紅隊驗證零 CSS 注入與原型鏈風險）。
    6. **明細下方功能列等寬等高化並移除重複「財政部對獎」鈕**：整合為 3 欄等寬 `.action-grid`（`手動新增`、`匯出 Excel`、`Excel 嵌圖`）。
    7. **頂部月份切換與週期切換合併為單一 `.nav-card` 卡片**，防快取版號升至 `?v=1.9.0`；通過 21/21 回歸、Chrome Headless 零錯誤與跨模型（Flash）紅隊審查（0 Blocker / 0 Medium）。
- **2026-12-10 (v1.8.0)**：
  - **「個人日常記帳 (`personal-ledger`)」6 大實戰回饋強化**（詳見 [`doc/dev/plan_personal_ledger_v18_enhancements.md`](doc/dev/plan_personal_ledger_v18_enhancements.md)）：
    1. **財政部對獎智慧文字解析 ＋ 末 3～8 碼視覺化 ＋ 增開六獎（3 碼）**：升級為「本地智慧解析優先 ＋ Gemini AI 補強」，自動跳過標題文字、修復官網頭獎 `5碼+3碼`（含全形空白）斷開、排除金額／日期／雲端發票號碼，並新增增開六獎 3 碼支援與頭獎即時末 3 碼提示，同步強化 `fetch-invoice-lottery.yml`。
    2. **內帳＝全部帳務，符合規定才標記「外帳」**：主畫面總覽改為清爽 2 顆圓角切換（`內帳（全部）` ｜ `外帳`），明細與對獎清單僅於外帳掛橘色「外帳」膠囊；新增／編輯／核對卡改用「計入外帳」圓角開關，且 100% 向下相容既有雲端月帳 JSON。
    3. **預設 10 項支出分類調整與「每分類獨立預設內／外帳」**：預設分類更新為 `餐飲`、`禮品`、`課程`、`文具`、`印刷`、`加油`、`書籍`、`軟硬體`、`雜貨`、`其他`（其中 `餐飲`、`禮品`、`雜貨`、`其他` 預設內帳，其餘 6 項預設外帳）；「分類與帳戶編修」抽屜新增每分類一鍵切換 `預設外帳 / 預設內帳` 膠囊並同步至雲端 `ledger/config.json`（舊版未自訂預設分類自動無縫升級）。
    4. **多區間帳務檢視（1 個月 / 2 個月 / 半年 / 1 年）**：新增 4 顆圓角區間膠囊（2 個月對齊台灣發票雙月期），全面連動 KPI 總覽、分類小計、明細清單、搜尋與 Excel 匯出，並支援跨月編輯／刪帳／批次改名與序號防競態背景同步。
    5. **Excel 單檔雙分頁「點擊放大原圖」**：第 1 頁《帳務明細》保留等比例縮圖並新增原生 `HYPERLINK` 公式超連結 `🔍 點此放大原圖`，一鍵跳轉第 2 頁《憑證原圖》高解析等比例大圖（最寬 `560px`／最高 `720px`，分散多列不碰 Excel 409pt 上限），每張大圖旁附 `↩ 返回明細` 超連結，雙頁共用單份圖片不增肥檔案。
    6. **底部懸浮主按鈕精簡為「拍發票」**：簡化 FAB 與引導文案，防快取版號升至 `?v=1.8.0`；並完成跨模型（Flash）紅隊審計與全數修補（跨月編輯離線保護原圖不誤刪、對獎標題防錯位、Excel 原生公式連結、遮罩／ESC 尊重 `onClose`、手動覆寫外帳不遭換分類蓋回）。
- **2026-12-10 (v1.7.0)**：
  - **「個人日常記帳 (`personal-ledger`)」UI 全面革新並定案手機優先 PWA 設計原則**（詳見 [`doc/dev/plan_personal_ledger_ui_revamp.md`](doc/dev/plan_personal_ledger_ui_revamp.md) 與 [`DESIGN.md`](DESIGN.md) 第 4.3 節）：
    1. **修復啟動崩潰與跨分頁即時金鑰聯動**：修正 `sanitizeConfig(null)` 等時間戳消毒中 `Number(null) === 0` 誤判導致啟動拋錯的嚴重缺陷（全面改用 `toSafeTimestamp()`），並新增 `storage` / `focus` / `visibilitychange` 監聽器與頂部 Header 金鑰狀態膠囊（自動沿用 `github_sync_token` 或優先 `github_ledger_token`）。
    2. **清爽單欄儀表板與全圓角視覺**：比照 `trip-expense` 改為 `720px` 單欄清爽儀表板（打開先看本月總覽、彩色圓角分類小計與明細清單，不常駐長表單）；所有分類標籤、內／外帳徽章、篩選列與按鈕統一採全圓角膠囊 (`border-radius: 999px`)。
    3. **底部懸浮圓角拍照鈕（FAB）＋ 5 張批次拍攝與 AI 自動拆卡核對**：取消底部 4 格 Tab Bar，於螢幕正下方固定懸浮大圓角「拍發票／收據」按鈕；點擊跳出 5 格相片盤 Bottom Sheet（支援連拍與相簿複選最多 5 張），一鍵啟動本地 `jsQR` 直讀 ＋ Gemini AI 批次自動拆卡，辨識結果局部更新不中斷輸入焦點，並於確認後一次批次入帳與背景上傳 `1600px/Q0.8` 憑證原圖（`240px` 縮圖僅存本機 IndexedDB、不進雲端月帳 JSON）。
    4. **抽屜式按需操作（Bottom Sheet）**：手動新增、點明細編輯、財政部對獎、分類編修與同步設定皆採底部抽屜；檔案輸入框全面改為 iOS Safari 相容 `.sr-only-input` 並支援同圖重選，防快取版號升至 `?v=1.7.0`。
    5. **跨模型（Flash）紅隊審查與全數修補**：補齊批次送出／手動儲存防連點重入鎖、設定抽屜局部刷新防覆寫表單、編輯頁切入「編修分類」保留輸入與返回、背景抓圖 `sessionSeq` 防競態、搜尋框輸入焦點保護、以及雲端同步失敗明確拋錯。
- **2026-12-09 (v1.6.0)**：
  - **全新建置「個人日常記帳 (`personal-ledger`)」BYOK PWA 工具**（詳見 [`doc/dev/plan_personal_ledger_mvp.md`](doc/dev/plan_personal_ledger_mvp.md)）：
    1. 首頁金鑰保險箱支援**自動沿用既有 `github_sync_token`**（只需於原 Fine-grained PAT 多勾選 `su-private-data`；另保留選配獨立 `github_ledger_token` 覆寫），並於首頁註冊第 7 張緊湊卡片（分類：`生活理財`，圖示：`savings`，全站防快取升版至 `?v=1.6.1`）。
    2. 實作手機優先 PWA 記帳介面（深藍專業儀表板風＋手機底部導覽列），支援**內／外帳一鍵切換與獨立統計**、**可編修分類標籤**（預設 10 類：`公-餐飲`、`公-禮品`、`福-課程`、`文具`、`印刷`、`軟硬體`、`書籍`、`加油`、`雜貨`、`其他`，支援新增／改名／排序／刪除並跨裝置同步 `ledger/config.json`）。
    3. 實作**雙引擎發票一拍入帳**（本地化 `vendor/jsQR.min.js` 直讀台灣發票 QR Code ＋ Gemini AI 辨識店家與分類）與**憑證壓縮同步**（長邊 `1600px`、JPEG `0.8`，獨立存於 `ledger/YYYY/receipts/YYYY-MM/<id>.jpg`），並內建 **私有 Repo 空間 ≥ 500 MB 自動提醒開新 Repo** 監控條。
    4. 實作**財政部統一發票對獎專區**：支援「手動輸入 ＋ 貼文字／傳截圖由 Gemini AI 自動填號 ＋ 財政部當期開獎頁直連（`ETW183W2_<民國年><單數月>/`）」三合一填號，隨附單數月 25 日自動抓號 GitHub Actions 範本 (`fetch-invoice-lottery.yml`)，並依執行業務實務讓含統編發票完整參與對獎與獎金計算。
    5. 實作 **ExcelJS 內嵌憑證照片匯出**（按需載入 `../trip-expense/exceljs.min.js`，依內／外帳篩選匯出 `.xlsx` 並內嵌收據縮圖＋防 Formula Injection）。
    6. 完成**跨模型（Flash）紅隊資安審計與全數修復**：強化 Promise Mutex 排隊同步鎖與 TOCTOU 競態防護、消除無異動重複 Commit、跨月編輯配發新 ID 防 Tombstone 毒化、刪帳／刪圖同步清理遠端 `.jpg`、`jsQR.min.js` 本地化去 CDN 風險、強化 `server.js` 301 Redirect 正規化與 `portal.js` URL 檢核。
- **2026-12-09 (v1.5.0)**：
  - **正式整合「日文歌詞對讀簿 (`jpn-lyricbook`)」BYOK Gemini AI 教學應用**（詳見 [`doc/dev/plan_jpn_lyricbook_integration.md`](doc/dev/plan_jpn_lyricbook_integration.md)）：
    1. 收錄於「語言學習中心 ([`learning-language/topics.json`](learning-language/topics.json))」成為第 3 張次主題卡片（Icon：`lyrics`），首頁語言學習中心卡片同步更新為 `3 主題`；全站靜態資源防快取升級至 `?v=1.5.0`。
    2. 全面改接 **Google Gemini REST API**（HTTP Header `x-goog-api-key`、支援 `gemini-4-hydrogen` / `gemini-4-neon` / `2.5` 系列雙層主力＋快速模型、自動濾除思考模型 `thought` 段落與 429/503 退避重試）。
    3. 全面連動首頁集中式 `assets/js/vault.js` 金鑰保險箱，共用 `gemini_api_key` 與 `github_sync_token`（於 Fine-grained PAT 複選 `sutools` 與私人 `lyrics-data` Private Repo），移除子頁面明文金鑰輸入框與舊版殘留金鑰。
    4. 重構為免編譯純前端架構（`index.html`、`app.css`、`byok-shim.js`、`app.js`、`vendor/`），頁面套用嚴格 CSP（`script-src 'self'` 零內嵌腳本）、頂部對齊深藍專業儀表板與 Material Symbols Outlined、內部完整保留優雅日文閱讀紙張與暗黑模式、並新增「立即列印本頁」功能。
    5. 資安加固：將商業版權歌詞備份路徑 `jpn-lyricbook/data/` 加入 `.gitignore` 與 `server.js` HTTP 403 黑名單；`server.js` 升級 `fs.realpath.native` 二次黑名單驗證；完成跨模型（Flash）紅隊審查（0 Blocker）並全數修補併發快取鎖、ReDoS 防護與 CSV 公式注入保護。
- **2026-12-07 (v1.4.0)**：
  - **新增「旅費記帳 (`trip-expense`)」GitHub Repo 跨裝置雲端同步與結案清理功能**（詳見 [`doc/dev/plan_trip_expense_cloud_sync.md`](doc/dev/plan_trip_expense_cloud_sync.md)）：
    1. 首頁金鑰保險箱擴充支援 `github_sync_token`（Fine-grained PAT，權限僅限 `sutools` 單一 Repo 之 Contents 讀寫），並於選擇金鑰類型時動態切換申請連結與指引。
    2. `trip-expense` 透過 GitHub REST API 將專案同步至本 Repo 的獨立資料分支 **`trip-expense-data`**（路徑 `projects/<id>.json`），不干擾 `main` 程式碼分支與 GitHub Pages 重建；匯入 Excel 與新增／修改收據皆會自動同步，且採 `row.id` + `deletedIds` 智慧合併與 409 衝突自動重試（僅上傳文字帳務、不上傳收據照片，完整保留本機縮圖）。
    3. 行程結束後可一鍵拉取最新版、匯出 `.xlsx` 下載回電腦，並透過「**刪除雲端這份資料**」將已完成行程從雲端分支徹底清除（可選僅刪雲端或雲端＋本機一併移除）。
- **2026-12-07 (v1.3.0)**：
  - **正式整合「旅費記帳 (`trip-expense`)」BYOK AI PWA 工具**（詳見 [`doc/dev/plan_trip_expense_integration.md`](doc/dev/plan_trip_expense_integration.md)）：
    1. 將原 `trip-expense-app/` 簡化更名為 [`trip-expense/`](trip-expense/index.html)，並於首頁註冊第 6 張緊湊卡片（分類：`旅遊出行`，圖示：`account_balance_wallet`）。
    2. 全面修補資安弱點：Gemini API Key 改以 `x-goog-api-key` HTTP Header 傳送（移除 URL `?key=`）、消除所有 inline `onclick` 拼接改用頂層事件委派防 DOM XSS、縮圖驗證 `data:image/` 前綴、原圖預覽改用頁內安全 Lightbox、移除 `README.md` 私有部署資訊。
    3. 統一串接首頁 `assets/js/vault.js` 金鑰保險箱跨分頁自動連動，全站三支 Gemini AI 工具同步新增最新 **`gemini-4-hydrogen`** 與 **`gemini-4-neon`** 模型選項；並完成辨識卡片局部更新、`exceljs.min.js` 按需動態載入與 `server.js` `.webmanifest` MIME 支援。
- **2026-11-25 (v1.2.0)**：
  - **新增兩項 BYOK Gemini AI 辨識工具**（詳見 [`doc/dev/plan_ai_ocr_tools_integration.md`](doc/dev/plan_ai_ocr_tools_integration.md)）：
    1. 新增 [`invoice-scanner/index.html`](invoice-scanner/index.html)（**智能發票報帳辨識**）與 [`copier-counter/index.html`](copier-counter/index.html)（**影印機計數清單擷取**），並在首頁註冊兩張獨立緊湊卡片（分類：`AI 辨識`）。
    2. 兩項工具全面統一為 **深藍專業儀表板風（Navy Professional Dashboard）** 與 **Google Material Symbols Outlined** 圖示系統。
    3. 完成 4 道資安加固：打通 `assets/js/vault.js` 全站金鑰保險箱（支援 Session 暫存與 Local 記憶互通）、Gemini API Key 改由 `x-goog-api-key` HTTP Header 傳送（不暴露於 URL）、全欄位 `escapeHtml()` 防範 DOM XSS、外部連結補齊 `rel="noopener noreferrer"`。
- **2026-11-25 (v1.1.1)**：
  - 新增跨裝置靜態資源防快取版本參數（Cache-Busting `?v=1.1.1`）於 `index.html` 與 `learning-language/index.html`，確保 GitHub Pages 更新後手機與電腦瀏覽器皆能自動載入最新樣式與設定。
- **2026-11-25 (v1.1.0)**：
  - **卡片版面緊湊化改版**（詳見 [`doc/dev/plan_card_layout_refinement.md`](doc/dev/plan_card_layout_refinement.md)）：
    1. 移除首頁重複的「S2 Design 官方網站」卡片（保留頂部導覽列右上角官網按鈕）。
    2. 取消卡片底部灰色附屬按鈕欄，將灰色區塊上移至標題下方包覆說明文字（`.card-desc-box`），大幅縮減卡片高度。
    3. 移除卡片標題後方的小箭頭符號。
    4. 除「語言學習中心」在原頁面切換外，其餘所有工具卡片及語言學習第二頁的主題小卡片皆統一為點擊開啟新分頁（`target="_blank" rel="noopener noreferrer"`）。
- **2026-11-24 (v1.0.0)**：
  - 完成資料夾與檔名標準化英文 `kebab-case` 重構（`trip-planner/`、`learning-language/`、`web-print/`、`_skills/`），保留 `web-print/guide.html` 與 `history.html` 於工具第一層主目錄。
  - 完成深藍專業儀表板風主入口首頁 (`index.html` + `data/tools.json`) 與語言學習次主題入口頁 (`learning-language/index.html` + `topics.json`)，全面採用 Google Material Symbols Outlined 圖示，並收錄 `https://s2design.com.tw/` 官方品牌卡片。
  - 完成 BYOK 本地 API 金鑰保險箱 (`assets/js/vault.js`) 與既有工具 XSS / Tabnabbing 紅隊強化修補。
- **2026-11-24 (v0.1.0-env)**：
  - 建立本地開發伺服器 (`server.js`) 與啟停腳本、`doc/spec/`、`doc/dev/`、`DESIGN.md` 與 `AGENTS.md`。
