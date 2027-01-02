// 職業面板頁・列表模式的整頁測試：把各元件串起來，從使用者看到的畫面測。
//   A 九個職業的卡片：每格一張卡、顏色、可放／持有隻數、條件標籤（逐級 Cost 取最嚴、上下限成區間、系統照字面）、名單與純邏輯算的一致
//   B 名單排序與上限：持有在前、Cost 由低到高、最多 8 隻、「+N」、0 隻符合、持有 0 隻的空狀態
//   C 僅限持有：只列持有的、可放／持有隻數不變、標籤條的空格（虛線）、記住
//   D 標籤條跳轉：每一顆都直接到位（不用平滑捲動）、卡片停在凍結列正下方（最後幾格頁面到底就停）、焦點到卡片標題；標籤條橫向捲動的淡出
//   E 唯讀小面板：條件逐條列（聖騎士6 的 Cost 25 以上、Cost 30 以下是兩條）、符合標記與這隻的數值、能力值加框、同職業其他格、持有徽章、沒有張數控制、
//     疊層與焦點（Esc／✕ 關閉後焦點回頭像、Tab 不跑出去）、頁面捲動位置與捲動鎖定
//   F 「看全部」彈窗：持有／未持有分組、不超過 88% 畫面且外框不捲、四欄、疊著小面板時 Esc 逐層關、焦點回「+N」、僅限持有時不分組
//   G 本機保存：列表模式與僅限持有記得、小面板與彈窗不記、換職業卡片跟著換
//   H 日文（390、320）、I 深色、J 版面（320～1280 不橫向捲動）、K axe（淺色、日文、深色；小面板、彈窗開著）
import { browser, counters, ok, newPage, store, settle, seed, reload, gotoRoute, OWNED_KEY, real } from './owned_helpers.mjs';
import { jobPanelByName } from '../src/data/job-panels.js';
import { PANEL_CAP, listPanel, matchPanel } from '../src/logic/job-panel.js';
import { ALL_JOBS, JP_KEY, byId, clickNoFocus, costOf, expectOf, gotoJp, jp, onTop, open, scan } from './jobpanel_helpers.mjs';

