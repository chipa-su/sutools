/**
 * 蘇的工具箱 (SU's TOOLBOX) — 日文歌詞對讀簿主程式 (app.js v1.5.0)
 * ------------------------------------------------------------------------
 * 功能包含：
 * - 日文漢字假名自動分段、拍節／連寫羅馬拼音、八大詞性色標與動態字級排版
 * - 透過 Google Gemini API 批次分詞／標讀音／詞性／中文翻譯，以及單字查詢與 N5 例句生成
 * - 單行編輯、逐詞精調、全文三頁籤編輯（含 LCS 差異保留未改動讀音）
 * - 單曲與跨曲生字簿、遮字默寫測驗、本地 PDF（html2canvas + jsPDF）／可列印 HTML／CSV 匯出
 * - GitHub Private Repo 跨裝置自動同步、版本衝突雙版本保留與完整 JSON 備份匯入匯出
 */
(function () {
  'use strict';

  /* ================= 常數定義 ================= */
  const POS_DEF = [
    { k: 'n',    code: '名',  jp: '名詞',   zh: '名詞',   color: '#2F6FB7', on: true },
    { k: 'v',    code: '動',  jp: '動詞',   zh: '動詞',   color: '#D9480F', on: true },
    { k: 'adj',  code: '形',  jp: '形容詞', zh: '形容詞', color: '#2B8A3E', on: false },
    { k: 'adv',  code: '副',  jp: '副詞',   zh: '副詞',   color: '#9C36B5', on: false },
    { k: 'p',    code: '助',  jp: '助詞',   zh: '助詞',   color: '#6C7A92', on: true },
    { k: 'aux',  code: '助動', jp: '助動詞', zh: '助動詞', color: '#C98A00', on: false },
    { k: 'conj', code: '接',  jp: '接続詞', zh: '連接詞', color: '#C2255C', on: true },
    { k: 'o',    code: '他',  jp: 'その他', zh: '其他',   color: '#868E96', on: false },
  ];
  const CODE2KEY = Object.assign(Object.create(null), Object.fromEntries(POS_DEF.map(p => [p.code, p.k])));
  const KEY2CODE = Object.assign(Object.create(null), Object.fromEntries(POS_DEF.map(p => [p.k, p.code])));
  const KANJI = /[㐀-䶿一-鿿豈-﫿々〆〇ヶ]/;
  const KANA = {
    あ:'a',い:'i',う:'u',え:'e',お:'o',か:'ka',き:'ki',く:'ku',け:'ke',こ:'ko',
    が:'ga',ぎ:'gi',ぐ:'gu',げ:'ge',ご:'go',さ:'sa',し:'shi',す:'su',せ:'se',そ:'so',
    ざ:'za',じ:'ji',ず:'zu',ぜ:'ze',ぞ:'zo',た:'ta',ち:'chi',つ:'tsu',て:'te',と:'to',
    だ:'da',ぢ:'ji',づ:'zu',で:'de',ど:'do',な:'na',に:'ni',ぬ:'nu',ね:'ne',の:'no',
    は:'ha',ひ:'hi',ふ:'fu',へ:'he',ほ:'ho',ば:'ba',び:'bi',ぶ:'bu',べ:'be',ぼ:'bo',
    ぱ:'pa',ぴ:'pi',ぷ:'pu',ぺ:'pe',ぽ:'po',ま:'ma',み:'mi',む:'mu',め:'me',も:'mo',
    や:'ya',ゆ:'yu',よ:'yo',ら:'ra',り:'ri',る:'ru',れ:'re',ろ:'ro',わ:'wa',ゐ:'i',ゑ:'e',を:'o',ん:'n',
    ぁ:'a',ぃ:'i',ぅ:'u',ぇ:'e',ぉ:'o',ゃ:'ya',ゅ:'yu',ょ:'yo',ゎ:'wa',ゔ:'vu',ゕ:'ka',ゖ:'ke'
  };
  const PUNCT = {
    '、':',','。':'.','！':'!','？':'?','「':'“','」':'”','『':'“','』':'”',
    '（':'(','）':')','・':'·','〜':'~','～':'~','…':'…','　':' '
  };
  const DEMO_TEXT = `夜明け[よあけ]/名 の/助 駅[えき]/名 で/助 君[きみ]/名 を/助 待っ[まっ]/動 て/助 い/動 た/助動 || 在黎明的車站等著你
冷たい[つめたい]/形 風[かぜ]/名 が/助 頬[ほお]/名 を/助 なでる/動 || 冰冷的風輕撫著臉頰
だけど/接 胸[むね]/名 の/助 灯り[あかり]/名 は/助 消え[きえ]/動 ない/助動 || 但是心中的燈火不會熄滅
小さな[ちいさな]/他 約束[やくそく]/名 を/助 握りしめ[にぎりしめ]/動 て/助 || 緊緊握著小小的約定

そして/接 季節[きせつ]/名 は/助 静かに[しずかに]/形 巡る[めぐる]/動 || 然後季節靜靜地流轉
遠い[とおい]/形 空[そら]/名 へ/助 歩き出そ[あるきだそ]/動 う/助動 || 向著遙遠的天空邁開步伐吧
もしも/副 道[みち]/名 に/助 迷っ[まよっ]/動 て/助 も/助 || 就算迷失了方向
君[きみ]/名 の/助 声[こえ]/名 を/助 思い出す[おもいだす]/動 から/助 || 因為我會想起你的聲音`;

  /* ================= 工具函式 ================= */
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const toHira = s => [...String(s)].map(c => { const n = c.codePointAt(0); return (n >= 0x30A1 && n <= 0x30F6) ? String.fromCodePoint(n - 0x60) : c; }).join('');
  const hasKanji = s => KANJI.test(s);
  const newId = () => 'song-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const lsGet = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  function lsSetStrict(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch (err) {
      if (err && (err.name === 'QuotaExceededError' || err.code === 22 || err.code === 1014)) {
        throw { code: 'quota_exceeded' };
      }
      throw err;
    }
  }
  const norm = s => String(s).replace(/\s+/g, '');
  const hasOwn = (o, k) => Boolean(o) && Object.prototype.hasOwnProperty.call(o, k);

  function safeDict(obj) {
    const out = Object.create(null);
    if (obj && typeof obj === 'object') {
      for (const [k, v] of Object.entries(obj)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        out[k] = v;
      }
    }
    return out;
  }

  function posSetting(k) {
    return hasOwn(S.settings.pos, k) ? S.settings.pos[k] : S.settings.pos.o;
  }

  function segments(surface, reading) {
    if (!reading || !hasKanji(surface)) return [{ t: surface }];
    const runs = [];
    for (const c of surface) {
      const k = KANJI.test(c);
      if (runs.length && runs[runs.length - 1].k === k) runs[runs.length - 1].t += c;
      else runs.push({ k, t: c });
    }
    // 防止惡意構造交替漢字假名導致正規表達式災難性回溯 (ReDoS)
    if (runs.length === 1 || runs.length > 12 || surface.length > 48 || reading.length > 96) {
      return [{ t: surface, r: toHira(reading) }];
    }
    const re = new RegExp('^' + runs.map(r => r.k ? '(.+?)' : escRe(toHira(r.t))).join('') + '$');
    const m = toHira(reading).match(re);
    if (!m) return [{ t: surface, r: toHira(reading) }];
    let g = 1;
    return runs.map(r => r.k ? { t: r.t, r: m[g++] } : { t: r.t });
  }

  /* 假名轉羅馬拼音：支援逐拍 (syl) 與連寫 (word) 模式，含促音、拗音與長音處理 */
  function kanaSyllables(str, particle, mode = 'syl') {
    const s = toHira(str);
    if (particle) { if (s === 'は') return ['wa']; if (s === 'へ') return ['e']; if (s === 'を') return ['o']; }
    const a = [...s], out = [];
    let dbl = false;
    const lastVowel = () => {
      for (let k = out.length - 1; k >= 0; k--) {
        const m = out[k].match(/[aeiou](?=[^aeiou]*$)/);
        if (m) return m[0];
      }
      return '';
    };
    for (let i = 0; i < a.length; i++) {
      const c = a[i], n = a[i + 1];
      if (c === 'っ') { if (mode === 'syl') { out.push('・'); continue; } dbl = true; continue; }
      if (c === 'ー') { out.push(lastVowel()); continue; }
      let syl;
      if (n && 'ゃゅょ'.includes(n) && KANA[c] && KANA[c].length > 1 && KANA[c].endsWith('i')) {
        const b = KANA[c], v = KANA[n].slice(1);
        syl = /^(sh|ch|j)/.test(b) ? b.slice(0, -1) + v : b.slice(0, -1) + 'y' + v;
        i++;
      } else if (n && 'ぁぃぅぇぉ'.includes(n) && KANA[c] && !'ぁぃぅぇぉゃゅょ'.includes(c)) {
        const stem = { ふ:'f',て:'t',で:'d',う:'w',ゔ:'v',ち:'ch',し:'sh',じ:'j',つ:'ts',と:'t',ど:'d' }[c] ?? KANA[c].slice(0, -1);
        syl = stem + KANA[n];
        i++;
      } else syl = KANA[c] ?? PUNCT[c] ?? c;
      if (dbl) {
        const cons = /^ch/.test(syl) ? 't' : (/^[bcdfghjklmpqrstvwxyz]/.test(syl) ? syl[0] : '');
        if (out.length) out[out.length - 1] += cons; else syl = cons + syl;
        dbl = false;
      }
      out.push(syl);
    }
    if (dbl) { if (out.length) out[out.length - 1] += '\u0001'; else out.push('\u0001'); }
    return out;
  }

  function kanaToRomaji(str, particle, mode = 'syl') {
    const sy = kanaSyllables(str, particle, mode).filter(Boolean);
    if (mode === 'syl') return sy.join(' ');
    return sy.map((x, k) => (x === 'n' && /^[aeiouy]/.test(sy[k + 1] || '')) ? "n'" : x).join('');
  }

  /* ---- 詞彙標記格式：漢字[よみ]{romaji}/詞性 ---- */
  function parseMarkup(str) {
    return String(str).trim().split(/[ \t]+/).filter(Boolean).map(piece => {
      const m = piece.match(/^(.*?)(?:\[([^\]]*)\])?(?:\{([^}]*)\})?(?:\/([^\/\[\]{}]+))?$/);
      const s = (m && m[1]) || piece, r = (m && m[2]) || '', ro = (m && m[3]) || '', code = (m && m[4]) || '他';
      const t = { s, r: hasKanji(s) ? toHira(r) : '', p: CODE2KEY[code] || 'o' };
      if (ro) t.ro = ro;
      return t;
    }).filter(t => t.s);
  }
  const tokensToMarkup = toks => toks.map(t => t.s + (t.r && hasKanji(t.s) ? `[${t.r}]` : '') + (t.ro ? `{${t.ro.replace(/ /g, '_')}}` : '') + '/' + (KEY2CODE[t.p] || '他')).join(' ');
  const lineText = l => l.un ? (l.src || '') : l.tokens.map(t => t.s).join('');

  const romaMode = () => (typeof S !== 'undefined' && S.settings.romaSep === 'word') ? 'word' : 'syl';
  const lineRoma = toks => tokenRomas(toks).filter(Boolean).join(romaMode() === 'syl' ? '  ' : ' ');
  function tokenRomas(toks) {
    const mode = romaMode();
    const romas = toks.map(t => {
      if (t.ro) return t.ro.replace(/_/g, ' ');
      if (!t.s.trim()) return '';
      if (hasKanji(t.s) && !t.r) return '';
      return kanaToRomaji(t.r || t.s, t.p === 'p', mode);
    });
    romas.forEach((r, k) => {
      if (r.endsWith('\u0001')) {
        const nx = romas[k + 1] || '';
        romas[k] = r.slice(0, -1) + (/^ch/.test(nx) ? 't' : /^[bcdfghjklmpqrstvwxyz]/.test(nx) ? nx[0] : '');
      }
    });
    return romas;
  }

  function tint(hex, a) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return 'transparent';
    const n = parseInt(m[1], 16);
    return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
  }

  function parseSerialized(text) {
    const out = [];
    let gap = 0;
    for (const raw of String(text).replace(/\r/g, '').split('\n')) {
      if (!raw.trim()) { if (out.length) gap++; continue; }
      const parts = raw.split('||');
      const tokens = parseMarkup(parts[0]);
      out.push({ tokens, src: tokens.map(t => t.s).join(''), zh: (parts[1] || '').trim(), ro: (parts.slice(2).join('||')).trim(), gap: Math.min(gap, 8) });
      gap = 0;
    }
    return out;
  }

  function serialize(song) {
    return song.lines.map((l, i) => (i && l.gap ? '\n'.repeat(l.gap) : '') + tokensToMarkup(l.un ? [{ s: l.src, r: '', p: 'o' }] : l.tokens)
      + ((l.zh || l.ro) ? ' || ' + (l.zh || '') : '') + (l.ro ? ' || ' + l.ro : '')).join('\n');
  }

  /* ================= 應用狀態 ================= */
  const DEMO = { id: 'demo', demo: true, title: '夜明けの駅', artist: '範例・原創短詩', lines: parseSerialized(DEMO_TEXT) };
  const S = {
    songs: [], cur: DEMO, edit: false, sel: null, job: null,
    sample: null, downloads: null, store: 'pending', storeNote: '', drawer: null,
    lib: { q: '', cat: '*', sel: new Set(), renaming: null, confirm: null, bulkCat: '' },
    settingsAt: lsGet('lyricbook.settingsAt') || 0,
    settings: { fu: true, ro: true, zh: true, size: 26, tgap: 42, fus: 44, ros: 40, zhs: 64, split: 67, romaSep: 'syl', exOrient: 'portrait', exFit: true, exVocab: false, pos: {} },
  };
  POS_DEF.forEach(p => { S.settings.pos[p.k] = { on: p.on, color: p.color }; });

  const VF = [['jp', '原日文'], ['kana', '讀音'], ['ro', '羅馬拼音'], ['pos', '詞性'], ['zh', '中文意思'], ['ex', '例句（N5）'], ['exk', '例句讀音'], ['exzh', '例句翻譯'], ['lyr', '歌詞原句'], ['song', '出處']];
  const VF_DEFAULT = { jp: true, kana: true, ro: true, pos: true, zh: true, ex: true, exk: false, exzh: true, lyr: true, song: true };
  const quizMode = q => q === true ? 'zh' : (['zh', 'jp'].includes(q) ? q : 'off');
  S.settings.vocab = { kata: true, quiz: 'off', fields: { ...VF_DEFAULT } };
  S.glossMem = Object.create(null);
  S.glossBusy = new Set();
  S.vbOff = new Set(lsGet('lyricbook.vbOff') || []);
  S.vbSort = lsGet('lyricbook.vbSort') || 'song';
  S.vbQ = '';

  let prefsTimer = null;
  const saveSettings = () => {
    S.settingsAt = Date.now();
    lsSet('lyricbook.settings', S.settings);
    lsSet('lyricbook.settingsAt', S.settingsAt);
    clearTimeout(prefsTimer);
    prefsTimer = setTimeout(() => Store.savePrefs(), 1200);
  };

  function mergeSettings(src) {
    const st = JSON.parse(JSON.stringify(S.settings));
    if (!src || typeof src !== 'object') return st;
    for (const k of ['fu', 'ro', 'zh', 'exFit', 'exVocab']) if (typeof src[k] === 'boolean') st[k] = src[k];
    const num = { size: [16, 44], tgap: [10, 120], fus: [25, 80], ros: [25, 80], zhs: [40, 110], split: [40, 85] };
    for (const [k, [a, b]] of Object.entries(num)) if (src[k] != null && src[k] !== '' && Number.isFinite(+src[k])) st[k] = Math.min(b, Math.max(a, Math.round(+src[k])));
    if (['syl', 'word'].includes(src.romaSep)) st.romaSep = src.romaSep;
    if (['portrait', 'landscape'].includes(src.exOrient)) st.exOrient = src.exOrient;
    if (src.pos && typeof src.pos === 'object') {
      for (const p of POS_DEF) {
        const v = hasOwn(src.pos, p.k) ? src.pos[p.k] : null;
        if (!v || typeof v !== 'object') continue;
        if (typeof v.on === 'boolean') st.pos[p.k].on = v.on;
        if (/^#[0-9a-f]{6}$/i.test(v.color || '')) st.pos[p.k].color = v.color;
      }
    }
    if (src.vocab && typeof src.vocab === 'object') {
      st.vocab = st.vocab || { kata: true, quiz: 'off', fields: { ...VF_DEFAULT } };
      if (typeof src.vocab.kata === 'boolean') st.vocab.kata = src.vocab.kata;
      if (src.vocab.quiz != null) st.vocab.quiz = quizMode(src.vocab.quiz);
      const f = src.vocab.fields || {};
      for (const [k] of VF) if (typeof f[k] === 'boolean') st.vocab.fields[k] = f[k];
    }
    return st;
  }

  // 開機讀取本機設定同樣透過 mergeSettings 嚴格驗證數值與色碼範圍
  const savedLocalSettings = lsGet('lyricbook.settings');
  if (savedLocalSettings) S.settings = mergeSettings(savedLocalSettings);

  function onPrefs(data) {
    if (!data || (data.updatedAt || 0) <= S.settingsAt) return;
    S.settings = mergeSettings(data.settings);
    S.settingsAt = data.updatedAt;
    lsSet('lyricbook.settings', S.settings);
    lsSet('lyricbook.settingsAt', S.settingsAt);
    renderLegend();
    renderSheet();
    if (S.drawer === 'settings' && !$('#drawer').hidden) openSettings();
  }

  const TXT = Object.assign({
    aiMissing: '尚未於首頁金鑰保險箱設定 Gemini API 金鑰',
    aiNewSong: '按下後會使用 Gemini API 自動分詞、標註讀音與詞性並翻譯中文，每 12 行約需數秒至十數秒。',
    aiNewSongOff: '尚未設定 Gemini API 金鑰，歌曲會先以原文建立；到「蘇的工具箱」首頁金鑰保險箱填入即可啟用自動分析。',
    noDownload: '目前無法下載檔案。',
    noDownloadShort: '無法下載檔案。',
    saved: '已同步至 GitHub Private Repo',
    sessionExpired: 'Gemini API 金鑰無效或已過期，請回首頁「金鑰保險箱」更新。',
    prefsSync: '設定會自動同步至您的 GitHub Private Repo，在其他裝置開啟就會自動套用。',
  }, window.__lbText || {});

  /* ================= 儲存與雲端同步層 ================= */
  const NO_CLOUD = '目前僅存於此瀏覽器（未連線 GitHub）';
  const Store = {
    mode: 'none',
    col: null,
    async init() {
      const db = window.__lbPlatform?.getDb?.() || null;
      if (db) {
        try { this.col = db.collection('lyricbook'); this.mode = 'db'; } catch { this.col = null; }
      }
      if (this.mode === 'db') {
        let confirmed = false;
        const t = setTimeout(() => {
          if (!confirmed) { S.storeNote = 'GitHub 雲端暫時連不上，顯示的可能不是最新內容'; renderStatus(); }
        }, 10000);
        this.unsub = this.col.onSnapshot(snap => {
          if (!snap.metadata.fromCache) { confirmed = true; clearTimeout(t); S.storeNote = ''; }
          const docs = snap.docs.filter(d => d.exists);
          const p = docs.find(d => d.id === 'prefs' && d.data()?.kind === 'prefs');
          if (p) onPrefs(JSON.parse(JSON.stringify(p.data())));
          onSongs(docs.filter(d => d.data()?.kind === 'song').map(d => ({ ...JSON.parse(JSON.stringify(d.data())), id: d.id })));
        }, () => {
          clearTimeout(t);
          S.storeNote = 'GitHub 資料無法讀取，已先切換為此瀏覽器暫存';
          this.mode = 'local';
          onSongs(lsGet('lyricbook.songs') || []);
        });
      } else {
        this.mode = 'local';
        onSongs(lsGet('lyricbook.songs') || []);
      }
      renderStatus();
    },
    async save(song) {
      const data = cleanSong(song);
      if (JSON.stringify(data).length > 250000) throw { code: 'too_big' };
      if (this.mode === 'db') {
        const withRev = () => (song._rev ? { ...data, _rev: song._rev } : data);
        try {
          const r = await this.col.doc(song.id).set(withRev());
          if (r?.rev) song._rev = r.rev;
          return;
        } catch (e) {
          // 網路瞬間波動重試時務必保留 _rev (GitHub SHA)，避免誤觸 422 衝突分叉
          if (e?.code === 'unavailable') {
            await new Promise(r => setTimeout(r, 600 + Math.random() * 800));
            const r2 = await this.col.doc(song.id).set(withRev());
            if (r2?.rev) song._rev = r2.rev;
            return;
          }
          if (['gh_auth', 'gh_forbidden'].includes(e?.code)) {
            this.toLocal(e?.msg);
          } else {
            throw e;
          }
        }
      }
      const all = (lsGet('lyricbook.songs') || []).filter(s => s.id !== song.id);
      all.push({ ...data, id: song.id });
      lsSetStrict('lyricbook.songs', all);
      onSongs(all);
    },
    async remove(id) {
      if (this.mode === 'db') {
        try {
          await this.col.doc(id).delete();
          return;
        } catch (e) {
          if (['gh_auth', 'gh_forbidden'].includes(e?.code)) {
            this.toLocal(e?.msg);
          } else {
            throw e;
          }
        }
      }
      const all = (lsGet('lyricbook.songs') || []).filter(s => s.id !== id);
      lsSet('lyricbook.songs', all);
      onSongs(all);
    },
    refresh() { this.col?.refresh?.(false); },
    toLocal(reason) {
      if (this.mode !== 'db') return;
      this.unsub?.();
      this.mode = 'local';
      const local = lsGet('lyricbook.songs') || [], ids = new Set(local.map(s => s.id));
      S.songs.forEach(s => { if (!s.demo && !ids.has(s.id)) local.push({ ...cleanSong(s), id: s.id }); });
      lsSet('lyricbook.songs', local);
      S.storeNote = NO_CLOUD;
      renderStatus();
      toast(reason || 'GitHub 寫入權限不足，歌曲已先安全保存在此瀏覽器。請確認 Token 已勾選 Private Repo 並開啟 Contents 讀寫權限。');
    },
    async savePrefs() {
      if (this.mode !== 'db') return;
      try { await this.col.doc('prefs').set({ kind: 'prefs', settings: JSON.parse(JSON.stringify(S.settings)), updatedAt: S.settingsAt }); } catch {}
    }
  };

  function cleanSong(song) {
    const glossPlain = {};
    if (song.gloss && typeof song.gloss === 'object') {
      for (const [k, v] of Object.entries(song.gloss)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        if (v && typeof v === 'object') glossPlain[k] = { base: String(v.base || ''), zh: String(v.zh || '') };
      }
    }
    return {
      kind: 'song',
      title: song.title || '未命名',
      artist: song.artist || '',
      cat: (song.cat || '').trim(),
      gloss: glossPlain,
      createdAt: song.createdAt || Date.now(),
      updatedAt: song.updatedAt || Date.now(),
      lines: song.lines.map(l => ({
        tokens: l.tokens.map(t => t.ro ? { s: t.s, r: t.r || '', p: t.p, ro: t.ro } : { s: t.s, r: t.r || '', p: t.p }),
        src: l.src || '', zh: l.zh || '', ro: l.ro || '', gap: l.gap || 0,
        un: !!l.un, stale: !!l.stale, warn: !!l.warn, zhGiven: !!l.zhGiven
      })),
      vocab: (song.vocab || []).map(v => ({
        id: v.id, s: v.s, r: v.r || '', p: v.p, base: v.base || '', br: v.br || '', zh: v.zh || '',
        ex: v.ex || '', exZh: v.exZh || '', sx: v.sx || '', sxk: v.sxk || '', sxZh: v.sxZh || '', at: v.at || 0, st: v.st || ''
      }))
    };
  }

  function onSongs(list) {
    S.songs = list.map(s => pending.get(s.id) || s);
    for (const p of pending.values()) if (!S.songs.some(s => s.id === p.id)) S.songs.push(p);
    if (S.cur && !S.cur.demo) {
      const i = S.songs.findIndex(s => s.id === S.cur.id);
      if (i >= 0) {
        const fresh = S.songs[i];
        const take = fresh !== S.cur && !pending.has(fresh.id) && !S.job && S.sel === null && (fresh.updatedAt || 0) > (S.cur.updatedAt || 0);
        if (take) { S.cur = fresh; renderSheet(); } else S.songs[i] = S.cur;
      } else if (S.job?.song === S.cur) S.songs.push(S.cur);
    } else if (S.cur?.demo && !S.touched) {
      const last = lsGet('lyricbook.last');
      const pick = S.songs.find(s => s.id === last) || S.songs[0];
      if (pick) { S.cur = pick; sortSongs(); renderAll(); return; }
    }
    sortSongs();
    renderSelect();
    renderStatus();
    if (S.drawer === 'lib' && !$('#drawer').hidden) renderLibrary();
  }
  const sortSongs = () => S.songs.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

  /* ---- 分類管理 ---- */
  const UNCAT = '未分類';
  const catOf = s => (s?.cat || '').trim();
  function categories() {
    const m = new Map();
    S.songs.forEach(s => { const c = catOf(s); m.set(c, (m.get(c) || 0) + 1); });
    return [...m.entries()].sort((a, b) => !a[0] ? 1 : !b[0] ? -1 : a[0].localeCompare(b[0], 'zh-Hant'));
  }
  const catDatalist = id => `<datalist id="${id}">${categories().filter(([c]) => c).map(([c]) => `<option value="${esc(c)}"></option>`).join('')}</datalist>`;
  function setCat(s, c) { c = (c || '').trim(); if (catOf(s) === c) return; s.cat = c; markDirty(s); }

  /* ---- 節流佇列存檔 ---- */
  const pending = new Map();
  let saveTimer = null, saving = false;
  const SAVE_DELAY = +window.__lbSaveDelay || 800;
  function markDirty(song = S.cur) {
    if (!song || song.demo) return;
    song.updatedAt = Date.now();
    pending.set(song.id, song);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, SAVE_DELAY);
    renderStatus();
  }
  async function flush() {
    if (saving) { clearTimeout(saveTimer); saveTimer = setTimeout(flush, 400); return; }
    saving = true;
    renderStatus();
    for (const [id, song] of [...pending]) {
      pending.delete(id);
      try { await Store.save(song); }
      catch (e) {
        if (e?.code === 'conflict') { keepBothVersions(song); continue; }
        toast(e?.code === 'too_big' ? '這首歌太長，無法整首存成一筆，請拆成兩首。'
          : e?.code === 'quota_exceeded' ? '儲存空間已滿，請先刪掉幾首舊歌。'
          : (e?.msg || '儲存失敗，稍後會在下一次修改時重試。'));
      }
    }
    saving = false;
    renderStatus();
  }

  function keepBothVersions(song) {
    const copy = { ...JSON.parse(JSON.stringify(cleanSong(song))), id: newId(), title: (song.title || '未命名') + '（這台裝置的版本）' };
    delete copy.kind;
    S.songs.push(copy);
    pending.set(copy.id, copy);
    song.updatedAt = 0;
    delete song._rev;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 300);
    if (S.cur === song && S.sel !== null) S.sel = null;
    Store.refresh();
    sortSongs();
    renderSelect();
    toast(`「${song.title || '未命名'}」在另一台裝置也改過。兩個版本都保留了：這台的修改另存成「${copy.title}」。`);
  }

  /* ================= 畫面渲染 ================= */
  function renderAll() { renderSelect(); renderLegend(); renderStatus(); renderNotice(); renderSheet(); renderProgress(); }

  function renderSelect() {
    const sel = $('#song-select');
    const opt = s => `<option value="${esc(s.id)}">${esc(s.title || '未命名')}${s.artist ? ' — ' + esc(s.artist) : ''}</option>`;
    sel.innerHTML = categories().map(([c]) => `<optgroup label="${esc(c || UNCAT)}">${S.songs.filter(s => catOf(s) === c).map(opt).join('')}</optgroup>`).join('')
      + `<optgroup label="範例"><option value="demo">夜明けの駅</option></optgroup>`;
    sel.value = S.cur?.id || 'demo';
  }

  function renderStatus() {
    const el = $('#status');
    let t = '';
    if (S.cur?.demo) t = '';
    else if (saving || pending.size) t = '同步儲存中…';
    else if (Store.mode === 'db') t = TXT.saved;
    else if (Store.mode === 'local') t = '已存在此瀏覽器';
    if (S.storeNote) t = S.storeNote;
    el.textContent = t;
    $('#btn-reanalyze').hidden = !S.cur || !!S.cur.demo;
    $('#btn-reanalyze').disabled = !!S.job;
    $('#btn-edit').classList.toggle('on', S.edit);
    const editLbl = $('#btn-edit-lbl');
    if (editLbl) editLbl.textContent = S.edit ? '完成編輯' : '編輯模式';
  }

  function renderLegend() {
    $('#legend').innerHTML = `<span class="lbl">詞性標示</span>` + POS_DEF.map(p => {
      const st = posSetting(p.k);
      return `<button type="button" class="chip${st.on ? ' on' : ''}" data-pos="${p.k}" style="--c:${esc(st.color)}" aria-pressed="${st.on}"><i></i>${esc(p.zh)}</button>`;
    }).join('');
  }

  function renderNotice() {
    const el = $('#notice');
    if (S.cur?.demo) {
      el.hidden = false;
      el.innerHTML = `<div class="notice-in"><span>這是一段示範用的原創短詩。按「新增歌曲」貼上你要學的日文歌詞，Gemini AI 會自動加上假名、羅馬拼音、詞性與中文翻譯。</span><button type="button" class="btn small" id="btn-copy-demo">把範例存成我的歌曲</button></div>`;
    } else if (S.cur && S.cur.lines.some(needsAI) && !S.job) {
      const n = S.cur.lines.filter(needsAI).length;
      el.hidden = false;
      el.innerHTML = `<div class="notice-in"><span>還有 ${n} 行改過文字或尚未分析，讀音可能不完整。</span>${S.sample ? `<button type="button" class="btn small" id="btn-analyze-rest">用 Gemini 分析未完成的行</button>` : '<span>尚未設定 Gemini 金鑰，可在首頁金鑰保險箱設定或進入編輯模式手動輸入。</span>'}${S.lastReply ? '<button type="button" class="btn small" id="btn-last-reply">查看 AI 的回覆</button>' : ''}</div>`;
    } else el.hidden = true;
  }

  function renderProgress() {
    const el = $('#progress'), j = S.job;
    if (!j) { el.hidden = true; return; }
    el.hidden = false;
    const pct = Math.round(j.done / j.total * 100);
    el.innerHTML = `<div class="progress-in"><span>Gemini AI 分析中 ${j.done}/${j.total} 段</span><div class="track"><div class="fill" style="width:${Math.max(4, pct)}%"></div></div><button type="button" class="btn small" id="btn-stop">停止</button></div>`;
  }

  const sheetStyle = () => { const st = S.settings; return `--jp:${st.size}px;--tgap:${st.tgap / 100}em;--fus:${st.fus / 100};--ros:${st.ros / 100};--zhs:${st.zhs / 100};--cols:minmax(0,${st.split}fr) minmax(0,${100 - st.split}fr)`; };
  const sheetMods = () => { const st = S.settings; return (st.fu ? '' : ' no-fu') + (st.ro ? '' : ' no-ro') + (st.zh ? '' : ' no-zh'); };
  function applySheetVars() {
    const sh = $('#sheet'), st = S.settings;
    sh.style.cssText = sheetStyle();
    sh.classList.toggle('no-fu', !st.fu);
    sh.classList.toggle('no-ro', !st.ro);
    sh.classList.toggle('no-zh', !st.zh);
    sh.classList.toggle('editing', S.edit);
  }

  function lineHTML(l, i) {
    const toks = l.un ? [{ s: l.src, r: '', p: 'o' }] : l.tokens;
    const romas = tokenRomas(toks);
    const blank = !lineText(l).trim();
    const jp = blank ? `<span class="zh empty">（空白行，請在下方輸入歌詞）</span>` : toks.map((t, k) => {
      if (!t.s.trim()) return `<span class="tok sp"></span>`;
      const st = posSetting(t.p);
      const hl = !l.un && st.on;
      const segs = segments(t.s, t.r).map(sg => `<span class="seg"><span class="fu">${sg.r ? esc(sg.r) : ''}</span><span class="ch">${esc(sg.t)}</span></span>`).join('');
      const inv = !l.un && !S._noInv && S._vk?.has(t.s + '|' + t.p);
      return `<span class="tok${hl ? ' hl' : ''}${inv ? ' inv' : ''}" data-li="${i}" data-ti="${k}" style="--c:${esc(st.color)};--cb:${tint(st.color, .18)}" title="${esc((POS_DEF.find(p => p.k === t.p) || POS_DEF[7]).zh)}"><span class="segs">${segs}</span><span class="ro">${esc(romas[k])}</span></span>`;
    }).join('');
    const rol = l.ro ? `<div class="rol">${esc(l.ro)}</div>` : '';
    const zh = l.zh ? `<div class="zh">${esc(l.zh)}</div>` : `<div class="zh empty">${l.busy ? '' : (S.edit ? '（點此加入翻譯）' : '')}</div>`;
    const gapStyle = i && l.gap ? ` style="margin-top:calc(var(--gapu) * ${l.gap})"` : '';
    const ctrl = `<div class="ctrl" aria-label="段落間距"><button type="button" data-act="gap+" data-i="${i}" aria-label="增加上方間距">＋</button><span class="gv">${l.gap || 0}</span><button type="button" data-act="gap-" data-i="${i}" aria-label="減少上方間距">－</button></div>`;
    const warn = (S.edit && l.warn) ? `<span class="warn-dot" title="分段結果和原文不完全一致">⚠ 請檢查</span>`
      : (S.edit && l.stale && !l.busy) ? `<span class="warn-dot" title="文字改過，改動處的讀音要等重新分析">待重新分析</span>` : '';
    return `<div class="row${l.busy ? ' busy' : ''}${l.un ? ' un' : ''}${l.ro ? ' has-rol' : ''}${S.sel === i ? ' sel' : ''}" data-i="${i}"${gapStyle}>
      <span class="no">${i + 1}</span>${ctrl}<div class="jpc"><div class="jpl">${jp}${warn}</div>${rol}</div>${zh}</div>${S.sel === i ? editorHTML(l, i) : ''}`;
  }

  const posOptions = cur => POS_DEF.map(p => `<option value="${p.k}" ${p.k === cur ? 'selected' : ''}>${esc(p.zh)}</option>`).join('');
  const tokRow = t => `<div class="tk-row">
    <input data-tk="s" value="${esc(t.s)}" aria-label="詞">
    <input data-tk="r" value="${esc(t.r || '')}" placeholder="${hasKanji(t.s) ? 'よみ' : '—'}" aria-label="讀音（平假名）">
    <select data-tk="p" aria-label="詞性">${posOptions(t.p)}</select>
    <input data-tk="ro" value="${esc(t.ro || '')}" placeholder="自動" spellcheck="false" aria-label="這個詞的拼音" style="font-family:var(--f-ro)">
    <button type="button" class="btn small" data-act="tk-del" title="刪除這個詞" aria-label="刪除這個詞">✕</button></div>`;

  function readTokGrid() {
    return [...document.querySelectorAll('.tk-row')].map(r => {
      const s = r.querySelector('[data-tk="s"]').value.trim();
      if (!s) return null;
      const rd = r.querySelector('[data-tk="r"]').value.trim(), ro = r.querySelector('[data-tk="ro"]').value.trim();
      const t = { s, r: hasKanji(s) ? toHira(rd) : '', p: r.querySelector('[data-tk="p"]').value || 'o' };
      if (ro) t.ro = ro;
      return t;
    }).filter(Boolean);
  }

  function editorHTML(l, i) {
    const toks = l.un ? (l.src ? [{ s: l.src, r: '', p: 'o' }] : []) : l.tokens;
    return `<div class="editor" data-editor="${i}">
      <label>日文歌詞（直接修改文字；改了之後按「套用」，這行會自動重新分析）
        <input id="le-text" value="${esc(lineText(l))}" lang="ja" style="font-family:var(--f-jp);font-size:17px" placeholder="輸入這一行的日文歌詞"></label>
      <label>羅馬拼音（整行自訂：依旋律斷句、照口音改寫都可以；留白則自動產生）
        <span style="display:flex;gap:6px"><input id="le-ro" value="${esc(l.ro || '')}" placeholder="${esc(lineRoma(toks))}" spellcheck="false" style="font-family:var(--f-ro)"><button type="button" class="btn small" data-act="fill-ro" data-i="${i}">填入自動拼音</button></span></label>
      <label>中文翻譯<input id="le-zh" value="${esc(l.zh || '')}" style="font-family:var(--f-zh)"></label>
      <details id="le-adv" ${S.advOpen ? 'open' : ''}><summary>逐詞調整：讀音、詞性、單詞拼音</summary>
        <div class="tk-head"><span>詞</span><span>讀音</span><span>詞性</span><span>拼音</span><span></span></div>
        <div id="tk-list">${toks.map(tokRow).join('')}</div>
        <button type="button" class="btn small" data-act="tk-add" style="margin-top:6px">＋ 加一個詞</button>
        <div class="hint" style="margin-top:6px">在這裡改讀音、詞性或拼音不會觸發重新分析。若上方的歌詞文字也改了，會以上方文字為準並重新分析。</div>
      </details>
      <div class="hint">改了歌詞文字後，翻譯會保留；想讓 AI 一起重新翻譯，就把中文欄清空再套用。快捷鍵：在欄位中按 Enter 套用、Esc 關閉。</div>
      <div class="acts">
        <button type="button" class="btn primary small" data-act="apply" data-i="${i}">套用</button>
        ${S.sample ? `<button type="button" class="btn small" data-act="reanalyze" data-i="${i}">AI 重新分析這行</button>` : ''}
        <button type="button" class="btn small" data-act="insert" data-i="${i}">在下方插入一行</button>
        <button type="button" class="btn small danger" data-act="del" data-i="${i}">刪除這行</button>
        <span class="grow"></span>
        <button type="button" class="btn small" data-act="close">關閉</button>
      </div></div>`;
  }

  function renderSheet() {
    applySheetVars();
    const s = S.cur, sh = $('#sheet');
    if (!s) { sh.innerHTML = `<div class="empty-state">還沒有歌曲。按「新增歌曲」貼上歌詞。</div>`; return; }
    sh.innerHTML = sheetInner(s);
    $('#pop').hidden = true;
    renderVocabSection();
    if (S.sel !== null) {
      const ta = $('#le-text');
      if (ta && !S._noFocus) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
    }
  }

  function sheetInner(s) {
    S._vk = new Set((s.vocab || []).map(v => v.s + '|' + v.p));
    const head = S.edit && !s.demo
      ? `<div class="head"><div class="meta-edit"><input class="t" id="ed-title" value="${esc(s.title)}" aria-label="歌名"><input id="ed-artist" value="${esc(s.artist || '')}" placeholder="歌手" aria-label="歌手"><input id="ed-cat" list="cat-list-ed" value="${esc(s.cat || '')}" placeholder="分類（例：Mr.Children、練習中）" aria-label="分類">${catDatalist('cat-list-ed')}</div>
         <div class="meta-edit"><span id="del-zone"><button type="button" class="btn small danger" data-act="del-song">刪除這首歌</button></span></div></div>`
      : `<div class="head"><div><h1>${esc(s.title || '未命名')}</h1>${s.artist ? `<div class="artist">${esc(s.artist)}</div>` : ''}</div><div class="colhd">中文翻譯</div></div>`;
    return head + (s.lines.length ? s.lines.map(lineHTML).join('') : `<div class="empty-state">這首歌沒有歌詞。</div>`);
  }

  function readingHTML(s) {
    const e = S.edit, sel = S.sel;
    S.edit = false;
    S.sel = null;
    S._noInv = true;
    try { return sheetInner(s); } finally { S.edit = e; S.sel = sel; S._noInv = false; }
  }

  /* ================= 顯示設定抽屜 ================= */
  function openSettings() {
    S.drawer = 'settings';
    const st = S.settings, d = $('#drawer');
    d.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between"><h2>顯示設定</h2><button type="button" class="btn small" data-close>關閉</button></div>
    <div><h3>詞性與顏色</h3>${POS_DEF.map(p => `<div class="posrow">
        <input type="checkbox" id="pos-on-${p.k}" data-pos-on="${p.k}" ${posSetting(p.k).on ? 'checked' : ''}>
        <label class="nm" for="pos-on-${p.k}">${esc(p.zh)}<small>${esc(p.jp)}・代碼 ${esc(p.code)}</small></label>
        <input type="color" id="pos-c-${p.k}" data-pos-c="${p.k}" value="${esc(posSetting(p.k).color)}" aria-label="${esc(p.zh)} 顏色"></div>`).join('')}
      <button type="button" class="btn small" id="btn-reset-colors" style="margin-top:6px">恢復預設顏色</button></div>
    <div><h3>顯示的行</h3>
      <label class="opt"><input type="checkbox" id="opt-fu" ${st.fu ? 'checked' : ''}> 上方：漢字的平假名</label>
      <label class="opt"><input type="checkbox" id="opt-ro" ${st.ro ? 'checked' : ''}> 下方：羅馬拼音</label>
      <label class="opt"><input type="checkbox" id="opt-zh" ${st.zh ? 'checked' : ''}> 右側：中文翻譯</label></div>
    <div><h3>羅馬拼音分隔</h3>
      <label class="opt"><input type="radio" name="rsep" value="syl" ${st.romaSep !== 'word' ? 'checked' : ''}> 每個假名空一格，促音寫成 ・（ki mi　wa／ma ・ te）</label>
      <label class="opt"><input type="radio" name="rsep" value="word" ${st.romaSep === 'word' ? 'checked' : ''}> 整個詞連寫（kimi wa／matte）</label>
      <p style="margin:4px 0 0;font-size:12px;color:var(--faint)">只影響自動產生的拼音；你自己改寫過的拼音不會變。</p></div>
    <div><h3>左右版面寬度</h3>
      <label class="range"><span>日文 <b id="v-split">${st.split}</b>% ／ 中文 <b id="v-split2">${100 - st.split}</b>%</span><input type="range" id="opt-split" min="40" max="85" value="${st.split}"></label>
      <button type="button" class="btn small" id="btn-reset-split" style="justify-self:start;margin-top:4px">恢復 2 : 1</button></div>
    <div><h3>字級與間距</h3>
      <label class="range"><span>日文字級 <b id="v-size">${st.size}</b> px</span><input type="range" id="opt-size" min="16" max="44" value="${st.size}"></label>
      <label class="range"><span>上方假名字級 <b id="v-fus">${st.fus}</b>%（相對日文字級）</span><input type="range" id="opt-fus" min="25" max="80" value="${st.fus}"></label>
      <label class="range"><span>下方羅馬拼音字級 <b id="v-ros">${st.ros}</b>%（相對日文字級）</span><input type="range" id="opt-ros" min="25" max="80" value="${st.ros}"></label>
      <label class="range"><span>中文翻譯字級 <b id="v-zhs">${st.zhs}</b>%（相對日文字級）</span><input type="range" id="opt-zhs" min="40" max="110" value="${st.zhs}"></label>
      <label class="range"><span>詞與詞的間距 <b id="v-tgap">${st.tgap}</b>%</span><input type="range" id="opt-tgap" min="10" max="120" value="${st.tgap}"></label></div>
    <p style="margin:0;font-size:12px;color:var(--faint)">段落之間的空白在「編輯模式」中用每行左側的 ＋／－ 調整。</p>
    <div><h3>設定的保存</h3>
      <p class="note" style="color:var(--muted)">這些設定所有歌曲共用，新增的歌會直接套用。${Store.mode === 'db' ? esc(TXT.prefsSync) : '目前只存在這個瀏覽器（尚未連上 GitHub Private Repo）。'}</p>
      <button type="button" class="btn small" id="btn-prefs-io" style="margin-top:8px">匯出／匯入設定</button></div>`;
    d.hidden = false;
    $('#modal').hidden = true;
    $('#scrim').hidden = false;
  }

  function closeOverlays() {
    $('#drawer').hidden = true;
    $('#modal').hidden = true;
    $('#scrim').hidden = true;
    $('#modal').classList.remove('wide');
    S.drawer = null;
    S.lib.renaming = null;
    S.lib.confirm = null;
    if (S.vbOpen) { S.vbOpen = false; S.vEdit = null; renderVocabSection(); }
  }

  /* ================= 歌曲庫 ================= */
  function openLibrary() {
    S.drawer = 'lib';
    const d = $('#drawer');
    d.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between"><h2>歌曲庫</h2><button type="button" class="btn small" data-close>關閉</button></div>
      <div class="lib-tools">
        <input id="lib-q" type="search" placeholder="搜尋歌名、歌手、分類" value="${esc(S.lib.q)}" aria-label="搜尋歌曲">
        <select id="lib-cat" aria-label="篩選分類"></select>
      </div>
      <p class="note">勾選歌曲可以一次移到某個分類。分類在「編輯模式」的歌名下方也能改。</p>
      <div class="lib-list" id="lib-list"></div>
      <div class="lib-bulk" id="lib-bulk" hidden></div>
      <div class="lib-io"><h3>備份與搬移</h3>
        <p class="note">把全部歌曲（含讀音、翻譯、生字簿）和顯示設定匯出成一個 JSON 檔，可以備份或跨版本搬移。匯入後若已連上 GitHub Private Repo 會自動同步，同一首歌以較新版本為準，不會刪除現有歌曲。</p>
        <div class="line"><button type="button" class="btn small" id="bk-export">匯出全部資料</button>
          <label class="btn small" style="color:var(--ink);font-size:12.5px">匯入資料<input type="file" id="bk-file" accept=".json,application/json" hidden></label></div></div>`;
    d.hidden = false;
    $('#modal').hidden = true;
    $('#scrim').hidden = false;
    renderLibrary();
  }

  function renderLibrary() {
    const L = S.lib, cats = categories(), sel = $('#lib-cat');
    if (!sel) return;
    if (L.cat !== '*' && !cats.some(([c]) => c === L.cat)) L.cat = '*';
    sel.innerHTML = `<option value="*">全部分類（${S.songs.length} 首）</option>` + cats.map(([c, n]) => `<option value="${esc(c)}">${esc(c || UNCAT)}（${n}）</option>`).join('');
    sel.value = L.cat;
    for (const id of [...L.sel]) if (!S.songs.some(s => s.id === id)) L.sel.delete(id);
    renderLibList();
  }

  function renderLibList() {
    const L = S.lib, list = $('#lib-list'), bulk = $('#lib-bulk');
    if (!list) return;
    const q = L.q.trim().toLowerCase();
    const match = s => (!q || `${s.title || ''} ${s.artist || ''} ${catOf(s)}`.toLowerCase().includes(q)) && (L.cat === '*' || catOf(s) === L.cat);
    const groups = categories().map(([c]) => [c, S.songs.filter(s => catOf(s) === c && match(s)).sort((a, b) => (a.title || '').localeCompare(b.title || '', 'ja'))]).filter(g => g[1].length);
    const head = c => {
      if (L.renaming === c) return `<div class="lib-gh"><input id="cat-new" value="${esc(c)}" aria-label="新的分類名稱"><button type="button" class="btn small primary" data-act="cat-rename-ok" data-cat="${esc(c)}">確定</button><button type="button" class="btn small" data-act="cat-cancel">取消</button>
        <span class="note" style="flex-basis:100%">改成已有的分類名稱，就會把兩個分類合併。</span></div>`;
      const n = S.songs.filter(s => catOf(s) === c).length;
      const confirm = (L.confirm?.type === 'cat' && L.confirm.cat === c)
        ? `<span class="warnx">解散「${esc(c)}」？${n} 首歌會移到「${UNCAT}」，歌曲本身不會刪除。</span><button type="button" class="btn small danger" data-act="cat-del-ok" data-cat="${esc(c)}">解散</button><button type="button" class="btn small" data-act="cat-cancel">取消</button>` : '';
      return `<div class="lib-gh"><span class="nm">${esc(c || UNCAT)}</span><span class="n">${n}</span><span class="sp"></span>${c && !confirm ? `<button type="button" class="btn small" data-act="cat-rename" data-cat="${esc(c)}">改名</button><button type="button" class="btn small" data-act="cat-del" data-cat="${esc(c)}">解散分類</button>` : ''}${confirm}</div>`;
    };
    list.innerHTML = groups.length
      ? groups.map(([c, songs]) => `<div class="lib-group">${head(c)}${songs.map(s => `<div class="lib-row${S.cur?.id === s.id ? ' cur' : ''}">
          <input type="checkbox" id="ls-${esc(s.id)}" data-libsel="${esc(s.id)}" ${L.sel.has(s.id) ? 'checked' : ''} aria-label="選取 ${esc(s.title || '未命名')}">
          <div class="t" data-open="${esc(s.id)}" role="button" tabindex="0"><b>${esc(s.title || '未命名')}</b>${s.artist ? `<small>${esc(s.artist)}</small>` : ''}</div></div>`).join('')}</div>`).join('')
      : `<p class="note">${S.songs.length ? '沒有符合的歌曲。' : '還沒有歌曲。按「新增歌曲」貼上歌詞，或由下方「匯入資料」匯入備份檔。'}</p>`;
    list.insertAdjacentHTML('beforeend', `<div class="lib-group"><div class="lib-gh"><span class="nm">範例</span></div><div class="lib-row${S.cur?.demo ? ' cur' : ''}"><span></span><div class="t" data-open="demo" role="button" tabindex="0"><b>夜明けの駅</b><small>原創示範短詩</small></div></div></div>`);
    const n = L.sel.size;
    bulk.hidden = !n;
    if (n) bulk.innerHTML = L.confirm?.type === 'bulk'
      ? `<div style="color:var(--danger);font-size:13px">確定刪除所選的 ${n} 首？刪除後無法復原。</div>
         <div class="line"><button type="button" class="btn small danger" data-act="bulk-del-ok">刪除 ${n} 首</button><button type="button" class="btn small" data-act="cat-cancel">取消</button></div>`
      : `<div style="font-size:13px">已選 ${n} 首</div>
         <div class="line"><input id="bulk-cat" list="cat-list-bulk" value="${esc(L.bulkCat)}" placeholder="選擇或輸入分類（留白＝未分類）" aria-label="目標分類">${catDatalist('cat-list-bulk')}<button type="button" class="btn small primary" data-act="bulk-move">移到這個分類</button></div>
         <div class="line"><button type="button" class="btn small" data-act="bulk-clear">取消選取</button><button type="button" class="btn small danger" data-act="bulk-del">刪除所選</button></div>`;
  }

  async function handleLibAct(t) {
    const a = t.dataset.act || '', L = S.lib, c = t.dataset.cat;
    if (!/^(cat|bulk)-/.test(a)) return false;
    switch (a) {
      case 'cat-rename': L.renaming = c; L.confirm = null; renderLibList(); $('#cat-new')?.focus(); return true;
      case 'cat-rename-ok': {
        const nv = ($('#cat-new')?.value || '').trim();
        S.songs.filter(s => catOf(s) === c).forEach(s => setCat(s, nv));
        if (L.cat === c) L.cat = nv || '*';
        L.renaming = null;
        toast(nv ? `已改名為「${nv}」。` : `已移到「${UNCAT}」。`);
        break;
      }
      case 'cat-cancel': L.renaming = null; L.confirm = null; break;
      case 'cat-del': L.confirm = { type: 'cat', cat: c }; L.renaming = null; break;
      case 'cat-del-ok': S.songs.filter(s => catOf(s) === c).forEach(s => setCat(s, '')); if (L.cat === c) L.cat = '*'; L.confirm = null; toast(`已解散「${c}」。`); break;
      case 'bulk-move': {
        const nv = (L.bulkCat || '').trim(), n = L.sel.size;
        [...L.sel].forEach(id => { const s = S.songs.find(x => x.id === id); if (s) setCat(s, nv); });
        L.sel.clear(); L.bulkCat = '';
        toast(`已將 ${n} 首移到「${nv || UNCAT}」。`);
        break;
      }
      case 'bulk-clear': L.sel.clear(); L.confirm = null; break;
      case 'bulk-del': L.confirm = { type: 'bulk' }; break;
      case 'bulk-del-ok': {
        const ids = [...L.sel]; L.sel.clear(); L.confirm = null;
        if (S.job && ids.includes(S.job.song?.id)) stopJob();
        ids.forEach(id => pending.delete(id));
        S.songs = S.songs.filter(s => !ids.includes(s.id));
        if (ids.includes(S.cur?.id)) { S.cur = S.songs[0] || DEMO; S.sel = null; S.edit = false; }
        renderAll(); renderLibrary();
        let fail = 0;
        for (const id of ids) { try { await Store.remove(id); } catch { fail++; } }
        toast(fail ? `有 ${fail} 首刪除失敗，請再試一次。` : `已刪除 ${ids.length} 首。`);
        return true;
      }
    }
    renderLibrary();
    renderSelect();
    return true;
  }

  /* ================= 完整備份匯出與匯入 ================= */
  function backupJSON() {
    const songs = S.songs.filter(s => !s.demo).map(s => ({ ...cleanSong(s), id: s.id }));
    return JSON.stringify({ app: 'lyricbook', kind: 'backup', version: 1, exportedAt: new Date().toISOString(), settings: S.settings, songs }, null, 1);
  }
  async function exportBackup() {
    if (!S.downloads) { toast(TXT.noDownloadShort); return; }
    const n = S.songs.filter(s => !s.demo).length;
    if (!n) { toast('還沒有歌曲可以匯出。'); return; }
    const d = new Date(), pad = x => String(x).padStart(2, '0');
    await saveFile(`歌詞對讀簿-備份-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.json`, backupJSON());
  }

  function sanitizeSong(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.lines)) return null;
    const id = String(raw.id || '').replace(/[^A-Za-z0-9_\-.~:@+]/g, '_').slice(0, 100);
    if (!id || id === '.' || id === '..' || id.includes('..') || id === 'prefs' || id === 'demo' || id === '__proto__' || id === 'constructor' || id === 'prototype') return null;
    const str = v => typeof v === 'string' ? v : '', num = v => Number.isFinite(+v) ? +v : 0, posK = k => POS_DEF.some(p => p.k === k) ? k : 'o';
    const lines = raw.lines.filter(l => l && typeof l === 'object').map(l => {
      const tokens = (Array.isArray(l.tokens) ? l.tokens : []).filter(t => t && typeof t.s === 'string' && t.s).map(t => {
        const o = { s: t.s, r: str(t.r), p: posK(t.p) };
        if (str(t.ro)) o.ro = t.ro;
        return o;
      });
      const line = { tokens, src: str(l.src), zh: str(l.zh), ro: str(l.ro), gap: Math.max(0, Math.min(8, Math.round(num(l.gap)))), un: !!l.un, stale: !!l.stale, warn: !!l.warn, zhGiven: !!l.zhGiven };
      if (!line.tokens.length) { line.tokens = [{ s: line.src, r: '', p: 'o' }]; line.un = true; }
      return line;
    }).filter(l => l.src || l.tokens.some(t => t.s));
    const vocab = (Array.isArray(raw.vocab) ? raw.vocab : []).filter(v => v && typeof v.s === 'string' && v.s).map(v => ({
      id: str(v.id) || ('v' + Math.random().toString(36).slice(2, 10)), s: v.s, r: str(v.r), p: posK(v.p), base: str(v.base), br: str(v.br), zh: str(v.zh),
      ex: str(v.ex), exZh: str(v.exZh), sx: str(v.sx), sxk: str(v.sxk), sxZh: str(v.sxZh), at: num(v.at), st: str(v.st) === 'pending' ? 'err' : str(v.st)
    }));
    const gloss = Object.create(null);
    if (raw.gloss && typeof raw.gloss === 'object') {
      for (const [k, g] of Object.entries(raw.gloss)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        if (g && typeof g === 'object' && str(g.zh)) gloss[k] = { base: str(g.base), zh: g.zh };
      }
    }
    return { id, title: str(raw.title) || '未命名', artist: str(raw.artist), cat: str(raw.cat).trim(), gloss, createdAt: num(raw.createdAt) || Date.now(), updatedAt: num(raw.updatedAt), lines, vocab };
  }
  // 供 byok-shim.js 讀取 GitHub 遠端 JSON 時共用清洗器
  window.__lbSanitizeSong = sanitizeSong;

  function previewBackup(text) {
    let obj;
    try { obj = JSON.parse(text); } catch { toast('這個檔案不是有效的備份檔（JSON 格式錯誤）。'); return; }
    const rawSongs = Array.isArray(obj?.songs) ? obj.songs : (obj?.kind === 'song' ? [obj] : null);
    if (!rawSongs) { toast('這個檔案裡沒有歌曲資料。'); return; }
    const songs = rawSongs.map(sanitizeSong).filter(Boolean);
    let add = 0, upd = 0, old = 0;
    songs.forEach(x => { const c = S.songs.find(s => s.id === x.id); if (!c) add++; else if ((x.updatedAt || 0) > (c.updatedAt || 0)) upd++; else old++; });
    S.bk = { songs, settings: obj?.settings && typeof obj.settings === 'object' ? obj.settings : null };
    const bad = rawSongs.length - songs.length;
    const m = $('#modal');
    m.classList.remove('wide');
    m.innerHTML = `<h2>匯入資料</h2>
      <p>檔案裡有 ${songs.length} 首歌${obj?.exportedAt ? `（匯出時間：${esc(String(obj.exportedAt).slice(0, 16).replace('T', ' '))}）` : ''}。</p>
      <div class="exp-opt"><b>匯入後</b><p>新增 ${add} 首、更新 ${upd} 首（檔案裡的版本較新）、略過 ${old} 首（這裡的版本一樣新或更新）。${bad ? `另有 ${bad} 筆格式不正確，會略過。` : ''}現有的歌都不會被刪除。${Store.mode === 'db' ? '匯入後會自動同步至您的 GitHub Private Repo。' : ''}</p>
        ${S.bk.settings ? '<label class="opt"><input type="checkbox" id="bk-set" checked> 同時套用檔案裡的顯示設定（詞性顏色、字級、生字簿欄位等）</label>' : ''}</div>
      <div class="acts"><button type="button" class="btn" data-close>取消</button><button type="button" class="btn primary" id="bk-go" ${add + upd || S.bk.settings ? '' : 'disabled'}>匯入</button></div>`;
    m.hidden = false;
    $('#drawer').hidden = true;
    S.drawer = null;
    $('#scrim').hidden = false;
  }

  function applyBackup(withSettings) {
    const bk = S.bk;
    if (!bk) return;
    let add = 0, upd = 0;
    for (const song of bk.songs) {
      const i = S.songs.findIndex(s => s.id === song.id);
      if (i >= 0) {
        const cur = S.songs[i];
        if ((song.updatedAt || 0) <= (cur.updatedAt || 0) || S.job?.song === cur) continue;
        if (cur._rev) song._rev = cur._rev;
        S.songs[i] = song;
        if (S.cur === cur) { S.cur = song; S.sel = null; }
        upd++;
      } else { S.songs.push(song); add++; }
      if (!song.updatedAt) song.updatedAt = Date.now();
      pending.set(song.id, song);
    }
    if (withSettings && bk.settings) { S.settings = mergeSettings(bk.settings); saveSettings(); }
    S.bk = null;
    if (add + upd) { clearTimeout(saveTimer); saveTimer = setTimeout(flush, 300); }
    if (S.cur?.demo && S.songs.length && add) { S.cur = S.songs.find(s => !s.demo) || S.cur; S.touched = true; }
    sortSongs();
    closeOverlays();
    renderAll();
    toast(`已匯入：新增 ${add} 首、更新 ${upd} 首${withSettings ? '，並套用顯示設定' : ''}。`);
  }

  /* ================= 整首重新分析 ================= */
  const customRomaCount = s => s.lines.filter(l => l.ro || l.tokens.some(t => t.ro)).length;
  function clearCustomRoma(s) { s.lines.forEach(l => { l.ro = ''; l.tokens.forEach(t => { delete t.ro; }); }); }
  function openReanalyze() {
    const s = S.cur;
    if (!s || s.demo) return;
    const m = $('#modal'), n = s.lines.length, nRo = customRomaCount(s), chunks = Math.ceil(n / 12);
    m.classList.remove('wide');
    m.innerHTML = `<h2>AI 重新分析整首</h2>
      <p>讓 Gemini AI 重新為「${esc(s.title || '未命名')}」的 ${n} 行分詞，並標上讀音和詞性。分成 ${chunks} 段處理，過程中可隨時按「停止」。</p>
      <label class="opt"><input type="checkbox" id="ra-zh"> 同時重新翻譯中文（不勾就保留現有翻譯）</label>
      ${nRo ? `<label class="opt"><input type="checkbox" id="ra-ro" checked> 清除 ${nRo} 行自訂的羅馬拼音，改用最新的自動拼音</label>` : ''}
      <p>分詞、讀音、詞性會換成新的結果，你在分詞欄手動改過的部分也會被取代；段落間距和分類會保留。如果只是想讓新的拼音規則生效，用「只清除自訂拼音」就好，不需要重新分析。</p>
      ${S.sample ? '' : `<p style="color:var(--danger)">${esc(TXT.aiMissing)}，所以不能重新分析。</p>`}
      <div class="acts">${nRo ? '<button type="button" class="btn" id="ra-clear-ro">只清除自訂拼音</button>' : ''}<span class="grow"></span><button type="button" class="btn" data-close>取消</button><button type="button" class="btn primary" id="ra-go" ${S.sample && !S.job ? '' : 'disabled'}>開始重新分析</button></div>`;
    m.hidden = false;
    $('#drawer').hidden = true;
    $('#scrim').hidden = false;
  }

  /* ================= 設定匯出／匯入 ================= */
  const prefsJSON = () => JSON.stringify({ app: 'lyricbook', kind: 'settings', version: 1, settings: S.settings }, null, 2);
  function openPrefsIO() {
    const m = $('#modal');
    m.classList.remove('wide');
    m.innerHTML = `<h2>匯出／匯入設定</h2>
      <p>包含詞性顏色與開關、字級、間距、左右寬度、拼音分隔和輸出版面。不包含歌曲內容。</p>
      <textarea class="mono" id="pio-text" spellcheck="false" style="min-height:220px">${esc(prefsJSON())}</textarea>
      <div class="acts" style="justify-content:flex-start">
        <button type="button" class="btn" id="pio-dl" ${S.downloads ? '' : 'disabled'}>下載設定檔</button>
        <button type="button" class="btn" id="pio-copy">複製文字</button>
        <label class="btn" style="display:inline-flex;color:var(--ink);font-size:14px">從檔案匯入<input type="file" id="pio-file" accept=".json,application/json,text/plain" hidden></label>
        <span class="grow"></span>
        <button type="button" class="btn" data-close>關閉</button>
        <button type="button" class="btn primary" id="pio-apply">套用上方文字</button>
      </div>`;
    m.hidden = false;
    $('#drawer').hidden = true;
    S.drawer = null;
    $('#scrim').hidden = false;
  }
  function importPrefs(text) {
    let obj;
    try { obj = JSON.parse(text); } catch { toast('看不懂這段設定，請確認是從「匯出」複製或下載的完整內容。'); return; }
    const src = obj && obj.settings ? obj.settings : obj;
    if (!src || typeof src !== 'object') { toast('這段內容裡沒有設定。'); return; }
    S.settings = mergeSettings(src);
    saveSettings();
    renderAll();
    closeOverlays();
    toast('已套用設定。');
  }

  /* ================= 新增歌曲與全文編輯 ================= */
  function openNewSong() {
    const m = $('#modal');
    m.classList.remove('wide');
    m.innerHTML = `<h2>新增歌曲</h2>
      <div class="two"><label>歌名<input id="f-title" placeholder="例：sign"></label><label>歌手<input id="f-artist" placeholder="例：Mr.Children"></label></div>
      <label>分類（選填，可選既有分類或輸入新的）<input id="f-cat" list="cat-list-new" value="${esc(S.lib.cat !== '*' ? S.lib.cat : '')}">${catDatalist('cat-list-new')}</label>
      <label>日文歌詞（一行一句，空一行代表換段落）<textarea id="f-jp" placeholder="把日文歌詞貼在這裡"></textarea></label>
      <label>已有的中文翻譯（選填，行數和上面的非空白行對應；不填就由 Gemini AI 翻譯）<textarea id="f-zh" style="min-height:90px;font-family:var(--f-zh)"></textarea></label>
      <p>${esc(S.sample ? TXT.aiNewSong : TXT.aiNewSongOff)}</p>
      <div class="acts"><button type="button" class="btn" data-close>取消</button><button type="button" class="btn primary" id="f-go">${S.sample ? '建立並分析' : '建立'}</button></div>`;
    m.hidden = false;
    $('#scrim').hidden = false;
    $('#f-title').focus();
  }

  const plainLyrics = s => s.lines.map((l, i) => (i && l.gap ? '\n'.repeat(l.gap) : '') + lineText(l)).join('\n');
  function openFullEdit(tab) {
    if (!S.cur) return;
    S.fe = { tab: tab || S.fe?.tab || 'lyr', ask: null };
    $('#modal').classList.remove('wide');
    renderFullEdit();
    $('#modal').hidden = false;
    $('#drawer').hidden = true;
    $('#scrim').hidden = false;
  }

  function renderFullEdit() {
    const s = S.cur, m = $('#modal'), tab = S.fe.tab;
    const tabs = [['lyr', '歌詞（純文字）'], ['zh', '中文翻譯'], ['adv', '進階：含讀音與詞性']];
    let body = '';
    if (tab === 'lyr') {
      S.fe.orig = plainLyrics(s);
      body = `<p>直接修改日文歌詞，一行一句；空一行代表換段落（空幾行就隔幾格）。按「套用」後只有<b>改過或新增的行</b>會重新分析，其他行的讀音、翻譯、自訂拼音都不受影響。改過的行會保留原本的翻譯。</p>
        <textarea id="fe-text" lang="ja" spellcheck="false" style="min-height:360px">${esc(S.fe.orig)}</textarea>`;
    } else if (tab === 'zh') {
      S.fe.orig = s.lines.map(l => l.zh || '').join('\n');
      body = `<p>左邊是日文，右邊直接改翻譯。清空某一行的翻譯，再按「AI 重新分析」就能只補翻那幾行。</p>
        <div class="zh-table">${s.lines.map((l, i) => `<div class="zt-jp${i && l.gap ? ' gap' : ''}" lang="ja">${esc(lineText(l)) || '—'}</div><input data-zh="${i}" value="${esc(l.zh || '')}" aria-label="第 ${i + 1} 行翻譯">`).join('')}</div>`;
    } else {
      S.fe.orig = serialize(s);
      body = `<p>完整資料格式，適合備份或大量修正：<code>漢字[よみ]{拼音}/詞性 …… || 中文 || 整行拼音</code>。詞性代碼：名、動、形、副、助、助動、接、他。</p>
        <textarea class="mono" id="fe-text" spellcheck="false">${esc(S.fe.orig)}</textarea>`;
    }
    const ask = S.fe.ask ? `<div class="fe-ask">這個分頁的修改還沒套用。<button type="button" class="btn small primary" data-fe="apply-switch">套用後切換</button><button type="button" class="btn small" data-fe="discard-switch">放棄修改</button><button type="button" class="btn small" data-fe="stay">留在這裡</button></div>` : '';
    m.innerHTML = `<h2>全文編輯</h2>
      <div class="tabs" role="tablist">${tabs.map(([k, n]) => `<button type="button" class="tab${k === tab ? ' on' : ''}" role="tab" aria-selected="${k === tab}" data-fe-tab="${k}">${n}</button>`).join('')}</div>
      ${ask}${body}
      <div class="acts"><button type="button" class="btn" data-close>關閉</button><button type="button" class="btn primary" id="fe-go">${s.demo ? '套用（範例不會儲存）' : '套用'}</button></div>`;
  }

  function feCurrent() {
    if (S.fe.tab === 'zh') return [...document.querySelectorAll('[data-zh]')].map(x => x.value.trim()).join('\n');
    return $('#fe-text')?.value ?? '';
  }
  const feDirty = () => feCurrent() !== S.fe.orig;

  function applyPlainLyrics(song, text) {
    const rows = [];
    let gap = 0;
    for (const raw of String(text).replace(/\r/g, '').split('\n')) {
      const t = raw.trim();
      if (!t) { if (rows.length) gap++; continue; }
      rows.push({ t, gap: Math.min(gap, 8) });
      gap = 0;
    }
    const old = song.lines, O = old.map(l => norm(lineText(l))), N = rows.map(r => norm(r.t)), n = O.length, m = N.length;
    const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
    for (let a = n - 1; a >= 0; a--) for (let b = m - 1; b >= 0; b--) dp[a][b] = O[a] === N[b] ? dp[a + 1][b + 1] + 1 : Math.max(dp[a + 1][b], dp[a][b + 1]);
    const out = [], changed = [];
    let a = 0, b = 0, oBuf = [], nBuf = [];
    const flushBuf = () => {
      nBuf.forEach((r, k) => {
        const prev = oBuf[k];
        let l;
        if (prev) { l = { ...prev, tokens: prev.tokens.map(t => ({ ...t })), ro: '', gap: r.gap, busy: false }; retext(l, r.t); }
        else l = { src: r.t, tokens: [{ s: r.t, r: '', p: 'o' }], un: true, zh: '', ro: '', gap: r.gap };
        out.push(l);
        changed.push(out.length - 1);
      });
      oBuf = []; nBuf = [];
    };
    while (a < n || b < m) {
      if (a < n && b < m && O[a] === N[b]) { flushBuf(); const l = old[a]; l.gap = rows[b].gap; out.push(l); a++; b++; }
      else if (b < m && (a >= n || dp[a][b + 1] >= dp[a + 1][b])) { nBuf.push(rows[b]); b++; }
      else { oBuf.push(old[a]); a++; }
    }
    flushBuf();
    song.lines = out;
    return changed;
  }

  function applyFullEdit() {
    const s = S.cur, tab = S.fe.tab;
    if (!feDirty()) return 'same';
    if (tab === 'lyr') {
      const changed = applyPlainLyrics(s, $('#fe-text').value);
      S.sel = null; markDirty(s); renderAll();
      if (changed.length && S.sample && !S.job) { runAnalysis(s, changed); toast(`已套用，有 ${changed.length} 行變動，正在使用 Gemini AI 重新分析。`); }
      else if (changed.length) toast(`已套用，有 ${changed.length} 行變動。${S.job ? '目前有分析在進行，結束後再按「分析未完成的行」。' : '尚未設定 Gemini API 金鑰，這幾行先顯示原文。'}`);
      else toast('已套用（只調整了段落間距）。');
    } else if (tab === 'zh') {
      document.querySelectorAll('[data-zh]').forEach(x => { const l = s.lines[+x.dataset.zh]; if (l) l.zh = x.value.trim(); });
      markDirty(s); renderSheet(); toast('翻譯已更新。');
    } else {
      s.lines = parseSerialized($('#fe-text').value); S.sel = null; markDirty(s); renderAll();
      toast(s.demo ? '已套用到範例（不會儲存）。' : '已套用。');
    }
    return 'applied';
  }

  /* ================= Gemini AI 歌詞分析 ================= */
  const HARD = new Set(['bad_key', 'no_credit', 'bad_model', 'session_expired', 'rate_limited', 'prompt_too_large']);
  function errMsg(e) {
    return ({
      rate_limited: 'Gemini API 免費額度或頻率暫時達上限，請稍候再按「分析未完成的行」。',
      session_expired: TXT.sessionExpired,
      prompt_too_large: '歌詞太長，請拆成兩首建立。',
      refused: e?.msg || 'Gemini 安全機制暫時拒絕處理其中一段，可切換模型或手動編輯那幾行。',
      invalid_json: '有一段回覆格式不正確，按「分析未完成的行」再試一次。'
    })[e?.code] || (e?.msg || `有一段分析中斷了（${e?.code || 'unknown'}），按「分析未完成的行」再試一次。`);
  }

  function buildPrompt(song, all, idxs, retranslate) {
    const ctx = all.map((t, i) => `[${i}] ${t}`).join('\n');
    const skipZh = !retranslate && idxs.every(i => song.lines[i].zh);
    return `You are annotating Japanese song lyrics for a Taiwanese learner of Japanese.
Song: ${song.title || '(untitled)'}${song.artist ? ' / ' + song.artist : ''}

Full lyrics, for context (line numbers in brackets):
${ctx}

Annotate ONLY these lines: ${idxs.map(i => '[' + i + ']').join(' ')}

For each of those lines:
1. Split the line into words following standard Japanese school grammar (学校文法). Keep a verb or adjective stem together with its inflected ending (待っ, 消え, 冷たく), but give particles (助詞) and auxiliary verbs (助動詞: て/た/ない/たい/ます/う/よう/れる/られる/せる etc.) their own tokens. A な-adjective with its ending is one 形 token (静かな, 静かに). Pronouns count as 名.
2. Concatenating the surfaces of a line's tokens must reproduce the line exactly, character by character, except that whitespace is left out. Punctuation and symbols are their own 他 tokens; copy quotation brackets such as 「 」 『 』 exactly as written, never as " marks. Latin words stay as written, tagged by their role.
3. Reading: for every token containing kanji, give its reading in hiragana as it is sung in this song (use the song's special reading where the lyric is known to use one; otherwise the standard reading). For tokens without kanji give "".
4. Part-of-speech code, exactly one of: 名 (名詞・代名詞), 動 (動詞), 形 (形容詞・形容動詞), 副 (副詞), 助 (助詞), 助動 (助動詞), 接 (接続詞), 他 (連体詞・感動詞・接頭辞・接尾辞・記号・other).
5. zh: ${skipZh ? 'translations already exist, so set zh to "".' : 'a natural Traditional Chinese translation (Taiwan usage) of that line, consistent with the meaning of the surrounding lines.'}

Reply in the plain-text format below and nothing else: no JSON, no code fences, no commentary.
For each requested line, write "@" and its number from the brackets above, then one token per row as  surface|reading|code  (leave the reading empty when there is none), then one row  #zh|translation  (empty after the bar when no translation is needed). Return a block for every requested line.

Example:
@${idxs[0]}
夜明け|よあけ|名
の||助
駅|えき|名
「||他
#zh|在黎明的車站`;
  }

  function parseReply(text) {
    const lines = [];
    let cur = null;
    for (let raw of String(text || '').replace(/\r/g, '').split('\n')) {
      raw = raw.trim();
      if (!raw || /^```/.test(raw)) continue;
      let m = raw.match(/^@\s*\[?(\d+)\]?\s*$/);
      if (m) { cur = { i: +m[1], t: [], zh: '' }; lines.push(cur); continue; }
      if (!cur) continue;
      m = raw.match(/^#zh\s*\|(.*)$/i);
      if (m) { cur.zh = m[1].trim(); continue; }
      const parts = raw.split('|');
      if (parts.length >= 3) cur.t.push([parts[0].trim(), parts[1].trim(), parts.slice(2).join('|').trim()]);
      else if (parts.length === 2) cur.t.push([parts[0].trim(), '', parts[1].trim()]);
    }
    if (lines.some(l => l.t.length)) return { lines };
    const s = String(text || ''), a = s.search(/[\[{]/), b = Math.max(s.lastIndexOf('}'), s.lastIndexOf(']'));
    if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch {} }
    return { lines: [] };
  }

  const POS_ALIAS = Object.assign(Object.create(null), {
    '名詞': 'n', '代名詞': 'n', 'noun': 'n', 'pronoun': 'n', '動詞': 'v', 'verb': 'v',
    '形容詞': 'adj', '形容動詞': 'adj', 'adjective': 'adj', '副詞': 'adv', 'adverb': 'adv',
    '助詞': 'p', 'particle': 'p', '助動詞': 'aux', 'auxiliary': 'aux', '接続詞': 'conj', 'conjunction': 'conj'
  });
  const posKey = x => { x = String(x ?? '').trim(); return CODE2KEY[x] || POS_ALIAS[x] || POS_ALIAS[x.toLowerCase()] || (POS_DEF.some(p => p.k === x) ? x : 'o'); };

  function normToken(a) {
    let t = null;
    if (Array.isArray(a)) t = { s: a[0], r: a[1], p: a[2] };
    else if (a && typeof a === 'object') t = { s: a.s ?? a.surface ?? a.text ?? a.word ?? a.w, r: a.r ?? a.reading ?? a.yomi ?? a.kana, p: a.p ?? a.pos };
    if (!t) return null;
    const s = String(t.s ?? '').trim();
    if (!s) return null;
    return { s, r: hasKanji(s) ? toHira(String(t.r ?? '').trim()) : '', p: posKey(t.p) };
  }

  const qn = s => String(s).replace(/[「」『』“”"'‘’＂]/g, '"');
  function restoreSurfaces(tokens, text) {
    const orig = [...norm(text)], parts = tokens.map(t => [...norm(t.s)]), flat = parts.flat();
    if (flat.length !== orig.length || qn(flat.join('')) !== qn(orig.join(''))) return;
    let p = 0;
    tokens.forEach((t, k) => { const n = parts[k].length; if (n) { t.s = orig.slice(p, p + n).join(''); p += n; } });
  }

  function applyResult(song, idxs, res, retranslate) {
    const items = Array.isArray(res) ? res : Array.isArray(res?.lines) ? res.lines : Array.isArray(res?.result) ? res.result : (res && typeof res === 'object' && (res.t || res.tokens)) ? [res] : [];
    const left = [...idxs], done = new Set();
    items.forEach((it, k) => {
      const raw = it?.t ?? it?.tokens;
      if (!Array.isArray(raw)) return;
      const tokens = raw.map(normToken).filter(Boolean);
      if (!tokens.length) return;
      const joined = qn(norm(tokens.map(t => t.s).join('')));
      let i = left.find(j => song.lines[j] && qn(norm(lineText(song.lines[j]))) === joined);
      if (i === undefined) { const n = Number(it?.i ?? it?.index ?? it?.line); if (left.includes(n) && song.lines[n]) i = n; }
      if (i === undefined && idxs.length === 1 && items.length === 1 && song.lines[idxs[0]]) i = idxs[0];
      if (i === undefined && items.length === idxs.length && left.includes(idxs[k]) && song.lines[idxs[k]]) i = idxs[k];
      if (i === undefined || !song.lines[i]) return;
      const l = song.lines[i];
      restoreSurfaces(tokens, lineText(l));
      l.warn = norm(tokens.map(t => t.s).join('')) !== norm(lineText(l));
      l.tokens = tokens; l.un = false; l.stale = false; l.src = tokens.map(t => t.s).join('');
      if ((retranslate || !l.zh) && it.zh) l.zh = String(it.zh).trim();
      done.add(i);
      left.splice(left.indexOf(i), 1);
    });
    return done;
  }

  function carryTokens(oldToks, text) {
    const A = [...oldToks.map(t => t.s).join('')], B = [...text], n = A.length, m = B.length;
    const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
    for (let a = n - 1; a >= 0; a--) for (let b = m - 1; b >= 0; b--) dp[a][b] = A[a] === B[b] ? dp[a + 1][b + 1] + 1 : Math.max(dp[a + 1][b], dp[a][b + 1]);
    const map = new Array(n).fill(-1);
    for (let a = 0, b = 0; a < n && b < m;) { if (A[a] === B[b]) { map[a] = b; a++; b++; } else if (dp[a + 1][b] >= dp[a][b + 1]) a++; else b++; }
    const kept = [];
    let ai = 0;
    for (const t of oldToks) {
      const len = [...t.s].length, idx = map.slice(ai, ai + len);
      ai += len;
      if (len && idx.every((v, k) => v >= 0 && v === idx[0] + k)) kept.push({ start: idx[0], end: idx[0] + len, t });
    }
    const out = [];
    let cur = 0;
    for (const k of kept) {
      if (k.start < cur) continue;
      if (k.start > cur) out.push({ s: B.slice(cur, k.start).join(''), r: '', p: 'o' });
      out.push({ ...k.t });
      cur = k.end;
    }
    if (cur < m) out.push({ s: B.slice(cur).join(''), r: '', p: 'o' });
    return out;
  }

  function retext(l, text) {
    if (l.un || !l.tokens.length) { l.src = text; l.tokens = [{ s: text, r: '', p: 'o' }]; l.un = true; l.stale = false; }
    else { l.tokens = carryTokens(l.tokens, text); l.src = text; l.un = false; l.stale = true; }
    l.warn = false;
  }

  const needsAI = l => !!(l.un || l.stale);
  async function runAnalysis(song, idxs, opts = {}) {
    if (!S.sample) { toast('尚未於首頁金鑰保險箱設定 Gemini API 金鑰，請先設定或改用編輯模式手動輸入。'); return; }
    if (S.job) { toast('上一次的分析還在進行。'); return; }
    if (!idxs.length) return;
    const chunks = [];
    for (let k = 0; k < idxs.length; k += 12) chunks.push(idxs.slice(k, k + 12));
    const job = { song, ctls: new Set(), done: 0, total: chunks.length, stopped: false, err: null, failed: new Set() };
    S.job = job;
    idxs.forEach(i => { if (song.lines[i]) song.lines[i].busy = true; });
    renderAll();
    const all = song.lines.map(lineText);
    let q = 0;
    const worker = async () => {
      while (!job.stopped && q < chunks.length) {
        const ch = chunks[q++], ctl = new AbortController();
        job.ctls.add(ctl);
        try {
          const { text } = await S.sample(buildPrompt(song, all, ch, opts.retranslate), { signal: ctl.signal, cache: false });
          const done = applyResult(song, ch, parseReply(text), opts.retranslate);
          ch.forEach(i => { if (!done.has(i)) job.failed.add(i); });
          if (done.size < ch.length) { S.lastReply = { text, asked: ch, got: [...done] }; console.warn('[lyricbook] 部分行未完成解析', S.lastReply); }
        } catch (e) {
          ch.forEach(i => job.failed.add(i));
          if (e?.code !== 'cancelled') {
            job.err = job.err || e;
            if (e?.text) S.lastReply = { text: e.text, asked: ch, got: [], code: e.code };
            console.warn('[lyricbook] 分析失敗', e);
            if (HARD.has(e?.code)) stopJob();
          }
        } finally {
          job.ctls.delete(ctl);
          job.done++;
          ch.forEach(i => { if (song.lines[i]) song.lines[i].busy = false; });
          // 若分析期間歌曲已被使用者刪除，禁止 markDirty 避免已刪歌曲復活
          if (S.songs.includes(song)) markDirty(song);
          if (S.cur === song) renderSheet();
          renderProgress();
        }
      }
    };
    await Promise.all([worker(), worker()]);
    song.lines.forEach(l => l.busy = false);
    S.job = null;
    const nf = job.stopped ? 0 : job.failed.size;
    if (job.err) toast(errMsg(job.err));
    else if (nf) toast(`有 ${nf} 行沒有拿到分析結果，原本的內容已保留。可以按「用 Gemini 分析未完成的行」或單行的「AI 重新分析這行」再試。`);
    else if (!job.stopped) toast('Gemini AI 分析完成！發現錯字或分段不對，可以進入編輯模式修正。');
    renderAll();
  }
  function stopJob() { const j = S.job; if (!j) return; j.stopped = true; j.ctls.forEach(c => c.abort()); }

  /* ================= 輸出：直接列印 / PDF / 可列印 HTML ================= */
  const LIBS = Object.assign({
    h2c: 'vendor/html2canvas.min.js',
    pdf: 'vendor/jspdf.umd.min.js',
  }, window.__lbLibs || {});

  const loadScript = src => new Promise((res, rej) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing?.dataset.ok) return res();
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => { s.dataset.ok = '1'; res(); };
    s.onerror = () => rej(new Error('load'));
    document.head.appendChild(s);
  });
  const fileBase = s => (s.title || '歌詞').replace(/[\\/:*?"<>|]/g, '_').trim() || '歌詞';

  let cachedAppCss = null;
  async function getAppCssText() {
    if (cachedAppCss !== null) return cachedAppCss;
    try {
      const link = document.getElementById('app-css-link');
      const r = await fetch(link?.getAttribute('href') || './app.css?v=1.5.0', { cache: 'no-cache' });
      if (r.ok) { cachedAppCss = await r.text(); return cachedAppCss; }
    } catch {}
    // Fallback：由 document.styleSheets 抽取同源規則
    try {
      for (const sheet of document.styleSheets) {
        if (sheet.ownerNode?.id === 'app-css-link') {
          cachedAppCss = [...sheet.cssRules].map(rule => rule.cssText).join('\n');
          return cachedAppCss;
        }
      }
    } catch {}
    return '';
  }

  function openExport() {
    if (!S.cur) return;
    const m = $('#modal'), can = !!S.downloads, st = S.settings;
    m.classList.remove('wide');
    m.innerHTML = `<h2>輸出／列印</h2>
      <p>會照目前畫面的設定輸出（詞性顏色、字級、左右寬度、要顯示哪幾行），不含編輯工具與頂部導覽列。</p>
      <div class="exp-opt"><b>版面</b>
        <div style="display:flex;gap:18px;flex-wrap:wrap">
          <label class="opt"><input type="radio" name="exo" id="exo-p" value="portrait" ${st.exOrient !== 'landscape' ? 'checked' : ''}> A4 直式</label>
          <label class="opt"><input type="radio" name="exo" id="exo-l" value="landscape" ${st.exOrient === 'landscape' ? 'checked' : ''}> A4 橫式</label></div>
        <label class="opt"><input type="checkbox" id="ex-fit" ${st.exFit ? 'checked' : ''}> 一句一行，不換行</label>
        <p>勾選後，若有句子放不下，整份會一起等比例縮小，讓最長的那句剛好排滿一行。歌詞句子長的話，選橫式字會比較大。</p></div>
      <div class="exp-opt"><b>附加內容</b>
        ${(S.cur.vocab || []).length
          ? `<label class="opt"><input type="checkbox" id="ex-vocab" ${st.exVocab ? 'checked' : ''}> 附上這首歌的生字簿（${S.cur.vocab.length} 個，從新的一頁開始）</label>
             <p>生字簿會照目前選的欄位輸出${st.vocab.quiz !== 'off' ? `；目前是「${st.vocab.quiz === 'jp' ? '遮住日文' : '遮住中文'}」複習模式，遮住的地方會留白` : ''}。要調整欄位，請到頁面最下方的生字簿設定。</p>`
          : '<p>這首歌還沒有生字，所以沒有生字簿可以附上。</p>'}</div>
      <div class="exp-opt"><b>快速列印</b><p>直接叫出瀏覽器列印視窗，可立即送印表機或另存為文字清晰的向量 PDF。</p>
        <div><button type="button" class="btn primary" id="x-print">立即列印本頁</button></div></div>
      <div class="exp-opt"><b>下載 PDF（圖片排版）</b><p>使用本機內建引擎直接產生 A4 PDF，會盡量在句子之間換頁（圖片格式，適合手機／平板保存）。</p>
        <div><button type="button" class="btn" id="x-pdf" ${can ? '' : 'disabled'}>下載 PDF</button></div></div>
      <div class="exp-opt"><b>下載可列印 HTML 檔</b><p>獨立單檔，保留「一句一行」等比例縮放與 A4 直／橫式設定，用 Chrome／Edge 開啟列印最精準。</p>
        <div><button type="button" class="btn" id="x-html" ${can ? '' : 'disabled'}>下載 HTML</button></div></div>
      ${can ? '' : `<p style="color:var(--danger)">${esc(TXT.noDownload)}</p>`}
      <div class="acts"><button type="button" class="btn" data-close>關閉</button></div>`;
    m.hidden = false;
    $('#scrim').hidden = false;
  }

  function widenToFit(sizer, sheet) {
    const frac = S.settings.zh ? S.settings.split / 100 : 1;
    for (let n = 0; n < 5; n++) {
      let over = 0;
      sheet.querySelectorAll('.jpl,.rol').forEach(el => { over = Math.max(over, el.scrollWidth - el.clientWidth); });
      if (over <= 1) return;
      sizer.style.width = (sizer.offsetWidth + over / frac + 8) + 'px';
    }
  }

  function songVocabBlock(song) {
    if (!S.settings.exVocab || !(song.vocab || []).length) return '';
    const f = S.settings.vocab.fields, cols = VF.filter(([k]) => f[k] && k !== 'song');
    if (!cols.length) return '';
    return vocabPrintBlock(`生字簿：${song.title || ''}`, cols, song.vocab.map(v => ({ song, v })));
  }

  async function printableHTML(song) {
    const st = S.settings, land = st.exOrient === 'landscape', fit = !!st.exFit;
    const vb = songVocabBlock(song);
    const P = land ? 1032 : 703;
    const frac = st.zh ? st.split / 100 : 1;
    const css = await getAppCssText();
    const fonts = document.getElementById('app-fonts').href;
    return `<!doctype html><html lang="ja" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(song.title || '歌詞')}</title><link rel="stylesheet" href="${esc(fonts)}"><style>${css}
body{padding:20px 16px;background:#fff}
.printbar{max-width:1240px;margin:0 auto 12px;display:flex;justify-content:flex-end;gap:10px;align-items:center;color:var(--muted);font-size:13px}
main{max-width:none}
.sheet.export{margin:0 auto;background:var(--paper)}
${VP_CSS}
.vp-page{margin:40px auto 0}
@page{size:A4 ${land ? 'landscape' : 'portrait'};margin:12mm}
@media print{
  *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  body{padding:0;background:#fff}.printbar{display:none}main{padding:0}
  .sheet.export{zoom:var(--pz,1);margin:0}
  .row{break-inside:avoid}.head{break-after:avoid}
  .vp-page{break-before:page;margin:0}
}
</style></head><body class="force-light">
<div class="printbar"><span>A4 ${land ? '橫式' : '直式'}${fit ? '・一句一行' : ''}${vb ? '・附生字簿' : ''}</span><button type="button" class="btn primary" id="btn-print-doc">列印／另存 PDF</button></div>
<main><div class="sheet export${fit ? ' nowrap' : ''}${sheetMods()}" style="${sheetStyle()};width:${P}px">${readingHTML(song)}</div>${vb ? `<section class="vprint vp-page" style="width:${P}px">${vb}</section>` : ''}</main>
<script>(function(){var P=${P},F=${frac},FIT=${fit};
var btn=document.getElementById('btn-print-doc');if(btn)btn.addEventListener('click',function(){window.print();});
function fit(){var sh=document.querySelector('.sheet'),W=P;sh.style.width=W+'px';
if(FIT)for(var n=0;n<5;n++){var o=0;sh.querySelectorAll('.jpl,.rol').forEach(function(e){o=Math.max(o,e.scrollWidth-e.clientWidth)});if(o<=1)break;W+=o/F+8;sh.style.width=W+'px';}
document.documentElement.style.setProperty('--pz',String(P/W));}
fit();if(document.fonts)document.fonts.ready.then(fit);window.addEventListener('load',fit);window.addEventListener('beforeprint',fit);})();<\/script>
</body></html>`;
  }

  async function buildPDF(song) {
    await Promise.all([loadScript(LIBS.h2c), loadScript(LIBS.pdf)]);
    const st = S.settings, land = st.exOrient === 'landscape';
    const box = document.createElement('div');
    box.className = 'force-light export-box';
    box.style.width = (land ? 1410 : 960) + 'px';
    box.innerHTML = `<div class="sheet export${st.exFit ? ' nowrap' : ''}${sheetMods()}" style="${sheetStyle()}">${readingHTML(song)}</div>`;
    document.body.appendChild(box);
    let vbox = null;
    try {
      await document.fonts.ready;
      const sheet = box.firstElementChild;
      if (st.exFit) widenToFit(box, sheet);
      const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: land ? 'landscape' : 'portrait' });
      const geo = { M: 12, PW: (land ? 297 : 210) - 24, PH: (land ? 210 : 297) - 24 }, state = { first: true };
      await addPages(pdf, sheet, '.head,.row', geo, state, Math.min(2, 9000 / box.offsetWidth));
      const vb = songVocabBlock(song);
      if (vb) {
        ensureVPStyle();
        vbox = document.createElement('div');
        vbox.className = 'export-box';
        vbox.style.width = (land ? 1410 : 960) + 'px';
        vbox.innerHTML = `<section class="vprint" style="padding:4px 6px">${vb}</section>`;
        document.body.appendChild(vbox);
        await addPages(pdf, vbox.firstElementChild, 'h2,tr', geo, state, 2);
      }
      return pdf.output('blob');
    } finally { box.remove(); vbox?.remove(); }
  }

  async function addPages(pdf, el, cutSel, { M, PW, PH }, state, scale) {
    const box0 = el.getBoundingClientRect();
    scale = Math.max(0.6, Math.min(scale, Math.sqrt(14e6 / Math.max(1, box0.width * box0.height))));
    const canvas = await window.html2canvas(el, { scale, backgroundColor: '#ffffff', logging: false });
    const pxPerMm = canvas.width / PW, pageH = Math.floor(PH * pxPerMm);
    const top0 = el.getBoundingClientRect().top, k = canvas.width / el.getBoundingClientRect().width;
    const cuts = [...el.querySelectorAll(cutSel)].map(r => Math.round((r.getBoundingClientRect().bottom - top0) * k));
    let y = 0;
    while (y < canvas.height - 2) {
      let end = Math.min(y + pageH, canvas.height);
      if (end < canvas.height) { const ok = cuts.filter(v => v > y + pageH * 0.3 && v <= end); if (ok.length) end = Math.max(...ok); }
      const h = end - y, pc = document.createElement('canvas');
      pc.width = canvas.width; pc.height = h;
      const g = pc.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, pc.width, h);
      g.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
      if (!state.first) pdf.addPage();
      state.first = false;
      pdf.addImage(pc.toDataURL('image/jpeg', 0.92), 'JPEG', M, M, PW, h / pxPerMm);
      y = end;
    }
  }

  async function saveFile(filename, data) {
    try { await S.downloads.save({ filename, data }); toast('已下載。'); }
    catch (e) {
      if (e?.code === 'declined') return;
      toast(e?.code === 'rate_limited' ? '已經有一個下載確認視窗開著，請先處理它。' : '無法下載檔案，請稍後再試。');
    }
  }

  /* ================= 生字簿與複習 ================= */
  const posOf = k => POS_DEF.find(p => p.k === k) || POS_DEF[7];
  const toKata = s => [...String(s)].map(c => { const n = c.codePointAt(0); return (n >= 0x3041 && n <= 0x3096) ? String.fromCodePoint(n + 0x60) : c; }).join('');
  const songById = id => (S.cur?.id === id ? S.cur : null) || S.songs.find(s => s.id === id);
  function vKana(v) { return v.br || v.r || (hasKanji(v.base || v.s) ? '' : toHira(v.base || v.s)); }
  function vView(v) {
    const kana = vKana(v);
    return {
      jp: v.base || v.s, surf: v.s, kana: S.settings.vocab.kata ? toKata(kana) : kana,
      ro: kana ? kanaToRomaji(kana, v.p === 'p', romaMode()).replace(/\u0001/g, '') : '', pos: posOf(v.p).zh, zh: v.zh || '',
      ex: v.sx || '', exk: v.sxk || '', exzh: v.sxZh || '', lyr: v.ex || ''
    };
  }
  function findWord(text, v) {
    const cands = [v.s, v.base, (v.base || '').length > 1 && v.p !== 'n' ? v.base.slice(0, -1) : ''].filter(Boolean);
    for (const c of cands) { const i = text.indexOf(c); if (i >= 0) return [i, c]; }
    return null;
  }
  function markWord(text, v, mode = 'html') {
    const t = text || '', f = findWord(t, v);
    if (!f) return esc(t);
    const [i, c] = f;
    const mid = mode === 'blank' ? '<span class="gap">＿＿＿</span>' : `<mark class="vans aj">${esc(c)}</mark>`;
    return esc(t.slice(0, i)) + mid + esc(t.slice(i + c.length));
  }
  function fieldChips(scopeSong) {
    const v = S.settings.vocab, q = v.quiz;
    return `<div class="vchips"><span class="note">顯示：</span>${VF.filter(([k]) => !(scopeSong && k === 'song')).map(([k, n]) => `<button type="button" class="vchip${v.fields[k] ? ' on' : ''}" data-vf="${k}" aria-pressed="${!!v.fields[k]}">${n}</button>`).join('')}
      <span class="sep"></span><button type="button" class="vchip${v.kata ? ' on' : ''}" data-vkata="1" aria-pressed="${v.kata}">讀音用片假名</button></div>
      <div class="vchips"><span class="note">複習：</span>
      <button type="button" class="vchip${q === 'off' ? ' on' : ''}" data-vquiz="off" aria-pressed="${q === 'off'}">不遮</button>
      <button type="button" class="vchip${q === 'zh' ? ' on' : ''}" data-vquiz="zh" aria-pressed="${q === 'zh'}">遮住中文</button>
      <button type="button" class="vchip${q === 'jp' ? ' on' : ''}" data-vquiz="jp" aria-pressed="${q === 'jp'}">遮住日文（默寫）</button>
      ${q !== 'off' ? `<button type="button" class="vchip" data-vreveal="1">全部重新遮住</button><span class="note">點模糊處就能看答案。此時「匯出可列印檔」會把遮住的地方留白，可以印出來${q === 'jp' ? '默寫' : '練習'}。</span>` : ''}</div>`;
  }
  function statusHTML(song, v, what) {
    if (v.st === 'pending' && S._vqBusy) return `<span class="pending">${what === 'ex' ? '造句中…' : '查詢意思中…'}</span>`;
    if (!S.sample) return what === 'ex' ? '' : '<span class="pending">可按「編輯」手動填寫</span>';
    return `<button type="button" class="btn small" data-vact="retry" data-vs="${esc(song.id)}" data-vid="${esc(v.id)}">${what === 'ex' ? '產生例句' : '查詢意思'}</button>`;
  }
  const missingInfo = v => !v.zh || !v.sx;
  function editRowHTML(song, v, span) {
    const ids = `data-vs="${esc(song.id)}" data-vid="${esc(v.id)}"`;
    return `<tr class="vedit"><td colspan="${span}"><div class="vedit-grid">
      <label>原日文（辭書形）<input id="ve-base" value="${esc(v.base || v.s)}" lang="ja"></label>
      <label>讀音（平假名或片假名）<input id="ve-br" value="${esc(v.br || v.r || '')}" lang="ja"></label>
      <label>詞性<select id="ve-p">${posOptions(v.p)}</select></label>
      <label>中文意思<input id="ve-zh" value="${esc(v.zh || '')}"></label>
      <label>例句（N5）<input id="ve-sx" value="${esc(v.sx || '')}" lang="ja"></label>
      <label>例句讀音（平假名）<input id="ve-sxk" value="${esc(v.sxk || '')}" lang="ja"></label>
      <label>例句翻譯<input id="ve-sxzh" value="${esc(v.sxZh || '')}"></label>
      <div style="display:flex;gap:6px"><button type="button" class="btn small primary" data-vact="save" ${ids}>儲存</button><button type="button" class="btn small" data-vact="cancel">取消</button></div>
    </div></td></tr>`;
  }
  function vocabTableHTML(list, opts = {}) {
    if (!list.length) return `<p class="note">${opts.empty || '還沒有生字。'}</p>`;
    const f = S.settings.vocab.fields, cols = VF.filter(([k]) => f[k] && (k !== 'song' || opts.showSong));
    const rows = list.map(({ song, v }) => {
      if (S.vEdit === v.id) return editRowHTML(song, v, cols.length + 1);
      const w = vView(v), st = posSetting(v.p), ids = `data-vs="${esc(song.id)}" data-vid="${esc(v.id)}"`;
      const cell = {
        jp: `<td class="vjp" lang="ja"><span class="vans aj">${esc(w.jp)}</span>${w.jp !== w.surf ? `<small>歌詞中：<span class="vans aj">${esc(w.surf)}</span></small>` : ''}</td>`,
        kana: `<td class="vkana" lang="ja"><span class="vans aj">${esc(w.kana)}</span></td>`,
        ro: `<td class="vro"><span class="vans aj">${esc(w.ro)}</span></td>`,
        pos: `<td class="vpos"><span style="--c:${esc(st.color)};--cb:${tint(st.color, .15)}">${esc(w.pos)}</span></td>`,
        zh: `<td class="vzh"><span class="vans az">${esc(w.zh)}</span>${w.zh ? '' : statusHTML(song, v, 'zh')}</td>`,
        ex: `<td class="vex" lang="ja">${w.ex ? markWord(w.ex, v) : (w.zh ? statusHTML(song, v, 'ex') : '')}</td>`,
        exk: `<td class="vex vexk" lang="ja"><span class="vans aj">${esc(w.exk)}</span></td>`,
        exzh: `<td class="vzh"><span class="vans az">${esc(w.exzh)}</span></td>`,
        lyr: `<td class="vex" lang="ja">${markWord(w.lyr, v)}</td>`,
        song: `<td class="vsong">${esc(song.title || '未命名')}</td>`,
      };
      return `<tr>${cols.map(([k]) => cell[k]).join('')}<td class="vact"><button type="button" class="btn small" data-vact="edit" ${ids}>編輯</button><button type="button" class="btn small" data-vact="del" ${ids}>移除</button></td></tr>`;
    }).join('');
    const q = S.settings.vocab.quiz;
    return `<div class="vtable-wrap"><table class="vtable${q !== 'off' ? ' qz-' + q : ''}"><thead><tr>${cols.map(([, n]) => `<th>${n}</th>`).join('')}<th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function renderVocabSection() {
    const el = $('#vsec'), s = S.cur;
    if (!el) return;
    if (!s) { el.hidden = true; return; }
    el.hidden = false;
    const list = (s.vocab || []).map(v => ({ song: s, v }));
    if (!S.vbOpen && !list.some(x => x.v.id === S.vEdit)) S.vEdit = null;
    const empty = s.demo ? '範例不能加入生字簿，按上方「把範例存成我的歌曲」後就可以。' : '在上方歌詞點任何一個詞，就能把它加入生字簿；虛線框起來的是已經加入的詞。';
    let table;
    if (S.vbOpen) { const e = S.vEdit; S.vEdit = null; try { table = vocabTableHTML(list, { empty }); } finally { S.vEdit = e; } }
    else table = vocabTableHTML(list, { empty });
    const miss = list.filter(x => missingInfo(x.v)).length;
    el.innerHTML = `<div class="vsec-h"><h2>生字簿</h2><span class="note">這首歌 ${list.length} 個</span><span class="grow"></span>
        ${miss && S.sample && !S._vqBusy ? `<button type="button" class="btn small" data-vfill="cur">補上 ${miss} 個生字的意思與例句</button>` : ''}
        <button type="button" class="btn small" data-vb="open">全部歌曲的生字簿</button>
        ${list.length ? `<button type="button" class="btn small" data-vexp="csv" data-scope="cur">匯出 CSV</button><button type="button" class="btn small" data-vexp="html" data-scope="cur">匯出可列印檔</button>` : ''}</div>
      ${list.length ? fieldChips(true) : ''}
      ${table}`;
  }
  const renderVocabLight = () => { renderVocabSection(); if (S.vbOpen) renderVBTable(); };

  /* 點詞彙彈窗 */
  function openWordPop(tk) {
    const s = S.cur, li = +tk.dataset.li, ti = +tk.dataset.ti, l = s?.lines[li];
    if (!l) return;
    const pop = $('#pop'), t = l.un ? null : l.tokens[ti];
    if (!t || !t.s.trim()) { pop.innerHTML = '<div class="note">這一行還沒分析，暫時不能加入生字簿。</div>'; }
    else {
      const kana = t.r || (hasKanji(t.s) ? '' : toHira(t.s));
      const ro = (tokenRomas(l.tokens)[ti] || '');
      const ex = (s.vocab || []).find(v => v.s === t.s && v.p === t.p);
      const g = getGloss(s, t), zh = ex?.zh || g?.zh || '', base = ex?.base || g?.base || '';
      let mean = '';
      if (zh) mean = `<div class="zhm">${esc(zh)}</div>`;
      else if (S.sample && hasMeaningWord(t)) {
        if (g?.err) mean = `<div class="zhm muted">查不到意思 <button type="button" class="btn small" data-pact="gloss-retry" data-li="${li}" data-ti="${ti}">再查一次</button></div>`;
        else { mean = '<div class="zhm muted">Gemini 查詢中文意思…</div>'; fetchGloss(s, l, t, tk); }
      }
      pop.innerHTML = `<div class="w" lang="ja">${esc(base && base !== t.s ? base : t.s)}</div>
        ${base && base !== t.s ? `<div class="note">歌詞中：${esc(t.s)}</div>` : ''}
        ${(ex?.br || kana) && (ex?.br || kana) !== t.s ? `<div class="k" lang="ja">${esc(ex?.br || kana)}</div>` : ''}
        <div class="m">${esc(ro)}${ro ? ' · ' : ''}${esc(posOf(t.p).zh)}</div>
        ${mean}
        <div class="acts">${s.demo ? '<span class="note">範例不能加入生字簿。</span>'
          : ex ? `<span class="note">已在生字簿</span><button type="button" class="btn small" data-pact="del" data-vid="${esc(ex.id)}">移除</button>`
          : `<button type="button" class="btn small primary" data-pact="add" data-li="${li}" data-ti="${ti}">＋ 加入生字簿</button>`}</div>`;
    }
    pop.hidden = false;
    const r = tk.getBoundingClientRect(), w = pop.offsetWidth, vw = document.documentElement.clientWidth;
    pop.style.left = (Math.min(vw - w - 16, Math.max(16, r.left)) + window.scrollX) + 'px';
    pop.style.top = (r.bottom + window.scrollY + 8) + 'px';
    S.popTok = tk;
    pop.querySelector('button')?.focus({ preventScroll: true });
  }

  const glossKey = t => t.s + '|' + t.p;
  const hasMeaningWord = t => /[\p{L}]/u.test(t.s);
  function getGloss(s, t) {
    const k = glossKey(t);
    return (s.gloss && hasOwn(s.gloss, k) ? s.gloss[k] : null) || S.glossMem[s.id + '|' + k];
  }
  async function fetchGloss(s, l, t, tk) {
    const key = glossKey(t), mk = s.id + '|' + key;
    if (S.glossBusy.has(mk)) return;
    S.glossBusy.add(mk);
    try {
      const { text } = await S.sample(`Japanese word 「${t.s}」 (${posOf(t.p).jp}) from this song lyric line: ${lineText(l)}
Give its dictionary form (辞書形) and a short Traditional Chinese (Taiwan usage) meaning that fits how it is used in this line: a few words, not a sentence.
Reply with exactly one row and nothing else:
dictionary form|meaning
Example: 待つ|等待`, { modelTier: 'quick' });
      const row = String(text || '').split('\n').map(x => x.trim()).find(x => x.includes('|'));
      const [b, ...m] = (row || '').split('|');
      const g = { base: (b || '').trim() || t.s, zh: m.join('|').trim() };
      if (!g.zh) throw { code: 'parse' };
      if (s.demo) S.glossMem[mk] = g;
      else {
        s.gloss = safeDict(s.gloss);
        s.gloss[key] = g;
        markDirty(s);
      }
    } catch (e) {
      S.glossMem[mk] = { err: e?.code || 'unknown' };
      if (e?.code && e.code !== 'parse') console.warn('[lyricbook] 查詢單字失敗', e);
    } finally {
      S.glossBusy.delete(mk);
      if (!$('#pop').hidden && S.popTok === tk && tk.isConnected) openWordPop(tk);
    }
  }

  function addVocab(li, ti) {
    const s = S.cur, l = s.lines[li], t = l?.tokens[ti];
    if (!t || s.demo) return;
    if ((s.vocab || []).some(v => v.s === t.s && v.p === t.p)) return;
    const g = getGloss(s, t);
    const v = {
      id: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      s: t.s, r: t.r || '', p: t.p, base: g?.zh ? g.base : '', br: '', zh: g?.zh || '',
      ex: lineText(l), exZh: l.zh || '', at: Date.now(), st: S.sample ? 'pending' : 'manual'
    };
    s.vocab = [...(s.vocab || []), v];
    markDirty(s);
    renderSheet();
    if (S.vbOpen) renderVB();
    toast(`已加入生字簿：${t.s}${S.sample ? '（Gemini 正在查詢意思並造 N5 例句）' : ''}`);
    queueMeaning();
  }

  function removeVocab(song, id) {
    if (!song) return;
    const v = (song.vocab || []).find(x => x.id === id);
    song.vocab = (song.vocab || []).filter(x => x.id !== id);
    if (S.vEdit === id) S.vEdit = null;
    markDirty(song);
    if (song === S.cur) renderSheet(); else renderVocabSection();
    if (S.vbOpen) renderVB();
    if (v) toast(`已從生字簿移除：${v.base || v.s}`);
  }

  let vqTimer = null;
  function queueMeaning() { clearTimeout(vqTimer); vqTimer = setTimeout(runMeanings, 800); }
  function meaningPrompt(batch) {
    return `You are helping a Taiwanese learner build a Japanese vocabulary list from song lyrics.
For each word below (id | word as it appears in the lyric | part of speech | the lyric line it comes from), give:
- its dictionary form (辞書形; for nouns, particles and other uninflected words this is the word itself),
- the hiragana reading of that dictionary form (write katakana words' readings in hiragana too),
- a short Traditional Chinese (Taiwan usage) meaning that fits how the word is used in that line: a few words, not a sentence,
- one new example sentence at JLPT N5 level that uses the word in that same meaning. Keep it short (under about 15 characters when possible), with N5 grammar and everyday N5 vocabulary; です/ます form is fine. Write in kanji only words a N5 learner knows, everything else in hiragana. Do not quote or paraphrase the song lyrics.
- the whole example sentence written in hiragana,
- a natural Traditional Chinese (Taiwan usage) translation of the example sentence.

Words:
${batch.map(([, v]) => `${v.id} | ${v.s} | ${posOf(v.p).jp} | ${v.ex}`).join('\n')}

Reply in plain text only: one row per word, seven fields separated by |, no header, no commentary, no code fences.
id|dictionary form|reading|meaning|example sentence|example in hiragana|example translation
Example:
v123|待つ|まつ|等待|駅で友だちを待ちます。|えきでともだちをまちます。|我在車站等朋友。`;
  }

  async function runMeanings() {
    if (!S.sample || S._vqBusy) return;
    const todo = [];
    S.songs.forEach(s => (s.vocab || []).forEach(v => { if (v.st === 'pending') todo.push([s, v]); }));
    if (!todo.length) return;
    const batch = todo.slice(0, 15), touched = new Set(batch.map(b => b[0]));
    S._vqBusy = true;
    renderVocabLight();
    let hard = false;
    try {
      const { text } = await S.sample(meaningPrompt(batch), { modelTier: 'quick', cache: false });
      const got = new Map();
      String(text || '').split('\n').forEach(row => { const p = row.split('|'); if (p.length >= 4) got.set(p[0].trim(), p); });
      batch.forEach(([, v]) => {
        const p = got.get(v.id);
        if (p) {
          const f = p.map(x => x.trim());
          if (!v.base) v.base = f[1] || v.s;
          if (!v.br) v.br = toHira(f[2] || '');
          if (!v.zh) v.zh = f[3] || '';
          if (!v.sx && f.length >= 5) v.sx = f[4] || '';
          if (!v.sxk && f.length >= 6) v.sxk = toHira(f[5] || '');
          if (!v.sxZh && f.length >= 7) v.sxZh = f.slice(6).join('|');
          v.st = missingInfo(v) ? 'err' : 'ok';
        } else v.st = 'err';
      });
      if (batch.some(([, v]) => v.st === 'err')) console.warn('[lyricbook] 部分生字未取得完整回覆', text);
    } catch (e) {
      batch.forEach(([, v]) => { v.st = 'err'; });
      hard = HARD.has(e?.code);
      if (e?.code !== 'cancelled') toast(e?.msg || `查詢生字意思沒有成功（${e?.code || 'unknown'}），可以按「查詢意思」再試。`);
    }
    S._vqBusy = false;
    touched.forEach(s => markDirty(s));
    renderVocabLight();
    if (!hard && todo.length > batch.length) queueMeaning();
  }

  /* 跨曲生字簿 */
  const vbSongs = () => S.songs.filter(s => !s.demo);
  function openVocabBook() {
    S.vbOpen = true;
    S.vEdit = null;
    $('#pop').hidden = true;
    const m = $('#modal');
    m.classList.add('wide');
    m.innerHTML = `<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><h2>生字簿</h2><span class="note" id="vb-count"></span><span class="grow"></span><button type="button" class="btn small" data-close>關閉</button></div>
      <div class="vb-grid"><aside class="vb-songs" id="vb-songs" aria-label="選擇歌曲"></aside>
        <div class="vb-main">
          <div id="vb-chips"></div>
          <div class="vb-tools"><input id="vb-q" type="search" placeholder="搜尋生字、讀音、意思" value="${esc(S.vbQ)}" aria-label="搜尋生字">
            <select id="vb-sort" aria-label="排序"><option value="song">依歌曲</option><option value="new">最近加入</option><option value="kana">五十音</option></select></div>
          <div class="vb-table" id="vb-table"></div>
          <div class="acts" style="justify-content:flex-start"><button type="button" class="btn" data-vexp="csv" data-scope="book">匯出 CSV（Excel、Anki 可用）</button><button type="button" class="btn" data-vexp="html" data-scope="book">匯出可列印檔</button><span class="grow"></span><span id="vb-fill"></span></div>
        </div></div>`;
    $('#vb-sort').value = S.vbSort;
    m.hidden = false;
    $('#drawer').hidden = true;
    S.drawer = null;
    $('#scrim').hidden = false;
    renderVB();
    renderVocabSection();
  }

  function renderVB() {
    if (!S.vbOpen || !$('#vb-songs')) return;
    const songs = vbSongs();
    $('#vb-songs').innerHTML = `<div class="vb-sh"><b style="font-size:13px">歌曲</b><span class="grow"></span><button type="button" class="btn small" data-vball="1">全選</button><button type="button" class="btn small" data-vball="0">全不選</button></div>
      <select id="vb-cat" aria-label="依分類選取"><option value="">只看某個分類…</option>${categories().map(([c]) => `<option value="${c ? esc(c) : '__none__'}">${esc(c || UNCAT)}</option>`).join('')}</select>
      ${songs.length ? songs.map(s => { const n = (s.vocab || []).length; return `<label class="${n ? '' : 'dim'}"><input type="checkbox" data-vbs="${esc(s.id)}" ${S.vbOff.has(s.id) ? '' : 'checked'}><span>${esc(s.title || '未命名')}</span><span class="n">${n}</span></label>`; }).join('') : '<p class="note">還沒有歌曲。</p>'}`;
    $('#vb-chips').innerHTML = fieldChips(false);
    renderVBTable();
  }

  function vbList() {
    const q = (S.vbQ || '').trim().toLowerCase();
    let list = [];
    vbSongs().forEach(s => { if (!S.vbOff.has(s.id)) (s.vocab || []).forEach(v => list.push({ song: s, v })); });
    if (q) list = list.filter(({ v }) => [v.s, v.base, v.r, v.br, toKata(v.br || v.r || ''), v.zh].join(' ').toLowerCase().includes(q));
    if (S.vbSort === 'new') list.sort((a, b) => (b.v.at || 0) - (a.v.at || 0));
    else if (S.vbSort === 'kana') list.sort((a, b) => toHira(vKana(a.v) || a.v.s).localeCompare(toHira(vKana(b.v) || b.v.s), 'ja'));
    else list.sort((a, b) => (a.song.title || '').localeCompare(b.song.title || '', 'ja') || (a.v.at || 0) - (b.v.at || 0));
    return list;
  }

  function renderVBTable() {
    const el = $('#vb-table');
    if (!el) return;
    const list = vbList();
    $('#vb-count').textContent = `共 ${list.length} 個`;
    const miss = list.filter(x => missingInfo(x.v)).length;
    $('#vb-fill').innerHTML = miss && S.sample && !S._vqBusy ? `<button type="button" class="btn" data-vfill="book">補上 ${miss} 個生字的意思與例句</button>` : (S._vqBusy ? '<span class="note">Gemini 正在查詢…</span>' : '');
    el.innerHTML = vocabTableHTML(list, { showSong: true, empty: vbSongs().some(s => (s.vocab || []).length) ? '選取的歌曲裡沒有符合的生字。' : '還沒有任何生字。在歌詞上點一個詞就能加入。' });
  }

  /* 生字簿匯出 */
  function vocabExportData(scope) {
    const list = scope === 'book' ? vbList() : (S.cur?.vocab || []).map(v => ({ song: S.cur, v }));
    const f = S.settings.vocab.fields, cols = VF.filter(([k]) => f[k] && (k !== 'song' || scope === 'book'));
    return { list, cols };
  }
  const VP_CSS = `.vprint{color:#17233B;background:#fff;font-family:"Noto Sans TC","Zen Kaku Gothic New",sans-serif}
.vprint h2{font-family:"Shippori Mincho",serif;font-size:22px;margin:0 0 4px;color:#17233B}.vprint .meta{color:#5B6B85;font-size:13px;margin-bottom:14px}
.vprint table{width:100%;border-collapse:collapse;font-size:14px}.vprint th{text-align:left;font-size:12px;color:#5B6B85;font-weight:500;border-bottom:1.5px solid #17233B;padding:6px 8px}
.vprint td{padding:7px 8px;border-bottom:1px solid #D9DFEA;vertical-align:top}.vprint .jp{font-family:"Shippori Mincho",serif;font-size:17px;white-space:nowrap}.vprint .jp small{display:block;font-size:11px;color:#8A93A5}
.vprint .ro{font-family:"IBM Plex Mono",monospace;font-size:12px;color:#5B6B85}.vprint .zh{font-family:"LXGW WenKai TC",serif}.vprint .ex{font-family:"Shippori Mincho",serif}
.vprint .ex mark{background:#E3F3F5;color:inherit;border-bottom:2px solid #0B7285}.vprint .sg{font-size:12px;color:#5B6B85}
.vprint td.blank{min-width:6em;height:2.2em}.vprint .gap{letter-spacing:.1em;color:#8A93A5}.vprint tr{break-inside:avoid}`;

  function ensureVPStyle() { if (!document.getElementById('vp-style')) { const s = document.createElement('style'); s.id = 'vp-style'; s.textContent = VP_CSS; document.head.appendChild(s); } }
  function vocabPrintBlock(title, cols, list, tag = 'h2') {
    const q = S.settings.vocab.quiz;
    return `<${tag}>${esc(title)}</${tag}><div class="meta">共 ${list.length} 個生字${q === 'jp' ? '・默寫用：日文已留空' : q === 'zh' ? '・練習用：中文已留空' : ''}</div>${vocabPrintTable(cols, list)}`;
  }
  function vocabPrintTable(cols, list) {
    const q = S.settings.vocab.quiz, hideJ = q === 'jp', hideZ = q === 'zh', B = '<td class="blank"></td>';
    const sent = (t, v) => markWord(t, v, hideJ ? 'blank' : 'html').replace(/<mark class="vans aj">/g, '<mark>');
    const cell = (k, song, v) => {
      const w = vView(v);
      return ({
        jp: hideJ ? B : `<td class="jp">${esc(w.jp)}${w.jp !== w.surf ? `<small>${esc(w.surf)}</small>` : ''}</td>`,
        kana: hideJ ? B : `<td class="jp">${esc(w.kana)}</td>`,
        ro: hideJ ? B : `<td class="ro">${esc(w.ro)}</td>`,
        pos: `<td>${esc(w.pos)}</td>`,
        zh: hideZ ? B : `<td class="zh">${esc(w.zh)}</td>`,
        ex: `<td class="ex">${sent(w.ex, v)}</td>`,
        exk: hideJ ? B : `<td class="ex">${esc(w.exk)}</td>`,
        exzh: hideZ ? B : `<td class="zh">${esc(w.exzh)}</td>`,
        lyr: `<td class="ex">${sent(w.lyr, v)}</td>`,
        song: `<td class="sg">${esc(song.title || '')}</td>`
      })[k];
    };
    return `<table><thead><tr>${cols.map(([, n]) => `<th>${n}</th>`).join('')}</tr></thead><tbody>
${list.map(({ song, v }) => `<tr>${cols.map(([k]) => cell(k, song, v)).join('')}</tr>`).join('\n')}
</tbody></table>`;
  }

  function vocabPrintHTML(title, cols, list) {
    const fonts = document.getElementById('app-fonts').href;
    return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<link rel="stylesheet" href="${esc(fonts)}"><style>${VP_CSS}
body{margin:0;padding:24px 16px;background:#fff}.vprint h1{font-family:"Shippori Mincho",serif;font-size:24px;margin:0 0 4px}
.bar{display:flex;justify-content:flex-end;margin-bottom:10px}button{font:inherit;padding:7px 14px;border-radius:8px;border:1px solid #0B7285;background:#0B7285;color:#fff;cursor:pointer}
@page{size:A4;margin:12mm}@media print{body{padding:0}.bar{display:none}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body class="vprint"><div class="bar"><button type="button" id="btn-print-vocab">列印／另存 PDF</button></div>
${vocabPrintBlock(title, cols, list, 'h1')}
<script>(function(){var b=document.getElementById('btn-print-vocab');if(b)b.addEventListener('click',function(){window.print();});})();<\/script>
</body></html>`;
  }

  async function exportVocab(fmt, scope) {
    const { list, cols } = vocabExportData(scope);
    if (!list.length) { toast('沒有可以匯出的生字。'); return; }
    if (!cols.length) { toast('請至少選一個要顯示的欄位。'); return; }
    if (!S.downloads) { toast(TXT.noDownloadShort); return; }
    const name = scope === 'book' ? '生字簿' : `生字簿-${fileBase(S.cur)}`;
    if (fmt === 'csv') {
      // 輕量防範 Excel 公式注入（若儲存格以 = + - @ 或 tab/cr 開頭加上單引號）
      const q = x => {
        let s = String(x ?? '');
        if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
        return '"' + s.replace(/"/g, '""') + '"';
      };
      const val = (k, song, v) => { const w = vView(v); return ({ jp: w.jp, kana: w.kana, ro: w.ro, pos: w.pos, zh: w.zh, ex: w.ex, exk: w.exk, exzh: w.exzh, lyr: w.lyr, song: song.title || '' })[k]; };
      const csv = '\uFEFF' + [cols.map(([, n]) => q(n)).join(','), ...list.map(({ song, v }) => cols.map(([k]) => q(val(k, song, v))).join(','))].join('\r\n');
      await saveFile(name + '.csv', csv);
    } else await saveFile(name + '.html', vocabPrintHTML(scope === 'book' ? '生字簿' : `生字簿：${S.cur.title || ''}`, cols, list));
  }

  async function handleVocabClick(t) {
    if (t.dataset.vf) { const f = S.settings.vocab.fields; if (hasOwn(f, t.dataset.vf)) { f[t.dataset.vf] = !f[t.dataset.vf]; saveSettings(); renderVocabLight(); if (S.vbOpen) $('#vb-chips').innerHTML = fieldChips(false); } return true; }
    if (t.dataset.vkata) { S.settings.vocab.kata = !S.settings.vocab.kata; saveSettings(); renderVocabLight(); if (S.vbOpen) $('#vb-chips').innerHTML = fieldChips(false); return true; }
    if (t.dataset.vquiz) { S.settings.vocab.quiz = quizMode(t.dataset.vquiz); saveSettings(); renderVocabLight(); if (S.vbOpen) $('#vb-chips').innerHTML = fieldChips(false); return true; }
    if (t.dataset.vreveal) { renderVocabLight(); return true; }
    if (t.dataset.vfill) {
      const list = t.dataset.vfill === 'book' ? vbList() : (S.cur?.vocab || []).map(v => ({ song: S.cur, v }));
      list.forEach(({ v }) => { if (missingInfo(v)) v.st = 'pending'; });
      renderVocabLight(); runMeanings(); return true;
    }
    if (t.dataset.vb === 'open') { openVocabBook(); return true; }
    if (t.dataset.vexp) { await exportVocab(t.dataset.vexp, t.dataset.scope); return true; }
    if (t.dataset.vball) { const on = t.dataset.vball === '1'; S.vbOff = new Set(on ? [] : vbSongs().map(s => s.id)); lsSet('lyricbook.vbOff', [...S.vbOff]); renderVB(); return true; }
    if (t.dataset.pact === 'gloss-retry') {
      const s = S.cur, l = s?.lines[+t.dataset.li], tok = l?.tokens[+t.dataset.ti];
      if (tok) { delete S.glossMem[s.id + '|' + glossKey(tok)]; if (S.popTok?.isConnected) openWordPop(S.popTok); }
      return true;
    }
    if (t.dataset.pact === 'add') { $('#pop').hidden = true; addVocab(+t.dataset.li, +t.dataset.ti); return true; }
    if (t.dataset.pact === 'del') { $('#pop').hidden = true; removeVocab(S.cur, t.dataset.vid); return true; }
    const a = t.dataset.vact;
    if (!a) return false;
    const song = songById(t.dataset.vs), v = song?.vocab?.find(x => x.id === t.dataset.vid);
    if (a === 'cancel') { S.vEdit = null; renderVocabLight(); return true; }
    if (!song || !v) return true;
    if (a === 'edit') { S.vEdit = v.id; renderVocabLight(); $('#ve-zh')?.focus(); return true; }
    if (a === 'save') {
      v.base = $('#ve-base').value.trim() || v.s; v.br = toHira($('#ve-br').value.trim()); v.p = $('#ve-p').value || v.p; v.zh = $('#ve-zh').value.trim();
      v.sx = $('#ve-sx').value.trim(); v.sxk = toHira($('#ve-sxk').value.trim()); v.sxZh = $('#ve-sxzh').value.trim();
      v.st = !missingInfo(v) ? 'ok' : (S.sample ? 'err' : 'manual'); S.vEdit = null; markDirty(song);
      if (song === S.cur) renderSheet(); else renderVocabSection();
      if (S.vbOpen) renderVBTable();
      return true;
    }
    if (a === 'del') { removeVocab(song, v.id); return true; }
    if (a === 'retry') { v.st = 'pending'; renderVocabLight(); queueMeaning(); return true; }
    return true;
  }

  /* ================= 操作與事件委派 ================= */
  function selectSong(id) {
    if (id === 'demo') S.cur = DEMO; else S.cur = S.songs.find(s => s.id === id) || DEMO;
    S.touched = true; S.sel = null; lsSet('lyricbook.last', S.cur.id); renderAll();
  }
  function createSong({ title, artist, cat, jp, zh }) {
    const zhs = (zh || '').replace(/\r/g, '').split('\n').map(s => s.trim()).filter(Boolean);
    const lines = [];
    let gap = 0;
    for (const raw of jp.replace(/\r/g, '').split('\n')) {
      const t = raw.trim();
      if (!t) { if (lines.length) gap++; continue; }
      const z = zhs[lines.length] || '';
      lines.push({ src: t, tokens: [{ s: t, r: '', p: 'o' }], un: true, zh: z, zhGiven: !!z, gap: Math.min(gap, 4) });
      gap = 0;
    }
    const song = { id: newId(), title: title || '未命名', artist: artist || '', cat: (cat || '').trim(), lines, createdAt: Date.now(), updatedAt: Date.now() };
    S.songs.unshift(song); S.cur = song; S.touched = true; S.sel = null; lsSet('lyricbook.last', song.id);
    markDirty(song); renderAll();
    if (S.sample) runAnalysis(song, lines.map((_, i) => i));
  }
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => t.hidden = true, 4200); }

  document.addEventListener('click', async e => {
    const pop = $('#pop');
    if (!pop.hidden && !e.target.closest('#pop')) { pop.hidden = true; if (e.target.closest('.tok[data-ti]') === S.popTok) return; }
    const ans = e.target.closest('.qz-zh .az, .qz-jp .aj');
    if (ans) { ans.classList.toggle('show'); return; }
    const tk = e.target.closest('#sheet .tok[data-ti]');
    if (tk && !S.edit) { openWordPop(tk); return; }
    const t = e.target.closest('button,[data-close],[data-open],.row');
    if (!t) return;
    if (await handleVocabClick(t)) return;
    if (t.dataset.open) { selectSong(t.dataset.open); closeOverlays(); return; }
    if (await handleLibAct(t)) return;
    if (t.matches('[data-close]') || t.id === 'scrim') { closeOverlays(); return; }
    switch (t.id) {
      case 'btn-new': openNewSong(); return;
      case 'btn-full': openFullEdit(); return;
      case 'btn-settings': openSettings(); return;
      case 'btn-export': openExport(); return;
      case 'btn-lib': openLibrary(); return;
      case 'btn-vb': openVocabBook(); return;
      case 'btn-reanalyze': openReanalyze(); return;
      case 'btn-prefs-io': openPrefsIO(); return;
      case 'ra-go': {
        const s = S.cur, re = !!$('#ra-zh')?.checked, clr = !!$('#ra-ro')?.checked;
        closeOverlays();
        if (clr) clearCustomRoma(s);
        s.lines.forEach(l => { if (!l.un) l.src = lineText(l); });
        S.sel = null; markDirty(s);
        runAnalysis(s, s.lines.map((_, i) => i), { retranslate: re });
        return;
      }
      case 'ra-clear-ro': clearCustomRoma(S.cur); markDirty(); closeOverlays(); renderSheet(); toast('已清除自訂拼音，現在顯示的是自動產生的拼音。'); return;
      case 'pio-apply': importPrefs($('#pio-text').value); return;
      case 'bk-export': await exportBackup(); return;
      case 'bk-go': applyBackup(!!$('#bk-set')?.checked); return;
      case 'pio-copy': {
        const ta = $('#pio-text');
        try { await navigator.clipboard.writeText(ta.value); toast('已複製。'); }
        catch { ta.focus(); ta.select(); toast('請按 Ctrl＋C（Mac 是 ⌘＋C）複製已選取的文字。'); }
        return;
      }
      case 'pio-dl': await saveFile('歌詞對讀簿-設定.json', prefsJSON()); return;
      case 'btn-reset-split': S.settings.split = 67; saveSettings(); applySheetVars(); openSettings(); return;
      case 'x-print': closeOverlays(); setTimeout(() => window.print(), 120); return;
      case 'x-html': await saveFile(fileBase(S.cur) + '.html', await printableHTML(S.cur)); return;
      case 'x-pdf': {
        const b = t; b.disabled = true; b.textContent = '產生中…';
        try { const blob = await buildPDF(S.cur); await saveFile(fileBase(S.cur) + '.pdf', blob); }
        catch { toast('PDF 產生失敗，可以改用「立即列印本頁」或「下載 HTML」。'); }
        finally { b.disabled = false; b.textContent = '下載 PDF'; }
        return;
      }
      case 'btn-edit': S.edit = !S.edit; S.sel = null; renderAll(); return;
      case 'btn-stop': stopJob(); return;
      case 'btn-analyze-rest': S.lastReply = null; runAnalysis(S.cur, S.cur.lines.map((l, i) => needsAI(l) ? i : -1).filter(i => i >= 0)); return;
      case 'btn-last-reply': {
        const r = S.lastReply;
        if (!r) return;
        const m = $('#modal');
        m.classList.remove('wide');
        m.innerHTML = `<h2>AI 的原始回覆</h2>
          <p>要求分析第 ${r.asked.map(i => i + 1).join('、')} 行，成功寫回 ${r.got.length} 行${r.code ? `（錯誤代碼：${esc(r.code)}）` : ''}。</p>
          <textarea class="mono" readonly style="min-height:260px">${esc(r.text)}</textarea>
          <div class="acts"><button type="button" class="btn" data-close>關閉</button></div>`;
        m.hidden = false; $('#drawer').hidden = true; $('#scrim').hidden = false;
        return;
      }
      case 'btn-copy-demo': {
        const song = { ...JSON.parse(JSON.stringify(DEMO)), id: newId(), demo: false, createdAt: Date.now() };
        delete song.demo; S.songs.unshift(song); S.cur = song; S.touched = true; lsSet('lyricbook.last', song.id);
        markDirty(song); renderAll(); toast('已存成你的歌曲，現在可以編輯並同步保存。');
        return;
      }
      case 'btn-reset-colors': POS_DEF.forEach(p => { S.settings.pos[p.k].color = p.color; }); saveSettings(); openSettings(); renderLegend(); renderSheet(); return;
      case 'f-go': {
        const jp = $('#f-jp').value;
        if (!jp.trim()) { $('#f-jp').focus(); return; }
        const v = { title: $('#f-title').value.trim(), artist: $('#f-artist').value.trim(), cat: $('#f-cat').value, jp, zh: $('#f-zh').value };
        closeOverlays(); createSong(v);
        return;
      }
      case 'fe-go': { if (applyFullEdit() === 'same') toast('沒有修改。'); closeOverlays(); return; }
    }
    if (t.dataset.feTab) {
      const to = t.dataset.feTab;
      if (to === S.fe.tab) return;
      if (feDirty()) { S.fe.ask = to; S.fe.keep = feCurrent(); renderFullEdit(); restoreFe(); return; }
      S.fe.tab = to; S.fe.ask = null; renderFullEdit(); return;
    }
    if (t.dataset.fe) {
      const f = t.dataset.fe, to = S.fe.ask;
      if (f === 'stay') { const keep = feCurrent(); S.fe.ask = null; renderFullEdit(); restoreFe(keep); return; }
      if (f === 'apply-switch') applyFullEdit();
      S.fe.tab = to; S.fe.ask = null; renderFullEdit(); return;
    }
    if (t.dataset.pos && t.classList.contains('chip')) {
      const st = posSetting(t.dataset.pos);
      st.on = !st.on; saveSettings(); renderLegend(); renderSheet(); return;
    }
    const act = t.dataset.act, s = S.cur;
    if (act) {
      e.stopPropagation();
      const i = Number(t.dataset.i), l = s?.lines[i];
      if (act === 'gap+' || act === 'gap-') { if (!l) return; l.gap = Math.max(0, Math.min(8, (l.gap || 0) + (act === 'gap+' ? 1 : -1))); markDirty(); S._noFocus = true; renderSheet(); S._noFocus = false; return; }
      if (act === 'close') { deselect(); renderSheet(); return; }
      if (act === 'tk-del') { t.closest('.tk-row')?.remove(); return; }
      if (act === 'tk-add') { $('#tk-list').insertAdjacentHTML('beforeend', tokRow({ s: '', r: '', p: 'n' })); $('#tk-list .tk-row:last-child input')?.focus(); return; }
      if (act === 'fill-ro') {
        if (!l) return;
        const txtChanged = norm($('#le-text').value) !== norm(lineText(l));
        const toks = txtChanged ? [{ s: $('#le-text').value.trim(), r: '', p: 'o' }] : readTokGrid();
        $('#le-ro').value = lineRoma(toks); $('#le-ro').focus(); return;
      }
      if (act === 'apply' || act === 'reanalyze') { applyLineEditor(i, act === 'reanalyze'); return; }
      if (act === 'insert') { if (!Number.isInteger(i)) return; s.lines.splice(i + 1, 0, { src: '', tokens: [], un: true, zh: '', ro: '', gap: 0 }); S.sel = i + 1; renderSheet(); return; }
      if (act === 'del') { if (!Number.isInteger(i)) return; s.lines.splice(i, 1); S.sel = null; markDirty(); renderSheet(); return; }
      if (act === 'del-song') { $('#del-zone').innerHTML = `<span style="font-size:13px;color:var(--danger)">確定刪除「${esc(s.title)}」？</span> <button type="button" class="btn small danger" data-act="del-song-yes">刪除</button> <button type="button" class="btn small" data-act="del-song-no">取消</button>`; return; }
      if (act === 'del-song-no') { renderSheet(); return; }
      if (act === 'del-song-yes') {
        const id = s.id;
        if (S.job?.song?.id === id) stopJob();
        pending.delete(id); S.songs = S.songs.filter(x => x.id !== id); S.cur = S.songs[0] || DEMO; S.edit = false; S.sel = null; renderAll();
        try { await Store.remove(id); toast('已刪除。'); } catch { toast('刪除失敗，請再試一次。'); }
        return;
      }
    }
    if (t.classList.contains('row') && S.edit && !e.target.closest('.editor')) {
      const i = Number(t.dataset.i);
      if (S.sel === i) { deselect(); }
      else { const shift = S.sel !== null && S.sel < i && isBlankLine(S.sel); deselect(); S.sel = shift ? i - 1 : i; }
      renderSheet();
    }
  });

  $('#scrim').addEventListener('click', closeOverlays);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (!$('#pop').hidden) { $('#pop').hidden = true; S.popTok?.focus?.(); return; }
      if (!$('#modal').hidden || !$('#drawer').hidden) closeOverlays();
      else if (S.sel !== null) { deselect(); renderSheet(); }
    }
  });
  document.addEventListener('toggle', e => { if (e.target.id === 'le-adv') S.advOpen = e.target.open; }, true);

  const isBlankLine = i => { const l = S.cur?.lines[i]; return !!l && !lineText(l).trim(); };
  function deselect() {
    if (S.sel !== null && isBlankLine(S.sel)) { S.cur.lines.splice(S.sel, 1); markDirty(); }
    S.sel = null;
  }
  function applyLineEditor(i, forceAI) {
    const s = S.cur, l = s.lines[i];
    if (!l) return;
    const text = $('#le-text').value.trim();
    l.zh = $('#le-zh').value.trim();
    l.ro = $('#le-ro').value.replace(/\s+$/, '');
    if (!text) { s.lines.splice(i, 1); S.sel = null; markDirty(); renderSheet(); toast('這一行沒有歌詞，已刪除。'); return; }
    const changed = norm(text) !== norm(lineText(l));
    if (!changed && !forceAI) {
      const toks = readTokGrid();
      const untouched = l.un && toks.length === 1 && toks[0].s === l.src && !toks[0].r && !toks[0].ro && toks[0].p === 'o';
      if (toks.length && !untouched) { l.tokens = toks; l.src = toks.map(t => t.s).join(''); l.un = false; l.warn = false; }
      S.sel = null; markDirty(); renderSheet(); return;
    }
    if (changed) retext(l, text); else l.src = lineText(l);
    S.sel = null; markDirty(); renderSheet();
    if (S.sample && !S.job) { runAnalysis(s, [i]); }
    else { renderNotice(); toast(S.job ? '歌詞已更新。目前有分析在進行，結束後再按「分析未完成的行」。' : '歌詞已更新。尚未設定 Gemini 金鑰，這行先顯示原文，讀音可在「逐詞調整」手動補上。'); }
  }
  function restoreFe(val) {
    if (val == null) val = S.fe.keep;
    if (val == null) return;
    if (S.fe.tab === 'zh') { const v = val.split('\n'); document.querySelectorAll('[data-zh]').forEach((x, k) => x.value = v[k] ?? ''); }
    else if ($('#fe-text')) $('#fe-text').value = val;
  }

  $('#song-select').addEventListener('change', e => selectSong(e.target.value));

  document.addEventListener('input', e => {
    const t = e.target, st = S.settings;
    if (t.id === 'ed-title') { S.cur.title = t.value; markDirty(); clearTimeout(renderSelect._t); renderSelect._t = setTimeout(renderSelect, 500); return; }
    if (t.id === 'ed-artist') { S.cur.artist = t.value; markDirty(); return; }
    if (t.id === 'ed-cat') { S.cur.cat = t.value; markDirty(); clearTimeout(renderSelect._t); renderSelect._t = setTimeout(renderSelect, 500); return; }
    if (t.id === 'lib-q') { S.lib.q = t.value; renderLibList(); return; }
    if (t.id === 'vb-q') { S.vbQ = t.value; renderVBTable(); return; }
    if (t.id === 'bulk-cat') { S.lib.bulkCat = t.value; return; }
    if (t.dataset.posC && hasOwn(st.pos, t.dataset.posC)) { st.pos[t.dataset.posC].color = t.value; saveSettings(); renderLegend(); renderSheet(); return; }
    if (t.id === 'opt-size') { st.size = +t.value; $('#v-size').textContent = t.value; saveSettings(); applySheetVars(); return; }
    if (t.id === 'opt-tgap') { st.tgap = +t.value; $('#v-tgap').textContent = t.value; saveSettings(); applySheetVars(); return; }
    if (t.id === 'opt-split') { st.split = +t.value; $('#v-split').textContent = st.split; $('#v-split2').textContent = 100 - st.split; saveSettings(); applySheetVars(); return; }
    if (t.id === 'opt-fus' || t.id === 'opt-ros' || t.id === 'opt-zhs') { const k = t.id.slice(4); st[k] = +t.value; $('#v-' + k).textContent = t.value; saveSettings(); applySheetVars(); return; }
  });

  document.addEventListener('change', e => {
    const t = e.target, st = S.settings;
    if (t.dataset.posOn && hasOwn(st.pos, t.dataset.posOn)) { st.pos[t.dataset.posOn].on = t.checked; saveSettings(); renderLegend(); renderSheet(); return; }
    if (t.dataset.vbs) { const id = t.dataset.vbs; t.checked ? S.vbOff.delete(id) : S.vbOff.add(id); lsSet('lyricbook.vbOff', [...S.vbOff]); renderVBTable(); return; }
    if (t.id === 'vb-sort') { S.vbSort = t.value; lsSet('lyricbook.vbSort', S.vbSort); renderVBTable(); return; }
    if (t.id === 'vb-cat') {
      if (!t.value) return;
      const c = t.value === '__none__' ? '' : t.value;
      S.vbOff = new Set(vbSongs().filter(s => catOf(s) !== c).map(s => s.id));
      lsSet('lyricbook.vbOff', [...S.vbOff]);
      renderVB();
      return;
    }
    if (t.dataset.libsel) { t.checked ? S.lib.sel.add(t.dataset.libsel) : S.lib.sel.delete(t.dataset.libsel); S.lib.confirm = null; renderLibList(); return; }
    if (t.id === 'lib-cat') { S.lib.cat = t.value; renderLibList(); return; }
    if (t.id === 'bk-file') {
      const f = t.files?.[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => previewBackup(String(r.result || ''));
      r.onerror = () => toast('讀不到這個檔案。');
      r.readAsText(f);
      t.value = '';
      return;
    }
    if (t.id === 'pio-file') {
      const f = t.files?.[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => { $('#pio-text').value = String(r.result || ''); importPrefs(String(r.result || '')); };
      r.onerror = () => toast('讀不到這個檔案。');
      r.readAsText(f);
      t.value = '';
      return;
    }
    if (t.name === 'rsep') { st.romaSep = t.value; saveSettings(); renderSheet(); return; }
    if (t.name === 'exo') { st.exOrient = t.value; saveSettings(); return; }
    if (t.id === 'ex-fit') { st.exFit = t.checked; saveSettings(); return; }
    if (t.id === 'ex-vocab') { st.exVocab = t.checked; saveSettings(); return; }
    if (t.id === 'opt-fu' || t.id === 'opt-ro' || t.id === 'opt-zh') { st[t.id.slice(4)] = t.checked; saveSettings(); applySheetVars(); return; }
  });

  document.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset?.open) { e.preventDefault(); e.target.click(); return; }
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229 && e.target.closest?.('.vedit') && e.target.tagName === 'INPUT') { e.preventDefault(); e.target.closest('.vedit').querySelector('[data-vact="save"]')?.click(); return; }
    if (e.key === 'Enter' && e.target.id === 'cat-new') { e.preventDefault(); $('[data-act="cat-rename-ok"]')?.click(); return; }
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229 && e.target.tagName === 'INPUT' && e.target.closest?.('.editor') && !e.target.closest('.tk-row')) { e.preventDefault(); $('[data-act="apply"]')?.click(); }
  });

  /* ================= 啟動初始化 ================= */
  function syncVaultCapabilities() {
    S.sample = window.__lbPlatform?.getSample?.() || null;
    S.downloads = window.__lbPlatform?.downloads || null;
    renderNotice();
    // 編輯列開啟時不重繪整張歌詞紙張，避免清空使用者正在打字的未套用輸入
    if (S.sel === null) renderVocabSection();
  }

  window.addEventListener('lb-vault-changed', () => {
    syncVaultCapabilities();
    const ghReady = !!window.__lbPlatform?.hasGhSync?.();
    if (Store.mode === 'db' && !ghReady) {
      Store.toLocal('首頁已清除 GitHub Token，歌曲已切換為此瀏覽器本機暫存。');
    } else if (Store.mode === 'local' && ghReady) {
      toast('偵測到首頁已設定 GitHub Token，重新整理頁面即可啟用 Private Repo 雲端同步。');
    }
  });

  renderAll();
  (async () => {
    syncVaultCapabilities();
    await Store.init();
  })();
})();
