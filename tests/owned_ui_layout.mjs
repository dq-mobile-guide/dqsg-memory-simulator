// 持有頁：各種螢幕尺寸的版面、手機底部安全區域、無障礙（axe）。（原 owned_ui.mjs 拆成三支，共用 tests/owned_helpers.mjs；各區段 A～K 的編號沿用）
import { browser, counters, OWNED_KEY, SET_KEY, settle, seed, ownedEntries, gotoRoute, axe, real, newPage, noOverflow, ok, SHOTS } from './owned_helpers.mjs';

// ======================== I. 版面（320～1280 無橫向捲動、底部分頁不蓋住內容）與無障礙 ========================
for (const [vw, vh, locale] of [[320, 700, 'zh-TW'], [360, 740, 'zh-TW'], [390, 844, 'zh-TW'], [768, 900, 'zh-TW'], [1280, 900, 'zh-TW'], [390, 844, 'ja-JP'], [1280, 900, 'ja-JP']]) {
    const tag = `I 版面 ${vw}px ${locale}`;
    const mine = ownedEntries((m, i) => i % 3 === 0, 2);
    const { page, errors } = await newPage({ width: vw, height: vh }, { locale, initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: mine }, [SET_KEY]: { v: 1, job: '聖騎士', level: '55', excluded: [{ no: real[1].no, name: real[1].jpName }], ownedOnly: true } }) });
    ok(await noOverflow(page), `${tag}：編成頁沒有橫向捲動`);
    // 凍結列兩顆按鈕都在、沒有超出畫面
    const bar = await page.locator('[data-ref-bar]').boundingBox();
    const chips = await page.locator('[data-ref-chip]').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return { k: e.dataset.refChip, x: r.x, w: r.width, h: r.height }; }));
    ok(chips.map(c => c.k).join() === 'job,sort,own,ex' && chips.every(c => c.x >= 0 && c.x + c.w <= vw + 1), `${tag}：凍結列 ${chips.map(c => c.k)} 都在畫面內`);
    ok(chips.every(c => c.h >= 30), `${tag}：按鈕高度 ≥ 30px`);
    ok(bar.width <= vw, `${tag}：凍結列不超出`);
    await page.screenshot({ path: SHOTS + `own_compose_${vw}_${locale.slice(0, 2)}.png` });
    await axe(page, `${tag} 編成頁（兩顆按鈕）`);
    await page.locator('[data-ref-chip="own"]').click();
    await axe(page, `${tag} 僅限持有視窗`);
    await page.keyboard.press('Escape');

    await gotoRoute(page, 'owned');
    ok(await noOverflow(page), `${tag}：持有頁沒有橫向捲動`);
    const cols = await page.locator('[data-owned-grid] li').evaluateAll(els => { const ys = els.slice(0, 40).map(e => Math.round(e.getBoundingClientRect().y)); return ys.filter(y => y === ys[0]).length; });
    ok(cols === (vw >= 1024 ? 8 : vw >= 640 ? 6 : 4), `${tag}：每列 ${cols} 隻（手機 4、平板 6、桌機 8）`);
    ok(await page.locator('[data-owned-dir]').boundingBox().then(b => b.x >= 0 && b.x + b.width <= vw), `${tag}：方向鈕在畫面內`);
    if (vw < 768) {
        // 最後一排不被底部分頁列蓋住：捲到底後，最後一格底部在分頁列上緣之上
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await settle(page, 200);
        const last = await page.locator('[data-owned-cell]').last().boundingBox();
        const tb = await page.locator('[data-tab-bar]').boundingBox();
        ok(last.y + last.height <= tb.y + 1, `${tag}：捲到底時最後一排不被分頁列蓋住`);
        await page.evaluate(() => window.scrollTo(0, 0));
    }
    await axe(page, `${tag} 持有頁`);
    await page.locator('[data-owned-filter]').click();
    await axe(page, `${tag} 篩選面板`);
    await page.keyboard.press('Escape');
    await page.locator('[data-owned-menu]').click();
    await axe(page, `${tag} ⋯ 選單`);
    await page.keyboard.press('Escape');
    await page.locator('[data-owned-cell]').nth(1).click({ button: 'right' });
    await axe(page, `${tag} 詳細面板`);
    await page.keyboard.press('Escape');
    await page.locator('[data-owned-menu]').click();
    await page.locator('[data-owned-export]').click();
    await axe(page, `${tag} 匯出視窗`);
    await page.keyboard.press('Escape');
    await page.locator('[data-owned-menu]').click();
    await page.locator('[data-owned-import]').click();
    await page.locator('[data-backup-text]').fill('{"app":"dqsg-memory-simulator","v":1,"owned":[["001","はじまり",1]]}');
    await axe(page, `${tag} 匯入視窗（含摘要）`);
    await page.keyboard.press('Escape');

    await gotoRoute(page, 'settings');
    ok(await noOverflow(page), `${tag}：設定頁沒有橫向捲動`);
    await axe(page, `${tag} 設定頁`);
    await page.locator('[data-settings-reset-all]').click();
    await axe(page, `${tag} 重置確認視窗`);
    await page.keyboard.press('Escape');
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== J. 手機底部安全區域：加到主畫面後，分頁列要讓開手機的「上滑條」 ========================
// 瀏覽器無法在測試裡模擬 iPhone 的 env(safe-area-inset-*)，所以直接覆寫 CSS 變數 --safe-*（頁面上所有固定在邊緣的元素只引用這幾個變數）；
// 另外用 CDP 模擬 display-mode: standalone，驗證「沒有回報安全區域的手機」也至少留 14px。
const setInsets = (page, ins) => page.evaluate((v) => { for (const [k, x] of Object.entries(v)) document.documentElement.style.setProperty(`--safe-${k}`, x); }, ins);
// Chromium 的 CDP 不支援模擬 display-mode，所以從樣式表裡找出 @media (display-mode: standalone) 的規則，
// 把裡面的 --safe-b 套到根元素上（等於這個媒體查詢成立）。回傳規則的值；找不到規則就回傳 null。
const standalone = (page) => page.evaluate(() => {
    for (const sheet of document.styleSheets) {
        for (const r of sheet.cssRules) {
            if (r.type !== CSSRule.MEDIA_RULE || !/display-mode:\s*standalone/.test(r.media.mediaText)) continue;
            for (const inner of r.cssRules) {
                const v = inner.style && inner.style.getPropertyValue('--safe-b');
                if (v) { document.documentElement.style.setProperty('--safe-b', v.trim()); return v.trim(); }
            }
        }
    }
    return null;
});
const rectOf = (page, sel) => page.locator(sel).first().evaluate(e => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height }; });
for (const [vw, vh] of [[320, 568], [375, 667], [390, 844], [430, 932]]) {
    const tag = `J 安全區域 ${vw}×${vh}`;
    const { page, errors } = await newPage({ width: vw, height: vh }, { initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: [] } }) });
    const BAR = 64;

    // 一般瀏覽器（沒有安全區域）：和以前一樣 64px，貼齊畫面底部
    let tb = await rectOf(page, '[data-tab-bar]');
    ok(Math.abs(tb.height - BAR) <= 1 && Math.abs(tb.bottom - vh) <= 1, `${tag}：一般瀏覽器分頁列 ${tb.height}px、貼齊底部`);
    ok(await page.evaluate(() => document.querySelector('meta[name="viewport"]').content.includes('viewport-fit=cover')), `${tag}：viewport 有 viewport-fit=cover（才拿得到安全區域）`);

    // 模擬 iPhone：底部 34px（上滑條）
    await setInsets(page, { b: '34px' });
    tb = await rectOf(page, '[data-tab-bar]');
    ok(Math.abs(tb.height - (BAR + 34)) <= 1 && Math.abs(tb.bottom - vh) <= 1, `${tag}：底部 34px 時分頁列 ${tb.height}px（64＋34）、背景仍延伸到最底`);
    const links = await page.locator('[data-tab-bar] [data-nav]').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return { b: r.bottom, h: r.height, w: r.width }; }));
    ok(links.length === 4 && links.every(l => l.b <= vh - 34 + 1), `${tag}：四個分頁按鈕的底部都在上滑條上方（最低 ${Math.round(Math.max(...links.map(l => l.b)))} ≤ ${vh - 34}）`);
    ok(links.every(l => l.h >= 62 && l.w >= vw / 4 - 1), `${tag}：按鈕仍然夠大（${links.map(l => Math.round(l.h)).join('/')}px 高）`);
    const hit = await page.evaluate(() => { const a = document.querySelector('[data-tab-bar] [data-nav="owned"]').getBoundingClientRect(); const e = document.elementFromPoint(a.x + a.width / 2, a.y + a.height / 2); return !!(e && e.closest('[data-nav="owned"]')); });
    ok(hit, `${tag}：按鈕中心點得到`);

    // 編成頁：底部留白與快捷鈕貼在分頁列上方
    const pad = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#root .min-h-screen')).paddingBottom));
    ok(pad >= BAR + 34 + 90, `${tag}：頁面底部留白 ${Math.round(pad)}px，捲到底不被分頁列蓋住`);
    const sc = page.locator('div.fixed[class*="bg-linear-to-t"]');
    if (await sc.count() > 0) {
        const r = await rectOf(page, 'div.fixed[class*="bg-linear-to-t"]');
        ok(Math.abs(r.bottom - (vh - BAR - 34)) <= 1, `${tag}：快捷鈕底部貼在分頁列上緣（${Math.round(r.bottom)}／${vh - BAR - 34}）`);
    }

    // 持有頁：提示訊息在分頁列上方；詳細面板底部讓開上滑條
    await gotoRoute(page, 'owned');
    await page.locator('[data-owned-cell]').first().click();
    await page.locator('[data-toast-text]').waitFor({ state: 'visible' });
    const toast = await page.locator('[data-toast-text]').evaluate(e => { const r = e.closest('[role="status"]').getBoundingClientRect(); return { bottom: r.bottom }; });
    tb = await rectOf(page, '[data-tab-bar]');
    ok(toast.bottom <= tb.top - 8 && toast.bottom >= tb.top - 24, `${tag}：提示訊息在分頁列上方（間距 ${Math.round(tb.top - toast.bottom)}px）`);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await settle(page, 200);
    const last = await rectOf(page, '[data-owned-grid] li:last-child [data-owned-cell]');
    ok(last.bottom <= tb.top + 1, `${tag}：持有頁捲到底，最後一排在分頁列上方（${Math.round(last.bottom)} ≤ ${Math.round(tb.top)}）`);
    await page.locator('[data-owned-cell]').nth(1).click({ button: 'right' });
    const panel = await page.locator('#owned-detail').evaluate(e => { const r = e.getBoundingClientRect(); const inner = e.lastElementChild; return { bottom: r.bottom, padB: parseFloat(getComputedStyle(inner).paddingBottom) }; });
    ok(Math.abs(panel.bottom - vh) <= 1 && panel.padB >= 20 + 34 - 1, `${tag}：詳細面板貼底，內容底部留白 ${Math.round(panel.padB)}px（20＋34）`);
    const stepper = await rectOf(page, '[data-detail-plus]');
    ok(stepper.bottom <= vh - 34 - 12, `${tag}：− ＋ 按鈕在上滑條上方（底部 ${Math.round(stepper.bottom)} ≤ ${vh - 34 - 12}）`);
    await page.keyboard.press('Escape');

    // 篩選面板不超過分頁列上緣（分頁列變高了，可用高度要跟著變）。先等提示訊息消失，免得它蓋在面板的按鈕上
    await page.locator('[data-toast-text]').waitFor({ state: 'hidden', timeout: 9000 });
    await page.locator('[data-owned-filter]').click();
    await settle(page, 250);
    const pr = await rectOf(page, '[data-owned-filter-pop]');
    ok(pr.bottom <= tb.top + 1, `${tag}：篩選面板底部 ${Math.round(pr.bottom)} 不超過分頁列上緣 ${Math.round(tb.top)}`);
    ok(await page.evaluate(() => { const d = document.querySelector('[data-owned-done]').getBoundingClientRect(); const e = document.elementFromPoint(d.x + d.width / 2, d.y + d.height / 2); return !!(e && e.closest('[data-owned-done]')); }), `${tag}：「完成」按得到`);
    await page.keyboard.press('Escape');

    // 模擬橫向有瀏海：左右各 47px、頂部 44px
    await setInsets(page, { b: '21px', l: '47px', r: '47px', t: '44px' });
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle(page, 150);
    const geo = await page.evaluate(() => {
        const h = document.querySelector('header').getBoundingClientRect();
        const title = document.querySelector('header h1').getBoundingClientRect();
        const first = document.querySelector('[data-tab-bar] [data-nav]').getBoundingClientRect();
        const main = document.querySelector('[data-owned-page]').getBoundingClientRect();
        return { hl: h.left, hr: h.right, tl: title.left, tt: title.top, fl: first.left, ml: main.left, mr: main.right, w: document.documentElement.clientWidth };
    });
    ok(geo.hl <= 0.5 && geo.hr >= vw - 0.5, `${tag}：標題列背景仍然滿版（${geo.hl}～${geo.hr}）`);
    ok(geo.tl >= 47 && geo.tt >= 44, `${tag}：標題文字避開瀏海（左 ${Math.round(geo.tl)}、上 ${Math.round(geo.tt)}）`);
    ok(geo.fl >= 47 && geo.ml >= 47 && geo.mr <= vw - 47 + 1, `${tag}：分頁按鈕與內容避開左右瀏海`);
    ok(await noOverflow(page), `${tag}：有左右安全區域時也沒有橫向捲動`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}
{
    // 加到主畫面（standalone）：手機沒有回報安全區域時，底部仍至少留 14px
    for (const [vw, vh] of [[390, 844], [320, 568]]) {
        const tag = `J standalone ${vw}px`;
        const { page } = await newPage({ width: vw, height: vh }, { initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: [] } }) });
        ok(await page.evaluate(() => matchMedia('(display-mode: standalone)').matches === false), `${tag}：一般瀏覽器不是 standalone`);
        const rule = await standalone(page);
        ok(rule && /max\(\s*env\(safe-area-inset-bottom/.test(rule), `${tag}：樣式表裡有 standalone 的 --safe-b 規則（${rule}）`);
        await settle(page, 200);
        const tb = await rectOf(page, '[data-tab-bar]');
        ok(Math.abs(tb.height - (64 + 14)) <= 1 && Math.abs(tb.bottom - vh) <= 1, `${tag}：沒有安全區域時分頁列 ${tb.height}px（64＋最少 14）`);
        const links = await page.locator('[data-tab-bar] [data-nav]').evaluateAll(els => els.map(e => e.getBoundingClientRect().bottom));
        ok(links.every(b => b <= vh - 14 + 1), `${tag}：按鈕底部離螢幕底至少 14px（${Math.round(Math.max(...links))} ≤ ${vh - 14}）`);
        await setInsets(page, { b: '34px' });
        const tb2 = await rectOf(page, '[data-tab-bar]');
        ok(Math.abs(tb2.height - (64 + 34)) <= 1, `${tag}：有安全區域（34px）時以安全區域為準，不是 34＋14（${tb2.height}px）`);
        await page.context().close();
    }
}

