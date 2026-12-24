import { L, realMemories } from './load.mjs';
const { computeCombinations, memoryMeetsRequirement, getReqMin, getReqBudget, fitRequirementsToSlots, JOB_CATEGORIES, PHYSICAL_JOBS, TOP_RESULT_COUNT } = L;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FAIL:', msg); } };

// 與 evaluatePlacement 無關的獨立計分：每張記憶體放進某格的得分
const slotScore = (m, slotColor, sort, physical) => {
    const matched = slotColor === '彩色' || (slotColor.includes('/') ? slotColor.split('/').includes(m.color) : slotColor === m.color);
    const mul = matched ? 1.2 : 1;
    const f = (v) => Math.floor(v * mul);
    const st = { atk: f(m.atk), matk: f(m.matk), dex: f(m.dex), heal: f(m.heal), def: f(m.def), mdef: f(m.mdef), hp: f(m.hp) };
    switch (sort) {
        case 'comprehensive': return st.atk + st.matk + (physical ? st.atk : st.matk);
        case 'atk_matk': return st.atk + st.matk;
        case 'atk': return st.atk; case 'matk': return st.matk; case 'atk_dex': return st.atk + st.dex;
        case 'heal': return st.heal; case 'def': return st.def; case 'mdef': return st.mdef; case 'dex': return st.dex; case 'hp': return st.hp;
    }
};

// 窮舉：所有 1..N 張的組合 × 所有擺位，只留合法（Cost、保證張數）的，取前 N 名的 (分數, Cost)
const bruteforce = (mems, limit, sort, reqs, slots, jobName) => {
    const physical = PHYSICAL_JOBS.includes(jobName);
    const n = mems.length, S = slots.length;
    const sc = mems.map(m => slots.map(c => slotScore(m, c, sort, physical)));
    const match = mems.map(m => reqs.map(r => memoryMeetsRequirement(m, r, jobName)));
    const out = [];
    const idx = [];
    const permsOf = (k) => { // 把 k 張放進 S 格（可留空）的所有擺位：slot -> member index or -1
        const res = [];
        const rec = (slot, used, cur) => {
            if (slot === S) { if (used.size === k) res.push(cur.slice()); return; }
            cur.push(-1); rec(slot + 1, used, cur); cur.pop();
            for (let j = 0; j < k; j++) if (!used.has(j)) { used.add(j); cur.push(j); rec(slot + 1, used, cur); cur.pop(); used.delete(j); }
        };
        rec(0, new Set(), []);
        return res;
    };
    const P = [null]; for (let k = 1; k <= S; k++) P[k] = permsOf(k);
    const visit = (k, cost) => {
        for (let e = 0; e < reqs.length; e++) {
            let c = 0; for (let i = 0; i < k; i++) if (match[idx[i]][e]) c++;
            if (c < getReqMin(reqs[e])) return;
        }
        let best = -1;
        for (const perm of P[k]) {
            let s = 0; for (let slot = 0; slot < S; slot++) if (perm[slot] >= 0) s += sc[idx[perm[slot]]][slot];
            if (s > best) best = s;
        }
        out.push([best, cost]);
    };
    const rec = (start, k, cost) => {
        if (k > 0) visit(k, cost);
        if (k === S) return;
        for (let j = start; j < n; j++) {
            const c = cost + mems[j].cost;
            if (c > limit) continue;
            idx[k] = j; rec(j + 1, k + 1, c);
        }
    };
    rec(0, 0, 0);
    out.sort((a, b) => (b[0] - a[0]) || (a[1] - b[1]));
    return out.slice(0, TOP_RESULT_COUNT);
};

const validate = (res, mems, limit, reqs, slots, jobName, label) => {
    for (const r of res) {
        const members = r.placement.filter(Boolean).map(p => p.memory);
        ok(new Set(members.map(m => m.id)).size === members.length, `${label}: 重複使用同一張記憶體`);
        ok(members.length >= 1 && members.length <= slots.length, `${label}: 張數`);
        ok(r.totalCost === members.reduce((s, m) => s + m.cost, 0) && r.totalCost <= limit, `${label}: Cost`);
        reqs.forEach((q, e) => ok(members.filter(m => memoryMeetsRequirement(m, q, jobName)).length >= getReqMin(q), `${label}: 條件 ${q.kind} 保證 ${getReqMin(q)} 張未達成`));
    }
};
const same = (res, ref) => res.length === ref.length && res.every((r, i) => r.score === ref[i][0] && r.totalCost === ref[i][1]);

// ---- 隨機工具
let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const jobsAll = JOB_CATEGORIES.flatMap(c => c.jobs);
const sorts = ['comprehensive', 'atk_matk', 'atk', 'matk', 'atk_dex', 'heal', 'def', 'mdef', 'dex', 'hp'];

const { memories: real, issues } = realMemories();
console.log('real memories', real.length, 'issues', issues.filter(x => x.level === 'warn').length);

