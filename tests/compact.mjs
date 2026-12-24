// 簡潔模式與排除確認的瀏覽器測試（對建置後的 index.html）。
import { newPage, noOverflow, slotsOf, SHOTS, browser, ok, counters, L, clickJob, idle, toggleConditions } from './harness.mjs';
import { realMemories } from './load.mjs';

const STAT_KEYS = ['hp', 'atk', 'matk', 'heal', 'def', 'mdef', 'dex'];
const KEYS = ['cost', ...STAT_KEYS, 'comp']; // 最後一格是「綜合」評分格

// 一張卡片的數值列：每格的 key、是否顯示、文字、位置
const statCells = (page, i) => page.locator('article').nth(i).locator('[data-compact-stats]').evaluate(row =>
    Array.from(row.children).map(el => {
        const r = el.getBoundingClientRect();
        const spans = el.querySelectorAll(':scope > span');
        return {
            key: el.dataset.statCell,
            visible: getComputedStyle(el).display !== 'none',
            narrow: el.dataset.statNarrow === 'true',
            label: spans[0] ? spans[0].textContent.trim() : '',
            value: spans[1] ? spans[1].textContent.replace(/\s+/g, ' ').trim() : '',
            top: r.top, height: r.height, left: r.left, right: r.right, width: r.width,
            highlighted: el.className.includes('ring-gold-400')
        };
    }));
const scorePill = async (page, i) => ((await page.locator('article').nth(i).locator('.rounded-full:has-text("評分"), .rounded-full:has-text("評価")').first().textContent()) || '').replace(/\D+/g, ' ').trim();

const openSettings = async (page, vw) => {
    if (vw < 1024) { await toggleConditions(page); await idle(page); }
};
const pickSort = async (page, value) => {
    await page.click('#sort-by');
    await page.click(`li[data-value="${value}"]`);
    await idle(page);
};

// ======================== A. 預設是簡潔模式（手機與桌面） ========================
for (const [vw, vh] of [[320, 700], [360, 800], [390, 844], [768, 900], [1280, 900]]) {
    const { page, errors } = await newPage({ width: vw, height: vh });
    const tag = `${vw}px`;
    const cards = page.locator('article');
    ok(await cards.count() === 10, `${tag}：簡潔模式應直接顯示 10 組，實際 ${await cards.count()}`);
    ok(await page.locator('article[data-card-compact="true"]').count() === 10, `${tag}：10 組都應是簡潔卡片`);
    ok(await page.locator('article[data-card-expanded="true"]').count() === 0, `${tag}：不應有展開的卡片`);
    ok(await page.locator('[data-slot-index]').count() === 0, `${tag}：簡潔模式不應有記憶體完整資訊格`);
    ok(await page.locator('[data-mini-portraits]').count() === 0, `${tag}：簡潔模式不應有收合列的小頭像`);
    ok(await page.locator('article [aria-expanded]').count() === 0, `${tag}：簡潔卡片沒有展開按鈕`);
    const strips = page.locator('article [data-portrait-strip]');
    ok(await strips.count() === 10, `${tag}：每組一排配置圖`);
    ok(await page.locator('article [data-compact-stats]').count() === 10, `${tag}：每組一行數值`);
    // 按鈕狀態
    ok(await page.locator('[data-view-mode="compact"]').getAttribute('aria-pressed') === 'true', `${tag}：簡潔模式預設為按下`);
    ok(await page.locator('[data-view-mode="top3"]').getAttribute('aria-pressed') === 'false', `${tag}：前 3 組未按下`);
    ok(await page.locator('[data-view-mode="all"]').getAttribute('aria-pressed') === 'false', `${tag}：全部展開未按下`);
    ok(await page.getByRole('button', { name: '完整細節', exact: true }).getAttribute('aria-pressed') === 'false', `${tag}：完整細節未按下`);
    ok(await page.locator('[data-view-mode="compact"]').innerText() === '簡潔模式', `${tag}：按鈕文字`);
    ok(await noOverflow(page), `${tag}：不應橫向捲動`);

    // 標題列保留：排名、與 #1 差距（#2 起）、評分、複製
    for (const i of [0, 1, 9]) {
        const c = cards.nth(i);
        const head = await c.locator('> div').first().innerText();
        ok(head.includes(`#${i + 1}`) && /評分/.test(head) && /複製/.test(head), `${tag} #${i + 1}：標題列內容「${head.replace(/\n/g, ' ')}」`);
        if (i > 0) ok(/差|同分/.test(head), `${tag} #${i + 1}：應顯示與 #1 的差距`);
    }

    // 每組的數值只有一行：顯示中的格頂端相同、高度不高
    for (let i = 0; i < 10; i++) {
        const cells = (await statCells(page, i)).filter(c => c.visible);
        const tops = cells.map(c => Math.round(c.top));
        ok(Math.max(...tops) - Math.min(...tops) <= 1, `${tag} #${i + 1}：數值應在同一行 ${tops}`);
        ok(Math.max(...cells.map(c => c.height)) <= 70, `${tag} #${i + 1}：數值列高度 ${Math.max(...cells.map(c => c.height))}`);
        const card = await cards.nth(i).boundingBox();
        ok(cells.every(c => c.left >= card.x - 0.5 && c.right <= card.x + card.width + 0.5), `${tag} #${i + 1}：數值格不應超出卡片`);
        // 文字不換行：每格的 label 與 value 都只有一行
        const wrapped = await cards.nth(i).locator('[data-stat-cell]').evaluateAll(els => els.filter(e => getComputedStyle(e).display !== 'none')
            .some(e => Array.from(e.querySelectorAll(':scope > span')).some(s => s.getBoundingClientRect().height > 26)));
        ok(!wrapped, `${tag} #${i + 1}：數值或標籤不應換行`);
    }

    // 綜合評分：窄版＝總 Cost、攻、魔、綜合（HP 不顯示，讓位給綜合格）；寬版＝總 Cost ＋ 全部 7 項能力 ＋ 綜合
    const c0 = await statCells(page, 0);
    ok(JSON.stringify(c0.map(c => c.key)) === JSON.stringify(KEYS), `${tag}：格子順序 ${c0.map(c => c.key)}`);
    const wide = vw >= 640 ? true : false; // 卡片寬度 ≥ 36rem（576px）才會全部顯示
    const vis = c0.filter(c => c.visible).map(c => c.key).join(',');
    if (vw <= 390) ok(vis === 'cost,atk,matk,comp', `${tag}：綜合評分窄版應顯示 cost,atk,matk,comp，實際 ${vis}`);
    if (vw >= 768) ok(vis === KEYS.join(','), `${tag}：寬版應顯示全部 9 格，實際 ${vis}`);
    ok(c0.filter(c => c.highlighted).map(c => c.key).join(',') === 'atk,matk,comp', `${tag}：綜合評分應標示攻、魔、綜合`);

    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join(' | ')}`);
    if (vw === 360 || vw === 1280) {
        const h = await page.locator('section[aria-labelledby="results-title"]').evaluate(el => el.getBoundingClientRect().height);
        console.log(`  ${tag}：結果區總高度 ${Math.round(h)}px（10 組）`);
        // 凍結列多了「僅限持有」膠囊，360px 寬時會多折一行（約 34px），所以上限從 3100 放寬到 3140
        if (vw === 360) ok(h < 3140, `${tag}：10 組總高度 ${h} 應在 3140px 內`);
    }
    await page.context().close();
}

// ======================== B. 數值與完整卡片一致 ========================
{
    const { page } = await newPage({ width: 390, height: 844 });
    const compactVals = [];
    for (let i = 0; i < 10; i++) compactVals.push((await statCells(page, i)).map(c => c.value.replace(/\s+/g, '')));
    await page.click('[data-view-mode="all"]');
    await page.waitForSelector('article[data-card-expanded="true"]');
    ok(await page.locator('article[data-card-expanded="true"]').count() === 10, '全部展開應有 10 組展開');
    for (let i = 0; i < 10; i++) {
        const grid = await page.locator('article').nth(i).locator('div.grid.grid-cols-3').first().locator('> div').evaluateAll(els => els.map(e => e.querySelectorAll(':scope > span')[1].textContent.replace(/\s+/g, '')));
        // 展開版的第一格是「280/280」格式（內含子 span）；其餘是數字
        const cost = await page.locator('article').nth(i).locator('div.grid.grid-cols-3').first().locator('> div').first().innerText();
        ok(grid.slice(1).join(',') === compactVals[i].slice(1, 9).join(','), `#${i + 1}：簡潔模式數值 ${compactVals[i].slice(1, 9)} 與展開版 ${grid.slice(1)} 一致（含綜合）`);
        ok(compactVals[i][0] === cost.replace(/\s+/g, '').replace(/^[^\d]*/, ''), `#${i + 1}：總 Cost 一致 ${compactVals[i][0]} / ${cost.replace(/\n/g, ' ')}`);
    }
    await page.context().close();
}

