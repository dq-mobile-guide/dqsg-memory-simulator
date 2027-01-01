// === 職業面板的自動填滿配置：每個職業一份，存在這台裝置的 localStorage ===
// 存「哪一格放哪一隻」與「這格是不是手動鎖定」。記憶體用「編號（No）與名稱」記，不用試算表列號（id）：
// 試算表增刪列 id 就會位移（使用者 12-15 決定存編號）；沿用排除清單與持有紀錄的存法，載入時用 findMemoryByKey 對回目前的資料
// （名稱＋編號都符合 → 只有名稱符合〔編號被重排〕→ 只有編號符合〔改過名稱〕）。
// 格式：{ v: 1, jobs: { [職業 id]: { [記憶體面板編號]: { no, name, locked } } }, ack?: { [職業 id]: 持有簽章 } }。職業用 job-panels.js 的英文 id，不用顯示名稱。
//   locked ＝ 手動放的格（畫面上只說「手動」；自動填滿會盡量保留，必要時才調整，見 job-panel-fill.js）。
//   ack（選填，沒有就不存）：使用者上次「看過」這個職業的持有簽章——按自動填滿／清除／手動改放／「先不用」「知道了」時記下。
//   頁頂提醒（可多填、持有減少）只在「現在的持有簽章 ≠ ack」時才重新評估，所以自己移除或清除一格不會被誤報成「可再填」。
//   簽章只算「符合這個職業至少一格、而且持有」的記憶體（以編號＋名稱認，不看試算表列號），別職業用的記憶體增減不會吵到這個職業。
//   另外算進 Lv58 新增的格（編號 11 起）：新格能放的記憶體可能本來就符合別格，持有名單不變，舊配置就不會提示可多填（使用者 2027-01-01）。
//   舊資料（沒有 ack）照常載入，版本仍是 1。
// 讀到的內容可能被改過、來自舊版或根本讀不到：版本不是 1 → 整份丟棄；壞掉的單格只丟那一格；localStorage 讀寫都包 try/catch，頁面照常運作。
// 對不上的記憶體（被移除、改到認不出來）、持有被拿掉、條件改版不再符合，一律在 reconcileFill 算「失效」，那一格退回數字幣、「已填」跟著減少。
// 「重置設定」不清它（D3）；「重置所有本機紀錄」要呼叫 clearFillState。和設定、持有紀錄分開存，不放進備份匯出。
import { sanitizeNo } from '../logic/csv.js';
import { matchPanel } from '../logic/job-panel.js';
import { validatePlacement } from '../logic/job-panel-fill.js';
import { JOB_PANEL_JOBS } from './job-panels.js';
import { findMemoryByKey } from './settings.js';

export const FILL_STATE_KEY = 'dqsg-memory-simulator:jobpanel-fill-v1';
export const FILL_VERSION = 1;
const MAX_NAME = 100;
const MAX_SIG = 64;

export const emptyFillState = () => ({ v: FILL_VERSION, jobs: {} });

const isPlainObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// 單格驗證：回傳 { no, name, locked }，不合法回傳 null（名稱必填，與持有紀錄一致）
export const cleanFillEntry = (e) => {
    if (!isPlainObject(e)) return null;
    if (typeof e.name !== 'string' || e.name === '' || e.name.length > MAX_NAME) return null;
    return { no: typeof e.no === 'string' ? sanitizeNo(e.no) : '', name: e.name, locked: e.locked === true };
};

