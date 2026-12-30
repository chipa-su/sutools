# 第 02 章：入口介面與視覺設計規格

> **章節狀態**：✅ 已全數實作完成（v1.13.0 全站 v2.2 Material Design 3 分層純向量卡片 Icon 與 11 款滿版 iOS 主畫面 Logo／Favicon、緊湊兩截式卡片、三金鑰保險箱、全站 BYOK 模型集中管理、手機優先 PWA 清爽儀表板設計原則與防快取版，詳見 [DESIGN.md](../../DESIGN.md)、[index.html](../../index.html)、[assets/icons/](../../assets/icons/)、[assets/css/dashboard.css](../../assets/css/dashboard.css) 與 [assets/js/portal.js](../../assets/js/portal.js)）。

---

## 2.1 視覺主題：深藍專業儀表板風 (Navy Professional Dashboard)

整體視覺承襲「行程規劃板 (Trip Board)」的深藍儀表板美學，強調高資訊清晰度、沉穩質感與跨裝置響應式（RWD）體驗：

- **色彩系統 (Color Tokens)**：
  - `--bg-canvas`: `#EDF0F6`（淺灰藍背景搭配微細幾何點陣網格）
  - `--board-bg`: `#1B2B47`（深海藍頂部導覽列）
  - `--board-text`: `#F4F7FD`（導覽列高對比白字）
  - `--board-muted`: `#8FA3C4`（導覽列英文副標與次要資訊）
  - `--bg-panel`: `#FFFFFF`（卡片上半截純白面板底色）
  - `--bg-subtle`: `#F4F7FB`（卡片下半截滿版灰色說明區底色）
  - `--line-default`: `#D9DFEA`（卡片外框與上下半截中間滿版橫向分隔線）
  - `--ink-primary`: `#17233B`（深藍黑主文字）
  - `--ink-secondary`: `#5B6B85`（次要說明文字）
  - `--accent-primary`: `#0B7285`（青藍強調色，用於主要按鈕、Icon 徽章與 Hover 邊框）
  - `--accent-soft`: `#E3F3F5`（Icon 徽章淺青底色）

- **字體排印 (Typography)**：
  - 中文與無襯線主字體：`"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif`
  - 英文副標與版本號等寬字體：`"IBM Plex Mono", "Consolas", "Courier New", monospace`

---

## 2.2 圖示與緊湊卡片版面規範 (Compact Card & Iconography)

1. **v2.2 Material Design 3 分層純向量卡片 Icon ＋ 滿版 iOS 主畫面 Logo（＋ Material Symbols 功能小圖示）**：
   - 全站 11 個主入口與工具頁面皆已升級為統一收納於 `assets/icons/` 之 v2.2 設計系統（`card-svg/*.svg` 48×48 分層卡片向量圖示、`ios-svg/*.svg` 180×180 原始向量檔、`sutools-*-180.png` 滿版 iOS 主畫面圖示、`sutools-*-512.png` 高清 Favicon／PWA 圖示），由 `portal.js` 透過 `isSafeIconSvg()` 白名單驗證並以 `<img>` 安全渲染；UI 功能按鈕與備援圖示續用 Google Material Symbols Outlined。
   - 核心圖示對應（`iconSvg` / `iOS Logo` / 備援 Material Icon）：
     - 蘇的工具箱主入口 (`index.html`)：`sutools-sutools-hub` (`#1E293B`)
     - 行程規劃板 (`trip-planner`)：`sutools-trip-planner` (`#EA580C` · 備援 `map`)
     - 旅費記帳 (`trip-expense`)：`sutools-travel-expense` (`#D97706` · 備援 `account_balance_wallet`)
     - 個人日常記帳 (`personal-ledger`)：`sutools-daily-ledger` (`#059669` · 備援 `savings`)
     - 語言學習中心 (`learning-language`)：`sutools-language-hub` (`#7C3AED` · 備援 `translate`)
       - 日文歌詞對讀簿 (`jpn-lyricbook`)：`sutools-jp-lyrics` (`#E11D48` · 備援 `lyrics`)
       - 冬季旅遊日文手冊 (`japanese.html`)：`sutools-jp-winter-guide` (`#0369A1` · 備援 `flight_takeoff`)
       - 美東旅遊英文手冊 (`english.html`)：`sutools-us-east-guide` (`#0F766E` · 備援 `record_voice_over`)
     - 純淨網頁列印 (`web-print`)：`sutools-clean-web-print` (`#0891B2` · 備援 `print`)
     - 智能發票報帳辨識 (`invoice-scanner`)：`sutools-invoice-ocr` (`#2563EB` · 備援 `receipt_long`)
     - 影印機計數清單擷取 (`copier-counter`)：`sutools-copier-counter` (`#475569` · 備援 `document_scanner`)
     - Header 右上角 S2 Design 官網按鈕：`captive_portal`
