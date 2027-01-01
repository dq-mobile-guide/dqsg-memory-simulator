// 職業面板「自動填滿」的純邏輯測試（不含 React、不碰 DOM；用合成資料與凍結的 fixture.csv，不綁 real.csv。
// 「全部持有時基本職 8／8、上級職 11／11」要對最新試算表驗證，放在 jobpanel_data.test.mjs）。
//   1. 暴力解對照：隨機小規模資料列舉所有指派。沒有手動放的格 → 必須與 12-08 版逐格相同（回歸）；有手動放的格（新規則：
//      填最多格優先、其次盡量保留手動、一樣多時讓出編號字典序小的）→ 必須與新規則的暴力解逐格相同
//   2. 決定性：把記憶體、格子、持有表、手動格的順序全部打亂，結果必須完全相同；重跑相同
//   3. 逐條規則：Cost 低的先、候選少的格先、增廣（讓出共用的那隻）、手動不鎖死（聖騎士 記憶體面板7／049 的情境）、失效原因、缺口原因、持有變動、固定點、壞輸入、輸入不被改動
//   4. 可再填試算 refillPlan：與按鈕實際結果（autoFill）同一個計算；不會是負的；結果再試算一次＝0
//   5. 真實形狀的資料（fixture.csv × 9 個職業 × 隨機持有）：不變式、決定性、與獨立寫的最大配對大小一致
//   6. 存檔格式（含 ack 與持有簽章 ownedSignature）、讀寫 localStorage、載入時重新驗證
import { L, realMemories } from './load.mjs';
import { JOB_PANEL_JOBS } from '../src/data/job-panels.js';
import { matchPanel } from '../src/logic/job-panel.js';
import { autoFill, gapRows, refillPlan, validatePlacement } from '../src/logic/job-panel-fill.js';
import { FILL_STATE_KEY, FILL_VERSION, ackOf, cleanFillEntry, clearFillState, emptyFillState, entriesFromResult, jobEntries, loadFillState, ownedSignature, reconcileFill, sanitizeFillState, saveFillState, shouldNotify, withAck, withJobEntries } from '../src/data/job-panel-fill-state.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FAIL:', msg); } };

const rng = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const shuffle = (arr, r) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const J = (x) => JSON.stringify(x);

const M = (id, cost, color = '黃色', system) => ({ id, no: String(id), jpName: 'm' + id, color, cost, hp: 10, atk: 10, matk: 10, heal: 10, def: 10, mdef: 10, dex: 10, extra: system ? { System: system } : {}, effects: [] });
const P = (no, conds = [], color = '黃色') => ({ no, color, conds, effects: [] });
const JOB = (...panels) => ({ id: 't', name: '測試', tree: 'base', panels });
const Q = (...ids) => new Map(ids.map(id => [id, 1]));

// ---------------------------------------------------------------- 獨立寫的對照
// 暴力解：鎖定的檢查另寫一份；剩下的格列舉「放一隻或不放」的全部指派，先看填滿數，再依優先順序取字典序最小者
const reference = (job, memories, qtyById, locks) => {
    const byId = new Map(memories.map(m => [m.id, m]));
    const locked = {};
    const used = new Set();
    Object.keys(locks).map(Number).sort((a, b) => a - b).forEach(no => {
        const p = job.panels.find(q => q.no === no);
        const m = byId.get(locks[no]);
        if (p && m && (qtyById.get(m.id) || 0) > 0 && matchPanel(m, p) && !used.has(m.id)) { locked[no] = m.id; used.add(m.id); }
    });
    const free = job.panels.filter(p => !(p.no in locked));
    const pool = memories.filter(m => (qtyById.get(m.id) || 0) > 0 && !used.has(m.id)).sort((a, b) => (a.cost - b.cost) || (a.id - b.id));
    const cands = new Map(free.map(p => [p.no, pool.map((m, i) => (matchPanel(m, p) ? i : -1)).filter(i => i >= 0)]));
    const order = free.map(p => p.no).sort((a, b) => (cands.get(a).length - cands.get(b).length) || (a - b));
    let bestSize = -1, bestKey = null, bestAssign = null;
    const assign = {};
    const lexLess = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };
    const rec = (k, usedIdx, size) => {
        if (k === order.length) {
            const key = order.map(no => (assign[no] >= 0 ? assign[no] : Infinity));
            if (size > bestSize || (size === bestSize && lexLess(key, bestKey))) { bestSize = size; bestKey = key; bestAssign = { ...assign }; }
            return;
        }
        const no = order[k];
        for (const i of cands.get(no)) if (!usedIdx.has(i)) { assign[no] = i; usedIdx.add(i); rec(k + 1, usedIdx, size + 1); usedIdx.delete(i); }
        assign[no] = -1;
        rec(k + 1, usedIdx, size);
    };
    rec(0, new Set(), 0);
    const out = { ...locked };
    for (const no of order) if (bestAssign[no] >= 0) out[no] = pool[bestAssign[no]].id;
    return Object.fromEntries(Object.entries(out).sort((a, b) => a[0] - b[0]));
};

// 新規則的暴力解：M* ＝ 沒有任何手動時的最大填滿數（暴力解）。保留集合由大到小、同樣大時讓出的格編號字典序小的先，
// 第一個「固定它之後暴力解的結果仍達 M*」的就是答案；其餘的格交給 reference（固定保留集合、依優先順序取字典序最小者）。
const refValid = (job, memories, qtyById, locks) => {
    const byId = new Map(memories.map(m => [m.id, m]));
    const out = {};
    const used = new Set();
    Object.keys(locks).map(Number).sort((a, b) => a - b).forEach(no => {
        const p = job.panels.find(q => q.no === no);
        const m = byId.get(locks[no]);
        if (p && m && (qtyById.get(m.id) || 0) > 0 && matchPanel(m, p) && !used.has(m.id)) { out[no] = m.id; used.add(m.id); }
    });
    return out;
};
const referenceWide = (job, memories, qtyById, locks) => {
    const valid = refValid(job, memories, qtyById, locks);
    const nos = Object.keys(valid).map(Number).sort((a, b) => a - b);
    const star = Object.keys(reference(job, memories, qtyById, {})).length;
    const lexLess = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };
    for (let rel = 0; rel <= nos.length; rel++) {
        const sets = [];
        for (let mask = 0; mask < (1 << nos.length); mask++) {
            const picked = nos.filter((_, i) => (mask >> i) & 1);
            if (picked.length === rel) sets.push(picked);
        }
        sets.sort((a, b) => (lexLess(a, b) ? -1 : lexLess(b, a) ? 1 : 0));
        for (const released of sets) {
            const keep = Object.fromEntries(nos.filter(n => !released.includes(n)).map(n => [n, valid[n]]));
            const out = reference(job, memories, qtyById, keep);
            if (Object.keys(out).length === star) return out;
        }
    }
    return {};
};

// 獨立寫的最大配對大小
const maxMatching = (panels, mems) => {
    const owner = new Map();
    const dfs = (p, seen) => {
        for (const m of mems) {
            if (seen.has(m.id) || !matchPanel(m, p)) continue;
            seen.add(m.id);
            if (!owner.has(m.id) || dfs(owner.get(m.id), seen)) { owner.set(m.id, p); return true; }
        }
        return false;
    };
    return panels.reduce((n, p) => n + (dfs(p, new Set()) ? 1 : 0), 0);
};

// 不變式：放的每一隻都符合該格、持有、不重複；鎖定留著；欄位彼此一致
const invariants = (job, memories, qtyById, locks, r) => {
    const byId = new Map(memories.map(m => [m.id, m]));
    const ids = Object.values(r.placement);
    const good = Object.entries(r.placement).every(([no, id]) => { const p = job.panels.find(q => q.no === Number(no)); const m = byId.get(id); return p && m && matchPanel(m, p) && (qtyById.get(id) || 0) > 0; });
    const keys = Object.keys(r.placement).map(Number);
    return good && new Set(ids).size === ids.length
        && r.filled === keys.length && r.total === job.panels.length
        && J(keys) === J([...keys].sort((a, b) => a - b))
        && J([...r.locked, ...r.auto].sort((a, b) => a - b)) === J(keys)
        && r.locked.every(no => locks && locks[no] === r.placement[no])
        && r.gaps.length === job.panels.length - r.filled
        && r.gaps.every(g => !(g.no in r.placement))
        // 填滿數一定是「所有格都自由時」的最大配對；保留＋被調整＋失效 ＝ 傳進來的手動格；被調整的格一定換了別隻、原本那隻一定移到別格
        && r.filled === maxMatching(job.panels, memories.filter(m => (qtyById.get(m.id) || 0) > 0))
        && r.locked.length + r.adjusted.length === Object.keys(locks || {}).length - r.dropped.length
        && J(r.adjusted.map(a => a.no)) === J(r.adjusted.map(a => a.no).sort((x, y) => x - y))
        && r.adjusted.every(a => !r.locked.includes(a.no) && a.was === (locks || {})[a.no] && a.now !== a.was && a.now !== null && r.placement[a.no] === a.now
            && a.movedTo !== null && a.movedTo !== a.no && r.placement[a.movedTo] === a.was && r.auto.includes(a.no));
};

