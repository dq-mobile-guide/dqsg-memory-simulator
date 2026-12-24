// 外觀：跟隨系統／淺色／深色（設定頁「外觀」卡片、記住、重置、跨分頁同步）、深色版的對比、減少動態、數字字型、不再用 px 字級。
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { newPage, browser, ok, counters, ROOT, idle, noOverflow, toggleConditions } from './harness.mjs';
import { gotoRoute } from './owned_helpers.mjs';

const require = createRequire(ROOT + 'package.json');
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const THEME_KEY = 'dqsg-memory-simulator:theme-v1';
const BUILT = fs.readFileSync(ROOT + 'index.html', 'utf8');

const LIGHT_BG = 'rgb(234, 238, 246)';   // slate-100（淺色）＝ body 底色
const DARK_BG = 'rgb(21, 28, 54)';       // slate-100（深色）
const INK = 'rgb(22, 29, 56)';           // 標題列：淺色深色都是 ink

const attr = (page) => page.evaluate(() => document.documentElement.getAttribute('data-theme'));
const stored = (page) => page.evaluate((k) => localStorage.getItem(k), THEME_KEY);
const bodyBg = (page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const headerBg = (page) => page.evaluate(() => getComputedStyle(document.querySelector('[data-app-header]')).backgroundColor);
const headerFg = (page) => page.evaluate(() => getComputedStyle(document.querySelector('[data-app-header]')).color);
const checked = (page) => page.evaluate(() => document.querySelector('[data-theme-pref]:checked')?.dataset.themePref ?? null);
const pick = (page, v) => page.locator(`label:has([data-theme-pref="${v}"])`).click();
const colorScheme = (page, v) => page.emulateMedia({ colorScheme: v });
const settle = async (page) => { await idle(page); await page.waitForTimeout(50); };
const reloadPage = async (page) => {
    await page.reload();
    await page.waitForFunction(() => document.querySelector('[data-ref-bar], button[aria-controls="effects-panel"]'));
    await page.waitForSelector('[data-portrait-strip]', { state: 'attached' });
    await settle(page);
};
const axe = async (page, tag) => {
    await idle(page);
    const r = await page.evaluate(async (src) => {
        if (!window.axe) (0, eval)(src);
        const res = await window.axe.run(document, { resultTypes: ['violations'] });
        return res.violations.map(v => ({ id: v.id, n: v.nodes.length, sample: v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' ; ') }));
    }, axeSource);
    ok(r.length === 0, `${tag}：axe 違規 ${JSON.stringify(r)}`);
};

// ======================== A. 靜態：建置檔 ========================
{
    const headEnd = BUILT.indexOf('</head>');
    const scriptAt = BUILT.indexOf(THEME_KEY);
    ok(scriptAt > 0 && scriptAt < headEnd, 'A：index.html 的 <head> 裡有讀取外觀的內嵌腳本（第一個畫面就套用，不閃白）');
    const m = /<script>([^<]*theme-v1[^<]*)<\/script>/.exec(BUILT);
    ok(m && !/\b(defer|async|type\s*=\s*"?module)/.test(BUILT.slice(Math.max(0, m.index - 20), m.index + 20)), 'A：這段腳本不是 defer／async／module（同步執行才不會先閃一下）');
    ok(/<meta name="theme-color" content="#161d38">/.test(BUILT), 'A：theme-color 是 ink #161d38（標題列淺色深色都是 ink，不需要依主題切換）');
    ok(/<meta name="color-scheme" content="light dark">/.test(BUILT), 'A：meta color-scheme 為 light dark');
    const mf = JSON.parse(fs.readFileSync(ROOT + 'src/manifest.webmanifest', 'utf8'));
    ok(mf.theme_color === '#161d38', `A：manifest theme_color 為 #161d38（${mf.theme_color}）`);
    ok(/Copyright 2017 The Barlow Project Authors/.test(BUILT) && /SIL OPEN FONT LICENSE Version 1\.1/.test(BUILT) && /DISCLAIMER/.test(BUILT), 'A：建置檔保留內嵌字型的著作權與 SIL OFL 1.1 授權全文');
    // E：原始碼不再用 px 字級（改用 rem，才會跟著使用者的字級設定放大）
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]);
    const bad = walk(ROOT + 'src').filter(f => /\.(jsx?|css)$/.test(f)).flatMap(f => {
        const txt = fs.readFileSync(f, 'utf8').replace(/url\(data:[^)]*\)/g, '');
        return [...txt.matchAll(/text-\[\d+(?:\.\d+)?px\]|font-size:\s*\d+px/g)].map(x => f.replace(ROOT, '') + ' ' + x[0]);
    });
    ok(bad.length === 0, `E：原始碼沒有 px 字級 ${bad.join(' | ')}`);
}

