import { sanitizeNo } from '../logic/csv.js';
import { JOB_CATEGORIES, MAX_SAVED_LEVEL } from '../logic/jobs.js';
import { cleanOwnedList } from './owned.js';

// === 備份：持有記憶體、排除清單、職業、等級 ===
// 只供這個工具自己匯出／匯入。格式是一行 JSON 文字（方便複製貼上），
// 記憶體用 [編號, 名稱] 或 [編號, 名稱, 張數] 的陣列表示，字數比較少。
export const BACKUP_APP = 'dqsg-memory-simulator';
export const BACKUP_VERSION = 1;

const MAX_EXCLUDED = 300;

export const buildBackup = ({ job, level, manualCost, excluded, owned }) => JSON.stringify({
    app: BACKUP_APP,
    v: BACKUP_VERSION,
    job,
    level,
    ...(level === 'manual' ? { manualCost } : {}),
    excluded: excluded.map(e => [e.no, e.name]),
    owned: owned.map(e => [e.no, e.name, e.qty])
});

const toEntry = (x) => {
    if (Array.isArray(x)) return { no: x[0], name: x[1], qty: x[2] };
    return x && typeof x === 'object' ? x : null;
};

// 回傳 { ok: true, data } 或 { ok: false, reason }；reason：empty | format | app | version | nodata
// data 裡只放有讀到、而且合法的欄位：{ job?, level?, manualCost?, excluded?, owned? }
export const parseBackup = (text) => {
    const raw = String(text == null ? '' : text).trim();
    if (raw === '') return { ok: false, reason: 'empty' };
    // 容許前後多了說明文字或程式碼框：取第一個 { 到最後一個 }
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start === -1 || end <= start) return { ok: false, reason: 'format' };
    let obj;
    try { obj = JSON.parse(raw.slice(start, end + 1)); } catch (e) { return { ok: false, reason: 'format' }; }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, reason: 'format' };
    if (obj.app !== BACKUP_APP) return { ok: false, reason: 'app' };
    if (!Number.isInteger(obj.v) || obj.v < 1) return { ok: false, reason: 'format' };
    if (obj.v > BACKUP_VERSION) return { ok: false, reason: 'version' };

    const data = {};
    const jobs = JOB_CATEGORIES.flatMap(c => c.jobs);
    if (typeof obj.job === 'string' && jobs.some(j => j.name === obj.job)) data.job = obj.job;
    if (obj.level === 'manual') {
        if (Number.isInteger(obj.manualCost) && obj.manualCost >= 1 && obj.manualCost <= 999) { data.level = 'manual'; data.manualCost = obj.manualCost; }
    } else if ((typeof obj.level === 'string' || typeof obj.level === 'number') && /^\d{1,2}$/.test(String(obj.level))) {
        const lv = Number(obj.level);
        if (lv >= 1 && lv <= MAX_SAVED_LEVEL) data.level = String(lv);
    }
    if (Array.isArray(obj.owned)) data.owned = cleanOwnedList(obj.owned.map(toEntry));
    if (Array.isArray(obj.excluded)) {
        data.excluded = [];
        obj.excluded.slice(0, MAX_EXCLUDED).forEach(x => {
            const e = toEntry(x);
            if (e && typeof e.name === 'string' && e.name !== '' && e.name.length <= 100) {
                data.excluded.push({ no: typeof e.no === 'string' ? sanitizeNo(e.no) : '', name: e.name });
            }
        });
    }
    if (Object.keys(data).length === 0) return { ok: false, reason: 'nodata' };
    return { ok: true, data };
};

export const backupFileName = (date = new Date()) => {
    const p = (n) => String(n).padStart(2, '0');
    return `dqsg-memory-backup-${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}.json`;
};
