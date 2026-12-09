# 📘 開發計畫書：整合「日文歌詞對讀簿 (`jpn-lyricbook`)」至蘇的工具箱

> **版本目標**：`v1.5.0`
> **狀態**：✅ 已實作完工並通過冒煙、回歸與跨模型（Flash）紅隊資安審查（0 Blocker，所有 Suggestions 與 Nits 全數修補完成）
> **依據規範**：[AGENTS.md](../../AGENTS.md)、[DESIGN.md](../../DESIGN.md)、[doc/spec/03_security_and_release_gate.md](../spec/03_security_and_release_gate.md)

---

## 1. 背景與目標

將原本為 `claude.ai` Artifact + BYOK 打造的「日文歌詞對讀簿（`jpn-lyricbook`）」正式重構並整合至「蘇的工具箱（SU's TOOLBOX）」：

1. **AI 引擎統一改接 Google Gemini API**：移除 Anthropic API 呼叫，全面改走 Google Gemini REST API（HTTP Header `x-goog-api-key`，嚴禁 `?key=` Query String），對齊全站雙層引擎選單（預設主力 `gemini-4-hydrogen`，可切換 `gemini-4-neon`、`gemini-2.5-pro`、`gemini-2.5-flash`、`gemini-2.5-flash-lite`），並處理思考模型 `thought` 段落濾除與 429 限流自動退避重試。
2. **BYOK 金鑰集中管理（零子頁面明文輸入框）**：
   - 載入共用的 `../assets/js/vault.js`（`SuVault`）。
   - 直接共用首頁金鑰保險箱的 **`gemini_api_key`** 與 **`github_sync_token`**（使用者已於 GitHub Fine-grained PAT 複選 `chipa-su/sutools` 與 Private Repo `chipa-su/lyrics-data`）。
   - 子頁面移除 API Key / Token 明文密碼輸入框，並自動清理舊版 `localStorage` / `sessionStorage` 殘留金鑰（`lyricbook.byok.ak`、`lyricbook.byok.gh`）。
3. **著作權資料防護**：
   - 商業版權歌詞備份檔（`jpn-lyricbook/data/`）絕不可提交至公開的 `sutools` Repo。
   - 於根目錄 `.gitignore` 排除 `jpn-lyricbook/data/`，並於 `server.js` 黑名單同步阻擋 `jpn-lyricbook/data/` 經由 HTTP 讀取；使用者於瀏覽器透過 `<input type="file">` 匯入備份檔後直接同步至 Private Repo `chipa-su/lyrics-data`。
4. **免編譯純前端與 CSP 強化**：
   - 移除原本的 `src/build-byok.py` 建置腳本與雙份原始碼，改為單一真相來源的模組化純靜態結構：
     - `jpn-lyricbook/index.html`
     - `jpn-lyricbook/app.css`
     - `jpn-lyricbook/byok-shim.js`
     - `jpn-lyricbook/app.js`
     - `jpn-lyricbook/vendor/`（保留本地離線版 `html2canvas.min.js`、`jspdf.umd.min.js`）
   - 外掛腳本設計使頁面 CSP 可移除 `script-src 'unsafe-inline'`，並將 `connect-src` 更新為 `https://generativelanguage.googleapis.com https://api.github.com`。
5. **視覺對齊與入口配置**：
   - 頂部導覽列改採工具箱標準「深藍專業儀表板風 (`--board-bg: #1B2B47`)」與 **Google Material Symbols Outlined** 圖示，新增返回語言學習中心／首頁連結、金鑰與雲端連動徽章；內部 `.sheet` 歌詞對讀紙張與生字簿完整保留優雅日文字體、詞性配色、暗黑模式與 PDF 強制亮色輸出。
   - 入口卡片統一收錄於 **語言學習中心**（`learning-language/topics.json` 第 3 張卡片，指向 `../jpn-lyricbook/`，開新分頁），首頁 `data/tools.json` 之「語言學習中心」卡片同步更新為 `3 主題`。

---

## 2. 資安與程式品質修補清單

1. **API 安全**：Gemini Key 一律走 `x-goog-api-key` Header；GitHub Token 走 `Authorization: Bearer`；強化 CSP 拿掉 `script-src 'unsafe-inline'`。
2. **遠端資料防污染與清洗**：
   - `byok-shim.js` 讀取 GitHub 檔案後透過 `window.__lbSanitizeSong` 驗證與清洗，並以 `Object.create(null)` 存放快取與 `gloss` 對照表，防範原型鏈污染（`__proto__` / `constructor`）。
   - `cfg.owner`、`cfg.repo`、`cfg.branch` 補上 GitHub 名稱白名單驗證（`/^[A-Za-z0-9_.-]+$/`，branch 允許 `/`）。
