// 職業面板頁・樹狀模式的整頁測試：
//   A 九個職業的骨架：基本職 29 節點／28 連線、上級職 48／47；記憶體面板的幣數＝格子數、每顆幣放在 mN 節點上（面板編號對骨架）、顏色與數字（持有／可放）對得上資料
//   B 選格：按下與取消、換選另一格、鍵盤（Tab 順序、Enter／空白鍵、Esc、✕）、焦點、選取框；底部名單卡的內容（隻數、條件標籤、名單、「+N」）
//   C 底部卡的操作：點頭像開小面板、「+N」開彈窗、疊層 Esc 逐層關、焦點回原處、卡片留在畫面上
//   D 不被蓋住：每一顆幣選取後，被選的幣與標籤都在凍結列下面、底部卡上面，底部卡在分頁列上面（390、320 日文、768、1280）
//   E 模式切換、換職業、僅限持有、重新載入
//   F 版面（不橫向捲動、點擊區夠大、幣內數字放得進圓幣）、G 日文、H axe（淺色、日文、深色；底部卡開著）
//   I 點底部卡外面收起（滑鼠與手指；卡片本身、按鈕、幣、視窗背景、職業選單、拖曳、右鍵都不收；2026-12-20 使用者要求）
import { browser, counters, ok, store, settle, reload, gotoRoute } from './owned_helpers.mjs';
import { JOB_PANEL_TREES } from '../src/data/job-panel-trees.js';
import { jobPanelByName } from '../src/data/job-panels.js';
import { ALL_JOBS, JP_KEY, clickNoFocus, expectOf, jp, onTop, open, ownedMems, scan } from './jobpanel_helpers.mjs';

// 骨架的節點與連線數寫死（獨立於資料檔）：基本職 29／28、上級職 48／47；其中記憶體面板節點 8／11
const SKELETON = { base: { nodes: 29, edges: 28, memory: 8 }, advanced: { nodes: 48, edges: 47, memory: 11 } };
const treeInfo = (page) => page.evaluate(() => {
    const root = document.querySelector('[data-jobpanel-tree]');
    const svg = root.querySelector('svg');
    const vb = svg.getAttribute('viewBox').split(/\s+/).map(Number);
    return {
        tree: root.dataset.jobpanelTree, viewBox: svg.getAttribute('viewBox'), label: root.getAttribute('aria-label'), svgHidden: svg.getAttribute('aria-hidden'),
        lines: root.querySelectorAll('g.jpt-line line').length, glyphs: svg.querySelectorAll(':scope > g[transform]').length,
        coins: [...root.querySelectorAll('[data-jpt-coin]')].map(b => ({
            no: Number(b.dataset.jptCoin), label: b.getAttribute('aria-label'), pressed: b.getAttribute('aria-pressed'), empty: b.dataset.jptEmpty === 'true',
            left: parseFloat(b.style.left), top: parseFloat(b.style.top), width: parseFloat(b.style.width), rect: (() => { const r = b.getBoundingClientRect(); return { w: r.width, h: r.height }; })()
        })),
        nodes: [...svg.querySelectorAll('[data-jpt-node]')].map(g => ({
            no: Number(g.dataset.jptNode), color: g.dataset.jptColor, num: g.querySelector('.jpt-num').childNodes[0].textContent, den: g.querySelector('.jpt-den').textContent, label: g.querySelector('.jpt-label').textContent,
            off: !!g.querySelector('.jpt-coin-off'), on: !!g.querySelector('.jpt-coin-on'), sel: !!g.querySelector('.jpt-sel'), selLabel: g.querySelector('.jpt-label').classList.contains('jpt-label-sel')
        })),
        vb
    };
});
const dockInfo = (page) => page.evaluate(() => {
    const d = document.querySelector('[data-jobpanel-dock]');
    if (!d) return null;
    return {
        no: Number(d.dataset.jobpanelDock), title: d.querySelector('#jobpanel-dock-title').textContent, count: d.querySelector('[data-jp-dock-count]').textContent,
        tags: [...d.querySelectorAll('[data-jp-dock-conds] li')].map(x => x.textContent.trim()), ids: [...d.querySelectorAll('[data-jp-item]')].map(x => Number(x.dataset.jpItem)),
        more: d.querySelector('[data-jp-row]') ? Number(d.querySelector('[data-jp-row]').dataset.more) : 0, seeAll: d.querySelector('[data-jp-see-all]') ? d.querySelector('[data-jp-see-all]').getAttribute('aria-label') : null,
        state: d.querySelector('[data-jp-row-state]').dataset.jpRowState, onlyOwned: d.querySelector('[data-jp-row]') ? d.querySelector('[data-jp-row]').dataset.onlyOwned === 'true' : null
    };
});
const coin = (page, no) => page.locator(`[data-jpt-coin="${no}"]`);

