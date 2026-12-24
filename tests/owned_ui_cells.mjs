// 持有頁：導覽、格子（點擊循環／復原／長按／詳細面板）、批次、CSV 新欄位、凍結列「僅限持有」、設定頁與備份、日文介面。（原 owned_ui.mjs 拆成三支，共用 tests/owned_helpers.mjs；各區段 A～K 的編號沿用）
import { browser, counters, csvText, OWNED_KEY, VIEW_KEY, SET_KEY, UI_KEY, store, settle, phone, seed, ownedEntries, reload, gotoRoute, gotoOwned, cellsOf, cellIds, qtyOfCell, ownedCountText, cardIds, SYS_ZH, RAR_ZH, topIds, sorted, same, real, newPage, ok, L, SHOTS } from './owned_helpers.mjs';
import { toggleConditions } from './conditions.mjs';

// ======================== A. 導覽：分頁、NEW、橫幅、網址與上一頁、編成頁狀態保留 ========================
for (const [vw, vh] of [[390, 844], [1280, 900]]) {
    const tag = `A 導覽 ${vw}px`;
    // 先標記「已回答第一次詢問」，這一段只測導覽，不被詢問視窗搶走焦點
    const { page, errors } = await newPage({ width: vw, height: vh }, { initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: [] } }) });
    const isPhone = phone(vw);
    ok(await page.locator(isPhone ? '[data-tab-bar]' : '[data-header-tabs]').isVisible(), `${tag}：${isPhone ? '底部分頁列' : '標題列分頁'}可見`);
    ok(!(await page.locator(isPhone ? '[data-header-tabs]' : '[data-tab-bar]').isVisible()), `${tag}：另一種分頁不顯示`);
    const items = await page.locator(`${isPhone ? '[data-tab-bar]' : '[data-header-tabs]'} [data-nav]`).allInnerTexts();
    ok(items.map(s => s.replace(/NEW|（新功能）|\s/g, '')).join('|') === '編成|持有記憶體|職業面板|設定', `${tag}：四個分頁 ${items.join('|')}`);
    ok(await page.locator('[data-nav="compose"]:visible').getAttribute('aria-current') === 'page', `${tag}：目前頁面有 aria-current`);
    const navBox = isPhone ? '[data-tab-bar]' : '[data-header-tabs]';
    ok(await page.locator(`${navBox} [data-new-tag]`).count() === 2 && await page.locator(`${navBox} [data-nav="owned"] [data-new-tag]`).count() === 1 && await page.locator(`${navBox} [data-nav="jobpanel"] [data-new-tag]`).count() === 1, `${tag}：持有記憶體、職業面板各帶一個 NEW 標示`);
    ok(await page.locator(`${navBox} [data-nav="compose"] [data-new-tag], ${navBox} [data-nav="settings"] [data-new-tag]`).count() === 0, `${tag}：編成、設定沒有 NEW`);
    ok(await page.locator('[data-new-banner]').isVisible() === !isPhone, `${tag}：桌機才有新功能橫幅`);
    ok(!(await page.evaluate(() => location.hash)), `${tag}：編成頁網址沒有 #`);

    // 先改一點編成頁的狀態：換職業、排除一隻，捲動一段
    const strip0 = await cardIds(page);
    await page.locator('article').first().locator('button[data-portrait-exclude]').first().click();
    await page.locator('[data-exclude-confirm]').click();
    await settle(page, 500);
    const afterExclude = await cardIds(page);
    await page.evaluate(() => window.scrollTo(0, 500));
    await settle(page, 150);
    const y0 = await page.evaluate(() => window.scrollY);

    await gotoRoute(page, 'owned');
    ok(await page.evaluate(() => location.hash) === '#/owned', `${tag}：網址變成 #/owned`);
    ok(await page.locator('[data-owned-page]').isVisible(), `${tag}：持有頁顯示`);
    ok(!(await page.locator('[data-portrait-strip]').first().isVisible()), `${tag}：編成頁收起`);
    ok(await page.locator('[data-nav="owned"]:visible').getAttribute('aria-current') === 'page', `${tag}：持有頁分頁標示為目前頁面`);
    ok(await page.evaluate(() => window.scrollY) === 0, `${tag}：新頁面從頂端開始`);
    ok(await page.locator(`${navBox} [data-nav="owned"] [data-new-tag]`).count() === 0, `${tag}：進過持有頁後持有記憶體的 NEW 消失`);
    ok(await page.locator(`${navBox} [data-nav="jobpanel"] [data-new-tag]`).count() === 1, `${tag}：職業面板的 NEW 還在（沒進過）`);
    ok((await store(page, UI_KEY)).ownedSeen === true && (await store(page, UI_KEY)).jobPanelSeen === false, `${tag}：已讀狀態有記住，職業面板的旗標沒被帶動`);
    ok(await page.evaluate(() => document.activeElement && document.activeElement.id) === 'owned-title', `${tag}：換頁後焦點移到頁面標題`);
    ok(await page.locator('[data-tab-bar] [data-nav="owned"], [data-header-tabs] [data-nav="owned"]').first().getAttribute('href') === '#/owned', `${tag}：分頁是真正的連結`);

    await page.goBack(); await settle(page, 300);
    ok(!(await page.evaluate(() => location.hash)) && await page.locator('[data-portrait-strip]').first().isVisible(), `${tag}：上一頁回到編成頁`);
    ok(same(await cardIds(page), afterExclude) && !same(afterExclude, strip0), `${tag}：編成頁的結果與排除狀態保留`);
    ok(Math.abs(await page.evaluate(() => window.scrollY) - y0) <= 4, `${tag}：捲動位置還原（${y0}）`);
    ok(await page.locator('[data-ref-chip="ex"]').innerText().then(s => s.trim()) === '排除記憶體 1', `${tag}：排除標籤保留`);
    ok(await page.locator('[data-new-banner]').count() === 0, `${tag}：看過持有頁後橫幅不再出現`);

    await page.goForward(); await settle(page, 300);
    ok(await page.locator('[data-owned-page]').isVisible(), `${tag}：下一頁回到持有頁`);
    await gotoRoute(page, 'jobpanel');
    ok(await page.evaluate(() => location.hash) === '#/jobpanel' && await page.locator('[data-jobpanel-page]').isVisible(), `${tag}：職業面板頁（網址 #/jobpanel）`);
    ok(await page.locator(`${navBox} [data-new-tag]`).count() === 0 && (await store(page, UI_KEY)).jobPanelSeen === true, `${tag}：進過職業面板後 NEW 全部消失、旗標有記住`);
    ok(await page.locator('[data-nav="jobpanel"]:visible').getAttribute('aria-current') === 'page' && await page.locator('[data-nav="owned"]:visible').getAttribute('aria-current') === null, `${tag}：職業面板分頁標示為目前頁面`);
    ok(await page.evaluate(() => document.activeElement && document.activeElement.id) === 'jobpanel-title' && await page.evaluate(() => window.scrollY) === 0, `${tag}：換頁後焦點移到職業面板標題、從頂端開始`);
    ok(!(await page.locator('[data-owned-page]').isVisible()) && !(await page.locator('[data-portrait-strip]').first().isVisible()), `${tag}：其他頁收起`);
    ok(await page.locator('[data-tab-bar] [data-nav="jobpanel"], [data-header-tabs] [data-nav="jobpanel"]').first().getAttribute('href') === '#/jobpanel', `${tag}：職業面板分頁是真正的連結`);
    await page.goBack(); await settle(page, 300);
    ok(await page.locator('[data-owned-page]').isVisible() && !(await page.locator('[data-jobpanel-page]').count()), `${tag}：上一頁從職業面板回到持有頁`);
    await page.goForward(); await settle(page, 300);
    ok(await page.locator('[data-jobpanel-page]').isVisible(), `${tag}：下一頁回到職業面板`);
    await gotoRoute(page, 'settings');
    ok(await page.evaluate(() => location.hash) === '#/settings' && await page.locator('[data-settings-page]').isVisible(), `${tag}：設定頁`);
    await gotoRoute(page, 'compose');
    ok(await page.locator('[data-portrait-strip]').first().isVisible() && !(await page.evaluate(() => location.hash)), `${tag}：點「編成」回到編成頁`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// 桌機橫幅：關閉會記住；直接開網址 #/owned 也能顯示持有頁
{
    const { page } = await newPage({ width: 1280, height: 900 });
    ok(await page.locator('[data-new-banner]').isVisible(), 'A 橫幅：第一次看到');
    await page.locator('[data-new-banner-close]').click();
    ok(await page.locator('[data-new-banner]').count() === 0, 'A 橫幅：按 × 關閉');
    ok((await store(page, UI_KEY)).bannerDismissed === true && !(await store(page, UI_KEY)).ownedSeen && !(await store(page, UI_KEY)).jobPanelSeen, 'A 橫幅：關閉狀態有記住，兩個 NEW 仍在');
    await reload(page);
    ok(await page.locator('[data-new-banner]').count() === 0 && await page.locator('[data-header-tabs] [data-new-tag]').count() === 2, 'A 橫幅：重新載入不再出現，分頁的 NEW 還在');
    await page.evaluate(() => { location.hash = '#/owned'; });
    await settle(page, 400);
    ok(await page.locator('[data-owned-page]').isVisible(), 'A 直接改網址 #/owned 會切到持有頁');
    await reload(page);
    ok(await page.locator('[data-owned-page]').isVisible(), 'A 重新載入停留在持有頁');
    await page.evaluate(() => { location.hash = '#/jobpanel'; });
    await settle(page, 400);
    ok(await page.locator('[data-jobpanel-page]').isVisible() && !(await page.locator('[data-owned-page]').count()), 'A 直接改網址 #/jobpanel 會切到職業面板頁');
    await reload(page);
    ok(await page.locator('[data-jobpanel-page]').isVisible(), 'A 重新載入停留在職業面板頁');
    await page.context().close();
    const b = await newPage({ width: 1280, height: 900 });
    await b.page.locator('[data-new-banner-go]').click();
    await settle(b.page, 300);
    ok(await b.page.locator('[data-owned-page]').isVisible(), 'A 橫幅的「前往看看」到持有頁');
    await b.ctx.close();
}

// 兩個 NEW 各自獨立：先進職業面板 → 只有職業面板的 NEW 消失（橫幅仍在，因為橫幅只介紹持有記憶體）；重新載入後狀態還在；再進持有頁才全部消失
for (const [vw, vh] of [[390, 844], [1280, 900]]) {
    const tag = `A NEW 獨立 ${vw}px`;
    const isPhone = phone(vw);
    const box = isPhone ? '[data-tab-bar]' : '[data-header-tabs]';
    const { page, errors } = await newPage({ width: vw, height: vh }, { initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: [] } }) });
    const newOf = (r) => page.locator(`${box} [data-nav="${r}"] [data-new-tag]`).count();
    ok(await newOf('owned') === 1 && await newOf('jobpanel') === 1, `${tag}：起始兩個 NEW`);
    await gotoRoute(page, 'jobpanel');
    ok(await newOf('jobpanel') === 0 && await newOf('owned') === 1, `${tag}：先進職業面板，只有職業面板的 NEW 消失`);
    ok(JSON.stringify([(await store(page, UI_KEY)).ownedSeen, (await store(page, UI_KEY)).jobPanelSeen]) === '[false,true]', `${tag}：旗標 ownedSeen=false、jobPanelSeen=true`);
    await gotoRoute(page, 'compose');
    ok(await page.locator('[data-new-banner]').isVisible() === !isPhone, `${tag}：回編成頁，橫幅（只介紹持有記憶體）${isPhone ? '本來就沒有' : '仍在'}`);
    await reload(page);
    ok(await newOf('jobpanel') === 0 && await newOf('owned') === 1, `${tag}：重新載入後狀態還在`);
    await gotoRoute(page, 'owned');
    ok(await newOf('jobpanel') === 0 && await newOf('owned') === 0 && await page.locator('[data-new-tag]:visible').count() === 0, `${tag}：再進持有頁，全部消失`);
    ok(JSON.stringify([(await store(page, UI_KEY)).ownedSeen, (await store(page, UI_KEY)).jobPanelSeen]) === '[true,true]', `${tag}：兩個旗標都記住`);
    // 舊版存檔（沒有 jobPanelSeen 欄位）：持有記憶體已讀的人，職業面板仍視為沒看過
    await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ v: 1, ownedSeen: true, bannerDismissed: true, installDismissed: false })), UI_KEY);
    await reload(page);
    ok(await newOf('owned') === 0 && await newOf('jobpanel') === 1, `${tag}：舊版存檔（無 jobPanelSeen）→ 職業面板顯示 NEW、持有記憶體不顯示`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== B. 持有頁：首次詢問、點擊循環、復原、長按、詳細面板 ========================
for (const [vw, vh] of [[390, 844], [1280, 900]]) {
    const tag = `B 持有頁 ${vw}px`;
    const { page, errors } = await newPage({ width: vw, height: vh });
    await gotoRoute(page, 'owned');
    ok(await page.locator('[data-owned-first-run]').isVisible(), `${tag}：第一次進入跳出詢問`);
    ok(await page.evaluate(() => document.activeElement && document.activeElement.dataset.firstRun) === 'all', `${tag}：焦點在主要選項`);
    await page.screenshot({ path: SHOTS + `own_firstrun_${vw}.png` });
    await page.locator('[data-first-run="blank"]').click();
    await settle(page);
    ok(await page.locator('[data-owned-first-run]').count() === 0 && await ownedCountText(page) === '0', `${tag}：保持空白 → 關閉、持有 0`);
    ok((await store(page, OWNED_KEY)).answered === true, `${tag}：已回答的狀態有記住`);
    await gotoRoute(page, 'compose'); await gotoRoute(page, 'owned');
    ok(await page.locator('[data-owned-first-run]').count() === 0, `${tag}：再進來不再詢問`);

    // 主線／活動分頁與計數
    const main = real.filter(m => !/^E/i.test(m.no)); const event = real.filter(m => /^E/i.test(m.no));
    ok(main.length === 65 && event.length === 74, `${tag}：資料前提（主線 ${main.length}、活動 ${event.length}）`);
    ok(await cellsOf(page).count() === real.length, `${tag}：第一次預設是「全部」分頁 ${real.length} 隻`);
    ok(JSON.stringify(await cellIds(page)) === JSON.stringify([...main, ...event].map(m => m.id)), `${tag}：預設依圖鑑編號正序（主線在前、活動在後）`);
    const tabTexts = await page.locator('[data-owned-tab]').allInnerTexts();
    ok(tabTexts.join('|').replace(/\s+/g, '') === `全部0/${real.length}|主線0/${main.length}|活動0/${event.length}`, `${tag}：分頁文字 ${tabTexts.join('|')}`);
    ok(await page.locator('[data-owned-tab="all"]').getAttribute('aria-selected') === 'true', `${tag}：全部分頁被選取`);
    ok((await page.locator('[data-owned-group-heading]').allInnerTexts()).map(x => x.replace(/\s+/g, '')).join('|') === `主線${main.length}隻|活動${event.length}隻`, `${tag}：全部分頁有「主線／活動」小標題`);
    await page.locator('[data-owned-tab="main"]').click();
    ok(await cellsOf(page).count() === main.length && await page.locator('[data-owned-group-heading]').count() === 0, `${tag}：主線分頁 ${main.length} 隻、沒有小標題`);
    ok(same(await cellIds(page), main.map(m => m.id)) && JSON.stringify(await cellIds(page)) === JSON.stringify(main.map(m => m.id)), `${tag}：主線依圖鑑編號正序`);
    await page.locator('[data-owned-tab="event"]').click();
    ok(await cellsOf(page).count() === event.length, `${tag}：活動分頁 ${event.length} 隻`);
    ok(await page.locator('[data-owned-tab="event"]').getAttribute('aria-selected') === 'true', `${tag}：活動分頁被選取`);
    await page.locator('[data-owned-tab="main"]').click();

    // 點擊循環 0→1→2→3→0，每次都有復原提示
    const target = main[1];
    const cell = page.locator(`[data-owned-cell="${target.id}"]`);
    ok(await qtyOfCell(page, target.id) === 0 && await page.locator(`[data-owned-cell="${target.id}"] [data-owned-badge]`).count() === 0, `${tag}：一開始未持有、沒有徽章`);
    await cell.click();
    ok(await qtyOfCell(page, target.id) === 1 && (await page.locator(`[data-owned-cell="${target.id}"] [data-owned-badge="count"]`).innerText()).trim() === '×1', `${tag}：點一下＝持有 1 張（×1，和多張同一種徽章）`);
    ok(await ownedCountText(page) === '1', `${tag}：持有數 1`);
    ok(/持有 1 張/.test(await page.locator('[data-toast-text]').innerText()), `${tag}：提示文字`);
    await cell.click();
    ok(await qtyOfCell(page, target.id) === 2 && (await page.locator(`[data-owned-cell="${target.id}"] [data-owned-badge="count"]`).innerText()).trim() === '×2', `${tag}：第二下＝×2`);
    await cell.click();
    ok(await qtyOfCell(page, target.id) === 3 && (await page.locator(`[data-owned-cell="${target.id}"] [data-owned-badge="count"]`).innerText()).trim() === '×3', `${tag}：第三下＝×3`);
    await cell.click();
    ok(await qtyOfCell(page, target.id) === 0 && await ownedCountText(page) === '0', `${tag}：第四下回到未持有`);
    await page.locator('[data-toast-action]').click();
    ok(await qtyOfCell(page, target.id) === 3, `${tag}：復原回到上一個張數（3 張）`);
    await settle(page, 200);
    ok(await page.locator('[data-toast-action]').count() === 0, `${tag}：復原後提示收起`);
    ok(sorted((await store(page, OWNED_KEY)).items.map(e => e.name)).join() === sorted([target.jpName]).join() && (await store(page, OWNED_KEY)).items[0].qty === 3 && (await store(page, OWNED_KEY)).items[0].no === target.no, `${tag}：記在本機（編號、名稱、張數）`);
    // 提示 5 秒後消失
    await cell.click(); await cell.click(); // 3 → 0 → 1
    ok(await page.locator('[data-toast-action]').count() === 1, `${tag}：點擊後出現提示`);
    await settle(page, 5400);
    ok(await page.locator('[data-toast-action]').count() === 0, `${tag}：約 5 秒後提示自動消失`);

    // 重新載入後仍在
    await reload(page);
    await gotoRoute(page, 'owned');
    ok(await qtyOfCell(page, target.id) === 1 && await ownedCountText(page) === '1', `${tag}：重新載入後持有紀錄還在`);

    // 右鍵／Shift＋點擊／長按 → 詳細面板；點擊不會改張數
    await cell.focus();
    await cell.click({ button: 'right' });
    ok(await page.locator(`[data-owned-detail="${target.id}"]`).isVisible(), `${tag}：右鍵開詳細面板`);
    ok(await qtyOfCell(page, target.id) === 1, `${tag}：右鍵不改張數`);
    const stats = await page.locator('[data-owned-detail-stats]').innerText();
    ok(stats.replace(/\s+/g, '').includes(String(target.hp)) && stats.replace(/\s+/g, '').includes(String(target.atk)), `${tag}：詳細面板有能力值`);
    const extraText = (await page.locator('[data-owned-detail-extra]').innerText()).replace(/\s+/g, '');
    ok(extraText === `系統${SYS_ZH[target.extra.System]}稀有度${RAR_ZH[target.extra.Rarity]}`, `${tag}：詳細面板顯示系統與稀有度（欄名與內容都是中文）：${extraText}`);
    ok(await page.locator('#owned-detail-title').innerText() === target.cName, `${tag}：標題是中文簡稱 ${await page.locator('#owned-detail-title').innerText()}`);
    ok((await page.locator('#owned-detail').innerText()).includes(`主線 ${target.no}`) && (await page.locator('#owned-detail').innerText()).includes(`Cost ${target.cost}`), `${tag}：副標有分類編號與 Cost`);
    await page.screenshot({ path: SHOTS + `own_detail_${vw}.png` });
    await page.locator('[data-detail-plus]').click();
    ok(await qtyOfCell(page, target.id) === 2 && await page.locator('[data-detail-qty]').getAttribute('data-detail-qty') === '2', `${tag}：＋ 加一張`);
    await page.locator('[data-detail-plus]').click();
    ok(await page.locator('[data-detail-plus]').isDisabled() && await qtyOfCell(page, target.id) === 3, `${tag}：最多 3 張，＋ 停用`);
    await page.locator('[data-detail-minus]').click(); await page.locator('[data-detail-minus]').click(); await page.locator('[data-detail-minus]').click();
    ok(await page.locator('[data-detail-minus]').isDisabled() && await qtyOfCell(page, target.id) === 0, `${tag}：− 減到 0 後停用`);
    await page.keyboard.press('Escape');
    ok(await page.locator('[data-owned-detail]').count() === 0, `${tag}：Esc 關閉面板`);
    ok(await page.evaluate(() => document.activeElement && document.activeElement.dataset.ownedCell) === String(target.id), `${tag}：關閉後焦點回到該格`);
    await cell.click({ modifiers: ['Shift'] });
    ok(await page.locator(`[data-owned-detail="${target.id}"]`).isVisible() && await qtyOfCell(page, target.id) === 0, `${tag}：Shift＋點擊也開面板，不改張數`);
    await page.locator('[data-sheet-close]').click();
    await page.locator('[data-owned-cell]').nth(2).click({ button: 'right' });
    await page.waitForTimeout(450); // 時間本身就是條件：Sheet 剛開啟的 0.4 秒內點背景不會關閉（src/ui/sheet.jsx 的防誤觸），所以這裡要真的等，不能用 idle
    await page.mouse.click(5, 5); await settle(page, 300);
    ok(await page.locator('[data-owned-detail]').count() === 0, `${tag}：點背景關閉面板`);

    // 觸控長按：按住約 0.5 秒開面板，放開後的 click 不算點擊
    const lp = main[3];
    const before = await qtyOfCell(page, lp.id);
    await page.evaluate((id) => {
        const el = document.querySelector(`[data-owned-cell="${id}"]`); const r = el.getBoundingClientRect();
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', pointerId: 7, clientX: r.x + 10, clientY: r.y + 10 }));
    }, lp.id);
    await settle(page, 700);
    ok(await page.locator(`[data-owned-detail="${lp.id}"]`).isVisible(), `${tag}：長按開詳細面板`);
    await page.evaluate((id) => {
        const el = document.querySelector(`[data-owned-cell="${id}"]`); const r = el.getBoundingClientRect();
        el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', pointerId: 7, clientX: r.x + 10, clientY: r.y + 10 }));
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.x + 10, clientY: r.y + 10 }));
    }, lp.id);
    ok(await qtyOfCell(page, lp.id) === before, `${tag}：長按放開不會順便改張數`);
    await page.keyboard.press('Escape');
    // 觸控移動超過門檻就取消長按（是在捲動）
    await page.evaluate((id) => {
        const el = document.querySelector(`[data-owned-cell="${id}"]`); const r = el.getBoundingClientRect();
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', pointerId: 8, clientX: r.x + 10, clientY: r.y + 10 }));
        el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'touch', pointerId: 8, clientX: r.x + 10, clientY: r.y + 60 }));
    }, lp.id);
    await settle(page, 700);
    ok(await page.locator('[data-owned-detail]').count() === 0, `${tag}：移動後不會觸發長按`);

    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== C. 持有頁：首次詢問選「全部設為持有」、批次選單、復原、匯入選項 ========================
{
    const tag = 'C 批次';
    const { page, errors } = await newPage({ width: 390, height: 844 });
    await gotoRoute(page, 'owned');
    await page.locator('[data-first-run="all"]').click();
    await settle(page);
    ok(await ownedCountText(page) === String(real.length), `${tag}：全部設為持有 → ${real.length}`);
    ok(/139|隻/.test(await page.locator('[data-toast-text]').innerText()), `${tag}：有提示`);
    const items = (await store(page, OWNED_KEY)).items;
    ok(items.length === real.length && items.every(e => e.qty === 1), `${tag}：每隻各 1 張`);
    await page.locator('[data-toast-action]').click();
    ok(await ownedCountText(page) === '0', `${tag}：復原 → 全部回到 0`);

    // 「全部」分頁的選單：範圍就是全部，不再多列「本分頁」的兩項
    await page.locator('[data-owned-menu]').click();
    const labelsAll = await page.locator('[data-owned-menu-pop] button').allInnerTexts();
    ok(labelsAll.map(s => s.trim()).join('|') === '全部記憶體：全部設為持有|全部記憶體：全部清除|匯出備份|匯入備份', `${tag}：全部分頁的選單項目 ${labelsAll.join('|')}`);
    await page.keyboard.press('Escape');
    await page.locator('[data-owned-tab="main"]').click();

    // 選單：目前分頁全部設為持有（只動主線）
    await page.locator('[data-owned-menu]').click();
    ok(await page.locator('[data-owned-menu-pop]').isVisible(), `${tag}：⋯ 選單開啟`);
    const labels = await page.locator('[data-owned-menu-pop] button').allInnerTexts();
    ok(labels.map(s => s.trim()).join('|') === '主線：全部設為持有|主線：全部清除|全部記憶體：全部設為持有|全部記憶體：全部清除|匯出備份|匯入備份', `${tag}：選單項目 ${labels.join('|')}`);
    await page.locator('[data-owned-bulk="tab-set"]').click();
    const mainN = real.filter(m => !/^E/i.test(m.no)).length;
    ok(await ownedCountText(page) === String(mainN) && await page.locator('[data-owned-menu-pop]').count() === 0, `${tag}：主線全部設為持有（${mainN}），選單關閉`);
    ok((await page.locator('[data-owned-tab]').allInnerTexts()).join('').replace(/\s+/g, '').includes(`活動0/`), `${tag}：活動沒被動到`);
    // 已有張數的不被蓋掉
    await page.locator('[data-owned-cell]').first().click(); await page.locator('[data-owned-cell]').first().click(); // 1 → 2 → 3
    await page.locator('[data-owned-menu]').click();
    await page.locator('[data-owned-bulk="all-set"]').click();
    ok(await ownedCountText(page) === String(real.length) && await qtyOfCell(page, real[0].id) === 3, `${tag}：全部記憶體設為持有，已有 3 張的維持 3 張`);
    // 全部清除可以復原
    await page.locator('[data-owned-menu]').click();
    await page.locator('[data-owned-bulk="all-clear"]').click();
    ok(await ownedCountText(page) === '0', `${tag}：全部清除`);
    await page.locator('[data-toast-action]').click();
    ok(await ownedCountText(page) === String(real.length) && await qtyOfCell(page, real[0].id) === 3, `${tag}：復原後張數都回來（含 3 張）`);
    // 沒有可變更的項目
    await page.locator('[data-owned-menu]').click();
    await page.locator('[data-owned-bulk="all-set"]').click();
    ok(/沒有/.test(await page.locator('[data-toast-text]').innerText()), `${tag}：沒有需要變更時的提示`);
    // 目前分頁全部清除
    await page.locator('[data-owned-tab="event"]').click();
    await page.locator('[data-owned-menu]').click();
    ok((await page.locator('[data-owned-bulk="tab-clear"]').innerText()).trim() === '活動：全部清除', `${tag}：選單的分頁名稱跟著目前分頁`);
    await page.locator('[data-owned-bulk="tab-clear"]').click();
    const eventN = real.length - mainN;
    ok(await ownedCountText(page) === String(mainN), `${tag}：活動全部清除 → 剩 ${mainN}`);
    // Esc 關選單、點外面關選單
    await page.locator('[data-owned-menu]').click();
    await page.keyboard.press('Escape');
    ok(await page.locator('[data-owned-menu-pop]').count() === 0, `${tag}：Esc 關閉選單`);
    await page.locator('[data-owned-menu]').click();
    await page.mouse.click(10, 300);
    ok(await page.locator('[data-owned-menu-pop]').count() === 0, `${tag}：點選單外面關閉`);
    ok(eventN === 74, `${tag}：活動 74 隻（資料前提）`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== E. CSV 新增欄位：持有頁自動多出篩選區與詳細資料 ========================
{
    const tag = 'E 系統／稀有度';
    const { page, errors } = await newPage({ width: 390, height: 844 }, { initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: [] } }) });
    await gotoOwned(page);
    await page.locator('[data-owned-filter]').click();
    const pop = page.locator('[data-owned-filter-pop]');
    await pop.locator('[data-owned-facet="System"] [data-owned-facet-chip="スライム系"]').click();
    const main = real.filter(m => !/^E/i.test(m.no));
    const slimes = main.filter(m => m.extra.System === 'スライム系');
    ok(slimes.length > 0 && same(await cellIds(page), slimes.map(m => m.id)), `${tag}：依系統篩選（${slimes.length} 隻）`);
    ok(await page.locator('[data-owned-filter]').getAttribute('data-active-count') === '1', `${tag}：算 1 項`);
    ok((await page.locator('[data-owned-summary]').innerText()).includes('系統：史萊姆系'), `${tag}：摘要列「系統：史萊姆系」`);
    await pop.locator('[data-owned-facet="Rarity"] [data-owned-facet-chip="めずらしい"]').click();
    ok(await page.locator('[data-owned-filter]').getAttribute('data-active-count') === '2', `${tag}：兩個欄位各算 1 項`);
    ok(same(await cellIds(page), slimes.filter(m => m.extra.Rarity === 'めずらしい').map(m => m.id)), `${tag}：系統＋稀有度一起篩選`);
    ok((await page.locator('[data-owned-summary]').innerText()).includes('稀有度：稀有'), `${tag}：摘要列「稀有度：稀有」`);
    await pop.locator('[data-owned-facet="Rarity"] [data-owned-facet-chip="超めずらしい"]').click();
    ok(same(await cellIds(page), slimes.filter(m => ['めずらしい', '超めずらしい'].includes(m.extra.Rarity)).map(m => m.id)), `${tag}：稀有度可複選`);
    ok((await page.locator('[data-owned-summary]').innerText()).includes('稀有度：稀有、超稀有'), `${tag}：摘要列「稀有度：稀有、超稀有」`);
    // 全都還沒標記持有：選「1張」就沒有符合的，顯示空狀態
    await pop.locator('[data-owned-qty-chip="1"]').click();
    ok(await page.locator('[data-owned-empty]').count() === 1 && await cellsOf(page).count() === 0, `${tag}：沒有符合條件時顯示空狀態`);
    await pop.locator('[data-owned-qty-chip="1"]').click();
    await pop.locator('[data-owned-qty-chip="0"]').click();
    ok(same(await cellIds(page), slimes.filter(m => ['めずらしい', '超めずらしい'].includes(m.extra.Rarity)).map(m => m.id)), `${tag}：「0張」＝全部未持有，結果不變`);
    await page.locator('[data-owned-done]').click();
    const firstShownId = (await cellIds(page))[0]; // 目前篩選後的第一隻
    const firstShown = real.find(m => m.id === firstShownId);
    await page.locator('[data-owned-cell]').first().click({ button: 'right' });
    ok(await page.locator('[data-owned-detail-extra]').isVisible(), `${tag}：詳細面板顯示系統與稀有度`);
    ok((await page.locator('[data-owned-detail-extra]').innerText()).replace(/\s+/g, '') === `系統${SYS_ZH[firstShown.extra.System]}稀有度${RAR_ZH[firstShown.extra.Rarity]}`, `${tag}：詳細面板內容是中文（${firstShown.extra.System}／${firstShown.extra.Rarity}）`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}
{
    // 日文介面：欄名翻成「系統」「レアリティ」，內容維持試算表的日文原文
    const tag = 'E 日文欄名';
    const { page } = await newPage({ width: 390, height: 844 }, { locale: 'ja-JP', initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: [] } }) });
    await gotoRoute(page, 'owned');
    await page.locator('[data-owned-filter]').click();
    const pop = page.locator('[data-owned-filter-pop]');
    ok((await pop.locator('[data-owned-sort]').allInnerTexts()).map(x => x.trim()).join('|') === '図鑑ナンバー|色|コスト|系統|レアリティ', `${tag}：排序依據 ${(await pop.locator('[data-owned-sort]').allInnerTexts()).join('|')}`);
    ok((await pop.locator('[data-owned-facet="Rarity"] [data-owned-facet-chip]').allInnerTexts()).map(x => x.trim()).join('|') === 'よくみかける|めずらしい|超めずらしい', `${tag}：稀有度的內容維持日文`);
    ok((await pop.locator('[data-owned-facet="System"] [data-owned-facet-chip="スライム系"]').innerText()).trim() === 'スライム系', `${tag}：系統的內容維持日文`);
    ok((await pop.locator('[data-owned-facet="Rarity"] p').innerText()).startsWith('レアリティ'), `${tag}：稀有度的欄名是「レアリティ」`);
    await pop.locator('[data-owned-facet="Rarity"] [data-owned-facet-chip="超めずらしい"]').click();
    ok((await page.locator('[data-owned-summary]').innerText()).includes('レアリティ：超めずらしい'), `${tag}：摘要列「レアリティ：…」`);
    await page.locator('[data-owned-done]').click();
    const jaFirstId = (await cellIds(page))[0];
    const jaFirst = real.find(m => m.id === jaFirstId);
    await page.locator('[data-owned-cell]').first().click({ button: 'right' });
    ok((await page.locator('[data-owned-detail-extra]').innerText()).replace(/\s+/g, '') === `系統${jaFirst.extra.System}レアリティ${jaFirst.extra.Rarity}`, `${tag}：詳細面板「系統／レアリティ」與日文原文`);
    await page.context().close();
}
{
    // 試算表之後再新增別的欄位（欄名不是認得的）：照標題原樣顯示，自動長出篩選區與排序
    const tag = 'E 其他新增欄位';
    const rows = L.parseCSV(csvText).filter(r => r.some(c => String(c).trim() !== ''));
    const fam = ['史萊姆系', '龍系', '獸系'];
    const withExtra = [[...rows[0], '家族', '階級'], ...rows.slice(1).map((r, i) => [...r, fam[i % 3], i % 2 ? 'S' : 'A'])];
    const csv2 = withExtra.map(r => r.map(c => (/[",\n]/.test(c) ? `"${c}"` : c)).join(',')).join('\n');
    const mems2 = L.buildMemoriesFromCSV(L.parseCSV(csv2)).memories;
    ok(mems2.length === real.length && mems2.every(m => m.extra && m.extra['家族'] && m.extra['階級']), `${tag}：新增欄位有讀進來（${mems2.length} 隻）`);
    const { page, errors } = await newPage({ width: 390, height: 844 }, { csvText: csv2, initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: [] } }) });
    await gotoOwned(page);
    await page.locator('[data-owned-filter]').click();
    const pop = page.locator('[data-owned-filter-pop]');
    ok(await pop.locator('[data-owned-facet="家族"]').count() === 1 && await pop.locator('[data-owned-facet="階級"]').count() === 1, `${tag}：自動多出「家族」「階級」篩選區`);
    const sorts = (await pop.locator('[data-owned-sort]').allInnerTexts()).map(x => x.trim()).join('|');
    ok(sorts === '圖鑑編號|顏色|Cost|系統|稀有度|家族|階級', `${tag}：排序依據多出新欄位 ${sorts}`);
    await pop.locator('[data-owned-facet="家族"] [data-owned-facet-chip="龍系"]').click();
    const main = mems2.filter(m => !/^E/i.test(m.no));
    const dragons = main.filter(m => m.extra['家族'] === '龍系');
    ok(dragons.length > 0 && same(await cellIds(page), dragons.map(m => m.id)), `${tag}：依「家族」篩選（${dragons.length} 隻）`);
    ok((await page.locator('[data-owned-summary]').innerText()).includes('家族：龍系'), `${tag}：摘要列有條件`);
    await pop.locator('[data-owned-sort="階級"]').click();
    const tiers = await cellIds(page).then(ids => ids.map(id => mems2.find(m => m.id === id).extra['階級']));
    ok(tiers.every((t, i) => i === 0 || tiers[i - 1] <= t), `${tag}：依新增欄位排序`);
    await page.locator('[data-owned-done]').click();
    await page.locator('[data-owned-cell]').first().click({ button: 'right' });
    const ex = (await page.locator('[data-owned-detail-extra]').innerText()).replace(/\s+/g, '');
    ok(ex.includes('家族') && ex.includes('階級') && ex.includes('系統') && ex.includes('稀有度'), `${tag}：詳細面板顯示全部新增欄位：${ex}`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== F. 凍結列：僅限持有與排除並存、候選池 ＝ 持有 − 排除、設定會記住 ========================
for (const [vw, vh] of [[390, 844], [1280, 900]]) {
    const tag = `F 僅限持有 ${vw}px`;
    const mine = ownedEntries((m, i) => i % 3 === 0);
    const mineIds = new Set(mine.map(e => real.find(m => m.jpName === e.name && m.no === e.no).id));
    const poolDb = real.filter(m => mineIds.has(m.id));
    const { page, errors } = await newPage({ width: vw, height: vh }, { initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: mine } }) });

    const chip = page.locator('[data-ref-chip="own"]');
    ok(await chip.count() === 1 && await chip.getAttribute('data-own-state') === 'off' && (await chip.innerText()).trim() === '僅限持有：關', `${tag}：預設關閉，標籤「僅限持有：關」`);
    ok(same(await cardIds(page), topIds(real)), `${tag}：預設用全部記憶體`);
    await chip.click();
    ok(await page.locator('#bar-pop').isVisible() && await page.locator('[data-bar-pop="bar-pop"]').getAttribute('data-pop-theme') === 'own', `${tag}：點按鈕開簡易視窗`);
    const popText = (await page.locator('#bar-pop').innerText()).replace(/\s+/g, ' ');
    ok(popText.includes(`已持有 ${mine.length} / ${real.length}`) && popText.includes('還沒標記任何持有時，不會套用這個限制') && popText.includes('前往「持有記憶體」編輯'), `${tag}：視窗內容 ${popText}`);
    ok(!/排除/.test(popText), `${tag}：視窗不提排除`);
    // 彈窗箭頭對準按鈕
    const cb = await chip.boundingBox(); const nb = await page.locator('[data-bar-pop-notch]').boundingBox();
    ok(Math.abs((nb.x + nb.width / 2) - (cb.x + cb.width / 2)) <= 12, `${tag}：小箭頭對準「僅限持有」按鈕`);
    await page.screenshot({ path: SHOTS + `own_barpop_${vw}.png` });
    await page.locator('[data-owned-only-switch="pop"]').click();
    await settle(page, 500);
    ok(await chip.getAttribute('data-own-state') === 'on' && (await chip.innerText()).trim() === '僅限持有', `${tag}：開啟後標籤「僅限持有」`);
    ok(await page.locator('[data-owned-only-switch="pop"]').getAttribute('aria-checked') === 'true', `${tag}：開關狀態`);
    ok(same(await cardIds(page), topIds(poolDb)), `${tag}：開啟後只用持有的記憶體（第 1 名與求解器一致）`);
    ok((await cardIds(page)).every(id => mineIds.has(id)), `${tag}：第 1 名的每隻都是持有的`);
    const nCards = await page.locator('article').count();
    ok(nCards >= 3, `${tag}：有 ${nCards} 組結果`);
    for (let i = 0; i < nCards; i++) ok((await cardIds(page, i)).every(id => mineIds.has(id)), `${tag}：第 ${i + 1} 組都只用持有的`);
    ok((await store(page, SET_KEY)).ownedOnly === true, `${tag}：僅限持有記在本機`);
    await page.keyboard.press('Escape');

    // 排除並存：兩顆按鈕同時存在；排除一隻持有的 → 候選池再少一隻
    const firstOwned = (await cardIds(page))[1];
    await page.locator('article').first().locator('button[data-portrait-exclude]').nth(1).click();
    await page.locator('[data-exclude-confirm]').click();
    await settle(page, 500);
    ok(await page.locator('[data-ref-chip="own"]').isVisible() && await page.locator('[data-ref-chip="ex"]').isVisible(), `${tag}：兩顆按鈕同時顯示`);
    const poolMinus = poolDb.filter(m => m.id !== firstOwned);
    ok(same(await cardIds(page), topIds(poolMinus)), `${tag}：候選池 ＝ 持有 − 排除`);
    ok(!(await cardIds(page)).includes(firstOwned), `${tag}：被排除的不再出現`);
    // 兩個彈窗各開各的，一次只開一個
    await page.locator('[data-ref-chip="ex"]').click();
    ok(await page.locator('[data-bar-pop="bar-pop"]').getAttribute('data-pop-theme') === 'ex', `${tag}：排除按鈕開排除視窗`);
    await chip.click();
    ok(await page.locator('[data-bar-pop="bar-pop"]').getAttribute('data-pop-theme') === 'own' && await page.locator('#bar-pop').count() === 1, `${tag}：改點僅限持有，換成持有視窗`);
    await page.keyboard.press('Escape');
    // 忽略排除清單：持有限制仍在
    await page.locator('[data-ref-chip="ex"]').click();
    await page.locator('[data-ignore-switch]').click();
    await settle(page, 500);
    ok(same(await cardIds(page), topIds(poolDb)), `${tag}：忽略排除清單後用「持有」（不含排除的限制），仍受僅限持有限制`);
    ok(await page.locator('[data-ref-chip="ex"]').getAttribute('data-ignoring') === 'true', `${tag}：忽略中`);
    ok((await store(page, SET_KEY)).ignoreExcluded === true, `${tag}：忽略排除記在本機`);
    await page.keyboard.press('Escape');

    // 重新載入：兩個設定都記住，看起來不像被重置
    await reload(page);
    ok(await page.locator('[data-ref-chip="own"]').getAttribute('data-own-state') === 'on', `${tag}：重新載入後僅限持有還是開啟`);
    ok(await page.locator('[data-ref-chip="ex"]').getAttribute('data-ignoring') === 'true' && (await page.locator('[data-ref-chip="ex"]').innerText()).includes('已忽略排除'), `${tag}：重新載入後忽略排除還是開啟`);
    ok(same(await cardIds(page), topIds(poolDb)), `${tag}：重新載入後結果相同`);

    // 設定頁的開關與凍結列是同一個狀態
    await gotoRoute(page, 'settings');
    ok(await page.locator('[data-owned-only-switch="settings"]').getAttribute('aria-checked') === 'true', `${tag}：設定頁的開關是開啟`);
    ok(await page.locator('[data-settings-excl]').isVisible() && await page.locator('[data-ignore-switch]').getAttribute('aria-checked') === 'true', `${tag}：設定頁也能管理排除清單與忽略排除`);
    await page.locator('[data-owned-only-switch="settings"]').click();
    await gotoRoute(page, 'compose');
    ok(await page.locator('[data-ref-chip="own"]').getAttribute('data-own-state') === 'off', `${tag}：在設定頁關掉，凍結列同步`);
    await settle(page, 400);
    ok((await store(page, SET_KEY)).ownedOnly === false, `${tag}：關閉也記住`);
    ok(await page.locator('[data-ref-chip="ex"]').isVisible(), `${tag}：排除標籤仍在`);
    await reload(page);
    ok(await page.locator('[data-ref-chip="own"]').getAttribute('data-own-state') === 'off', `${tag}：重新載入後維持關閉`);

    // 「重置設定」：僅限持有關閉、排除清空，但持有紀錄不動
    await page.locator('[data-ref-chip="own"]').click();
    await page.locator('[data-owned-only-switch="pop"]').click();
    await page.keyboard.press('Escape');
    if (phone(vw)) { await toggleConditions(page); await settle(page, 700); }
    await page.getByRole('button', { name: '重置設定' }).click();
    await settle(page, 500);
    ok(await page.locator('[data-ref-chip="own"]').getAttribute('data-own-state') === 'off' && await page.locator('[data-ref-chip="ex"]').count() === 0, `${tag}：重置設定 → 僅限持有關閉、排除清空`);
    ok((await store(page, OWNED_KEY)).items.length === mine.length, `${tag}：重置設定不影響持有紀錄`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// 還沒標記任何持有：限制不套用；持有太少湊不出組合：給提示
{
    const tag = 'F2 持有為空與不足';
    const { page } = await newPage({ width: 390, height: 844 });
    const chip = page.locator('[data-ref-chip="own"]');
    const before = await cardIds(page);
    await chip.click();
    await page.locator('[data-owned-only-switch="pop"]').click();
    await settle(page, 500);
    ok(await chip.getAttribute('data-own-state') === 'idle' && (await chip.innerText()).trim() === '僅限持有：未套用', `${tag}：沒有持有時顯示「未套用」`);
    ok(same(await cardIds(page), before) && await page.locator('article').count() === 10, `${tag}：沒標記任何持有時不套用限制，結果照舊`);
    ok(/未套用|還沒標記/.test(await page.locator('#bar-pop').innerText()), `${tag}：視窗說明`);
    await page.locator('#bar-pop [data-owned-go]').click();
    await settle(page, 300);
    ok(await page.locator('[data-owned-page]').isVisible() && await page.locator('#bar-pop').count() === 0, `${tag}：「前往持有記憶體」到持有頁並關閉視窗`);
    await page.context().close();

    // 只持有 1 隻高 Cost 的（活動記憶體），Cost 上限設得很低：開啟「僅限持有」後候選池裡沒有任何放得下的 → 說明是持有不夠
    const heavy = real.find(m => /^E/i.test(m.no) && m.cost > 30);
    const lim = await newPage({ width: 390, height: 844 }, { initScript: seed({
        [OWNED_KEY]: { v: 1, answered: true, items: [{ no: heavy.no, name: heavy.jpName, qty: 1 }] },
        [SET_KEY]: { v: 1, job: '聖騎士', level: 'manual', manualCost: 10, excluded: [] }
    }) });
    ok(await lim.page.locator('article').count() > 0 && await lim.page.locator('[data-owned-empty-hint]').count() === 0, `${tag}：關閉時有結果、沒有這個提示`);
    await lim.page.locator('[data-ref-chip="own"]').click();
    await lim.page.locator('[data-owned-only-switch="pop"]').click();
    await lim.page.keyboard.press('Escape');
    await settle(lim.page, 700);
    ok(await lim.page.locator('[data-owned-empty-hint]').isVisible() && await lim.page.locator('article').count() === 0, `${tag}：沒有結果時提示可能是持有不夠`);
    ok(await lim.page.locator('[data-ref-chip="own"]').isVisible(), `${tag}：沒有結果時「僅限持有」按鈕仍在，可以關掉`);
    await lim.page.locator('[data-ref-chip="own"]').click();
    await lim.page.locator('[data-owned-only-switch="pop"]').click();
    await lim.page.keyboard.press('Escape');
    await settle(lim.page, 700);
    ok(await lim.page.locator('article').count() > 0 && await lim.page.locator('[data-owned-empty-hint]').count() === 0, `${tag}：關掉後結果回來`);
    await lim.ctx.close();
}

// ======================== G. 設定頁、備份匯出入、重置所有本機紀錄 ========================
for (const [vw, vh] of [[390, 844], [1280, 900]]) {
    const tag = `G 設定頁 ${vw}px`;
    const mine = ownedEntries((m, i) => i % 4 === 0, 2);
    const { page, errors } = await newPage({ width: vw, height: vh }, { initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: mine }, [SET_KEY]: { v: 1, job: '賢者', level: '30', excluded: [{ no: real[1].no, name: real[1].jpName }, { no: real[2].no, name: real[2].jpName }] } }) });
    await gotoRoute(page, 'settings');
    const heads = (await page.locator('[data-settings-page] h3').allInnerTexts()).map(s => s.trim());
    ok(heads.join('|') === '持有記憶體編成|排除記憶體|外觀|備份與還原|資料狀態|關於|重置所有本機紀錄', `${tag}：區塊 ${heads.join('|')}`);
    ok((await page.locator('[data-settings-page]').innerText()).includes(`已持有 ${mine.length} / ${real.length}`), `${tag}：已持有數`);
    ok(await page.locator('[data-settings-page] a[href^="https://github.com/"]').count() === 2, `${tag}：關於有兩個外部連結`);
    ok(await page.locator('[data-settings-page] a[target="_blank"]').evaluateAll(els => els.every(e => /noopener/.test(e.rel))), `${tag}：外部連結 rel=noopener`);
    await page.screenshot({ path: SHOTS + `own_settings_${vw}.png`, fullPage: true });
    // 排除管理：恢復一隻
    await page.locator('[data-settings-excl] [data-restore-memory]').first().click();
    await settle(page, 300);
    ok(await page.locator('[data-settings-excl] [data-restore-memory]').count() === 1, `${tag}：設定頁可恢復排除`);
    await page.locator('[data-settings-excl] [data-restore-all]').click();
    ok(await page.locator('[data-settings-excl-none]').isVisible(), `${tag}：全部恢復後顯示沒有排除`);

    // 匯出
    await page.locator('[data-settings-export]').click();
    const dlg = page.locator('[data-backup-dialog="export"]');
    ok(await dlg.isVisible(), `${tag}：匯出視窗`);
    const text = await page.locator('[data-backup-text]').inputValue();
    const parsed = JSON.parse(text);
    ok(parsed.app === 'dqsg-memory-simulator' && parsed.v === 1 && parsed.job === '賢者' && parsed.level === '30' && parsed.owned.length === mine.length && parsed.owned.every(x => x[2] === 2), `${tag}：匯出內容 ${text.slice(0, 80)}…`);
    ok(await page.locator('[data-backup-text]').getAttribute('readonly') !== null, `${tag}：匯出的文字唯讀`);
    await page.screenshot({ path: SHOTS + `own_export_${vw}.png` });
    const dl = page.waitForEvent('download');
    await page.locator('[data-backup-download]').click();
    const file = await dl;
    ok(/^dqsg-memory-backup-\d{8}\.json$/.test(file.suggestedFilename()), `${tag}：下載檔名 ${file.suggestedFilename()}`);
    await page.keyboard.press('Escape');
    ok(await page.locator('[data-backup-dialog]').count() === 0 && await page.evaluate(() => document.activeElement && document.activeElement.dataset.settingsExport) === 'true', `${tag}：關閉後焦點回到按鈕`);

    // 匯入：先清掉再匯入
    await gotoRoute(page, 'owned');
    await page.locator('[data-owned-menu]').click();
    await page.locator('[data-owned-bulk="all-clear"]').click();
    ok(await ownedCountText(page) === '0', `${tag}：先清空持有`);
    await page.locator('[data-owned-menu]').click();
    await page.locator('[data-owned-import]').click();
    ok(await page.locator('[data-backup-dialog="import"]').isVisible(), `${tag}：從持有頁選單開匯入視窗`);
    ok(await page.locator('[data-backup-apply]').isDisabled(), `${tag}：沒有內容時「匯入」停用`);
    await page.locator('[data-backup-text]').fill('這不是備份');
    ok(await page.locator('[data-backup-error]').isVisible() && await page.locator('[data-backup-apply]').isDisabled(), `${tag}：格式錯誤顯示訊息並停用`);
    await page.locator('[data-backup-text]').fill(JSON.stringify({ app: 'other', v: 1, owned: [] }));
    ok(/不是這個工具/.test(await page.locator('[data-backup-error]').innerText()), `${tag}：別的工具的備份`);
    await page.locator('[data-backup-text]').fill(text);
    ok(await page.locator('[data-backup-summary]').isVisible() && !(await page.locator('[data-backup-apply]').isDisabled()), `${tag}：檢查通過顯示摘要`);
    const summary = await page.locator('[data-backup-summary]').innerText();
    ok(summary.includes(`持有 ${mine.length} 隻`) && summary.includes(`共 ${mine.length * 2} 張`) && summary.includes('賢者') && summary.includes('Lv 30'), `${tag}：摘要 ${summary}`);
    await page.screenshot({ path: SHOTS + `own_import_${vw}.png` });
    await page.locator('[data-backup-apply]').click();
    await settle(page, 400);
    ok(await page.locator('[data-backup-dialog]').count() === 0 && await ownedCountText(page) === String(mine.length), `${tag}：匯入後持有回來`);
    ok(/已匯入/.test(await page.locator('[data-toast-text]').innerText()), `${tag}：匯入完成提示`);
    ok(await qtyOfCell(page, real[0].id) === 2, `${tag}：張數也還原（2 張）`);

    // 以檔案匯入
    await page.locator('[data-owned-menu]').click();
    await page.locator('[data-owned-bulk="all-clear"]').click();
    await page.locator('[data-owned-menu]').click();
    await page.locator('[data-owned-import]').click();
    await page.locator('[data-backup-file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(text, 'utf8') });
    await settle(page, 300);
    ok(await page.locator('[data-backup-summary]').isVisible(), `${tag}：選擇檔案後也能檢查`);
    await page.locator('[data-backup-apply]').click();
    await settle(page, 300);
    ok(await ownedCountText(page) === String(mine.length), `${tag}：用檔案匯入`);

    // 回編成頁，職業與等級已還原
    await gotoRoute(page, 'compose');
    ok((await page.locator('[data-ref-chip="job"]').innerText()).includes('賢者'), `${tag}：匯入後職業還原為賢者`);

    // 重置所有本機紀錄（先進一次職業面板，讓兩個已讀旗標都是 true，重置後才看得出差別）
    await gotoRoute(page, 'jobpanel');
    ok((await store(page, UI_KEY)).ownedSeen === true && (await store(page, UI_KEY)).jobPanelSeen === true, `${tag}：重置前兩個 NEW 旗標都已記住`);
    await gotoRoute(page, 'settings');
    await page.locator('[data-settings-reset-all]').click();
    ok(await page.locator('[data-reset-all-dialog]').isVisible(), `${tag}：先跳出確認`);
    await page.keyboard.press('Escape');
    ok(await page.locator('[data-reset-all-dialog]').count() === 0 && (await store(page, OWNED_KEY)).items.length === mine.length, `${tag}：取消不會清除`);
    await page.locator('[data-settings-reset-all]').click();
    const nav = page.waitForNavigation();
    await page.locator('[data-reset-all-confirm]').click();
    await nav;
    await page.waitForSelector('[data-portrait-strip]', { state: 'attached' });
    await settle(page, 600);
    const o2 = await store(page, OWNED_KEY); const s2 = await store(page, SET_KEY);
    ok(o2 && o2.items.length === 0 && o2.answered === false, `${tag}：持有紀錄清空（重新載入後只剩預設）`);
    ok(s2 && s2.job === '聖騎士' && s2.level === '55' && s2.excluded.length === 0 && s2.ownedOnly === false, `${tag}：設定回到預設`);
    ok(!(await page.evaluate(() => location.hash)), `${tag}：網址的 # 也拿掉`);
    ok((await store(page, UI_KEY)).ownedSeen === false && (await store(page, UI_KEY)).jobPanelSeen === false, `${tag}：兩個 NEW 標示都重置`);
    ok(await store(page, VIEW_KEY) === null, `${tag}：持有頁記住的分頁與排序也清掉`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== H. 日文介面 ========================
{
    const tag = 'H 日文';
    const { page, errors } = await newPage({ width: 390, height: 844 }, { locale: 'ja-JP' });
    ok((await page.locator('[data-tab-bar]').innerText()).replace(/NEW|（新機能）|\s+/g, '').includes('編成所持メモリ職業パネル設定'), `${tag}：分頁列文字 ${await page.locator('[data-tab-bar]').innerText()}`);
    await gotoRoute(page, 'owned');
    await page.locator('[data-first-run="blank"]').click();
    const tabs = (await page.locator('[data-owned-tab]').allInnerTexts()).map(s => s.replace(/\s+/g, ''));
    ok(tabs[0].startsWith('すべて') && tabs[1].startsWith('ストーリー') && tabs[2].startsWith('イベント'), `${tag}：分頁是「すべて／ストーリー／イベント」 ${tabs.join('|')}`);
    await page.locator('[data-owned-filter]').click();
    const chips = (await page.locator('[data-owned-qty-chip]').allInnerTexts()).map(s => s.trim());
    ok(chips.join('|') === '0枚|1枚|2枚|3枚', `${tag}：持有數量「0枚」… ${chips.join('|')}`);
    await page.locator('[data-owned-done]').click();
    ok((await page.locator('[data-owned-dir]').innerText()).trim() === '', `${tag}：方向鈕只有圖示`);
    await page.locator('[data-owned-cell]').first().click({ button: 'right' });
    ok((await page.locator('#owned-detail').innerText()).includes('ストーリー') && (await page.locator('#owned-detail').innerText()).includes('コスト'), `${tag}：詳細面板日文`);
    await page.keyboard.press('Escape');
    await gotoRoute(page, 'compose');
    ok((await page.locator('[data-ref-chip="own"]').innerText()).trim() === '所持のみ：オフ', `${tag}：凍結列「所持のみ：オフ」`);
    await page.locator('[data-ref-chip="own"]').click();
    ok((await page.locator('#bar-pop').innerText()).includes('所持メモリ'), `${tag}：視窗日文`);
    await page.keyboard.press('Escape');
    await gotoRoute(page, 'settings');
    ok((await page.locator('[data-settings-page] h3').allInnerTexts()).length === 7, `${tag}：設定頁 7 個區塊（含外觀）`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

await browser.close();
console.log(`== owned_ui_cells pass ${counters.pass}, fail ${counters.fail} ==`);
process.exit(counters.fail ? 1 : 0);
