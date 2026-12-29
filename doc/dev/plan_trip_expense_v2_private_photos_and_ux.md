# 📋 開發計畫書：旅費記帳私有倉儲高清收據同步、含圖 Excel 匯出、明細排序與單一去重行程清單 (`plan_trip_expense_v2_private_photos_and_ux`)

> **建立日期**：2026-12-29  
> **目標版本**：`v1.11.0`  
> **狀態**：✅ 已完成（含單元測試、ExcelJS 雙分頁含圖實測、Chrome Headless 驗證與跨模型 Flash 紅隊審計 3 Blocker / 5 Medium / 3 Low 全數修補）  
> **適用規範**：[AGENTS.md](../../AGENTS.md) · [DESIGN.md](../../DESIGN.md) · [03_security_and_release_gate.md](../spec/03_security_and_release_gate.md) · [04_workflow_and_database_policy.md](../spec/04_workflow_and_database_policy.md)

---

## 1. 需求背景與 4 大升級項目

依據使用者實際跨手機／電腦使用「旅費記帳 (`trip-expense`)」的回饋，本次針對 4 項核心體驗一次升級：

1. **方案 B：清晰可讀收據原圖（`1024px / JPEG 0.78`）＋ 私有倉儲 (`chipa-su/su-private-data`) 跨裝置同步**
   - 解決先前為避開公開 Repo 隱私而未同步照片（導致電腦端看不到迴紋針附件）以及只存 `240px` 小縮圖（點開預覽字體模糊）的兩大問題。
   - 改將旅費專案 JSON（`trip-expense/projects/<id>.json`）與收據原圖（`trip-expense/receipts/<projectId>/<rowId>.jpg`）全面隔離儲存於個人私有倉儲 **`chipa-su/su-private-data`**（分支 `main`，自動沿用首頁 `SuVault` 之 `github_sync_token`，未設時備援 `github_ledger_token`）。
   - 上傳照片前主動驗證目標倉儲為 `private === true`；收據圖採 **`1024px / JPEG 0.78`**（清晰可讀小字、單張約 90–150 KB），本機存於 IndexedDB `files` store（`photo:<projectId>:<rowId>`），跨裝置點迴紋針時按需下載並快取本機後於 Lightbox 清晰呈現。
   - 刪除單筆明細時同步清理本機與雲端對應 `.jpg`；行程結案按「刪除雲端」時，連同 `trip-expense/receipts/<projectId>/` 目錄下所有收據原圖一併徹底清除。
2. **專案結案匯出 Excel 連同收據照片一起匯出（單檔雙分頁雙向超連結）**
   - 匯出 `.xlsx` 前自動備齊本專案所有附件照片（本機缺圖時自動從 Private Repo 下載補齊）。
   - 無論使用預設版面或自訂 `template.xlsx` 範本，均在不破壞既有公式欄的前提下，於明細表最右側新增「收據附件」欄放入原生 `=HYPERLINK("#'收據附件'!A<row>","📎 點此檢視收據")` 超連結公式，並新增第 2 分頁《收據附件》嵌入等比例清晰原圖（多列撐開避開 Excel 單列 409pt 上限）與 `↩ 返回明細` 超連結；同時對文字欄位執行防 Excel Formula Injection 消毒。
3. **下方明細排序（類型、時間、金額；升冪／降冪切換）**
   - 明細卡片內新增圓角排序控制列（`時間`、`金額`、`類型`），點擊當前欄位切換 `↓ 降冪 / ↑ 升冪`，金額依折合台幣排序、類型依分類順序排序並以時間次級排序。
4. **合併「本機專案」與「雲端行程」為單一去重清單**
   - 將專案主頁與切換專案抽屜的兩張重複卡片合併為單一「旅行專案」清單，以 `id` 去重並以清楚膠囊標示狀態（`☁️ 已同步`、`☁️ 雲端`、`僅本機`），避免同一行程重複顯示。

---

## 2. 受影響檔案清單

| 檔案路徑 | 異動類型 | 異動摘要 |
|---|---|---|
| `trip-expense/index.html` | 修改 | 實作私有 Repo 同步、1024px/Q0.78 附件本機與雲端讀寫清理、雙分頁含圖 Excel 匯出、明細排序、單一去重專案清單 |
| `trip-expense/README.md` | 修改 | 同步更新私有倉儲 `su-private-data` 說明、含圖 Excel 與明細排序說明 |
| `doc/spec/00_overview.md`、`01_architecture_and_naming.md`、`03_security_and_release_gate.md`、`README.md` | 同步回寫 | 更新旅費記帳最新架構與版本紀錄 (`v1.11.0`) |

---

## 3. 驗證與驗收標準

1. **單元與功能邏輯測試**：驗證去重合併清單、三種欄位升降冪排序、`photoPath` 路徑白名單防穿越、Excel 雙分頁原生 `HYPERLINK` 公式產檔與 Formula Injection 消毒。
2. **本地伺服器冒煙與 Chrome 實測**：確認 `trip-expense` 載入零錯誤、無 CSP/JS 錯誤、排序與專案清單 DOM 正常渲染。
3. **跨模型紅隊資安審計**：切換 `flash` 子代理審查 Private Repo 防誤傳公開保護、`photoPath` 注入防禦、DOM XSS、刪除清理完整性與競態條件。
4. **發布前 5 項資安檢查報告**：提交使用者審閱同意後再行 `git commit` / `git push`。
