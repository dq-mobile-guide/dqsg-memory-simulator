// 持有記憶體的純邏輯測試：持有紀錄（對名稱、每隻的張數上限、批次變更）、備份格式、頁面的分類／篩選（含收滿／未滿）／排序、
// CSV 新增欄位的收集與篩選區。不含 React、不碰 DOM。
import fs from 'node:fs';
import { L, realMemories } from './load.mjs';
import { DEFAULT_LIMIT, applyQtyChanges, cleanOwnedEntry, cleanOwnedList, listResolvedOwned, resolveOwnedQty, limitOf, sameEntries, totalQty } from '../src/data/owned.js';
import { buildBackup, parseBackup } from '../src/data/backup.js';
import { COLOR_ORDER, FULL_STATES, KNOWN_FACETS, MAX_QTY_CHIPS, buildFacets, countActiveFilters, facetLabelKey, facetValueZh, filterMemories, groupOf, isFull, orderFacetsForFilter, presentColors, qtyChipValues, sortMemories, splitByGroup } from '../src/logic/owned-view.js';
import { DEFAULT_OWNED_VIEW, OWNED_TABS, sanitizeOwnedView } from '../src/data/owned-view-state.js';
import { findMemoryByKey, memoryKey, resolveExcluded } from '../src/data/settings.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FAIL:', msg); } };

const { memories: db } = realMemories();
const byName = (n) => db.find(m => m.jpName === n);

// ---- 1. 分類：主線（001…）與活動（E-…）
{
    const main = db.filter(m => groupOf(m) === 'main');
    const event = db.filter(m => groupOf(m) === 'event');
    ok(main.length + event.length === db.length, '每隻都歸到主線或活動');
    ok(main.length === 65, `主線 65 隻，實際 ${main.length}`);
    ok(event.length === db.length - 65 && event.every(m => /^E/i.test(m.no)), '活動的編號都以 E 開頭');
    ok(groupOf({ no: '' }) === 'main' && groupOf({}) === 'main', '沒有編號的記憶體歸主線');
    ok(groupOf({ no: 'e-001' }) === 'event', '編號大小寫不拘');
}

// ---- 2. 持有紀錄：對回資料、預設上限 3（每隻可在試算表指定）、不合法的項目被捨棄
{
    ok(DEFAULT_LIMIT === 3, '預設張數上限 3');
    ok(limitOf({}) === 3 && limitOf(undefined) === 3 && limitOf({ limit: 5 }) === 5 && limitOf({ limit: 99 }) === 99, 'limitOf：沒有 limit ＝ 3，有就用它');
    ok([0, -1, 2.5, 100, '5', null, NaN].every(v => limitOf({ limit: v }) === 3), 'limitOf：不合法的 limit（0、負數、小數、超過 99、字串…）退回 3');
    ok(cleanOwnedEntry({ no: '002', name: 'スライム', qty: 2 }).qty === 2, '合法項目保留');
    ok(cleanOwnedEntry({ no: '002', name: 'スライム', qty: 9 }).qty === 9, '存檔時不依 3 張裁切（每隻的上限要對回資料才知道）');
    ok(cleanOwnedEntry({ no: '002', name: 'スライム', qty: 150 }).qty === 99, '只擋在全站最大的上限 99 張');
    ok(cleanOwnedEntry({ no: '002', name: 'スライム', qty: 0 }) === null, '0 張不存');
    ok(cleanOwnedEntry({ no: '002', name: 'スライム', qty: 1.5 }) === null, '小數張數不合法');
    ok(cleanOwnedEntry({ no: '002', name: '', qty: 1 }) === null, '空名稱不合法');
    ok(cleanOwnedEntry({ no: '002', name: 'x'.repeat(101), qty: 1 }) === null, '名稱過長不合法');
    ok(cleanOwnedEntry(null) === null && cleanOwnedEntry('x') === null, '非物件不合法');
    ok(cleanOwnedEntry({ no: '<b>', name: 'a', qty: 1 }).no === '', '不安全的編號被清成空字串');
    ok(cleanOwnedList('nope').length === 0, '非陣列回傳空清單');
    ok(cleanOwnedList(Array.from({ length: 1200 }, (_, i) => ({ no: '', name: `n${i}`, qty: 1 }))).length === 1000, '最多讀 1000 筆');
}

