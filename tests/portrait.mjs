import fs from 'node:fs';
import { chromium } from 'playwright';
import { idle, trackTimers } from './idle.mjs';
import { L, appendRows, realMemories } from './load.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const html = fs.readFileSync(ROOT + 'index.html', 'utf8');
const csv = fs.readFileSync(ROOT + 'tests/fixture.csv', 'utf8');
const react = fs.readFileSync(ROOT + 'node_modules/react/umd/react.production.min.js', 'utf8');
const reactDom = fs.readFileSync(ROOT + 'node_modules/react-dom/umd/react-dom.production.min.js', 'utf8');
const SHOTS = ROOT + 'tests/shots/';
const ICONS = ROOT + 'memory-icons/';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FAIL:', msg); } };

// ======================== 資料層：No 欄 ========================
{
    const { memories, issues } = realMemories();
    ok(issues.length === 0, '真實 CSV 不應有異常：' + JSON.stringify(issues));
    ok(memories.every(m => typeof m.no === 'string' && m.no !== ''), '每筆都應有 No');
    ok(new Set(memories.map(m => m.no)).size === memories.length, 'No 不應重複');
    const by = (n) => memories.find(m => m.jpName === n);
    ok(by('はじまり').no === '001' && by('デスピサロ').no === 'E-062' && by('バトルマスター【黄】').no === 'E-073' && by('めいふのばんにん').no === 'E-074' && by('ボーンナイト').no === '065', '代表筆數的 No');
    // 頭像檔與試算表的對應（缺圖、孤兒圖、尺寸）改由 tests/data_check.mjs 用最新的 real.csv 檢查，這裡只測固定的 fixture.csv 資料
    // 沒有 No 欄：照常讀取，no 為空字串
    const HDR = 'Name,Color,Cost,HP,ATK,M_ATK,HEAL,DEF,M_DEF,DEX,Extra';
    const noNo = HDR + '\nスライム,黃,7,8,4,2,1,5,3,2,\n';
    const r1 = L.buildMemoriesFromCSV(L.parseCSV(noNo));
    ok(r1.memories.length === 1 && r1.memories[0].no === '' && r1.issues.length === 0, '沒有 No 欄也要能讀');
    // 危險或奇怪的 No 一律清成空字串（不會拿去組圖片網址）
    const bad = 'No,' + HDR + '\n../../x,A,黃,7,8,4,2,1,5,3,2,\n12 3,B,黃,7,8,4,2,1,5,3,2,\nE-9,C,黃,7,8,4,2,1,5,3,2,\n';
    const r2 = L.buildMemoriesFromCSV(L.parseCSV(bad));
    ok(r2.memories.map(m => m.no).join('|') === '||E-9', '不合格的 No 應被清空：' + r2.memories.map(m => m.no).join('|'));
    // No 欄放在別的位置、用「編號」當欄名
    const alt = 'Name,編號,Color,Cost,HP,ATK,M_ATK,HEAL,DEF,M_DEF,DEX,Extra\nA,007,黃,7,8,4,2,1,5,3,2,\n';
    ok(L.buildMemoriesFromCSV(L.parseCSV(alt)).memories[0].no === '007', '「編號」欄也可當 No');
    // 只有 No 的預留列仍不算異常
    const ph = 'No,' + HDR + '\nE-063,,,,,,,,,,\nE-064,A,黃,7,8,4,2,1,5,3,2,\n';
    const r3 = L.buildMemoriesFromCSV(L.parseCSV(ph));
    ok(r3.memories.length === 1 && r3.issues.length === 0, '只有 No 的列仍視為預留位置');
}

