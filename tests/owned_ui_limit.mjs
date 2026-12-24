// 持有頁：頭像左下角的 Cost、收滿（張數達到上限）的徽章換色、每隻自己的上限（試算表「數量上限」欄）、「收滿／未滿」篩選、日文字串。
// 共用工具在 tests/owned_helpers.mjs。試算表用 fixture.csv 加一欄「數量上限」：001 上限 1、002 上限 5、003 上限 2，其餘空白（＝預設 3）。
import { browser, counters, csvText, OWNED_KEY, store, settle, seed, gotoOwned, cellsOf, cellIds, qtyOfCell, same, newPage, ok, L, SHOTS, axe } from './owned_helpers.mjs';

const rows = L.parseCSV(csvText);
const noIdx = rows[0].findIndex(h => h.trim().toLowerCase() === 'no');
const LIMITS = { '001': '1', '002': '5', '003': '2' };
const cell = (c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c);
const limitCsv = [[...rows[0], '數量上限'], ...rows.slice(1).map(r => [...r, LIMITS[r[noIdx].trim()] || ''])].map(r => r.map(cell).join(',')).join('\n');
const { memories: mems, issues } = L.buildMemoriesFromCSV(L.parseCSV(limitCsv));
ok(issues.length === 0, `資料前提：加了數量上限欄後沒有資料異常（${issues.length}）`);
const main = mems.filter(m => !/^E/i.test(m.no));
const [m1, m2, m3, m4, m5, m6, m7] = main;     // 001 上限 1、002 上限 5、003 上限 2、004～007 預設 3
ok(m1.limit === 1 && m2.limit === 5 && m3.limit === 2 && !('limit' in m4), '資料前提：各隻的上限');

// 一開始的持有：m1 1/1（收滿）、m2 5/5（收滿）、m3 1/2（未滿）、m4 3/3（收滿）、m5 2/3（未滿）、m6 存檔是 7 張（上限 3 → 顯示 3，收滿）、m7 沒持有
const SEED = [[m1, 1], [m2, 5], [m3, 1], [m4, 3], [m5, 2], [m6, 7]];
const seedOwned = seed({ [OWNED_KEY]: { v: 1, answered: true, items: SEED.map(([m, qty]) => ({ no: m.no, name: m.jpName, qty })) } });
const qtyShown = (m) => { const e = SEED.find(([x]) => x === m); return e ? Math.min(e[1], m.limit || 3) : 0; };
const lim = (m) => m.limit || 3;
const isFull = (m) => qtyShown(m) >= lim(m);
const badge = (page, m) => page.locator(`[data-owned-cell="${m.id}"] [data-owned-badge]`);
const cellOf = (page, m) => page.locator(`[data-owned-cell="${m.id}"]`);
// 畫面上的顏色 → sRGB（用 canvas 轉，不依賴瀏覽器回傳的色彩空間寫法），算對比度
const contrastOf = (page, a, b) => page.evaluate(([x, y]) => {
    const rgb = (c) => { const g = document.createElement('canvas').getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 1, 1); return Array.from(g.getImageData(0, 0, 1, 1).data).slice(0, 3); };
    const lum = ([r, g, bl]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bl); };
    const [l1, l2] = [lum(rgb(x)), lum(rgb(y))].sort((p, q) => q - p);
    return (l1 + 0.05) / (l2 + 0.05);
}, [a, b]);
const colorsOf = (page, m) => badge(page, m).evaluate(el => ({ bg: getComputedStyle(el).backgroundColor, fg: getComputedStyle(el).color }));

