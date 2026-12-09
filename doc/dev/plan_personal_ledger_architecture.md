# 規劃構想書：個人日常記帳應用程式（`personal-ledger`）架構與資安設計

> **計畫檔案**：`doc/dev/plan_personal_ledger_architecture.md`  
> **文件狀態**：`📝 架構構想草案（尚未開始開發）`  
> **建立日期**：2026-12-09  
> **適用專案**：蘇的工具箱 / SU's TOOLBOX（依據 [AGENTS.md](../../AGENTS.md) 與 [DESIGN.md](../../DESIGN.md)）

---

## 1. 背景與設計目標

延續 [trip-expense](../../trip-expense/index.html)（旅費記帳 PWA）已驗證成功的「純靜態前端 ＋ BYOK 金鑰保險箱 ＋ GitHub REST API 跨裝置雲端同步」架構，規劃打造一款適合**長期日常使用**的個人／家庭記帳網頁 App（預計目錄名稱：`personal-ledger/`）。

與「單趟行程結束後即可結案刪除」的旅費記帳不同，日常記帳具備以下兩大特性，因此架構必須針對**隱私保護**與**長期資料累積**做專門設計：
1. **資料高度敏感**：包含日常消費習慣、薪資收入、固定開支、帳戶餘額與個人財務輪廓，絕不可存放於公開（Public）儲存庫。
2. **資料長期成長**：可能連續記錄 3～10 年以上（累計數千至數萬筆明細），不可將所有紀錄塞進單一 JSON 檔案。

---

## 2. 系統架構：公開前端 ＋ 私有 GitHub Repo 雲端儲存

維持「零伺服器費用、100% 相容 GitHub Pages、iPhone PWA 無痛使用」的核心優勢，採 **「程式碼公開、資料私有隔離」** 的雙 Repo 分離架構：

```mermaid
flowchart LR
    subgraph Devices["跨裝置前端（電腦 / iPhone PWA）"]
        UI["personal-ledger/index.html<br/>深藍儀表板 PWA（架於 sutools 公開站）"]
        IDB["本機 IndexedDB<br/>離線快取 ＋ 本機收據縮圖"]
        Vault["首頁金鑰保險箱 (vault.js)<br/>gemini_api_key + github_ledger_token"]
        Crypto["選配：Web Crypto API<br/>瀏覽器端 AES-256-GCM 加密"]
    end

    subgraph Cloud["雲端服務"]
        Gemini["Google Gemini API<br/>(收據 / 發票拍照辨識)"]
        PrivateRepo["GitHub Private Repo<br/>(例：chipa-su/su-private-data)<br/>僅本人與專用 Token 可存取"]
    end

    UI <--> IDB
    Vault --> UI
    UI -- "x-goog-api-key Header" --> Gemini
    UI --> Crypto
    Crypto <-- "Authorization: Bearer PAT<br/>按月讀寫 JSON 檔" --> PrivateRepo
```

### 為什麼這套架構 CP 值最高？
- **終身免費、免維運後端主機**：前端繼續放公開的 `chipa-su/sutools`（GitHub Pages），資料改存另一個 **Private（私有）Repo**（GitHub 免費帳號可無限建立私有儲存庫）。
- **iPhone 主畫面 PWA 體驗極佳**：採 Fine-grained PAT（透過首頁 `vault.js` 管理）走標準 HTTP Header 認證，完全沒有 Google OAuth 在 iOS 獨立視窗頻繁跳轉重登的痛點。
- **自帶版本控制與時光機**：每次雲端同步都會留存 Git Commit 歷史，萬一誤刪整月資料或覆蓋錯帳，隨時都能從 GitHub 救回歷史版本。

---

## 3. 資安防護分級與邊界分析

### 3.1 風險與防護邊界矩陣