// 標題列的四個分頁（≥768px）：768～1023px 獨佔第二行，≥1024px 與標題同一行；任何寬度、兩種語言都不蓋到語系切換、不橫向捲動。
// 每個寬度都在編成頁與職業面板頁各量一次（兩頁的標題列相同，換頁不改版面）。
// 另外兩個案例把網頁字級調大（18px、20px；使用者調大文字的情境）：空間不夠時要由標題截斷，分頁不能縮小或蓋到語系切換。
const HEADER_CASES = [768, 834, 1024, 1280].flatMap(vw => ['zh-TW', 'ja-JP'].map(locale => [locale, vw, 0])).concat([['ja-JP', 1024, 18], ['zh-TW', 1024, 20]]);
for (const [locale, vw, fontPx] of HEADER_CASES) {
    {
        const tag = `I 標題列分頁 ${vw}px ${locale}${fontPx ? ` 字級 ${fontPx}px` : ''}`;
        const { page, errors } = await newPage({ width: vw, height: 900 }, { locale, initScript: seed({ [OWNED_KEY]: { v: 1, answered: true, items: [] } }) });
        if (fontPx) { await page.evaluate(px => { document.documentElement.style.fontSize = `${px}px`; }, fontPx); await settle(page, 200); }
        for (const route of ['compose', 'jobpanel']) {
            await gotoRoute(page, route);
            const g = await page.evaluate(() => {
                const R = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; };
                const header = document.querySelector('[data-app-header]');
                const tabs = [...document.querySelectorAll('[data-header-tabs] [data-nav]')].map(R);
                return { header: R(header), tabs, lang: R(header.querySelector('select').parentElement), title: R(header.querySelector('h1')), docOver: document.documentElement.scrollWidth - document.documentElement.clientWidth };
            });
            const where = `${tag} ${route}`;
            ok(g.tabs.length === 4, `${where}：標題列有 4 個分頁`);
            ok(g.docOver <= 0, `${where}：沒有橫向捲動（${g.docOver}px）`);
            ok(g.tabs.every(r => r.l >= g.header.l && r.r <= g.header.r), `${where}：分頁都在標題列內`);
            ok(g.tabs.every((r, i, a) => i === 0 || r.l >= a[i - 1].r - 0.5), `${where}：分頁互不重疊`);
            ok(g.tabs.every(r => r.r <= g.lang.l + 0.5 || r.t >= g.lang.b - 0.5 || r.b <= g.lang.t + 0.5), `${where}：分頁沒有蓋到語系切換`);
            ok(g.title.r <= g.lang.l + 0.5 && g.title.r <= g.header.r, `${where}：標題沒有蓋到語系切換`);
            const oneRow = g.tabs.every(r => Math.abs(r.t - g.title.t) < 30);
            ok(oneRow === (vw >= 1024), `${where}：${vw >= 1024 ? '≥1024px 與標題同一行' : '<1024px 在第二行'}`);
            if (route === 'compose') {
                // 標題列變高（兩行）後，編成頁的凍結列要釘在標題列正下方，不被標題列蓋住、也不留縫
                await page.evaluate(() => window.scrollTo(0, 700));
                await settle(page, 250);
                const d = await page.evaluate(() => ({ hb: document.querySelector('[data-app-header]').getBoundingClientRect().bottom, bt: document.querySelector('[data-ref-bar]').getBoundingClientRect().top, y: window.scrollY }));
                ok(d.y > 0 && Math.abs(d.bt - d.hb) <= 1.5, `${where}：捲動後凍結列釘在標題列正下方（標題列底 ${Math.round(d.hb)}、凍結列頂 ${Math.round(d.bt)}）`);
                await page.evaluate(() => window.scrollTo(0, 0));
            }
        }
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
}

// 第一次詢問面板與 NEW 標示的無障礙
for (const [vw, vh] of [[390, 844], [1280, 900]]) {
    const { page } = await newPage({ width: vw, height: vh });
    await axe(page, `I 首頁（NEW 標示與橫幅）${vw}px`);
    await gotoRoute(page, 'owned');
    await axe(page, `I 第一次詢問面板 ${vw}px`);
    await page.context().close();
}

await browser.close();
console.log(`== owned_ui_layout pass ${counters.pass}, fail ${counters.fail} ==`);
process.exit(counters.fail ? 1 : 0);
