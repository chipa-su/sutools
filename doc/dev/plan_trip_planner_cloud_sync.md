# 📋 開發計畫：行程規劃板 (`trip-planner`) 跨裝置私有雲同步

> **建立日期**：2026-12-30  
> **目標版本**：`v1.12.0`  
> **計畫狀態**：✅ 已完成（2026-12-30）  
> **對應工具**：`trip-planner/index.html`

---

## 1. 背景與目標

目前「行程規劃板 (`trip-planner`)」將所有多行程資料存放於單一裝置瀏覽器的 `localStorage["tripboard_trips_v1"]` 中，缺乏跨裝置即時同步能力（只能透過 Excel 匯出入或一次性 QR Code／URL Hash 快照搬運）。

本計畫將複用「蘇的工具箱」既有之**個人私有雲端倉儲 `chipa-su/su-private-data`**（Private Repo）與首頁集中式 BYOK 金鑰保險箱 (`assets/js/vault.js`)，為 `trip-planner` 建置無痛、低干擾且高資安的跨裝置雙向同步功能：

1. **零重複設定**：自動引入 `../assets/js/vault.js`，沿用首頁已設定之 `github_sync_token`（備援 `github_ledger_token`），工具頁內不放置明文 Token 輸入框。
2. **一趟行程一檔設計**：雲端路徑為 `chipa-su/su-private-data`（`main` 分支）之 `trip-planner/trips/<tripId>.json`，多趟行程彼此獨立，不互蓋衝突。
3. **隱私強制護欄**：每次寫入／刪除前強制呼叫 `assertPrivateRepo()` 驗證 `private === true`，嚴禁行程／住宿／筆記外洩至公開 Repo。
4. **自動同步＋手動按鈕兼具**：
   - 開啟頁面背景自動拉取合併最新進度（利用 GitHub Contents API `sha` 跳過未變更檔案，省流量且秒開）。
   - 編輯行程、拖拉卡片、或於手機「今天模式」勾選待辦清單後，本機即時存檔並於防抖 2 秒後自動背景上雲；離線期間標記為待同步，連網恢復時自動補傳。
   - 頂欄新增精簡「☁️ 雲端同步」按鈕與狀態燈，點擊可開啟同步對話框手動雙向同步並檢視所有行程之單一去重狀態清單。
5. **不汙染雲端與防誤刪／復活機制**：
   - 首次開啟產生的「預設示範行程（倫敦 35 個點）」與完全空白行程不主動上傳，待實際編輯或手動點上傳後才上雲。
   - 刪除已同步之行程時，確認視窗提供「☑ 同時刪除雲端備份」選項（預設勾選），支援離線佇列 `pendingDeletes` 補刪，並等待上傳佇列完成防止復活競態。
   - 若發生雙端離線同時修改且遠端較新，會先將本機未上傳版本自動另存為 `（本機衝突備份）` 再更新原行程，確保零資料遺失。
6. **既有功能 100% 保留**：Excel 匯出入、Google My Maps (KML/CSV)、QR Code 分享連結、列印與今天模式維持原樣。

---

## 2. 雲端資料結構與本機中繼狀態

### 2.1 雲端檔案路徑與格式
- Repo：`chipa-su/su-private-data`（Private Repo，分支 `main`）
- 路徑：`trip-planner/trips/<safeTripId>.json`
- JSON Schema（與本機 `saveStore.trips[id]` 相容並加 `schemaVer` 與 `id`）：
  ```json
  {
    "schemaVer": 1,
    "id": "t...",
    "v": 3,
    "title": "倫敦七日遊",
    "start": "2026-07-01",
    "prefs": { "mode": "full", "area": true, "note": true, "map": true },
    "seq": 35,
    "events": [["e1", { "n": "...", "c": "shop", "a": "...", "m": "...", "g": "", "tm": "" }]],
    "pool": ["e1"],
    "days": [{ "m": [], "a": [], "e": [] }],
    "notes": [{ "id": "n...", "t": "todo", "title": "...", "body": "...", "day": null, "col": false }],
    "updatedAt": 1798600000000
  }
  ```

