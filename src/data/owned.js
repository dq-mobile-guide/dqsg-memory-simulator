import { DEFAULT_LIMIT, MAX_LIMIT, limitOf, sanitizeNo } from '../logic/csv.js';
import { findMemoryByKey, memoryKey } from './settings.js';

// === 持有記憶體：每隻 0～上限張（預設上限 3，試算表的「數量上限」欄可以逐隻指定；只是持有紀錄，編成時每隻仍只會用 1 張） ===
// 存在獨立的 localStorage 紀錄，不受「重置設定」影響。
// 和排除清單一樣存「編號（No）與名稱」而不是試算表列號（id），載入時再對回目前的資料；
// 對不到的項目（試算表暫時改名、重排）不丟掉，留著等下次對得上。
const OWNED_KEY = 'dqsg-memory-simulator:owned-v1';

// 持有上限在 csv.js（limitOf）。這裡重新匯出，持有頁的程式只要從 data/owned.js 取用。
export { DEFAULT_LIMIT, limitOf };
const MAX_ENTRIES = 1000;

// 單筆驗證：回傳 { no, name, qty }，不合法回傳 null。
// 存下來的張數只擋在全站最大的上限（MAX_LIMIT）：真正的上限因記憶體而異、要等對回資料才知道，
// 所以不在這裡裁成 3 張；對回資料時（split）才依該隻的上限算出實際張數，存檔裡的原始張數原樣保留，
// 試算表暫時讀不到「數量上限」欄（改用備用資料）時，不會因此把已經收的張數悄悄存成較少的張數。
export const cleanOwnedEntry = (e) => {
    if (!e || typeof e !== 'object') return null;
    if (typeof e.name !== 'string' || e.name === '' || e.name.length > 100) return null;
    const qty = Number(e.qty);
    if (!Number.isInteger(qty) || qty < 1) return null;
    return { no: typeof e.no === 'string' ? sanitizeNo(e.no) : '', name: e.name, qty: Math.min(qty, MAX_LIMIT) };
};

export const cleanOwnedList = (list) => {
    const out = [];
    if (Array.isArray(list)) list.slice(0, MAX_ENTRIES).forEach(e => { const c = cleanOwnedEntry(e); if (c) out.push(c); });
    return out;
};

// answered：第一次進入持有頁時的詢問已經回答過（關掉視窗也算）
const loadOwned = () => {
    const out = { entries: [], answered: false };
    try {
        const raw = JSON.parse(localStorage.getItem(OWNED_KEY));
        if (!raw || typeof raw !== 'object') return out;
        out.entries = cleanOwnedList(raw.items);
        out.answered = raw.answered === true || out.entries.length > 0;
    } catch (e) { /* 讀不到就當作沒有紀錄 */ }
    return out;
};

export const saveOwned = (entries, answered) => {
    try { localStorage.setItem(OWNED_KEY, JSON.stringify({ v: 1, answered: !!answered, items: entries })); } catch (e) { /* 無痕模式或空間不足時略過 */ }
};

export const clearOwned = () => {
    try { localStorage.removeItem(OWNED_KEY); } catch (e) { /* 略過 */ }
};

export const INITIAL_OWNED = loadOwned();

// 把存下來的項目對回資料庫：回傳 { map: 實際張數（不超過該隻的上限）, raw: 存檔裡的原始張數, unresolved: 對不到的項目 }（map、raw 都是 Map<記憶體 id, 張數>）
const split = (entries, db) => {
    const raw = new Map();
    const unresolved = [];
    const byId = new Map(db.map(m => [m.id, m]));
    entries.forEach(e => {
        const m = findMemoryByKey(e, db);
        if (m) raw.set(m.id, Math.max(raw.get(m.id) || 0, e.qty));
        else unresolved.push(e);
    });
    const map = new Map([...raw].map(([id, qty]) => [id, Math.min(qty, limitOf(byId.get(id)))]));
    return { map, raw, unresolved };
};

export const resolveOwnedQty = (entries, db) => split(entries, db).map;

// 套用一批張數變更（changes：Map<記憶體 id, 新張數>，0 ＝ 移除），同時把項目的名稱與編號更新成目前資料的寫法。
// 傳空的 Map 就只做「更新寫法」。已對上的項目依試算表順序排列，對不到的接在後面。
export const applyQtyChanges = (entries, db, changes) => {
    const { raw: map, unresolved } = split(entries, db);
    const byId = new Map(db.map(m => [m.id, m]));
    changes.forEach((qty, id) => {
        if (qty > 0) map.set(id, Math.min(qty, limitOf(byId.get(id))));
        else map.delete(id);
    });
    const resolved = [...map]
        .filter(([id]) => byId.has(id))
        .sort((a, b) => a[0] - b[0])
        .map(([id, qty]) => ({ ...memoryKey(byId.get(id)), qty }));
    return [...resolved, ...unresolved];
};

// 只列出對得上目前資料的項目（匯出備份用）
export const listResolvedOwned = (entries, db) => {
    const { raw: map } = split(entries, db);
    const byId = new Map(db.map(m => [m.id, m]));
    return [...map].filter(([id]) => byId.has(id)).sort((a, b) => a[0] - b[0]).map(([id, qty]) => ({ ...memoryKey(byId.get(id)), qty }));
};

export const sameEntries = (a, b) => a.length === b.length && a.every((e, i) => e.no === b[i].no && e.name === b[i].name && e.qty === b[i].qty);

export const totalQty = (map) => { let n = 0; map.forEach(q => { n += q; }); return n; };
