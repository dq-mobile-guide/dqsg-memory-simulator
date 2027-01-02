import fs from 'node:fs';
import { chromium } from 'playwright';
import { deviceOptions } from './device.mjs';
import { idle, trackTimers } from './idle.mjs';
import { L, appendRows, realMemories } from './load.mjs';
import { clickJob, switchJob } from './job.mjs';
import { toggleConditions } from './conditions.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const html = fs.readFileSync(ROOT + 'index.html', 'utf8');
const csv = fs.readFileSync(ROOT + 'tests/fixture.csv', 'utf8');
const react = fs.readFileSync(ROOT + 'node_modules/react/umd/react.production.min.js', 'utf8');
const reactDom = fs.readFileSync(ROOT + 'node_modules/react-dom/umd/react-dom.production.min.js', 'utf8');
const ogImage = fs.readFileSync(ROOT + 'og-image.jpg');
const { memories: real } = realMemories();

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FAIL:', msg); } };
const SHOTS = ROOT + 'tests/shots/';

const browser = await chromium.launch();
const newPage = async (viewport, extra = {}, csvText = csv) => {
    const { job: _job, ...ctxExtra } = extra;
    const ctx = await browser.newContext({ viewport, locale: 'zh-TW', deviceScaleFactor: 1, serviceWorkers: 'block', ...deviceOptions(viewport), ...ctxExtra });
    await ctx.addInitScript(trackTimers);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
    await page.route('**/*', (route) => {
        const url = route.request().url();
        if (url.startsWith('https://dq-mobile-guide.github.io/dqsg-memory-simulator/og-image.jpg')) return route.fulfill({ body: ogImage, contentType: 'image/jpeg' });
        if (url.startsWith('https://dq-mobile-guide.github.io/')) return route.fulfill({ body: html, contentType: 'text/html; charset=utf-8' });
        if (url.includes('react.production.min.js')) return route.fulfill({ body: react, contentType: 'application/javascript' });
        if (url.includes('react-dom.production.min.js')) return route.fulfill({ body: reactDom, contentType: 'application/javascript' });
        if (url.startsWith('https://docs.google.com/spreadsheets/')) return route.fulfill({ body: csvText, contentType: 'text/csv; charset=utf-8', headers: { 'access-control-allow-origin': '*' } });
        return route.abort();
    });
    await page.goto('https://dq-mobile-guide.github.io/dqsg-memory-simulator/');
    await page.waitForFunction(() => document.querySelector('[data-ref-bar], button[aria-controls="effects-panel"]')); // 手機版的條件面板在抽屜裡（開了才有特殊效果鈕），所以也認凍結列
    if (extra.job !== 'default') await switchJob(page, viewport, extra.locale || 'zh-TW');
    return { ctx, page, errors };
};

const statusScore = async (page) => {
    const txt = await page.locator('div.sr-only[role="status"]').textContent();
    const m = /最高評分 (\d+)/.exec(txt || '');
    return m ? Number(m[1]) : null;
};
const settle = (page) => idle(page);
const expectedTop = (limit, sort, reqs, job, mems = real) => {
    const slots = L.JOB_CATEGORIES.flatMap(c => c.jobs).find(j => j.name === job).slots;
    const res = L.computeCombinations(mems, limit, sort, reqs, slots, job);
    return res.length ? res[0].score : null;
};