// ======================== C. 各排序基準：窄版顯示哪幾格、排序基準格＝標題評分 ========================
for (const [vw, job] of [[360, '戰士'], [390, '聖騎士']]) { // 聖騎士是預設職業，仍明確點一次以確保狀態
    const { page, errors } = await newPage({ width: vw, height: 844 });
    await openSettings(page, vw);
    await clickJob(page, job);
    await idle(page);
    const expectVisible = {
        comprehensive: ['cost', 'atk', 'matk', 'comp'],
        atk_matk: ['cost', 'atk', 'matk', 'comp'], // 攻擊+魔力：不顯示加總，顯示 總Cost、攻、魔、綜合
        atk: ['cost', 'atk', 'matk', 'comp'],
        matk: ['cost', 'atk', 'matk', 'comp'],
        atk_dex: ['cost', 'atk', 'matk', 'dex', 'comp'], // 攻擊+靈巧：不顯示加總，顯示 總Cost、攻、魔、巧、綜合
        heal: ['cost', 'atk', 'matk', 'heal', 'comp'],
        def: ['cost', 'atk', 'matk', 'def', 'comp'],
        mdef: ['cost', 'atk', 'matk', 'mdef', 'comp'],
        dex: ['cost', 'atk', 'matk', 'dex', 'comp'],
        hp: ['cost', 'hp', 'atk', 'matk', 'comp']
    };
    const hotKeys = { comprehensive: 'atk,matk,comp', atk_matk: 'atk,matk', atk: 'atk', matk: 'matk', atk_dex: 'atk,dex', heal: 'heal', def: 'def', mdef: 'mdef', dex: 'dex', hp: 'hp' };
    for (const sort of Object.keys(expectVisible)) {
        if (sort !== 'comprehensive') await pickSort(page, sort);
        await page.waitForFunction(() => document.querySelectorAll('article').length > 0);
        const tag = `${vw}px ${job} 排序 ${sort}`;
        ok(await page.locator('article[data-card-compact="true"]').count() === 10, `${tag}：仍應顯示 10 組簡潔卡片，實際 ${await page.locator('article').count()}`);
        for (let i = 0; i < 10; i++) {
            const cells = await statCells(page, i);
            const vis = cells.filter(c => c.visible).map(c => c.key);
            ok(JSON.stringify(vis) === JSON.stringify(expectVisible[sort]), `${tag} #${i + 1}：顯示的格 ${vis}，預期 ${expectVisible[sort]}`);
            const tops = cells.filter(c => c.visible).map(c => Math.round(c.top));
            ok(Math.max(...tops) - Math.min(...tops) <= 1, `${tag} #${i + 1}：同一行`);
            const hot = cells.filter(c => c.highlighted).map(c => c.key).sort().join(',');
            const wantHot = hotKeys[sort].split(',').sort().join(',');
            ok(hot === wantHot, `${tag} #${i + 1}：標示的格 ${hot}，預期 ${wantHot}`);
            if (sort === 'atk_matk') {
                // 攻擊+魔力：不放加總格；標題評分仍是 攻+魔
                ok(!cells.find(c => c.key === 'sort'), `${tag} #${i + 1}：不應有加總格`);
                const pill = await scorePill(page, i);
                const num = (k) => Number(cells.find(c => c.key === k).value);
                ok(num('atk') + num('matk') === Number(pill), `${tag} #${i + 1}：攻 ${num('atk')} + 魔 ${num('matk')} 應等於評分 ${pill}`);
            } else if (sort === 'atk_dex') {
                // 攻擊+靈巧：數值列不放加總，只放 攻、魔、巧；標題評分仍是 攻+巧
                ok(!cells.find(c => c.key === 'sort'), `${tag} #${i + 1}：不應有加總格`);
                const pill = await scorePill(page, i);
                const num = (k) => Number(cells.find(c => c.key === k).value);
                ok(num('atk') + num('dex') === Number(pill), `${tag} #${i + 1}：攻 ${num('atk')} + 巧 ${num('dex')} 應等於評分 ${pill}`);
                const vis = cells.filter(c => c.visible).map(c => c.label.replace(/\s+/g, ''));
                ok(vis[3] === '靈巧' || vis[3].endsWith('巧'), `${tag} #${i + 1}：第 4 格應是巧，實際 ${vis}`);
            } else if (!['comprehensive'].includes(sort)) {
                // 單一能力值的排序：評分就是該格的數值
                const key = sort;
                const pill = await scorePill(page, i);
                ok(Number(cells.find(c => c.key === key).value) === Number(pill), `${tag} #${i + 1}：評分 ${pill} 應等於 ${key} 的數值 ${cells.find(c => c.key === key).value}`);
            }
        }
        ok(await noOverflow(page), `${tag}：不應橫向捲動`);
    }
    ok(errors.length === 0, `${job}：頁面錯誤 ${errors.join(' | ')}`);
    await page.context().close();
}

// ======================== D. 寬版：攻擊+魔力同樣一行 9 格（含綜合）、沒有加總格 ========================
{
    const { page } = await newPage({ width: 1280, height: 900 });
    await pickSort(page, 'atk_matk');
    const cells = await statCells(page, 0);
    ok(cells.filter(c => c.visible).map(c => c.key).join(',') === KEYS.join(','), '寬版：atk_matk 顯示 9 格：' + cells.filter(c => c.visible).map(c => c.key));
    ok(!cells.find(c => c.key === 'sort'), '寬版：不應有加總格');
    await page.context().close();
}

