// 手機專屬：用真的觸控（tap、手指按住、滑動）走一遍主要流程。其他套件的 page.click／hover 送的是滑鼠事件，
// DQSG_MOBILE=1 也只是換裝置設定，所以「手指操作會怎樣」由這支測。模擬不到螢幕鍵盤、網址列伸縮、安全區域與 Safari 引擎差異。
// A 前提　B 條件抽屜　C 凍結列膠囊彈窗　D 持有頁點擊與長按　E 職業面板選格與點外面收起　F iPhone 安裝步驟　G hover 樣式　H 不橫向捲動
//
// 不管外面有沒有開 DQSG_MOBILE，這支一律用手機設定：要在 harness 載入前打開開關，所以底下用動態 import。
process.env.DQSG_MOBILE = '1';
const { newPage, browser, ok, counters, idle, noOverflow, gotoRoute } = await import('./owned_helpers.mjs');
const { open: openJp, jp } = await import('./jobpanel_helpers.mjs');

const PHONE = { width: 390, height: 844 };
const IOS_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const iosUa = `Object.defineProperty(navigator,'userAgent',{get:()=>${JSON.stringify(IOS_UA)}});`;

// ---------------------------------------------------------------- 手指
// Playwright 的 tap() 只有「點一下」；按住與滑動用 CDP 送真的觸控事件（頁面收到 pointerType=touch，也會捲動）
const fingers = new WeakMap();
const finger = async (page) => {
    if (!fingers.has(page)) fingers.set(page, await page.context().newCDPSession(page));
    const cdp = fingers.get(page);
    const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
    return { down: (x, y) => send('touchStart', [[x, y]]), move: (x, y) => send('touchMove', [[x, y]]), up: () => send('touchEnd', []) };
};
const swipe = async (page, [x, y], dy) => {
    const f = await finger(page);
    await f.down(x, y);
    for (let i = 1; i <= 4; i++) await f.move(x, y + dy * i / 4);
    await f.up();
    await idle(page);
};
const tapAt = async (page, x, y) => { await page.touchscreen.tap(x, y); await idle(page); };
const tap = async (page, sel) => { await (typeof sel === 'string' ? page.locator(sel) : sel).tap(); await idle(page); };
const center = async (loc) => { await loc.scrollIntoViewIfNeeded(); const b = await loc.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
// 視窗剛開啟的 0.4 秒內忽略點背景（src/ui/sheet.jsx），這段時間本身就是行為，只能真的等
const tapBackdrop = async (page) => { await page.waitForTimeout(450); await tapAt(page, page.viewportSize().width / 2, 24); };
// 畫面上一個沒有任何可操作元件的點
const blankPoint = (page, avoid) => page.evaluate((extra) => {
    const keep = 'button, a[href], input, select, textarea, label, summary, [role="button"], [role="tab"], [role="option"], [role="switch"], [tabindex]:not([tabindex="-1"]), nav, ' + extra;
    for (let y = 8; y < window.innerHeight - 8; y += 10) {
        for (let x = 12; x < document.documentElement.clientWidth - 12; x += 10) {
            const el = document.elementFromPoint(x, y);
            if (el && !el.closest(keep)) return [x, y];
        }
    }
    return null;
}, avoid);
const appears = (loc) => loc.waitFor({ state: 'visible', timeout: 4000 }).then(() => true, () => false);
const scrollY = (page) => page.evaluate(() => Math.round(window.scrollY));
const errorsOk = (errors, tag) => ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
const openOwned = async (page) => {
    await tap(page, '[data-nav="owned"]:visible');
    await tap(page, '[data-first-run="blank"]'); // 第一次進持有頁的詢問
};

// ======================== A. 前提：瀏覽器真的認為這是手機 ========================
// 這裡不成立的話，後面的「沒有 hover 樣式」「不橫向捲動」都可能是假通過
{
    const { page } = await newPage(PHONE);
    const m = await page.evaluate(() => ({ hover: matchMedia('(hover: none)').matches, coarse: matchMedia('(pointer: coarse)').matches, w: window.innerWidth, touch: navigator.maxTouchPoints }));
    ok(m.hover && m.coarse && m.w === 390 && m.touch > 0, `A：hover:none、pointer:coarse、版面寬 390、有觸控點（${JSON.stringify(m)}）`);
    await page.context().close();
}

// ======================== B. 條件抽屜 ========================
{
    const tag = 'B 條件抽屜';
    const { page, errors } = await newPage(PHONE);
    const drawer = page.locator('[role="dialog"]#settings-panel');
    ok(await drawer.count() === 0, `${tag}：預設關著`);
    await tap(page, '[data-open-conditions]');
    ok(await drawer.isVisible(), `${tag}：點「條件」開啟`);
    const y0 = await scrollY(page);
    await swipe(page, [195, 90], -70);
    ok(await scrollY(page) === y0 && await drawer.isVisible(), `${tag}：開著時在背景上滑，底下的頁面不捲、抽屜不關（${y0}→${await scrollY(page)}）`);
    await tap(page, drawer.locator('[data-sheet-close]'));
    ok(await drawer.count() === 0, `${tag}：點 ✕ 關閉`);
    await swipe(page, [195, 90], -70);
    ok(await scrollY(page) > y0, `${tag}：關掉後頁面可以滑（對照上一項）`);
    await page.evaluate(() => window.scrollTo(0, 0)); await idle(page);
    await tap(page, '[data-open-conditions]');
    await tapBackdrop(page);
    ok(await drawer.count() === 0, `${tag}：手指點背景關閉`);
    errorsOk(errors, tag);
    await page.context().close();
}

// ======================== C. 凍結列膠囊彈窗 ========================
{
    const tag = 'C 膠囊彈窗';
    const { page, errors } = await newPage(PHONE);
    const chip = (k) => page.locator(`[data-ref-chip="${k}"]`);
    const pop = page.locator('#bar-pop');
    await tap(page, chip('job'));
    ok(await pop.isVisible() && await chip('job').getAttribute('aria-expanded') === 'true', `${tag}：點職業膠囊開啟`);
    await tap(page, pop.locator('[data-job-tab="基本職"]'));
    await tap(page, pop.locator('[data-pick-job="戰士"]'));
    ok((await chip('job').innerText()).startsWith('戰士') && await pop.count() === 1, `${tag}：點選職業生效、彈窗留著`);
    await tap(page, chip('job'));
    ok(await pop.count() === 0, `${tag}：再點膠囊關閉`);

    await tap(page, chip('sort'));
    const other = pop.locator('[role="option"][aria-selected="false"]').first();
    const before = await chip('sort').innerText();
    await tap(page, other);
    ok(await pop.count() === 0 && await chip('sort').innerText() !== before, `${tag}：點選排序後關閉、膠囊更新`);

    await tap(page, chip('own'));
    const state = await chip('own').getAttribute('data-own-state');
    await tap(page, '[data-owned-only-switch="pop"]');
    ok(await chip('own').getAttribute('data-own-state') !== state, `${tag}：「僅限持有」開關可以用手指切換（${state}）`);
    const bp = await blankPoint(page, '#bar-pop, [data-ref-bar]');
    ok(!!bp && await pop.count() === 1, `${tag}：彈窗開著、畫面上有空白處`);
    if (bp) await tapAt(page, ...bp);
    ok(await pop.count() === 0, `${tag}：手指點外面關閉`);
    errorsOk(errors, tag);
    await page.context().close();
}

// ======================== D. 持有頁：點一下、按住、滑動 ========================
{
    const tag = 'D 持有頁';
    const { page, errors } = await newPage(PHONE);
    await openOwned(page);
    const cell = page.locator('[data-owned-cell]').nth(4);
    const qty = async () => Number(await cell.getAttribute('data-qty'));
    const detail = page.locator('[data-owned-detail]');
    await tap(page, cell);
    ok(await qty() === 1 && await detail.count() === 0, `${tag}：點一下張數 +1、不開詳細面板`);

    const f = await finger(page);
    await f.down(...await center(cell));
    ok(await appears(detail), `${tag}：手指按住不放就開詳細面板`);
    await f.up(); await idle(page);
    ok(await detail.count() === 1 && await qty() === 1, `${tag}：放開手指後面板還在、張數沒有多加（${await qty()}）`);
    // 這個模擬裡放手後的 click 落在面板背景上，碰不到「長按後的 click 不算」那段；直接對格子補送一次，模擬把 click 送回原格子的瀏覽器
    await cell.evaluate(e => e.click()); await idle(page);
    ok(await qty() === 1, `${tag}：長按後格子就算收到 click，張數也不加（${await qty()}）`);
    await tapBackdrop(page);
    ok(await detail.count() === 0, `${tag}：點背景關閉面板`);
    await tap(page, cell);
    ok(await qty() === 2, `${tag}：長按之後的下一次點擊照常計數（${await qty()}）`);

    // 從格子上開始滑＝捲頁，不是長按也不是點擊
    const y0 = await scrollY(page);
    const [x, y] = await center(cell);
    await f.down(x, y);
    for (let i = 1; i <= 4; i++) await f.move(x, y - 40 * i);
    await page.waitForTimeout(700); // 超過長按門檻（480ms）仍不該開面板
    await f.up(); await idle(page);
    ok(await scrollY(page) > y0, `${tag}：從格子上滑動，頁面捲了（${y0}→${await scrollY(page)}）`);
    ok(await detail.count() === 0 && await qty() === 2, `${tag}：滑動不開面板、不改張數`);
    errorsOk(errors, tag);
    await page.context().close();
}

// ======================== E. 職業面板：選格、點卡片外面收起 ========================
{
    const tag = 'E 職業面板';
    const { page, errors } = await openJp(PHONE, { mode: 'tree' });
    const coin = (n) => page.locator(`[data-jpt-coin="${n}"]`);
    const dock = page.locator('[data-jobpanel-dock]');
    const blank = () => blankPoint(page, '[data-jobpanel-dock], [data-jobpanel-bar], [data-jp-top]');
    await tap(page, coin(2));
    ok(await dock.getAttribute('data-jobpanel-dock') === '2', `${tag}：點幣選格2、底部卡出現`);
    await tap(page, '#jobpanel-dock-title');
    ok(await dock.count() === 1, `${tag}：點卡片本身不收`);
    const bp1 = await blank();
    const y0 = await scrollY(page);
    if (bp1) await swipe(page, bp1, -150);
    ok(!!bp1 && await dock.count() === 1 && await scrollY(page) !== y0, `${tag}：從空白處滑動捲頁，卡片不收（${y0}→${await scrollY(page)}）`);
    const bp2 = await blank();
    if (bp2) await tapAt(page, ...bp2);
    ok(!!bp2 && await dock.count() === 0 && await page.locator('[data-jpt-coin][aria-pressed="true"]').count() === 0, `${tag}：手指點空白處收起、選取清掉`);

    await tap(page, coin(2));
    await tap(page, dock.locator('[data-jp-item]').first());
    ok((await jp.state(page)).detail, `${tag}：點卡片裡的頭像開小面板`);
    await tapBackdrop(page);
    ok(!(await jp.state(page)).detail && await dock.count() === 1, `${tag}：點小面板背景只關小面板`);
    await tap(page, '[data-jp-dock-close]');
    ok(await dock.count() === 0, `${tag}：點 ✕ 收起`);
    errorsOk(errors, tag);
    await page.context().close();
}

// ======================== F. iPhone 安裝步驟面板 ========================
{
    const tag = 'F iPhone 安裝';
    const { page, errors } = await newPage(PHONE, { initScript: iosUa });
    const banner = page.locator('[data-install-banner]');
    const help = page.locator('[data-install-help]');
    ok(await banner.isVisible(), `${tag}：iPhone 上出現橫幅`);
    await tap(page, '[data-install-btn="banner"]');
    ok(await help.isVisible() && await help.locator('li').count() === 3, `${tag}：點按鈕開出 3 個步驟`);
    await tap(page, help.locator('[data-sheet-close]'));
    ok(await help.count() === 0 && await banner.isVisible(), `${tag}：✕ 關閉面板、橫幅還在`);
    await tap(page, '[data-install-btn="banner"]');
    await tapBackdrop(page);
    ok(await help.count() === 0, `${tag}：點背景關閉面板`);
    await tap(page, '[data-install-dismiss]');
    ok(await banner.count() === 0, `${tag}：關掉橫幅`);
    errorsOk(errors, tag);
    await page.context().close();
}

// ======================== G. hover 樣式：手機不套用 ========================
// 手機瀏覽器點過的元素會停在 :hover；樣式包在 @media (hover:hover) 裡才不會留下一塊反白。
// tap() 在這個模擬裡不會讓元素進入 :hover，所以用指標移上去製造同樣的狀態。800px 是對照組（桌面設定），證明這些元素本來有 hover 樣式。
{
    const look = async (width) => {
        const { page } = await newPage({ width, height: 844 });
        const measure = async (sel) => {
            const el = page.locator(sel).first();
            const bg = () => el.evaluate(e => getComputedStyle(e).backgroundColor);
            const [x, y] = await center(el);
            await page.mouse.move(0, 0); await idle(page);
            const rest = await bg();
            await page.mouse.move(x, y); await idle(page);
            return { rest, over: await bg(), matched: await el.evaluate(e => e.matches(':hover')) };
        };
        const cond = await measure('[data-open-conditions]');
        await gotoRoute(page, 'owned');
        await page.locator('[data-first-run="blank"]').click(); await idle(page);
        const cell = await measure('[data-owned-cell]');
        await page.context().close();
        return { 條件鈕: cond, 持有頁格子: cell };
    };
    const phone = await look(390);
    const desk = await look(800);
    for (const name of Object.keys(phone)) {
        const p = phone[name]; const d = desk[name];
        ok(d.matched && d.over !== d.rest, `G：對照組（800px 桌面設定）${name}移上去會變色（${d.rest}→${d.over}）`);
        ok(p.matched && p.over === p.rest, `G：手機上${name}即使停在 :hover 也不變色（${p.rest}→${p.over}）`);
    }
    // 上面只抽兩個元件；再掃整份樣式表，抓沒包在 @media (hover:hover) 裡的 :hover（例如手寫 CSS）。巢狀寫法的媒體查詢可能在 :hover 裡面或外面。捲軸滑塊除外：手指點不到，不會留下反白
    const { page } = await newPage(PHONE);
    const css = await page.evaluate(() => {
        const bare = []; let wrapped = 0;
        const walk = (rules, sel, media) => {
            for (const r of rules) {
                const s = r.selectorText ? `${sel} ${r.selectorText}`.trim() : sel;
                const m = media || /\(hover:\s*hover\)/.test(r.media?.mediaText || '');
                if (s.includes(':hover') && !s.includes('::-webkit-scrollbar') && r.style?.length) { if (m) wrapped++; else bare.push(s); }
                if (r.cssRules) walk(r.cssRules, s, m);
            }
        };
        for (const sheet of document.styleSheets) walk(sheet.cssRules, '', false);
        return { wrapped, bare };
    });
    ok(css.wrapped > 0 && css.bare.length === 0, `G：所有 :hover 樣式都包在 @media (hover:hover) 裡（包了 ${css.wrapped} 條；沒包 ${css.bare.slice(0, 3).join('｜')}）`);
    await page.context().close();
}

// ======================== H. 320／390 不橫向捲動（中、日） ========================
for (const width of [320, 390]) {
    for (const locale of ['zh-TW', 'ja-JP']) {
        const tag = `H ${width}px ${locale}`;
        const { page, errors } = await newPage({ width, height: 700 }, { locale, initScript: iosUa });
        const fits = async (name) => ok(await noOverflow(page), `${tag}：${name}不橫向捲動（${await page.evaluate(() => document.documentElement.scrollWidth)}px）`);
        const sheetFits = async (name) => ok(await page.locator('[role="dialog"]').last().evaluate(e => e.scrollWidth <= e.clientWidth + 1), `${tag}：${name}內部不橫向捲動`);
        // 先確認這個量法在這一頁抓得到溢出（舊寫法在手機設定下永遠通過）
        await page.evaluate(() => { const d = document.createElement('div'); d.id = 'wide-probe'; d.style.cssText = 'width:900px;height:1px'; document.body.appendChild(d); });
        ok(!(await noOverflow(page)), `${tag}：塞入 900px 元素時量得出溢出`);
        await page.evaluate(() => document.getElementById('wide-probe').remove());

        await fits('編成頁（含安裝橫幅）');
        await tap(page, '[data-install-btn="banner"]');
        await sheetFits('安裝步驟面板');
        await tap(page, '[data-sheet-close]');
        await tap(page, '[data-ref-chip="job"]');
        await fits('職業彈窗');
        await tap(page, '[data-ref-chip="job"]');
        await tap(page, '[data-open-conditions]');
        await fits('條件抽屜');
        await sheetFits('條件抽屜');
        await tap(page, '[data-sheet-close]');

        await openOwned(page);
        await fits('持有頁');
        const f = await finger(page);
        await f.down(...await center(page.locator('[data-owned-cell]').first()));
        ok(await appears(page.locator('[data-owned-detail]')), `${tag}：長按開詳細面板`);
        await f.up(); await idle(page);
        await sheetFits('持有詳細面板');
        await tapBackdrop(page);

        await tap(page, '[data-nav="jobpanel"]:visible');
        await page.waitForSelector('[data-jobpanel-bar]');
        await tap(page, '[data-jpt-coin="2"]');
        await fits('職業面板樹狀（底部卡開著）');
        await tap(page, '[data-jp-mode="list"]');
        await fits('職業面板列表');

        await tap(page, '[data-nav="settings"]:visible');
        await fits('設定頁');
        errorsOk(errors, tag);
        await page.context().close();
    }
}

await browser.close();
console.log(`== mobile pass ${counters.pass}, fail ${counters.fail} ==`);
process.exit(counters.fail ? 1 : 0);
