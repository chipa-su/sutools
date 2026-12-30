/**
 * 蘇的工具箱 / 個人日常記帳 (personal-ledger/app.js v1.10.0)
 * -------------------------------------------------------------------------
 * 設計與架構特色（對齊 DESIGN.md 4.3 手機優先 PWA 清爽儀表板規範）：
 * 1. 清爽單欄儀表板（720px）＋ 全圓角膠囊標籤 ＋ 1個月/2個月/半年/1年多區間檢視 ＋ 底部懸浮「拍發票」FAB。
 * 2. 內帳＝全部真實帳務，符合外帳規定才標記「外帳」膠囊；支援各分類獨立設定預設內／外帳並跨裝置同步。
 * 3. 多張批次拍攝（最多 5 張連拍／相簿複選）→ 本地 jsQR 直讀 ＋ Gemini AI 自動拆卡 → 逐筆核對批次入帳。
 * 4. 財政部統一發票對獎：本地智慧文字解析優先 ＋ AI 補強，完整支援特別獎/特獎/頭獎(末3~8碼)/增開六獎(3碼)。
 * 5. Excel 單檔雙分頁匯出：《帳務明細》縮圖＋超連結一鍵跳轉《憑證原圖》高解析大圖並附返回超連結。
 * 6. 金鑰自動讀取首頁 SuVault（優先 github_ledger_token，未設自動沿用 github_sync_token）。
 */
