/**
 * 蘇的工具箱 (SU's TOOLBOX) — BYOK 本地金鑰保險箱模組 (vault.js v1.3)
 * -----------------------------------------------------------------
 * 資安與跨分頁／iOS 主畫面 Standalone 設計原則 (doc/spec/03_security_and_release_gate.md)：
 * 1. 前端程式碼與 GitHub 儲存庫中 100% 不存放任何硬編碼 API Key。
 * 2. 所有需要 API Key 的子工具統一由共用模組 `SuVault` 集中管理，維持單一真相來源。
 * 3. 電腦與一般瀏覽器可跨新分頁自動共享；針對 iOS「加入主畫面」獨立 App 沙盒隔離限制，
 *    內建原生 Top-Layer `<dialog>` 共用保險箱彈窗 (`SuVault.openModal`)，於任何子工具點擊
 *    金鑰按鈕即可原地設定（Standalone 模式自動預設「Local 本機記憶」），不跳離 App 至 Safari。
 * 4. 全程純 DOM API (`createElement` / `textContent`) 零 `innerHTML`、零 inline handler，
 *    100% 相容嚴格 CSP (`script-src 'self'`)。
 */

(function (global) {
  'use strict';

  const STORAGE_PREFIX = 'su_toolbox_vault_';
  const DEFAULT_TTL_MS = 8 * 60 * 60 * 1000; // 8 小時自動過期銷毀

  const KEY_META = {
    gemini_api_key: {
      optionLabel: 'gemini_api_key — Google Gemini AI 辨識工具共用金鑰',
      placeholder: '貼上您的 Gemini API Key (AIza...)...',
      helpHref: 'https://aistudio.google.com/app/apikey',
      helpText: '點此前往 Google AI Studio 免費取用 ↗',
      hint: '用於個人日常記帳（發票與對獎辨識）、日文歌詞對讀簿、旅費收據、發票報帳與影印機讀數 AI 辨識。'
    },
    github_sync_token: {
      optionLabel: 'github_sync_token — GitHub 跨裝置雲端同步共用 Token (su-private-data / lyrics-data)',
      placeholder: '貼上 GitHub Fine-grained PAT (github_pat_...)...',
      helpHref: 'https://github.com/settings/personal-access-tokens/new',
      helpText: '點此前往 GitHub 建立專用 Token ↗',
      hint: '建議建立 Fine-grained PAT：Repository access 選 Only select repositories → 勾選 su-private-data（個人記帳／旅費記帳／行程規劃板）與 lyrics-data（歌詞庫），Permissions 僅開 Contents: Read and write。'
    },
    github_ledger_token: {
      optionLabel: 'github_ledger_token —（選配獨立）個人日常記帳專用 Token (僅 su-private-data)',
      placeholder: '貼上個人記帳專用 GitHub Fine-grained PAT (github_pat_...)...',
      helpHref: 'https://github.com/settings/personal-access-tokens/new',
      helpText: '點此前往 GitHub 建立專用 Token ↗',
      hint: '【選配獨立 Token】若想把記帳權限獨立分開，建立 Fine-grained PAT 僅勾選 su-private-data（Contents: Read and write）；留空時個人記帳會自動沿用 github_sync_token。'
    }
  };
  const KEY_ORDER = ['gemini_api_key', 'github_sync_token', 'github_ledger_token'];

  function sanitizeKeyName(keyName) {
    return String(keyName || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  }

  function maskSecret(val) {
    const s = String(val || '');
    if (s.length > 8) {
      return s.slice(0, 4) + '••••••••' + s.slice(-3);
    }
    return '••••••••';
  }

  function isStandaloneMode() {
    try {
      return Boolean(
        global.navigator && global.navigator.standalone === true ||
        (global.matchMedia && global.matchMedia('(display-mode: standalone)').matches)
      );
    } catch (_) {
      return false;
    }
  }

  // 本分頁原地修改金鑰後，同步廣播給頁面內既有的 storage 與自訂事件監聽器，無須重整即可即時刷新狀態
  function notifyVaultChanged(storageKey) {
    try {
      if (typeof global.dispatchEvent !== 'function') return;
      global.dispatchEvent(new CustomEvent('su-vault-changed', {
        detail: { key: storageKey || null }
      }));
      try {
        global.dispatchEvent(new StorageEvent('storage', {
          key: storageKey || null,
          url: global.location ? global.location.href : ''
        }));
      } catch (_) {
        const ev = new Event('storage');
        try { Object.defineProperty(ev, 'key', { value: storageKey || null }); } catch (__) {}
        global.dispatchEvent(ev);
      }
    } catch (_) {}
  }

  let modalDialog = null;
  let modalRefs = null;
  let activeOnChanged = null;

  function ensureModalStyle() {
    if (typeof document === 'undefined' || document.getElementById('su-vault-modal-style')) return;
    const style = document.createElement('style');
    style.id = 'su-vault-modal-style';
    style.textContent = [
      'dialog.su-vm-dlg{margin:auto;padding:0;border:none;border-radius:14px;width:min(520px,94vw);max-height:90dvh;overflow:hidden;background:#FFFFFF;color:#17233B;box-shadow:0 18px 50px rgba(15,23,42,.38);font-family:"Noto Sans TC","PingFang TC","Microsoft JhengHei",system-ui,-apple-system,sans-serif}',
      'dialog.su-vm-dlg::backdrop{background:rgba(15,23,42,.55);backdrop-filter:blur(2px)}',
      'dialog.su-vm-dlg[open]{display:flex;flex-direction:column}',
      '.su-vm-hd{background:#1B2B47;color:#F4F7FD;padding:14px 18px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-shrink:0}',
      '.su-vm-hd h2{margin:0;font-size:15px;font-weight:700;letter-spacing:.3px;display:flex;align-items:center;gap:8px;color:#F4F7FD}',
      '.su-vm-x{width:30px;height:30px;border:none;border-radius:8px;background:rgba(255,255,255,.12);color:#F4F7FD;font-size:20px;line-height:1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}',
      '.su-vm-x:hover{background:rgba(255,255,255,.24)}',
      '.su-vm-bd{padding:16px 18px;overflow-y:auto;display:flex;flex-direction:column;gap:13px;font-size:13px;line-height:1.6}',
      '.su-vm-note{background:#EEF6FF;border:1px solid #BFDBFE;color:#1E3A8A;border-radius:9px;padding:10px 12px;font-size:12px;line-height:1.6}',
      '.su-vm-note.ios{background:#ECFDF5;border-color:#A7F3D0;color:#065F46}',
      '.su-vm-f{display:flex;flex-direction:column;gap:5px}',
      '.su-vm-f label{font-size:12px;font-weight:700;color:#334155;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}',
      '.su-vm-f a{color:#0B7285;font-weight:600;text-decoration:none}',
      '.su-vm-f a:hover{text-decoration:underline}',
      '.su-vm-f select,.su-vm-f input{width:100%;box-sizing:border-box;padding:9px 11px;border:1px solid #CBD5E1;border-radius:8px;font-size:13px;font-family:inherit;color:#17233B;background:#FFFFFF;outline:none}',
      '.su-vm-f select:focus,.su-vm-f input:focus{border-color:#0B7285;box-shadow:0 0 0 3px rgba(11,114,133,.14)}',
      '.su-vm-hint{font-size:11.5px;color:#5B6B85;line-height:1.55}',
      '.su-vm-list{background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:9px 11px;display:flex;flex-direction:column;gap:5px;font-size:12px;color:#334155}',
      '.su-vm-row{font-family:"IBM Plex Mono","Consolas",monospace;font-size:11.5px;word-break:break-all}',
      '.su-vm-msg{font-size:12px;font-weight:600;min-height:18px;color:#047857}',
      '.su-vm-msg.err{color:#C92A2A}',
      '.su-vm-ft{padding:12px 18px 16px;border-top:1px solid #E2E8F0;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;background:#F8FAFC;flex-shrink:0}',
      '.su-vm-ft-r{display:flex;align-items:center;gap:8px}',
      '.su-vm-btn{padding:8px 14px;border-radius:8px;font-size:13px;font-weight:600;font-family:inherit;cursor:pointer;border:1px solid #CBD5E1;background:#FFFFFF;color:#17233B}',
      '.su-vm-btn:hover{background:#F1F5F9}',
      '.su-vm-btn.pri{background:#0B7285;border-color:#0B7285;color:#FFFFFF}',
      '.su-vm-btn.pri:hover{background:#095C6B}',
      '.su-vm-btn.del{background:#FFF5F5;border-color:#FECACA;color:#B91C1C}',
      '.su-vm-btn.del:hover{background:#FEE2E2}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(style);
  }

  function buildModal() {
    if (modalDialog && modalDialog.isConnected) return modalDialog;
    ensureModalStyle();

    const dlg = document.createElement('dialog');
    dlg.className = 'su-vm-dlg';
    dlg.setAttribute('aria-modal', 'true');
    dlg.setAttribute('aria-labelledby', 'su-vm-title');

    // Header
    const hd = document.createElement('div');
    hd.className = 'su-vm-hd';
    const h2 = document.createElement('h2');
    h2.id = 'su-vm-title';
    h2.textContent = '🔐 本地 API 金鑰保險箱 (BYOK Vault)';
    const closeX = document.createElement('button');
    closeX.type = 'button';
    closeX.className = 'su-vm-x';
    closeX.setAttribute('aria-label', '關閉視窗');
    closeX.textContent = '×';
    hd.appendChild(h2);
    hd.appendChild(closeX);

    // Body
    const bd = document.createElement('div');
    bd.className = 'su-vm-bd';

    const notice = document.createElement('div');
    notice.className = 'su-vm-note';
    bd.appendChild(notice);

    // Key name select
    const fKey = document.createElement('div');
    fKey.className = 'su-vm-f';
    const lKey = document.createElement('label');
    lKey.setAttribute('for', 'su-vm-key');
    lKey.textContent = '金鑰用途 / 識別名稱 (Key ID)';
    const sKey = document.createElement('select');
    sKey.id = 'su-vm-key';
    KEY_ORDER.forEach(k => {
      const opt = document.createElement('option');
      opt.value = k;
      opt.textContent = KEY_META[k].optionLabel;
      sKey.appendChild(opt);
    });
    fKey.appendChild(lKey);
    fKey.appendChild(sKey);
    bd.appendChild(fKey);

    // Secret input
    const fVal = document.createElement('div');
    fVal.className = 'su-vm-f';
    const lVal = document.createElement('label');
    lVal.setAttribute('for', 'su-vm-val');
    const lValText = document.createElement('span');
    lValText.textContent = 'API 金鑰內容 (Secret Value)';
    const helpLink = document.createElement('a');
    helpLink.target = '_blank';
    helpLink.rel = 'noopener noreferrer';
    lVal.appendChild(lValText);
    lVal.appendChild(helpLink);
    const iVal = document.createElement('input');
    iVal.type = 'password';
    iVal.id = 'su-vm-val';
    iVal.autocomplete = 'off';
    const hint = document.createElement('div');
    hint.className = 'su-vm-hint';
    fVal.appendChild(lVal);
    fVal.appendChild(iVal);
    fVal.appendChild(hint);
    bd.appendChild(fVal);

    // Scope select
    const fScope = document.createElement('div');
    fScope.className = 'su-vm-f';
    const lScope = document.createElement('label');
    lScope.setAttribute('for', 'su-vm-scope');
    lScope.textContent = '儲存範圍 (Storage Scope)';
    const sScope = document.createElement('select');
    sScope.id = 'su-vm-scope';
    const optLocal = document.createElement('option');
    optLocal.value = 'local';
    optLocal.textContent = 'Local 本機記憶（推薦個人手機／主畫面 App：長期保留免重複輸入）';
    const optTtl = document.createElement('option');
    optTtl.value = 'ttl';
    optTtl.textContent = '暫存模式（跨分頁共享，8 小時後自動過期銷毀，適合公用電腦）';
    sScope.appendChild(optLocal);
    sScope.appendChild(optTtl);
    fScope.appendChild(lScope);
    fScope.appendChild(sScope);
    bd.appendChild(fScope);

    // Configured keys status
    const fStat = document.createElement('div');
    fStat.className = 'su-vm-f';
    const lStat = document.createElement('label');
    lStat.textContent = '目前已設定的金鑰狀態';
    const statusList = document.createElement('div');
    statusList.className = 'su-vm-list';
    fStat.appendChild(lStat);
    fStat.appendChild(statusList);
    bd.appendChild(fStat);

    const msgBox = document.createElement('div');
    msgBox.className = 'su-vm-msg';
    msgBox.setAttribute('aria-live', 'polite');
    bd.appendChild(msgBox);

    // Footer
    const ft = document.createElement('div');
    ft.className = 'su-vm-ft';
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'su-vm-btn del';
    clearBtn.textContent = '清除全部金鑰';
    const ftRight = document.createElement('div');
    ftRight.className = 'su-vm-ft-r';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'su-vm-btn';
    closeBtn.textContent = '關閉';
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'su-vm-btn pri';
    saveBtn.textContent = '儲存至本機';
    ftRight.appendChild(closeBtn);
    ftRight.appendChild(saveBtn);
    ft.appendChild(clearBtn);
    ft.appendChild(ftRight);

    dlg.appendChild(hd);
    dlg.appendChild(bd);
    dlg.appendChild(ft);
    document.body.appendChild(dlg);

    function syncHints() {
      const m = KEY_META[sKey.value] || KEY_META.gemini_api_key;
      iVal.placeholder = m.placeholder;
      helpLink.href = m.helpHref;
      helpLink.textContent = m.helpText;
      hint.textContent = m.hint;
    }

    function refreshStatus() {
      statusList.textContent = '';
      const keys = SuVault.listConfiguredKeys();
      if (!keys.length) {
        const empty = document.createElement('div');
        empty.textContent = '目前此瀏覽器／主畫面 App 尚無儲存任何金鑰（零機密殘留狀態）。';
        statusList.appendChild(empty);
        return;
      }
      keys.forEach(k => {
        const row = document.createElement('div');
        row.className = 'su-vm-row';
        row.textContent = '🔑 ' + k.name + ' : ' + k.masked + ' [' + k.scope + ']';
        statusList.appendChild(row);
      });
    }

    function showMsg(text, isErr) {
      msgBox.className = isErr ? 'su-vm-msg err' : 'su-vm-msg';
      msgBox.textContent = text || '';
    }

    function closeDlg() {
      iVal.value = '';
      showMsg('');
      if (typeof dlg.close === 'function' && dlg.open) dlg.close();
      else dlg.removeAttribute('open');
    }

    sKey.addEventListener('change', () => {
      syncHints();
      showMsg('');
    });
    closeX.addEventListener('click', closeDlg);
    closeBtn.addEventListener('click', closeDlg);
    dlg.addEventListener('click', e => {
      if (e.target === dlg) closeDlg();
    });
    dlg.addEventListener('close', () => {
      iVal.value = '';
      showMsg('');
      activeOnChanged = null;
    });

    saveBtn.addEventListener('click', () => {
      const kName = sKey.value;
      const kVal = iVal.value.trim();
      const kScope = sScope.value || 'local';
      if (!kVal) {
        showMsg('請貼上金鑰內容後再按儲存。', true);
        iVal.focus();
        return;
      }
      const ok = SuVault.setKey(kName, kVal, kScope);
      if (ok) {
        iVal.value = '';
        refreshStatus();
        showMsg('✓ 已儲存「' + kName + '」並即時套用至目前工具！', false);
        if (typeof activeOnChanged === 'function') {
          try { activeOnChanged(kName); } catch (_) {}
        }
      } else {
        showMsg('儲存失敗，請確認瀏覽器未停用本機儲存空間。', true);
      }
    });

    clearBtn.addEventListener('click', () => {
      SuVault.clearAll();
      iVal.value = '';
      refreshStatus();
      showMsg('已清除此裝置儲存的所有金鑰。', false);
      if (typeof activeOnChanged === 'function') {
        try { activeOnChanged(null); } catch (_) {}
      }
    });

    modalDialog = dlg;
    modalRefs = { notice, sKey, iVal, sScope, syncHints, refreshStatus, showMsg };
    return dlg;
  }

  const SuVault = {
    isStandalone: isStandaloneMode,

    /**
     * 儲存金鑰至本地瀏覽器 (支援跨分頁讀取與自動過期銷毀)
     * @param {string} keyName - 金鑰識別名 (例如 'gemini_api_key')
     * @param {string} secretValue - 金鑰內容
     * @param {'ttl'|'session'|'local'} scope - 'ttl'/'session' 為 8 小時自動銷毀，'local' 為本機長期保留
     */
    setKey(keyName, secretValue, scope = 'ttl') {
      const cleanName = sanitizeKeyName(keyName);
      if (!cleanName) throw new Error('無效的金鑰名稱');
      const fullKey = STORAGE_PREFIX + cleanName;
      const trimmedVal = String(secretValue || '').trim();

      try {
        localStorage.removeItem(fullKey);
        sessionStorage.removeItem(fullKey);
        if (cleanName === 'gemini_api_key') {
          localStorage.removeItem('gemini_api_key');
        }

        if (!trimmedVal) {
          notifyVaultChanged(fullKey);
          return false;
        }

        const isPersistent = scope === 'local';
        const payload = {
          v: trimmedVal,
          scope: isPersistent ? 'local' : 'ttl',
          exp: isPersistent ? null : (Date.now() + DEFAULT_TTL_MS),
          updatedAt: Date.now()
        };

        localStorage.setItem(fullKey, JSON.stringify(payload));
        notifyVaultChanged(fullKey);
        return true;
      } catch (err) {
        console.error('SuVault 儲存失敗:', err);
        return false;
      }
    },

    /**
     * 讀取本地金鑰 (若已過期則自動清除並回傳 null)
     * @param {string} keyName
     * @returns {string|null}
     */
    getKey(keyName) {
      const cleanName = sanitizeKeyName(keyName);
      if (!cleanName) return null;
      const fullKey = STORAGE_PREFIX + cleanName;

      try {
        const raw = localStorage.getItem(fullKey) || sessionStorage.getItem(fullKey);
        if (raw) {
          if (raw.startsWith('{')) {
            const parsed = JSON.parse(raw);
            if (parsed.exp && Date.now() > parsed.exp) {
              localStorage.removeItem(fullKey);
              return null;
            }
            return parsed.v || null;
          }
          // 相容舊版純字串格式
          return raw;
        }
        // 向下相容舊工具直寫的 gemini_api_key
        if (cleanName === 'gemini_api_key') {
          return localStorage.getItem('gemini_api_key') || null;
        }
      } catch (_) {}
      return null;
    },

    /**
     * 清除所有已儲存的本地金鑰
     */
    clearAll() {
      try {
        [localStorage, sessionStorage].forEach(store => {
          const toRemove = [];
          for (let i = 0; i < store.length; i++) {
            const k = store.key(i);
            if (k && (k.startsWith(STORAGE_PREFIX) || k === 'gemini_api_key')) {
              toRemove.push(k);
            }
          }
          toRemove.forEach(k => store.removeItem(k));
        });
        notifyVaultChanged(null);
      } catch (_) {}
    },

    /**
     * 列出目前已設定且未過期的金鑰清單 (僅回傳遮罩狀態，不回傳明文)
     */
    listConfiguredKeys() {
      const result = [];
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (!k || !k.startsWith(STORAGE_PREFIX)) continue;
          const name = k.slice(STORAGE_PREFIX.length);
          const val = this.getKey(name);
          if (!val) continue;

          let scopeLabel = 'Local (本機長期記憶)';
          try {
            const raw = localStorage.getItem(k);
            if (raw && raw.startsWith('{')) {
              const parsed = JSON.parse(raw);
              if (parsed.scope === 'ttl' && parsed.exp) {
                const remainHrs = Math.max(0.1, (parsed.exp - Date.now()) / 3600000).toFixed(1);
                scopeLabel = '暫存模式 (跨分頁共享，剩餘 ' + remainHrs + ' 小時自動銷毀)';
              }
            }
          } catch (_) {}

          result.push({
            name,
            scope: scopeLabel,
            masked: maskSecret(val)
          });
        }
      } catch (_) {}
      return result;
    },

    /**
     * 原地開啟共用 BYOK 金鑰保險箱原生 <dialog>（支援所有子工具與 iOS 主畫面獨立 App）
     * @param {{ defaultKey?: string, onChanged?: Function }} [opts]
     */
    openModal(opts) {
      if (typeof document === 'undefined' || !document.body) return;
      const options = opts && typeof opts === 'object' ? opts : {};
      const dlg = buildModal();
      activeOnChanged = typeof options.onChanged === 'function' ? options.onChanged : null;

      const standalone = isStandaloneMode();
      modalRefs.notice.className = standalone ? 'su-vm-note ios' : 'su-vm-note';
      modalRefs.notice.textContent = standalone
        ? '📱 您正從主畫面獨立 App 開啟：因 iOS 系統安全隔離，主畫面 App 與 Chrome / Safari 各自獨立保存資料。在此設定一次並選擇「Local 本機記憶」，此 App 即會永久記住金鑰，絕不外傳至 GitHub。'
        : '🔒 集中式金鑰管理：在此設定一次金鑰，同瀏覽器所有工具分頁皆會即時自動連動共用！金鑰僅保存在您目前的瀏覽器中，絕不寫入 GitHub。';

      if (options.defaultKey && KEY_META[options.defaultKey]) {
        modalRefs.sKey.value = options.defaultKey;
      }
      // 主畫面獨立 App 預設「Local 本機記憶」，避免 8 小時後重複輸入；一般瀏覽器保留預設
      modalRefs.sScope.value = standalone ? 'local' : 'ttl';
      modalRefs.iVal.value = '';
      modalRefs.syncHints();
      modalRefs.refreshStatus();
      modalRefs.showMsg('');

      if (typeof dlg.showModal === 'function') {
        if (!dlg.open) dlg.showModal();
      } else {
        dlg.setAttribute('open', 'open');
      }
    }
  };

  // 全站事件委派：點擊子工具之金鑰狀態鈕或 [data-vault-trigger] 即可原地開啟共用金鑰保險箱
  if (typeof document !== 'undefined') {
    document.addEventListener('click', function (e) {
      const trigger = e.target && e.target.closest
        ? e.target.closest('[data-vault-trigger], #vault-status-badge, #vault-gemini-badge')
        : null;
      if (!trigger) return;
      e.preventDefault();
      const defKey = trigger.getAttribute('data-vault-default-key') || 'gemini_api_key';
      SuVault.openModal({ defaultKey: defKey });
    });
  }

  global.SuVault = SuVault;
})(window);