// ======================== A. 九個職業的骨架 ========================
{
    const tag = 'A 骨架 390 繁中';
    const { page, errors } = await open({ width: 390, height: 844 }, { mode: 'tree' });
    ok(await page.locator('[data-jobpanel-page]').getAttribute('data-mode') === 'tree' && await page.locator('[data-jp-card]').count() === 0 && await page.locator('[data-jobpanel-dock]').count() === 0, `${tag}：樹狀模式：沒有列表卡片、沒選格時沒有底部卡`);
    ok(await page.locator('[data-jpt-legend]').count() === 1 && (await page.locator('[data-jpt-legend]').innerText()).includes('圓幣數字＝持有／可放') && (await page.locator('[data-jpt-legend]').innerText()).includes('淡色虛線＝一隻都沒有') && (await page.locator('[data-jpt-legend]').innerText()).includes('點格子看名單'), `${tag}：圖例三句`);
    let current = '聖騎士';
    for (const job of ALL_JOBS) {
        if (job !== current) { await jp.pickJob(page, job); current = job; }
        const data = jobPanelByName(job);
        const sk = SKELETON[data.tree];
        const exp = expectOf(job);
        const info = await treeInfo(page);
        ok(info.tree === data.tree && info.viewBox === JOB_PANEL_TREES[data.tree].viewBox && info.label === `${job}職業面板` && info.svgHidden === 'true', `${tag}：${job} 用 ${data.tree} 骨架、viewBox 對、群組有名稱、SVG 對輔助科技隱藏（${info.tree}）`);
        ok(info.lines === sk.edges && info.glyphs === sk.nodes - sk.memory, `${tag}：${job} ${sk.edges} 條連線、${sk.nodes - sk.memory} 個路徑節點（${info.lines}／${info.glyphs}）`);
        ok(info.coins.length === sk.memory && info.nodes.length === sk.memory && info.coins.length === exp.length, `${tag}：${job} ${sk.memory} 顆幣、${sk.memory} 個可點的按鈕（${info.coins.length}／${info.nodes.length}）`);
        ok(info.coins.map(c => c.no).join() === exp.map(e => e.panel.no).join(), `${tag}：${job} 按鈕順序＝記憶體面板編號由小到大（Tab 順序）`);
        // 面板編號對骨架：每顆幣的位置（百分比）＝節點 mN 的座標換算
        const [vx, vy, vw, vh] = info.vb;
        const byNode = new Map(JOB_PANEL_TREES[data.tree].nodes.map(n => [n.id, n]));
        const badPos = info.coins.filter(c => {
            const n = byNode.get(`m${c.no}`);
            return !n || Math.abs(c.left - (n.x - vx) / vw * 100) > 0.01 || Math.abs(c.top - (n.y - vy) / vh * 100) > 0.01 || n.panel !== c.no;
        }).map(c => c.no);
        ok(badPos.length === 0, `${tag}：${job} 每顆幣都在 m面板編號 節點上（錯位：${badPos}）`);
        // 幣的顏色、數字、名稱
        const badCoin = [];
        exp.forEach(({ panel, r }, i) => {
            const c = info.coins[i]; const n = info.nodes.find(x => x.no === panel.no);
            if (!n || n.color !== panel.color || n.num !== String(r.ownedCount) || n.den !== `/${r.matchCount}` || n.label !== `記憶體面板${panel.no}`) badCoin.push({ no: panel.no, n });
            if (c.label !== `記憶體面板${panel.no}，持有 ${r.ownedCount} 隻，可放 ${r.matchCount} 隻` || c.empty !== (r.ownedCount === 0) || c.pressed !== 'false') badCoin.push({ no: panel.no, c });
            if (n && (n.off !== (r.ownedCount === 0) || n.on !== (r.ownedCount > 0) || n.sel || n.selLabel)) badCoin.push({ no: panel.no, style: n });
        });
        ok(badCoin.length === 0, `${tag}：${job} 幣的顏色、數字「持有／可放」、名稱、持有 0 隻＝淡色虛線、一開始都沒選 ${JSON.stringify(badCoin)}`);
    }
    // 聖騎士寫死幾個值（獨立於 listPanel）：持有／可放 3/8、4/11、1/2、1/1、0/1…
    await jp.pickJob(page, '聖騎士');
    const info = await treeInfo(page);
    ok(info.nodes.map(n => `${n.num}${n.den}`).join(' ') === '3/8 4/11 1/2 1/1 0/1 0/1 1/1 0/1 0/1 1/1 0/1', `${tag}：聖騎士 11 顆幣的數字 ${info.nodes.map(n => `${n.num}${n.den}`).join(' ')}`);
    ok(info.nodes.map(n => n.color).join() === '黃色,綠色,黃色,綠色,黃色,黃色,綠色,綠色,綠色,黃色,黃色', `${tag}：聖騎士 11 顆幣的顏色（黃綠相間，和列表模式一致）`);
    ok(info.nodes.filter(n => n.off).map(n => n.no).join() === '5,6,8,9,11', `${tag}：持有 0 隻的格是 5、6、8、9、11（淡色虛線）`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== B. 選格、底部名單卡 ========================
{
    const tag = 'B 選格 390 繁中';
    const { page, errors } = await open({ width: 390, height: 844 }, { mode: 'tree' });
    const exp = expectOf('聖騎士');
    const pressed = () => page.locator('[data-jpt-coin][aria-pressed="true"]').evaluateAll(b => b.map(x => Number(x.dataset.jptCoin)));
    ok((await pressed()).length === 0 && await jp.state(page).then(s => s.dock === null), `${tag}：一開始沒選、沒有底部卡`);
    await coin(page, 3).click(); await settle(page, 150);
    ok((await pressed()).join() === '3' && (await jp.state(page)).dock === '3', `${tag}：點格3：只有格3 是按下狀態、底部卡出現`);
    let d = await dockInfo(page);
    ok(d.title === '記憶體面板3' && d.count === '可放 2 隻，持有 1 隻' && d.tags.join('|') === '???系|守備力 8 以下', `${tag}：卡片標題、可放／持有、條件標籤（${JSON.stringify([d.title, d.count, d.tags])}）`);
    ok(JSON.stringify(d.ids) === JSON.stringify(exp[2].r.shown.map(m => m.id)) && d.more === 0 && d.seeAll === null, `${tag}：名單＝格3 的名單（和純邏輯一致）`);
    ok((await page.locator('[data-jobpanel-page] [role="status"].sr-only:not([data-jp-live])').innerText()).trim() === '已選取記憶體面板3，持有 1 隻，可放 2 隻', `${tag}：給讀屏的狀態「已選取記憶體面板3…」`);
    const sel = await treeInfo(page);
    ok(sel.nodes.filter(n => n.sel).map(n => n.no).join() === '3' && sel.nodes.find(n => n.no === 3).selLabel, `${tag}：被選的幣有墨色外圈、標籤加粗（不靠顏色分辨）`);
    ok(await page.locator('[data-jp-dock-close]').getAttribute('aria-label') === '關閉', `${tag}：✕ 有名稱「關閉」`);
    // 再點同一顆＝取消
    await coin(page, 3).click(); await settle(page, 150);
    ok((await pressed()).length === 0 && (await jp.state(page)).dock === null && await page.locator('[data-jobpanel-page] [role="status"].sr-only:not([data-jp-live])').count() === 0, `${tag}：再點一次取消選取、底部卡收起`);
    // 換選
    await coin(page, 3).click(); await coin(page, 5).click(); await settle(page, 150);
    d = await dockInfo(page);
    ok((await pressed()).join() === '5' && d.no === 5 && d.count === '可放 1 隻，持有 0 隻' && d.tags.join('|') === 'Cost 60 以下|攻擊力 30 以上|惡魔系', `${tag}：直接換選格5：只剩格5 按下、卡片換成格5（${JSON.stringify(d)}）`);
    ok(d.ids.length === 1 && d.state === 'list', `${tag}：格5 持有 0 隻，仍列出 1 隻可放的（灰階）`);
    // 條件標籤與列表模式同一套
    await page.locator('[data-jp-mode="list"]').click(); await settle(page, 150);
    const listCard = (await jp.cards(page)).find(c => c.no === 5);
    ok(JSON.stringify(listCard.tags) === JSON.stringify(d.tags) && JSON.stringify(listCard.ids) === JSON.stringify(d.ids), `${tag}：底部卡的條件標籤與名單和列表模式的格5 相同`);
    await page.locator('[data-jp-mode="tree"]').click(); await settle(page, 150);

    // 11 格逐一：卡片內容＝純邏輯
    const bad = [];
    for (const { panel, r } of exp) {
        await coin(page, panel.no).click(); await settle(page, 100);
        const x = await dockInfo(page);
        if (!x || x.no !== panel.no || x.count !== `可放 ${r.matchCount} 隻，持有 ${r.ownedCount} 隻` || JSON.stringify(x.ids) !== JSON.stringify(r.shown.map(m => m.id)) || x.more !== r.more || (r.more > 0) !== (x.seeAll !== null)) bad.push({ no: panel.no, x });
        if ((await pressed()).join() !== String(panel.no)) bad.push({ no: panel.no, pressed: await pressed() });
    }
    ok(bad.length === 0, `${tag}：聖騎士 11 格逐一選取，底部卡的隻數、名單、「+N」都對 ${JSON.stringify(bad)}`);
    ok((await dockInfo(page)).more === 0, `${tag}：（最後選的格11 沒有「+N」）`);
    await coin(page, 2).click(); await settle(page, 100);
    d = await dockInfo(page);
    ok(d.more === 3 && d.seeAll === '看全部 11 隻' && d.ids.length === 8, `${tag}：格2 有 11 隻：一列 8 隻、「+3」、無障礙名稱「看全部 11 隻」`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}
// 鍵盤
{
    const tag = 'B2 鍵盤 390';
    const { page, errors } = await open({ width: 390, height: 844 }, { mode: 'tree' });
    await page.locator('[data-jp-mode="list"]').focus(); // 凍結列最後一顆（樹狀、列表兩顆圖示鈕，列表在後）
    // 沒有配置、沒用過：樹的前面有「首次說明」提醒卡，先經過它的兩顆按鈕，再到格1 的幣
    const noticeBtn = () => page.evaluate(() => { const a = document.activeElement; return a && a.dataset.jpNoticeDismiss ? 'dismiss' : a && a.dataset.jpNoticeAuto ? 'auto' : ''; });
    await page.keyboard.press('Tab');
    ok(await noticeBtn() === 'dismiss', `${tag}：從凍結列最後一顆往下 Tab，先到提醒卡的「稍後再說」（${await noticeBtn()}）`);
    await page.keyboard.press('Tab');
    ok(await noticeBtn() === 'auto', `${tag}：再一下是提醒卡的「自動填滿」`);
    // 接著是樹頂白底框的控制列：「已填」晶片、「自動填滿」鈕，再到格1 的幣
    const rowBtn = () => page.evaluate(() => { const a = document.activeElement; return a && a.hasAttribute('data-jp-fill-chip') ? 'chip' : a && a.hasAttribute('data-jp-fillrow-auto') ? 'rowauto' : ''; });
    await page.keyboard.press('Tab');
    ok(await rowBtn() === 'chip', `${tag}：再一下是控制列的「已填」晶片（${await rowBtn()}）`);
    await page.keyboard.press('Tab');
    ok(await rowBtn() === 'rowauto', `${tag}：接著是控制列的「自動填滿」`);
    await page.keyboard.press('Tab');
    ok(await jp.active(page) === 'coin:1', `${tag}：接著是格1 的幣（${await jp.active(page)}）`);
    const order = [];
    for (let i = 0; i < 10; i++) { await page.keyboard.press('Tab'); order.push(await jp.active(page)); }
    ok(order.join() === 'coin:2,coin:3,coin:4,coin:5,coin:6,coin:7,coin:8,coin:9,coin:10,coin:11', `${tag}：Tab 順序＝編號由小到大（${order}）`);
    await coin(page, 4).focus();
    await page.keyboard.press('Enter'); await settle(page, 150);
    ok((await jp.state(page)).dock === '4' && await coin(page, 4).getAttribute('aria-pressed') === 'true', `${tag}：Enter 選取格4`);
    await page.keyboard.press('Space'); await settle(page, 150);
    ok((await jp.state(page)).dock === null && await coin(page, 4).getAttribute('aria-pressed') === 'false' && await jp.active(page) === 'coin:4', `${tag}：空白鍵取消選取，焦點留在幣上`);
    await page.keyboard.press('Space'); await settle(page, 150);
    await page.keyboard.press('Escape'); await settle(page, 150);
    ok((await jp.state(page)).dock === null && await jp.active(page) === 'coin:4', `${tag}：Esc 收起底部卡、焦點在幣上（${await jp.active(page)}）`);
    await coin(page, 7).click(); await settle(page, 150);
    await page.locator('[data-jp-dock-close]').click(); await settle(page, 150);
    ok((await jp.state(page)).dock === null && await jp.active(page) === 'coin:7' && await coin(page, 7).getAttribute('aria-pressed') === 'false', `${tag}：✕ 收起，焦點回格7 的幣`);
    // 底部卡裡 Tab：頭像按鈕、✕
    await coin(page, 1).click(); await settle(page, 150);
    await page.locator('[data-jp-dock-close]').focus();
    ok(await jp.active(page) === 'dock-close', `${tag}：✕ 可用鍵盤聚焦`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== C. 底部卡的操作 ========================
{
    const tag = 'C 操作 390';
    const { page, errors } = await open({ width: 390, height: 844 }, { mode: 'tree' });
    await coin(page, 2).click(); await settle(page, 150);
    const y0 = (await jp.state(page)).y;
    const item = page.locator('[data-jobpanel-dock] [data-jp-item]').nth(2);
    const id = Number(await item.getAttribute('data-jp-item'));
    await item.click(); await settle(page, 150);
    ok(await page.locator('[data-jobpanel-detail]').getAttribute('data-jobpanel-detail') === String(id) && await page.locator('[data-jp-detail-also-no="2"]').count() === 1 && await page.locator('[data-jp-detail-actions]').count() === 1, `${tag}：點底部卡的頭像開小面板：「同職業符合的格」含格2、有頁尾按鈕（樹狀模式才有）`);
    ok((await jp.state(page)).dock === '2', `${tag}：小面板開著時底部卡仍在`);
    await page.keyboard.press('Escape'); await settle(page, 150);
    let st = await jp.state(page);
    ok(!st.detail && st.dock === '2' && await jp.active(page) === `item:${id}` && st.y === y0 && st.lock === '', `${tag}：Esc 只關小面板、底部卡還在、焦點回那隻、頁面沒動（${JSON.stringify(st)}）`);
    // 「+3」開彈窗、再開小面板（疊兩層）
    await page.locator('[data-jobpanel-dock] [data-jp-see-all]').click(); await settle(page, 200);
    ok((await jp.state(page)).all && await page.locator('[data-jobpanel-all]').getAttribute('data-jobpanel-all') === '2' && (await page.locator('[data-jp-all-count]').innerText()) === '可放 11 隻，持有 4 隻', `${tag}：「+3」開出格2 的彈窗`);
    await page.locator('[data-jobpanel-all] [data-jp-item]').nth(9).click(); await settle(page, 150);
    st = await jp.state(page);
    ok(st.all && st.detail && st.dock === '2', `${tag}：彈窗上再疊小面板（底部卡在最底下）`);
    ok(await onTop(page, '#jobpanel-detail') && !await onTop(page, '#jobpanel-all'), `${tag}：畫面上由上而下是小面板、彈窗（點視窗中央點到的是最上層）`);
    ok(await page.evaluate(() => { const d = document.querySelector('[data-jobpanel-dock]').getBoundingClientRect(); const el = document.elementFromPoint(d.left + d.width / 2, d.top + d.height / 2); return !!el && !el.closest('[data-jobpanel-dock]'); }), `${tag}：底部卡在視窗下面（被遮罩蓋住、點不到）`);
    await page.keyboard.press('Escape'); await settle(page, 150);
    st = await jp.state(page);
    ok(!st.detail && st.all && st.dock === '2', `${tag}：Esc 一：只關小面板`);
    await page.keyboard.press('Escape'); await settle(page, 150);
    st = await jp.state(page);
    ok(!st.all && st.dock === '2' && await jp.active(page) === 'see-all' && st.lock === '' && st.y === y0, `${tag}：Esc 二：關彈窗、焦點回「+3」、底部卡還在、頁面沒動（${JSON.stringify(st)}）`);
    await page.keyboard.press('Escape'); await settle(page, 150);
    ok((await jp.state(page)).dock === null, `${tag}：Esc 三（沒有視窗開著）才收起底部卡`);
    // 焦點（Safari 式點擊：按鈕不會被瀏覽器聚焦）
    await coin(page, 2).click(); await settle(page, 150);
    const it2 = page.locator('[data-jobpanel-dock] [data-jp-item]').nth(1);
    const id2 = Number(await it2.getAttribute('data-jp-item'));
    await clickNoFocus(page, it2);
    await page.keyboard.press('Escape'); await settle(page, 150);
    ok(await jp.active(page) === `item:${id2}`, `${tag}：Safari 式點擊：底部卡的頭像開小面板、Esc 後焦點回那隻（${await jp.active(page)}）`);
    await clickNoFocus(page, page.locator('[data-jobpanel-dock] [data-jp-see-all]'));
    await page.keyboard.press('Escape'); await settle(page, 150);
    ok(await jp.active(page) === 'see-all', `${tag}：Safari 式點擊：底部卡的「+3」開彈窗、Esc 後焦點回「+3」（${await jp.active(page)}）`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== D. 不被蓋住 ========================
{
    for (const [vw, vh, locale, job, dark] of [[390, 844, 'zh-TW', '聖騎士', false], [320, 640, 'ja-JP', '戰士', false], [390, 844, 'zh-TW', '賢者', true], [768, 1000, 'zh-TW', '遊俠', false], [1280, 800, 'zh-TW', '戰鬥大師', false]]) {
        const tag = `D 不被蓋住 ${vw}px ${locale} ${job}${dark ? ' 深色' : ''}`;
        const { page, errors } = await open({ width: vw, height: vh }, { locale, job, mode: 'tree', dark });
        const nos = await page.evaluate(() => [...document.querySelectorAll('[data-jpt-coin]')].map(b => Number(b.dataset.jptCoin)));
        const bad = [];
        for (const no of [...nos].reverse().concat(nos.slice(1))) { // 先由下而上、再由上而下
            await coin(page, no).click(); await settle(page, 100);
            const m = await page.evaluate((no) => {
                const c = document.querySelector(`[data-jpt-coin="${no}"]`).getBoundingClientRect(); const d = document.querySelector('[data-jobpanel-dock]').getBoundingClientRect(); const bar = document.querySelector('[data-jobpanel-bar]').getBoundingClientRect();
                const tab = document.querySelector('[data-tab-bar]'); const tabTop = tab && getComputedStyle(tab).display !== 'none' ? tab.getBoundingClientRect().top : innerHeight;
                return { coinTop: Math.round(c.top), coinBottomWithLabel: Math.round(c.bottom + 18), dockTop: Math.round(d.top), dockBottom: Math.round(d.bottom), barBottom: Math.round(bar.bottom), tabTop: Math.round(tabTop), dockNo: Number(document.querySelector('[data-jobpanel-dock]').dataset.jobpanelDock) };
            }, no);
            if (m.coinBottomWithLabel > m.dockTop + 1 || m.coinTop < m.barBottom - 1 || m.dockBottom > m.tabTop + 1 || m.dockNo !== no) bad.push({ no, ...m });
        }
        ok(bad.length === 0, `${tag}：${nos.length} 顆幣雙向各選一遍：被選的幣與標籤都在凍結列下、底部卡上，底部卡在分頁列上 ${JSON.stringify(bad)}`);
        // 底部留白與 scroll-padding 只在底部卡開著時有，收起後還原
        const open1 = await page.evaluate(() => ({ pb: document.querySelector('[data-jobpanel-body]').style.paddingBottom, spb: document.documentElement.style.scrollPaddingBottom }));
        await page.keyboard.press('Escape'); await settle(page, 100);
        const closed = await page.evaluate(() => ({ pb: document.querySelector('[data-jobpanel-body]').style.paddingBottom, spb: document.documentElement.style.scrollPaddingBottom }));
        ok(/px$/.test(open1.pb) && /px$/.test(open1.spb) && closed.pb === '' && closed.spb === '', `${tag}：底部卡開著時頁面底部有留白（${open1.pb}），收起後還原`);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
}

const ownedIds = () => new Set(ownedMems.map(m => m.id));

// ======================== E. 模式切換、換職業、僅限持有、重新載入 ========================
{
    const tag = 'E 狀態 390';
    const { page, errors } = await open({ width: 390, height: 844 }, { mode: 'tree' });
    await coin(page, 4).click(); await settle(page, 150);
    await page.locator('[data-jp-mode="list"]').click(); await settle(page, 150);
    ok((await jp.state(page)).dock === null && await page.locator('[data-jobpanel-treebox]').count() === 0 && await page.locator('[data-jp-card]').count() === 11, `${tag}：切到列表：底部卡與樹都收起`);
    await page.locator('[data-jp-mode="tree"]').click(); await settle(page, 150);
    ok((await jp.state(page)).dock === '4' && await coin(page, 4).getAttribute('aria-pressed') === 'true', `${tag}：切回樹狀：格4 仍是選取、底部卡回來（換模式保留選取）`);
    // 僅限持有
    await coin(page, 1).click(); await settle(page, 150);
    const before = await treeInfo(page); const dockBefore = await dockInfo(page);
    await jp.own(page).click(); await settle(page, 150);
    const after = await treeInfo(page); const dockAfter = await dockInfo(page);
    ok(JSON.stringify(after.nodes.map(n => [n.num, n.den])) === JSON.stringify(before.nodes.map(n => [n.num, n.den])), `${tag}：僅限持有：幣上的「持有／可放」不變（那是整格的資料）`);
    ok(dockAfter.no === 1 && dockAfter.onlyOwned === true && dockAfter.ids.every(id => ownedIds().has(id)) && dockAfter.ids.length === 3 && dockBefore.ids.length === 8 && dockAfter.count === dockBefore.count, `${tag}：僅限持有：底部卡只列持有的 3 隻（原本 8 隻）、隻數文字不變（${dockAfter.ids.length}）`);
    await coin(page, 5).click(); await settle(page, 150);
    const d5 = await dockInfo(page);
    ok(d5.state === 'no-owned' && d5.count === '可放 1 隻，持有 0 隻' && (await page.locator('[data-jobpanel-dock] [data-jp-row-state="no-owned"]').innerText()).includes('持有的記憶體裡沒有符合的'), `${tag}：僅限持有、格5 持有 0 隻：寫「持有的記憶體裡沒有符合的…」`);
    await jp.own(page).click(); await settle(page, 150);
    // 換職業：清除選取
    await jp.pickJob(page, '戰士');
    ok((await jp.state(page)).dock === null && (await page.locator('[data-jpt-coin][aria-pressed="true"]').count()) === 0 && await page.locator('[data-jpt-coin]').count() === 8, `${tag}：換成戰士：8 顆幣、選取清除、底部卡收起`);
    await coin(page, 2).click(); await settle(page, 150);
    // 重新載入：選取不存
    await reload(page);
    ok(await page.evaluate(() => location.hash) === '#/jobpanel' && (await jp.state(page)).dock === null && await page.locator('[data-jpt-coin]').count() === 8, `${tag}：重新載入：還在職業面板的戰士樹，選取不記`);
    const saved = await store(page, JP_KEY);
    ok(Object.keys(saved).sort().join() === 'job,mode,ownedOnly,v' && saved.v === 1 && saved.job === '戰士' && saved.mode === 'tree' && saved.ownedOnly === false, `${tag}：存檔只有職業、模式、僅限持有（${JSON.stringify(saved)}）`);
    // 換頁再回來：選取清掉（頁面重新掛載）
    await coin(page, 3).click(); await gotoRoute(page, 'owned'); await gotoRoute(page, 'jobpanel');
    ok((await jp.state(page)).dock === null, `${tag}：換到別頁再回來：沒有殘留的底部卡`);
    // 離開頁面後底部卡不留在畫面上
    await coin(page, 3).click(); await settle(page, 100);
    await gotoRoute(page, 'compose');
    ok(await page.locator('[data-jobpanel-dock]').count() === 0, `${tag}：切到編成頁，底部卡不跟過去`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== F. 版面 ========================
for (const [vw, vh, locale] of [[320, 640, 'zh-TW'], [320, 640, 'ja-JP'], [390, 844, 'zh-TW'], [768, 900, 'zh-TW'], [1280, 800, 'zh-TW']]) {
    const tag = `F 版面 ${vw}px ${locale}`;
    for (const job of ['聖騎士', '戰士']) {
        const { page, errors } = await open({ width: vw, height: vh }, { locale, job, mode: 'tree' });
        const m = await page.evaluate(() => {
            const box = document.querySelector('[data-jobpanel-treebox]').getBoundingClientRect(); const svg = document.querySelector('[data-jobpanel-tree] svg').getBoundingClientRect();
            const btns = [...document.querySelectorAll('[data-jpt-coin]')].map(b => b.getBoundingClientRect());
            // 幣內數字放得進圓幣：文字外框的寬度要小於圓內徑
            const fit = [...document.querySelectorAll('[data-jpt-node]')].map(g => { const circle = g.querySelector('.jpt-coin-on, .jpt-coin-off'); const r = parseFloat(circle.getAttribute('r')) - parseFloat(circle.getAttribute('stroke-width')) / 2; const b = g.querySelector('.jpt-num').getBBox(); return { w: b.width, r2: r * 2 }; });
            return { overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1, boxL: box.left, boxR: box.right, svgW: svg.width, iw: document.documentElement.clientWidth, btnMin: Math.min(...btns.map(b => Math.min(b.width, b.height))), fitBad: fit.filter(f => f.w > f.r2 * 0.95).length, legendW: document.querySelector('[data-jpt-legend]').getBoundingClientRect().width };
        });
        ok(!m.overflow && m.boxL >= 0 && m.boxR <= m.iw + 0.5, `${tag} ${job}：不橫向捲動、樹的框在畫面內（${JSON.stringify({ o: m.overflow, l: m.boxL, r: m.boxR })}）`);
        ok(m.btnMin >= 44, `${tag} ${job}：幣的點擊區最小邊 ${Math.round(m.btnMin)}px（≥ 44）`);
        ok(m.fitBad === 0, `${tag} ${job}：幣內「持有／可放」放得進圓幣（超出 ${m.fitBad} 顆）`);
        ok(errors.length === 0, `${tag} ${job}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
}

// ======================== G. 日文 ========================
for (const [vw, vh] of [[390, 844], [320, 640]]) {
    const tag = `G 日文 ${vw}px`;
    const { page, errors } = await open({ width: vw, height: vh }, { locale: 'ja-JP', mode: 'tree' });
    const info = await treeInfo(page);
    ok(info.label === '聖騎士の職業パネル' || info.label.endsWith('の職業パネル'), `${tag}：樹のグループ名「${info.label}」`);
    ok(info.coins[0].label === 'メモリパネル1、所持3体、該当8体' && info.nodes[0].label === 'メモリパネル1', `${tag}：コインの名称とラベル（${info.coins[0].label}）`);
    const legend = await page.locator('[data-jpt-legend]').innerText();
    ok(legend.includes('コインの数字＝所持／該当') && legend.includes('薄い点線＝所持0体') && legend.includes('パネルをタップすると一覧を表示'), `${tag}：凡例（${legend.replace(/\s+/g, ' ')}）`);
    await coin(page, 2).click(); await settle(page, 150);
    const d = await dockInfo(page);
    ok(d.title === 'メモリパネル2' && d.count === '該当11体・所持4体' && d.tags.join('|') === 'コスト70以上' && d.seeAll === 'すべて見る（11体）', `${tag}：下のカード（${JSON.stringify([d.title, d.count, d.tags, d.seeAll])}）`);
    ok((await page.locator('[data-jobpanel-page] [role="status"].sr-only:not([data-jp-live])').innerText()).trim() === 'メモリパネル2を選択中。所持4体、該当11体', `${tag}：選択中の読み上げ`);
    ok(await page.locator('[data-jp-dock-close]').getAttribute('aria-label') === '閉じる' && await jp.overflowOk(page), `${tag}：閉じるボタンの名称・横スクロールなし`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== H. axe ========================
for (const [vw, vh, locale, dark] of [[390, 844, 'zh-TW', false], [390, 844, 'ja-JP', false], [1280, 900, 'zh-TW', false], [390, 844, 'zh-TW', true]]) {
    const tag = `H axe ${vw}px ${locale}${dark ? ' 深色' : ''}`;
    const { page, errors } = await open({ width: vw, height: vh }, { locale, job: '聖騎士', mode: 'tree', dark });
    await scan(page, `${tag} 樹`);
    await coin(page, 2).click(); await settle(page, 150);
    await scan(page, `${tag} 底部卡開著`, !dark);
    await page.locator('[data-jobpanel-dock] [data-jp-item]').first().click(); await settle(page, 150);
    await scan(page, `${tag} 小面板開著`, !dark);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// 深色模式的淡化幣仍要看得出是哪一色（曾經黃變藍綠、紅變紫）：色相與實心色相差 35 度以內
{
    const tag = 'H 淡化幣色相 深色';
    const { page, errors } = await open({ width: 390, height: 844 }, { mode: 'tree', dark: true });
    const hues = await page.evaluate(() => {
        const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const hue = (css) => {
            cv.fillStyle = css; cv.fillRect(0, 0, 1, 1);
            const [r, g, b] = [...cv.getImageData(0, 0, 1, 1).data].map(v => v / 255);
            const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
            const h = max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
            return Math.round((h * 60 + 360) % 360);
        };
        const NS = 'http://www.w3.org/2000/svg';
        const svg = document.querySelector('[data-jobpanel-tree] svg');
        return ['黃色', '綠色', '紅色', '藍色', '紫色'].map(color => {
            const g = document.createElementNS(NS, 'g'); g.dataset.jptColor = color;
            const solid = document.createElementNS(NS, 'circle'); solid.setAttribute('class', 'jpt-coin-on');
            const off = document.createElementNS(NS, 'circle'); off.setAttribute('class', 'jpt-coin-off');
            g.append(solid, off); svg.append(g);
            const a = hue(getComputedStyle(solid).fill), b = hue(getComputedStyle(off).fill);
            g.remove();
            return { color, diff: Math.min(Math.abs(a - b), 360 - Math.abs(a - b)) };
        });
    });
    ok(hues.every(x => x.diff <= 35), `${tag}：五色淡化幣和實心幣同色系 ${JSON.stringify(hues)}`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== I. 點底部卡外面收起（使用者 12-20：原本只有 ✕／Esc 能關） ========================
// 一般的點按（滑鼠、手指）落在空白處才收起；卡片本身、按鈕與連結、幣、視窗／小面板的背景、職業選單、拖曳、右鍵都不收。
// 手指用 CDP 的 Input.dispatchTouchEvent（真的觸控事件，會產生 pointerType=touch 的 pointer 事件與捲動手勢）。
const blankPoint = (page) => page.evaluate(() => {
    const keep = 'button, a[href], input, select, textarea, label, summary, [role="button"], [role="tab"], [role="option"], [role="switch"], [tabindex]:not([tabindex="-1"])';
    const bar = document.querySelector('[data-jobpanel-bar]').getBoundingClientRect().bottom;
    const dock = document.querySelector('[data-jobpanel-dock]').getBoundingClientRect().top;
    for (let y = Math.ceil(bar) + 8; y < dock - 8; y += 10) {
        for (let x = 12; x < document.documentElement.clientWidth - 12; x += 10) {
            const el = document.elementFromPoint(x, y);
            if (el && !el.closest(keep) && !el.closest('[data-jobpanel-dock], [data-jobpanel-bar], nav, [data-jp-top], #jobpanel-job-pop, [aria-modal="true"]')) return { x, y, tag: el.tagName };
        }
    }
    return null;
});
const touchSeq = async (page, steps) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: steps[0][0], y: steps[0][1] }] });
    for (const [x, y] of steps.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
};
const dockNo = async (page) => (await jp.state(page)).dock;
const pressedCoins = (page) => page.locator('[data-jpt-coin][aria-pressed="true"]').count();
for (const [vw, vh] of [[390, 844], [1280, 900]]) {
    const tag = `I 點外面收起 ${vw}px`;
    const { page, errors } = await open({ width: vw, height: vh }, { mode: 'tree' });
    await coin(page, 2).click(); await settle(page, 150);
    ok(await dockNo(page) === '2', `${tag}：選格2、底部卡出現`);
    const y0 = (await jp.state(page)).y;
    let bp = await blankPoint(page);
    ok(!!bp, `${tag}：畫面上找得到一個空白處（${JSON.stringify(bp)}）`);

    // 卡片本身、拖曳、右鍵、視窗背景：不收
    await page.locator('#jobpanel-dock-title').click(); await settle(page, 100);
    ok(await dockNo(page) === '2', `${tag}：點卡片本身（標題）不收`);
    await page.mouse.move(bp.x, bp.y); await page.mouse.down(); await page.mouse.move(bp.x + 40, bp.y + 25, { steps: 4 }); await page.mouse.up(); await settle(page, 100);
    ok(await dockNo(page) === '2', `${tag}：在空白處按下拖曳（選字）後放開，不收`);
    await page.mouse.click(bp.x, bp.y, { button: 'right' }); await settle(page, 100);
    ok(await dockNo(page) === '2', `${tag}：滑鼠右鍵點空白處不收`);
    await page.locator('[data-jobpanel-dock] [data-jp-item]').first().click(); await page.waitForTimeout(450); await settle(page, 100); // Sheet 剛開啟 0.4 秒內忽略點背景（settle 在 1 秒以下只等閒置，不會等時間）
    ok((await jp.state(page)).detail, `${tag}：點卡內頭像開出小面板`);
    await page.mouse.click(4, 4); await settle(page, 200);
    let st = await jp.state(page);
    ok(!st.detail && st.dock === '2', `${tag}：點小面板的背景只關小面板、底部卡還在`);
    await page.locator('[data-jobpanel-dock] [data-jp-see-all]').click(); await page.waitForTimeout(450); await settle(page, 100); // Sheet 剛開啟 0.4 秒內忽略點背景（settle 在 1 秒以下只等閒置，不會等時間）
    ok((await jp.state(page)).all, `${tag}：「+N」開出彈窗`);
    await page.mouse.click(4, 4); await settle(page, 200);
    st = await jp.state(page);
    ok(!st.all && st.dock === '2', `${tag}：點彈窗的背景只關彈窗、底部卡還在`);

    // 按鈕、幣：照常動作，不連帶關卡片
    await jp.own(page).click(); await settle(page, 150);
    ok(await dockNo(page) === '2' && (await dockInfo(page)).onlyOwned === true, `${tag}：按「僅限持有」照常切換，底部卡還在並跟著更新`);
    await jp.own(page).click(); await settle(page, 150);
    ok(await dockNo(page) === '2' && (await dockInfo(page)).onlyOwned === false, `${tag}：再按一次切回，底部卡還在`);
    await page.locator('[data-jp-job-chip]').click(); await settle(page, 150);
    ok(await page.locator('#jobpanel-job-pop').count() === 1, `${tag}：點職業晶片開出職業選單`);
    bp = await blankPoint(page);
    await page.mouse.click(bp.x, bp.y); await settle(page, 150);
    ok(await page.locator('#jobpanel-job-pop').count() === 0 && await dockNo(page) === '2', `${tag}：職業選單開著時點外面只關選單、底部卡還在`);
    await coin(page, 3).click(); await settle(page, 150);
    ok(await dockNo(page) === '3' && await pressedCoins(page) === 1, `${tag}：點另一個幣＝換選格3，卡片沒有被先收起再開（只剩一個被選的幣）`);
    await page.locator('[data-jp-fillrow-auto]').click(); await settle(page, 200);
    ok(await dockNo(page) === '3', `${tag}：按控制列的「自動填滿」照常填，底部卡還在`);

    // 點空白處：收起、選取清掉、焦點回那顆幣、頁面不動
    bp = await blankPoint(page);
    const y1 = (await jp.state(page)).y;
    await page.mouse.click(bp.x, bp.y); await settle(page, 150);
    st = await jp.state(page);
    ok(st.dock === null && await pressedCoins(page) === 0 && st.y === y1 && st.lock === '', `${tag}：點空白處（${bp.tag}）收起、選取清掉、頁面不動（${JSON.stringify(st)}）`);
    ok(await jp.active(page) === 'coin:3', `${tag}：收起後焦點回那顆幣（${await jp.active(page)}）`);
    await coin(page, 2).click(); await settle(page, 150);
    ok(await dockNo(page) === '2', `${tag}：收起後可以再選格`);
    await page.keyboard.press('Escape'); await settle(page, 150);
    ok(await dockNo(page) === null, `${tag}：Esc 照樣收起`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    void y0;
    await page.context().close();
}
{
    const tag = 'I 點外面收起 手指 390px';
    const { page, errors } = await open({ width: 390, height: 844 }, { mode: 'tree' });
    await coin(page, 2).click(); await settle(page, 150);
    const bp = await blankPoint(page);
    const y0 = (await jp.state(page)).y;
    await touchSeq(page, [[bp.x, bp.y], [bp.x, bp.y - 30], [bp.x, bp.y - 90], [bp.x, bp.y - 160]]); await settle(page, 250);
    let st = await jp.state(page);
    ok(st.dock === '2' && st.y !== y0, `${tag}：手指從空白處滑動捲頁，頁面捲了（${y0}→${st.y}）、底部卡不收`);
    const bp2 = await blankPoint(page);
    await touchSeq(page, [[bp2.x, bp2.y], [bp2.x + 3, bp2.y + 2]]); await settle(page, 150);
    ok(await dockNo(page) === null && await pressedCoins(page) === 0, `${tag}：手指輕點空白處（${bp2.tag}）收起、選取清掉`);
    await coin(page, 2).click(); await settle(page, 150);
    const inner = await page.locator('#jobpanel-dock-title').boundingBox();
    await touchSeq(page, [[inner.x + 5, inner.y + inner.height / 2], [inner.x + 6, inner.y + inner.height / 2]]); await settle(page, 150);
    ok(await dockNo(page) === '2', `${tag}：手指點卡片本身不收`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}
{
    // 列表模式沒有底部卡：點空白處不會出任何事、選取記著的格回到樹狀時才用得到（換模式不清選取）
    const tag = 'I 點外面收起 換模式';
    const { page, errors } = await open({ width: 390, height: 844 }, { mode: 'tree' });
    await coin(page, 2).click(); await settle(page, 150);
    await page.locator('[data-jp-mode="list"]').click(); await settle(page, 200);
    ok(await dockNo(page) === null, `${tag}：切到列表，底部卡不顯示`);
    await page.mouse.click(200, 300); await settle(page, 100);
    await page.locator('[data-jp-mode="tree"]').click(); await settle(page, 200);
    ok(await dockNo(page) === '2', `${tag}：列表模式點了空白處，回樹狀時選格2 還在（沒有被收掉）`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

await browser.close();
console.log(`== jobpanel_ui_tree pass ${counters.pass}, fail ${counters.fail} ==`);
process.exit(counters.fail ? 1 : 0);
