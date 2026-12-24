// 職業面板的純邏輯測試：條件比對（邊界、顏色、系統）、條件標籤合併、名單排序與 8 隻上限、資料本身的結構。
// 不含 React、不碰 DOM。各格「符合哪幾隻」對真實試算表的檢查在 jobpanel_data.test.mjs 另外做。
import { realMemories } from './load.mjs';
import { JOB_PANEL_JOBS, jobPanelByName } from '../src/data/job-panels.js';
import { JOB_PANEL_TREES } from '../src/data/job-panel-trees.js';
import { PANEL_CAP, listPanel, matchCond, matchPanel, mergeConds, systemOf } from '../src/logic/job-panel.js';
import { PANEL_ZH_TERMS, condLabel, panelEffectText } from '../src/logic/job-panel-text.js';
import { DICTIONARY } from '../src/i18n.js';
import { DEFAULT_JOB, JOB_CATEGORIES } from '../src/logic/jobs.js';
import { DEFAULT_JOB_PANEL_STATE, JOB_PANEL_MODES, clearJobPanelState, loadJobPanelState, sanitizeJobPanelState, saveJobPanelState } from '../src/data/job-panel-state.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FAIL:', msg); } };

let nextId = 1;
const mem = (o = {}) => ({
    id: nextId++, no: '001', jpName: 'テスト', cName: '', color: '黃色',
    cost: 10, hp: 10, atk: 10, matk: 10, heal: 10, def: 10, mdef: 10, dex: 10, effects: [],
    ...o
});
const withSystem = (system, o = {}) => mem({ ...o, extra: { System: system } });

// ---- 1. 單一條件：以上／以下含邊界
{
    const m = mem({ cost: 30, hp: 8 });
    ok(matchCond(m, ['cost', '>=', 30]) && !matchCond(m, ['cost', '>=', 31]), '以上：剛好等於成立、差 1 不成立');
    ok(matchCond(m, ['cost', '<=', 30]) && !matchCond(m, ['cost', '<=', 29]), '以下：剛好等於成立、差 1 不成立');
    ok(matchCond(m, ['hp', '<=', 8]) && matchCond(m, ['hp', '>=', 8]), '同一個值同時是上限與下限');
    ok(['hp', 'atk', 'matk', 'heal', 'def', 'dex'].every(k => matchCond(mem({ [k]: 12 }), [k, '>=', 12]) && !matchCond(mem({ [k]: 11 }), [k, '>=', 12])), '七個能力值鍵都對得到記憶體的欄位');
    ok(!matchCond(mem({ cost: 0 }), ['cost', '>=', 1]) && matchCond(mem({ heal: 0 }), ['heal', '<=', 1]), '空白的能力值（以 0 計）照 0 比');
    ok(!matchCond(mem({ cost: NaN }), ['cost', '<=', 99]) && !matchCond(mem({ cost: undefined }), ['cost', '>=', 0]) && !matchCond(null, ['cost', '>=', 0]), '沒有數值或沒有記憶體 → 不符合');
    ok(!matchCond(m, ['cost', '=', 30]) && !matchCond(m, ['cost', '>', 1]), '不認得的運算子 → 不符合（不亂猜）');
}

