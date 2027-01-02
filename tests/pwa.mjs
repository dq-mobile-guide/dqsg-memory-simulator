// PWA 測試：圖示／manifest／頁面標籤的靜態檢查，以及 Service Worker 的實際行為（本機 HTTP 伺服器＋真的 Service Worker）。
//
// Service Worker 自己發出的請求 Playwright 攔不到，所以這裡不用 page.route，而是啟動一個本機伺服器，
// 把 index.html 裡的 Google 試算表網址換成本機網址；「離線」就是讓伺服器直接斷線。
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';
import { deviceOptions } from './device.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FAIL:', msg); } };
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// ======================== A. 靜態檢查 ========================
const indexHtml = read('index.html');
const swText = read('sw.js');
const manifest = JSON.parse(read('manifest.webmanifest'));
const pngSize = (f) => { const b = fs.readFileSync(path.join(ROOT, f)); return b.readUInt32BE(0) === 0x89504e47 ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null; };

ok(manifest.name && manifest.short_name && manifest.lang === 'zh-TW', 'manifest 要有名稱、短名稱、語言');
ok(manifest.display === 'standalone' && manifest.start_url === './' && manifest.scope === './', 'manifest 的 display／start_url／scope');
ok(/^#[0-9a-f]{6}$/i.test(manifest.theme_color) && /^#[0-9a-f]{6}$/i.test(manifest.background_color), 'manifest 顏色格式');
ok(/<meta name="viewport" content="[^"]*viewport-fit=cover/.test(indexHtml), 'viewport 要有 viewport-fit=cover：加到主畫面後才拿得到安全區域，底部分頁列才能讓開手機的上滑條');
ok(/--safe-b:\s*env\(safe-area-inset-bottom/.test(indexHtml) && /display-mode:\s*standalone/.test(indexHtml), '樣式裡有底部安全區域變數，以及 standalone 的最小留白');
const themeMeta = /<meta name="theme-color" content="([^"]+)"/.exec(indexHtml);
ok(themeMeta && themeMeta[1].toLowerCase() === manifest.theme_color.toLowerCase(), `頁面 theme-color（${themeMeta && themeMeta[1]}）要與 manifest（${manifest.theme_color}）一致`);
for (const icon of manifest.icons) {
    const f = icon.src;
    ok(fs.existsSync(path.join(ROOT, f)), `manifest 圖示檔存在：${f}`);
    const size = pngSize(f);
    ok(size && `${size[0]}x${size[1]}` === icon.sizes, `${f} 實際尺寸 ${size} 要等於宣告的 ${icon.sizes}`);
}
ok(manifest.icons.some(i => i.purpose === 'maskable' && i.sizes === '512x512'), '要有 512 可遮罩圖示');
ok(manifest.icons.some(i => i.purpose === 'any' && i.sizes === '192x192') && manifest.icons.some(i => i.purpose === 'any' && i.sizes === '512x512'), '要有 192 與 512 一般圖示');
// 可遮罩圖示不可有透明角（滿版），一般圖示四角要透明（圓角）
{
    const { default: zlib } = await import('node:zlib');
    const alphaAt = (f, x, y) => { // 只支援 Playwright 輸出的 8-bit、非交錯 PNG（RGB 或 RGBA）；RGB 視為完全不透明
        const b = fs.readFileSync(path.join(ROOT, f));
        let off = 8, w = 0, h = 0, colorType = 6; const idat = [];
        while (off < b.length) { const len = b.readUInt32BE(off), type = b.toString('ascii', off + 4, off + 8); if (type === 'IHDR') { w = b.readUInt32BE(off + 8); h = b.readUInt32BE(off + 12); colorType = b[off + 17]; } if (type === 'IDAT') idat.push(b.subarray(off + 8, off + 8 + len)); off += 12 + len; }
        if (colorType !== 6 && colorType !== 2) throw new Error('不支援的 PNG 色彩類型 ' + colorType);
        if (colorType === 2) return 255;
        const raw = zlib.inflateSync(Buffer.concat(idat)); const bpp = 4, stride = w * bpp; const out = Buffer.alloc(h * stride);
        for (let r = 0; r < h; r++) {
            const ft = raw[r * (stride + 1)]; const line = raw.subarray(r * (stride + 1) + 1, (r + 1) * (stride + 1));
            for (let i = 0; i < stride; i++) {
                const a = i >= bpp ? out[r * stride + i - bpp] : 0, up = r ? out[(r - 1) * stride + i] : 0, ul = r && i >= bpp ? out[(r - 1) * stride + i - bpp] : 0;
                const pr = ft === 0 ? 0 : ft === 1 ? a : ft === 2 ? up : ft === 3 ? ((a + up) >> 1) : (() => { const p = a + up - ul, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - ul); return pa <= pb && pa <= pc ? a : pb <= pc ? up : ul; })();
                out[r * stride + i] = (line[i] + pr) & 255;
            }
        }
        return out[y * stride + x * bpp + 3];
    };
    ok(alphaAt('app-icons/icon-maskable-512.png', 0, 0) === 255 && alphaAt('app-icons/icon-maskable-512.png', 511, 511) === 255, '可遮罩圖示的四角必須不透明（滿版）');
    ok(alphaAt('app-icons/apple-touch-icon.png', 0, 0) === 255, 'apple-touch-icon 必須不透明');
    ok(alphaAt('app-icons/icon-512.png', 0, 0) === 0, '一般 512 圖示的四角應透明（圓角）');
}
for (const re of [/<link rel="manifest" href="([^"]+)"/, /<link rel="apple-touch-icon" href="([^"]+)"/, /<link rel="icon" href="([^"]+)" type="image\/svg\+xml"/, /<link rel="icon" href="([^"]+)" type="image\/png"/]) {
    const m = re.exec(indexHtml);
    ok(m && fs.existsSync(path.join(ROOT, m[1])), `頁面連結的檔案存在：${m && m[1]}（${re.source.slice(0, 30)}…）`);
}
// React 已內建：頁面不可再依賴 unpkg 等外部腳本（只允許 AdSense），Service Worker 也不應再處理 CDN
{
    const external = [...indexHtml.matchAll(/<script[^>]*\ssrc="(https?:\/\/[^"]+)"/g)].map(m => m[1]);
    ok(external.length === 1 && external[0].startsWith('https://pagead2.googlesyndication.com/'), `頁面只應有 AdSense 一支外部腳本：${external}`);
    ok(!/unpkg\.com|cdn\.jsdelivr|cdnjs/.test(indexHtml), '頁面不應引用 CDN 上的 React');
    ok(!/CDN_URLS|unpkg/.test(swText), 'sw.js 不應再有 CDN 相關程式');
    ok(/@license React/.test(indexHtml), '頁面內應保留 React 的授權聲明');
    ok(/tailwindcss v\d/.test(indexHtml), '頁面內應保留 Tailwind 的授權聲明');
    ok(!/<\/script(?![>\s])/.test(indexHtml.replace(/<\/script>/g, '')), '內嵌腳本內不可有未跳脫的 </script');
}
{
    const m = /const BUILD = '([0-9a-f]{10})'/.exec(swText);
    ok(!!m, 'sw.js 的 BUILD 應已換成雜湊');
    const block = /const LOCAL_SHELL = \[([\s\S]*?)\];/.exec(swText);
    const files = block ? [...block[1].matchAll(/'\.\/([^']+)'/g)].map(m => m[1]) : [];
    ok(files.length >= 5 && files.every(f => fs.existsSync(path.join(ROOT, f))), `LOCAL_SHELL 的檔案都要存在：${files.filter(f => !fs.existsSync(path.join(ROOT, f)))}`);
}
ok(!swText.includes('__BUILD_HASH__'), 'sw.js 不應殘留占位字串');