| 潛在風險來源 | 單靠 Private Repo 能防嗎？ | 完整防禦對策 |
| :--- | :---: | :--- |
| **陌生人、網路爬蟲、搜尋引擎** | ✅ **100% 防護** | 私有 Repo 在未授權狀態下直接回傳 `404`，外人連 Repo 存在與否都無法得知 |
| **裝置遺失或惡意瀏覽器外掛** | ⚠️ 需靠端點與權限控管 | 1. 手機／電腦啟用鎖定密碼、不裝不明外掛。<br/>2. 建立專屬 **Fine-grained PAT**，權限**僅限該單一 Private Repo 的 `Contents: Read and write`**（最小權限原則），外洩也不波及其他專案。 |
| **前端網站本身發生 XSS** | ⚠️ 需靠前端資安規範 | 嚴格遵循專案既有規範：零 inline `onclick`、全面事件委派與 `esc()` 跳脫、遠端 JSON 型別與原型鏈消毒、`Object.create(null)`、上線前執行跨模型紅隊審查。 |
| **雲端平台方（明文儲存）** | ⚠️ 平台端技術上可讀 | 若追求「連 GitHub 官方都看不懂帳目」，啟用下方 **Level 2 前端零知識加密（AES-256-GCM）**。 |

### 3.2 三段式安全與架構演進等級

| 等級 | 架構組合 | 安全性與適用情境 |
| :--- | :--- | :--- |
| **Level 1（輕量實用派）** | 公開前端 ＋ **Private Repo** ＋ 專屬 Fine-grained PAT | 外人完全看不到，零伺服器成本、操作最簡單，已滿足 95% 個人日常記帳需求。 |
| **Level 2（極致零知識派）** | Level 1 ＋ **瀏覽器端 AES-256-GCM 加密** | 寫入雲端前在瀏覽器以使用者自訂「主密碼（Passphrase）」加密成密文再上傳，雲端只見亂碼；換裝置時輸入同一組主密碼即可解密還原。 |
| **Level 3（進階資料庫派）** | 依 [AGENTS.md 規則三](../../AGENTS.md) 開立新分支 ＋ **SQLite 後端** | 適合未來需要「跨多年複雜多條件查詢、資產負債關聯報表、或多人高頻同時記帳即時合併」時再升級。 |

### 3.3 Level 2 前端零知識加密設計參考（選配）
使用瀏覽器原生 **Web Crypto API**（零第三方加密套件風險）：
1. **金鑰派生**：使用者輸入主密碼 → 搭配每份檔案隨機 16 bytes `salt`，以 **`PBKDF2-SHA256`（≥ 310,000 iterations）** 派生出 256-bit `AES-GCM` 金鑰（僅存於記憶體或依選擇暫存）。
2. **加解密封裝**：每次寫入生成全新 12 bytes 隨機 `iv`，將明文 JSON 加密為密文與驗證標籤（Auth Tag），上傳格式如下：
   ```json
   {
     "encrypted": true,
     "alg": "AES-256-GCM",
     "kdf": "PBKDF2-SHA256",
     "iter": 310000,
     "salt": "<base64>",
     "iv": "<base64>",
     "ciphertext": "<base64>"
   }
   ```
3. **遺失提醒**：零知識加密代表**忘記主密碼即永久無法解密**，需在介面明確提醒並提供明文 Excel／JSON 定期本機備份。

---

## 4. 長期記帳資料結構與同步策略

### 4.1 解決長期累積與 1MB 限制：按「月份」切檔

GitHub Contents API 單檔直接讀取上限為 `1 MB`。若把多年帳目塞在同一檔案，久了會拖慢速度甚至超限；改採**按月份分檔**即可徹底解決：

```text
su-private-data/                        # 獨立的 GitHub Private Repo
├── README.md                           # 資料倉儲說明
└── ledger/
    ├── config.json                     # 帳戶清單、收支分類、預算設定、常用標籤
    ├── 2026/
    │   ├── 2026-12.json                # 2026 年 12 月明細（約 15~40 KB）
    │   └── ...
    └── 2027/
        ├── 2027-01.json                # 2027 年 1 月明細
        └── ...
```

