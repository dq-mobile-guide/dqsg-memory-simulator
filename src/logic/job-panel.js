// 職業面板：哪些記憶體符合某一格（記憶體面板）的條件，以及每格名單的排序、8 隻上限與條件標籤。
// 純函式，不碰 React 與 DOM；格子資料在 src/data/job-panels.js。
//
// 比對規則（使用者 12-07 確認）：
//   - 顏色必須相同（這格只收該色記憶體）
//   - 條件之間一律「且」；以上／以下含邊界
//   - 系統（System 欄）要和格子寫的值完全相同，「???系」是試算表的字面值（還沒查到的占位），照字面比對
export const STAT_KEYS = ['cost', 'hp', 'atk', 'matk', 'heal', 'def', 'mdef', 'dex'];

// 每格名單最多列幾隻；超過的收進「+N／看全部」
export const PANEL_CAP = 8;

// 全形標點、前後空白統一（試算表偶爾會混入全形的「？」）
const normalizeText = (v) => String(v == null ? '' : v).normalize('NFKC').trim();

// 「系統」不是記憶體的頂層欄位：CSV 的 System 欄原樣收在 memory.extra 裡（標頭大小寫、前後空白不拘）。
// 沒有這一欄或這隻沒填，回傳空字串（對任何系統條件都不符合）。
export const systemOf = (m) => {
    const extra = m && m.extra;
    if (!extra) return '';
    const key = Object.keys(extra).find(k => String(k).trim().toLowerCase() === 'system');
    return key === undefined ? '' : normalizeText(extra[key]);
};

// 單一條件 [能力值鍵, 運算子, 數值] 是否成立
export const matchCond = (m, [key, op, value]) => {
    if (key === 'system') return op === '=' && systemOf(m) === normalizeText(value);
    const actual = m ? m[key] : undefined;
    if (typeof actual !== 'number' || !Number.isFinite(actual)) return false;
    if (op === '>=') return actual >= value;
    if (op === '<=') return actual <= value;
    return false;
};

// 這隻記憶體能不能放進這一格：顏色相同、全部條件成立
export const matchPanel = (m, panel) => !!m && m.color === panel.color && panel.conds.every(c => matchCond(m, c));

// 條件標籤用：同一個能力值的多條條件合併。
//   逐級 Cost（≥10、≥30、≥50、≥70）→ 取最嚴的 ≥70；上下限（≥25、≤30）→ 一個區間 25～30。
//   回傳 [{ key, min, max }]（能力值，min／max 沒有就是 null）與 { key: 'system', eq }，順序依第一次出現的位置。
export const mergeConds = (conds) => {
    const out = [];
    const slot = new Map();
    conds.forEach(([key, op, value]) => {
        if (key === 'system') { out.push({ key, eq: value }); return; }
        let item = slot.get(key);
        if (!item) { item = { key, min: null, max: null }; slot.set(key, item); out.push(item); }
        if (op === '>=') item.min = item.min === null ? value : Math.max(item.min, value);
        if (op === '<=') item.max = item.max === null ? value : Math.min(item.max, value);
    });
    return out;
};

// 一條原始條件 [能力值鍵, 運算子, 數值] → condLabel 用的單一條件項目（不合併）。唯讀小面板逐條列條件時用：
//   ['cost','>=',25] → { key:'cost', min:25, max:null }；['cost','<=',30] → { key:'cost', min:null, max:30 }；['system','=','鳥系'] → { key:'system', eq:'鳥系' }
export const condItem = ([key, op, value]) => (key === 'system'
    ? { key, eq: value }
    : { key, min: op === '>=' ? value : null, max: op === '<=' ? value : null });

// 排序：持有的在前，各自 Cost 由低到高；Cost 相同維持試算表（圖鑑）順序（Array.prototype.sort 是穩定排序，不必另外比位置）
const byOwnedThenCost = (qtyById) => (a, b) => {
    const oa = (qtyById.get(a.id) || 0) > 0 ? 1 : 0;
    const ob = (qtyById.get(b.id) || 0) > 0 ? 1 : 0;
    return (ob - oa) || (a.cost - b.cost);
};

// 一格的名單。
//   qtyById：持有張數（id → 張數，沒有或 0 ＝ 未持有），與持有頁同一份資料
//   onlyOwned：只列持有的；開啟時 list／shown／more 都只算持有的
//   回傳：
//     matchCount  這格全部符合的隻數（不受 onlyOwned 影響）
//     ownedCount  其中持有的隻數
//     list        依序排好的全部名單（「看全部」彈窗用）
//     shown       前 PANEL_CAP 隻（橫向一列）
//     more        被收進「+N」的隻數（名單超過上限才大於 0）
export const listPanel = (memories, panel, { qtyById = new Map(), onlyOwned = false } = {}) => {
    const matched = memories
        .filter(m => matchPanel(m, panel))
        .sort(byOwnedThenCost(qtyById));
    const ownedCount = matched.filter(m => (qtyById.get(m.id) || 0) > 0).length;
    const list = onlyOwned ? matched.slice(0, ownedCount) : matched;
    return {
        matchCount: matched.length,
        ownedCount,
        list,
        shown: list.slice(0, PANEL_CAP),
        more: Math.max(0, list.length - PANEL_CAP)
    };
};
