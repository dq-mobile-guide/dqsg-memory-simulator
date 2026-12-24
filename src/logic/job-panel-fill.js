// 職業面板：自動填滿（純函式，不碰 React 與 DOM；結果只由輸入決定，同輸入必同輸出，與陣列、物件鍵的順序無關）。
//
// 規則（使用者 12-08 同意；12-16 把「手動鎖定」改成「手動偏好」）：
//   1. 目標是「填最多格」：每格只收符合全部條件、而且已持有的記憶體；同一職業內一隻記憶體只能放一格（不重複）。
//   2. 手動放的格不是鎖：先算「所有格都自由時」的最大填滿數 M*，在填得到 M* 的前提下盡量保留手動放的（保留的格越多越好；
//      一樣多時，讓出的格編號字典序小的優先）。保留的格不動，它放的那隻也不會被別格拿走；
//      讓出的格（例：別格唯一能放的記憶體被手動放在這格、這格還有別的選擇）改成自動，並記在 adjusted。
//   3. 其餘的格依序決定：候選少的格先決定（候選數相同依面板編號），同一格先放 Cost 低的（Cost 相同依 id）。
//      每一步都確認「剩下的格還湊得出最大填滿數」才接受，所以結果一定是最大配對，而且是（保留集合固定時）優先順序最前面的那一個。
//   4. 放不進去的格留空（樹狀圖仍顯示數字幣），缺口原因另外回傳，供「缺口清單」使用。
//   沒有手動放的格時，結果與 12-08 版（規則 2 是「手動鎖定的格不動」）完全相同。
//
// 資料形狀：memories＝記憶體物件陣列（要有 id、cost、color，與 matchPanel 相同）；job＝src/data/job-panels.js 的一個職業；
//   qtyById＝持有張數（id → 張數，沒有或 0 ＝ 未持有），與持有頁、listPanel 同一份；
//   placement／locks＝{ [面板編號]: 記憶體 id }（locks ＝ 目前手動放的格；內部沿用 locked 這個名字，畫面上只說「手動」）。
import { matchPanel } from './job-panel.js';

const ownedQty = (qtyById, id) => ((qtyById instanceof Map ? qtyById.get(id) : 0) || 0);
const idCmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// 候選的優先順序：Cost 低的先，Cost 相同依 id（id 來自試算表列序，所以也就是圖鑑順序）
const rankCmp = (a, b) => (a.cost - b.cost) || idCmp(a.id, b.id);
const byNo = (a, b) => a - b;

const indexMemories = (memories) => {
    const byId = new Map();
    for (const m of Array.isArray(memories) ? memories : []) if (m && typeof m === 'object' && !byId.has(m.id)) byId.set(m.id, m);
    return byId;
};
const panelsOf = (job) => (job && Array.isArray(job.panels) ? job.panels : []);
// locked 可以是陣列或 Set（面板編號）；其他東西一律當成沒有手動格
const toNoSet = (locked) => new Set(locked && typeof locked !== 'string' && typeof locked[Symbol.iterator] === 'function' ? [...locked].map(Number) : []);

// 檢查一份配置（手動放的、或從本機讀回來的舊配置）還站不站得住。
//   valid    ＝ { [面板編號]: id }，通過的
//   dropped  ＝ [{ no, id, reason }]，被丟掉的；reason：
//     unknownPanel 這個職業沒有這一格　unknownMemory 資料裡找不到這隻　notOwned 沒有持有（持有被拿掉）
//     noMatch 不符合這一格的條件（資料改版）　duplicate 同一隻已經放在編號較小的格
// 依面板編號由小到大檢查，所以「重複」時永遠留下編號小的那格，與輸入的鍵順序無關。
export const validatePlacement = (job, memories, opts) => {
    const { qtyById, placement } = opts || {};
    const panels = new Map(panelsOf(job).map(p => [p.no, p]));
    const byId = indexMemories(memories);
    const valid = {};
    const dropped = [];
    const used = new Set();
    const entries = placement && typeof placement === 'object' ? Object.entries(placement) : [];
    const parsed = entries.map(([k, id]) => ({ key: k, no: Number(k), id })).sort((a, b) => (Number.isFinite(a.no) && Number.isFinite(b.no) ? a.no - b.no : String(a.key).localeCompare(String(b.key))));
    for (const { key, no, id } of parsed) {
        const panel = panels.get(no);
        const m = byId.get(id);
        let reason = null;
        if (!panel) reason = 'unknownPanel';
        else if (!m) reason = 'unknownMemory';
        else if (ownedQty(qtyById, id) <= 0) reason = 'notOwned';
        else if (!matchPanel(m, panel)) reason = 'noMatch';
        else if (used.has(id)) reason = 'duplicate';
        if (reason) { dropped.push({ no: Number.isFinite(no) ? no : key, id, reason }); continue; }
        valid[no] = id;
        used.add(id);
    }
    return { valid, dropped };
};