// 整份清洗：只留目前資料裡有的職業與格子，其餘（不認得的職業、不存在的格子編號、壞掉的單格）丟掉
export const sanitizeFillState = (raw) => {
    const out = emptyFillState();
    if (!isPlainObject(raw) || raw.v !== FILL_VERSION || !isPlainObject(raw.jobs)) return out;
    for (const job of JOB_PANEL_JOBS) {
        const src = has(raw.jobs, job.id) ? raw.jobs[job.id] : null;
        if (!isPlainObject(src)) continue;
        const entries = {};
        for (const panel of job.panels) {
            const c = has(src, panel.no) ? cleanFillEntry(src[panel.no]) : null;
            if (c) entries[panel.no] = c;
        }
        if (Object.keys(entries).length) out.jobs[job.id] = entries;
    }
    // ack：只留認得的職業、非空字串且不太長的簽章；整個沒有就不加這個欄位（空狀態與加入 ack 之前完全相同）
    if (isPlainObject(raw.ack)) {
        const ack = {};
        for (const job of JOB_PANEL_JOBS) {
            const sig = has(raw.ack, job.id) ? raw.ack[job.id] : null;
            if (typeof sig === 'string' && sig !== '' && sig.length <= MAX_SIG) ack[job.id] = sig;
        }
        if (Object.keys(ack).length) out.ack = ack;
    }
    return out;
};

export const loadFillState = () => {
    try { return sanitizeFillState(JSON.parse(localStorage.getItem(FILL_STATE_KEY))); } catch (e) { return emptyFillState(); }
};

// 沒有任何配置、也沒有 ack 時直接移除紀錄，不留空殼
export const saveFillState = (state) => {
    try {
        const clean = sanitizeFillState(state);
        if (Object.keys(clean.jobs).length || clean.ack) localStorage.setItem(FILL_STATE_KEY, JSON.stringify(clean));
        else localStorage.removeItem(FILL_STATE_KEY);
    } catch (e) { /* 無痕視窗或空間不足時略過（只是不記得） */ }
};

export const clearFillState = () => {
    try { localStorage.removeItem(FILL_STATE_KEY); } catch (e) { /* 略過 */ }
};

// 取代某個職業的配置，回傳新的整份狀態（不改原物件）；entries 空 ＝ 清掉這個職業
export const withJobEntries = (state, jobId, entries) => {
    const base = sanitizeFillState(state);
    const jobs = { ...base.jobs };
    jobs[jobId] = isPlainObject(entries) ? entries : {};   // 空的那份由 sanitizeFillState 一併清掉
    return sanitizeFillState({ v: FILL_VERSION, jobs, ack: base.ack });
};

// 簽章的雜湊：cyrb53（53 位元、純整數運算，所有瀏覽器與 Node 結果相同）。只拿來比「有沒有變」，不是安全用途
const hash53 = (str) => {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) {
        const ch = str.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
};

// 這個職業的持有簽章：符合此職業至少一格、而且持有（張數 > 0）的記憶體，以「編號＋名稱」排序後取雜湊（前面帶隻數）。
// 與記憶體、格子、持有表的順序無關；張數增減不影響（自動填滿只看有沒有持有）；壞輸入回傳 '0-' 開頭的空集合簽章，不丟例外。
// 原本就有的格（編號 10 以內）不算進雜湊，所以基本職已存的簽章維持有效。
const BASE_PANEL_MAX = 10;
export const ownedSignature = (job, memories, qtyById) => {
    const panels = job && Array.isArray(job.panels) ? job.panels : [];
    const keys = new Set();
    if (qtyById instanceof Map) {
        for (const m of Array.isArray(memories) ? memories : []) {
            if (!m || typeof m !== 'object' || !((qtyById.get(m.id) || 0) > 0)) continue;
            if (!panels.some(p => matchPanel(m, p))) continue;
            keys.add(`${typeof m.no === 'string' ? sanitizeNo(m.no) : ''}\u0001${String(m.jpName)}`);
        }
    }
    const sorted = [...keys].sort();   // 預設排序＝依 UTF-16 碼位，與語系無關
    const added = panels.map(p => p.no).filter(no => no > BASE_PANEL_MAX).sort((a, b) => a - b).map(no => `\u0003${no}`).join('');
    return `${sorted.length}-${hash53(sorted.join('\u0002') + added).toString(36)}`;
};

export const ackOf = (state, jobId) => {
    const ack = sanitizeFillState(state).ack;
    return ack && has(ack, jobId) ? ack[jobId] : null;
};

