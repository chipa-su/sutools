# 📋 開發計畫書：旅費記帳明細卡片移除左側縮圖改為右下角迴紋針圖示 (`plan_trip_expense_row_attachment_icon`)

> **建立日期**：2026-12-29  
> **目標版本**：`v1.10.1`  
> **狀態**：✅ 已完成  
> **修改原則**：僅針對旅費記帳 (`trip-expense/index.html`) 明細卡片附件呈現方式進行最小必要調整，其餘功能與設計維持原樣不變。

---

## 1. 修改內容

1. **移除明細卡片最左端單據縮圖**：刪除 `.row` 內的左側 `<img>` 縮圖與 `.row img` CSS，讓明細文字對齊更清爽整齊。
2. **改於卡片右下角顯示迴紋針圖示**：若該筆明細具備有效影像附件 (`safeImgSrc(r.thumb)`)，於卡片右側 `.a` 底部（正右下角）顯示 Google Material Symbols Outlined 的 `attach_file` 迴紋針圖示按鈕（`.attach-badge`）。
3. **保留一鍵預覽互動**：點擊右下角迴紋針時以頂層事件委派攔截 `view-row-img` 並呼叫既有頁內安全 `openLightbox(row.thumb)` 預覽收據，不觸發整列編輯。