// arr（已排序）裡取 r 個的組合，依字典序一個一個試，回傳第一個讓 test 為真的組合；都不行回 null
const firstCombo = (arr, r, test) => {
    const pick = [];
    const rec = (start) => {
        if (pick.length === r) return test(pick) ? pick.slice() : null;
        for (let i = start; i <= arr.length - (r - pick.length); i++) {
            pick.push(arr[i]);
            const hit = rec(i + 1);
            pick.pop();
            if (hit) return hit;
        }
        return null;
    };
    return rec(0);
};

// 自動填滿。回傳：
//   placement  最後的配置（保留的手動＋自動填的）
//   locked     保留下來的手動格（編號陣列）　auto  自動填的格（含被讓出的手動格）　dropped  失效的手動格（同 validatePlacement）
//   adjusted   被調整的手動格：[{ no, was, now, movedTo }]（was＝原本手動放的 id；now＝現在這格放的 id，沒放＝null；
//              movedTo＝原本那隻現在放在哪一格，沒放＝null）。沒調整時是空陣列。
//   filled／total  已填格數／全部格數
//   gaps       沒填到的格：[{ no, reason, matchCount, ownedCount }]
//              reason：noMatch＝資料裡沒有任何記憶體符合；notOwned＝有符合的但一隻都沒持有；taken＝持有的符合者都被別格用掉了
export const autoFill = (job, memories, opts) => {
    const { qtyById, locks } = opts || {};
    const panels = panelsOf(job).slice().sort((a, b) => a.no - b.no);
    const byId = indexMemories(memories);
    const { valid, dropped } = validatePlacement(job, memories, { qtyById, placement: locks });

    const ownedAll = [...byId.values()].filter(m => ownedQty(qtyById, m.id) > 0).sort(rankCmp);   // 之後都用「在 ownedAll 的位置」代表記憶體，位置小＝優先
    const posOf = new Map(ownedAll.map((m, i) => [m.id, i]));
    const allNos = panels.map(p => p.no);
    const cand = new Map(panels.map(p => [p.no, ownedAll.reduce((acc, m, i) => (matchPanel(m, p) ? (acc.push(i), acc) : acc), [])]));

    // 最大配對的大小（增廣路徑）。blocked＝已經被占用、不能再用的位置
    const maxMatch = (nos, blocked) => {
        const owner = new Map();
        const augment = (no, seen) => {
            for (const i of cand.get(no)) {
                if (blocked.has(i) || seen.has(i)) continue;
                seen.add(i);
                const other = owner.get(i);
                if (other === undefined || augment(other, seen)) { owner.set(i, no); return true; }
            }
            return false;
        };
        let size = 0;
        for (const no of nos) if (augment(no, new Set())) size++;
        return size;
    };

    // 1) 所有格都自由時的最大填滿數 M*
    const best = maxMatch(allNos, new Set());

    // 2) 在填得到 M* 的前提下，保留最多手動格。保留集合可行 ＝ 固定它之後，其餘格還湊得出 M* − 保留數。
    //    可行性往下封閉（可行集合的子集一定可行），所以讓出的格數由 0 開始往上試，同樣數量時依字典序，第一個可行的就是答案。
    const manualNos = Object.keys(valid).map(Number).sort(byNo);
    const feasible = (released) => {
        const gone = new Set(released);
        const keep = manualNos.filter(no => !gone.has(no));
        const blocked = new Set(keep.map(no => posOf.get(valid[no])));
        return keep.length + maxMatch(allNos.filter(no => !keep.includes(no)), blocked) === best;
    };
    let released = [];
    for (let r = 0; r <= manualNos.length; r++) {
        const hit = firstCombo(manualNos, r, feasible);
        if (hit) { released = hit; break; }
    }
    const keptNos = manualNos.filter(no => !released.includes(no));
    const kept = {};
    keptNos.forEach(no => { kept[no] = valid[no]; });

    // 3) 其餘的格：候選少的先、Cost 低的先，每一步都確認剩下的格還湊得出最大數
    const fixed = new Set(keptNos.map(no => posOf.get(valid[no])));
    const freeNos = allNos.filter(no => !(no in kept));
    const countOf = (no) => cand.get(no).reduce((n, i) => n + (fixed.has(i) ? 0 : 1), 0);
    const order = freeNos.slice().sort((a, b) => (countOf(a) - countOf(b)) || byNo(a, b));
    const blocked = new Set(fixed);
    const chosen = {};
    let got = keptNos.length;
    order.forEach((no, k) => {
        const later = order.slice(k + 1);
        for (const i of cand.get(no)) {
            if (blocked.has(i)) continue;
            blocked.add(i);
            if (got + 1 + maxMatch(later, blocked) === best) { chosen[no] = ownedAll[i].id; got++; return; }
            blocked.delete(i);
        }
    });

    const placement = { ...kept, ...chosen };
    const placedAt = new Map(Object.entries(placement).map(([no, id]) => [id, Number(no)]));
    const adjusted = released.map(no => ({
        no,
        was: valid[no],
        now: no in placement ? placement[no] : null,
        movedTo: placedAt.has(valid[no]) ? placedAt.get(valid[no]) : null
    }));
    const gaps = panels.filter(p => !(p.no in placement)).map(p => {
        const matchCount = [...byId.values()].filter(m => matchPanel(m, p)).length;
        const ownedCount = ownedAll.filter(m => matchPanel(m, p)).length;
        return { no: p.no, reason: matchCount === 0 ? 'noMatch' : ownedCount === 0 ? 'notOwned' : 'taken', matchCount, ownedCount };
    });
    return {
        placement,
        locked: keptNos,
        auto: Object.keys(chosen).map(Number).sort(byNo),
        adjusted,
        dropped,
        filled: Object.keys(placement).length,
        total: panels.length,
        gaps
    };
};