// ---- 2. 系統：System 在 memory.extra 裡，標頭寫法容錯，值照試算表字面
{
    ok(systemOf(withSystem('鳥系')) === '鳥系', 'systemOf 讀 extra.System');
    ok(systemOf(mem({ extra: { system: '鳥系' } })) === '鳥系' && systemOf(mem({ extra: { ' SYSTEM ': '鳥系' } })) === '鳥系', '標頭大小寫、前後空白不拘');
    ok(systemOf(mem()) === '' && systemOf(mem({ extra: { Rarity: 'めずらしい' } })) === '' && systemOf(null) === '', '沒有系統欄、沒填、沒有記憶體 → 空字串');
    ok(systemOf(mem({ extra: { Rarity: 'x', System: ' あくま系 ' } })) === 'あくま系', '前後空白去掉，其他欄位不干擾');
    const sys = (v) => matchCond(withSystem(v), ['system', '=', '???系']);
    ok(sys('???系'), '「???系」照字面比對');
    ok(sys('？？？系'), '全形問號的「？？？系」視為同一個值');
    ok(!sys('鳥系') && !sys('') && !sys('???'), '其他系統、空白、少一個字都不符合');
    ok(!matchCond(mem(), ['system', '=', '???系']), '沒有系統欄的記憶體不符合任何系統條件');
    ok(!matchCond(withSystem('鳥系'), ['system', '>=', '鳥系']), '系統只接受「=」');
    ok(matchCond(withSystem('スライム系'), ['system', '=', 'スライム系']) && !matchCond(withSystem('スライム'), ['system', '=', 'スライム系']), '系統要完全相同，不做部分比對');
}

// ---- 3. 整格比對：顏色 ＋ 全部條件
{
    const panel = { no: 6, color: '黃色', conds: [['cost', '>=', 25], ['system', '=', '鳥系'], ['cost', '<=', 30]] };
    const good = (o) => withSystem('鳥系', { color: '黃色', cost: 27, ...o });
    ok(matchPanel(good(), panel), '全部符合');
    ok(matchPanel(good({ cost: 25 }), panel) && matchPanel(good({ cost: 30 }), panel), '兩個邊界都含');
    ok(!matchPanel(good({ cost: 24 }), panel) && !matchPanel(good({ cost: 31 }), panel), '邊界外差 1 不符合');
    ok(!matchPanel(good({ color: '綠色' }), panel) && !matchPanel(good({ color: '彩色' }), panel), '顏色不同不符合（彩色也不收）');
    ok(!matchPanel(withSystem('あくま系', { cost: 27 }), panel), '系統不同不符合');
    ok(!matchPanel(null, panel) && !matchPanel(undefined, panel), '沒有記憶體不符合');
    ok(matchPanel(good(), { ...panel, conds: [] }) && !matchPanel(good({ color: '紅色' }), { ...panel, conds: [] }), '沒有條件時只看顏色');
    const tiered = { no: 1, color: '黃色', conds: [['cost', '>=', 10], ['cost', '>=', 30], ['cost', '>=', 50], ['cost', '>=', 70]] };
    ok(matchPanel(mem({ cost: 70 }), tiered) && !matchPanel(mem({ cost: 69 }), tiered), '逐級 Cost：全滿＝最嚴的一級（≥70）');
}