// ---- 1. 暴力解對照＋決定性（隨機小規模）
//   (a) 沒有手動放的格 → 與 12-08 版（reference）逐格相同　(b) 有手動放的格（含無效的）→ 與新規則的暴力解（referenceWide）逐格相同
{
    const r = rng(20261215);
    let n = 0, bad = 0, regBad = 0, badDet = 0, badInv = 0, locksSeen = 0, droppedSeen = 0, adjSeen = 0;
    for (let it = 0; it < 500; it++) {
        const nP = 1 + Math.floor(r() * 5), nM = Math.floor(r() * 8);
        const mems = Array.from({ length: nM }, (_, i) => M(i + 1, 1 + Math.floor(r() * 6), r() < 0.5 ? '黃色' : '綠色', r() < 0.4 ? '甲系' : '乙系'));
        const nos = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], r).slice(0, nP);
        const panels = nos.map(no => {
            const conds = [];
            if (r() < 0.6) conds.push(['cost', r() < 0.5 ? '>=' : '<=', 2 + Math.floor(r() * 4)]);
            if (r() < 0.25) conds.push(['system', '=', r() < 0.5 ? '甲系' : '乙系']);
            return P(no, conds, r() < 0.7 ? '黃色' : '綠色');
        });
        const job = { id: 't', name: '測試', tree: 'base', panels };
        const qty = new Map(mems.map(m => [m.id, r() < 0.8 ? 1 + Math.floor(r() * 2) : 0]));
        const locks = {};
        panels.forEach(p => { if (r() < 0.3) locks[p.no] = 1 + Math.floor(r() * (nM + 2)); });
        if (r() < 0.1) locks[99] = 1;
        locksSeen += Object.keys(locks).length;
        const res = autoFill(job, mems, { qtyById: qty, locks });
        droppedSeen += res.dropped.length;
        adjSeen += res.adjusted.length ? 1 : 0;
        n++;
        const want = referenceWide(job, mems, qty, locks);
        if (J(res.placement) !== J(want)) { bad++; if (bad <= 3) console.log('  對照不同', J({ panels, mems: mems.map(m => [m.id, m.cost, m.color, m.extra.System]), qty: [...qty], locks }), J(res.placement), J(want)); }
        // 回歸：沒有手動放的格，與 12-08 版的暴力解逐格相同，也沒有調整
        const none = autoFill(job, mems, { qtyById: qty });
        if (J(none.placement) !== J(reference(job, mems, qty, {})) || none.adjusted.length || none.locked.length) regBad++;
        if (!invariants(job, mems, qty, locks, res)) badInv++;
        // 決定性：記憶體、格子、持有表、手動格的順序全部打亂；重跑也相同
        const res2 = autoFill({ ...job, panels: shuffle(panels, r) }, shuffle(mems, r), { qtyById: new Map(shuffle([...qty], r)), locks: Object.fromEntries(shuffle(Object.entries(locks), r)) });
        if (J(res) !== J(res2) || J(res) !== J(autoFill(job, mems, { qtyById: qty, locks }))) badDet++;
    }
    ok(n === 500 && bad === 0, `暴力解對照：500 組隨機資料（含手動放的、含無效的）與新規則的暴力解逐格相同（不同 ${bad} 組）`);
    ok(regBad === 0, `回歸：沒有手動放的格時，與 12-08 版的暴力解逐格相同、沒有調整（不同 ${regBad} 組）`);
    ok(badInv === 0, `不變式：符合條件、已持有、不重複、填滿數＝最大配對、保留＋調整＋失效＝手動格、欄位一致（違反 ${badInv} 組）`);
    ok(badDet === 0, `決定性：打亂輸入順序、重跑後結果完全相同（不同 ${badDet} 組）`);
    ok(locksSeen > 300 && droppedSeen > 50, `隨機資料確實有練到手動格與失效（手動 ${locksSeen} 個、失效 ${droppedSeen} 個；其中有調整的 ${adjSeen} 組）`);
}

// ---- 1c. 手動放的格都有效（會練到「讓出」）：新規則暴力解對照、保留數最大、填滿數＝最大配對、決定性
{
    const r = rng(1217);
    let n = 0, bad = 0, badInv = 0, badDet = 0, adj = 0, maxAdj = 0;
    for (let it = 0; it < 1500; it++) {
        const nP = 2 + Math.floor(r() * 4), nM = 2 + Math.floor(r() * 7);
        const mems = Array.from({ length: nM }, (_, i) => M(i + 1, 1 + Math.floor(r() * 6), r() < 0.5 ? '黃色' : '綠色', r() < 0.4 ? '甲系' : '乙系'));
        const panels = Array.from({ length: nP }, (_, i) => {
            const conds = [];
            if (r() < 0.6) conds.push(['cost', r() < 0.5 ? '>=' : '<=', 2 + Math.floor(r() * 4)]);
            if (r() < 0.25) conds.push(['system', '=', r() < 0.5 ? '甲系' : '乙系']);
            return P(i + 1, conds, r() < 0.7 ? '黃色' : '綠色');
        });
        const job = { id: 't', name: '測試', tree: 'base', panels };
        const qty = new Map(mems.map(m => [m.id, r() < 0.85 ? 1 : 0]));
        const locks = {}, taken = new Set();
        shuffle(panels, r).forEach(p => {
            const c = mems.filter(m => (qty.get(m.id) || 0) > 0 && !taken.has(m.id) && matchPanel(m, p));
            if (c.length && r() < 0.6) { const m = c[Math.floor(r() * c.length)]; locks[p.no] = m.id; taken.add(m.id); }
        });
        const res = autoFill(job, mems, { qtyById: qty, locks });
        n++;
        if (res.adjusted.length) { adj++; maxAdj = Math.max(maxAdj, res.adjusted.length); }
        if (J(res.placement) !== J(referenceWide(job, mems, qty, locks))) { bad++; if (bad <= 3) console.log('  對照不同', J({ panels, mems: mems.map(m => [m.id, m.cost, m.color, m.extra.System]), qty: [...qty], locks }), J(res.placement)); }
        if (!invariants(job, mems, qty, locks, res)) badInv++;
        const res2 = autoFill({ ...job, panels: shuffle(panels, r) }, shuffle(mems, r), { qtyById: new Map(shuffle([...qty], r)), locks: Object.fromEntries(shuffle(Object.entries(locks), r)) });
        if (J(res) !== J(res2)) badDet++;
    }
    ok(bad === 0, `手動格都有效的 ${n} 組：與新規則的暴力解逐格相同（不同 ${bad} 組）`);
    ok(badInv === 0 && badDet === 0, `手動格都有效的 ${n} 組：不變式成立、打亂輸入結果相同（違反 ${badInv} 組、不同 ${badDet} 組）`);
    ok(adj >= 60 && maxAdj >= 2, `確實練到「讓出」：${adj} 組有調整手動格，最多一次調整 ${maxAdj} 格（至少要 60 組、且有同時調整 2 格以上的）`);
}

// ---- 1b. 大量隨機，只比填滿數（對獨立寫的最大配對）。
// 「候選少的格先、Cost 低的先」的貪心幾乎總是剛好就是最大配對（約每 1,000 組才有 1 組不是），500 組暴力解抓不到
// 「拿掉增廣檢查」這種退步，所以另外大量跑；這一節在變異驗證（M5＝每一步都不再確認剩下的格湊得出最大數）時漏網過，才補的。
{
    const r = rng(77);
    const N = 15000;
    let bad = 0;
    for (let it = 0; it < N; it++) {
        const nP = 1 + Math.floor(r() * 6), nM = Math.floor(r() * 10);
        const mems = Array.from({ length: nM }, (_, i) => M(i + 1, 1 + Math.floor(r() * 6), r() < 0.5 ? '黃色' : '綠色', r() < 0.4 ? '甲系' : '乙系'));
        const panels = Array.from({ length: nP }, (_, i) => {
            const conds = [];
            if (r() < 0.6) conds.push(['cost', r() < 0.5 ? '>=' : '<=', 2 + Math.floor(r() * 4)]);
            if (r() < 0.25) conds.push(['system', '=', r() < 0.5 ? '甲系' : '乙系']);
            return P(i + 1, conds, r() < 0.7 ? '黃色' : '綠色');
        });
        const job = { id: 't', name: '測試', tree: 'base', panels };
        const res = autoFill(job, mems, { qtyById: new Map(mems.map(m => [m.id, 1])) });
        const want = maxMatching(panels, mems);
        if (res.filled !== want) bad++;
    }
    ok(bad === 0, `大量隨機：${N} 組的填滿數都等於獨立算出的最大配對（不同 ${bad} 組）`);
}