// 記下「使用者已經看過這個持有簽章」；sig 不是非空字串＝清掉這個職業的 ack。回傳新的整份狀態（不改原物件）
export const withAck = (state, jobId, sig) => {
    const base = sanitizeFillState(state);
    const ack = { ...(base.ack || {}) };
    if (typeof sig === 'string' && sig !== '') ack[jobId] = sig; else delete ack[jobId];
    return sanitizeFillState({ v: FILL_VERSION, jobs: base.jobs, ack });
};

// 現在的持有簽章與上次看過的不同（或從沒記過）→ true，畫面才需要再評估頁頂提醒（真的有可再填的格、有失效的格才顯示）。
// 簽章本身不是非空字串（算不出來）→ false。「首次說明」另外由畫面判斷（沒有配置、也沒有 ack）。
export const shouldNotify = (state, jobId, sig) => typeof sig === 'string' && sig !== '' && ackOf(state, jobId) !== sig;

export const jobEntries = (state, jobId) => {
    const jobs = sanitizeFillState(state).jobs;
    return has(jobs, jobId) ? jobs[jobId] : {};
};

// autoFill／reconcileFill 的結果 → 要存的格式（記憶體 id 換成目前的編號與名稱；對不到資料的略過）
export const entriesFromResult = (result, db) => {
    const out = {};
    if (!result || !isPlainObject(result.placement)) return out;
    const byId = new Map((Array.isArray(db) ? db : []).filter(m => m && typeof m === 'object').map(m => [m.id, m]));
    const locked = new Set(Array.isArray(result.locked) ? result.locked : []);
    for (const [no, id] of Object.entries(result.placement)) {
        const m = byId.get(id);
        if (m) out[no] = { no: typeof m.no === 'string' ? sanitizeNo(m.no) : '', name: String(m.jpName), locked: locked.has(Number(no)) };
    }
    return out;
};

const byNo = (a, b) => (Number.isFinite(a.no) && Number.isFinite(b.no) ? a.no - b.no : String(a.no).localeCompare(String(b.no)));

// 載入時、以及持有變動時：把存下來的配置對回目前的資料並重新驗證。
//   回傳（形狀與 autoFill 相同，沒有 gaps）：
//     placement  還站得住的配置 { 面板編號: 記憶體 id }　locked／auto  其中手動放的（保留的）／自動填的格　filled／total  已填格數／全部格數
//     dropped    失效的格 [{ no, id, reason }]：unknownMemory（資料裡找不到這隻）、badEntry（存檔那一格壞掉）、
//                以及 validatePlacement 的 unknownPanel／notOwned／noMatch／duplicate
//     entries    還站得住的格換成「目前資料的編號與名稱」的存檔格式（名稱或編號被改過時，存回去就更新了）
export const reconcileFill = (job, db, { qtyById, entries } = {}) => {
    const mems = Array.isArray(db) ? db.filter(m => m && typeof m === 'object') : [];
    const stored = isPlainObject(entries) ? entries : {};
    const placement = {};
    const lockedFlag = {};
    const dropped = [];
    for (const [k, raw] of Object.entries(stored)) {
        const no = Number(k);
        const e = cleanFillEntry(raw);
        if (!e) { dropped.push({ no: Number.isFinite(no) ? no : k, id: null, reason: 'badEntry' }); continue; }
        const m = findMemoryByKey(e, mems);
        if (!m) { dropped.push({ no: Number.isFinite(no) ? no : k, id: null, reason: 'unknownMemory' }); continue; }
        const at = Number.isFinite(no) ? no : k;   // 格子編號不是數字的壞鍵照原樣交給 validatePlacement，回報時才看得出是哪一格
        placement[at] = m.id;
        lockedFlag[at] = e.locked;
    }
    const v = validatePlacement(job, mems, { qtyById, placement });
    dropped.push(...v.dropped);
    dropped.sort(byNo);
    const nos = Object.keys(v.valid).map(Number).sort((a, b) => a - b);
    const result = {
        placement: v.valid,
        locked: nos.filter(no => lockedFlag[no]),
        auto: nos.filter(no => !lockedFlag[no]),
        dropped,
        filled: nos.length,
        total: job && Array.isArray(job.panels) ? job.panels.length : 0
    };
    result.entries = entriesFromResult(result, mems);
    return result;
};
