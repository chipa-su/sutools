# 開發計畫書：個人日常記帳 UI 革新（對齊 `trip-expense` 清爽儀表板與批次拆卡規範）

> **計畫編號**：`plan_personal_ledger_ui_revamp`  
> **建立日期**：2026-12-10  
> **目標版次**：`v1.7.0`（含 `v1.6.2` 啟動崩潰 hotfix 與跨分頁金鑰即時聯動）  
> **狀態**：✅ 已完成（通過 Chrome 實測零錯誤、全站回歸測試與跨模型 Flash 紅隊審查並全數修補）

---

## 1. 背景與改版目標

使用者實機測試 `personal-ledger` v1.6.0 後提出兩項核心回饋：
1. **啟動與金鑰聯動異常**：`sanitizeConfig(null)` 等時間戳消毒因 JS `Number(null) === 0` 導致啟動即拋出 `TypeError` 中斷腳本，使按鈕失靈且未聯動首頁金鑰保險箱（已於本地定位並修復）。
2. **UI 互動革新並沉澱為專案設計原則**：比照 `trip-expense` 的極致清爽手感重構 `personal-ledger`，同時將此手機優先 PWA 設計模式寫入 `DESIGN.md` 與 `doc/spec/02_portal_and_ui_design.md`：
   - **主畫面單欄清爽儀表板（`max-width: 720px`）**：打開即見總覽、分類小計與明細清單，不常駐長表單。
   - **所有標籤皆為全圓角膠囊（`border-radius: 999px`）**：包含分類標籤（柔和粉彩配對高對比字色）、內／外帳徽章、篩選膠囊、狀態徽章。
   - **底部正中央懸浮圓角主按鈕（FAB）**：`📷 拍發票／收據`，取消笨重底部 4 格 Tab Bar。
   - **批次拍攝 → 一次辨識 → 逐張拆卡核對**：點 FAB 跳出 5 格 `3:4` 相片盤 Bottom Sheet（支援拍照連拍與相簿複選最多 5 張），一鍵啟動「本地 `jsQR` 直讀 ＋ Gemini AI 自動拆卡辨識」，辨識結果以局部 DOM 更新呈現多張可編輯卡片，支援點圖放大 Lightbox、微調內／外帳與分類、單卡刪除，確認後一鍵「確定送出」批次寫入對應月份並上傳 1600px 憑證原圖。
   - **手動新增與次要功能全面改由按鈕觸發 Bottom Sheet 抽屜**：主畫面放置「手動新增」、「匯出 Excel」、「財政部對獎」按鈕，頂部工具列放置月份切換、`對獎` / `分類` / `同步設定` Icon 按鈕，點擊才滑出抽屜操作。

---

## 2. 架構與模組異動清單

| 檔案 | 異動內容 |
| :--- | :--- |
| `DESIGN.md` | 新增「4.3 手機優先 PWA 應用介面設計原則」正式定案為專案設計規範。 |
| `doc/spec/02_portal_and_ui_design.md` | 同步新增「2.4 手機優先 PWA 應用設計規範」並更新章節狀態。 |
| `personal-ledger/index.html` | 精簡為深藍儀表板 Header（金鑰狀態膠囊 + Gemini 模型選擇器 + 首頁連結）、單一 `<main id="app">`、`#sheetRoot`、`#lightboxRoot` 與 `.sr-only-input` 檔案輸入框（`capture="environment"` 與 `multiple`），防快取版號升至 `v1.7.0`。 |
| `personal-ledger/app.css` | 全面導入 `trip-expense` 風格單欄儀表板（720px）、全圓角 `.pill` 色彩系統、底部懸浮 `.fab`、Bottom Sheet `.sheet`、5 格 `.tray` 相片盤、`.rcard` 辨識核對卡、`.cloud-bar` 雲端與容量橫條、頁內 `.lightbox`。 |
| `personal-ledger/app.js` | 保留既有 IndexedDB / Mutex 同步鎖 / TOCTOU 防護 / Tombstone 防毒化 / 500MB 容量提醒 / ExcelJS 嵌圖匯出 / 財政部對獎引擎，全面重構 UI 渲染層與互動流程（批次相片盤、雙引擎自動拆卡局部更新、Bottom Sheet 手動新增／編輯／對獎／分類／同步設定、跨分頁即時金鑰聯動、`thumb` 縮圖不進雲端 JSON）。 |
| `doc/spec/00_overview.md`、`README.md` | 完工後同步回寫狀態與 `v1.7.0` 更新日誌。 |

---

## 3. 核心技術細節與資安保護

1. **憑證原圖 vs 列表縮圖分離策略**：
   - 拍照／選圖時產出兩份圖：
     - `fullDataUrl`：長邊 `1600px` / JPEG `0.8`（存本機 IndexedDB `receipts` store 並同步至私有 Repo `ledger/YYYY/receipts/YYYY-MM/<id>.jpg`）。
     - `thumbDataUrl`：長邊 `240px` / JPEG `0.72`（僅存於本機 IndexedDB `receipts` store 的 `thumb` 欄位，供明細清單即時顯示 44×44 圓角縮圖；**絕不寫入雲端月帳 JSON**，維持月帳檔輕量與快速合併）。
2. **雙引擎批次辨識（QR Code + Gemini 自動拆卡）**：
   - 每張相片先跑本地 `vendor/jsQR.min.js`；若讀出台灣發票 QR Code（發票號、日期、金額、買賣方統編），作為高優先精準欄位傳給 Gemini AI 補齊店家、品項、分類與建議內／外帳。
   - Gemini Prompt 支援單張照片拍多張收據時輸出 `{"receipts": [...]}` 自動拆出多張獨立核對卡（若單張圖拆出 1 筆且有 QR 結果則強制保留 QR 精準值；若未設 Gemini API Key 仍可直接使用 QR 結果或開手動空白卡）。
   - 單卡辨識完僅 `replaceCardDom(targetId, outCards)`，絕不打斷使用者正在編輯其他卡片的輸入焦點。
3. **資安紅線**：
   - 100% 零 inline `onclick` / 零 inline `<script>`，全部走頂層事件委派 (`data-action`)。
   - 全動態字串經 `esc()` 消毒，圖片 URL 經 `safeDataUrl()` 白名單驗證。
   - 所有外部連結含 `rel="noopener noreferrer"`，Excel 匯出維持 `safeExcelCell()` 公式注入防護。

---

## 4. 驗收標準

- [x] `node --check personal-ledger/app.js` 通過。
- [x] 真實 Chrome Headless 載入 `http://127.0.0.1:8080/personal-ledger/` **0 Console Error、0 Warning**，且主儀表板、圓角分類小計、明細卡片與底部懸浮 `拍發票／收據` FAB 完整渲染。
- [x] 本地伺服器冒煙測試（`start-server.ps1` / `/__health` / 全站核心工具 21/21 HTTP 200 / 敏感路徑 3/3 HTTP 403 / `stop-server.ps1` 乾淨關閉）通過。
- [x] 跨模型（Flash）紅隊資安審計通過並完成 1 項 Blocker、5 項 Medium 與 5 項 Low 全數修補與複驗。
- [x] 同步回寫 `DESIGN.md`、`doc/spec/*`、`README.md`，產出《發布前 5 項資安檢查報告》待使用者同意後提交推送。