// ---- 3. 批次變更與對名稱
{
    const slime = byName('スライム'); const first = db[0]; const last = db[db.length - 1];
    let entries = [];
    entries = applyQtyChanges(entries, db, new Map([[slime.id, 2], [first.id, 1]]));
    let map = resolveOwnedQty(entries, db);
    ok(map.size === 2 && map.get(slime.id) === 2 && map.get(first.id) === 1, '設定兩隻持有');
    ok(entries.every((e, i, a) => i === 0 || db.find(m => m.jpName === a[i - 1].name).id <= db.find(m => m.jpName === e.name).id), '項目依試算表順序排列');
    ok(totalQty(map) === 3, '總張數 3');

    entries = applyQtyChanges(entries, db, new Map([[slime.id, 0]]));
    map = resolveOwnedQty(entries, db);
    ok(map.size === 1 && !map.has(slime.id), '張數設 0 就移除');

    entries = applyQtyChanges(entries, db, new Map([[last.id, 7]]));
    ok(resolveOwnedQty(entries, db).get(last.id) === 3, '批次變更也受預設 3 張上限限制');

    // 記憶體在試算表中被重排（id 位移）、改了編號：仍然對得回同一隻
    const shifted = db.map((m, i) => ({ ...m, id: i + 101 }));
    const m2 = resolveOwnedQty(entries, shifted);
    ok(m2.size === 2 && [...m2.keys()].every(id => id > 100), '資料列號位移後仍對得上');
    const renumbered = db.map(m => (m.jpName === 'スライム' ? { ...m, no: '999' } : m));
    ok(resolveOwnedQty(applyQtyChanges([], db, new Map([[slime.id, 2]])), renumbered).size === 1, '編號改了、名稱沒變，仍對得上');
    const renamed = db.map(m => (m.jpName === 'スライム' ? { ...m, jpName: 'ぷるぷるスライム' } : m));
    ok(resolveOwnedQty(applyQtyChanges([], db, new Map([[slime.id, 2]])), renamed).size === 1, '名稱改了、編號沒變，仍對得上');

    // 暫時對不到的項目不丟掉
    const stale = [{ no: 'Z-999', name: '不存在', qty: 2 }, ...entries];
    const kept = applyQtyChanges(stale, db, new Map([[first.id, 0]]));
    ok(kept.some(e => e.name === '不存在' && e.qty === 2), '對不到的項目保留在紀錄裡');
    ok(!listResolvedOwned(stale, db).some(e => e.name === '不存在'), '匯出只列對得上的項目');
    ok(resolveOwnedQty(stale, db).size === resolveOwnedQty(entries, db).size, '對不到的項目不算進持有數');

    // 備用資料（連線失敗時的 2 筆假資料）不會把真資料的紀錄改壞：沒有對到的項目維持不變
    const fake = [{ id: 1, no: '', jpName: 'フレイム', cost: 55, color: '紅色', effects: [] }];
    const before = [{ no: '010', name: 'ホイミスライム', qty: 2 }];
    ok(sameEntries(applyQtyChanges(before, fake, new Map()), before), '對不到時內容原封不動');

    ok(sameEntries([{ no: '1', name: 'a', qty: 1 }], [{ no: '1', name: 'a', qty: 1 }]) && !sameEntries([{ no: '1', name: 'a', qty: 1 }], [{ no: '1', name: 'a', qty: 2 }]), 'sameEntries');
    ok(memoryKey(slime).name === 'スライム' && findMemoryByKey({ no: slime.no, name: 'スライム' }, db).id === slime.id, 'findMemoryByKey');
    ok(resolveExcluded([{ no: slime.no, name: 'スライム' }, { no: 'zz', name: 'nope' }], db).length === 1, '排除清單對不到的項目捨棄');
}

// ---- 3b. 每隻自己的上限：實際張數依各隻上限壓住，存檔裡的原始張數保留
{
    const slime = byName('スライム'); const first = db[0];
    const lim = db.map(m => (m.id === slime.id ? { ...m, limit: 5 } : m.id === first.id ? { ...m, limit: 1 } : m));
    const entries = applyQtyChanges([], lim, new Map([[slime.id, 9], [first.id, 4]]));
    const map = resolveOwnedQty(entries, lim);
    ok(map.get(slime.id) === 5 && map.get(first.id) === 1, '各隻依自己的上限壓住（上限 5 的 9→5、上限 1 的 4→1）');
    ok(totalQty(map) === 6, '總張數用實際張數');

    // 存檔裡是 5 張，但目前的資料讀不到這隻的上限（備用資料、試算表暫時沒有「數量上限」欄）：畫面上算 3 張，存檔的 5 張不被改壞
    const stored = [{ no: slime.no, name: 'スライム', qty: 5 }];
    ok(resolveOwnedQty(stored, db).get(slime.id) === 3, '上限變回預設 3：實際張數 3（收滿）');
    ok(sameEntries(applyQtyChanges(stored, db, new Map()), stored), '只更新寫法時，存檔的 5 張原樣保留');
    ok(listResolvedOwned(stored, db)[0].qty === 5, '匯出備份也保留原始張數');
    ok(resolveOwnedQty(stored, lim).get(slime.id) === 5, '上限回到 5：5 張還在');
    ok(applyQtyChanges(stored, db, new Map([[first.id, 1]])).find(e => e.name === 'スライム').qty === 5, '改別隻時，這隻的原始張數不受影響');
    ok(applyQtyChanges(stored, db, new Map([[slime.id, 4]])).find(e => e.name === 'スライム').qty === 3, '改這一隻時才依目前的上限壓住');
    ok(applyQtyChanges(stored, db, new Map([[slime.id, 0]])).length === 0, '設 0 仍然移除');

    // isFull：持有張數達到上限＝收滿；沒持有的、還沒到上限的＝未滿
    const q = new Map([[slime.id, 5], [first.id, 1], [db[2].id, 2]]);
    ok(isFull(lim.find(m => m.id === slime.id), q) && isFull(lim.find(m => m.id === first.id), q), 'isFull：5/5、1/1 是收滿');
    ok(!isFull(db[2], q) && !isFull(db[3], q), 'isFull：2/3 與沒持有（0/3）是未滿');
    ok(isFull(db[2], new Map([[db[2].id, 3]])) && isFull(db[2], new Map([[db[2].id, 4]])), 'isFull：3/3 收滿，超過上限的存檔值也算收滿');
}

