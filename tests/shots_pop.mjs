// 示意圖截圖：用範例條件（聖騎士 Lv44、排除 E-062／E-052、火屬性傷害＋會心率）逐一截各個膠囊的簡易視窗
import fs from 'node:fs';
import { newPage, browser, SHOTS, toggleConditions } from './harness.mjs';
const OUT = process.argv[2];
fs.mkdirSync(OUT, { recursive: true });
const settings = { v: 1, job: '聖騎士', level: '44', excluded: [{ no: 'E-062', name: 'デスピサロ' }, { no: 'E-052', name: 'ギガンテス軍' }] };
const init = `localStorage.setItem('dqsg-memory-simulator:settings-v1', ${JSON.stringify(JSON.stringify(settings))});`;

const addEffects = async (page, vw) => {
    if (vw < 1024) { await toggleConditions(page); await page.waitForTimeout(900); }
    if (!(await page.locator('#effects-panel').isVisible().catch(() => false))) await page.click('button[aria-controls="effects-panel"]');
    await page.waitForSelector('#effects-panel');
    for (const [q, re] of [['炎', /火屬性傷害|炎属性ダメージ/], ['会心', /會心率|会心率/]]) {
        const input = page.locator('#effects-panel input').first();
        await input.fill(q); await page.waitForTimeout(300);
        const btns = page.locator('#effects-panel button').filter({ hasText: re });
        console.log(q, 'candidates', await btns.count(), (await btns.first().innerText()).replace(/\s+/g, ' '));
        await btns.first().click(); await page.waitForTimeout(200);
    }
    if (vw >= 1024) await page.getByRole('button', { name: /完成|完了/ }).click();
    else { await toggleConditions(page); await page.waitForTimeout(700); }
    await page.waitForTimeout(700);
};

const run = async (name, vw, vh, dpr) => {
    const { page, errors } = await newPage({ width: vw, height: vh }, { dpr, initScript: init });
    await addEffects(page, vw);
    // 捲到凍結列剛好在結果上方的位置：讓凍結列釘住後截圖
    const bar = page.locator('[data-ref-bar]');
    await bar.scrollIntoViewIfNeeded();
    const y = await page.evaluate(() => { const b = document.querySelector('[data-ref-bar]'); return Math.max(0, window.scrollY + b.getBoundingClientRect().top - (window.matchMedia('(min-width:768px)').matches ? (document.querySelector('header')?.getBoundingClientRect().height || 62) : 0) - 8); });
    await page.evaluate((yy) => window.scrollTo(0, yy), y);
    await page.waitForTimeout(500);
    const clip = async (file, h) => {
        const box = await bar.boundingBox();
        await page.screenshot({ path: `${OUT}/${name}_${file}.png`, clip: { x: 0, y: Math.max(0, box.y - 6), width: vw, height: Math.min(vh - Math.max(0, box.y - 6), h) } });
    };
    await clip('0_default', 560);
    for (const [chip, file] of [['job', '1_job'], ['sort', '2_sort'], ['fx', '3_fx'], ['ex', '4_excluded']]) {
        await page.click(`[data-ref-chip="${chip}"]`); await page.waitForTimeout(350);
        if (chip === 'job') { await clip('1_job_base', 640); }
        await clip(file, 640);
        if (chip === 'job') { await page.click('[data-job-picker="pop"] [data-job-tab="基本職"]'); await page.waitForTimeout(200); await clip('1_job_basic', 640); await page.click('[data-job-picker="pop"] [data-job-tab="上級職"]'); }
        await page.click(`[data-ref-chip="${chip}"]`); await page.waitForTimeout(200);
    }
    for (const kind of ['main', 'comp']) {
        await page.click(`[data-ref-btn="${kind}"]`); await page.waitForTimeout(350);
        await clip(`5_max_${kind}`, 760);
        await page.click(`[data-ref-btn="${kind}"]`); await page.waitForTimeout(200);
    }
    // 設定面板的職業選擇（兩排版）
    if (vw < 1024) { await page.evaluate(() => window.scrollTo(0, 0)); await toggleConditions(page); await page.waitForTimeout(900); }
    const sp = page.locator('[data-job-picker="set"]');
    await sp.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const sb = await sp.boundingBox();
    await page.screenshot({ path: `${OUT}/${name}_7_settings_job.png`, clip: { x: 0, y: Math.max(0, sb.y - 40), width: vw, height: Math.min(vh - Math.max(0, sb.y - 40), 300) } });
    await page.click('[data-slot-info-toggle]'); await page.waitForTimeout(250);
    await page.click('[data-job-picker="set"] [data-job-tab="基本職"]'); await page.waitForTimeout(250);
    await page.screenshot({ path: `${OUT}/${name}_7b_settings_job_info.png`, clip: { x: 0, y: Math.max(0, sb.y - 40), width: vw, height: Math.min(vh - Math.max(0, sb.y - 40), 520) } });
    if (vw < 1024) { await toggleConditions(page); await page.waitForTimeout(700); }
    // 整頁（結果卡片區）
    await page.screenshot({ path: `${OUT}/${name}_6_cards.png` });
    console.log(name, 'errors', errors);
    await page.context().close();
};
// 沒有結果的凍結列：Cost 200 ＋ 火屬性傷害保證 4 張
{
    const { page } = await newPage({ width: 390, height: 844 }, { dpr: 2, initScript: init });
    await page.click('[data-ref-chip="job"]'); await page.selectOption('#pop-cost-level', 'manual'); await page.locator('#pop-cost-manual').fill('200'); await page.waitForTimeout(700); await page.keyboard.press('Escape');
    await toggleConditions(page); await page.waitForTimeout(900); await page.click('button[aria-controls="effects-panel"]');
    await page.locator('#effects-panel input').first().fill('炎'); await page.waitForTimeout(250);
    await page.locator('#effects-panel button').filter({ hasText: /火屬性傷害/ }).first().click(); await page.waitForTimeout(200);
    await page.locator('#effects-panel button').filter({ hasText: /^4 張$/ }).first().click();
    await toggleConditions(page); await page.waitForTimeout(900);
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(300);
    const bar = page.locator('[data-ref-bar]'); const box = await bar.boundingBox();
    await page.screenshot({ path: `${OUT}/m_8_noresult.png`, clip: { x: 0, y: Math.max(0, box.y - 8), width: 390, height: 520 } });
    await page.click('[data-ref-chip="fx"]'); await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/m_8b_noresult_fx.png`, clip: { x: 0, y: Math.max(0, box.y - 8), width: 390, height: 520 } });
    await page.context().close();
}
await run('m', 390, 844, 2);
await run('d', 1000, 900, 1);
await browser.close();
