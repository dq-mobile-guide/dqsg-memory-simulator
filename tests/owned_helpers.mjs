// 持有記憶體瀏覽器測試的共用工具（owned_ui_cells／owned_ui_filters／owned_ui_layout 三支共用）。
// 原說明：持有記憶體功能的瀏覽器測試：頁面導覽、持有頁（點擊循環、復原、詳細面板、篩選排序、批次、首次詢問）、
// 凍結列「僅限持有」與排除並存、設定頁、備份匯出入、本機紀錄（僅限持有與設定頁開關會記住）、中日文、版面與 axe。
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { ok, L, ROOT, idle } from './harness.mjs';
import { realMemories } from './load.mjs';
export * from './harness.mjs';
export { appendRows, realMemories } from './load.mjs';

const require = createRequire(ROOT + 'package.json');
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
export const csvText = fs.readFileSync(ROOT + 'tests/fixture.csv', 'utf8');
export const { memories: real } = realMemories();

export const OWNED_KEY = 'dqsg-memory-simulator:owned-v1';
export const VIEW_KEY = 'dqsg-memory-simulator:owned-view-v1';
export const SET_KEY = 'dqsg-memory-simulator:settings-v1';
export const UI_KEY = 'dqsg-memory-simulator:ui-v1';
export const store = (page, k) => page.evaluate((key) => { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return 'ERR'; } }, k);
export const settle = (page, ms = 250) => (ms > 1000 ? page.waitForTimeout(ms) : idle(page));
export const phone = (vw) => vw < 768;

// 預先寫入本機紀錄（只在這個 context 第一次載入時寫，之後重新載入不會被蓋掉）
export const seed = (entries) => `if (!localStorage.getItem('__seeded')) { localStorage.setItem('__seeded', '1'); ${Object.entries(entries).map(([k, v]) => `localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(typeof v === 'string' ? v : JSON.stringify(v))});`).join(' ')} }`;
export const ownedEntries = (pred, qty = 1) => real.filter(pred).map(m => ({ no: m.no, name: m.jpName, qty }));

export const reload = async (page) => {
    await page.reload();
    await page.waitForFunction(() => document.querySelector('[data-ref-bar], button[aria-controls="effects-panel"]')); // 手機版的條件面板在抽屜裡（開了才有特殊效果鈕），所以也認凍結列
    await page.waitForSelector('[data-portrait-strip]', { state: 'attached' });
    await settle(page, 700);
};
export const gotoRoute = async (page, name) => {
    await page.locator(`[data-nav="${name}"]:visible`).click();
    await settle(page, 300);
};
// 預設分頁是「全部」；多數舊測試是針對主線寫的，所以進持有頁後先切到主線（分頁本身、記憶與凍結列的行為在 B、K 區測）
export const gotoOwned = async (page) => {
    await gotoRoute(page, 'owned');
    const tab = page.locator('[data-owned-tab="main"]');
    if (await tab.count() && await tab.getAttribute('aria-selected') !== 'true') { await tab.click(); await settle(page, 100); }
};
export const cellsOf = (page) => page.locator('[data-owned-cell]');
export const cellIds = (page) => cellsOf(page).evaluateAll(els => els.map(e => Number(e.dataset.ownedCell)));
export const qtyOfCell = async (page, id) => Number(await page.locator(`[data-owned-cell="${id}"]`).getAttribute('data-qty'));
export const ownedCountText = (page) => page.locator('[data-owned-count]').innerText();
export const cardIds = (page, i = 0) => page.locator('article').nth(i).locator('button[data-portrait-exclude]').evaluateAll(els => els.map(e => Number(e.dataset.portraitExclude)));
// 繁中介面：系統與稀有度的值翻成中文（資料與篩選仍用試算表的原文）
export const SYS_ZH = { 'スライム系': '史萊姆系', 'あくま系': '惡魔系', 'ゾンビ系': '殭屍系', 'むし系': '蟲系', 'けもの系': '獸系', 'みず系': '水系', 'エレメント系': '元素系', 'マシン系': '機械系', 'ドラゴン系': '龍系', '鳥系': '鳥系', '怪人系': '怪人系', '物質系': '物質系', '植物系': '植物系', '???系': '???系' };
export const RAR_ZH = { 'よくみかける': '常見', 'めずらしい': '稀有', '超めずらしい': '超稀有' };
export const job = L.JOB_CATEGORIES.flatMap(c => c.jobs).find(j => j.name === '聖騎士');
export const topIds = (db) => L.computeCombinations(db, 393, 'comprehensive', [], job.slots, '聖騎士')[0].placement.filter(Boolean).map(s => s.memory.id).sort((a, b) => a - b);
export const sorted = (a) => [...a].sort((x, y) => x - y);
export const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

export const axe = async (page, tag) => {
    await settle(page, 300);
    const r = await page.evaluate(async (src) => {
        if (!window.axe) (0, eval)(src);
        const res = await window.axe.run(document, { resultTypes: ['violations'] });
        return res.violations.map(v => ({ id: v.id, n: v.nodes.length, sample: v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' ; ') }));
    }, axeSource);
    ok(r.length === 0, `${tag}：axe 違規 ${JSON.stringify(r)}`);
};
