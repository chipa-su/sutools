# 開發計畫書：個人日常記帳應用程式 MVP（`personal-ledger`）

> **計畫檔案**：`doc/dev/plan_personal_ledger_mvp.md`  
> **版本**：`v2.1 Final（定案開工版）`  
> **上游架構文件**：[plan_personal_ledger_architecture.md](plan_personal_ledger_architecture.md)  
> **文件狀態**：`✅ 已實作完成（已通過冒煙測試、回歸測試與跨模型 Flash 紅隊資安審計與全數修復）`  
> **最後更新**：2026-12-09  
> **適用規範**：[AGENTS.md](../../AGENTS.md) · [DESIGN.md](../../DESIGN.md) · [03_security_and_release_gate.md](../spec/03_security_and_release_gate.md)

---

## 1. 最終定案規格（User Sign-off）

1. **GitHub 私有資料倉儲**：預設對接 **`su-private-data`**（獨立 Private Repo，預設 branch `main`，路徑前綴 `ledger/`；支援於設定面板切換新 Repo 名稱）。
2. **安全防護等級**：**Level 1（Private Repo ＋ 專屬最小權限 Token）**，首頁 `vault.js` 新增 **`github_ledger_token`**，僅授權 `su-private-data` 單一倉儲的 `Contents: Read and write` 權限。
3. **憑證照片同步與容量監控（定案：方案 B）**：
   - 手機直拍／上傳憑證預設壓縮參數：**長邊 `1600px`、JPEG 品質 `0.8`**（發票細字與統編銳利清晰）。
   - 照片壓縮後同時快取於本機 IndexedDB `receipts` store，並單獨同步至私有 Repo 路徑 `ledger/YYYY/receipts/YYYY-MM/<id>.jpg`（不塞進 JSON 確保記帳秒開），支援**手機拍照、電腦端檢視原圖與匯出完整含圖 Excel**。
   - **500 MB 容量提醒**：同步時呼叫 GitHub Repos API（`GET /repos/{owner}/{repo}` 讀取 `size` KB）；當偵測到私有 Repo 容量 **≥ 500 MB（`512,000 KB`）** 時，介面頂部顯示明顯提醒橫幅，建議使用者開立新的年度 Private Repo 並一鍵切換。
4. **發票辨識雙引擎整合**：內建 **`jsQR` 本地台灣電子發票 QR Code 直讀** ＋ **Gemini AI**（`gemini-4-hydrogen` / `gemini-4-neon` / `gemini-2.5-flash`，一律走 `x-goog-api-key` Header）拍照自動帶入收據與發票資訊。
5. **使用情境與幣別**：**單人日常使用 ＋ 台幣（`TWD`）**為主，手機優先 PWA，兼顧桌面端整理對帳。
6. **可編修分類標籤**：
   - 預設支出分類（10 項）：`公-餐飲`、`公-禮品`、`福-課程`、`文具`、`印刷`、`軟硬體`、`書籍`、`加油`、`雜貨`、`其他`。
   - 預設收入分類：`薪資`、`請款/撥款`、`其他收入`。
   - 支援在設定面板隨時**新增、改名、調整順序、刪除**分類，並同步寫入 `ledger/config.json`（改名時可選擇一併批次更新當月既有紀錄）。
7. **內／外帳區分標籤（`內` / `外`）**：
   - 每筆帳目皆含 `bookType` 欄位（`internal` 顯示 **`內`**、`external` 顯示 **`外`**）。
   - 月度 KPI 總覽、分類占比視覺條、明細搜尋與 Excel 匯出皆支援即時切換 **「全部 / 僅內帳 / 僅外帳」**。
8. **財政部統一發票對獎功能（含執行業務統編修正）**：
   - **執行業務統編領獎規則**：執行業務事務所等非營業人打統編之發票**可正常領獎**，因此所有含發票號碼之紀錄（不論是否打統編）皆完整參與對獎與獎金計算；含買方統編時僅顯示溫和資訊徽章（`統編：XXXXXXXX（執行業務可正常領獎）`），不誤判為不可領獎。
   - **開獎號碼輸入三合一 ＋ 自動抓號範本**：
     1. **手動輸入／編修**：依雙月期別（如 `115年 09-10月`）輸入特別獎、特獎、3 組頭獎並同步存於 `ledger/lottery.json`。
     2. **貼上文字／上傳截圖由 Gemini AI 自動解析填入**：直接貼開獎新聞文字或傳財政部開獎截圖，AI 自動提取所有獎號填入表單。
     3. **前往財政部當期開獎頁 ↗ 直連**：依選擇期別自動組合 `https://www.etax.nat.gov.tw/etw-main/ETW183W2_<民國年3碼><單數月2碼>/`（附 `rel="noopener noreferrer"`）。
     4. **選配 GitHub Actions 自動排程範本**：隨附 `personal-ledger/github-action-template/fetch-invoice-lottery.yml`，供使用者放入 `su-private-data/.github/workflows/` 於每逢單數月 25 日自動抓取財政部開獎號碼寫入 `ledger/lottery.json`。