// ======================== 手機 ========================
{
    const { page, errors } = await newPage({ width: 390, height: 844 });
    await toggleConditions(page);
    await idle(page); // 展開設定會平滑捲動，等它停下來再量位置
    await page.click('button[aria-controls="effects-panel"]');
    await page.waitForSelector('#effects-panel');
    await idle(page);

    // --- 圖示：8 個按鈕，7 個有圖示、「無」沒有
    const grid = page.locator('#fx-panel .grid-cols-8 > button');
    ok(await grid.count() === 8, '屬性按鈕應有 8 個');
    const names = ['無', '火', '冰', '風', '土', '雷', '光', '闇'];
    const glyphs = ['', '炎', '氷', '風', '土', '雷', '光', '闇'];
    for (let i = 0; i < 8; i++) {
        const b = grid.nth(i);
        const label = (await b.locator('span.font-bold').first().textContent()).trim();
        ok(label === names[i], `按鈕 ${i} 名稱 ${label}`);
        const svg = b.locator('svg[data-element]');
        if (glyphs[i]) {
            ok(await svg.count() === 1 && await svg.getAttribute('data-element') === glyphs[i], `${names[i]} 應有 ${glyphs[i]} 圖示`);
            ok(await svg.getAttribute('aria-hidden') === 'true', `${names[i]} 圖示應對輔助科技隱藏`);
            const box = await svg.boundingBox(); const bb = await b.boundingBox();
            ok(Math.abs(box.width - 20) < 1 && Math.abs(box.height - 20) < 1, `${names[i]} 圖示大小 ${box.width}x${box.height}`);
            ok(box.x >= bb.x && box.x + box.width <= bb.x + bb.width, `${names[i]} 圖示不應超出按鈕寬度`);
            // 圖示在名稱上方
            const lb = await b.locator('span.font-bold').first().boundingBox();
            ok(box.y + box.height <= lb.y + 1, `${names[i]} 圖示應在名稱上方 icon y=${box.y} h=${box.height} label y=${lb.y}`);
        } else {
            ok(await svg.count() === 0, '「無」不應有圖示');
        }
    }
    // 名稱列對齊：8 個名稱的 y 座標一致（含「無」的占位）
    const ys = [];
    for (let i = 0; i < 8; i++) ys.push(Math.round((await grid.nth(i).locator('span.font-bold').first().boundingBox()).y));
    ok(new Set(ys).size === 1, `名稱應水平對齊 ${ys}`);
    await page.screenshot({ path: SHOTS + 'm1_damage_icons.png', fullPage: false });

    // --- 選「火」（物理）→ 標籤與說明列有圖示；符合 4 張，出現保證張數
    await grid.nth(1).click();
    const tags = page.locator('[role="group"][aria-label="已選條件"]');
    ok(await tags.locator('svg[data-element="炎"]').count() === 1, '標籤應有炎圖示');
    const strip = page.locator('[role="group"][aria-label="數值門檻"]');
    ok(await strip.locator('svg[data-element="炎"]').count() === 1, '說明列應有炎圖示');
    ok(await strip.getByText('至少保證').count() === 1, '符合多張時應顯示「至少保證」');
    const minBtns = strip.locator('#fx-min-label + div button');
    ok(await minBtns.count() === 3, '戰士 3 格：保證張數應有 3 個選項，實際 ' + await minBtns.count());
    ok(await minBtns.nth(0).getAttribute('aria-pressed') === 'true', '預設保證 1 張');
    ok(await page.locator('[data-budget]').first().getAttribute('data-budget') === '1', '預設佔用 1 格');
    ok((await page.locator('[data-budget]').first().textContent()).includes('佔用 1 / 3 格'), '預算文字');

    // 保證 2 張
    await minBtns.nth(1).click();
    ok((await tags.textContent()).includes('至少 2 張'), '標籤應顯示「至少 2 張」');
    ok(await page.locator('[data-budget]').first().getAttribute('data-budget') === '2', '佔用 2 格');
    await settle(page);
    const req1 = [{ kind: '炎属性物理ダメージ', thr: 0, min: 2 }];
    ok(await statusScore(page) === expectedTop(280, 'comprehensive', req1, '戰士'), `UI 最高分 ${await statusScore(page)} 應等於演算法 ${expectedTop(280, 'comprehensive', req1, '戰士')}`);

    // --- 再選「冰」（物理）：合計 3/3 滿
    await grid.nth(2).click();
    const budgetChip = page.locator('[data-budget]').first();
    ok(await budgetChip.getAttribute('data-budget') === '3' && await budgetChip.getAttribute('data-budget-full') === 'true', '應顯示格數已滿');
    // 滿了之後，其他屬性按鈕應停用並說明原因
    const windBtn = grid.nth(3);
    ok(await windBtn.isDisabled(), '格數滿了，風應停用');
    ok((await windBtn.getAttribute('title') || '').includes('格數已滿'), '停用原因應寫「格數已滿」');
    ok((await windBtn.getAttribute('aria-label') || '').includes('格數已滿'), 'aria-label 應含原因');
    ok(await grid.nth(1).isEnabled() && await grid.nth(2).isEnabled(), '已選的按鈕仍可點（取消用）');
    // 說明列（目前聚焦在冰）：保證張數 2、3 應停用（其他條件已占 2 格，只剩 1）
    const strip2 = page.locator('[role="group"][aria-label="數值門檻"]');
    const mb2 = strip2.locator('#fx-min-label + div button');
    ok(await mb2.nth(0).isEnabled() && await mb2.nth(1).isDisabled() && await mb2.nth(2).isDisabled(), '冰：只能 1 張，2、3 應停用');
    ok((await mb2.nth(1).getAttribute('title') || '').includes('其他條件已占用 2 格'), '停用原因說明');
    await idle(page);
    await page.screenshot({ path: SHOTS + 'm2_budget_full.png', fullPage: false });
    // 點被停用的按鈕（強制）不應改變任何東西
    // 手機版畫面底部有固定的分頁列，強制點擊會點到它而換頁；改用事件直接送給被停用的按鈕（停用的按鈕不該有任何反應）
    await mb2.nth(2).dispatchEvent('click').catch(() => {});
    ok(await budgetChip.getAttribute('data-budget') === '3', '點停用的保證張數不應改變預算');
    await windBtn.dispatchEvent('click').catch(() => {});
    ok(await tags.locator('button').count() === 4, '點停用的屬性不應新增條件（2 個標籤 × 2 個按鈕）');
    // 點回「炎」標籤：保證 1、2 可選，3 停用
    await tags.locator('button').first().click();
    const mb1 = page.locator('[role="group"][aria-label="數值門檻"] #fx-min-label + div button');
    ok(await mb1.nth(0).isEnabled() && await mb1.nth(1).isEnabled() && await mb1.nth(2).isDisabled(), '炎：1、2 可選，3 應停用');
    await settle(page);
    const req2 = [{ kind: '炎属性物理ダメージ', thr: 0, min: 2 }, { kind: '氷属性物理ダメージ', thr: 0, min: 1 }];
    ok(await statusScore(page) === expectedTop(280, 'comprehensive', req2, '戰士'), `兩條件 UI 最高分 ${await statusScore(page)} vs ${expectedTop(280, 'comprehensive', req2, '戰士')}`);
    // 搜尋結果中的 chips 也要受格數限制
    await page.fill('input[type="search"]', '風');
    const windChips = page.locator('#fx-panel button', { hasText: '風' });
    ok(await windChips.count() > 0 && await windChips.first().isDisabled(), '搜尋結果在格數已滿時也應停用');
    ok(await page.locator('#fx-panel svg[data-element="風"]').count() > 0, '搜尋結果的屬性效果應有圖示');
    await page.fill('input[type="search"]', '');

    // --- 取消冰：預算回到 2，其他按鈕恢復
    await tags.locator('button[aria-label^="取消"]').nth(1).click();
    ok(await budgetChip.getAttribute('data-budget') === '2' && !(await budgetChip.getAttribute('data-budget-full')), '取消後預算回到 2');
    ok(await windBtn.isEnabled(), '取消後風應恢復可選');

    // --- 換職業：上級職（4 格）與回基本職（3 格）
    await page.click('button[aria-controls="effects-panel"]'); // 收起
    await clickJob(page, '聖騎士');
    await page.click('button[aria-controls="effects-panel"]');
    ok((await page.locator('[data-budget]').first().textContent()).includes('佔用 2 / 4 格'), '聖騎士 4 格，預算 2 / 4');
    await tags.locator('button').first().click();
    const mb4 = page.locator('[role="group"][aria-label="數值門檻"] #fx-min-label + div button');
    ok(await mb4.count() === 4, '聖騎士：保證張數應有 4 個選項，實際 ' + await mb4.count());
    await mb4.nth(2).click(); // 炎 3 張
    await grid.nth(2).click(); // 再加冰（1）→ 3 + 1 = 4 滿
    ok(await page.locator('[data-budget]').first().getAttribute('data-budget') === '4', '3 + 1 = 4');
    ok(await page.locator('[data-budget]').first().getAttribute('data-budget-full') === 'true', '4 / 4 滿');
    await settle(page);
    const req4 = [{ kind: '炎属性物理ダメージ', thr: 0, min: 3 }, { kind: '氷属性物理ダメージ', thr: 0, min: 1 }];
    ok(await statusScore(page) === expectedTop(415, 'comprehensive', req4, '聖騎士'), `聖騎士 UI 最高分 ${await statusScore(page)} vs ${expectedTop(415, 'comprehensive', req4, '聖騎士')}`);
    await idle(page);
    await page.screenshot({ path: SHOTS + 'm3_four_slots.png', fullPage: false });

    // 回到戰士（3 格）：炎 3 張保留、冰被移除，並出現提示
    await page.click('button[aria-controls="effects-panel"]');
    await clickJob(page, '戰士');
    await page.waitForSelector('text=改成 3 格的職業');
    const toastText = await page.locator('[role="status"]', { hasText: '改成 3 格的職業' }).textContent();
    ok(/移除最後 1 項條件/.test(toastText), '提示應寫移除 1 項：' + toastText);
    await page.click('button[aria-controls="effects-panel"]');
    ok(await page.locator('[data-budget]').first().getAttribute('data-budget') === '3', '回基本職：預算 3');
    const tagText = await tags.textContent();
    ok(tagText.includes('至少 3 張') && !tagText.includes('冰'), '回基本職：只剩炎 ≥3 張：' + tagText);
    await settle(page);
    const reqBack = [{ kind: '炎属性物理ダメージ', thr: 0, min: 3 }];
    ok(await statusScore(page) === expectedTop(280, 'comprehensive', reqBack, '戰士'), `回戰士 UI 最高分 ${await statusScore(page)} vs ${expectedTop(280, 'comprehensive', reqBack, '戰士')}`);

    // 全部清除
    await page.getByRole('button', { name: '全部清除' }).click();
    ok(await page.locator('[data-budget]').count() === 0, '清除後不顯示預算');
    ok(errors.length === 0, '手機：頁面錯誤 ' + errors.join(' | '));
    await page.context().close();
}

