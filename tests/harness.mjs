// 瀏覽器測試共用：以 Playwright 載入建置後的 index.html（攔截網路請求，頁面網址、CSV、頭像都由本機提供）。
import fs from 'node:fs';
import { chromium } from 'playwright';
import { L } from './load.mjs';
import { trackTimers } from './idle.mjs';
export { idle } from './idle.mjs';

export const ROOT = new URL('..', import.meta.url).pathname;
export const SHOTS = ROOT + 'tests/shots/';
const ICONS = ROOT + 'memory-icons/';
const html = fs.readFileSync(ROOT + 'index.html', 'utf8');
const csv = fs.readFileSync(ROOT + 'tests/fixture.csv', 'utf8');

export const counters = { pass: 0, fail: 0 };
export const ok = (cond, msg) => { if (cond) counters.pass++; else { counters.fail++; console.log('FAIL:', msg); } };

export const browser = await chromium.launch();

export const newPage = async (viewport, { icons = 'all', locale = 'zh-TW', dpr = 1, csvText = csv, initScript = null } = {}) => {
    // Service Worker 會和 page.route 搶請求，一般測試一律封鎖；離線／快取行為由 tests/pwa.mjs 專門測
    const ctx = await browser.newContext({ viewport, locale, deviceScaleFactor: dpr, serviceWorkers: 'block' });
    await ctx.addInitScript(trackTimers);
    // 新版 Chromium（這個環境的 158）在安全環境（https 頁面）本身就有 Navigator.prototype.install（Web Install API），
    // 而安裝提示的預設情境是「瀏覽器沒有任何安裝功能」，所以先移掉；要測有安裝 API 的情境，由測試自己的 initScript 補上（見 tests/install.mjs）
    await ctx.addInitScript(() => { try { delete Navigator.prototype.install; } catch (e) { /* 沒有就算了 */ } });
    if (initScript) await ctx.addInitScript(initScript);
    let currentCsv = csvText; // 測試可用 setCsv 換掉之後的重新載入會拿到的試算表內容
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
    await page.route('**/*', (route) => {
        const url = route.request().url();
        const m = /\/memory-icons\/([^/?]+)\.webp/.exec(url);
        if (m) {
            const f = ICONS + m[1] + '.webp';
            if (icons === 'none' || !fs.existsSync(f)) return route.fulfill({ status: 404, body: 'nf' });
            return route.fulfill({ body: fs.readFileSync(f), contentType: 'image/webp' });
        }
        if (url.startsWith('https://dq-mobile-guide.github.io/')) return route.fulfill({ body: html, contentType: 'text/html; charset=utf-8' });
        if (url.startsWith('https://docs.google.com/spreadsheets/')) return route.fulfill({ body: currentCsv, contentType: 'text/csv; charset=utf-8', headers: { 'access-control-allow-origin': '*' } });
        return route.abort();
    });
    await page.goto('https://dq-mobile-guide.github.io/dqsg-memory-simulator/');
    await page.waitForFunction(() => document.querySelector('[data-ref-bar], button[aria-controls="effects-panel"]')); // 手機版的條件面板在抽屜裡（開了才有特殊效果鈕），所以也認凍結列
    await page.waitForSelector('[data-portrait-strip]');
    return { ctx, page, errors, setCsv: (text) => { currentCsv = text; } };
};

export { clickJob, jobPressed } from './job.mjs';

export const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
export const slotsOf = (job) => L.JOB_CATEGORIES.flatMap(c => c.jobs).find(j => j.name === job).slots;
export { L };

export { toggleConditions } from './conditions.mjs';