2. **緊湊卡片結構（v1.1 規範）**：
   - **不放置重複的官方網站卡片**：因頂部 Header 右上角已有「S2 Design 官網」按鈕，卡片網格僅呈現實際工具卡片。
   - **標題後方無箭頭符號**：`.card-title` 僅呈現純淨的中文標題文字，不附加 `→` 箭頭圖示。
   - **取消底部附屬按鈕列，卡片下半截改為滿版灰色說明區**：移除原本卡片底部的 `.card-footer` 與附屬小按鈕；在標題下方以一條橫向滿版分隔線（`border-top: 1px solid #D9DFEA`）將卡片切分為上（白底標題區）、下（滿版淺灰底 `#F4F7FB` 說明文字區 `.card-desc-box`）兩截，非框中框設計，有效縮減卡片高度。
3. **點擊開啟分頁邏輯 (`openInNewTab`)**：
   - **主入口 (`data/tools.json`)**：除 **「語言學習中心 (`learning-language`)」** 設為 `"openInNewTab": false`（於原頁面進入第二層次主題頁）外，其餘所有工具卡片皆設為 `"openInNewTab": true`（點擊開啟新分頁並帶入 `target="_blank" rel="noopener noreferrer"`）。
   - **語言學習中心第二頁 (`learning-language/topics.json`)**：所有語言手冊小卡片版面格式與開啟方式完全比照辦理，皆設為 `"openInNewTab": true`（點擊開啟新分頁）。
4. **靜態資源防快取機制 (Cache-Busting `?v=x.y.z`)**：
   - 為防止 GitHub Pages CDN 與跨裝置（特別是手機/平板 Safari）瀏覽器快取舊版 CSS、JS、JSON 或主畫面圖示，全站入口頁與圖示連結統一附加版本參數（圖示與首頁入口目前為 `?v=2.2`，全站 BYOK 工具與共用 `gemini-models.js` 為 `?v=1.10.0`）。
5. **BYOK 工具頂部導覽列統一元件規範**：
   - 所有 BYOK AI 應用之頂部深藍導覽列一律統一串接首頁金鑰保險箱 (`assets/js/vault.js`) 狀態膠囊與共用模型選擇器 (`assets/js/gemini-models.js` 動態建構 `<option>`，嚴禁個別工具硬寫模型清單)。

---

## 2.4 手機優先 PWA 應用介面規範（對齊 `DESIGN.md` 第 4.3 節）

凡屬於行動端資料紀錄／辨識型 PWA（如 `trip-expense`、`personal-ledger` 及後續新增行動工具），皆統一遵循以下 UI 與互動原則：

1. **清爽單欄儀表板優先（`max-width: 720px`）**：主畫面只呈現頂部深藍 Header（金鑰連動膠囊＋AI 模型選擇器＋首頁）、操作導覽列、雲端同步橫條、KPI 總覽、分類小計進度條與明細清單，不於首屏常駐冗長輸入表單。
2. **全圓角膠囊標籤系統（`border-radius: 999px`）**：所有分類標籤、屬性徽章（內／外帳、發票號、雲端狀態）、按鈕與橫向篩選列皆採全圓角膠囊搭配柔和粉彩底色與高對比深色字體。
3. **底部正中央懸浮圓角主按鈕（FAB）**：高頻核心動作（如「拍發票」）固定懸浮於底部正中央，取代厚重底部多分頁 Tab Bar 釋放行動端閱讀空間。
4. **批次多張拍攝 → 一次辨識 → 局部拆卡核對**：點 FAB 滑出 5 格 `3:4` 相片盤 Bottom Sheet（支援連拍與相簿複選），一鍵批次啟動本地 QR Code ＋ Gemini AI 自動拆卡，辨識完成以局部 DOM 更新呈現核對卡片（不中斷輸入與手機鍵盤），確認後一鍵全部入帳。
5. **Bottom Sheet 抽屜式按需輸入**：手動新增、單筆編輯（點擊明細整列開啟）、對獎、分類編修與同步設定皆由按鈕觸發底部抽屜，操作完成自動收合回歸清爽主畫面；檔案選擇器全面採 `.sr-only-input` 確保 iOS Safari 相容性。

---

## 2.3 資料驅動結構 (`data/tools.json` & `learning-language/topics.json`)