// ---- 2. 逐條規則
{
    // Cost 低的先；Cost 相同依 id
    let r = autoFill(JOB(P(1)), [M(1, 5), M(2, 10), M(3, 5)], { qtyById: Q(1, 2, 3) });
    ok(J(r.placement) === J({ 1: 1 }), 'Cost 最低的先放；Cost 相同時 id 小的先（放 id 1，不是 id 3）');
    r = autoFill(JOB(P(1)), [M(1, 9), M(2, 4)], { qtyById: Q(1, 2) });
    ok(r.placement[1] === 2, '輸入順序不影響：Cost 4 的 id 2 比 Cost 9 的 id 1 優先');

    // 增廣：甲格（任何黃色）與乙格（Cost≤3）共用那隻便宜的；乙只能用 id 1，所以甲要讓出
    const job = JOB(P(1), P(2, [['cost', '<=', 3]]));
    r = autoFill(job, [M(1, 3), M(2, 9)], { qtyById: Q(1, 2) });
    ok(J(r.placement) === J({ 1: 2, 2: 1 }) && r.filled === 2, '候選少的格先決定：乙（只有 id 1）拿 id 1，甲改拿 id 2，兩格都填滿（單純由 Cost 低的先拿會只填 1 格）');
    ok(J(r.auto) === J([1, 2]) && r.locked.length === 0 && r.gaps.length === 0, '沒有鎖定時全是自動填的、沒有缺口');

    // 長鏈增廣：三格、三隻，要連環讓出才填得滿
    r = autoFill(JOB(P(1), P(2, [['cost', '<=', 6]]), P(3, [['cost', '<=', 3]])), [M(1, 2), M(2, 5), M(3, 9)], { qtyById: Q(1, 2, 3) });
    ok(r.filled === 3 && J(r.placement) === J({ 1: 3, 2: 2, 3: 1 }), '連環讓出：三格都填滿，且每格拿到自己條件下最便宜又不衝突的那隻');

    // 反例（隨機搜尋找到的最小例子）：候選一樣多的兩格（1、4）共用 Cost 最低的 id 1；先拿最便宜的會讓第 4 格沒得放，必須確認「剩下的格還湊得出最大數」
    //   格1＝綠色 Cost≥3：id 1、id 4　格2＝黃色 Cost≤4：id 2　格3＝綠色 Cost≤2：id 3　格4＝綠色 Cost≤5 且乙系：id 1、id 3
    {
        const hard = JOB(P(1, [['cost', '>=', 3]], '綠色'), P(2, [['cost', '<=', 4]]), P(3, [['cost', '<=', 2]], '綠色'), P(4, [['cost', '<=', 5], ['system', '=', '乙系']], '綠色'));
        const hm = [M(1, 3, '綠色', '乙系'), M(2, 3, '黃色', '甲系'), M(3, 1, '綠色', '乙系'), M(4, 4, '綠色', '甲系')];
        const hr = autoFill(hard, hm, { qtyById: Q(1, 2, 3, 4) });
        ok(hr.filled === 4 && J(hr.placement) === J({ 1: 4, 2: 2, 3: 3, 4: 1 }), '反例：格1 讓出 id 1（改拿較貴的 id 4），四格全部填滿；不確認就拿最便宜的只會填 3 格');
    }

    // 兩格只有同一隻候選：只填一格，編號小的先，另一格缺口原因是 taken
    r = autoFill(JOB(P(1), P(2)), [M(1, 5)], { qtyById: Q(1) });
    ok(J(r.placement) === J({ 1: 1 }) && r.gaps.length === 1 && r.gaps[0].no === 2 && r.gaps[0].reason === 'taken' && r.gaps[0].matchCount === 1 && r.gaps[0].ownedCount === 1, '兩格搶同一隻：編號小的先拿，另一格缺口 taken（符合 1 隻、持有 1 隻）');

    // 持有張數不影響：同一隻只放一格，2 張也一樣
    r = autoFill(JOB(P(1), P(2)), [M(1, 5)], { qtyById: new Map([[1, 3]]) });
    ok(r.filled === 1, '持有 3 張也只能放一格（一隻只放一次）');

    // 手動放的格（12-16 起不再鎖死）：填最多格優先，其次盡量保留；保留的不動、它放的那隻不會被別格拿走
    r = autoFill(job, [M(1, 3), M(2, 9)], { qtyById: Q(1, 2), locks: { 2: 1 } });
    ok(J(r.placement) === J({ 1: 2, 2: 1 }) && J(r.locked) === J([2]) && J(r.auto) === J([1]) && r.adjusted.length === 0, '手動放乙＝id 1：保留；甲只能拿 id 2；保留的記在 locked、其餘在 auto、沒有調整');
    r = autoFill(job, [M(1, 3), M(2, 9)], { qtyById: Q(1, 2), locks: { 1: 1 } });
    ok(J(r.placement) === J({ 1: 2, 2: 1 }) && r.filled === 2 && r.locked.length === 0 && J(r.auto) === J([1, 2]) && J(r.adjusted) === J([{ no: 1, was: 1, now: 2, movedTo: 2 }]), '手動放甲＝id 1：乙只能用 id 1、而甲還有 id 2 → 填最多格優先，id 1 移到乙、甲改放 id 2，記在 adjusted，兩格都變自動');
    r = autoFill(job, [M(1, 3), M(2, 9)], { qtyById: Q(1, 2), locks: { 1: 2, 2: 1 } });
    ok(r.auto.length === 0 && r.locked.length === 2 && r.filled === 2 && r.adjusted.length === 0, '全部手動且已是最大填滿：不再自動填、不調整');
    // 填不出更多格時，手動的就是手動的（不論編號大小）
    r = autoFill(JOB(P(1), P(2)), [M(1, 5)], { qtyById: Q(1), locks: { 2: 1 } });
    ok(J(r.placement) === J({ 2: 1 }) && J(r.locked) === J([2]) && r.adjusted.length === 0 && r.gaps.length === 1 && r.gaps[0].no === 1 && r.gaps[0].reason === 'taken', '兩格搶同一隻、填不出更多：手動放在編號大的那格也照樣保留，編號小的缺口 taken');

    // 失效原因（逐一）：每種都不擋住自動填，被丟掉的那隻仍可被別格使用
    const jb = JOB(P(1), P(2), P(3), P(4), P(5));
    const mems = [M(1, 5), M(2, 6), M(3, 7), M(4, 8, '綠色')];
    const qty = Q(1, 3, 4);
    const v = validatePlacement(jb, mems, { qtyById: qty, placement: { 1: 4, 2: 999, 3: 2, 4: 3, 5: 3, 99: 1 } });
    ok(J(v.valid) === J({ 4: 3 }), '只有編號 4 的「id 3」通過檢查（編號 5 重複放同一隻，留編號小的）');
    ok(J(v.dropped) === J([{ no: 1, id: 4, reason: 'noMatch' }, { no: 2, id: 999, reason: 'unknownMemory' }, { no: 3, id: 2, reason: 'notOwned' }, { no: 5, id: 3, reason: 'duplicate' }, { no: 99, id: 1, reason: 'unknownPanel' }]), '失效原因：顏色不符 noMatch、查無此隻 unknownMemory、沒持有 notOwned、重複 duplicate、沒有這一格 unknownPanel（依編號排）');
    r = autoFill(jb, mems, { qtyById: qty, locks: { 1: 4, 2: 999, 3: 2, 4: 3, 5: 3, 99: 1 } });
    ok(J(r.placement) === J({ 1: 1, 4: 3 }) && J(r.locked) === J([4]) && r.dropped.length === 5, '失效的鎖定被丟掉；id 1 沒被占用，所以編號 1 的格自動拿到它');
    ok(r.gaps.length === 3 && r.gaps.every(g => g.reason === 'taken' && g.matchCount === 3 && g.ownedCount === 2), '剩下三格缺口 taken：符合的 3 隻（id 1、2、3）裡持有 2 隻，都已被占用');

    // 持有變動：放著的那隻被拿掉持有 → 只有那一格失效，其他不動
    const base = autoFill(job, [M(1, 3), M(2, 9)], { qtyById: Q(1, 2) });
    const after = validatePlacement(job, [M(1, 3), M(2, 9)], { qtyById: Q(2), placement: base.placement });
    ok(J(after.dropped) === J([{ no: 2, id: 1, reason: 'notOwned' }]) && J(after.valid) === J({ 1: 2 }), '持有變動：id 1 沒了，只有放它的那格退回，另一格保留');

    // 固定點：把結果當鎖定再填一次，不會變，也沒有「自動」的格
    const again = autoFill(job, [M(1, 3), M(2, 9)], { qtyById: Q(1, 2), locks: base.placement });
    ok(J(again.placement) === J(base.placement) && again.auto.length === 0 && J(again.locked) === J([1, 2]), '把結果當鎖定再填一次：配置不變、全部算鎖定');
    // 清除自動填的、只留鎖定 ＝ validatePlacement(鎖定)
    const kept = validatePlacement(job, [M(1, 3), M(2, 9)], { qtyById: Q(1, 2), placement: { 2: 1 } });
    ok(J(kept.valid) === J({ 2: 1 }) && kept.dropped.length === 0, '清除自動填的：只剩鎖定（鎖定仍有效時原樣保留）');

    // 缺口原因：資料裡根本沒有 noMatch、有但沒持有 notOwned
    r = autoFill(JOB(P(1, [['cost', '>=', 99]]), P(2, [['cost', '>=', 8]]), P(3)), [M(1, 5), M(2, 9)], { qtyById: Q(1) });
    const gap = (no) => r.gaps.find(g => g.no === no);
    ok(gap(1).reason === 'noMatch' && gap(1).matchCount === 0 && gap(2).reason === 'notOwned' && gap(2).matchCount === 1 && gap(2).ownedCount === 0 && r.placement[3] === 1 && r.filled === 1, '缺口原因：Cost≥99 沒有任何符合 noMatch；Cost≥8 只有沒持有的 id 2 → notOwned；第三格拿到 id 1');

    // 壞輸入不會丟例外
    const junk = [undefined, null, 0, 'x', [], {}, { panels: null }, { panels: 'x' }];
    let threw = 0;
    for (const jobIn of junk) for (const memIn of [undefined, null, [], 'x', [null, undefined, 5]]) for (const q of [undefined, null, {}, [], new Map()]) for (const locks of [undefined, null, 'x', [], [1, 2], { a: 1 }, { 1: null }]) {
        try { const rr = autoFill(jobIn, memIn, { qtyById: q, locks }); if (rr.filled !== 0) threw++; validatePlacement(jobIn, memIn, { qtyById: q, placement: locks }); } catch { threw++; }
    }
    try { autoFill(); validatePlacement(); } catch { threw++; }
    ok(threw === 0, '壞輸入（沒有職業／記憶體／持有表、鎖定是亂七八糟的東西）不丟例外、結果是 0 格');
    ok(J(autoFill(JOB(P(1)), [M(1, 5)], { qtyById: {} }).placement) === '{}' && J(autoFill(JOB(P(1)), [M(1, 5)], { qtyById: Q(1) }).placement) === J({ 1: 1 }), '持有表不是 Map 視為沒有持有；是 Map 才算');

    // 輸入不被改動（凍結的輸入不丟例外，結果與沒凍結時相同）
    const deep = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(deep); Object.freeze(o); } return o; };
    const fJob = deep(JOB(P(1), P(2, [['cost', '<=', 3]])));
    const fMems = deep([M(1, 3), M(2, 9)]);
    const fLocks = deep({ 2: 1 });
    let frozenOk = true;
    try { frozenOk = J(autoFill(fJob, fMems, { qtyById: Q(1, 2), locks: fLocks }).placement) === J({ 1: 2, 2: 1 }); } catch { frozenOk = false; }
    ok(frozenOk, '輸入（職業、記憶體、鎖定）凍結後照常運作：不改動輸入');
}

