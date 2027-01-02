// 職業面板頁整頁測試（jobpanel_ui_list、jobpanel_ui_tree）共用的資料與操作：持有資料、開頁、取卡片、焦點與狀態、axe。
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { ok, newPage, ROOT, settle, seed, gotoRoute, OWNED_KEY, real } from './owned_helpers.mjs';
import { JOB_CATEGORIES } from '../src/logic/jobs.js';
import { jobPanelByName } from '../src/data/job-panels.js';
import { listPanel } from '../src/logic/job-panel.js';

const require = createRequire(ROOT + 'package.json');
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
export { real };
export const JP_KEY = 'dqsg-memory-simulator:jobpanel-v1';

// 持有的資料：試算表每 3 隻持有 1 隻，張數 1 或 2（只看持有與否，不看張數）
export const ownedMems = real.filter((_, i) => i % 3 === 0);
export const qtyById = new Map(ownedMems.map(m => [m.id, 1 + (m.id % 2)]));
export const byId = new Map(real.map(m => [m.id, m]));
export const ownedSeed = { [OWNED_KEY]: { v: 1, answered: true, items: ownedMems.map(m => ({ no: m.no, name: m.jpName, qty: qtyById.get(m.id) })) } };
export const init = (job = '聖騎士', mode = 'list', ownedOnly = false) => seed({ ...ownedSeed, [JP_KEY]: { v: 1, job, mode, ownedOnly } });
export const CATEGORY_OF = new Map(JOB_CATEGORIES.flatMap(c => c.jobs.map(j => [j.name, c.category])));
export const ALL_JOBS = [...CATEGORY_OF.keys()];
export const expectOf = (job, onlyOwned = false) => jobPanelByName(job).panels.map(p => ({ panel: p, r: listPanel(real, p, { qtyById, onlyOwned }) }));
export const costOf = (id) => byId.get(id).cost;

export const gotoJp = async (page) => { await gotoRoute(page, 'jobpanel'); await page.waitForSelector('[data-jobpanel-bar]'); };
export const open = async (viewport, { locale = 'zh-TW', job = '聖騎士', mode = 'list', ownedOnly = false, dark = false } = {}) => {
    const r = await newPage(viewport, { locale, initScript: init(job, mode, ownedOnly) });
    if (dark) await r.page.emulateMedia({ colorScheme: 'dark' });
    await gotoJp(r.page);
    return r;
};
export const jp = {
    own: (page) => page.locator('[data-jp-owned]'),
    pickJob: async (page, name) => {
        await page.locator('[data-jp-job-chip]').click();
        await page.locator(`#jobpanel-job-pop [data-job-tab="${CATEGORY_OF.get(name)}"]`).click();
        await page.locator(`#jobpanel-job-pop [data-pick-job="${name}"]`).click();
        await settle(page, 150);
    },
    cards: (page) => page.evaluate(() => [...document.querySelectorAll('[data-jp-card]')].map(c => ({
        no: Number(c.dataset.jpCard), color: c.dataset.jpColor, title: c.querySelector('[data-jp-card-title]').textContent, count: c.querySelector('[data-jp-card-count]').textContent,
        tags: [...c.querySelectorAll('[data-jp-conds] li')].map(x => x.textContent.trim()),
        ids: [...c.querySelectorAll('[data-jp-item]')].map(x => Number(x.dataset.jpItem)), owned: [...c.querySelectorAll('[data-jp-item]')].map(x => x.dataset.owned === 'true'),
        state: c.querySelector('[data-jp-row-state]').dataset.jpRowState, seeAll: (c.querySelector('[data-jp-see-all]') || { getAttribute: () => null }).getAttribute('aria-label'),
        more: c.querySelector('[data-jp-row]') ? Number(c.querySelector('[data-jp-row]').dataset.more) : 0
    }))),
    active: (page) => page.evaluate(() => {
        const a = document.activeElement;
        if (!a) return '';
        if (a.dataset.jpItem) return 'item:' + a.dataset.jpItem;
        if (a.dataset.jpSeeAll) return 'see-all';
        if (a.dataset.jpCardTitle) return 'title:' + a.closest('[data-jp-card]').dataset.jpCard;
        if (a.dataset.jptCoin) return 'coin:' + a.dataset.jptCoin;
        if (a.dataset.jpDockClose) return 'dock-close';
        return a.id || a.tagName;
    }),
    state: (page) => page.evaluate(() => ({ detail: !!document.querySelector('[data-jobpanel-detail]'), all: !!document.querySelector('[data-jobpanel-all]'), dock: document.querySelector('[data-jobpanel-dock]') ? document.querySelector('[data-jobpanel-dock]').dataset.jobpanelDock : null, lock: document.body.style.overflow, y: Math.round(scrollY) })),
    overflowOk: (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)
};
// Safari 點按鈕不會讓按鈕取得焦點；程式觸發的 click 也一樣不聚焦。用它模擬：先把焦點移開，再點。頁面要自己先把焦點放到被點的元件，
// Sheet 關閉時才有地方可回（見 job-panel-page.jsx 的 openDetail／openAll）。
export const clickNoFocus = async (page, locator) => {
    await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
    await locator.evaluate(el => el.click());
    await settle(page, 150);
};
// 畫面上最上面的是不是這個視窗：取視窗中央的點，看最上層元素屬不屬於它（同一個 z-index 的視窗疊放要靠 DOM 順序）
export const onTop = (page, selector) => page.evaluate((sel) => {
    const d = document.querySelector(sel).getBoundingClientRect();
    const el = document.elementFromPoint(d.left + d.width / 2, d.top + d.height / 2);
    return !!el && !!el.closest(sel);
}, selector);
// axe（color-contrast 可關掉：深色下疊著視窗的狀態，背景遮罩會讓工具誤判）
export const scan = async (page, tag, contrast = true) => {
    await settle(page, 200);
    const r = await page.evaluate(async ([src, c]) => {
        if (!window.axe) (0, eval)(src);
        const res = await window.axe.run(document, { resultTypes: ['violations'], rules: c ? {} : { 'color-contrast': { enabled: false } } });
        return res.violations.map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, sample: v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' ; ') }));
    }, [axeSource, contrast]);
    ok(r.length === 0, `${tag}：axe 違規 ${JSON.stringify(r)}`);
};