// ======================== B. Service Worker 實際行為 ========================
const csv = fs.readFileSync(path.join(ROOT, 'tests/fixture.csv'));
const SHEET = /https:\/\/docs\.google\.com\/spreadsheets\/[^'"`\s]+/g;

const state = { online: true, indexExtra: '', swExtra: '', hits: new Map() };
const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    state.hits.set(url.pathname, (state.hits.get(url.pathname) || 0) + 1);
    if (!state.online) return req.socket.destroy();
    const send = (body, type) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store', 'access-control-allow-origin': '*' }); res.end(body); };
    const origin = `http://127.0.0.1:${server.address().port}`;
    const localize = (text) => text.replace(SHEET, `${origin}/sheet.csv`);
    const p = url.pathname;
    if (p === '/' || p === '/index.html') return send(localize(indexHtml) + state.indexExtra, 'text/html; charset=utf-8');
    if (p === '/sw.js') return send(localize(swText) + state.swExtra, 'application/javascript');
    if (p === '/sheet.csv') return send(csv, 'text/csv; charset=utf-8');
    const file = path.join(ROOT, decodeURIComponent(p));
    if (file.startsWith(ROOT) && !file.includes('node_modules') && fs.existsSync(file) && fs.statSync(file).isFile()) {
        const types = { '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg' };
        return send(fs.readFileSync(file), types[path.extname(file)] || 'application/octet-stream');
    }
    res.writeHead(404, { 'content-type': 'text/plain' }); res.end('nf');
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
const viewport = { width: 390, height: 844 };
const ctx = await browser.newContext({ viewport, locale: 'zh-TW', serviceWorkers: 'allow', ...deviceOptions(viewport) });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push('console: ' + m.text()); });

