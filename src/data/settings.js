import { sanitizeNo } from '../logic/csv.js';
import { DEFAULT_JOB, DEFAULT_LEVEL, JOB_CATEGORIES, MAX_SAVED_LEVEL } from '../logic/jobs.js';

// === 本機紀錄：職業、等級、排除記憶體，以及設定頁裡的開關（僅限持有、忽略排除清單） ===
// 其他設定（排序、特殊效果條件、顯示方式…）每次開啟網頁都用預設值。
// 持有記憶體另外存在 data/owned.js 的獨立紀錄裡（重置設定不會清掉它）。
// 記憶體的 id 是試算表的列號，試算表增刪列就會位移，所以排除清單存「編號（No）與名稱」，載入時再對回目前的資料。
const SETTINGS_KEY = 'dqsg-memory-simulator:settings-v1';

const MAX_SAVED_EXCLUDED = 300;

export const memoryKey = (m) => ({ no: m.no || '', name: m.jpName });

// 把存下來的 {no, name} 對回資料庫：名稱＋編號都符合 → 只有名稱符合（編號被重排）→ 只有編號符合（改過名稱）；找不到回傳 undefined
export const findMemoryByKey = (entry, db) =>
    db.find(x => x.jpName === entry.name && x.no === entry.no) || db.find(x => x.jpName === entry.name) ||
    (entry.no ? db.find(x => x.no === entry.no) : undefined);

// 排除清單：對回資料庫，找不到的就捨棄
export const resolveExcluded = (entries, db) => {
    const ids = [];
    entries.forEach(e => {
        const m = findMemoryByKey(e, db);
        if (m && !ids.includes(m.id)) ids.push(m.id);
    });
    return ids;
};

// 讀取並逐項驗證；任何一項不合法就只有那一項回到預設值（localStorage 可能被停用、被改壞或來自舊版）
const loadSavedSettings = () => {
    const out = { job: DEFAULT_JOB, level: String(DEFAULT_LEVEL), manualCost: 255, excluded: [], ownedOnly: false, ignoreExcluded: false };
    try {
        const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY));
        if (!raw || typeof raw !== 'object') return out;
        const job = typeof raw.job === 'string' ? JOB_CATEGORIES.flatMap(c => c.jobs).find(j => j.name === raw.job) : null;
        if (job) out.job = job;
        if (raw.level === 'manual') {
            if (Number.isInteger(raw.manualCost) && raw.manualCost >= 1 && raw.manualCost <= 999) {
                out.level = 'manual';
                out.manualCost = raw.manualCost;
            }
        } else if ((typeof raw.level === 'string' || typeof raw.level === 'number') && /^\d{1,2}$/.test(String(raw.level))) {
            const lv = Number(raw.level);
            if (lv >= 1 && lv <= MAX_SAVED_LEVEL) out.level = String(lv);
        }
        out.ownedOnly = raw.ownedOnly === true;
        out.ignoreExcluded = raw.ignoreExcluded === true;
        if (Array.isArray(raw.excluded)) {
            raw.excluded.slice(0, MAX_SAVED_EXCLUDED).forEach(e => {
                if (e && typeof e === 'object' && typeof e.name === 'string' && e.name !== '' && e.name.length <= 100) {
                    out.excluded.push({ no: typeof e.no === 'string' ? sanitizeNo(e.no) : '', name: e.name });
                }
            });
        }
    } catch (e) { /* 讀不到就用預設值 */ }
    return out;
};

// excludedEntries 傳 undefined 表示「這次不更新排除清單」，沿用已存的
export const saveSettings = (settings, excludedEntries) => {
    try {
        const excluded = excludedEntries === undefined ? loadSavedSettings().excluded : excludedEntries;
        localStorage.setItem(SETTINGS_KEY, JSON.stringify({ v: 1, ...settings, excluded }));
    } catch (e) { /* 無痕模式或空間不足時略過 */ }
};

export const clearSavedSettings = () => {
    try { localStorage.removeItem(SETTINGS_KEY); } catch (e) { /* 略過 */ }
};

export const INITIAL_SAVED = loadSavedSettings();