// ---- 4. 備份：匯出再匯入得到相同內容
{
    const slime = byName('スライム'); const first = db[0];
    const owned = listResolvedOwned(applyQtyChanges([], db, new Map([[slime.id, 3], [first.id, 1]])), db);
    const excluded = [memoryKey(db[5]), memoryKey(db[9])];
    const text = buildBackup({ job: '賢者', level: '40', manualCost: 255, excluded, owned });
    ok(!text.includes('\n') && text.length < 2000, '備份是單行文字');
    const r = parseBackup(text);
    ok(r.ok && r.data.job === '賢者' && r.data.level === '40' && r.data.manualCost === undefined, '職業與等級還原');
    ok(r.ok && sameEntries(r.data.owned, owned) && r.data.excluded.length === 2 && r.data.excluded[0].name === db[5].jpName, '持有與排除還原');

    // 等級：上級職到 60、基本職到 55；備份與紀錄收 1～60
    ok([56, 57, 58, 59, 60].map(lv => L.calculateCostByLevel(lv, true)).join() === '397,402,406,411,415', 'Lv56～60 的上級職 Cost');
    ok(L.calculateCostByLevel(55, true) === 393 && L.calculateCostByLevel(60, false) === 280 && L.calculateCostByLevel(61, true) === 415, '超過上限按上限算');
    const levelOf = (level) => parseBackup(buildBackup({ job: '聖騎士', level, excluded: [], owned: [] })).data.level;
    ok(levelOf('58') === '58' && levelOf('60') === '60' && levelOf('61') === undefined, '備份的等級 58、60 保留，61 不收');

    const manual = parseBackup(buildBackup({ job: '戰士', level: 'manual', manualCost: 321, excluded: [], owned: [] }));
    ok(manual.ok && manual.data.level === 'manual' && manual.data.manualCost === 321 && manual.data.owned.length === 0, '自訂 Cost 還原');

    ok(parseBackup('前面有說明\n```json\n' + text + '\n```\n後面也有').ok, '前後有多餘文字也能讀');
    ok(parseBackup('').reason === 'empty' && parseBackup('   ').reason === 'empty', '空白');
    ok(parseBackup('不是 JSON').reason === 'format' && parseBackup('{壞掉').reason === 'format', '格式錯誤');
    ok(parseBackup('[1,2,3]').reason === 'format', '陣列不是備份');
    ok(parseBackup('{"app":"other","v":1,"owned":[]}').reason === 'app', '別的工具的備份');
    ok(parseBackup(JSON.stringify({ app: 'dqsg-memory-simulator', v: 2, owned: [] })).reason === 'version', '較新版本的備份');
    ok(parseBackup(JSON.stringify({ app: 'dqsg-memory-simulator', v: 1 })).reason === 'nodata', '沒有任何可匯入的欄位');
    const dirty = parseBackup(JSON.stringify({ app: 'dqsg-memory-simulator', v: 1, job: '不存在的職業', level: '99', owned: [['001', 'はじまり', 5], ['', '', 1], ['x', 'y', 0], 'junk'], excluded: [['001', 'はじまり'], [1, 2]] }));
    ok(dirty.ok && dirty.data.job === undefined && dirty.data.level === undefined, '不合法的職業與等級被略過');
    ok(dirty.ok && dirty.data.owned.length === 1 && dirty.data.owned[0].qty === 5, '不合法的持有項目被略過，合法的張數照原樣保留（上限要對回資料才套用）');
    ok(parseBackup(JSON.stringify({ app: 'dqsg-memory-simulator', v: 1, owned: [['002', 'スライム', 500]] })).data.owned[0].qty === 99, '張數最多讀到 99');
    ok(dirty.ok && dirty.data.excluded.length === 1, '不合法的排除項目被略過');
    ok(parseBackup(JSON.stringify({ app: 'dqsg-memory-simulator', v: 1, owned: [{ no: '001', name: 'はじまり', qty: 2 }] })).data.owned[0].qty === 2, '物件寫法也能讀');
}

