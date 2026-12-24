// 持有記憶體頁的資料整理：分類（主線／活動）、篩選、排序，以及 CSV 新增欄位自動長出來的篩選區。
// 純函式，不碰 React 與 DOM。
import { limitOf } from './csv.js';
import { toZh } from './effect-catalog.js';

// 編號以 E 開頭的是活動記憶體（E-001…），其餘（001…）是主線
export const groupOf = (m) => (/^e/i.test(m.no || '') ? 'event' : 'main');

// 顏色的排列順序：遊戲圖鑑上方色塊的順序
export const COLOR_ORDER = ['黃色', '綠色', '紫色', '紅色', '藍色', '彩色'];

export const presentColors = (memories) => {
    const seen = new Set(memories.map(m => m.color));
    const ordered = COLOR_ORDER.filter(c => seen.has(c));
    return ordered.concat([...seen].filter(c => !COLOR_ORDER.includes(c)));
};

// CSV 新增欄位：不同的值有 2～40 種的欄位可以拿來篩選與排序（值太少沒得選、太多會變成清單）
export const MAX_FACET_VALUES = 40;

// 認得的欄位：試算表標題是英文（System、Rarity），畫面上顯示翻譯過的名稱（i18n 的 key）；不認得的欄位照試算表的標題顯示。
// order 是值的固定順序（稀有度由常見到稀有）；沒有 order 的欄位，值依第一次出現的順序排。
// filterFirst：在篩選面板裡緊接在「持有數量」後面（稀有度只有三個選項），其他欄位照試算表的欄位順序排在後面。
export const KNOWN_FACETS = {
    system: { labelKey: 'facetSystem' },
    rarity: { labelKey: 'facetRarity', order: ['よくみかける', 'めずらしい', '超めずらしい'], filterFirst: true }
};
const known = (name) => KNOWN_FACETS[String(name).trim().toLowerCase()] || null;
export const facetLabelKey = (name) => { const k = known(name); return k ? k.labelKey : null; };

// 繁中介面顯示用：認得的欄位（系統、稀有度）的值翻成中文，篩選與記錄仍用試算表裡的原文。
// 系統沿用特殊效果文字（「スライム系にダメージ」等）的詞彙對照，同一個詞在整個畫面叫法一致；
// 稀有度是 よくみかける／めずらしい／超めずらしい 三級。不在對照表裡的值（新增的系統、占位的「???系」、其他欄位）照原文顯示。
const RARITY_ZH = { 'よくみかける': '常見', 'めずらしい': '稀有', '超めずらしい': '超稀有' };
export const facetValueZh = (name, value) => {
    const key = String(name).trim().toLowerCase();
    if (key === 'rarity') return RARITY_ZH[value] || value;
    if (key === 'system') return toZh(String(value));
    return value;
};

// 「???系」這類還沒查到的占位值排在最後
const isPlaceholder = (v) => /[?？]/.test(String(v));
const orderValues = (name, values) => {
    const fixed = (known(name) && known(name).order) || [];
    const rank = (v) => { const i = fixed.indexOf(v); return i !== -1 ? i : fixed.length; };
    return values
        .map((v, i) => ({ v, i }))
        .sort((a, b) => (isPlaceholder(a.v) - isPlaceholder(b.v)) || (rank(a.v) - rank(b.v)) || (a.i - b.i))
        .map(x => x.v);
};

export const buildFacets = (memories) => {
    const byName = new Map();
    memories.forEach(m => {
        if (!m.extra) return;
        Object.entries(m.extra).forEach(([name, value]) => {
            if (!byName.has(name)) byName.set(name, new Set());
            byName.get(name).add(value);
        });
    });
    return [...byName]
        .filter(([, values]) => values.size >= 2 && values.size <= MAX_FACET_VALUES)
        .map(([name, values]) => ({ name, values: orderValues(name, [...values]) }));
};

// 篩選面板裡欄位的排列：持有數量 → 稀有度 → 其餘新增欄位（系統等，照試算表的欄位順序）
export const orderFacetsForFilter = (facets) => facets
    .map((f, i) => ({ f, i, first: known(f.name) && known(f.name).filterFirst ? 0 : 1 }))
    .sort((a, b) => (a.first - b.first) || (a.i - b.i))
    .map(x => x.f);