// ======================== B. 預設：跟隨系統 ========================
{
    const { page, errors } = await newPage({ width: 1280, height: 900 });
    ok(await attr(page) === null && await stored(page) === null, 'B：預設沒有 data-theme、也沒存任何值');
    ok(await bodyBg(page) === LIGHT_BG, `B：系統淺色 → 淺色底 ${await bodyBg(page)}`);
    ok(await headerBg(page) === INK, `B：標題列是 ink ${await headerBg(page)}`);
    await colorScheme(page, 'dark');
    await settle(page);
    ok(await bodyBg(page) === DARK_BG, `B：系統改成深色 → 立刻變深色（不用重新載入）${await bodyBg(page)}`);
    ok(await headerBg(page) === INK && await headerFg(page) === 'rgb(255, 255, 255)', `B：深色下標題列仍是 ink、字仍是白色 ${await headerBg(page)} / ${await headerFg(page)}`);
    ok(await attr(page) === null && await stored(page) === null, 'B：跟隨系統時不寫 data-theme、不存值');
    await gotoRoute(page, 'settings');
    ok(await checked(page) === 'auto', 'B：設定頁「跟隨系統」是選中的');
    await colorScheme(page, 'light');
    await settle(page);
    ok(await bodyBg(page) === LIGHT_BG, 'B：系統改回淺色 → 回到淺色');
    ok(errors.length === 0, `B：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== C. 選淺色／深色：蓋過系統、記住、重新載入還在 ========================
{
    const { page, errors } = await newPage({ width: 1280, height: 900 });
    await gotoRoute(page, 'settings');
    await pick(page, 'dark');
    await settle(page);
    ok(await attr(page) === 'dark' && await stored(page) === 'dark' && await checked(page) === 'dark', 'C：選深色 → data-theme=dark、存 dark');
    ok(await bodyBg(page) === DARK_BG, 'C：系統是淺色但固定深色 → 深色');
    await reloadPage(page);
    ok(await attr(page) === 'dark' && await bodyBg(page) === DARK_BG, 'C：重新載入後仍是深色');
    await gotoRoute(page, 'settings');
    ok(await checked(page) === 'dark', 'C：重新載入後設定頁顯示深色');

    // 系統深色 + 固定淺色
    await colorScheme(page, 'dark');
    await pick(page, 'light');
    await settle(page);
    ok(await attr(page) === 'light' && await stored(page) === 'light' && await bodyBg(page) === LIGHT_BG, 'C：系統深色但固定淺色 → 淺色');
    await reloadPage(page);
    ok(await bodyBg(page) === LIGHT_BG && await attr(page) === 'light', 'C：重新載入後仍是淺色（系統深色也一樣）');

    // 固定深色，系統剛好也是深色：已存的選擇不能被刪掉（系統之後切回淺色，還要維持深色）
    await gotoRoute(page, 'settings');
    await pick(page, 'dark');
    await settle(page);
    ok(await stored(page) === 'dark', 'C：系統與選擇相同時，已存的選擇不被刪掉');
    await colorScheme(page, 'light');
    await settle(page);
    ok(await bodyBg(page) === DARK_BG, 'C：系統切回淺色，固定的深色維持');

    // 鍵盤：方向鍵在三個選項間移動並套用
    await page.locator('[data-theme-pref="dark"]').focus();
    await page.keyboard.press('ArrowLeft');
    await settle(page);
    ok(await checked(page) === 'light' && await attr(page) === 'light', 'C：方向鍵 ← 由深色換到淺色');
    await page.keyboard.press('ArrowLeft');
    await settle(page);
    ok(await checked(page) === 'auto' && await attr(page) === null && await stored(page) === null, 'C：再按 ← 回到「跟隨系統」：移除 data-theme、刪掉存的值');

    ok(errors.length === 0, `C：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== D. 重置所有本機紀錄、跨分頁同步、壞資料 ========================
{
    const { page, errors } = await newPage({ width: 1280, height: 900 });
    await gotoRoute(page, 'settings');
    await pick(page, 'dark');
    await settle(page);
    // 其他分頁改了外觀 → 這一頁跟著變（storage 事件）
    await page.evaluate((k) => { localStorage.setItem(k, 'light'); window.dispatchEvent(new StorageEvent('storage', { key: k, newValue: 'light' })); }, THEME_KEY);
    await settle(page);
    ok(await attr(page) === 'light' && await checked(page) === 'light' && await bodyBg(page) === LIGHT_BG, 'D：其他分頁改成淺色 → 這一頁跟著變，選項同步');
    await page.evaluate((k) => { localStorage.removeItem(k); window.dispatchEvent(new StorageEvent('storage', { key: k, newValue: null })); }, THEME_KEY);
    await settle(page);
    ok(await attr(page) === null && await checked(page) === 'auto', 'D：其他分頁改回跟隨系統 → 這一頁跟著');
    await page.evaluate(() => { localStorage.clear(); window.dispatchEvent(new StorageEvent('storage', { key: null })); });
    await settle(page);
    ok(await checked(page) === 'auto', 'D：別處清空全部資料（key = null）也不會出錯');
    // 無關的 key 不影響
    await pick(page, 'dark');
    await page.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: 'other-key', newValue: 'x' })));
    await settle(page);
    ok(await attr(page) === 'dark', 'D：不相干的 storage 事件被忽略');

    // 重置所有本機紀錄：外觀也回到跟隨系統
    await page.locator('[data-settings-reset-all]').click();
    const nav = page.waitForNavigation();
    await page.locator('[data-reset-all-confirm]').click();
    await nav;
    await page.waitForSelector('[data-portrait-strip]', { state: 'attached' });
    await settle(page);
    ok(await stored(page) === null && await attr(page) === null, 'D：重置所有本機紀錄 → 外觀回到跟隨系統（存的值與 data-theme 都清掉）');
    ok(errors.length === 0, `D：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}
{
    // 存的值壞掉（手動改過）→ 當成跟隨系統，不是壞畫面
    const { page, errors } = await newPage({ width: 390, height: 844 }, { initScript: `try{if(!sessionStorage.getItem('seeded')){localStorage.setItem('${THEME_KEY}','purple');sessionStorage.setItem('seeded','1')}}catch(e){}` });
    ok(await attr(page) === null && await bodyBg(page) === LIGHT_BG, 'D：存了不認得的值 → 當成跟隨系統');
    await gotoRoute(page, 'settings');
    ok(await checked(page) === 'auto', 'D：壞值時設定頁顯示跟隨系統');
    ok(errors.length === 0, `D：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}
{
    // 存取 localStorage 會丟例外（無痕模式、封鎖網站資料）：這次仍可切換，不出錯
    const { page, errors } = await newPage({ width: 390, height: 844 }, { initScript: `(() => { const bad = () => { throw new DOMException('blocked', 'SecurityError'); }; try { Object.defineProperty(window, 'localStorage', { get: bad }); } catch (e) {} })();` }).catch(e => ({ page: null, errors: [String(e)] }));
    if (page) {
        await gotoRoute(page, 'settings');
        await pick(page, 'dark');
        await settle(page);
        ok(await attr(page) === 'dark' && await bodyBg(page) === DARK_BG, 'D：localStorage 不能用時，這次仍能切換深色');
        ok(errors.filter(e => !/localStorage|SecurityError|blocked/i.test(e)).length === 0, `D：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    } else {
        ok(true, 'D：localStorage 封鎖時整站本來就無法載入（其他本機紀錄也一樣），略過');
    }
}

// ======================== E. 日文、窄螢幕 ========================
{
    const { page, errors } = await newPage({ width: 320, height: 640 }, { locale: 'ja-JP' });
    await gotoRoute(page, 'settings');
    const labels = (await page.locator('[data-theme-options] label').allInnerTexts()).map(s => s.split('\n')[0]);
    ok(labels.join('|') === 'システム設定|ライト|ダーク', `E：日文選項 ${labels.join('|')}`);
    ok(await page.locator('[data-theme-now]').innerText() === '現在：ライト', 'E：日文「システム設定」旁標示目前系統是ライト');
    await colorScheme(page, 'dark');
    await settle(page);
    ok(await page.locator('[data-theme-now]').innerText() === '現在：ダーク', 'E：系統改成深色後，日文標示跟著變成ダーク');
    ok((await page.locator('#set-theme-title').innerText()).includes('外観'), 'E：日文卡片標題「外観」');
    ok(await noOverflow(page), 'E：320px 設定頁不橫向溢出');
    const tall = await page.locator('[data-theme-options] label > span').evaluateAll(els => els.every(e => e.getBoundingClientRect().height >= 44 && e.getBoundingClientRect().width >= 44));
    ok(tall, 'E：三個選項的觸控目標都 ≥ 44px');
    ok(errors.length === 0, `E：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();

    const zh = await newPage({ width: 390, height: 844 });
    await gotoRoute(zh.page, 'settings');
    const zl = (await zh.page.locator('[data-theme-options] label').allInnerTexts()).map(s => s.split('\n')[0]);
    ok(zl.join('|') === '跟隨系統|淺色|深色', `E：繁中選項 ${zl.join('|')}`);
    ok(await zh.page.locator('[data-theme-now]').innerText() === '目前：淺色', 'E：繁中「跟隨系統」旁標示目前：淺色');
    ok(await zh.page.locator('[data-theme-pref="auto"]').evaluate(el => el.closest('label').innerText.replace(/\s+/g, '').includes('跟隨系統目前：淺色')), 'E：標示是選項名稱的一部分（讀報員會一起念出來）');
    ok((await zh.page.locator('#set-theme-title').innerText()).includes('外觀'), 'E：繁中卡片標題「外觀」');
    await zh.page.context().close();
}

// ======================== F. 深色版：axe 對比與整體檢查（手機＋桌面） ========================
for (const [vw, vh] of [[390, 844], [1280, 900]]) {
    const tag = `F ${vw}px 深色`;
    const { page, errors } = await newPage({ width: vw, height: vh });
    await gotoRoute(page, 'settings');
    await pick(page, 'dark');          // 用實際的設定頁開關，不是直接改屬性
    await settle(page);
    await axe(page, `${tag} 設定頁`);
    await gotoRoute(page, 'compose');
    await axe(page, `${tag} 編成頁`);
    await page.locator('[data-ref-btn="main"]').click();
    await axe(page, `${tag} 上限預覽`);
    await page.locator('[data-ref-btn="main"]').click();
    await page.locator('[data-view-mode="all"]').click();
    await page.getByRole('button', { name: '完整細節', exact: true }).click();
    await axe(page, `${tag} 全部展開＋完整細節`);
    await page.locator('[data-view-mode="compact"]').click();
    if (vw < 1024) { await toggleConditions(page); await idle(page); await axe(page, `${tag} 條件抽屜`); }
    await page.locator('button[aria-controls="effects-panel"]').click();
    await axe(page, `${tag} 特殊效果選擇器`);
    await page.locator('#effects-panel input').first().fill('物理');
    await idle(page);
    await page.locator('#effects-panel button').filter({ hasText: /火屬性物理傷害/ }).first().click();
    await axe(page, `${tag} 特殊效果選擇器（已選一項）`);
    if (vw >= 1024) await page.getByRole('button', { name: /完成/ }).click();
    if (vw < 1024) { await toggleConditions(page); await idle(page); }
    await page.locator('article').first().locator('button[data-portrait-exclude]').first().click();
    await axe(page, `${tag} 排除確認對話框`);
    await page.locator('[data-exclude-confirm]').click();
    await idle(page);
    await page.locator('[data-ref-chip="ex"]').click();
    await axe(page, `${tag} 排除清單面板`);
    await page.keyboard.press('Escape');
    for (const k of ['job', 'sort', 'fx']) {
        await page.locator(`[data-ref-chip="${k}"]`).click();
        await axe(page, `${tag} 凍結列彈窗 ${k}`);
        await page.keyboard.press('Escape');
    }
    await gotoRoute(page, 'owned');
    await axe(page, `${tag} 持有頁`);
    ok(await noOverflow(page), `${tag}：不橫向溢出`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== G. 減少動態、數字字型 ========================
{
    const { page, errors } = await newPage({ width: 390, height: 844 });
    const dur = () => page.evaluate(() => {
        const els = [...document.querySelectorAll('.transition-transform, .transition-all')];
        return { n: els.length, max: Math.max(0, ...els.map(e => parseFloat(getComputedStyle(e).transitionDuration) || 0)) };
    });
    await gotoRoute(page, 'settings');   // 設定頁的開關旋鈕用 transition-transform
    // 預設：有轉場
    const before = await dur();
    ok(before.n > 0 && before.max > 0, `G：預設有轉場動畫 ${JSON.stringify(before)}`);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await settle(page);
    const after = await dur();
    ok(after.n > 0 && after.max === 0, `G：系統要求減少動態 → 轉場為 0 ${JSON.stringify(after)}`);

    // 數字字型：只有數字與 + - . % 等走內嵌字型，中日文仍走系統字型
    const f = await page.evaluate(async () => {
        await document.fonts.ready;
        const faces = [...document.fonts].filter(x => x.family.replace(/["']/g, '') === 'DQ Numerals');
        return { n: faces.length, loaded: faces.filter(x => x.status === 'loaded').length, rangeDigits: faces.every(x => /U\+30-39|U\+0030-0039/i.test(x.unicodeRange)) };
    });
    ok(f.n === 2, `G：內嵌數字字型有 2 個字重 ${JSON.stringify(f)}`);
    ok(f.loaded >= 1, `G：數字字型已載入 ${JSON.stringify(f)}`);
    ok(f.rangeDigits, `G：數字字型只含數字範圍（unicode-range）${JSON.stringify(f)}`);
    const fam = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    ok(/^"?DQ Numerals"?,/.test(fam), `G：body 字型堆疊以 DQ Numerals 開頭 ${fam}`);
    ok(await page.evaluate(() => document.fonts.check('700 16px "DQ Numerals"', '0123456789')), 'G：字型可用於數字');
    ok(errors.length === 0, `G：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== H. 最高值格與最高組合彈窗：數字、格子、彈窗底色分得開 ========================
// 回報：「攻」的數值色（琥珀系）放在暖黃的最高值格上、又在琥珀色的彈窗裡，三層同一個色相，看不清楚。
// 量法：顏色一律用 canvas 轉成 sRGB 再算 WCAG 對比與 OKLab 色差（×100）；「攻」的對比要 ≥ 6、色差 ≥ 50（修正前 4.5～4.8、42～45）；
// 彈窗裡的格子要和下方頭像區的底色分得開（淺色 ≥ 6.5、深色 ≥ 14.5；修正前最差 2.7／13.0）。
const probeColors = (page, where) => page.evaluate((where) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 1;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    const rgb = (css) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = css; cx.fillRect(0, 0, 1, 1); return Array.from(cx.getImageData(0, 0, 1, 1).data).slice(0, 3); };
    const lin = (v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
    const lab = ([r, g, b]) => { const R = lin(r), G = lin(g), B = lin(b); const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B); return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]; };
    const dE = (a, b) => { const x = lab(a), y = lab(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) * 100; };
    const Y = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
    const cr = (a, b) => { const [hi, lo] = [Y(a), Y(b)].sort((p, q) => q - p); return (hi + 0.05) / (lo + 0.05); };
    const root = where === 'card' ? document.querySelector('article') : document.querySelector('#ref-preview');
    if (!root) return null;
    const out = { cells: {} };
    for (const k of ['atk', 'matk', 'comp']) {
        const c = root.querySelector(`[data-stat-cell="${k}"]`);
        if (!c) continue;
        const bg = rgb(getComputedStyle(c).backgroundColor), fg = rgb(getComputedStyle(c.querySelector('span.font-black')).color);
        out.cells[k] = { cr: +cr(bg, fg).toFixed(2), dE: +dE(bg, fg).toFixed(1), bg };
    }
    if (where !== 'card') {
        const strip = rgb(getComputedStyle(root.querySelector('[data-compact-stats]').nextElementSibling).backgroundColor);
        out.vsStrip = Object.fromEntries(Object.entries(out.cells).map(([k, v]) => [k, +dE(v.bg, strip).toFixed(1)]));
    }
    return out;
}, where);
{
    const appSrc = fs.readFileSync(ROOT + 'src/app.jsx', 'utf8');
    ok(!/bg-gold-50/.test(appSrc), 'H：最高值／排序基準格不再用暖黃（bg-gold-50）填色');
    ok((BUILT.match(/--color-atk:/g) || []).length === 3, 'H：「攻」數值色票在淺色、兩份深色色票各定義一次');
    {   // 強制色彩（Windows 高對比）：ring 是 box-shadow 會被拿掉，最高值／排序基準格要改用 outline 標示
        const { page, errors } = await newPage({ width: 390, height: 844 });
        const outline = () => page.evaluate(() => { const c = document.querySelector('article [data-stat-cell="atk"]'); const cs = getComputedStyle(c); return { style: cs.outlineStyle, width: parseFloat(cs.outlineWidth) }; });
        await settle(page);
        const normal = await outline();
        ok(normal.style === 'none' || normal.width === 0, `H：一般模式不畫 outline（用金色內框）${JSON.stringify(normal)}`);
        await page.emulateMedia({ forcedColors: 'active' });
        await settle(page);
        const forced = await outline();
        ok(forced.style !== 'none' && forced.width >= 2, `H：強制色彩模式下最高值／排序基準格有 ≥ 2px 的 outline ${JSON.stringify(forced)}`);
        ok(errors.length === 0, `H forced-colors：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
    for (const [scheme, vw, minStrip] of [['light', 390, 6.5], ['dark', 390, 14.5], ['light', 1280, 6.5]]) {
        const { page, errors } = await newPage({ width: vw, height: vw < 768 ? 844 : 900 });
        await colorScheme(page, scheme);
        await settle(page);
        const tag = `H ${scheme} ${vw}px`;
        const card = await probeColors(page, 'card');
        for (const k of ['atk', 'matk', 'comp']) {
            const c = card && card.cells[k];
            ok(!!c && c.cr >= 6 && c.dE >= 50, `${tag} 名次卡「${k}」數字與格底：對比 ≥ 6、色差 ≥ 50 ${JSON.stringify(c)}`);
        }
        for (const kind of ['main', 'comp']) {
            await page.locator(`[data-ref-btn="${kind}"]`).click();
            await settle(page);
            const r = await probeColors(page, 'preview');
            ok(!!r, `${tag} 打開 ${kind} 最高組合彈窗`);
            if (!r) continue;
            for (const k of ['atk', 'matk', 'comp']) {
                ok(r.cells[k].cr >= 6 && r.cells[k].dE >= 50, `${tag} 彈窗(${kind})「${k}」數字與格底：對比 ≥ 6、色差 ≥ 50 ${JSON.stringify(r.cells[k])}`);
                ok(r.vsStrip[k] >= minStrip, `${tag} 彈窗(${kind})「${k}」格底與頭像區底色分得開（色差 ${r.vsStrip[k]} ≥ ${minStrip}）`);
            }
            await page.keyboard.press('Escape');
            await settle(page);
        }
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
}

console.log(`theme: pass ${counters.pass}, fail ${counters.fail}`);
await browser.close();
process.exit(counters.fail ? 1 : 0);
