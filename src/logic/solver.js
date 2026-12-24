import { getReqMin, memoryMeetsRequirement } from './effects.js';
import { PHYSICAL_JOBS } from './jobs.js';

// === 核心演算法 ===
// 結果只列出前 N 名
export const TOP_RESULT_COUNT = 10;

// 記憶體顏色是否符合該格（得 1.2 倍）：彩色格任何顏色都符合，雙色格符合其中任一色。
// 計分與下面的 ★ 判定共用這一份規則。
export const isSlotMatched = (slotColor, memColor) => {
    if (slotColor === '彩色') return true;
    if (slotColor.includes('/')) return slotColor.split('/').includes(memColor);
    return slotColor === memColor;
};

// ★ 格：基本職（3 格）的第 3 格、上級職（4 格）的第 4 格，也就是每個職業的最後一格。
export const STAR_MARK = '★';

export const getStarSlotIndex = (classSlots) => classSlots.length - 1;

export const isStarEffect = (effect) => effect.startsWith(STAR_MARK);

// 「★ 優先」記憶體：特殊效果有任何一個以 ★ 開頭，且顏色與 ★ 格相同（沿用一般的顏色相符規則）。
// 擺位時，這種記憶體優先放進 ★ 格。
//
// 這條規則不會影響分數與榜單：彩色格對任何顏色都有 1.2 倍，其餘有色格在同一職業內顏色完全相同，
// 所以 ★ 優先記憶體放在 ★ 格或其他格，得分一樣。只有在「同分的擺位」之間才會改選放進 ★ 格的那一種。
export const isStarPriorityMemory = (mem, classSlots) =>
    mem.effects.some(isStarEffect) && isSlotMatched(classSlots[getStarSlotIndex(classSlots)], mem.color);

// 單張記憶體放進各格時的得分。總分是各記憶體得分的加總，彼此獨立。
// 直接呼叫 evaluatePlacement 取得，確保計分規則（無條件捨去、顏色加成）只有一份。
export const getSlotScores = (mem, classSlots, sortOption, isPhysicalJob) => {
    const scores = new Array(classSlots.length);
    for (let s = 0; s < classSlots.length; s++) {
        const single = new Array(classSlots.length).fill(null);
        single[s] = mem;
        scores[s] = evaluatePlacement(single, classSlots, sortOption, isPhysicalJob).score;
    }
    return scores;
};

// 候選池：以「支配關係」剔除一定用不到的記憶體，不會損失最優解。
//
// 記憶體 B 支配 A：Cost 不高於 A、放進每一格的得分都不低於 A、且涵蓋 A 所符合的所有特殊效果條件。
// 此時任何用到 A 的編成，把 A 換成 B 都不會變差（只要 B 不在該編成內）：
// 分數與 Cost 不降，而且每個條件的符合張數不減少，所以「至少 N 張」的保證張數同樣仍然滿足。
// 一張記憶體若被 (格數 + 前N名數 - 1) 張以上的記憶體支配，則：
//   1. 任何用到它的編成，至少有 N 種不同的 B 可以換，所以前 N 名的分數與 Cost 都不會因此改變；
//   2. 這些 B 本身若也被剔除，它們的支配者同樣足夠，可以一路換到留在池內的記憶體。
// 完全相同的記憶體（得分、Cost、效果都一樣）以資料順序打破平手，避免互相支配而全部被剔除。
export const reduceMemoriesPool = (allMemories, classSlots, sortOption, requirements, costLimit, isPhysicalJob, jobName) => {
    const valid = allMemories.filter(m => m.cost <= costLimit);
    const n = valid.length;
    const slotCount = classSlots.length;
    const need = slotCount + TOP_RESULT_COUNT - 1;
    // 數量本來就不多，或所選效果超過位元遮罩可表示的數量時，不剪枝
    if (n <= need || requirements.length > 30) return valid;

    const scores = valid.map(m => getSlotScores(m, classSlots, sortOption, isPhysicalJob));
    const masks = valid.map(m => {
        let mask = 0;
        for (let i = 0; i < requirements.length; i++) {
            if (memoryMeetsRequirement(m, requirements[i], jobName)) mask |= (1 << i);
        }
        return mask;
    });

    const kept = [];
    for (let a = 0; a < n; a++) {
        const memA = valid[a];
        let dominators = 0;
        for (let b = 0; b < n && dominators < need; b++) {
            if (b === a) continue;
            const memB = valid[b];
            if (memB.cost > memA.cost) continue;
            if ((masks[b] & masks[a]) !== masks[a]) continue;

            let notWorse = true;
            let identical = memB.cost === memA.cost && masks[b] === masks[a];
            for (let s = 0; s < slotCount; s++) {
                if (scores[b][s] < scores[a][s]) { notWorse = false; break; }
                if (scores[b][s] !== scores[a][s]) identical = false;
            }
            if (!notWorse) continue;
            if (identical && b > a) continue; // 完全相同：只讓資料順序在前的支配後面的
            dominators++;
        }
        if (dominators < need) kept.push(memA);
    }
    return kept;
};

