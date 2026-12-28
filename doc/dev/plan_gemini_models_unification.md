# 📋 開發計畫書：全站 Gemini 模型集中管理與最新世代升級 (`plan_gemini_models_unification`)

> **建立日期**：2026-12-28  
> **目標版本**：`v1.10.0`  
> **狀態**：✅ 已完成（含單元測試、本地伺服器 20/20 回歸、5 頁 Chrome Headless 實測與跨模型 Flash 紅隊審計全數修補）  
> **適用規範**：[AGENTS.md](../../AGENTS.md) · [DESIGN.md](../../DESIGN.md) · [03_security_and_release_gate.md](../spec/03_security_and_release_gate.md)

---

## 1. 背景與目標

Google 於 2026 年 12 月推出 **Gemini Helium (`gemini-helium`)** 取代 `gemini-4-hydrogen`（同價位含免費層級、輸出 Token 減少 40%+ 且速度大幅提升），並已將舊版 `gemini-2.5-*` 系列轉入棄用自動重導向期（`2.5-pro` → `3.8-flash`、`2.5-flash` → `3.5-flash-lite`）。

過去工具箱 5 支 BYOK Gemini 應用各自硬寫模型 `<option>` 與白名單，每次 Google 迭代模型就需同步修改 5 處且容易產生 fallback 落差（例如 `invoice-scanner` 與 `copier-counter` 仍殘留 `'gemini-2.5-flash'`，且未濾除思考型模型 `thought: true` 段落）。

本次重構目標：
1. **建立單一真相來源 (`assets/js/gemini-models.js`)**：集中管理全站 Gemini 模型清單、各場景預設模型、舊模型無痛自動遷移規則、純 DOM `<select>` 渲染與思考型模型回應文字擷取。日後更新模型僅需修改此 1 檔。
2. **全面升級最新世代模型清單**：
   - `gemini-helium`（最新主力／取代 Hydrogen／含免費）— **一般工具與快速查詢預設**
   - `gemini-4-neon`（進階深度推理／付費）— **日文歌詞翻譯解析預設**
   - `gemini-4-carbon`（旗艦重度推理／付費）
   - `gemini-3.8-flash`（均衡高速／取代 2.5 Pro／含免費）
   - `gemini-3.5-flash-lite`（極速輕量／取代 2.5 Flash 系列／含免費）
3. **日文歌詞對讀簿 (`jpn-lyricbook`) 雙層預設分離**：
   - 歌詞翻譯與結構解析主引擎 (`model`)：預設 **`gemini-4-neon`**（高品質翻譯與語意解析）。
   - 查單字與 N5 例句快速引擎 (`quickModel`)：預設 **`gemini-helium`**（高速且低 Token 消耗）。
   - 透過 `modelSchemaVer: 2` 一次性平滑升級舊版預設，同時完整保留使用者未來手動自訂之模型選擇。
4. **統一修補思考型模型回應解析**：
   - 透過 `SuGeminiModels.extractResponseText(data)` 自動濾除 `part.thought === true`，同步修補 `invoice-scanner`、`copier-counter`、`trip-expense` 原本直接取 `parts[0].text` 或未濾除 `thought` 的相容性隱患。

---

## 2. 受影響檔案清單

| 檔案路徑 | 異動類型 | 異動摘要 |
|---|---|---|
| `assets/js/gemini-models.js` | **新增** | 全站共用 Gemini 模型註冊表、情境預設值、舊模型遷移、純 DOM 選單綁定與 `extractResponseText()` |
| `personal-ledger/index.html` & `personal-ledger/app.js` | 修改 | 引入共用模組、動態填充 `#model-select`、改用 `resolve()` 與 `extractResponseText()` |
| `trip-expense/index.html` | 修改 | 引入共用模組、以共用清單取代硬編碼 `ALLOWED_MODELS`、`Prefs` 自動遷移舊模型並修補 `thought` 濾除 |
| `jpn-lyricbook/index.html` & `jpn-lyricbook/byok-shim.js` | 修改 | 引入共用模組（符合嚴格 CSP `'self'`）、主引擎預設 `gemini-4-neon`／快速引擎預設 `gemini-helium`、實作 `modelSchemaVer: 2` 平滑升級 |
| `invoice-scanner/index.html` | 修改 | 引入共用模組、移除硬編碼選單與舊 `2.5-flash` fallback、修補 `parts[0]` 思考段落解析問題 |
| `copier-counter/index.html` | 修改 | 引入共用模組、移除硬編碼選單與舊 `2.5-flash` fallback、修補 `parts[0]` 思考段落解析問題 |
| `doc/spec/00_overview.md`、`01_architecture_and_naming.md`、`03_security_and_release_gate.md`、`README.md` | 同步回寫 | 補齊 `assets/js/gemini-models.js` 架構紀錄、最新模型清單與更新日誌 |

---

## 3. 驗證與驗收標準

1. **單元測試**：驗證 `SuGeminiModels.resolve()`、`LEGACY_MAP`、`extractResponseText()`、`populateSelect()`、`bindSelect()` 以及 `jpn-lyricbook` `modelSchemaVer: 2` 遷移邏輯（涵蓋新裝置、舊預設升級、舊自訂保留、非法字串注入防禦、原型鏈污染鍵 `__proto__` / `constructor`）。
2. **本地伺服器冒煙與全站回歸**：透過 `start-server.ps1 -NoBrowser` 驗證 `/__health`、`assets/js/gemini-models.js` 與 5 支 BYOK 工具全數 `HTTP 200`，並於 Headless Chrome 實測各頁載入零 Console Error、選單自動填充正確且 `localStorage` 舊模型能自動遷移。
3. **跨模型紅隊資安審計**：切換 `flash` 子代理檢查 XSS、原型鏈污染、嚴格 CSP 相容性、模型 ID 驗證與本地伺服器防禦。
4. **發布前 5 項資安檢查報告**：回報使用者並經明確同意後方可提交與推送。