// ---- 2b. 手動不鎖死：取捨與真實情境
{
    // 讓出的選擇：格3（Cost≤3）只能放 a、b；c（Cost 9）只能放格1、格2。手動 1→a、2→b 時，要填滿三格就得讓出一格 → 同樣是讓一格，讓編號小的
    const job3 = JOB(P(1), P(2), P(3, [['cost', '<=', 3]]));
    const mems3 = [M(1, 1), M(2, 2), M(3, 9)];   // a＝id 1、b＝id 2、c＝id 3
    let r = autoFill(job3, mems3, { qtyById: Q(1, 2, 3), locks: { 1: 1, 2: 2 } });
    ok(r.filled === 3 && J(r.locked) === J([2]) && J(r.placement) === J({ 1: 3, 2: 2, 3: 1 }) && J(r.adjusted) === J([{ no: 1, was: 1, now: 3, movedTo: 3 }]), '兩格手動、讓出一格就能填滿三格：保留編號大的格2、讓出編號小的格1（一樣大的保留集合，讓出的編號字典序小的優先）');
    r = autoFill(job3, mems3, { qtyById: Q(1, 2, 3), locks: { 1: 2, 2: 1 } });
    ok(J(r.placement) === J({ 1: 3, 2: 1, 3: 2 }) && J(r.adjusted) === J([{ no: 1, was: 2, now: 3, movedTo: 3 }]), '看的是格子編號，不是記憶體的順序：手動 1→b、2→a 也是讓出格1');
    r = autoFill(job3, mems3, { qtyById: Q(1, 2, 3), locks: { 3: 1 } });
    ok(J(r.placement) === J({ 1: 2, 2: 3, 3: 1 }) && J(r.locked) === J([3]) && J(r.auto) === J([1, 2]) && r.adjusted.length === 0, '手動放在格3（只有 a、b 能放）：已是最大填滿，保留，其餘自動（格1 拿 b、格2 拿 c）');
    // 持有變少：c 沒持有 → 填不滿三格，手動兩格都保留
    r = autoFill(job3, mems3, { qtyById: Q(1, 2), locks: { 1: 1, 2: 2 } });
    ok(r.filled === 2 && J(r.locked) === J([1, 2]) && r.adjusted.length === 0 && r.gaps.length === 1 && r.gaps[0].no === 3, '沒有 c 就填不滿三格：手動兩格都保留，格3 缺口');

    // 聖騎士（fixture）：記憶體面板7 唯一符合的是 049（亡者のひとだま），它被手動放在格2；格2 還有別的選擇 → 自動填滿把它移到格7、格2 改放別隻
    const { memories: db } = realMemories();
    const pal = JOB_PANEL_JOBS.find(j => j.id === 'paladin');
    const pn = (no) => pal.panels.find(p => p.no === no);
    const souls = db.find(m => m.no === '049'), e47 = db.find(m => m.no === 'E-047'), e06 = db.find(m => m.no === 'E-006');
    const only7 = db.filter(m => matchPanel(m, pn(7)));
    const alt2 = db.filter(m => m.id !== souls.id && matchPanel(m, pn(2)));
    ok(!!souls && !!e47 && !!e06 && only7.length === 1 && only7[0].id === souls.id && alt2.length >= 1 && matchPanel(souls, pn(2)) && matchPanel(e47, pn(1)) && matchPanel(e06, pn(3)), '前提（fixture）：格7 只有 049 符合；049 也符合格2，格2 另有其他符合者；E-047 能放格1、E-006 能放格3');
    const manual = { 1: e47.id, 2: souls.id, 3: e06.id };
    for (const [label, ownedList] of [['全部持有', db], ['只持有四隻', [souls, e47, e06, alt2[0]]]]) {
        const qty = new Map(ownedList.map(m => [m.id, 1]));
        const res = autoFill(pal, db, { qtyById: qty, locks: manual });
        const fixedOld = reference(pal, db, qty, manual);   // 舊規則（手動鎖死）的暴力解
        const a = res.adjusted[0];
        ok(res.placement[7] === souls.id && res.filled === Object.keys(fixedOld).length + 1 && J(res.locked) === J([1, 3]) && res.adjusted.length === 1 && a.no === 2 && a.was === souls.id && a.movedTo === 7 && a.now !== null && a.now !== souls.id && res.placement[2] === a.now && res.auto.includes(2) && res.placement[1] === e47.id && res.placement[3] === e06.id, `聖騎士（${label}）：049 移到格7、格2 改放別隻（已變自動）、E-047／E-006 手動保留；比舊規則（鎖死）多填 1 格`);
        ok(res.filled === maxMatching(pal.panels, ownedList), `聖騎士（${label}）：填滿數 ${res.filled} ＝ 獨立算出的最大配對`);
    }
    // 格2 沒有別的選擇時，049 留在格2（舊規則與新規則相同）
    const qtyOnly = new Map([souls, e47, e06].map(m => [m.id, 1]));
    const stay = autoFill(pal, db, { qtyById: qtyOnly, locks: manual });
    const noAlt2 = db.filter(m => qtyOnly.has(m.id) && m.id !== souls.id && matchPanel(m, pn(2)));
    ok(noAlt2.length === 0 && stay.adjusted.length === 0 && stay.placement[2] === souls.id && J(stay.locked) === J([1, 2, 3]) && stay.placement[7] === undefined, '格2 沒有別的選擇：049 留在格2、不調整（格7 缺口）');
}

// ---- 2c. 可再填試算 refillPlan：與按鈕實際結果同一個計算
{
    const job = JOB(P(1), P(2, [['cost', '<=', 3]]));
    const mems = [M(1, 3), M(2, 9)];
    let p = refillPlan(job, mems, { qtyById: Q(1, 2), placement: { 1: 1 }, locked: [1] });
    ok(p.gain === 1 && J(p.newNos) === J([2]) && J(p.adjusted) === J([{ no: 1, was: 1, now: 2, movedTo: 2 }]) && J(p.result.placement) === J({ 1: 2, 2: 1 }), '格1 手動放 id 1：按下去會多填 1 格（格2），並調整手動的格1（id 1 移到格2、格1 改放 id 2）');
    p = refillPlan(job, mems, { qtyById: Q(1, 2), placement: { 1: 1 }, locked: [] });
    ok(p.gain === 1 && J(p.newNos) === J([2]) && p.adjusted.length === 0, '同樣的配置但格1 是自動：直接重排、多填 1 格，不算調整手動');
    p = refillPlan(job, mems, { qtyById: Q(1, 2), placement: {}, locked: [] });
    ok(p.gain === 2 && J(p.newNos) === J([1, 2]), '什麼都沒放：多填 2 格');
    p = refillPlan(job, mems, { qtyById: Q(1, 2), placement: { 1: 2, 2: 1 }, locked: new Set([2]) });
    ok(p.gain === 0 && p.newNos.length === 0 && p.adjusted.length === 0, '已是最大填滿：gain 0（locked 給 Set 也行）');
    p = refillPlan(job, mems, { qtyById: Q(2), placement: { 1: 1 }, locked: [1, 7] });
    ok(p.gain === 1 && J(p.newNos) === J([1]) && p.adjusted.length === 0 && J(p.result.placement) === J({ 1: 2 }), '現況裡的 id 1 已不持有：不算「已填」，也不當手動；locked 裡不在配置的格號（7）忽略');
    let threw = 0;
    for (const a of [undefined, null, {}, { placement: 'x', locked: 'x' }, { placement: null, locked: 5 }, { qtyById: Q(1), placement: { 1: 1 }, locked: { a: 1 } }]) for (const j of [undefined, null, job, {}]) { try { const x = refillPlan(j, mems, a); if (typeof x.gain !== 'number' || !Array.isArray(x.newNos)) threw++; } catch { threw++; } }
    try { refillPlan(); } catch { threw++; }
    ok(threw === 0, '壞輸入不丟例外');

    // 隨機：現況＝某次自動填滿拿掉幾格、隨機指定手動。試算＝實際、不為負、newNos 正確、把結果當現況再試算＝0
    const r = rng(404);
    let badCons = 0, badGain = 0, badNew = 0, badFix = 0, gainSeen = 0, adjSeen = 0;
    for (let it = 0; it < 800; it++) {
        const nP = 2 + Math.floor(r() * 4), nM = 2 + Math.floor(r() * 7);
        const ms = Array.from({ length: nM }, (_, i) => M(i + 1, 1 + Math.floor(r() * 6), r() < 0.5 ? '黃色' : '綠色', r() < 0.4 ? '甲系' : '乙系'));
        const pn = Array.from({ length: nP }, (_, i) => {
            const conds = [];
            if (r() < 0.6) conds.push(['cost', r() < 0.5 ? '>=' : '<=', 2 + Math.floor(r() * 4)]);
            if (r() < 0.25) conds.push(['system', '=', r() < 0.5 ? '甲系' : '乙系']);
            return P(i + 1, conds, r() < 0.7 ? '黃色' : '綠色');
        });
        const jb = { id: 't', name: '測試', tree: 'base', panels: pn };
        const qty = new Map(ms.map(m => [m.id, r() < 0.85 ? 1 : 0]));
        // 現況：持有增加之前（較少的持有）使用者放的配置——隨機挑符合又持有的記憶體放進一部分格子；再隨機指定哪些是手動
        const fewer = new Map([...qty].map(([id, q]) => [id, q && r() < 0.7 ? 1 : 0]));
        const cur = {}, taken = new Set();
        shuffle(pn, r).forEach(p => {
            const c = ms.filter(m => (fewer.get(m.id) || 0) > 0 && !taken.has(m.id) && matchPanel(m, p));
            if (c.length && r() < 0.7) { const m = c[Math.floor(r() * c.length)]; cur[p.no] = m.id; taken.add(m.id); }
        });
        const lockedNos = Object.keys(cur).map(Number).filter(() => r() < 0.6);
        const plan = refillPlan(jb, ms, { qtyById: qty, placement: cur, locked: lockedNos });
        const real = autoFill(jb, ms, { qtyById: qty, locks: Object.fromEntries(lockedNos.map(no => [no, cur[no]])) });
        const had = new Set(Object.keys(cur).map(Number));
        if (J(plan.result) !== J(real) || J(plan.adjusted) !== J(real.adjusted)) badCons++;
        if (plan.gain < 0 || plan.gain !== real.filled - Object.keys(cur).length) badGain++;
        if (J(plan.newNos) !== J(Object.keys(real.placement).map(Number).filter(no => !had.has(no)).sort((a, b) => a - b)) || plan.newNos.length > plan.gain + real.adjusted.length * 0 + Object.keys(cur).length) badNew++;
        const again = refillPlan(jb, ms, { qtyById: qty, placement: real.placement, locked: real.locked });
        if (again.gain !== 0 || again.newNos.length || again.adjusted.length || J(again.result.placement) !== J(real.placement)) badFix++;
        if (plan.gain > 0) gainSeen++;
        if (plan.adjusted.length) adjSeen++;
    }
    ok(badCons === 0, `隨機 800 組：試算的結果＝按鈕實際的 autoFill 結果、調整的格相同（不同 ${badCons} 組）`);
    ok(badGain === 0 && badNew === 0, `隨機 800 組：gain 不為負且等於「實際填滿數 − 現況已填數」，newNos 正確（gain 錯 ${badGain} 組、newNos 錯 ${badNew} 組）`);
    ok(badFix === 0, `隨機 800 組：把結果當現況再試算＝0 格、不調整、配置不變（不同 ${badFix} 組）`);
    ok(gainSeen >= 100 && adjSeen >= 10, `隨機資料確實練到：可再填 ${gainSeen} 組、其中會調整手動格 ${adjSeen} 組`);
}