// 目錄（種類與出現過的數值）
const kinds = new Map();
real.forEach(m => L.getFx(m).forEach(f => { if (!kinds.has(f.kind)) kinds.set(f.kind, new Set()); if (f.value !== null) kinds.get(f.kind).add(f.value); }));
const kindList = [...kinds.keys()];

const randomReqs = (slotCount, pool, jobName) => {
    const reqs = []; let budget = 0;
    const want = 1 + Math.floor(rnd() * 3);
    for (let t = 0; t < want * 3 && reqs.length < want; t++) {
        const kind = pick(kindList);
        if (reqs.some(r => r.kind === kind)) continue;
        const vals = [...kinds.get(kind)].sort((a, b) => a - b);
        const thr = vals.length > 1 && rnd() < 0.4 ? pick(vals.slice(1)) : 0;
        const req = { kind, thr, min: 1 };
        const cnt = pool.filter(m => memoryMeetsRequirement(m, req, jobName)).length;
        const room = slotCount - budget - (want - reqs.length - 1);
        const maxMin = Math.max(1, Math.min(room, cnt || 1));
        req.min = 1 + Math.floor(rnd() * maxMin);
        if (budget + req.min > slotCount) req.min = Math.max(1, slotCount - budget);
        if (budget + req.min > slotCount) break;
        budget += req.min; reqs.push(req);
    }
    return reqs;
};

// ---- 1. 真實資料、3 格職業：隨機條件（含保證張數）與窮舉逐項比對
let cases = 0, nonEmpty = 0, withMin2 = 0;
const t0 = Date.now();
for (let it = 0; it < 90; it++) {
    const job = pick(jobsAll.filter(j => j.slots.length === 3));
    const limit = pick([60, 100, 140, 190, 255]);
    const sort = pick(sorts);
    const pool = real.filter(m => m.cost <= limit);
    const reqs = randomReqs(3, pool, job.name);
    const res = computeCombinations(real, limit, sort, reqs, job.slots, job.name);
    const ref = bruteforce(real, limit, sort, reqs, job.slots, job.name);
    cases++; if (res.length) nonEmpty++; if (reqs.some(r => r.min > 1)) withMin2++;
    ok(same(res, ref), `real3 #${it} ${job.name} cost${limit} ${sort} ${JSON.stringify(reqs)} got=${JSON.stringify(res.map(r => [r.score, r.totalCost]))} want=${JSON.stringify(ref)}`);
    validate(res, real, limit, reqs, job.slots, job.name, `real3 #${it}`);
}
console.log(`3-slot real: ${cases} cases, ${nonEmpty} non-empty, ${withMin2} with min>1, ${((Date.now() - t0) / 1000).toFixed(1)}s`);

// ---- 2. 真實資料子集、4 格職業
cases = 0; nonEmpty = 0; withMin2 = 0;
const t1 = Date.now();
for (let it = 0; it < 60; it++) {
    const job = pick(jobsAll.filter(j => j.slots.length === 4));
    const sub = real.filter(() => rnd() < 0.36);
    const limit = pick([150, 190, 230, 300]);
    const sort = pick(sorts);
    const pool = sub.filter(m => m.cost <= limit);
    const reqs = randomReqs(4, pool, job.name);
    const res = computeCombinations(sub, limit, sort, reqs, job.slots, job.name);
    const ref = bruteforce(sub, limit, sort, reqs, job.slots, job.name);
    cases++; if (res.length) nonEmpty++; if (reqs.some(r => r.min > 1)) withMin2++;
    ok(same(res, ref), `real4 #${it} ${job.name} cost${limit} ${sort} ${JSON.stringify(reqs)} got=${JSON.stringify(res.map(r => [r.score, r.totalCost]))} want=${JSON.stringify(ref)}`);
    validate(res, sub, limit, reqs, job.slots, job.name, `real4 #${it}`);
}
console.log(`4-slot real subset: ${cases} cases, ${nonEmpty} non-empty, ${withMin2} with min>1, ${((Date.now() - t1) / 1000).toFixed(1)}s`);

