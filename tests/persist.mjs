// 本機紀錄（職業、等級、排除記憶體）的瀏覽器測試：同一個 context 內重新載入頁面，驗證還原與容錯。
import fs from 'node:fs';
import { newPage, noOverflow, browser, ok, counters, L, ROOT, clickJob, jobPressed, idle, toggleConditions } from './harness.mjs';
import { realMemories } from './load.mjs';

const KEY = 'dqsg-memory-simulator:settings-v1';
const CACHE_KEY = 'dqsg-memories-cache-v1';
const csv = fs.readFileSync(ROOT + 'tests/fixture.csv', 'utf8');
const { memories: real } = realMemories();

const settle = (page) => idle(page);
const jobOf = (name) => L.JOB_CATEGORIES.flatMap(c => c.jobs).find(j => j.name === name);
const costFor = (jobName, lv) => {
    const adv = L.JOB_CATEGORIES.find(c => c.jobs.some(j => j.name === jobName)).category === '上級職';
    if (!adv) return lv * 5 + 5;
    const d = lv - 1;
    return 150 + Math.floor(d / 2) * 9 + (d % 2) * 4;
};
// 引擎算出的第一名（記憶體 id 陣列）
const topIdsOf = (db, jobName, lv, sort) => {
    const job = jobOf(jobName);
    const res = L.computeCombinations(db, costFor(jobName, lv), sort || job.recommendedSort, [], job.slots, jobName);
    return res[0].placement.filter(Boolean).map(sl => sl.memory.id);
};
const firstCardIds = (page) => page.locator('article').first().locator('button[data-portrait-exclude]').evaluateAll(els => els.map(e => Number(e.dataset.portraitExclude)));
// 把解析後的列重新輸出成 CSV（有換行、逗號、引號的儲存格會加引號）
const toCsv = (rows) => rows.map(r => r.map(c => /[",\n\r]/.test(c) ? '"' + String(c).replace(/"/g, '""') + '"' : c).join(',')).join('\n') + '\n';
const reload = async (page) => {
    await page.reload();
    await page.waitForFunction(() => document.querySelector('[data-ref-bar], button[aria-controls="effects-panel"]')); // 手機版的條件面板在抽屜裡（開了才有特殊效果鈕），所以也認凍結列
    await page.waitForSelector('[data-portrait-strip]');
    await idle(page); // 背景更新資料與重算
};
const stored = (page) => page.evaluate((k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return 'ERR'; } }, KEY);
const setStored = (page, v) => page.evaluate(([k, v]) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)), [KEY, v]);
const chipText = async (page) => (await page.locator('[data-ref-chip="ex"]').count()) ? (await page.locator('[data-ref-chip="ex"]').innerText()).trim() : null;
const jobSelected = (page, name) => page.getByRole('button', { name, exact: true }).getAttribute('aria-pressed');
const levelValue = (page) => page.locator('#cost-level').inputValue();
const sig = (page) => page.evaluate(() => Array.from(document.querySelectorAll('article')).map(c => Array.from(c.querySelectorAll('button[data-portrait-exclude]')).map(b => b.dataset.portraitExclude).join(',')).join('|'));
const resultJob = (page) => page.evaluate(() => document.querySelector('[data-ref-chip="job"]')?.textContent || '');
const openSettings = async (page, vw) => { if (vw < 1024) { await toggleConditions(page); await idle(page); } };
const closeSettings = async (page, vw) => { if (vw < 1024) { await toggleConditions(page); await idle(page); } };
const excludeAt = async (page, slot, card = 0) => {
    const btn = page.locator('article').nth(card).locator(`[data-portrait-slot="${slot}"] button[data-portrait-exclude]`);
    const id = await btn.getAttribute('data-portrait-exclude');
    await btn.click();
    const name = await page.locator('[data-exclude-dialog-name]').innerText();
    await page.locator('[data-exclude-confirm]').click();
    await settle(page);
    return { id: Number(id), name };
};
const excludedNames = async (page) => {
    if (await page.locator('[role="dialog"]#settings-panel').count() > 0) await toggleConditions(page); // 手機版條件抽屜開著會擋住凍結列，先關掉
    await page.locator('[data-ref-chip="ex"]').click();
    const names = await page.locator('[data-pop-excluded-name]').allInnerTexts();
    await page.keyboard.press('Escape');
    return names.map(s => s.trim());
};

