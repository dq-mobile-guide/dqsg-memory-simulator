// 持有頁：篩選、排序與方向、凍結列、三個分頁、排序狀態列、記住分頁與排序、顏色列。（原 owned_ui.mjs 拆成三支，共用 tests/owned_helpers.mjs；各區段 A～K 的編號沿用）
import { browser, counters, csvText, OWNED_KEY, VIEW_KEY, SET_KEY, UI_KEY, store, settle, seed, reload, gotoRoute, gotoOwned, cellsOf, cellIds, ownedCountText, SYS_ZH, same, axe, real, newPage, noOverflow, ok, SHOTS, appendRows } from './owned_helpers.mjs';

// ======================== D. 篩選、排序、方向（持有頁只在這一次有效） ========================
for (const [vw, vh] of [[390, 844], [1280, 900]]) {
    const tag = `D 篩選 ${vw}px`;
    // 預先放一些持有：主線每 3 隻 1 張、每 5 隻再多給（2 張）、每 7 隻 3 張
    const entries = [];
    real.forEach((m, i) => { const q = i % 7 === 0 ? 3 : i % 5 === 0 ? 2 : i % 3 === 0 ? 1 : 0; if (q) entries.push({ no: m.no, name: m.jpName, qty: q }); });
    const qtyBy = new Map(entries.map(e => [real.find(m => m.jpName === e.name && m.no === e.no).id, e.qty]));
    const { page, errors } = await newPage({ width: vw, height: vh }, { initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: entries } }) });
    await gotoOwned(page);
    const main = real.filter(m => !/^E/i.test(m.no));
    const heldMain = main.filter(m => qtyBy.has(m.id)).length;
    ok(await ownedCountText(page) === String(entries.length), `${tag}：持有數 ${entries.length}`);
    ok((await page.locator('[data-owned-tab="main"]').innerText()).replace(/\s+/g, '') === `主線${heldMain}/${main.length}`, `${tag}：主線計數`);
    const totalQ = [...qtyBy.values()].reduce((a, b) => a + b, 0);
    ok((await page.locator('section[aria-label="持有進度"]').innerText()).includes(`共 ${totalQ} 張`), `${tag}：共 ${totalQ} 張`);
    ok(await page.locator('[role="progressbar"]').getAttribute('aria-valuenow') === String(Math.round(entries.length / real.length * 100)), `${tag}：進度百分比`);
    await page.screenshot({ path: SHOTS + `own_page_${vw}.png`, fullPage: false });

    // 未持有的格子是灰階
    const heldId = main.find(m => qtyBy.has(m.id)).id; const noneId = main.find(m => !qtyBy.has(m.id)).id;
    const filterOf = (id) => page.locator(`[data-owned-cell="${id}"] span.block.w-full.h-full`).first().evaluate(el => getComputedStyle(el).filter);
    ok((await filterOf(noneId)).includes('grayscale') && !(await filterOf(heldId)).includes('grayscale'), `${tag}：未持有灰階、持有彩色`);

    // 顏色
    const colorBtns = await page.locator('[data-owned-color]').evaluateAll(els => els.map(e => e.dataset.ownedColor));
    ok(colorBtns.join('|') === '黃色|綠色|紫色|紅色|藍色', `${tag}：顏色列只有 5 個顏色、沒有「全部」鈕 ${colorBtns.join('|')}`);
    ok(await page.locator('[data-owned-color=""]').count() === 0, `${tag}：顏色列沒有「全部」按鈕`);
    await page.locator('[data-owned-color="紅色"]').click();
    const reds = main.filter(m => m.color === '紅色');
    ok(same(await cellIds(page), reds.map(m => m.id)), `${tag}：紅色篩選 ${reds.length} 隻`);
    ok(await page.locator('[data-owned-color="紅色"]').getAttribute('aria-pressed') === 'true', `${tag}：紅色被按下`);
    ok(/顯示 \d+ 隻/.test(await page.locator('[data-owned-summary]').innerText()) && (await page.locator('[data-owned-summary]').innerText()).includes('紅色'), `${tag}：摘要列顯示條件`);
    ok(await page.locator('[data-owned-filter]').getAttribute('data-active-count') === '0', `${tag}：顏色不算進篩選項數`);
    await page.locator('[data-owned-clear-summary]').click();
    ok(await cellsOf(page).count() === main.length && await page.locator('[data-owned-summary]').count() === 0, `${tag}：清除篩選回到全部`);

    // 方向鈕：只有圖示
    const dirBtn = page.locator('[data-owned-dir]');
    ok((await dirBtn.innerText()).trim() === '' && await dirBtn.locator('svg').count() === 1, `${tag}：方向鈕沒有文字、只有圖示`);
    ok(/正序/.test(await dirBtn.getAttribute('aria-label')) && await dirBtn.getAttribute('data-owned-dir') === 'asc', `${tag}：方向鈕有說明文字（給輔助科技）`);
    const ascIds = await cellIds(page);
    await dirBtn.click();
    ok(await dirBtn.getAttribute('data-owned-dir') === 'desc' && /倒序/.test(await dirBtn.getAttribute('aria-label')), `${tag}：一按就切成倒序`);
    ok(JSON.stringify(await cellIds(page)) === JSON.stringify([...ascIds].reverse()), `${tag}：倒序＝整個反過來`);
    await dirBtn.click();

    // 篩選面板：持有數量 0／1／2／3 可複選，文字就是「0張」…
    const filterBtn = page.locator('[data-owned-filter]');
    ok((await filterBtn.innerText()).trim() === '', `${tag}：漏斗鈕只有圖示`);
    await filterBtn.click();
    const pop = page.locator('[data-owned-filter-pop]');
    // 點面板外面（包含正序／倒序鈕）會關閉面板；需要時重新打開
    const reopen = async () => { if (!(await pop.isVisible())) { await filterBtn.click(); await pop.waitFor({ state: 'visible' }); } };
    ok(await pop.isVisible(), `${tag}：篩選面板開啟`);
    const chipTexts = await pop.locator('[data-owned-qty-chip]').allInnerTexts();
    ok(chipTexts.map(s => s.trim()).join('|') === '0張|1張|2張|3張', `${tag}：持有數量按鈕就是 0張／1張／2張／3張：${chipTexts.join('|')}`);
    ok(!(await pop.innerText()).includes('未持有'), `${tag}：不加「未持有」備註`);
    const sortTexts = await pop.locator('[data-owned-sort]').allInnerTexts();
    ok(sortTexts.map(s => s.trim()).join('|') === '圖鑑編號|顏色|Cost|系統|稀有度', `${tag}：排序依據（含試算表的系統、稀有度） ${sortTexts.join('|')}`);
    ok(await pop.locator('[data-owned-facet="System"]').count() === 1 && (await pop.locator('[data-owned-facet="Rarity"] p').innerText()).startsWith('稀有度'), `${tag}：篩選區標題是「系統」「稀有度」`);
    ok((await pop.locator('[data-owned-facet="Rarity"] [data-owned-facet-chip]').allInnerTexts()).map(x => x.trim()).join('|') === '常見|稀有|超稀有', `${tag}：稀有度由常見到稀有，內容是中文`);
    const sysChips = (await pop.locator('[data-owned-facet="System"] [data-owned-facet-chip]').allTextContents()).map(x => x.trim()); // 收折時看不到的選項 innerText 是空的，改讀 textContent
    ok(sysChips.length === 14 && sysChips[sysChips.length - 1] === '???系', `${tag}：系統 14 種，「???系」排最後（${sysChips.length}）`);
    ok(sysChips.every(x => Object.values(SYS_ZH).includes(x)) && !sysChips.some(x => /[ぁ-んァ-ン]/.test(x)), `${tag}：系統內容都是中文（${sysChips.join('、')}）`);
    ok(await pop.locator('[data-owned-facet="System"] [data-owned-facet-chip="スライム系"]').innerText().then(x => x.trim()) === '史萊姆系', `${tag}：按鈕對應的是原文「スライム系」，顯示「史萊姆系」`);
    // 稀有度排序：常見 → 稀有 → 超稀有
    await pop.locator('[data-owned-sort="Rarity"]').click();
    const rarOrder = ['よくみかける', 'めずらしい', '超めずらしい'];
    const rarRanks = await cellIds(page).then(ids => ids.map(id => rarOrder.indexOf(real.find(m => m.id === id).extra.Rarity)));
    ok(rarRanks.every((c, i) => i === 0 || rarRanks[i - 1] <= c) && new Set(rarRanks).size >= 2, `${tag}：依稀有度排序（常見在前）`);
    await pop.locator('[data-owned-sort="no"]').click();
    await page.screenshot({ path: SHOTS + `own_filter_${vw}.png` });
    await pop.locator('[data-owned-qty-chip="0"]').click();
    await pop.locator('[data-owned-qty-chip="1"]').click();
    const want01 = main.filter(m => (qtyBy.get(m.id) || 0) <= 1);
    ok(same(await cellIds(page), want01.map(m => m.id)), `${tag}：0張＋1張 可複選：${want01.length} 隻`);
    ok(await filterBtn.getAttribute('data-active-count') === '1' && (await page.locator('[data-owned-filter-badge]').innerText()).trim() === '1', `${tag}：漏斗鈕出現數字 1`);
    ok((await page.locator('[data-owned-summary]').innerText()).replace(/\s+/g, '').includes('持有0、1張'), `${tag}：摘要「持有 0、1張」`);
    ok(/bg-slate-800/.test(await filterBtn.getAttribute('class')), `${tag}：有篩選時漏斗鈕變深色`);
    await pop.locator('[data-owned-qty-chip="1"]').click();
    ok(same(await cellIds(page), main.filter(m => !qtyBy.has(m.id)).map(m => m.id)), `${tag}：再按一次取消 1張`);
    await pop.locator('[data-owned-qty-chip="0"]').click();
    await pop.locator('[data-owned-qty-chip="3"]').click();
    ok(same(await cellIds(page), main.filter(m => qtyBy.get(m.id) === 3).map(m => m.id)), `${tag}：只選 3張`);
    await pop.locator('[data-owned-qty-chip="3"]').click();
    ok(await cellsOf(page).count() === main.length, `${tag}：都不選＝全部`);
    // 排序：Cost 正序／倒序
    await pop.locator('[data-owned-sort="cost"]').click();
    let costs = await cellIds(page).then(ids => ids.map(id => real.find(m => m.id === id).cost));
    ok(costs.every((c, i) => i === 0 || costs[i - 1] <= c), `${tag}：依 Cost 正序`);
    await dirBtn.click();
    ok(!(await pop.isVisible()), `${tag}：點正序／倒序鈕（面板外）會關閉面板`);
    costs = await cellIds(page).then(ids => ids.map(id => real.find(m => m.id === id).cost));
    ok(costs.every((c, i) => i === 0 || costs[i - 1] >= c), `${tag}：依 Cost 倒序`);
    await reopen();
    await pop.locator('[data-owned-sort="color"]').click();
    const order = ['黃色', '綠色', '紫色', '紅色', '藍色'];
    const colorRanks = await cellIds(page).then(ids => ids.map(id => order.indexOf(real.find(m => m.id === id).color)));
    ok(colorRanks.every((c, i) => i === 0 || colorRanks[i - 1] >= c), `${tag}：依顏色（倒序）`);
    await dirBtn.click();
    await reopen();
    await pop.locator('[data-owned-sort="no"]').click();
    ok(JSON.stringify(await cellIds(page)) === JSON.stringify(main.map(m => m.id)), `${tag}：依圖鑑編號正序回到預設`);
    // 活動分頁＋顏色＋持有數量的組合：顯示的隻數要和資料算出來的一致；沒有符合時顯示空狀態
    await page.locator('[data-owned-done]').click();
    const event = real.filter(m => /^E/i.test(m.no));
    await page.locator('[data-owned-tab="event"]').click();
    for (const color of ['黃色', '藍色']) {
        await page.locator(`[data-owned-color="${color}"]`).click();
        await reopen();
        await pop.locator('[data-owned-qty-chip="3"]').click();
        await page.locator('[data-owned-done]').click();
        const exp = event.filter(m => m.color === color && qtyBy.get(m.id) === 3);
        ok(same(await cellIds(page), exp.map(m => m.id)) && (exp.length === 0) === (await page.locator('[data-owned-empty]').count() === 1), `${tag}：活動＋${color}＋3張 → ${exp.length} 隻`);
        ok((await page.locator('[data-owned-summary]').innerText()).includes(`顯示 ${exp.length} 隻`), `${tag}：摘要的隻數 ${exp.length}`);
        await page.locator('[data-owned-clear-summary]').click();
        ok(await page.locator('[data-owned-summary]').count() === 0, `${tag}：清除篩選`);
    }
    // 篩選不記憶、分頁與排序會記住：離開再回來，篩選回到全部，分頁／排序依據／方向維持
    await filterBtn.click(); await pop.locator('[data-owned-qty-chip="2"]').click(); await pop.locator('[data-owned-sort="cost"]').click();
    await page.keyboard.press('Escape');
    ok(await page.locator('[data-owned-filter-pop]').count() === 0, `${tag}：Esc 關閉篩選面板`);
    await dirBtn.click();
    await gotoRoute(page, 'compose'); await gotoRoute(page, 'owned');
    ok(await page.locator('[data-owned-summary]').count() === 0 && await page.locator('[data-owned-filter]').getAttribute('data-active-count') === '0', `${tag}：離開再回來，篩選條件清掉了`);
    ok(await page.locator('[data-owned-tab="event"]').getAttribute('aria-selected') === 'true' && await dirBtn.getAttribute('data-owned-dir') === 'desc'
        && (await page.locator('[data-owned-sort-status]').innerText()).trim() === '排序：Cost（倒序）', `${tag}：分頁（活動）、排序（Cost）與方向（倒序）有記住`);
    const costsBack = await cellIds(page).then(ids => ids.map(id => real.find(m => m.id === id).cost));
    ok(costsBack.length === event.length && costsBack.every((c, i) => i === 0 || costsBack[i - 1] >= c), `${tag}：記住的排序真的套用在格子上（活動、Cost 倒序）`);
    ok(await noOverflow(page), `${tag}：沒有橫向捲動`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== D2. 篩選面板在小螢幕也看得到「清除篩選／完成」（內容多就在面板內捲動） ========================
for (const [vw, vh] of [[320, 568], [360, 640], [390, 844], [768, 700], [1280, 720], [1280, 900]]) {
    const tag = `D2 篩選面板 ${vw}×${vh}`;
    const { page, errors } = await newPage({ width: vw, height: vh }, { initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: [] } }) });
    await gotoRoute(page, 'owned');
    for (const scrollY of [0, 160]) {
        await page.evaluate((y) => window.scrollTo(0, y), scrollY);
        await settle(page, 150);
        await page.locator('[data-owned-filter]').click();
        await settle(page, 200);
        const fit = await page.evaluate(() => {
            const bar = document.querySelector('[data-tab-bar]');
            const limit = bar && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect().top : window.innerHeight;
            const hit = (sel) => { const r = document.querySelector(sel).getBoundingClientRect(); const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!(el && el.closest(sel)); };
            const d = document.querySelector('[data-owned-done]').getBoundingClientRect();
            const pop = document.querySelector('[data-owned-filter-pop]').getBoundingClientRect();
            const scroller = document.querySelector('[data-owned-filter-pop] .overflow-y-auto');
            return { doneBottom: d.bottom, popBottom: pop.bottom, limit, doneHit: hit('[data-owned-done]'), clearHit: hit('[data-owned-clear]'), scrollable: scroller.scrollHeight > scroller.clientHeight + 1, h: Math.round(scroller.clientHeight) };
        });
        ok(fit.doneBottom <= fit.limit + 1 && fit.popBottom <= fit.limit + 1, `${tag}（捲動 ${scrollY}）：面板底部 ${Math.round(fit.popBottom)} 不超過可用範圍 ${Math.round(fit.limit)}`);
        ok(fit.doneHit && fit.clearHit, `${tag}（捲動 ${scrollY}）：「清除篩選」「完成」按得到（沒被分頁列蓋住）`);
        ok(fit.h >= 100, `${tag}（捲動 ${scrollY}）：內容區高度 ${fit.h}`);
        // 內容區可以捲到最底：最後一個排序選項看得到
        await page.locator('[data-owned-filter-pop] .overflow-y-auto').evaluate(el => { el.scrollTop = el.scrollHeight; });
        const lastVisible = await page.evaluate(() => {
            const sc = document.querySelector('[data-owned-filter-pop] .overflow-y-auto').getBoundingClientRect();
            const last = Array.from(document.querySelectorAll('[data-owned-sort]')).pop().getBoundingClientRect();
            return last.bottom <= sc.bottom + 1 && last.top >= sc.top - 1;
        });
        ok(lastVisible, `${tag}（捲動 ${scrollY}）：內容捲到底，最後一個排序選項看得到`);
        await page.locator('[data-owned-done]').click();
        ok(await page.locator('[data-owned-filter-pop]').count() === 0, `${tag}（捲動 ${scrollY}）：按「完成」關閉`);
    }
    ok(await noOverflow(page), `${tag}：沒有橫向捲動`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== D3. 篩選面板：稀有度排在持有數量後面；系統太長，預設收成一排、可展開／收合 ========================
for (const [vw, vh, locale] of [[320, 700, 'zh-TW'], [360, 740, 'zh-TW'], [390, 844, 'zh-TW'], [390, 844, 'ja-JP'], [768, 900, 'zh-TW'], [1280, 900, 'zh-TW']]) {
    const tag = `D3 篩選欄位 ${vw}px ${locale}`;
    const ja = locale === 'ja-JP';
    const { page, errors } = await newPage({ width: vw, height: vh }, { locale, initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: [] } }) });
    await gotoRoute(page, 'owned');
    await page.locator('[data-owned-filter]').click();
    const pop = page.locator('[data-owned-filter-pop]');
    const sys = pop.locator('[data-owned-facet="System"]');
    const rar = pop.locator('[data-owned-facet="Rarity"]');
    const toggle = sys.locator('[data-owned-facet-toggle]');
    // 每個選項的狀態：文字、是否看得見、在第幾排（offsetTop）
    const chipsOf = (loc) => loc.locator('[data-owned-facet-chip]').evaluateAll(els => els.map(e => ({ t: e.textContent.trim(), shown: getComputedStyle(e).visibility === 'visible', top: e.offsetTop, on: e.getAttribute('aria-pressed') === 'true' })));
    const rowsOf = (chips) => new Set(chips.filter(c => c.shown).map(c => c.top)).size;

    // 順序：持有數量 → 稀有度 → 系統 → 排序依據
    const order = await pop.evaluate(el => {
        const y = (sel) => el.querySelector(sel).getBoundingClientRect().top;
        return { names: Array.from(el.querySelectorAll('[data-owned-facet]')).map(e => e.dataset.ownedFacet), qty: y('[data-owned-qty-chip]'), rar: y('[data-owned-facet="Rarity"]'), sys: y('[data-owned-facet="System"]'), sort: y('[data-owned-sort]') };
    });
    ok(order.names.join() === 'Rarity,System', `${tag}：欄位順序 ${order.names}（試算表的欄位順序是 System、Rarity，面板上稀有度在前）`);
    ok(order.qty < order.rar && order.rar < order.sys && order.sys < order.sort, `${tag}：畫面由上到下是 持有數量 → 稀有度 → 系統 → 排序依據`);

    // 稀有度只有三個，不需要收折
    ok(await rar.getAttribute('data-collapsed') === 'false' && await rar.locator('[data-owned-facet-toggle]').count() === 0, `${tag}：稀有度沒有展開鈕`);
    ok((await chipsOf(rar)).every(c => c.shown), `${tag}：稀有度三個選項都看得到`);

    // 系統：預設收成一排
    const c0 = await chipsOf(sys);
    const hidden0 = c0.filter(c => !c.shown).length;
    ok(c0.length === 14 && await sys.getAttribute('data-collapsed') === 'true', `${tag}：系統 14 種，預設收折`);
    ok(rowsOf(c0) === 1 && c0.filter(c => c.shown).length >= 2, `${tag}：收折時只顯示一排（${c0.filter(c => c.shown).map(c => c.t).join('、')}）`);
    ok(c0[0].shown && c0.slice(0, c0.length - hidden0).every(c => c.shown) && c0.slice(c0.length - hidden0).every(c => !c.shown), `${tag}：看得到的是最前面幾個，其餘（${hidden0} 個）藏起來`);
    ok(await toggle.count() === 1 && await toggle.getAttribute('aria-expanded') === 'false' && await toggle.getAttribute('aria-controls') === await sys.locator('[data-owned-facet-chip]').first().evaluate(e => e.parentElement.id), `${tag}：展開鈕 aria-expanded=false，controls 指向選項清單`);
    const toggleText = (await toggle.innerText()).trim();
    ok(toggleText === (ja ? `残り${hidden0}件を表示` : `展開其餘 ${hidden0} 項`), `${tag}：展開鈕寫著藏起來的數量：「${toggleText}」`);
    ok(await toggle.boundingBox().then(b => b.height >= 36 && b.x >= 0 && b.x + b.width <= vw), `${tag}：展開鈕夠大且在畫面內`);
    // 藏起來的選項不能被 Tab 聚焦、也不在無障礙樹裡
    const focusable = await sys.locator('[data-owned-facet-chip]').evaluateAll(els => els.map(e => { e.focus(); return document.activeElement === e; }));
    ok(focusable.every((f, i) => f === c0[i].shown), `${tag}：只有看得到的選項能聚焦（${focusable.filter(Boolean).length}／${c0.length}）`);
    const sysText = await sys.evaluate(el => el.innerText);
    ok(c0.filter(c => !c.shown).every(c => !sysText.includes(c.t)), `${tag}：藏起來的選項不在畫面文字裡（讀屏也讀不到）`);

    // 全部看得到的選項都選起來：不會被擠到第二排而消失
    const shownNames = c0.filter(c => c.shown).map(c => c.t);
    for (let i = 0; i < shownNames.length; i++) await sys.locator('[data-owned-facet-chip]').nth(i).click();
    const c1 = await chipsOf(sys);
    ok(c1.filter(c => c.on).length === shownNames.length && rowsOf(c1) === 1 && c1.filter(c => c.shown).length === shownNames.length, `${tag}：看得到的 ${shownNames.length} 個全選起來，仍是一排、一個都沒消失`);
    ok(await page.locator('[data-owned-filter]').getAttribute('data-active-count') === '1', `${tag}：系統算 1 項篩選`);
    ok(await toggle.innerText().then(x => x.trim()) === (ja ? `残り${hidden0}件を表示` : `展開其餘 ${hidden0} 項`), `${tag}：藏起來的沒有已選時，展開鈕不提已選`);
    await pop.locator('[data-owned-clear]').click();

    // 展開：全部看得到、排成多排；收合：回到一排
    await toggle.click();
    const c2 = await chipsOf(sys);
    ok(await toggle.getAttribute('aria-expanded') === 'true' && await sys.getAttribute('data-collapsed') === 'false', `${tag}：展開後 aria-expanded=true`);
    ok((await toggle.innerText()).trim() === (ja ? 'たたむ' : '收合'), `${tag}：展開後按鈕變成「${ja ? 'たたむ' : '收合'}」`);
    ok(c2.every(c => c.shown) && rowsOf(c2) >= 2, `${tag}：展開後 14 個都看得到（${rowsOf(c2)} 排）`);
    ok((await page.evaluate(() => document.activeElement && document.activeElement.hasAttribute('data-owned-facet-toggle'))), `${tag}：展開後焦點還在按鈕上`);
    await page.screenshot({ path: SHOTS + `own_facet_expanded_${vw}_${locale.slice(0, 2)}.png` });
    // 選一個本來藏起來的（最後一個「???系」），再收合：展開鈕標示藏起來的有已選
    await sys.locator('[data-owned-facet-chip="???系"]').scrollIntoViewIfNeeded();
    await sys.locator('[data-owned-facet-chip="???系"]').click();
    await toggle.click();
    ok(await sys.getAttribute('data-collapsed') === 'true' && rowsOf(await chipsOf(sys)) === 1, `${tag}：再按一次收回一排`);
    ok((await toggle.innerText()).trim() === (ja ? `残り${hidden0}件を表示（選択中1）` : `展開其餘 ${hidden0} 項（含已選 1）`), `${tag}：藏起來的選項有已選時，展開鈕標示：「${(await toggle.innerText()).trim()}」`);
    ok(await page.locator('[data-owned-summary]').innerText().then(x => x.includes('???系')), `${tag}：摘要列仍然列出這個條件`);
    // 關掉再開：已選的被藏起來時自動展開，不讓人看不到自己選了什麼
    await page.locator('[data-owned-done]').click();
    await page.locator('[data-owned-filter]').click();
    ok(await sys.getAttribute('data-collapsed') === 'false' && (await chipsOf(sys)).every(c => c.shown) && (await chipsOf(sys)).find(c => c.t === '???系').on, `${tag}：重新開啟面板，已選的在藏起來的選項裡 → 自動展開`);
    // 清掉之後再開：回到收折
    await pop.locator('[data-owned-clear]').click();
    await page.locator('[data-owned-done]').click();
    await page.locator('[data-owned-filter]').click();
    ok(await sys.getAttribute('data-collapsed') === 'true', `${tag}：沒有已選的藏起來時，開啟面板預設收折`);

    // 鍵盤：Tab 到按鈕，Enter 展開、空白鍵收合
    await toggle.focus();
    await page.keyboard.press('Enter');
    ok(await toggle.getAttribute('aria-expanded') === 'true', `${tag}：Enter 展開`);
    await page.keyboard.press('Space');
    ok(await toggle.getAttribute('aria-expanded') === 'false', `${tag}：空白鍵收合`);
    // 在選項之間用 Tab：只會經過看得到的選項，再到展開鈕以外的下一個控制項
    await sys.locator('[data-owned-facet-chip]').first().focus();
    const seen = [];
    for (let i = 0; i < c0.filter(c => c.shown).length + 3; i++) {
        await page.keyboard.press('Tab');
        seen.push(await page.evaluate(() => { const e = document.activeElement; return e && e.hasAttribute('data-owned-facet-chip') && e.closest('[data-owned-facet="System"]') ? e.getAttribute('data-owned-facet-chip') : null; }));
    }
    ok(seen.filter(Boolean).length === c0.filter(c => c.shown).length - 1, `${tag}：Tab 只會經過看得到的系統選項（${seen.filter(Boolean).length} 個）`);

    // 換寬度：視窗縮小後重新計算，仍然只顯示一排
    if (vw >= 360 && vw < 768) {
        await page.setViewportSize({ width: 320, height: vh });
        await settle(page, 300);
        const c3 = await chipsOf(sys);
        ok(rowsOf(c3) === 1 && c3.filter(c => c.shown).length >= 1, `${tag}：視窗縮到 320px 後仍是一排（看得到 ${c3.filter(c => c.shown).length} 個）`);
        await page.setViewportSize({ width: vw, height: vh });
        await settle(page, 300);
        const c4 = await chipsOf(sys);
        ok(rowsOf(c4) === 1 && c4.filter(c => c.shown).length === c0.filter(c => c.shown).length, `${tag}：還原寬度後回到 ${c0.filter(c => c.shown).length} 個`);
    }
    await page.screenshot({ path: SHOTS + `own_facet_collapsed_${vw}_${locale.slice(0, 2)}.png` });
    ok(await noOverflow(page), `${tag}：沒有橫向捲動`);
    await axe(page, `${tag} 篩選面板（收折）`);
    await toggle.click();
    await axe(page, `${tag} 篩選面板（展開）`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== K. 凍結列、三個分頁、排序狀態列、記住分頁與排序、顏色列 ========================
{
    const main = real.filter(m => !/^E/i.test(m.no)); const event = real.filter(m => /^E/i.test(m.no));
    const rect = (page, sel) => page.locator(sel).first().evaluate(el => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height, width: r.width }; });
    const BAR = '[data-owned-bar]';

    // K1. 凍結列：版面與捲動後的位置
    for (const [vw, vh, locale] of [[390, 844, 'zh-TW'], [360, 740, 'zh-TW'], [320, 640, 'ja-JP'], [1280, 900, 'zh-TW']]) {
        const tag = `K1 凍結列 ${vw}px ${locale}`;
        const { page, errors } = await newPage({ width: vw, height: vh }, { locale, initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: [] } }) });
        await gotoRoute(page, 'owned');
        ok(await page.locator(`${BAR} [data-owned-tab]`).count() === 3 && await page.locator(`${BAR} [data-owned-color]`).count() === 5
            && await page.locator(`${BAR} [data-owned-dir]`).count() === 1 && await page.locator(`${BAR} [data-owned-filter]`).count() === 1, `${tag}：凍結列裡有 3 個分頁、5 個顏色、方向鈕、篩選鈕`);
        ok(await page.locator(`${BAR} [data-owned-sort-status], ${BAR} [data-owned-summary]`).count() === 0
            && await page.locator('[data-owned-count]').evaluate(el => !el.closest('[data-owned-bar]')) && await page.locator('[data-owned-panel], #owned-panel').evaluate(el => !el.closest('[data-owned-bar]')), `${tag}：進度卡、排序狀態列、格子不在凍結列裡`);
        const ys = await page.locator(`${BAR} [data-owned-color], ${BAR} [data-owned-dir], ${BAR} [data-owned-filter]`).evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; }));
        ok(Math.max(...ys) - Math.min(...ys) <= 2, `${tag}：顏色與兩顆按鈕在同一排（日文也只有一排）`);
        const strip = await page.locator('[data-owned-color]').first().evaluate(el => { const s = el.parentElement; return { sw: s.scrollWidth, cw: s.clientWidth }; });
        ok(strip.sw <= strip.cw + 1 && await page.locator('[data-owned-color-arrow]').count() === 0, `${tag}：5 色放得下，不用滑也沒有箭頭（${strip.sw}／${strip.cw}）`);
        const tabs = await page.locator(`${BAR} [data-owned-tab]`).evaluateAll(els => els.map(e => ({ lines: e.children.length, ov: e.scrollWidth > e.clientWidth + 1, h: e.getBoundingClientRect().height })));
        ok(tabs.every(x => x.lines === 2 && !x.ov && x.h >= 44), `${tag}：每個分頁兩行（標籤＋持有數）、不被擠壞、高度 ≥ 44`);
        const h0 = (await rect(page, BAR)).height;
        ok(h0 >= 100 && h0 <= 124, `${tag}：凍結列高度 ${h0}px`);
        ok(await page.locator(BAR).getAttribute('data-stuck') === null, `${tag}：在頂端時沒有「釘住」狀態`);
        await page.evaluate(() => window.scrollTo(0, 700));
        await settle(page, 250);
        const hdrH = vw >= 768 ? Math.round((await rect(page, 'header')).height) : 0;
        const r1 = await rect(page, BAR);
        ok(Math.abs(r1.top - hdrH) <= 1, `${tag}：捲動後凍結列釘在上方（top ${Math.round(r1.top)}／${hdrH}）`);
        ok(await page.locator(BAR).getAttribute('data-stuck') === 'true' && /shadow/.test(await page.locator(BAR).getAttribute('class')), `${tag}：釘住後有陰影`);
        const gone = await page.evaluate(() => ['[data-owned-count]', '[data-owned-sort-status]'].map(s => document.querySelector(s).getBoundingClientRect().bottom));
        ok(gone.every(b => b <= hdrH + 1), `${tag}：進度卡與排序狀態列照常捲走（${gone.map(Math.round).join('、')}）`);
        const covered = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return !!(e && e.closest('[data-owned-bar]')); }, [Math.round(vw / 2), Math.round(hdrH + r1.height / 2)]);
        ok(covered, `${tag}：凍結列蓋在格子上面`);
        // 凍結列上的操作：捲動中直接切分頁、點顏色
        await page.locator('[data-owned-tab="event"]').click();
        ok(await page.locator('[data-owned-tab="event"]').getAttribute('aria-selected') === 'true' && await cellsOf(page).count() === event.length, `${tag}：捲動中點「活動」分頁`);
        await page.locator('[data-owned-color="紅色"]').click();
        const redsE = event.filter(m => m.color === '紅色');
        ok(same(await cellIds(page), redsE.map(m => m.id)), `${tag}：捲動中點紅色 → 活動紅色 ${redsE.length} 隻`);
        // 鍵盤移動焦點時不會被凍結列蓋住
        const pad = await page.evaluate(() => { const c = document.querySelector('[data-owned-cell]'); return { pad: getComputedStyle(document.documentElement).getPropertyValue('--owned-pad').trim(), mt: getComputedStyle(c).scrollMarginTop }; });
        ok(pad.pad && pad.mt === pad.pad && parseFloat(pad.pad) >= hdrH + h0, `${tag}：格子的 scroll-margin-top 讓開凍結列（${pad.mt}）`);
        ok(await noOverflow(page), `${tag}：沒有橫向捲動`);
        await axe(page, `${tag} 釘住狀態`);
        await page.screenshot({ path: SHOTS + `own_bar_${vw}_${locale}.png` });
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }

    // K2. 加到主畫面：狀態列底下的位置與補底色
    for (const vw of [390, 1280]) {
        const tag = `K2 狀態列 ${vw}px`;
        const { page } = await newPage({ width: vw, height: 844 }, { initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: [] } }) });
        await gotoRoute(page, 'owned');
        await page.evaluate(() => document.documentElement.style.setProperty('--safe-t', '59px'));
        await settle(page, 150);
        ok(await page.locator('[data-owned-status-cover]').count() === 0, `${tag}：在頂端時不補底色`);
        await page.evaluate(() => window.scrollTo(0, 700));
        await settle(page, 250);
        const bar = await rect(page, BAR);
        const hdrH = vw >= 768 ? Math.round((await rect(page, 'header')).height) : 0;
        if (vw < 768) {
            ok(Math.abs(bar.top - 59) <= 1, `${tag}：凍結列釘在狀態列下方（top ${Math.round(bar.top)}／59）`);
            const cover = await page.locator('[data-owned-status-cover]').evaluate(el => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { top: r.top, h: r.height, w: r.width, pos: cs.position, bg: cs.backgroundColor }; });
            ok(cover.pos === 'fixed' && cover.top === 0 && Math.abs(cover.h - 59) <= 1 && cover.w >= vw - 16 && cover.bg !== 'rgba(0, 0, 0, 0)', `${tag}：狀態列後面補一條不透明底色（${cover.h}px，${cover.bg}）`);
            const z = await page.locator('[data-owned-status-cover]').evaluate(el => Number(getComputedStyle(el).zIndex));
            ok(z >= 20, `${tag}：補的底色疊在格子上面（z-index ${z}）`);
            await page.evaluate(() => window.scrollTo(0, 0));
            await settle(page, 250);
            ok(await page.locator('[data-owned-status-cover]').count() === 0, `${tag}：回到頂端後拿掉`);
        } else {
            ok(Math.abs(bar.top - hdrH) <= 1 && !(await page.locator('[data-owned-status-cover]').evaluate(el => el.offsetParent !== null || getComputedStyle(el).display !== 'none')), `${tag}：電腦版釘在標題列下方（${Math.round(bar.top)}／${hdrH}），不補狀態列底色`);
        }
        await page.context().close();
    }

    // K3. 全部分頁、排序狀態列、記住分頁與排序
    {
        const tag = 'K3 記憶與狀態列';
        const { page, errors } = await newPage({ width: 390, height: 844 }, { initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: [] } }) });
        await gotoRoute(page, 'owned');
        const status = async () => (await page.locator('[data-owned-sort-status]').innerText()).trim();
        const dirBtn = page.locator('[data-owned-dir]'); const filterBtn = page.locator('[data-owned-filter]'); const pop = page.locator('[data-owned-filter-pop]');
        ok(await status() === '排序：圖鑑編號（正序）', `${tag}：第一次是「排序：圖鑑編號（正序）」`);
        ok(await page.locator('[data-owned-sort-status]').evaluate(el => el.tagName === 'SPAN' && !el.closest('button, a, [role="button"]') && !el.querySelector('button, a, svg, [role="button"]')), `${tag}：排序狀態列只是文字，不是按鈕、沒有箭頭圖示`);
        ok(await store(page, VIEW_KEY) === null, `${tag}：還沒操作時不寫入紀錄`);
        ok(await page.locator('[data-owned-sort-status]').evaluate(el => getComputedStyle(el).cursor !== 'pointer'), `${tag}：游標不是手指`);
        // 鍵盤左右鍵循環：全部 → 主線 → 活動 → 全部
        await page.locator('[data-owned-tab="all"]').focus();
        const sel = () => page.evaluate(() => Array.from(document.querySelectorAll('[data-owned-tab]')).find(e => e.getAttribute('aria-selected') === 'true').dataset.ownedTab);
        const seq = [];
        for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowRight'); await settle(page, 80); seq.push(await sel()); }
        ok(seq.join('>') === 'main>event>all', `${tag}：→ 鍵循環 ${seq.join('>')}`);
        await page.keyboard.press('ArrowLeft'); await settle(page, 80);
        ok(await sel() === 'event' && await page.evaluate(() => document.activeElement.dataset.ownedTab) === 'event', `${tag}：← 鍵回到活動，焦點跟著`);
        await page.locator('[data-owned-tab="all"]').click();
        // 全部分頁：倒序時活動在前
        await dirBtn.click();
        const ordDesc = [...[...event].reverse(), ...[...main].reverse()].map(m => m.id);
        ok((await page.locator('[data-owned-group-heading]').allInnerTexts()).map(x => x.replace(/\s+/g, '')).join('|') === `活動${event.length}隻|主線${main.length}隻`, `${tag}：倒序時小標題活動在前`);
        ok(JSON.stringify(await cellIds(page)) === JSON.stringify(ordDesc) && await status() === '排序：圖鑑編號（倒序）', `${tag}：倒序的格子順序與狀態列`);
        // 篩選時：小標題的隻數是篩選後的、沒有符合的區不列出、空狀態沒有小標題
        await dirBtn.click();
        await page.locator('[data-owned-color="紅色"]').click();
        const redM = main.filter(m => m.color === '紅色').length, redE = event.filter(m => m.color === '紅色').length;
        ok((await page.locator('[data-owned-group-heading]').allInnerTexts()).map(x => x.replace(/\s+/g, '')).join('|') === `主線${redM}隻|活動${redE}隻`, `${tag}：紅色篩選後小標題隻數 主線${redM}／活動${redE}`);
        const summary = (await page.locator('[data-owned-summary]').innerText()).replace(/\s+/g, '');
        ok(summary.startsWith('排序：圖鑑編號（正序）·顯示') && summary.includes(`顯示${redM + redE}隻`) && summary.includes('紅色') && summary.includes('清除篩選'), `${tag}：狀態列與摘要同一行 ${summary}`);
        ok(await page.locator('[data-owned-summary] [data-owned-sort-status]').count() === 1, `${tag}：排序文字在摘要列裡`);
        await page.locator('[data-owned-clear-summary]').click();
        await filterBtn.click(); await pop.locator('[data-owned-qty-chip="3"]').click(); await page.locator('[data-owned-done]').click();
        ok(await page.locator('[data-owned-empty]').count() === 1 && await page.locator('[data-owned-group-heading]').count() === 0, `${tag}：沒有符合時只有空狀態、沒有小標題`);
        await page.locator('[data-owned-clear-summary]').click();
        // 改成 Cost：兩組混排，沒有小標題
        await filterBtn.click(); await pop.locator('[data-owned-sort="cost"]').click(); await page.locator('[data-owned-done]').click();
        ok(await page.locator('[data-owned-group-heading]').count() === 0 && await cellsOf(page).count() === real.length && await status() === '排序：Cost（正序）', `${tag}：Cost 排序沒有小標題、${real.length} 隻混排`);
        const costs = await cellIds(page).then(ids => ids.map(id => real.find(m => m.id === id).cost));
        ok(costs.every((c, i) => i === 0 || costs[i - 1] <= c), `${tag}：混排依 Cost 正序`);
        await dirBtn.click();
        ok(await status() === '排序：Cost（倒序）', `${tag}：方向用文字「倒序」表示`);
        const v1 = await store(page, VIEW_KEY);
        ok(v1 && v1.v === 1 && v1.tab === 'all' && v1.sortKey === 'cost' && v1.dir === 'desc' && Object.keys(v1).sort().join() === 'dir,sortKey,tab,v', `${tag}：只存分頁、排序依據、方向 ${JSON.stringify(v1)}`);
        // 改選活動分頁 + 紅色（紅色不記）→ 重新載入
        await page.locator('[data-owned-tab="event"]').click();
        await page.locator('[data-owned-color="紅色"]').click();
        ok((await store(page, VIEW_KEY)).tab === 'event', `${tag}：換分頁就存`);
        await reload(page);
        await gotoRoute(page, 'owned');
        ok(await sel() === 'event' && await status() === '排序：Cost（倒序）' && await dirBtn.getAttribute('data-owned-dir') === 'desc', `${tag}：重新載入後還是活動、Cost、倒序`);
        ok(await page.locator('[data-owned-summary]').count() === 0 && await cellsOf(page).count() === event.length, `${tag}：顏色篩選沒有被記住`);
        const costsE = await cellIds(page).then(ids => ids.map(id => real.find(m => m.id === id).cost));
        ok(costsE.every((c, i) => i === 0 || costsE[i - 1] >= c), `${tag}：記住的排序套用在活動分頁`);
        const uiNow = await store(page, UI_KEY); const setNow = await store(page, SET_KEY);
        ok((!uiNow || (!('tab' in uiNow) && !('sortKey' in uiNow))) && (!setNow || (!('tab' in setNow) && !('sortKey' in setNow) && !('dir' in setNow))), `${tag}：沒有寫進設定或介面旗標（設定頁不會有這一項）`);
        // 回到預設
        await gotoRoute(page, 'owned');
        await dirBtn.click(); await filterBtn.click(); await pop.locator('[data-owned-sort="no"]').click(); await page.locator('[data-owned-done]').click();
        await page.locator('[data-owned-tab="all"]').click();
        const v2 = await store(page, VIEW_KEY);
        ok(v2.tab === 'all' && v2.sortKey === 'no' && v2.dir === 'asc', `${tag}：改回預設後紀錄也是預設 ${JSON.stringify(v2)}`);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }

    // K4. 紀錄損壞或過期：不認得的值退回預設，不會當機
    for (const [name, saved, want] of [
        ['亂寫的值', { v: 1, tab: 'zzz', sortKey: '', dir: 'up' }, { tab: 'all', status: '排序：圖鑑編號（正序）' }],
        ['不存在的排序欄位', { v: 1, tab: 'main', sortKey: '不存在的欄位', dir: 'desc' }, { tab: 'main', status: '排序：圖鑑編號（倒序）' }],
        ['只有部分欄位', { v: 1, tab: 'event' }, { tab: 'event', status: '排序：圖鑑編號（正序）' }]
    ]) {
        const tag = `K4 ${name}`;
        const { page, errors } = await newPage({ width: 390, height: 844 }, { initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: [] }, [VIEW_KEY]: saved }) });
        await gotoRoute(page, 'owned');
        const cur = await page.evaluate(() => Array.from(document.querySelectorAll('[data-owned-tab]')).find(e => e.getAttribute('aria-selected') === 'true').dataset.ownedTab);
        ok(cur === want.tab && (await page.locator('[data-owned-sort-status]').innerText()).trim() === want.status, `${tag}：分頁 ${cur}、狀態列 ${await page.locator('[data-owned-sort-status]').innerText()}`);
        await page.locator('[data-owned-filter]').click();
        ok(await page.locator('[data-owned-filter-pop] [data-owned-sort="no"]').getAttribute('aria-pressed') === 'true', `${tag}：排序面板選的是圖鑑編號`);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
    {
        const tag = 'K4 完全不是 JSON';
        const { page, errors } = await newPage({ width: 390, height: 844 }, { initScript: `if (!localStorage.getItem('__seeded')) { localStorage.setItem('__seeded', '1'); localStorage.setItem(${JSON.stringify(OWNED_KEY)}, ${JSON.stringify(JSON.stringify({ v: 1, answered: true, items: [] }))}); localStorage.setItem(${JSON.stringify(VIEW_KEY)}, '{壞掉'); }` });
        await gotoRoute(page, 'owned');
        ok((await page.locator('[data-owned-sort-status]').innerText()).trim() === '排序：圖鑑編號（正序）' && await page.locator('[data-owned-tab="all"]').getAttribute('aria-selected') === 'true', `${tag}：退回預設`);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
    {
        // 資料暫時沒有記住的排序欄位時：顯示圖鑑編號；使用者一操作就以眼前看到的為準
        const tag = 'K4 欄位消失後';
        const { page } = await newPage({ width: 390, height: 844 }, { initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: [] }, [VIEW_KEY]: { v: 1, tab: 'all', sortKey: 'Rarity', dir: 'asc' } }) });
        await gotoRoute(page, 'owned');
        ok((await page.locator('[data-owned-sort-status]').innerText()).trim() === '排序：稀有度（正序）', `${tag}：真實資料有稀有度欄位時照記住的排序`);
        await page.context().close();
        const csvLines = csvText.split('\n'); csvLines[0] = csvLines[0].replace(/"?Rarity\s*"?/, 'Rare_Gone');
        const { page: p2 } = await newPage({ width: 390, height: 844 }, { csvText: csvLines.join('\n'), initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: [] }, [VIEW_KEY]: { v: 1, tab: 'all', sortKey: 'Rarity', dir: 'asc' } }) });
        await gotoRoute(p2, 'owned');
        ok((await p2.locator('[data-owned-sort-status]').innerText()).trim() === '排序：圖鑑編號（正序）', `${tag}：欄位不在時退回圖鑑編號`);
        ok((await store(p2, VIEW_KEY)).sortKey === 'Rarity', `${tag}：只是載入不會把記住的值洗掉`);
        await p2.locator('[data-owned-dir]').click();
        ok((await store(p2, VIEW_KEY)).sortKey === 'no', `${tag}：使用者一操作就存眼前的排序`);
        await p2.context().close();
    }

    // K5. 第 6 色「彩色」：窄螢幕只有圓點可以滑，被擠出去的那側出現淡淡的箭頭
    {
        const csv6 = appendRows(csvText, [{ No: 'E-901', Name: 'テスト彩色', Cost: '10', Color: '彩色', HP: '10', ATK: '10', M_ATK: '0', HEAL: '0', DEF: '0', M_DEF: '0', DEX: '0', Extra: '', System: '', Rarity: '', C_Name: '測試彩色' }]);
        for (const [vw, arrows] of [[430, false], [390, false], [375, false], [360, false], [320, true]]) {
            const tag = `K5 六色 ${vw}px`;
            const { page, errors } = await newPage({ width: vw, height: 740 }, { csvText: csv6, initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: [] } }) });
            await gotoRoute(page, 'owned');
            const colorsNow = await page.locator('[data-owned-color]').evaluateAll(els => els.map(e => e.dataset.ownedColor));
            ok(colorsNow.join('|') === '黃色|綠色|紫色|紅色|藍色|彩色', `${tag}：6 個顏色 ${colorsNow.join('|')}`);
            const info = () => page.locator('[data-owned-color]').first().evaluate(el => { const s = el.parentElement; const last = s.lastElementChild.getBoundingClientRect(); const sr = s.getBoundingClientRect(); return { sw: s.scrollWidth, cw: s.clientWidth, left: s.scrollLeft, lastRight: last.right, stripRight: sr.right }; });
            const i0 = await info();
            const arrowsNow = async () => ({ l: await page.locator('[data-owned-color-arrow="left"]').count(), r: await page.locator('[data-owned-color-arrow="right"]').count() });
            if (!arrows) {
                const a = await arrowsNow();
                ok(i0.sw <= i0.cw + 1 && a.l === 0 && a.r === 0, `${tag}：6 色也放得下，沒有箭頭（${i0.sw}／${i0.cw}）`);
            } else {
                const a = await arrowsNow();
                ok(i0.sw > i0.cw + 1 && a.l === 0 && a.r === 1, `${tag}：放不下：只有右側箭頭（${i0.sw}／${i0.cw}）`);
                const ar = await page.locator('[data-owned-color-arrow="right"]').evaluate(el => { const cs = getComputedStyle(el); return { pe: cs.pointerEvents, hidden: el.getAttribute('aria-hidden') }; });
                ok(ar.pe === 'none' && ar.hidden === 'true', `${tag}：箭頭不擋點擊、不給輔助科技讀`);
                await page.screenshot({ path: SHOTS + `own_color_arrow_${vw}.png`, clip: { x: 0, y: 0, width: vw, height: 300 } });
                await page.locator('[data-owned-color]').first().evaluate(el => { el.parentElement.scrollLeft = 9999; });
                await settle(page, 150);
                const b = await arrowsNow(); const i1 = await info();
                ok(b.l === 1 && b.r === 0 && i1.lastRight <= i1.stripRight + 1, `${tag}：滑到底：左側箭頭、最後一顆（彩色）完整露出`);
                await page.locator('[data-owned-color="彩色"]').click();
                ok(await cellsOf(page).count() === 1 && (await page.locator('[data-owned-summary]').innerText()).includes('彩色'), `${tag}：點彩色 → 1 隻，摘要有「彩色」`);
                ok(await page.locator('[data-owned-color="彩色"]').getAttribute('aria-pressed') === 'true' && (await page.locator('[data-owned-color="彩色"]').getAttribute('title')).includes('再點一次取消'), `${tag}：選取中的圓點提示「再點一次取消」`);
                await page.locator('[data-owned-color="彩色"]').click();
                ok(await page.locator('[data-owned-summary]').count() === 0 && await cellsOf(page).count() === real.length + 1, `${tag}：再點一次就取消，回到全部 ${real.length + 1} 隻`);
            }
            ok(await noOverflow(page), `${tag}：沒有橫向捲動`);
            ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
            await page.context().close();
        }
    }

    // K6. 選取的顏色有外圈與打勾，再點一次取消
    {
        const tag = 'K6 顏色選取狀態';
        const { page } = await newPage({ width: 390, height: 844 }, { initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: [] } }) });
        await gotoRoute(page, 'owned');
        const dot = page.locator('[data-owned-color="綠色"]');
        ok(await dot.locator('svg').count() === 0 && await dot.getAttribute('aria-pressed') === 'false', `${tag}：未選取時沒有勾`);
        await dot.click();
        ok(await dot.locator('svg').count() === 1 && await dot.getAttribute('aria-pressed') === 'true' && /border-slate-900/.test(await dot.getAttribute('class')), `${tag}：選取後有勾、外圈加深`);
        await page.locator('[data-owned-color="紅色"]').click();
        ok(await dot.getAttribute('aria-pressed') === 'false' && await page.locator('[data-owned-color="紅色"]').getAttribute('aria-pressed') === 'true', `${tag}：一次只能選一個顏色`);
        await page.locator('[data-owned-color="紅色"]').click();
        ok(await page.locator('[data-owned-summary]').count() === 0 && await cellsOf(page).count() === real.length, `${tag}：再點一次取消、回到全部 ${real.length} 隻`);
        await page.context().close();
    }
}

await browser.close();
console.log(`== owned_ui_filters pass ${counters.pass}, fail ${counters.fail} ==`);
process.exit(counters.fail ? 1 : 0);
