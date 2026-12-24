// 「同條件下的上限」（src/logic/reference.js）的純邏輯測試：
// 與 solver 獨立比對、上限不小於任何排序下的任一名結果、綜合評分算式與 solver 一致。
import { L, realMemories } from './load.mjs';
import { computeReference, comprehensiveScore, mainAttackKey, isPhysicalJob } from '../src/logic/reference.js';
const { computeCombinations, memoryMeetsRequirement, JOB_CATEGORIES, PHYSICAL_JOBS, SORT_OPTIONS } = L;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FAIL:', msg); } };

let seed = 20261123;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

const { memories: real } = realMemories();
const jobsAll = JOB_CATEGORIES.flatMap(c => c.jobs);
const sorts = SORT_OPTIONS.map(o => o.value);
const kinds = new Set();
real.forEach(m => L.getFx(m).forEach(f => kinds.add(f.kind)));
const kindList = [...kinds];

// ---- 1. 職業分類：主攻能力
for (const j of jobsAll) {
    const physical = PHYSICAL_JOBS.includes(j.name);
    ok(isPhysicalJob(j.name) === physical, `${j.name}：isPhysicalJob`);
    ok(mainAttackKey(j.name) === (physical ? 'atk' : 'matk'), `${j.name}：主攻能力應為 ${physical ? 'atk' : 'matk'}`);
}
ok(PHYSICAL_JOBS.length === 6, '物理職共 6 個');
ok(jobsAll.length === 9, `職業共 9 個，實際 ${jobsAll.length}`);

// ---- 2. 綜合評分算式與 solver 的 comprehensive 排序一致（每名結果的 score）
for (const j of jobsAll) {
    for (const limit of [120, 255, 393]) {
        const res = computeCombinations(real, limit, 'comprehensive', [], j.slots, j.name);
        ok(res.length > 0, `${j.name} cost${limit}：應有結果`);
        res.forEach((r, i) => ok(comprehensiveScore(r.stats, j.name) === r.score, `${j.name} cost${limit} #${i + 1}：綜合評分 ${comprehensiveScore(r.stats, j.name)} ≠ solver 分數 ${r.score}`));
    }
}

// ---- 3. 上限 = 該排序的第 1 名；且不小於任何排序、任何名次的對應數值
let cases = 0, nulls = 0;
for (let it = 0; it < 120; it++) {
    const job = pick(jobsAll);
    const limit = pick([40, 90, 150, 255, 393]);
    // 隨機排除一部分（模擬排除清單）
    const pool = real.filter(() => rnd() > 0.15);
    const reqs = [];
    if (rnd() < 0.5) {
        const req = { kind: pick(kindList), thr: 0, min: 1 };
        if (pool.some(m => memoryMeetsRequirement(m, req, job.name))) reqs.push(req);
    }
    const ref = computeReference(pool, limit, reqs, job.slots, job.name);
    const mainKey = mainAttackKey(job.name);
    const mainRes = computeCombinations(pool, limit, mainKey, reqs, job.slots, job.name);
    const compRes = computeCombinations(pool, limit, 'comprehensive', reqs, job.slots, job.name);
    cases++;
    const label = `ref #${it} ${job.name} cost${limit} reqs=${JSON.stringify(reqs)}`;
    if (!mainRes.length || !compRes.length) {
        nulls++;
        ok(ref === null, `${label}：沒有任何組合時應回傳 null`);
        continue;
    }
    ok(ref && ref.mainKey === mainKey, `${label}：mainKey`);
    ok(ref.mainValue === mainRes[0].stats[mainKey] && ref.mainValue === mainRes[0].score, `${label}：主攻上限 ${ref.mainValue} 應等於依主攻排序的第 1 名`);
    ok(ref.compValue === compRes[0].score, `${label}：綜合上限 ${ref.compValue} 應等於依綜合排序第 1 名的分數 ${compRes[0].score}`);
    ok(ref.main.placement.length === job.slots.length && ref.comp.placement.length === job.slots.length, `${label}：上限組合的格數`);
    ok(ref.main.totalCost <= limit && ref.comp.totalCost <= limit, `${label}：上限組合不得超過 Cost`);
    // 條件相同的任何排序，其前 10 名都不應高於上限
    for (const sort of sorts) {
        const rs = computeCombinations(pool, limit, sort, reqs, job.slots, job.name);
        rs.forEach((r, i) => {
            ok(r.stats[mainKey] <= ref.mainValue, `${label} ${sort} #${i + 1}：${mainKey} ${r.stats[mainKey]} 高於上限 ${ref.mainValue}`);
            ok(comprehensiveScore(r.stats, job.name) <= ref.compValue, `${label} ${sort} #${i + 1}：綜合 ${comprehensiveScore(r.stats, job.name)} 高於上限 ${ref.compValue}`);
        });
    }
    // 特殊效果條件有效：上限組合本身要符合條件
    reqs.forEach(q => {
        for (const [name, comp] of [['main', ref.main], ['comp', ref.comp]]) {
            const members = comp.placement.filter(Boolean).map(s => s.memory);
            ok(members.filter(m => memoryMeetsRequirement(m, q, job.name)).length >= (q.min || 1), `${label}：${name} 上限組合應符合特殊效果條件`);
        }
    });
}
console.log(`reference: ${cases} cases (${nulls} empty)`);
ok(nulls < cases, '至少要有一些有結果的案例');

// ---- 4. 與 UI 看到的差距一致：結果每一名的 差距 = 上限 − 該名數值，不會是負值
{
    const job = jobsAll.find(j => j.name === '聖騎士');
    const ref = computeReference(real, 393, [], job.slots, job.name);
    ok(ref.mainValue === 567 && ref.compValue === 1401, `聖騎士 Cost393 上限：預期 567 / 1401，實際 ${ref.mainValue} / ${ref.compValue}`);
    for (const sort of sorts) {
        computeCombinations(real, 393, sort, [], job.slots, job.name).forEach(r => {
            ok(ref.mainValue - r.stats.atk >= 0 && ref.compValue - comprehensiveScore(r.stats, job.name) >= 0, `聖騎士 ${sort}：差距不得為負`);
        });
    }
    const sage = jobsAll.find(j => j.name === '賢者');
    const sref = computeReference(real, 393, [], sage.slots, sage.name);
    ok(sref.mainKey === 'matk', '賢者：主攻為魔力');
    ok(sref.mainValue >= sref.main.stats.matk && sref.main.stats.matk === sref.mainValue, '賢者：主攻上限取自魔力');
    ok(sref.comp.stats.matk <= sref.mainValue, '賢者：綜合最高組合的魔力不會超過魔力上限');
}

console.log(`pass ${pass}, fail ${fail}`);
process.exit(fail ? 1 : 0);
