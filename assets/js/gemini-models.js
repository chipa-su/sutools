/**
 * 蘇的工具箱 (SU's TOOLBOX) — 全站共用 Gemini 模型集中管理模組 (gemini-models.js v1.0.0)
 * ------------------------------------------------------------------------------------
 * 單一真相來源 (Single Source of Truth)：
 * 1. 集中定義全站支援之最新 Google Gemini API 模型清單與各使用情境預設值。
 * 2. 內建舊版／已棄用模型 ID（如 gemini-4-hydrogen、gemini-2.5-*）之無痛自動遷移對照表。
 * 3. 提供純 DOM（零 innerHTML）之 <select> 動態渲染與 localStorage 雙向綁定工具。
 * 4. 統一提供思考型模型（thinking model）回應解析器，自動濾除 thought: true 段落。
 *
 * 日後 Google 推出新模型時，全站只需修改此單一檔案即可同步更新所有 BYOK AI 工具。
 */
(function (global) {
  'use strict';

  /**
   * 全站標準 Gemini 模型清單（2026 年 12 月官方最新世代）
   * 順序即為工具頂部與設定面板下拉選單之呈現順序
   */
  const MODELS = Object.freeze([
    Object.freeze({
      id: 'gemini-helium',
      shortLabel: 'gemini-helium (最新主力/含免費)',
      label: 'Gemini Helium（最新主力・取代 Hydrogen・含免費層級）',
      tier: 'standard',
      freeTier: true
    }),
    Object.freeze({
      id: 'gemini-4-neon',
      shortLabel: 'gemini-4-neon (進階高精準/付費)',
      label: 'Gemini 4 Neon（進階深度推理・推薦用於歌詞翻譯解析・付費層級）',
      tier: 'advanced',
      freeTier: false
    }),
    Object.freeze({
      id: 'gemini-4-carbon',
      shortLabel: 'gemini-4-carbon (旗艦重度推理/付費)',
      label: 'Gemini 4 Carbon（旗艦重度推理・最高精度・付費層級）',
      tier: 'flagship',
      freeTier: false
    }),
    Object.freeze({
      id: 'gemini-3.8-flash',
      shortLabel: 'gemini-3.8-flash (均衡高速/含免費)',
      label: 'Gemini 3.8 Flash（均衡高速・取代 2.5 Pro・含免費層級）',
      tier: 'balanced',
      freeTier: true
    }),
    Object.freeze({
      id: 'gemini-3.5-flash-lite',
      shortLabel: 'gemini-3.5-flash-lite (極速輕量/含免費)',
      label: 'Gemini 3.5 Flash-Lite（極速輕量・取代 2.5 Flash・含免費層級）',
      tier: 'lite',
      freeTier: true
    })
  ]);

  /**
   * 各應用情境預設模型
   */
  const DEFAULTS = Object.freeze({
    standard: 'gemini-helium',       // 一般工具預設（個人日常記帳、旅費記帳、發票報帳、影印機計數）
    lyricMain: 'gemini-4-neon',      // 日文歌詞對讀簿：歌詞翻譯與結構解析（預設進階高精準模型）
    lyricQuick: 'gemini-helium',     // 日文歌詞對讀簿：查單字與 N5 例句（預設高速省 Token 主力模型）
    lite: 'gemini-3.5-flash-lite'
  });

  /**
   * 舊版／已棄用模型 ID 自動無痛遷移對照表（採無原型物件防止原型鏈查找風險）
   */
  const LEGACY_MAP = Object.freeze(Object.assign(Object.create(null), {
    'gemini-4-hydrogen': 'gemini-helium',
    'gemini-4-argon': 'gemini-4-carbon',
    'gemini-2.5-pro': 'gemini-3.8-flash',
    'gemini-2.5-flash': 'gemini-3.5-flash-lite',
    'gemini-2.5-flash-lite': 'gemini-3.5-flash-lite',
    'gemini-2.0-flash': 'gemini-3.5-flash-lite',
    'gemini-2.0-flash-lite': 'gemini-3.5-flash-lite',
    'gemini-3-flash-preview': 'gemini-3.8-flash'
  }));

  const VALID_IDS = new Set(MODELS.map(m => m.id));

  function safeReadStorage(key) {
    try {
      return global.localStorage ? global.localStorage.getItem(key) : null;
    } catch (_) {
      return null;
    }
  }

  function safeWriteStorage(key, val) {
    try {
      if (global.localStorage) global.localStorage.setItem(key, val);
      return true;
    } catch (_) {
      return false;
    }
  }

  /**
   * 檢查模型 ID 是否位於白名單內
   * @param {string} id
   * @returns {boolean}
   */
  function isValid(id) {
    return typeof id === 'string' && VALID_IDS.has(id.trim());
  }

  /**
   * 解析並驗證模型 ID，若為舊版模型則自動遷移至對應新世代；非法值則回退至 fallback
   * @param {string} rawId
   * @param {string} [fallback]
   * @returns {string}
   */
  function resolve(rawId, fallback) {
    const safeFallback = isValid(fallback) ? String(fallback).trim() : DEFAULTS.standard;
    if (typeof rawId !== 'string') return safeFallback;
    const trimmed = rawId.trim();
    if (!trimmed) return safeFallback;
    if (VALID_IDS.has(trimmed)) return trimmed;
    if (Object.prototype.hasOwnProperty.call(LEGACY_MAP, trimmed)) {
      const mapped = LEGACY_MAP[trimmed];
      if (VALID_IDS.has(mapped)) return mapped;
    }
    return safeFallback;
  }

  /**
   * 取得模型清單副本（僅供唯讀渲染）
   * @returns {ReadonlyArray<object>}
   */
  function getModels() {
    return MODELS;
  }

  /**
   * 取得合法模型 ID 陣列
   * @returns {string[]}
   */
  function getAllowedIds() {
    return MODELS.map(m => m.id);
  }

  /**
   * 以純 DOM（零 innerHTML）將全站標準模型清單填入指定 <select>
   * @param {HTMLSelectElement|null} selectEl
   * @param {object} [opts]
   * @param {'short'|'full'} [opts.labelMode='short']
   * @param {string} [opts.selected]
   * @param {string} [opts.fallback]
   * @param {string} [opts.optionColor] - 若深色標題列需指定 option 展開文字顏色（如 '#17233B'）
   * @returns {string} 最終選中之合法模型 ID
   */
  function populateSelect(selectEl, opts) {
    const cfg = opts || {};
    const fallback = isValid(cfg.fallback) ? String(cfg.fallback).trim() : DEFAULTS.standard;
    const resolved = resolve(cfg.selected, fallback);
    if (!selectEl || !global.document) return resolved;

    const useFull = cfg.labelMode === 'full';
    const doc = global.document;
    const frag = doc.createDocumentFragment();

    for (let i = 0; i < MODELS.length; i++) {
      const m = MODELS[i];
      const opt = doc.createElement('option');
      opt.value = m.id;
      opt.textContent = useFull ? m.label : m.shortLabel;
      if (cfg.optionColor) {
        opt.style.color = String(cfg.optionColor);
      }
      frag.appendChild(opt);
    }

    selectEl.textContent = '';
    selectEl.appendChild(frag);
    selectEl.value = resolved;
    return resolved;
  }

  /**
   * 一步綁定 <select> 與 localStorage（含舊模型自動遷移回寫與變更事件）
   * @param {HTMLSelectElement|null} selectEl
   * @param {string} storageKey
   * @param {object} [opts]
   * @param {string} [opts.fallback]
   * @param {'short'|'full'} [opts.labelMode='short']
   * @param {string} [opts.optionColor]
   * @param {function(string):void} [opts.onChange]
   * @returns {{ syncFromStorage: function():string, getValue: function():string }}
   */
  function bindSelect(selectEl, storageKey, opts) {
    const cfg = opts || {};
    const fallback = isValid(cfg.fallback) ? String(cfg.fallback).trim() : DEFAULTS.standard;

    function syncFromStorage() {
      const raw = safeReadStorage(storageKey);
      const resolved = resolve(raw, fallback);
      // 若使用者原本存著舊版模型或非法值，平滑遷移並寫回 localStorage
      if (raw && raw.trim() !== resolved) {
        safeWriteStorage(storageKey, resolved);
      }
      if (selectEl) {
        if (!selectEl.options || selectEl.options.length !== MODELS.length) {
          populateSelect(selectEl, {
            labelMode: cfg.labelMode,
            selected: resolved,
            fallback: fallback,
            optionColor: cfg.optionColor
          });
        } else {
          selectEl.value = resolved;
        }
      }
      return resolved;
    }

    // 初始化渲染與同步
    populateSelect(selectEl, {
      labelMode: cfg.labelMode,
      selected: safeReadStorage(storageKey),
      fallback: fallback,
      optionColor: cfg.optionColor
    });
    syncFromStorage();

    if (selectEl && !selectEl.dataset.suGeminiBound) {
      selectEl.dataset.suGeminiBound = '1';
      selectEl.addEventListener('change', function () {
        const nextModel = resolve(selectEl.value, fallback);
        selectEl.value = nextModel;
        safeWriteStorage(storageKey, nextModel);
        if (typeof cfg.onChange === 'function') {
          try { cfg.onChange(nextModel); } catch (_) {}
        }
      });
    }

    return {
      syncFromStorage: syncFromStorage,
      getValue: function () {
        return resolve(selectEl ? selectEl.value : safeReadStorage(storageKey), fallback);
      }
    };
  }

  /**
   * 從 Gemini generateContent 回應 JSON 中安全擷取回答文字：
   * 自動濾除思考型模型（Gemini Helium / 4 Neon / 4 Carbon 等）之 thought: true 內部推理段落。
   * 預設不回傳純 thought 草稿，避免截斷時將思考過程中的範例 JSON 誤判為正式結果。
   * @param {object} data - Gemini API 回傳之 JSON 物件
   * @param {object} [opts]
   * @param {boolean} [opts.includeThoughtFallback=false] - 僅於明確要求時才於無正式段落時回退思考文字
   * @returns {string}
   */
  function extractResponseText(data, opts) {
    const parts = data && data.candidates && data.candidates[0] &&
      data.candidates[0].content && Array.isArray(data.candidates[0].content.parts)
      ? data.candidates[0].content.parts
      : [];
    if (!parts.length) return '';

    const answerParts = parts.filter(p => p && typeof p.text === 'string' && !p.thought);
    if (answerParts.length > 0) {
      return answerParts.map(p => p.text).join('');
    }

    if (opts && opts.includeThoughtFallback === true) {
      return parts
        .filter(p => p && typeof p.text === 'string')
        .map(p => p.text)
        .join('');
    }
    return '';
  }

  global.SuGeminiModels = Object.freeze({
    VERSION: '1.0.0',
    MODELS: MODELS,
    DEFAULTS: DEFAULTS,
    LEGACY_MAP: LEGACY_MAP,
    isValid: isValid,
    resolve: resolve,
    getModels: getModels,
    getAllowedIds: getAllowedIds,
    populateSelect: populateSelect,
    bindSelect: bindSelect,
    extractResponseText: extractResponseText
  });
})(window);