// ---- 5. 篩選與排序
{
    const slime = byName('スライム'); const first = db[0];
    const qtyById = new Map([[slime.id, 2], [first.id, 1]]);
    const main = db.filter(m => groupOf(m) === 'main');

    ok(filterMemories(main, {}, qtyById).length === main.length, '沒有條件＝全部');
    ok(filterMemories(main, { qtys: [0] }, qtyById).length === main.length - 2, '持有 0 張＝沒持有的');
    ok(filterMemories(main, { qtys: [1, 2] }, qtyById).length === 2, '持有 1、2 張可複選');
    ok(filterMemories(main, { qtys: [3] }, qtyById).length === 0, '沒有 3 張的');
    {
        // 收滿／未滿：持有張數達到該隻的上限＝收滿（預設上限 3；有 limit 的依 limit）
        const lim = main.map(m => (m.id === first.id ? { ...m, limit: 1 } : m));
        const q2 = new Map([[slime.id, 3], [first.id, 1], [main[2].id, 2]]);
        const ids = (list) => list.map(m => m.id).join();
        ok(ids(filterMemories(lim, { full: ['full'] }, q2)) === [first.id, slime.id].sort((a, b) => a - b).join(), '收滿：3/3 與 1/1（上限 1）');
        const notfull = filterMemories(lim, { full: ['notfull'] }, q2);
        ok(notfull.length === lim.length - 2 && notfull.some(m => m.id === main[2].id) && notfull.some(m => !q2.has(m.id)), '未滿：包含 2/3 與完全沒持有的');
        ok(filterMemories(lim, { full: ['full', 'notfull'] }, q2).length === lim.length, '兩個都選＝全部');
        ok(filterMemories(lim, { full: [] }, q2).length === lim.length, '都不選＝全部');
        ok(filterMemories(main, { full: ['full'] }, new Map([[first.id, 1]])).length === 0, '預設上限 3：1 張不算收滿');
        ok(ids(filterMemories(lim, { full: ['full'], qtys: [1] }, q2)) === String(first.id), '收滿與持有數量一起篩選（交集）');
        ok(filterMemories(lim, { full: ['full'], color: '黃色' }, q2).every(m => m.color === '黃色'), '收滿與顏色一起篩選');
        ok(FULL_STATES.join() === 'full,notfull', '收滿狀態只有 full、notfull 兩種');
    }
    ok(filterMemories(main, { qtys: [0, 1, 2, 3] }, qtyById).length === main.length, '全選＝全部');
    const yellow = filterMemories(main, { color: '黃色' }, qtyById);
    ok(yellow.length > 0 && yellow.every(m => m.color === '黃色'), '顏色篩選');
    ok(filterMemories(main, { color: '黃色', qtys: [1, 2] }, qtyById).every(m => m.color === '黃色' && qtyById.has(m.id)), '顏色與持有數量一起篩選');

    const asc = sortMemories(main, 'no', 'asc');
    ok(asc.every((m, i) => i === 0 || asc[i - 1].id < m.id), '預設依試算表順序（＝遊戲圖鑑順序）');
    const desc = sortMemories(main, 'no', 'desc');
    ok(desc[0].id === asc[asc.length - 1].id && desc[desc.length - 1].id === asc[0].id, '倒序整個反過來');
    const byCost = sortMemories(main, 'cost', 'asc');
    ok(byCost.every((m, i) => i === 0 || byCost[i - 1].cost <= m.cost), '依 Cost 正序');
    ok(byCost.every((m, i) => i === 0 || byCost[i - 1].cost !== m.cost || byCost[i - 1].id < m.id), 'Cost 相同時維持試算表順序');
    const costDesc = sortMemories(main, 'cost', 'desc');
    ok(costDesc.every((m, i) => i === 0 || costDesc[i - 1].cost >= m.cost), '依 Cost 倒序');
    const byColor = sortMemories(main, 'color', 'asc');
    const rank = (c) => COLOR_ORDER.indexOf(c);
    ok(byColor.every((m, i) => i === 0 || rank(byColor[i - 1].color) <= rank(m.color)), '依顏色排序（遊戲圖鑑的色塊順序）');
    ok(main.length === asc.length && sortMemories(main, 'no', 'asc') !== main, '排序不改動原陣列');

    const colors = presentColors(db);
    ok(colors.join() === '黃色,綠色,紫色,紅色,藍色', `圖鑑的 5 種顏色依色塊順序，實際 ${colors.join()}`);

    ok(countActiveFilters({}) === 0 && countActiveFilters({ qtys: [0, 1] }) === 1, '持有數量不論選幾個都算 1 項');
    ok(countActiveFilters({ qtys: [0], facets: { 系統: ['a'], 稀有度: [] } }) === 2, '有選值的新增欄位各算 1 項');
    ok(countActiveFilters({ full: ['full'] }) === 1 && countActiveFilters({ full: ['full', 'notfull'] }) === 1 && countActiveFilters({ full: [] }) === 0, '收滿狀態不論選幾個都算 1 項');
    ok(countActiveFilters({ qtys: [1], full: ['full'], facets: { 系統: ['a'] } }) === 3, '持有數量、收滿狀態、新增欄位各算 1 項');

    // 持有數量的按鈕：0 到「目前資料最高的上限」，最少 0～3、最多 0～10
    ok(qtyChipValues(db).join() === '0,1,2,3' && qtyChipValues([]).join() === '0,1,2,3', '預設 0～3 張');
    ok(qtyChipValues([{ ...db[0], limit: 1 }, db[1]]).join() === '0,1,2,3', '上限都不超過 3：仍是 0～3');
    ok(qtyChipValues([{ ...db[0], limit: 5 }, db[1]]).join() === '0,1,2,3,4,5', '有上限 5 的：多出 4、5');
    ok(qtyChipValues([{ ...db[0], limit: 99 }]).length === MAX_QTY_CHIPS + 1, '上限很高時按鈕最多到 10 張（其餘用收滿／未滿篩選）');
}