// ======================== 手機：門檻調整與符合張數不足 ========================
{
    const { page, errors } = await newPage({ width: 390, height: 844 });
    await toggleConditions(page);
    await idle(page);
    await page.click('button[aria-controls="effects-panel"]');
    const grid = page.locator('#fx-panel .grid-cols-8 > button');
    await grid.nth(1).click(); // 火（物理）4 張
    const minBtns = () => page.locator('[role="group"][aria-label="數值門檻"] #fx-min-label + div button');
    await minBtns().nth(2).click(); // 至少 3 張
    ok((await page.locator('[data-budget]').first().textContent()).includes('3 / 3'), '3 張佔滿 3 格');
    // 門檻調到 ≥10%：只剩 2 張符合 → 保證張數自動降為 2，並提示
    await page.locator('[role="group"][aria-label="數值門檻"]').getByRole('button', { name: '≥ 10%' }).click();
    await page.waitForSelector('text=保證張數已調整為 2');
    const tagTxt = await page.locator('[role="group"][aria-label="已選條件"]').textContent();
    ok(tagTxt.includes('≥10%') && tagTxt.includes('至少 2 張'), '門檻調高後保證張數降為 2：' + tagTxt);
    ok(await minBtns().nth(1).getAttribute('aria-pressed') === 'true', '「2 張」被選取');
    await settle(page);
    ok(await statusScore(page) === expectedTop(280, 'comprehensive', [{ kind: '炎属性物理ダメージ', thr: 10, min: 2 }], '戰士'), '門檻＋保證張數的 UI 最高分應等於演算法');
    // 再調到「任意」不會把保證張數改大
    await page.locator('[role="group"][aria-label="數值門檻"]').getByRole('button', { name: '任意' }).click();
    ok(await minBtns().nth(1).getAttribute('aria-pressed') === 'true', '門檻放寬後保證張數維持 2');

    // 設成 3 張，再把 Cost 上限降到 60：只剩 2 張符合 → 紅色警告，沒有結果
    await minBtns().nth(2).click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.selectOption('#cost-level', '11');
    await settle(page);
    const shortTag = page.locator('[role="group"][aria-label="已選條件"] [data-short="true"]');
    ok(await shortTag.count() === 1, 'Cost 降低後，符合張數不足的條件標籤應標紅');
    const alertTxt = await page.locator('[role="group"][aria-label="數值門檻"] [role="alert"]').textContent();
    ok(/只有 2 張符合，不足保證的 3 張/.test(alertTxt), '警告文字：' + alertTxt);
    ok((await page.locator('button[aria-controls="effects-panel"]').textContent()).includes('⚠'), '摘要列應有警告符號');
    ok(await minBtns().nth(2).isDisabled() && await minBtns().nth(1).isEnabled(), '3 張停用、2 張可選');
    ok(await page.getByText('沒有符合條件的編成組合').count() >= 1, '沒有結果時顯示提示');
    // 改回 1 張就恢復
    await minBtns().nth(0).click();
    await settle(page);
    ok(await shortTag.count() === 0, '調回 1 張後警告消失');
    ok(await statusScore(page) === expectedTop(60, 'comprehensive', [{ kind: '炎属性物理ダメージ', thr: 0, min: 1 }], '戰士'), 'Cost 60、1 張的 UI 最高分應等於演算法');
    ok(errors.length === 0, '門檻測試：頁面錯誤 ' + errors.join(' | '));
    await page.context().close();
}