// ---- 3. 合成資料：很多相同或互相支配的記憶體，容易踩到剪枝與同分的邊界
const synth = (n) => {
    const colors = ['紅色', '綠色', '藍色', '紫色', '黃色', '彩色'];
    const fxs = ['炎属性物理ダメージ+10%', '炎属性物理ダメージ+15%', '氷属性ダメージ+10%', 'A技能', '最初からBを所持', '物理ダメージ+5%'];
    return Array.from({ length: n }, (_, i) => ({
        id: i + 1, jpName: 'm' + i, cName: '', color: pick(colors), cost: 10 + Math.floor(rnd() * 6) * 5,
        hp: Math.floor(rnd() * 3) * 20, atk: Math.floor(rnd() * 4) * 10, matk: Math.floor(rnd() * 4) * 10,
        heal: Math.floor(rnd() * 3) * 10, def: 0, mdef: 0, dex: Math.floor(rnd() * 3) * 10,
        effects: Array.from({ length: Math.floor(rnd() * 3) }, () => pick(fxs)).filter((x, k, a) => a.indexOf(x) === k)
    }));
};
cases = 0; nonEmpty = 0; withMin2 = 0;
for (let it = 0; it < 140; it++) {
    const job = pick(jobsAll);
    const S = job.slots.length;
    const mems = synth(14 + Math.floor(rnd() * 14));
    const limit = pick([60, 100, 150, 400]);
    const sort = pick(sorts);
    const ks = ['炎属性物理ダメージ', '氷属性ダメージ', 'A技能', '最初からBを所持', '物理ダメージ'];
    const reqs = []; let budget = 0;
    const want = Math.floor(rnd() * 4);
    for (let t = 0; t < want; t++) {
        const kind = pick(ks); if (reqs.some(r => r.kind === kind)) continue;
        const min = 1 + Math.floor(rnd() * 3); if (budget + min > S) continue;
        budget += min; reqs.push({ kind, thr: kind === '炎属性物理ダメージ' && rnd() < 0.4 ? 15 : 0, min });
    }
    const res = computeCombinations(mems, limit, sort, reqs, job.slots, job.name);
    const ref = bruteforce(mems, limit, sort, reqs, job.slots, job.name);
    cases++; if (res.length) nonEmpty++; if (reqs.some(r => r.min > 1)) withMin2++;
    ok(same(res, ref), `synth #${it} ${job.name} cost${limit} ${sort} ${JSON.stringify(reqs)} got=${JSON.stringify(res.map(r => [r.score, r.totalCost]))} want=${JSON.stringify(ref)}`);
    validate(res, mems, limit, reqs, job.slots, job.name, `synth #${it}`);
}
console.log(`synthetic: ${cases} cases, ${nonEmpty} non-empty, ${withMin2} with min>1`);

// ---- 4. 不可能的情況回傳空陣列
{
    const job = jobsAll[0];
    const kind = kindList.find(k => real.filter(m => memoryMeetsRequirement(m, { kind: k, thr: 0, min: 1 }, job.name)).length === 1);
    const only1 = real.filter(m => memoryMeetsRequirement(m, { kind, thr: 0, min: 1 }, job.name)).length;
    ok(computeCombinations(real, 255, 'atk', [{ kind, thr: 0, min: 2 }], job.slots, job.name).length === 0, `只有 ${only1} 張符合卻要求 2 張，應無結果`);
    ok(computeCombinations(real, 255, 'atk', [{ kind, thr: 0, min: 1 }], job.slots, job.name).length > 0, '只有 1 張符合、要求 1 張，應有結果');
    ok(computeCombinations(real, 255, 'atk', [{ kind: '不存在', thr: 0, min: 1 }], job.slots, job.name).length === 0, '不存在的效果應無結果');
    // 沒有 min 欄位的舊格式視為 1 張
    const noMin = computeCombinations(real, 255, 'atk', [{ kind, thr: 0 }], job.slots, job.name);
    ok(noMin.length > 0 && noMin.every(r => r.placement.some(p => p && memoryMeetsRequirement(p.memory, { kind, thr: 0 }, job.name))), '沒有 min 欄位視為至少 1 張');
}

// ---- 5. 預算與格數調整函式
{
    const R = (min) => ({ kind: 'k' + Math.random(), thr: 0, min });
    ok(getReqBudget([R(1), R(2)]) === 3, '預算合計');
    ok(getReqBudget([{ kind: 'a', thr: 0 }]) === 1, '沒有 min 視為 1');
    let f = fitRequirementsToSlots([R(2), R(2)], 4); ok(!f.changed && f.next.length === 2, '4 格剛好放得下，不調整');
    f = fitRequirementsToSlots([R(2), R(2)], 3); ok(f.changed && f.lowered === 1 && f.dropped === 0 && getReqBudget(f.next) === 3 && f.next[0].min === 2 && f.next[1].min === 1, '4→3 格：後面的降到 1');
    f = fitRequirementsToSlots([R(1), R(1), R(1), R(1)], 3); ok(f.changed && f.dropped === 1 && f.next.length === 3, '4 項→3 格：移除最後 1 項');
    f = fitRequirementsToSlots([R(3), R(1)], 3); ok(f.lowered === 1 && getReqBudget(f.next) === 3 && f.next[0].min === 3 && f.next.length === 1 || (f.dropped === 1 && f.next.length === 1), '3 + 1 在 3 格：移除第二項');
    f = fitRequirementsToSlots([R(4)], 3); ok(f.next[0].min === 3 && f.lowered === 1, '單項 4→3');
    f = fitRequirementsToSlots([], 3); ok(!f.changed && f.next.length === 0, '空清單');
}
console.log(`pass ${pass}, fail ${fail}`);
process.exit(fail ? 1 : 0);
