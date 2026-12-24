// 「符合條件的效果」的純邏輯測試：顯示用的 findMatchingEffect 必須和演算法用的 memoryMeetsRequirement 完全一致。
import { L, realMemories } from './load.mjs';
const { findMatchingEffect, memoryMeetsRequirement, buildEffectCatalog, getFx, effectApplies, JOB_CATEGORIES, effectShortLabel, effectFullLabel, requirementLabel } = L;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FAIL:', msg); } };

const { memories } = realMemories();
const catalog = buildEffectCatalog(memories);
const jobNames = JOB_CATEGORIES.flatMap(c => c.jobs).map(j => j.name);
ok(memories.length > 100 && catalog.items.length > 20, `資料量不足：${memories.length} 張、${catalog.items.length} 種效果`);

// ---- 1. 所有 記憶體 × 效果種類 × 門檻 × 職業：兩個函式的結論一致 ----
let combos = 0, positives = 0, negatives = 0;
for (const job of jobNames) {
    for (const item of catalog.items) {
        const thrs = [0, ...item.values];
        for (const thr of thrs) {
            const req = { kind: item.kind, thr, min: 1 };
            for (const mem of memories) {
                const meets = memoryMeetsRequirement(mem, req, job);
                const fx = findMatchingEffect(mem, req, job);
                combos++;
                if (meets) positives++; else negatives++;
                if (meets !== (fx !== null)) { ok(false, `不一致：${mem.cName || mem.jpName} / ${item.kind} / ≥${thr} / ${job}：engine=${meets} display=${fx && fx.text}`); continue; }
                if (!fx) continue;
                // 回傳的效果必須真的屬於這張記憶體、種類相同、職業適用、數值達門檻，而且是同種類中最高的一條
                const all = getFx(mem);
                const inMem = all.includes(fx);
                const candidates = all.filter(f => f.kind === item.kind && effectApplies(f, job) && (thr === 0 || (f.value !== null && f.value >= thr)));
                const best = Math.max(...candidates.map(f => f.value === null ? -1 : f.value));
                if (!inMem || fx.kind !== item.kind || (fx.value === null ? -1 : fx.value) !== best) {
                    ok(false, `回傳的效果不對：${mem.cName || mem.jpName} / ${item.kind} / ≥${thr} / ${job}`);
                }
            }
        }
    }
}
ok(positives > 1000 && negatives > 1000, `兩種結果都要有足夠的樣本：符合 ${positives}、不符合 ${negatives}`);
ok(true, `一致性比對 ${combos} 組`);

// ---- 2. 限定職業的效果：不是該職業時不應被標示 ----
{
    const limited = [];
    for (const mem of memories) for (const f of getFx(mem)) if (f.limit && L.LIMIT_JOBS[f.limit]) limited.push({ mem, f });
    ok(limited.length > 0, '資料中應有限定職業的效果');
    for (const { mem, f } of limited.slice(0, 200)) {
        const own = L.LIMIT_JOBS[f.limit];
        const other = jobNames.find(j => j !== own);
        const req = { kind: f.kind, thr: 0, min: 1 };
        const atOwn = findMatchingEffect(mem, req, own);
        const atOther = findMatchingEffect(mem, req, other);
        ok(atOwn !== null, `${mem.cName || mem.jpName} 的 ${f.text} 在 ${own} 應標示`);
        // 同記憶體可能另有不限職業的同種效果，所以只檢查「回傳的不是被限定掉的那條」
        ok(atOther === null || effectApplies(atOther, other), `${mem.cName || mem.jpName} 在 ${other} 不應標示限定 ${own} 的 ${f.text}`);
    }
}

// ---- 3. 標籤：簡短標籤不含「屬性」、完整標籤含屬性；兩種語言都有字 ----
{
    const t = (k) => k; // 標籤函式只在少數情況查翻譯，這裡不需要真實字串
    for (const item of catalog.items) {
        for (const lang of ['zh-TW', 'ja']) {
            const s = effectShortLabel(item, lang, t);
            const f = effectFullLabel(item, lang, t);
            ok(typeof s === 'string' && s.length > 0, `簡短標籤不可為空：${item.kind}/${lang}`);
            ok(typeof f === 'string' && f.length >= s.length, `完整標籤不應比簡短標籤短：${item.kind}/${lang} 「${s}」「${f}」`);
        }
    }
    // 火屬性物理傷害：簡短標籤不帶屬性，完整標籤帶屬性
    const fire = catalog.items.find(i => /炎/.test(i.kind) && /物理/.test(i.kind));
    if (fire) {
        const s = effectShortLabel(fire, 'zh-TW', t), f = effectFullLabel(fire, 'zh-TW', t);
        ok(!/火|炎/.test(s) && /物理/.test(s), `火屬性物理的簡短標籤應只有傷害類型：「${s}」`);
        ok(/火/.test(f), `火屬性物理的完整標籤應含屬性：「${f}」`);
    } else {
        ok(false, '找不到炎屬性物理傷害的效果種類');
    }
    // requirementLabel 對沒收錄的種類不應丟例外
    ok(typeof requirementLabel({ kind: '不存在的種類', thr: 0, min: 1 }, catalog, 'zh-TW', t) === 'string', 'requirementLabel 對未知種類應回傳字串');
}

console.log(`effects.test: pass ${pass}, fail ${fail}`);
process.exit(fail ? 1 : 0);