// ---- 2d. 缺口列 gapRows（配置視窗用）：沒放的格為什麼沒放；整份資料只有 1 隻符合時才點名
{
    const gj = JOB(P(1), P(2, [['cost', '>=', 50]]), P(3, [['cost', '>=', 99]]), P(4, [['cost', '>=', 40]]));
    const gm = [M(1, 5), M(2, 60), M(3, 45)];   // 格1：全部；格2：只有 id 2；格3：沒有；格4：id 2、id 3
    const rows = (o) => gapRows(gj, gm, o);
    const byNo = (rs, no) => rs.find(g => g.no === no);
    let g = rows({ qtyById: Q(1, 2), placement: {}, locked: [] });
    ok(g.length === 4 && byNo(g, 1).kind === 'unplaced' && byNo(g, 1).onlyId === null && byNo(g, 2).kind === 'unplaced' && byNo(g, 2).onlyId === 2 && byNo(g, 3).kind === 'noMatch' && byNo(g, 3).matchCount === 0 && byNo(g, 4).kind === 'unplaced' && byNo(g, 4).onlyId === null && byNo(g, 4).matchCount === 2 && byNo(g, 4).ownedCount === 1, 'gapRows：持有的符合者還沒放 → unplaced；資料裡沒有 → noMatch；只有符合者剛好 1 隻才有 onlyId（符合 2 隻的格4 沒有）');
    g = rows({ qtyById: Q(), placement: {}, locked: [] });
    ok(byNo(g, 2).kind === 'notOwned' && byNo(g, 2).onlyId === 2 && byNo(g, 4).kind === 'notOwned' && byNo(g, 4).onlyId === null && byNo(g, 1).kind === 'notOwned', 'gapRows：符合的都沒持有 → notOwned（只有 1 隻符合的格2 才點名）');
    g = rows({ qtyById: Q(1, 2), placement: { 1: 2 }, locked: [1] });
    ok(g.map(x => x.no).join() === '2,3,4' && byNo(g, 2).kind === 'taken' && byNo(g, 2).onlyId === 2 && byNo(g, 2).heldAt === 1 && byNo(g, 2).heldManual === true && byNo(g, 2).willMove === true && byNo(g, 4).kind === 'taken' && byNo(g, 4).willMove === false && byNo(g, 4).heldAt === null, 'gapRows：唯一能放的 id 2 被手動放在格1、而格1 還有別的選擇 → taken，點名、heldManual、willMove（按自動填滿會移過來）；符合 2 隻的格4 不點名');
    g = rows({ qtyById: Q(1, 2), placement: { 1: 2 }, locked: [] });
    ok(byNo(g, 2).heldManual === false && byNo(g, 2).willMove === true, 'gapRows：同樣的放法但格1 是自動 → heldManual false');
    g = gapRows(gj, gm, { qtyById: Q(1, 2), placement: { 2: 2 }, locked: [2] });
    ok(byNo(g, 1).kind === 'unplaced' && !byNo(g, 2) && byNo(g, 4).kind === 'taken', 'gapRows：已放的格不在缺口列');
    const pl = refillPlan(gj, gm, { qtyById: Q(1, 2), placement: { 1: 2 }, locked: [1] });
    ok(J(gapRows(gj, gm, { qtyById: Q(1, 2), placement: { 1: 2 }, locked: [1], plan: pl })) === J(rows({ qtyById: Q(1, 2), placement: { 1: 2 }, locked: [1] })), 'gapRows：傳入 refillPlan 的結果與自己算相同');
    let threw = 0;
    for (const o of [undefined, null, {}, { placement: 'x', locked: 5 }, { qtyById: Q(1), placement: { 9: 1, x: 2 }, locked: [9] }]) for (const j of [undefined, null, {}, gj]) { try { if (!Array.isArray(gapRows(j, gm, o))) threw++; } catch { threw++; } }
    try { gapRows(); } catch { threw++; }
    ok(threw === 0, 'gapRows：壞輸入不丟例外');
}

// ---- 3. 真實形狀的資料：fixture.csv × 9 個職業 × 隨機持有（含隨機手動）
{
    const { memories: db } = realMemories();
    const r = rng(1215);
    let bad = 0, badInv = 0, badDet = 0, badSize = 0, badMax = 0, badPlan = 0, adjSeen = 0, runs = 0, lockRuns = 0;
    for (let round = 0; round < 12; round++) {
        const density = [0.15, 0.3, 0.5, 0.8, 1][round % 5];
        const qty = new Map(db.filter(() => r() < density).map(m => [m.id, 1 + Math.floor(r() * 3)]));
        const owned = db.filter(m => qty.has(m.id));
        for (const job of JOB_PANEL_JOBS) {
            const locks = {};
            if (round % 2) job.panels.forEach(p => { const taken = new Set(Object.values(locks)); const c = owned.filter(m => matchPanel(m, p) && !taken.has(m.id)); if (c.length && r() < 0.3) locks[p.no] = c[Math.floor(r() * c.length)].id; });
            lockRuns += Object.keys(locks).length;
            const res = autoFill(job, db, { qtyById: qty, locks });
            runs++;
            if (!invariants(job, db, qty, locks, res)) badInv++;
            const res2 = autoFill({ ...job, panels: shuffle(job.panels, r) }, shuffle(db, r), { qtyById: new Map(shuffle([...qty], r)), locks: Object.fromEntries(shuffle(Object.entries(locks), r)) });
            if (J(res) !== J(res2)) badDet++;
            // 填滿數 ＝ 鎖定數 ＋ 其餘格與其餘持有的最大配對（獨立寫的）
            const lockedIds = new Set(Object.values(res.locked.map(no => res.placement[no])));
            const rest = maxMatching(job.panels.filter(p => !res.locked.includes(p.no)), owned.filter(m => !lockedIds.has(m.id)));
            if (res.filled !== res.locked.length + rest) badSize++;
            if (res.dropped.length) bad++;
            // 填滿數一定是「手動全不算數時」的最大配對（手動只影響放哪一隻，不影響填幾格）
            if (res.filled !== maxMatching(job.panels, owned)) badMax++;
            adjSeen += res.adjusted.length;
            // 可再填試算：現況＝這次結果拿掉幾格、隨機指定手動；試算與實際同一個結果
            const cur = {};
            Object.entries(res.placement).forEach(([no, id]) => { if (r() < 0.6) cur[no] = id; });
            const lockedNos = Object.keys(cur).map(Number).filter(() => r() < 0.5);
            const plan = refillPlan(job, db, { qtyById: qty, placement: cur, locked: lockedNos });
            const real = autoFill(job, db, { qtyById: qty, locks: Object.fromEntries(lockedNos.map(no => [no, cur[no]])) });
            if (J(plan.result) !== J(real) || plan.gain < 0 || plan.gain !== real.filled - Object.keys(cur).length) badPlan++;
        }
    }
    ok(runs === 108 && bad === 0, `fixture：108 次（12 種持有 × 9 職業），挑出來的鎖定都有效（失效 ${bad} 次）`);
    ok(badInv === 0, `fixture：不變式全部成立（違反 ${badInv} 次）`);
    ok(badDet === 0, `fixture：打亂輸入順序結果相同（不同 ${badDet} 次）`);
    ok(badSize === 0, `fixture：填滿數等於獨立算出的最大配對（不同 ${badSize} 次）`);
    ok(lockRuns > 30, `fixture：有練到手動格（${lockRuns} 個，其中 ${adjSeen} 格被調整）`);
    ok(badMax === 0, `fixture：填滿數等於「手動全不算數」時的最大配對（不同 ${badMax} 次）`);
    ok(badPlan === 0, `fixture：可再填試算與實際結果相同、gain 不為負（不同 ${badPlan} 次）`);

    // 全部持有的速度（9 個職業，每格最多約 30 隻候選）
    const all = new Map(db.map(m => [m.id, 1]));
    const t0 = performance.now();
    for (const job of JOB_PANEL_JOBS) autoFill(job, db, { qtyById: all });
    const ms = performance.now() - t0;
    ok(ms < 3000, `全部持有時 9 個職業一起算 ${ms.toFixed(0)} ms（上限 3000 ms）`);
}