### 2.2 本機中繼狀態（獨立 Key，零破壞向下相容）
- Key：`tripboard_cloud_meta_v1`（不動既有 `tripboard_trips_v1` 格式）
- 內容：
  - `dirtyIds`: string[]（有待上傳異動的 `tripId`）
  - `pendingDeletes`: string[]（離線時使用者勾選連雲端刪除、待補刪的 `tripId`）
  - `syncedAt`: Record<string, number>（各 `tripId` 最後成功同步時的 `updatedAt`）
  - `cloudShas`: Record<string, string>（各 `tripId` 上次已知的 GitHub 檔案 SHA）

---

## 3. 資安與邊界防護設計

1. **ID 與路徑白名單 (`safeTripId`)**：僅允許 `/^[a-zA-Z0-9_-]{2,64}$/` 且封鎖 `__proto__`、`constructor`、`prototype`，杜絕路徑穿越與原型鏈污染。
2. **遠端 JSON 嚴格消毒 (`sanitizeRemoteTrip`)**：
   - 白名單重建 `events`（驗證 `CATS` 類別、`validUrl` 僅允許 `http://`/`https://`、時間格式驗證）、`days`（1–30 天，過濾非法與重複事件 ID）、`pool`（去除重複並補回孤兒事件）、`notes`（透過 `normalizeNotes` 正規化）。
3. **Private Repo 強制驗證 (`assertPrivateRepo`)**：任何 `PUT` / `DELETE` 前均先查驗 Repo 元資料 `private === true`；監聽 `storage` 事件若金鑰變動則重置快取旗標。
4. **競態與 409 衝突保護**：
   - 推送與刪除共用序列化佇列，刪除前必先 `await` 上傳佇列完成且加入 `deletingIds` 阻擋正在排隊的上傳。
   - 遇 `409 Conflict` 時重抓遠端最新版本與 `sha`，不盲蓋他人更新。
5. **頁面切換不掉檔**：監聽 `visibilitychange`（`hidden`）與 `pagehide` 立即執行 `flushSave()`。
6. **DOM 安全渲染**：同步對話框與行程清單所有動態字串一律使用 `esc()` 或 `textContent`，外部／首頁連結加 `rel="noopener noreferrer"`。

---

## 4. 實作清單

- [x] `trip-planner/index.html`：
  - 引入 `../assets/js/vault.js?v=1.6.1`。
  - 新增雲端同步按鈕 CSS、狀態指示燈與 `#syncDlg` 樣式。
  - 頂欄新增 `#btnSync` 按鈕；新增 `<dialog id="syncDlg">`；升級 `#btnDelTrip` 刪除確認視窗（條件顯示「同時刪除雲端備份」勾選框）。
  - 實作 `CloudSync` 模組（UTF-8 Base64 編解碼、`assertPrivateRepo`、`safeTripId`、`sanitizeRemoteTrip`、`serializeTrip`、`listCloudTrips`、`fetchCloudTrip`、`pushTrip`、`deleteCloudTrip`、`syncAll`、`schedulePush`）。
  - 串接 `flushSave`、`defaultTripData`（標記不自動上傳）、`blankTripData`、`applyTrip`、跨分頁 `storage` 監聽、`online` 補傳、`visibilitychange`/`pagehide` 保底存檔。
  - 更新操作手冊 `#helpDlg` 第 8 節「存檔與分享」。
- [x] 驗證與紅隊審計：
  - 撰寫單元測試腳本驗證 JS 語法、`safeTripId`、`sanitizeRemoteTrip`、衝突備份合併、示範行程不自動上傳、UTF-8 Base64 編解碼。
  - 本地伺服器冒煙、全站回歸與 Headless Chrome 實測 `trip-planner/index.html`。
  - 切換不同模型（Flash）執行跨模型紅隊資安與邏輯審計（回報 5 Blocker + 4 Medium + 3 Low），全數修補並複驗通過。
- [x] 回寫規格書與文件：
  - 4 項 Spec 落差核對，更新 `doc/spec/00_overview.md`、`01_architecture_and_naming.md`、`03_security_and_release_gate.md`、`README.md` 與 `index.html`（金鑰說明補強行程規劃板），並將本計畫書標記為 ✅ 已完成。
- [x] 提交《發布前 5 項資安檢查報告》待使用者同意後再執行 Git 發布。