// ======================== E. 顯示方式切換與完整細節 ========================
{
    const { page } = await newPage({ width: 390, height: 844 });
    const mode = (m) => page.locator(`[data-view-mode="${m}"]`);
    const detailBtn = page.getByRole('button', { name: '完整細節', exact: true });
    const pressed = async () => [await mode('compact').getAttribute('aria-pressed'), await mode('top3').getAttribute('aria-pressed'), await mode('all').getAttribute('aria-pressed')].join();

    await mode('top3').click();
    ok(await pressed() === 'false,true,false', '切到前 3 組：按鈕狀態 ' + await pressed());
    ok(await page.locator('article[data-card-expanded="true"]').count() === 3 && await page.locator('article[data-card-expanded="false"]').count() === 7, '前 3 組：展開 3、收合 7');
    ok(await page.locator('article[data-card-compact="true"]').count() === 0, '前 3 組：沒有簡潔卡片');
    ok(await page.locator('[data-slot-index]').count() >= 9, '前 3 組：有記憶體資訊格');
    ok(await page.locator('[data-mini-portraits]').count() === 7, '前 3 組：收合的 7 組有小頭像');
    // 個別卡片可自行展開
    await page.locator('article[data-card-expanded="false"]').first().locator('[aria-expanded]').click();
    ok(await page.locator('article[data-card-expanded="true"]').count() === 4, '點收合卡片的標題可展開它');
    // 切到全部展開
    await mode('all').click();
    ok(await pressed() === 'false,false,true' && await page.locator('article[data-card-expanded="true"]').count() === 10, '全部展開：10 組');
    // 回到前 3 組：個別設定重置
    await mode('top3').click();
    ok(await page.locator('article[data-card-expanded="true"]').count() === 3, '回到前 3 組：只剩 3 組展開（個別展開已重置）');
    // 回簡潔
    await mode('compact').click();
    ok(await pressed() === 'true,false,false' && await page.locator('article[data-card-compact="true"]').count() === 10, '回到簡潔模式');

    // 簡潔模式下按完整細節：改成前 3 組並開啟完整細節
    await detailBtn.click();
    ok(await pressed() === 'false,true,false' && await detailBtn.getAttribute('aria-pressed') === 'true', '簡潔模式按完整細節：切到前 3 組並按下完整細節 ' + await pressed());
    const slotTextDetailed = await page.locator('article[data-card-expanded="true"]').first().locator('[data-slot-index]').first().innerText();
    ok(/回/.test(slotTextDetailed) || /守/.test(slotTextDetailed) || /巧/.test(slotTextDetailed), '完整細節：每格列出全部能力 ' + slotTextDetailed.replace(/\n/g, ' '));
    // 再按一次關閉，維持前 3 組
    await detailBtn.click();
    ok(await detailBtn.getAttribute('aria-pressed') === 'false' && await pressed() === 'false,true,false', '再按完整細節：關閉但維持前 3 組');
    // 開啟完整細節後按簡潔模式：完整細節一併關閉
    await detailBtn.click();
    await mode('compact').click();
    ok(await detailBtn.getAttribute('aria-pressed') === 'false', '回簡潔模式時完整細節應關閉');
    ok(await noOverflow(page), '切換後不應橫向捲動');
    await page.context().close();
}

// ======================== F. 排除要先確認（簡潔模式的頭像、展開卡片的 ⊘ 都一樣） ========================
{
    const { page, errors } = await newPage({ width: 390, height: 844 });
    const dialog = page.locator('[role="dialog"][aria-modal="true"]');
    const portraitBtn = (card, slot) => page.locator('article').nth(card).locator(`[data-portrait-slot="${slot}"] button[data-portrait-exclude]`);
    const names = () => page.locator('article [data-portrait-slot] > span:nth-of-type(2)').allTextContents();
    const toast = page.locator('[role="status"]:has-text("已排除")');

    ok(await page.locator('[data-exclude-hint]').count() === 1, '應有「點記憶體圖像可排除」提示');
    const target = portraitBtn(0, 1);
    const targetId = await target.getAttribute('data-portrait-exclude');
    const aria = await target.getAttribute('aria-label');
    ok(/排除/.test(aria) && /Cost \d+/.test(aria), '頭像按鈕的輔助科技名稱：' + aria);
    const bb = await target.boundingBox();
    ok(bb.width >= 44 && bb.height >= 44, `頭像按鈕觸控範圍 ${bb.width}x${bb.height}`);
    const before = await names();
    const nameOf = await page.locator('article').nth(0).locator('[data-portrait-slot="1"] > span:nth-of-type(2)').getAttribute('title');

    // 1) 點頭像：只跳確認，不排除
    await target.click();
    ok(await dialog.count() === 1, '點頭像應跳出確認視窗');
    ok(await toast.count() === 0, '確認前不應已排除（沒有提示列）');
    ok((await names()).join('|') === before.join('|'), '確認前結果不應改變');
    ok(await page.locator('[data-exclude-dialog-name]').innerText() === nameOf, '視窗應顯示該記憶體名稱 ' + nameOf);
    ok(await dialog.getAttribute('aria-labelledby') === 'exclude-dialog-title' && await dialog.getAttribute('aria-describedby') === 'exclude-dialog-desc', '視窗應有標題與說明的關聯');
    ok(await page.evaluate(() => document.activeElement && document.activeElement.hasAttribute('data-exclude-cancel')), '預設焦點應在「取消」');
    ok(await page.evaluate(() => document.body.style.overflow === 'hidden'), '開啟時背景鎖住捲動');
    const dbox = await dialog.boundingBox();
    ok(dbox.x >= 0 && dbox.x + dbox.width <= 390 && dbox.y >= 0 && dbox.y + dbox.height <= 844, `視窗在畫面內 ${JSON.stringify(dbox)}`);
    await page.screenshot({ path: SHOTS + 'c_dialog_390.png' });
    // Tab 循環只在視窗內
    const focusSeq = [];
    for (let k = 0; k < 4; k++) { await page.keyboard.press('Tab'); focusSeq.push(await page.evaluate(() => document.activeElement.hasAttribute('data-exclude-confirm') ? 'ok' : (document.activeElement.hasAttribute('data-exclude-cancel') ? 'cancel' : 'OUT'))); }
    ok(focusSeq.join() === 'ok,cancel,ok,cancel', 'Tab 應在兩個按鈕間循環：' + focusSeq);
    await page.keyboard.press('Shift+Tab');
    ok(await page.evaluate(() => document.activeElement.hasAttribute('data-exclude-confirm')), 'Shift+Tab 從取消回到確認');

    // 2) Esc 取消：焦點回到原本的頭像、背景捲動恢復
    await page.keyboard.press('Escape');
    ok(await dialog.count() === 0, 'Esc 應關閉視窗');
    ok(await page.evaluate(() => document.body.style.overflow !== 'hidden'), '關閉後恢復背景捲動');
    ok(await page.evaluate((id) => document.activeElement && document.activeElement.getAttribute('data-portrait-exclude') === id, targetId), '取消後焦點應回到原本的頭像');
    ok(await toast.count() === 0 && (await names()).join('|') === before.join('|'), '取消後不排除');

    // 3) 取消按鈕、點背景
    await target.click();
    await page.locator('[data-exclude-cancel]').click();
    ok(await dialog.count() === 0 && await toast.count() === 0, '按取消：不排除');
    await target.click();
    await page.mouse.click(8, 8);
    ok(await dialog.count() === 0 && await toast.count() === 0, '點背景：不排除');
    // 點視窗內部不應關閉
    await target.click();
    await page.locator('#exclude-dialog-desc').click();
    ok(await dialog.count() === 1, '點視窗內文字不應關閉');
    await page.keyboard.press('Escape');

    // 4) 確認：真的排除、出現復原提示、該記憶體從所有結果消失
    await target.click();
    await page.locator('[data-exclude-confirm]').click();
    await idle(page);
    ok(await dialog.count() === 0, '確認後視窗關閉');
    ok(await toast.count() === 1 && (await toast.innerText()).includes(nameOf), '確認後出現「已排除 …」提示 ' + (await toast.allInnerTexts()));
    const after = await names();
    ok(!after.some(n => before.length && n === before[1]) || before[1] !== after[1], '被排除的記憶體不應再出現在原位');
    ok(await page.evaluate((id) => !document.querySelector(`[data-portrait-exclude="${id}"]`), targetId), '被排除的記憶體不應出現在任何結果的配置圖');
    ok(await page.locator('article[data-card-compact="true"]').count() === 10, '排除後仍是 10 組簡潔卡片');
    ok(await page.evaluate(() => document.activeElement && document.activeElement !== document.body), '確認後焦點不應掉到頁面最上層（body）');
    // 復原
    await page.getByRole('button', { name: '復原' }).click();
    await idle(page);
    ok(await page.locator(`[data-portrait-exclude="${targetId}"]`).count() >= 1, '復原後該記憶體回到結果');

    // 5) 展開卡片裡的 ⊘ 是專用小按鈕：不需確認，一按就排除（仍可復原）
    await page.click('[data-view-mode="top3"]');
    const ban = page.locator('article[data-card-expanded="true"]').first().locator('[data-slot-index] button[title]').first();
    const banName = await page.locator('article[data-card-expanded="true"]').first().locator('[data-slot-index]').first().locator('[title]').first().getAttribute('title');
    await ban.click();
    await idle(page);
    ok(await dialog.count() === 0, '⊘ 按鈕不應跳確認視窗');
    ok(await toast.count() === 1, '⊘ 按鈕一按就排除，並出現復原提示');
    await page.getByRole('button', { name: '復原' }).click();
    await idle(page);
    ok(await toast.count() === 0 || !(await toast.innerText()).includes('已排除'), '⊘ 排除後可復原');
    // 展開卡片裡點頭像仍要確認
    await page.locator('article[data-card-expanded="true"]').first().locator('button[data-portrait-exclude]').first().click();
    ok(await dialog.count() === 1, '展開卡片裡點頭像仍要確認');
    await page.keyboard.press('Escape');
    ok(errors.length === 0, '排除流程頁面錯誤 ' + errors.join(' | '));
    await page.context().close();
}