// 設定面板按鈕的 aria-pressed 是否存在要先確認；沒有的話改用 class 判斷
{
    const { page } = await newPage({ width: 1280, height: 900 });
    const v = await jobSelected(page, '聖騎士');
    ok(v !== null, '職業按鈕應有 aria-pressed（測試前提）');
    await page.context().close();
}

// ======================== A. 沒有紀錄：全是預設值，也不會報錯 ========================
for (const [vw, vh] of [[390, 844], [1280, 900]]) {
    const tag = `A 預設 ${vw}px`;
    const { page, errors } = await newPage({ width: vw, height: vh });
    await openSettings(page, vw);
    ok(await jobSelected(page, '聖騎士') === 'true', `${tag}：預設職業聖騎士`);
    ok(await levelValue(page) === '60', `${tag}：預設等級 60`);
    ok(await chipText(page) === null, `${tag}：沒有排除標籤`);
    const s = await stored(page);
    ok(s && s.v === 1 && s.job === '聖騎士' && s.level === '60' && Array.isArray(s.excluded) && s.excluded.length === 0, `${tag}：載入後會寫入預設紀錄 ${JSON.stringify(s)}`);
    ok(!('manualCost' in s), `${tag}：非手動時不存手動 Cost`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== B. 職業、等級、排除：重新載入後還原；其他設定回到預設 ========================
for (const [vw, vh, locale] of [[390, 844, 'zh-TW'], [1280, 900, 'zh-TW'], [390, 844, 'ja-JP'], [1280, 900, 'ja-JP']]) {
    const tag = `B 還原 ${vw}px ${locale}`;
    const ja = locale.startsWith('ja');
    const { page, errors } = await newPage({ width: vw, height: vh }, { locale });
    await openSettings(page, vw);
    const jobLabel = ja ? '戦士' : '戰士';
    await clickJob(page, jobLabel);
    await page.locator('#cost-level').selectOption('40');
    // 改變其他設定：排序、顯示方式、完整細節
    await page.click('#sort-by'); await page.click('li[data-value="atk"]'); await idle(page);
    await closeSettings(page, vw);
    await page.locator('[data-view-mode="top3"]').click(); await settle(page);
    const sigBefore = await sig(page);
    const ex1 = await excludeAt(page, 0, 0);
    // 展開 top3 後的卡片沒有頭像按鈕？切回簡潔模式再排除第二張
    await page.locator('[data-view-mode="compact"]').click(); await settle(page);
    const ex2 = await excludeAt(page, 1, 0);
    const sigAfter = await sig(page);
    ok(sigBefore !== sigAfter, `${tag}：排除後結果有變`);
    const names = await excludedNames(page);
    ok(names.length === 2, `${tag}：排除了 2 張 ${names}`);
    const s = await stored(page);
    ok(s.job === '戰士' && s.level === '40' && s.excluded.length === 2, `${tag}：已寫入紀錄 ${JSON.stringify(s)}`);
    ok(s.excluded.every(e => typeof e.name === 'string' && typeof e.no === 'string'), `${tag}：排除清單存的是編號與名稱`);
    ok(!('sortBy' in s) && !('viewMode' in s) && !('requirements' in s), `${tag}：不存其他設定`);

    await reload(page);
    await openSettings(page, vw);
    ok(await jobSelected(page, jobLabel) === 'true', `${tag}：重新載入後職業是戰士`);
    ok(await levelValue(page) === '40', `${tag}：重新載入後等級是 40`);
    ok(await chipText(page) === (ja ? '除外メモリ 2' : '排除記憶體 2'), `${tag}：排除標籤 ${await chipText(page)}`);
    const names2 = await excludedNames(page);
    ok(JSON.stringify([...names2].sort()) === JSON.stringify([...names].sort()), `${tag}：排除的是同兩張 ${names2} vs ${names}`);
    // 其他設定回預設：排序是戰士的推薦排序（不是 atk 以外的記錄）、簡潔模式
    ok(await page.locator('article[data-card-compact="true"]').count() === 10, `${tag}：顯示方式回到簡潔`);
    ok(await page.locator('[data-view-mode="compact"]').getAttribute('aria-pressed') === 'true', `${tag}：簡潔按鈕為選取`);
    const recSort = L.JOB_CATEGORIES.flatMap(c => c.jobs).find(j => j.name === '戰士').recommendedSort;
    await openSettings(page, vw); // 手機版：排序選單在條件抽屜裡
    const sortText = await page.locator('#sort-by').innerText();
    await page.click('#sort-by');
    const pressed = await page.locator(`li[data-value="${recSort}"]`).getAttribute('aria-selected');
    await page.keyboard.press('Escape');
    if (vw < 1024) ok(await page.locator('[role="dialog"]#settings-panel').count() === 1 && await page.locator('#sort-by-list').count() === 0, `${tag}：下拉選單展開時按 Esc 只關選單、抽屜還在`);
    await closeSettings(page, vw);
    ok(pressed === 'true', `${tag}：排序回到職業推薦排序「${recSort}」（目前顯示 ${sortText}）`);
    const wantTop = topIdsOf(real.filter(m => m.id !== ex1.id && m.id !== ex2.id), '戰士', 40);
    ok(JSON.stringify(await firstCardIds(page)) === JSON.stringify(wantTop), `${tag}：還原後 #1 與引擎（戰士、Lv40、預設排序、排除 2 張）一致 ${await firstCardIds(page)} vs ${wantTop}`);
    ok(await noOverflow(page), `${tag}：不應橫向捲動`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== C. 還原的排除清單確實排除了那兩張，而且不會又出現在結果裡 ========================
{
    const { page, errors } = await newPage({ width: 390, height: 844 });
    const a = await excludeAt(page, 0), b = await excludeAt(page, 1);
    await reload(page);
    const ids = await page.evaluate(() => Array.from(document.querySelectorAll('article button[data-portrait-exclude]')).map(x => Number(x.dataset.portraitExclude)));
    ok(!ids.includes(a.id) && !ids.includes(b.id), `C：還原後結果中不應出現被排除的 ${a.id}、${b.id}`);
    // 與直接以引擎計算（排除這兩張）的第一名一致
    const topIds = topIdsOf(real.filter(m => m.id !== a.id && m.id !== b.id), '聖騎士', 60);
    const firstCard = await firstCardIds(page);
    ok(JSON.stringify(firstCard) === JSON.stringify(topIds), `C：還原後 #1 與引擎一致 ${firstCard} vs ${topIds}`);
    // 忽略排除是設定頁裡的開關，會被記住（避免每次開啟都像設定被重置）
    await page.locator('[data-ref-chip="ex"]').click();
    await page.locator('[data-ignore-switch]').click();
    await settle(page);
    await page.keyboard.press('Escape');
    ok(await page.locator('[data-ref-chip="ex"]').getAttribute('data-ignoring') === 'true', 'C：已切到忽略排除');
    ok((await stored(page)).ignoreExcluded === true, 'C：紀錄裡有「忽略排除」狀態');
    await reload(page);
    ok(await page.locator('[data-ref-chip="ex"]').getAttribute('data-ignoring') === 'true', 'C：重新載入後仍維持忽略排除');
    ok(await chipText(page) === '已忽略排除 2', 'C：清單仍有 2 張 ' + await chipText(page));
    const ignoringIds = await page.evaluate(() => Array.from(document.querySelectorAll('article button[data-portrait-exclude]')).map(x => Number(x.dataset.portraitExclude)));
    ok(ignoringIds.length > 0, 'C：忽略排除時仍有結果');
    // 關掉忽略後再重載：回到有排除的狀態
    await page.locator('[data-ref-chip="ex"]').click();
    await page.locator('[data-ignore-switch]').click();
    await settle(page);
    await page.keyboard.press('Escape');
    await reload(page);
    ok(await page.locator('[data-ref-chip="ex"]').getAttribute('data-ignoring') === 'false', 'C：關掉忽略後重新載入不再忽略');
    ok(await chipText(page) === '排除記憶體 2', 'C：關掉忽略後清單仍有 2 張 ' + await chipText(page));
    // 恢復全部後再重載：清單是空的
    await page.locator('[data-ref-chip="ex"]').click();
    await page.locator('[data-restore-all]').click();
    await settle(page);
    ok((await stored(page)).excluded.length === 0, 'C：全部恢復後紀錄的排除清單清空');
    await reload(page);
    ok(await chipText(page) === null, 'C：重新載入後沒有排除標籤');
    // 只恢復一張
    const a2 = await excludeAt(page, 0), b2 = await excludeAt(page, 1);
    await page.locator('[data-ref-chip="ex"]').click();
    await page.locator(`[data-restore-memory="${a2.id}"]`).click();
    await settle(page);
    await page.keyboard.press('Escape');
    const s = await stored(page);
    ok(s.excluded.length === 1 && s.excluded[0].name === real.find(m => m.id === b2.id).jpName, `C：恢復一張後只剩另一張 ${JSON.stringify(s.excluded)}`);
    ok(errors.length === 0, `C：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== D. 手動 Cost：記下數值；壞掉的手動值回到預設 60 ========================
{
    const { page, errors } = await newPage({ width: 1280, height: 900 });
    await page.locator('#cost-level').selectOption('manual');
    await page.locator('#cost-manual').fill('180');
    await settle(page);
    const s = await stored(page);
    ok(s.level === 'manual' && s.manualCost === 180, `D：手動 Cost 寫入 ${JSON.stringify(s)}`);
    await reload(page);
    ok(await levelValue(page) === 'manual' && await page.locator('#cost-manual').inputValue() === '180', 'D：重新載入後還原手動 Cost 180');
    // 切回自動等級後不再保存手動值
    await page.locator('#cost-level').selectOption('30');
    await settle(page);
    ok(!('manualCost' in (await stored(page))), 'D：改回自動等級後紀錄不含手動 Cost');
    // 手動但沒有合法數值 → 等級回預設（用上級職才分得出 60 與 55）
    for (const bad of [{ level: 'manual' }, { level: 'manual', manualCost: 0 }, { level: 'manual', manualCost: 1000 }, { level: 'manual', manualCost: '180' }, { level: 'manual', manualCost: 12.5 }]) {
        await setStored(page, { v: 1, job: '聖騎士', ...bad, excluded: [] });
        await reload(page);
        ok(await levelValue(page) === '60', `D：壞手動值 ${JSON.stringify(bad)} 應回到 60，實際 ${await levelValue(page)}`);
        ok(await jobSelected(page, '聖騎士') === 'true', `D：壞等級不影響職業 ${JSON.stringify(bad)}`);
    }
    ok(errors.length === 0, `D：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== E. 損毀 / 不合法的紀錄：逐項回預設，不報錯 ========================
{
    const { page, errors } = await newPage({ width: 1280, height: 900 });
    const cases = [
        ['不是 JSON', '{not json', '聖騎士', '60', null],
        ['null', 'null', '聖騎士', '60', null],
        ['陣列', '[1,2,3]', '聖騎士', '60', null],
        ['數字', '42', '聖騎士', '60', null],
        ['空物件', '{}', '聖騎士', '60', null],
        ['未知職業', { job: '不存在的職業', level: '30', excluded: [] }, '聖騎士', '30', null],
        ['職業不是字串', { job: 123, level: '30', excluded: [] }, '聖騎士', '30', null],
        ['等級超出範圍 61', { job: '聖騎士', level: '61', excluded: [] }, '聖騎士', '60', null],
        ['等級 0', { job: '聖騎士', level: '0', excluded: [] }, '聖騎士', '60', null],
        ['等級負數', { job: '聖騎士', level: '-5', excluded: [] }, '聖騎士', '60', null],
        ['等級非數字', { job: '聖騎士', level: 'abc', excluded: [] }, '聖騎士', '60', null],
        ['等級小數', { job: '聖騎士', level: '30.5', excluded: [] }, '聖騎士', '60', null],
        ['等級前導零', { job: '聖騎士', level: '030', excluded: [] }, '聖騎士', '60', null],
        ['等級為數字型', { job: '戰士', level: 30, excluded: [] }, '戰士', '30', null],
        ['排除不是陣列', { job: '戰士', level: '30', excluded: 'x' }, '戰士', '30', null],
        ['排除項目壞掉', { job: '戰士', level: '30', excluded: [null, 5, 'a', {}, { name: 5 }, { name: '' }, { no: 3 }] }, '戰士', '30', null],
        ['排除找不到的名稱', { job: '戰士', level: '30', excluded: [{ no: '999', name: '不存在的記憶體' }] }, '戰士', '30', null],
    ];
    for (const [label, val, job, level, chip] of cases) {
        await setStored(page, val);
        await reload(page);
        ok(await jobSelected(page, job) === 'true', `E ${label}：職業應為 ${job}`);
        ok(await levelValue(page) === level, `E ${label}：等級應為 ${level}，實際 ${await levelValue(page)}`);
        ok(await chipText(page) === chip, `E ${label}：排除標籤應為 ${chip}，實際 ${await chipText(page)}`);
        ok(await page.locator('article').count() === 10, `E ${label}：仍顯示 10 組結果`);
        const s = await stored(page);
        ok(s && s.v === 1 && s.level === level && s.excluded.length === 0, `E ${label}：載入後會把紀錄修正成合法內容 ${JSON.stringify(s)}`);
    }
    ok(errors.length === 0, `E：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== F. 排除清單的上限與去重、惡意內容 ========================
{
    const { page, errors } = await newPage({ width: 1280, height: 900 });
    const first = real[0], second = real[1];
    await setStored(page, {
        v: 1, job: '聖騎士', level: '55',
        excluded: [
            { no: first.no, name: first.jpName }, { no: first.no, name: first.jpName }, // 重複
            { no: second.no, name: second.jpName },
            ...Array.from({ length: 800 }, (_, i) => ({ no: '', name: 'X' + i })),
            { no: '<script>', name: '<img src=x onerror=alert(1)>' }
        ]
    });
    await reload(page);
    ok(await chipText(page) === '排除記憶體 2', 'F：重複項合併、不存在的略過、上限截斷 ' + await chipText(page));
    ok(await page.evaluate(() => !document.querySelector('img[src="x"]')), 'F：不會把紀錄內容當 HTML 注入');
    ok(errors.length === 0, `F：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== G. localStorage 不能用：不報錯、功能正常 ========================
{
    const block = () => {
        const deny = () => { throw new DOMException('denied', 'SecurityError'); };
        Object.defineProperty(window, 'localStorage', { get: deny, configurable: true });
    };
    const { page, errors } = await newPage({ width: 390, height: 844 }, { initScript: block });
    ok(await page.locator('article').count() === 10, 'G：停用儲存時仍正常顯示結果');
    await openSettings(page, 390);
    await clickJob(page, '戰士');
    await page.locator('#cost-level').selectOption('45');
    await closeSettings(page, 390);
    await settle(page);
    await excludeAt(page, 0);
    ok(await chipText(page) === '排除記憶體 1', 'G：停用儲存時排除仍可用');
    await page.locator('[data-ref-chip="ex"]').click();
    await page.locator('[data-restore-all]').click();
    await settle(page);
    await openSettings(page, 390);
    await page.getByRole('button', { name: '重置設定' }).click();
    await settle(page);
    ok(await jobSelected(page, '聖騎士') === 'true' && await levelValue(page) === '60', 'G：停用儲存時重置仍可用');
    ok(errors.length === 0, `G：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}
{
    // setItem 丟例外（空間不足）：不影響使用
    const quota = () => {
        const orig = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) { if (String(k).includes('settings')) throw new DOMException('quota', 'QuotaExceededError'); return orig.call(this, k, v); };
    };
    const { page, errors } = await newPage({ width: 1280, height: 900 }, { initScript: quota });
    await clickJob(page, '戰士');
    await excludeAt(page, 0);
    ok(await chipText(page) === '排除記憶體 1', 'G2：寫入失敗時功能照常');
    ok(errors.length === 0, `G2：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== H. 重置設定：回預設，並覆蓋已存的紀錄 ========================
for (const [vw, vh] of [[390, 844], [1280, 900]]) {
    const tag = `H 重置 ${vw}px`;
    const { page, errors } = await newPage({ width: vw, height: vh });
    await openSettings(page, vw);
    await clickJob(page, '戰士');
    await page.locator('#cost-level').selectOption('manual');
    await page.locator('#cost-manual').fill('120');
    await closeSettings(page, vw);
    await excludeAt(page, 0);
    await reload(page);
    await openSettings(page, vw);
    ok(await jobSelected(page, '戰士') === 'true' && await chipText(page) === '排除記憶體 1', `${tag}：先確認有還原`);
    await page.getByRole('button', { name: '重置設定' }).click();
    await settle(page);
    ok(await jobSelected(page, '聖騎士') === 'true' && await levelValue(page) === '60' && await chipText(page) === null, `${tag}：重置後是預設`);
    const s = await stored(page);
    ok(!s || (s.job === '聖騎士' && s.level === '60' && s.excluded.length === 0 && !('manualCost' in s)), `${tag}：紀錄被預設值覆蓋或清除 ${JSON.stringify(s)}`);
    await reload(page);
    await openSettings(page, vw);
    ok(await jobSelected(page, '聖騎士') === 'true' && await levelValue(page) === '60' && await chipText(page) === null, `${tag}：重新載入後仍是預設`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== I. 試算表列位移：排除清單用名稱／編號對回，不會排錯人 ========================
{
    const parsed = L.parseCSV(csv);
    const header = parsed[0].join(','), rows = parsed.slice(1);
    const csvLines = csv.trim().split('\n');
    ok(csvLines[0].replace(/\r$/, '') === header, 'I：測試前提：標題列是單行');
    // 在最前面插入一列新記憶體（舊資料的 id 全部 +1）
    // 依標題列的欄名放值（不依賴欄位順序；System、Rarity 這類不影響計算的欄位留空）
    const newRow = { No: '999', Name: 'テスト新記憶體', Color: '紅', Cost: '10', HP: '1', ATK: '1', M_ATK: '1', HEAL: '1', DEF: '1', M_DEF: '1', DEX: '1', Extra: '物理ダメージ+3%', C_Name: '測試新記憶體' };
    const inserted = parsed[0].map(h => (newRow[h.trim()] === undefined ? '' : newRow[h.trim()]));
    ok(Object.keys(newRow).every(k => parsed[0].some(h => h.trim() === k)), `I：測試前提：標題列有這些欄位（共 ${parsed[0].length} 欄）`);
    const shifted = toCsv([parsed[0], inserted, ...rows]);

    // I1. 有快取：載入舊資料 → 排除 → 試算表位移 → 重新載入（先用舊快取、再換新資料）
    {
        const { page, errors, setCsv } = await newPage({ width: 1280, height: 900 });
        const a = await excludeAt(page, 0), b = await excludeAt(page, 1);
        const oldNames = [real.find(m => m.id === a.id).jpName, real.find(m => m.id === b.id).jpName];
        setCsv(shifted);
        await reload(page);
        await idle(page);
        ok(await chipText(page) === '排除記憶體 2', 'I1：資料更新後清單仍有 2 張 ' + await chipText(page));
        const names = await excludedNames(page);
        ok(oldNames.every(n => names.some(x => x.includes(n))), `I1：仍是同樣兩張 ${names} vs ${oldNames}`);
        const ids = await page.evaluate(() => Array.from(document.querySelectorAll('article button[data-portrait-exclude]')).map(x => Number(x.dataset.portraitExclude)));
        ok(!ids.includes(a.id + 1) && !ids.includes(b.id + 1), 'I1：新 id（+1）的那兩張不在結果中');
        // 位移後 #1 要等於「以新資料、依名稱排除那兩張」的引擎結果；若誤用舊 id 排除，會排到別的記憶體而對不上
        const dbShift = L.buildMemoriesFromCSV(L.parseCSV(shifted)).memories;
        const wantNames = topIdsOf(dbShift.filter(m => !oldNames.includes(m.jpName)), '聖騎士', 60).map(id => dbShift.find(m => m.id === id).jpName);
        const gotNames = (await firstCardIds(page)).map(id => dbShift.find(m => m.id === id).jpName);
        ok(JSON.stringify(gotNames) === JSON.stringify(wantNames), `I1：位移後 #1 與引擎一致 ${gotNames} vs ${wantNames}`);
        const s = await stored(page);
        ok(s.excluded.length === 2 && oldNames.every(n => s.excluded.some(e => e.name === n)), `I1：紀錄仍是同兩個名稱 ${JSON.stringify(s.excluded)}`);
        // 再重新載入一次（這次快取已是新資料）
        await reload(page);
        ok(await chipText(page) === '排除記憶體 2', 'I1：再載入一次仍是 2 張');
        ok(errors.length === 0, `I1：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
    // I2. 被排除的記憶體從試算表消失 → 自動從清單移除
    {
        const { page, errors, setCsv } = await newPage({ width: 1280, height: 900 });
        const a = await excludeAt(page, 0), b = await excludeAt(page, 1);
        const gone = real.find(m => m.id === a.id);
        const without = toCsv([parsed[0], ...rows.filter((_, i) => i + 1 !== a.id)]);
        setCsv(without);
        await reload(page);
        await idle(page);
        ok(await chipText(page) === '排除記憶體 1', `I2：消失的那張自動移除 ${await chipText(page)}`);
        const names = await excludedNames(page);
        ok(!names.some(n => n.includes(gone.jpName)) && names.some(n => n.includes(real.find(m => m.id === b.id).jpName)), `I2：剩下的是另一張 ${names}`);
        const s = await stored(page);
        ok(s.excluded.length === 1, `I2：紀錄同步修剪 ${JSON.stringify(s.excluded)}`);
        ok(errors.length === 0, `I2：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
    // I3. 沒有快取（快取被清掉）但有紀錄：等資料載入後再對回
    {
        const { page, errors } = await newPage({ width: 390, height: 844 });
        const a = await excludeAt(page, 0), b = await excludeAt(page, 1);
        await page.evaluate((k) => localStorage.removeItem(k), CACHE_KEY);
        await reload(page);
        ok(await chipText(page) === '排除記憶體 2', 'I3：沒有快取時，資料載入後仍還原 2 張 ' + await chipText(page));
        const ids = await page.evaluate(() => Array.from(document.querySelectorAll('article button[data-portrait-exclude]')).map(x => Number(x.dataset.portraitExclude)));
        ok(!ids.includes(a.id) && !ids.includes(b.id), 'I3：結果中沒有被排除的兩張（沒有先閃過未排除的結果由下方驗證）');
        ok(errors.length === 0, `I3：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
    // I4. 沒有快取、第一次載入就連線失敗（改用備用資料）：不能把已存的排除清單洗掉
    {
        const { page, errors } = await newPage({ width: 1280, height: 900 });
        const a = await excludeAt(page, 0);
        const before = await stored(page);
        await page.evaluate((k) => localStorage.removeItem(k), CACHE_KEY);
        await page.route('https://docs.google.com/**', r => r.abort());
        await page.reload();
        await page.waitForFunction(() => document.querySelector('[data-ref-bar], button[aria-controls="effects-panel"]')); // 手機版的條件面板在抽屜裡（開了才有特殊效果鈕），所以也認凍結列
        await page.waitForTimeout(1500);
        // 備用資料模式下改職業也會存，但排除清單沿用原本的
        await clickJob(page, '戰士');
        await idle(page);
        const after = await stored(page);
        ok(after.job === '戰士', 'I4：備用資料模式仍會記職業');
        ok(JSON.stringify(after.excluded) === JSON.stringify(before.excluded) && after.excluded.length === 1, `I4：備用資料模式不洗掉排除清單 ${JSON.stringify(after.excluded)}`);
        ok(errors.length === 0, `I4：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
    // I5. 有快取但連線失敗：照樣用快取還原
    {
        const { page, errors } = await newPage({ width: 1280, height: 900 });
        const a = await excludeAt(page, 0);
        await page.route('https://docs.google.com/**', r => r.abort());
        await page.reload();
        await page.waitForSelector('[data-portrait-strip]');
        await page.waitForTimeout(1200);
        ok(await chipText(page) === '排除記憶體 1', 'I5：連線失敗但有快取時仍還原排除清單 ' + await chipText(page));
        ok(errors.length === 0, `I5：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
}

// ======================== J. 說明文字與版面 ========================
for (const [vw, vh, locale, text] of [[320, 700, 'zh-TW', '記在這台裝置'], [390, 844, 'zh-TW', '記在這台裝置'], [1280, 900, 'zh-TW', '記在這台裝置'], [320, 700, 'ja-JP', 'この端末に保存'], [1280, 900, 'ja-JP', 'この端末に保存']]) {
    const tag = `J 說明 ${vw}px ${locale}`;
    const { page, errors } = await newPage({ width: vw, height: vh }, { locale });
    await openSettings(page, vw);
    const note = page.locator('[data-saved-note]');
    ok(await note.count() === 1 && (await note.innerText()).includes(text), `${tag}：有說明文字`);
    const nb = await note.boundingBox();
    ok(nb && nb.x >= 0 && nb.x + nb.width <= vw + 1, `${tag}：說明沒有超出畫面`);
    ok(await noOverflow(page), `${tag}：不應橫向捲動`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== K. 等級上限依職業：上級職 60、基本職 55；切換職業不丟掉選的等級 ========================
for (const [vw, vh] of [[390, 844], [1280, 900]]) {
    const tag = `K 等級上限 ${vw}px`;
    const { page, errors } = await newPage({ width: vw, height: vh });
    await setStored(page, { v: 1, job: '聖騎士', level: '58', excluded: [] });
    await reload(page);
    const maxOption = () => page.locator('#cost-level option').nth(1).getAttribute('value');
    const chip = async () => (await resultJob(page)).trim();
    ok((await chip()).includes('Cost 406'), `${tag}：Lv58 聖騎士應是 Cost 406，實際 ${await chip()}`);
    // 手機寬度再查條件列的小視窗（與設定面板是兩個選單）
    await page.locator('[data-ref-chip="job"]').click();
    ok(await page.locator('#pop-cost-level').inputValue() === '58' && await page.locator('#pop-cost-level option').count() === 61, `${tag}：小視窗上級職可選到 60`);
    await page.keyboard.press('Escape');
    await openSettings(page, vw);
    ok(await levelValue(page) === '58' && await maxOption() === '60', `${tag}：上級職上限 60`);
    await clickJob(page, '戰士');
    await settle(page);
    ok(await levelValue(page) === '55' && await maxOption() === '55', `${tag}：基本職以 55 顯示、選單到 55，實際 ${await levelValue(page)}`);
    ok((await chip()).includes('Cost 280'), `${tag}：基本職以 Lv55 計算，實際 ${await chip()}`);
    ok((await stored(page)).level === '58', `${tag}：紀錄仍是 58`);
    await reload(page);
    await openSettings(page, vw);
    ok(await levelValue(page) === '55' && (await stored(page)).level === '58', `${tag}：在基本職重新載入後紀錄仍是 58`);
    await closeSettings(page, vw);
    // 匯出備份保留原值
    const nav = async (name) => { await page.locator(`[data-nav="${name}"]:visible`).click(); await idle(page); };
    await nav('settings');
    await page.locator('[data-settings-export="true"]').click();
    const text = await page.locator('[data-backup-text]').inputValue();
    ok(JSON.parse(text).level === '58', `${tag}：備份保留 58，實際 ${JSON.parse(text).level}`);
    await page.keyboard.press('Escape');
    await nav('compose');
    await openSettings(page, vw);
    await clickJob(page, '聖騎士');
    ok(await levelValue(page) === '58', `${tag}：切回上級職還原 58`);
    await page.locator('#cost-level').selectOption('30');
    await closeSettings(page, vw);
    // 匯入：摘要寫匯入後實際顯示的等級（備份是基本職）
    await nav('settings');
    await page.locator('[data-settings-import="true"]').click();
    await page.locator('[data-backup-text]').fill(text);
    const summary = await page.locator('[data-backup-summary]').innerText();
    ok(summary.includes('Lv 55'), `${tag}：基本職備份的摘要寫 Lv 55，實際 ${summary}`);
    await page.locator('[data-backup-apply]').click();
    await idle(page);
    const after = await stored(page);
    ok(after.level === '58' && after.job === '戰士', `${tag}：匯入後 58 沒有遺失 ${JSON.stringify(after)}`);
    // 已存的 55 不會被新的預設值 60 蓋掉
    await nav('compose');
    await setStored(page, { v: 1, job: '聖騎士', level: '55', excluded: [] });
    await reload(page);
    ok((await chip()).includes('Cost 393') && (await stored(page)).level === '55', `${tag}：存的 55 仍是 55，實際 ${await chip()}`);
    // 基本職的小視窗上限也是 55
    await setStored(page, { v: 1, job: '戰士', level: '58', excluded: [] });
    await reload(page);
    await page.locator('[data-ref-chip="job"]').click();
    ok(await page.locator('#pop-cost-level').inputValue() === '55' && await page.locator('#pop-cost-level option').count() === 56, `${tag}：小視窗基本職上限 55`);
    await page.keyboard.press('Escape');
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

console.log(`persist: pass ${counters.pass}, fail ${counters.fail}`);
await browser.close();
process.exit(counters.fail ? 1 : 0);
