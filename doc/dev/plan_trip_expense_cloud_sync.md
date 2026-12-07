# 開發計畫書：旅費記帳（`trip-expense`）GitHub Repo 雲端同步與結案清理

> **計畫檔案**：`doc/dev/plan_trip_expense_cloud_sync.md`  
> **目標版次**：`v1.4.0`  
> **建立日期**：2026-12-07  
> **依據準則**：[AGENTS.md](../../AGENTS.md)、[DESIGN.md](../../DESIGN.md)、[doc/spec/00_overview.md](../spec/00_overview.md)

---

## 1. 開發目標與使用情境

解決 `trip-expense` 目前僅將資料保存於單一裝置 IndexedDB、電腦與手機間無法共用行程專案的痛點，直接利用目前專案所屬之 GitHub Repository (`chipa-su/sutools`) 實現免後端、跨裝置雲端同步：

1. **行前（電腦端）**：匯入預訂支出 Excel 或建立新專案後，自動將專案同步上傳至目前 Repo 雲端。
2. **旅途中（手機 ⇄ 電腦）**：各裝置開啟 `trip-expense` 時自動列出並載入雲端行程；新增收據、修改明細、標記已付或匯入更新時自動同步上雲，並以 `row.id` 與刪除清單（`deletedIds`）進行跨裝置智慧合併，避免覆蓋。
3. **行程結束（電腦端收尾）**：拉取雲端最新版 → 匯出 `.xlsx` 檔案存於電腦 → 點擊「**刪除雲端這份資料**」將已完成行程從雲端 Repo 移除（可選擇僅刪雲端保留本機，或雲端與本機一併移除）。

---

## 2. 技術架構設計

### 2.1 獨立資料分支策略（`trip-expense-data`）
- **目標儲存庫**：`chipa-su/sutools`
- **目標分支**：`trip-expense-data`（獨立於 `main` 的純資料 orphan 分支，路徑格式為 `projects/<safeProjectId>.json`）。
- **採用獨立分支的優勢**：
  - 不污染 `main` 程式碼分支與提交紀錄，避免日常開發出現 `git pull/push` 衝突。
  - 不會每記一筆收據就觸發 GitHub Pages 重建。
  - 透過 GitHub REST API 直接讀寫分支內容，**無 CDN 快取延遲**，毫秒級跨裝置即時同步。
  - 首次上傳若偵測 `trip-expense-data` 分支尚未建立，程式自動透過 GitHub Git Data API 建立乾淨的獨立分支（僅需 `Contents: Read and write` 權限）。

### 2.2 BYOK 認證與資安設計
- **首頁金鑰保險箱擴充 (`index.html` + `assets/js/vault.js`)**：
  - 於 `index.html` 金鑰選擇清單新增 `github_sync_token`（GitHub Fine-grained PAT，權限僅勾選 `sutools` 單一 Repo 之 `Contents: Read and write`）。
  - 子工具頁面依然**不放置明文 Token 輸入框**，統一由 `window.SuVault.getKey('github_sync_token')` 跨分頁即時連動。
- **HTTP Header 傳遞**：所有 GitHub API 請求以 `Authorization: Bearer <token>` 傳遞，絕不置於 URL Query String。
- **隱私與流量防護**：
  - 雲端 JSON **不上傳收據照片縮圖（`thumb`）**，只同步文字與金額明細（單份專案僅約數 KB～數十 KB，國外行動網路秒同步，且避免公開 Repo 暴露收據影像資訊）。各裝置本地 IndexedDB 既有的縮圖於合併時自動保留。
  - 檔名強制經過 `sanitizeId()`（僅允許 `[a-zA-Z0-9_-]`），杜絕路徑穿越。
  - UI 明確提示資料存放於公開 Repo 的 `trip-expense-data` 分支，建議勿於備註填寫卡號等敏感個資。

### 2.3 跨裝置智慧合併與衝突重試機制
- 每筆明細紀錄皆具唯一 `id` 與 `updatedAt`；刪除單筆明細時將其 ID 記入 `project.deletedIds`（tombstone）。
- **合併規則 (`mergeProjects(local, remote)`)**：
  - 專案基本設定（名稱、日期、人數、天數、匯率、分類）取 `updated` 較新者為主，並聯集分類與匯率。
  - 明細列 (`rows`) 聯集兩端所有 `id`，排除聯集後的 `deletedIds`；同一 `id` 若兩端都有，取 `updatedAt` 較新者，並保留本機既有 `thumb` 縮圖。
- **HTTP 409 Conflict 自動重試**：上傳時若雲端 SHA 已被另一台裝置搶先更新，自動重拉雲端最新版 → 執行一次智慧合併 → 再次上傳（最多自動重試 1 次）。

---

## 3. 預計修改檔案清單

| 檔案路徑 | 變更類型 | 說明 |
| :--- | :--- | :--- |
| `index.html` | 更新 | 金鑰保險箱新增 `github_sync_token` 選項與細部權限申請指引；版號升級 `?v=1.4.0` |
| `learning-language/index.html` | 更新 | 靜態資源版號升級 `?v=1.4.0` |
| `trip-expense/index.html` | 更新 | 加入 GitHub Repo (`trip-expense-data`) 雲端同步模組、自動上傳、雲端行程清單、智慧合併與刪除雲端行程功能 |
| `trip-expense/README.md` | 更新 | 補充跨裝置雲端同步、GitHub Token 申請步驟與結案刪除雲端資料說明 |
| `data/tools.json` | 更新 | 更新 `trip-expense` 卡片描述涵蓋跨裝置雲端同步、`updatedAt` 更新 |
| `doc/spec/00_overview.md` ~ `03_security_and_release_gate.md` | 同步回寫 | 更新至 `v1.4.0` 雲端同步與雙金鑰保險箱規格 |
| `README.md` | 同步更新 | 更新工具說明與 `v1.4.0` 更新日誌 |

---

## 4. 驗證與發布關卡

1. **冒煙測試 & 回歸測試**：透過 `start-server.ps1` / `stop-server.ps1` 驗證全站端點 HTTP 200、JSON 合法性與 JS 語法無誤。
2. **跨模型紅隊資安審查**：切換 `flash` 模型獨立審查 GitHub API 串接、Token 管理、Base64 UTF-8 編解碼、合併邏輯與 XSS 防護，確認零 Blocker。
3. **發布前人工授權**：呈報《發布前 5 項資安檢查報告》，取得使用者同意後執行 `git commit` / `git push`。