// ---- 4. 條件標籤：同一能力值合併、順序依第一次出現
{
    const j = (a) => JSON.stringify(a);
    ok(j(mergeConds([['cost', '>=', 10], ['cost', '>=', 30], ['cost', '>=', 50], ['cost', '>=', 70]])) === j([{ key: 'cost', min: 70, max: null }]), '逐級 Cost 合併成最嚴的 ≥70');
    ok(j(mergeConds([['cost', '>=', 25], ['system', '=', '鳥系'], ['cost', '<=', 30]])) === j([{ key: 'cost', min: 25, max: 30 }, { key: 'system', eq: '鳥系' }]), '上下限合併成區間，系統排在後面');
    ok(j(mergeConds([['cost', '<=', 85], ['cost', '>=', 70], ['system', '=', '鳥系']])) === j([{ key: 'cost', min: 70, max: 85 }, { key: 'system', eq: '鳥系' }]), '上限先出現也合併（位置取第一次出現）');
    ok(j(mergeConds([['system', '=', '???系'], ['def', '<=', 8]])) === j([{ key: 'system', eq: '???系' }, { key: 'def', min: null, max: 8 }]), '單一條件原樣保留');
    ok(j(mergeConds([['cost', '<=', 60], ['cost', '<=', 40]])) === j([{ key: 'cost', min: null, max: 40 }]), '兩個上限取較小');
    ok(mergeConds([]).length === 0, '沒有條件 → 空');

    // 合併後的意思不變：用各格資料與格點上的記憶體，比對「原條件全部成立」與「合併後的區間成立」
    const inMerged = (m, merged) => merged.every(c => c.key === 'system'
        ? systemOf(m) === c.eq
        : (c.min === null || m[c.key] >= c.min) && (c.max === null || m[c.key] <= c.max));
    const grid = [0, 1, 7, 8, 9, 10, 11, 12, 14, 15, 16, 19, 20, 21, 24, 25, 26, 29, 30, 31, 39, 40, 41, 44, 45, 46, 49, 50, 51, 54, 55, 59, 60, 61, 64, 65, 66, 69, 70, 71, 74, 75, 76, 84, 85, 86, 89, 90, 91, 99, 100, 101];
    let same = 0, checked = 0;
    JOB_PANEL_JOBS.forEach(job => job.panels.forEach(p => {
        const merged = mergeConds(p.conds);
        const sysVals = ['', ...new Set(p.conds.filter(c => c[0] === 'system').map(c => c[2]))];
        const keys = [...new Set(p.conds.filter(c => c[0] !== 'system').map(c => c[0]))];
        grid.forEach(v => sysVals.forEach(s => {
            const m = mem({ color: p.color, ...Object.fromEntries(keys.map(k => [k, v])), ...(s ? { extra: { System: s } } : {}) });
            checked++;
            if (matchPanel(m, p) === inMerged(m, merged)) same++;
        }));
    }));
    ok(checked > 5000 && same === checked, `合併前後的判斷一致（${same}/${checked}）`);
}

// ---- 5. 全部 9 職、每一格：邊界上剛好符合、差 1 就不符合（資料驅動，格子資料改了也會跟著驗）
{
    let panels = 0, boundary = 0;
    JOB_PANEL_JOBS.forEach(job => job.panels.forEach(p => {
        panels++;
        const merged = mergeConds(p.conds);
        const build = (pick) => {
            const o = { color: p.color };
            merged.forEach(c => { if (c.key === 'system') o.extra = { System: c.eq }; else o[c.key] = pick(c); });
            return mem(o);
        };
        const where = `${job.name} 面板${p.no}`;
        const atMin = build(c => (c.min !== null ? c.min : c.max));
        const atMax = build(c => (c.max !== null ? c.max : c.min));
        ok(matchPanel(atMin, p) && matchPanel(atMax, p), `${where}：下限與上限邊界都符合`);
        ok(!matchPanel(mem({ ...atMin, id: 0, color: p.color === '黃色' ? '綠色' : '黃色' }), p), `${where}：顏色不同不符合`);
        merged.forEach(c => {
            if (c.key === 'system') {
                ok(!matchPanel(mem({ ...atMin, id: 0, extra: { System: c.eq + 'x' } }), p) && !matchPanel(mem({ ...atMin, id: 0, extra: {} }), p), `${where}：系統 ${c.eq} 不符合`);
                return;
            }
            if (c.min !== null) { boundary++; ok(!matchPanel(mem({ ...atMin, id: 0, [c.key]: c.min - 1 }), p), `${where}：${c.key} 比下限 ${c.min} 少 1 不符合`); }
            if (c.max !== null) { boundary++; ok(!matchPanel(mem({ ...atMax, id: 0, [c.key]: c.max + 1 }), p), `${where}：${c.key} 比上限 ${c.max} 多 1 不符合`); }
        });
    }));
    ok(panels === 80, `9 職共 80 格（基本職 5×8 ＋ 上級職 4×10），實際 ${panels}`);
    ok(boundary >= 100, `邊界檢查筆數 ${boundary}`);
}