// ======================== H. 預設職業＝聖騎士；重置設定也回到聖騎士 ========================
for (const vw of [390, 1280]) {
    const { page } = await newPage({ width: vw, height: 844 });
    const head = await page.locator('[data-ref-chip="job"]').innerText();
    ok(/聖騎士 · Cost 393/.test(head), `${vw}px：預設職業應是聖騎士（Cost 393），實際 ${head}`);
    ok(await page.locator('article').first().locator('[data-portrait-slot]').count() === 4, `${vw}px：預設為 4 格`);
    if (vw < 1024) { await toggleConditions(page); await idle(page); }
    ok(await page.getByRole('button', { name: '聖騎士', exact: true }).evaluate(el => el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-current') === 'true' || /bg-(blue|indigo|slate)-[6-9]00/.test(el.className)), `${vw}px：聖騎士按鈕應是選取狀態`);
    await clickJob(page, '戰士');
    await idle(page);
    ok(await page.locator('article').first().locator('[data-portrait-slot]').count() === 3, `${vw}px：切到戰士後 3 格`);
    await page.getByRole('button', { name: '重置設定' }).first().click();
    await idle(page);
    ok(await page.locator('article').first().locator('[data-portrait-slot]').count() === 4, `${vw}px：重置設定後回到聖騎士（4 格）`);
    await page.context().close();
}

// ======================== H2. 與 #1 不同的記憶體：頭像外圍有藍色細框（簡潔與展開都有），#1 自己沒有 ========================
{
    const { page } = await newPage({ width: 390, height: 844 });
    const check = async (tag) => {
        const info = await page.evaluate(() => {
            const cards = Array.from(document.querySelectorAll('article'));
            const ids = (c) => Array.from(c.querySelectorAll('button[data-portrait-exclude]')).map(b => b.getAttribute('data-portrait-exclude'));
            const first = new Set(ids(cards[0]));
            let framed = 0, shouldFrame = 0, wrong = 0, firstFramed = 0;
            cards.forEach((c, i) => {
                Array.from(c.querySelectorAll('button[data-portrait-exclude]')).forEach(b => {
                    const has = /ring-indigo-300/.test(b.className) && getComputedStyle(b).boxShadow !== 'none';
                    const want = i > 0 && !first.has(b.getAttribute('data-portrait-exclude'));
                    if (has) framed++;
                    if (want) shouldFrame++;
                    if (has !== want) wrong++;
                    if (i === 0 && has) firstFramed++;
                });
            });
            return { framed, shouldFrame, wrong, firstFramed };
        });
        ok(info.shouldFrame > 0, `${tag}：應該要有與 #1 不同的記憶體可檢查（${info.shouldFrame}）`);
        ok(info.wrong === 0, `${tag}：藍框應只出現在與 #1 不同的記憶體上，錯誤 ${info.wrong} 處（框 ${info.framed} / 應有 ${info.shouldFrame}）`);
        ok(info.firstFramed === 0, `${tag}：#1 自己不應有藍框`);
    };
    await check('簡潔模式');
    await page.click('[data-view-mode="all"]');
    await page.waitForSelector('article[data-card-expanded="true"]');
    await check('展開卡片');
    // 資訊卡內仍標示「與 #1 不同」
    const diffTagsAlt = await page.locator('article[data-card-expanded="true"] [data-slot-index]').evaluateAll(els => els.filter(e => /ring-indigo-200/.test(e.className)).length);
    ok(diffTagsAlt > 0, '資訊卡內應仍有「不同」的標示：' + diffTagsAlt);
    await page.context().close();
}

// ======================== I. 桌面版開「選擇特殊效果」不預設點進搜尋欄 ========================
{
    const { page } = await newPage({ width: 1280, height: 900 });
    const trigger = page.locator('button[aria-controls="effects-panel"]').first();
    await trigger.click();
    await page.waitForSelector('#effects-panel');
    await idle(page);
    const active = await page.evaluate(() => { const a = document.activeElement; return { tag: a.tagName, type: a.getAttribute('type'), id: a.id, inDialog: !!a.closest('#effects-panel') }; });
    ok(!(active.tag === 'INPUT'), '開啟效果視窗時焦點不應在輸入欄：' + JSON.stringify(active));
    ok(active.inDialog, '焦點應在對話框內：' + JSON.stringify(active));
    // 直接打字不會跑進搜尋欄
    await page.keyboard.type('abc');
    ok(await page.locator('#effects-panel input[type="search"]').inputValue() === '', '開啟後直接打字不應進搜尋欄');
    // Tab 進入第一個控制項（在視窗內）；Shift+Tab 從視窗本體回到最後一個，不會跑到背景
    await page.keyboard.press('Tab');
    ok(await page.evaluate(() => !!document.activeElement.closest('#effects-panel') && document.activeElement.id !== 'effects-panel'), 'Tab 應進入視窗內第一個控制項');
    await page.keyboard.press('Escape');
    await idle(page);
    ok(await page.locator('#effects-panel').count() === 0, 'Esc 關閉視窗');
    ok(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('aria-controls') === 'effects-panel'), '關閉後焦點回到「選擇特殊效果」按鈕');
    // 再開一次：Shift+Tab 不會漏到背景
    await trigger.click();
    await page.waitForSelector('#effects-panel');
    await page.keyboard.press('Shift+Tab');
    ok(await page.evaluate(() => !!document.activeElement.closest('#effects-panel')), 'Shift+Tab 不應離開視窗');
    // 搜尋欄仍可手動點擊使用
    await page.locator('#effects-panel input[type="search"]').click();
    await page.keyboard.type('炎');
    ok(await page.locator('#effects-panel input[type="search"]').inputValue() === '炎', '手動點搜尋欄仍可輸入');
    ok(await page.evaluate(() => document.activeElement.getAttribute('type') === 'search'), '點搜尋欄後焦點在搜尋欄');
    await page.keyboard.press('Escape');
    await page.context().close();
}

// ======================== J. 凍結列的「排除記憶體」標籤、彈窗與「忽略排除」 ========================
{
    const sigOf = (page) => page.evaluate(() => Array.from(document.querySelectorAll('article')).map(c => Array.from(c.querySelectorAll('button[data-portrait-exclude]')).map(b => b.dataset.portraitExclude).join(',')).join('|'));
    const dialogLoc = (page) => page.locator('[role="dialog"][aria-modal="true"]');
    const toastLoc = (page) => page.locator('[role="status"]:has-text("排除")').filter({ hasNotText: '成功載入' });
    const chipBtn = (page) => page.locator('[data-ref-chip="ex"]');
    const settle = (page) => idle(page);
    // 用頭像排除一張（含確認）
    const excludeByPortrait = async (page, card, slot) => {
        const btn = page.locator('article').nth(card).locator(`[data-portrait-slot="${slot}"] button[data-portrait-exclude]`);
        const id = await btn.getAttribute('data-portrait-exclude');
        await btn.click();
        const name = await page.locator('[data-exclude-dialog-name]').innerText();
        await page.locator('[data-exclude-confirm]').click();
        await settle(page);
        return { id, name };
    };

    for (const [vw, vh] of [[360, 800], [390, 844], [1280, 900]]) {
        const tag = `排除標籤 ${vw}px`;
        const { page, errors } = await newPage({ width: vw, height: vh });
        // J1. 沒有排除時：沒有標籤；設定面板沒有紅色清單；摘要沒有「排除」
        ok(await page.locator('[data-ref-chip="ex"]').count() === 0, `${tag}：沒有排除時不應有標籤`);
        const sig0 = await sigOf(page);
        const a = await excludeByPortrait(page, 0, 0);
        const b = await excludeByPortrait(page, 0, 1);
        const sig1 = await sigOf(page);
        ok(sig1 !== sig0, `${tag}：排除後結果應改變`);
        ok(await page.locator('[data-ref-chip="ex"]').count() === 1, `${tag}：排除後出現標籤`);
        const chip = chipBtn(page);
        ok((await chip.innerText()).trim() === '排除記憶體 2', `${tag}：標籤文字「${(await chip.innerText()).trim()}」`);
        ok(/bg-red-50/.test(await chip.getAttribute('class')) && await chip.getAttribute('data-ignoring') === 'false', `${tag}：標籤是紅色`);
        ok(await chip.getAttribute('aria-expanded') === 'false', `${tag}：預設收合`);
        // 只有一個入口：在結果上方的凍結列裡，最上方狀態列已沒有排除標籤
        const cb = await chip.boundingBox();
        ok(await page.locator('[data-ref-bar] [data-ref-chip="ex"]').count() === 1, `${tag}：標籤在凍結列裡`);
        ok(await page.locator('main [role="status"]').first().locator('xpath=..').locator('button').count() === 0, `${tag}：資料狀態列沒有排除標籤`);
        ok(cb.x + cb.width <= vw - 8, `${tag}：標籤不應超出畫面`);
        ok(await noOverflow(page), `${tag}：不應橫向捲動`);
        // 設定面板不再有紅色清單、條件鈕上沒有「排除」
        if (vw < 1024) {
            ok(!(await page.locator('[data-open-conditions]').innerText()).includes('排除'), `${tag}：條件鈕不應有「排除」`);
        }
        ok(await page.locator('#settings-panel').getByText('已排除的記憶體').count() === 0 || vw < 1024, `${tag}：設定面板不再有排除清單`);

        // J3. 點開：浮在上面，不推開版面
        const titleY0 = await page.locator('#results-title').evaluate(el => el.getBoundingClientRect().top + window.scrollY);
        await chip.click();
        ok(await chip.getAttribute('aria-expanded') === 'true', `${tag}：點開後 aria-expanded`);
        const panel = page.locator('#bar-pop');
        ok(await panel.count() === 1, `${tag}：面板出現`);
        const titleY1 = await page.locator('#results-title').evaluate(el => el.getBoundingClientRect().top + window.scrollY);
        ok(titleY0 === titleY1, `${tag}：面板是浮層，不應推開版面 ${titleY0} → ${titleY1}`);
        const pb = await panel.boundingBox();
        ok(pb.x >= 0 && pb.x + pb.width <= vw + 0.5, `${tag}：面板在畫面內 ${JSON.stringify(pb)}`);
        if (vw >= 768) ok(pb.width <= 441 && pb.x <= cb.x + cb.width, `${tag}：寬螢幕彈窗固定寬度（≤440）、不超過標籤右側 ${pb.x}/${cb.x}/${pb.width}`);
        else ok(pb.width >= vw - 40, `${tag}：手機彈窗接近整寬 ${pb.width}`);
        // 彈窗上緣貼在標籤正下方（箭頭 10px），不隔著其他列
        ok(Math.abs(pb.y - (cb.y + cb.height) - 10) <= 3, `${tag}：彈窗上緣貼在標籤正下方 gap=${Math.round(pb.y - (cb.y + cb.height))}`);
        const notch = await page.locator('[data-bar-pop-notch]').boundingBox();
        ok(notch.x + notch.width / 2 >= cb.x - 1 && notch.x + notch.width / 2 <= cb.x + cb.width + 1, `${tag}：小箭頭對準標籤 ${Math.round(notch.x + notch.width / 2)} / ${Math.round(cb.x)}–${Math.round(cb.x + cb.width)}`);
        const txt = await panel.innerText();
        ok(txt.includes('已排除的記憶體 (2)') && txt.includes(a.name) && txt.includes(b.name) && txt.includes('全部恢復') && txt.includes('忽略排除清單'), `${tag}：面板內容 ${txt.replace(/\n/g, ' ')}`);
        ok(await page.locator('[data-ignore-switch]').getAttribute('aria-checked') === 'false', `${tag}：忽略開關預設關閉`);
        if (vw === 390) await page.screenshot({ path: SHOTS + 'c_excl_open_390.png' });

        // J4. 關閉方式
        await page.keyboard.press('Escape');
        ok(await panel.count() === 0 && await chip.getAttribute('aria-expanded') === 'false', `${tag}：Esc 關閉`);
        ok(await page.evaluate(() => document.activeElement && document.activeElement.matches('[data-ref-chip="ex"]')), `${tag}：Esc 後焦點回到標籤`);
        await chip.click(); await chip.click();
        ok(await panel.count() === 0, `${tag}：再點標籤關閉`);
        await chip.click();
        await page.mouse.click(6, vh - 90); // 畫面最底部是固定的分頁列（手機），點它會換頁；改點分頁列上方的左邊緣空白處
        ok(await panel.count() === 0, `${tag}：點面板外關閉`);
        // 點面板內文字不應關閉
        await chip.click();
        await page.locator('#bar-pop p').click();
        ok(await panel.count() === 1, `${tag}：點面板內不應關閉`);

        // J5. 忽略排除：結果回到未排除；標籤變黃；清單保留
        await page.locator('[data-ignore-switch]').click();
        await settle(page);
        ok(await page.locator('[data-ignore-switch]').getAttribute('aria-checked') === 'true', `${tag}：開關打開`);
        ok((await chip.innerText()).trim() === '已忽略排除 2' && /bg-amber-50/.test(await chip.getAttribute('class')) && await chip.getAttribute('data-ignoring') === 'true', `${tag}：標籤變黃色「已忽略排除」`);
        ok(await sigOf(page) === sig0, `${tag}：忽略排除後結果應與未排除時相同`);
        ok(await panel.count() === 1, `${tag}：切換開關後面板維持開啟`);
        ok((await panel.innerText()).includes('已排除的記憶體 (2)'), `${tag}：忽略時清單保留`);
        // 關掉忽略：回到排除後的結果
        await page.locator('[data-ignore-switch]').click();
        await settle(page);
        ok(await sigOf(page) === sig1 && (await chip.innerText()).trim() === '排除記憶體 2', `${tag}：關掉忽略後回到排除後的結果`);
        await page.keyboard.press('Escape');

        // J7. 邊界：忽略中，又對「已在排除清單」的記憶體按排除
        await chip.click();
        await page.locator('[data-ignore-switch]').click();
        await settle(page);
        await page.keyboard.press('Escape');
        const ignoredBtn = page.locator(`article button[data-portrait-exclude="${a.id}"]`).first();
        ok(await ignoredBtn.count() === 1, `${tag}：忽略時，已排除的記憶體會回到結果中`);
        await ignoredBtn.click();
        let dtxt = await dialogLoc(page).innerText();
        ok(dtxt.includes('這張已在排除清單中') && dtxt.includes('重新套用排除') && !dtxt.includes('一併重新套用'), `${tag}：已在清單中的確認視窗 ${dtxt.replace(/\n/g, ' ')}`);
        ok(await page.locator('[data-exclude-ignoring-note]').count() === 0, `${tag}：已在清單中時不顯示一般的忽略提示`);
        // 先取消：維持忽略、清單不變
        await page.locator('[data-exclude-cancel]').click();
        ok(await chip.getAttribute('data-ignoring') === 'true' && (await chip.innerText()).includes('2'), `${tag}：取消後仍在忽略、清單不變`);
        // 確認：重新套用排除，不重複加入
        await ignoredBtn.click();
        await page.locator('[data-exclude-confirm]').click();
        await settle(page);
        ok(await chip.getAttribute('data-ignoring') === 'false' && (await chip.innerText()).trim() === '排除記憶體 2', `${tag}：確認後重新套用排除，清單仍是 2 張（不重複）`);
        ok(await sigOf(page) === sig1, `${tag}：確認後結果回到排除後的結果`);
        ok((await toastLoc(page).innerText()).includes('已在排除清單中') && (await toastLoc(page).innerText()).includes(a.name), `${tag}：提示「已在排除清單中」`);
        ok(await toastLoc(page).getByRole('button', { name: '復原' }).count() === 0, `${tag}：這種提示沒有「復原」`);

        // J8. 忽略中，對「不在清單」的記憶體按排除
        await chip.click();
        await page.locator('[data-ignore-switch]').click();
        await settle(page);
        await page.keyboard.press('Escape');
        const fresh = page.locator('article').nth(0).locator('[data-portrait-slot="2"] button[data-portrait-exclude]');
        const freshId = await fresh.getAttribute('data-portrait-exclude');
        await fresh.click();
        dtxt = await dialogLoc(page).innerText();
        ok(dtxt.includes('這張記憶體') || dtxt.includes('排除這張記憶體？'), `${tag}：不在清單時用一般標題`);
        ok(await page.locator('[data-exclude-ignoring-note]').count() === 1, `${tag}：不在清單時顯示「目前正在忽略…一併重新套用」`);
        await page.locator('[data-exclude-confirm]').click();
        await settle(page);
        ok((await chip.innerText()).trim() === '排除記憶體 3' && await chip.getAttribute('data-ignoring') === 'false', `${tag}：加入清單（3 張）並關掉忽略 ${(await chip.innerText()).trim()}`);
        const tt = await toastLoc(page).innerText();
        ok(tt.includes('並重新套用排除清單'), `${tag}：提示「並重新套用排除清單」 ${tt.replace(/\n/g, ' ')}`);
        ok(await page.locator(`article button[data-portrait-exclude="${freshId}"]`).count() === 0, `${tag}：該記憶體不再出現在結果`);
        // 復原：回到 2 張，忽略維持關閉
        await toastLoc(page).getByRole('button', { name: '復原' }).click();
        await settle(page);
        ok((await chip.innerText()).trim() === '排除記憶體 2' && await chip.getAttribute('data-ignoring') === 'false', `${tag}：復原後回到 2 張 ${(await chip.innerText()).trim()}`);

        // J9. 面板內逐張恢復／全部恢復
        await chip.click();
        await page.locator(`[data-restore-memory="${a.id}"]`).click();
        await settle(page);
        ok((await chip.innerText()).trim() === '排除記憶體 1', `${tag}：恢復一張後剩 1 張`);
        ok(await page.locator('#bar-pop').count() === 1, `${tag}：恢復後面板仍開著`);
        ok(await page.evaluate(() => !!document.activeElement.closest('#bar-pop')), `${tag}：恢復後焦點留在面板`);
        await page.locator('[data-restore-all]').click();
        await settle(page);
        ok(await page.locator('[data-ref-chip="ex"]').count() === 0, `${tag}：全部恢復後標籤消失`);
        ok(await sigOf(page) === sig0, `${tag}：全部恢復後結果與最初相同`);
        ok(await page.evaluate(() => document.activeElement && document.activeElement.id === 'results-title'), `${tag}：標籤消失後焦點在結果標題`);
        ok(await noOverflow(page), `${tag}：不應橫向捲動`);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join(' | ')}`);
        await page.context().close();
    }

    // J10. ⊘ 按鈕（不確認）在忽略中的行為；最後一張恢復時忽略自動關閉；重置設定
    {
        const { page, errors } = await newPage({ width: 390, height: 844 });
        const sig0 = await sigOf(page);
        const a = await excludeByPortrait(page, 0, 0);
        const chip = chipBtn(page);
        await chip.click();
        await page.locator('[data-ignore-switch]').click();
        await settle(page);
        ok(await sigOf(page) === sig0, '⊘：忽略後結果回到最初');
        await page.keyboard.press('Escape');
        await page.click('[data-view-mode="top3"]');
        await page.waitForSelector('article[data-card-expanded="true"]');
        // 找到「已在清單」那張記憶體的 ⊘（資訊格內）
        const slotBox = page.locator('article[data-card-expanded="true"]').first().locator('[data-slot-index]').first();
        const banBtn = slotBox.locator('button[title]');
        await banBtn.click();
        await settle(page);
        ok(await dialogLoc(page).count() === 0, '⊘：不跳確認視窗');
        ok(await chip.getAttribute('data-ignoring') === 'false' && (await chip.innerText()).trim() === '排除記憶體 1', '⊘ 對已在清單的記憶體：關掉忽略、不重複加入 ' + (await chip.innerText()).trim());
        ok((await toastLoc(page).innerText()).includes('已在排除清單中'), '⊘：提示已在清單中');
        ok(await sigOf(page) !== sig0, '⊘：已重新套用排除');
        // 忽略中對不在清單的記憶體按 ⊘
        await chip.click();
        await page.locator('[data-ignore-switch]').click();
        await settle(page);
        await page.keyboard.press('Escape');
        const other = page.locator('article[data-card-expanded="true"]').first().locator('[data-slot-index]').nth(1).locator('button[title]');
        await other.click();
        await settle(page);
        ok((await chip.innerText()).trim() === '排除記憶體 2' && await chip.getAttribute('data-ignoring') === 'false', '⊘ 對不在清單的記憶體：加入並關掉忽略 ' + (await chip.innerText()).trim());
        ok((await toastLoc(page).innerText()).includes('並重新套用排除清單'), '⊘：提示並重新套用');
        // 忽略中，面板內把清單逐張恢復到 0 → 標籤消失、忽略自動關（回簡潔模式，才能和最初的簽章比對）
        await page.click('[data-view-mode="compact"]');
        await chip.click();
        await page.locator('[data-ignore-switch]').click();
        await settle(page);
        for (const id of await page.locator('[data-restore-memory]').evaluateAll(els => els.map(e => e.dataset.restoreMemory))) {
            if (await page.locator('[data-restore-memory]').count() === 0) break;
            await page.locator('[data-restore-memory]').first().click();
            await settle(page);
        }
        ok(await page.locator('[data-ref-chip="ex"]').count() === 0, '逐張恢復到 0：標籤消失');
        ok(await sigOf(page) === sig0, '逐張恢復到 0：結果與最初相同');
        // 再排除一張後，忽略是關著的（不殘留）
        await excludeByPortrait(page, 0, 0);
        ok(await chipBtn(page).getAttribute('data-ignoring') === 'false', '清單清空後忽略狀態不殘留');
        // 重置設定：清空清單＋關掉忽略
        await chipBtn(page).click();
        await page.locator('[data-ignore-switch]').click();
        await settle(page);
        await page.keyboard.press('Escape');
        await toggleConditions(page);
        await idle(page);
        await page.getByRole('button', { name: '重置設定' }).first().click();
        await settle(page);
        ok(await page.locator('[data-ref-chip="ex"]').count() === 0, '重置設定：清單清空、標籤消失');
        ok(await sigOf(page) === sig0, '重置設定：回到未排除的結果');
        ok(errors.length === 0, '⊘／重置：頁面錯誤 ' + errors.join(' | '));
        await page.context().close();
    }

    // J11. 與獨立計算一致：排除 2 張後，#1 與 solver 直接算的相同
    {
        const { page } = await newPage({ width: 390, height: 844 });
        const a = await excludeByPortrait(page, 0, 0);
        const b = await excludeByPortrait(page, 0, 1);
        const pageFirst = await page.locator('article').nth(0).locator('button[data-portrait-exclude]').evaluateAll(els => els.map(e => e.dataset.portraitExclude));
        const { memories } = realMemories();
        const exp = L.computeCombinations(memories.filter(m => ![a.id, b.id].includes(String(m.id))), 393, 'comprehensive', [], slotsOf('聖騎士'), '聖騎士');
        const expIds = exp[0].placement.filter(Boolean).map(sl => String(sl.memory.id));
        ok(JSON.stringify(expIds) === JSON.stringify(pageFirst.map(String)), `排除後 #1 應與 solver 一致 ${expIds} vs ${pageFirst}`);
        await page.context().close();
    }

    // J12. 日文
    {
        const { page } = await newPage({ width: 390, height: 844 }, { locale: 'ja-JP' });
        await excludeByPortrait(page, 0, 0);
        await excludeByPortrait(page, 0, 1);
        const chip = chipBtn(page);
        ok((await chip.innerText()).trim() === '除外メモリ 2', '日文：標籤 ' + (await chip.innerText()).trim());
        await chip.click();
        const txt = await page.locator('#bar-pop').innerText();
        ok(txt.includes('除外したメモリ (2)') && txt.includes('すべて元に戻す') && txt.includes('除外リストを無視') && txt.includes('すべてのメモリで再計算します'), '日文：面板 ' + txt.replace(/\n/g, ' '));
        ok(!/排除|恢復|忽略/.test(txt), '日文：面板不應混入繁中');
        await page.locator('[data-ignore-switch]').click();
        await settle(page);
        ok((await chip.innerText()).trim() === '除外リストを無視中（2件）', '日文：忽略中標籤 ' + (await chip.innerText()).trim());
        await page.keyboard.press('Escape');
        await page.locator('article [data-portrait-exclude]').first().click();
        const dtxt = await dialogLoc(page).innerText();
        ok(/除外/.test(dtxt) && !/排除/.test(dtxt), '日文：確認視窗 ' + dtxt.replace(/\n/g, ' '));
        await page.screenshot({ path: SHOTS + 'c_excl_dialog_ja_390.png' });
        await page.context().close();
    }
}

