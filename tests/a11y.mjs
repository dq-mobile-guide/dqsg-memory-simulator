// 無障礙掃描（axe-core）：預設畫面、各種展開狀態、對話框，手機/桌面、中/日文都不能有違規。
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { newPage, browser, ok, counters, ROOT, clickJob, idle, toggleConditions } from './harness.mjs';

const require = createRequire(ROOT + 'package.json');
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

// 對比度（color-contrast）是 axe 最慢的規則，而且只跟顏色有關、與語言無關：日文版只在預設畫面掃一次，其餘狀態略過（版面、名稱、角色等其他規則仍全部掃）
const scan = async (page, tag, { contrast = true } = {}) => {
    await idle(page);
    const r = await page.evaluate(async ([src, o]) => {
        if (!window.axe) (0, eval)(src);
        const res = await window.axe.run(document, { resultTypes: ['violations'], rules: o.contrast ? {} : { 'color-contrast': { enabled: false } } });
        return res.violations.map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, sample: v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' ; ') }));
    }, [axeSource, { contrast }]);
    ok(r.length === 0, `${tag}：axe 違規 ${JSON.stringify(r)}`);
};

for (const [vw, vh, locale] of [[390, 844, 'zh-TW'], [1280, 900, 'zh-TW'], [390, 844, 'ja-JP'], [1280, 900, 'ja-JP']]) {
    const base = `a11y ${vw}px ${locale}`;
    const quick = locale.startsWith('ja') ? { contrast: false } : {};   // 日文版略過對比度（見上）
    const { page, errors } = await newPage({ width: vw, height: vh }, { locale });
    await scan(page, `${base} 預設`);
    // 凍結列：兩個上限的預覽（攻擊、綜合）各掃一次，再捲動到釘住狀態掃一次
    await page.locator('[data-ref-btn="main"]').click();
    await scan(page, `${base} 上限預覽（攻擊）`, quick);
    await page.locator('[data-ref-btn="comp"]').click();
    await scan(page, `${base} 上限預覽（綜合）`, quick);
    await page.locator('[data-ref-btn="comp"]').click();
    await page.evaluate(() => window.scrollTo(0, 1200));
    await scan(page, `${base} 凍結列釘住`, quick);
    await page.evaluate(() => window.scrollTo(0, 0));

    if (vw < 1024) { await toggleConditions(page); await idle(page); await scan(page, `${base} 設定面板展開`, quick); }
    // 職業分類旁的 ⓘ：目前職業（聖騎士）與一個基本職（武術家，單色格）的格子配置與說明
    await page.locator('[data-slot-info-toggle]').click();
    await scan(page, `${base} 格子配置與說明展開（上級職）`, quick);
    await clickJob(page, locale.startsWith('ja') ? '武闘家' : '武術家');
    await scan(page, `${base} 格子配置與說明展開（基本職，單色格）`, quick);
    await clickJob(page, locale.startsWith('ja') ? 'パラディン' : '聖騎士');
    await page.locator('[data-slot-info-toggle]').click();
    if (vw < 1024) { await toggleConditions(page); await idle(page); }

    // 全部展開 + 完整細節
    await page.locator('[data-view-mode="all"]').click();
    await page.getByRole('button', { name: locale.startsWith('ja') ? '詳細表示' : '完整細節', exact: true }).click();
    await scan(page, `${base} 全部展開＋完整細節`, quick);
    await page.locator('[data-view-mode="compact"]').click();

    // 排除確認對話框
    await page.locator('article').first().locator('button[data-portrait-exclude]').first().click();
    await scan(page, `${base} 排除確認對話框`, quick);
    await page.locator('[data-exclude-confirm]').click();
    await idle(page);
    // 排除標籤面板、忽略排除
    await page.locator('[data-ref-chip="ex"]').click();
    await scan(page, `${base} 排除清單面板`, quick);
    await page.locator('[data-ignore-switch]').click();
    await idle(page);
    await scan(page, `${base} 忽略排除中（面板開啟）`, quick);
    await page.keyboard.press('Escape');
    await scan(page, `${base} 忽略排除中（面板關閉）`, quick);
    await page.locator('[data-ref-chip="ex"]').click();
    await page.locator('[data-restore-all]').click();

    // 特殊效果選擇器（手機版它在設定面板裡，要先展開面板）
    if (vw < 1024) { await toggleConditions(page); await idle(page); }
    await page.locator('button[aria-controls="effects-panel"]').click();
    await scan(page, `${base} 特殊效果選擇器`, quick);
    await page.locator('#effects-panel input').first().fill('物理');
    await idle(page);
    await page.locator('#effects-panel button').filter({ hasText: /火屬性物理傷害|炎属性物理ダメージ/ }).first().click();
    await scan(page, `${base} 特殊效果選擇器（已選一項）`, quick);
    if (vw >= 1024) await page.getByRole('button', { name: /完成|完了/ }).click(); // 手機版的選擇器直接在頁面內，沒有「完成」按鈕
    if (vw < 1024) { await toggleConditions(page); await idle(page); }
    await scan(page, `${base} 已選特殊效果的結果`, quick);
    // 凍結列的膠囊彈窗：職業 · Cost、排序、特殊效果
    for (const [k, label] of [['job', '職業與 Cost 彈窗'], ['sort', '排序彈窗'], ['fx', '特殊效果彈窗']]) {
        await page.locator(`[data-ref-chip="${k}"]`).click();
        await scan(page, `${base} ${label}`, quick);
        await page.keyboard.press('Escape');
    }
    ok(errors.length === 0, `${base}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}
console.log(`a11y: pass ${counters.pass}, fail ${counters.fail}`);
await browser.close();
process.exit(counters.fail ? 1 : 0);