3. **DOM XSS 與內嵌事件清除**：
   - `testConn()` 狀態輸出改採安全 DOM API（`createElement` + `textContent`），零 `innerHTML` 拼接。
   - 匯出可列印 HTML（歌詞與生字簿）移除 `onclick="window.print()"`，改用 `addEventListener`。
   - `S.settings.pos` 查詢改用 `Object.prototype.hasOwnProperty.call` 安全取值；`TXT.*` 插入處統一經 `esc()` 跳脫。
   - 生字簿 CSV 匯出加入輕量 Excel 公式注入前綴防護（開頭 `=`, `+`, `-`, `@`）。
4. **同步邏輯修補**：
   - 修正 `Store.save()` 遇 `unavailable` 重試時漏帶 `song._rev`（GitHub SHA）導致 422 誤觸衝突分叉的 Bug。
   - 預設目標 Repo 設為 `chipa-su/lyrics-data`（`main` 分支、`lyricbook` 資料夾），保留測試連線時「確認 Repo 為 Private」的安全檢查。
   - 新增「直接列印」按鈕於輸出／列印彈窗（解除過去 `claude.ai` iframe 限制），並全面清除所有 `claude.ai` 殘留文案。

---

## 3. 預計異動檔案清單

| 檔案路徑 | 異動類型 | 說明 |
|---|---|---|
| `.gitignore` | 修改 | 排除 `jpn-lyricbook/data/`，確保版權備份檔永不進公開 Repo |
| `server.js` | 修改 | 敏感檔案黑名單新增阻擋 `jpn-lyricbook/data/` |
| `jpn-lyricbook/index.html` | 重構 | 深藍儀表板頂部導覽列、嚴格 CSP、外掛 `vault.js` / `byok-shim.js` / `app.js` / `app.css` |
| `jpn-lyricbook/app.css` | 新增 | 獨立樣式表（深藍 Header + 保留紙張排版與暗黑模式 + 匯出列印樣式） |
| `jpn-lyricbook/byok-shim.js` | 新增 | Gemini API + SuVault 連動 + GitHub Private Repo 同步層（取代 `src/byok-shim.js`） |
| `jpn-lyricbook/app.js` | 新增 | 主應用邏輯（由 `src/lyric-reader.html` 拆出並完成全部資安、文案與重試修補） |
| `jpn-lyricbook/src/*` | 刪除 | 移除不再使用的 Python 建置腳本與重複原始碼 |
| `jpn-lyricbook/README.md` | 更新 | 改寫為蘇的工具箱 Gemini + Private Repo 整合版使用說明 |
| `learning-language/topics.json` | 修改 | 新增第 3 張卡片「日文歌詞對讀簿 (`jpn-lyricbook`)」 |
| `learning-language/index.html` | 修改 | 更新防快取版本號至 `?v=1.5.0` |
| `data/tools.json` | 修改 | 更新「語言學習中心」版本為 `3 主題` 與說明文字、`updatedAt` |
| `index.html` & `assets/js/portal.js` | 修改 | 更新金鑰保險箱提示說明（涵蓋日文歌詞對讀簿與多選 Repo）與 `?v=1.5.0` |
| `doc/spec/00~03` & `README.md` | 修改 | 完工後依 4 項核對清單同步至 `v1.5.0` |

---

## 4. 驗證與發布計畫

1. **冒煙測試**：`.\start-server.ps1` 啟動伺服器，驗證 `/__health`、首頁、語言學習中心與 `jpn-lyricbook/` 各靜態資源皆回傳 `HTTP 200`，並驗證 `.\stop-server.ps1` 乾淨關閉。
2. **回歸與安全測試**：確認既有 6 項工具與活文件連結正常，且 `server.js` 成功以 `HTTP 403` 阻擋 `.git`、`server.js` 與 `jpn-lyricbook/data/`。
3. **跨模型紅隊審查**：委派不同模型（`flash`）之 `research` 子代理獨立審計所有新改動，修補至 `0 Blocker`。
4. **發布關卡**：呈報《發布前 5 項資安檢查報告》，待使用者明確回覆同意後方執行 Git commit / push。