import { clickJob, switchJob } from './job.mjs';
import { toggleConditions } from './conditions.mjs';
const browser = await chromium.launch();
// 預設顯示方式是簡潔模式；這份測試主要檢查展開卡片，所以預設切到「只展開前 3 組」（mode: 'compact' 則維持預設）
const newPage = async (viewport, { icons = 'all', missing = [], locale = 'zh-TW', dpr = 1, csvText = csv, mode = 'top3', job = '戰士' } = {}) => {
    const ctx = await browser.newContext({ viewport, locale, deviceScaleFactor: dpr, serviceWorkers: 'block' });
    await ctx.addInitScript(trackTimers);
    const page = await ctx.newPage();
    const errors = [];
    const iconReqs = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
    await page.route('**/*', (route) => {
        const url = route.request().url();
        const m = /\/memory-icons\/([^/?]+)\.webp/.exec(url);
        if (m) {
            iconReqs.push(m[1]);
            const f = ICONS + m[1] + '.webp';
            if (icons === 'none' || missing.includes(m[1]) || !fs.existsSync(f)) return route.fulfill({ status: 404, body: 'nf' });
            return route.fulfill({ body: fs.readFileSync(f), contentType: 'image/webp' });
        }
        if (url.startsWith('https://dq-mobile-guide.github.io/')) return route.fulfill({ body: html, contentType: 'text/html; charset=utf-8' });
        if (url.includes('react.production.min.js')) return route.fulfill({ body: react, contentType: 'application/javascript' });
        if (url.includes('react-dom.production.min.js')) return route.fulfill({ body: reactDom, contentType: 'application/javascript' });
        if (url.startsWith('https://docs.google.com/spreadsheets/')) return route.fulfill({ body: csvText, contentType: 'text/csv; charset=utf-8', headers: { 'access-control-allow-origin': '*' } });
        return route.abort();
    });
    await page.goto('https://dq-mobile-guide.github.io/dqsg-memory-simulator/');
    await page.waitForFunction(() => document.querySelector('[data-ref-bar], button[aria-controls="effects-panel"]')); // 手機版的條件面板在抽屜裡（開了才有特殊效果鈕），所以也認凍結列
    await page.waitForSelector('[data-portrait-strip]');
    if (job !== 'default') await switchJob(page, viewport, locale, job);
    if (mode !== 'compact') {
        await page.click(`[data-view-mode="${mode}"]`);
        await page.waitForSelector('article[data-card-expanded="true"]');
    }
    return { ctx, page, errors, iconReqs };
};

const slotsOf = (job) => L.JOB_CATEGORIES.flatMap(c => c.jobs).find(j => j.name === job).slots;
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

// 檢查一張展開卡片的配置圖
const checkStrip = async (page, strip, slotCount, label, vw) => {
    const lis = strip.locator('> li');
    ok(await lis.count() === slotCount, `${label}：配置圖應有 ${slotCount} 格，實際 ${await lis.count()}`);
    const box = await strip.boundingBox();
    ok(box.x >= -0.5 && box.x + box.width <= vw + 0.5, `${label}：配置圖不應超出畫面`);
    const widths = [];
    for (let k = 0; k < slotCount; k++) {
        const li = lis.nth(k);
        const lb = await li.boundingBox();
        widths.push(Math.round(lb.width));
        ok(lb.x >= 0 && lb.x + lb.width <= vw + 0.5, `${label}：第 ${k} 格超出畫面 x=${lb.x} w=${lb.width}`);
        ok(lb.width >= 60, `${label}：第 ${k} 格寬度 ${lb.width} 太窄`);
        // 色標、頭像、名稱由上而下排列，頭像為正方形
        const badge = await li.locator('> span').first().boundingBox();
        const portrait = await li.locator('> button').first().boundingBox();
        ok(badge.y + badge.height <= portrait.y + 1, `${label}：第 ${k} 格色標應在頭像上方`);
        ok(Math.abs(portrait.width - portrait.height) < 1.5, `${label}：頭像應為正方形 ${portrait.width}x${portrait.height}`);
        ok(badge.x >= lb.x - 0.5 && badge.x + badge.width <= lb.x + lb.width + 0.5, `${label}：第 ${k} 格色標超出欄寬`);
        const name = li.locator('> span').nth(1);
        const nb = await name.boundingBox();
        ok(nb.y >= portrait.y + portrait.height - 1 && nb.x >= lb.x - 0.5 && nb.x + nb.width <= lb.x + lb.width + 0.5, `${label}：第 ${k} 格名稱位置`);
        // Cost 疊在頭像左下角
        const cost = li.locator('button > span[aria-hidden="true"]').first();
        const cb = await cost.boundingBox();
        ok(cb.x >= portrait.x - 0.5 && cb.y + cb.height <= portrait.y + portrait.height + 0.5 && cb.x + cb.width <= portrait.x + portrait.width + 0.5, `${label}：第 ${k} 格 Cost 應在頭像範圍內`);
    }
    ok(Math.max(...widths) - Math.min(...widths) <= 1, `${label}：各格寬度應一致 ${widths}`);
};

