// --- 特殊效果條件 ---
// 資料裡的特殊效果是一段文字，例如「炎属性物理ダメージ+10%」。拆成三個部分：
//   kind  種類：去掉百分比與限定標記後的文字，例如「炎属性物理ダメージ」
//   value 百分比數值：10；沒有數值的效果（技能、★ 角色專屬等）為 null
//   limit 限定對象：「【賢者】」「【ヤリ】」這類標記；沒有限定時為 ''
// 使用者選的條件是「種類 + 門檻」：記憶體只要有同種類、數值達到門檻、且限定對象適用的效果，就算符合。
export const parseEffect = (text) => {
    let core = text.trim();
    let limit = '';
    // 限定標記只會出現在含百分比的效果前後。技能名稱裡的【…】（例如「アロー強化【ボミエ】」）不是限定。
    let m = core.match(/^【(.+?)】\s*(.*\+\d+(?:\.\d+)?%)$/);
    if (m) {
        limit = m[1];
        core = m[2];
    } else if ((m = core.match(/^(.*\+\d+(?:\.\d+)?%)\s*【(.+?)】$/))) {
        core = m[1];
        limit = m[2];
    }
    const pct = core.match(/^(.*?)\s*\+(\d+(?:\.\d+)?)%$/);
    return pct ? { text, kind: pct[1], value: Number(pct[2]), limit } : { text, kind: core, value: null, limit: '' };
};

// 解析結果依記憶體物件快取：搜尋時每張記憶體會被比對很多次
export const FX_CACHE = new WeakMap();

export const getFx = (mem) => {
    let fx = FX_CACHE.get(mem);
    if (!fx) {
        fx = mem.effects.map(parseEffect);
        FX_CACHE.set(mem, fx);
    }
    return fx;
};

// 限定標記對應的職業（資料用日文名稱、介面用中文名稱）。
// 標記指向某個職業時，只有選到該職業才適用；不在表內的標記（例如武器）無法判斷，一律視為適用。
export const LIMIT_JOBS = {
    'パラディン': '聖騎士', '賢者': '賢者', 'レンジャー': '遊俠', 'バトルマスター': '戰鬥大師',
    '戦士': '戰士', '魔法使い': '魔法使', '僧侶': '僧侶', '武闘家': '武術家', '盗賊': '盜賊'
};

export const effectApplies = (fx, jobName) => !fx.limit || !LIMIT_JOBS[fx.limit] || LIMIT_JOBS[fx.limit] === jobName;

// 條件 req = { kind, thr, min }：thr 為 0 代表不限數值；min 是保證張數（見 getReqMin）。這裡只判斷單張記憶體是否符合。
export const memoryMeetsRequirement = (mem, req, jobName) => {
    const fx = getFx(mem);
    for (let i = 0; i < fx.length; i++) {
        const f = fx[i];
        if (f.kind !== req.kind || !effectApplies(f, jobName)) continue;
        if (req.thr === 0 || (f.value !== null && f.value >= req.thr)) return true;
    }
    return false;
};

// 顯示用：這張記憶體上「符合條件」的那條效果（同種類中數值最高的一條）；不符合回傳 null。
// 判斷規則與 memoryMeetsRequirement 完全相同（演算法只用後者；兩者的一致性由測試保證）。
export const findMatchingEffect = (mem, req, jobName) => {
    let best = null;
    getFx(mem).forEach(f => {
        if (f.kind !== req.kind || !effectApplies(f, jobName)) return;
        if (req.thr !== 0 && !(f.value !== null && f.value >= req.thr)) return;
        if (!best || (f.value === null ? -1 : f.value) > (best.value === null ? -1 : best.value)) best = f;
    });
    return best;
};

// 保證張數：編成裡至少要有幾張符合該條件的記憶體。沒有設定（或不合法）時視為 1 張。
export const getReqMin = (req) => Math.max(1, Math.floor(Number(req.min)) || 1);

// 所有條件的保證張數合計。每個條件至少佔 1 格，所以合計不能超過職業的格數。
export const getReqBudget = (reqs) => reqs.reduce((sum, r) => sum + getReqMin(r), 0);

// 職業格數變少時，讓合計不超過新的格數：依選取順序保留，放不下的條件先降低保證張數，連 1 格都放不下的就移除。
export const fitRequirementsToSlots = (reqs, slotCount) => {
    let left = slotCount;
    let dropped = 0;
    let lowered = 0;
    const next = [];
    reqs.forEach(r => {
        const min = getReqMin(r);
        if (left <= 0) { dropped++; return; }
        const m = Math.min(min, left);
        if (m < min) lowered++;
        left -= m;
        next.push(r.min === m ? r : Object.assign({}, r, { min: m }));
    });
    return { next, dropped, lowered, changed: dropped > 0 || lowered > 0 };
};