// ======================== K. 忽略排除時：本來在排除清單的記憶體＝紅框＋名稱下「排除列表中」 ========================
{
    const settle = (page) => idle(page);
    const chipBtn = (page) => page.locator('[data-ref-chip="ex"]');
    const toggleIgnore = async (page) => { await chipBtn(page).click(); await page.locator('[data-ignore-switch]').click(); await settle(page); await page.keyboard.press('Escape'); await idle(page); };
    // 目前畫面上所有頭像按鈕的標記狀態
    const marks = (page) => page.evaluate(() => Array.from(document.querySelectorAll('article button[data-portrait-exclude]')).map(b => {
        const li = b.closest('li');
        const tag = li.querySelector('[data-portrait-in-list-tag]');
        const name = li.lastElementChild === tag ? tag.previousElementSibling : li.lastElementChild;
        const lb = li.getBoundingClientRect();
        const tb = tag ? tag.getBoundingClientRect() : null;
        const nb = name.getBoundingClientRect();
        return {
            id: b.dataset.portraitExclude,
            marked: b.dataset.portraitInList === 'true',
            red: /ring-red-400/.test(b.className),
            blue: /ring-indigo-300/.test(b.className),
            tag: tag ? tag.textContent.trim() : null,
            tagInside: tb ? (tb.left >= lb.left - 0.5 && tb.right <= lb.right + 0.5) : null,
            tagBelowName: tb ? tb.top >= nb.bottom - 1 : null,
            aria: b.getAttribute('aria-label'), title: b.getAttribute('title'),
            liW: lb.width
        };
    }));
    const excludeAt = async (page, slot) => {
        const btn = page.locator('article').nth(0).locator(`[data-portrait-slot="${slot}"] button[data-portrait-exclude]`);
        const id = await btn.getAttribute('data-portrait-exclude');
        await btn.click();
        await page.locator('[data-exclude-confirm]').click();
        await settle(page);
        return id;
    };

    for (const [vw, vh, locale, tagText] of [[320, 700, 'zh-TW', '排除列表中'], [360, 800, 'zh-TW', '排除列表中'], [390, 844, 'zh-TW', '排除列表中'], [1280, 900, 'zh-TW', '排除列表中'], [320, 700, 'ja-JP', '除外リスト中'], [390, 844, 'ja-JP', '除外リスト中']]) {
        const tag = `排除列表標記 ${vw}px ${locale}`;
        const { page, errors } = await newPage({ width: vw, height: vh }, { locale });
        // 沒排除、沒忽略：完全沒有標記
        ok((await marks(page)).every(m => !m.marked && !m.tag && !m.red), `${tag}：未忽略時沒有任何標記`);
        const a = await excludeAt(page, 0);
        const b = await excludeAt(page, 1);
        ok((await marks(page)).every(m => !m.marked && !m.tag), `${tag}：排除（未忽略）時結果中沒有被排除的記憶體，也沒有標記`);
        await toggleIgnore(page);
        const ms = await marks(page);
        const want = ms.filter(m => [a, b].includes(m.id));
        ok(want.length >= 2, `${tag}：忽略後，被排除的記憶體回到結果中（${want.length} 個）`);
        ok(want.every(m => m.marked && m.red && !m.blue && m.tag === tagText), `${tag}：被排除的記憶體都要有紅框與「${tagText}」註記（紅框優先於藍框）`);
        ok(ms.filter(m => !m.marked).every(m => !m.red && !m.tag), `${tag}：其他記憶體沒有紅框與註記`);
        ok(want.every(m => m.tagInside && m.tagBelowName), `${tag}：註記在名稱下方，且不超出該格寬度（格寬 ${Math.round(want[0].liW)}px）`);
        ok(want.every(m => m.aria.includes(tagText) && m.title.includes(tagText)), `${tag}：輔助科技名稱與提示文字包含「${tagText}」`);
        ok(ms.some(m => m.blue && !m.marked), `${tag}：與 #1 不同但不在清單的記憶體仍是藍框`);
        ok(await noOverflow(page), `${tag}：不應橫向捲動`);
        if (vw === 390 && locale === 'zh-TW') await page.screenshot({ path: SHOTS + 'k_marks_390.png' });
        // 展開卡片也有標記
        await page.click('[data-view-mode="all"]');
        await page.waitForSelector('article[data-card-expanded="true"]');
        ok((await marks(page)).filter(m => [a, b].includes(m.id)).every(m => m.marked && m.tag === tagText), `${tag}：展開卡片裡也有標記`);
        ok(await noOverflow(page), `${tag}：展開後不應橫向捲動`);
        await page.click('[data-view-mode="compact"]');
        // 點被標記的頭像 → 「已在排除清單」視窗
        await page.locator(`article button[data-portrait-exclude="${a}"][data-portrait-in-list="true"]`).first().click();
        const dtxt = await page.locator('[role="dialog"][aria-modal="true"]').innerText();
        ok(locale === 'zh-TW' ? dtxt.includes('這張已在排除清單中') : dtxt.includes('除外リストに入っています'), `${tag}：點被標記的頭像，確認視窗用「已在清單」版本`);
        await page.keyboard.press('Escape');
        // 關掉忽略：標記全部消失
        await toggleIgnore(page);
        ok((await marks(page)).every(m => !m.marked && !m.tag && !m.red), `${tag}：關掉忽略後標記消失`);
        // 重新套用後頭像上不留紅框
        ok(await page.locator('[data-portrait-in-list-tag]').count() === 0, `${tag}：沒有殘留註記`);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join(' | ')}`);
        await page.context().close();
    }

    // 4 張全部都在排除清單：#1 四格都標記，各格註記同高、對齊
    {
        const { page, errors } = await newPage({ width: 390, height: 844 });
        const sig = () => page.evaluate(() => Array.from(document.querySelectorAll('article')).map(c => Array.from(c.querySelectorAll('button[data-portrait-exclude]')).map(b => b.dataset.portraitExclude).join(',')).join('|'));
        const sig0 = await sig();
        const first4 = await page.locator('article').nth(0).locator('button[data-portrait-exclude]').evaluateAll(els => els.map(e => e.dataset.portraitExclude));
        ok(first4.length === 4, '四格：#1 有 4 張記憶體');
        await excludeAt(page, 0);
        for (let k = 1; k < 4; k++) {
            await toggleIgnore(page);               // 忽略 → 回到最初的結果
            ok(await sig() === sig0, `四格：第 ${k} 次忽略後結果回到最初`);
            await excludeAt(page, k);               // 排除第 k 格（不在清單 → 加入、關掉忽略）
            ok(await chipBtn(page).getAttribute('data-ignoring') === 'false', `四格：排除第 ${k + 1} 張後忽略自動關閉`);
        }
        ok((await chipBtn(page).innerText()).trim() === '排除記憶體 4', '四格：清單有 4 張 ' + (await chipBtn(page).innerText()).trim());
        await toggleIgnore(page);
        ok(await sig() === sig0, '四格：全部忽略後結果回到最初');
        const m0 = (await marks(page)).slice(0, 4);
        ok(m0.length === 4 && m0.every(m => m.marked && m.red && m.tag === '排除列表中' && m.tagInside && m.tagBelowName), '四格：#1 的 4 張都標記');
        const tops = await page.locator('article').nth(0).locator('[data-portrait-in-list-tag]').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().top)));
        ok(Math.max(...tops) - Math.min(...tops) <= 2, `四格：4 個註記在同一條水平線 ${tops}`);
        ok(await noOverflow(page), '四格：不應橫向捲動');
        await page.screenshot({ path: SHOTS + 'k_four_marked_390.png' });
        ok(errors.length === 0, '四格：頁面錯誤 ' + errors.join(' | '));
        await page.context().close();
    }
}

// ======================== G. 日文介面 ========================
{
    const { page, errors } = await newPage({ width: 390, height: 844 }, { locale: 'ja-JP' });
    ok(await page.locator('[data-view-mode="compact"]').innerText() === '簡易表示', '日文：簡潔模式按鈕文字');
    ok(await page.locator('[data-view-mode="top3"]').innerText() === '上位3組のみ展開' && await page.locator('[data-view-mode="all"]').innerText() === 'すべて展開', '日文：其他顯示方式');
    const cells = await statCells(page, 0);
    ok(cells[0].label === '総コスト', '日文：總 Cost 欄標題 ' + cells[0].label);
    ok(!(await page.locator('article').first().innerText()).includes('Cost'), '日文：簡潔卡片不應出現英文 Cost');
    await page.locator('article [data-portrait-exclude]').first().click();
    const dlg = await page.locator('[role="dialog"][aria-modal="true"]').innerText();
    ok(dlg.includes('除外しますか') && dlg.includes('除外する') && dlg.includes('キャンセル'), '日文：確認視窗文字 ' + dlg.replace(/\n/g, ' '));
    ok(!/[一-鿿]*排除[一-鿿]*/.test(dlg), '日文：確認視窗不應混入繁中「排除」');
    await page.screenshot({ path: SHOTS + 'c_dialog_ja_390.png' });
    ok(errors.length === 0, '日文頁面錯誤 ' + errors.join(' | '));
    await page.context().close();
}

console.log(`compact: pass ${counters.pass}, fail ${counters.fail}`);
await browser.close();
process.exit(counters.fail ? 1 : 0);