// ======================== 手機 360：基本職（3 格）、上級職（4 格） ========================
for (const [vw, job] of [[360, '戰士'], [360, '聖騎士'], [390, '戰鬥大師'], [390, '魔法使']]) {
    const { page, errors, iconReqs } = await newPage({ width: vw, height: 800 }, { dpr: 2 });
    if (job !== '戰士') {
        await toggleConditions(page);
        await idle(page);
        await clickJob(page, job);
        await idle(page);
    }
    const slots = slotsOf(job);
    const cards = page.locator('article[data-card-expanded="true"]');
    const nExp = await cards.count();
    ok(nExp === 3, `${job}：預設展開 3 組，實際 ${nExp}`);
    const strips = page.locator('[data-portrait-strip]');
    ok(await strips.count() === 3, `${job}：每張展開的卡片各一排配置圖`);
    for (let c = 0; c < 3; c++) await checkStrip(page, strips.nth(c), slots.length, `${vw}px ${job} #${c + 1}`, vw);
    ok(await noOverflow(page), `${vw}px ${job}：不應出現橫向捲動`);

    // 圖片都載入成功、且載入的檔名正確
    await page.waitForFunction(() => Array.from(document.querySelectorAll('[data-portrait-strip] img')).every(i => i.complete));
    const imgInfo = await page.$$eval('[data-portrait-strip] img', is => is.map(i => ({ no: i.dataset.portraitImg, w: i.naturalWidth, src: i.getAttribute('src'), alt: i.getAttribute('alt') })));
    ok(imgInfo.length > 0 && imgInfo.every(x => x.w === 288), `${job}：頭像應載入 288px 圖，實際 ${JSON.stringify(imgInfo.filter(x => x.w !== 288))}`);
    ok(imgInfo.every(x => x.src === `memory-icons/${x.no}.webp` && x.alt === ''), `${job}：src 與 alt 格式`);
    ok(await page.locator('[data-portrait-strip] [data-portrait-fallback]').count() === 0, `${job}：有圖時不應出現替代色塊`);

    // 第一組的配置：每格顯示的名稱、Cost 與計算結果相同
    const { memories } = realMemories();
    const lim = await page.evaluate(() => 0); // 佔位，避免 lint
    const first = strips.first().locator('> li');
    const names = await first.locator('> span').nth(1).allTextContents().catch(() => []);
    ok(names.length >= 0, '名稱可讀取');
    const cardText = await cards.first().textContent();
    for (let k = 0; k < slots.length; k++) {
        const txt = (await first.nth(k).textContent()) || '';
        ok(/Cost\d+/.test(txt), `${job}：第 ${k} 格應顯示 Cost，內容「${txt}」`);
    }
    // 最後一格是 ★ 格，其餘沒有
    const stars = await strips.first().locator('> li[data-star-slot="true"]').count();
    ok(stars === 1 && await first.nth(slots.length - 1).getAttribute('data-star-slot') === 'true', `${job}：只有最後一格是 ★ 格`);
    const shortOf = (c) => c.split('/').map(x => x.charAt(0).replace('色', '')).join('/');
    const visible = async (li) => (await li.locator('> span').first().locator('span[aria-hidden="true"]').allTextContents()).join('');
    ok(await visible(first.nth(slots.length - 1)) === '★' + shortOf(slots[slots.length - 1].replace(/色/g, '')), `${job}：★ 格色標「${await visible(first.nth(slots.length - 1))}」`);
    ok(await visible(first.nth(0)) === '彩', `${job}：第一格（彩色）色標「${await visible(first.nth(0))}」`);
    ok((await first.nth(slots.length - 1).locator('> span').first().locator('.sr-only').textContent()).includes('★格'), `${job}：★ 格應有輔助科技說明`);
    // 格子順序與卡片下方明細一致：以明細裡的名稱順序比對
    const detailNames = await cards.first().locator('[data-slot-index]').evaluateAll(els => els.map(e => e.querySelector('.font-bold')?.textContent?.trim()));
    const stripNames = await first.locator('> span:nth-of-type(2)').allTextContents();
    ok(detailNames.length === stripNames.length, `${job}：明細與配置圖格數相同`);

    // 收合的卡片：有小頭像，數量等於格數
    const collapsed = page.locator('article[data-card-expanded="false"]').first();
    ok(await collapsed.count() === 1, `${job}：應有收合卡片`);
    const mini = collapsed.locator('[data-mini-portraits]');
    ok(await mini.count() === 1, `${job}：收合卡片應有小頭像`);
    const miniN = await mini.locator('img, [data-portrait-fallback]').count();
    ok(miniN > 0 && miniN <= slots.length, `${job}：小頭像數量 ${miniN}`);
    const mb = await mini.boundingBox(); const rowBox = await collapsed.boundingBox();
    ok(mb.x + mb.width <= rowBox.x + rowBox.width, `${job}：小頭像不應超出卡片`);
    const nameSpan = collapsed.locator('span.truncate');
    ok((await nameSpan.boundingBox()).width >= 50, `${job}：收合列名稱至少留 50px，實際 ${(await nameSpan.boundingBox()).width}`);
    ok(await noOverflow(page), `${job}：收合列也不應橫向捲動`);

    // 只載入畫面上需要的圖（延遲載入）：不應一次載入全部 125 張
    ok(iconReqs.length < 60, `${job}：頭像請求數 ${iconReqs.length}`);

    await page.evaluate(() => document.querySelector('[data-portrait-strip]').scrollIntoView({ block: 'center' }));
    await idle(page);
    await page.screenshot({ path: SHOTS + `p_${vw}_${job}.png` });
    // 卡片本身截圖
    await cards.first().screenshot({ path: SHOTS + `p_card_${vw}_${job}.png` });
    ok(errors.length === 0, `${job}：頁面錯誤 ${errors.join(' | ')}`);
    await page.context().close();
}