// ---- 4. 存檔格式的清洗（src/data/job-panel-fill-state.js）：壞資料丟掉、版本不符整份丟掉、壞一格只丟那一格
const WARRIOR = JOB_PANEL_JOBS[0];
const e0 = J(emptyFillState());
{
    const jid = WARRIOR.id;
    const good = { v: 1, jobs: { [jid]: { 1: { no: '001', name: 'はじまり', locked: true }, 3: { no: 'E-002', name: 'x', locked: false } } } };
    ok(FILL_VERSION === 1 && FILL_STATE_KEY === 'dqsg-memory-simulator:jobpanel-fill-v1' && e0 === J({ v: 1, jobs: {} }), '版本 1、儲存鍵、空狀態');
    ok(J(sanitizeFillState(good)) === J(good), '正常的紀錄原樣保留');
    ok(J(sanitizeFillState(sanitizeFillState(good))) === J(sanitizeFillState(good)), '清洗是冪等的');
    const junk = [null, undefined, 0, 1, 'x', [], [good], true, {}, { v: 2, jobs: good.jobs }, { jobs: good.jobs }, { v: '1', jobs: good.jobs }, { v: 1 }, { v: 1, jobs: null }, { v: 1, jobs: [] }, { v: 1, jobs: 'x' }, { v: 1, jobs: { [jid]: [] } }, { v: 1, jobs: { [jid]: 'x' } }];
    ok(junk.every(x => J(sanitizeFillState(x)) === e0), '壞資料（不是物件、版本不是 1、沒有 jobs、職業那一份不是物件）→ 空狀態，不丟例外');
    ok(J(sanitizeFillState({ v: 1, jobs: { 勇者: good.jobs[jid], [jid]: good.jobs[jid] } })) === J(good), '不認得的職業 id 丟掉，認得的留著');
    const odd = { v: 1, jobs: { [jid]: { 1: good.jobs[jid][1], 99: good.jobs[jid][1], 0: good.jobs[jid][1], '-1': good.jobs[jid][1], '1.5': good.jobs[jid][1], abc: good.jobs[jid][1], 8: good.jobs[jid][3] } } };
    ok(J(Object.keys(sanitizeFillState(odd).jobs[jid])) === J(['1', '8']), '這個職業沒有的格子編號（99、0、-1、1.5、abc）丟掉，8 號格（基本職有 8 格）留著');
    const mixed = { v: 1, jobs: { [jid]: { 1: { no: '001', name: 'a' }, 2: null, 3: { no: '003' }, 4: { no: '004', name: '' }, 5: { no: '005', name: 'x'.repeat(101) }, 6: [1], 7: 'x', 8: { no: '008', name: 'b', locked: true } } } };
    ok(J(Object.keys(sanitizeFillState(mixed).jobs[jid])) === J(['1', '8']), '壞掉的單格（null、缺名稱、空名稱、名稱超過 100 字、陣列、字串）只丟那一格，其餘照留');
    const lk = sanitizeFillState({ v: 1, jobs: { [jid]: { 1: { no: '1', name: 'a', locked: 'true' }, 2: { no: 5, name: 'b', locked: 1 }, 3: { no: '3', name: 'c', locked: true } } } }).jobs[jid];
    ok(lk[1].locked === false && lk[2].locked === false && lk[2].no === '' && lk[3].locked === true, 'locked 只有 true 才算鎖定（字串 "true"、數字 1 不算）；編號不是字串 → 空字串');
    ok(cleanFillEntry({ no: ' E-001 ', name: 'x' }).no === L.sanitizeNo(' E-001 '), '編號用 csv.js 的 sanitizeNo 清洗（與持有紀錄同一套）');
    const evil = JSON.parse('{"v":1,"jobs":{"__proto__":{"warrior":{"1":{"no":"1","name":"a"}}},"constructor":{"warrior":{"1":{"no":"1","name":"a"}}}}}');
    ok(J(sanitizeFillState(evil)) === e0 && !({}).warrior, '__proto__／constructor 之類的鍵不會被當成職業');

    // ack（上次看過的持有簽章）——選填欄位；舊資料沒有它，照常載入、版本仍是 1
    const withAckGood = { ...good, ack: { [jid]: '3-abc123' } };
    ok(J(sanitizeFillState(withAckGood)) === J(withAckGood) && J(sanitizeFillState(sanitizeFillState(withAckGood))) === J(withAckGood), 'ack 原樣保留、清洗冪等');
    ok(!('ack' in sanitizeFillState(good)) && !('ack' in emptyFillState()), '沒有 ack 就不產生這個欄位（舊資料與空狀態的內容與 J19a 之前完全相同）');
    ok(J(sanitizeFillState({ v: 1, jobs: {}, ack: { [jid]: 's1' } })) === J({ v: 1, jobs: {}, ack: { [jid]: 's1' } }), '只有 ack、沒有任何配置也保留（清除配置後仍記得使用者看過的持有）');
    ok(J(sanitizeFillState({ v: 1, ack: { [jid]: 's1' } })) === e0 && J(sanitizeFillState({ v: 2, jobs: {}, ack: { [jid]: 's1' } })) === e0, '沒有 jobs 或版本不是 1 → 整份丟掉，ack 也一樣');
    const badAck = [undefined, null, 5, 'x', [], [jid], true, {}, { [jid]: '' }, { [jid]: 5 }, { [jid]: null }, { [jid]: ['s'] }, { [jid]: { a: 1 } }, { [jid]: 'x'.repeat(65) }, { 勇者: 's1' }];
    ok(badAck.every(a => J(sanitizeFillState({ v: 1, jobs: good.jobs, ack: a })) === J(good)), '壞的 ack（不是物件、空字串、不是字串、超過 64 字、不認得的職業）只丟 ack，配置照留');
    ok(J(sanitizeFillState({ v: 1, jobs: good.jobs, ack: { [jid]: 'x'.repeat(64), 勇者: 's1' } }).ack) === J({ [jid]: 'x'.repeat(64) }), 'ack 剛好 64 字可以；不認得的職業 id 丟掉');
    ok(J(sanitizeFillState(JSON.parse('{"v":1,"jobs":{},"ack":{"__proto__":"x","constructor":"y"}}'))) === e0, 'ack 的 __proto__／constructor 鍵不會被當成職業');

    // withAck／ackOf／shouldNotify
    const base0 = withJobEntries(emptyFillState(), jid, good.jobs[jid]);
    const a1 = withAck(base0, jid, 'S1');
    ok(ackOf(a1, jid) === 'S1' && J(a1.jobs) === J(base0.jobs) && ackOf(base0, jid) === null && !('ack' in base0), 'withAck 記下簽章、不動配置、不改原物件');
    ok(ackOf(withAck(a1, jid, 'S2'), jid) === 'S2' && ackOf(withAck(a1, jid, ''), jid) === null && !('ack' in withAck(a1, jid, null)) && !('ack' in withAck(a1, jid, 5)), 'withAck 可以覆蓋；簽章是空字串／null／不是字串 ＝ 清掉這個職業的 ack（沒有 ack 就不留欄位）');
    const other = JOB_PANEL_JOBS[5].id;
    ok(ackOf(withAck(a1, other, 'T1'), jid) === 'S1' && ackOf(withAck(a1, other, 'T1'), other) === 'T1' && ackOf(withAck(a1, '勇者', 'T1'), '勇者') === null && J(withAck(a1, '勇者', 'T1')) === J(a1), '兩個職業的 ack 分開記；不認得的職業 id 記不進去');
    ok(J(withJobEntries(a1, jid, {}).ack) === J({ [jid]: 'S1' }) && J(withJobEntries(a1, other, good.jobs[jid]).ack) === J({ [jid]: 'S1' }) && ackOf(withJobEntries(a1, jid, null), jid) === 'S1', '改配置、清掉配置都不會洗掉 ack');
    const fz = Object.freeze({ v: 1, jobs: Object.freeze({}), ack: Object.freeze({ [jid]: 'S1' }) });
    ok(J(withAck(fz, jid, 'S2').ack) === J({ [jid]: 'S2' }) && J(fz.ack) === J({ [jid]: 'S1' }) && J(withJobEntries(fz, jid, good.jobs[jid]).ack) === J({ [jid]: 'S1' }), 'withAck／withJobEntries 不改凍結的原物件');
    ok(ackOf(null, jid) === null && ackOf('x', jid) === null && ackOf(a1, undefined) === null && ackOf(a1, '__proto__') === null && ackOf(a1, 'toString') === null, 'ackOf 遇到壞輸入、原型上的名字 → null');
    ok(shouldNotify(a1, jid, 'S1') === false && shouldNotify(a1, jid, 'S2') === true && shouldNotify(base0, jid, 'S1') === true && shouldNotify(emptyFillState(), jid, 'S1') === true && shouldNotify(withAck(a1, other, 'T1'), jid, 'S1') === false, 'shouldNotify：簽章相同＝不提醒；不同、或從沒記過＝要重新評估；別的職業的 ack 不影響');
    ok([undefined, null, '', 5, {}, []].every(x => shouldNotify(a1, jid, x) === false) && shouldNotify(null, jid, 'S1') === true, 'shouldNotify：現在的簽章算不出來（空、不是字串）＝不提醒；狀態壞掉視同沒記過');
}

