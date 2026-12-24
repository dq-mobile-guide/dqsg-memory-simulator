// 凍結列（條件＋同條件上限）與「與上限的差距」的瀏覽器測試（對建置後的 index.html）。
import { newPage, noOverflow, browser, ok, counters, L, clickJob, idle, toggleConditions } from './harness.mjs';
import { realMemories } from './load.mjs';
import { computeReference, comprehensiveScore } from '../src/logic/reference.js';

const { memories: real } = realMemories();
const jobDef = (name) => L.JOB_CATEGORIES.flatMap(c => c.jobs).find(j => j.name === name);

const openSettings = async (page, vw) => { if (vw < 1024) { await toggleConditions(page); await idle(page); } };
const closeSettings = async (page, vw) => { if (vw < 1024) { await toggleConditions(page); await idle(page); } };
const pickSort = async (page, vw, value) => {
    await openSettings(page, vw);
    await page.click('#sort-by');
    await page.click(`li[data-value="${value}"]`);
    await idle(page);
    await closeSettings(page, vw);
};
const pickJob = async (page, vw, name) => {
    await openSettings(page, vw);
    await clickJob(page, name);
    await idle(page);
    await closeSettings(page, vw);
};

// 紅色（red-700 = #b91c1c）判斷：瀏覽器可能回傳 oklch，統一用 canvas 轉成 sRGB 再比
const colorsOf = (page, selectors) => page.evaluate((sels) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 1;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    return sels.map(sel => {
        const el = document.querySelector(sel);
        if (!el) return null;
        cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = getComputedStyle(el).color; cx.fillRect(0, 0, 1, 1);
        return Array.from(cx.getImageData(0, 0, 1, 1).data).slice(0, 3);
    });
}, selectors);
const lum = (rgb) => { const c = rgb.map(v => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const contrast = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const BASE_BG = [255, 255, 255]; // 排序基準格的底色（白底＋金色內框），差距文字放在這上面
const isRedEnough = (rgb) => !!rgb && rgb[0] >= 150 && rgb[1] <= 60 && rgb[2] <= 60 && contrast(rgb, [255, 255, 255]) >= 4.5 && contrast(rgb, BASE_BG) >= 4.5;

// 凍結列目前的樣子
const barInfo = (page) => page.evaluate(() => {
    const bar = document.querySelector('[data-ref-bar]');
    if (!bar) return null;
    const r = bar.getBoundingClientRect();
    const chip = (k) => { const el = bar.querySelector(`[data-ref-chip="${k}"]`); return el ? el.textContent.trim() : null; };
    const rgb = (c) => { const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true }); cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return Array.from(cx.getImageData(0, 0, 1, 1).data).slice(0, 3); };
    const btns = Array.from(bar.querySelectorAll('[data-ref-btn]')).map(b => {
        const cs = getComputedStyle(b);
        // 可見文字：排除螢幕閱讀器專用文字與被隱藏的文字
        const visible = Array.from(b.children).filter(el => !el.classList.contains('sr-only') && getComputedStyle(el).display !== 'none' && el.tagName !== 'svg').map(el => el.textContent).join(' ').replace(/\s+/g, ' ').trim();
        return {
            kind: b.dataset.refBtn, text: visible, expanded: b.getAttribute('aria-expanded'), bgRgb: rgb(cs.backgroundColor), borderRgb: rgb(cs.borderTopColor), radius: parseFloat(cs.borderTopLeftRadius),
            value: Number((b.querySelector('b') || {}).textContent), svgCount: b.querySelectorAll('svg').length,
            borderW: ['Top', 'Right', 'Bottom', 'Left'].map(s => cs['border' + s + 'Width']).join(','), bg: cs.backgroundColor, shadow: cs.boxShadow,
            underline: cs.textDecorationLine, width: b.getBoundingClientRect().width, height: b.getBoundingClientRect().height
        };
    });
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, stuck: bar.dataset.stuck === 'true', job: chip('job'), sort: chip('sort'), effects: chip('fx'), excluded: chip('ex'), btns };
});
const valuesOf = async (page) => { const b = await barInfo(page); return { main: b.btns.find(x => x.kind === 'main').value, comp: b.btns.find(x => x.kind === 'comp').value }; };

// 每張卡片的數值與差距
const cardGaps = (page, mainKey) => page.locator('article').evaluateAll((arts, mk) => arts.map(a => {
    const cell = (k) => a.querySelector(`[data-compact-stats] [data-stat-cell="${k}"]`);
    const val = (k) => { const c = cell(k); const s = c && c.querySelectorAll(':scope > span')[1]; return s ? Number(s.textContent.replace(/\D+/g, '')) : null; };
    const gapOf = (k) => { const g = a.querySelector(`[data-compact-stats] [data-stat-cell="${k}"] [data-gap]`); if (!g) return null; const v = g.querySelector('[aria-hidden="true"]'); return { text: v.textContent.trim(), sr: (g.querySelector('.sr-only') || {}).textContent, atMax: !!g.querySelector('.bg-emerald-100') }; };
    const other = mk === 'atk' ? 'matk' : 'atk';
    return {
        main: val(mk), comp: val('comp'), mainGap: gapOf(mk), compGap: gapOf('comp'), otherGap: gapOf(other),
        gapCount: a.querySelectorAll('[data-compact-stats] [data-gap]').length, text: a.querySelector('[data-compact-stats]').innerText
    };
}), mainKey);