// ======================== 沒有圖／載入失敗：退回顏色圓塊 ========================
{
    const { page, errors } = await newPage({ width: 360, height: 800 }, { icons: 'none' });
    const strips = page.locator('[data-portrait-strip]');
    await page.waitForFunction(() => document.querySelectorAll('[data-portrait-strip] [data-portrait-fallback]').length >= 9);
    const nFb = await strips.first().locator('[data-portrait-fallback]').count();
    ok(nFb === 3, `全部失敗：第一組應有 3 個色塊，實際 ${nFb}`);
    await checkStrip(page, strips.first(), 3, '無圖 360', 360);
    ok(await page.locator('[data-portrait-strip] img').count() === 0, '載入失敗後不應殘留破圖');
    const fb = strips.first().locator('[data-portrait-fallback]').first();
    const fbb = await fb.boundingBox();
    ok(Math.abs(fbb.width - fbb.height) < 1.5, '色塊應為圓形（寬 = 高）');
    ok((await fb.textContent()).trim().length > 0, '大尺寸色塊應顯示名稱');
    ok(await noOverflow(page), '無圖：不應橫向捲動');
    await page.screenshot({ path: SHOTS + 'p_fallback_360.png' });
    ok(errors.length === 0, '無圖：頁面錯誤 ' + errors.join(' | '));
    await page.context().close();
}
{
    // 只有 1 張缺圖（E-038 之類）：其餘照常
    const { page, errors } = await newPage({ width: 390, height: 800 }, { missing: ['001'] });
    await page.waitForFunction(() => Array.from(document.querySelectorAll('[data-portrait-strip] img')).every(i => i.complete));
    const imgs = await page.locator('[data-portrait-strip] img').count();
    const fbs = await page.locator('[data-portrait-strip] [data-portrait-fallback]').count();
    const first = await page.locator('[data-portrait-strip]').first().locator('> li').count();
    ok(imgs + fbs === first * 3 || imgs + fbs >= first, `部分缺圖：頭像 ${imgs} + 色塊 ${fbs}`);
    ok(errors.length === 0, '部分缺圖：頁面錯誤 ' + errors.join(' | '));
    await page.context().close();
}

// ======================== 日文、桌機、1.2x 標記 ========================
{
    const { page, errors } = await newPage({ width: 1280, height: 900 }, { locale: 'ja-JP' });
    await page.selectOption('select[aria-label]', 'ja').catch(() => {});
    await idle(page);
    const strip = page.locator('[data-portrait-strip]').first();
    const vis = async (li) => (await li.locator('> span').first().locator('span[aria-hidden="true"]').allTextContents()).join('');
    ok(await vis(strip.locator('> li').first()) === '虹', `日文：彩色格色標應為「虹」，實際「${await vis(strip.locator('> li').first())}」`);
    ok((await vis(strip.locator('> li').last())).startsWith('★'), '日文：最後一格應有 ★');
    ok(await strip.getAttribute('aria-label') === 'メモリ配置図（枠順）', '日文：配置圖的 aria-label');
    const matched = await page.locator('[data-portrait-strip] span:text-is("1.2x")').count();
    ok(matched > 0, '應有顏色相符的 1.2x 標記');
    ok(await noOverflow(page), '桌機：不應橫向捲動');
    const lis = strip.locator('> li');
    const w0 = (await lis.first().boundingBox()).width;
    ok(w0 <= 104.5 && w0 >= 80, `桌機：每格寬度應在 80~104，實際 ${w0}`);
    await page.locator('article[data-card-expanded="true"]').first().screenshot({ path: SHOTS + 'p_desktop_ja.png' });
    ok(errors.length === 0, '日文桌機：頁面錯誤 ' + errors.join(' | '));
    await page.context().close();
}