```json
{
  "portalTitle": "蘇的工具箱",
  "portalSubtitle": "SU's TOOLBOX",
  "updatedAt": "2026-12-09",
  "tools": [
    {
      "id": "trip-planner",
      "title": "行程規劃板",
      "subtitle": "TRIP BOARD",
      "version": "v6.0",
      "category": "旅遊出行",
      "icon": "map",
      "accentColor": "#0B7285",
      "accentSoft": "#E3F3F5",
      "description": "多日自由行排程看板，支援事件庫拖曳、Leaflet 互動地圖路線、Excel 樣板匯入與 QR Code 跨裝置分享。",
      "url": "./trip-planner/",
      "openInNewTab": true,
      "tags": ["旅遊", "行程", "地圖", "Excel", "QR Code", "倫敦"]
    },
    {
      "id": "trip-expense",
      "title": "旅費記帳",
      "subtitle": "TRIP EXPENSE",
      "version": "BYOK AI",
      "category": "旅遊出行",
      "icon": "account_balance_wallet",
      "accentColor": "#0F766E",
      "accentSoft": "#E6F5F3",
      "description": "手機優先的旅遊記帳 PWA，支援一次拍多張日本收據由 Gemini AI 自動拆卡辨識、比對未付預訂、跨裝置 GitHub 雲端同步與結案下載 Excel／清理雲端。",
      "url": "./trip-expense/",
      "openInNewTab": true,
      "tags": ["旅遊", "記帳", "日本收據", "Gemini", "AI", "Excel", "PWA", "匯率", "雲端同步"]
    },
    {
      "id": "personal-ledger",
      "title": "個人日常記帳",
      "subtitle": "PERSONAL LEDGER",
      "version": "BYOK PWA",
      "category": "生活理財",
      "icon": "savings",
      "accentColor": "#1D4ED8",
      "accentSoft": "#E8F0FE",
      "description": "手機優先的日常與執行業務記帳 PWA，支援內／外帳切換、自訂分類、發票 QR Code ＋ Gemini AI 一拍入帳、財政部對獎、私有 Repo 同步（含 500MB 容量提醒）與帶憑證縮圖 Excel 匯出。",
      "url": "./personal-ledger/",
      "openInNewTab": true,
      "tags": ["記帳", "生活理財", "內外帳", "發票對獎", "QR Code", "Gemini", "AI", "Excel", "PWA", "私有同步"]
    },
    {
      "id": "learning-language",
      "title": "語言學習中心",
      "subtitle": "LANGUAGE HUB",
      "version": "3 主題",
      "category": "語言學習",
      "icon": "translate",
      "accentColor": "#2F9E44",
      "accentSoft": "#E9F5EC",
      "description": "集中收錄「日文歌詞對讀簿 (BYOK AI)」與高對比旅遊實戰會話手冊（冬季旅遊日文、美東旅遊英文）。點擊進入次主題頁面挑選學習工具。",
      "url": "./learning-language/",
      "openInNewTab": false,
      "tags": ["日文", "英文", "歌詞", "旅遊會話", "語言學習", "發音", "Gemini", "AI"]
    },
    {
      "id": "web-print",
      "title": "純淨網頁列印",
      "subtitle": "WEB PRINT STUDIO",
      "version": "v2.2",
      "category": "文書排版",
      "icon": "print",
      "accentColor": "#9C36B5",
      "accentSoft": "#F6EAF9",
      "description": "多通道擷取網頁核心正文，提供 1:1 A4 紙張分頁格線精準模擬、螢光筆標註、字級行距調整與省墨水列印。",
      "url": "./web-print/",
      "openInNewTab": true,
      "tags": ["列印", "A4", "排版", "閱讀器", "Markdown", "文章擷取"]
    },
    {
      "id": "invoice-scanner",
      "title": "智能發票報帳辨識",
      "subtitle": "INVOICE SCANNER",
      "version": "BYOK AI",
      "category": "AI 辨識",
      "icon": "receipt_long",
      "accentColor": "#E8890C",
      "accentSoft": "#FFF1DE",
      "description": "台灣電子發票 QR Code 本地條碼直讀結合 Gemini AI 店名與報帳分類辨識，支援單筆編輯與一鍵匯出 Excel 報帳表。",
      "url": "./invoice-scanner/",
      "openInNewTab": true,
      "tags": ["發票", "報帳", "QR Code", "Gemini", "AI", "Excel", "統編"]
    },
    {
      "id": "copier-counter",
      "title": "影印機計數清單擷取",
      "subtitle": "COPIER COUNTER",
      "version": "BYOK AI",
      "category": "AI 辨識",
      "icon": "document_scanner",
      "accentColor": "#1971C2",
      "accentSoft": "#E6F1FA",
      "description": "批次上傳事務機計數清單照片，透過 Gemini AI 自動擷取右上角日期與黑白/全彩複印、列印、掃描讀數，一鍵複製貼入 Excel。",
      "url": "./copier-counter/",
      "openInNewTab": true,
      "tags": ["影印機", "事務機", "計數清單", "讀數", "Gemini", "AI", "Excel"]
    }
  ]
}
```