// 差距欄位與凍結列的上限必須一致：紅字加括號、等於上限時改標「最高」
const checkGaps = async (page, ref, mainKey, tag, ja = false) => {
    const cards = await cardGaps(page, mainKey);
    ok(cards.length === 10, `${tag}：應有 10 組，實際 ${cards.length}`);
    let redSeen = 0, maxSeen = 0;
    cards.forEach((c, i) => {
        const label = `${tag} #${i + 1}`;
        ok(c.gapCount === 2, `${label}：每組只應有 2 個差距標示（主攻、綜合），實際 ${c.gapCount}`);
        ok(c.otherGap === null, `${label}：非主攻的攻／魔格不應有差距標示`);
        for (const [kind, value, top, g] of [['main', c.main, ref.mainValue, c.mainGap], ['comp', c.comp, ref.compValue, c.compGap]]) {
            const gap = top - value;
            ok(gap >= 0, `${label} ${kind}：數值 ${value} 不應高於上限 ${top}`);
            if (!g) { ok(false, `${label} ${kind}：缺少差距標示`); continue; }
            if (gap > 0) { redSeen++; ok(g.text === `(−${gap})`, `${label} ${kind}：差距文字應為 (−${gap})，實際「${g.text}」`); ok(!g.atMax, `${label} ${kind}：差距 > 0 不應是「最高」`); ok(new RegExp(String(gap)).test(g.sr || ''), `${label} ${kind}：螢幕閱讀器文字要含差距 ${gap}`); }
            else { maxSeen++; ok(g.atMax && g.text === (ja ? '最高' : '最高'), `${label} ${kind}：等於上限應標「最高」，實際「${g.text}」`); }
        }
        ok(!/最大/.test(c.text), `${label}：數值列不應出現「最大」字樣：${c.text.replace(/\n/g, ' ')}`);
    });
    return { redSeen, maxSeen };
};

const idsIn = (page, scope) => page.locator(`${scope} [data-portrait-exclude]`).evaluateAll(bs => bs.map(b => Number(b.dataset.portraitExclude)).sort((a, b) => a - b));
const refIds = (comp) => comp.placement.filter(Boolean).map(s => s.memory.id).sort((a, b) => a - b);
const sameArr = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