const cacheInfo = () => page.evaluate(async () => {
    const out = {};
    for (const name of await caches.keys()) out[name] = (await (await caches.open(name)).keys()).map(r => new URL(r.url).pathname + new URL(r.url).search);
    return out;
});
const waitFor = async (fn, what, ms = 15000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { if (await fn()) return true; await page.waitForTimeout(150); }
    ok(false, `逾時：${what}`); return false;
};
const rendered = () => page.evaluate(() => !!document.querySelector('[data-portrait-strip]'));
const portraitsLoaded = () => page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('[data-portrait-strip] img'));
    return imgs.length > 0 && imgs.every(i => i.complete && i.naturalWidth > 0);
});

// --- 1. 首次載入：註冊、啟用、接管；預先快取外殼 ---
await page.goto(BASE + '/');
await waitFor(rendered, '首次載入應顯示結果');
ok(await waitFor(() => page.evaluate(() => !!navigator.serviceWorker.controller), 'Service Worker 應接管頁面（clients.claim）'), '接管');
await waitFor(portraitsLoaded, '頭像應載入');
const build1 = /const BUILD = '([0-9a-f]+)'/.exec(swText)[1];
let caches1 = await cacheInfo();
ok(Object.keys(caches1).includes(`dqsg-shell-${build1}`), `應有外殼快取 dqsg-shell-${build1}：${Object.keys(caches1)}`);
const shell = caches1[`dqsg-shell-${build1}`] || [];
for (const f of ['/', '/index.html', '/manifest.webmanifest', '/app-icons/icon-192.png', '/app-icons/icon-512.png', '/app-icons/icon-maskable-512.png', '/app-icons/apple-touch-icon.png', '/app-icons/favicon.svg']) {
    ok(shell.includes(f), `外殼快取應含 ${f}`);
}
ok(!Object.values(caches1).flat().some(u => u.includes('sheet.csv')), '試算表資料不應被 Service Worker 快取');
ok(!Object.values(caches1).flat().some(u => u.includes('sw.js')), 'sw.js 本身不應被快取');

// --- 2. 重新整理一次，讓頭像經由 Service Worker 進入頭像快取 ---
await page.reload();
await waitFor(rendered, '第二次載入');
await waitFor(portraitsLoaded, '第二次頭像載入');
await waitFor(async () => ((await cacheInfo())['dqsg-portraits-v1'] || []).length >= 4, '頭像應進入快取（至少 4 張）');
const shownPortraits = await page.evaluate(() => Array.from(document.querySelectorAll('[data-portrait-strip] img')).map(i => new URL(i.currentSrc).pathname));
const portraitCache = (await cacheInfo())['dqsg-portraits-v1'] || [];
ok(shownPortraits.length >= 4 && shownPortraits.every(p => portraitCache.includes(p)), `畫面上的頭像都應已快取：${shownPortraits.filter(p => !portraitCache.includes(p))}`);

// 不存在的頭像（404）不可進快取
await page.evaluate(() => fetch('memory-icons/not-exist.webp').then(r => r.status));
await page.waitForTimeout(300);
ok(!((await cacheInfo())['dqsg-portraits-v1'] || []).includes('/memory-icons/not-exist.webp'), '404 的頭像不可進快取');