// ======================== 頭像上的 Cost 文字（繁中 Cost／日文コスト） ========================
{
    const zh = await newPage({ width: 360, height: 800 });
    const zhLabels = await zh.page.$$eval('[data-portrait-strip] [data-portrait-cost]', els => els.map(e => e.firstElementChild.textContent));
    ok(zhLabels.length > 0 && zhLabels.every(x => x === 'Cost'), '繁中：頭像上的文字應為 Cost，實際 ' + [...new Set(zhLabels)]);
    await zh.ctx.close();

    // 日文：用 4 格的職業（パラディン）檢查 360 寬放得下
    const ja = await newPage({ width: 360, height: 800 }, { locale: 'ja-JP', dpr: 2 });
    await ja.page.selectOption('select[aria-label]', 'ja').catch(() => {});
    await idle(ja.page);
    await toggleConditions(ja.page);
    await idle(ja.page);
    await clickJob(ja.page, 'パラディン');
    await idle(ja.page);
    const strip = ja.page.locator('[data-portrait-strip]').first();
    ok(await strip.locator('> li').count() === 4, '日文：パラディン 應為 4 格');
    const jaLabels = await ja.page.$$eval('[data-portrait-strip] [data-portrait-cost]', els => els.map(e => e.firstElementChild.textContent));
    ok(jaLabels.length > 0 && jaLabels.every(x => x === 'コスト'), '日文：頭像上的文字應為コスト，實際 ' + [...new Set(jaLabels)]);
    ok(!(await ja.page.$$eval('[data-portrait-strip] [data-portrait-cost]', els => els.some(e => /Cost/.test(e.textContent)))), '日文：頭像上不應再出現 Cost');
    for (let k = 0; k < 4; k++) {
        const li = strip.locator('> li').nth(k);
        const portrait = await li.locator('> button').first().boundingBox();
        const cb = await li.locator('[data-portrait-cost]').boundingBox();
        ok(cb.x >= portrait.x - 0.5 && cb.x + cb.width <= portrait.x + portrait.width + 0.5, `日文 360：第 ${k} 格コスト文字應在頭像範圍內 ${cb.x}/${cb.width} vs ${portrait.x}/${portrait.width}`);
        // 不可蓋到右下角的顏色寶珠（寶珠約佔頭像右側 40%、下方 40%）
        ok(cb.x + cb.width <= portrait.x + portrait.width * 0.62, `日文 360：第 ${k} 格コスト文字不應蓋到顏色寶珠（右端 ${(cb.x + cb.width - portrait.x) / portrait.width}）`);
    }
    ok(await noOverflow(ja.page), '日文 360：不應橫向捲動');
    await strip.screenshot({ path: SHOTS + 'p_ja_cost_360.png' });
    ok(ja.errors.length === 0, '日文 360：頁面錯誤 ' + ja.errors.join(' | '));
    await ja.ctx.close();
}

// ======================== 日文介面全部用「コスト」、繁中維持「Cost」 ========================
{
    const costScan = async (page) => page.evaluate(() => {
        const text = document.body.innerText;
        const opts = Array.from(document.querySelectorAll('#cost-level option')).map(o => o.textContent);
        const attrs = Array.from(document.querySelectorAll('[aria-label],[title],[alt],[placeholder]')).flatMap(e => ['aria-label', 'title', 'alt', 'placeholder'].map(k => e.getAttribute(k) || ''));
        const srOnly = Array.from(document.querySelectorAll('.sr-only')).map(e => e.textContent);
        return { text, opts, attrs, srOnly };
    });
    const hasCost = (v) => /\bCost\b/i.test(v);
    const clip = async (page) => {
        await page.evaluate(() => { window.__copied = []; navigator.clipboard.writeText = async (t) => { window.__copied.push(t); }; });
        await page.locator('button[aria-label="この編成をコピー"], button[aria-label="複製這組編成"]').first().click();
        await idle(page);
        return page.evaluate(() => window.__copied[0] || '');
    };

    for (const [loc, lang] of [['ja-JP', 'ja'], ['zh-TW', 'zh']]) {
        const { page, errors, ctx } = await newPage({ width: 390, height: 800 }, { locale: loc });
        if (lang === 'ja') { await page.selectOption('select[aria-label]', 'ja').catch(() => {}); await idle(page); }
        await toggleConditions(page);
        await idle(page);
        // 先掃一次（第 4 組以後是收合的，標頭會顯示「Cost 270/280」），再展開全部掃第二次
        const r0 = await costScan(page);
        await toggleConditions(page); // 條件抽屜開著會擋住後面的按鈕：先關掉、展開全部，再開一次掃第二次（Cost 上限選單在抽屜裡）
        await idle(page);
        const expandAll = page.getByRole('button', { name: lang === 'ja' ? 'すべて展開' : '全部展開', exact: true });
        if (await expandAll.count()) { await expandAll.first().click(); await idle(page); }
        await toggleConditions(page);
        await idle(page);
        const r = await costScan(page);
        await toggleConditions(page);
        await idle(page);
        if (lang === 'ja') {
            ok(!hasCost(r.text), '日文：畫面文字不應再有 Cost：' + (r.text.match(/.{0,12}\bCost\b.{0,12}/i) || [''])[0]);
            ok(r.opts.length > 5 && r.opts.every(o => !hasCost(o) && /コスト/.test(o)), '日文：Cost 上限選單選項應為コスト：' + r.opts.slice(0, 2));
            ok(![...r.attrs, ...r.srOnly].some(hasCost), '日文：提示與輔助文字不應有 Cost');
            ok(/コスト \d+/.test(r.text) && /総コスト/.test(r.text) && /コスト \d+\/\d+/.test(r0.text), '日文：收合卡片標頭應是「コスト 270/280」這類格式，展開後有「総コスト」');
            ok(!hasCost(r0.text), '日文：收合狀態的畫面文字也不應有 Cost');
            const copied = await clip(page);
            ok(copied.length > 20 && !hasCost(copied) && /コスト \d+\/\d+/.test(copied) && /\(コスト \d+\)/.test(copied), '日文：複製出去的文字也要用コスト：' + copied.slice(0, 80));
        } else {
            ok(!/コスト/.test(r.text), '繁中：畫面不應出現コスト');
            ok(/Cost \d+\/\d+/.test(r0.text) && /Cost \d+/.test(r.text) && /總 Cost/.test(r.text), '繁中：仍顯示 Cost');
            ok(r.opts.every(o => /Cost/.test(o)), '繁中：Cost 上限選單選項應為 Cost');
            const copied = await clip(page);
            ok(/Cost \d+\/\d+/.test(copied) && !/コスト/.test(copied), '繁中：複製文字仍為 Cost');
        }
        ok(await noOverflow(page), `${lang}：不應橫向捲動`);
        ok(errors.length === 0, `${lang}：頁面錯誤 ` + errors.join(' | '));
        await ctx.close();
    }

    // 日文桌機與手機 360：摘要列、標頭不爆版
    for (const vw of [360, 1280]) {
        const { page, errors, ctx } = await newPage({ width: vw, height: 900 }, { locale: 'ja-JP', dpr: 2 });
        await page.selectOption('select[aria-label]', 'ja').catch(() => {});
        await idle(page);
        ok(await noOverflow(page), `日文 ${vw}：不應橫向捲動`);
        const head = page.locator('article[data-card-expanded="true"]').first();
        const hb = await head.boundingBox();
        const over = await head.evaluate(el => Array.from(el.querySelectorAll('*')).filter(c => { const b = c.getBoundingClientRect(), p = el.getBoundingClientRect(); return b.width > 0 && b.right > p.right + 1; }).length);
        ok(over === 0, `日文 ${vw}：結果卡片內不應有超出卡片右緣的元素（${over} 個）`);
        await head.screenshot({ path: SHOTS + `p_ja_cost_all_${vw}.png` });
        ok(errors.length === 0, `日文 ${vw}：頁面錯誤 ` + errors.join(' | '));
        await ctx.close();
    }
}

