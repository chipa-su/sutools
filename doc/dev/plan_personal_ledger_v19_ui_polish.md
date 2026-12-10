# 📋 開發計畫書：個人日常記帳 v1.9.0 畫質與介面細節微調

> **建立日期**：2026-12-10  
> **目標版本**：`personal-ledger` `v1.9.0`  
> **依據文件**：[AGENTS.md](../../AGENTS.md)、[DESIGN.md](../../DESIGN.md)、[plan_personal_ledger_v18_enhancements.md](./plan_personal_ledger_v18_enhancements.md)  
> **狀態**：✅ 已完成（通過語法、單元測試、21/21 回歸、Chrome Headless 零錯誤實測與跨模型 Flash 紅隊 0 Blocker / 0 Medium 審查）

---

## 1. 本次 7 項微調目標

1. **憑證照片壓縮畫質調整為 `1280px / JPEG 0.8`**：
   - 將 `RECEIPT_MAX_EDGE` 由 `1600` 調整為 `1280`、`RECEIPT_QUALITY` 維持 `0.8`，在維持發票字體高清晰度的同時大幅縮小單張容量、加速手機上傳並讓年度含圖 Excel 更輕快。
   - 同步更新介面內相關規格說明文字（`1280px · Q0.8`）。
2. **財政部對獎結果區僅顯示中獎發票**：
   - 保留上方統計數據（本期發票張數／中獎張數／預估獎金），下方明細列表在已設定開獎號時**只顯示中獎的發票**；若全數未中獎則呈現簡潔提示。
3. **「內帳（全部）」精簡為「內帳」**：
   - 移除「（全部）」括號文字，主畫面總覽切換鈕改為清爽的 **`內帳`** ｜ **`外帳`**（底層邏輯維持內帳檢視全部真實帳務、外帳篩選外帳標籤）。
4. **編輯／新增／辨識核對卡改回直覺的「內帳 / 外帳」雙選切換**：
   - 以對稱的 `.seg-control`（`內帳` ｜ `外帳`）取代原先「計入外帳／已計入外帳」按鈕，降低理解成本並保留手動覆寫保護（`bookTypeManualOverride`）。
5. **分類標籤點選時呈現各分類專屬代表色**：
   - 移除 `.cat-chip.active` 單一藍色寫死樣式，未選取時於左側顯示各分類專屬圓點，點選後立即以該分類之 `catColor(cat)` 代表色高亮呈現。
6. **主畫面明細下方按鈕列等大化並移除重複「財政部對獎」鈕**：
   - 移除明細下方的「財政部對獎」按鈕（已由頂部導覽列圖示提供入口）；剩餘 3 顆按鈕（`手動新增`、`匯出 Excel`、`Excel 嵌圖`）改為等寬等高的 3 欄網格（`.action-grid`）與一致按鈕規格。
7. **頂部月份切換列與週期切換列合併為單一卡片**：
   - 將原本上下分離的 `.month-bar` 與 `.range-bar` 整併為單一張清爽白底圓角卡片 `.nav-card`，視覺更緊湊俐落。

---

## 2. 涉及修改檔案清單

- [personal-ledger/index.html](../../personal-ledger/index.html)：升版防快取查詢參數至 `?v=1.9.0`。
- [personal-ledger/app.css](../../personal-ledger/app.css)：新增 `.nav-card` 合併導覽卡片、`.action-grid` 3 顆等大按鈕列、分類小色點 `.cat-dot` 與動態色 `.cat-chip.active` 樣式。
- [personal-ledger/app.js](../../personal-ledger/app.js)：實作上述 7 項微調並升版 `APP_VERSION = '1.9.0'`。
- [doc/spec/00_overview.md](../spec/00_overview.md)、[doc/spec/02_portal_and_ui_design.md](../spec/02_portal_and_ui_design.md)、[README.md](../../README.md)：完工後同步回寫規格書與更新日誌。

---

## 3. v1.9.1 追補微調（AI 分類與付款方式判讀規則）

- **生活用品歸類規則**：於 `buildReceiptBatchPrompt()` 加入規則，若消費品項屬生活用品、日用品或明顯不屬於外帳報帳範圍的物品，優先歸類為「**禮品**」（動態判斷分類清單含「禮品」時啟用）。
- **付款方式視覺判讀強化**：明文化信用卡（VISA/Master/JCB/卡號末四碼/簽帳單）、行動支付（LINE Pay/街口/全支付/Apple Pay/悠遊付）、現金（收現/找零）與銀行轉帳（轉帳/匯款）關鍵字對應；若照片未印出付款方式則回落帳戶清單第一項。