---

## 2. 資料結構設計（`su-private-data/ledger/`）

```text
su-private-data/
├── .github/workflows/
│   └── fetch-invoice-lottery.yml       # （選配）單數月 25 日自動抓取財政部開獎號碼
└── ledger/
    ├── config.json                     # 自訂分類清單、帳戶清單、預設設定
    ├── lottery.json                    # 各雙月期財政部開獎號碼
    └── 2026/
        ├── 2026-12.json                # 2026 年 12 月明細（按月切檔）
        └── receipts/2026-12/
            └── m4x9a1bc2d.jpg          # 長邊 1600px / JPEG 0.8 憑證圖
```

### 2.1 單筆帳目資料模型（`YYYY-MM.json` 內 `rows[]`）

```json
{
  "id": "m4x9a1bc2d",
  "type": "expense",
  "bookType": "external",
  "date": "2026-12-09",
  "time": "12:30",
  "category": "公-餐飲",
  "account": "信用卡",
  "item": "會議便當 6 份",
  "vendor": "某某餐盒",
  "amount": 960,
  "currency": "TWD",
  "invoiceNo": "AB12345678",
  "invoicePeriod": "2026-11-12",
  "sellerId": "12345678",
  "buyerId": "87654321",
  "hasReceipt": true,
  "receiptPath": "ledger/2026/receipts/2026-12/m4x9a1bc2d.jpg",
  "note": "專案檢討會餐費",
  "source": "qr+ai",
  "updatedAt": 1796800000000
}
```

---

## 3. 新增與異動檔案清單

### 3.1 新增目錄與檔案（`personal-ledger/`）
- `personal-ledger/index.html`：主應用程式（深藍專業儀表板風＋Google Material Symbols Outlined）。
- `personal-ledger/manifest.webmanifest`：PWA 設定檔（iPhone「加入主畫面」）。
- `personal-ledger/icon-192.png`、`personal-ledger/icon-512.png`、`personal-ledger/apple-touch-icon.png`：PWA 圖示。
- `personal-ledger/github-action-template/fetch-invoice-lottery.yml`：單數月 25 日自動抓取財政部開獎頁之 GitHub Actions 範本。

### 3.2 入口首頁與金鑰保險箱擴充
- `index.html`：於 `#vault-key-name` 新增 `github_ledger_token` 選項，更新適用工具說明與快取版號 `?v=1.6.0`。
- `assets/js/portal.js`：於 `updateVaultFieldHints()` 補充 `github_ledger_token` 提示文案（指引勾選 `su-private-data` 單一 Repo 與 `Contents: Read and write`）。
- `data/tools.json`：新增 `personal-ledger` 工具卡片（`category: "生活理財"`、`icon: "savings"`、`openInNewTab: true`）。

---

## 4. 資安與紅隊前置規範

- **零 `innerHTML` 未跳脫注入**：所有動態字串一律經 `esc()` 或 `textContent`，圖片 `src` 僅允許合法 `data:image/(jpeg|jpg|png|webp);base64,` 驗證通過之字串。
- **零 inline event handler**：全面使用 `addEventListener` 與事件委派（`data-action` / `data-id`）。
- **金鑰安全傳遞**：透過 `SuVault.getKey()` 取得，Gemini API 走 `x-goog-api-key` Header，GitHub API 走 `Authorization: Bearer <token>` Header，且不允許使用者透過輸入非法 owner/repo 字串造成路徑注入（嚴格驗證 `^[a-zA-Z0-9_.-]+$`）。
- **Excel 公式注入防護**：按需載入 `../trip-expense/exceljs.min.js`，匯出儲存格字串若以 `=`、`+`、`-`、`@`、`\t`、`\r` 開頭，自動前綴單引號 `'`；憑證圖透過 `wb.addImage()` 內嵌於專屬欄位並自動調整列高。
- **外部連結安全**：所有 `target="_blank"` 連結皆含 `rel="noopener noreferrer"`。

---

## 5. 驗證與發布計畫

1. 啟動本地 `server.js`（`start-server.ps1`），驗證 `/__health`、首頁、`personal-ledger/` 與既有全部工具回應 `HTTP 200`，並以 `stop-server.ps1` 乾淨關閉。
2. 呼叫不同模型子代理執行**紅隊資安審計（Red Team Audit）**，修復所有發現問題。
3. 同步更新 `doc/spec/00_overview.md`、`01_architecture_and_naming.md`、`02_portal_and_ui_design.md`、`03_security_and_release_gate.md` 與 `README.md`。
4. 提交《發布前 5 項資安檢查報告》，待使用者審閱同意後再執行 Git 提交。