// ======================== 吐息（ブレス）傷害類別 ========================
// 真實資料現在有 2 筆吐息：「炎属性ブレスダメージ」（E-062 デスピサロ）與「ブレスダメージ」（061 ポンコツ兵，無屬性），這裡再補 3 列，湊出火 2 張、冰 1 張、無 2 張來測
const row = (No, Name, Color, Cost, ATK, M_ATK, DEX, Extra, C_Name) => ({ No, Name, Color, Cost, HP: 10, ATK, M_ATK, HEAL: 0, DEF: 0, M_DEF: 0, DEX, Extra, C_Name });
const breathCsv = appendRows(csv, [
    row('E-101', 'テストブレス二', '青', 35, 25, 15, 0, '炎属性ブレスダメージ+5%', '測試吐息二'),
    row('E-102', 'テストブレス三', '綠', 30, 10, 10, 0, '氷属性ブレスダメージ+3%', '測試吐息三'),
    row('E-103', 'テストブレス四', '黃', 25, 10, 10, 0, 'ブレスダメージ+4%', '測試吐息四')
]);
const { memories: breathMems } = (() => { const r = L.buildMemoriesFromCSV(L.parseCSV(breathCsv)); return r; })();
ok(breathMems.length === real.length + 3, '補列後記憶體數 ' + breathMems.length);
for (const width of [390, 360]) {
    const { page, errors } = await newPage({ width, height: 844 }, {}, breathCsv);
    await toggleConditions(page);
    await idle(page);
    await page.click('button[aria-controls="effects-panel"]');
    await idle(page);
    const typeGroup = page.locator('#fx-panel [role="group"][aria-label="傷害型態"]');
    const typeBtns = typeGroup.locator('button');
    ok(await typeBtns.count() === 4, `${width}：傷害型態應有 4 個，實際 ${await typeBtns.count()}`);
    const labels = [];
    for (let i = 0; i < 4; i++) labels.push((await typeBtns.nth(i).textContent()).replace(/\d+$/, '').trim());
    ok(labels.join(',') === '全般,物理,咒文,吐息', `${width}：型態順序 ${labels}`);
    // 4 個按鈕都在容器內、頁面沒有橫向捲動
    const gb = await typeGroup.boundingBox();
    for (let i = 0; i < 4; i++) { const b = await typeBtns.nth(i).boundingBox(); ok(b.x >= gb.x - 1 && b.x + b.width <= gb.x + gb.width + 1 && b.height < 60, `${width}：型態按鈕 ${i} 版面 ${JSON.stringify(b)}`); }
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${width}：不應有橫向捲動`);

    await typeBtns.nth(3).click(); // 吐息
    ok(await typeBtns.nth(3).getAttribute('aria-pressed') === 'true', '吐息被選取');
    const grid = page.locator('#fx-panel .grid-cols-8 > button');
    const state = [];
    for (let i = 0; i < 8; i++) state.push(await grid.nth(i).isEnabled());
    ok(state.join() === 'true,true,true,false,false,false,false,false', `${width}：吐息型態下可選的屬性（無、火、冰）${state}`);
    const cnt = async (i) => (await grid.nth(i).locator('span').last().textContent()).trim();
    ok(await cnt(0) === '2' && await cnt(1) === '2' && await cnt(2) === '1', `${width}：數量 無=${await cnt(0)} 火=${await cnt(1)} 冰=${await cnt(2)}`);
    // 「全般」型態不受影響：炎属性ダメージ 不含吐息
    await typeBtns.nth(0).click();
    const allCnt = (await grid.nth(1).locator('span').last().textContent()).replace(/[◆]/g, '').trim();
    ok(allCnt === '4', `${width}：全般型態的火仍是 4 張（不含吐息），實際 ${allCnt}`);
    await typeBtns.nth(3).click();
    // 選火吐息 → 標籤有圖示、型態鈕出現計數、保證張數 2 張
    await grid.nth(1).click();
    const tags = page.locator('[role="group"][aria-label="已選條件"]');
    ok((await tags.textContent()).includes('火屬性吐息傷害'), `${width}：標籤文字 ${await tags.textContent()}`);
    ok(await tags.locator('svg[data-element="炎"]').count() === 1, `${width}：標籤有炎圖示`);
    ok((await typeBtns.nth(3).textContent()).endsWith('1'), `${width}：吐息鈕上的已選計數`);
    const mins = page.locator('[role="group"][aria-label="數值門檻"] #fx-min-label + div button');
    ok(await mins.count() === 3, `${width}：2 張符合，顯示保證張數`);
    await mins.nth(1).click();
    await settle(page);
    const reqB = [{ kind: '炎属性ブレスダメージ', thr: 0, min: 2 }];
    ok(await statusScore(page) === expectedTop(280, 'comprehensive', reqB, '戰士', breathMems), `${width}：吐息條件 UI 最高分 ${await statusScore(page)} vs ${expectedTop(280, 'comprehensive', reqB, '戰士', breathMems)}`);
    // 「無」＋吐息 = 無屬性吐息傷害
    await grid.nth(0).click();
    ok((await tags.textContent()).includes('無屬性吐息傷害'), `${width}：無屬性吐息傷害標籤`);
    await tags.locator('button[aria-label^="取消"]').nth(1).click();
    // 不應再出現在「其他」分組
    await page.getByRole('tab', { name: /^其他/ }).click();
    const miscText = await page.locator('#fx-panel').textContent();
    ok(miscText.includes('會心率') && !miscText.includes('吐息'), `${width}：「其他」分組有內容（會心率）、且不應再有吐息傷害：${miscText}`);
    // 搜尋
    await page.fill('input[type="search"]', '吐傷');
    ok(await page.locator('#fx-panel button', { hasText: '火屬性吐息傷害' }).count() === 1, `${width}：搜尋「吐傷」找得到火屬性吐息傷害`);
    await page.fill('input[type="search"]', 'ブレス');
    ok(await page.locator('#fx-panel button', { hasText: '火屬性吐息傷害' }).count() === 1, `${width}：搜尋「ブレス」找得到`);
    ok(errors.length === 0, `${width}：頁面錯誤 ` + errors.join(' | '));
    await page.context().close();
}
{
    // 日文介面與桌面
    const { page, errors } = await newPage({ width: 1280, height: 900 }, { locale: 'ja-JP' }, breathCsv);
    await page.click('button[aria-controls="effects-panel"]');
    const dlg = page.locator('[role="dialog"]');
    const typeBtns = dlg.locator('[role="group"][aria-label="ダメージの種類"] button');
    const labels = []; for (let i = 0; i < 4; i++) labels.push((await typeBtns.nth(i).textContent()).replace(/\d+$/, '').trim());
    ok(labels.join(',') === '全般,物理,呪文,ブレス', '日文：型態順序 ' + labels);
    await typeBtns.nth(3).click();
    await dlg.locator('#fx-panel .grid-cols-8 > button').nth(1).click();
    ok((await dlg.locator('[role="group"][aria-label="選択中の条件"]').textContent()).includes('炎属性ブレスダメージ'), '日文：標籤');
    ok(errors.length === 0, '日文吐息：頁面錯誤 ' + errors.join(' | '));
    await page.screenshot({ path: SHOTS + 'd3_breath_ja.png' });
    await page.context().close();
}
{
    const { page, errors } = await newPage({ width: 1280, height: 900 }, {}, breathCsv);
    await page.click('button[aria-controls="effects-panel"]');
    const dlg = page.locator('[role="dialog"]');
    await dlg.locator('[role="group"][aria-label="傷害型態"] button').nth(3).click();
    await dlg.locator('#fx-panel .grid-cols-8 > button').nth(1).click();
    await idle(page);
    await page.screenshot({ path: SHOTS + 'd4_breath_zh.png' });
    ok(errors.length === 0, '桌面吐息：頁面錯誤 ' + errors.join(' | '));
    await page.context().close();
}

// ======================== 桌面 ========================
{
    const { page, errors } = await newPage({ width: 1280, height: 900 });
    await page.click('button[aria-controls="effects-panel"]');
    const dlg = page.locator('[role="dialog"]');
    await dlg.waitFor();
    const grid = dlg.locator('#fx-panel .grid-cols-8 > button');
    ok(await grid.count() === 8, '桌面：屬性按鈕 8 個');
    const glyphs = ['', '炎', '氷', '風', '土', '雷', '光', '闇'];
    for (let i = 0; i < 8; i++) {
        const b = grid.nth(i);
        const svg = b.locator('svg[data-element]');
        const lab = b.locator('span.font-bold').first();
        if (glyphs[i]) {
            ok(await svg.getAttribute('data-element') === glyphs[i], `桌面 ${glyphs[i]} 圖示`);
            const sb = await svg.boundingBox(), lb = await lab.boundingBox();
            ok(Math.abs(sb.width - 24) < 1, `桌面圖示 24px：${sb.width}`);
            ok(sb.x + sb.width <= lb.x + 1 && Math.abs((sb.y + sb.height / 2) - (lb.y + lb.height / 2)) < 4, `桌面 ${glyphs[i]}：圖示應在名稱左側並垂直置中`);
        } else ok(await svg.count() === 0, '桌面「無」不應有圖示');
    }
    const ys = []; for (let i = 0; i < 8; i++) ys.push(Math.round((await grid.nth(i).locator('span.font-bold').first().boundingBox()).y));
    ok(new Set(ys).size === 1, `桌面名稱水平對齊 ${ys}`);
    // 選取後綠底上的圖示仍可辨識（白色圓底）
    await grid.nth(5).click(); // 雷
    ok(await grid.nth(5).getAttribute('aria-pressed') === 'true', '雷已選');
    // 說明列
    const strip = dlg.locator('[role="group"][aria-label="數值門檻"]');
    ok(await strip.locator('svg[data-element="雷"]').count() === 1, '桌面說明列有雷圖示');
    // 雷物理只有 1 張 → 不顯示保證張數
    ok(await strip.getByText('至少保證').count() === 0, '只有 1 張符合時不顯示保證張數');
    // 換到「呪文」型態：雷呪文 2 張 → 顯示
    await dlg.getByRole('button', { name: '咒文', exact: true }).click();
    await dlg.locator('#fx-panel .grid-cols-8 > button').nth(5).click();
    const strip2 = dlg.locator('[role="group"][aria-label="數值門檻"]');
    ok(await strip2.getByText('至少保證').count() === 1, '雷咒文 2 張：顯示保證張數');
    const mb = strip2.locator('#fx-min-label + div button');
    ok(await mb.count() === 3, '桌面戰士：3 個選項');
    ok(await mb.nth(2).isDisabled(), '雷咒文只有 2 張，3 張應停用');
    ok((await mb.nth(2).getAttribute('title') || '').includes('只有 2 張符合'), '停用原因：符合張數不足');
    ok(await mb.nth(1).isDisabled() === false, '2 張可選');
    await mb.nth(1).click();
    // 對話框標題旁的預算：雷物理 1 + 雷咒文 2 = 3 / 3
    const chip = dlg.locator('[data-budget]').first();
    ok(await chip.getAttribute('data-budget') === '3' && await chip.getAttribute('data-budget-full') === 'true', '桌面：3 / 3 已滿');
    await page.screenshot({ path: SHOTS + 'd1_dialog.png' });
    // 完成、關閉後，標籤在按鈕下方，預算在標籤下
    await dlg.getByRole('button', { name: /^完成/ }).click();
    await page.waitForSelector('[role="dialog"]', { state: 'detached' });
    const closedTags = page.locator('[role="group"][aria-label="已選條件"]');
    ok(await closedTags.locator('svg[data-element="雷"]').count() === 2, '關閉後標籤有 2 個雷圖示');
    ok((await closedTags.textContent()).includes('至少 2 張'), '關閉後標籤顯示「至少 2 張」');
    ok((await page.locator('[data-budget]').first().textContent()).includes('佔用 3 / 3 格'), '關閉後仍顯示預算');
    await page.screenshot({ path: SHOTS + 'd2_closed.png' });
    ok(errors.length === 0, '桌面：頁面錯誤 ' + errors.join(' | '));
    await page.context().close();
}

// ======================== 日文介面 ========================
{
    const { page, errors } = await newPage({ width: 1280, height: 900 }, { locale: 'ja-JP' });
    await page.click('button[aria-controls="effects-panel"]');
    const dlg = page.locator('[role="dialog"]');
    await dlg.locator('#fx-panel .grid-cols-8 > button').nth(1).click();
    const strip = dlg.locator('[role="group"][aria-label="数値のしきい値"]');
    ok(await strip.getByText('最低枚数').count() === 1, '日文：最低枚数');
    ok((await dlg.locator('[data-budget]').first().textContent()).includes('1 / 3枠を使用'), '日文：預算文字');
    await strip.locator('#fx-min-label + div button').nth(1).click();
    await page.keyboard.press('Escape');
    ok((await page.locator('[role="group"][aria-label="選択中の条件"]').textContent()).includes('2枚以上'), '日文：標籤「2 枚以上」');
    ok(errors.length === 0, '日文：頁面錯誤 ' + errors.join(' | '));
    await page.context().close();
}

await browser.close();
console.log(`e2e pass ${pass}, fail ${fail}`);
process.exit(fail ? 1 : 0);