// ---- 6. 名單：持有在前、Cost 由低到高、Cost 相同照原順序；上限 8；僅限持有
{
    const panel = { no: 1, color: '黃色', conds: [['cost', '>=', 5]] };
    const mk = (cost, o) => mem({ cost, jpName: `c${cost}`, ...o });
    const a = mk(30), b = mk(10), c = mk(20), d = mk(10, { jpName: 'c10b' }), e = mk(50), other = mk(15, { color: '紅色' }), low = mk(4);
    const db = [a, b, c, d, e, other, low];
    const names = (r) => r.list.map(m => m.jpName).join();

    let r = listPanel(db, panel);
    ok(names(r) === 'c10,c10b,c20,c30,c50', '沒有持有：Cost 由低到高，同 Cost 照原順序');
    ok(r.matchCount === 5 && r.ownedCount === 0 && r.more === 0 && r.shown.length === 5, '沒有持有的計數');
    ok(!r.list.includes(other) && !r.list.includes(low), '不同顏色、條件不符的不在名單');

    const qty = new Map([[a.id, 1], [e.id, 3], [d.id, 2], [c.id, 0]]);
    r = listPanel(db, panel, { qtyById: qty });
    ok(names(r) === 'c10b,c30,c50,c10,c20', '持有的在前（各自 Cost 由低到高），未持有的接在後面；張數 0 算未持有');
    ok(r.ownedCount === 3 && r.matchCount === 5, '持有 3／符合 5');

    r = listPanel(db, panel, { qtyById: qty, onlyOwned: true });
    ok(names(r) === 'c10b,c30,c50' && r.ownedCount === 3 && r.matchCount === 5 && r.more === 0, '僅限持有：只列持有的；符合隻數仍是全部符合的');
    r = listPanel(db, panel, { qtyById: new Map(), onlyOwned: true });
    ok(r.list.length === 0 && r.shown.length === 0 && r.more === 0 && r.matchCount === 5, '僅限持有但一隻都沒有：空名單');
    ok(listPanel([], panel).matchCount === 0 && listPanel([], panel).list.length === 0, '沒有任何記憶體：空名單');

    // 上限
    ok(PANEL_CAP === 8, '每格最多列 8 隻');
    const many = (n) => Array.from({ length: n }, (_, i) => mk(5 + i));
    [[7, 0], [8, 0], [9, 1], [12, 4]].forEach(([n, more]) => {
        const rr = listPanel(many(n), panel);
        ok(rr.shown.length === Math.min(n, 8) && rr.more === more && rr.list.length === n, `符合 ${n} 隻：列 ${Math.min(n, 8)} 隻，「+N」＝${more}`);
    });
    // 持有的排在前面，所以 8 隻以外的才被收進 +N
    const pool = many(12);
    const own = new Map([[pool[11].id, 1], [pool[10].id, 1]]);
    r = listPanel(pool, panel, { qtyById: own });
    ok(r.shown[0] === pool[10] && r.shown[1] === pool[11] && r.shown.length === 8 && r.more === 4, '持有的一律排進前 8 隻（就算 Cost 最高）');
    // 僅限持有時，上限與「+N」只算持有的
    const ownNine = new Map(pool.slice(0, 9).map(m => [m.id, 1]));
    r = listPanel(pool, panel, { qtyById: ownNine, onlyOwned: true });
    ok(r.list.length === 9 && r.shown.length === 8 && r.more === 1 && r.ownedCount === 9 && r.matchCount === 12, '僅限持有：持有 9 隻 → 列 8 隻、+1（不把未持有的算進去）');
    const ownEight = new Map(pool.slice(0, 8).map(m => [m.id, 1]));
    r = listPanel(pool, panel, { qtyById: ownEight, onlyOwned: true });
    ok(r.shown.length === 8 && r.more === 0, '僅限持有：剛好 8 隻持有 → 沒有「+N」（符合 12 隻也一樣）');
    r = listPanel(pool, panel, { qtyById: ownEight });
    ok(r.shown.length === 8 && r.more === 4 && r.shown.every(m => ownEight.has(m.id)), '沒開僅限持有：同樣 8 隻持有 → 全部在前 8 隻，+4 是未持有的');
    // 不改動傳進來的清單
    const before = db.map(m => m.id).join();
    listPanel(db, panel, { qtyById: qty });
    ok(db.map(m => m.id).join() === before, '不改動傳入的記憶體清單順序');
}

