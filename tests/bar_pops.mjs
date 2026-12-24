// 凍結列的四個膠囊（職業 · Cost／排序／特殊效果／排除記憶體）點開的簡易視窗，以及沒有結果時的凍結列。
import { newPage, noOverflow, browser, ok, counters, L, idle, toggleConditions } from './harness.mjs';
import { realMemories } from './load.mjs';
import { computeReference } from '../src/logic/reference.js';

const { memories: real } = realMemories();
const chip = (page, k) => page.locator(`[data-ref-chip="${k}"]`);
const pop = (page) => page.locator('#bar-pop');
const settle = (page, ms = 600) => (ms > 1000 ? page.waitForTimeout(ms) : idle(page));
const jobDef = (name) => L.JOB_CATEGORIES.flatMap(c => c.jobs).find(j => j.name === name);
const SEED = (excluded = [{ no: 'E-062', name: 'デスピサロ' }, { no: 'E-052', name: 'ギガンテス軍' }]) =>
    `localStorage.setItem('dqsg-memory-simulator:settings-v1', ${JSON.stringify(JSON.stringify({ v: 1, job: '聖騎士', level: '44', excluded }))});`;

const openSettings = async (page, vw) => { if (vw < 1024) { await toggleConditions(page); await idle(page); } };
const closeSettings = async (page, vw) => { if (vw < 1024) { await toggleConditions(page); await idle(page); } };

// 用特殊效果選擇器加條件；回傳實際加了幾個
const addEffects = async (page, vw, list) => {
    await openSettings(page, vw);
    if (!(await page.locator('#effects-panel').isVisible().catch(() => false))) await page.click('button[aria-controls="effects-panel"]');
    await page.waitForSelector('#effects-panel');
    let added = 0;
    for (const [q, re] of list) {
        await page.locator('#effects-panel input').first().fill(q);
        await idle(page);
        const btns = page.locator('#effects-panel button').filter({ hasText: re });
        if (await btns.count() === 0) continue;
        await btns.first().click();
        await idle(page);
        added++;
    }
    await page.locator('#effects-panel input').first().fill('');
    if (vw >= 1024) { await page.getByRole('button', { name: /^完成/ }).click(); await idle(page); } // 桌面版的特殊效果選擇器是對話框，要按「完成」才會關
    await closeSettings(page, vw);
    await settle(page, 700);
    return added;
};
const EFFECTS = [['炎', /火屬性傷害/], ['会心', /會心率/]];

const geomOk = async (page, key, tag, vw) => {
    const cb = await chip(page, key).boundingBox();
    const pb = await pop(page).boundingBox();
    ok(Math.abs(pb.y - (cb.y + cb.height) - 10) <= 3, `${tag}：彈窗上緣貼在膠囊正下方 gap=${Math.round(pb.y - (cb.y + cb.height))}`);
    const notch = await page.locator('[data-bar-pop-notch]').boundingBox();
    const cx = notch.x + notch.width / 2;
    ok(cx >= cb.x - 1 && cx <= cb.x + cb.width + 1, `${tag}：小箭頭 ${Math.round(cx)} 對準膠囊 ${Math.round(cb.x)}–${Math.round(cb.x + cb.width)}`);
    ok(pb.x >= 0 && pb.x + pb.width <= vw + 0.5, `${tag}：彈窗在畫面內 ${Math.round(pb.x)}+${Math.round(pb.width)}`);
    // 彈窗上方、膠囊同一列以外的列都被蓋住：膠囊下面（彈窗範圍內）最上層元素是彈窗
    const topEl = await page.evaluate(({ x, y }) => { const el = document.elementFromPoint(x, y); return !!(el && el.closest('#bar-pop')); }, { x: pb.x + 20, y: pb.y + 12 });
    ok(topEl, `${tag}：彈窗蓋在其他列上面`);
};