export const getPermutations = (arr) => {
    if (arr.length <= 1) return [arr];
    const result = [];
    for (let i = 0; i < arr.length; i++) {
        const current = arr[i];
        const remaining = arr.slice(0, i).concat(arr.slice(i + 1));
        const remainingPerms = getPermutations(remaining);
        for (let j = 0; j < remainingPerms.length; j++) {
            result.push([current, ...remainingPerms[j]]);
        }
    }
    return result;
};

export const evaluatePlacement = (memoriesPermutation, classSlots, sortOption, isPhysicalJob) => {
    let stats = { hp: 0, atk: 0, matk: 0, heal: 0, def: 0, mdef: 0, dex: 0 };
    let placement = [];

    for (let i = 0; i < classSlots.length; i++) {
        const slotColor = classSlots[i];
        const mem = memoriesPermutation[i] || null;

        if (mem) {
            const isMatched = isSlotMatched(slotColor, mem.color);

            const multiplier = isMatched ? 1.2 : 1.0;
            
            stats.hp += Math.floor(mem.hp * multiplier);
            stats.atk += Math.floor(mem.atk * multiplier);
            stats.matk += Math.floor(mem.matk * multiplier);
            stats.heal += Math.floor(mem.heal * multiplier);
            stats.def += Math.floor(mem.def * multiplier);
            stats.mdef += Math.floor(mem.mdef * multiplier);
            stats.dex += Math.floor(mem.dex * multiplier);
            
            placement.push({ memory: mem, isMatched });
        } else {
            placement.push(null);
        }
    }

    let score = 0;
    switch(sortOption) {
        case 'comprehensive': score = stats.atk + stats.matk + (isPhysicalJob ? stats.atk : stats.matk); break;
        case 'atk_matk': score = stats.atk + stats.matk; break;
        case 'atk': score = stats.atk; break;
        case 'matk': score = stats.matk; break;
        case 'atk_dex': score = stats.atk + stats.dex; break;
        case 'heal': score = stats.heal; break;
        case 'def': score = stats.def; break;
        case 'mdef': score = stats.mdef; break;
        case 'dex': score = stats.dex; break;
        case 'hp': score = stats.hp; break;
        default: score = stats.atk;
    }

    return { placement, stats, score };
};

// 排列快取：依格數預先算好「索引排列」。
// getPermutations 只看位置、不看內容，所以對索引排列後再套回記憶體，
// 得到的順序與原本直接排列「補 null 後的陣列」完全相同（同分時的擺位也一致）。
export const PERM_CACHE = {};

export const getIndexPermutations = (n) => {
    if (!PERM_CACHE[n]) {
        PERM_CACHE[n] = getPermutations(Array.from({ length: n }, (_, i) => i));
    }
    return PERM_CACHE[n];
};

