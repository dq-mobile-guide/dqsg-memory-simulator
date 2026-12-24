import { buildMemoriesFromCSV, parseCSV, reportDataIssues } from '../logic/csv.js';

// === Google Sheets 來源 ===
const SHEET_CSV_URL = 'https://docs.google.com/spreadsheets/d/1BTAdASgX8i2-u7D5xAbwHzcfrZzipEmA_dQClTS3wg0/export?format=csv';

export const FALLBACK_MEMORIES = [
    { id: 1, jpName: 'フレイム', cName: '火炎戰士', color: '紅色', cost: 55, hp: 120, atk: 104, matk: 51, heal: 59, def: 0, mdef: 0, dex: 0, effects: ['物理傷害提升', '屬性傷害提升'] },
    { id: 2, jpName: 'キラーマシン', cName: '殺人機器', color: '黃色', cost: 65, hp: 146, atk: 116, matk: 53, heal: 67, def: 0, mdef: 0, dex: 0, effects: ['物理傷害提升'] },
];

// === 資料載入：快取與逾時 ===
const CACHE_KEY = 'dqsg-memories-cache-v1';

const FETCH_TIMEOUT_MS = 15000;

// 讀取上次成功載入的記憶體資料（localStorage 可能被停用或損毀，一律容錯）
const loadCachedMemories = () => {
    try {
        const raw = localStorage.getItem(CACHE_KEY);
        if (!raw) return null;
        const data = JSON.parse(raw).data;
        if (!Array.isArray(data) || data.length === 0) return null;
        const valid = data.every(m => m && typeof m.id === 'number' && typeof m.jpName === 'string' &&
            typeof m.cost === 'number' && Array.isArray(m.effects));
        return valid ? data : null;
    } catch (e) {
        return null;
    }
};

export const saveCachedMemories = (data) => {
    try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), data }));
    } catch (e) { /* 無痕模式或空間不足時略過 */ }
};

export const fetchMemoriesFromSheet = async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
        const response = await fetch(SHEET_CSV_URL, { signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        const parsed = buildMemoriesFromCSV(parseCSV(await response.text()));
        if (parsed.memories.length === 0) throw new Error('Parse error');
        reportDataIssues(parsed.issues);
        return parsed;
    } finally {
        clearTimeout(timer);
    }
};

// 頁面載入時只讀一次快取，作為 React state 的初始值（有快取就不必先顯示載入畫面）
export const INITIAL_CACHED_MEMORIES = loadCachedMemories();
