/**
 * 蘇的工具箱 / 個人日常記帳 (personal-ledger/app.js)
 * -------------------------------------------------------------------------
 * 架構特色：
 * 1. 純靜態 PWA ＋ 本機 IndexedDB 離線快取 ＋ GitHub Private Repo 按月同步。
 * 2. 憑證照片預設壓縮為長邊 1600px / JPEG 0.8，獨立存於 ledger/YYYY/receipts/YYYY-MM/<id>.jpg。
 * 3. 私有 Repo 空間監控：超過 500 MB (512,000 KB) 自動跳出提醒建議開立新 Repo。
 * 4. 支援內／外帳切換、自訂編修分類、台灣發票 QR Code ＋ Gemini AI 雙引擎辨識、
 *    財政部統一發票三合一對獎（執行業務統編正常領獎）與 ExcelJS 內嵌憑證縮圖匯出。
 */
(function () {
  'use strict';

  /* ==================== 常數與預設資料 ==================== */
  const APP_VERSION = '1.0.0';
  const DB_NAME = 'su_personal_ledger_db';
  const DB_VERSION = 1;
  const VAULT_GEMINI_KEY = 'gemini_api_key';
  const VAULT_LEDGER_TOKEN = 'github_ledger_token';
  const VAULT_SYNC_TOKEN = 'github_sync_token';
  const MODEL_STORAGE_KEY = 'su_personal_ledger_gemini_model';

  const RECEIPT_MAX_EDGE = 1600;
  const RECEIPT_QUALITY = 0.8;
  const REPO_WARN_THRESHOLD_KB = 500 * 1024; // 500 MB

  const DEFAULT_EXPENSE_CATEGORIES = [
    '公-餐飲', '公-禮品', '福-課程', '文具', '印刷',
    '軟硬體', '書籍', '加油', '雜貨', '其他'
  ];
  const DEFAULT_INCOME_CATEGORIES = ['薪資', '請款/撥款', '其他收入'];
  const DEFAULT_ACCOUNTS = ['現金', '信用卡', '行動支付', '銀行轉帳', '零用金'];

  const DEFAULT_SYNC_SETTINGS = {
    owner: 'chipa-su',
    repo: 'su-private-data',
    branch: 'main',
    defaultBook: 'internal'
  };

  /* ==================== 資安消毒與通用工具 ==================== */
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeDataUrl(src) {
    return typeof src === 'string' && /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(src)
      ? src
      : '';
  }

  function isValidGithubSegment(s) {
    return typeof s === 'string'
      && /^[a-zA-Z0-9_.-]{1,100}$/.test(s)
      && s !== '.'
      && !s.startsWith('.')
      && !s.endsWith('.')
      && !s.includes('..');
  }

  function isValidBranch(s) {
    return typeof s === 'string'
      && /^[a-zA-Z0-9_./-]{1,120}$/.test(s)
      && s !== '.'
      && !s.includes('..')
      && !s.startsWith('/')
      && !s.endsWith('/')
      && !s.startsWith('.')
      && !s.endsWith('.');
  }

  function isValidReceiptPath(p) {
    return typeof p === 'string' && /^ledger\/\d{4}\/receipts\/\d{4}-\d{2}\/[a-zA-Z0-9_-]{4,64}\.jpg$/.test(p);
  }

  function isValidCalendarDate(dateStr) {
    if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
    const [y, m, d] = dateStr.split('-').map(Number);
    if (y < 1912 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  }

  function safeExcelCell(val) {
    if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
    const s = String(val == null ? '' : val);
    return /^[\s\u00A0]*[=+\-@]|^[\t\r\n]/.test(s) ? "'" + s : s;
  }

  function genId() {
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(6);
      window.crypto.getRandomValues(bytes);
      return 'tx_' + Date.now().toString(36) + '_' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    }
    return 'tx_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function todayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function nowTimeHm() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function monthFromDate(dateStr) {
    if (typeof dateStr === 'string' && /^\d{4}-\d{2}/.test(dateStr)) {
      return dateStr.slice(0, 7);
    }
    return todayIso().slice(0, 7);
  }

  function shiftMonth(monthStr, delta) {
    const [y, m] = monthStr.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  function periodFromDate(dateStr) {
    const mStr = monthFromDate(dateStr);
    const [y, m] = mStr.split('-').map(Number);
    const odd = m % 2 === 0 ? m - 1 : m;
    const even = odd + 1;
    return `${y}-${String(odd).padStart(2, '0')}-${String(even).padStart(2, '0')}`;
  }

  function periodToRoc5(isoPeriod) {
    const m = String(isoPeriod || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return '11509';
    const rocY = Number(m[1]) - 1911;
    return `${String(rocY).padStart(3, '0')}${m[2]}`;
  }

  function periodDisplayLabel(isoPeriod) {
    const m = String(isoPeriod || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return isoPeriod;
    const rocY = Number(m[1]) - 1911;
    return `${rocY}年 ${m[2]}-${m[3]}月 (${m[1]})`;
  }

  function periodToMonths(isoPeriod) {
    const m = String(isoPeriod || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return [];
    return [`${m[1]}-${m[2]}`, `${m[1]}-${m[3]}`];
  }

  function formatMoney(n) {
    const num = Math.round(Number(n) || 0);
    return (num < 0 ? '-$' : '$') + Math.abs(num).toLocaleString('zh-TW');
  }

  function normalizeInvoiceNo(raw) {
    const cleaned = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (/^[A-Z]{2}\d{8}$/.test(cleaned)) return cleaned;
    if (/^\d{8}$/.test(cleaned)) return cleaned;
    return cleaned.slice(0, 10);
  }

  function extractInvoice8Digits(invoiceNo) {
    const cleaned = String(invoiceNo || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const m = cleaned.match(/(\d{8})$/);
    return m ? m[1] : '';
  }

  function normalizeUbn(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (digits.length !== 8 || digits === '00000000') return '';
    return digits;
  }

  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function base64ToUtf8(b64) {
    const clean = String(b64 || '').replace(/\s/g, '');
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  /* ==================== 白名單資料消毒（防原型鏈污染） ==================== */
  function sanitizeRow(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const id = typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{4,64}$/.test(raw.id) ? raw.id : genId();
    const date = isValidCalendarDate(raw.date) ? raw.date : todayIso();
    const time = typeof raw.time === 'string' && /^\d{2}:\d{2}$/.test(raw.time) ? raw.time : '12:00';
    const type = raw.type === 'income' ? 'income' : 'expense';
    const bookType = raw.bookType === 'external' ? 'external' : 'internal';
    const amount = Number.isFinite(Number(raw.amount)) && Number(raw.amount) >= 0 ? Math.round(Number(raw.amount)) : 0;
    const invoiceNo = normalizeInvoiceNo(raw.invoiceNo || '');
    const receiptPath = isValidReceiptPath(raw.receiptPath) ? raw.receiptPath : '';
    return {
      id,
      type,
      bookType,
      date,
      time,
      category: String(raw.category || '其他').trim().slice(0, 30) || '其他',
      account: String(raw.account || '現金').trim().slice(0, 30) || '現金',
      item: String(raw.item || '').trim().slice(0, 120),
      vendor: String(raw.vendor || '').trim().slice(0, 80),
      amount,
      currency: 'TWD',
      invoiceNo,
      invoicePeriod: invoiceNo ? periodFromDate(date) : '',
      sellerId: normalizeUbn(raw.sellerId || ''),
      buyerId: normalizeUbn(raw.buyerId || ''),
      hasReceipt: Boolean(raw.hasReceipt || receiptPath),
      receiptPath,
      note: String(raw.note || '').trim().slice(0, 200),
      source: typeof raw.source === 'string' ? raw.source.slice(0, 20) : 'manual',
      updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : Date.now()
    };
  }

  function sanitizeMonthDoc(month, raw) {
    const out = {
      schemaVer: 1,
      month,
      updated: Number.isFinite(Number(raw && raw.updated)) ? Number(raw.updated) : 0,
      deletedIds: [],
      rows: [],
      remoteSha: typeof (raw && raw.remoteSha) === 'string' ? raw.remoteSha : ''
    };
    if (raw && Array.isArray(raw.deletedIds)) {
      const set = new Set();
      raw.deletedIds.forEach(id => {
        if (typeof id === 'string' && /^[a-zA-Z0-9_-]{4,64}$/.test(id)) set.add(id);
      });
      out.deletedIds = Array.from(set).slice(-2000);
    }
    if (raw && Array.isArray(raw.rows)) {
      const seen = new Set();
      raw.rows.forEach(item => {
        const clean = sanitizeRow(item);
        if (clean && !seen.has(clean.id)) {
          seen.add(clean.id);
          out.rows.push(clean);
        }
      });
    }
    return out;
  }

  function sanitizeConfig(raw) {
    const cleanList = (arr, fallback) => {
      if (!Array.isArray(arr)) return fallback.slice();
      const set = new Set();
      arr.forEach(s => {
        const t = String(s || '').trim().slice(0, 30);
        if (t) set.add(t);
      });
      return set.size > 0 ? Array.from(set) : fallback.slice();
    };
    return {
      schemaVer: 1,
      updated: Number.isFinite(Number(raw && raw.updated)) ? Number(raw.updated) : 0,
      expenseCategories: cleanList(raw && raw.expenseCategories, DEFAULT_EXPENSE_CATEGORIES),
      incomeCategories: cleanList(raw && raw.incomeCategories, DEFAULT_INCOME_CATEGORIES),
      accounts: cleanList(raw && raw.accounts, DEFAULT_ACCOUNTS),
      remoteSha: typeof (raw && raw.remoteSha) === 'string' ? raw.remoteSha : ''
    };
  }

  function sanitizeLotteryPeriod(key, raw) {
    if (!raw || typeof raw !== 'object') return null;
    const clean8 = v => {
      const d = String(v || '').replace(/\D/g, '');
      return d.length === 8 ? d : '';
    };
    const first = Array.isArray(raw.first)
      ? raw.first.map(clean8).filter(Boolean).slice(0, 3)
      : [];
    return {
      period: key,
      rocPeriod: periodToRoc5(key),
      special: clean8(raw.special),
      grand: clean8(raw.grand),
      first,
      updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : Date.now()
    };
  }

  function sanitizeLotteryStore(raw) {
    const periods = Object.create(null);
    if (raw && raw.periods && typeof raw.periods === 'object') {
      Object.keys(raw.periods).forEach(k => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k)) {
          const p = sanitizeLotteryPeriod(k, raw.periods[k]);
          if (p) periods[k] = p;
        }
      });
    }
    return {
      schemaVer: 1,
      updated: Number.isFinite(Number(raw && raw.updated)) ? Number(raw.updated) : 0,
      periods,
      remoteSha: typeof (raw && raw.remoteSha) === 'string' ? raw.remoteSha : ''
    };
  }

  /* ==================== IndexedDB 封裝 ==================== */
  let dbInstance = null;
  function openDB() {
    if (dbInstance) return Promise.resolve(dbInstance);
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('months')) {
          db.createObjectStore('months', { keyPath: 'month' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('receipts')) {
          db.createObjectStore('receipts', { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        dbInstance = req.result;
        resolve(dbInstance);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function idbGet(storeName, key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbPut(storeName, value) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function idbDelete(storeName, key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function idbGetAll(storeName) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  /* ==================== 應用程式狀態 ==================== */
  const state = {
    activeTab: 'entry',
    currentMonth: todayIso().slice(0, 7),
    bookFilter: 'all', // 'all' | 'internal' | 'external'
    searchQuery: '',
    categoryFilter: '',
    accountFilter: '',
    manageCatType: 'expense', // 'expense' | 'income'
    entryType: 'expense',
    entryBook: 'internal',
    entryCategory: DEFAULT_EXPENSE_CATEGORIES[0],
    editingRowId: null,
    editingOriginalMonth: null,
    editingOriginalReceiptPath: '',
    pendingReceiptDataUrl: '',
    pendingReceiptPath: '',
    pendingQrResult: null,
    photoModalReqSeq: 0,
    syncSettings: { ...DEFAULT_SYNC_SETTINGS },
    config: sanitizeConfig(null),
    lottery: sanitizeLotteryStore(null),
    monthCache: Object.create(null), // month -> monthDoc
    selectedLotteryPeriod: periodFromDate(todayIso()),
    repoSizeKb: null
  };

  /* ==================== Toast 提示 ==================== */
  let toastTimer = null;
  function showToast(msg, isErr = false) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle('is-err', Boolean(isErr));
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  /* ==================== 金鑰與設定讀取 ==================== */
  function getGeminiKey() {
    return window.SuVault ? window.SuVault.getKey(VAULT_GEMINI_KEY) : null;
  }

  function getLedgerTokenSource() {
    if (!window.SuVault) return '';
    if (window.SuVault.getKey(VAULT_LEDGER_TOKEN)) return VAULT_LEDGER_TOKEN;
    if (window.SuVault.getKey(VAULT_SYNC_TOKEN)) return VAULT_SYNC_TOKEN;
    return '';
  }

  function getLedgerToken() {
    if (!window.SuVault) return null;
    // 優先讀取獨立的 github_ledger_token；若未設定則自動沿用既有的 github_sync_token
    return window.SuVault.getKey(VAULT_LEDGER_TOKEN) || window.SuVault.getKey(VAULT_SYNC_TOKEN) || null;
  }

  function hasValidRepoConfig() {
    return isValidGithubSegment(state.syncSettings.owner)
      && isValidGithubSegment(state.syncSettings.repo)
      && isValidBranch(state.syncSettings.branch);
  }

  function updateSyncHeaderStatus(statusType, text) {
    const btn = document.getElementById('sync-now-btn');
    const lbl = document.getElementById('sync-status-label');
    if (!btn || !lbl) return;
    btn.classList.remove('is-syncing', 'sync-ok', 'sync-warn', 'sync-err');
    if (statusType === 'syncing') btn.classList.add('is-syncing');
    if (statusType === 'ok') btn.classList.add('sync-ok');
    if (statusType === 'warn') btn.classList.add('sync-warn');
    if (statusType === 'err') btn.classList.add('sync-err');
    lbl.textContent = text;
  }

  /* ==================== GitHub Private Repo 同步引擎 ==================== */
  const syncLocks = new Map();

  // 真正的 Promise Mutex 排隊鎖：同路徑操作嚴格序列化，確保每個呼叫端都等待自身任務完成
  function withSyncLock(lockKey, taskFn) {
    const prev = syncLocks.get(lockKey) || Promise.resolve();
    const next = prev.catch(() => {}).then(() => taskFn());
    const tracked = next.finally(() => {
      if (syncLocks.get(lockKey) === tracked) {
        syncLocks.delete(lockKey);
      }
    });
    syncLocks.set(lockKey, tracked);
    return next;
  }

  async function ghRequest(path, options = {}) {
    const token = getLedgerToken();
    if (!token) throw new Error('尚未設定 GitHub 同步 Token（github_sync_token 或 github_ledger_token）');
    const url = 'https://api.github.com' + path;
    const headers = {
      'Accept': 'application/vnd.github+json',
      'Authorization': 'Bearer ' + token,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(options.headers || {})
    };
    const fetchOpts = {
      method: options.method || 'GET',
      headers,
      cache: 'no-store'
    };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      fetchOpts.body = JSON.stringify(options.body);
    }
    const res = await fetch(url, fetchOpts);
    let data = null;
    if (res.status !== 204) {
      try {
        data = await res.json();
      } catch (_) {
        data = null;
      }
    }
    return { ok: res.ok, status: res.status, data };
  }

  async function ghGetFile(repoPath) {
    const { owner, repo, branch } = state.syncSettings;
    const encodedPath = repoPath.split('/').map(encodeURIComponent).join('/');
    const res = await ghRequest(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`);
    if (res.status === 404) return { exists: false, sha: '', content: null, rawData: null };
    if (!res.ok) throw new Error(`GitHub 讀取失敗 (${res.status}): ${(res.data && res.data.message) || ''}`);
    let contentBase64 = res.data && res.data.content ? String(res.data.content).replace(/\s/g, '') : '';
    // 若檔案大於 1 MB，改用 Git Blob API 取得完整 Base64
    if (!contentBase64 && res.data && res.data.sha) {
      const blobRes = await ghRequest(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/blobs/${encodeURIComponent(res.data.sha)}`);
      if (blobRes.ok && blobRes.data && blobRes.data.content) {
        contentBase64 = String(blobRes.data.content).replace(/\s/g, '');
      }
    }
    return {
      exists: true,
      sha: res.data && res.data.sha ? res.data.sha : '',
      contentBase64,
      rawData: res.data
    };
  }

  async function ghPutFile(repoPath, base64Content, message, sha) {
    const { owner, repo, branch } = state.syncSettings;
    const encodedPath = repoPath.split('/').map(encodeURIComponent).join('/');
    const body = {
      message,
      content: base64Content,
      branch
    };
    if (sha) body.sha = sha;
    return ghRequest(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`, {
      method: 'PUT',
      body
    });
  }

  async function ghDeleteFile(repoPath, message) {
    if (!getLedgerToken() || !hasValidRepoConfig()) return false;
    const { owner, repo, branch } = state.syncSettings;
    const encodedPath = repoPath.split('/').map(encodeURIComponent).join('/');
    return withSyncLock(repoPath, async () => {
      const existing = await ghGetFile(repoPath);
      if (!existing.exists || !existing.sha) return true;
      const res = await ghRequest(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`, {
        method: 'DELETE',
        body: { message, sha: existing.sha, branch }
      });
      return res.ok || res.status === 404;
    });
  }

  async function checkRepoQuota() {
    if (!getLedgerToken() || !hasValidRepoConfig()) {
      state.repoSizeKb = null;
      renderRepoQuotaUI();
      return null;
    }
    const { owner, repo } = state.syncSettings;
    try {
      const res = await ghRequest(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`);
      if (!res.ok || !res.data || typeof res.data.size !== 'number') {
        state.repoSizeKb = null;
        renderRepoQuotaUI();
        return null;
      }
      state.repoSizeKb = res.data.size;
      renderRepoQuotaUI();
      return state.repoSizeKb;
    } catch (_) {
      state.repoSizeKb = null;
      renderRepoQuotaUI();
      return null;
    }
  }

  function renderRepoQuotaUI() {
    const banner = document.getElementById('repo-quota-banner');
    const bannerText = document.getElementById('repo-quota-text');
    const sizeLabel = document.getElementById('repo-size-label');
    const sizeBar = document.getElementById('repo-size-bar');

    if (state.repoSizeKb == null) {
      if (sizeLabel) sizeLabel.textContent = '尚未偵測';
      if (sizeBar) sizeBar.style.width = '0%';
      if (banner) banner.classList.add('hidden');
      return;
    }

    const mb = state.repoSizeKb / 1024;
    const pct = Math.min(100, Math.round((state.repoSizeKb / REPO_WARN_THRESHOLD_KB) * 100));
    if (sizeLabel) {
      sizeLabel.textContent = `${mb.toFixed(1)} MB / 500 MB (${pct}%)`;
    }
    if (sizeBar) {
      sizeBar.style.width = `${pct}%`;
      sizeBar.classList.remove('is-warn', 'is-danger');
      if (state.repoSizeKb >= REPO_WARN_THRESHOLD_KB) {
        sizeBar.classList.add('is-danger');
      } else if (pct >= 80) {
        sizeBar.classList.add('is-warn');
      }
    }

    if (banner && bannerText) {
      if (state.repoSizeKb >= REPO_WARN_THRESHOLD_KB) {
        bannerText.textContent = `提醒：私有 Repo「${state.syncSettings.repo}」目前已使用 ${mb.toFixed(1)} MB（超過 500 MB 建議線），建議開立新的年度 Private Repo 並至設定頁切換！`;
        banner.classList.remove('hidden');
      } else {
        banner.classList.add('hidden');
      }
    }
  }

  /* ---- Tombstone 智慧合併月帳 ---- */
  function mergeMonthDocs(month, localDoc, remoteDoc) {
    const deletedSet = new Set([...(localDoc.deletedIds || []), ...(remoteDoc.deletedIds || [])]);
    const map = new Map();
    const ingest = list => {
      (list || []).forEach(r => {
        if (!r || !r.id || deletedSet.has(r.id)) return;
        const prev = map.get(r.id);
        if (!prev || (r.updatedAt || 0) >= (prev.updatedAt || 0)) {
          map.set(r.id, r);
        }
      });
    };
    ingest(remoteDoc.rows);
    ingest(localDoc.rows);
    const mergedRows = Array.from(map.values()).sort((a, b) => {
      const da = `${a.date} ${a.time}`;
      const db = `${b.date} ${b.time}`;
      return db.localeCompare(da);
    });
    return {
      schemaVer: 1,
      month,
      updated: Math.max(localDoc.updated || 0, remoteDoc.updated || 0),
      deletedIds: Array.from(deletedSet).slice(-2000),
      rows: mergedRows,
      remoteSha: remoteDoc.remoteSha || localDoc.remoteSha || ''
    };
  }

  function monthContentSignature(doc) {
    const sortedDel = (doc.deletedIds || []).slice().sort();
    return JSON.stringify({
      month: doc.month,
      deletedIds: sortedDel,
      rows: doc.rows || []
    });
  }

  function stripShaForCloud(doc) {
    return {
      schemaVer: 1,
      month: doc.month,
      updated: doc.updated,
      deletedIds: doc.deletedIds,
      rows: doc.rows
    };
  }

  async function loadMonthLocal(month) {
    if (state.monthCache[month]) return state.monthCache[month];
    const stored = await idbGet('months', month);
    const doc = sanitizeMonthDoc(month, stored);
    state.monthCache[month] = doc;
    return doc;
  }

  async function saveMonthLocal(doc) {
    state.monthCache[doc.month] = doc;
    await idbPut('months', doc);
  }

  async function syncMonth(month, { pushIfEmpty = false } = {}) {
    if (!getLedgerToken() || !hasValidRepoConfig()) return loadMonthLocal(month);
    const year = month.slice(0, 4);
    const repoPath = `ledger/${year}/${month}.json`;

    await withSyncLock(repoPath, async () => {
      let attempts = 0;
      while (attempts < 4) {
        attempts++;
        const localDoc = await loadMonthLocal(month);
        const startLocalUpdated = localDoc.updated || 0;
        const remoteFile = await ghGetFile(repoPath);

        // 重新確認網路請求期間是否有新的本地異動（TOCTOU 防護）
        const afterGetLocal = await loadMonthLocal(month);
        if ((afterGetLocal.updated || 0) !== startLocalUpdated) continue;

        if (!remoteFile.exists) {
          if (!pushIfEmpty && afterGetLocal.rows.length === 0 && afterGetLocal.deletedIds.length === 0) {
            return;
          }
          const toPush = { ...afterGetLocal, updated: afterGetLocal.updated || Date.now() };
          const payload = JSON.stringify(stripShaForCloud(toPush), null, 2) + '\n';
          const putRes = await ghPutFile(repoPath, utf8ToBase64(payload), `ledger(${month}): create month records`, '');
          if (putRes.status === 409) continue;
          if (!putRes.ok) throw new Error(`同步月帳失敗 (${putRes.status})`);

          const latestAfterPut = await loadMonthLocal(month);
          const newSha = putRes.data && putRes.data.content ? putRes.data.content.sha : '';
          if ((latestAfterPut.updated || 0) !== startLocalUpdated) {
            latestAfterPut.remoteSha = newSha;
            await saveMonthLocal(latestAfterPut);
            continue;
          }
          toPush.remoteSha = newSha;
          await saveMonthLocal(toPush);
          return;
        }

        let remoteParsed = null;
        try {
          remoteParsed = JSON.parse(base64ToUtf8(remoteFile.contentBase64));
        } catch (_) {
          remoteParsed = null;
        }
        const remoteDoc = sanitizeMonthDoc(month, { ...(remoteParsed || {}), remoteSha: remoteFile.sha });
        const merged = mergeMonthDocs(month, afterGetLocal, remoteDoc);

        // 僅比較實質內容（rows + deletedIds），避免無異動時重複產生無效 Commit
        if (monthContentSignature(merged) === monthContentSignature(remoteDoc)) {
          const latestNow = await loadMonthLocal(month);
          if ((latestNow.updated || 0) !== startLocalUpdated) continue;
          merged.remoteSha = remoteFile.sha;
          await saveMonthLocal(merged);
          return;
        }

        merged.updated = Date.now();
        const payload = JSON.stringify(stripShaForCloud(merged), null, 2) + '\n';
        const putRes = await ghPutFile(repoPath, utf8ToBase64(payload), `ledger(${month}): sync ${merged.rows.length} rows`, remoteFile.sha);
        if (putRes.status === 409) continue;
        if (!putRes.ok) throw new Error(`寫入月帳失敗 (${putRes.status})`);

        const newSha = putRes.data && putRes.data.content ? putRes.data.content.sha : remoteFile.sha;
        const latestAfterPut = await loadMonthLocal(month);
        if ((latestAfterPut.updated || 0) !== startLocalUpdated) {
          // PUT 期間本地有新異動，保留最新本地資料並以新 SHA 進入下一輪合併重試
          const reMerged = mergeMonthDocs(month, latestAfterPut, { ...merged, remoteSha: newSha });
          await saveMonthLocal(reMerged);
          continue;
        }
        merged.remoteSha = newSha;
        await saveMonthLocal(merged);
        return;
      }
    });
    return loadMonthLocal(month);
  }

  async function syncConfig() {
    if (!getLedgerToken() || !hasValidRepoConfig()) return;
    const repoPath = 'ledger/config.json';
    await withSyncLock(repoPath, async () => {
      let attempts = 0;
      while (attempts < 3) {
        attempts++;
        const remoteFile = await ghGetFile(repoPath);
        const localCfg = state.config;

        if (!remoteFile.exists) {
          const payload = JSON.stringify({
            schemaVer: 1,
            updated: localCfg.updated || Date.now(),
            expenseCategories: localCfg.expenseCategories,
            incomeCategories: localCfg.incomeCategories,
            accounts: localCfg.accounts
          }, null, 2) + '\n';
          const putRes = await ghPutFile(repoPath, utf8ToBase64(payload), 'ledger: init config.json', '');
          if (putRes.status === 409) continue;
          if (putRes.ok && putRes.data && putRes.data.content) {
            state.config.remoteSha = putRes.data.content.sha;
            await idbPut('meta', { key: 'config', value: state.config });
          }
          return;
        }

        let remoteParsed = null;
        try {
          remoteParsed = JSON.parse(base64ToUtf8(remoteFile.contentBase64));
        } catch (_) {}
        const remoteCfg = sanitizeConfig({ ...(remoteParsed || {}), remoteSha: remoteFile.sha });

        if ((remoteCfg.updated || 0) >= (localCfg.updated || 0)) {
          state.config = remoteCfg;
          await idbPut('meta', { key: 'config', value: state.config });
          return;
        }

        const payload = JSON.stringify({
          schemaVer: 1,
          updated: localCfg.updated,
          expenseCategories: localCfg.expenseCategories,
          incomeCategories: localCfg.incomeCategories,
          accounts: localCfg.accounts
        }, null, 2) + '\n';
        const putRes = await ghPutFile(repoPath, utf8ToBase64(payload), 'ledger: update categories & accounts', remoteFile.sha);
        if (putRes.status === 409) continue;
        if (putRes.ok && putRes.data && putRes.data.content) {
          state.config.remoteSha = putRes.data.content.sha;
          await idbPut('meta', { key: 'config', value: state.config });
        }
        return;
      }
    });
  }

  async function syncLotteryStore() {
    if (!getLedgerToken() || !hasValidRepoConfig()) return;
    const repoPath = 'ledger/lottery.json';
    await withSyncLock(repoPath, async () => {
      let attempts = 0;
      while (attempts < 3) {
        attempts++;
        const remoteFile = await ghGetFile(repoPath);
        const localStore = state.lottery;

        if (!remoteFile.exists) {
          if (Object.keys(localStore.periods).length === 0) return;
          const payload = JSON.stringify({
            schemaVer: 1,
            updated: localStore.updated || Date.now(),
            periods: localStore.periods
          }, null, 2) + '\n';
          const putRes = await ghPutFile(repoPath, utf8ToBase64(payload), 'ledger: init lottery.json', '');
          if (putRes.status === 409) continue;
          if (putRes.ok && putRes.data && putRes.data.content) {
            state.lottery.remoteSha = putRes.data.content.sha;
            await idbPut('meta', { key: 'lottery', value: state.lottery });
          }
          return;
        }

        let remoteParsed = null;
        try {
          remoteParsed = JSON.parse(base64ToUtf8(remoteFile.contentBase64));
        } catch (_) {}
        const remoteStore = sanitizeLotteryStore({ ...(remoteParsed || {}), remoteSha: remoteFile.sha });

        // 依各期 updatedAt 雙向合併
        const mergedPeriods = Object.create(null);
        const allKeys = new Set([...Object.keys(remoteStore.periods), ...Object.keys(localStore.periods)]);
        let needsPush = false;
        allKeys.forEach(k => {
          const r = remoteStore.periods[k];
          const l = localStore.periods[k];
          if (r && !l) {
            mergedPeriods[k] = r;
          } else if (l && !r) {
            mergedPeriods[k] = l;
            needsPush = true;
          } else if (l && r) {
            if ((l.updatedAt || 0) > (r.updatedAt || 0)) {
              mergedPeriods[k] = l;
              needsPush = true;
            } else {
              mergedPeriods[k] = r;
            }
          }
        });

        state.lottery = {
          schemaVer: 1,
          updated: Math.max(localStore.updated || 0, remoteStore.updated || 0),
          periods: mergedPeriods,
          remoteSha: remoteFile.sha
        };

        if (!needsPush) {
          await idbPut('meta', { key: 'lottery', value: state.lottery });
          return;
        }

        const payload = JSON.stringify({
          schemaVer: 1,
          updated: Date.now(),
          periods: mergedPeriods
        }, null, 2) + '\n';
        const putRes = await ghPutFile(repoPath, utf8ToBase64(payload), 'ledger: update lottery numbers', remoteFile.sha);
        if (putRes.status === 409) continue;
        if (putRes.ok && putRes.data && putRes.data.content) {
          state.lottery.remoteSha = putRes.data.content.sha;
          await idbPut('meta', { key: 'lottery', value: state.lottery });
        }
        return;
      }
    });
  }

  /* ---- 憑證縮圖獨立上傳與跨裝置按需下載 ---- */
  async function uploadReceiptToRepo(id, receiptPath, dataUrl) {
    if (!getLedgerToken() || !hasValidRepoConfig()) return false;
    if (!isValidReceiptPath(receiptPath) || !safeDataUrl(dataUrl)) return false;

    const base64Body = dataUrl.split(',')[1];
    let uploaded = false;
    await withSyncLock(receiptPath, async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const existing = await ghGetFile(receiptPath);
        const putRes = await ghPutFile(
          receiptPath,
          base64Body,
          `ledger(receipt): upload ${id}.jpg`,
          existing.exists ? existing.sha : ''
        );
        if (putRes.status === 409) continue;
        if (putRes.ok) {
          uploaded = true;
          await idbPut('receipts', {
            id,
            receiptPath,
            dataUrl,
            uploaded: true,
            updatedAt: Date.now()
          });
        }
        break;
      }
    });
    return uploaded;
  }

  async function syncPendingReceipts() {
    if (!getLedgerToken() || !hasValidRepoConfig()) return;
    const allReceipts = await idbGetAll('receipts');
    for (const rec of allReceipts) {
      if (rec && !rec.uploaded && isValidReceiptPath(rec.receiptPath) && safeDataUrl(rec.dataUrl)) {
        try {
          await uploadReceiptToRepo(rec.id, rec.receiptPath, rec.dataUrl);
        } catch (_) {}
      }
    }
  }

  async function fetchReceiptImage(row) {
    if (!row || !row.id) return '';
    const localRec = await idbGet('receipts', row.id);
    if (localRec && safeDataUrl(localRec.dataUrl)) {
      return localRec.dataUrl;
    }
    if (isValidReceiptPath(row.receiptPath) && getLedgerToken() && hasValidRepoConfig()) {
      try {
        const remote = await ghGetFile(row.receiptPath);
        if (remote.exists && remote.contentBase64) {
          const dataUrl = 'data:image/jpeg;base64,' + remote.contentBase64;
          if (safeDataUrl(dataUrl)) {
            await idbPut('receipts', {
              id: row.id,
              receiptPath: row.receiptPath,
              dataUrl,
              uploaded: true,
              updatedAt: Date.now()
            });
            return dataUrl;
          }
        }
      } catch (_) {}
    }
    return '';
  }

  async function syncAllNow({ quiet = false } = {}) {
    if (!getLedgerToken()) {
      updateSyncHeaderStatus('warn', '未設定 Token');
      if (!quiet) showToast('請先回「蘇的工具箱」首頁金鑰保險箱設定 github_sync_token（或專用 github_ledger_token）', true);
      return;
    }
    if (!hasValidRepoConfig()) {
      updateSyncHeaderStatus('err', 'Repo 格式錯誤');
      if (!quiet) showToast('請至設定頁確認 GitHub Owner / Repo / Branch 格式正確', true);
      return;
    }

    updateSyncHeaderStatus('syncing', '同步中...');
    try {
      await syncConfig();
      await syncLotteryStore();
      const monthsToSync = new Set([state.currentMonth, ...periodToMonths(state.selectedLotteryPeriod)]);
      for (const m of monthsToSync) {
        await syncMonth(m);
      }
      await syncPendingReceipts();
      await checkRepoQuota();

      renderAllViews();
      const timeStr = nowTimeHm();
      updateSyncHeaderStatus('ok', `已同步 ${timeStr}`);
      if (!quiet) showToast('雲端帳目、分類與開獎號碼已同步完成！');
    } catch (err) {
      console.error('Sync failed:', err);
      updateSyncHeaderStatus('err', '同步失敗');
      if (!quiet) showToast(`同步失敗：${err.message || '請檢查 Token 權限與 Repo 名稱'}`, true);
    }
  }

  /* ==================== 圖片壓縮 (1600px / Q0.8) ＋ 台灣發票 QR 直讀 ==================== */
  function parseTaiwanQR(text) {
    if (typeof text === 'string' && text.length >= 53 && /^[A-Z]{2}\d{8}\d{7}/.test(text)) {
      const invoiceNo = text.substring(0, 10);
      const year = parseInt(text.substring(10, 13), 10) + 1911;
      const month = text.substring(13, 15);
      const day = text.substring(15, 17);
      const date = `${year}-${month}-${day}`;
      const amountHex = text.substring(29, 37);
      const amount = parseInt(amountHex, 16);
      const buyerRaw = text.substring(37, 45);
      const buyerId = buyerRaw === '00000000' ? '' : buyerRaw;
      const sellerId = text.substring(45, 53);
      return {
        invoiceNo,
        date: isValidCalendarDate(date) ? date : todayIso(),
        amount: Number.isFinite(amount) && amount > 0 ? amount : 0,
        buyerId: normalizeUbn(buyerId),
        sellerId: normalizeUbn(sellerId)
      };
    }
    return null;
  }

  function compressAndScanImage(file, maxEdge = RECEIPT_MAX_EDGE, quality = RECEIPT_QUALITY, scanQr = true) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = ev => {
        const img = new Image();
        img.onload = () => {
          let w = img.width;
          let h = img.height;
          if (w > maxEdge || h > maxEdge) {
            if (w >= h) {
              h = Math.round((h * maxEdge) / w);
              w = maxEdge;
            } else {
              w = Math.round((w * maxEdge) / h);
              h = maxEdge;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          let qrResult = null;
          if (scanQr && typeof window.jsQR === 'function') {
            try {
              const imgData = ctx.getImageData(0, 0, w, h);
              const code = window.jsQR(imgData.data, imgData.width, imgData.height);
              if (code && code.data) {
                qrResult = parseTaiwanQR(code.data);
              }
            } catch (_) {}
          }

          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          const approxKb = Math.round((dataUrl.length * 3) / 4 / 1024);
          resolve({ dataUrl, width: w, height: h, approxKb, qrResult });
        };
        img.onerror = () => reject(new Error('圖片讀取失敗'));
        img.src = ev.target.result;
      };
      reader.onerror = () => reject(new Error('檔案讀取失敗'));
      reader.readAsDataURL(file);
    });
  }

  /* ==================== Gemini AI 呼叫（x-goog-api-key Header） ==================== */
  async function callGeminiJson(parts) {
    const apiKey = getGeminiKey();
    if (!apiKey) {
      throw new Error('請先回「蘇的工具箱」首頁右上角【金鑰保險箱 (BYOK)】設定 gemini_api_key！');
    }
    const modelSel = document.getElementById('entry-gemini-model');
    const model = (modelSel ? modelSel.value : 'gemini-4-hydrogen').trim() || 'gemini-4-hydrogen';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json'
        }
      })
    });

    const data = await res.json();
    if (!res.ok) {
      const msg = data && data.error && data.error.message ? data.error.message : `HTTP ${res.status}`;
      throw new Error(`Gemini API 錯誤：${msg}`);
    }
    const text = data && data.candidates && data.candidates[0] && data.candidates[0].content
      && data.candidates[0].content.parts && data.candidates[0].content.parts[0]
      ? data.candidates[0].content.parts[0].text
      : '';
    if (!text) throw new Error('Gemini 未回傳有效內容');

    const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    return JSON.parse(cleaned);
  }

  async function runGeminiReceiptRecognition() {
    const statusBox = document.getElementById('ai-receipt-status');
    if (!safeDataUrl(state.pendingReceiptDataUrl)) {
      showToast('請先拍照或選擇一張收據照片', true);
      return;
    }

    const cats = state.config.expenseCategories.join('、');
    const qrHint = state.pendingQrResult
      ? `\n本地台灣發票 QR Code 已精準讀出以下欄位，請優先沿用不可修改：發票號碼=${state.pendingQrResult.invoiceNo}、日期=${state.pendingQrResult.date}、金額=${state.pendingQrResult.amount}、買方統編=${state.pendingQrResult.buyerId || '無'}、賣方統編=${state.pendingQrResult.sellerId || '無'}。`
      : '';

    const prompt = `你是一位台灣個人與執行業務帳務助理，請辨識這張收據或台灣電子發票照片，並嚴格輸出單一 JSON 物件：
{
  "date": "YYYY-MM-DD",
  "time": "HH:MM",
  "vendor": "店家名稱（繁體中文）",
  "item": "簡短品項摘要（25字內，繁體中文）",
  "amount": 總金額整數,
  "category": "從以下分類擇一：${cats}",
  "bookType": "external 或 internal（若屬於公務、開會、送禮、事務所文具印刷或有買方統編可建議 external，一般個人消費建議 internal）",
  "invoiceNo": "10碼發票號碼如 AB12345678，無則空字串",
  "buyerId": "8碼買方統編，無則空字串",
  "sellerId": "8碼賣方統編，無則空字串",
  "note": "簡短補充備註（無則空字串）"
}
規則：
1. 若看到民國年（如 115/12/09），請正確轉成西元年（2026-12-09）。
2. category 必須嚴格從提供的分類清單中挑選最相近的一項。${qrHint}`;

    if (statusBox) {
      statusBox.classList.remove('hidden', 'is-warn');
      statusBox.textContent = '✨ 正在透過 Gemini AI 辨識收據店家、品項與分類...';
    }

    try {
      const base64Body = state.pendingReceiptDataUrl.split(',')[1];
      const parsed = await callGeminiJson([
        { text: prompt },
        { inline_data: { mime_type: 'image/jpeg', data: base64Body } }
      ]);

      const qr = state.pendingQrResult;
      const finalAmount = (qr && qr.amount > 0) ? qr.amount : (Number(parsed.amount) || 0);
      const finalDate = (qr && qr.date) ? qr.date : (parsed.date || todayIso());
      const finalInv = (qr && qr.invoiceNo) ? qr.invoiceNo : normalizeInvoiceNo(parsed.invoiceNo || '');
      const finalBuyer = (qr && qr.buyerId) ? qr.buyerId : normalizeUbn(parsed.buyerId || '');
      const finalSeller = (qr && qr.sellerId) ? qr.sellerId : normalizeUbn(parsed.sellerId || '');

      if (finalAmount > 0) document.getElementById('input-amount').value = Math.round(finalAmount);
      if (isValidCalendarDate(finalDate)) document.getElementById('input-date').value = finalDate;
      if (parsed.time && /^\d{2}:\d{2}$/.test(parsed.time)) document.getElementById('input-time').value = parsed.time;
      if (parsed.vendor) document.getElementById('input-vendor').value = String(parsed.vendor).slice(0, 80);
      if (parsed.item) document.getElementById('input-item').value = String(parsed.item).slice(0, 120);
      if (finalInv) document.getElementById('input-invoice-no').value = finalInv;
      if (finalBuyer) document.getElementById('input-buyer-id').value = finalBuyer;
      if (finalSeller) document.getElementById('input-seller-id').value = finalSeller;
      if (parsed.note) document.getElementById('input-note').value = String(parsed.note).slice(0, 200);

      if (parsed.category && state.config.expenseCategories.includes(parsed.category)) {
        state.entryType = 'expense';
        state.entryCategory = parsed.category;
        renderEntryTypeAndBook();
        renderEntryCategoryChips();
      }
      if (parsed.bookType === 'external' || parsed.bookType === 'internal') {
        state.entryBook = parsed.bookType;
        renderEntryTypeAndBook();
      }

      if (statusBox) {
        statusBox.textContent = `✅ AI 辨識完成！已自動帶入表單，請確認無誤後點擊「儲存這筆帳目」。`;
      }
      showToast('Gemini AI 發票辨識完成！');
    } catch (err) {
      if (statusBox) {
        statusBox.classList.add('is-warn');
        statusBox.textContent = `⚠️ ${err.message}`;
      }
      showToast(err.message, true);
    }
  }

  /* ==================== 財政部統一發票對獎引擎 ==================== */
  function generateRecentPeriods(count = 12) {
    const list = [];
    const now = new Date();
    let y = now.getFullYear();
    let m = now.getMonth() + 1;
    let odd = m % 2 === 0 ? m - 1 : m;
    for (let i = 0; i < count; i++) {
      const even = odd + 1;
      list.push(`${y}-${String(odd).padStart(2, '0')}-${String(even).padStart(2, '0')}`);
      odd -= 2;
      if (odd <= 0) {
        odd += 12;
        y -= 1;
      }
    }
    return list;
  }

  function matchInvoicePrize(invoiceNo, draw) {
    const num8 = extractInvoice8Digits(invoiceNo);
    if (!num8 || !draw) return null;
    if (draw.special && draw.special.length === 8 && num8 === draw.special) {
      return { name: '特別獎', prize: 10000000 };
    }
    if (draw.grand && draw.grand.length === 8 && num8 === draw.grand) {
      return { name: '特獎', prize: 2000000 };
    }
    const tiers = [
      { len: 8, name: '頭獎', prize: 200000 },
      { len: 7, name: '二獎', prize: 40000 },
      { len: 6, name: '三獎', prize: 10000 },
      { len: 5, name: '四獎', prize: 4000 },
      { len: 4, name: '五獎', prize: 1000 },
      { len: 3, name: '六獎', prize: 200 }
    ];
    let best = null;
    (draw.first || []).forEach(f => {
      if (!f || f.length !== 8) return;
      for (const t of tiers) {
        if (num8.slice(-t.len) === f.slice(-t.len)) {
          if (!best || t.prize > best.prize) best = t;
          break;
        }
      }
    });
    return best;
  }

  async function parseLotteryWithGemini(textInput, imageDataUrl) {
    const statusBox = document.getElementById('lottery-ai-status');
    const prompt = `請從以下台灣財政部統一發票開獎資訊中，擷取特別獎（1000萬，8位數字）、特獎（200萬，8位數字）與頭獎（20萬，3組8位數字），嚴格回傳 JSON：
{
  "special": "8位數字",
  "grand": "8位數字",
  "first": ["8位數字1", "8位數字2", "8位數字3"]
}
規則：號碼只保留純 8 位阿拉伯數字，不可含空白或符號。`;

    const parts = [{ text: prompt + (textInput ? `\n\n開獎文字內容：\n${textInput}` : '') }];
    if (imageDataUrl && safeDataUrl(imageDataUrl)) {
      parts.push({ inline_data: { mime_type: 'image/jpeg', data: imageDataUrl.split(',')[1] } });
    }

    if (statusBox) {
      statusBox.classList.remove('hidden', 'is-warn');
      statusBox.textContent = '✨ 正在透過 Gemini AI 解析開獎號碼...';
    }

    try {
      const parsed = await callGeminiJson(parts);
      const clean8 = v => String(v || '').replace(/\D/g, '').slice(0, 8);
      const firstArr = Array.isArray(parsed.first) ? parsed.first.map(clean8) : [];

      document.getElementById('lot-special').value = clean8(parsed.special);
      document.getElementById('lot-grand').value = clean8(parsed.grand);
      document.getElementById('lot-first-1').value = firstArr[0] || '';
      document.getElementById('lot-first-2').value = firstArr[1] || '';
      document.getElementById('lot-first-3').value = firstArr[2] || '';

      if (statusBox) {
        statusBox.textContent = '✅ 已解析出開獎號碼並填入下方欄位！請核對後點擊「儲存號碼並立即對獎」。';
      }
      showToast('AI 已填入開獎號碼，請核對後儲存！');
    } catch (err) {
      if (statusBox) {
        statusBox.classList.add('is-warn');
        statusBox.textContent = `⚠️ ${err.message}`;
      }
      showToast(err.message, true);
    }
  }

  /* ==================== ExcelJS 按需載入與含憑證照片匯出 ==================== */
  let excelJsPromise = null;
  function ensureExcelJS() {
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    if (excelJsPromise) return excelJsPromise;
    excelJsPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '../trip-expense/exceljs.min.js';
      s.onload = () => window.ExcelJS ? resolve(window.ExcelJS) : reject(new Error('ExcelJS 載入異常'));
      s.onerror = () => {
        excelJsPromise = null;
        reject(new Error('無法載入 exceljs.min.js，請確認網路或檔案路徑'));
      };
      document.head.appendChild(s);
    });
    return excelJsPromise;
  }

  async function exportCurrentMonthExcel() {
    const includePhotos = Boolean(document.getElementById('export-include-photos') && document.getElementById('export-include-photos').checked);
    const doc = await loadMonthLocal(state.currentMonth);
    const rows = getFilteredRows(doc.rows);
    if (rows.length === 0) {
      showToast('目前篩選條件下沒有帳目可匯出', true);
      return;
    }

    showToast(includePhotos ? '正在準備 Excel 與載入憑證照片，請稍候...' : '正在產生 Excel 檔案...');
    try {
      await ensureExcelJS();
      const wb = new window.ExcelJS.Workbook();
      wb.creator = '蘇的工具箱 / 個人日常記帳';
      wb.created = new Date();

      const bookLabel = state.bookFilter === 'internal' ? '內帳' : (state.bookFilter === 'external' ? '外帳' : '全部');
      const ws = wb.addWorksheet(`${state.currentMonth}_${bookLabel}`);

      ws.columns = [
        { header: '日期', key: 'date', width: 12 },
        { header: '時間', key: 'time', width: 8 },
        { header: '收支', key: 'type', width: 8 },
        { header: '帳別', key: 'bookType', width: 8 },
        { header: '分類', key: 'category', width: 12 },
        { header: '帳戶', key: 'account', width: 12 },
        { header: '店家/對象', key: 'vendor', width: 18 },
        { header: '品項摘要', key: 'item', width: 26 },
        { header: '金額(TWD)', key: 'amount', width: 12 },
        { header: '發票號碼', key: 'invoiceNo', width: 14 },
        { header: '買方統編', key: 'buyerId', width: 12 },
        { header: '賣方統編', key: 'sellerId', width: 12 },
        { header: '對獎狀態', key: 'lotteryStatus', width: 16 },
        { header: '備註', key: 'note', width: 24 },
        { header: '憑證照片', key: 'photo', width: includePhotos ? 22 : 12 }
      ];

      // 深藍標題列樣式
      const headerRow = ws.getRow(1);
      headerRow.height = 26;
      headerRow.eachCell(cell => {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, name: 'Microsoft JhengHei', size: 11 };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B2B47' } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      });

      let totalExpense = 0;
      let totalIncome = 0;

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        if (r.type === 'income') totalIncome += r.amount;
        else totalExpense += r.amount;

        // 查詢對獎狀態
        let lotStatus = '';
        if (r.invoiceNo) {
          const period = r.invoicePeriod || periodFromDate(r.date);
          const draw = state.lottery.periods[period];
          if (!draw) {
            lotStatus = '未設定開獎號';
          } else {
            const win = matchInvoicePrize(r.invoiceNo, draw);
            lotStatus = win ? `中獎：${win.name} ($${win.prize.toLocaleString()})` : '未中獎';
          }
        }

        const excelRow = ws.addRow({
          date: safeExcelCell(r.date),
          time: safeExcelCell(r.time),
          type: r.type === 'income' ? '收入' : '支出',
          bookType: r.bookType === 'external' ? '外' : '內',
          category: safeExcelCell(r.category),
          account: safeExcelCell(r.account),
          vendor: safeExcelCell(r.vendor),
          item: safeExcelCell(r.item),
          amount: r.type === 'income' ? r.amount : -r.amount,
          invoiceNo: safeExcelCell(r.invoiceNo),
          buyerId: safeExcelCell(r.buyerId),
          sellerId: safeExcelCell(r.sellerId),
          lotteryStatus: safeExcelCell(lotStatus),
          note: safeExcelCell(r.note),
          photo: r.hasReceipt ? (includePhotos ? '' : '有憑證（未勾選嵌圖）') : ''
        });

        excelRow.alignment = { vertical: 'middle', wrapText: true };
        excelRow.getCell('amount').numFmt = '#,##0';

        if (includePhotos && r.hasReceipt) {
          const dataUrl = await fetchReceiptImage(r);
          if (dataUrl && safeDataUrl(dataUrl)) {
            const imgId = wb.addImage({
              base64: dataUrl,
              extension: 'jpeg'
            });
            excelRow.height = 115;
            ws.addImage(imgId, {
              tl: { col: 14.1, row: excelRow.number - 0.92 },
              ext: { width: 135, height: 142 }
            });
          } else {
            excelRow.getCell('photo').value = '憑證下載失敗';
          }
        }
      }

      // 彙總列
      ws.addRow({});
      const sumRow = ws.addRow({
        date: '本月合計',
        vendor: `支出：$${totalExpense.toLocaleString()}`,
        item: `收入：$${totalIncome.toLocaleString()}`,
        amount: totalIncome - totalExpense
      });
      sumRow.font = { bold: true, name: 'Microsoft JhengHei' };
      sumRow.getCell('amount').numFmt = '#,##0';

      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const a = document.createElement('a');
      const objUrl = URL.createObjectURL(blob);
      a.href = objUrl;
      a.download = `個人記帳_${state.currentMonth}_${bookLabel}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
      showToast(`已成功匯出「個人記帳_${state.currentMonth}_${bookLabel}.xlsx」！`);
    } catch (err) {
      console.error('Excel export failed:', err);
      showToast(`Excel 匯出失敗：${err.message}`, true);
    }
  }

  /* ==================== UI 渲染邏輯 ==================== */
  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.tab-panel').forEach(p => {
      p.classList.toggle('active', p.id === `tab-${tabName}`);
    });
    document.querySelectorAll('.nav-tab-btn, .mobile-nav-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    if (tabName === 'records') {
      renderRecordsTab();
    } else if (tabName === 'lottery') {
      renderLotteryTab();
      if (getLedgerToken() && hasValidRepoConfig()) {
        const ms = periodToMonths(state.selectedLotteryPeriod);
        Promise.all([
          syncLotteryStore().catch(() => {}),
          ...ms.map(m => syncMonth(m).catch(() => {}))
        ]).then(() => {
          if (state.activeTab === 'lottery') renderLotteryTab();
        });
      }
    } else if (tabName === 'settings') {
      renderSettingsTab();
    }
  }

  function renderEntryTypeAndBook() {
    document.querySelectorAll('#type-seg .seg-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.type === state.entryType);
    });
    document.querySelectorAll('#book-seg .seg-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.book === state.entryBook);
    });
  }

  function renderEntryCategoryChips() {
    const wrap = document.getElementById('entry-category-chips');
    if (!wrap) return;
    const list = state.entryType === 'income' ? state.config.incomeCategories : state.config.expenseCategories;
    if (!list.includes(state.entryCategory)) {
      state.entryCategory = list[0] || '其他';
    }
    wrap.innerHTML = list.map(cat => {
      const active = cat === state.entryCategory ? ' active' : '';
      return `<button type="button" class="cat-chip${active}" data-action="pick-entry-cat" data-cat="${esc(cat)}">${esc(cat)}</button>`;
    }).join('');
  }

  function renderAccountSelects() {
    const entrySel = document.getElementById('input-account');
    const filterSel = document.getElementById('filter-account-select');
    if (entrySel) {
      const prev = entrySel.value;
      entrySel.innerHTML = state.config.accounts.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join('');
      if (state.config.accounts.includes(prev)) entrySel.value = prev;
    }
    if (filterSel) {
      const prev = filterSel.value;
      filterSel.innerHTML = '<option value="">全部帳戶</option>' + state.config.accounts.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join('');
      if (state.config.accounts.includes(prev)) filterSel.value = prev;
    }
  }

  function renderCategoryFilterSelect() {
    const sel = document.getElementById('filter-category-select');
    if (!sel) return;
    const allCats = Array.from(new Set([...state.config.expenseCategories, ...state.config.incomeCategories]));
    sel.innerHTML = '<option value="">全部分類</option>' + allCats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    sel.value = state.categoryFilter;
  }

  function getFilteredRows(rows) {
    const q = state.searchQuery.trim().toLowerCase();
    return (rows || []).filter(r => {
      if (state.bookFilter !== 'all' && r.bookType !== state.bookFilter) return false;
      if (state.categoryFilter && r.category !== state.categoryFilter) return false;
      if (state.accountFilter && r.account !== state.accountFilter) return false;
      if (q) {
        const hay = `${r.item} ${r.vendor} ${r.category} ${r.account} ${r.invoiceNo} ${r.buyerId} ${r.sellerId} ${r.note}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  async function renderRecordsTab() {
    const monthLbl = document.getElementById('current-month-label');
    if (monthLbl) monthLbl.textContent = state.currentMonth;

    document.querySelectorAll('#book-filter-pills .filter-pill').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.bookFilter === state.bookFilter);
    });

    renderCategoryFilterSelect();
    renderAccountSelects();

    const doc = await loadMonthLocal(state.currentMonth);
    const bookRows = doc.rows.filter(r => state.bookFilter === 'all' || r.bookType === state.bookFilter);

    // KPI 統計（隨內外帳篩選變動）
    let totalExp = 0;
    let totalInc = 0;
    const catTotals = Object.create(null);
    bookRows.forEach(r => {
      if (r.type === 'income') {
        totalInc += r.amount;
      } else {
        totalExp += r.amount;
        catTotals[r.category] = (catTotals[r.category] || 0) + r.amount;
      }
    });

    document.getElementById('kpi-expense').textContent = formatMoney(totalExp);
    document.getElementById('kpi-income').textContent = formatMoney(totalInc);
    document.getElementById('kpi-net').textContent = formatMoney(totalInc - totalExp);
    document.getElementById('kpi-count').textContent = String(bookRows.length);

    // 分類占比長條圖
    const barsWrap = document.getElementById('category-bars');
    const clearCatBtn = document.getElementById('clear-cat-filter-btn');
    if (clearCatBtn) clearCatBtn.classList.toggle('hidden', !state.categoryFilter);

    const catEntries = Object.entries(catTotals).sort((a, b) => b[1] - a[1]);
    if (catEntries.length === 0) {
      barsWrap.innerHTML = '<div style="color:var(--ink-secondary);font-size:13px;text-align:center;padding:12px;">本月尚無支出紀錄</div>';
    } else {
      barsWrap.innerHTML = catEntries.map(([cat, val]) => {
        const pct = totalExp > 0 ? Math.round((val / totalExp) * 100) : 0;
        const activeStyle = state.categoryFilter === cat ? 'background:var(--accent-soft);' : '';
        return `
          <div class="cat-bar-item" style="${activeStyle}" data-action="filter-by-cat" data-cat="${esc(cat)}">
            <div class="cat-bar-top">
              <span class="cat-bar-name">${esc(cat)}</span>
              <span class="cat-bar-val">${formatMoney(val)} (${pct}%)</span>
            </div>
            <div class="cat-bar-track"><div class="cat-bar-fill" style="width:${pct}%"></div></div>
          </div>`;
      }).join('');
    }

    // 明細列表
    const filtered = getFilteredRows(doc.rows);
    const countLbl = document.getElementById('filtered-count-label');
    if (countLbl) countLbl.textContent = `顯示 ${filtered.length} / ${doc.rows.length} 筆`;

    const listEl = document.getElementById('ledger-list');
    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <span class="material-symbols-outlined">receipt_long</span>
          <div>本月在目前篩選條件下尚無帳目紀錄</div>
        </div>`;
      return;
    }

    listEl.innerHTML = filtered.map(r => {
      const bookBadge = r.bookType === 'external'
        ? '<span class="badge badge-external">外帳</span>'
        : '<span class="badge badge-internal">內帳</span>';
      const invBadge = r.invoiceNo ? `<span class="badge badge-inv">${esc(r.invoiceNo)}</span>` : '';
      const ubnBadge = r.buyerId ? `<span class="badge badge-ubn">統編 ${esc(r.buyerId)}</span>` : '';
      const amountClass = r.type === 'income' ? 'is-income' : 'is-expense';
      const amountSign = r.type === 'income' ? '+' : '-';
      const photoBtn = r.hasReceipt
        ? `<button type="button" class="btn btn-sm btn-secondary" data-action="view-photo" data-id="${esc(r.id)}" title="檢視憑證照片"><span class="material-symbols-outlined" style="font-size:16px;">photo_camera</span></button>`
        : '';

      return `
        <div class="ledger-row">
          <div class="row-main">
            <div class="row-top">
              ${bookBadge}
              <span class="badge badge-cat">${esc(r.category)}</span>
              <span class="row-title">${esc(r.item || r.vendor || '(未填品項)')}</span>
              ${invBadge}
              ${ubnBadge}
            </div>
            <div class="row-meta">
              <span style="font-family:var(--font-mono);">${esc(r.date)} ${esc(r.time)}</span>
              <span>· ${esc(r.account)}</span>
              ${r.vendor ? `<span>· ${esc(r.vendor)}</span>` : ''}
              ${r.note ? `<span>· ${esc(r.note)}</span>` : ''}
            </div>
          </div>
          <div class="row-right">
            <div class="row-amount ${amountClass}">${amountSign}${formatMoney(r.amount)}</div>
            <div class="row-actions">
              ${photoBtn}
              <button type="button" class="btn btn-sm btn-secondary" data-action="edit-row" data-id="${esc(r.id)}" title="編輯"><span class="material-symbols-outlined" style="font-size:16px;">edit</span></button>
              <button type="button" class="btn btn-sm btn-danger" data-action="delete-row" data-id="${esc(r.id)}" title="刪除"><span class="material-symbols-outlined" style="font-size:16px;">delete</span></button>
            </div>
          </div>
        </div>`;
    }).join('');
  }

  async function renderLotteryTab() {
    const periodSel = document.getElementById('lottery-period-select');
    const periods = generateRecentPeriods(12);
    if (periodSel) {
      periodSel.innerHTML = periods.map(p => `<option value="${esc(p)}">${esc(periodDisplayLabel(p))}</option>`).join('');
      if (!periods.includes(state.selectedLotteryPeriod)) {
        state.selectedLotteryPeriod = periods[0];
      }
      periodSel.value = state.selectedLotteryPeriod;
    }

    const roc5 = periodToRoc5(state.selectedLotteryPeriod);
    const mofLink = document.getElementById('mof-official-link');
    if (mofLink) {
      mofLink.href = `https://www.etax.nat.gov.tw/etw-main/ETW183W2_${roc5}/`;
    }

    const draw = state.lottery.periods[state.selectedLotteryPeriod] || null;
    document.getElementById('lot-special').value = draw ? (draw.special || '') : '';
    document.getElementById('lot-grand').value = draw ? (draw.grand || '') : '';
    document.getElementById('lot-first-1').value = draw && draw.first[0] ? draw.first[0] : '';
    document.getElementById('lot-first-2').value = draw && draw.first[1] ? draw.first[1] : '';
    document.getElementById('lot-first-3').value = draw && draw.first[2] ? draw.first[2] : '';

    document.getElementById('lottery-result-title').textContent = `${periodDisplayLabel(state.selectedLotteryPeriod)} 對獎結果`;

    // 載入該雙月期對應的兩個月份
    const months = periodToMonths(state.selectedLotteryPeriod);
    const invRows = [];
    for (const m of months) {
      const mDoc = await loadMonthLocal(m);
      mDoc.rows.forEach(r => {
        if (r.invoiceNo && extractInvoice8Digits(r.invoiceNo)) {
          invRows.push(r);
        }
      });
    }

    let winCount = 0;
    let totalPrize = 0;
    const evaluated = invRows.map(r => {
      const win = matchInvoicePrize(r.invoiceNo, draw);
      if (win) {
        winCount++;
        totalPrize += win.prize;
      }
      return { row: r, win };
    });

    // 中獎者排最前面
    evaluated.sort((a, b) => ((b.win && b.win.prize) || 0) - ((a.win && a.win.prize) || 0));

    document.getElementById('lot-stat-total').textContent = String(invRows.length);
    document.getElementById('lot-stat-wins').textContent = String(winCount);
    document.getElementById('lot-stat-prize').textContent = formatMoney(totalPrize);

    const listEl = document.getElementById('lottery-results-list');
    if (invRows.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <span class="material-symbols-outlined">confirmation_number</span>
          <div>本期（${esc(months.join('、'))}）尚未有含發票號碼的帳目</div>
        </div>`;
      return;
    }

    listEl.innerHTML = evaluated.map(({ row: r, win }) => {
      const statusBadge = !draw
        ? '<span class="badge badge-cat">尚未填入本期開獎號</span>'
        : (win
          ? `<span class="badge badge-win">🏆 中獎：${esc(win.name)}（${formatMoney(win.prize)}）</span>`
          : '<span class="badge badge-cat">未中獎</span>');
      const ubnNote = r.buyerId
        ? `<span class="badge badge-ubn">統編 ${esc(r.buyerId)} · 執行業務可領獎</span>`
        : '';
      const bookBadge = r.bookType === 'external'
        ? '<span class="badge badge-external">外帳</span>'
        : '<span class="badge badge-internal">內帳</span>';

      return `
        <div class="ledger-row" style="${win ? 'border-color:#DA77F2;background:#FDF7FF;' : ''}">
          <div class="row-main">
            <div class="row-top">
              <span class="badge badge-inv">${esc(r.invoiceNo)}</span>
              ${statusBadge}
              ${bookBadge}
              ${ubnNote}
            </div>
            <div class="row-meta">
              <span style="font-family:var(--font-mono);">${esc(r.date)}</span>
              <span>· ${esc(r.vendor || r.item || r.category)}</span>
              <span>· 消費 ${formatMoney(r.amount)}</span>
            </div>
          </div>
          ${r.hasReceipt ? `<button type="button" class="btn btn-sm btn-secondary" data-action="view-photo-period" data-month="${esc(monthFromDate(r.date))}" data-id="${esc(r.id)}"><span class="material-symbols-outlined" style="font-size:16px;">photo_camera</span>查圖</button>` : ''}
        </div>`;
    }).join('');
  }

  function renderSettingsTab() {
    // 金鑰保險箱連線狀態
    const vaultBox = document.getElementById('vault-connection-status');
    if (vaultBox) {
      const hasGemini = Boolean(getGeminiKey());
      const tokenSource = getLedgerTokenSource();
      const tokenHtml = tokenSource === VAULT_LEDGER_TOKEN
        ? '<span style="color:var(--color-income);font-weight:700;">✅ 已設定（專屬 github_ledger_token）</span>'
        : (tokenSource === VAULT_SYNC_TOKEN
          ? '<span style="color:var(--color-income);font-weight:700;">✅ 已設定（自動沿用 github_sync_token）</span>'
          : '<span style="color:var(--color-expense);font-weight:700;">❌ 尚未設定</span>');
      vaultBox.innerHTML = `
        <div><strong>🔑 首頁 BYOK 金鑰保險箱連動狀態：</strong></div>
        <div>• GitHub 同步 Token（私有 Repo 讀寫）：${tokenHtml}</div>
        <div>• <code>gemini_api_key</code>（發票與開獎 AI 解析）：${hasGemini ? '<span style="color:var(--color-income);font-weight:700;">✅ 已設定</span>' : '<span style="color:var(--color-warn);font-weight:700;">⚠️ 尚未設定（仍可手動與 QR 掃描）</span>'}</div>
      `;
    }

    document.getElementById('cfg-owner').value = state.syncSettings.owner;
    document.getElementById('cfg-repo').value = state.syncSettings.repo;
    document.getElementById('cfg-branch').value = state.syncSettings.branch;
    document.getElementById('cfg-default-book').value = state.syncSettings.defaultBook;

    renderRepoQuotaUI();

    // 分類管理列表
    document.querySelectorAll('#cat-type-switch .filter-pill').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.catType === state.manageCatType);
    });
    const list = state.manageCatType === 'income' ? state.config.incomeCategories : state.config.expenseCategories;
    const catWrap = document.getElementById('cat-manage-list');
    catWrap.innerHTML = list.map((cat, idx) => `
      <div class="cat-manage-item">
        <span class="cat-manage-name">${esc(cat)}</span>
        <div style="display:flex;gap:4px;">
          <button type="button" class="btn btn-sm btn-secondary" data-action="cat-up" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''} title="上移">↑</button>
          <button type="button" class="btn btn-sm btn-secondary" data-action="cat-down" data-idx="${idx}" ${idx === list.length - 1 ? 'disabled' : ''} title="下移">↓</button>
          <button type="button" class="btn btn-sm btn-secondary" data-action="cat-rename" data-idx="${idx}">改名</button>
          <button type="button" class="btn btn-sm btn-danger" data-action="cat-del" data-idx="${idx}" ${list.length <= 1 ? 'disabled' : ''}>刪除</button>
        </div>
      </div>`).join('');

    // 帳戶管理列表
    const accWrap = document.getElementById('account-manage-list');
    accWrap.innerHTML = state.config.accounts.map((acc, idx) => `
      <span class="badge badge-cat" style="padding:5px 10px;font-size:13px;">
        ${esc(acc)}
        ${state.config.accounts.length > 1 ? `<button type="button" data-action="acc-del" data-idx="${idx}" style="border:none;background:transparent;color:var(--color-expense);cursor:pointer;font-weight:700;margin-left:4px;" aria-label="刪除帳戶">×</button>` : ''}
      </span>`).join('');
  }

  function renderAllViews() {
    renderEntryTypeAndBook();
    renderEntryCategoryChips();
    renderAccountSelects();
    renderRepoQuotaUI();
    if (state.activeTab === 'records') renderRecordsTab();
    if (state.activeTab === 'lottery') renderLotteryTab();
    if (state.activeTab === 'settings') renderSettingsTab();
  }

  /* ==================== 表單與操作處理 ==================== */
  function resetEntryForm() {
    state.editingRowId = null;
    state.editingOriginalMonth = null;
    state.editingOriginalReceiptPath = '';
    state.entryType = 'expense';
    state.entryBook = state.syncSettings.defaultBook || 'internal';
    state.entryCategory = state.config.expenseCategories[0] || '其他';
    state.pendingReceiptDataUrl = '';
    state.pendingReceiptPath = '';
    state.pendingQrResult = null;

    document.getElementById('form-mode-title').textContent = '新增帳目';
    document.getElementById('save-entry-label').textContent = '儲存這筆帳目';
    document.getElementById('editing-banner').classList.add('hidden');
    document.getElementById('ledger-form').reset();
    document.getElementById('input-date').value = todayIso();
    document.getElementById('input-time').value = nowTimeHm();
    document.getElementById('receipt-preview-wrap').classList.add('hidden');
    document.getElementById('scan-dropzone').classList.remove('has-image');
    document.getElementById('ai-receipt-status').classList.add('hidden');
    document.getElementById('receipt-cam-input').value = '';
    document.getElementById('receipt-file-input').value = '';

    renderEntryTypeAndBook();
    renderEntryCategoryChips();
    renderAccountSelects();
  }

  async function handleSaveEntry(ev) {
    ev.preventDefault();
    const amountVal = Number(document.getElementById('input-amount').value);
    const dateVal = document.getElementById('input-date').value || todayIso();
    const timeVal = document.getElementById('input-time').value || nowTimeHm();
    const accountVal = document.getElementById('input-account').value || state.config.accounts[0] || '現金';
    const vendorVal = document.getElementById('input-vendor').value.trim();
    const itemVal = document.getElementById('input-item').value.trim();
    const invoiceNo = normalizeInvoiceNo(document.getElementById('input-invoice-no').value);
    const rawBuyer = document.getElementById('input-buyer-id').value.replace(/\D/g, '');
    const rawSeller = document.getElementById('input-seller-id').value.replace(/\D/g, '');
    if (rawBuyer && (rawBuyer.length !== 8 || rawBuyer === '00000000')) {
      showToast('買方統編須為有效的 8 位數字（若無請留空）', true);
      document.getElementById('input-buyer-id').focus();
      return;
    }
    if (rawSeller && (rawSeller.length !== 8 || rawSeller === '00000000')) {
      showToast('賣方統編須為有效的 8 位數字（若無請留空）', true);
      document.getElementById('input-seller-id').focus();
      return;
    }
    const buyerId = normalizeUbn(rawBuyer);
    const sellerId = normalizeUbn(rawSeller);
    const noteVal = document.getElementById('input-note').value.trim();

    if (!isValidCalendarDate(dateVal)) {
      showToast('請輸入有效的日曆日期', true);
      document.getElementById('input-date').focus();
      return;
    }
    if (!Number.isFinite(amountVal) || amountVal <= 0) {
      showToast('請輸入大於 0 的金額', true);
      document.getElementById('input-amount').focus();
      return;
    }
    if (!itemVal && !vendorVal) {
      showToast('請至少填寫品項摘要或店家名稱', true);
      document.getElementById('input-item').focus();
      return;
    }

    const wasEditing = Boolean(state.editingRowId);
    const oldRowId = state.editingRowId;
    const oldMonth = state.editingOriginalMonth;
    const oldReceiptPath = state.editingOriginalReceiptPath;
    const targetMonth = monthFromDate(dateVal);
    const targetYear = targetMonth.slice(0, 4);
    const movedAcrossMonths = Boolean(wasEditing && oldMonth && oldMonth !== targetMonth);

    // 跨月移動帳目時強制生成全新 ID，徹底避免舊月份 Tombstone 毒化
    const rowId = movedAcrossMonths ? genId() : (oldRowId || genId());
    const hasNewPhoto = Boolean(safeDataUrl(state.pendingReceiptDataUrl));
    const hasReceipt = hasNewPhoto || Boolean(state.pendingReceiptPath);
    const receiptPath = hasReceipt
      ? (movedAcrossMonths || !state.pendingReceiptPath
        ? `ledger/${targetYear}/receipts/${targetMonth}/${rowId}.jpg`
        : state.pendingReceiptPath)
      : '';

    const row = sanitizeRow({
      id: rowId,
      type: state.entryType,
      bookType: state.entryBook,
      date: dateVal,
      time: timeVal,
      category: state.entryCategory,
      account: accountVal,
      item: itemVal || vendorVal,
      vendor: vendorVal,
      amount: Math.round(amountVal),
      invoiceNo,
      sellerId,
      buyerId,
      hasReceipt,
      receiptPath,
      note: noteVal,
      source: state.pendingQrResult ? 'qr+ai' : 'manual',
      updatedAt: Date.now()
    });

    // 若跨月移動：從舊月份刪除舊 ID，準備一併同步舊月份並清理舊圖片
    let staleRemoteReceiptToDelete = '';
    if (movedAcrossMonths && oldRowId && oldMonth) {
      const oldDoc = await loadMonthLocal(oldMonth);
      oldDoc.rows = oldDoc.rows.filter(r => r.id !== oldRowId);
      if (!oldDoc.deletedIds.includes(oldRowId)) oldDoc.deletedIds.push(oldRowId);
      oldDoc.updated = Date.now();
      await saveMonthLocal(oldDoc);
      await idbDelete('receipts', oldRowId).catch(() => {});
      if (isValidReceiptPath(oldReceiptPath) && oldReceiptPath !== receiptPath) {
        staleRemoteReceiptToDelete = oldReceiptPath;
      }
    } else if (wasEditing && !hasReceipt && isValidReceiptPath(oldReceiptPath)) {
      // 同月編輯且使用者移除了原本的憑證照片：清除本機並標記清理遠端
      await idbDelete('receipts', rowId).catch(() => {});
      staleRemoteReceiptToDelete = oldReceiptPath;
    }

    const doc = await loadMonthLocal(targetMonth);
    const idx = doc.rows.findIndex(r => r.id === rowId);
    if (idx >= 0) {
      doc.rows[idx] = row;
    } else {
      doc.rows.unshift(row);
    }
    doc.deletedIds = doc.deletedIds.filter(id => id !== rowId);
    doc.rows.sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
    doc.updated = Date.now();
    await saveMonthLocal(doc);

    // 存憑證照片到本機 IndexedDB
    if (hasNewPhoto && receiptPath) {
      await idbPut('receipts', {
        id: rowId,
        receiptPath,
        dataUrl: state.pendingReceiptDataUrl,
        uploaded: false,
        updatedAt: Date.now()
      });
    }

    state.currentMonth = targetMonth;
    resetEntryForm();
    showToast(wasEditing ? '已更新帳目！' : '已儲存這筆帳目！');

    // 同步到私有 Repo（含跨月舊帳同步與舊憑證清理）
    if (getLedgerToken() && hasValidRepoConfig()) {
      updateSyncHeaderStatus('syncing', '同步中...');
      try {
        if (movedAcrossMonths && oldMonth) {
          await syncMonth(oldMonth, { pushIfEmpty: true });
        }
        await syncMonth(targetMonth, { pushIfEmpty: true });
        if (hasNewPhoto && receiptPath) {
          await syncPendingReceipts();
        }
        if (staleRemoteReceiptToDelete) {
          await ghDeleteFile(staleRemoteReceiptToDelete, `ledger(receipt): remove stale ${staleRemoteReceiptToDelete}`).catch(() => {});
        }
        await checkRepoQuota();
        updateSyncHeaderStatus('ok', `已同步 ${nowTimeHm()}`);
      } catch (err) {
        updateSyncHeaderStatus('err', '雲端同步失敗');
        showToast(`已存本機，但雲端同步失敗：${err.message}`, true);
      }
    }
  }

  async function startEditRow(rowId) {
    const doc = await loadMonthLocal(state.currentMonth);
    const row = doc.rows.find(r => r.id === rowId);
    if (!row) return;

    state.editingRowId = row.id;
    state.editingOriginalMonth = state.currentMonth;
    state.editingOriginalReceiptPath = row.receiptPath || '';
    state.entryType = row.type;
    state.entryBook = row.bookType;
    state.entryCategory = row.category;
    state.pendingReceiptPath = row.receiptPath || '';
    state.pendingReceiptDataUrl = '';
    state.pendingQrResult = null;

    document.getElementById('form-mode-title').textContent = '編輯帳目';
    document.getElementById('save-entry-label').textContent = '儲存變更';
    document.getElementById('editing-banner').classList.remove('hidden');
    document.getElementById('editing-banner-text').textContent = `正在編輯：${row.date} ${row.item}`;

    document.getElementById('input-amount').value = row.amount;
    document.getElementById('input-date').value = row.date;
    document.getElementById('input-time').value = row.time;
    document.getElementById('input-vendor').value = row.vendor;
    document.getElementById('input-item').value = row.item;
    document.getElementById('input-invoice-no').value = row.invoiceNo;
    document.getElementById('input-buyer-id').value = row.buyerId;
    document.getElementById('input-seller-id').value = row.sellerId;
    document.getElementById('input-note').value = row.note;

    renderEntryTypeAndBook();
    renderEntryCategoryChips();
    renderAccountSelects();
    document.getElementById('input-account').value = row.account;

    if (row.hasReceipt) {
      const dataUrl = await fetchReceiptImage(row);
      if (dataUrl) {
        state.pendingReceiptDataUrl = dataUrl;
        showReceiptPreview(dataUrl, '既有憑證');
      }
    } else {
      document.getElementById('receipt-preview-wrap').classList.add('hidden');
      document.getElementById('scan-dropzone').classList.remove('has-image');
    }

    switchTab('entry');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function deleteRowById(rowId) {
    if (!window.confirm('確定要刪除這筆帳目嗎？')) return;
    const doc = await loadMonthLocal(state.currentMonth);
    const targetRow = doc.rows.find(r => r.id === rowId);
    const remoteReceiptToDel = targetRow && isValidReceiptPath(targetRow.receiptPath) ? targetRow.receiptPath : '';
    doc.rows = doc.rows.filter(r => r.id !== rowId);
    if (!doc.deletedIds.includes(rowId)) doc.deletedIds.push(rowId);
    doc.updated = Date.now();
    await saveMonthLocal(doc);
    await idbDelete('receipts', rowId).catch(() => {});
    renderRecordsTab();
    showToast('已刪除該筆帳目');
    if (getLedgerToken() && hasValidRepoConfig()) {
      updateSyncHeaderStatus('syncing', '同步中...');
      Promise.all([
        syncMonth(state.currentMonth, { pushIfEmpty: true }),
        remoteReceiptToDel ? ghDeleteFile(remoteReceiptToDel, `ledger(receipt): delete ${rowId}.jpg`).catch(() => {}) : Promise.resolve()
      ])
        .then(() => {
          updateSyncHeaderStatus('ok', `已同步 ${nowTimeHm()}`);
          checkRepoQuota();
        })
        .catch(() => updateSyncHeaderStatus('err', '同步失敗'));
    }
  }

  function showReceiptPreview(dataUrl, metaText) {
    const img = document.getElementById('receipt-preview-img');
    const wrap = document.getElementById('receipt-preview-wrap');
    const info = document.getElementById('receipt-size-info');
    const dz = document.getElementById('scan-dropzone');
    if (img) img.src = dataUrl;
    if (info) info.textContent = metaText;
    if (wrap) wrap.classList.remove('hidden');
    if (dz) dz.classList.add('has-image');
  }

  async function handleReceiptFileSelected(file) {
    if (!file) return;
    const statusBox = document.getElementById('ai-receipt-status');
    try {
      const res = await compressAndScanImage(file, RECEIPT_MAX_EDGE, RECEIPT_QUALITY, true);
      state.pendingReceiptDataUrl = res.dataUrl;
      state.pendingQrResult = res.qrResult;
      showReceiptPreview(res.dataUrl, `${res.width}×${res.height} · ~${res.approxKb} KB`);

      if (res.qrResult) {
        document.getElementById('input-invoice-no').value = res.qrResult.invoiceNo;
        document.getElementById('input-date').value = res.qrResult.date;
        if (res.qrResult.amount > 0) document.getElementById('input-amount').value = res.qrResult.amount;
        if (res.qrResult.buyerId) document.getElementById('input-buyer-id').value = res.qrResult.buyerId;
        if (res.qrResult.sellerId) document.getElementById('input-seller-id').value = res.qrResult.sellerId;

        if (statusBox) {
          statusBox.classList.remove('hidden', 'is-warn');
          statusBox.textContent = `✅ QR Code 直讀成功！發票 ${res.qrResult.invoiceNo} · ${res.qrResult.date} · ${formatMoney(res.qrResult.amount)}${res.qrResult.buyerId ? ` · 統編 ${res.qrResult.buyerId}` : ''}。可點「Gemini AI 辨識帶入」補齊店名與分類！`;
        }
        showToast('已直讀電子發票 QR Code！');
      } else {
        if (statusBox) {
          statusBox.classList.remove('hidden', 'is-warn');
          statusBox.textContent = '📷 照片已壓縮至 1600px (品質 0.8)。未偵測到電子發票 QR Code，可點擊「Gemini AI 辨識帶入」直接辨識收據文字！';
        }
      }
    } catch (err) {
      showToast(`照片處理失敗：${err.message}`, true);
    }
  }

  async function openPhotoModal(month, rowId) {
    const doc = await loadMonthLocal(month);
    const row = doc.rows.find(r => r.id === rowId);
    if (!row) return;

    const reqSeq = ++state.photoModalReqSeq;
    const modal = document.getElementById('photo-modal');
    const title = document.getElementById('photo-modal-title');
    const img = document.getElementById('photo-modal-img');
    const loading = document.getElementById('photo-modal-loading');

    title.textContent = `憑證照片 — ${row.date} ${row.item || row.vendor}`;
    img.src = '';
    img.style.display = 'none';
    loading.textContent = '正在從私有 Repo 下載憑證原圖...';
    loading.style.display = 'block';
    modal.classList.remove('hidden');

    const dataUrl = await fetchReceiptImage(row);
    // 若使用者已點開另一張圖或關閉燈箱，放棄過期的非同步結果
    if (reqSeq !== state.photoModalReqSeq || modal.classList.contains('hidden')) return;
    loading.style.display = 'none';
    if (dataUrl) {
      img.src = dataUrl;
      img.style.display = 'inline-block';
    } else {
      loading.textContent = '找不到此筆憑證照片（請確認已設定 github_sync_token / github_ledger_token 並同步）';
      loading.style.display = 'block';
    }
  }

  /* ==================== 分類與帳戶編修 ==================== */
  async function persistConfigAndSync() {
    state.config.updated = Date.now();
    await idbPut('meta', { key: 'config', value: state.config });
    renderAllViews();
    if (getLedgerToken() && hasValidRepoConfig()) {
      syncConfig().catch(() => {});
    }
  }

  async function handleCategoryAction(action, idx) {
    const key = state.manageCatType === 'income' ? 'incomeCategories' : 'expenseCategories';
    const arr = state.config[key];
    if (idx < 0 || idx >= arr.length) return;

    if (action === 'cat-up' && idx > 0) {
      [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
      await persistConfigAndSync();
    } else if (action === 'cat-down' && idx < arr.length - 1) {
      [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]];
      await persistConfigAndSync();
    } else if (action === 'cat-rename') {
      const oldName = arr[idx];
      const nextName = (window.prompt('請輸入新的分類名稱：', oldName) || '').trim().slice(0, 30);
      if (!nextName || nextName === oldName) return;
      if (arr.includes(nextName)) {
        showToast('已有相同名稱的分類', true);
        return;
      }
      arr[idx] = nextName;
      if (window.confirm(`是否一併將本月（${state.currentMonth}）原本分類為「${oldName}」的帳目更新為「${nextName}」？`)) {
        const doc = await loadMonthLocal(state.currentMonth);
        let changed = false;
        doc.rows.forEach(r => {
          if (r.category === oldName) {
            r.category = nextName;
            r.updatedAt = Date.now();
            changed = true;
          }
        });
        if (changed) {
          doc.updated = Date.now();
          await saveMonthLocal(doc);
          syncMonth(state.currentMonth, { pushIfEmpty: true }).catch(() => {});
        }
      }
      await persistConfigAndSync();
      showToast(`已將「${oldName}」改名為「${nextName}」`);
    } else if (action === 'cat-del') {
      if (arr.length <= 1) return;
      const target = arr[idx];
      if (!window.confirm(`確定要刪除分類「${target}」嗎？（既有歷史紀錄的文字仍會保留）`)) return;
      arr.splice(idx, 1);
      await persistConfigAndSync();
      showToast(`已刪除分類「${target}」`);
    }
  }

  /* ==================== 本機 JSON 備份與還原 ==================== */
  async function downloadLocalJsonBackup() {
    const months = await idbGetAll('months');
    const payload = {
      exportedAt: new Date().toISOString(),
      appVersion: APP_VERSION,
      config: state.config,
      lottery: state.lottery,
      months: months.map(stripShaForCloud)
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = `personal-ledger-backup-${todayIso()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast('已下載本機 JSON 備份檔');
  }

  async function handleRestoreJsonFile(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (parsed.config) {
        state.config = sanitizeConfig(parsed.config);
        state.config.updated = Date.now();
        await idbPut('meta', { key: 'config', value: state.config });
      }
      if (parsed.lottery) {
        state.lottery = sanitizeLotteryStore(parsed.lottery);
        state.lottery.updated = Date.now();
        await idbPut('meta', { key: 'lottery', value: state.lottery });
      }
      if (Array.isArray(parsed.months)) {
        for (const m of parsed.months) {
          if (m && typeof m.month === 'string' && /^\d{4}-\d{2}$/.test(m.month)) {
            const localDoc = await loadMonthLocal(m.month);
            const incoming = sanitizeMonthDoc(m.month, m);
            const merged = mergeMonthDocs(m.month, localDoc, incoming);
            await saveMonthLocal(merged);
          }
        }
      }
      renderAllViews();
      showToast('已成功匯入並合併本機 JSON 備份！');
    } catch (err) {
      showToast(`還原失敗：${err.message}`, true);
    }
  }

  /* ==================== 事件綁定（零 inline onclick） ==================== */
  function bindEvents() {
    // 分頁切換（桌面 + 手機底部）
    document.querySelectorAll('.nav-tab-btn, .mobile-nav-btn').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.getElementById('quota-goto-settings-btn').addEventListener('click', () => switchTab('settings'));
    document.getElementById('goto-cat-manage-btn').addEventListener('click', () => switchTab('settings'));
    document.getElementById('sync-now-btn').addEventListener('click', () => syncAllNow());
    document.getElementById('quick-export-btn').addEventListener('click', () => exportCurrentMonthExcel());
    document.getElementById('export-excel-btn').addEventListener('click', () => exportCurrentMonthExcel());

    // 收支與內外帳切換
    document.getElementById('type-seg').addEventListener('click', ev => {
      const btn = ev.target.closest('.seg-btn');
      if (!btn || !btn.dataset.type) return;
      state.entryType = btn.dataset.type;
      renderEntryTypeAndBook();
      renderEntryCategoryChips();
    });
    document.getElementById('book-seg').addEventListener('click', ev => {
      const btn = ev.target.closest('.seg-btn');
      if (!btn || !btn.dataset.book) return;
      state.entryBook = btn.dataset.book;
      renderEntryTypeAndBook();
    });

    // 分類膠囊點擊
    document.getElementById('entry-category-chips').addEventListener('click', ev => {
      const btn = ev.target.closest('[data-action="pick-entry-cat"]');
      if (!btn) return;
      state.entryCategory = btn.dataset.cat;
      // 貼心提示：選到「公-」開頭分類可自動幫切換外帳（使用者仍可隨時點回內帳）
      if (state.entryCategory.startsWith('公-') && !state.editingRowId) {
        state.entryBook = 'external';
        renderEntryTypeAndBook();
      }
      renderEntryCategoryChips();
    });

    // 記帳表單提交與重置
    document.getElementById('ledger-form').addEventListener('submit', handleSaveEntry);
    document.getElementById('reset-entry-btn').addEventListener('click', resetEntryForm);
    document.getElementById('cancel-edit-btn').addEventListener('click', resetEntryForm);

    // 拍照／選圖與 AI 辨識
    document.getElementById('btn-take-photo').addEventListener('click', () => document.getElementById('receipt-cam-input').click());
    document.getElementById('btn-pick-photo').addEventListener('click', () => document.getElementById('receipt-file-input').click());
    document.getElementById('receipt-cam-input').addEventListener('change', ev => handleReceiptFileSelected(ev.target.files[0]));
    document.getElementById('receipt-file-input').addEventListener('change', ev => handleReceiptFileSelected(ev.target.files[0]));
    document.getElementById('btn-run-ai-receipt').addEventListener('click', runGeminiReceiptRecognition);
    document.getElementById('btn-clear-receipt').addEventListener('click', () => {
      state.pendingReceiptDataUrl = '';
      state.pendingReceiptPath = '';
      state.pendingQrResult = null;
      document.getElementById('receipt-preview-wrap').classList.add('hidden');
      document.getElementById('scan-dropzone').classList.remove('has-image');
      document.getElementById('ai-receipt-status').classList.add('hidden');
      document.getElementById('receipt-cam-input').value = '';
      document.getElementById('receipt-file-input').value = '';
    });
    document.getElementById('receipt-preview-img').addEventListener('click', () => {
      if (!safeDataUrl(state.pendingReceiptDataUrl)) return;
      const modal = document.getElementById('photo-modal');
      document.getElementById('photo-modal-title').textContent = '目前附加憑證預覽（1600px · Q0.8）';
      document.getElementById('photo-modal-loading').style.display = 'none';
      const img = document.getElementById('photo-modal-img');
      img.src = state.pendingReceiptDataUrl;
      img.style.display = 'inline-block';
      modal.classList.remove('hidden');
    });

    // Gemini 模型選擇記憶
    const modelSel = document.getElementById('entry-gemini-model');
    if (modelSel) {
      const savedModel = localStorage.getItem(MODEL_STORAGE_KEY);
      if (savedModel && Array.from(modelSel.options).some(o => o.value === savedModel)) {
        modelSel.value = savedModel;
      }
      modelSel.addEventListener('change', () => {
        localStorage.setItem(MODEL_STORAGE_KEY, modelSel.value);
      });
    }

    // 月份切換與明細篩選
    document.getElementById('prev-month-btn').addEventListener('click', async () => {
      state.currentMonth = shiftMonth(state.currentMonth, -1);
      await renderRecordsTab();
      if (getLedgerToken() && hasValidRepoConfig()) {
        syncMonth(state.currentMonth).then(() => renderRecordsTab()).catch(() => {});
      }
    });
    document.getElementById('next-month-btn').addEventListener('click', async () => {
      state.currentMonth = shiftMonth(state.currentMonth, 1);
      await renderRecordsTab();
      if (getLedgerToken() && hasValidRepoConfig()) {
        syncMonth(state.currentMonth).then(() => renderRecordsTab()).catch(() => {});
      }
    });
    document.getElementById('book-filter-pills').addEventListener('click', ev => {
      const btn = ev.target.closest('.filter-pill');
      if (!btn || !btn.dataset.bookFilter) return;
      state.bookFilter = btn.dataset.bookFilter;
      renderRecordsTab();
    });
    document.getElementById('search-ledger-input').addEventListener('input', ev => {
      state.searchQuery = ev.target.value;
      renderRecordsTab();
    });
    document.getElementById('filter-category-select').addEventListener('change', ev => {
      state.categoryFilter = ev.target.value;
      renderRecordsTab();
    });
    document.getElementById('filter-account-select').addEventListener('change', ev => {
      state.accountFilter = ev.target.value;
      renderRecordsTab();
    });
    document.getElementById('clear-cat-filter-btn').addEventListener('click', () => {
      state.categoryFilter = '';
      renderRecordsTab();
    });
    document.getElementById('category-bars').addEventListener('click', ev => {
      const item = ev.target.closest('[data-action="filter-by-cat"]');
      if (!item) return;
      state.categoryFilter = state.categoryFilter === item.dataset.cat ? '' : item.dataset.cat;
      renderRecordsTab();
    });

    // 明細列事件委派（檢視圖、編輯、刪除）
    document.getElementById('ledger-list').addEventListener('click', ev => {
      const btn = ev.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;
      if (action === 'view-photo') openPhotoModal(state.currentMonth, id);
      if (action === 'edit-row') startEditRow(id);
      if (action === 'delete-row') deleteRowById(id);
    });

    // 財政部對獎分頁事件
    document.getElementById('lottery-period-select').addEventListener('change', async ev => {
      state.selectedLotteryPeriod = ev.target.value;
      await renderLotteryTab();
      // 若有連線，背景拉取該期兩個月份確保跨裝置資料齊全
      if (getLedgerToken() && hasValidRepoConfig()) {
        const ms = periodToMonths(state.selectedLotteryPeriod);
        Promise.all(ms.map(m => syncMonth(m))).then(() => renderLotteryTab()).catch(() => {});
      }
    });
    document.getElementById('btn-refresh-lottery-check').addEventListener('click', async () => {
      if (getLedgerToken() && hasValidRepoConfig()) {
        const ms = periodToMonths(state.selectedLotteryPeriod);
        await syncLotteryStore().catch(() => {});
        await Promise.all(ms.map(m => syncMonth(m).catch(() => {})));
      }
      await renderLotteryTab();
      showToast('已重新比對本期發票！');
    });
    document.getElementById('btn-ai-parse-lottery-text').addEventListener('click', () => {
      const txt = document.getElementById('lottery-ai-text').value.trim();
      if (!txt) {
        showToast('請先貼上財政部開獎文字', true);
        return;
      }
      parseLotteryWithGemini(txt, '');
    });
    document.getElementById('btn-ai-parse-lottery-img').addEventListener('click', () => {
      document.getElementById('lottery-screenshot-input').click();
    });
    document.getElementById('lottery-screenshot-input').addEventListener('change', async ev => {
      const file = ev.target.files[0];
      if (!file) return;
      try {
        const res = await compressAndScanImage(file, 1400, 0.8, false);
        await parseLotteryWithGemini('', res.dataUrl);
      } catch (err) {
        showToast(`截圖讀取失敗：${err.message}`, true);
      } finally {
        ev.target.value = '';
      }
    });
    document.getElementById('lottery-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const clean8 = id => document.getElementById(id).value.replace(/\D/g, '');
      const special = clean8('lot-special');
      const grand = clean8('lot-grand');
      const rawFirsts = [clean8('lot-first-1'), clean8('lot-first-2'), clean8('lot-first-3')];
      if (rawFirsts.some(s => s && s.length !== 8)) {
        showToast('頭獎號碼每組均須為完整的 8 位數字（未填請留空）', true);
        return;
      }
      const first = rawFirsts.filter(s => s.length === 8);

      if ((special && special.length !== 8) || (grand && grand.length !== 8)) {
        showToast('特別獎與特獎必須為完整的 8 位數字', true);
        return;
      }
      if (!special && !grand && first.length === 0) {
        showToast('請至少輸入一組 8 碼開獎號碼', true);
        return;
      }

      const period = state.selectedLotteryPeriod;
      state.lottery.periods[period] = {
        period,
        rocPeriod: periodToRoc5(period),
        special,
        grand,
        first,
        updatedAt: Date.now()
      };
      state.lottery.updated = Date.now();
      await idbPut('meta', { key: 'lottery', value: state.lottery });
      await renderLotteryTab();
      showToast('已儲存本期開獎號碼並完成對獎！');
      if (getLedgerToken() && hasValidRepoConfig()) {
        syncLotteryStore().catch(() => {});
      }
    });
    document.getElementById('lottery-results-list').addEventListener('click', ev => {
      const btn = ev.target.closest('[data-action="view-photo-period"]');
      if (!btn) return;
      openPhotoModal(btn.dataset.month, btn.dataset.id);
    });
    document.getElementById('btn-copy-action-yml').addEventListener('click', async () => {
      try {
        const res = await fetch('./github-action-template/fetch-invoice-lottery.yml');
        if (!res.ok) throw new Error('無法讀取範本檔案');
        const txt = await res.text();
        await navigator.clipboard.writeText(txt);
        showToast('已複製 fetch-invoice-lottery.yml 到剪貼簿！');
      } catch (err) {
        showToast(`複製失敗：${err.message}`, true);
      }
    });

    // 設定頁：分類與帳戶編修
    document.getElementById('cat-type-switch').addEventListener('click', ev => {
      const btn = ev.target.closest('.filter-pill');
      if (!btn || !btn.dataset.catType) return;
      state.manageCatType = btn.dataset.catType;
      renderSettingsTab();
    });
    document.getElementById('add-category-btn').addEventListener('click', async () => {
      const input = document.getElementById('new-category-input');
      const val = input.value.trim().slice(0, 30);
      if (!val) return;
      const key = state.manageCatType === 'income' ? 'incomeCategories' : 'expenseCategories';
      if (state.config[key].includes(val)) {
        showToast('該分類名稱已存在', true);
        return;
      }
      state.config[key].push(val);
      input.value = '';
      await persistConfigAndSync();
      showToast(`已新增分類「${val}」`);
    });
    document.getElementById('cat-manage-list').addEventListener('click', ev => {
      const btn = ev.target.closest('[data-action]');
      if (!btn) return;
      handleCategoryAction(btn.dataset.action, Number(btn.dataset.idx));
    });
    document.getElementById('add-account-btn').addEventListener('click', async () => {
      const input = document.getElementById('new-account-input');
      const val = input.value.trim().slice(0, 30);
      if (!val) return;
      if (state.config.accounts.includes(val)) {
        showToast('該帳戶名稱已存在', true);
        return;
      }
      state.config.accounts.push(val);
      input.value = '';
      await persistConfigAndSync();
      showToast(`已新增帳戶「${val}」`);
    });
    document.getElementById('account-manage-list').addEventListener('click', async ev => {
      const btn = ev.target.closest('[data-action="acc-del"]');
      if (!btn) return;
      const idx = Number(btn.dataset.idx);
      if (state.config.accounts.length <= 1) return;
      state.config.accounts.splice(idx, 1);
      await persistConfigAndSync();
      showToast('已刪除該帳戶');
    });

    // 同步設定表單
    document.getElementById('sync-settings-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const owner = document.getElementById('cfg-owner').value.trim();
      const repo = document.getElementById('cfg-repo').value.trim();
      const branch = document.getElementById('cfg-branch').value.trim() || 'main';
      const defaultBook = document.getElementById('cfg-default-book').value === 'external' ? 'external' : 'internal';

      if (!isValidGithubSegment(owner) || !isValidGithubSegment(repo) || !isValidBranch(branch)) {
        showToast('Owner、Repo 或 Branch 格式無效，僅允許英數字、底線、連字號與點', true);
        return;
      }

      state.syncSettings = { owner, repo, branch, defaultBook };
      state.repoSizeKb = null;
      renderRepoQuotaUI();
      await idbPut('meta', { key: 'syncSettings', value: state.syncSettings });
      showToast('已儲存同步設定，開始連線測試...');
      await syncAllNow();
    });

    // 本機 JSON 備份與還原
    document.getElementById('btn-backup-json').addEventListener('click', downloadLocalJsonBackup);
    document.getElementById('btn-restore-json').addEventListener('click', () => document.getElementById('restore-json-input').click());
    document.getElementById('restore-json-input').addEventListener('change', ev => {
      handleRestoreJsonFile(ev.target.files[0]);
      ev.target.value = '';
    });

    // 燈箱關閉
    const photoModal = document.getElementById('photo-modal');
    document.getElementById('close-photo-modal-btn').addEventListener('click', () => photoModal.classList.add('hidden'));
    photoModal.addEventListener('click', ev => {
      if (ev.target === photoModal) photoModal.classList.add('hidden');
    });
  }

  /* ==================== 啟動初始化 ==================== */
  async function init() {
    try {
      await openDB();
      const savedSync = await idbGet('meta', 'syncSettings');
      if (savedSync && savedSync.value) {
        state.syncSettings = {
          owner: isValidGithubSegment(savedSync.value.owner) ? savedSync.value.owner : DEFAULT_SYNC_SETTINGS.owner,
          repo: isValidGithubSegment(savedSync.value.repo) ? savedSync.value.repo : DEFAULT_SYNC_SETTINGS.repo,
          branch: isValidBranch(savedSync.value.branch) ? savedSync.value.branch : DEFAULT_SYNC_SETTINGS.branch,
          defaultBook: savedSync.value.defaultBook === 'external' ? 'external' : 'internal'
        };
      }
      const savedConfig = await idbGet('meta', 'config');
      if (savedConfig && savedConfig.value) {
        state.config = sanitizeConfig(savedConfig.value);
      }
      const savedLottery = await idbGet('meta', 'lottery');
      if (savedLottery && savedLottery.value) {
        state.lottery = sanitizeLotteryStore(savedLottery.value);
      }

      state.entryBook = state.syncSettings.defaultBook;
      document.getElementById('input-date').value = todayIso();
      document.getElementById('input-time').value = nowTimeHm();

      bindEvents();
      renderAllViews();

      if (getLedgerToken() && hasValidRepoConfig()) {
        syncAllNow({ quiet: true });
      } else {
        updateSyncHeaderStatus('warn', '本機模式');
      }
    } catch (err) {
      console.error('Init failed:', err);
      showToast('初始化失敗，請確認瀏覽器未停用 IndexedDB', true);
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