(function () {
  'use strict';

  /* ==================== 常數與預設資料 ==================== */
  const APP_VERSION = '1.10.0';
  const GEMINI_REG = window.SuGeminiModels;
  const DEFAULT_GEMINI_MODEL = (GEMINI_REG && GEMINI_REG.DEFAULTS && GEMINI_REG.DEFAULTS.standard) || 'gemini-helium';
  const DB_NAME = 'su_personal_ledger_db';
  const DB_VERSION = 1;
  const VAULT_GEMINI_KEY = 'gemini_api_key';
  const VAULT_LEDGER_TOKEN = 'github_ledger_token';
  const VAULT_SYNC_TOKEN = 'github_sync_token';
  const MODEL_STORAGE_KEY = 'su_personal_ledger_gemini_model';
  const EXPORT_PHOTOS_KEY = 'su_personal_ledger_export_photos';
  const RANGE_MODE_KEY = 'su_personal_ledger_range_mode';

  const MAX_BATCH_PHOTOS = 5;
  const RECEIPT_MAX_EDGE = 1280;
  const RECEIPT_QUALITY = 0.8;
  const THUMB_MAX_EDGE = 240;
  const THUMB_QUALITY = 0.72;
  const REPO_WARN_THRESHOLD_KB = 500 * 1024; // 500 MB

  // v1.7 以前之舊版預設分類（若偵測使用者尚未自訂，可自動無縫升級至新版 10 項）
  const LEGACY_DEFAULT_EXPENSE_CATEGORIES = [
    '公-餐飲', '公-禮品', '福-課程', '文具', '印刷',
    '軟硬體', '書籍', '加油', '雜貨', '其他'
  ];
  // v1.8 新版預設 10 項支出分類：餐飲/禮品/雜貨/其他預設內帳，其餘 6 項預設外帳
  const DEFAULT_EXPENSE_CATEGORIES = [
    '餐飲', '禮品', '課程', '文具', '印刷',
    '加油', '書籍', '軟硬體', '雜貨', '其他'
  ];
  const DEFAULT_EXTERNAL_CATEGORIES = [
    '課程', '文具', '印刷', '加油', '書籍', '軟硬體'
  ];
  const DEFAULT_INCOME_CATEGORIES = ['薪資', '請款/撥款', '其他收入'];
  const DEFAULT_ACCOUNTS = ['現金', '信用卡', '行動支付', '銀行轉帳', '零用金'];

  // 全圓角分類膠囊柔和配色表（底色, 深字色；保留舊名前綴確保歷史紀錄配色正常）
  const CAT_COLORS = {
    '餐飲': ['#FFEDD5', '#9A3412'],
    '禮品': ['#F5D0FE', '#86198F'],
    '課程': ['#CCFBF1', '#115E59'],
    '文具': ['#DBEAFE', '#1E40AF'],
    '印刷': ['#EDE9FE', '#5B21B6'],
    '加油': ['#FEF3C7', '#92400E'],
    '書籍': ['#DCFCE7', '#166534'],
    '軟硬體': ['#E0F2FE', '#075985'],
    '雜貨': ['#FECDD3', '#9F1239'],
    '其他': ['#E5E7EB', '#374151'],
    '公-餐飲': ['#FFEDD5', '#9A3412'],
    '公-禮品': ['#F5D0FE', '#86198F'],
    '福-課程': ['#CCFBF1', '#115E59'],
    '薪資': ['#DCFCE7', '#166534'],
    '請款/撥款': ['#D1FAE5', '#065F46'],
    '其他收入': ['#E0E7FF', '#3730A3']
  };
  const EXTRA_COLORS = [
    ['#E0E7FF', '#3730A3'],
    ['#FAE8FF', '#86198F'],
    ['#ECFCCB', '#3F6212'],
    ['#CFFAFE', '#155E75'],
    ['#FEF3C7', '#92400E'],
    ['#FFE4E6', '#9F1239']
  ];

  const DEFAULT_SYNC_SETTINGS = {
    owner: 'chipa-su',
    repo: 'su-private-data',
    branch: 'main',
    defaultBook: 'internal'
  };

  /* ==================== 資安消毒與通用工具 ==================== */
  const $ = sel => document.querySelector(sel);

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

  function toSafeTimestamp(val, fallback = 0) {
    if (val == null || val === '') return fallback;
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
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
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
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

  function normalizeRangeMode(mode) {
    return (mode === '2m' || mode === '6m' || mode === '1y') ? mode : '1m';
  }

  // 依據錨點月份與區間模式（1個月 / 2個月發票雙月期 / 半年 / 1年）計算所涵蓋月份與顯示標題
  function getRangeInfo(anchorMonth, rawMode) {
    const mode = normalizeRangeMode(rawMode);
    const safeAnchor = /^\d{4}-\d{2}$/.test(anchorMonth || '') ? anchorMonth : todayIso().slice(0, 7);
    const [y, m] = safeAnchor.split('-').map(Number);
    const pad2 = n => String(n).padStart(2, '0');

    if (mode === '2m') {
      const odd = m % 2 === 0 ? m - 1 : m;
      const even = odd + 1;
      return {
        mode,
        months: [`${y}-${pad2(odd)}`, `${y}-${pad2(even)}`],
        label: `${y}年 ${pad2(odd)}–${pad2(even)}月`,
        fileTag: `${y}-${pad2(odd)}_${pad2(even)}`,
        periodWord: '雙月',
        stepMonths: 2
      };
    }
    if (mode === '6m') {
      const startM = m <= 6 ? 1 : 7;
      const months = [];
      for (let i = 0; i < 6; i++) months.push(`${y}-${pad2(startM + i)}`);
      return {
        mode,
        months,
        label: `${y} ${startM === 1 ? '上半年 (01–06)' : '下半年 (07–12)'}`,
        fileTag: `${y}_${startM === 1 ? 'H1' : 'H2'}`,
        periodWord: '半年',
        stepMonths: 6
      };
    }
    if (mode === '1y') {
      const months = [];
      for (let i = 1; i <= 12; i++) months.push(`${y}-${pad2(i)}`);
      return {
        mode,
        months,
        label: `${y} 全年 (01–12月)`,
        fileTag: `${y}全年`,
        periodWord: '全年',
        stepMonths: 12
      };
    }
    return {
      mode: '1m',
      months: [`${y}-${pad2(m)}`],
      label: `${y}-${pad2(m)}`,
      fileTag: `${y}-${pad2(m)}`,
      periodWord: '本月',
      stepMonths: 1
    };
  }

  function isCategoryDefaultExternal(cat) {
    const list = (state && state.config && Array.isArray(state.config.externalCategories))
      ? state.config.externalCategories
      : DEFAULT_EXTERNAL_CATEGORIES;
    return list.includes(cat);
  }

  function parseAddSixInput(str) {
    const raw = String(str || '').replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
    const matches = raw.match(/\d{3}/g) || [];
    const seen = new Set();
    const out = [];
    matches.forEach(d => {
      if (!seen.has(d)) {
        seen.add(d);
        out.push(d);
      }
    });
    return out.slice(0, 6);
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

  function catColor(cat) {
    if (Object.prototype.hasOwnProperty.call(CAT_COLORS, cat)) return CAT_COLORS[cat];
    const all = [...state.config.expenseCategories, ...state.config.incomeCategories];
    const idx = Math.max(0, all.indexOf(cat));
    return EXTRA_COLORS[idx % EXTRA_COLORS.length];
  }

  function catPillHtml(cat) {
    const [bg, fg] = catColor(cat || '其他');
    return `<span class="pill" style="background:${bg};color:${fg}">${esc(cat || '其他')}</span>`;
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
      updatedAt: toSafeTimestamp(raw.updatedAt, Date.now())
    };
  }

  function sanitizeMonthDoc(month, raw) {
    const out = {
      schemaVer: 1,
      month,
      updated: toSafeTimestamp(raw && raw.updated, 0),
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
    let expenseCategories = cleanList(raw && raw.expenseCategories, DEFAULT_EXPENSE_CATEGORIES);
    const incomeCategories = cleanList(raw && raw.incomeCategories, DEFAULT_INCOME_CATEGORIES);
    const accounts = cleanList(raw && raw.accounts, DEFAULT_ACCOUNTS);

    // 若偵測為 v1.7 以前尚未自訂過的舊版預設 10 項且無 externalCategories，自動無縫升級至新版 10 項
    const hasExplicitExt = Boolean(raw && Array.isArray(raw.externalCategories));
    const isExactLegacyDefault = Array.isArray(raw && raw.expenseCategories)
      && raw.expenseCategories.length === LEGACY_DEFAULT_EXPENSE_CATEGORIES.length
      && raw.expenseCategories.every((v, i) => v === LEGACY_DEFAULT_EXPENSE_CATEGORIES[i]);

    let externalCategories;
    if (hasExplicitExt) {
      const set = new Set();
      raw.externalCategories.forEach(s => {
        const t = String(s || '').trim().slice(0, 30);
        if (t) set.add(t);
      });
      externalCategories = Array.from(set);
    } else if (!raw || isExactLegacyDefault) {
      expenseCategories = DEFAULT_EXPENSE_CATEGORIES.slice();
      externalCategories = DEFAULT_EXTERNAL_CATEGORIES.slice();
    } else {
      // 保留使用者已自訂之分類，自動推導外帳預設集合
      externalCategories = expenseCategories.filter(c =>
        DEFAULT_EXTERNAL_CATEGORIES.includes(c) || c.startsWith('公-')
      );
    }

    return {
      schemaVer: 2,
      updated: toSafeTimestamp(raw && raw.updated, 0),
      expenseCategories,
      incomeCategories,
      externalCategories,
      accounts,
      remoteSha: typeof (raw && raw.remoteSha) === 'string' ? raw.remoteSha : ''
    };
  }

  function sanitizeLotteryPeriod(key, raw) {
    if (!raw || typeof raw !== 'object') return null;
    const clean8 = v => {
      const d = String(v || '').replace(/\D/g, '');
      return d.length === 8 ? d : '';
    };
    const clean3 = v => {
      const d = String(v || '').replace(/\D/g, '');
      return d.length === 3 ? d : '';
    };
    const first = Array.isArray(raw.first)
      ? raw.first.map(clean8).filter(Boolean).slice(0, 3)
      : [];
    const addSix = Array.isArray(raw.addSix)
      ? Array.from(new Set(raw.addSix.map(clean3).filter(Boolean))).slice(0, 6)
      : [];
    return {
      period: key,
      rocPeriod: periodToRoc5(key),
      special: clean8(raw.special),
      grand: clean8(raw.grand),
      first,
      addSix,
      updatedAt: toSafeTimestamp(raw.updatedAt, Date.now())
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
      updated: toSafeTimestamp(raw && raw.updated, 0),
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

  /* ==================== 安全 Storage 存取 ==================== */
  function safeLocalGet(key, fallback = null) {
    try {
      const v = localStorage.getItem(key);
      return v == null ? fallback : v;
    } catch (_) {
      return fallback;
    }
  }

  function safeLocalSet(key, val) {
    try {
      localStorage.setItem(key, val);
    } catch (_) {}
  }

  /* ==================== 應用程式狀態 ==================== */
  const state = {
    currentMonth: todayIso().slice(0, 7),
    rangeMode: normalizeRangeMode(safeLocalGet(RANGE_MODE_KEY, '1m')), // '1m' | '2m' | '6m' | '1y'
    bookFilter: 'all', // 'all'（內帳全部） | 'external'（外帳）
    categoryFilter: '',
    searchQuery: '',
    exportIncludePhotos: safeLocalGet(EXPORT_PHOTOS_KEY, '1') !== '0',
    syncState: 'idle', // 'idle' | 'syncing' | 'synced' | 'warn' | 'error'
    syncMessage: '尚未同步',
    repoSizeKb: null,
    syncSettings: { ...DEFAULT_SYNC_SETTINGS },
    config: sanitizeConfig(null),
    lottery: sanitizeLotteryStore(null),
    monthCache: Object.create(null),
    syncedMonths: new Set(),
    rangeSyncSeq: 0,
    thumbMap: Object.create(null), // rowId -> 240px thumb dataUrl（僅本機顯示，不上傳月帳 JSON）
    selectedLotteryPeriod: periodFromDate(todayIso()),
    manageCatType: 'expense',
    newCatIsExternal: false,
    // 批次拍照與拆卡核對狀態
    tray: [], // [{ fullDataUrl, thumbDataUrl, width, height, approxKb, qrResult }]
    reviewCards: [], // [{ id, photoIdx, subIdx, fullDataUrl, thumbDataUrl, approxKb, qrResult, status, err, data }]
    // 手動新增 / 單筆編輯暫存狀態
    manualEdit: null,
    manualSessionSeq: 0,
    categoryReturnTo: '',
    isSubmitting: false,
    // 目前開啟的抽屜類型（方便即時重刷）
    activeSheetName: '',
    activeSheetActions: [],
    activeSheetOpts: {},
    lightboxReqSeq: 0
  };

  /* ==================== Toast 提示 ==================== */
  let toastTimer = null;
  function showToast(msg, isErr = false) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle('is-err', Boolean(isErr));
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  /* ==================== 金鑰保險箱連動（SuVault） ==================== */
  function getGeminiKey() {
    return (window.SuVault && typeof window.SuVault.getKey === 'function')
      ? window.SuVault.getKey(VAULT_GEMINI_KEY)
      : null;
  }

  function getLedgerTokenSource() {
    if (!window.SuVault || typeof window.SuVault.getKey !== 'function') return '';
    if (window.SuVault.getKey(VAULT_LEDGER_TOKEN)) return VAULT_LEDGER_TOKEN;
    if (window.SuVault.getKey(VAULT_SYNC_TOKEN)) return VAULT_SYNC_TOKEN;
    return '';
  }

  function getLedgerToken() {
    if (!window.SuVault || typeof window.SuVault.getKey !== 'function') return null;
    // 優先讀取獨立的 github_ledger_token；若未設定則自動沿用既有的 github_sync_token
    return window.SuVault.getKey(VAULT_LEDGER_TOKEN) || window.SuVault.getKey(VAULT_SYNC_TOKEN) || null;
  }

  function hasValidRepoConfig() {
    return isValidGithubSegment(state.syncSettings.owner)
      && isValidGithubSegment(state.syncSettings.repo)
      && isValidBranch(state.syncSettings.branch);
  }

  function refreshVaultBadge() {
    const badge = $('#vault-status-badge');
    const icon = $('#vault-status-icon');
    const text = $('#vault-status-text');
    if (!badge || !icon || !text) return;

    const hasGemini = Boolean(getGeminiKey());
    const hasGitHub = Boolean(getLedgerToken());
    if (hasGemini && hasGitHub) {
      badge.style.background = 'rgba(47, 158, 68, 0.25)';
      badge.style.borderColor = 'rgba(130, 232, 152, 0.58)';
      icon.textContent = 'verified_user';
      icon.style.color = '#8CE99A';
      text.textContent = 'AI + 雲端已連動';
    } else if (hasGemini) {
      badge.style.background = 'rgba(11, 114, 133, 0.34)';
      badge.style.borderColor = 'rgba(102, 217, 232, 0.55)';
      icon.textContent = 'verified_user';
      icon.style.color = '#66D9E8';
      text.textContent = 'Gemini 已連動';
    } else if (hasGitHub) {
      badge.style.background = 'rgba(11, 114, 133, 0.34)';
      badge.style.borderColor = 'rgba(102, 217, 232, 0.55)';
      icon.textContent = 'cloud_done';
      icon.style.color = '#66D9E8';
      text.textContent = '雲端已連動（未設 AI）';
    } else {
      badge.style.background = 'rgba(232, 137, 12, 0.26)';
      badge.style.borderColor = 'rgba(255, 212, 59, 0.6)';
      icon.textContent = 'warning';
      icon.style.color = '#FFD43B';
      text.textContent = '未設定金鑰（點此前往）';
    }
  }

  function setSyncStatus(syncState, syncMessage) {
    state.syncState = syncState;
    state.syncMessage = syncMessage;
    const bar = $('#cloud-bar');
    if (bar) {
      bar.outerHTML = renderCloudBarHtml();
    }
  }

  /* ==================== GitHub Private Repo 同步引擎 ==================== */
  const syncLocks = new Map();

  // 真正的 Promise Mutex 排隊鎖：同路徑操作嚴格序列化，每個呼叫端皆等待自身任務完成
  function withSyncLock(lockKey, taskFn) {
    const prev = syncLocks.get(lockKey) || Promise.resolve();
    const next = prev.catch(() => {}).then(() => taskFn());
    const tracked = next.finally(() => {
      if (syncLocks.get(lockKey) === tracked) {
        syncLocks.delete(lockKey);
      }
    });
    // 防止無後續排隊者時 tracked 分支觸發 UnhandledPromiseRejection
    tracked.catch(() => {});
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
      try { data = await res.json(); } catch (_) { data = null; }
    }
    return { ok: res.ok, status: res.status, data };
  }

  async function ghGetFile(repoPath) {
    const { owner, repo, branch } = state.syncSettings;
    const encodedPath = repoPath.split('/').map(encodeURIComponent).join('/');
    const res = await ghRequest(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`);
    if (res.status === 404) return { exists: false, sha: '', contentBase64: '', rawData: null };
    if (!res.ok) throw new Error(`GitHub 讀取失敗 (${res.status}): ${(res.data && res.data.message) || ''}`);
    let contentBase64 = res.data && res.data.content ? String(res.data.content).replace(/\s/g, '') : '';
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
    const body = { message, content: base64Content, branch };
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
      return null;
    }
    const { owner, repo } = state.syncSettings;
    try {
      const res = await ghRequest(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`);
      if (!res.ok || !res.data || typeof res.data.size !== 'number') {
        state.repoSizeKb = null;
        return null;
      }
      state.repoSizeKb = res.data.size;
      return state.repoSizeKb;
    } catch (_) {
      state.repoSizeKb = null;
      return null;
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
    const mergedRows = Array.from(map.values()).sort((a, b) =>
      `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`)
    );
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

  // 雲端月帳只序列化白名單帳務欄位，確保不把任何圖片或 remoteSha 寫進 JSON
  function stripShaForCloud(doc) {
    return {
      schemaVer: 1,
      month: doc.month,
      updated: doc.updated,
      deletedIds: doc.deletedIds,
      rows: (doc.rows || []).map(r => sanitizeRow(r)).filter(Boolean)
    };
  }

  async function loadMonthLocal(month) {
    if (state.monthCache[month]) return state.monthCache[month];
    try {
      const stored = await idbGet('months', month);
      const doc = sanitizeMonthDoc(month, stored);
      state.monthCache[month] = doc;
      return doc;
    } catch (_) {
      const fallback = sanitizeMonthDoc(month, null);
      state.monthCache[month] = fallback;
      return fallback;
    }
  }

  // 載入區間內所有月份並合併排序（回傳淺拷貝附帶 _month，絕不污染快取內原始 doc.rows）
  async function loadMonthsRange(months) {
    const out = [];
    for (const m of (months || [])) {
      const doc = await loadMonthLocal(m);
      (doc.rows || []).forEach(r => {
        out.push({ ...r, _month: m });
      });
    }
    out.sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
    return out;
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
        try { remoteParsed = JSON.parse(base64ToUtf8(remoteFile.contentBase64)); } catch (_) {}
        const remoteDoc = sanitizeMonthDoc(month, { ...(remoteParsed || {}), remoteSha: remoteFile.sha });
        const merged = mergeMonthDocs(month, afterGetLocal, remoteDoc);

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
          const reMerged = mergeMonthDocs(month, latestAfterPut, { ...merged, remoteSha: newSha });
          await saveMonthLocal(reMerged);
          continue;
        }
        merged.remoteSha = newSha;
        await saveMonthLocal(merged);
        return;
      }
      throw new Error(`同步月帳 (${month}) 發生多次版本衝突，請稍後重試`);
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
            schemaVer: 2,
            updated: localCfg.updated || Date.now(),
            expenseCategories: localCfg.expenseCategories,
            incomeCategories: localCfg.incomeCategories,
            externalCategories: localCfg.externalCategories,
            accounts: localCfg.accounts
          }, null, 2) + '\n';
          const putRes = await ghPutFile(repoPath, utf8ToBase64(payload), 'ledger: init config.json', '');
          if (putRes.status === 409) continue;
          if (!putRes.ok) throw new Error(`初始化設定檔失敗 (${putRes.status})`);
          if (putRes.data && putRes.data.content) {
            state.config.remoteSha = putRes.data.content.sha;
            await idbPut('meta', { key: 'config', value: state.config });
          }
          return;
        }

        let remoteParsed = null;
        try { remoteParsed = JSON.parse(base64ToUtf8(remoteFile.contentBase64)); } catch (_) {}
        const remoteNeedsUpgrade = !remoteParsed || !Array.isArray(remoteParsed.externalCategories);
        const remoteCfg = sanitizeConfig({ ...(remoteParsed || {}), remoteSha: remoteFile.sha });

        if (!remoteNeedsUpgrade && (remoteCfg.updated || 0) >= (localCfg.updated || 0)) {
          state.config = remoteCfg;
          await idbPut('meta', { key: 'config', value: state.config });
          return;
        }

        const useRemote = Boolean(remoteParsed)
          && ((localCfg.updated || 0) === 0 || (remoteCfg.updated || 0) > (localCfg.updated || 0));
        const baseCfg = useRemote ? remoteCfg : localCfg;
        const nextCfg = {
          ...baseCfg,
          schemaVer: 2,
          updated: Math.max(baseCfg.updated || 0, Date.now())
        };
        const payload = JSON.stringify({
          schemaVer: 2,
          updated: nextCfg.updated,
          expenseCategories: nextCfg.expenseCategories,
          incomeCategories: nextCfg.incomeCategories,
          externalCategories: nextCfg.externalCategories,
          accounts: nextCfg.accounts
        }, null, 2) + '\n';
        const putRes = await ghPutFile(repoPath, utf8ToBase64(payload), 'ledger: update categories & accounts', remoteFile.sha);
        if (putRes.status === 409) continue;
        if (!putRes.ok) throw new Error(`同步分類設定失敗 (${putRes.status})`);
        state.config = nextCfg;
        if (putRes.data && putRes.data.content) {
          state.config.remoteSha = putRes.data.content.sha;
        }
        await idbPut('meta', { key: 'config', value: state.config });
        return;
      }
      throw new Error('同步分類設定發生多次版本衝突，請稍後重試');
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
          if (!putRes.ok) throw new Error(`初始化對獎檔失敗 (${putRes.status})`);
          if (putRes.data && putRes.data.content) {
            state.lottery.remoteSha = putRes.data.content.sha;
            await idbPut('meta', { key: 'lottery', value: state.lottery });
          }
          return;
        }

        let remoteParsed = null;
        try { remoteParsed = JSON.parse(base64ToUtf8(remoteFile.contentBase64)); } catch (_) {}
        const remoteStore = sanitizeLotteryStore({ ...(remoteParsed || {}), remoteSha: remoteFile.sha });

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
        if (!putRes.ok) throw new Error(`同步對獎號碼失敗 (${putRes.status})`);
        if (putRes.data && putRes.data.content) {
          state.lottery.remoteSha = putRes.data.content.sha;
          await idbPut('meta', { key: 'lottery', value: state.lottery });
        }
        return;
      }
      throw new Error('同步對獎號碼發生多次版本衝突，請稍後重試');
    });
  }

  /* ---- 憑證原圖上傳、縮圖快取與跨裝置下載 ---- */
  function createThumbFromDataUrl(dataUrl) {
    return new Promise(resolve => {
      if (!safeDataUrl(dataUrl)) { resolve(''); return; }
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, THUMB_MAX_EDGE / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * s));
        c.height = Math.max(1, Math.round(img.height * s));
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', THUMB_QUALITY));
      };
      img.onerror = () => resolve('');
      img.src = dataUrl;
    });
  }

  async function uploadReceiptToRepo(id, receiptPath, dataUrl, thumbDataUrl) {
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
            thumb: safeDataUrl(thumbDataUrl) || state.thumbMap[id] || '',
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
          await uploadReceiptToRepo(rec.id, rec.receiptPath, rec.dataUrl, rec.thumb || '');
        } catch (_) {}
      }
    }
  }

  async function fetchReceiptImage(row) {
    if (!row || !row.id) return '';
    const localRec = await idbGet('receipts', row.id);
    if (localRec && safeDataUrl(localRec.dataUrl)) {
      if (!state.thumbMap[row.id]) {
        const thumb = safeDataUrl(localRec.thumb) || await createThumbFromDataUrl(localRec.dataUrl);
        if (thumb) state.thumbMap[row.id] = thumb;
      }
      return localRec.dataUrl;
    }
    if (isValidReceiptPath(row.receiptPath) && getLedgerToken() && hasValidRepoConfig()) {
      try {
        const remote = await ghGetFile(row.receiptPath);
        if (remote.exists && remote.contentBase64) {
          const dataUrl = 'data:image/jpeg;base64,' + remote.contentBase64;
          if (safeDataUrl(dataUrl)) {
            const thumb = await createThumbFromDataUrl(dataUrl);
            if (thumb) state.thumbMap[row.id] = thumb;
            await idbPut('receipts', {
              id: row.id,
              receiptPath: row.receiptPath,
              dataUrl,
              thumb,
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

  async function syncMonthsInBackground(months, { force = false } = {}) {
    if (!getLedgerToken() || !hasValidRepoConfig()) return;
    const pending = (months || []).filter(m => force || !state.syncedMonths.has(m));
    if (!pending.length) return;
    const seq = ++state.rangeSyncSeq;
    setSyncStatus('syncing', `同步 ${pending.length} 個月帳目...`);
    try {
      for (const m of pending) {
        if (seq !== state.rangeSyncSeq) return;
        await syncMonth(m);
        state.syncedMonths.add(m);
        if (seq !== state.rangeSyncSeq) return;
      }
      if (seq !== state.rangeSyncSeq) return;
      const overLimit = state.repoSizeKb != null && state.repoSizeKb >= REPO_WARN_THRESHOLD_KB;
      setSyncStatus(overLimit ? 'warn' : 'synced', `已同步 ${nowTimeHm()}`);
      await safeRenderMain();
    } catch (_) {
      if (seq === state.rangeSyncSeq) {
        setSyncStatus('error', '部分月份同步失敗');
      }
    }
  }

  async function syncAllNow({ quiet = false } = {}) {
    if (!getLedgerToken()) {
      setSyncStatus('idle', '本機模式（尚未設定 Token）');
      if (!quiet) showToast('請先點頂部金鑰膠囊回首頁設定 github_sync_token（或 github_ledger_token）', true);
      return;
    }
    if (!hasValidRepoConfig()) {
      setSyncStatus('error', 'Repo 設定格式有誤');
      if (!quiet) showToast('請至同步設定確認 GitHub Owner / Repo / Branch 格式正確', true);
      return;
    }

    const seq = ++state.rangeSyncSeq;
    setSyncStatus('syncing', '正在同步私有 Repo...');
    try {
      await syncConfig();
      await syncLotteryStore();
      const rangeInfo = getRangeInfo(state.currentMonth, state.rangeMode);
      const monthsToSync = new Set([...rangeInfo.months, ...periodToMonths(state.selectedLotteryPeriod)]);
      for (const m of monthsToSync) {
        await syncMonth(m);
        state.syncedMonths.add(m);
      }
      await syncPendingReceipts();
      await checkRepoQuota();

      const overLimit = state.repoSizeKb != null && state.repoSizeKb >= REPO_WARN_THRESHOLD_KB;
      if (seq === state.rangeSyncSeq) {
        setSyncStatus(overLimit ? 'warn' : 'synced', `已同步 ${nowTimeHm()}`);
      }
      await safeRenderMain();
      if (state.activeSheetName === 'lottery' && !isEditingLotteryInputs()) await openLotterySheet();
      if (state.activeSheetName === 'settings') refreshSettingsSheetDynamicParts();
      if (!quiet) showToast('雲端帳目、分類與開獎號碼已同步完成！');
    } catch (err) {
      console.error('Sync failed:', err);
      setSyncStatus('error', '同步失敗');
      if (!quiet) showToast(`同步失敗：${err.message || '請檢查 Token 權限與 Repo 名稱'}`, true);
    }
  }

  /* ==================== 圖片壓縮 (1280px/Q0.8 + 240px 縮圖) ＋ 台灣發票 QR 直讀 ==================== */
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

  function prepReceiptImage(file, { maxEdge = RECEIPT_MAX_EDGE, quality = RECEIPT_QUALITY, scanQr = true } = {}) {
    return new Promise((resolve, reject) => {
      const objUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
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

          const fullDataUrl = canvas.toDataURL('image/jpeg', quality);
          const approxKb = Math.round((fullDataUrl.length * 3) / 4 / 1024);

          // 產出 240px 列表縮圖
          const ts = Math.min(1, THUMB_MAX_EDGE / Math.max(w, h));
          const tc = document.createElement('canvas');
          tc.width = Math.max(1, Math.round(w * ts));
          tc.height = Math.max(1, Math.round(h * ts));
          const tctx = tc.getContext('2d');
          tctx.fillStyle = '#FFFFFF';
          tctx.fillRect(0, 0, tc.width, tc.height);
          tctx.drawImage(canvas, 0, 0, tc.width, tc.height);
          const thumbDataUrl = tc.toDataURL('image/jpeg', THUMB_QUALITY);

          URL.revokeObjectURL(objUrl);
          resolve({ fullDataUrl, thumbDataUrl, width: w, height: h, approxKb, qrResult });
        } catch (err) {
          URL.revokeObjectURL(objUrl);
          reject(err);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        reject(new Error('圖片讀取失敗'));
      };
      img.src = objUrl;
    });
  }

  /* ==================== Gemini AI 呼叫（x-goog-api-key Header） ==================== */
  async function callGeminiJson(parts) {
    const apiKey = getGeminiKey();
    if (!apiKey) {
      throw new Error('請先至首頁右上角【金鑰保險箱 (BYOK)】設定 gemini_api_key！');
    }
    const modelSel = $('#model-select');
    const rawModel = modelSel ? modelSel.value : DEFAULT_GEMINI_MODEL;
    const model = (GEMINI_REG && GEMINI_REG.resolve)
      ? GEMINI_REG.resolve(rawModel, DEFAULT_GEMINI_MODEL)
      : (rawModel === DEFAULT_GEMINI_MODEL ? rawModel : DEFAULT_GEMINI_MODEL);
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
          maxOutputTokens: 4096,
          responseMimeType: 'application/json'
        }
      })
    });

    const rawText = await res.text();
    let data = null;
    try { data = JSON.parse(rawText); } catch (_) {}
    if (!res.ok) {
      const msg = (data && data.error && data.error.message) ? data.error.message : (rawText.slice(0, 140) || `HTTP ${res.status}`);
      throw new Error(`Gemini API 錯誤：${msg}`);
    }
    const text = (GEMINI_REG && GEMINI_REG.extractResponseText)
      ? GEMINI_REG.extractResponseText(data)
      : ((data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts)
          ? data.candidates[0].content.parts.filter(p => !p.thought).map(p => p.text || '').join('')
          : '');
    if (!text) throw new Error('Gemini 未回傳有效內容');

    const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    const a = cleaned.indexOf('{');
    const b = cleaned.lastIndexOf('}');
    if (a < 0 || b < a) throw new Error('Gemini 回傳內容不是有效 JSON');
    return JSON.parse(cleaned.slice(a, b + 1));
  }

  function buildReceiptBatchPrompt(qrResult) {
    const expCats = state.config.expenseCategories.join('、');
    const extCats = (state.config.externalCategories || []).join('、') || '無';
    const accounts = state.config.accounts.join('、');
    const defaultAcc = state.config.accounts[0] || '現金';
    const giftRule = state.config.expenseCategories.includes('禮品')
      ? '\n3. 【生活用品歸類規則】若品項屬於生活用品、日用品、家用消耗品、個人日常採買或其他可能不屬於外帳報帳範圍的物品，請優先將 category 設為「禮品」（除非品項明確屬於餐飲、課程、文具、印刷、加油、書籍或軟硬體）。'
      : '';
    const qrHint = qrResult
      ? `\n本地台灣電子發票 QR Code 已精準讀出其中一張發票：發票號碼=${qrResult.invoiceNo}、日期=${qrResult.date}、金額=${qrResult.amount}、買方統編=${qrResult.buyerId || '無'}、賣方統編=${qrResult.sellerId || '無'}。請優先沿用此精準數值。`
      : '';
    return `你是一位台灣個人與執行業務帳務助理。請辨識照片中的收據或台灣電子發票（若單張照片中同時拍到多張獨立收據／發票，請全部拆成多筆放進 receipts 陣列），並嚴格只輸出單一 JSON 物件：
{
  "receipts": [
    {
      "date": "YYYY-MM-DD",
      "time": "HH:MM",
      "vendor": "店家名稱（繁體中文）",
      "item": "簡短品項摘要（25字內，繁體中文）",
      "amount": 總金額整數,
      "category": "必須嚴格從以下分類擇一：${expCats}",
      "bookType": "external 或 internal（屬於以下預設外帳分類【${extCats}】或發票含買方統編時填 external，其餘填 internal）",
      "account": "必須嚴格從以下帳戶擇一：${accounts}",
      "invoiceNo": "10碼發票號碼如 AB12345678，無則空字串",
      "buyerId": "8碼買方統編，無則空字串",
      "sellerId": "8碼賣方統編，無則空字串",
      "note": "簡短補充備註（無則空字串）",
      "confidence": 0.9
    }
  ]
}
規則：
1. 若看到民國年（如 115/12/09），請務必轉成西元年（2026-12-09）。
2. category 必須嚴格從提供的分類清單中挑選最相近的一項。${giftRule}
4. 【付款方式 (account) 判斷】請檢視收據／交易明細上的付款字樣：出現信用卡／VISA／Master／JCB／卡號末四碼／授權碼／簽帳單→選「信用卡」；出現 LINE Pay／街口／全支付／Apple Pay／Google Pay／悠遊付／一卡通／行動支付→選「行動支付」；出現現金／收現／找零→選「現金」；出現轉帳／匯款／ATM→選「銀行轉帳」；若照片未印出任何付款方式資訊，則填寫帳戶清單第一項「${defaultAcc}」。
5. 若照片中沒有可辨識的收據，回傳 {"error": "照片中找不到收據或發票"}。${qrHint}`;
  }

  function normalizeAiReceiptItem(raw, qrResult, isSingleItem) {
    const qr = isSingleItem ? qrResult : null;
    const rawDate = (qr && qr.date) ? qr.date : (raw && raw.date ? String(raw.date).trim() : '');
    const date = isValidCalendarDate(rawDate) ? rawDate : todayIso();
    const time = (raw && typeof raw.time === 'string' && /^\d{1,2}:\d{2}$/.test(raw.time.trim()))
      ? raw.time.trim().padStart(5, '0')
      : nowTimeHm();
    const amountRaw = (qr && qr.amount > 0) ? qr.amount : Number(String((raw && raw.amount) || '').replace(/[^\d.]/g, ''));
    const amount = Number.isFinite(amountRaw) && amountRaw > 0 ? Math.round(amountRaw) : '';
    const rawCat = raw && raw.category ? String(raw.category).trim() : '';
    const category = state.config.expenseCategories.includes(rawCat)
      ? rawCat
      : (state.config.expenseCategories.includes('其他') ? '其他' : (state.config.expenseCategories[0] || '其他'));
    const rawAcc = raw && raw.account ? String(raw.account).trim() : '';
    const account = state.config.accounts.includes(rawAcc) ? rawAcc : (state.config.accounts[0] || '現金');
    const invoiceNo = (qr && qr.invoiceNo) ? qr.invoiceNo : normalizeInvoiceNo((raw && raw.invoiceNo) || '');
    const buyerId = (qr && qr.buyerId) ? qr.buyerId : normalizeUbn((raw && raw.buyerId) || '');
    const sellerId = (qr && qr.sellerId) ? qr.sellerId : normalizeUbn((raw && raw.sellerId) || '');
    // 內帳為全部，依分類預設外帳清單或買方統編自動決定是否計入外帳
    const bookType = (isCategoryDefaultExternal(category) || Boolean(buyerId)) ? 'external' : 'internal';

    return {
      type: 'expense',
      bookType,
      date,
      time,
      category,
      account,
      vendor: String((raw && raw.vendor) || '').trim().slice(0, 80),
      item: String((raw && (raw.item || raw.vendor)) || '').trim().slice(0, 120),
      amount,
      invoiceNo,
      buyerId,
      sellerId,
      note: String((raw && raw.note) || '').trim().slice(0, 200),
      confidence: raw && typeof raw.confidence === 'number' ? raw.confidence : null,
      usedQr: Boolean(qr),
      bookTypeManualOverride: false
    };
  }

  /* ==================== 財政部統一發票對獎引擎（含末3~8碼＋增開六獎＋本地智慧解析） ==================== */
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
      if (odd <= 0) { odd += 12; y -= 1; }
    }
    return list;
  }

  function matchInvoicePrize(invoiceNo, draw) {
    const num8 = extractInvoice8Digits(invoiceNo);
    if (!num8 || !draw) return null;
    if (draw.special && draw.special.length === 8 && num8 === draw.special) {
      return { name: '特別獎', prize: 10000000, matchLen: 8, matchedTail: num8 };
    }
    if (draw.grand && draw.grand.length === 8 && num8 === draw.grand) {
      return { name: '特獎', prize: 2000000, matchLen: 8, matchedTail: num8 };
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
        const tail = num8.slice(-t.len);
        if (tail === f.slice(-t.len)) {
          if (!best || t.prize > best.prize) {
            best = { name: t.name, prize: t.prize, matchLen: t.len, matchedTail: tail };
          }
          break;
        }
      }
    });
    if (!best && Array.isArray(draw.addSix) && draw.addSix.length) {
      const tail3 = num8.slice(-3);
      if (draw.addSix.includes(tail3)) {
        best = { name: '增開六獎', prize: 200, matchLen: 3, matchedTail: tail3 };
      }
    }
    return best;
  }

  // 本地智慧解析財政部官網表格／新聞稿文字（免等待 AI，支援 5碼+3碼 斷開格式、期別偵測與增開六獎 3 碼）
  function parseLotteryTextLocal(rawText) {
    if (typeof rawText !== 'string' || !rawText.trim()) {
      return { period: '', special: '', grand: '', first: [], addSix: [] };
    }
    // 1. 全形數字與符號標準化
    let text = rawText
      .replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
      .replace(/\r\n?/g, '\n');

    // 2. 偵測期別（例：115年09-10月、115年9、10月、2026年09-10月）
    let period = '';
    const periodMatch = text.match(/(?:民國\s*)?(\d{3,4})\s*年\s*0?(\d{1,2})\s*[-–—~～、,與及]\s*0?(\d{1,2})\s*月/);
    if (periodMatch) {
      let y = parseInt(periodMatch[1], 10);
      if (y < 1911) y += 1911;
      const m1 = parseInt(periodMatch[2], 10);
      const m2 = parseInt(periodMatch[3], 10);
      if (y >= 2000 && y <= 2100 && m1 >= 1 && m1 <= 11 && m1 % 2 === 1 && m2 === m1 + 1) {
        period = `${y}-${String(m1).padStart(2, '0')}-${String(m2).padStart(2, '0')}`;
      }
    }

    // 3. 截斷雲端發票專屬獎之後區塊，避免百萬元/2000元/500元雲端號碼干擾
    const mainText = text.split(/雲端發票專屬|專屬獎中獎號碼/)[0] || text;

    // 輔助：從區段內擷取 8 碼獎號（修復官網紅字末3碼斷成 5+3 含全形/不換行空白，排除獎金金額與西元日期）
    const extract8FromSegment = seg => {
      if (!seg) return [];
      const cleaned = seg
        .replace(/10,000,000|2,000,000|200,000|40,000|10,000|4,000|1,000/g, ' ')
        .replace(/(?:1000|200|20|4|1)\s*萬/g, ' ')
        .replace(/(?:19|20)\d{2}[\/.-]\d{1,2}[\/.-]\d{1,2}/g, ' ')
        .replace(/(?:日期|開獎日|領獎期間|兌獎期間)[^\n]{0,20}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])/g, ' ')
        .replace(/(?<!\d)(\d{5})[\s\u00A0\u3000]+(\d{3})(?!\d)/g, '$1$2');
      const nums = cleaned.match(/(?<!\d)\d{8}(?!\d)/g) || [];
      return nums.filter(n => n !== '10000000' && n !== '00000000');
    };

    // 逐一掃描所有關鍵字出現位置，自動跳過僅含文字的頁面標題（例如「特別獎、特獎中獎號碼」）
    const findFirstValidSegment8 = (kwRegex, stopRegex, limit) => {
      for (const m of mainText.matchAll(kwRegex)) {
        const rest = mainText.slice(m.index + m[0].length);
        const stopIdx = stopRegex ? rest.search(stopRegex) : -1;
        const seg = stopIdx >= 0 ? rest.slice(0, stopIdx) : rest;
        const hits = extract8FromSegment(seg);
        if (hits.length > 0) return hits.slice(0, limit);
      }
      return [];
    };

    let special = '';
    let grand = '';
    let first = [];
    let addSix = [];

    const hasKeywords = /特別獎|特獎|頭獎|增開六獎/.test(mainText);
    if (hasKeywords) {
      special = findFirstValidSegment8(/特別獎/g, /特別獎|(?<!特)特獎|頭獎|二獎|增開六獎/, 1)[0] || '';
      grand = findFirstValidSegment8(/(?<!特)特獎/g, /特別獎|(?<!特)特獎|頭獎|二獎|增開六獎/, 1)[0] || '';
      first = findFirstValidSegment8(/頭獎/g, /特別獎|(?<!特)特獎|頭獎|二獎|三獎|四獎|五獎|六獎|增開六獎|領獎期間|注意事項/, 3);

      for (const m of mainText.matchAll(/增開六獎/g)) {
        const rest = mainText.slice(m.index + m[0].length);
        const stopIdx = rest.search(/領獎期間|注意事項|兌獎/);
        const seg = stopIdx >= 0 ? rest.slice(0, stopIdx) : rest;
        if (/^\s*[:：]?\s*無/.test(seg)) {
          addSix = [];
          break;
        }
        const cleanAdd = seg
          .replace(/\b1\d{2}[\/.-]\d{1,2}[\/.-]\d{1,2}\b/g, ' ')
          .replace(/1\d{2}\s*年/g, ' ')
          .replace(/200\s*元/g, ' ')
          .replace(/末\s*3\s*[位碼]/g, ' ');
        const m3 = cleanAdd.match(/(?<!\d)\d{3}(?!\d)/g) || [];
        if (m3.length > 0) {
          addSix = Array.from(new Set(m3)).slice(0, 6);
          break;
        }
      }
    } else {
      // 無任何標題字，純貼 5 組 8 碼數字（例：特別獎、特獎、頭獎1~3）
      const all8 = extract8FromSegment(mainText);
      if (all8.length >= 5) {
        special = all8[0];
        grand = all8[1];
        first = all8.slice(2, 5);
      } else if (all8.length === 3) {
        first = all8.slice(0, 3);
      }
    }

    return { period, special, grand, first, addSix };
  }

  function applyParsedLotteryToInputs(parsed, sourceLabel) {
    const clean8 = v => {
      const d = String(v || '').replace(/\D/g, '');
      return d.length === 8 ? d : '';
    };
    const clean3 = v => {
      const d = String(v || '').replace(/\D/g, '');
      return d.length === 3 ? d : '';
    };

    const sp = clean8(parsed.special);
    const gr = clean8(parsed.grand);
    const firstArr = Array.isArray(parsed.first) ? parsed.first.map(clean8).filter(Boolean).slice(0, 3) : [];
    const addSixArr = Array.isArray(parsed.addSix) ? Array.from(new Set(parsed.addSix.map(clean3).filter(Boolean))).slice(0, 6) : [];

    if ($('#lot-special')) $('#lot-special').value = sp;
    if ($('#lot-grand')) $('#lot-grand').value = gr;
    if ($('#lot-first-1')) $('#lot-first-1').value = firstArr[0] || '';
    if ($('#lot-first-2')) $('#lot-first-2').value = firstArr[1] || '';
    if ($('#lot-first-3')) $('#lot-first-3').value = firstArr[2] || '';
    if ($('#lot-add-six')) $('#lot-add-six').value = addSixArr.join(', ');
    updateLotteryTailHints();

    const tails = [...firstArr.map(n => n.slice(-3)), ...addSixArr];
    const periodNote = (parsed.period && parsed.period !== state.selectedLotteryPeriod)
      ? `（偵測文字為 ${periodDisplayLabel(parsed.period)}，目前上方選單為 ${periodDisplayLabel(state.selectedLotteryPeriod)}，儲存前請確認期別）`
      : '';
    const statusEl = $('#lottery-ai-status');
    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.className = 'notice-box';
      statusEl.textContent = `✅ 已透過${sourceLabel}填入號碼！末 3 碼對獎參考：${tails.length ? tails.join('、') : '無'}（頭獎自動比對末 3～8 碼）${periodNote}。核對無誤後請點「儲存號碼並立即對獎」。`;
    }
    showToast(`已透過${sourceLabel}填入開獎號碼！`);
  }

  function updateLotteryTailHints() {
    [1, 2, 3].forEach(i => {
      const inp = $(`#lot-first-${i}`);
      const hint = $(`#lot-first-${i}-hint`);
      if (!inp || !hint) return;
      const d = inp.value.replace(/\D/g, '');
      if (d.length === 8) {
        hint.innerHTML = `末3碼 <b>${esc(d.slice(-3))}</b> · 自動對二獎(末7碼)～六獎(末3碼)`;
      } else if (d.length > 0) {
        hint.innerHTML = `已輸入 ${d.length}/8 碼（請輸入完整 8 位頭獎號，系統將自動比對末 3～8 碼）`;
      } else {
        hint.innerHTML = '輸入 8 碼頭獎號，系統自動比對末 7～3 碼（二～六獎）';
      }
    });
  }

  async function parseLotteryTextSmart(textInput) {
    const local = parseLotteryTextLocal(textInput);
    const localComplete = Boolean(local.special && local.grand && local.first.length >= 1);
    const localHasAny = Boolean(local.special || local.grand || local.first.length > 0 || local.addSix.length > 0);

    if (localComplete) {
      applyParsedLotteryToInputs(local, '本地精準解析');
      return;
    }
    if (getGeminiKey()) {
      await parseLotteryWithGemini(textInput, '', local);
      return;
    }
    if (localHasAny) {
      applyParsedLotteryToInputs(local, '本地解析（部分欄位請手動補齊）');
      return;
    }
    const statusEl = $('#lottery-ai-status');
    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.className = 'notice-box warn';
      statusEl.textContent = '⚠️ 無法從貼上文字辨識出開獎號碼。請直接複製財政部官網開獎表格，或手動輸入下方 8 碼欄位（設定 Gemini Key 亦可輔助解析非典型文字）。';
    }
    showToast('無法辨識開獎號碼，請確認貼上的開獎文字格式', true);
  }

  async function parseLotteryWithGemini(textInput, imageDataUrl, localFallback = null) {
    const statusEl = $('#lottery-ai-status');
    const prompt = `請從以下台灣財政部統一發票開獎資訊中，精準擷取：
1. 特別獎（1000萬，1組8位數字）
2. 特獎（200萬，1組8位數字）
3. 頭獎（20萬，3組8位數字；二獎至六獎是由頭獎末7~3碼衍生，不須另外填）
4. 增開六獎（若有額外公布3位數增開六獎才填，無則空陣列 []）
5. 期別（西元 YYYY-MM-MM 如 2026-09-10，若無法判斷填空字串）

嚴格注意：
- 不可誤抓「雲端發票專屬獎」號碼、日期或獎金金額（如 10000000、2000000、200000、200）。
- 若官網把頭獎8碼拆成 5碼+空白+3碼（如 12345 678），請合併為完整 8 碼（12345678）。
- 嚴格只回傳單一 JSON：
{
  "period": "YYYY-MM-MM 或空字串",
  "special": "8位數字",
  "grand": "8位數字",
  "first": ["8位數字1", "8位數字2", "8位數字3"],
  "addSix": ["3位數字（無則空陣列）"]
}`;

    const parts = [{ text: prompt + (textInput ? `\n\n開獎文字內容：\n${textInput}` : '') }];
    if (imageDataUrl && safeDataUrl(imageDataUrl)) {
      parts.push({ inline_data: { mime_type: 'image/jpeg', data: imageDataUrl.split(',')[1] } });
    }

    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.className = 'notice-box';
      statusEl.textContent = '✨ 正在透過 Gemini AI 解析開獎號碼...';
    }

    try {
      const parsed = await callGeminiJson(parts);
      const merged = {
        period: (parsed && parsed.period) || (localFallback && localFallback.period) || '',
        special: (parsed && parsed.special) || (localFallback && localFallback.special) || '',
        grand: (parsed && parsed.grand) || (localFallback && localFallback.grand) || '',
        first: (Array.isArray(parsed && parsed.first) && parsed.first.length)
          ? parsed.first
          : ((localFallback && localFallback.first) || []),
        addSix: (Array.isArray(parsed && parsed.addSix) && parsed.addSix.length)
          ? parsed.addSix
          : ((localFallback && localFallback.addSix) || [])
      };
      applyParsedLotteryToInputs(merged, 'Gemini AI 解析');
    } catch (err) {
      if (localFallback && (localFallback.special || localFallback.grand || (localFallback.first && localFallback.first.length))) {
        applyParsedLotteryToInputs(localFallback, '本地解析（AI 連線失敗）');
        return;
      }
      if (statusEl) {
        statusEl.style.display = 'block';
        statusEl.className = 'notice-box warn';
        statusEl.textContent = `⚠️ ${err.message}`;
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

  function getImageDimensions(dataUrl) {
    return new Promise(resolve => {
      if (!safeDataUrl(dataUrl)) { resolve({ width: 1200, height: 1600 }); return; }
      const img = new Image();
      img.onload = () => resolve({
        width: img.naturalWidth || img.width || 1200,
        height: img.naturalHeight || img.height || 1600
      });
      img.onerror = () => resolve({ width: 1200, height: 1600 });
      img.src = dataUrl;
    });
  }

  function fitImageBox(w, h, maxW, maxH) {
    const safeW = Math.max(1, Number(w) || 1200);
    const safeH = Math.max(1, Number(h) || 1600);
    const scale = Math.min(maxW / safeW, maxH / safeH, 1);
    return {
      width: Math.max(24, Math.round(safeW * scale)),
      height: Math.max(24, Math.round(safeH * scale))
    };
  }

  async function exportCurrentRangeExcel() {
    const includePhotos = state.exportIncludePhotos;
    const rangeInfo = getRangeInfo(state.currentMonth, state.rangeMode);
    const rangeRows = await loadMonthsRange(rangeInfo.months);
    const rows = getFilteredRows(rangeRows);
    if (rows.length === 0) {
      showToast('目前區間與篩選條件下沒有帳目可匯出', true);
      return;
    }

    const receiptCount = includePhotos ? rows.filter(r => r.hasReceipt).length : 0;
    if (receiptCount > 60) {
      const proceed = window.confirm(`目前區間包含 ${receiptCount} 張高解析憑證照片，匯出成單一 Excel 檔案可能較大且在手機上需較久時間（建議可改用「2 個月」或「半年」分批匯出）。是否仍要繼續匯出？`);
      if (!proceed) return;
    }

    showToast(includePhotos ? '正在產生雙分頁 Excel 與載入憑證原圖，請稍候...' : '正在產生 Excel 檔案...');
    try {
      await ensureExcelJS();
      const wb = new window.ExcelJS.Workbook();
      wb.creator = '蘇的工具箱 / 個人日常記帳';
      wb.created = new Date();

      const bookLabel = state.bookFilter === 'external' ? '外帳' : '內帳';
      const detailSheetName = '帳務明細';
      const photoSheetName = '憑證原圖';
      const ws = wb.addWorksheet(detailSheetName);

      const columns = [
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
        { header: '對獎狀態', key: 'lotteryStatus', width: 20 },
        { header: '備註', key: 'note', width: 24 },
        { header: '憑證縮圖', key: 'photo', width: includePhotos ? 20 : 12 }
      ];
      if (includePhotos) {
        columns.push({ header: '放大檢視', key: 'photoLink', width: 17 });
      }
      ws.columns = columns;

      const headerRow = ws.getRow(1);
      headerRow.height = 26;
      headerRow.eachCell(cell => {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, name: 'Microsoft JhengHei', size: 11 };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B2B47' } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      });
      ws.views = [{ state: 'frozen', ySplit: 1 }];

      let totalExpense = 0;
      let totalIncome = 0;
      const photoEntries = [];
      let photoCursorRow = 3; // 第 2 頁 Row 1 為總標題、Row 2 為留白，首張憑證自 Row 3 開始

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        if (r.type === 'income') totalIncome += r.amount;
        else totalExpense += r.amount;

        let lotStatus = '';
        if (r.invoiceNo) {
          const period = r.invoicePeriod || periodFromDate(r.date);
          const draw = state.lottery.periods[period];
          if (!draw) {
            lotStatus = '未設定開獎號';
          } else {
            const win = matchInvoicePrize(r.invoiceNo, draw);
            lotStatus = win
              ? `中獎：${win.name}${win.matchLen < 8 ? `（末${win.matchLen}碼）` : ''} ($${win.prize.toLocaleString()})`
              : '未中獎';
          }
        }

        const rowPayload = {
          date: safeExcelCell(r.date),
          time: safeExcelCell(r.time),
          type: r.type === 'income' ? '收入' : '支出',
          bookType: r.bookType === 'external' ? '外帳' : '內帳',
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
        };
        if (includePhotos) rowPayload.photoLink = '';

        const excelRow = ws.addRow(rowPayload);
        excelRow.alignment = { vertical: 'middle', wrapText: true };
        excelRow.getCell('amount').numFmt = '#,##0';

        if (includePhotos && r.hasReceipt) {
          const dataUrl = await fetchReceiptImage(r);
          if (dataUrl && safeDataUrl(dataUrl)) {
            const dim = await getImageDimensions(dataUrl);
            const thumbSize = fitImageBox(dim.width, dim.height, 128, 128);
            const bigSize = fitImageBox(dim.width, dim.height, 560, 720);
            // 同張 imgId 共用於兩頁，避免檔案體積加倍
            const imgId = wb.addImage({ base64: dataUrl, extension: 'jpeg' });

            excelRow.height = Math.max(46, Math.round(thumbSize.height * 0.78) + 12);
            ws.addImage(imgId, {
              tl: { col: 14.12, row: excelRow.number - 0.92 },
              ext: thumbSize
            });

            const targetPhotoRow = photoCursorRow;
            const imgRows = Math.max(8, Math.ceil((bigSize.height * 0.76 + 16) / 20));
            photoCursorRow = targetPhotoRow + 1 + imgRows + 1;

            photoEntries.push({
              seq: photoEntries.length + 1,
              detailRowNum: excelRow.number,
              targetPhotoRow,
              imgRows,
              imgId,
              bigSize,
              row: r
            });

            const linkCell = excelRow.getCell('photoLink');
            // 使用 Excel 原生 HYPERLINK 公式進行工作表內部跳轉，避免部分 ExcelJS 版本將內部連結寫成外部 TargetMode
            linkCell.value = {
              formula: `HYPERLINK("#'${photoSheetName}'!A${targetPhotoRow}","🔍 點此放大原圖")`
            };
            linkCell.font = { color: { argb: 'FF1D4ED8' }, underline: true, bold: true, name: 'Microsoft JhengHei', size: 10 };
            linkCell.alignment = { vertical: 'middle', horizontal: 'center' };
          } else {
            excelRow.getCell('photo').value = '憑證下載失敗';
          }
        }
      }

      ws.addRow({});
      const sumRow = ws.addRow({
        date: `${rangeInfo.periodWord}合計`,
        vendor: `支出：$${totalExpense.toLocaleString()}`,
        item: `收入：$${totalIncome.toLocaleString()}`,
        amount: totalIncome - totalExpense
      });
      sumRow.font = { bold: true, name: 'Microsoft JhengHei' };
      sumRow.getCell('amount').numFmt = '#,##0';

      // 第 2 頁：《憑證原圖》高解析大圖檢視工作表 ＋ 雙向返回超連結
      if (includePhotos && photoEntries.length > 0) {
        const wsPhotos = wb.addWorksheet(photoSheetName);
        wsPhotos.columns = [
          { width: 16 },
          { width: 16 },
          { width: 24 },
          { width: 16 },
          { width: 18 },
          { width: 18 }
        ];
        wsPhotos.mergeCells('A1:F1');
        const titleCell = wsPhotos.getCell('A1');
        titleCell.value = `憑證原圖放大檢視區（共 ${photoEntries.length} 張 · 點擊各張右側「↩ 返回明細」即可跳回帳務列）`;
        titleCell.font = { bold: true, color: { argb: 'FFFFFFFF' }, name: 'Microsoft JhengHei', size: 12 };
        titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B2B47' } };
        titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
        wsPhotos.getRow(1).height = 28;
        wsPhotos.getRow(2).height = 10;
        wsPhotos.views = [{ state: 'frozen', ySplit: 1 }];

        photoEntries.forEach(entry => {
          const r = entry.row;
          const startR = entry.targetPhotoRow;
          wsPhotos.mergeCells(`A${startR}:E${startR}`);
          const infoCell = wsPhotos.getCell(`A${startR}`);
          const summaryParts = [
            `#${entry.seq}`,
            r.date,
            r.bookType === 'external' ? '[外帳]' : '[內帳]',
            r.category,
            r.vendor || r.item || '(未填品項)',
            `${r.type === 'income' ? '+' : '-'}$${r.amount.toLocaleString()}`
          ];
          if (r.invoiceNo) summaryParts.push(`發票 ${r.invoiceNo}`);
          infoCell.value = safeExcelCell(summaryParts.join(' ｜ '));
          infoCell.font = { bold: true, color: { argb: 'FF17233B' }, name: 'Microsoft JhengHei', size: 10.5 };
          infoCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8F0FE' } };
          infoCell.alignment = { vertical: 'middle', horizontal: 'left' };

          const backCell = wsPhotos.getCell(`F${startR}`);
          backCell.value = {
            formula: `HYPERLINK("#'${detailSheetName}'!A${entry.detailRowNum}","↩ 返回明細")`
          };
          backCell.font = { color: { argb: 'FF1D4ED8' }, underline: true, bold: true, name: 'Microsoft JhengHei', size: 10.5 };
          backCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8F0FE' } };
          backCell.alignment = { vertical: 'middle', horizontal: 'center' };
          wsPhotos.getRow(startR).height = 26;

          for (let k = 1; k <= entry.imgRows; k++) {
            wsPhotos.getRow(startR + k).height = 20;
          }
          // 0-based row = startR，精準對齊第 startR+1 列起點，分散多列避免超過 Excel 單列 409pt 上限
          wsPhotos.addImage(entry.imgId, {
            tl: { col: 0.12, row: startR + 0.1 },
            ext: entry.bigSize
          });
          wsPhotos.getRow(startR + entry.imgRows + 1).height = 14;
        });
      }

      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const a = document.createElement('a');
      const objUrl = URL.createObjectURL(blob);
      const fileName = `個人記帳_${rangeInfo.fileTag}_${bookLabel}.xlsx`;
      a.href = objUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
      showToast(photoEntries.length
        ? `已匯出「${fileName}」（含 ${photoEntries.length} 張可點擊放大原圖）！`
        : `已成功匯出「${fileName}」！`);
    } catch (err) {
      console.error('Excel export failed:', err);
      showToast(`Excel 匯出失敗：${err.message}`, true);
    }
  }

  /* ==================== 主畫面清爽單欄儀表板渲染 ==================== */
  function getFilteredRows(rows) {
    const q = state.searchQuery.trim().toLowerCase();
    return (rows || []).filter(r => {
      if (state.bookFilter === 'external' && r.bookType !== 'external') return false;
      if (state.categoryFilter && r.category !== state.categoryFilter) return false;
      if (q) {
        const hay = `${r.item} ${r.vendor} ${r.category} ${r.account} ${r.invoiceNo} ${r.buyerId} ${r.sellerId} ${r.note}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderCloudBarHtml() {
    const hasToken = Boolean(getLedgerToken());
    const overLimit = state.repoSizeKb != null && state.repoSizeKb >= REPO_WARN_THRESHOLD_KB;
    const sizeText = state.repoSizeKb != null
      ? `${(state.repoSizeKb / 1024).toFixed(1)} / 500 MB`
      : '';

    let cls = 'cloud-bar';
    let icon = 'cloud_off';
    let msg = state.syncMessage || '本機模式';
    if (!hasToken) {
      icon = 'cloud_off';
      msg = '本機模式（尚未設定 GitHub Token）';
    } else if (state.syncState === 'syncing') {
      cls += ' syncing';
      icon = 'sync';
      msg = state.syncMessage || '同步中...';
    } else if (state.syncState === 'error') {
      cls += ' error';
      icon = 'cloud_off';
      msg = state.syncMessage || '同步失敗';
    } else if (overLimit) {
      cls += ' warn';
      icon = 'warning';
      msg = `私有 Repo「${state.syncSettings.repo}」已達 ${(state.repoSizeKb / 1024).toFixed(1)} MB（超過 500 MB，建議開新 Repo）`;
    } else if (state.syncState === 'synced') {
      cls += ' synced';
      icon = 'cloud_done';
      msg = `${state.syncMessage} · ${state.syncSettings.repo}`;
    } else {
      icon = 'cloud_queue';
      msg = `已連結 ${state.syncSettings.repo}`;
    }

    return `
      <div class="${cls}" id="cloud-bar">
        <div class="cloud-status">
          <span class="material-symbols-outlined ${state.syncState === 'syncing' ? 'sync-spin' : ''}">${icon}</span>
          <span>${esc(msg)}</span>
          ${sizeText && !overLimit ? `<span class="pill pill-neutral pill-mono">${esc(sizeText)}</span>` : ''}
        </div>
        <div class="cloud-actions">
          ${overLimit ? `<button type="button" class="btn small pri" data-action="open-sync-settings">切換 Repo</button>` : ''}
          <button type="button" class="btn small" data-action="sync-now">
            <span class="material-symbols-outlined">cloud_sync</span><span>立即同步</span>
          </button>
        </div>
      </div>`;
  }

  function renderLedgerListHtml(rows) {
    if (!rows.length) {
      return '<div class="empty">此區間在目前篩選條件下尚無紀錄，按下方「拍發票」或「手動新增」開始記帳</div>';
    }
    return rows.map(r => {
      const rowMonth = r._month || monthFromDate(r.date);
      const thumb = safeDataUrl(state.thumbMap[r.id]);
      const leftThumb = r.hasReceipt
        ? (thumb
          ? `<div class="thumb-box" data-action="view-row-photo" data-month="${esc(rowMonth)}" data-id="${esc(r.id)}" title="檢視憑證原圖"><img src="${thumb}" alt="憑證縮圖" /></div>`
          : `<div class="thumb-box" data-action="view-row-photo" data-month="${esc(rowMonth)}" data-id="${esc(r.id)}" title="從雲端檢視憑證"><span class="material-symbols-outlined">photo_camera</span></div>`)
        : '';
      // 內帳即為全部帳務，僅符合外帳規定才掛上橘色「外帳」膠囊
      const bookPill = r.bookType === 'external'
        ? '<span class="pill pill-external">外帳</span>'
        : '';
      const invPill = r.invoiceNo ? `<span class="pill pill-inv">${esc(r.invoiceNo)}</span>` : '';
      const ubnPill = r.buyerId ? `<span class="pill pill-ubn">統編 ${esc(r.buyerId)}</span>` : '';
      const amtCls = r.type === 'income' ? 'is-income' : 'is-expense';
      const sign = r.type === 'income' ? '+' : '-';

      return `
        <div class="row" data-action="edit-row" data-month="${esc(rowMonth)}" data-id="${esc(r.id)}">
          ${leftThumb}
          <div class="main">
            <div class="t">${esc(r.item || r.vendor || '(未填品項)')}</div>
            <div class="m">
              <span class="date-txt">${esc((r.date || '').slice(5).replace('-', '/'))}${r.time ? ' ' + esc(r.time) : ''}</span>
              ${bookPill}
              ${catPillHtml(r.category)}
              ${invPill}
              ${ubnPill}
            </div>
            ${(r.vendor || r.note) ? `<div class="m">${[r.vendor, r.note].filter(Boolean).map(esc).join(' · ')}</div>` : ''}
          </div>
          <div class="a">
            <b class="${amtCls}">${sign}${formatMoney(r.amount)}</b>
            <small>${esc(r.account)}</small>
          </div>
        </div>`;
    }).join('');
  }

  async function renderListOnly() {
    const wrap = $('#ledger-list-wrap');
    const cnt = $('#filtered-count-pill');
    if (!wrap) return;
    const rangeInfo = getRangeInfo(state.currentMonth, state.rangeMode);
    const rangeRows = await loadMonthsRange(rangeInfo.months);
    const bookRows = rangeRows.filter(r => state.bookFilter !== 'external' || r.bookType === 'external');
    const filtered = getFilteredRows(rangeRows);
    if (cnt) cnt.textContent = `${filtered.length} / ${bookRows.length} 筆`;
    wrap.innerHTML = renderLedgerListHtml(filtered);
  }

  // 若使用者正在搜尋框輸入文字（特別是中文輸入法組字），只局部刷新清單與同步列避免中斷焦點
  async function safeRenderMain() {
    const searchEl = $('#main-search-input');
    if (searchEl && document.activeElement === searchEl) {
      const bar = $('#cloud-bar');
      if (bar) bar.outerHTML = renderCloudBarHtml();
      await renderListOnly();
      return;
    }
    await render();
  }

  function isEditingLotteryInputs() {
    const active = document.activeElement;
    if (!active || !active.id) return false;
    return active.id === 'lottery-ai-text' || active.id.startsWith('lot-');
  }

  async function render() {
    const appEl = $('#app');
    if (!appEl) return;

    const rangeInfo = getRangeInfo(state.currentMonth, state.rangeMode);
    const rangeRows = await loadMonthsRange(rangeInfo.months);
    const bookRows = rangeRows.filter(r => state.bookFilter !== 'external' || r.bookType === 'external');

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

    const catEntries = Object.entries(catTotals).sort((a, b) => b[1] - a[1]);
    const maxCat = Math.max(1, ...catEntries.map(x => x[1]));

    const usedCats = Array.from(new Set(bookRows.map(r => r.category)));
    const filteredRows = getFilteredRows(rangeRows);
    const pw = rangeInfo.periodWord;

    appEl.innerHTML = `
      <!-- 合併式頂部導覽卡片（月份切換 ＋ 工具鈕 ＋ 週期切換） -->
      <div class="nav-card">
        <div class="month-bar-row">
          <div class="month-switcher">
            <button type="button" class="iconbtn" data-action="prev-range" aria-label="上個區間" title="上個區間">
              <span class="material-symbols-outlined">chevron_left</span>
            </button>
            <span class="month-label">${esc(rangeInfo.label)}</span>
            <button type="button" class="iconbtn" data-action="next-range" aria-label="下個區間" title="下個區間">
              <span class="material-symbols-outlined">chevron_right</span>
            </button>
          </div>
          <button type="button" class="iconbtn accent" data-action="open-lottery" aria-label="財政部對獎" title="財政部統一發票對獎">
            <span class="material-symbols-outlined">confirmation_number</span>
          </button>
          <button type="button" class="iconbtn" data-action="open-categories" aria-label="分類與帳戶編修" title="分類、預設內外帳與帳戶編修">
            <span class="material-symbols-outlined">label</span>
          </button>
          <button type="button" class="iconbtn" data-action="open-sync-settings" aria-label="同步與備份設定" title="私有 Repo 同步、500MB 容量與備份">
            <span class="material-symbols-outlined">tune</span>
          </button>
        </div>

        <div class="range-pills" role="group" aria-label="帳務顯示區間">
          <button type="button" class="${rangeInfo.mode === '1m' ? 'on' : ''}" data-action="set-range-mode" data-mode="1m">1 個月</button>
          <button type="button" class="${rangeInfo.mode === '2m' ? 'on' : ''}" data-action="set-range-mode" data-mode="2m">2 個月</button>
          <button type="button" class="${rangeInfo.mode === '6m' ? 'on' : ''}" data-action="set-range-mode" data-mode="6m">半年</button>
          <button type="button" class="${rangeInfo.mode === '1y' ? 'on' : ''}" data-action="set-range-mode" data-mode="1y">1 年</button>
        </div>
      </div>

      ${renderCloudBarHtml()}

      <!-- 區間總覽卡片（2 顆圓角切換：內帳 / 外帳 + 4 格 KPI） -->
      <section class="card" aria-label="帳務總覽">
        <div class="card-hd">
          <h3><span class="material-symbols-outlined">account_balance</span><span>${esc(pw)}總覽</span></h3>
          <div class="book-pills" role="group" aria-label="內外帳篩選">
            <button type="button" class="${state.bookFilter !== 'external' ? 'on' : ''}" data-action="set-book-filter" data-book="all">內帳</button>
            <button type="button" class="${state.bookFilter === 'external' ? 'on' : ''}" data-action="set-book-filter" data-book="external">外帳</button>
          </div>
        </div>
        <div class="tiles">
          <div class="tile exp"><div class="k">${esc(pw)}支出</div><div class="v">${formatMoney(totalExp)}</div></div>
          <div class="tile inc"><div class="k">${esc(pw)}收入</div><div class="v">${formatMoney(totalInc)}</div></div>
          <div class="tile net"><div class="k">${esc(pw)}淨結餘</div><div class="v">${formatMoney(totalInc - totalExp)}</div></div>
          <div class="tile"><div class="k">明細筆數</div><div class="v">${bookRows.length} 筆</div></div>
        </div>
      </section>

      <!-- 支出分類小計卡片（全圓角彩色 Pill + 進度條） -->
      <section class="card" aria-label="支出分類小計">
        <div class="card-hd">
          <h3><span class="material-symbols-outlined">donut_small</span><span>支出分類小計</span></h3>
          ${state.categoryFilter
            ? `<button type="button" class="btn small" data-action="set-cat-filter" data-cat="">清除篩選：${esc(state.categoryFilter)} ×</button>`
            : '<span class="muted" style="font-size:12px;">點擊分類可篩選明細</span>'}
        </div>
        ${catEntries.length ? `
          <div class="catlist">
            ${catEntries.map(([cat, val]) => {
              const [, fg] = catColor(cat);
              const pct = totalExp > 0 ? ((val / totalExp) * 100).toFixed(1) : '0.0';
              const activeCls = state.categoryFilter === cat ? ' is-active' : '';
              return `
                <div class="cat-row${activeCls}" data-action="toggle-cat-filter" data-cat="${esc(cat)}">
                  ${catPillHtml(cat)}
                  <div class="bar"><i style="width:${(val / maxCat * 100).toFixed(1)}%;background:${fg};opacity:.72"></i></div>
                  <div class="amt">${formatMoney(val)}</div>
                  <div class="pct">${pct}%</div>
                </div>`;
            }).join('')}
          </div>` : `<div class="empty" style="padding:12px 0;">${esc(pw)}尚無支出紀錄</div>`}
      </section>

      <!-- 帳目明細清單（橫向圓角膠囊篩選 + 搜尋 + 點整列編輯） -->
      <section class="card" aria-label="帳目明細">
        <div class="card-hd">
          <h3><span class="material-symbols-outlined">receipt_long</span><span>帳目明細</span></h3>
          <span id="filtered-count-pill" class="pill pill-neutral pill-mono">${filteredRows.length} / ${bookRows.length} 筆</span>
        </div>

        ${usedCats.length ? `
          <div class="filter" role="group" aria-label="分類快速篩選">
            <button type="button" class="${!state.categoryFilter ? 'on' : ''}" data-action="set-cat-filter" data-cat="">全部</button>
            ${usedCats.map(c => `
              <button type="button" class="${state.categoryFilter === c ? 'on' : ''}" data-action="set-cat-filter" data-cat="${esc(c)}">${esc(c)}</button>
            `).join('')}
          </div>` : ''}

        <div class="search-wrap">
          <span class="material-symbols-outlined">search</span>
          <input type="search" id="main-search-input" class="search-input" value="${esc(state.searchQuery)}" placeholder="搜尋品項、店家、發票號、統編或備註..." />
        </div>

        <div id="ledger-list-wrap">
          ${renderLedgerListHtml(filteredRows)}
        </div>
      </section>

      <!-- 明細下方 3 顆等寬等高按鈕列（手動新增 / 匯出 Excel / Excel 嵌圖） -->
      <div class="action-grid">
        <button type="button" class="btn" data-action="open-manual-add">
          <span class="material-symbols-outlined">add</span><span>手動新增</span>
        </button>
        <button type="button" class="btn teal" data-action="export-excel">
          <span class="material-symbols-outlined">download</span><span>匯出 Excel</span>
        </button>
        <button type="button" class="btn ${state.exportIncludePhotos ? 'is-toggle-on' : ''}" data-action="toggle-export-photos" title="切換匯出 Excel 時是否嵌入憑證縮圖與可點擊放大原圖分頁">
          <span class="material-symbols-outlined">${state.exportIncludePhotos ? 'check_circle' : 'radio_button_unchecked'}</span>
          <span>Excel 嵌圖</span>
        </button>
      </div>

      <!-- 底部正中央懸浮圓角拍發票主按鈕 (FAB) -->
      <div class="fab">
        <button type="button" class="btn-fab-pri" data-action="open-capture">
          <span class="material-symbols-outlined">photo_camera</span>
          <span>拍發票</span>
        </button>
      </div>`;
  }

  /* ==================== 共用 Bottom Sheet 與 Lightbox ==================== */
  function openSheet(name, title, bodyHtml, actions = [], opts = {}) {
    closeSheet({ keepManualEdit: Boolean(opts.keepManualEdit) });
    state.activeSheetName = name;
    state.activeSheetActions = actions;
    state.activeSheetOpts = opts;
    const el = document.createElement('div');
    el.className = 'sheet';
    el.id = 'sheet';
    el.innerHTML = `
      <div class="panel">
        <div class="ph">
          <h3 id="sheetTitle">${esc(title)}</h3>
          <button type="button" class="iconbtn" data-action="close-sheet" aria-label="關閉">
            <span class="material-symbols-outlined">close</span>
          </button>
        </div>
        <div class="pb" id="sheetBody">${bodyHtml}</div>
        ${actions.length ? `
          <div class="pf" id="sheetFooter">
            ${actions.map((a, i) => `
              <button type="button" class="btn ${esc(a.cls || '')}" data-action="sheet-action" data-idx="${i}">
                ${a.icon ? `<span class="material-symbols-outlined">${esc(a.icon)}</span>` : ''}
                <span>${esc(a.label)}</span>
              </button>`).join('')}
          </div>` : ''}
      </div>`;
    $('#sheetRoot').appendChild(el);
    document.body.style.overflow = 'hidden';
  }

  function closeSheet({ keepManualEdit = false } = {}) {
    const s = $('#sheet');
    if (s) s.remove();
    if (!keepManualEdit) {
      state.manualEdit = null;
      state.categoryReturnTo = '';
    }
    state.activeSheetName = '';
    state.activeSheetActions = [];
    state.activeSheetOpts = {};
    document.body.style.overflow = '';
  }

  function openLightbox(dataUrl, titleText = '憑證原圖檢視') {
    const safe = safeDataUrl(dataUrl);
    if (!safe) return showToast('目前沒有可檢視的憑證照片', true);
    const root = $('#lightboxRoot');
    root.innerHTML = `
      <div class="lightbox" id="lightbox" data-action="close-lightbox">
        <div class="lightbox-title">${esc(titleText)}</div>
        <img src="${safe}" alt="憑證原圖" />
        <button type="button" class="lightbox-close" data-action="close-lightbox">
          <span class="material-symbols-outlined">close</span><span>關閉檢視</span>
        </button>
      </div>`;
  }

  async function openLightboxForRow(month, rowId) {
    const doc = await loadMonthLocal(month);
    const row = doc.rows.find(r => r.id === rowId);
    if (!row) return;
    const reqSeq = ++state.lightboxReqSeq;
    const root = $('#lightboxRoot');
    root.innerHTML = `
      <div class="lightbox" id="lightbox" data-action="close-lightbox">
        <div class="lightbox-title">${esc(row.date)} ${esc(row.item || row.vendor)}</div>
        <div style="color:#CBD5E1;padding:24px;"><span class="spin"></span>載入憑證原圖中...</div>
        <button type="button" class="lightbox-close" data-action="close-lightbox">
          <span class="material-symbols-outlined">close</span><span>關閉</span>
        </button>
      </div>`;
    const dataUrl = await fetchReceiptImage(row);
    if (reqSeq !== state.lightboxReqSeq || !$('#lightbox')) return;
    if (dataUrl) {
      openLightbox(dataUrl, `${row.date} ${row.item || row.vendor}`);
    } else {
      closeLightbox();
      showToast('找不到憑證原圖（請確認已設定 GitHub Token 並完成同步）', true);
    }
  }

  function closeLightbox() {
    state.lightboxReqSeq++;
    const root = $('#lightboxRoot');
    if (root) root.innerHTML = '';
  }

  /* ==================== 批次拍攝（最多 5 張）→ 雙引擎拆卡核對 ==================== */
  function openCaptureSheet() {
    state.tray = [];
    drawCaptureSheet();
  }

  function drawCaptureSheet() {
    const slots = [];
    for (let i = 0; i < MAX_BATCH_PHOTOS; i++) {
      const t = state.tray[i];
      if (t) {
        slots.push(`
          <div class="slot">
            <img src="${safeDataUrl(t.thumbDataUrl)}" alt="收據預覽 ${i + 1}" />
            <button type="button" class="x" data-action="remove-tray" data-idx="${i}" aria-label="移除照片">
              <span class="material-symbols-outlined">close</span>
            </button>
          </div>`);
      } else if (i === state.tray.length) {
        slots.push(`
          <div class="slot is-next" data-action="trigger-cam" aria-label="點擊拍照">
            <span class="material-symbols-outlined">add_a_photo</span>
          </div>`);
      } else {
        slots.push('<div class="slot"></div>');
      }
    }

    const aiNotice = !getGeminiKey()
      ? '<div class="notice-box warn">⚠️ 尚未設定 <code>gemini_api_key</code>：仍可直接拍台灣電子發票（本地 QR Code 直讀），或至首頁金鑰保險箱補上 Gemini 金鑰啟用 AI 自動拆卡與分類！</div>'
      : '';

    openSheet('capture', '拍發票（批次辨識）', `
      ${aiNotice}
      <div class="muted">一次最多 ${MAX_BATCH_PHOTOS} 張，可連續拍照或從相簿複選。拍完按「開始辨識」，會自動壓縮至 1280px、直讀發票 QR Code 並由 Gemini AI 拆卡分類（一張照片拍多張發票也會自動拆卡）。</div>
      <div class="tray">${slots.join('')}</div>
      <div class="btns">
        <button type="button" class="btn" ${state.tray.length >= MAX_BATCH_PHOTOS ? 'disabled' : ''} data-action="trigger-cam">
          <span class="material-symbols-outlined">photo_camera</span><span>拍照</span>
        </button>
        <button type="button" class="btn" ${state.tray.length >= MAX_BATCH_PHOTOS ? 'disabled' : ''} data-action="trigger-lib">
          <span class="material-symbols-outlined">photo_library</span><span>從相簿選（可多選）</span>
        </button>
      </div>`, [
      { label: '取消', fn: closeSheet },
      {
        label: `開始辨識（${state.tray.length}）`,
        icon: 'auto_awesome',
        cls: 'pri',
        fn: () => {
          if (!state.tray.length) return showToast('請先拍照或從相簿選取收據照片', true);
          startBatchRecognize();
        }
      }
    ]);
  }

  async function addFilesToTray(files) {
    for (const file of files) {
      if (state.tray.length >= MAX_BATCH_PHOTOS) {
        showToast(`一次最多 ${MAX_BATCH_PHOTOS} 張`);
        break;
      }
      try {
        const prepped = await prepReceiptImage(file);
        state.tray.push(prepped);
      } catch (err) {
        showToast(`照片讀取失敗：${err.message}`, true);
      }
    }
    if (state.activeSheetName === 'capture') drawCaptureSheet();
  }

  function startBatchRecognize() {
    const hasGemini = Boolean(getGeminiKey());
    state.reviewCards = state.tray.map((t, i) => ({
      id: genId(),
      photoIdx: i + 1,
      subIdx: 0,
      fullDataUrl: t.fullDataUrl,
      thumbDataUrl: t.thumbDataUrl,
      approxKb: t.approxKb,
      qrResult: t.qrResult,
      status: 'loading',
      err: '',
      data: null
    }));
    state.tray = [];
    drawReviewSheet();

    [...state.reviewCards].forEach(async card => {
      let outCards;
      try {
        if (hasGemini) {
          const base64Body = card.fullDataUrl.split(',')[1];
          const prompt = buildReceiptBatchPrompt(card.qrResult);
          const parsed = await callGeminiJson([
            { text: prompt },
            { inline_data: { mime_type: 'image/jpeg', data: base64Body } }
          ]);
          if (parsed && parsed.error) throw new Error(parsed.error);
          const rawList = Array.isArray(parsed && parsed.receipts) ? parsed.receipts : [parsed];
          const validList = rawList.filter(x => x && typeof x === 'object' && !x.error);
          if (!validList.length) throw new Error('照片中找不到可辨識的收據');
          outCards = validList.map((rawItem, idx) => ({
            ...card,
            id: idx === 0 ? card.id : genId(),
            subIdx: validList.length > 1 ? idx + 1 : 0,
            status: 'ok',
            err: '',
            data: normalizeAiReceiptItem(rawItem, card.qrResult, validList.length === 1)
          }));
        } else if (card.qrResult) {
          outCards = [{
            ...card,
            status: 'ok',
            err: '',
            data: normalizeAiReceiptItem({}, card.qrResult, true)
          }];
        } else {
          throw new Error('未設定 Gemini API Key，且此圖未偵測到發票 QR Code（可直接手動填寫）');
        }
      } catch (err) {
        outCards = [{
          ...card,
          status: 'error',
          err: err.message || '辨識失敗',
          data: normalizeAiReceiptItem({}, card.qrResult, true)
        }];
      }

      const idx = state.reviewCards.findIndex(x => x.id === card.id);
      if (idx < 0) return;
      state.reviewCards.splice(idx, 1, ...outCards);
      replaceReviewCardDom(card.id, outCards);
    });
  }

  function renderReviewCardFields(card) {
    const d = card.data;
    const catList = d.type === 'income' ? state.config.incomeCategories : state.config.expenseCategories;
    const cats = catList.includes(d.category) ? catList : [...catList, d.category];
    const accs = state.config.accounts.includes(d.account) ? state.config.accounts : [...state.config.accounts, d.account];

    return `
      <div class="seg-row">
        <div class="seg-control">
          <button type="button" class="seg-btn ${d.type === 'expense' ? 'active' : ''}" data-action="rcard-seg" data-id="${esc(card.id)}" data-field="type" data-val="expense">支出</button>
          <button type="button" class="seg-btn ${d.type === 'income' ? 'active' : ''}" data-action="rcard-seg" data-id="${esc(card.id)}" data-field="type" data-val="income">收入</button>
        </div>
        <div class="seg-control">
          <button type="button" class="seg-btn ${d.bookType !== 'external' ? 'active' : ''}" data-action="rcard-seg" data-id="${esc(card.id)}" data-field="bookType" data-val="internal">內帳</button>
          <button type="button" class="seg-btn ${d.bookType === 'external' ? 'active' : ''}" data-action="rcard-seg" data-id="${esc(card.id)}" data-field="bookType" data-val="external">外帳</button>
        </div>
      </div>

      <div class="grid3">
        <label class="f"><span>金額 (NT$)</span><input type="number" inputmode="decimal" class="amt-big" data-k="amount" value="${esc(d.amount)}" placeholder="0" /></label>
        <label class="f"><span>日期</span><input type="date" class="mono" data-k="date" value="${esc(d.date)}" /></label>
        <label class="f"><span>時間</span><input type="time" class="mono" data-k="time" value="${esc(d.time)}" /></label>
      </div>

      <div class="grid2">
        <label class="f"><span>分類標籤</span>
          <select data-k="category">
            ${cats.map(c => `<option value="${esc(c)}" ${c === d.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}
          </select>
        </label>
        <label class="f"><span>帳戶</span>
          <select data-k="account">
            ${accs.map(a => `<option value="${esc(a)}" ${a === d.account ? 'selected' : ''}>${esc(a)}</option>`).join('')}
          </select>
        </label>
      </div>

      <div class="grid2">
        <label class="f"><span>店家／對象</span><input type="text" data-k="vendor" value="${esc(d.vendor)}" maxlength="80" placeholder="例如：7-11、誠品" /></label>
        <label class="f"><span>品項摘要</span><input type="text" data-k="item" value="${esc(d.item)}" maxlength="120" placeholder="例如：會議便當、A4紙" /></label>
      </div>

      <div class="grid3">
        <label class="f"><span>發票號碼</span><input type="text" class="mono" data-k="invoiceNo" value="${esc(d.invoiceNo)}" maxlength="12" placeholder="AB12345678" /></label>
        <label class="f"><span>買方統編</span><input type="text" class="mono" inputmode="numeric" data-k="buyerId" value="${esc(d.buyerId)}" maxlength="8" placeholder="8碼統編" /></label>
        <label class="f"><span>賣方統編</span><input type="text" class="mono" inputmode="numeric" data-k="sellerId" value="${esc(d.sellerId)}" maxlength="8" placeholder="8碼統編" /></label>
      </div>

      <label class="f" style="margin-bottom:0;"><span>備註</span><input type="text" data-k="note" value="${esc(d.note)}" maxlength="200" placeholder="選填補充說明" /></label>
    `;
  }

  function renderReviewCardHtml(card) {
    const thumb = safeDataUrl(card.thumbDataUrl);
    const statusHtml = card.status === 'loading'
      ? '<span class="spin"></span>QR Code ＋ Gemini 辨識中...'
      : (card.status === 'error'
        ? `<b style="color:var(--color-expense)">辨識提示</b><br />${esc(card.err)}`
        : `<strong>照片 ${card.photoIdx}${card.subIdx ? `・第 ${card.subIdx} 張` : ''}</strong> · ~${card.approxKb} KB
           ${card.data && card.data.usedQr ? ' <span class="pill pill-inv">QR 直讀鎖定</span>' : ''}
           ${card.data && card.data.confidence != null && card.data.confidence < 0.6 ? ' <span class="pill pill-external">信心偏低請核對</span>' : ''}`);

    return `
      <div class="rcard ${card.status === 'error' ? 'err' : ''}" data-card-id="${esc(card.id)}">
        <div class="hd">
          ${thumb ? `<img src="${thumb}" data-action="view-review-img" data-id="${esc(card.id)}" alt="收據縮圖" title="點擊放大檢視原圖" />` : ''}
          <div class="st">${statusHtml}</div>
          <button type="button" class="btn small danger" data-action="drop-review-card" data-id="${esc(card.id)}">移除</button>
        </div>
        ${card.status === 'loading' ? '' : renderReviewCardFields(card)}
      </div>`;
  }

  function updateReviewChrome() {
    const loadingCount = state.reviewCards.filter(c => c.status === 'loading').length;
    const titleEl = $('#sheetTitle');
    if (titleEl) titleEl.textContent = `辨識結果核對（${state.reviewCards.length} 張）`;
    const submitLabel = $('#sheetFooter button[data-idx="1"] span:last-child');
    if (submitLabel) submitLabel.textContent = loadingCount ? `辨識中…（${loadingCount}）` : `確定送出（${state.reviewCards.length} 筆）`;
  }

  // 局部更新單張辨識卡，絕不重繪整個抽屜，避免打斷使用者輸入與鍵盤焦點
  function replaceReviewCardDom(targetId, outCards) {
    const existing = document.querySelector(`.rcard[data-card-id="${CSS.escape(targetId)}"]`);
    if (!existing) {
      if (state.activeSheetName === 'review') drawReviewSheet();
      return;
    }
    const tpl = document.createElement('template');
    tpl.innerHTML = outCards.map(renderReviewCardHtml).join('');
    existing.replaceWith(tpl.content);
    updateReviewChrome();
  }

  function syncReviewCardInputs() {
    state.reviewCards.forEach(c => {
      const el = document.querySelector(`.rcard[data-card-id="${CSS.escape(c.id)}"]`);
      if (!el || !c.data || c.status === 'loading') return;
      el.querySelectorAll('[data-k]').forEach(inp => {
        c.data[inp.dataset.k] = inp.value;
      });
    });
  }

  function drawReviewSheet() {
    const loadingCount = state.reviewCards.filter(c => c.status === 'loading').length;
    const body = state.reviewCards.map(renderReviewCardHtml).join('') || '<div class="empty">沒有待核對卡片</div>';
    const confirmAbandon = () => {
      if (window.confirm('確定放棄這批尚未送出的辨識結果嗎？')) {
        state.reviewCards = [];
        closeSheet();
      }
    };
    openSheet('review', `辨識結果核對（${state.reviewCards.length} 張）`, body, [
      { label: '放棄', fn: confirmAbandon },
      {
        label: loadingCount ? `辨識中…（${loadingCount}）` : `確定送出（${state.reviewCards.length} 筆）`,
        icon: 'check',
        cls: 'pri',
        fn: commitReviewCards
      }
    ], { modal: true, onClose: confirmAbandon });
  }

  async function commitReviewCards() {
    if (state.isSubmitting) return;
    if (state.reviewCards.some(c => c.status === 'loading')) {
      return showToast('還有收據正在辨識中，請稍候一下', true);
    }
    syncReviewCardInputs();

    // 逐筆驗證
    for (const c of state.reviewCards) {
      const d = c.data;
      const amt = Number(d.amount);
      const rawBuyer = String(d.buyerId || '').replace(/\D/g, '');
      const rawSeller = String(d.sellerId || '').replace(/\D/g, '');
      let errMsg = '';
      if (!isValidCalendarDate(d.date)) errMsg = '日期格式無效';
      else if (!Number.isFinite(amt) || amt <= 0) errMsg = '金額須大於 0';
      else if (!String(d.item || '').trim() && !String(d.vendor || '').trim()) errMsg = '請至少填寫品項或店家';
      else if (rawBuyer && (rawBuyer.length !== 8 || rawBuyer === '00000000')) errMsg = '買方統編須為有效 8 碼數字';
      else if (rawSeller && (rawSeller.length !== 8 || rawSeller === '00000000')) errMsg = '賣方統編須為有效 8 碼數字';

      if (errMsg) {
        showToast(`照片 ${c.photoIdx}：${errMsg}`, true);
        const el = document.querySelector(`.rcard[data-card-id="${CSS.escape(c.id)}"]`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
    }

    state.isSubmitting = true;
    const footerBtns = document.querySelectorAll('#sheetFooter button');
    footerBtns.forEach(b => { b.disabled = true; });

    const touchedMonths = new Set();
    let newestMonth = state.currentMonth;
    const now = Date.now();
    let savedCount = 0;

    try {
      for (const c of state.reviewCards) {
        const d = c.data;
        const targetMonth = monthFromDate(d.date);
        const targetYear = targetMonth.slice(0, 4);
        const rowId = genId();
        const hasPhoto = Boolean(safeDataUrl(c.fullDataUrl));
        const receiptPath = hasPhoto ? `ledger/${targetYear}/receipts/${targetMonth}/${rowId}.jpg` : '';

        const row = sanitizeRow({
          id: rowId,
          type: d.type === 'income' ? 'income' : 'expense',
          bookType: d.bookType === 'external' ? 'external' : 'internal',
          date: d.date,
          time: d.time || nowTimeHm(),
          category: d.category || state.config.expenseCategories[0] || '其他',
          account: d.account || state.config.accounts[0] || '現金',
          vendor: String(d.vendor || '').trim(),
          item: String(d.item || d.vendor || '').trim(),
          amount: Math.round(Number(d.amount)),
          invoiceNo: normalizeInvoiceNo(d.invoiceNo || ''),
          buyerId: normalizeUbn(d.buyerId || ''),
          sellerId: normalizeUbn(d.sellerId || ''),
          hasReceipt: hasPhoto,
          receiptPath,
          note: String(d.note || '').trim(),
          source: d.usedQr ? 'qr+ai' : 'ai-batch',
          updatedAt: now
        });

        const doc = await loadMonthLocal(targetMonth);
        doc.rows.unshift(row);
        doc.rows.sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
        doc.updated = now;
        await saveMonthLocal(doc);
        touchedMonths.add(targetMonth);
        newestMonth = targetMonth;

        if (hasPhoto && receiptPath) {
          if (safeDataUrl(c.thumbDataUrl)) state.thumbMap[rowId] = c.thumbDataUrl;
          await idbPut('receipts', {
            id: rowId,
            receiptPath,
            dataUrl: c.fullDataUrl,
            thumb: safeDataUrl(c.thumbDataUrl) || '',
            uploaded: false,
            updatedAt: now
          });
        }
      }

      savedCount = state.reviewCards.length;
      state.reviewCards = [];
      state.currentMonth = newestMonth;
      closeSheet();
      await render();
      showToast(`已成功入帳 ${savedCount} 筆收據！`);
    } catch (err) {
      footerBtns.forEach(b => { b.disabled = false; });
      showToast(`儲存失敗：${err.message}`, true);
      return;
    } finally {
      state.isSubmitting = false;
    }

    // 背景同步所有受影響月份與 1280px 憑證原圖
    if (getLedgerToken() && hasValidRepoConfig()) {
      setSyncStatus('syncing', '正在同步帳目與憑證...');
      try {
        for (const m of touchedMonths) {
          await syncMonth(m, { pushIfEmpty: true });
          state.syncedMonths.add(m);
        }
        await syncPendingReceipts();
        await checkRepoQuota();
        const overLimit = state.repoSizeKb != null && state.repoSizeKb >= REPO_WARN_THRESHOLD_KB;
        setSyncStatus(overLimit ? 'warn' : 'synced', `已同步 ${nowTimeHm()}`);
        await safeRenderMain();
      } catch (err) {
        setSyncStatus('error', '同步失敗');
        showToast(`已存本機，但雲端同步失敗：${err.message}`, true);
      }
    }
  }

  /* ==================== 手動新增／單筆編輯 Bottom Sheet ==================== */
  async function openManualEditSheet(rowId = null, rowMonth = null) {
    let base = null;
    let foundMonth = rowMonth || state.currentMonth;
    if (rowId) {
      const doc = await loadMonthLocal(foundMonth);
      base = doc.rows.find(r => r.id === rowId) || null;
      if (!base) {
        const rangeInfo = getRangeInfo(state.currentMonth, state.rangeMode);
        for (const m of rangeInfo.months) {
          const mDoc = await loadMonthLocal(m);
          const hit = mDoc.rows.find(r => r.id === rowId);
          if (hit) { base = hit; foundMonth = m; break; }
        }
      }
      if (!base) return;
    }

    const defaultCat = state.config.expenseCategories[0] || '其他';
    const sessionSeq = ++state.manualSessionSeq;
    state.manualEdit = {
      sessionSeq,
      isEdit: Boolean(base),
      rowId: base ? base.id : null,
      originalMonth: base ? foundMonth : null,
      originalReceiptPath: base ? (base.receiptPath || '') : '',
      type: base ? base.type : 'expense',
      bookType: base ? base.bookType : (isCategoryDefaultExternal(defaultCat) ? 'external' : 'internal'),
      category: base ? base.category : defaultCat,
      account: base ? base.account : (state.config.accounts[0] || '現金'),
      date: base ? base.date : todayIso(),
      time: base ? base.time : nowTimeHm(),
      amount: base ? String(base.amount) : '',
      vendor: base ? base.vendor : '',
      item: base ? base.item : '',
      invoiceNo: base ? base.invoiceNo : '',
      buyerId: base ? base.buyerId : '',
      sellerId: base ? base.sellerId : '',
      note: base ? base.note : '',
      fullDataUrl: '',
      thumbDataUrl: base ? (state.thumbMap[base.id] || '') : '',
      receiptPath: base ? (base.receiptPath || '') : '',
      hasReceipt: Boolean(base && base.hasReceipt),
      qrResult: null,
      bookTypeManualOverride: Boolean(base)
    };

    drawManualEditSheet();

    // 若編輯的舊紀錄有憑證，背景載入完整圖以便放大檢視（以 sessionSeq 防止競態覆寫）
    if (base && base.hasReceipt) {
      const full = await fetchReceiptImage(base);
      const safeFull = safeDataUrl(full);
      if (
        safeFull
        && state.activeSheetName === 'manual'
        && state.manualEdit
        && state.manualEdit.sessionSeq === sessionSeq
        && state.manualEdit.hasReceipt
      ) {
        state.manualEdit.fullDataUrl = safeFull;
        if (!state.manualEdit.thumbDataUrl) {
          state.manualEdit.thumbDataUrl = safeDataUrl(state.thumbMap[base.id]) || safeFull;
        }
        const imgEl = $('#manual-receipt-thumb');
        if (imgEl) {
          imgEl.src = safeDataUrl(state.manualEdit.thumbDataUrl) || safeFull;
          imgEl.style.display = 'block';
        }
        const aiBtn = $('#manual-ai-btn');
        if (aiBtn) aiBtn.style.display = 'inline-flex';
      }
    }
  }

  function syncManualInputsToState() {
    const m = state.manualEdit;
    if (!m) return;
    const read = id => { const el = $(id); return el ? el.value : null; };
    const amt = read('#m-amount'); if (amt !== null) m.amount = amt;
    const dt = read('#m-date'); if (dt !== null) m.date = dt;
    const tm = read('#m-time'); if (tm !== null) m.time = tm;
    const acc = read('#m-account'); if (acc !== null) m.account = acc;
    const ven = read('#m-vendor'); if (ven !== null) m.vendor = ven;
    const itm = read('#m-item'); if (itm !== null) m.item = itm;
    const inv = read('#m-invoice'); if (inv !== null) m.invoiceNo = inv;
    const buy = read('#m-buyer'); if (buy !== null) m.buyerId = buy;
    const sel = read('#m-seller'); if (sel !== null) m.sellerId = sel;
    const nt = read('#m-note'); if (nt !== null) m.note = nt;
  }

  function drawManualEditSheet() {
    const m = state.manualEdit;
    if (!m) return;
    const baseCats = m.type === 'income' ? state.config.incomeCategories : state.config.expenseCategories;
    // 編輯已刪除之歷史分類時，保留原分類文字避免被靜默替換
    const catList = (m.category && !baseCats.includes(m.category))
      ? [...baseCats, m.category]
      : baseCats;
    if (!m.category) m.category = catList[0] || '其他';
    const accs = state.config.accounts.includes(m.account) ? state.config.accounts : [...state.config.accounts, m.account];
    const previewSrc = safeDataUrl(m.thumbDataUrl) || safeDataUrl(m.fullDataUrl);

    const bodyHtml = `
      <div class="rcard" style="margin-bottom:0;">
        <div class="seg-row">
          <div class="seg-control">
            <button type="button" class="seg-btn ${m.type === 'expense' ? 'active' : ''}" data-action="manual-seg" data-field="type" data-val="expense">支出</button>
            <button type="button" class="seg-btn ${m.type === 'income' ? 'active' : ''}" data-action="manual-seg" data-field="type" data-val="income">收入</button>
          </div>
          <div class="seg-control">
            <button type="button" class="seg-btn ${m.bookType !== 'external' ? 'active' : ''}" data-action="manual-seg" data-field="bookType" data-val="internal">內帳</button>
            <button type="button" class="seg-btn ${m.bookType === 'external' ? 'active' : ''}" data-action="manual-seg" data-field="bookType" data-val="external">外帳</button>
          </div>
        </div>

        <label class="f">
          <span>金額 (NT$ 台幣)</span>
          <input type="number" id="m-amount" class="amt-big" inputmode="decimal" min="0" step="1" value="${esc(m.amount)}" placeholder="0" />
        </label>

        <div class="grid2">
          <label class="f"><span>日期</span><input type="date" id="m-date" class="mono" value="${esc(m.date)}" /></label>
          <label class="f"><span>時間</span><input type="time" id="m-time" class="mono" value="${esc(m.time)}" /></label>
        </div>

        <div style="margin-bottom:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;font-weight:700;color:var(--ink-secondary);margin-bottom:4px;">
            <span>分類標籤</span>
            <button type="button" class="btn small" data-action="open-categories" style="padding:2px 9px;font-size:11.5px;">編修分類</button>
          </div>
          <div class="chip-group">
            ${catList.map(c => {
              const [bg, fg] = catColor(c);
              const isSel = c === m.category;
              const styleAttr = isSel ? ` style="background:${fg};border-color:${fg};color:#FFFFFF;"` : '';
              const dotBg = isSel ? bg : fg;
              return `
                <button type="button" class="cat-chip ${isSel ? 'active' : ''}"${styleAttr} data-action="manual-pick-cat" data-cat="${esc(c)}">
                  <i class="cat-dot" style="background:${dotBg}"></i>
                  <span>${esc(c)}</span>
                </button>`;
            }).join('')}
          </div>
        </div>

        <div class="grid2">
          <label class="f"><span>付款／入帳帳戶</span>
            <select id="m-account">
              ${accs.map(a => `<option value="${esc(a)}" ${a === m.account ? 'selected' : ''}>${esc(a)}</option>`).join('')}
            </select>
          </label>
          <label class="f"><span>店家／對象</span><input type="text" id="m-vendor" value="${esc(m.vendor)}" maxlength="80" placeholder="例如：7-11、誠品" /></label>
        </div>

        <label class="f"><span>品項摘要</span><input type="text" id="m-item" value="${esc(m.item)}" maxlength="120" placeholder="例如：會議便當、A4 影印紙、進修課程費" /></label>

        <div class="grid3">
          <label class="f"><span>發票號碼</span><input type="text" id="m-invoice" class="mono" value="${esc(m.invoiceNo)}" maxlength="12" placeholder="AB12345678" /></label>
          <label class="f"><span>買方統編</span><input type="text" id="m-buyer" class="mono" inputmode="numeric" value="${esc(m.buyerId)}" maxlength="8" placeholder="8碼統編" /></label>
          <label class="f"><span>賣方統編</span><input type="text" id="m-seller" class="mono" inputmode="numeric" value="${esc(m.sellerId)}" maxlength="8" placeholder="8碼統編" /></label>
        </div>

        <label class="f"><span>備註</span><input type="text" id="m-note" value="${esc(m.note)}" maxlength="200" placeholder="選填補充說明、專案代號..." /></label>

        <!-- 選配附加／檢視憑證照片 -->
        <div style="background:var(--bg-subtle);border:1px solid var(--line-default);border-radius:12px;padding:10px 12px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <span style="font-size:12px;font-weight:700;color:var(--ink-secondary);">憑證照片（1280px · Q0.8）</span>
            <div class="btns" style="gap:6px;">
              <button type="button" class="btn small" data-action="manual-cam"><span class="material-symbols-outlined">photo_camera</span><span>拍照</span></button>
              <button type="button" class="btn small" data-action="manual-lib"><span class="material-symbols-outlined">photo_library</span><span>選圖</span></button>
              ${m.hasReceipt ? '<button type="button" class="btn small danger" data-action="manual-clear-photo">移除圖</button>' : ''}
            </div>
          </div>
          ${m.hasReceipt ? `
            <div style="margin-top:8px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              <img id="manual-receipt-thumb" src="${previewSrc}" data-action="manual-view-photo" alt="憑證縮圖"
                style="width:64px;height:80px;object-fit:cover;border-radius:8px;border:1px solid var(--line-default);cursor:zoom-in;${previewSrc ? '' : 'display:none;'}" />
              <div style="display:flex;flex-direction:column;gap:6px;">
                <span class="muted" style="font-size:12px;">點擊縮圖可放大檢視原圖</span>
                <button type="button" id="manual-ai-btn" class="btn small teal" data-action="manual-run-ai" style="${safeDataUrl(m.fullDataUrl) ? '' : 'display:none;'}"><span class="material-symbols-outlined">auto_awesome</span><span>AI 辨識帶入此筆</span></button>
              </div>
            </div>` : ''}
        </div>
      </div>`;

    const actions = [
      ...(m.isEdit ? [{ label: '刪除', icon: 'delete', cls: 'danger', fn: () => deleteRowById(m.rowId) }] : []),
      { label: '取消', fn: closeSheet },
      { label: m.isEdit ? '儲存變更' : '儲存帳目', icon: 'save', cls: 'pri', fn: saveManualEdit }
    ];

    openSheet('manual', m.isEdit ? '編輯帳目' : '手動新增帳目', bodyHtml, actions, { keepManualEdit: true });
  }

  async function handleManualPhotoSelected(file) {
    if (!file || !state.manualEdit) return;
    try {
      syncManualInputsToState();
      const res = await prepReceiptImage(file);
      const m = state.manualEdit;
      m.fullDataUrl = res.fullDataUrl;
      m.thumbDataUrl = res.thumbDataUrl;
      m.hasReceipt = true;
      m.qrResult = res.qrResult;
      if (res.qrResult) {
        m.invoiceNo = res.qrResult.invoiceNo;
        m.date = res.qrResult.date;
        if (res.qrResult.amount > 0) m.amount = String(res.qrResult.amount);
        if (res.qrResult.buyerId) {
          m.buyerId = res.qrResult.buyerId;
          if (!m.isEdit && !m.bookTypeManualOverride) m.bookType = 'external';
        }
        if (res.qrResult.sellerId) m.sellerId = res.qrResult.sellerId;
        showToast('已直讀電子發票 QR Code 並填入欄位！');
      } else {
        showToast(`已附加憑證（~${res.approxKb} KB），可點「AI 辨識帶入」`);
      }
      drawManualEditSheet();
    } catch (err) {
      showToast(`照片處理失敗：${err.message}`, true);
    }
  }

  async function runAiOnManualSheet() {
    const m = state.manualEdit;
    if (!m || !safeDataUrl(m.fullDataUrl)) return showToast('請先附加憑證照片', true);
    syncManualInputsToState();
    showToast('✨ Gemini AI 辨識中...');
    try {
      const base64Body = m.fullDataUrl.split(',')[1];
      const parsed = await callGeminiJson([
        { text: buildReceiptBatchPrompt(m.qrResult) },
        { inline_data: { mime_type: 'image/jpeg', data: base64Body } }
      ]);
      const rawList = Array.isArray(parsed && parsed.receipts) ? parsed.receipts : [parsed];
      const first = rawList.find(x => x && typeof x === 'object' && !x.error);
      if (!first) throw new Error('無法辨識收據內容');
      const norm = normalizeAiReceiptItem(first, m.qrResult, true);
      m.type = 'expense';
      m.bookType = norm.bookType;
      m.date = norm.date;
      m.time = norm.time;
      m.category = norm.category;
      m.account = norm.account;
      m.vendor = norm.vendor || m.vendor;
      m.item = norm.item || m.item;
      if (norm.amount) m.amount = String(norm.amount);
      if (norm.invoiceNo) m.invoiceNo = norm.invoiceNo;
      if (norm.buyerId) m.buyerId = norm.buyerId;
      if (norm.sellerId) m.sellerId = norm.sellerId;
      if (norm.note) m.note = norm.note;
      drawManualEditSheet();
      showToast('AI 辨識完成，請確認後點儲存！');
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function saveManualEdit() {
    if (state.isSubmitting) return;
    syncManualInputsToState();
    const m = state.manualEdit;
    if (!m) return;

    const amountVal = Number(m.amount);
    const rawBuyer = String(m.buyerId || '').replace(/\D/g, '');
    const rawSeller = String(m.sellerId || '').replace(/\D/g, '');

    if (!isValidCalendarDate(m.date)) return showToast('請輸入有效的日曆日期', true);
    if (!Number.isFinite(amountVal) || amountVal <= 0) return showToast('請輸入大於 0 的金額', true);
    if (!String(m.item || '').trim() && !String(m.vendor || '').trim()) return showToast('請至少填寫品項摘要或店家名稱', true);
    if (rawBuyer && (rawBuyer.length !== 8 || rawBuyer === '00000000')) return showToast('買方統編須為有效的 8 位數字（若無請留空）', true);
    if (rawSeller && (rawSeller.length !== 8 || rawSeller === '00000000')) return showToast('賣方統編須為有效的 8 位數字（若無請留空）', true);

    state.isSubmitting = true;
    const footerBtns = document.querySelectorAll('#sheetFooter button');
    footerBtns.forEach(b => { b.disabled = true; });

    const targetMonth = monthFromDate(m.date);
    const targetYear = targetMonth.slice(0, 4);
    const movedAcrossMonths = Boolean(m.isEdit && m.originalMonth && m.originalMonth !== targetMonth);
    const rowId = movedAcrossMonths ? genId() : (m.rowId || genId());

    // 跨月移動含既有憑證的帳目時，若原圖尚未在記憶體載入，先嘗試取回；若離線無法取得則保留原路徑絕不誤刪遠端原圖
    let resolvedFullDataUrl = safeDataUrl(m.fullDataUrl);
    if (movedAcrossMonths && m.hasReceipt && !resolvedFullDataUrl && m.rowId) {
      try {
        const recovered = await fetchReceiptImage({ id: m.rowId, receiptPath: m.originalReceiptPath });
        resolvedFullDataUrl = safeDataUrl(recovered);
      } catch (_) {}
    }

    const hasNewPhoto = Boolean(resolvedFullDataUrl);
    const hasReceipt = m.hasReceipt && (hasNewPhoto || Boolean(m.receiptPath));
    const receiptPath = hasReceipt
      ? (movedAcrossMonths
        ? (hasNewPhoto ? `ledger/${targetYear}/receipts/${targetMonth}/${rowId}.jpg` : (m.originalReceiptPath || m.receiptPath))
        : (!m.receiptPath ? `ledger/${targetYear}/receipts/${targetMonth}/${rowId}.jpg` : m.receiptPath))
      : '';

    const row = sanitizeRow({
      id: rowId,
      type: m.type,
      bookType: m.bookType,
      date: m.date,
      time: m.time || nowTimeHm(),
      category: m.category,
      account: m.account,
      vendor: String(m.vendor || '').trim(),
      item: String(m.item || m.vendor || '').trim(),
      amount: Math.round(amountVal),
      invoiceNo: normalizeInvoiceNo(m.invoiceNo || ''),
      buyerId: normalizeUbn(rawBuyer),
      sellerId: normalizeUbn(rawSeller),
      hasReceipt,
      receiptPath,
      note: String(m.note || '').trim(),
      source: m.qrResult ? 'qr+ai' : 'manual',
      updatedAt: Date.now()
    });

    let staleRemoteReceiptToDelete = '';
    const wasEdit = m.isEdit;
    const oldMonth = m.originalMonth;

    try {
      if (movedAcrossMonths && m.rowId && m.originalMonth) {
        const oldDoc = await loadMonthLocal(m.originalMonth);
        oldDoc.rows = oldDoc.rows.filter(r => r.id !== m.rowId);
        if (!oldDoc.deletedIds.includes(m.rowId)) oldDoc.deletedIds.push(m.rowId);
        oldDoc.updated = Date.now();
        await saveMonthLocal(oldDoc);
        if (hasNewPhoto || !hasReceipt) {
          await idbDelete('receipts', m.rowId).catch(() => {});
          delete state.thumbMap[m.rowId];
        }
        // 僅在確定將新圖寫入新路徑（或主動移除圖片）時，才標記舊遠端憑證待刪
        if (isValidReceiptPath(m.originalReceiptPath) && m.originalReceiptPath !== receiptPath && (hasNewPhoto || !hasReceipt)) {
          staleRemoteReceiptToDelete = m.originalReceiptPath;
        }
      } else if (m.isEdit && !hasReceipt && isValidReceiptPath(m.originalReceiptPath)) {
        await idbDelete('receipts', rowId).catch(() => {});
        delete state.thumbMap[rowId];
        staleRemoteReceiptToDelete = m.originalReceiptPath;
      }

      const doc = await loadMonthLocal(targetMonth);
      const idx = doc.rows.findIndex(r => r.id === rowId);
      if (idx >= 0) doc.rows[idx] = row;
      else doc.rows.unshift(row);
      doc.deletedIds = doc.deletedIds.filter(id => id !== rowId);
      doc.rows.sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
      doc.updated = Date.now();
      await saveMonthLocal(doc);

      if (hasNewPhoto && receiptPath) {
        const thumb = safeDataUrl(m.thumbDataUrl) || await createThumbFromDataUrl(resolvedFullDataUrl);
        if (thumb) state.thumbMap[rowId] = thumb;
        await idbPut('receipts', {
          id: rowId,
          receiptPath,
          dataUrl: resolvedFullDataUrl,
          thumb,
          uploaded: false,
          updatedAt: Date.now()
        });
      }

      state.manualEdit = null;
      state.currentMonth = targetMonth;
      closeSheet();
      await render();
      showToast(wasEdit ? '已更新帳目！' : '已儲存這筆帳目！');
    } catch (err) {
      footerBtns.forEach(b => { b.disabled = false; });
      showToast(`儲存失敗：${err.message}`, true);
      return;
    } finally {
      state.isSubmitting = false;
    }

    if (getLedgerToken() && hasValidRepoConfig()) {
      setSyncStatus('syncing', '同步中...');
      try {
        if (movedAcrossMonths && oldMonth) {
          await syncMonth(oldMonth, { pushIfEmpty: true });
          state.syncedMonths.add(oldMonth);
        }
        await syncMonth(targetMonth, { pushIfEmpty: true });
        state.syncedMonths.add(targetMonth);
        let canDeleteOldRemote = !hasNewPhoto;
        if (hasNewPhoto && receiptPath) {
          await syncPendingReceipts();
          const savedRec = await idbGet('receipts', rowId).catch(() => null);
          canDeleteOldRemote = Boolean(savedRec && savedRec.uploaded);
        }
        if (staleRemoteReceiptToDelete && canDeleteOldRemote) {
          await ghDeleteFile(staleRemoteReceiptToDelete, `ledger(receipt): remove stale ${staleRemoteReceiptToDelete}`).catch(() => {});
        }
        await checkRepoQuota();
        const overLimit = state.repoSizeKb != null && state.repoSizeKb >= REPO_WARN_THRESHOLD_KB;
        setSyncStatus(overLimit ? 'warn' : 'synced', `已同步 ${nowTimeHm()}`);
        await safeRenderMain();
      } catch (err) {
        setSyncStatus('error', '同步失敗');
        showToast(`已存本機，但雲端同步失敗：${err.message}`, true);
      }
    }
  }

  async function deleteRowById(rowId) {
    if (state.isSubmitting) return;
    if (!window.confirm('確定要刪除這筆帳目嗎？')) return;
    const targetMonth = (state.manualEdit && state.manualEdit.originalMonth) || state.currentMonth;
    const doc = await loadMonthLocal(targetMonth);
    const targetRow = doc.rows.find(r => r.id === rowId);
    const remoteReceiptToDel = targetRow && isValidReceiptPath(targetRow.receiptPath) ? targetRow.receiptPath : '';
    doc.rows = doc.rows.filter(r => r.id !== rowId);
    if (!doc.deletedIds.includes(rowId)) doc.deletedIds.push(rowId);
    doc.updated = Date.now();
    await saveMonthLocal(doc);
    await idbDelete('receipts', rowId).catch(() => {});
    delete state.thumbMap[rowId];

    state.manualEdit = null;
    closeSheet();
    await render();
    showToast('已刪除該筆帳目');

    if (getLedgerToken() && hasValidRepoConfig()) {
      setSyncStatus('syncing', '同步刪除中...');
      Promise.all([
        syncMonth(targetMonth, { pushIfEmpty: true }),
        remoteReceiptToDel ? ghDeleteFile(remoteReceiptToDel, `ledger(receipt): delete ${rowId}.jpg`).catch(() => {}) : Promise.resolve()
      ])
        .then(async () => {
          await checkRepoQuota();
          const overLimit = state.repoSizeKb != null && state.repoSizeKb >= REPO_WARN_THRESHOLD_KB;
          setSyncStatus(overLimit ? 'warn' : 'synced', `已同步 ${nowTimeHm()}`);
        })
        .catch(() => setSyncStatus('error', '同步失敗'));
    }
  }

  /* ==================== 財政部對獎 Bottom Sheet ==================== */
  async function openLotterySheet({ autoSync = false } = {}) {
    const periods = generateRecentPeriods(12);
    if (!periods.includes(state.selectedLotteryPeriod)) {
      state.selectedLotteryPeriod = periods[0];
    }
    const period = state.selectedLotteryPeriod;
    const roc5 = periodToRoc5(period);
    const draw = state.lottery.periods[period] || null;
    const months = periodToMonths(period);

    const invRows = [];
    for (const m of months) {
      const mDoc = await loadMonthLocal(m);
      mDoc.rows.forEach(r => {
        if (r.invoiceNo && extractInvoice8Digits(r.invoiceNo)) invRows.push(r);
      });
    }

    let winCount = 0;
    let totalPrize = 0;
    const evaluated = invRows.map(r => {
      const win = matchInvoicePrize(r.invoiceNo, draw);
      if (win) { winCount++; totalPrize += win.prize; }
      return { row: r, win };
    });
    evaluated.sort((a, b) => ((b.win && b.win.prize) || 0) - ((a.win && a.win.prize) || 0));

    const hasNumbers = Boolean(draw && (draw.special || draw.grand || (draw.first && draw.first.length) || (draw.addSix && draw.addSix.length)));
    const winningEvaluated = evaluated.filter(x => Boolean(x.win));

    const resultsHtml = !invRows.length
      ? `<div class="empty">本期（${esc(months.join('、'))}）尚無含發票號碼的帳目</div>`
      : (!hasNumbers
        ? `<div class="empty">本期共有 ${invRows.length} 張發票，請先於上方解析或輸入開獎號碼並儲存，系統將只顯示中獎發票</div>`
        : (!winningEvaluated.length
          ? `<div class="empty">本期已比對 ${invRows.length} 張發票，目前尚無中獎發票，下期再接再厲！</div>`
          : winningEvaluated.map(({ row: r, win }) => {
            const winDetail = win.matchLen < 8
              ? `${win.name}・${win.name === '增開六獎' ? '3碼' : `末${win.matchLen}碼`} ${win.matchedTail}`
              : `${win.name}・全8碼`;
            const stPill = `<span class="pill pill-win">🏆 ${esc(winDetail)} (${formatMoney(win.prize)})</span>`;
            const bookPill = r.bookType === 'external' ? '<span class="pill pill-external">外帳</span>' : '';
            const ubnPill = r.buyerId ? `<span class="pill pill-ubn">統編 ${esc(r.buyerId)} · 執行業務可領獎</span>` : '';
            const rowStyle = `background:#FDF7FF;${r.hasReceipt ? '' : 'cursor:default;'}`;
            return `
              <div class="row" style="${rowStyle}" ${r.hasReceipt ? `data-action="view-lottery-photo" data-month="${esc(monthFromDate(r.date))}" data-id="${esc(r.id)}"` : ''}>
                <div class="main">
                  <div class="m" style="margin-top:0;">
                    <span class="pill pill-inv">${esc(r.invoiceNo)}</span>
                    ${stPill}
                    ${bookPill}
                    ${ubnPill}
                  </div>
                  <div class="m">
                    <span class="date-txt">${esc(r.date)}</span>
                    <span>· ${esc(r.vendor || r.item || r.category)}</span>
                    <span>· 消費 ${formatMoney(r.amount)}</span>
                  </div>
                </div>
                ${r.hasReceipt ? '<span class="pill pill-neutral"><span class="material-symbols-outlined" style="font-size:15px;">photo_camera</span>查圖</span>' : ''}
              </div>`;
          }).join('')));

    const f1 = draw && draw.first[0] ? draw.first[0] : '';
    const f2 = draw && draw.first[1] ? draw.first[1] : '';
    const f3 = draw && draw.first[2] ? draw.first[2] : '';
    const addSixVal = draw && Array.isArray(draw.addSix) ? draw.addSix.join(', ') : '';

    const bodyHtml = `
      <div class="notice-box">
        💡 <strong>執行業務領獎規則：</strong>所有含發票號碼之紀錄（包含已打統編之執行業務發票）皆<strong>完整納入對獎與獎金計算</strong>；含買方統編時僅加上參考標記。
      </div>

      <div class="card">
        <div class="card-hd">
          <h3><span class="material-symbols-outlined">confirmation_number</span><span>開獎期別與號碼</span></h3>
          <a href="https://www.etax.nat.gov.tw/etw-main/ETW183W2_${esc(roc5)}/" target="_blank" rel="noopener noreferrer" class="btn small">
            <span>前往財政部開獎頁 ↗</span>
          </a>
        </div>

        <div class="lot-rules-bar">
          <span class="pill pill-neutral">特別獎／特獎：全 8 碼</span>
          <span class="pill pill-win">頭獎 8 碼 → 自動對二獎(末7碼)～六獎(末3碼)</span>
          <span class="pill pill-inv">增開六獎：末 3 碼</span>
        </div>

        <label class="f">
          <span>選擇雙月期別（單數月 25 日開獎）</span>
          <select id="lottery-period-select" class="mono">
            ${periods.map(p => `<option value="${esc(p)}" ${p === period ? 'selected' : ''}>${esc(periodDisplayLabel(p))}</option>`).join('')}
          </select>
        </label>

        <!-- 本地智慧解析 ＋ AI 補強／截圖快速填號 -->
        <div style="background:var(--bg-subtle);border:1px solid var(--line-default);border-radius:12px;padding:10px 12px;margin-bottom:12px;">
          <label class="f" style="margin-bottom:8px;">
            <span>✨ 快速解析填號（直接貼上財政部官網開獎表格或新聞文字，免 AI 也可秒拆）</span>
            <textarea id="lottery-ai-text" rows="2" placeholder="直接從財政部網站或新聞複製開獎文字貼在這裡，會自動區分特別獎／特獎／頭獎(含末3~8碼)／增開六獎..."></textarea>
          </label>
          <div class="btns">
            <button type="button" class="btn small teal" data-action="lottery-ai-text">
              <span class="material-symbols-outlined">auto_awesome</span><span>解析開獎文字</span>
            </button>
            <button type="button" class="btn small" data-action="lottery-ai-img">
              <span class="material-symbols-outlined">image_search</span><span>上傳截圖解析</span>
            </button>
          </div>
          <div id="lottery-ai-status" class="notice-box" style="display:none;margin-top:8px;margin-bottom:0;"></div>
        </div>

        <div class="grid2">
          <label class="f"><span>特別獎 (1,000萬 · 全8碼)</span><input type="text" id="lot-special" class="mono" maxlength="8" inputmode="numeric" value="${esc(draw ? (draw.special || '') : '')}" placeholder="8位數字" /></label>
          <label class="f"><span>特獎 (200萬 · 全8碼)</span><input type="text" id="lot-grand" class="mono" maxlength="8" inputmode="numeric" value="${esc(draw ? (draw.grand || '') : '')}" placeholder="8位數字" /></label>
        </div>

        <label class="f">
          <span>頭獎 1 (20萬 · 輸入8碼自動對末3~8碼)</span>
          <input type="text" id="lot-first-1" class="mono" maxlength="8" inputmode="numeric" value="${esc(f1)}" placeholder="8位數字" />
          <div class="lot-tail-hint" id="lot-first-1-hint"></div>
        </label>
        <label class="f">
          <span>頭獎 2 (20萬 · 輸入8碼自動對末3~8碼)</span>
          <input type="text" id="lot-first-2" class="mono" maxlength="8" inputmode="numeric" value="${esc(f2)}" placeholder="8位數字" />
          <div class="lot-tail-hint" id="lot-first-2-hint"></div>
        </label>
        <label class="f">
          <span>頭獎 3 (20萬 · 輸入8碼自動對末3~8碼)</span>
          <input type="text" id="lot-first-3" class="mono" maxlength="8" inputmode="numeric" value="${esc(f3)}" placeholder="8位數字" />
          <div class="lot-tail-hint" id="lot-first-3-hint"></div>
        </label>
        <label class="f">
          <span>增開六獎 (200元 · 3碼，選填；多組請以逗號或空白分隔)</span>
          <input type="text" id="lot-add-six" class="mono" maxlength="40" value="${esc(addSixVal)}" placeholder="若該期有增開六獎才填，例如：123, 456" />
        </label>

        <div class="btns">
          <button type="button" class="btn pri" data-action="lottery-save">
            <span class="material-symbols-outlined">check_circle</span><span>儲存號碼並立即對獎</span>
          </button>
          <button type="button" class="btn small" data-action="copy-action-yml">
            <span class="material-symbols-outlined">content_copy</span><span>複製自動抓號 YAML</span>
          </button>
        </div>
      </div>

      <div class="card" style="margin-bottom:0;">
        <div class="card-hd">
          <h3><span class="material-symbols-outlined">emoji_events</span><span>${esc(periodDisplayLabel(period))} 對獎結果</span></h3>
          <button type="button" class="btn small" data-action="lottery-refresh"><span class="material-symbols-outlined">refresh</span><span>同步重算</span></button>
        </div>
        <div class="lottery-summary">
          <div class="lottery-stat"><span>本期發票張數</span><strong>${invRows.length}</strong></div>
          <div class="lottery-stat"><span>中獎張數</span><strong style="color:var(--color-win);">${winCount}</strong></div>
          <div class="lottery-stat"><span>預估獎金</span><strong style="color:var(--color-income);">${formatMoney(totalPrize)}</strong></div>
        </div>
        ${resultsHtml}
      </div>`;

    openSheet('lottery', '財政部統一發票對獎', bodyHtml, [
      { label: '關閉', fn: closeSheet }
    ]);
    updateLotteryTailHints();

    if (autoSync && getLedgerToken() && hasValidRepoConfig()) {
      Promise.all([
        syncLotteryStore().catch(() => {}),
        ...months.map(m => syncMonth(m).catch(() => {}))
      ]).then(() => {
        if (state.activeSheetName === 'lottery' && state.selectedLotteryPeriod === period && !isEditingLotteryInputs()) {
          openLotterySheet({ autoSync: false });
        }
      });
    }
  }

  async function saveLotteryNumbers() {
    const read8 = id => {
      const el = $(id);
      return el ? el.value.replace(/\D/g, '') : '';
    };
    const special = read8('#lot-special');
    const grand = read8('#lot-grand');
    const rawFirsts = [read8('#lot-first-1'), read8('#lot-first-2'), read8('#lot-first-3')];
    const addSixRaw = ($('#lot-add-six')?.value || '').trim();
    const addSixTokens = addSixRaw ? addSixRaw.split(/[\s,，、;；]+/).filter(Boolean) : [];
    if (addSixTokens.some(t => !/^\d{3}$/.test(t.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))))) {
      return showToast('增開六獎每組須為 3 位數字（多組以逗號或空白分隔）', true);
    }
    const addSix = parseAddSixInput(addSixRaw);

    if (rawFirsts.some(s => s && s.length !== 8)) {
      return showToast('頭獎號碼每組均須為完整的 8 位數字（系統將自動對末 3～8 碼）', true);
    }
    if ((special && special.length !== 8) || (grand && grand.length !== 8)) {
      return showToast('特別獎與特獎必須為完整的 8 位數字', true);
    }
    const first = rawFirsts.filter(s => s.length === 8);
    if (!special && !grand && first.length === 0 && addSix.length === 0) {
      return showToast('請至少輸入一組有效開獎號碼', true);
    }

    const period = state.selectedLotteryPeriod;
    state.lottery.periods[period] = {
      period,
      rocPeriod: periodToRoc5(period),
      special,
      grand,
      first,
      addSix,
      updatedAt: Date.now()
    };
    state.lottery.updated = Date.now();
    await idbPut('meta', { key: 'lottery', value: state.lottery });
    await openLotterySheet();
    showToast('已儲存本期開獎號碼並完成對獎！');

    if (getLedgerToken() && hasValidRepoConfig()) {
      syncLotteryStore().catch(() => {});
    }
  }

  /* ==================== 分類與帳戶編修 Bottom Sheet ==================== */
  async function persistConfigAndSync() {
    state.config.updated = Date.now();
    await idbPut('meta', { key: 'config', value: state.config });
    await render();
    if (state.activeSheetName === 'categories') openCategorySheet();
    if (getLedgerToken() && hasValidRepoConfig()) {
      syncConfig().catch(() => {});
    }
  }

  function openCategorySheet({ returnTo = state.categoryReturnTo } = {}) {
    state.categoryReturnTo = returnTo || '';
    const list = state.manageCatType === 'income' ? state.config.incomeCategories : state.config.expenseCategories;
    const finishCatSheet = () => {
      if (state.categoryReturnTo === 'manual' && state.manualEdit) {
        state.categoryReturnTo = '';
        drawManualEditSheet();
      } else {
        closeSheet();
      }
    };
    const bodyHtml = `
      <div class="notice-box">
        💡 <strong>內外帳預設規則：</strong>所有帳務皆計入內帳；點擊分類旁的<strong>「預設外帳／預設內帳」</strong>膠囊，即可隨時調整該分類記帳時是否自動勾選「計入外帳」（設定將同步至雲端）。
      </div>

      <div class="card">
        <div class="card-hd">
          <h3><span class="material-symbols-outlined">label</span><span>分類標籤與預設帳別</span></h3>
          <div class="book-pills">
            <button type="button" class="${state.manageCatType === 'expense' ? 'on' : ''}" data-action="cat-type-switch" data-type="expense">支出分類</button>
            <button type="button" class="${state.manageCatType === 'income' ? 'on' : ''}" data-action="cat-type-switch" data-type="income">收入分類</button>
          </div>
        </div>
        <div style="display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap;align-items:center;">
          <input type="text" id="new-category-input" class="search-input" style="padding-left:14px;flex:1;min-width:160px;" placeholder="輸入新分類名稱，例如：差旅費" maxlength="30" />
          <button type="button" class="cat-book-btn ${state.newCatIsExternal ? 'is-ext' : ''}" data-action="new-cat-toggle-ext" title="設定此新增分類記帳時是否預設勾選外帳">
            ${state.newCatIsExternal ? '預設外帳' : '預設內帳'}
          </button>
          <button type="button" class="btn pri small" data-action="cat-add">新增</button>
        </div>
        <div class="cat-manage-list">
          ${list.map((cat, idx) => {
            const isExt = isCategoryDefaultExternal(cat);
            return `
              <div class="cat-manage-item">
                <div class="cat-manage-left">
                  ${catPillHtml(cat)}
                  <button type="button" class="cat-book-btn ${isExt ? 'is-ext' : ''}" data-action="cat-toggle-ext" data-cat="${esc(cat)}" title="點擊切換此分類預設是否計入外帳">
                    ${isExt ? '預設外帳' : '預設內帳'}
                  </button>
                </div>
                <div class="btns" style="gap:4px;">
                  <button type="button" class="btn small" data-action="cat-up" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
                  <button type="button" class="btn small" data-action="cat-down" data-idx="${idx}" ${idx === list.length - 1 ? 'disabled' : ''}>↓</button>
                  <button type="button" class="btn small" data-action="cat-rename" data-idx="${idx}">改名</button>
                  <button type="button" class="btn small danger" data-action="cat-del" data-idx="${idx}" ${list.length <= 1 ? 'disabled' : ''}>刪除</button>
                </div>
              </div>`;
          }).join('')}
        </div>
      </div>

      <div class="card" style="margin-bottom:0;">
        <div class="card-hd">
          <h3><span class="material-symbols-outlined">credit_card</span><span>付款／入帳帳戶</span></h3>
        </div>
        <div style="display:flex;gap:8px;margin-bottom:10px;">
          <input type="text" id="new-account-input" class="search-input" style="padding-left:14px;" placeholder="新增帳戶，例如：玉山信用卡、Line Pay" maxlength="30" />
          <button type="button" class="btn" data-action="acc-add">新增</button>
        </div>
        <div class="chip-group">
          ${state.config.accounts.map((acc, idx) => `
            <span class="pill pill-neutral" style="padding:5px 11px;font-size:13px;">
              ${esc(acc)}
              ${state.config.accounts.length > 1 ? `<button type="button" data-action="acc-del" data-idx="${idx}" style="border:0;background:transparent;color:var(--color-expense);font-weight:700;padding:0 0 0 4px;" aria-label="刪除帳戶">×</button>` : ''}
            </span>`).join('')}
        </div>
      </div>`;

    openSheet('categories', '分類與帳戶編修', bodyHtml, [
      { label: state.categoryReturnTo === 'manual' ? '完成並返回編輯' : '完成', cls: 'pri', fn: finishCatSheet }
    ], { keepManualEdit: state.categoryReturnTo === 'manual', onClose: finishCatSheet });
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
      if (arr.includes(nextName)) return showToast('已有相同名稱的分類', true);
      arr[idx] = nextName;
      // 同步更新外帳預設清單、篩選條件與正在編輯中的暫存分類
      const extIdx = state.config.externalCategories.indexOf(oldName);
      if (extIdx >= 0) state.config.externalCategories[extIdx] = nextName;
      if (state.categoryFilter === oldName) state.categoryFilter = nextName;
      if (state.manualEdit && state.manualEdit.category === oldName) state.manualEdit.category = nextName;

      const rangeInfo = getRangeInfo(state.currentMonth, state.rangeMode);
      const changedMonths = [];
      if (window.confirm(`是否一併將目前檢視區間（${rangeInfo.label}）原本分類為「${oldName}」的帳目更新為「${nextName}」？`)) {
        for (const m of rangeInfo.months) {
          const doc = await loadMonthLocal(m);
          let changed = false;
          doc.rows.forEach(r => {
            if (r.category === oldName) { r.category = nextName; r.updatedAt = Date.now(); changed = true; }
          });
          if (changed) {
            doc.updated = Date.now();
            await saveMonthLocal(doc);
            changedMonths.push(m);
          }
        }
      }
      await persistConfigAndSync();
      showToast(`已將「${oldName}」改名為「${nextName}」`);
      // 序列同步異動月份，避免 1 年模式同時發送過多請求觸發 GitHub 次級速率限制
      if (changedMonths.length && getLedgerToken() && hasValidRepoConfig()) {
        setSyncStatus('syncing', `同步 ${changedMonths.length} 個月分類改名...`);
        (async () => {
          try {
            for (const m of changedMonths) {
              await syncMonth(m, { pushIfEmpty: true });
              state.syncedMonths.add(m);
            }
            const overLimit = state.repoSizeKb != null && state.repoSizeKb >= REPO_WARN_THRESHOLD_KB;
            setSyncStatus(overLimit ? 'warn' : 'synced', `已同步 ${nowTimeHm()}`);
          } catch (_) {
            setSyncStatus('error', '部分月份分類改名同步失敗');
          }
        })();
      }
    } else if (action === 'cat-del') {
      if (arr.length <= 1) return;
      const target = arr[idx];
      if (!window.confirm(`確定要刪除分類「${target}」嗎？（既有歷史紀錄文字仍會保留）`)) return;
      arr.splice(idx, 1);
      state.config.externalCategories = state.config.externalCategories.filter(c => c !== target);
      await persistConfigAndSync();
      showToast(`已刪除分類「${target}」`);
    }
  }

  /* ==================== 雲端同步與備份設定 Bottom Sheet ==================== */
  function renderSettingsVaultNoticeHtml() {
    const hasGemini = Boolean(getGeminiKey());
    const tokenSrc = getLedgerTokenSource();
    const tokenHtml = tokenSrc === VAULT_LEDGER_TOKEN
      ? '<span style="color:var(--color-income);font-weight:700;">✅ 已設定（專屬 github_ledger_token）</span>'
      : (tokenSrc === VAULT_SYNC_TOKEN
        ? '<span style="color:var(--color-income);font-weight:700;">✅ 已設定（自動沿用 github_sync_token）</span>'
        : '<span style="color:var(--color-expense);font-weight:700;">❌ 尚未設定</span>');
    return `
      <div><strong>🔑 首頁 BYOK 金鑰保險箱連動狀態：</strong></div>
      <div>• GitHub 同步 Token：${tokenHtml}</div>
      <div>• <code>gemini_api_key</code>：${hasGemini ? '<span style="color:var(--color-income);font-weight:700;">✅ 已設定</span>' : '<span style="color:var(--color-warn);font-weight:700;">⚠️ 尚未設定（仍可手動與 QR 掃描）</span>'}</div>
      <div style="margin-top:8px;">
        <a href="../" class="btn small" data-vault-trigger>開啟金鑰保險箱 (BYOK)</a>
      </div>`;
  }

  function renderSettingsQuotaHtml() {
    const mb = state.repoSizeKb != null ? (state.repoSizeKb / 1024) : null;
    const pct = state.repoSizeKb != null ? Math.min(100, Math.round((state.repoSizeKb / REPO_WARN_THRESHOLD_KB) * 100)) : 0;
    const barCls = state.repoSizeKb != null && state.repoSizeKb >= REPO_WARN_THRESHOLD_KB ? 'is-danger' : (pct >= 80 ? 'is-warn' : '');
    return `
      <div style="display:flex;justify-content:space-between;font-size:12.5px;font-weight:700;gap:8px;flex-wrap:wrap;">
        <span>私有 Repo 使用空間（超過 500 MB 自動提醒開新 Repo）</span>
        <span style="font-family:var(--font-mono);">${mb != null ? `${mb.toFixed(1)} MB / 500 MB (${pct}%)` : '尚未偵測'}</span>
      </div>
      <div class="quota-bar-track"><div class="quota-bar-fill ${barCls}" style="width:${pct}%"></div></div>
      <div class="muted" style="font-size:11.5px;">憑證照片壓縮為長邊 <code>1280px</code>、JPEG <code>0.8</code>，獨立存放於 <code>ledger/YYYY/receipts/</code> 不影響月帳 JSON 速度。</div>`;
  }

  // 僅局部更新設定抽屜中的金鑰狀態與容量條，絕不覆蓋使用者正在編輯中的表單輸入框
  function refreshSettingsSheetDynamicParts() {
    const noticeEl = $('#settings-vault-notice');
    if (noticeEl) noticeEl.innerHTML = renderSettingsVaultNoticeHtml();
    const quotaEl = $('#settings-quota-meter');
    if (quotaEl) quotaEl.innerHTML = renderSettingsQuotaHtml();
  }

  function openSyncSettingsSheet() {
    const bodyHtml = `
      <div id="settings-vault-notice" class="notice-box">
        ${renderSettingsVaultNoticeHtml()}
      </div>

      <div class="card">
        <div class="card-hd">
          <h3><span class="material-symbols-outlined">cloud_done</span><span>私有 Repo 同步設定</span></h3>
        </div>
        <div class="grid2">
          <label class="f"><span>GitHub Owner</span><input type="text" id="cfg-owner" class="mono" value="${esc(state.syncSettings.owner)}" /></label>
          <label class="f"><span>Private Repo 名稱</span><input type="text" id="cfg-repo" class="mono" value="${esc(state.syncSettings.repo)}" /></label>
          <label class="f"><span>Branch 分支</span><input type="text" id="cfg-branch" class="mono" value="${esc(state.syncSettings.branch)}" /></label>
          <div class="f" style="display:flex;flex-direction:column;justify-content:flex-end;">
            <span style="font-size:12px;color:var(--ink-secondary);font-weight:700;margin-bottom:4px;">預設內／外帳規則</span>
            <button type="button" class="btn small" data-action="open-categories" style="height:41px;">
              <span class="material-symbols-outlined">label</span><span>至分類編修調整各標籤</span>
            </button>
          </div>
        </div>

        <div id="settings-quota-meter" class="quota-meter">
          ${renderSettingsQuotaHtml()}
        </div>
      </div>

      <div class="card" style="margin-bottom:0;">
        <div class="card-hd">
          <h3><span class="material-symbols-outlined">backup</span><span>本機 JSON 完整備份／還原</span></h3>
        </div>
        <div class="btns">
          <button type="button" class="btn small" data-action="backup-json"><span class="material-symbols-outlined">file_download</span><span>下載本機 JSON 備份</span></button>
          <button type="button" class="btn small" data-action="restore-json"><span class="material-symbols-outlined">file_upload</span><span>匯入 JSON 還原</span></button>
        </div>
      </div>`;

    openSheet('settings', '雲端同步與容量監控', bodyHtml, [
      { label: '關閉', fn: closeSheet },
      { label: '儲存並連線測試', icon: 'cloud_sync', cls: 'pri', fn: saveSyncSettings }
    ]);
  }

  async function saveSyncSettings() {
    const owner = ($('#cfg-owner')?.value || '').trim();
    const repo = ($('#cfg-repo')?.value || '').trim();
    const branch = ($('#cfg-branch')?.value || '').trim() || 'main';

    if (!isValidGithubSegment(owner) || !isValidGithubSegment(repo) || !isValidBranch(branch)) {
      return showToast('Owner、Repo 或 Branch 格式無效，僅允許英數字、底線、連字號與點', true);
    }

    state.syncSettings = { owner, repo, branch, defaultBook: 'internal' };
    state.repoSizeKb = null;
    state.syncedMonths.clear();
    await idbPut('meta', { key: 'syncSettings', value: state.syncSettings });
    showToast('已儲存同步設定，開始連線測試...');
    await syncAllNow();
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
      await render();
      showToast('已成功匯入並合併本機 JSON 備份！');
    } catch (err) {
      showToast(`還原失敗：${err.message}`, true);
    }
  }

  /* ==================== 全域頂層事件委派（零 inline onclick） ==================== */
  function bindEvents() {
    // 頂部 Gemini 模型選單（集中式 SuGeminiModels 渲染、舊模型自動遷移與跨分頁記憶）
    const modelSel = $('#model-select');
    let modelBinding = null;
    if (modelSel && GEMINI_REG && GEMINI_REG.bindSelect) {
      modelBinding = GEMINI_REG.bindSelect(modelSel, MODEL_STORAGE_KEY, {
        fallback: DEFAULT_GEMINI_MODEL
      });
    } else if (modelSel) {
      const savedModel = safeLocalGet(MODEL_STORAGE_KEY);
      if (savedModel && Array.from(modelSel.options).some(o => o.value === savedModel)) {
        modelSel.value = savedModel;
      }
      modelSel.addEventListener('change', () => {
        safeLocalSet(MODEL_STORAGE_KEY, modelSel.value);
      });
    }

    // 主畫面事件委派
    $('#app').addEventListener('click', async ev => {
      // 優先攔截點擊明細左側縮圖看原圖，避免觸發整列編輯
      const photoEl = ev.target.closest('[data-action="view-row-photo"]');
      if (photoEl) {
        ev.stopPropagation();
        openLightboxForRow(photoEl.dataset.month || state.currentMonth, photoEl.dataset.id);
        return;
      }
      const target = ev.target.closest('[data-action]');
      if (!target) return;
      const act = target.dataset.action;

      switch (act) {
        case 'prev-range':
        case 'next-range': {
          const curInfo = getRangeInfo(state.currentMonth, state.rangeMode);
          const dir = act === 'prev-range' ? -1 : 1;
          const baseAnchor = curInfo.months[0] || state.currentMonth;
          state.currentMonth = shiftMonth(baseAnchor, dir * curInfo.stepMonths);
          await render();
          const nextInfo = getRangeInfo(state.currentMonth, state.rangeMode);
          syncMonthsInBackground(nextInfo.months);
          break;
        }
        case 'set-range-mode': {
          const nextMode = normalizeRangeMode(target.dataset.mode);
          if (nextMode !== state.rangeMode) {
            state.rangeMode = nextMode;
            safeLocalSet(RANGE_MODE_KEY, nextMode);
            await render();
            const nextInfo = getRangeInfo(state.currentMonth, state.rangeMode);
            syncMonthsInBackground(nextInfo.months);
          }
          break;
        }
        case 'set-book-filter':
          state.bookFilter = target.dataset.book === 'external' ? 'external' : 'all';
          await render();
          break;
        case 'set-cat-filter':
          state.categoryFilter = target.dataset.cat || '';
          await render();
          break;
        case 'toggle-cat-filter': {
          const cat = target.dataset.cat || '';
          state.categoryFilter = state.categoryFilter === cat ? '' : cat;
          await render();
          break;
        }
        case 'sync-now':
          state.syncedMonths.clear();
          syncAllNow();
          break;
        case 'open-capture':
          openCaptureSheet();
          break;
        case 'open-manual-add':
          openManualEditSheet(null);
          break;
        case 'edit-row':
          openManualEditSheet(target.dataset.id, target.dataset.month || state.currentMonth);
          break;
        case 'export-excel':
          exportCurrentRangeExcel();
          break;
        case 'toggle-export-photos':
          state.exportIncludePhotos = !state.exportIncludePhotos;
          safeLocalSet(EXPORT_PHOTOS_KEY, state.exportIncludePhotos ? '1' : '0');
          await render();
          break;
        case 'open-lottery':
          openLotterySheet({ autoSync: true });
          break;
        case 'open-categories':
          if (state.activeSheetName === 'manual' && state.manualEdit) {
            syncManualInputsToState();
            openCategorySheet({ returnTo: 'manual' });
          } else {
            openCategorySheet({ returnTo: '' });
          }
          break;
        case 'open-sync-settings':
          openSyncSettingsSheet();
          break;
      }
    });

    // 主畫面搜尋欄（只局部刷新清單，絕不打斷輸入焦點與中文組字）
    $('#app').addEventListener('input', ev => {
      if (ev.target && ev.target.id === 'main-search-input') {
        state.searchQuery = ev.target.value;
        renderListOnly();
      }
    });

    // Bottom Sheet 抽屜統一事件委派
    $('#sheetRoot').addEventListener('click', async ev => {
      const sheetEl = $('#sheet');
      if (ev.target === sheetEl && !state.activeSheetOpts.modal) {
        if (typeof state.activeSheetOpts.onClose === 'function') state.activeSheetOpts.onClose();
        else closeSheet();
        return;
      }
      const target = ev.target.closest('[data-action]');
      if (!target) return;
      const act = target.dataset.action;

      switch (act) {
        case 'close-sheet':
          if (typeof state.activeSheetOpts.onClose === 'function') state.activeSheetOpts.onClose();
          else closeSheet();
          break;
        case 'sheet-action': {
          const fnObj = state.activeSheetActions[Number(target.dataset.idx)];
          if (fnObj && typeof fnObj.fn === 'function') fnObj.fn();
          break;
        }
        // 批次相片盤
        case 'trigger-cam':
          $('#camInput').click();
          break;
        case 'trigger-lib':
          $('#libInput').click();
          break;
        case 'remove-tray': {
          const idx = Number(target.dataset.idx);
          if (Number.isInteger(idx) && idx >= 0 && idx < state.tray.length) {
            state.tray.splice(idx, 1);
            drawCaptureSheet();
          }
          break;
        }
        // 批次辨識核對卡
        case 'view-review-img': {
          const c = state.reviewCards.find(x => x.id === target.dataset.id);
          if (c) openLightbox(c.fullDataUrl, `照片 ${c.photoIdx} 憑證原圖`);
          break;
        }
        case 'drop-review-card': {
          syncReviewCardInputs();
          const id = target.dataset.id;
          state.reviewCards = state.reviewCards.filter(x => x.id !== id);
          if (!state.reviewCards.length) { closeSheet(); return; }
          const cardEl = document.querySelector(`.rcard[data-card-id="${CSS.escape(id)}"]`);
          if (cardEl) { cardEl.remove(); updateReviewChrome(); }
          else drawReviewSheet();
          break;
        }
        case 'rcard-seg': {
          syncReviewCardInputs();
          const c = state.reviewCards.find(x => x.id === target.dataset.id);
          if (!c || !c.data) break;
          c.data[target.dataset.field] = target.dataset.val;
          if (target.dataset.field === 'bookType') {
            c.data.bookTypeManualOverride = true;
          }
          if (target.dataset.field === 'type') {
            const list = c.data.type === 'income' ? state.config.incomeCategories : state.config.expenseCategories;
            if (!list.includes(c.data.category)) c.data.category = list[0] || '其他';
            if (!c.data.bookTypeManualOverride) {
              c.data.bookType = (isCategoryDefaultExternal(c.data.category) || Boolean(normalizeUbn(c.data.buyerId)))
                ? 'external'
                : 'internal';
            }
          }
          replaceReviewCardDom(c.id, [c]);
          break;
        }
        // 手動新增 / 單筆編輯抽屜
        case 'manual-seg': {
          if (!state.manualEdit) break;
          syncManualInputsToState();
          state.manualEdit[target.dataset.field] = target.dataset.val;
          if (target.dataset.field === 'bookType') {
            state.manualEdit.bookTypeManualOverride = true;
          }
          if (target.dataset.field === 'type') {
            const list = state.manualEdit.type === 'income' ? state.config.incomeCategories : state.config.expenseCategories;
            if (!list.includes(state.manualEdit.category)) {
              state.manualEdit.category = list[0] || '其他';
              if (!state.manualEdit.isEdit && !state.manualEdit.bookTypeManualOverride) {
                state.manualEdit.bookType = (isCategoryDefaultExternal(state.manualEdit.category) || Boolean(normalizeUbn(state.manualEdit.buyerId)))
                  ? 'external'
                  : 'internal';
              }
            }
          }
          drawManualEditSheet();
          break;
        }
        case 'manual-pick-cat': {
          if (!state.manualEdit) break;
          syncManualInputsToState();
          state.manualEdit.category = target.dataset.cat;
          if (!state.manualEdit.isEdit && !state.manualEdit.bookTypeManualOverride) {
            state.manualEdit.bookType = (isCategoryDefaultExternal(state.manualEdit.category) || Boolean(normalizeUbn(state.manualEdit.buyerId)))
              ? 'external'
              : 'internal';
          }
          drawManualEditSheet();
          break;
        }
        case 'manual-cam':
          $('#singleReceiptCamInput').click();
          break;
        case 'manual-lib':
          $('#singleReceiptLibInput').click();
          break;
        case 'manual-clear-photo':
          if (!state.manualEdit) break;
          syncManualInputsToState();
          state.manualEdit.fullDataUrl = '';
          state.manualEdit.thumbDataUrl = '';
          state.manualEdit.receiptPath = '';
          state.manualEdit.hasReceipt = false;
          state.manualEdit.qrResult = null;
          drawManualEditSheet();
          break;
        case 'manual-view-photo':
          if (!state.manualEdit) break;
          if (safeDataUrl(state.manualEdit.fullDataUrl)) {
            openLightbox(state.manualEdit.fullDataUrl, '憑證原圖（1280px · Q0.8）');
          } else if (state.manualEdit.rowId) {
            openLightboxForRow(state.manualEdit.originalMonth || state.currentMonth, state.manualEdit.rowId);
          }
          break;
        case 'manual-run-ai':
          runAiOnManualSheet();
          break;
        case 'open-categories':
          if (state.activeSheetName === 'manual' && state.manualEdit) {
            syncManualInputsToState();
            openCategorySheet({ returnTo: 'manual' });
          } else {
            openCategorySheet({ returnTo: '' });
          }
          break;
        // 財政部對獎抽屜
        case 'lottery-ai-text': {
          const txt = ($('#lottery-ai-text')?.value || '').trim();
          if (!txt) return showToast('請先貼上財政部開獎文字', true);
          parseLotteryTextSmart(txt);
          break;
        }
        case 'lottery-ai-img':
          $('#lotteryImgInput').click();
          break;
        case 'lottery-save':
          saveLotteryNumbers();
          break;
        case 'lottery-refresh':
          await openLotterySheet({ autoSync: true });
          showToast('已同步並重新比對本期發票！');
          break;
        case 'view-lottery-photo':
          openLightboxForRow(target.dataset.month, target.dataset.id);
          break;
        case 'copy-action-yml':
          try {
            const res = await fetch('./github-action-template/fetch-invoice-lottery.yml');
            if (!res.ok) throw new Error('無法讀取範本檔案');
            await navigator.clipboard.writeText(await res.text());
            showToast('已複製 fetch-invoice-lottery.yml 到剪貼簿！');
          } catch (err) {
            showToast(`複製失敗：${err.message}`, true);
          }
          break;
        // 分類與帳戶管理抽屜
        case 'cat-type-switch':
          state.manageCatType = target.dataset.type === 'income' ? 'income' : 'expense';
          openCategorySheet();
          break;
        case 'new-cat-toggle-ext': {
          const draftName = $('#new-category-input')?.value || '';
          state.newCatIsExternal = !state.newCatIsExternal;
          openCategorySheet();
          const newInp = $('#new-category-input');
          if (newInp && draftName) newInp.value = draftName;
          break;
        }
        case 'cat-toggle-ext': {
          const catName = target.dataset.cat || '';
          if (!catName) break;
          const idxExt = state.config.externalCategories.indexOf(catName);
          if (idxExt >= 0) {
            state.config.externalCategories.splice(idxExt, 1);
            showToast(`「${catName}」已設為預設內帳`);
          } else {
            state.config.externalCategories.push(catName);
            showToast(`「${catName}」已設為預設外帳`);
          }
          await persistConfigAndSync();
          break;
        }
        case 'cat-add': {
          const inp = $('#new-category-input');
          const val = (inp?.value || '').trim().slice(0, 30);
          if (!val) return;
          const key = state.manageCatType === 'income' ? 'incomeCategories' : 'expenseCategories';
          if (state.config[key].includes(val)) return showToast('該分類名稱已存在', true);
          state.config[key].push(val);
          if (state.newCatIsExternal && !state.config.externalCategories.includes(val)) {
            state.config.externalCategories.push(val);
          }
          state.newCatIsExternal = false;
          await persistConfigAndSync();
          showToast(`已新增分類「${val}」`);
          break;
        }
        case 'cat-up':
        case 'cat-down':
        case 'cat-rename':
        case 'cat-del':
          handleCategoryAction(act, Number(target.dataset.idx));
          break;
        case 'acc-add': {
          const inp = $('#new-account-input');
          const val = (inp?.value || '').trim().slice(0, 30);
          if (!val) return;
          if (state.config.accounts.includes(val)) return showToast('該帳戶名稱已存在', true);
          state.config.accounts.push(val);
          await persistConfigAndSync();
          showToast(`已新增帳戶「${val}」`);
          break;
        }
        case 'acc-del': {
          const idx = Number(target.dataset.idx);
          if (state.config.accounts.length <= 1) return;
          state.config.accounts.splice(idx, 1);
          await persistConfigAndSync();
          showToast('已刪除該帳戶');
          break;
        }
        // 本機備份與還原
        case 'backup-json':
          downloadLocalJsonBackup();
          break;
        case 'restore-json':
          $('#restoreJsonInput').click();
          break;
      }
    });

    // 抽屜內下拉選單與輸入變更事件（對獎期別切換、換分類／填統編自動套用內外帳規則）
    $('#sheetRoot').addEventListener('change', ev => {
      if (ev.target && ev.target.id === 'lottery-period-select') {
        state.selectedLotteryPeriod = ev.target.value;
        openLotterySheet({ autoSync: true });
      }
      if (ev.target && ev.target.id === 'm-buyer' && state.manualEdit && !state.manualEdit.isEdit && !state.manualEdit.bookTypeManualOverride) {
        if (normalizeUbn(ev.target.value) && state.manualEdit.bookType !== 'external') {
          syncManualInputsToState();
          state.manualEdit.bookType = 'external';
          drawManualEditSheet();
        }
      }
      if (ev.target && (ev.target.dataset.k === 'category' || ev.target.dataset.k === 'buyerId')) {
        const cardEl = ev.target.closest('.rcard[data-card-id]');
        if (cardEl) {
          const c = state.reviewCards.find(x => x.id === cardEl.dataset.cardId);
          if (c && c.data && !c.data.bookTypeManualOverride) {
            syncReviewCardInputs();
            const wantExt = isCategoryDefaultExternal(c.data.category) || Boolean(normalizeUbn(c.data.buyerId));
            const nextBook = wantExt ? 'external' : 'internal';
            if (c.data.bookType !== nextBook) {
              c.data.bookType = nextBook;
              replaceReviewCardDom(c.id, [c]);
            }
          }
        }
      }
    });

    // 抽屜內輸入事件：頭獎欄位輸入時即時刷新末 3 碼提示
    $('#sheetRoot').addEventListener('input', ev => {
      if (ev.target && /^lot-first-[123]$/.test(ev.target.id || '')) {
        updateLotteryTailHints();
      }
    });

    // Lightbox 關閉
    $('#lightboxRoot').addEventListener('click', ev => {
      if (ev.target.closest('[data-action="close-lightbox"]')) closeLightbox();
    });

    // ESC 鍵關閉 Lightbox 或非鎖定抽屜（優先走 onClose 保護暫存狀態）
    document.addEventListener('keydown', ev => {
      if (ev.key === 'Escape') {
        if ($('#lightbox')) closeLightbox();
        else if ($('#sheet') && !state.activeSheetOpts.modal) {
          if (typeof state.activeSheetOpts.onClose === 'function') state.activeSheetOpts.onClose();
          else closeSheet();
        }
      }
    });

    // 檔案輸入框事件（均於觸發後清空 value 支援重複選圖）
    $('#camInput').addEventListener('change', ev => {
      const files = Array.from(ev.target.files || []);
      ev.target.value = '';
      if (files.length) addFilesToTray(files);
    });
    $('#libInput').addEventListener('change', ev => {
      const files = Array.from(ev.target.files || []);
      ev.target.value = '';
      if (files.length) addFilesToTray(files);
    });
    $('#singleReceiptCamInput').addEventListener('change', ev => {
      const f = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (f) handleManualPhotoSelected(f);
    });
    $('#singleReceiptLibInput').addEventListener('change', ev => {
      const f = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (f) handleManualPhotoSelected(f);
    });
    $('#lotteryImgInput').addEventListener('change', async ev => {
      const f = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (!f) return;
      try {
        const res = await prepReceiptImage(f, { maxEdge: 1400, quality: 0.8, scanQr: false });
        await parseLotteryWithGemini('', res.fullDataUrl);
      } catch (err) {
        showToast(`截圖讀取失敗：${err.message}`, true);
      }
    });
    $('#restoreJsonInput').addEventListener('change', ev => {
      const f = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (f) handleRestoreJsonFile(f);
    });

    // 跨分頁即時監聽首頁 SuVault 金鑰變更與視窗切回刷新
    let lastKnownToken = getLedgerToken() || '';
    const refreshVaultLinkState = () => {
      refreshVaultBadge();
      const currentToken = getLedgerToken() || '';
      if (state.activeSheetName === 'settings') refreshSettingsSheetDynamicParts();
      if (currentToken && currentToken !== lastKnownToken && hasValidRepoConfig()) {
        syncAllNow({ quiet: true });
      } else if (!currentToken && lastKnownToken) {
        setSyncStatus('idle', '本機模式（尚未設定 Token）');
      }
      lastKnownToken = currentToken;
    };
    window.addEventListener('storage', ev => {
      if (!ev.key || ev.key.startsWith('su_toolbox_vault_') || ev.key === 'gemini_api_key') {
        refreshVaultLinkState();
      }
      if (modelBinding && (!ev.key || ev.key === MODEL_STORAGE_KEY)) {
        modelBinding.syncFromStorage();
      }
    });
    window.addEventListener('focus', refreshVaultLinkState);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') refreshVaultLinkState();
    });
  }

  /* ==================== 啟動初始化 ==================== */
  async function init() {
    refreshVaultBadge();
    bindEvents();
    await render();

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
      // 載入本機憑證 240px 縮圖索引以供明細即時顯示
      const allReceipts = await idbGetAll('receipts');
      for (const rec of allReceipts) {
        if (rec && rec.id) {
          if (safeDataUrl(rec.thumb)) {
            state.thumbMap[rec.id] = rec.thumb;
          } else if (safeDataUrl(rec.dataUrl)) {
            const t = await createThumbFromDataUrl(rec.dataUrl);
            if (t) state.thumbMap[rec.id] = t;
          }
        }
      }

      await render();

      if (navigator.storage && navigator.storage.persist) {
        navigator.storage.persist().catch(() => {});
      }
      if (getLedgerToken() && hasValidRepoConfig()) {
        syncAllNow({ quiet: true });
      } else {
        setSyncStatus('idle', '本機模式（尚未設定 Token）');
      }
    } catch (err) {
      console.error('Init failed:', err);
      setSyncStatus('error', '本機資料庫異常');
      showToast('本機資料庫初始化失敗，請確認瀏覽器未停用 IndexedDB', true);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