// 可再填試算：「現在的配置，按自動填滿會多填幾格」。與按鈕的實際結果是同一個計算——
// 直接用「目前站得住的手動格」呼叫 autoFill，再和現在的配置比。
//   輸入：current＝{ placement, locked }（形狀同 reconcileFill 的結果；locked＝手動格的編號陣列或 Set，其餘視為自動）
//   回傳：gain＝會多填幾格（不會是負的：現在的配置本身就是一組可行的配對）、newNos＝多填的是哪幾格、
//        adjusted＝會被調整的手動格（同 autoFill）、result＝按鈕實際會得到的 autoFill 結果（按鈕直接用它，才不會試算與實際不同）
export const refillPlan = (job, memories, opts) => {
    const { qtyById, placement, locked } = opts || {};
    const cur = validatePlacement(job, memories, { qtyById, placement }).valid;
    const curNos = Object.keys(cur).map(Number);
    const manualSet = toNoSet(locked);
    const manual = {};
    for (const no of curNos) if (manualSet.has(no)) manual[no] = cur[no];
    const result = autoFill(job, memories, { qtyById, locks: manual });
    const had = new Set(curNos);
    return {
        gain: result.filled - curNos.length,
        newNos: Object.keys(result.placement).map(Number).filter(no => !had.has(no)).sort(byNo),
        adjusted: result.adjusted,
        result
    };
};

// 缺口列（「記憶體面板配置」視窗用）：現在沒放的格，各自為什麼沒放。plan 可以傳 refillPlan 的結果（沒傳就自己算）。
//   kind：noMatch 資料裡沒有符合的　notOwned 有符合的、但一隻都沒持有　unplaced 持有的符合者裡有還沒放在任何格的（按自動填滿就會填進來）
//        taken 持有的符合者都放在別格了
//   onlyId：整份資料裡符合這格的只有 1 隻時是那隻的 id，否則 null（畫面只在這時才點名，免得使用者誤會一定要收集）
//   heldAt／heldManual：onlyId 那隻目前放在哪一格、是不是手動放的（沒放＝null／false）；willMove：它目前放在別格、按自動填滿後會移到這一格
export const gapRows = (job, memories, opts) => {
    const { qtyById, placement, locked, plan } = opts || {};
    const cur = validatePlacement(job, memories, { qtyById, placement }).valid;
    const manualSet = toNoSet(locked);
    const all = [...indexMemories(memories).values()];
    const at = new Map(Object.entries(cur).map(([no, id]) => [id, Number(no)]));
    const after = (plan || refillPlan(job, memories, { qtyById, placement, locked })).result.placement;   // 按自動填滿之後的配置
    return panelsOf(job).slice().sort((a, b) => a.no - b.no).filter(p => !(p.no in cur)).map(p => {
        const matches = all.filter(m => matchPanel(m, p));
        const owned = matches.filter(m => ownedQty(qtyById, m.id) > 0);
        const kind = matches.length === 0 ? 'noMatch' : owned.length === 0 ? 'notOwned' : owned.some(m => !at.has(m.id)) ? 'unplaced' : 'taken';
        const only = matches.length === 1 ? matches[0] : null;
        const heldAt = only && at.has(only.id) ? at.get(only.id) : null;
        return {
            no: p.no, kind, matchCount: matches.length, ownedCount: owned.length,
            onlyId: only ? only.id : null, heldAt, heldManual: heldAt !== null && manualSet.has(heldAt),
            willMove: !!only && heldAt !== null && after[p.no] === only.id
        };
    });
};
