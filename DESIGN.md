# 🎨 DESIGN.md — 蘇的工具箱 (SU's TOOLBOX) 系統與視覺設計規範

> 本文件定義「蘇的工具箱 / SU's TOOLBOX」之視覺設計系統、UI 元件標準、資料夾結構設計與資料庫演進架構。所有新工具或頁面擴充均須遵循本設計規範。

---

## 1. 品牌與標題識別 (Brand Identity)

- **中文主標題**：`蘇的工具箱`
- **英文副標題**：`SU's TOOLBOX`
- **官方品牌連結**：固定於頂部 Header 右上角提供連往 **[S2 Design (https://s2design.com.tw/)](https://s2design.com.tw/)** 的品牌按鈕（不在卡片網格重複放置官網卡片）。
- **設計氣質**：**深藍專業儀表板風（Navy Professional Dashboard）** —— 沉穩、高對比、資訊結構分明、緊湊卡片設計與跨平台（桌機/平板/手機）響應式友善。

---

## 2. 色彩與字體系統 (Design Tokens)

```css
:root {
  /* 背景與畫布 */
  --bg-canvas: #EDF0F6;          /* 淺灰藍底色，搭配 22px 點陣背景 */
  --bg-panel: #FFFFFF;           /* 卡片與內容面板純白底色 */
  --bg-subtle: #F4F7FB;          /* 次要區塊或附屬連結底色 */

  /* 頂部深藍儀表板導覽列 */
  --board-bg: #1B2B47;           /* 深海藍 Header 底色 */
  --board-text: #F4F7FD;         /* Header 主標題白字 */
  --board-muted: #8FA3C4;        /* Header 英文副標與徽章字色 */

  /* 文字與線條 */
  --ink-primary: #17233B;        /* 主標題與內文深藍黑 */
  --ink-secondary: #5B6B85;      /* 卡片描述與次要說明文字 */
  --line-default: #D9DFEA;       /* 卡片與區塊邊框色 */

  /* 強調色與狀態色 */
  --accent-primary: #0B7285;     /* 專業青藍主強調色 */
  --accent-soft: #E3F3F5;        /* Icon 容器淺青底色 */
  --accent-brand: #1971C2;       /* 品牌外部連結強調色 */

  /* 圓角與字體 */
  --radius-card: 12px;
  --font-sans: "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, -apple-system, sans-serif;
  --font-mono: "IBM Plex Mono", "Consolas", "Courier New", monospace;
}
```

---

## 3. 圖示系統規範 (Iconography Rule)

- **工具品牌／卡片主圖示與 iOS 主畫面 Logo（v2.2 設計系統）**：
  - 全站主入口、次主題頁卡片與頂部品牌識別，全面採用客製化 **Material Design 3 分層純向量 SVG（`48×48`，統一收納於 `assets/icons/card-svg/`）**，並透過 `portal.js` 白名單校驗以 `<img>` 安全渲染。
  - 全站 11 個主入口與工具頁面（含活文件頁）皆配置滿版無透明角之 **iOS 主畫面 Logo（`180×180`）與高清 Favicon / PWA Icon（`512×512`）**，統一收納於 `assets/icons/`（原向量原始檔留存於 `assets/icons/ios-svg/`），並附 `?v=2.2` 防 Safari 快取參數。
- **系統功能小圖示（UI Controls）**：
  - 導覽列按鈕、搜尋框、表單動作與尚未建立專屬向量圖示之新工具備援，統一採用 Google 官方 **[Google Material Symbols Outlined](https://fonts.googleapis.com/icons)** 字型圖示。
- **禁止事項**：卡片主圖示不得混用系統 Emoji 或未經統一的外部 PNG，以確保跨平台呈現 100% 一致的專業視覺。

---

## 4. 雙層卡片導覽與目錄架構設計

### 4.1 雙層入口與緊湊卡片設計 (Compact Card Layout)
1. **緊湊卡片規範**：
   - 每張卡片上半部包含：Google Material Icon、分類與版本標籤、英文 Mono 副標、以及中文主標題（**標題後方不加箭頭符號**）。
   - **下半截滿版灰色說明區（`.card-desc-box`）**：取消卡片最下方的附屬小按鈕底欄；在標題下方以一條滿版橫線（`border-top: 1px solid var(--line-default)`）將卡片分為上白、下灰兩半，整個卡片下半截填滿淺灰色（`--bg-subtle: #F4F7FB`）並放置簡短說明文字，使卡片尺寸更緊湊精練。
2. **點擊開啟行為（新分頁 vs. 原頁面）**：
   - **主入口頁 (`/index.html`)**：由 `/data/tools.json` 驅動。除了 **「語言學習中心 (`learning-language`)」** 點擊後在**原頁面**進入次主題頁之外，其餘所有工具卡片（`trip-planner`、`web-print` 等）點擊後一律**開啟新分頁**（`target="_blank" rel="noopener noreferrer"`）。
   - **次主題入口頁 (`/learning-language/index.html`)**：由 `/learning-language/topics.json` 驅動。上面的語言手冊小卡片（如冬季旅遊日文 `japanese.html`、美東旅遊英文 `english.html`）100% 比照上述緊湊卡片格式，且點擊後一律**開啟新分頁**。

### 4.2 檔案命名與分類設計原則
- **全小寫英文 `kebab-case`**：所有工具資料夾與檔案名稱一律採用英文小寫與連字號（如 `trip-planner`、`learning-language`、`web-print`）。
- **活文件保留於工具第一層目錄**：工具專屬的 `guide.html`（操作手冊）與 `history.html`（改版歷史）會在未來改版時持續更新與被引用，**必須留在該工具主目錄下，不得移入 `_archive/`**。
- **純舊版快照歸檔於 `_archive/`**：僅有不再被直接引用的舊版備份（如 `v4`、`v5`）才放入各工具下的 `_archive/`。
- **AI Skill 規範獨立於 `_skills/`**：專案中的 AI Skill 定義檔（如 `gemini-code-1795498926267.md`）統一收納於根目錄 `_skills/`。

### 4.3 手機優先 PWA 應用介面設計原則 (Mobile-First PWA Dashboard Pattern)
> 適用於「旅費記帳 (`trip-expense`)」、「個人日常記帳 (`personal-ledger`)」及未來所有行動端資料紀錄型 PWA 工具，確保畫面清爽、單手易操作與一致體感。

1. **清爽單欄儀表板優先（Dashboard-First, `max-width: 720px`）**：
   - 開啟工具後主畫面僅呈現核心導覽列、雲端同步狀態橫條、摘要 KPI 卡片、分類小計進度條與明細清單；**主畫面不常駐冗長輸入表單**，維持高度資訊密度與閱讀清爽感。
   - 頂部深藍 Header 直接整合「金鑰保險箱連動狀態膠囊」、「AI 模型選擇器」與「返回首頁」入口。
2. **全圓角膠囊標籤規範（Full-Rounded Pills）**：
   - 所有分類標籤、屬性徽章（如內／外帳、發票號、雲端狀態）與橫向篩選按鈕，**一律採用全圓角膠囊（`border-radius: 999px`）** 搭配柔和粉彩底色與高對比深色字體，兼具視覺辨識度與輕盈現代感。
3. **底部懸浮圓角主操作按鈕（Floating Action Button, FAB）**：
   - 最高頻的核心動作（例如「拍發票／收據」）固定於螢幕底部正中央（`position: fixed; bottom: calc(env(safe-area-inset-bottom) + 18px)`），採大圓角膠囊（`border-radius: 999px`）深藍漸層按鈕與柔和陰影，避免以厚重底部多格 Tab Bar 壓縮行動端可視區。
4. **多張批次拍攝 → 一次辨識 → 逐筆拆卡核對流程**：
   - 點擊底部懸浮拍照按鈕後，滑出 **Bottom Sheet 抽屜** 呈現多格相片盤（預設 5 格 `3:4` 圓角槽），同時提供「連續拍照」與「相簿多選（`multiple`）」兩種入口。
   - 選畢一次觸發辨識（結合本地條碼／QR Code 與 Gemini AI 自動拆卡），辨識完成時僅**局部更新單張核對卡片 DOM**（不重繪整個抽屜、不中斷鍵盤焦點），讓使用者可點擊縮圖放大 Lightbox 核對原圖並逐筆微調，最後一鍵批次入帳。
5. **按需抽屜式互動（Bottom Sheet On-Demand Input）**：
   - 「手動新增帳目」、編輯單筆明細（點擊明細整列即可開啟）、以及次要管理功能（如對獎、分類編修、同步設定）均由明確按鈕觸發 **Bottom Sheet 抽屜卡片（上方圓角 `18px 18px 0 0`）** 顯示，操作完成即自動收合返回清爽主畫面。
   - 檔案選擇器一律採用 iOS Safari 相容之視覺隱藏樣式（`.sr-only-input`，避免 `display: none` 被系統阻擋），且於 `change` 結束時清空 `value` 以支援重複選取同一檔案。

---

## 5. 資料庫與後端演進架構設計 (SQLite Strategy)

- **純靜態優先原則**：能以瀏覽器 `localStorage`、JSON 設定檔或前端匯入/匯出完成之工具，維持純靜態架構，確保可零成本部署於 GitHub Pages。
- **SQLite 演進原則**：當未來任何新工具或改版涉及後端持久化資料庫需求時：
  1. **必須先切出獨立 Git 分支**（如 `feat/sqlite-<feature>`）進行開發。
  2. **統一採用 SQLite** 作為後端資料庫引擎，搭配本地 `server.js` API 路由與參數化查詢（Prepared Statements），兼顧輕量單檔備份便利性與資安防護。