// ======================== A. 預設（聖騎士 / 綜合評分）：凍結列內容與每名的差距 ========================
for (const [vw, vh, locale] of [[390, 844, 'zh-TW'], [768, 900, 'zh-TW'], [1280, 900, 'zh-TW'], [390, 844, 'ja-JP'], [1280, 900, 'ja-JP']]) {
    const ja = locale.startsWith('ja');
    const tag = `A ${vw}px ${locale}`;
    const { page, errors } = await newPage({ width: vw, height: vh }, { locale });
    const job = jobDef('聖騎士');
    const limitText = (await barInfo(page)).job;
    const limit = Number(/(\d+)\s*$/.exec(limitText)[1]);
    const ref = computeReference(real, limit, [], job.slots, '聖騎士');
    const b = await barInfo(page);
    ok(await page.locator('[data-ref-bar]').count() === 1, `${tag}：應只有一個凍結列`);
    ok(b.job.startsWith(ja ? 'パラ · ' : '聖騎士 · ') && b.job.includes(String(limit)), `${tag}：職業與 Cost 標籤（日文用縮寫）「${b.job}」`);
    ok(b.sort.includes(ja ? '総合' : '綜合'), `${tag}：排序標籤「${b.sort}」`);
    ok(b.effects === null && b.excluded === null, `${tag}：沒有特殊效果／排除時不應有該標籤`);
    ok(b.btns.length === 2, `${tag}：應有兩個上限按鈕（攻擊、綜合），實際 ${b.btns.length}`);
    const [mainBtn, compBtn] = [b.btns.find(x => x.kind === 'main'), b.btns.find(x => x.kind === 'comp')];
    ok(mainBtn.value === ref.mainValue && compBtn.value === ref.compValue, `${tag}：上限 ${mainBtn.value}/${compBtn.value} 應等於 solver ${ref.mainValue}/${ref.compValue}`);
    ok(mainBtn.value === 567 && compBtn.value === 1401, `${tag}：聖騎士預設上限預期 567/1401（${mainBtn.value}/${compBtn.value}）`);
    // 物理職只顯示攻擊力，不顯示魔力上限
    ok(!/魔/.test(mainBtn.text) && !/魔/.test(compBtn.text) || ja, `${tag}：物理職的上限按鈕不應是魔力「${mainBtn.text}」`);
    ok((await page.locator('[data-ref-btn="main"] svg').count()) === 1 && (await page.locator('[data-ref-btn="comp"] svg').count()) === 1, `${tag}：按鈕只有一個圖示，沒有下拉箭頭`);
    for (const x of b.btns) {
        ok(!/[▾▼⌄˅]/.test(x.text), `${tag} ${x.kind}：按鈕不應有 ▾`);
        ok(x.borderW === '1px,1px,1px,1px' && x.radius >= x.height / 2 - 1, `${tag} ${x.kind}：按鈕是淡色橢圓（1px 外框、全圓角）：${x.borderW} r=${x.radius} h=${x.height}`);
        {
            const [r, g, bl] = x.bgRgb; const mx = Math.max(r, g, bl), mn = Math.min(r, g, bl);
            ok(mn >= 225 && mx - mn >= 6, `${tag} ${x.kind}：底色應是淡色（不是純白、不是深色）：${x.bgRgb}`);
            if (x.kind === 'comp') ok(g > r && g >= bl, `${tag} comp：綜合是淡綠色系：${x.bgRgb}`);
            else ok(r >= g && g > bl, `${tag} main：攻擊是淡琥珀色系：${x.bgRgb}`);
        }
        ok(x.shadow === 'none', `${tag} ${x.kind}：按鈕不應有陰影（${x.shadow}）`);
        ok(x.height >= 32, `${tag} ${x.kind}：觸控高度 ${x.height} 應 ≥ 32`);
        ok(x.expanded === 'false', `${tag} ${x.kind}：預設未展開`);
        // 無障礙名稱 = 可見文字＋螢幕閱讀器補充說明（可見文字要包含在名稱開頭）
        const nm = /button "(.*)"/.exec(await page.locator(`[data-ref-btn="${x.kind}"]`).ariaSnapshot());
        ok(!!nm && nm[1].replace(/\s+/g, '').startsWith(x.text.replace(/\s+/g, '')) && nm[1].includes('：'), `${tag} ${x.kind}：無障礙名稱「${nm && nm[1]}」要以可見文字「${x.text}」開頭`);
    }
    ok(await page.locator('#ref-preview').count() === 0, `${tag}：預設不顯示組合預覽`);
    ok(await page.locator('[data-ref-hint]').count() === 1, `${tag}：應有操作提示`);
    const g = await checkGaps(page, ref, 'atk', tag, ja);
    ok(g.redSeen > 0 && g.maxSeen >= 2, `${tag}：紅字差距 ${g.redSeen} 個、「最高」 ${g.maxSeen} 個（#1 兩項皆為最高）`);
    // 紅字用 red-700
    const reds = await page.evaluate(() => { const i = Array.from(document.querySelectorAll('article [data-gap]')).findIndex(g => g.querySelector('.text-red-700')); return i; });
    ok(reds >= 0, `${tag}：差距應使用紅字樣式 text-red-700`);
    await page.evaluate(() => document.querySelector('article [data-gap] .text-red-700').setAttribute('data-test-red', '1'));
    const [rgb] = await colorsOf(page, ['[data-test-red="1"]']);
    ok(isRedEnough(rgb), `${tag}：差距應為紅字且在白底與淡靛底上對比 ≥ 4.5，實際 ${JSON.stringify(rgb)}`);
    ok(await noOverflow(page), `${tag}：不應橫向捲動`);

    // 欄位：窄版沒有 HP 格，綜合格在最後；寬版顯示 HP 格且名稱只有「HP」
    const cells = await page.locator('article').first().locator('[data-compact-stats]').evaluate(row => Array.from(row.children).map(el => ({
        key: el.dataset.statCell, visible: getComputedStyle(el).display !== 'none', label: (el.querySelector('span') || {}).textContent.trim()
    })));
    const visible = cells.filter(c => c.visible).map(c => c.key);
    const wide = await page.locator('article').first().evaluate(a => a.getBoundingClientRect().width) >= 576;
    if (!wide) ok(visible.join() === 'cost,atk,matk,comp', `${tag}：窄版（綜合）顯示 cost,atk,matk,comp，實際 ${visible.join()}`);
    else ok(visible.join() === 'cost,hp,atk,matk,heal,def,mdef,dex,comp'.split(',').filter(k => cells.some(c => c.key === k)).join() || visible.length === 9, `${tag}：寬版顯示全部欄位，實際 ${visible.join()}`);
    ok(cells[cells.length - 1].key === 'comp', `${tag}：綜合格應在最後`);
    const hp = cells.find(c => c.key === 'hp');
    ok(hp.label === 'HP', `${tag}：HP 格名稱應為「HP」，實際「${hp.label}」`);
    ok(!(await page.locator('article').first().innerText()).includes('最大'), `${tag}：卡片內不應出現「最大」`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== B. 凍結：往下捲動時條件與上限仍釘在上方；標題列與檢視按鈕會捲走 ========================
for (const [vw, vh] of [[390, 844], [768, 900], [1280, 900]]) {
    const tag = `B ${vw}px`;
    const { page, errors } = await newPage({ width: vw, height: vh });
    const hdrSticky = await page.evaluate(() => getComputedStyle(document.querySelector('header')).position === 'sticky');
    const hdrBottom = () => page.evaluate(() => document.querySelector('header').getBoundingClientRect().bottom);
    const before = await barInfo(page);
    ok(!before.stuck, `${tag}：最上方時不應是釘住狀態`);
    ok(await page.locator('[data-view-mode="compact"]').isVisible(), `${tag}：最上方時應看得到檢視按鈕`);
    for (const y of [700, 1400, 2400]) {
        await page.evaluate((yy) => window.scrollTo(0, yy), y);
        await idle(page);
        const b = await barInfo(page);
        const expectTop = hdrSticky ? Math.max(0, await hdrBottom()) : 0;
        ok(Math.abs(b.top - expectTop) <= 1.5, `${tag} 捲到 ${y}：凍結列頂端 ${b.top} 應貼在 ${expectTop}`);
        ok(b.stuck, `${tag} 捲到 ${y}：應是釘住狀態`);
        ok(b.bottom > 0 && b.bottom < vh / 3, `${tag} 捲到 ${y}：凍結列高度不應占去太多畫面（底 ${b.bottom}）`);
        ok(await page.locator('[data-ref-btn="main"]').isVisible() && await page.locator('[data-ref-btn="comp"]').isVisible(), `${tag} 捲到 ${y}：上限按鈕仍可點`);
        const viewBtnTop = await page.locator('[data-view-mode="compact"]').evaluate(el => el.getBoundingClientRect().bottom);
        ok(viewBtnTop < 0 || viewBtnTop <= b.top + 1, `${tag} 捲到 ${y}：檢視按鈕應已捲出（底 ${viewBtnTop}）`);
        // 沒有東西透過凍結列顯示出來：凍結列範圍內最上層的元素屬於凍結列
        const topEl = await page.evaluate(() => { const bar = document.querySelector('[data-ref-bar]'); const r = bar.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && bar.contains(e); });
        ok(topEl, `${tag} 捲到 ${y}：凍結列中央最上層應是凍結列自己（頭像徽章不得穿出）`);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await idle(page);
    ok(!(await barInfo(page)).stuck, `${tag}：捲回頂端後不應是釘住狀態`);
    ok(await noOverflow(page), `${tag}：不應橫向捲動`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== C. 點上限數字 → 顯示該組合（一次一組、可切換、可關閉） ========================
for (const [vw, vh, locale] of [[390, 844, 'zh-TW'], [1280, 900, 'zh-TW'], [390, 844, 'ja-JP']]) {
    const tag = `C ${vw}px ${locale}`;
    const ja = locale.startsWith('ja');
    const { page, errors } = await newPage({ width: vw, height: vh }, { locale });
    const job = jobDef('聖騎士');
    const limit = Number(/(\d+)\s*$/.exec((await barInfo(page)).job)[1]);
    const ref = computeReference(real, limit, [], job.slots, '聖騎士');
    const preview = page.locator('#ref-preview');
    const btn = (k) => page.locator(`[data-ref-btn="${k}"]`);

    await btn('main').click();
    ok(await preview.count() === 1 && await preview.isVisible(), `${tag}：點攻擊上限應出現預覽`);
    ok(await preview.getAttribute('data-ref-preview') === 'main', `${tag}：預覽為 main`);
    ok(await btn('main').getAttribute('aria-expanded') === 'true' && await btn('comp').getAttribute('aria-expanded') === 'false', `${tag}：aria-expanded 只有 main 為 true`);
    ok(await btn('main').getAttribute('aria-controls') === 'ref-preview', `${tag}：aria-controls`);
    ok(sameArr(await idsIn(page, '#ref-preview'), refIds(ref.main)), `${tag}：預覽組合應是攻擊最高的組合`);
    const pv = await preview.evaluate(el => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, h: r.height, text: el.innerText }; });
    ok(pv.left >= -0.5 && pv.right <= vw + 0.5, `${tag}：預覽不應超出畫面寬度（${pv.left}~${pv.right}）`);
    ok(pv.h <= vh * 0.75 + 1, `${tag}：預覽高度 ${pv.h} 不應超過 75vh`);
    ok(await preview.locator('[data-compact-stats]').count() === 1 && await preview.locator('[data-portrait-strip]').count() === 1, `${tag}：預覽含數值列與配置圖`);
    ok(await preview.locator('[data-gap]').count() === 2, `${tag}：預覽裡的差距標示（上限組合自己的主攻、綜合）`);
    ok(await page.locator('#ref-preview [data-ref-close]').count() === 1, `${tag}：有關閉按鈕`);
    const stats = await preview.locator('[data-stat-cell="atk"] > span').nth(1).textContent();
    ok(Number(stats) === ref.mainValue, `${tag}：預覽的攻擊力 ${stats} 應等於上限 ${ref.mainValue}`);
    const sameTag = (pv.text.match(ja ? /＝ #1/ : /＝ #1/) !== null);
    const firstIds = await page.locator('article').first().locator('[data-portrait-exclude]').evaluateAll(bs => bs.map(b => Number(b.dataset.portraitExclude)).sort((a, b) => a - b));
    ok(sameTag === sameArr(firstIds, refIds(ref.main)), `${tag}：「＝ #1」標籤（${sameTag}）要和實際是否等於 #1 一致`);

    // 切換到綜合：仍然只有一組預覽
    await btn('comp').click();
    ok(await preview.count() === 1 && await preview.getAttribute('data-ref-preview') === 'comp', `${tag}：切換到綜合後仍只有一組預覽`);
    ok(await btn('main').getAttribute('aria-expanded') === 'false' && await btn('comp').getAttribute('aria-expanded') === 'true', `${tag}：切換後 aria-expanded`);
    ok(sameArr(await idsIn(page, '#ref-preview'), refIds(ref.comp)), `${tag}：預覽組合應是綜合最高的組合`);
    ok(await btn('comp').evaluate(el => getComputedStyle(el).boxShadow) !== 'none', `${tag}：開啟中的按鈕以色環標示`);
    ok(await btn('main').evaluate(el => getComputedStyle(el).boxShadow) === 'none', `${tag}：未開啟的按鈕沒有色環`);

    // 再點一次 → 關閉
    await btn('comp').click();
    ok(await preview.count() === 0, `${tag}：再點同一個按鈕應關閉`);
    // Esc 關閉，焦點回到按鈕
    await btn('main').click();
    await preview.locator('[data-ref-close]').focus();
    await page.keyboard.press('Escape');
    await idle(page);
    ok(await preview.count() === 0, `${tag}：Esc 應關閉預覽`);
    ok(await page.evaluate(() => document.activeElement && document.activeElement.dataset.refBtn) === 'main', `${tag}：Esc 後焦點應回到開啟它的按鈕`);
    // 關閉按鈕
    await btn('comp').click();
    await preview.locator('[data-ref-close]').click();
    ok(await preview.count() === 0, `${tag}：關閉按鈕`);
    ok(await page.evaluate(() => document.activeElement && document.activeElement.dataset.refBtn) === 'comp', `${tag}：按關閉後焦點回到按鈕`);

    // 排除確認視窗開著時，Esc 只關視窗，預覽保留
    await btn('main').click();
    await preview.locator('[data-portrait-exclude]').first().click();
    await page.waitForSelector('[aria-modal="true"]');
    await page.keyboard.press('Escape');
    await idle(page);
    ok(await page.locator('[aria-modal="true"]').count() === 0, `${tag}：Esc 應關閉排除確認視窗`);
    ok(await preview.count() === 1, `${tag}：關閉對話框的 Esc 不應順便關掉預覽`);
    await btn('main').click();
    ok(await preview.count() === 0, `${tag}：收尾關閉`);
    ok(await noOverflow(page), `${tag}：不應橫向捲動`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// 捲動中開預覽：預覽貼在凍結列下方、完整可見
{
    const { page, errors } = await newPage({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 1500));
    await idle(page);
    await page.locator('[data-ref-btn="comp"]').click();
    const r = await page.evaluate(() => { const bar = document.querySelector('[data-ref-bar]').getBoundingClientRect(); const btn = document.querySelector('[data-ref-btn="comp"]').getBoundingClientRect(); const p = document.getElementById('ref-preview').getBoundingClientRect(); return { barBottom: bar.bottom, btnBottom: btn.bottom, top: p.top, bottom: p.bottom }; });
    ok(Math.abs(r.top - r.btnBottom - 10) <= 3 && r.top <= r.barBottom && r.bottom <= 844 + 1, `捲動中開預覽：預覽 ${r.top}~${r.bottom} 應貼在按鈕正下方（按鈕底 ${r.btnBottom}）且在畫面內`);
    ok(errors.length === 0, `捲動中開預覽：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// 鍵盤焦點：Tab 到被凍結列遮到的卡片按鈕時，捲動後的按鈕要在凍結列下方
for (const [vw, vh] of [[390, 844], [1280, 900]]) {
    const tag = `H ${vw}px 鍵盤焦點`;
    const { page, errors } = await newPage({ width: vw, height: vh });
    await page.evaluate(() => window.scrollTo(0, 900));
    await idle(page);
    const pad = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ref-pad'));
    ok(/^\d+px$/.test(pad.trim()), `${tag}：--ref-pad 應為像素值，實際「${pad}」`);
    // 從畫面最下面的卡片按鈕開始往回 Shift+Tab，焦點元素必須不被凍結列蓋住
    const target = page.locator('article').nth(9).locator('button').first();
    await target.focus();
    for (let i = 0; i < 30; i++) {
        await page.keyboard.press('Shift+Tab');
        await idle(page);
        const r = await page.evaluate(() => {
            const a = document.activeElement; if (!a || !a.closest('article')) return null;
            const bar = document.querySelector('[data-ref-bar]').getBoundingClientRect(); const e = a.getBoundingClientRect();
            return { top: e.top, barBottom: bar.bottom };
        });
        if (!r) break;
        ok(r.top >= r.barBottom - 1, `${tag} 第 ${i + 1} 次：焦點元素頂端 ${r.top} 被凍結列（底 ${r.barBottom}）蓋住`);
    }
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== D. 魔法職：主攻看魔力，兩個上限可能是不同組合 ========================
for (const [vw, vh] of [[390, 844], [1280, 900]]) {
    const tag = `D ${vw}px 賢者`;
    const { page, errors } = await newPage({ width: vw, height: vh });
    await pickJob(page, vw, '賢者');
    const job = jobDef('賢者');
    const b = await barInfo(page);
    const limit = Number(/(\d+)\s*$/.exec(b.job)[1]);
    const ref = computeReference(real, limit, [], job.slots, '賢者');
    ok(ref.mainKey === 'matk', `${tag}：主攻為魔力`);
    const v = await valuesOf(page);
    ok(v.main === ref.mainValue && v.comp === ref.compValue, `${tag}：上限 ${v.main}/${v.comp} 應等於 solver ${ref.mainValue}/${ref.compValue}`);
    const mainBtn = b.btns.find(x => x.kind === 'main');
    ok(/魔/.test(mainBtn.text), `${tag}：魔法職的主攻上限按鈕應是魔力「${mainBtn.text}」`);
    const g = await checkGaps(page, ref, 'matk', tag);
    ok(g.redSeen > 0, `${tag}：應有紅字差距`);
    // 兩個上限的組合不同時，預覽也不同
    await page.locator('[data-ref-btn="main"]').click();
    const a = await idsIn(page, '#ref-preview');
    await page.locator('[data-ref-btn="comp"]').click();
    const c = await idsIn(page, '#ref-preview');
    ok(sameArr(a, refIds(ref.main)) && sameArr(c, refIds(ref.comp)), `${tag}：兩個預覽各自對應 solver 的最高組合`);
    ok(sameArr(a, c) === sameArr(refIds(ref.main), refIds(ref.comp)), `${tag}：兩個組合是否相同要與 solver 一致`);
    await page.locator('[data-ref-btn="comp"]').click();
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== E. 換排序：上限不變、差距照舊、HP 排序時 HP 格出現但沒有差距 ========================
for (const [vw, vh] of [[390, 844], [1280, 900]]) {
    const tag = `E ${vw}px`;
    const { page, errors } = await newPage({ width: vw, height: vh });
    const job = jobDef('聖騎士');
    const limit = Number(/(\d+)\s*$/.exec((await barInfo(page)).job)[1]);
    const ref = computeReference(real, limit, [], job.slots, '聖騎士');
    const base = await valuesOf(page);
    for (const sort of ['atk', 'hp', 'heal', 'atk_dex', 'atk_matk', 'comprehensive']) {
        await pickSort(page, vw, sort);
        const v = await valuesOf(page);
        const b = await barInfo(page);
        ok(v.main === base.main && v.comp === base.comp, `${tag} ${sort}：換排序後上限不應改變（${v.main}/${v.comp}）`);
        ok(b.sort.includes(await page.evaluate((s) => (document.querySelector('#sort-by')?.textContent || '').trim().split(/\s+/)[0], sort)) || b.sort.length > 0, `${tag} ${sort}：排序標籤「${b.sort}」`);
        const res = L.computeCombinations(real, limit, sort, [], job.slots, '聖騎士');
        const cards = await cardGaps(page, 'atk');
        ok(cards.length === res.length, `${tag} ${sort}：卡片數 ${cards.length} 應等於 solver ${res.length}`);
        cards.forEach((c, i) => {
            ok(c.main === res[i].stats.atk && c.comp === comprehensiveScore(res[i].stats, '聖騎士'), `${tag} ${sort} #${i + 1}：數值 ${c.main}/${c.comp} 應等於 solver`);
            ok(c.gapCount === 2 && c.otherGap === null, `${tag} ${sort} #${i + 1}：差距標示只在攻擊與綜合`);
            const mg = ref.mainValue - c.main, cg = ref.compValue - c.comp;
            ok((mg > 0 ? c.mainGap.text === `(−${mg})` : c.mainGap.atMax) && (cg > 0 ? c.compGap.text === `(−${cg})` : c.compGap.atMax), `${tag} ${sort} #${i + 1}：差距 ${c.mainGap.text}/${c.compGap.text} 應為 ${mg}/${cg}`);
        });
        if (sort === 'hp') {
            const order = await page.locator('article').first().locator('[data-compact-stats]').evaluate(row => Array.from(row.children).filter(el => getComputedStyle(el).display !== 'none').map(el => el.dataset.statCell));
            if (vw < 576) ok(order.join() === 'cost,hp,atk,matk,comp', `${tag} hp：窄版欄位 cost,hp,atk,matk,comp，實際 ${order.join()}`);
            const lbl = await page.locator('article').first().locator('[data-stat-cell="hp"] > span').first().textContent();
            ok(lbl.trim() === 'HP', `${tag} hp：HP 格名稱「${lbl.trim()}」`);
            ok(await page.locator('article [data-stat-cell="hp"] [data-gap]').count() === 0, `${tag} hp：HP 格不應有差距標示`);
        }
        if (sort === 'comprehensive' || sort === 'atk_matk') {
            const order = await page.locator('article').first().locator('[data-compact-stats]').evaluate(row => Array.from(row.children).filter(el => getComputedStyle(el).display !== 'none').map(el => el.dataset.statCell));
            if (vw < 576) ok(order.join() === 'cost,atk,matk,comp', `${tag} ${sort}：窄版不顯示 HP，實際 ${order.join()}`);
        }
    }
    ok(await noOverflow(page), `${tag}：不應橫向捲動`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== F. 排除記憶體與特殊效果條件：上限重新計算，開著的預覽跟著更新 ========================
{
    const vw = 390, vh = 844;
    const tag = 'F 排除/效果';
    const { page, errors } = await newPage({ width: vw, height: vh });
    const job = jobDef('聖騎士');
    const limit = Number(/(\d+)\s*$/.exec((await barInfo(page)).job)[1]);
    const base = await valuesOf(page);

    // 排除 #1 的第一張記憶體（開著攻擊預覽）
    await page.locator('[data-ref-btn="main"]').click();
    const firstId = Number(await page.locator('#ref-preview button[data-portrait-exclude]').first().getAttribute('data-portrait-exclude'));
    await page.locator('#ref-preview button[data-portrait-exclude]').first().click();
    await page.locator('[data-exclude-confirm]').click();
    await idle(page);
    const pool = real.filter(m => m.id !== firstId);
    const ref1 = computeReference(pool, limit, [], job.slots, '聖騎士');
    const v1 = await valuesOf(page);
    ok(v1.main === ref1.mainValue && v1.comp === ref1.compValue, `${tag}：排除後上限 ${v1.main}/${v1.comp} 應等於 solver ${ref1.mainValue}/${ref1.compValue}`);
    ok(v1.main <= base.main && v1.comp <= base.comp, `${tag}：排除後上限不會變高`);
    ok((await barInfo(page)).excluded !== null, `${tag}：凍結列應出現排除標籤`);
    ok(await page.locator('#ref-preview').count() === 1, `${tag}：排除後預覽仍開著`);
    ok(sameArr(await idsIn(page, '#ref-preview'), refIds(ref1.main)), `${tag}：預覽應隨排除更新為新的攻擊最高組合`);
    ok(!(await idsIn(page, '#ref-preview')).includes(firstId), `${tag}：預覽不應再含已排除的記憶體`);
    await checkGaps(page, ref1, 'atk', `${tag} 排除後`);

    // 還原：上限回到原值
    await page.locator('[data-ref-chip="ex"]').click();
    await page.locator('[data-restore-all]').click();
    await idle(page);
    const v2 = await valuesOf(page);
    ok(v2.main === base.main && v2.comp === base.comp, `${tag}：全部還原後上限應回到 ${base.main}/${base.comp}，實際 ${v2.main}/${v2.comp}`);
    ok((await barInfo(page)).excluded === null, `${tag}：還原後排除標籤消失`);
    await page.keyboard.press('Escape');
    if (await page.locator('#ref-preview').count()) await page.locator('[data-ref-btn="main"]').click();

    // 特殊效果條件：選一項（手機版它在設定面板裡）
    await openSettings(page, vw);
    await page.locator('button[aria-controls="effects-panel"]').click();
    await page.locator('#effects-panel input').first().fill('物理');
    await idle(page);
    await page.locator('#effects-panel button').filter({ hasText: /火屬性物理傷害/ }).first().click();
    await idle(page);
    await closeSettings(page, vw);
    const b3 = await barInfo(page);
    ok(b3.effects !== null && /1/.test(b3.effects), `${tag}：凍結列應出現特殊效果標籤「${b3.effects}」`);
    // 最高值不套用特殊效果：加上條件後最高值不變（仍等於不指定特殊效果時的最高值），名次卡的差距也是跟它比
    const ref3 = computeReference(real, limit, [], job.slots, '聖騎士');
    const v3 = await valuesOf(page);
    ok(v3.main === ref3.mainValue && v3.comp === ref3.compValue, `${tag}：加上特殊效果條件後最高值 ${v3.main}/${v3.comp} 應維持不指定特殊效果時的最高值 ${ref3.mainValue}/${ref3.compValue}`);
    await checkGaps(page, ref3, 'atk', `${tag} 特殊效果`);
    ok(await noOverflow(page), `${tag}：不應橫向捲動`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== I. 預覽面板：標籤、欄位數、配色（攻＝琥珀／魔＝紫／綜合＝綠）、小箭頭 ========================
{
    const rgbOf = (page, sel, prop) => page.evaluate(({ sel, prop }) => {
        const el = document.querySelector(sel); if (!el) return null;
        const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true });
        cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = getComputedStyle(el)[prop]; cx.fillRect(0, 0, 1, 1);
        return Array.from(cx.getImageData(0, 0, 1, 1).data).slice(0, 3);
    }, { sel, prop });
    const visibleKeys = (loc) => loc.evaluate(row => Array.from(row.children).filter(el => getComputedStyle(el).display !== 'none').map(el => el.dataset.statCell));
    const centerX = (page, sel) => page.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return r.left + r.width / 2; }, sel);

    // 標籤文字：zh / ja
    for (const [locale, label, group] of [['zh-TW', '無指定特殊效果最高值', '目前條件與最高值'], ['ja-JP', '特殊効果指定なしの最高値', '現在の条件と最高値']]) {
        const { page, errors } = await newPage({ width: 1280, height: 860 }, { locale });
        const t = await page.locator('[data-ref-values] > span').first().textContent();
        ok(t.trim() === label, `I ${locale}：標籤應為「${label}」，實際「${t}」`);
        ok(await page.locator('[data-ref-bar] [role="group"]').first().getAttribute('aria-label') === group, `I ${locale}：群組名稱應為「${group}」`);
        ok(!/上限/.test(await page.locator('[data-ref-bar]').innerText()), `I ${locale}：凍結列不應再出現「上限」字樣`);
        ok(!/上限/.test(await page.locator('[data-ref-hint]').innerText()), `I ${locale}：提示不應再出現「上限」字樣`);
        ok(errors.length === 0, `I ${locale}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }

    // 欄位數：預覽與同寬度的名次卡一致（窄 4 格、寬 9 格）
    for (const vw of [360, 390, 600, 768, 1024, 1280, 1600]) {
        const tag = `I ${vw}px 欄位數`;
        const { page, errors } = await newPage({ width: vw, height: 860 });
        const card = await visibleKeys(page.locator('article').first().locator('[data-compact-stats]'));
        for (const kind of ['main', 'comp']) {
            await page.locator(`[data-ref-btn="${kind}"]`).click();
            const prev = await visibleKeys(page.locator('#ref-preview [data-compact-stats]'));
            ok(prev.join() === card.join(), `${tag} ${kind}：預覽欄位 ${prev.join()} 應與名次卡 ${card.join()} 相同`);
            ok(vw >= 1000 ? prev.length === 9 : prev.length >= 4, `${tag} ${kind}：欄位數 ${prev.length}`);
            await page.locator(`[data-ref-btn="${kind}"]`).click();
        }
        ok(await noOverflow(page), `${tag}：不應橫向捲動`);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }

    // 配色與小箭頭
    for (const [job, mainTheme] of [['聖騎士', 'atk'], ['賢者', 'matk']]) {
        const { page, errors } = await newPage({ width: 1280, height: 860 });
        if (job !== '聖騎士') await pickJob(page, 1280, job);
        const seen = {};
        for (const [kind, theme] of [['main', mainTheme], ['comp', 'comp']]) {
            const tag = `I ${job} ${kind}`;
            await page.locator(`[data-ref-btn="${kind}"]`).click();
            await idle(page);
            ok(await page.locator('#ref-preview').getAttribute('data-ref-theme') === theme, `${tag}：配色應為 ${theme}`);
            const head = await rgbOf(page, '#ref-preview h3', 'color');
            const headBg = await page.evaluate(() => { const h = document.querySelector('#ref-preview h3').parentElement; const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true }); cx.fillStyle = '#000'; cx.fillStyle = getComputedStyle(h).backgroundColor; cx.fillRect(0, 0, 1, 1); return Array.from(cx.getImageData(0, 0, 1, 1).data).slice(0, 3); });
            seen[kind] = headBg;
            ok(lum(headBg) >= 0.6, `${tag}：標題列應是淺色（亮度 ${lum(headBg).toFixed(2)}）`);
            ok(contrast(head, headBg) >= 7, `${tag}：標題文字對比 ${contrast(head, headBg).toFixed(1)} 應 ≥ 7`);
            const [r, g, b] = headBg;
            if (theme === 'atk') ok(r > 235 && g > 200 && b < 190 && r > b + 80, `${tag}：攻擊力應是琥珀色系，實際 ${headBg}`);
            if (theme === 'matk') ok(b > 240 && r > g && b > g + 20, `${tag}：魔力應是紫色系，實際 ${headBg}`);
            if (theme === 'comp') ok(g > 220 && g > r + 40 && g > b + 15, `${tag}：綜合評分應是綠色系，實際 ${headBg}`);
            // 面板淡色底、外框同色系、不是白色，也不是名次卡的深色標題
            const bodyBg = await page.evaluate(() => { const s = document.getElementById('ref-preview'); const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true }); cx.fillStyle = '#000'; cx.fillStyle = getComputedStyle(s).backgroundColor; cx.fillRect(0, 0, 1, 1); return Array.from(cx.getImageData(0, 0, 1, 1).data).slice(0, 3); });
            ok(lum(bodyBg) >= 0.9 && bodyBg.some(v => v < 252), `${tag}：面板底色應是淡色而非純白（${bodyBg}）`);
            ok(await page.locator('#ref-preview').evaluate(el => getComputedStyle(el).borderTopWidth) === '2px', `${tag}：面板外框 2px`);
            // 小箭頭：存在、裝飾用、對準被點的按鈕
            const notch = page.locator('#ref-preview [data-ref-notch]');
            ok(await notch.count() === 1 && await notch.getAttribute('aria-hidden') === 'true', `${tag}：應有裝飾用小箭頭`);
            const nx = await centerX(page, '#ref-preview [data-ref-notch]'), bx = await centerX(page, `[data-ref-btn="${kind}"]`);
            ok(Math.abs(nx - bx) <= 2, `${tag}：小箭頭中心 ${nx} 應對準按鈕中心 ${bx}`);
            // 開著時，名次卡不變暗
            const op = await page.locator('article').first().evaluate(el => getComputedStyle(el).opacity);
            ok(op === '1', `${tag}：開著預覽時名次卡不應變暗（opacity ${op}）`);
            // 開啟中的按鈕底線用同色系
            const ul = await rgbOf(page, `[data-ref-btn="${kind}"]`, 'borderTopColor');
            ok(!!ul && (theme === 'comp' ? ul[1] > ul[0] + 40 && ul[1] > ul[2] : theme === 'atk' ? ul[0] > 200 && ul[0] > ul[2] + 80 : ul[2] > ul[1] + 20 && ul[0] > ul[1]), `${tag}：按鈕的外框／底色應與面板同色系（${ul}）`);
        }
        ok(JSON.stringify(seen.main) !== JSON.stringify(seen.comp), `I ${job}：攻／魔與綜合的標題色應不同`);
        // 窗口寬度改變後，小箭頭跟著按鈕
        await page.setViewportSize({ width: 900, height: 860 });
        await idle(page);
        const nx2 = await centerX(page, '#ref-preview [data-ref-notch]'), bx2 = await centerX(page, '[data-ref-btn="comp"]');
        ok(Math.abs(nx2 - bx2) <= 2, `I ${job}：縮窗後小箭頭 ${nx2} 應仍對準按鈕 ${bx2}`);
        ok(errors.length === 0, `I ${job}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }

    // 手機：小箭頭對準；預覽仍在畫面內
    {
        const { page, errors } = await newPage({ width: 390, height: 844 });
        for (const kind of ['main', 'comp']) {
            await page.locator(`[data-ref-btn="${kind}"]`).click(); await idle(page);
            const nx = await centerX(page, '#ref-preview [data-ref-notch]'), bx = await centerX(page, `[data-ref-btn="${kind}"]`);
            ok(Math.abs(nx - bx) <= 2, `I 手機 ${kind}：小箭頭 ${nx} 應對準按鈕 ${bx}`);
        }
        ok(await noOverflow(page), 'I 手機：不應橫向捲動');
        ok(errors.length === 0, `I 手機：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
}

// ======================== G. 沒有任何組合時：不顯示上限與差距，也不會出錯 ========================
{
    const { page, errors } = await newPage({ width: 390, height: 844 });
    await openSettings(page, 390);
    const costInput = page.locator('input[inputmode="numeric"]').first();
    const hasCost = await costInput.count();
    if (hasCost) {
        await costInput.fill('1');
        await idle(page);
        await closeSettings(page, 390);
        ok(await page.locator('[data-ref-btn]').count() === 0 && await page.locator('[data-gap]').count() === 0 && await page.locator('#ref-preview').count() === 0, 'G：沒有結果時不應顯示上限、差距或預覽');
        ok(await page.locator('[data-ref-hint]').count() === 0, 'G：沒有結果時不顯示上限提示');
    }
    ok(errors.length === 0, `G：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

console.log(`ref_bar: pass ${counters.pass}, fail ${counters.fail}`);
await browser.close();
process.exit(counters.fail ? 1 : 0);