// ---- 7. 對照試算表（凍結版）：系統欄真的讀得到，並用一格實際比對
{
    const { memories: db } = realMemories();
    const sys = db.map(systemOf);
    ok(sys.every(s => typeof s === 'string') && sys.filter(Boolean).length >= db.length * 0.9, '試算表的 System 欄讀得到（至少 9 成有值）');
    const first = db.find(m => m.jpName === 'はじまり');
    ok(first && systemOf(first) === '???系', '「はじまり」的系統是字面的「???系」');
    const paladin3 = jobPanelByName('聖騎士').panels.find(p => p.no === 3);
    const hit = listPanel(db, paladin3).list.map(m => m.jpName);
    ok(hit.includes('はじまり'), `聖騎士 面板3（黃、???系、DEF≤8）找得到「はじまり」：${hit.join('、')}`);
    ok(listPanel(db, paladin3).list.every(m => m.color === '黃色' && m.def <= 8 && systemOf(m) === '???系'), '名單裡每一隻都真的符合');
}

// ---- 8. 資料結構（資料檔與本邏輯接得上）
{
    ok(JOB_PANEL_JOBS.length === 9 && JOB_PANEL_JOBS.every(j => j.panels.length === (j.tree === 'base' ? 8 : 10)), '9 職：基本職 8 格、上級職 10 格');
    ok(JOB_PANEL_JOBS.every(j => j.panels.every(p => p.effects.length === p.conds.length)), '每格效果數＝條件數');
    ok(JOB_PANEL_JOBS.every(j => JOB_PANEL_TREES[j.tree].nodes.filter(n => n.type === 'memory').map(n => n.panel).sort((x, y) => x - y).join() === j.panels.map(p => p.no).join()), '每一格在樹上都有對應的記憶體節點');
    ok(jobPanelByName('戰士').panels.length === 8 && jobPanelByName('不存在') === null, '依名稱找職業');
}