for (const [vw, vh, locale] of [[390, 844, 'zh-TW'], [1280, 900, 'zh-TW'], [320, 700, 'zh-TW'], [390, 844, 'ja-TW']]) {
    const ja = locale.startsWith('ja');
    if (ja) continue; // 日文另做簡單檢查
    const tag = `B ${vw}px`;
    const { page, errors } = await newPage({ width: vw, height: vh }, { locale, initScript: SEED() });

    // B1. 預設：膠囊是按鈕、沒有 ▾；沒有特殊效果膠囊；排除膠囊在
    ok(await chip(page, 'job').evaluate(el => el.tagName) === 'BUTTON' && await chip(page, 'sort').evaluate(el => el.tagName) === 'BUTTON', `${tag}：膠囊是按鈕`);
    ok(await chip(page, 'fx').count() === 0 && await chip(page, 'ex').count() === 1, `${tag}：沒指定特殊效果時沒有該膠囊；有排除時有排除膠囊`);
    for (const k of ['job', 'sort', 'ex']) {
        const t = await chip(page, k).innerText();
        ok(!/[▾▼⌄˅]/.test(t) && await chip(page, k).getAttribute('aria-expanded') === 'false' && await chip(page, k).getAttribute('aria-haspopup') === 'true', `${tag}：膠囊 ${k}「${t}」無 ▾、收合、有 aria-haspopup`);
    }
    ok((await chip(page, 'ex').innerText()).trim() === '排除記憶體 2', `${tag}：排除膠囊「${(await chip(page, 'ex').innerText()).trim()}」`);
    ok(await pop(page).count() === 0, `${tag}：預設沒有彈窗`);

    // B2. 職業 · Cost 彈窗
    await chip(page, 'job').click();
    ok(await pop(page).count() === 1 && await chip(page, 'job').getAttribute('aria-expanded') === 'true', `${tag}：點職業膠囊開啟彈窗`);
    await geomOk(page, 'job', `${tag} 職業`, vw);
    {
        const picker = pop(page).locator('[data-job-picker="pop"]');
        ok(await picker.getByRole('tab').count() === 2 && await picker.getByRole('tab', { selected: true }).innerText() === '上級職', `${tag}：兩個分頁，預設是目前職業所在的上級職`);
        ok((await picker.getByRole('tabpanel').getByRole('button').allInnerTexts()).map(x => x.trim()).join('|') === '聖騎士|賢者|遊俠|戰鬥大師', `${tag}：第二排列出上級職`);
        ok(!/\d\s*格/.test(await pop(page).innerText()), `${tag}：彈窗不寫格數`);
        await picker.getByRole('tab', { name: '基本職', exact: true }).click();
        ok((await picker.getByRole('tabpanel').getByRole('button').allInnerTexts()).map(x => x.trim()).join('|') === '戰士|魔法使|僧侶|武術家|盜賊', `${tag}：切到基本職列出 5 個基本職`);
        ok(await chip(page, 'job').innerText().then(x => x.includes('聖騎士')), `${tag}：只切分頁不改變職業`);
        await picker.getByRole('button', { name: '戰士', exact: true }).click();
        await settle(page);
        ok((await chip(page, 'job').innerText()).startsWith('戰士 · Cost'), `${tag}：選戰士後膠囊更新「${await chip(page, 'job').innerText()}」`);
        ok(await pop(page).count() === 1 && await picker.getByRole('tab', { selected: true }).innerText() === '基本職', `${tag}：選職業後彈窗維持開啟（可接著調 Cost）`);
        ok(await page.locator('article').count() === 10, `${tag}：換職業後重新計算出 10 組`);
        // Cost：選 Lv 30（基本職 30*5+5=155）
        await page.selectOption('#pop-cost-level', '30');
        await settle(page);
        ok((await chip(page, 'job').innerText()).trim() === '戰士 · Cost 155', `${tag}：Cost 選 Lv30 → 155：「${(await chip(page, 'job').innerText()).trim()}」`);
        // 手動輸入
        await page.selectOption('#pop-cost-level', 'manual');
        await page.locator('#pop-cost-manual').fill('200');
        await settle(page, 800);
        ok((await chip(page, 'job').innerText()).trim() === '戰士 · Cost 200', `${tag}：手動 Cost 200：「${(await chip(page, 'job').innerText()).trim()}」`);
        // 設定面板與彈窗是同一份設定
        await page.keyboard.press('Escape');
        await idle(page); // 焦點是在關閉後的下一個畫面才還給膠囊，不等的話要碰運氣
        ok(await pop(page).count() === 0, `${tag}：Esc 關閉`);
        ok(await page.evaluate(() => document.activeElement && document.activeElement.dataset.refChip) === 'job', `${tag}：Esc 後焦點回到膠囊`);
        await openSettings(page, vw);
        ok(await page.locator('#cost-level').inputValue() === 'manual' && await page.locator('#cost-manual').inputValue() === '200', `${tag}：設定面板同步為手動 200`);
        ok(await page.locator('[data-job-picker="set"]').getByRole('button', { name: '戰士', exact: true }).getAttribute('aria-pressed') === 'true', `${tag}：設定面板同步選到戰士`);
        await closeSettings(page, vw);
        // 回到聖騎士 Lv44 供後面使用
        await chip(page, 'job').click();
        await pop(page).locator('[data-job-picker="pop"]').getByRole('tab', { name: '上級職', exact: true }).click();
        await pop(page).locator('[data-job-picker="pop"]').getByRole('button', { name: '聖騎士', exact: true }).click();
        await page.selectOption('#pop-cost-level', '44');
        await settle(page);
        ok((await chip(page, 'job').innerText()).trim() === '聖騎士 · Cost 343', `${tag}：回到聖騎士 Cost 343「${(await chip(page, 'job').innerText()).trim()}」`);
        await chip(page, 'job').click();
        ok(await pop(page).count() === 0, `${tag}：再點膠囊關閉`);
    }

    // B3. 排序彈窗：小視窗（高度有限、可上下滑）、選了即關閉
    await chip(page, 'sort').click();
    await geomOk(page, 'sort', `${tag} 排序`, vw);
    {
        const list = pop(page).locator('[data-sort-scroll]');
        const m = await list.evaluate(el => ({ ch: el.clientHeight, sh: el.scrollHeight, ov: getComputedStyle(el).overflowY }));
        ok(m.ch <= 260 && m.sh > m.ch + 20 && /auto|scroll/.test(m.ov), `${tag}：排序是小視窗可上下滑（高 ${m.ch} / 內容 ${m.sh}）`);
        const sel = await list.locator('[aria-selected="true"]').boundingBox();
        const lb = await list.boundingBox();
        ok(sel && sel.y >= lb.y - 1 && sel.y + sel.height <= lb.y + lb.height + 1, `${tag}：目前的排序在視窗內可見`);
        const before = (await chip(page, 'sort').innerText()).trim();
        await list.locator('[role="option"]').nth(2).scrollIntoViewIfNeeded();
        await list.locator('[role="option"]').nth(2).click();
        await settle(page);
        ok(await pop(page).count() === 0, `${tag}：選了排序就關閉`);
        const after = (await chip(page, 'sort').innerText()).trim();
        ok(after !== before, `${tag}：排序膠囊更新「${before}」→「${after}」`);
        // 還原為綜合評分
        await chip(page, 'sort').click();
        await pop(page).locator('[role="option"][data-value="comprehensive"]').scrollIntoViewIfNeeded();
        await pop(page).locator('[role="option"][data-value="comprehensive"]').click();
        await settle(page);
        ok((await chip(page, 'sort').innerText()).includes('綜合'), `${tag}：還原綜合評分`);
    }

    // B4. 排除記憶體彈窗：清單、恢復、忽略開關
    await chip(page, 'ex').click();
    await geomOk(page, 'ex', `${tag} 排除`, vw);
    {
        const txt = await pop(page).innerText();
        ok(txt.includes('已排除的記憶體 (2)') && txt.includes('全部恢復') && txt.includes('忽略排除清單'), `${tag}：排除彈窗內容`);
        ok(await pop(page).locator('[data-pop-excluded]').count() === 2 && await pop(page).locator('[data-pop-excluded] img').count() === 2, `${tag}：2 列，各有頭像`);
        await pop(page).locator('[data-ignore-switch]').click();
        await settle(page);
        ok((await chip(page, 'ex').innerText()).trim() === '已忽略排除 2' && await chip(page, 'ex').getAttribute('data-ignoring') === 'true', `${tag}：忽略時膠囊變成「已忽略排除」`);
        await pop(page).locator('[data-ignore-switch]').click();
        await settle(page);
        await page.keyboard.press('Escape');
    }

    // B5. 特殊效果彈窗
    const added = await addEffects(page, vw, EFFECTS.slice(0, 2));
    ok(added === 2 && (await chip(page, 'fx').innerText()).trim() === '特殊效果 2', `${tag}：加 2 個特殊效果後出現膠囊「${await chip(page, 'fx').innerText().catch(() => '')}」`);
    await chip(page, 'fx').click();
    await geomOk(page, 'fx', `${tag} 特殊效果`, vw);
    {
        ok(await pop(page).locator('[data-pop-fx]').count() === 2, `${tag}：列出 2 個指定的特殊效果`);
        ok((await pop(page).innerText()).includes('目前指定的特殊效果（2）'), `${tag}：標題`);
        await pop(page).locator('[data-pop-fx] button').first().click();
        await settle(page);
        ok((await chip(page, 'fx').innerText()).trim() === '特殊效果 1' && await pop(page).locator('[data-pop-fx]').count() === 1, `${tag}：取消一個後剩 1 個、彈窗維持`);
        await pop(page).locator('[data-pop-fx] button').first().click();
        await settle(page);
        ok(await chip(page, 'fx').count() === 0 && await pop(page).count() === 0, `${tag}：全部取消後膠囊與彈窗消失`);
    }

    // B6. 與最高組合預覽互斥、點外面關閉
    await chip(page, 'job').click();
    // 彈窗會蓋住它下面的列（含最高值按鈕，真人要先關彈窗），所以這裡用程式觸發點擊來檢查互斥
    await page.locator('[data-ref-btn="main"]').evaluate(el => el.click());
    ok(await pop(page).count() === 0 && await page.locator('#ref-preview').count() === 1, `${tag}：開最高組合預覽會關掉膠囊彈窗`);
    {
        const pv = await page.locator('#ref-preview').boundingBox();
        const bb = await page.locator('[data-ref-btn="main"]').boundingBox();
        ok(Math.abs(pv.y - (bb.y + bb.height) - 10) <= 3, `${tag}：最高組合預覽也貼在按鈕正下方 gap=${Math.round(pv.y - (bb.y + bb.height))}`);
    }
    await chip(page, 'sort').click();
    ok(await pop(page).count() === 1 && await page.locator('#ref-preview').count() === 0, `${tag}：開膠囊彈窗會關掉預覽`);
    await chip(page, 'job').click();
    ok(await pop(page).count() === 1 && await chip(page, 'sort').getAttribute('aria-expanded') === 'false', `${tag}：點另一個膠囊直接切換`);
    await page.mouse.click(6, vh - 90); // 畫面最底部是固定的分頁列（手機），改點它上方的左邊緣空白處
    ok(await pop(page).count() === 0, `${tag}：點彈窗外面關閉`);
    ok(await noOverflow(page), `${tag}：不應橫向捲動`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// B7. 沒有結果：湊不出特殊效果組合（最高值仍在，可從彈窗取消條件）
{
    const vw = 390, tag = 'B7 特效湊不出';
    const { page, errors } = await newPage({ width: vw, height: 844 }, { initScript: SEED([]) });
    // Cost 200（手動）＋「火屬性傷害」保證 4 張：4 張都要火屬性傷害，Cost 湊不到 → 沒有結果；不指定特殊效果時仍有結果
    await chip(page, 'job').click();
    await page.selectOption('#pop-cost-level', 'manual');
    await page.locator('#pop-cost-manual').fill('200');
    await settle(page, 800);
    await page.keyboard.press('Escape');
    const ref = computeReference(real, 200, [], jobDef('聖騎士').slots, '聖騎士');
    await openSettings(page, vw);
    await page.click('button[aria-controls="effects-panel"]');
    await page.locator('#effects-panel input').first().fill('炎');
    await idle(page);
    await page.locator('#effects-panel button').filter({ hasText: /火屬性傷害/ }).first().click();
    await idle(page);
    await page.locator('#effects-panel button').filter({ hasText: /^4 張$/ }).first().click();
    await closeSettings(page, vw);
    await settle(page, 900);
    ok(await page.locator('article').count() === 0 && await page.getByText('沒有符合條件的編成組合').count() >= 1, `${tag}：沒有結果，顯示提示`);
    ok(await page.locator('[data-ref-bar]').count() === 1, `${tag}：凍結列仍在`);
    ok((await chip(page, 'fx').innerText()).trim() === '特殊效果 1', `${tag}：特殊效果膠囊「${await chip(page, 'fx').innerText().catch(() => '')}」`);
    const vals = await page.locator('[data-ref-btn] b').allInnerTexts();
    ok(vals.map(Number).join('/') === `${ref.mainValue}/${ref.compValue}`, `${tag}：最高值仍顯示且不受特殊效果影響 ${vals} 應為 ${ref.mainValue}/${ref.compValue}`);
    await page.locator('[data-ref-btn="main"]').click();
    ok(await page.locator('#ref-preview').count() === 1 && await page.locator('#ref-preview [data-portrait-exclude]').count() > 0, `${tag}：沒有結果時仍可點最高值看組合`);
    await page.locator('[data-ref-btn="main"]').click();
    await chip(page, 'fx').click();
    ok(await pop(page).locator('[data-pop-fx]').count() === 1, `${tag}：彈窗列出條件`);
    await pop(page).locator('[data-pop-fx] button').first().click();
    await settle(page, 900);
    ok(await page.locator('article').count() === 10 && await chip(page, 'fx').count() === 0 && await pop(page).count() === 0, `${tag}：取消條件後又有結果、膠囊與彈窗消失`);
    ok(await noOverflow(page), `${tag}：不應橫向捲動`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// B8. 沒有結果：Cost 太低（連不指定特殊效果都湊不出）；凍結列沒有最高值，但排除清單仍能恢復
{
    const vw = 390, tag = 'B8 Cost 太低';
    const { page, errors } = await newPage({ width: vw, height: 844 }, { initScript: SEED() });
    await chip(page, 'job').click();
    await page.selectOption('#pop-cost-level', 'manual');
    await page.locator('#pop-cost-manual').fill('1');
    await settle(page, 900);
    ok(await page.locator('article').count() === 0 && await page.getByText('沒有符合條件的編成組合').count() >= 1, `${tag}：沒有結果`);
    ok(await page.locator('[data-ref-bar]').count() === 1 && await chip(page, 'job').count() === 1, `${tag}：凍結列仍在（條件膠囊可用）`);
    ok(await page.locator('[data-ref-btn]').count() === 0 && await page.locator('[data-ref-values]').count() === 0, `${tag}：沒有最高值可顯示`);
    ok(await chip(page, 'ex').count() === 1, `${tag}：排除膠囊仍在`);
    ok(await pop(page).count() === 1, `${tag}：開著的彈窗不因沒有結果而被關掉`);
    // 排除膠囊可能折到第二行、被開著的彈窗蓋住：先關掉彈窗再點
    await page.keyboard.press('Escape');
    await chip(page, 'ex').click();
    await pop(page).locator('[data-restore-all]').click();
    await settle(page);
    ok(await chip(page, 'ex').count() === 0, `${tag}：全部恢復後排除膠囊消失`);
    // 把 Cost 設回等級計算
    await chip(page, 'job').click();
    await page.selectOption('#pop-cost-level', '44');
    await settle(page, 900);
    ok(await page.locator('article').count() === 10 && await page.locator('[data-ref-btn]').count() === 2, `${tag}：Cost 設回後結果與最高值回來`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// B9. 日文：標籤與彈窗文字
{
    const { page, errors } = await newPage({ width: 390, height: 844 }, { locale: 'ja-JP', initScript: SEED() });
    const t = await page.locator('[data-ref-values] > span').first().innerText();
    ok(t.trim() === '特殊効果指定なしの最高値', `B9 日文：最高值標籤「${t}」`);
    await chip(page, 'job').click();
    let txt = await pop(page).innerText();
    ok(txt.includes('職業とコスト') && txt.includes('基本職') && txt.includes('上級職') && txt.includes('コスト上限') && !/聖騎士|職業與|排序|排除|恢復|忽略/.test(txt), `B9 日文：職業彈窗 ${txt.replace(/\n/g, ' ')}`);
    await page.keyboard.press('Escape');
    await chip(page, 'sort').click();
    txt = await pop(page).innerText();
    ok(txt.includes('並び替え') && !/排序|綜合/.test(txt), `B9 日文：排序彈窗 ${txt.slice(0, 60).replace(/\n/g, ' ')}`);
    await page.keyboard.press('Escape');
    await chip(page, 'ex').click();
    txt = await pop(page).innerText();
    ok(txt.includes('除外したメモリ (2)') && txt.includes('復元') && txt.includes('除外リストを無視') && !/排除|恢復|忽略/.test(txt), `B9 日文：排除彈窗 ${txt.replace(/\n/g, ' ')}`);
    ok(errors.length === 0, `B9 日文：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

console.log(`bar_pops: pass ${counters.pass}, fail ${counters.fail}`);
await browser.close();
process.exit(counters.fail ? 1 : 0);