// ======================== A. 九個職業的卡片 ========================
{
    const tag = 'A 卡片 390 繁中';
    const { page, errors } = await open({ width: 390, height: 844 }, { mode: 'tree' });
    ok(await page.locator('[data-jobpanel-page]').getAttribute('data-mode') === 'tree', `${tag}：先存成樹狀模式時，進頁面是樹狀`);
    await page.locator('[data-jp-mode="list"]').click(); await settle(page, 150);
    ok(await page.locator('[data-jobpanel-page]').getAttribute('data-mode') === 'list' && await page.locator('[data-jobpanel-note]').count() === 1 && await page.locator('[data-jpt-coin]').count() === 0, `${tag}：切到列表：出現說明文字與卡片、樹的幣不在了`);
    ok((await page.locator('[data-jobpanel-note]').innerText()).includes(`每格最多列 ${PANEL_CAP} 隻`) && (await page.locator('[data-jobpanel-note]').innerText()).includes('持有的在前、Cost 由低到高'), `${tag}：說明文字寫了每格上限與排序規則`);

    // 聖騎士：逐格寫死預期（獨立於 listPanel）：可放／持有隻數與條件標籤。持有＝試算表第 1、4、7…隻
    const PAL = [
        [1, '黃色', 8, 3, ['Cost 70 以上']], [2, '綠色', 11, 4, ['Cost 70 以上']], [3, '黃色', 2, 1, ['???系', '守備力 8 以下']], [4, '綠色', 1, 1, ['???系', '最大 HP 8 以下']],
        [5, '黃色', 1, 0, ['Cost 60 以下', '攻擊力 30 以上', '惡魔系']], [6, '黃色', 1, 0, ['Cost 25～30', '鳥系']], [7, '綠色', 1, 1, ['Cost 65 以上', '回復魔力 60 以下', '元素系']],
        [8, '綠色', 1, 0, ['Cost 60～65', '鳥系']], [9, '綠色', 1, 0, ['守備力 12 以上', '回復魔力 40 以下', '???系', 'Cost 15 以下']], [10, '黃色', 1, 1, ['守備力 12 以上', '攻擊力 40 以下', '???系', 'Cost 15 以下']], [11, '黃色', 1, 0, ['Cost 70～85', '靈巧 20 以上', '鳥系']]
    ];
    const cards = await jp.cards(page);
    ok(cards.length === 11 && cards.map(c => c.no).join() === '1,2,3,4,5,6,7,8,9,10,11', `${tag}：聖騎士 11 張卡，順序是記憶體面板 1～11（${cards.map(c => c.no)}）`);
    for (const [no, color, match, own, tags] of PAL) {
        const c = cards[no - 1];
        ok(c.color === color && c.title === `記憶體面板${no}` && c.count === `可放 ${match} 隻，持有 ${own} 隻`, `${tag}：格${no} 顏色 ${color}、${match} 隻可放、${own} 隻持有（${c.color} ${c.title} ${c.count}）`);
        ok(JSON.stringify(c.tags) === JSON.stringify(tags), `${tag}：格${no} 條件標籤 ${JSON.stringify(tags)}（${JSON.stringify(c.tags)}）`);
    }
    ok(cards[0].tags.length === 1 && cards[0].tags[0] === 'Cost 70 以上', `${tag}：格1 有四級 Cost 門檻（10／30／50／70），標籤合併成最嚴的一顆`);
    ok(cards[5].tags.includes('Cost 25～30') && !cards[5].tags.some(x => x === 'Cost 25 以上' || x === 'Cost 30 以下'), `${tag}：格6 的 Cost 25 以上＋30 以下，標籤合併成一個區間（逐條顯示在小面板，見 E）`);
    ok(!(await page.locator('[data-jp-card]').allInnerTexts()).some(s => /最大HP\+|物理ダメージ|耐性/.test(s)), `${tag}：卡片不顯示各格增加的能力（效果）`);

    // 九個職業：卡片數、順序、可放／持有、名單與 listPanel 一致、色與資料一致
    let current = '聖騎士';
    for (const job of ALL_JOBS) {
        if (job !== current) { await jp.pickJob(page, job); current = job; }
        const exp = expectOf(job);
        const got = await jp.cards(page);
        ok(got.length === exp.length && got.every((c, i) => c.no === exp[i].panel.no && c.color === exp[i].panel.color), `${tag}：${job} ${exp.length} 張卡、編號與顏色對得上資料`);
        ok(got.every((c, i) => c.count === `可放 ${exp[i].r.matchCount} 隻，持有 ${exp[i].r.ownedCount} 隻`), `${tag}：${job} 每張卡的可放／持有隻數`);
        ok(got.every((c, i) => JSON.stringify(c.ids) === JSON.stringify(exp[i].r.shown.map(m => m.id))), `${tag}：${job} 每張卡一列的名單（順序）和純邏輯一致`);
        ok(got.every((c, i) => (exp[i].r.more > 0) === (c.seeAll !== null) && c.more === exp[i].r.more), `${tag}：${job}「+N」只在超過 ${PANEL_CAP} 隻時出現，N 正確`);
        ok(await page.locator('[data-jp-tag]').count() === exp.length && await page.locator('[data-jobpanel-page]').getAttribute('data-job') === job, `${tag}：${job} 標籤條 ${exp.length} 顆、頁面狀態同步`);
    }
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== B. 名單排序與上限、空狀態 ========================
{
    const tag = 'B 名單 390';
    const { page, errors } = await open({ width: 390, height: 844 }, { job: '戰士' });
    let cards = await jp.cards(page);
    const c1 = cards[0]; // 戰士格1：31 隻可放、持有 7 隻
    ok(c1.ids.length === PANEL_CAP && c1.more === 23 && c1.seeAll === '看全部 31 隻', `${tag}：戰士格1：一列 ${PANEL_CAP} 隻、「+23」、無障礙名稱「看全部 31 隻」（${c1.ids.length}、+${c1.more}、${c1.seeAll}）`);
    ok(c1.owned.slice(0, 7).every(Boolean) && c1.owned[7] === false, `${tag}：持有的 7 隻排在最前，第 8 隻是未持有`);
    const mono = (ids) => ids.every((id, i) => i === 0 || costOf(ids[i - 1]) <= costOf(id));
    ok(mono(c1.ids.slice(0, 7)), `${tag}：持有的那一段 Cost 由低到高（${c1.ids.slice(0, 7).map(costOf)}）`);
    ok(await page.locator('[data-jp-card="1"] [data-jp-see-all]').innerText().then(s => s.replace(/\s+/g, '') === '+23看全部'), `${tag}：「+23」圓盤上寫「+23」與「看全部」`);
    // 同一隻不重複、全是這格的顏色
    ok(new Set(c1.ids).size === c1.ids.length && c1.ids.every(id => byId.get(id).color === '黃色'), `${tag}：名單沒有重複、全是黃色`);
    // 一格剛好 8 隻以下：沒有「+N」
    ok(cards[6].ids.length === 7 && cards[6].seeAll === null && cards[6].more === 0, `${tag}：戰士格7 有 7 隻，沒有「+N」`);
    // 持有 0 隻：名單仍列出可放的（灰階），只是都是未持有
    ok(cards[4].count === '可放 3 隻，持有 0 隻' && cards[4].ids.length === 3 && cards[4].owned.every(x => !x), `${tag}：戰士格5 持有 0 隻：仍列出 3 隻可放的（全是未持有）`);
    ok(await page.locator('[data-jp-card="5"] [data-jp-item][data-owned="false"]').count() === 3, `${tag}：未持有的 data-owned 為 false`);
    // 一格都沒有符合：賢者格7（真實資料裡壓在邊界、0 隻符合）
    await jp.pickJob(page, '賢者');
    cards = await jp.cards(page);
    const s7 = cards.find(c => c.no === 7);
    ok(s7.state === 'none' && s7.ids.length === 0 && s7.count === '可放 0 隻，持有 0 隻', `${tag}：賢者格7 0 隻符合：寫「這格目前沒有符合的記憶體」（${s7.state}）`);
    ok((await page.locator('[data-jp-card="7"] [data-jp-row-state="none"]').innerText()).includes('這格目前沒有符合的記憶體'), `${tag}：0 隻符合的文字`);
    ok(await page.locator('[data-jp-tag="7"]').getAttribute('data-jp-tag-empty') === 'true', `${tag}：賢者格7 的標籤是空格（虛線）`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== C. 僅限持有 ========================
{
    const tag = 'C 僅限持有 390';
    const { page, errors } = await open({ width: 390, height: 844 }, { job: '戰士' });
    const before = await jp.cards(page);
    await jp.own(page).click(); await settle(page, 150);
    const after = await jp.cards(page);
    const exp = expectOf('戰士', true);
    ok(after.every((c, i) => c.count === before[i].count), `${tag}：開啟後「可放／持有」隻數不變（那是整格的資料，不是名單）`);
    ok(after.every((c, i) => JSON.stringify(c.ids) === JSON.stringify(exp[i].r.shown.map(m => m.id)) && c.owned.every(Boolean)), `${tag}：每格只列持有的（和純邏輯一致、全是持有）`);
    ok(after[0].ids.length === 7 && after[0].seeAll === null && after[0].more === 0, `${tag}：戰士格1 只剩 7 隻持有的，不再有「+N」`);
    ok(after[4].state === 'no-owned' && (await page.locator('[data-jp-card="5"] [data-jp-row-state="no-owned"]').innerText()).includes('持有的記憶體裡沒有符合的') && (await page.locator('[data-jp-card="5"] [data-jp-row-state="no-owned"]').innerText()).includes('全部 3 隻'), `${tag}：戰士格5 持有 0 隻：寫「持有的記憶體裡沒有符合的…可看全部 3 隻」`);
    ok(await page.locator('[data-jp-tag-empty="true"]').evaluateAll(els => els.map(e => e.dataset.jpTag).join()) === '5,6', `${tag}：標籤條裡持有 0 隻的格（5、6）是虛線空格`);
    ok(await page.locator('[data-jp-tag="5"]').getAttribute('aria-label') === '記憶體面板5，持有 0 隻', `${tag}：標籤的無障礙名稱含持有隻數`);
    ok((await store(page, JP_KEY)).ownedOnly === true && (await store(page, JP_KEY)).mode === 'list', `${tag}：寫入本機（${JSON.stringify(await store(page, JP_KEY))}）`);
    await jp.own(page).click(); await settle(page, 150);
    const back = await jp.cards(page);
    ok(JSON.stringify(back.map(c => c.ids)) === JSON.stringify(before.map(c => c.ids)), `${tag}：關掉後名單回到原樣`);
    // 6 隻持有、一列剛好放得下的格：只剩 6 隻（不含未持有）
    await jp.own(page).click(); await settle(page, 150);
    ok(JSON.stringify((await jp.cards(page))[1].ids) === JSON.stringify(expectOf('戰士', true)[1].r.shown.map(m => m.id)) && (await jp.cards(page))[1].ids.length === 6, `${tag}：戰士格2 只剩 6 隻持有的`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== D. 標籤條跳轉 ========================
{
    const jumpAll = async (page, tag, reverse) => {
        const nos = await page.locator('[data-jp-tag]').evaluateAll(els => els.map(e => e.dataset.jpTag));
        const seq = reverse ? [...nos].reverse() : nos;
        let aligned = 0, bottom = 0; const bad = [];
        for (const no of seq) {
            await page.evaluate(() => window.scrollTo(0, 0));
            await page.locator(`[data-jp-tag="${no}"]`).scrollIntoViewIfNeeded();
            // 在同一個 JS 回合點擊並量測：證明是直接到位（平滑捲動的話這時還沒動）
            const r = await page.evaluate((n) => {
                document.querySelector(`[data-jp-tag="${n}"]`).click();
                const bar = document.querySelector('[data-jobpanel-bar]').getBoundingClientRect();
                const card = document.querySelector(`[data-jp-card="${n}"]`).getBoundingClientRect();
                return { gap: card.top - bar.bottom, y: scrollY, maxY: document.documentElement.scrollHeight - innerHeight, pad: parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop), bar: bar.bottom };
            }, no);
            const atBottom = r.y >= r.maxY - 1;
            if (atBottom) bottom++; else if (Math.abs(r.gap - 6) <= 1.5) aligned++;
            if (!(atBottom ? r.gap >= 4.5 : Math.abs(r.gap - 6) <= 1.5)) bad.push({ no, ...r });
            const act = await jp.active(page);
            if (act !== `title:${no}`) bad.push({ no, focus: act });
            if (Math.abs(r.pad - (r.bar + 6)) > 1.5 && !atBottom) bad.push({ no, padMismatch: r.pad, bar: r.bar });
        }
        ok(bad.length === 0, `${tag}：每一顆都直接到位、卡片停在凍結列下方 6px、焦點在該卡標題 ${JSON.stringify(bad)}`);
        return { aligned, bottom, total: seq.length };
    };
    for (const [vw, vh, locale, job] of [[390, 844, 'zh-TW', '聖騎士'], [320, 640, 'ja-JP', '戰士'], [768, 900, 'zh-TW', '遊俠'], [1280, 800, 'zh-TW', '戰鬥大師']]) {
        const tag = `D 跳轉 ${vw}px ${locale}`;
        const { page, errors } = await open({ width: vw, height: vh }, { locale, job });
        const a = await jumpAll(page, `${tag} 由上而下`, false);
        const b = await jumpAll(page, `${tag} 由下而上`, true);
        ok(a.aligned + a.bottom === a.total && a.aligned >= 3 && b.aligned >= 3, `${tag}：至少前幾格是完整對齊（${a.aligned} 格對齊、${a.bottom} 格頁面到底）`);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
    // 鍵盤：Tab 到標籤、Enter 跳轉、焦點在標題；標籤條不會有「目前所在」標示（是導覽不是分頁）
    {
        const tag = 'D 跳轉 鍵盤';
        const { page, errors } = await open({ width: 390, height: 844 });
        ok(await page.locator('nav[data-jp-tags]').count() === 1 && await page.locator('[data-jp-tags] [role="tab"], [data-jp-tags] [aria-selected], [data-jp-tags] [aria-current]').count() === 0, `${tag}：標籤條是 nav，沒有 tab／aria-selected／aria-current（不假裝追蹤目前位置）`);
        await page.locator('[data-jp-tag="3"]').focus();
        await page.keyboard.press('Enter'); await settle(page, 100);
        ok(await jp.active(page) === 'title:3', `${tag}：Enter 跳到格3、焦點在標題（${await jp.active(page)}）`);
        await page.keyboard.press('Tab');
        ok(await page.evaluate(() => document.activeElement.hasAttribute('data-jp-item')) && await page.evaluate(() => !!document.activeElement.closest('[data-jp-card="3"]')), `${tag}：接著按 Tab 就到這張卡的第一隻`);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
    // 標籤條橫向捲動與兩端淡出
    for (const [vw, vh, scrollable] of [[320, 640, true], [390, 844, true], [768, 900, false], [1280, 800, false]]) {
        const tag = `D 標籤條 ${vw}px`;
        const { page, errors } = await open({ width: vw, height: vh });
        const r = await page.evaluate(async () => {
            const n = document.querySelector('[data-jp-tags]');
            const read = () => { const cs = getComputedStyle(n); return { start: cs.getPropertyValue('--jp-fade-start').trim(), end: cs.getPropertyValue('--jp-fade-end').trim() }; };
            const out = { scrollable: n.scrollWidth > n.clientWidth + 1, supports: CSS.supports('animation-timeline', 'scroll()'), at0: read(), minH: Math.min(...[...n.querySelectorAll('button')].map(b => b.getBoundingClientRect().height)), minW: Math.min(...[...n.querySelectorAll('button')].map(b => b.getBoundingClientRect().width)) };
            n.scrollLeft = n.scrollWidth; await new Promise(r => setTimeout(r, 200)); out.atEnd = read();
            return out;
        });
        ok(r.scrollable === scrollable, `${tag}：${scrollable ? '11 顆放不下、可橫向捲動' : '放得下、不需要捲動'}`);
        if (r.supports) {
            ok(scrollable ? (r.at0.start === '0px' && r.at0.end === '24px' && r.atEnd.start === '24px' && r.atEnd.end === '0px') : (r.at0.start === '0px' && r.at0.end === '0px' && r.atEnd.end === '0px'), `${tag}：淡出的寬度隨捲動變化（左邊捲過才出現、右邊捲到底就消失；不可捲時兩邊都沒有）${JSON.stringify(r)}`);
        }
        ok(r.minH >= 36 && r.minW >= 36, `${tag}：標籤按鈕至少 36×36（${r.minW}×${r.minH}）`);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
}

// ======================== E. 唯讀小面板 ========================
{
    const tag = 'E 小面板 390 繁中';
    const { page, errors } = await open({ width: 390, height: 844 });
    const detail = page.locator('[data-jobpanel-detail]');
    const openItem = async (cardNo, idx = 0) => {
        const it = page.locator(`[data-jp-card="${cardNo}"] [data-jp-item]`).nth(idx);
        const id = Number(await it.getAttribute('data-jp-item'));
        await it.click(); await settle(page, 150);
        return id;
    };
    const closeEsc = async () => { await page.keyboard.press('Escape'); await settle(page, 150); };
    // 聖騎士格6：Cost 25 以上、Cost 30 以下、鳥系 —— 三條各自一列
    await page.locator('[data-jp-tag="6"]').click();
    const y0 = await page.evaluate(() => Math.round(scrollY));
    const id6 = await openItem(6);
    const m6 = byId.get(id6);
    const dlg = page.locator('#jobpanel-detail');
    ok(await detail.count() === 1 && await detail.getAttribute('data-jobpanel-detail') === String(id6) && await dlg.getAttribute('role') === 'dialog' && await dlg.getAttribute('aria-modal') === 'true', `${tag}：開出對話框（data-jobpanel-detail=${id6}）`);
    ok(await page.locator('#jobpanel-detail-title').count() === 1 && (await dlg.getAttribute('aria-labelledby')) === 'jobpanel-detail-title', `${tag}：對話框有標題名稱`);
    // 小面板縮短——沒有「條件」區、沒有逐條打勾、能力值不加墨框；「同職業符合的記憶體面板」列出全部符合的格（含目前這一格）
    const pal6 = jobPanelByName('聖騎士');
    const exp6 = pal6.panels.filter(q => matchPanel(m6, q)).map(q => q.no);
    ok(await page.locator('[data-jp-detail-section="conds"], [data-jp-detail-cond], #jobpanel-detail-conds, [data-jp-detail-actual]').count() === 0, `${tag}：沒有條件區、逐條打勾與「這隻 N」`);
    ok(await page.locator('[data-stat-hl="true"]').count() === 0, `${tag}：能力值沒有墨色框`);
    const alsoNos = await page.locator('[data-jp-detail-also-no]').evaluateAll(els => els.map(e => Number(e.dataset.jpDetailAlsoNo)));
    ok(alsoNos.join() === exp6.join() && alsoNos.includes(6), `${tag}：同職業符合的格＝全部符合的格、含目前這一格 6（${alsoNos}／${exp6}）`);
    ok(await page.locator('[data-jp-detail-section="also"] h3').innerText() === '同職業符合的記憶體面板', `${tag}：區塊標題（沒有「也」）`);
    ok(await page.locator('[data-jp-detail-actions]').count() === 0, `${tag}：從列表開的小面板沒有頁尾按鈕（只查詢）`);
    ok(await page.locator('[data-jp-detail-owned]').getAttribute('data-jp-detail-owned') === 'false' && (await page.locator('[data-jp-detail-owned]').innerText()).includes('未持有') && (await page.locator('[data-jp-detail-owned]').innerText()).includes('要修改持有張數，請到「持有記憶體」頁'), `${tag}：格6 這隻未持有：徽章「未持有」與到持有頁改張數的提示（${(await page.locator('[data-jp-detail-owned]').innerText()).replace(/\s+/g, ' ')}）`);
    ok(await detail.locator('[data-detail-plus], [data-detail-minus], [data-detail-qty]').count() === 0, `${tag}：沒有 −／＋ 與張數（只看、不改）`);
    ok((await detail.innerText()).includes(m6.jpName), `${tag}：上半部是這隻記憶體（含名稱 ${m6.jpName}）`);
    const lock = await jp.state(page);
    ok(lock.lock === 'hidden', `${tag}：開著時背景捲動鎖定（body overflow=${lock.lock}）`);
    // Tab 不跑出對話框
    let inside = true;
    for (let i = 0; i < 8; i++) { await page.keyboard.press('Tab'); inside = inside && await page.evaluate(() => !!document.activeElement.closest('[data-jobpanel-detail]')); }
    ok(inside, `${tag}：Tab 8 次焦點都在對話框裡`);
    await closeEsc();
    const st = await jp.state(page);
    ok(!st.detail && st.lock === '' && st.y === y0, `${tag}：Esc 關閉；背景捲動解鎖；頁面捲動位置沒動（${y0}→${st.y}）`);
    ok(await jp.active(page) === `item:${id6}`, `${tag}：焦點回到剛才點的頭像（${await jp.active(page)}）`);
    // ✕ 與 Enter
    await page.keyboard.press('Enter'); await settle(page, 150);
    ok(await detail.count() === 1, `${tag}：焦點在頭像上按 Enter 也能開`);
    await detail.locator('[data-sheet-close]').click(); await settle(page, 150);
    ok(await detail.count() === 0 && await jp.active(page) === `item:${id6}`, `${tag}：✕ 關閉，焦點回頭像`);

    // 逐格檢查每一格的第一隻：同職業符合的格＝matchPanel（含自己這格）；持有徽章與名單上的一致；沒有條件區與能力值框；從列表開沒有頁尾
    const pal = jobPanelByName('聖騎士');
    const bad = [];
    for (const p of pal.panels) {
        await page.locator(`[data-jp-tag="${p.no}"]`).click();
        const it = page.locator(`[data-jp-card="${p.no}"] [data-jp-item]`).first();
        const id = Number(await it.getAttribute('data-jp-item')); const isOwned = await it.getAttribute('data-owned') === 'true';
        await it.click(); await settle(page, 120);
        const info = await page.evaluate(() => ({
            also: [...document.querySelectorAll('[data-jp-detail-also-no]')].map(e => Number(e.dataset.jpDetailAlsoNo)),
            owned: document.querySelector('[data-jp-detail-owned]').dataset.jpDetailOwned,
            extra: document.querySelectorAll('[data-jp-detail-cond], #jobpanel-detail-conds, [data-stat-hl="true"], [data-jp-detail-actions]').length
        }));
        const m = byId.get(id);
        const expAlso = pal.panels.filter(q => matchPanel(m, q)).map(q => q.no);
        if (info.also.join() !== expAlso.join() || !info.also.includes(p.no)) bad.push({ no: p.no, also: info.also, expAlso });
        if (info.owned !== String(isOwned)) bad.push({ no: p.no, owned: info.owned, isOwned });
        if (info.extra !== 0) bad.push({ no: p.no, extra: info.extra });
        await closeEsc();
    }
    ok(bad.length === 0, `${tag}：聖騎士 11 格各取第一隻：「同職業符合的格」＝matchPanel 且含自己這格、持有徽章與名單一致、沒有條件區／能力值框／頁尾 ${JSON.stringify(bad)}`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}
// 能力值不加框（使用者 12-16 要求拿掉：容易誤會）：格1／7／9 的小面板都沒有加框
{
    const tag = 'E2 能力值不加框';
    const { page, errors } = await open({ width: 390, height: 844 });
    const hl = async (no) => {
        await page.locator(`[data-jp-card="${no}"] [data-jp-item]`).first().click(); await settle(page, 120);
        const r = await page.evaluate(() => ({ hl: document.querySelectorAll('[data-stat-hl="true"]').length, stats: document.querySelectorAll('[data-detail-stats] > *, [data-stat]').length }));
        await page.keyboard.press('Escape'); await settle(page, 120);
        return r;
    };
    const h1 = await hl(1), h7 = await hl(7), h9 = await hl(9);
    ok(h1.hl === 0 && h7.hl === 0 && h9.hl === 0, `${tag}：格1／格7（回復魔力）／格9（守備力＋回復魔力）都沒有加框（${h1.hl}/${h7.hl}/${h9.hl}）`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// 焦點：Safari 點按鈕不會讓按鈕取得焦點（Chrome 會），頁面要自己先把焦點放到被點的元件；用「程式觸發 click」模擬 Safari
{
    const tag = 'E3 焦點（Safari 式點擊）';
    const { page, errors } = await open({ width: 390, height: 844 }, { job: '戰士' });
    const item = page.locator('[data-jp-card="1"] [data-jp-item]').nth(1);
    const id = Number(await item.getAttribute('data-jp-item'));
    await clickNoFocus(page, item);
    ok((await jp.state(page)).detail, `${tag}：點頭像開出小面板`);
    await page.keyboard.press('Escape'); await settle(page, 150);
    ok(await jp.active(page) === `item:${id}`, `${tag}：沒有被瀏覽器聚焦的頭像，關小面板後焦點仍回到它（${await jp.active(page)}）`);
    await clickNoFocus(page, page.locator('[data-jp-card="1"] [data-jp-see-all]'));
    ok((await jp.state(page)).all, `${tag}：點「+23」開出彈窗`);
    const inner = page.locator('[data-jobpanel-all] [data-jp-item]').nth(5);
    const iid = Number(await inner.getAttribute('data-jp-item'));
    await clickNoFocus(page, inner);
    ok((await jp.state(page)).detail, `${tag}：彈窗裡點頭像開出小面板`);
    await page.keyboard.press('Escape'); await settle(page, 150);
    ok(await jp.active(page) === `item:${iid}`, `${tag}：關小面板後焦點回彈窗裡那隻（${await jp.active(page)}）`);
    await page.keyboard.press('Escape'); await settle(page, 150);
    ok(await jp.active(page) === 'see-all', `${tag}：關彈窗後焦點回「+23」（${await jp.active(page)}）`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== F. 「看全部」彈窗 ========================
{
    for (const [vw, vh] of [[390, 844], [320, 640], [1280, 800]]) {
        const tag = `F 彈窗 ${vw}px`;
        const { page, errors } = await open({ width: vw, height: vh }, { job: '戰士' });
        const all = page.locator('[data-jobpanel-all]');
        const seeAll = page.locator('[data-jp-card="1"] [data-jp-see-all]');
        await page.locator('[data-jp-tag="1"]').click();
        const y0 = await page.evaluate(() => Math.round(scrollY));
        await seeAll.click(); await settle(page, 200);
        const exp = expectOf('戰士')[0].r;
        ok(await all.count() === 1 && await all.getAttribute('data-jobpanel-all') === '1' && await page.locator('#jobpanel-all').getAttribute('role') === 'dialog' && await page.locator('#jobpanel-all').getAttribute('aria-modal') === 'true' && await page.locator('#jobpanel-all').getAttribute('aria-labelledby') === 'jobpanel-all-title', `${tag}：開出「記憶體面板1」的彈窗`);
        ok((await page.locator('[data-jp-all-count]').innerText()) === '可放 31 隻，持有 7 隻' && (await page.locator('#jobpanel-all-title').innerText()) === '記憶體面板1' && (await page.locator('[data-jp-all-conds]').innerText()).trim() === 'Cost 5 以上', `${tag}：頂部寫格號、可放／持有、條件標籤`);
        const groups = await page.locator('[data-jp-all-group]').evaluateAll(els => els.map(g => ({ k: g.dataset.jpAllGroup, h: g.querySelector('h3').textContent, ids: [...g.querySelectorAll('[data-jp-item]')].map(x => Number(x.dataset.jpItem)), owned: [...g.querySelectorAll('[data-jp-item]')].map(x => x.dataset.owned) })));
        ok(groups.length === 2 && groups[0].k === 'owned' && groups[0].h === '持有 7 隻' && groups[1].k === 'not-owned' && groups[1].h === '未持有 24 隻', `${tag}：分兩組「持有 7 隻」「未持有 24 隻」，持有的在前（${groups.map(g => g.h)}）`);
        ok(JSON.stringify([...groups[0].ids, ...groups[1].ids]) === JSON.stringify(exp.list.map(m => m.id)) && groups[0].owned.every(x => x === 'true') && groups[1].owned.every(x => x === 'false'), `${tag}：31 隻全部列出、順序＝名單排序（持有在前、Cost 由低到高）`);
        const mono = (ids) => ids.every((id, i) => i === 0 || costOf(ids[i - 1]) <= costOf(id));
        ok(mono(groups[0].ids) && mono(groups[1].ids), `${tag}：兩組各自 Cost 由低到高`);
        const g = await page.evaluate(() => {
            const d = document.querySelector('#jobpanel-all'); const s = document.querySelector('[data-jp-all-scroll]');
            const lefts = [...new Set([...s.querySelectorAll('[data-jp-item]')].slice(0, 8).map(e => Math.round(e.getBoundingClientRect().left)))];
            const tops = [...new Set([...s.querySelectorAll('[data-jp-item]')].slice(0, 4).map(e => Math.round(e.getBoundingClientRect().top)))];
            return { dh: d.getBoundingClientRect().height, vh: innerHeight, dScroll: d.scrollHeight > d.clientHeight + 1, sScrollable: s.scrollHeight > s.clientHeight + 1, cols: lefts.length, firstRowTops: tops.length };
        });
        ok(g.dh <= g.vh * 0.88 + 1 && !g.dScroll && g.sScrollable, `${tag}：彈窗高度不超過 88% 畫面（${Math.round(g.dh)}/${g.vh}）、外框不捲、名單區自己捲`);
        ok(g.cols === 4 && g.firstRowTops === 1, `${tag}：四欄（${g.cols} 欄、第一列頂端一致）`);
        ok((await jp.state(page)).lock === 'hidden', `${tag}：背景捲動鎖定`);
        // 捲動名單區、點一隻 → 小面板疊在上面
        await page.evaluate(() => { document.querySelector('[data-jp-all-scroll]').scrollTop = 300; }); await settle(page, 100);
        const scrollTop0 = await page.evaluate(() => document.querySelector('[data-jp-all-scroll]').scrollTop);
        const target = page.locator('[data-jobpanel-all] [data-jp-item]').nth(12);
        const tid = Number(await target.getAttribute('data-jp-item'));
        await target.click(); await settle(page, 150);
        ok(await page.locator('[data-jobpanel-detail]').count() === 1 && await all.count() === 1 && await page.locator('[data-jobpanel-detail]').getAttribute('data-jobpanel-detail') === String(tid), `${tag}：小面板疊在彈窗上（兩個都開著）`);
        ok(await page.locator('[data-jp-detail-also-no="1"]').count() === 1 && await page.locator('#jobpanel-detail-conds').count() === 0, `${tag}：小面板「同職業符合的格」含這一格（格1）、沒有條件區`);
        ok(await onTop(page, '#jobpanel-detail') && !await onTop(page, '#jobpanel-all'), `${tag}：畫面上小面板在彈窗上面（點小面板中央點到的是小面板）`);
        let inside = true;
        for (let i = 0; i < 8; i++) { await page.keyboard.press('Tab'); inside = inside && await page.evaluate(() => !!document.activeElement.closest('[data-jobpanel-detail]')); }
        ok(inside, `${tag}：Tab 只在最上層（小面板）裡循環`);
        await page.keyboard.press('Escape'); await settle(page, 150);
        const mid = await jp.state(page);
        ok(!mid.detail && mid.all && mid.lock === 'hidden' && await jp.active(page) === `item:${tid}`, `${tag}：第一次 Esc 只關小面板、焦點回彈窗裡那隻、彈窗還在（${JSON.stringify(mid)}）`);
        ok(await page.evaluate(() => document.querySelector('[data-jp-all-scroll]').scrollTop) === scrollTop0, `${tag}：彈窗的捲動位置保留（${scrollTop0}）`);
        await page.keyboard.press('Escape'); await settle(page, 150);
        const end = await jp.state(page);
        ok(!end.all && !end.detail && end.lock === '' && end.y === y0 && await jp.active(page) === 'see-all', `${tag}：第二次 Esc 關彈窗、背景解鎖、捲動位置沒動、焦點回「+23」（${JSON.stringify(end)}）`);
        // ✕
        await seeAll.click(); await settle(page, 150);
        await all.locator('[data-sheet-close]').click(); await settle(page, 150);
        ok(await all.count() === 0 && await jp.active(page) === 'see-all', `${tag}：✕ 關閉，焦點回「+23」`);
        // 僅限持有：不分組、只列持有的、頂端有說明
        await jp.own(page).click(); await settle(page, 150);
        ok(await seeAll.count() === 0, `${tag}：僅限持有時戰士格1 只剩 7 隻，沒有「+N」，改用別格測試`);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
    // 僅限持有時開彈窗：需要持有的比 8 隻多的格。用一份有很多持有的資料
    {
        const tag = 'F2 彈窗・僅限持有';
        const many = real.filter((_, i) => i % 2 === 0);
        const seedMany = seed({ [OWNED_KEY]: { v: 1, answered: true, items: many.map(m => ({ no: m.no, name: m.jpName, qty: 1 })) }, [JP_KEY]: { v: 1, job: '戰士', mode: 'list', ownedOnly: true } });
        const { page, errors } = await newPage({ width: 390, height: 844 }, { initScript: seedMany });
        await gotoJp(page);
        const expMany = listPanel(real, jobPanelByName('戰士').panels[0], { qtyById: new Map(many.map(m => [m.id, 1])), onlyOwned: true });
        ok(expMany.more > 0, `${tag}：資料夠多（戰士格1 持有 ${expMany.list.length} 隻）`);
        await page.locator('[data-jp-card="1"] [data-jp-see-all]').click(); await settle(page, 200);
        const r = await page.evaluate(() => ({ note: document.querySelector('[data-jp-all-note]') && document.querySelector('[data-jp-all-note]').textContent, groups: document.querySelectorAll('[data-jp-all-group]').length, items: document.querySelectorAll('[data-jobpanel-all] [data-jp-item]').length, notOwned: document.querySelectorAll('[data-jobpanel-all] [data-jp-item][data-owned="false"]').length }));
        ok(r.note === '僅限持有：只列持有的' && r.groups === 0 && r.items === expMany.list.length && r.notOwned === 0, `${tag}：有一行說明、不分組、${r.items} 隻全是持有的（${JSON.stringify(r)}）`);
        ok((await page.locator('[data-jp-all-count]').innerText()) === `可放 ${expMany.matchCount} 隻，持有 ${expMany.ownedCount} 隻`, `${tag}：頂部的可放／持有仍是整格的數字`);
        await page.waitForTimeout(450); // Sheet 剛開的 400 毫秒內會忽略背景點擊（防止同一次點擊穿透）；這裡的時間長度本身就是測試條件
        await page.mouse.click(195, 30); await settle(page, 150);
        ok(await page.locator('[data-jobpanel-all]').count() === 0, `${tag}：點背景關閉`);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
}

// ======================== G. 本機保存與換職業 ========================
{
    const tag = 'G 保存 390';
    const { page, errors } = await open({ width: 390, height: 844 }, { job: '賢者', mode: 'list', ownedOnly: true });
    ok(await page.locator('[data-jobpanel-page]').getAttribute('data-mode') === 'list' && await page.locator('[data-jobpanel-page]').getAttribute('data-job') === '賢者' && await jp.own(page).getAttribute('aria-pressed') === 'true', `${tag}：存好的列表、賢者、僅限持有，進頁面就是那樣`);
    ok(await page.locator('[data-jp-card]').count() === 11 && await page.locator('[data-jp-tag]').count() === 11, `${tag}：賢者 11 張卡、11 顆標籤`);
    await page.locator('[data-jp-card="1"] [data-jp-item]').first().click(); await settle(page, 150);
    const saved = JSON.stringify(await store(page, JP_KEY));
    await reload(page);
    ok(await page.evaluate(() => location.hash) === '#/jobpanel' && await page.locator('[data-jobpanel-detail]').count() === 0 && await page.locator('[data-jobpanel-all]').count() === 0, `${tag}：開著小面板時重新載入，回來是沒有視窗的列表（視窗不存本機）`);
    ok(JSON.stringify(await store(page, JP_KEY)) === saved && saved === JSON.stringify({ v: 1, job: '賢者', mode: 'list', ownedOnly: true }), `${tag}：存檔內容不變 ${saved}`);
    await jp.pickJob(page, '戰士');
    ok(await page.locator('[data-jp-card]').count() === 8 && await page.locator('[data-jp-tag]').count() === 8, `${tag}：換成戰士：8 張卡、8 顆標籤`);
    await gotoRoute(page, 'owned'); await gotoRoute(page, 'jobpanel');
    ok(await page.locator('[data-jobpanel-page]').getAttribute('data-job') === '戰士' && await page.locator('[data-jp-card]').count() === 8, `${tag}：換頁再回來還是戰士列表`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}
// 持有張數在持有頁改了，回到職業面板名單跟著變
{
    const tag = 'G2 持有變動';
    const { page, errors } = await open({ width: 390, height: 844 }, { job: '聖騎士' });
    const before = await jp.cards(page);
    ok(before[5].count === '可放 1 隻，持有 0 隻', `${tag}：格6 一開始持有 0 隻`);
    const target = before[5].ids[0];
    await gotoRoute(page, 'owned');
    // 持有頁：到「全部」找這隻，點一下加到 1 張
    const cell = page.locator(`[data-owned-cell="${target}"]`);
    if (await cell.count() === 0) { await page.locator('[data-owned-tab="all"]').click(); await settle(page, 150); }
    await page.locator(`[data-owned-cell="${target}"]`).scrollIntoViewIfNeeded();
    await page.locator(`[data-owned-cell="${target}"]`).click(); await settle(page, 150);
    await gotoRoute(page, 'jobpanel');
    const after = await jp.cards(page);
    ok(after[5].count === '可放 1 隻，持有 1 隻' && after[5].owned[0] === true, `${tag}：在持有頁加了 1 張，回來格6 變成持有 1 隻、頭像是彩色（${after[5].count}）`);
    ok(await page.locator('[data-jp-tag="6"]').getAttribute('data-jp-tag-empty') === null, `${tag}：格6 的標籤不再是虛線空格`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== H. 日文 ========================
for (const [vw, vh] of [[390, 844], [320, 640]]) {
    const tag = `H 日文 ${vw}px`;
    const { page, errors } = await open({ width: vw, height: vh }, { locale: 'ja-JP' });
    const cards = await jp.cards(page);
    ok(cards[0].title === 'メモリパネル1' && cards[0].count === '該当8体・所持3体' && JSON.stringify(cards[0].tags) === JSON.stringify(['コスト70以上']), `${tag}：格1 ${JSON.stringify(cards[0])}`);
    ok(cards[1].seeAll === 'すべて見る（11体）' && (await page.locator('[data-jp-card="2"] [data-jp-see-all]').innerText()).replace(/\s+/g, '') === '+3すべて', `${tag}：「+3／すべて」とその名称`);
    ok(JSON.stringify(cards[5].tags) === JSON.stringify(['コスト25～30', '鳥系']) && JSON.stringify(cards[4].tags) === JSON.stringify(['コスト60以下', 'こうげき力30以上', 'あくま系']) && JSON.stringify(cards[6].tags) === JSON.stringify(['コスト65以上', 'かいふく魔力60以下', 'エレメント系']), `${tag}：条件ラベル（コスト／こうげき力／かいふく魔力、系統は原文）`);
    ok((await page.locator('[data-jobpanel-note]').innerText()).includes('1パネルにつき最大8体') && await page.locator('[data-jp-tag="3"]').getAttribute('aria-label') === 'メモリパネル3、所持1体', `${tag}：説明文とタグのラベル`);
    ok(await jp.overflowOk(page), `${tag}：横スクロールなし`);
    // 小面板
    await page.locator('[data-jp-tag="6"]').click();
    await page.locator('[data-jp-card="6"] [data-jp-item]').first().click(); await settle(page, 150);
    ok(await page.locator('[data-jp-detail-cond], #jobpanel-detail-conds, [data-jp-detail-actual]').count() === 0 && await page.locator('[data-jp-detail-section="also"] h3').innerText() === 'この職業で該当するメモリパネル' && (await page.locator('[data-jp-detail-owned]').innerText()).includes('未所持'), `${tag}：小面板：条件欄なし・見出し「同じ職業で入るメモリパネル」・未所持`);
    ok(await jp.overflowOk(page) && await page.evaluate(() => { const d = document.querySelector('[data-jobpanel-detail]').getBoundingClientRect(); return d.left >= -1 && d.right <= document.documentElement.clientWidth + 1; }), `${tag}：小面板がはみ出さない`);
    await page.keyboard.press('Escape'); await settle(page, 120);
    // 彈窗（戰士格1）
    await jp.pickJob(page, '戰士');
    await page.locator('[data-jp-card="1"] [data-jp-see-all]').click(); await settle(page, 200);
    const gh = await page.locator('[data-jp-all-group] h3').allInnerTexts();
    ok(gh.join('|') === '所持 7体|未所持 24体', `${tag}：ポップアップの見出し ${gh}`);
    ok(await jp.overflowOk(page), `${tag}：ポップアップで横スクロールなし`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== I. 深色 ========================
{
    const tag = 'I 深色 390';
    const { page, errors } = await open({ width: 390, height: 844 }, { dark: true });
    const lum = (css) => { const m = css.match(/\d+(\.\d+)?/g).map(Number); return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; };
    const bg = await page.evaluate(() => ({ body: getComputedStyle(document.body).backgroundColor, card: getComputedStyle(document.querySelector('[data-jp-card]')).backgroundColor, text: getComputedStyle(document.querySelector('[data-jp-card-title]')).color }));
    ok(lum(bg.body) < 0.2 && lum(bg.card) < 0.3 && lum(bg.text) > 0.6, `${tag}：背景與卡片是深色、標題字是淺色（${JSON.stringify(bg)}）`);
    // 持有與未持有仍分得出來（名牌顏色不同）
    const labels = await page.evaluate(() => { const own = document.querySelector('[data-jp-item][data-owned="true"] span[aria-hidden="true"].rounded-lg'); const no = document.querySelector('[data-jp-item][data-owned="false"] span[aria-hidden="true"].rounded-lg'); return [getComputedStyle(own).backgroundColor, getComputedStyle(no).backgroundColor]; });
    ok(labels[0] !== labels[1], `${tag}：持有與未持有的名牌底色不同（${labels}）`);
    await page.locator('[data-jp-card="1"] [data-jp-item]').first().click(); await settle(page, 150);
    const dlg = await page.evaluate(() => getComputedStyle(document.querySelector('[data-jobpanel-detail]')).backgroundColor);
    ok(lum(dlg) < 0.3, `${tag}：小面板也是深色（${dlg}）`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== J. 版面 ========================
for (const [vw, vh, locale] of [[320, 640, 'zh-TW'], [320, 640, 'ja-JP'], [390, 844, 'zh-TW'], [768, 900, 'zh-TW'], [1280, 800, 'zh-TW']]) {
    const tag = `J 版面 ${vw}px ${locale}`;
    for (const job of ['聖騎士', '戰鬥大師']) {
        const { page, errors } = await open({ width: vw, height: vh }, { locale, job });
        const m = await page.evaluate(() => {
            const cards = [...document.querySelectorAll('[data-jp-card]')].map(c => c.getBoundingClientRect());
            const rows = [...document.querySelectorAll('[data-jp-row]')];
            return { overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1, maxW: Math.max(...cards.map(c => c.width)), minL: Math.min(...cards.map(c => c.left)), maxR: Math.max(...cards.map(c => c.right)),
                overlap: cards.some((c, i) => i > 0 && c.top < cards[i - 1].bottom - 0.5), cellMin: Math.min(...[...document.querySelectorAll('[data-jp-item]')].map(e => Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height))),
                rowScroll: rows.some(r => r.scrollWidth > r.clientWidth + 1), iw: document.documentElement.clientWidth };
        });
        ok(!m.overflow && m.minL >= 0 && m.maxR <= m.iw + 0.5 && !m.overlap, `${tag} ${job}：不橫向捲動、卡片在畫面內、不重疊（${JSON.stringify(m)}）`);
        ok(m.maxW <= 672 + 1 && m.cellMin >= 44, `${tag} ${job}：卡片寬度 ≤ 672、頭像按鈕 ≥ 44px（${Math.round(m.maxW)}／${Math.round(m.cellMin)}）`);
        ok(errors.length === 0, `${tag} ${job}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
}

// ======================== K. axe ========================
{
    for (const [vw, vh, locale, dark] of [[390, 844, 'zh-TW', false], [390, 844, 'ja-JP', false], [1280, 900, 'zh-TW', false], [390, 844, 'zh-TW', true]]) {
        const tag = `K axe ${vw}px ${locale}${dark ? ' 深色' : ''}`;
        const { page, errors } = await open({ width: vw, height: vh }, { locale, job: '戰士', dark });
        await scan(page, `${tag} 列表`);
        await page.locator('[data-jp-card="3"] [data-jp-item]').first().click(); await settle(page, 150);
        await scan(page, `${tag} 小面板`, !dark);
        await page.keyboard.press('Escape'); await settle(page, 150);
        await page.locator('[data-jp-card="1"] [data-jp-see-all]').click(); await settle(page, 200);
        await scan(page, `${tag} 看全部彈窗`, !dark);
        await page.locator('[data-jobpanel-all] [data-jp-item]').nth(2).click(); await settle(page, 150);
        await scan(page, `${tag} 彈窗上疊小面板`, !dark);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
}

await browser.close();
console.log(`== jobpanel_ui_list pass ${counters.pass}, fail ${counters.fail} ==`);
process.exit(counters.fail ? 1 : 0);