// ---- 9. 頁面設定的儲存（職業、僅限持有、樹狀／列表）
{
    const KEY = 'dqsg-memory-simulator:jobpanel-v1';
    const fake = (initial = {}) => {
        const data = { ...initial };
        const ls = { data, failGet: false, failSet: false,
            getItem: (k) => { if (ls.failGet) throw new Error('blocked'); return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
            setItem: (k, v) => { if (ls.failSet) throw new Error('quota'); data[k] = String(v); },
            removeItem: (k) => { delete data[k]; } };
        Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true, writable: true });
        return ls;
    };
    const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    ok(eq(DEFAULT_JOB_PANEL_STATE, { job: DEFAULT_JOB.name, ownedOnly: false, mode: 'tree' }) && DEFAULT_JOB.name === '聖騎士', '預設：聖騎士、僅限持有關、樹狀');
    ok(JOB_PANEL_JOBS.every(j => JOB_CATEGORIES.some(c => c.jobs.some(x => x.name === j.name))) && JOB_CATEGORIES.flatMap(c => c.jobs).every(x => jobPanelByName(x.name)), '職業面板的 9 個職業名稱和編成頁的職業清單一一對得上（頁面用同一份選擇元件）');
    ok(eq(JOB_PANEL_MODES, ['tree', 'list']), '模式只有樹狀與列表');

    // 清洗：不認得的值退回預設，各欄位互不牽連
    ok(eq(sanitizeJobPanelState(null), DEFAULT_JOB_PANEL_STATE) && eq(sanitizeJobPanelState('x'), DEFAULT_JOB_PANEL_STATE) && eq(sanitizeJobPanelState(7), DEFAULT_JOB_PANEL_STATE) && eq(sanitizeJobPanelState([]), DEFAULT_JOB_PANEL_STATE), '壞資料（null、字串、數字、陣列）→ 預設');
    ok(eq(sanitizeJobPanelState({ v: 1, job: '賢者', ownedOnly: true, mode: 'list' }), { job: '賢者', ownedOnly: true, mode: 'list' }), '正常的紀錄原樣保留（多的 v 欄位不帶出來）');
    ok(eq(sanitizeJobPanelState({ job: '勇者', ownedOnly: true, mode: 'list' }), { job: '聖騎士', ownedOnly: true, mode: 'list' }), '職業不在清單裡 → 只有職業退回預設，其他照留');
    ok(eq(sanitizeJobPanelState({ job: '戰士', ownedOnly: 'true', mode: 'grid' }), { job: '戰士', ownedOnly: false, mode: 'tree' }), '僅限持有只認布林 true（字串 "true" 不算）、模式不認得 → 樹狀');
    ok(eq(sanitizeJobPanelState({ job: ['戰士'], ownedOnly: 1, mode: 3 }), DEFAULT_JOB_PANEL_STATE), '型別不對的欄位一律退回預設');
    ok(JOB_PANEL_JOBS.every(j => sanitizeJobPanelState({ job: j.name }).job === j.name), '9 個職業都能存、都能讀回');

    // 讀寫
    let ls = fake();
    ok(eq(loadJobPanelState(), DEFAULT_JOB_PANEL_STATE), '沒有紀錄 → 預設');
    saveJobPanelState({ job: '盜賊', ownedOnly: true, mode: 'list' });
    ok(JSON.parse(ls.data[KEY]).v === 1 && eq(loadJobPanelState(), { job: '盜賊', ownedOnly: true, mode: 'list' }), '存了再讀：原樣回來，並帶版本 v=1');
    saveJobPanelState({ job: '亂寫', ownedOnly: 'yes', mode: 'zzz' });
    ok(eq(loadJobPanelState(), DEFAULT_JOB_PANEL_STATE), '存的時候也清洗（壞值不會寫進去）');
    ls = fake({ [KEY]: '{壞掉的 JSON' });
    ok(eq(loadJobPanelState(), DEFAULT_JOB_PANEL_STATE), '紀錄不是合法 JSON → 預設');
    ls = fake({ [KEY]: JSON.stringify({ job: '魔法使', mode: 'list' }) });
    ok(eq(loadJobPanelState(), { job: '魔法使', ownedOnly: false, mode: 'list' }), '舊版／部分欄位的紀錄：缺的欄位用預設');
    // 無痕視窗、空間被封鎖
    ls = fake(); ls.failGet = true;
    ok(eq(loadJobPanelState(), DEFAULT_JOB_PANEL_STATE), '讀取丟錯（無痕／被封鎖）→ 預設，不丟錯');
    ls.failGet = false; ls.failSet = true;
    let threw = false; try { saveJobPanelState({ job: '戰士', ownedOnly: false, mode: 'tree' }); clearJobPanelState(); } catch (e) { threw = true; }
    ok(!threw, '寫入丟錯（空間滿或被封鎖）→ 靜默略過，不丟錯');
    // 清除
    ls = fake({ [KEY]: JSON.stringify({ v: 1, job: '戰士', ownedOnly: true, mode: 'list' }) });
    clearJobPanelState();
    ok(!(KEY in ls.data) && eq(loadJobPanelState(), DEFAULT_JOB_PANEL_STATE), '清除後回到預設');
    delete globalThis.localStorage;
}