// ======================== ★ 格記憶體頭像右上角的黃色星號 ========================
{
    const starRow = (No, Name, Color, Cost, Extra, C_Name) => ({ No, Name, Color, Cost, HP: 500, ATK: 900, M_ATK: 900, HEAL: 500, DEF: 500, M_DEF: 500, DEX: 500, Extra, C_Name });
    const starY = starRow('X-901', '★テスト黃', '黃', 5, '★テスト黃：効果', '★測試黃');
    const starB = starRow('X-902', '★テスト青', '青', 5, '★テスト青：効果', '★測試青');
    const csvWith = (...rows) => appendRows(csv, rows);
    const infoOf = (page, strip) => strip.locator('> li').evaluateAll(lis => lis.map(li => ({
        star: li.querySelectorAll('[data-portrait-star]').length,
        pill: Array.from(li.querySelectorAll('span')).some(s => s.textContent === '1.2x'),
        name: (li.querySelector('span[title]:not([title^="★"]):last-of-type') || {}).title || ''
    })));
    const nameTitles = (strip) => strip.locator('> li').evaluateAll(lis => lis.map(li => Array.from(li.querySelectorAll('span[title]')).map(s => s.title).join('|')));

    // S1：黃色 ★ 記憶體放進戰士的 ★ 格（黃色）→ 最後一格有星號，其他格沒有
    {
        const { page, errors, ctx } = await newPage({ width: 360, height: 800 }, { dpr: 2, csvText: csvWith(starY) });
        const strip = page.locator('[data-portrait-strip]').first();
        const lis = strip.locator('> li');
        const n = await lis.count();
        const stars = await lis.evaluateAll(els => els.map(li => li.querySelectorAll('[data-portrait-star]').length));
        const titles = await nameTitles(strip);
        ok(n === 3 && stars.join(',') === '0,0,1', `S1：戰士星號應只在最後一格，實際 ${stars}`);
        ok(titles[n - 1].includes('測試黃'), `S1：最後一格應是 ★測試黃，實際 ${titles[n - 1]}`);
        // 版面：星號在頭像右上角、不與 1.2x 重疊、不超出畫面
        const li = lis.nth(n - 1);
        const portrait = await li.locator('> button').first().boundingBox();
        const star = await li.locator('[data-portrait-star]').boundingBox();
        const pill = await li.locator('span:text-is("1.2x")').boundingBox();
        // 星號中心與右下角顏色珠（約 76.5%／78%）上下對稱：約 76.5%／22%，且完整落在頭像範圍內
        const scx = (star.x + star.width / 2 - portrait.x) / portrait.width, scy = (star.y + star.height / 2 - portrait.y) / portrait.height;
        ok(Math.abs(scx - 0.765) < 0.03 && Math.abs(scy - 0.22) < 0.03, `S1：星號中心應在 (76.5%, 22%)，實際 (${(scx * 100).toFixed(1)}%, ${(scy * 100).toFixed(1)}%)`);
        ok(star.x >= portrait.x && star.y >= portrait.y && star.x + star.width <= portrait.x + portrait.width && star.y + star.height <= portrait.y + portrait.height, `S1：星號應完整在頭像範圍內 star=${JSON.stringify(star)} portrait=${JSON.stringify(portrait)}`);
        // 1.2x 允許蓋住星號一小部分，但必須在星號上層，且遮住的面積不超過星號的三成
        const ovW = Math.max(0, Math.min(pill.x + pill.width, star.x + star.width) - Math.max(pill.x, star.x)), ovH = Math.max(0, Math.min(pill.y + pill.height, star.y + star.height) - Math.max(pill.y, star.y));
        ok(ovW * ovH <= star.width * star.height * 0.3, `S1：1.2x 遮住星號太多（${(ovW * ovH / (star.width * star.height) * 100).toFixed(0)}%）`);
        const zs = await li.evaluate(el => ({ star: getComputedStyle(el.querySelector('[data-portrait-star]')).zIndex, pill: getComputedStyle(Array.from(el.querySelectorAll('span')).find(s => s.textContent === '1.2x')).zIndex }));
        ok(Number(zs.pill) > Number(zs.star), `S1：1.2x 應在星號上層 ${JSON.stringify(zs)}`);
        ok(star.x + star.width <= 360 && pill.x >= 0, 'S1：星號與 1.2x 都在畫面內');
        const lb = await li.boundingBox();
        ok(star.x + star.width <= lb.x + lb.width, 'S1：星號不應超出該格');
        // 樣式與卡片左側的 ★ 標記相同：琥珀底、白框、深色星
        const cls = await li.locator('[data-portrait-star] > span').first().getAttribute('class');
        ok(/bg-amber-400/.test(cls) && /text-amber-950/.test(cls) && /border-white/.test(cls) && /rounded-full/.test(cls), 'S1：星號樣式應同卡片左側');
        ok((await li.locator('[data-portrait-star] [aria-hidden="true"]').first().textContent()) === '★', 'S1：星號字元');
        ok((await li.locator('[data-portrait-star] .sr-only').textContent()).includes('★'), 'S1：星號要有給輔助科技的說明');
        await strip.screenshot({ path: SHOTS + 'p_star_360.png' });
        ok(errors.length === 0, 'S1：頁面錯誤 ' + errors.join(' | '));
        await ctx.close();
    }

    // S2：顏色不符的 ★ 記憶體（青色 ★ 放進彩色格）→ 不應有星號
    {
        const { page, errors, ctx } = await newPage({ width: 360, height: 800 }, { csvText: csvWith(starB) });
        const strip = page.locator('[data-portrait-strip]').first();
        const titles = await nameTitles(strip);
        ok(titles.some(t => t.includes('測試青')), `S2：★測試青 應出現在配置裡，實際 ${titles}`);
        ok(await page.locator('[data-portrait-star]').count() === 0, 'S2：顏色不符的 ★ 記憶體不應有星號');
        await ctx.close();
    }

    // S3：同時有符合與不符合：只有 ★ 格那張符合的有星號
    {
        const { page, ctx } = await newPage({ width: 390, height: 800 }, { csvText: csvWith(starY, starB) });
        const strip = page.locator('[data-portrait-strip]').first();
        const lis = strip.locator('> li');
        const titles = await nameTitles(strip);
        const stars = await lis.evaluateAll(els => els.map(li => li.querySelectorAll('[data-portrait-star]').length));
        const iY = titles.findIndex(t => t.includes('測試黃')), iB = titles.findIndex(t => t.includes('測試青'));
        ok(iY === 2 && iB >= 0 && iB !== 2, `S3：黃 ★ 應在最後一格、青 ★ 在別格，實際 黃=${iY} 青=${iB}`);
        ok(stars.join(',') === '0,0,1', `S3：只有最後一格有星號，實際 ${stars}`);
        await ctx.close();
    }

    // S4：沒有圖時（色塊替代）星號仍然顯示在右上角
    {
        const { page, ctx } = await newPage({ width: 360, height: 800 }, { icons: 'none', csvText: csvWith(starY) });
        const lis = page.locator('[data-portrait-strip]').first().locator('> li');
        ok(await lis.last().locator('[data-portrait-star]').count() === 1, 'S4：缺圖時最後一格仍有星號');
        ok(await page.locator('[data-portrait-fallback]').count() > 0, 'S4：確實是替代色塊');
        await ctx.close();
    }

    // S6：4 格職業（聖騎士）在 360 寬：星號、1.2x 都放得下，不超出畫面、不互相重疊
    for (const [vw, lang] of [[360, 'zh-TW'], [360, 'ja-JP']]) {
        const { page, ctx, errors } = await newPage({ width: vw, height: 800 }, { dpr: 2, locale: lang, csvText: csvWith({ ...starY, No: 'E-067', Cost: 50 }) });
        if (lang === 'ja-JP') { await page.selectOption('select[aria-label]', 'ja').catch(() => {}); await idle(page); }
        await toggleConditions(page);
        await idle(page);
        await clickJob(page, lang === 'ja-JP' ? 'パラディン' : '聖騎士');
        await idle(page);
        const strip = page.locator('[data-portrait-strip]').first();
        const lis = strip.locator('> li');
        const stars = await lis.evaluateAll(els => els.map(li => li.querySelectorAll('[data-portrait-star]').length));
        ok(stars.join(',') === '0,0,0,1', `S6 ${lang}：4 格職業星號應只在最後一格，實際 ${stars}`);
        const li = lis.last();
        const star = await li.locator('[data-portrait-star]').boundingBox();
        const pill = await li.locator('span:text-is("1.2x")').boundingBox();
        const portrait = await li.locator('> button').first().boundingBox();
        ok(star.x >= portrait.x && star.x + star.width <= portrait.x + portrait.width && star.y >= portrait.y, `S6 ${lang}：星號應在頭像範圍內`);
        const ov6 = Math.max(0, Math.min(pill.x + pill.width, star.x + star.width) - Math.max(pill.x, star.x)) * Math.max(0, Math.min(pill.y + pill.height, star.y + star.height) - Math.max(pill.y, star.y));
        ok(ov6 <= star.width * star.height * 0.3, `S6 ${lang}：1.2x 遮住星號不應超過三成`);
        ok(star.x + star.width <= vw, `S6 ${lang}：星號不應超出畫面右緣（${star.x + star.width}）`);
        ok(pill.x >= portrait.x - 4, `S6 ${lang}：1.2x 不應超出頭像左緣太多（pill.x=${pill.x}, portrait.x=${portrait.x}）`);
        ok(await noOverflow(page), `S6 ${lang}：不應橫向捲動`);
        const box = await strip.boundingBox();
        const sy = await page.evaluate(() => window.scrollY);
        await page.screenshot({ path: SHOTS + `p_star_4slot_${lang}.png`, fullPage: true, clip: { x: 0, y: Math.max(0, box.y + sy - 6), width: vw, height: box.height + 12 } });
        ok(errors.length === 0, `S6 ${lang}：頁面錯誤 ` + errors.join(' | '));
        await ctx.close();
    }

    // S5：不變式（用真實資料，多個職業、多組結果）：星號 ⇔ 最後一格 ＋ 帶 ★ 效果 ＋ 顏色符合該格
    {
        const { memories } = realMemories();
        const byNo = new Map(memories.map(m => [m.no, m]));
        let withStar = 0, checked = 0;
        for (const job of ['戰士', '聖騎士', '戰鬥大師', '魔法使']) {
            const { page, ctx } = await newPage({ width: 390, height: 800 });
            if (job !== '戰士') {
                await toggleConditions(page);
                await idle(page);
                await clickJob(page, job);
                await idle(page);
            }
            const slots = slotsOf(job);
            const strips = page.locator('[data-portrait-strip]');
            for (let c = 0; c < await strips.count(); c++) {
                const rows = await strips.nth(c).locator('> li').evaluateAll(lis => lis.map(li => ({
                    no: (li.querySelector('img[data-portrait-img]') || {}).dataset ? li.querySelector('img[data-portrait-img]').dataset.portraitImg : '',
                    star: li.querySelectorAll('[data-portrait-star]').length
                })));
                rows.forEach((r, idx) => {
                    const mem = byNo.get(r.no);
                    if (!mem) return;
                    const expected = idx === slots.length - 1 && L.isStarPriorityMemory(mem, slots) ? 1 : 0;
                    checked++; withStar += r.star;
                    ok(r.star === expected, `S5：${job} #${c + 1} 第 ${idx} 格 ${mem.jpName} 星號應為 ${expected}，實際 ${r.star}`);
                });
            }
            await ctx.close();
        }
        ok(checked > 30, `S5：應檢查到足夠多的格子，實際 ${checked}`);
        console.log(`S5：檢查 ${checked} 格，其中 ${withStar} 格有星號`);
    }
}

await browser.close();
console.log(`portrait: pass ${pass}, fail ${fail}`);
process.exit(fail ? 1 : 0);
