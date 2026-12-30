/**
 * 蘇的工具箱 (SU's TOOLBOX) — 日文歌詞對讀簿 BYOK 平台層 (byok-shim.js v1.5.0)
 * ------------------------------------------------------------------------
 * 功能與資安原則：
 * 1. 金鑰完全透過首頁集中式保險箱 (window.SuVault) 讀取，子頁面零明文金鑰輸入框：
 *    - gemini_api_key：呼叫 Google Gemini REST API（HTTP Header x-goog-api-key）
 *    - github_sync_token：讀寫個人 Private Repo（預設 chipa-su/lyrics-data）
 * 2. 自動清理舊版 localStorage / sessionStorage 獨立金鑰 (lyricbook.byok.ak / gh)。
 * 3. 遠端 JSON 快取採 Object.create(null) 防原型鏈污染，並經 __lbSanitizeSong 清洗。
 * 4. Gemini 呼叫自動濾除思考模型 thought 段落，並內建 429/503 指數退避重試機制。
 */
(function () {
  'use strict';

  const P = 'lyricbook.byok.';
  const MODEL_SCHEMA_VER = 2; // v2：歌詞翻譯解析預設採進階模型 (gemini-4-neon)，查單字造句採快速主力 (gemini-helium)
  const GEMINI_REG = window.SuGeminiModels;
  const DEFAULT_MAIN_MODEL = (GEMINI_REG && GEMINI_REG.DEFAULTS && GEMINI_REG.DEFAULTS.lyricMain) || 'gemini-4-neon';
  const DEFAULT_QUICK_MODEL = (GEMINI_REG && GEMINI_REG.DEFAULTS && GEMINI_REG.DEFAULTS.lyricQuick) || 'gemini-helium';
  const ALLOWED_MODELS = (GEMINI_REG && GEMINI_REG.getModels)
    ? GEMINI_REG.getModels()
    : [
        { id: 'gemini-helium', label: 'Gemini Helium（最新主力・取代 Hydrogen・含免費層級）' },
        { id: 'gemini-4-neon', label: 'Gemini 4 Neon（進階深度推理・推薦用於歌詞翻譯解析・付費層級）' },
        { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon（旗艦重度推理・最高精度・付費層級）' },
        { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash（均衡高速・取代 2.5 Pro・含免費層級）' },
        { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite（極速輕量・取代 2.5 Flash・含免費層級）' }
      ];
  const VALID_MODEL_IDS = new Set(ALLOWED_MODELS.map(m => m.id));
  const SAFE_GH_NAME = /^(?!\.{1,2}$)[A-Za-z0-9_.-]{1,100}$/;
  const SAFE_GH_BRANCH = /^(?!\.{1,2}$)[A-Za-z0-9_./-]{1,100}$/;

  const ls = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
    del(k) { try { localStorage.removeItem(k); } catch {} }
  };
  const ss = {
    del(k) { try { sessionStorage.removeItem(k); } catch {} }
  };

  // 自動清理舊版子頁面遺留之明文金鑰，徹底落實首頁保險箱集中管理
  ['ak', 'gh'].forEach(k => { ls.del(P + k); ss.del(P + k); });

  const DEF = {
    model: DEFAULT_MAIN_MODEL,
    quickModel: DEFAULT_QUICK_MODEL,
    owner: 'chipa-su',
    repo: 'lyrics-data',
    branch: 'main',
    dir: 'lyricbook'
  };

  function cleanDir(d) {
    return String(d || '')
      .split('/')
      .map(x => x.trim())
      .filter(x => x && x !== '.' && x !== '..' && !x.includes('\\') && !x.includes(':'))
      .join('/');
  }

  function cleanModel(m, fallback) {
    if (GEMINI_REG && GEMINI_REG.resolve) {
      return GEMINI_REG.resolve(m, fallback);
    }
    const v = String(m || '').trim();
    return VALID_MODEL_IDS.has(v) ? v : fallback;
  }

  function loadCfg() {
    const parsed = ls.get(P + 'cfg');
    const raw = (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    const owner = SAFE_GH_NAME.test(raw.owner || '') ? String(raw.owner).trim() : DEF.owner;
    const repo = SAFE_GH_NAME.test(raw.repo || '') ? String(raw.repo).trim() : DEF.repo;
    const branch = (SAFE_GH_BRANCH.test(raw.branch || '') && !String(raw.branch).includes('..'))
      ? String(raw.branch).trim()
      : DEF.branch;
    const parsedVer = Number(raw.modelSchemaVer);
    const isLegacySchema = !Number.isFinite(parsedVer) || parsedVer < MODEL_SCHEMA_VER;
    // 若舊設定仍停在舊版預設 gemini-4-hydrogen 且未升級至 v2，平滑升級「歌詞翻譯解析」主力模型為新版進階預設 (gemini-4-neon)
    const rawMain = (isLegacySchema && (!raw.model || raw.model === 'gemini-4-hydrogen'))
      ? DEF.model
      : raw.model;
    const resolved = {
      model: cleanModel(rawMain, DEF.model),
      quickModel: cleanModel(raw.quickModel, DEF.quickModel),
      owner,
      repo,
      branch,
      dir: cleanDir(raw.dir) || DEF.dir,
      modelSchemaVer: MODEL_SCHEMA_VER
    };
    // 僅於共用模型註冊表成功載入時才寫回遷移結果，避免暫時載入失敗誤覆寫既有偏好
    if (GEMINI_REG && Object.keys(raw).length > 0 && (isLegacySchema || raw.model !== resolved.model || raw.quickModel !== resolved.quickModel)) {
      ls.set(P + 'cfg', resolved);
    }
    return resolved;
  }

  const cfg = loadCfg();
  const dir = cfg.dir;

  // 從首頁 SuVault 動態讀取金鑰（跨分頁即時連動）
  const getGeminiKey = () => (window.SuVault?.getKey('gemini_api_key') || '').trim();
  const getGhToken = () => (window.SuVault?.getKey('github_sync_token') || '').trim();
  const isGhConfigured = () => Boolean(cfg.owner && cfg.repo && SAFE_GH_NAME.test(cfg.owner) && SAFE_GH_NAME.test(cfg.repo) && getGhToken());

  // 平台層動態文案（由主程式 app.js 讀取）
  window.__lbText = {
    aiMissing: '尚未於「蘇的工具箱」首頁金鑰保險箱設定 Gemini API 金鑰',
    aiNewSong: '按下後會使用首頁保險箱的 Gemini API 金鑰自動分詞、標註假名讀音、詞性並翻譯中文，每 12 行約需數秒至十數秒。',
    aiNewSongOff: '尚未設定 Gemini API 金鑰，歌曲會先以原文建立。請到「蘇的工具箱」首頁右上角「金鑰保險箱 (BYOK)」填入後即可自動分析。',
    noDownload: '無法下載檔案。',
    noDownloadShort: '無法下載檔案。',
    saved: '已同步至 GitHub Private Repo',
    sessionExpired: 'Gemini API 金鑰無效、已過期或已撤銷，請回首頁「金鑰保險箱」更新。',
    prefsSync: '設定會自動同步至您的 GitHub Private Repo，在其他電腦、平板或手機開啟並連線同一 Repo 即自動套用。'
  };
  window.__lbLibs = { h2c: 'vendor/html2canvas.min.js', pdf: 'vendor/jspdf.umd.min.js' };
  window.__lbSaveDelay = 2000; // 每次存檔皆為一次 commit，稍作合併節流

  /* ---------------- 物件原型鏈防護工具 ---------------- */
  function createSafeMap(obj) {
    const map = Object.create(null);
    if (obj && typeof obj === 'object') {
      for (const [k, v] of Object.entries(obj)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        map[k] = v;
      }
    }
    return map;
  }

  function validateSongId(id) {
    const s = String(id || '').trim();
    if (!s || s === '.' || s === '..' || s === '__proto__' || s === 'constructor' || s === 'prototype' || s.includes('..') || s.includes('/')) {
      return null;
    }
    return s;
  }

  /* ---------------- GitHub Private Repo 同步儲存層 ---------------- */
  const encPath = p => p.split('/').map(encodeURIComponent).join('/');
  const contentsApi = () => `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/`;
  const fileOf = id => `${dir}/${id}.json`;
  const cacheKey = P + 'cache:' + [cfg.owner, cfg.repo, cfg.branch, dir].join('/');

  function b64(str) {
    const b = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < b.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }

  async function gh(method, path, { body, raw } = {}) {
    const token = getGhToken();
    if (!token) throw { code: 'gh_auth', msg: '尚未於首頁金鑰保險箱設定 GitHub Sync Token。' };
    const url = contentsApi() + encPath(path) + (method === 'GET' ? `?ref=${encodeURIComponent(cfg.branch)}` : '');
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (body) headers['Content-Type'] = 'application/json';
    let r;
    try {
      r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    } catch {
      throw { code: 'unavailable', msg: '連不到 GitHub，請檢查網路，修改會在下一次存檔時重試。' };
    }
    return r;
  }

  async function ghErr(r) {
    let m = '';
    try { m = (await r.json())?.message || ''; } catch {}
    if (r.status === 401) return { code: 'gh_auth', msg: 'GitHub Token 無效或已過期，請回工具箱首頁「金鑰保險箱」更新。' };
    if (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0') {
      return { code: 'rate_limited', msg: 'GitHub API 存取次數暫時用完，請過幾分鐘再試。' };
    }
    if (r.status === 403) return { code: 'gh_forbidden', msg: 'GitHub 拒絕寫入：請確認 Token 已勾選此 Private Repo 且開啟 Contents: Read and write。' };
    if (r.status === 404) return { code: 'gh_notfound', msg: `找不到 ${cfg.owner}/${cfg.repo}，或 Token 未授權該 Repo。` };
    if (r.status === 409 || (r.status === 422 && /sha/i.test(m))) return { code: 'conflict' };
    return { code: 'gh_' + r.status, msg: `GitHub 錯誤（${r.status}）${m ? '：' + m.slice(0, 100) : ''}` };
  }

  const cache = createSafeMap(ls.get(cacheKey));
  const saveCache = () => {
    const plain = {};
    for (const k of Object.keys(cache)) plain[k] = cache[k];
    ls.set(cacheKey, plain);
  };

  const listeners = new Set();
  let lastRefresh = 0;
  let refreshing = null;
  // 記錄每筆歌曲在本地進行寫入／刪除的版本序號，防止 refresh() 併發覆寫或誤刪剛建立的新歌
  let writeSeq = 0;
  const touchedAtSeq = Object.create(null);

  function sanitizeRemoteEntry(id, rawObj) {
    if (!rawObj || typeof rawObj !== 'object') return null;
    if (id === 'prefs') {
      if (rawObj.kind !== 'prefs' || !rawObj.settings || typeof rawObj.settings !== 'object') return null;
      return {
        kind: 'prefs',
        settings: rawObj.settings,
        updatedAt: Number.isFinite(+rawObj.updatedAt) ? +rawObj.updatedAt : 0
      };
    }
    if (typeof window.__lbSanitizeSong === 'function') {
      const cleaned = window.__lbSanitizeSong({ ...rawObj, id });
      if (!cleaned) return null;
      cleaned.kind = 'song';
      return cleaned;
    }
    // fail-closed：清洗器尚未掛載前不直接信任遠端 JSON
    return null;
  }

  const snapshot = fromCache => ({
    metadata: { fromCache },
    docs: Object.keys(cache).map(id => ({
      id,
      exists: true,
      data: () => (id === 'prefs' ? cache[id].data : { ...cache[id].data, _rev: cache[id].sha })
    }))
  });

  const emit = fromCache => {
    const snap = snapshot(fromCache);
    listeners.forEach(l => { try { l.next(snap); } catch (e) { console.error(e); } });
  };

  async function refresh() {
    if (refreshing) return refreshing;
    const startSeq = writeSeq;
    refreshing = (async () => {
      const r = await gh('GET', dir);
      let list = [];
      if (r.status === 404) {
        // 首次使用尚無 lyricbook/ 資料夾：檢查目標 Repo 是否可達
        const token = getGhToken();
        const rr = await fetch(
          `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`,
          { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' }, cache: 'no-store' }
        ).catch(() => null);
        if (!rr || !rr.ok) throw rr ? await ghErr(rr) : { code: 'unavailable', msg: '連不到 GitHub。' };
      } else if (!r.ok) {
        throw await ghErr(r);
      } else {
        const arr = await r.json();
        list = Array.isArray(arr) ? arr.filter(f => f && f.type === 'file' && /\.json$/i.test(f.name)) : [];
      }

      const seen = new Set();
      const todo = [];
      for (const f of list) {
        const rawId = f.name.replace(/\.json$/i, '');
        const id = validateSongId(rawId);
        if (!id) continue;
        seen.add(id);
        if ((touchedAtSeq[id] || 0) > startSeq) continue;
        if (cache[id]?.sha !== f.sha) todo.push([id, f]);
      }

      for (let i = 0; i < todo.length; i += 6) {
        await Promise.all(todo.slice(i, i + 6).map(async ([id, f]) => {
          const fr = await gh('GET', fileOf(id), { raw: true });
          if (!fr.ok) throw await ghErr(fr);
          if ((touchedAtSeq[id] || 0) > startSeq) return;
          try {
            const parsed = JSON.parse(await fr.text());
            const sanitized = sanitizeRemoteEntry(id, parsed);
            if (sanitized && (touchedAtSeq[id] || 0) <= startSeq) {
              cache[id] = { sha: f.sha, data: sanitized };
            }
          } catch {
            console.warn('[lyricbook] 略過無法解析的遠端檔案:', f.name);
          }
        }));
      }

      Object.keys(cache).forEach(id => {
        if (!seen.has(id) && (touchedAtSeq[id] || 0) <= startSeq) delete cache[id];
      });
      saveCache();
      lastRefresh = Date.now();
    })();
    try { await refreshing; } finally { refreshing = null; }
  }

  async function put(id, data, tryAgain = true) {
    const safeId = validateSongId(id);
    if (!safeId) throw { code: 'invalid_id', msg: '無效的歌曲識別碼。' };
    touchedAtSeq[safeId] = ++writeSeq;
    const body = {
      message: `${safeId === 'prefs' ? '更新顯示設定' : '更新歌詞：' + (data.title || safeId)}`,
      content: b64(JSON.stringify(data, null, 1) + '\n'),
      branch: cfg.branch
    };
    const base = safeId === 'prefs' ? cache[safeId]?.sha : data._rev;
    delete data._rev;
    if (base) body.sha = base;

    const r = await gh('PUT', fileOf(safeId), { body });
    if (r.ok) {
      const sha = (await r.json())?.content?.sha;
      touchedAtSeq[safeId] = ++writeSeq;
      cache[safeId] = { sha, data };
      saveCache();
      return { rev: sha };
    }
    const err = await ghErr(r);
    // 顯示設定採最後寫入勝出策略
    if (err.code === 'conflict' && safeId === 'prefs' && tryAgain) {
      await refresh().catch(() => {});
      return put(safeId, data, false);
    }
    throw err;
  }

  const col = {
    doc(id) {
      return {
        set: async data => put(id, JSON.parse(JSON.stringify(data))),
        delete: async () => {
          const safeId = validateSongId(id);
          if (!safeId) return;
          touchedAtSeq[safeId] = ++writeSeq;
          if (!cache[safeId]) {
            await refresh().catch(() => {});
            if (!cache[safeId]) return;
          }
          const r = await gh('DELETE', fileOf(safeId), {
            body: {
              message: `刪除歌詞：${cache[safeId].data?.title || safeId}`,
              sha: cache[safeId].sha,
              branch: cfg.branch
            }
          });
          if (!r.ok && r.status !== 404) throw await ghErr(r);
          touchedAtSeq[safeId] = ++writeSeq;
          delete cache[safeId];
          saveCache();
        }
      };
    },
    onSnapshot(next, error) {
      const l = { next, error };
      listeners.add(l);
      if (Object.keys(cache).length) setTimeout(() => next(snapshot(true)), 0);
      refresh()
        .then(() => emit(false))
        .catch(e => {
          console.warn('[lyricbook] GitHub 載入失敗', e);
          notice(e?.msg || '讀不到 GitHub Private Repo 上的資料。');
          error?.(e);
        });
      return () => listeners.delete(l);
    },
    async refresh(manual = false) {
      try {
        await refresh();
        emit(false);
        if (manual) notice('已從 GitHub Private Repo 同步最新資料。');
      } catch (e) {
        console.warn('[lyricbook] 重新整理失敗', e);
        if (manual) notice(e?.msg || '無法同步 GitHub，請檢查網路與 Token。');
      }
    }
  };

  // 從其他分頁或裝置切回時自動拉取最新變更
  document.addEventListener('visibilitychange', () => {
    if (isGhConfigured() && document.visibilityState === 'visible' && Date.now() - lastRefresh > 15000) {
      col.refresh(false);
    }
  });

  const db = { collection: () => col, doc: id => col.doc(id) };

  /* ---------------- Google Gemini REST API 呼叫層 ---------------- */
  function abortableSleep(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) { reject({ code: 'cancelled' }); return; }
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      function onAbort() {
        clearTimeout(timer);
        reject({ code: 'cancelled' });
      }
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  async function sample(input, opts = {}) {
    const key = getGeminiKey();
    if (!key) throw { code: 'bad_key', msg: window.__lbText.aiMissing };

    const quick = opts.modelTier === 'quick';
    const model = quick ? cfg.quickModel : cfg.model;
    const promptText = typeof input === 'string'
      ? input
      : (Array.isArray(input) ? input.map(m => String(m?.content || '')).join('\n\n') : String(input || ''));

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const payload = {
      contents: [{ role: 'user', parts: [{ text: promptText }] }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: quick ? 2048 : 8192
      }
    };

    const maxRetries = 2;
    let r = null;
    let j = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        r = await fetch(url, {
          method: 'POST',
          signal: opts.signal,
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': key
          },
          body: JSON.stringify(payload)
        });
      } catch (e) {
        if (e?.name === 'AbortError') throw { code: 'cancelled' };
        throw { code: 'network', msg: '連不到 Google Gemini API，請檢查網路連線。' };
      }

      j = null;
      try { j = await r.json(); } catch {}

      // 遇到 429 頻率限制或 503 暫時忙碌時自動退避重試
      if ((r.status === 429 || r.status === 503) && attempt < maxRetries) {
        await abortableSleep(1800 * (attempt + 1), opts.signal);
        continue;
      }
      break;
    }

    if (!r.ok) {
      const m = j?.error?.message || '';
      if (r.status === 400 && /API_KEY_INVALID|API key not valid/i.test(m)) {
        throw { code: 'bad_key', msg: 'Gemini API 金鑰無效，請回首頁「金鑰保險箱」確認並更新。' };
      }
      if (r.status === 401 || r.status === 403) {
        throw { code: 'bad_key', msg: 'Gemini API 金鑰無效或無權限使用此模型，請回首頁「金鑰保險箱」檢查。' };
      }
      if (r.status === 404 || (r.status === 400 && /model|not found/i.test(m))) {
        throw { code: 'bad_model', msg: `找不到模型「${model}」，請點右上角「連線與引擎」切換其他 Gemini 模型。` };
      }
      if (r.status === 429) {
        throw { code: 'rate_limited', msg: 'Gemini API 免費額度或呼叫頻率暫時達上限，請稍候再按「分析未完成的行」。' };
      }
      if (r.status === 503 || r.status === 500) {
        throw { code: 'overloaded', msg: 'Gemini 服務目前忙碌，請稍候按「分析未完成的行」再試。' };
      }
      throw { code: 'api_' + r.status, msg: `Gemini API 錯誤（${r.status}）${m ? '：' + m.slice(0, 120) : ''}` };
    }

    const cand = j?.candidates?.[0];
    const blockReason = j?.promptFeedback?.blockReason;
    if (blockReason || cand?.finishReason === 'SAFETY' || cand?.finishReason === 'RECITATION') {
      throw {
        code: 'refused',
        msg: `Gemini 安全／著作權保護機制略過了這段內容（${blockReason || cand.finishReason}），可切換模型再試或改用手動編輯。`
      };
    }

    // 濾除思考型模型之內部推理段落 (thought: true)，僅保留正式回答
    const text = (GEMINI_REG && GEMINI_REG.extractResponseText)
      ? GEMINI_REG.extractResponseText(j)
      : (() => {
          const parts = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
          return parts.filter(p => typeof p?.text === 'string' && !p.thought).map(p => p.text).join('');
        })();
    try { opts.onText?.({ text, delta: text }); } catch {}
    return { text, truncated: cand?.finishReason === 'MAX_TOKENS' };
  }

  sample.json = async (input, opts) => {
    const { text } = await sample(input, opts);
    const a = text.search(/[\[{]/);
    const b = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
    try { return JSON.parse(text.slice(a, b + 1)); } catch { throw { code: 'invalid_json', text }; }
  };
  sample.limits = async () => ({ images: false });

  /* ---------------- 瀏覽器下載層 ---------------- */
  const TYPES = {
    json: 'application/json',
    csv: 'text/csv;charset=utf-8',
    html: 'text/html;charset=utf-8',
    pdf: 'application/pdf',
    txt: 'text/plain;charset=utf-8'
  };
  const downloads = {
    async save({ filename, data }) {
      const ext = (String(filename).split('.').pop() || '').toLowerCase();
      const blob = data instanceof Blob ? data : new Blob([data], { type: TYPES[ext] || 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      return { status: 'saved' };
    }
  };

  // 對外提供與主程式約定好的平台介面 window.__lbPlatform
  window.__lbPlatform = {
    getDb: () => (isGhConfigured() ? db : null),
    getSample: () => (getGeminiKey() ? sample : null),
    hasGeminiKey: () => Boolean(getGeminiKey()),
    hasGhSync: () => isGhConfigured(),
    downloads,
    getCfg: () => ({ ...cfg })
  };

  /* ---------------- 頂部徽章與「連線與引擎設定」對話框 ---------------- */
  function notice(msg) {
    const go = () => {
      const t = document.getElementById('toast');
      if (!t) return;
      t.textContent = msg;
      t.hidden = false;
      clearTimeout(notice._t);
      notice._t = setTimeout(() => { t.hidden = true; }, 5200);
    };
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', go) : go();
  }

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tail = s => (s && s.length > 6 ? s.slice(0, 4) + '••••' + s.slice(-3) : (s ? '••••' : ''));

  function refreshHeaderBadges() {
    const gBadge = document.getElementById('vault-gemini-badge');
    const ghBadge = document.getElementById('vault-gh-badge');
    const syncBtn = document.getElementById('btn-sync-now');
    const gKey = getGeminiKey();
    const ghReady = isGhConfigured();

    if (gBadge) {
      gBadge.classList.remove('ok', 'warn');
      gBadge.classList.add(gKey ? 'ok' : 'warn');
      const txt = gBadge.querySelector('.tb-pill-text');
      if (txt) txt.textContent = gKey ? `Gemini 已連動 (${cfg.model.replace(/^gemini-/, '')})` : '尚未設 Gemini 金鑰';
    }
    if (ghBadge) {
      ghBadge.classList.remove('ok', 'muted', 'warn');
      ghBadge.classList.add(ghReady ? 'ok' : 'muted');
      const txt = ghBadge.querySelector('.tb-pill-text');
      if (txt) txt.textContent = ghReady ? `${cfg.owner}/${cfg.repo}` : '僅本機儲存（未連 GitHub）';
    }
    if (syncBtn) syncBtn.hidden = !ghReady;
  }

  function modelOptionsHtml(selectedId) {
    return ALLOWED_MODELS.map(m =>
      `<option value="${esc(m.id)}" ${m.id === selectedId ? 'selected' : ''}>${esc(m.label)}</option>`
    ).join('');
  }

  function openConn() {
    const m = document.getElementById('modal');
    const sc = document.getElementById('scrim');
    if (!m || !sc) return;

    const gKey = getGeminiKey();
    const ghTok = getGhToken();
    m.classList.remove('wide');

    m.innerHTML = `
      <h2>連線與 AI 引擎設定</h2>
      <p>本工具遵循「蘇的工具箱」零明文金鑰原則，所有 API 金鑰與 GitHub Token 皆由首頁「金鑰保險箱 (BYOK)」統一管理與跨分頁連動。</p>

      <div class="exp-opt">
        <b>1. 首頁金鑰保險箱連動狀態</b>
        <div class="conn-status-row">
          <span>Gemini API Key (<code>gemini_api_key</code>)</span>
          <span id="bk-gkey-status" class="${gKey ? 'conn-badge-ok' : 'conn-badge-warn'}">${gKey ? '✓ 已連動（' + esc(tail(gKey)) + '）' : '⚠ 尚未設定'}</span>
        </div>
        <div class="conn-status-row">
          <span>GitHub Sync Token (<code>github_sync_token</code>)</span>
          <span id="bk-ghtok-status" class="${ghTok ? 'conn-badge-ok' : 'conn-badge-warn'}">${ghTok ? '✓ 已連動（' + esc(tail(ghTok)) + '）' : '－ 未設定（僅存於此瀏覽器）'}</span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:4px;">
          <a href="../" class="btn small primary" data-vault-trigger>開啟金鑰保險箱管理</a>
          <span class="note">在首頁設定後，本分頁會自動感應更新。</span>
        </div>
      </div>

      <div class="exp-opt">
        <b>2. Google Gemini 辨識引擎（由全站共用註冊表集中管理）</b>
        <div class="two">
          <label>歌詞翻譯與結構解析主力模型
            <select id="bk-m1">${modelOptionsHtml(cfg.model)}</select>
          </label>
          <label>查單字與 N5 例句快速模型
            <select id="bk-m2">${modelOptionsHtml(cfg.quickModel)}</select>
          </label>
        </div>
        <p class="note">歌詞翻譯解析預設採用進階模型（${esc(DEF.model)}），查單字造句預設採用高速主力（${esc(DEF.quickModel)}）；若使用免費 API Key，可將主力模型改選為 Gemini Helium 或 Gemini 3.8 Flash。</p>
      </div>

      <div class="exp-opt">
        <b>3. GitHub Private Repo 同步目標（非機密路徑設定）</b>
        <div class="two">
          <label>帳號或組織
            <input id="bk-own" value="${esc(cfg.owner)}" spellcheck="false" placeholder="例：chipa-su" />
          </label>
          <label>存歌詞的 Repo（必須為 Private）
            <input id="bk-repo" value="${esc(cfg.repo)}" spellcheck="false" placeholder="例：lyrics-data" />
          </label>
        </div>
        <div class="two">
          <label>分支
            <input id="bk-br" value="${esc(cfg.branch)}" spellcheck="false" placeholder="main" />
          </label>
          <label>儲存資料夾
            <input id="bk-dir" value="${esc(dir)}" spellcheck="false" placeholder="lyricbook" />
          </label>
        </div>
        <p class="note">請確認 GitHub Fine-grained Token 的 Repository access 已勾選此 Private Repo，且開啟 Contents: Read and write。</p>
      </div>

      <div id="bk-result" class="conn-result-list" aria-live="polite"></div>

      <div class="acts" style="justify-content:space-between">
        <span style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn" id="bk-test">測試連線</button>
          <button type="button" class="btn danger" id="bk-clear-cache">清除本機快取</button>
        </span>
        <span style="display:flex;gap:8px">
          <button type="button" class="btn" data-close>關閉</button>
          <button type="button" class="btn primary" id="bk-save">儲存並重新載入</button>
        </span>
      </div>`;

    m.hidden = false;
    sc.hidden = false;
    const dr = document.getElementById('drawer');
    if (dr) dr.hidden = true;
  }

  const val = id => (document.getElementById(id)?.value || '').trim();

  function formCfg() {
    const owner = val('bk-own');
    const repo = val('bk-repo').replace(/\.git$/i, '');
    const branch = val('bk-br') || DEF.branch;
    return {
      model: cleanModel(val('bk-m1'), DEF.model),
      quickModel: cleanModel(val('bk-m2'), DEF.quickModel),
      owner,
      repo,
      branch,
      dir: cleanDir(val('bk-dir')) || DEF.dir,
      modelSchemaVer: MODEL_SCHEMA_VER
    };
  }

  function renderConnResult(out, items) {
    out.textContent = '';
    items.forEach(({ cls, text }) => {
      const div = document.createElement('div');
      if (cls) div.className = cls;
      div.textContent = text;
      out.appendChild(div);
    });
  }

  async function testConn() {
    const out = document.getElementById('bk-result');
    if (!out) return;
    const c = formCfg();
    const gKey = getGeminiKey();
    const ghTok = getGhToken();
    const items = [];

    renderConnResult(out, [{ cls: 'note', text: '正在驗證 Gemini API 與 GitHub Private Repo 連線…' }]);

    // 1. 測試 Gemini API（走 Header x-goog-api-key）
    if (gKey) {
      try {
        const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
          headers: { 'x-goog-api-key': gKey },
          cache: 'no-store'
        });
        if (r.status === 400 || r.status === 401 || r.status === 403) {
          items.push({ cls: 'conn-result-err', text: '✗ Gemini：API 金鑰無效或無權限，請回首頁「金鑰保險箱」檢查。' });
        } else if (!r.ok) {
          items.push({ cls: 'conn-result-err', text: `✗ Gemini：API 回應錯誤 ${r.status}。` });
        } else {
          const j = await r.json();
          const ids = (j?.models || []).map(m => String(m.name || '').replace(/^models\//, ''));
          const miss = [...new Set([c.model, c.quickModel])].filter(x => !ids.includes(x));
          if (miss.length) {
            items.push({
              cls: 'conn-result-warn',
              text: `△ Gemini：金鑰有效！所選模型（${miss.join('、')}）未出現在清單前 100 筆（若帳號支援仍可直接呼叫，或改選 Gemini Helium / 3.8 Flash）。`
            });
          } else {
            items.push({ cls: 'conn-result-ok', text: `✓ Gemini：金鑰有效，已確認支援 ${c.model}。` });
          }
        }
      } catch {
        items.push({ cls: 'conn-result-err', text: '✗ Gemini：網路連線失敗。' });
      }
    } else {
      items.push({ cls: 'note', text: '－ Gemini：尚未設定金鑰（未設定時只能手動編輯，無法 AI 分析）。' });
    }
    renderConnResult(out, items);

    // 2. 測試 GitHub Private Repo
    if (c.owner && c.repo && ghTok) {
      if (!SAFE_GH_NAME.test(c.owner) || !SAFE_GH_NAME.test(c.repo)) {
        items.push({ cls: 'conn-result-err', text: '✗ GitHub：帳號或 Repo 名稱格式不合法（僅允許英數字、連字號、底線與句點）。' });
      } else {
        try {
          const r = await fetch(
            `https://api.github.com/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}`,
            { headers: { Authorization: `Bearer ${ghTok}`, Accept: 'application/vnd.github+json' }, cache: 'no-store' }
          );
          if (r.status === 401) {
            items.push({ cls: 'conn-result-err', text: '✗ GitHub：Token 無效或已過期，請回首頁更新。' });
          } else if (r.status === 404) {
            items.push({ cls: 'conn-result-err', text: `✗ GitHub：找不到 ${c.owner}/${c.repo}，或 Token 尚未勾選授權此 Repo。` });
          } else if (!r.ok) {
            items.push({ cls: 'conn-result-err', text: `✗ GitHub：錯誤 ${r.status}。` });
          } else {
            const j = await r.json();
            if (j.private) {
              items.push({ cls: 'conn-result-ok', text: `✓ GitHub：成功連上 ${c.owner}/${c.repo}，且已確認為 Private Repo。` });
            } else {
              items.push({ cls: 'conn-result-err', text: '✗ GitHub：警告！這個 Repo 是公開的！歌詞具有著作權，請先至 GitHub 設定改為 Private。' });
            }
            if (j.permissions && j.permissions.push === false) {
              items.push({ cls: 'conn-result-err', text: '✗ GitHub：此 Token 沒有寫入權限（請確認 Contents 權限為 Read and write）。' });
            }
          }
        } catch {
          items.push({ cls: 'conn-result-err', text: '✗ GitHub：網路連線失敗。' });
        }
      }
    } else if (!ghTok) {
      items.push({ cls: 'note', text: '－ GitHub：首頁尚未設定 github_sync_token（歌曲僅存於目前瀏覽器）。' });
    } else {
      items.push({ cls: 'note', text: '－ GitHub：請填寫完整的帳號與 Private Repo 名稱。' });
    }
    renderConnResult(out, items);
  }

  function saveConn() {
    const out = document.getElementById('bk-result');
    const c = formCfg();
    if (c.owner && !SAFE_GH_NAME.test(c.owner)) {
      if (out) renderConnResult(out, [{ cls: 'conn-result-err', text: 'GitHub 帳號格式不正確。' }]);
      return;
    }
    if (c.repo && !SAFE_GH_NAME.test(c.repo)) {
      if (out) renderConnResult(out, [{ cls: 'conn-result-err', text: 'Repo 名稱格式不正確。' }]);
      return;
    }
    if (!SAFE_GH_BRANCH.test(c.branch) || c.branch.includes('..')) {
      if (out) renderConnResult(out, [{ cls: 'conn-result-err', text: '分支名稱格式不正確。' }]);
      return;
    }
    ls.set(P + 'cfg', c);
    location.reload();
  }

  function clearLocalCache() {
    Object.keys(localStorage)
      .filter(k => k.startsWith(P + 'cache:'))
      .forEach(k => ls.del(k));
    notice('已清除本機同步快取，即將重新載入。');
    setTimeout(() => location.reload(), 400);
  }

  /* ---------------- 明暗主題切換 ---------------- */
  const THEME_KEY = 'lyricbook.theme';
  function applyTheme(t) {
    const root = document.documentElement;
    if (t === 'dark' || t === 'light') {
      root.setAttribute('data-theme', t);
    } else {
      root.removeAttribute('data-theme');
    }
    const icon = document.getElementById('theme-icon');
    if (icon) {
      const isDark = t === 'dark' || (!t && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
      icon.textContent = isDark ? 'light_mode' : 'dark_mode';
    }
  }

  applyTheme(ls.get(THEME_KEY) || '');

  document.addEventListener('DOMContentLoaded', () => {
    refreshHeaderBadges();
    applyTheme(ls.get(THEME_KEY) || '');

    document.addEventListener('click', e => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.id === 'btn-conn' || btn.id === 'vault-gh-badge') openConn();
      else if (btn.id === 'btn-sync-now') col.refresh(true);
      else if (btn.id === 'btn-theme') {
        const cur = document.documentElement.getAttribute('data-theme');
        const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
        const next = cur ? (cur === 'dark' ? 'light' : 'dark') : (prefersDark ? 'light' : 'dark');
        ls.set(THEME_KEY, next);
        applyTheme(next);
      } else if (btn.id === 'bk-test') testConn();
      else if (btn.id === 'bk-save') saveConn();
      else if (btn.id === 'bk-clear-cache') clearLocalCache();
    });

    // 跨分頁即時監聽首頁 SuVault 金鑰變化與同工具引擎設定更新
    window.addEventListener('storage', e => {
      if (!e.key || e.key.startsWith('su_toolbox_vault_') || e.key === 'gemini_api_key') {
        refreshHeaderBadges();
        const gEl = document.getElementById('bk-gkey-status');
        if (gEl) {
          const gk = getGeminiKey();
          gEl.className = gk ? 'conn-badge-ok' : 'conn-badge-warn';
          gEl.textContent = gk ? ('✓ 已連動（' + tail(gk) + '）') : '⚠ 尚未設定';
        }
        const ghEl = document.getElementById('bk-ghtok-status');
        if (ghEl) {
          const gt = getGhToken();
          ghEl.className = gt ? 'conn-badge-ok' : 'conn-badge-warn';
          ghEl.textContent = gt ? ('✓ 已連動（' + tail(gt) + '）') : '－ 未設定（僅存於此瀏覽器）';
        }
        window.dispatchEvent(new CustomEvent('lb-vault-changed'));
      }
      if (e.key === P + 'cfg') {
        const nextCfg = loadCfg();
        cfg.model = nextCfg.model;
        cfg.quickModel = nextCfg.quickModel;
      }
    });
  });
})();