- **容量估算**：假設每月記錄 200 筆（純文字不含圖），每檔約 `25~35 KB`；連續記帳 **30 年** 也僅約 360 個小檔、總計 ~10 MB，每次開啟只抓「當月」單一檔案，**手機 4G 幾乎瞬間同步**。
- **年度報表**：檢視年報時由前端並行讀取該年 12 個月份檔（並快取於 IndexedDB，僅重抓 SHA 變動的月份），即可快速繪製年度收支趨勢與分類占比。

### 4.2 單月 JSON 資料模型草案（`YYYY-MM.json`）

```json
{
  "schemaVer": 1,
  "month": "2026-12",
  "updated": 1796800000000,
  "deletedIds": [],
  "rows": [
    {
      "id": "m4x9a1bc2d",
      "type": "expense",
      "date": "2026-12-09",
      "time": "12:30",
      "category": "餐飲",
      "account": "信用卡",
      "item": "商業午餐",
      "amount": 220,
      "currency": "TWD",
      "note": "",
      "source": "manual",
      "updatedAt": 1796800000000
    }
  ]
}
```

### 4.3 跨裝置同步與併發防護（沿用 `trip-expense` 紅隊驗證模式）
- **序列化同步鎖 (`syncLocks`)**：針對每個月份檔建立 `running` + `pending` 佇列鎖，避免連續快點記帳產生平行 `PUT` 競態條件。
- **Tombstone 智慧合併**：以 `row.id`、`updatedAt` 與 `deletedIds` 合併兩端變更，並搭配 HTTP `409 Conflict` 自動重拉合併重試。
- **影像不上雲原則**：收據／發票縮圖僅存本機 IndexedDB，不上傳至雲端 JSON，兼顧隱私、速度與 Repo 輕量化。

---

## 5. 功能分期藍圖（Roadmap）

### Phase 1：MVP 核心版
- [ ] 深藍專業儀表板風＋Google Material Symbols Outlined（手機優先 PWA）
- [ ] 支出／收入快速記帳、帳戶別（現金／信用卡／行動支付／銀行）、自訂分類
- [ ] **雙引擎輸入**：可手動輸入，或結合既有發票 QR Code 本地直讀 ＋ Gemini AI（`gemini-4-hydrogen` / `gemini-4-neon`）拍照自動帶入收據與發票
- [ ] 月度收支總覽、分類占比長條圖、關鍵字與分類篩選
- [ ] Private Repo 按月自動同步（串接首頁金鑰保險箱新金鑰 `github_ledger_token`）
- [ ] 匯出單月／指定區間 Excel（`.xlsx`）備份

### Phase 2：進階個人理財版
- [ ] 選配開關：瀏覽器端 **AES-256-GCM 零知識加密**
- [ ] 年度總覽儀表板（12 個月趨勢圖、分類年累計、儲蓄率）
- [ ] 預算管理（各分類月預算進度條與超支提醒）
- [ ] 固定收支範本（房租、水電、串流訂閱一鍵入帳）

### Phase 3：進階資料庫演進（視需求評估）
- [ ] 若未來演進為多成員即時協作或需要跨多年高複雜度查詢，依 [AGENTS.md 規則三](../../AGENTS.md) 開立 `feat/sqlite-personal-ledger` 新分支導入 SQLite 後端。

---

## 6. 正式開工前待確認決策清單

在動手實作前，請與使用者確認以下 4 項偏好：
1. **私有 Repo 名稱**：預計在 GitHub 建立的 Private Repo 名稱（例如 `su-private-data`）為何？
2. **安全等級選擇**：第一版先上 **Level 1（Private Repo + 最小權限 Token）** 即可，還是直接一步到位做 **Level 2（加主密碼 AES-256-GCM 零知識加密）**？
3. **發票辨識整合**：日常記帳是否要內建我們 `invoice-scanner` 的「台灣電子發票 QR Code 直讀 ＋ Gemini AI」一拍入帳功能？
4. **使用人數與幣別**：主要以單人台幣為主，還是需要支援家庭共享（區分付款人／公費私費）與多幣別帳戶？