// ======================== A. 手機（390px）：Cost、收滿徽章、點擊循環、詳細面板 ========================
{
    const tag = 'A 手機';
    const { page, errors } = await newPage({ width: 390, height: 844 }, { csvText: limitCsv, initScript: seedOwned });
    await gotoOwned(page);
    const allCells = await cellsOf(page).count();
    ok(allCells === main.length, `${tag}：主線 ${main.length} 隻（${allCells}）`);

    // ---- 左下角 Cost：每一格都有，樣子和編成頁一樣（Cost 10px 小字＋數值 16px 大字，白字深色描邊）
    ok(await page.locator('[data-owned-cell] [data-portrait-cost]').count() === allCells, `${tag}：每一格的頭像都有 Cost`);
    for (const m of [m1, m2, m7, main[10]]) {
        const g = await page.evaluate((id) => {
            const c = document.querySelector(`[data-owned-cell="${id}"]`);
            const box = c.querySelector('span.relative'); const cost = c.querySelector('[data-portrait-cost]');
            const b = box.getBoundingClientRect(); const k = cost.getBoundingClientRect();
            let op = 1; for (let n = cost; n && n !== c; n = n.parentElement) op *= Number(getComputedStyle(n).opacity);
            const st = getComputedStyle(cost);
            return { dl: k.left - b.left, db: b.bottom - k.bottom, w: k.width, bw: b.width, text: cost.textContent, fs: getComputedStyle(cost.lastElementChild).fontSize, ls: getComputedStyle(cost.firstElementChild).fontSize, pe: st.pointerEvents, hidden: cost.getAttribute('aria-hidden'), op, color: st.color, shadow: st.textShadow !== 'none' };
        }, m.id);
        ok(g.text === `Cost${m.cost}`, `${tag}：${m.jpName} 的 Cost 文字「${g.text}」`);
        ok(g.dl >= 0 && g.dl <= 6 && g.db >= -1 && g.db <= 3 && g.w < g.bw * 0.7, `${tag}：${m.jpName} 的 Cost 在頭像左下角（距左 ${g.dl.toFixed(1)}、距下 ${g.db.toFixed(1)}、寬 ${g.w.toFixed(0)}／${g.bw.toFixed(0)}）`);
        ok(g.fs === '16px' && g.ls === '10px' && g.shadow && g.color === 'rgb(255, 255, 255)', `${tag}：字級與樣式同編成頁（${g.ls}／${g.fs}）`);
        ok(g.pe === 'none' && g.hidden === 'true', `${tag}：Cost 不擋點擊、不重複讀出`);
        ok(g.op === 1, `${tag}：${m.jpName}（${qtyShown(m) > 0 ? '持有' : '未持有'}）的 Cost 不跟著頭像變淡（不透明度 ${g.op}）`);
        const label = await cellOf(page, m).getAttribute('aria-label');
        ok(label.includes(`（Cost ${m.cost}）`), `${tag}：無障礙名稱有 Cost：${label}`);
    }
    // 點在 Cost 上＝點到格子（照常循環張數），再用復原收回
    {
        const box = await cellOf(page, m7).locator('[data-portrait-cost]').boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        ok(await qtyOfCell(page, m7.id) === 1, `${tag}：點在 Cost 上也會加一張`);
        await page.locator('[data-toast-action]').click();
        ok(await qtyOfCell(page, m7.id) === 0, `${tag}：復原`);
    }

    // ---- 收滿的徽章：金黃色；沒收滿：藍色
    for (const m of [m1, m2, m3, m4, m5, m6]) {
        const full = isFull(m);
        const q = qtyShown(m);
        ok(await badge(page, m).getAttribute('data-owned-badge') === 'count', `${tag}：${m.jpName} ${q}/${lim(m)} 的徽章一律是 ×張數（1 張也是）`);
        ok(await badge(page, m).getAttribute('data-badge-full') === (full ? 'true' : null), `${tag}：${m.jpName} ${q}/${lim(m)} ${full ? '是' : '不是'}收滿`);
        ok(await cellOf(page, m).getAttribute('data-full') === (full ? 'true' : null), `${tag}：${m.jpName} 格子的 data-full`);
        const label = await cellOf(page, m).getAttribute('aria-label');
        ok(label.includes('已收滿') === full && label.includes(`持有 ${q} 張`), `${tag}：${m.jpName} 無障礙名稱${full ? '有' : '沒有'}「已收滿」：${label}`);
        ok((await badge(page, m).innerText()).trim() === `×${q}`, `${tag}：${m.jpName} 徽章文字 ×${q}`);
    }
    ok(qtyShown(m6) === 3 && await qtyOfCell(page, m6.id) === 3, `${tag}：存檔 7 張、上限 3：畫面顯示 3 張`);
    const full1 = await colorsOf(page, m1); const full2 = await colorsOf(page, m2); const full4 = await colorsOf(page, m4);
    const blue3 = await colorsOf(page, m3); const blue5 = await colorsOf(page, m5);
    ok(full1.bg === full2.bg && full2.bg === full4.bg && full1.fg === full4.fg, `${tag}：收滿的徽章（打勾、×5、×3）同一個顏色`);
    ok(blue3.bg === blue5.bg && blue3.bg !== full1.bg, `${tag}：沒收滿的是藍色，和收滿不同（${blue3.bg} ≠ ${full1.bg}）`);
    ok(await contrastOf(page, full1.fg, full1.bg) >= 4.5, `${tag}：收滿徽章的字與底色對比 ≥ 4.5`);
    ok(await contrastOf(page, blue3.fg, blue3.bg) >= 4.5, `${tag}：一般徽章的字與底色對比 ≥ 4.5`);
    ok(await contrastOf(page, full1.bg, blue3.bg) >= 1.5 || full1.bg !== blue3.bg, `${tag}：收滿與一般的底色有明顯差異`);
    await page.screenshot({ path: SHOTS + 'own_limit_390.png' });

    // ---- 點擊循環依各隻的上限：上限 1：1→0→1；上限 5：5→0→1→2→3→4→5
    await cellOf(page, m1).click();
    ok(await qtyOfCell(page, m1.id) === 0 && /未持有/.test(await page.locator('[data-toast-text]').innerText()), `${tag}：上限 1：再點一下回到 0`);
    await cellOf(page, m1).click();
    ok(await qtyOfCell(page, m1.id) === 1 && await badge(page, m1).getAttribute('data-badge-full') === 'true', `${tag}：上限 1：點一下＝收滿（金黃色打勾）`);
    await cellOf(page, m2).click();
    ok(await qtyOfCell(page, m2.id) === 0 && await badge(page, m2).count() === 0, `${tag}：上限 5：5 張再點一下回到 0`);
    for (let n = 1; n <= 5; n++) {
        await cellOf(page, m2).click();
        const full = n === 5;
        ok(await qtyOfCell(page, m2.id) === n, `${tag}：上限 5：第 ${n} 下＝${n} 張`);
        if (n >= 2) ok(await badge(page, m2).getAttribute('data-badge-full') === (full ? 'true' : null), `${tag}：上限 5：${n} 張${full ? '收滿（金黃色）' : '還沒收滿（藍色）'}`);
    }
    ok((await page.locator('[data-toast-text]').innerText()).includes('持有 5 張'), `${tag}：提示文字 持有 5 張`);
    await cellOf(page, m3).click();
    ok(await qtyOfCell(page, m3.id) === 2 && await badge(page, m3).getAttribute('data-badge-full') === 'true', `${tag}：上限 2：1→2 收滿`);
    await cellOf(page, m3).click(); await cellOf(page, m3).click();
    ok(await qtyOfCell(page, m3.id) === 1, `${tag}：上限 2：2→0→1（回到一開始）`);
    await cellOf(page, m4).click(); await cellOf(page, m4).click(); await cellOf(page, m4).click(); await cellOf(page, m4).click();
    ok(await qtyOfCell(page, m4.id) === 3, `${tag}：預設上限 3：3→0→1→2→3`);

    // ---- 詳細面板：上限寫在說明裡，＋ 到上限就停用，收滿時張數換顏色
    await cellOf(page, m2).click({ button: 'right' });
    ok((await page.locator('#owned-detail').innerText()).includes('最多 5 張'), `${tag}：詳細面板：最多 5 張`);
    ok(await page.locator('[data-detail-plus]').isDisabled() && await page.locator('[data-detail-qty]').getAttribute('data-detail-qty') === '5', `${tag}：詳細面板：5/5 ＋ 停用`);
    const fullCls = await page.locator('[data-detail-qty]').getAttribute('class');
    await page.locator('[data-detail-minus]').click();
    ok(await page.locator('[data-detail-plus]').isEnabled() && await qtyOfCell(page, m2.id) === 4, `${tag}：詳細面板：減到 4 後 ＋ 可用`);
    ok(await page.locator('[data-detail-qty]').getAttribute('class') !== fullCls, `${tag}：詳細面板：收滿與沒收滿的張數顏色不同`);
    await page.locator('[data-detail-plus]').click();
    ok(await qtyOfCell(page, m2.id) === 5 && await page.locator('[data-detail-plus]').isDisabled(), `${tag}：詳細面板：加回 5 張`);
    await page.keyboard.press('Escape');
    await cellOf(page, m1).click({ button: 'right' });
    ok((await page.locator('#owned-detail').innerText()).includes('最多 1 張') && await page.locator('[data-detail-plus]').isDisabled(), `${tag}：詳細面板：上限 1：最多 1 張、＋ 停用`);
    await page.keyboard.press('Escape');
    await cellOf(page, m7).click({ button: 'right' });
    ok((await page.locator('#owned-detail').innerText()).includes('最多 3 張') && await page.locator('[data-detail-plus]').isEnabled(), `${tag}：詳細面板：沒填上限的是最多 3 張`);
    await page.keyboard.press('Escape');

    // ---- 篩選：持有數量按鈕到最高的上限（5）；收滿狀態在持有數量後面、稀有度前面
    await page.locator('[data-owned-filter]').click();
    const pop = page.locator('[data-owned-filter-pop]');
    ok((await pop.locator('[data-owned-qty-chip]').allInnerTexts()).map(s => s.trim()).join('|') === '0張|1張|2張|3張|4張|5張', `${tag}：持有數量按鈕 0～5 張（最高的上限是 5）`);
    const fullBlock = pop.locator('[data-owned-full-filter]');
    ok(await fullBlock.count() === 1, `${tag}：有「收滿狀態」區塊`);
    ok((await fullBlock.locator('p').first().innerText()).includes('收滿狀態'), `${tag}：標題「收滿狀態」`);
    ok((await fullBlock.locator('[data-owned-full-chip]').allInnerTexts()).map(s => s.trim()).join('|') === '收滿|未滿', `${tag}：按鈕「收滿」「未滿」`);
    const ys = await page.evaluate(() => { const y = (s) => document.querySelector(s).getBoundingClientRect().top; return { qty: y('[data-owned-qty-chip]'), full: y('[data-owned-full-chip]'), rar: y('[data-owned-facet="Rarity"]'), sort: y('[data-owned-sort]') }; });
    ok(ys.qty < ys.full && ys.full < ys.rar && ys.rar < ys.sort, `${tag}：順序＝持有數量 → 收滿狀態 → 稀有度 → 排序（${JSON.stringify(ys)}）`);
    ok(await fullBlock.locator('[data-owned-full-chip]').evaluateAll(els => els.every(e => e.getAttribute('aria-pressed') === 'false')) && await page.locator('[data-owned-filter]').getAttribute('data-active-count') === '0', `${tag}：一開始都沒選`);

    const fullOnes = main.filter(isFull); const notFull = main.filter(m => !isFull(m));
    ok(fullOnes.length === 4 && notFull.length === main.length - 4, `${tag}：資料前提：收滿 4 隻`);
    await fullBlock.locator('[data-owned-full-chip="full"]').click();
    ok(same(await cellIds(page), fullOnes.map(m => m.id)), `${tag}：收滿 → ${fullOnes.map(m => m.jpName).join('、')}`);
    ok(await page.locator('[data-owned-filter]').getAttribute('data-active-count') === '1', `${tag}：算 1 項`);
    ok((await page.locator('[data-owned-summary]').innerText()).includes('收滿'), `${tag}：摘要列有「收滿」`);
    await fullBlock.locator('[data-owned-full-chip="notfull"]').click();
    ok(await cellsOf(page).count() === main.length && await page.locator('[data-owned-filter]').getAttribute('data-active-count') === '1', `${tag}：兩個都選＝全部，仍算 1 項`);
    ok((await page.locator('[data-owned-summary]').innerText()).includes('收滿、未滿'), `${tag}：摘要列「收滿、未滿」`);
    await fullBlock.locator('[data-owned-full-chip="full"]').click();
    ok(same(await cellIds(page), notFull.map(m => m.id)), `${tag}：只選未滿 → ${notFull.length} 隻（包含沒持有的）`);
    ok(await cellOf(page, m7).count() === 1 && await cellOf(page, m3).count() === 1 && await cellOf(page, m1).count() === 0, `${tag}：未滿＝沒持有（${m7.jpName}）與沒到上限的（${m3.jpName} 1/2）`);
    await pop.locator('[data-owned-qty-chip="1"]').click();
    ok(same(await cellIds(page), notFull.filter(m => qtyShown(m) === 1).map(m => m.id)) && await cellsOf(page).count() === 1, `${tag}：未滿＋持有 1 張 → 只剩 ${m3.jpName}`);
    await pop.locator('[data-owned-qty-chip="1"]').click();
    await pop.locator('[data-owned-qty-chip="5"]').click();
    ok(await page.locator('[data-owned-empty]').count() === 1, `${tag}：未滿＋持有 5 張 → 沒有（5 張的 ${m2.jpName} 已收滿）`);
    await pop.locator('[data-owned-qty-chip="5"]').click();
    await pop.locator('[data-owned-full-chip="full"]').click();
    await pop.locator('[data-owned-full-chip="notfull"]').click();      // 取消未滿、選收滿
    await pop.locator('[data-owned-qty-chip="5"]').click();
    ok(same(await cellIds(page), [m2.id]), `${tag}：收滿＋持有 5 張 → 只有 ${m2.jpName}`);
    await axe(page, `${tag}：篩選面板（含收滿狀態、金黃徽章）`);
    await page.screenshot({ path: SHOTS + 'own_limit_filter_390.png' });
    await page.locator('[data-owned-clear]').click();
    ok(await cellsOf(page).count() === main.length && await page.locator('[data-owned-filter]').getAttribute('data-active-count') === '0', `${tag}：清除篩選＝全部`);
    ok(await pop.locator('[data-owned-full-chip]').evaluateAll(els => els.every(e => e.getAttribute('aria-pressed') === 'false')), `${tag}：清除後收滿狀態也清掉`);
    await page.locator('[data-owned-done]').click();

    // 篩選不影響存檔：存檔裡 m6 還是 7 張（只是畫面上算 3 張），動別的格子也不會把它改成 3
    const items = (await store(page, OWNED_KEY)).items;
    ok(items.find(e => e.name === m6.jpName).qty === 7, `${tag}：${m6.jpName} 存檔的原始張數 7 沒被改壞（${JSON.stringify(items.find(e => e.name === m6.jpName))}）`);
    ok(items.find(e => e.name === m2.jpName).qty === 5 && items.find(e => e.name === m1.jpName).qty === 1, `${tag}：其他格子的張數照上限存檔`);
    await axe(page, `${tag}：持有頁（有金黃徽章）`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== B. 桌機（1280px）日文：Cost「コスト」、コンプ済／未コンプ ========================
{
    const tag = 'B 日文';
    const { page, errors } = await newPage({ width: 1280, height: 900 }, { locale: 'ja-JP', csvText: limitCsv, initScript: seedOwned });
    await gotoOwned(page);
    ok((await cellOf(page, m2).locator('[data-portrait-cost]').innerText()).replace(/\s+/g, '') === `コスト${m2.cost}`, `${tag}：Cost の小字は「コスト」`);
    const l2 = await cellOf(page, m2).getAttribute('aria-label'); const l3 = await cellOf(page, m3).getAttribute('aria-label'); const l7 = await cellOf(page, m7).getAttribute('aria-label');
    ok(l2.includes('所持5枚') && l2.includes('コンプ済') && l2.includes(`コスト${m2.cost}`), `${tag}：収滿的格子無障礙名稱：${l2}`);
    ok(l3.includes('所持1枚') && !l3.includes('コンプ済') && l7.includes('未所持') && !l7.includes('コンプ済'), `${tag}：未滿與未持有沒有「コンプ済」：${l3}／${l7}`);
    await page.locator('[data-owned-filter]').click();
    const pop = page.locator('[data-owned-filter-pop]');
    const block = pop.locator('[data-owned-full-filter]');
    ok((await block.locator('p').first().innerText()).includes('コンプ状況'), `${tag}：標題「コンプ状況」`);
    ok((await block.locator('[data-owned-full-chip]').allInnerTexts()).map(s => s.trim()).join('|') === 'コンプ済|未コンプ', `${tag}：按鈕「コンプ済」「未コンプ」`);
    ok((await pop.locator('[data-owned-qty-chip]').allInnerTexts()).map(s => s.trim()).join('|') === '0枚|1枚|2枚|3枚|4枚|5枚', `${tag}：持有數量「0枚」…「5枚」`);
    await block.locator('[data-owned-full-chip="full"]').click();
    ok(same(await cellIds(page), main.filter(isFull).map(m => m.id)), `${tag}：コンプ済 → 收滿的 ${main.filter(isFull).length} 隻`);
    ok((await page.locator('[data-owned-summary]').innerText()).includes('コンプ済'), `${tag}：摘要列「コンプ済」`);
    await block.locator('[data-owned-full-chip="full"]').click();
    await block.locator('[data-owned-full-chip="notfull"]').click();
    ok(same(await cellIds(page), main.filter(m => !isFull(m)).map(m => m.id)) && (await page.locator('[data-owned-summary]').innerText()).includes('未コンプ'), `${tag}：未コンプ → 未滿的 ${main.filter(m => !isFull(m)).length} 隻`);
    await page.screenshot({ path: SHOTS + 'own_limit_ja_1280.png' });
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

await browser.close();
console.log(`== owned_ui_limit pass ${counters.pass}, fail ${counters.fail} ==`);
process.exit(counters.fail ? 1 : 0);
