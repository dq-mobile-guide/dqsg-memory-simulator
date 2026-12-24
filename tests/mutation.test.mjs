// 檢驗測試本身有鑑別力：故意讓演算法「忽略保證張數」，窮舉比對應該抓得到差異
import { L, realMemories } from './load.mjs';
import fs from 'node:fs';
const { computeCombinations, memoryMeetsRequirement, JOB_CATEGORIES } = L;
const { memories: real } = realMemories();
const jobs = JOB_CATEGORIES.flatMap(c => c.jobs);
const job = jobs[0];
// 找一個符合張數 >= 3 的效果
const kinds = new Map();
real.forEach(m => L.getFx(m).forEach(f => kinds.set(f.kind, (kinds.get(f.kind) || 0) + 1)));
const kind = [...kinds.entries()].filter(([k, c]) => c >= 4)[0][0];
const strict = computeCombinations(real, 255, 'atk', [{ kind, thr: 0, min: 3 }], job.slots, job.name);
const loose = computeCombinations(real, 255, 'atk', [{ kind, thr: 0, min: 1 }], job.slots, job.name);
const cnt = (r) => r.placement.filter(p => p && memoryMeetsRequirement(p.memory, { kind, thr: 0 }, job.name)).length;
console.log('效果', kind, '符合張數', kinds.get(kind));
console.log('min=3 結果的符合張數:', strict.map(cnt).join(','), '分數:', strict.map(r => r.score).join(','));
console.log('min=1 結果的符合張數:', loose.map(cnt).join(','), '分數:', loose.map(r => r.score).join(','));
console.log('兩者前十名分數是否不同（應為不同，代表 min 真的改變了結果）:', JSON.stringify(strict.map(r=>r.score)) !== JSON.stringify(loose.map(r=>r.score)));
// 沒有任何條件：真實資料 3 格完整窮舉（確認窮舉路徑本身也走得通）
