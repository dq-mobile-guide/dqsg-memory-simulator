import { PHYSICAL_JOBS } from './jobs.js';
import { computeCombinations } from './solver.js';

// 「同條件下的上限」：結果列表上方凍結列顯示的參考值，以及每張結果卡與它的差距。
// 條件（職業、Cost、排除清單、特殊效果條件）完全相同，只換排序依據，取該排序的第 1 名。

export const isPhysicalJob = (jobName) => PHYSICAL_JOBS.includes(jobName);

// 職業的主攻能力：物理職看攻擊力，魔法職看攻擊魔力
export const mainAttackKey = (jobName) => (isPhysicalJob(jobName) ? 'atk' : 'matk');

// 綜合評分 = 攻擊 + 魔攻 + 職業主攻（與 solver 的 'comprehensive' 排序同一個算式）
export const comprehensiveScore = (stats, jobName) => stats.atk + stats.matk + stats[mainAttackKey(jobName)];

// 回傳 { mainKey, main, comp, mainValue, compValue }：
//   main／comp 是「依主攻排序」與「依綜合評分排序」時的第 1 名組合（含 placement 與 stats），
//   mainValue／compValue 是它們的最高值。找不到任何組合時回傳 null。
export const computeReference = (allMems, limit, reqs, classSlots, jobName) => {
    const mainKey = mainAttackKey(jobName);
    const main = computeCombinations(allMems, limit, mainKey, reqs, classSlots, jobName)[0];
    const comp = computeCombinations(allMems, limit, 'comprehensive', reqs, classSlots, jobName)[0];
    if (!main || !comp) return null;
    return { mainKey, main, comp, mainValue: main.stats[mainKey], compValue: comprehensiveScore(comp.stats, jobName) };
};