// --- 3. 離線：伺服器斷線後重新整理，仍能顯示結果（外殼、React、頭像、資料都來自本機） ---
state.online = false;
await page.reload();
ok(await waitFor(rendered, '離線重新整理後仍應顯示結果', 20000), '離線載入');
ok(await waitFor(portraitsLoaded, '離線時頭像應從快取顯示'), '離線頭像');
const offlineText = await page.evaluate(() => document.body.innerText);
ok(/聖騎士|最大 HP|推薦組合|評分/.test(offlineText), `離線頁面內容應是完整的 App：${offlineText.slice(0, 60).replace(/\n/g, ' ')}`);
ok(await page.evaluate(() => document.querySelectorAll('article').length) === 10, '離線時應顯示 10 組結果（資料取自上次的本機紀錄）');
ok(errors.length === 0, `離線載入不應有頁面錯誤：${errors.join(' | ')}`);
// 帶查詢參數的網址（分享連結）離線也能開
await page.goto(BASE + '/?job=%E6%88%B0%E5%A3%AB');
ok(await waitFor(rendered, '離線開啟帶查詢參數的網址'), '離線 + 查詢參數');
// 沒看過的頭像離線時就是載入失敗（不會被誤判成成功）
const missing = await page.evaluate(() => fetch('memory-icons/E-999.webp').then(() => 'ok', () => 'failed'));
ok(missing === 'failed', '離線時沒快取過的檔案應直接失敗');

// --- 4. 網路優先：恢復連線後，頁面內容改了要立刻拿到新的（不能一直吃快取） ---
state.online = true;
state.indexExtra = '\n<!-- marker-v2 -->';
await page.goto(BASE + '/');
await waitFor(rendered, '恢復連線後載入');
ok((await page.content()).includes('marker-v2') || await page.evaluate(async () => (await (await fetch('index.html', { cache: 'no-store' })).text()).includes('marker-v2')), '恢復連線後應拿到新版頁面');
// 新版頁面也要被存進快取：再斷線，離線時看到的應是新版（用快取內容檢查）
await page.waitForTimeout(400);
const cachedIndex = await page.evaluate(async () => {
    const names = (await caches.keys()).filter(n => n.startsWith('dqsg-shell-'));
    const c = await caches.open(names[0]);
    const r = await c.match(new URL('index.html', location.href).href);
    return r ? (await r.text()).includes('marker-v2') : null;
});
ok(cachedIndex === true, '網路取得新版頁面後，快取也應更新成新版');

// --- 5. 版本更新：sw.js 內容變了 → 新 Service Worker 安裝並啟用，舊外殼快取被清掉，頭像快取保留 ---
state.swExtra = "\n;/* v2 */";
// 模擬新建置：把 BUILD 換成另一個雜湊（伺服器回應時動態替換）
const origSend = server.listeners('request')[0];
server.removeAllListeners('request');
server.on('request', (req, res) => {
    if (new URL(req.url, 'http://x').pathname === '/sw.js') {
        const body = swText.replace(/const BUILD = '[0-9a-f]+'/, "const BUILD = 'aaaaaaaaaa'");
        res.writeHead(200, { 'content-type': 'application/javascript', 'cache-control': 'no-store' }); return res.end(body);
    }
    return origSend(req, res);
});
await page.evaluate(async () => { const reg = await navigator.serviceWorker.getRegistration(); await reg.update(); });
await waitFor(async () => Object.keys(await cacheInfo()).includes('dqsg-shell-aaaaaaaaaa'), '新版外殼快取應建立');
await waitFor(async () => !Object.keys(await cacheInfo()).includes(`dqsg-shell-${build1}`), '舊版外殼快取應被清掉');
const caches2 = await cacheInfo();
ok(Object.keys(caches2).sort().join() === ['dqsg-portraits-v1', 'dqsg-shell-aaaaaaaaaa'].sort().join(), `更新後只應剩新外殼＋頭像快取：${Object.keys(caches2)}`);
ok((caches2['dqsg-portraits-v1'] || []).length >= 4, '更新後頭像快取應保留');
ok(errors.length === 0, `整個流程不應有頁面錯誤：${errors.join(' | ')}`);

await ctx.close();
await browser.close();
server.close();
console.log(`pwa: pass ${pass}, fail ${fail}`);
process.exit(fail ? 1 : 0);