export const SORT_KEYS = ['no', 'color', 'cost'];

// 收滿狀態：持有張數達到這隻的上限（預設 3、試算表的「數量上限」欄可逐隻指定）＝收滿；其餘（包含完全沒持有的）＝未滿
export const FULL_STATES = ['full', 'notfull'];
export const isFull = (m, qtyById) => (qtyById.get(m.id) || 0) >= limitOf(m);

// 篩選：顏色（'' ＝ 全部）、持有數量（陣列，空 ＝ 全部）、收滿狀態（'full'／'notfull' 的陣列，空 ＝ 全部；兩個都選等於全部）、
// 新增欄位（{ 欄名: 選中的值陣列 }，空 ＝ 全部）
export const filterMemories = (memories, { color = '', qtys = [], full = [], facets = {} }, qtyById) => memories.filter(m => {
    if (color && m.color !== color) return false;
    if (qtys.length > 0 && !qtys.includes(qtyById.get(m.id) || 0)) return false;
    if (full.length > 0 && !full.includes(isFull(m, qtyById) ? 'full' : 'notfull')) return false;
    for (const [name, values] of Object.entries(facets)) {
        if (values.length > 0 && !values.includes(m.extra && m.extra[name])) return false;
    }
    return true;
});

// 排序：預設依試算表的順序（＝遊戲圖鑑順序）。同值時維持試算表順序；倒序就是整個反過來。
export const sortMemories = (memories, key, dir) => {
    // 有固定順序的欄位（稀有度）依固定順序；占位值（???系）永遠排在後面；其他欄位依值的文字／數字大小
    const fixed = (known(key) && known(key).order) || [];
    const facetRank = (v) => (isPlaceholder(v) ? fixed.length + 1 : (fixed.indexOf(v) === -1 ? fixed.length : fixed.indexOf(v)));
    const colorRank = (c) => { const i = COLOR_ORDER.indexOf(c); return i === -1 ? COLOR_ORDER.length : i; };
    const compare = (a, b) => {
        let d = 0;
        if (key === 'color') d = colorRank(a.color) - colorRank(b.color);
        else if (key === 'cost') d = a.cost - b.cost;
        else if (!SORT_KEYS.includes(key)) {
            const av = a.extra && a.extra[key]; const bv = b.extra && b.extra[key];
            if (av === undefined && bv !== undefined) d = 1;
            else if (av !== undefined && bv === undefined) d = -1;
            else if (av !== undefined) d = facetRank(av) - facetRank(bv) || String(av).localeCompare(String(bv), 'ja', { numeric: true });
        }
        return d || a.id - b.id;
    };
    const sorted = [...memories].sort(compare);
    return dir === 'desc' ? sorted.reverse() : sorted;
};

// 篩選與排序面板右上角的「已套用 N 項」：持有數量算 1 項、收滿狀態算 1 項，每個有選值的新增欄位各算 1 項（顏色在色塊列上看得到，不算）
export const countActiveFilters = ({ qtys = [], full = [], facets = {} }) =>
    (qtys.length > 0 ? 1 : 0) + (full.length > 0 ? 1 : 0) + Object.values(facets).filter(v => v.length > 0).length;

// 持有數量篩選要列出幾顆按鈕（0 張到最大的上限）：目前資料裡最高的上限，最少 3、最多 10（上限再高就改用收滿／未滿篩選）
export const MAX_QTY_CHIPS = 10;
export const qtyChipValues = (memories) => {
    const top = Math.min(MAX_QTY_CHIPS, memories.reduce((n, m) => Math.max(n, limitOf(m)), 3));
    return Array.from({ length: top + 1 }, (_, i) => i);
};

// 「全部」分頁、依圖鑑編號排序時，主線與活動各自成一區（加小標題）。
// list 是已經排好序的記憶體；各區內維持 list 的順序，正序時主線在前，倒序時活動在前；沒有記憶體的區不列出。
export const splitByGroup = (list, dir = 'asc') => {
    const order = dir === 'desc' ? ['event', 'main'] : ['main', 'event'];
    return order
        .map(group => ({ group, items: list.filter(m => groupOf(m) === group) }))
        .filter(s => s.items.length > 0);
};