// ---- 4b. 持有簽章 ownedSignature：只算「符合這個職業至少一格、而且持有」的記憶體；與順序、張數、試算表列號無關
{
    const { memories: db } = realMemories();
    const job = JOB_PANEL_JOBS.find(j => j.id === 'paladin');
    const r = rng(33);
    const fits = (m) => job.panels.some(p => matchPanel(m, p));
    const qty = new Map(db.filter(() => r() < 0.5).map(m => [m.id, 1 + Math.floor(r() * 3)]));
    const sig = ownedSignature(job, db, qty);
    ok(/^\d+-[0-9a-z]+$/.test(sig) && sig.length <= 64 && sig.startsWith(`${db.filter(m => qty.has(m.id) && fits(m)).length}-`), `簽章格式「隻數-雜湊」、不超過 64 字（${sig}）`);
    ok(sig === ownedSignature({ ...job, panels: shuffle(job.panels, r) }, shuffle(db, r), new Map(shuffle([...qty], r))) && sig === ownedSignature(job, db, qty), '與記憶體、格子、持有表的順序無關；重算相同');
    ok(sig === ownedSignature(job, db, new Map([...qty].map(([id, q]) => [id, q + 2]))) && sig === ownedSignature(job, db, new Map([...qty, ...db.filter(m => !qty.has(m.id)).map(m => [m.id, 0])])), '張數增減、「持有 0 張」與「沒登記」一樣：簽章不變（自動填滿只看有沒有持有）');
    const idMap = new Map();
    const db2 = shuffle(db, rng(9)).map((m, i) => { idMap.set(m.id, 9000 + i); return { ...m, id: 9000 + i }; });
    ok(sig === ownedSignature(job, db2, new Map([...qty].map(([id, q]) => [idMap.get(id), q]))), '試算表重排、id 全變：簽章不變（用編號＋名稱，不用 id）');
    const ownedFit = db.find(m => qty.has(m.id) && fits(m));
    const freeFit = db.find(m => !qty.has(m.id) && fits(m));
    const freeNoFit = db.find(m => !qty.has(m.id) && !fits(m));
    ok(!!ownedFit && !!freeFit && !!freeNoFit, '前提（fixture）：有持有且符合的、沒持有但符合的、沒持有且不符合這個職業的記憶體都找得到');
    ok(sig !== ownedSignature(job, db, new Map([...qty, [freeFit.id, 1]])), '多持有一隻符合此職業的：簽章變');
    ok(sig === ownedSignature(job, db, new Map([...qty, [freeNoFit.id, 1]])), '多持有一隻完全不符合此職業的：簽章不變（別職業用的記憶體增減不吵這個職業）');
    const less = new Map(qty); less.delete(ownedFit.id);
    ok(sig !== ownedSignature(job, db, less), '少持有一隻符合此職業的：簽章變');
    // Lv58 新增的面板11：持有名單一樣，多了這一格簽章也要變（舊的 10 格配置才會提示）
    const all = new Map(db.map(m => [m.id, 1]));
    const before = { ...job, panels: job.panels.filter(p => p.no !== 11) };
    ok(ownedSignature(before, db, all) !== ownedSignature(job, db, all) && ownedSignature(before, db, all).split('-')[0] === ownedSignature(job, db, all).split('-')[0], '上級職多了面板11：持有名單相同，簽章仍改變');
    const warrior = JOB_PANEL_JOBS.find(j => j.id === 'warrior');
    ok(ownedSignature(warrior, db, all) === '31-m18241wwdx', `基本職簽章和加面板11 之前相同（使用者已存的紀錄照舊有效）（${ownedSignature(warrior, db, all)}）`);
    const swapped = new Map(qty); swapped.delete(ownedFit.id); swapped.set(freeFit.id, 1);
    ok(sig !== ownedSignature(job, db, swapped) && ownedSignature(job, db, swapped).split('-')[0] === sig.split('-')[0], '一出一進（隻數相同）：簽章仍然不同（不只是比隻數）');
    ok(sig !== ownedSignature(job, db.map(m => (m.id === ownedFit.id ? { ...m, jpName: m.jpName + '改' } : m)), qty), '持有的那隻改名：簽章變（會重新評估一次，無害）');
    const jobs9 = JOB_PANEL_JOBS.map(j => ownedSignature(j, db, new Map(db.map(m => [m.id, 1]))));
    ok(new Set(jobs9).size === jobs9.length, '全部持有時 9 個職業的簽章彼此不同');
    ok(ownedSignature(job, db, new Map()).startsWith('0-') && ownedSignature(job, [], qty).startsWith('0-'), '沒有持有／沒有資料：隻數 0');
    let threw = 0;
    for (const j of [undefined, null, 0, 'x', {}, { panels: 'x' }, job]) for (const d of [undefined, null, 'x', [], [null, 5, undefined], db]) for (const q of [undefined, null, {}, [], new Map(), qty]) { try { if (typeof ownedSignature(j, d, q) !== 'string') threw++; } catch { threw++; } }
    ok(threw === 0, '壞輸入（沒有職業／資料／持有表）不丟例外、回傳字串');
    const tiny = (id, no, name) => ({ id, no, jpName: name, color: '黃色', cost: 5, extra: {}, effects: [] });
    const tj = { id: 'x', panels: [P(1)] };
    const tm = [tiny(1, '001', 'スライム'), tiny(2, 'E-002', 'ドラキー'), tiny(3, '003', 'おばけ')];
    ok(ownedSignature(tj, tm, new Map([[1, 1], [2, 2]])) === '2-21wvhuk8lzf' && ownedSignature(tj, tm, new Map()) === '0-wvjl67o803' && ownedSignature(tj, tm, new Map(tm.map(m => [m.id, 1]))) === '3-pejxls9r89', '固定輸入的簽章值不變（存在使用者裝置上的 ack 不會因為改雜湊而全部失效）');
}

// ---- 5. 讀寫 localStorage：讀不到、寫不進、壞掉的內容都不會讓頁面出錯
{
    const fake = (initial = {}) => {
        const data = { ...initial };
        const ls = { data, failGet: false, failSet: false,
            getItem: (k) => { if (ls.failGet) throw new Error('blocked'); return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
            setItem: (k, v) => { if (ls.failSet) throw new Error('quota'); data[k] = String(v); },
            removeItem: (k) => { delete data[k]; } };
        Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true, writable: true });
        return ls;
    };
    const A = WARRIOR.id, B = JOB_PANEL_JOBS[5].id;
    const ea = { 1: { no: '001', name: 'a', locked: true }, 2: { no: '002', name: 'b', locked: false } };
    const eb = { 3: { no: '003', name: 'c', locked: false } };
    let ls = fake();
    ok(J(loadFillState()) === e0, '什麼都沒存過 → 空狀態');
    saveFillState(withJobEntries(withJobEntries(emptyFillState(), A, ea), B, eb));
    ok(J(JSON.parse(ls.data[FILL_STATE_KEY])) === J({ v: 1, jobs: { [A]: ea, [B]: eb } }), '存進去的內容有版本號 v:1，兩個職業各一份');
    ok(J(jobEntries(loadFillState(), A)) === J(ea) && J(jobEntries(loadFillState(), B)) === J(eb), '讀回來與存的相同');
    saveFillState(withJobEntries(loadFillState(), A, { 4: { no: '004', name: 'd', locked: false } }));
    ok(J(jobEntries(loadFillState(), A)) === J({ 4: { no: '004', name: 'd', locked: false } }) && J(jobEntries(loadFillState(), B)) === J(eb), '改一個職業的配置不影響另一個職業');
    ok(J(jobEntries(loadFillState(), JOB_PANEL_JOBS[1].id)) === '{}' && J(jobEntries(null, 'x')) === '{}', '沒存過的職業 → 空物件；壞狀態不丟例外');
    saveFillState(withJobEntries(loadFillState(), A, {}));
    ok(!(A in loadFillState().jobs) && (B in loadFillState().jobs), '把一個職業設成空 ＝ 清掉這個職業，另一個還在');
    saveFillState(withJobEntries(loadFillState(), B, null));
    ok(!(FILL_STATE_KEY in ls.data), '全部清空時移除紀錄，不留空殼');
    saveFillState(withJobEntries(emptyFillState(), A, ea)); clearFillState();
    ok(!(FILL_STATE_KEY in ls.data) && J(loadFillState()) === e0, 'clearFillState 清掉');
    const frozen = Object.freeze({ v: 1, jobs: Object.freeze({}) });
    ok(J(withJobEntries(frozen, A, ea).jobs[A]) === J(ea) && J(frozen) === J({ v: 1, jobs: {} }), 'withJobEntries 不改原物件，也會清洗掉不認得的職業');
    ok(J(withJobEntries(emptyFillState(), '勇者', ea)) === e0, '不認得的職業 id 存不進去');
    // ack 的存取
    saveFillState(withAck(emptyFillState(), A, 'sig-1'));
    ok(J(JSON.parse(ls.data[FILL_STATE_KEY])) === J({ v: 1, jobs: {}, ack: { [A]: 'sig-1' } }) && ackOf(loadFillState(), A) === 'sig-1', '只有 ack、沒有配置也會存（清除配置後仍記得使用者看過的持有）');
    saveFillState(withJobEntries(loadFillState(), A, ea));
    ok(ackOf(loadFillState(), A) === 'sig-1' && J(jobEntries(loadFillState(), A)) === J(ea) && J(Object.keys(JSON.parse(ls.data[FILL_STATE_KEY]))) === J(['v', 'jobs', 'ack']), '存配置不會洗掉 ack；存檔內容 v、jobs、ack 三個欄位');
    saveFillState(withAck(withJobEntries(loadFillState(), A, {}), A, null));
    ok(!(FILL_STATE_KEY in ls.data), '配置與 ack 都清掉 → 移除紀錄，不留空殼');
    saveFillState(withAck(withJobEntries(emptyFillState(), A, ea), A, 'sig-2')); clearFillState();
    ok(!(FILL_STATE_KEY in ls.data) && ackOf(loadFillState(), A) === null, 'clearFillState 連 ack 一起清掉（「重置所有本機紀錄」用）');
    ls.data[FILL_STATE_KEY] = J({ v: 1, jobs: { [A]: ea } });
    ok(J(loadFillState()) === J({ v: 1, jobs: { [A]: ea } }) && ackOf(loadFillState(), A) === null && shouldNotify(loadFillState(), A, 'sig-1') === true, 'J19a 之前存的舊資料（沒有 ack）照常載入');
    clearFillState();
    ls = fake();
    saveFillState({ v: 1, jobs: { [A]: { 1: { no: '001', name: 'a', locked: 'yes', junk: 1 }, 99: { no: '001', name: 'b' } }, ghost: { 1: { no: '001', name: 'a' } } } });
    ok(J(JSON.parse(ls.data[FILL_STATE_KEY])) === J({ v: 1, jobs: { [A]: { 1: { no: '001', name: 'a', locked: false } } } }), '存檔前先清洗：多餘欄位、不存在的格、不認得的職業都不會寫進本機');
    Object.prototype[1] = { no: '009', name: 'proto' };
    try { ok(J(sanitizeFillState({ v: 1, jobs: { [A]: { 2: { no: '002', name: 'b' } } } })) === J({ v: 1, jobs: { [A]: { 2: { no: '002', name: 'b', locked: false } } } }), '只認存檔自己的格，不會撿到原型鏈上的 1 號格'); } finally { delete Object.prototype[1]; }
    ls = fake({ [FILL_STATE_KEY]: 'not json{' });
    ok(J(loadFillState()) === e0, '內容不是 JSON → 空狀態');
    for (const bad of ['{"v":2,"jobs":{}}', '[]', '"x"', 'null', '{"v":1,"jobs":{"warrior":{"1":{"name":""}}}}']) { ls.data[FILL_STATE_KEY] = bad; if (J(loadFillState()) !== e0) ok(false, '壞內容應得空狀態：' + bad); }
    ok(true, '各種壞內容（版本不符、陣列、字串、null、壞掉的格）都讀成空狀態');
    ls.failGet = true;
    let threw = 0;
    try { if (J(loadFillState()) !== e0) threw++; } catch { threw++; }
    ls.failGet = false; ls.failSet = true;
    try { saveFillState(withJobEntries(emptyFillState(), A, ea)); clearFillState(); } catch { threw++; }
    ls.failSet = false;
    ok(threw === 0, '讀取被封鎖、空間不足寫不進去：不丟例外');
    delete globalThis.localStorage;
    try { if (J(loadFillState()) !== e0) threw++; saveFillState(withJobEntries(emptyFillState(), A, ea)); clearFillState(); } catch { threw++; }
    ok(threw === 0, '連 localStorage 都不存在（例如某些無痕環境）也不丟例外');
}