// ---- 6. CSV 新增欄位：收集、篩選區、排序、不影響計算
{
    const text = fs.readFileSync(new URL('./fixture.csv', import.meta.url), 'utf8');
    const full = L.buildMemoriesFromCSV(L.parseCSV(text));
    const allRows = L.parseCSV(text);
    // 沒有新增欄位的版本：把 System、Rarity 兩欄拿掉
    const dropCols = allRows[0].map((h, i) => (/^(system|rarity)$/i.test(h.trim()) ? i : -1)).filter(i => i !== -1);
    ok(dropCols.length === 2, '目前的試算表有 System、Rarity 兩個新增欄位');
    const rows = allRows.map(r => r.filter((_, i) => !dropCols.includes(i)));
    const plainCsv = rows.map(r => r.map(c => (/[",\n]/.test(c) ? `"${c}"` : c)).join(',')).join('\n');
    const base = L.buildMemoriesFromCSV(L.parseCSV(plainCsv)).memories;
    ok(base.every(m => !('extra' in m)), '沒有新增欄位時，記憶體裡不會多出 extra');
    ok(buildFacets(base).length === 0, '沒有新增欄位就沒有篩選區');

    // 目前試算表的 System（系統）與 Rarity（稀有度）
    {
        const mems = full.memories;
        ok(mems.length === 139 && full.issues.length === 0, `139 隻、沒有資料異常（${mems.length}、${full.issues.length}）`);
        ok(mems.every(m => m.extra && m.extra.System && m.extra.Rarity), '每隻都有 System 與 Rarity（標題尾端的空白會被去掉）');
        ok(Object.keys(mems[0].extra).join() === 'System,Rarity', `欄名是 System、Rarity，實際 ${Object.keys(mems[0].extra)}`);
        const f = buildFacets(mems);
        ok(f.map(x => x.name).join() === 'System,Rarity', `長出兩個篩選區，實際 ${f.map(x => x.name)}`);
        const sys = f[0].values; const rar = f[1].values;
        ok(sys.length === 14 && sys[sys.length - 1] === '???系' && sys.filter(v => /\?/.test(v)).length === 1, `系統 14 種，占位的「???系」排最後：${sys.join('、')}`);
        ok(sys[0] === 'スライム系', `其餘依第一次出現的順序：${sys[0]}`);
        ok(rar.join() === 'よくみかける,めずらしい,超めずらしい', `稀有度固定由常見到稀有：${rar.join('、')}`);
        ok(orderFacetsForFilter(f).map(x => x.name).join() === 'Rarity,System', `篩選面板裡稀有度排在系統前面：${orderFacetsForFilter(f).map(x => x.name)}`);
        ok(f.map(x => x.name).join() === 'System,Rarity', '不改變 buildFacets 本身（排序依據仍照試算表欄位順序）');
        ok(orderFacetsForFilter([]).length === 0 && orderFacetsForFilter([f[0]]).map(x => x.name).join() === 'System', '空清單、單一欄位照舊');
        const extra3 = [{ name: '家族', values: ['a', 'b'] }, { name: ' rarity ', values: ['x', 'y'] }, { name: 'System', values: ['s', 't'] }, { name: 'Memo', values: ['p', 'q'] }];
        ok(orderFacetsForFilter(extra3).map(x => x.name).join('|') === ' rarity |家族|System|Memo', '稀有度（欄名不分大小寫、忽略空白）排第一，其餘維持原本相對順序');
        // 繁中顯示：系統、稀有度的值翻成中文（試算表裡的原文不變，篩選與記錄仍用原文）
        const SYS_ZH = { 'スライム系': '史萊姆系', 'あくま系': '惡魔系', 'ゾンビ系': '殭屍系', 'むし系': '蟲系', 'けもの系': '獸系', 'みず系': '水系', 'エレメント系': '元素系', 'マシン系': '機械系', 'ドラゴン系': '龍系', '鳥系': '鳥系', '怪人系': '怪人系', '物質系': '物質系', '植物系': '植物系', '???系': '???系' };
        ok(sys.every(v => v in SYS_ZH), `系統值都在對照表裡，沒有漏的：${sys.filter(v => !(v in SYS_ZH)).join('、')}`);
        ok(sys.every(v => facetValueZh('System', v) === SYS_ZH[v]), `系統的繁中：${sys.map(v => facetValueZh('System', v)).join('、')}`);
        ok(facetValueZh('Rarity', 'よくみかける') === '常見' && facetValueZh('Rarity', 'めずらしい') === '稀有' && facetValueZh('Rarity', '超めずらしい') === '超稀有', '稀有度的繁中：常見、稀有、超稀有（超めずらしい 不會被拆成「超」＋めずらしい）');
        ok(facetValueZh(' rarity ', 'めずらしい') === '稀有' && facetValueZh('SYSTEM', 'ドラゴン系') === '龍系', '欄名不分大小寫、忽略前後空白');
        ok(facetValueZh('System', '新しい系') === '新しい系' && facetValueZh('Rarity', '？') === '？', '對照表沒有的值照原文顯示，不會消失');
        ok(facetValueZh('家族', 'スライム系') === 'スライム系' && facetValueZh('Other', 'めずらしい') === 'めずらしい', '不認得的欄位不翻譯');
        ok(facetLabelKey('System') === 'facetSystem' && facetLabelKey('Rarity ') === 'facetRarity' && facetLabelKey('rarity') === 'facetRarity', '認得的欄名（不分大小寫、忽略前後空白）有翻譯 key');
        ok(facetLabelKey('系統') === null && facetLabelKey('Memo') === null && Object.keys(KNOWN_FACETS).join() === 'system,rarity', '不認得的欄名照試算表的標題顯示');
        const byRarity = sortMemories(mems, 'Rarity', 'asc');
        const rank = (m) => rar.indexOf(m.extra.Rarity);
        ok(byRarity.every((m, i) => i === 0 || rank(byRarity[i - 1]) <= rank(m)), '依稀有度排序：常見 → 稀有 → 超稀有');
        ok(byRarity.every((m, i) => i === 0 || rank(byRarity[i - 1]) < rank(m) || byRarity[i - 1].id < m.id), '同稀有度維持試算表順序');
        const rev = sortMemories(mems, 'Rarity', 'desc');
        ok(rev[0].extra.Rarity === '超めずらしい' && rev[rev.length - 1].extra.Rarity === 'よくみかける', '倒序＝整個反過來');
        const bySys = sortMemories(mems, 'System', 'asc');
        const firstPh = bySys.findIndex(m => /\?/.test(m.extra.System));
        ok(firstPh !== -1 && bySys.slice(firstPh).every(m => /\?/.test(m.extra.System)) && bySys.slice(0, firstPh).every(m => !/\?/.test(m.extra.System)), '依系統排序：「???系」全部排在最後');
        const slimes = filterMemories(mems, { facets: { System: ['スライム系'] } }, new Map());
        ok(slimes.length === 9 && slimes.every(m => m.extra.System === 'スライム系'), 'System 篩選');
        const rare = filterMemories(mems, { facets: { Rarity: ['めずらしい', '超めずらしい'] } }, new Map());
        ok(rare.length === 15, `Rarity 可複選（めずらしい 8＋超めずらしい 7）：${rare.length}`);
        const job = L.JOB_CATEGORIES[1].jobs[0];
        const a = L.computeCombinations(mems.map(({ extra, ...m }) => m), 393, 'comprehensive', [], job.slots, job.name);
        const b = L.computeCombinations(mems, 393, 'comprehensive', [], job.slots, job.name);
        ok(a[0].score === b[0].score && a.length === b.length, '有 System／Rarity 時，推薦結果與沒有時相同');
    }

    // 試算表之後再新增別的欄位（欄名不是認得的）：原樣收進 extra、自動長出篩選區
    const header = [...rows[0], '系統', '稀有度', 'Memo'];
    const fam = ['史萊姆系', '龍系', '獸系'];
    const withExtra = [header, ...rows.slice(1).map((r, i) => [...r, i === 3 ? '' : fam[i % 3], i % 2 ? 'S' : 'A', i === 0 ? '備註' : ''])];
    const csv2 = withExtra.map(r => r.map(c => (/[",\n]/.test(c) ? `"${c}"` : c)).join(',')).join('\n');
    const res = L.buildMemoriesFromCSV(L.parseCSV(csv2));
    const mems = res.memories;
    const baseIssues = L.buildMemoriesFromCSV(L.parseCSV(plainCsv)).issues.filter(x => x.level === 'warn').length;
    ok(mems.length === base.length && res.issues.filter(x => x.level === 'warn').length === baseIssues, '新增欄位不影響其他欄位的解析與資料檢查');
    ok(mems.every((m, i) => m.jpName === base[i].jpName && m.cost === base[i].cost && m.atk === base[i].atk && m.color === base[i].color), '新增欄位不影響記憶體的既有資料');
    ok(mems[0].extra && mems[0].extra['系統'] === '史萊姆系' && mems[0].extra['稀有度'] === 'A' && mems[0].extra.Memo === '備註', '新增欄位原樣收進 extra');
    ok(mems[3].extra && !('系統' in mems[3].extra), '空白的格子不收');
    const facets = buildFacets(mems);
    ok(facets.length === 2 && facets.map(f => f.name).join() === '系統,稀有度', `只有值 2～40 種的欄位長出篩選區，實際 ${facets.map(f => f.name)}`);
    ok(facets[0].values.length === 3 && facets[1].values.join() === 'A,S', '篩選區的值');
    // 篩選面板的欄位順序：稀有度（認得的、只有三個選項）緊接在持有數量後面；不認得的欄位（「稀有度」是中文欄名，不算）照試算表順序
    ok(orderFacetsForFilter(facets).map(f => f.name).join() === '系統,稀有度', '欄名不是 Rarity 時不調整順序');
    const only = filterMemories(mems, { facets: { 系統: ['龍系'] } }, new Map());
    ok(only.length > 0 && only.every(m => m.extra['系統'] === '龍系'), '依新增欄位篩選');
    const two = filterMemories(mems, { facets: { 系統: ['龍系', '獸系'], 稀有度: ['S'] } }, new Map());
    ok(two.every(m => ['龍系', '獸系'].includes(m.extra['系統']) && m.extra['稀有度'] === 'S'), '新增欄位可複選、多個欄位同時篩選');
    const sorted = sortMemories(mems.filter(m => m.extra && m.extra['系統']), '系統', 'asc');
    ok(sorted.every((m, i) => i === 0 || String(sorted[i - 1].extra['系統']).localeCompare(m.extra['系統'], 'ja') <= 0), '依新增欄位排序');
    // 計算結果不受 extra 影響
    const job = L.JOB_CATEGORIES[1].jobs[0];
    const a = L.computeCombinations(base, 393, 'comprehensive', [], job.slots, job.name);
    const b = L.computeCombinations(mems, 393, 'comprehensive', [], job.slots, job.name);
    ok(a[0].score === b[0].score && a.length === b.length, '有新增欄位時，推薦結果與沒有時相同');
    // 值太多的欄位不拿來篩選
    const many = mems.map((m, i) => ({ ...m, extra: { ...(m.extra || {}), 編號別名: `n${i}` } }));
    ok(!buildFacets(many).some(f => f.name === '編號別名'), '值超過 40 種的欄位不長出篩選區');
}

// ---- 6b. CSV「數量上限」欄：空白＝預設 3、其他依欄位；不合法退回預設並提醒；不當成篩選用的新增欄位、不影響計算
{
    const text = fs.readFileSync(new URL('./fixture.csv', import.meta.url), 'utf8');
    const all = L.parseCSV(text);
    const csvOf = (rows) => rows.map(r => r.map(c => (/[",\n]/.test(c) ? `"${c}"` : c)).join(',')).join('\n');
    const plain = L.buildMemoriesFromCSV(L.parseCSV(text));
    ok(plain.memories.every(m => !('limit' in m)) && plain.issues.length === 0, '沒有數量上限欄：每隻都是預設（memory 上不帶 limit），沒有資料異常');

    const values = ['', '5', '1', '0', 'abc', '2.5', '100', '３', ' 4 ', '3', '99'];   // 第 0～10 列
    const withLimit = (header) => csvOf([[...all[0], header], ...all.slice(1).map((r, i) => [...r, values[i] === undefined ? '' : values[i]])]);
    const res = L.buildMemoriesFromCSV(L.parseCSV(withLimit('Limit')));
    const m = res.memories;
    ok(m.length === plain.memories.length, '多了數量上限欄不影響筆數');
    ok(!('limit' in m[0]) && limitOf(m[0]) === 3, '空白＝預設 3');
    ok(m[1].limit === 5 && m[2].limit === 1 && m[8].limit === 4 && m[10].limit === 99, '5、1、4（前後空白）、99 依欄位');
    ok(!('limit' in m[7]) && limitOf(m[7]) === 3, '全形「３」＝3＝預設，不另存');
    ok(!('limit' in m[9]) && limitOf(m[9]) === 3, '明寫 3＝預設，不另存');
    ok([3, 4, 5, 6].every(i => !('limit' in m[i])), '0、文字、小數、超過 99：退回預設 3');
    const warns = res.issues.filter(x => x.level === 'warn' && x.action === 'default');
    ok(warns.length === 4 && warns.every(x => x.kind === 'row' && /數量上限/.test(x.reason)), `4 列不合法的上限各有 1 則提醒：${warns.length}`);
    ok(warns.map(x => x.sheetRow).join() === '5,6,7,8', `提醒指出試算表的列號：${warns.map(x => x.sheetRow)}`);
    ok(res.issues.filter(x => x.action === 'skipped').length === 0, '不合法的上限不會讓整列被略過');
    ok(m.every(x => !x.extra || !('Limit' in x.extra)) && buildFacets(m).every(f => f.name !== 'Limit'), '數量上限不會被當成新增欄位（不進 extra、不長篩選區）');
    ok(m.every((x, i) => x.jpName === plain.memories[i].jpName && x.cost === plain.memories[i].cost && x.atk === plain.memories[i].atk), '不影響其他欄位的資料');

    for (const h of ['數量上限', '数量上限', 'limit', ' LIMIT ', 'max_qty', '持有上限']) {
        const r = L.buildMemoriesFromCSV(L.parseCSV(withLimit(h)));
        ok(r.memories[1].limit === 5 && r.memories.every(x => !x.extra || !(h.trim() in x.extra)), `欄名「${h}」也認得，也不進 extra`);
    }
    ok(buildFacets(L.buildMemoriesFromCSV(L.parseCSV(withLimit('Limits'))).memories).some(f => f.name === 'Limits'), '不認得的欄名（Limits）仍是一般的新增欄位');

    const job = L.JOB_CATEGORIES[1].jobs[0];
    const a = L.computeCombinations(plain.memories, 393, 'comprehensive', [], job.slots, job.name);
    const b = L.computeCombinations(m, 393, 'comprehensive', [], job.slots, job.name);
    ok(a[0].score === b[0].score && a.length === b.length, '有數量上限時，推薦結果與沒有時相同');
}

// ---- 「全部」分頁的主線／活動分區
{
    const all = sortMemories(db, 'no', 'asc');
    const asc = splitByGroup(all, 'asc');
    ok(asc.map(x => x.group).join() === 'main,event', '正序：主線在前、活動在後');
    ok(asc[0].items.length + asc[1].items.length === db.length && asc[0].items.every(m => groupOf(m) === 'main') && asc[1].items.every(m => groupOf(m) === 'event'), '各區只含自己的記憶體、沒有遺漏');
    ok(asc.flatMap(x => x.items).map(m => m.id).join() === all.map(m => m.id).join(), '正序時分區後的順序和原本的圖鑑編號順序相同');
    const descList = sortMemories(db, 'no', 'desc');
    const desc = splitByGroup(descList, 'desc');
    ok(desc.map(x => x.group).join() === 'event,main', '倒序：活動在前、主線在後');
    ok(desc.flatMap(x => x.items).map(m => m.id).join() === descList.map(m => m.id).join(), '倒序時分區後的順序和原本的倒序相同');
    // 資料裡主線與活動交錯時也各自連在一起
    const mixed = [db[0], db[db.length - 1], db[1], db[db.length - 2]];
    const sp = splitByGroup(mixed, 'asc');
    ok(sp.length === 2 && sp[0].items.map(m => m.id).join() === [db[0].id, db[1].id].join() && sp[1].items.map(m => m.id).join() === [db[db.length - 1].id, db[db.length - 2].id].join(), '交錯的資料：同一區連在一起、區內保持原順序');
    ok(splitByGroup(db.filter(m => groupOf(m) === 'event'), 'asc').map(x => x.group).join() === 'event' && splitByGroup([], 'asc').length === 0, '沒有符合的區不列出、空清單回傳空');
}

// ---- 持有頁上次停留的分頁與排序（記憶的內容與驗證）
{
    ok(JSON.stringify(DEFAULT_OWNED_VIEW) === JSON.stringify({ tab: 'all', sortKey: 'no', dir: 'asc' }), '第一次使用的預設：全部、圖鑑編號、正序');
    ok(OWNED_TABS.join() === 'all,main,event', '分頁依序是全部、主線、活動');
    ok(JSON.stringify(sanitizeOwnedView({ v: 1, tab: 'event', sortKey: 'cost', dir: 'desc' })) === JSON.stringify({ tab: 'event', sortKey: 'cost', dir: 'desc' }), '正常的紀錄原樣保留（多的 v 欄位不帶出來）');
    ok(JSON.stringify(sanitizeOwnedView({ tab: 'zzz', sortKey: '', dir: 'up' })) === JSON.stringify(DEFAULT_OWNED_VIEW), '不認得的值全部退回預設');
    ok(JSON.stringify(sanitizeOwnedView({ tab: 'main' })) === JSON.stringify({ tab: 'main', sortKey: 'no', dir: 'asc' }), '只有部分欄位：缺的用預設');
    ok(['Rarity', '系統', '階級'].every(k => sanitizeOwnedView({ sortKey: k }).sortKey === k), '試算表新增欄位的名稱可以當排序依據');
    ok(sanitizeOwnedView({ sortKey: 'x'.repeat(41) }).sortKey === 'no' && sanitizeOwnedView({ sortKey: 5 }).sortKey === 'no', '太長或不是字串的排序依據退回預設');
    ok([null, undefined, 'abc', 42, []].every(v => JSON.stringify(sanitizeOwnedView(v)) === JSON.stringify(DEFAULT_OWNED_VIEW)), '壞掉的整份紀錄退回預設');
    ok(sanitizeOwnedView({ tab: '__proto__', dir: 'constructor' }).tab === 'all', '奇怪的字串不會被當成分頁');
}

console.log(`pass ${pass}, fail ${fail}`);
process.exit(fail ? 1 : 0);