// ---- 8. 卡片文字：效果（zh 翻譯、ja 原文）與條件標籤
{
    const allEffects = [...new Set(JOB_PANEL_JOBS.flatMap(j => j.panels.flatMap(p => p.effects)))];
    ok(allEffects.length === 44, `資料裡不重複的效果字串共 44 種（實際 ${allEffects.length}）`);
    ok(allEffects.every(e => panelEffectText(e, 'ja') === e), '日文：效果照遊戲原文，一個字都不動');
    const zh = allEffects.map(e => panelEffectText(e, 'zh-TW'));
    ok(zh.every(z => !/[ぁ-んァ-ヶ]/.test(z)), `繁中：每一種效果都翻乾淨，不留假名（${zh.filter(z => /[ぁ-んァ-ヶ]/.test(z)).join('、')}）`);
    ok(zh.every((z, i) => /[+]\d+%?$/.test(z) && z.endsWith(allEffects[i].slice(allEffects[i].lastIndexOf('+')))), '繁中：尾端的「+數字」「%」原樣保留');
    const T = (a, b) => ok(panelEffectText(a, 'zh-TW') === b, `繁中效果：${a} → ${b}（實際 ${panelEffectText(a, 'zh-TW')}）`);
    T('最大HP+9', '最大 HP+9'); T('かいふく魔力+9', '回復魔力+9'); T('こうげき魔力+9', '攻擊魔力+9'); T('呪文しゅび力+9', '魔法守備力+9');
    T('呪文封じ耐性+3%', '咒文封印耐性+3%'); T('呪文耐性+3%', '咒文耐性+3%'); T('必殺技呪文ダメージ+5%', '必殺技咒文傷害+5%');
    T('通常攻撃の速度+2%', '普通攻擊速度+2%'); T('全状態異常耐性+3%', '全狀態異常耐性+3%'); T('魔力の暴走率+3%', '魔力暴走率+3%'); T('会心率+2%', '會心率+2%');
    ok(panelEffectText('不認得的效果+1', 'zh-TW') === '不認得的效果+1' && panelEffectText(undefined, 'ja') === 'undefined', '不認得的詞原樣保留、不丟錯');
    ok(PANEL_ZH_TERMS.every(([from, to]) => from && to && from !== to), '對照表每一項都有字、且確實有改');

    // 條件標籤：用真實的 t（i18n 字典）
    const mk = (lang) => (key, ...args) => { const v = DICTIONARY[lang][key]; return typeof v === 'function' ? v(...args) : v; };
    const tz = mk('zh-TW'), tj = mk('ja');
    const L = (c) => [condLabel(c, tz, 'zh-TW'), condLabel(c, tj, 'ja')];
    let r = L({ key: 'cost', min: 70, max: null });
    ok(r[0] === 'Cost 70 以上' && r[1] === 'コスト70以上', `Cost 下限（zh：${r[0]}／ja：${r[1]}）`);
    r = L({ key: 'def', min: null, max: 100 });
    ok(r[0] === '守備力 100 以下' && r[1] === 'しゅび力100以下', `能力值上限（zh：${r[0]}／ja：${r[1]}）`);
    r = L({ key: 'hp', min: 25, max: 30 });
    ok(r[0] === '最大 HP 25～30' && r[1] === 'さいだいHP25～30', `區間（zh：${r[0]}／ja：${r[1]}）`);
    r = L({ key: 'system', eq: 'スライム系' });
    ok(r[0] === '史萊姆系' && r[1] === 'スライム系', `系統：zh 翻成中文、ja 照原文（zh：${r[0]}／ja：${r[1]}）`);
    r = L({ key: 'system', eq: '???系' });
    ok(r[0] === '???系' && r[1] === '???系', '系統占位值「???系」兩邊都照原文');
    // 七個能力值鍵都有名稱，且每格每個條件都產得出標籤（資料與字典沒有對不上的鍵）
    const keys = ['cost', 'hp', 'atk', 'matk', 'heal', 'def', 'dex'];
    ok(keys.every(k => L({ key: k, min: 1, max: null }).every(x => x && !x.includes('undefined'))), '七個能力值鍵的標籤都不出現 undefined');
    let allLabels = true, count = 0;
    JOB_PANEL_JOBS.forEach(j => j.panels.forEach(p => mergeConds(p.conds).forEach(c => { count++; if (L(c).some(x => !x || /undefined|NaN/.test(x))) allLabels = false; })));
    ok(allLabels && count > 100, `全部職業全部格子的條件（${count} 個）都產得出標籤`);
}

console.log(`pass ${pass}, fail ${fail}`);
process.exit(fail ? 1 : 0);
