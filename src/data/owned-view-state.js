// === 持有頁上次停留的分頁與排序 ===
// 這不是「設定」：沒有出現在設定頁，是在持有頁換分頁、改排序時自動留下的「上次狀態」，下次打開接著用。
// 只記分頁、排序依據、排序方向；顏色與其他篩選每次都從「全部」開始。
// 和設定、持有紀錄、介面已讀狀態分開存；「重置所有本機紀錄」會一起清掉；不放進備份匯出。
const VIEW_KEY = 'dqsg-memory-simulator:owned-view-v1';

export const OWNED_TABS = ['all', 'main', 'event'];
export const DEFAULT_OWNED_VIEW = { tab: 'all', sortKey: 'no', dir: 'asc' };

// 讀到的內容可能被改過或來自舊版：不認得的值一律退回預設。
// 排序依據可以是試算表新增欄位的名稱（系統、稀有度…），這裡只擋明顯不對的值；欄位現在還在不在，由持有頁依實際資料判斷。
export const sanitizeOwnedView = (raw) => {
    const out = { ...DEFAULT_OWNED_VIEW };
    if (!raw || typeof raw !== 'object') return out;
    if (OWNED_TABS.includes(raw.tab)) out.tab = raw.tab;
    if (typeof raw.sortKey === 'string' && raw.sortKey.length > 0 && raw.sortKey.length <= 40) out.sortKey = raw.sortKey;
    if (raw.dir === 'asc' || raw.dir === 'desc') out.dir = raw.dir;
    return out;
};

export const loadOwnedView = () => {
    try { return sanitizeOwnedView(JSON.parse(localStorage.getItem(VIEW_KEY))); } catch (e) { return { ...DEFAULT_OWNED_VIEW }; }
};

export const saveOwnedView = (view) => {
    try { localStorage.setItem(VIEW_KEY, JSON.stringify({ v: 1, ...sanitizeOwnedView(view) })); } catch (e) { /* 略過 */ }
};

export const clearOwnedView = () => {
    try { localStorage.removeItem(VIEW_KEY); } catch (e) { /* 略過 */ }
};