// ---- 6. 載入與持有變動時重新驗證（reconcileFill）：失效的格退回、已填數跟著減少
{
    const { memories: db } = realMemories();
    const job = WARRIOR;
    const all = new Map(db.map(m => [m.id, 1]));
    const lockPanel = job.panels[3];
    const lockCand = db.filter(m => matchPanel(m, lockPanel))[1];
    const r0 = autoFill(job, db, { qtyById: all, locks: { [lockPanel.no]: lockCand.id } });
    const entries = entriesFromResult(r0, db);
    ok(r0.filled === 8 && r0.locked.length === 1 && Object.keys(entries).length === 8 && entries[lockPanel.no].locked === true && Object.values(entries).filter(e => e.locked).length === 1, '準備：自動填滿 8／8，其中 1 格鎖定，存檔格式有 8 格');
    const sameAs = (rec, base) => J(rec.placement) === J(base.placement) && J(rec.locked) === J(base.locked) && J(rec.auto) === J(base.auto);

    // 存檔再讀回再驗證 ＝ 原本的配置
    const ls = { data: {}, getItem: (k) => (k in ls.data ? ls.data[k] : null), setItem: (k, v) => { ls.data[k] = String(v); }, removeItem: (k) => { delete ls.data[k]; } };
    Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true, writable: true });
    saveFillState(withJobEntries(emptyFillState(), job.id, entries));
    const back = jobEntries(loadFillState(), job.id);
    const rec = reconcileFill(job, db, { qtyById: all, entries: back });
    delete globalThis.localStorage;
    ok(J(back) === J(entries) && sameAs(rec, r0) && rec.filled === 8 && rec.total === 8 && rec.dropped.length === 0 && J(rec.entries) === J(entries), '存檔 → 讀回 → 重新驗證：配置、鎖定、已填數與原本完全相同，沒有失效的格');

    // 持有變動：放著的那隻被拿掉 → 只有那一格退回
    const victim = Number(Object.keys(r0.placement)[2]);
    const lost = new Map(all); lost.delete(r0.placement[victim]);
    const rec2 = reconcileFill(job, db, { qtyById: lost, entries });
    ok(J(rec2.dropped) === J([{ no: victim, id: r0.placement[victim], reason: 'notOwned' }]) && rec2.filled === 7 && !(victim in rec2.placement) && J(rec2.locked.concat(rec2.auto).sort((a, b) => a - b)) === J(Object.keys(rec2.placement).map(Number)), '持有變動：只有那一格失效（notOwned），已填 8→7，其他格與鎖定不動');
    const relock = autoFill(job, db, { qtyById: lost, locks: Object.fromEntries(rec2.locked.map(no => [no, rec2.placement[no]])) });
    ok(rec2.locked.every(no => relock.placement[no] === rec2.placement[no]) && relock.filled >= rec2.locked.length, '失效後再按自動填滿：有效的鎖定仍然不動');

    // 記憶體從資料裡被移除
    const gone = r0.placement[victim];
    const rec3 = reconcileFill(job, db.filter(m => m.id !== gone), { qtyById: all, entries });
    ok(J(rec3.dropped) === J([{ no: victim, id: null, reason: 'unknownMemory' }]) && rec3.filled === 7, '資料裡找不到這隻（被移除）：失效（unknownMemory），已填 7');

    // 同時多格失效，原因不同：依面板編號排序（不依發現的順序）
    const two = reconcileFill(job, db.filter(m => m.id !== r0.placement[8]), { qtyById: (() => { const q = new Map(all); q.delete(r0.placement[1]); return q; })(), entries });
    ok(J(two.dropped.map(d => [d.no, d.reason])) === J([[1, 'notOwned'], [8, 'unknownMemory']]) && two.filled === 6, '兩格同時失效：1 號 notOwned、8 號 unknownMemory，依編號排列，已填 6');

    // 試算表增刪列、重排 → id 全部改變，但編號與名稱沒變：照樣對得回同一批記憶體
    const db2 = shuffle(db, rng(5)).map((m, i) => ({ ...m, id: 5000 + i }));
    const all2 = new Map(db2.map(m => [m.id, 1]));
    const rec4 = reconcileFill(job, db2, { qtyById: all2, entries });
    const noOf = (d, id) => d.find(m => m.id === id).no;
    const asNos = (p, d) => J(Object.entries(p).map(([k, id]) => [k, noOf(d, id)]));
    ok(rec4.filled === 8 && rec4.dropped.length === 0 && asNos(rec4.placement, db2) === asNos(r0.placement, db) && J(rec4.locked) === J(r0.locked), '試算表重排、id 全變：每一格仍對回同一隻記憶體（用編號對，不是 id），鎖定不變');

    // 改名（編號不變）、重新編號（名稱不變）：對得回，存回去的內容換成目前的寫法
    const one = JOB(P(1));
    const one1 = { 1: { no: '1', name: 'm1', locked: true } };
    const renamed = reconcileFill(one, [{ ...M(1, 3), jpName: '新名字' }], { qtyById: Q(1), entries: one1 });
    ok(renamed.filled === 1 && J(renamed.entries) === J({ 1: { no: '1', name: '新名字', locked: true } }), '改名（編號相同）：照樣對得回，存檔內容更新成新名字');
    const renum = reconcileFill(one, [{ ...M(1, 3), no: '77' }], { qtyById: Q(1), entries: one1 });
    ok(renum.filled === 1 && J(renum.entries) === J({ 1: { no: '77', name: 'm1', locked: true } }), '重新編號（名稱相同）：照樣對得回，存檔內容更新成新編號');

    // 條件改版：這隻不再符合那一格
    const stricter = reconcileFill(JOB(P(1, [['cost', '>=', 99]])), [M(1, 3)], { qtyById: Q(1), entries: one1 });
    ok(stricter.filled === 0 && J(stricter.dropped) === J([{ no: 1, id: 1, reason: 'noMatch' }]), '格子條件改版、這隻不再符合：失效（noMatch）');

    // 同一隻存在兩格（壞資料）：留編號小的
    const dup = reconcileFill(JOB(P(1), P(2)), [M(1, 3)], { qtyById: Q(1), entries: { 1: { no: '1', name: 'm1', locked: false }, 2: { no: '1', name: 'm1', locked: true } } });
    ok(J(dup.placement) === J({ 1: 1 }) && J(dup.dropped) === J([{ no: 2, id: 1, reason: 'duplicate' }]) && J(dup.auto) === J([1]) && dup.locked.length === 0, '同一隻放在兩格：留編號小的，另一格失效（duplicate）');

    // 壞輸入不丟例外
    let threw = 0;
    for (const jobIn of [undefined, null, 0, 'x', {}, { panels: 'x' }, one]) for (const dbIn of [undefined, null, 'x', [], [null, 5, undefined], [M(1, 3)]]) for (const q of [undefined, null, {}, new Map(), Q(1)]) for (const en of [undefined, null, 'x', [], [1], { 1: null }, { 1: 5 }, { x: { no: '1', name: 'm1' } }, { 1: { no: '1', name: 'm1', locked: true } }]) {
        try { const x = reconcileFill(jobIn, dbIn, { qtyById: q, entries: en }); if (typeof x.filled !== 'number' || !Array.isArray(x.dropped)) threw++; entriesFromResult(x, dbIn); entriesFromResult(null, null); } catch { threw++; }
    }
    try { reconcileFill(); entriesFromResult(); } catch { threw++; }
    ok(threw === 0, '壞輸入（沒有職業／資料／持有表、存檔格壞掉）不丟例外');
    const bad = reconcileFill(one, [M(1, 3)], { qtyById: Q(1), entries: { 1: 5, x: { no: '1', name: 'm1' } } });
    ok(J(bad.dropped.map(d => [d.no, d.reason])) === J([[1, 'badEntry'], ['x', 'unknownPanel']]) && bad.filled === 0, '存檔裡壞掉的格 → badEntry；格子編號不是數字（x）→ 這個職業沒有這一格（unknownPanel）');
}

console.log(`pass ${pass}, fail ${fail}`);
process.exit(fail ? 1 : 0);