export const computeCombinations = (allMems, limit, sort, reqs, classSlots, jobName) => {
    const isPhysicalJob = PHYSICAL_JOBS.includes(jobName);
    const maxSlots = classSlots.length;
    const perms = getIndexPermutations(maxSlots);

    // 預先算好「第 i 張記憶體放進第 s 格」的得分。
    // 總分是各記憶體得分的加總，之後評估任何組合都只需查表相加。
    // 候選池依「單張最高得分」由高到低排序：搜尋會先試最強的組合、很快得到一個高門檻，
    // 之後大部分不可能進前 N 名的組合可以整串跳過（分支定界）。
    const scored = reduceMemoriesPool(allMems, classSlots, sort, reqs, limit, isPhysicalJob, jobName).map((mem, order) => {
        const slotScores = getSlotScores(mem, classSlots, sort, isPhysicalJob);
        return { mem, slotScores, best: Math.max(...slotScores), order };
    });
    scored.sort((a, b) => (b.best - a.best) || (a.order - b.order));

    const pool = scored.map(x => x.mem);
    const n = pool.length;
    const costs = pool.map(m => m.cost);
    const contrib = new Float64Array(n * maxSlots);
    const prefix = new Float64Array(n + 1); // prefix[i] = 前 i 張「單張最高得分」的總和
    scored.forEach((x, i) => {
        for (let s = 0; s < maxSlots; s++) contrib[i * maxSlots + s] = x.slotScores[s];
        prefix[i + 1] = prefix[i] + x.best;
    });

    // 必須滿足的特殊效果條件：每個條件 e 要求編成裡至少有 need[e] 張符合它的記憶體（保證張數，預設 1）。
    // 記錄每張記憶體符合哪些條件；一張記憶體同時符合好幾個條件時，每個條件各算 1 張。
    const need = reqs.map(getReqMin);
    const memEffectIdx = pool.map(m => {
        const idx = [];
        for (let e = 0; e < reqs.length; e++) {
            if (memoryMeetsRequirement(m, reqs[e], jobName)) idx.push(e);
        }
        return idx;
    });
    let maxEffectsPerMemory = 0;
    // suffix[e * (n + 1) + i] = 池中第 i 張（含）之後，符合條件 e 的記憶體張數
    const suffix = new Int32Array(reqs.length * (n + 1));
    for (let i = n - 1; i >= 0; i--) {
        for (let e = 0; e < reqs.length; e++) suffix[e * (n + 1) + i] = suffix[e * (n + 1) + i + 1];
        const idx = memEffectIdx[i];
        for (let k = 0; k < idx.length; k++) suffix[idx[k] * (n + 1) + i]++;
        if (idx.length > maxEffectsPerMemory) maxEffectsPerMemory = idx.length;
    }
    // 有任何一個條件在池內的符合張數不到保證張數，就不可能有合法編成
    for (let e = 0; e < reqs.length; e++) {
        if (suffix[e * (n + 1)] < need[e]) return [];
    }

    const have = new Int32Array(reqs.length); // 目前組合中，各條件已有幾張
    let unmet = reqs.length;                  // 還沒達到保證張數的條件數
    const addEffects = (i) => {
        const idx = memEffectIdx[i];
        for (let k = 0; k < idx.length; k++) {
            if (++have[idx[k]] === need[idx[k]]) unmet--;
        }
    };
    const removeEffects = (i) => {
        const idx = memEffectIdx[i];
        for (let k = 0; k < idx.length; k++) {
            if (have[idx[k]]-- === need[idx[k]]) unmet++;
        }
    };
    // 從 nextStart 之後、還有 slotsLeft 格可選時，是否還有機會補齊尚未達標的條件：
    // 每個缺口都要有足夠的後續記憶體可補，且缺口總數不超過「剩餘格數 × 單張最多符合的條件數」
    const canStillCover = (nextStart, slotsLeft) => {
        if (unmet === 0) return true;
        if (slotsLeft <= 0 || nextStart >= n) return false;
        let deficit = 0;
        for (let e = 0; e < reqs.length; e++) {
            const d = need[e] - have[e];
            if (d <= 0) continue;
            if (d > slotsLeft || suffix[e * (n + 1) + nextStart] < d) return false;
            deficit += d;
        }
        return deficit <= slotsLeft * maxEffectsPerMemory;
    };

    // 只保留前 N 名：分數高者優先、分數相同則 Cost 低者優先、再相同則先被搜尋到者優先
    const top = [];
    const comb = new Array(maxSlots);

    const consider = (score, cost, count, perm) => {
        if (top.length === TOP_RESULT_COUNT) {
            const last = top[TOP_RESULT_COUNT - 1];
            if (score < last.score || (score === last.score && cost >= last.cost)) return;
        }
        let pos = top.length;
        while (pos > 0) {
            const prev = top[pos - 1];
            if (prev.score > score || (prev.score === score && prev.cost <= cost)) break;
            pos--;
        }
        top.splice(pos, 0, { score, cost, members: comb.slice(0, count), perm });
        if (top.length > TOP_RESULT_COUNT) top.pop();
    };

    // 目前組合（comb 的前 count 張）：在所有擺位排列中找最高分
    const evaluateCurrent = (count, cost) => {
        if (unmet > 0) return;
        let bestScore = -1;
        let bestPerm = null;
        for (let p = 0; p < perms.length; p++) {
            const perm = perms[p];
            let s = 0;
            for (let slot = 0; slot < maxSlots; slot++) {
                const j = perm[slot]; // 這一格放第 j 張；j >= count 代表空格
                if (j < count) s += contrib[comb[j] * maxSlots + slot];
            }
            if (s > bestScore) {
                bestScore = s;
                bestPerm = perm;
            }
        }
        consider(bestScore, cost, count, bestPerm);
    };

    // 列舉「不超過格數、不超過 Cost 上限」的記憶體組合，每個組合最多評估一次。
    // 組合內的記憶體依池內順序（單張最強者在前）由小到大挑選。
    // 上界 = 已選記憶體的最高得分總和 + 剩餘格數能再拿到的最高得分。
    // 池已排序，所以越往後挑，上界只會越低；一旦上界輸給目前的第 N 名，後面全部不必再看。
    const search = (start, count, cost, chosenBest) => {
        const slotsLeft = maxSlots - count;
        for (let j = start; j < n; j++) {
            const newCost = cost + costs[j];
            if (top.length === TOP_RESULT_COUNT) {
                const last = top[TOP_RESULT_COUNT - 1];
                const bound = chosenBest + prefix[j + Math.min(slotsLeft, n - j)] - prefix[j];
                if (bound < last.score) break;
                // 分數頂多追平，而 Cost 已不比第 N 名低，不可能擠進榜
                if (bound === last.score && newCost >= last.cost) continue;
            }
            if (newCost > limit) continue;
            comb[count] = j;
            addEffects(j);
            evaluateCurrent(count + 1, newCost);
            if (count + 1 < maxSlots && canStillCover(j + 1, maxSlots - count - 1)) {
                search(j + 1, count + 1, newCost, chosenBest + (prefix[j + 1] - prefix[j]));
            }
            removeEffects(j);
        }
    };
    search(0, 0, 0, 0);

    // ★ 優先：組合內若有「★ 優先」記憶體，在「與最高分同分」的擺位中，挑一個把它放進 ★ 格的。
    // 若有好幾張符合，優先放「帶有所選 ★ 效果」的那張；其餘維持原本搜尋到的擺位。
    // 組合內沒有 ★ 優先記憶體時，直接沿用原本的擺位，結果與沒有這條規則時完全相同。
    const starIdx = getStarSlotIndex(classSlots);
    const chooseArrangement = (entry) => {
        const count = entry.members.length;
        const members = entry.members.map(j => pool[j]);
        if (!members.some(m => isStarPriorityMemory(m, classSlots))) return entry.perm;

        // 2 = ★ 格放了帶有所選 ★ 效果的記憶體；1 = 放了其他 ★ 優先記憶體；0 = 沒有
        const rank = (perm) => {
            const j = perm[starIdx];
            if (j >= count || !isStarPriorityMemory(members[j], classSlots)) return 0;
            return reqs.some(r => isStarEffect(r.kind) && memoryMeetsRequirement(members[j], r, jobName)) ? 2 : 1;
        };

        let bestPerm = entry.perm;
        let bestRank = rank(bestPerm);
        for (let p = 0; p < perms.length && bestRank < 2; p++) {
            const perm = perms[p];
            let s = 0;
            for (let slot = 0; slot < maxSlots; slot++) {
                const j = perm[slot];
                if (j < count) s += contrib[entry.members[j] * maxSlots + slot];
            }
            if (s !== entry.score) continue; // 只在同分的擺位之間選，不能犧牲分數
            const r = rank(perm);
            if (r > bestRank) { bestPerm = perm; bestRank = r; }
        }
        return bestPerm;
    };

    // 只對進榜的組合建立完整擺位與能力值
    return top.map(entry => {
        const arrangement = chooseArrangement(entry).map(j => (j < entry.members.length ? pool[entry.members[j]] : null));
        const evaluated = evaluatePlacement(arrangement, classSlots, sort, isPhysicalJob);
        return {
            placement: evaluated.placement,
            totalCost: entry.cost,
            stats: evaluated.stats,
            score: evaluated.score
        };
    });
};
