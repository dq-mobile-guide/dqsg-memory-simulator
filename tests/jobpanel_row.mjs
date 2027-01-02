// 職業面板的「記憶體橫向一列」元件：持有／未持有／沒有頭像／剛好 8 隻／超過 8 隻（+N 看全部）／「僅限持有」收折／0 隻／持有 0 隻的空狀態；
// 橫向捲動（snap、peek、鍵盤 Tab 自動捲進畫面）、點擊回呼（不改持有張數）、「+N」圓盤放得下三位數、中日文、深色、無障礙（axe）。
// 單獨測元件：用 esbuild 把真正的 src/ui/job-panel-row.jsx 打包成小測試頁，資料用 tests/fixture.csv 與真實的格子條件；
// CSS 取自建置後的 index.html（Tailwind 只編進原始碼用到的類別，元件的類別都在裡面）。
import { deviceOptions } from './device.mjs';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { browser, counters, ok, ROOT } from './harness.mjs';
import { realMemories } from './load.mjs';
import { jobPanelByName } from '../src/data/job-panels.js';
import { PANEL_CAP, matchPanel } from '../src/logic/job-panel.js';

const require = createRequire(ROOT + 'package.json');
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const ENTRY = `
import { createRoot } from '../react.js';
import { JobPanelRow } from './job-panel-row.jsx';
import { buildMemoriesFromCSV, parseCSV } from '../logic/csv.js';
import { listPanel } from '../logic/job-panel.js';
import { jobPanelByName } from '../data/job-panels.js';
import { DICTIONARY } from '../i18n.js';

const LANG = window.__LANG;
const t = (key, ...args) => { const v = DICTIONARY[LANG][key]; return typeof v === 'function' ? v(...args) : (v || key); };
const getShortName = (m) => (LANG === 'zh-TW' && m.cName) ? m.cName : m.jpName;
const getDisplayName = (m) => (LANG === 'zh-TW' && m.cName) ? m.jpName + ' (' + m.cName + ')' : m.jpName;
const { memories } = buildMemoriesFromCSV(parseCSV(window.__CSV));

const Case = ({ c }) => {
    const panel = jobPanelByName(c.job).panels.find(p => p.no === c.no);
    const pool = c.pool ? memories.filter(m => c.pool.includes(m.id)) : memories;
    const pooled = c.noPortrait ? pool.map(m => (c.noPortrait.includes(m.id) ? { ...m, no: '' } : m)) : pool;
    const qtyById = new Map((c.owned || []).map(id => [id, 1]));
    let result = listPanel(pooled, panel, { qtyById, onlyOwned: !!c.onlyOwned });
    // 「+N」圓盤放得下三位數：真實資料今天最多 +23，這裡用假的結果驗證日後名單變長的情況
    if (c.fakeMore) result = { ...result, more: c.fakeMore, list: Array.from({ length: PANEL_CAP + c.fakeMore }, (_, i) => result.list[i % result.list.length]) };
    return (
        <section data-case={c.id} className="mb-5">
            <p className="text-sm font-bold text-slate-700">{c.id}</p>
            <JobPanelRow t={t} panelNo={c.no} result={result} onlyOwned={!!c.onlyOwned} qtyById={qtyById} getShortName={getShortName} getDisplayName={getDisplayName}
                onPick={(m, el) => window.__log.push('pick:' + c.id + ':' + m.id + ':' + el.tagName)} onSeeAll={(el) => window.__log.push('all:' + c.id + ':' + el.tagName)} />
        </section>
    );
};
const PANEL_CAP = ${PANEL_CAP};
createRoot(document.getElementById('root')).render(<main className="max-w-2xl mx-auto px-3 py-4"><h1 className="sr-only">row</h1>{window.__CASES.map(c => <Case key={c.id} c={c} />)}</main>);
`;

const bundled = await build({
    stdin: { contents: ENTRY, resolveDir: ROOT + 'src/ui', loader: 'jsx', sourcefile: 'job-panel-row-harness.jsx' },
    bundle: true, write: false, format: 'iife', jsx: 'automatic', target: 'es2019', loader: { '.js': 'jsx' },
    define: { 'process.env.NODE_ENV': '"production"' }
});
const js = bundled.outputFiles[0].text;
const css = /<style>([\s\S]*?)<\/style>/.exec(fs.readFileSync(ROOT + 'index.html', 'utf8'))[1];
const csvText = fs.readFileSync(ROOT + 'tests/fixture.csv', 'utf8');
const URL_BASE = 'https://dq-mobile-guide.github.io/dqsg-memory-simulator/';
const ICONS = ROOT + 'memory-icons/';

// ---- 測試資料：真實的格子與真實的記憶體
const { memories } = realMemories();
const panelOf = (job, no) => jobPanelByName(job).panels.find(p => p.no === no);
const idsOf = (job, no) => memories.filter(m => matchPanel(m, panelOf(job, no))).map(m => m.id);
const BIG = idsOf('戰士', 1);          // 31 隻
const EIGHT = idsOf('聖騎士', 1);      // 剛好 8 隻
const NINE = idsOf('遊俠', 1);         // 剛好 9 隻
const OWNED_BIG = BIG.filter((_, i) => i % 2 === 0).slice(0, 12); // 12 隻持有，分散在名單各處
const OWNED_8 = [EIGHT[0], EIGHT[3], EIGHT[6]];
// 有頭像與沒有頭像：沒有頭像的挑一隻符合某一格的（E-038 等占位）；這裡直接把這格的前兩隻當作「沒有頭像」
const NOICON = BIG.slice(0, 2);
ok(BIG.length > 20 && EIGHT.length === PANEL_CAP && NINE.length === PANEL_CAP + 1 && idsOf('賢者', 7).length === 0, `測試資料：戰士1 ${BIG.length} 隻、聖騎士1 ${EIGHT.length} 隻、遊俠1 ${NINE.length} 隻、賢者7 ${idsOf('賢者', 7).length} 隻`);

const CASES = [
    { id: 'mix8', job: '聖騎士', no: 1, owned: OWNED_8 },
    { id: 'big', job: '戰士', no: 1, owned: OWNED_BIG },
    { id: 'bigOwned', job: '戰士', no: 1, owned: OWNED_BIG, onlyOwned: true },
    { id: 'nine', job: '遊俠', no: 1, owned: [] },
    { id: 'ownedNone', job: '戰士', no: 1, owned: [], onlyOwned: true },
    { id: 'none', job: '賢者', no: 7, owned: [] },
    { id: 'noIcon', job: '戰士', no: 1, pool: BIG.slice(0, 5), owned: [NOICON[0]], noPortrait: NOICON },
    { id: 'huge', job: '戰士', no: 1, owned: OWNED_BIG, fakeMore: 122 }
];

const openPage = async ({ width, lang = 'zh-TW', dark = false }) => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, ...deviceOptions({ width }), locale: lang, colorScheme: dark ? 'dark' : 'light', serviceWorkers: 'block', deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    await page.route('**/*', (route) => {
        const url = route.request().url();
        const m = /\/memory-icons\/([^/?]+)\.webp/.exec(url);
        if (m) {
            const f = ICONS + m[1] + '.webp';
            if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'nf' });
            return route.fulfill({ body: fs.readFileSync(f), contentType: 'image/webp' });
        }
        if (url === URL_BASE + 'row.html') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>row</title><style>${css}</style></head><body class="bg-slate-100"><div id="root"></div></body></html>` });
        return route.abort();
    });
    await page.addInitScript(([l, c, cases]) => { window.__LANG = l; window.__CSV = c; window.__CASES = cases; window.__log = []; }, [lang, csvText, CASES]);
    await page.goto(URL_BASE + 'row.html');
    await page.addScriptTag({ content: js });
    await page.waitForSelector('[data-case="mix8"] [data-jp-item]');
    await page.waitForFunction(() => Array.from(document.images).every(i => i.complete));
    return { ctx, page, errors };
};

const itemsOf = (page, c) => page.evaluate((c) => Array.from(document.querySelectorAll(`[data-case="${c}"] [data-jp-item]`)).map(b => {
    const cost = b.querySelector('[data-portrait-cost]');
    const wrap = b.firstElementChild.firstElementChild;
    const plate = b.lastElementChild;
    const cs = getComputedStyle(wrap), ps = getComputedStyle(plate);
    return {
        id: Number(b.dataset.jpItem), owned: b.dataset.owned === 'true', label: b.getAttribute('aria-label'),
        cost: cost ? Number(cost.lastElementChild.textContent) : null, hasImg: !!b.querySelector('img[data-portrait-img]'), fallback: !!b.querySelector('[data-portrait-fallback]'),
        wrapFilter: cs.filter, wrapOpacity: Number(cs.opacity), plateBg: ps.backgroundColor, plateColor: ps.color, plateText: plate.textContent.trim(), w: b.parentElement.getBoundingClientRect().width
    };
}), c);
const rowFacts = (page, c) => page.evaluate((c) => {
    const sec = document.querySelector(`[data-case="${c}"]`);
    const ul = sec.querySelector('[data-jp-row]');
    const see = sec.querySelector('[data-jp-see-all]');
    const note = sec.querySelector('p[data-jp-row-state]');
    const out = { hasRow: !!ul, note: note ? note.textContent.trim() : null, noteState: note ? note.getAttribute('data-jp-row-state') : null, noteBorder: note ? getComputedStyle(note).borderTopStyle : null, noteFocusable: note ? note.querySelectorAll('a,button,[tabindex]').length : 0 };
    if (ul) {
        const cs = getComputedStyle(ul);
        Object.assign(out, {
            role: ul.getAttribute('role'), label: ul.getAttribute('aria-label'), overflowX: cs.overflowX, snap: cs.scrollSnapType, overscrollX: cs.overscrollBehaviorX,
            scrollW: ul.scrollWidth, clientW: ul.clientWidth, count: ul.querySelectorAll('[data-jp-item]').length, liCount: ul.children.length, dataMore: ul.getAttribute('data-more')
        });
    }
    if (see) {
        const sr = see.getBoundingClientRect();
        const disc = see.firstElementChild, dr = disc.getBoundingClientRect(), ds = getComputedStyle(disc);
        const bw = parseFloat(ds.borderTopWidth);
        const cx = dr.left + dr.width / 2, cy = dr.top + dr.height / 2, rad = dr.width / 2 - bw - 1;
        const inside = (el) => { const r = el.getBoundingClientRect(); return [[r.left, r.top], [r.right, r.top], [r.left, r.bottom], [r.right, r.bottom]].every(([x, y]) => Math.hypot(x - cx, y - cy) <= rad); };
        Object.assign(out, {
            seeTag: see.tagName, seeLabel: see.getAttribute('aria-label'), seeText: disc.textContent.trim(), seeLast: see.closest('li') === ul.lastElementChild, seeBorderW: bw, seeBorderStyle: ds.borderTopStyle,
            seeSquare: Math.abs(dr.width - dr.height) < 1, seeRound: parseFloat(ds.borderTopLeftRadius) >= dr.width / 2 - 1, seeBg: ds.backgroundColor, seeBorderColor: ds.borderTopColor,
            seeNumInside: inside(disc.children[0]), seeLabelInside: inside(disc.children[1]), seeW: dr.width, seeLiW: see.closest('li').getBoundingClientRect().width
        });
    }
    return out;
}, c);

const run = async ({ width, lang = 'zh-TW', dark = false }, body) => { const p = await openPage({ width, lang, dark }); await body(p); ok(p.errors.length === 0, `${lang} ${width}px${dark ? ' 深色' : ''}：頁面錯誤 ${p.errors.join('|')}`); await p.ctx.close(); };

const ZH = lang => lang === 'zh-TW';

// ======================== A. 繁中 390px：各狀態 ========================
await run({ width: 390 }, async ({ page }) => {
    const tag = '390 zh';
    // ---- 剛好 8 隻、持有 3：持有的在前、Cost 由低到高，沒有「+N」
    const mix = await itemsOf(page, 'mix8'), mf = await rowFacts(page, 'mix8');
    ok(mix.length === 8 && mf.count === 8 && mf.liCount === 8 && !mf.seeTag, `${tag} 8 隻：8 顆頭像、沒有「+N／看全部」（${mix.length}，li ${mf.liCount}）`);
    ok(mix.map(i => (i.owned ? 'O' : 'x')).join('') === 'OOOxxxxx' && mix.slice(0, 3).every((i, k, a) => k === 0 || a[k - 1].cost <= i.cost) && mix.slice(3).every((i, k, a) => k === 0 || a[k - 1].cost <= i.cost), `${tag} 8 隻：持有的在前、兩組各自 Cost 由低到高（${mix.map(i => (i.owned ? 'O' : 'x') + i.cost).join(' ')}）`);
    ok(mf.role === 'list' && mf.label === '記憶體面板1 符合的記憶體', `${tag} 8 隻：role=list、名稱「${mf.label}」`);
    ok(mix.every(i => i.w === 80), `${tag}：每顆寬 80px（${[...new Set(mix.map(i => i.w))]}）`);
    ok(mix.every(i => i.cost !== null) && mix.every(i => i.hasImg), `${tag} 8 隻：每顆都有頭像與左下角 Cost`);
    ok(mix.every(i => /^.+（Cost \d+），(持有|未持有)$/.test(i.label)) && mix[0].label.endsWith('，持有') && mix[7].label.endsWith('，未持有'), `${tag}：每顆的無障礙名稱含名稱、Cost、持有狀態（${mix[0].label}／${mix[7].label}）`);
    // ---- 持有彩色＋淡藍名牌；未持有灰階淡化＋灰名牌（顏色之外還有明暗差）
    const own = mix.find(i => i.owned), not = mix.find(i => !i.owned);
    ok(own.wrapFilter === 'none' && own.wrapOpacity === 1 && /grayscale/.test(not.wrapFilter) && not.wrapOpacity <= 0.5, `${tag}：持有＝原色不淡化；未持有＝灰階（${not.wrapFilter}）且透明度 ${not.wrapOpacity} ≤ 0.5`);
    ok(own.plateBg !== not.plateBg && own.plateColor !== not.plateColor, `${tag}：名牌顏色不同（持有 ${own.plateBg}／未持有 ${not.plateBg}）`);
    ok(mix.every(i => i.plateText.length > 0) && await page.locator('[data-owned-badge], [data-case="mix8"] [data-badge-full]').count() === 0 && !/×\d/.test(await page.locator('[data-case="mix8"]').innerText()), `${tag}：名牌有名稱；沒有張數徽章、畫面上沒有「×數字」`);
    // ---- 超過 8 隻：8 顆＋「+N」
    const big = await itemsOf(page, 'big'), bf = await rowFacts(page, 'big');
    ok(big.length === 8 && bf.count === 8 && bf.liCount === 9 && bf.seeLast, `${tag} 31 隻：8 顆頭像＋最後一顆「+N」（li ${bf.liCount}）`);
    ok(bf.seeText.startsWith(`+${BIG.length - 8}`) && bf.seeText.endsWith('看全部') && bf.seeLabel === `看全部 ${BIG.length} 隻` && bf.dataMore === String(BIG.length - 8), `${tag} 31 隻：圓盤寫「+${BIG.length - 8}」「看全部」、名稱「${bf.seeLabel}」（${bf.seeText}）`);
    ok(bf.seeTag === 'BUTTON' && bf.seeBorderStyle === 'solid' && bf.seeBorderW >= 2 && bf.seeBorderW <= 2.5 && bf.seeSquare && bf.seeRound, `${tag}：「+N」是 button、實線墨框（設計 2.5px；Chromium 會進位成 2px、WebKit 照 2.5px 畫）的圓（${bf.seeBorderStyle} ${bf.seeBorderW}px，方 ${bf.seeSquare}，圓 ${bf.seeRound}）`);
    ok(bf.seeNumInside && bf.seeLabelInside && bf.seeW === 72 && bf.seeLiW === 80, `${tag}：「+N」與「看全部」都在圓盤裡（寬 ${bf.seeW}）`);
    ok(big.slice(0, 8).filter(i => i.owned).length === 8 && big.every(i => i.owned), `${tag} 31 隻（持有 ${OWNED_BIG.length}）：前 8 隻全是持有的（持有的排在前面）`);
    // ---- 僅限持有：只算持有的
    const bo = await itemsOf(page, 'bigOwned'), bof = await rowFacts(page, 'bigOwned');
    ok(bo.length === 8 && bo.every(i => i.owned) && bof.seeLabel === `看全部 ${OWNED_BIG.length} 隻` && bof.seeText.startsWith(`+${OWNED_BIG.length - 8}`), `${tag} 僅限持有：只列持有的、「+${OWNED_BIG.length - 8}」、名稱「${bof.seeLabel}」`);
    // ---- 剛好 9 隻：+1
    const nf = await rowFacts(page, 'nine');
    ok(nf.count === 8 && nf.seeText.startsWith('+1') && nf.seeLabel === '看全部 9 隻', `${tag} 9 隻：8 顆＋「+1」（${nf.seeLabel}）`);
    // ---- 空狀態
    const of = await rowFacts(page, 'ownedNone');
    ok(!of.hasRow && of.noteState === 'no-owned' && of.note === `持有的記憶體裡沒有符合的。關掉「僅限持有」可看全部 ${BIG.length} 隻。` && of.noteBorder === 'dashed' && of.noteFocusable === 0, `${tag} 持有 0 隻：虛線框的一句話「${of.note}」`);
    const zf = await rowFacts(page, 'none');
    ok(!zf.hasRow && zf.noteState === 'none' && zf.note === '這格目前沒有符合的記憶體' && zf.noteBorder === 'dashed', `${tag} 0 隻：「${zf.note}」`);
    // ---- 沒有頭像：顏色圓盤＋Cost
    const ni = await itemsOf(page, 'noIcon');
    ok(ni.length === 5 && ni.filter(i => i.fallback).length === 2 && ni.filter(i => i.hasImg).length === 3, `${tag} 沒有頭像：2 顆是顏色圓盤、3 顆是頭像`);
    ok(ni.filter(i => i.fallback).every(i => i.cost !== null && i.plateText.length > 0), `${tag} 沒有頭像：圓盤上仍有 Cost、下面有名牌`);
    ok(await page.locator('[data-case="noIcon"] [data-portrait-fallback]').first().evaluate(el => el.textContent.trim() === '' && el.getBoundingClientRect().width > 60), `${tag} 沒有頭像：圓盤上不附名稱（名稱在名牌上）、大小和頭像一樣`);
    // ---- 圓盤放得下三位數
    const hf = await rowFacts(page, 'huge');
    ok(hf.seeText.startsWith('+122') && hf.seeNumInside && hf.seeLabelInside, `${tag} +122：三位數也在圓盤裡（${hf.seeText}）`);

    // ---- 橫向捲動：原生捲動、snap、peek
    ok(bf.overflowX === 'auto' && /x/.test(bf.snap) && /mandatory/.test(bf.snap) && bf.overscrollX === 'contain', `${tag}：overflow-x auto、scroll-snap x mandatory、overscroll-behavior-x contain（${bf.overflowX} / ${bf.snap} / ${bf.overscrollX}）`);
    ok(bf.scrollW > bf.clientW, `${tag}：31 隻的列可以左右捲（${bf.scrollW} > ${bf.clientW}）`);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${tag}：頁面沒有橫向捲動（只有列在捲）`);
    const peek = await page.evaluate(() => { const ul = document.querySelector('[data-case="big"] [data-jp-row]'), c = ul.getBoundingClientRect(); const its = Array.from(ul.children).map(li => li.getBoundingClientRect()); return its.some(r => r.left < c.right - 4 && r.right > c.right + 8); });
    ok(peek, `${tag}：右緣有一顆被切一半（看得出可以滑）`);
    const small = await page.evaluate(() => { const ul = document.querySelector('[data-case="mix8"] [data-jp-row]'); return { s: ul.scrollWidth, c: ul.clientWidth }; });
    ok(small.s > small.c, `${tag}：8 隻在 390px 也比畫面寬、一樣可以捲（${small.s} > ${small.c}）`);
    // snap：捲到中間放手，停在某一顆的左緣（不會卡在半隻）
    const snapped = await page.evaluate(async () => {
        const ul = document.querySelector('[data-case="big"] [data-jp-row]');
        ul.scrollTo({ left: 150, behavior: 'instant' });
        await new Promise(r => setTimeout(r, 400));
        const c = ul.getBoundingClientRect();
        const lefts = Array.from(ul.children).map(li => Math.abs(li.getBoundingClientRect().left - c.left - 4));
        return { min: Math.min(...lefts), sl: ul.scrollLeft };
    });
    ok(snapped.sl > 0 && snapped.min < 1.5, `${tag}：捲到 150px 放手後對齊某一顆的左緣（差 ${snapped.min.toFixed(1)}px，scrollLeft ${snapped.sl}）`);
    await page.evaluate(() => { document.querySelector('[data-case="big"] [data-jp-row]').scrollTo({ left: 0, behavior: 'instant' }); });

    // ---- 鍵盤：Tab 走過 8 顆到「+N」，容器自動捲到看得見；Enter 觸發
    await page.evaluate(() => window.__log.length = 0);
    await page.locator('[data-case="big"] [data-jp-item]').first().focus();
    for (let i = 0; i < 8; i++) await page.keyboard.press('Tab');
    const kb = await page.evaluate(() => {
        const a = document.activeElement, ul = document.querySelector('[data-case="big"] [data-jp-row]');
        const c = ul.getBoundingClientRect(), r = a.getBoundingClientRect();
        return { isSee: a.hasAttribute('data-jp-see-all'), sl: ul.scrollLeft, visible: r.left >= c.left - 1 && r.right <= c.right + 1, ring: getComputedStyle(a).boxShadow !== 'none' };
    });
    ok(kb.isSee && kb.sl > 0 && kb.visible, `${tag}：Tab 第 9 下落在「+N」、列自動捲到看得見（scrollLeft ${kb.sl}）`);
    ok(kb.ring, `${tag}：鍵盤聚焦的「+N」有焦點框`);
    await page.keyboard.press('Enter');
    ok(JSON.stringify(await page.evaluate(() => window.__log)) === '["all:big:BUTTON"]', `${tag}：Enter 觸發 onSeeAll（${JSON.stringify(await page.evaluate(() => window.__log))}）`);
    await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Space'); // 往回一顆（第 8 顆）按空白鍵 → onPick
    ok((await page.evaluate(() => window.__log)).join() === 'all:big:BUTTON,pick:big:' + big[7].id + ':BUTTON', `${tag}：空白鍵觸發 onPick（${(await page.evaluate(() => window.__log)).join()}）`);
    // ---- 滑鼠點擊：頭像開小面板（回呼）、不改持有；點「+N」開看全部
    await page.evaluate(() => { window.__log.length = 0; document.querySelector('[data-case="big"] [data-jp-row]').scrollTo({ left: 0, behavior: 'instant' }); });
    const before = (await itemsOf(page, 'big')).map(i => i.owned).join();
    await page.locator('[data-case="big"] [data-jp-item]').nth(2).click();
    await page.locator('[data-case="big"] [data-jp-item]').nth(2).click();
    ok((await page.evaluate(() => window.__log)).join() === `pick:big:${big[2].id}:BUTTON,pick:big:${big[2].id}:BUTTON` && (await itemsOf(page, 'big')).map(i => i.owned).join() === before, `${tag}：點頭像（兩次）只觸發 onPick，持有狀態不變（${(await page.evaluate(() => window.__log)).join()}）`);
    await page.evaluate(() => { document.querySelector('[data-case="big"] [data-jp-row]').scrollTo({ left: 9999, behavior: 'instant' }); });
    await page.waitForTimeout(300);
    await page.locator('[data-case="big"] [data-jp-see-all]').click();
    ok((await page.evaluate(() => window.__log)).pop() === 'all:big:BUTTON', `${tag}：點「+N」觸發 onSeeAll`);
    // 捲到底：最後一顆（+N）完整在畫面內，右邊留得出內距
    const end = await page.evaluate(() => { const ul = document.querySelector('[data-case="big"] [data-jp-row]'), c = ul.getBoundingClientRect(), r = ul.lastElementChild.getBoundingClientRect(); return { fits: r.right <= c.right + 0.5 && r.left >= c.left, gap: c.right - r.right }; });
    ok(end.fits && end.gap >= 3, `${tag}：捲到底時「+N」完整在畫面內、右邊留 ${end.gap.toFixed(1)}px 內距`);
});

// ======================== B. 日文 390px：字串、放得下 ========================
await run({ width: 390, lang: 'ja' }, async ({ page }) => {
    const tag = '390 ja';
    const bf = await rowFacts(page, 'big'), mf = await rowFacts(page, 'mix8'), of = await rowFacts(page, 'ownedNone'), zf = await rowFacts(page, 'none'), hf = await rowFacts(page, 'huge');
    ok(mf.label === 'メモリパネル1に合うメモリ', `${tag}：列の名稱「${mf.label}」`);
    ok(bf.seeLabel === `すべて見る（${BIG.length}体）` && bf.seeText.endsWith('すべて') && !bf.seeText.includes('見る') && bf.seeNumInside && bf.seeLabelInside && hf.seeNumInside && hf.seeLabelInside, `${tag}：「+N」「すべて」が円に収まる（${bf.seeLabel}／${bf.seeText}）`);
    ok(of.note === `条件に合う所持メモリがありません。「所持のみ」をオフにすると全${BIG.length}体を表示できます。` && zf.note === 'このパネルに合うメモリは今のところありません', `${tag}：空狀態の文言（${of.note}／${zf.note}）`);
    const mix = await itemsOf(page, 'mix8');
    ok(/（コスト\d+）、(所持|未所持)$/.test(mix[0].label) && mix[0].label.endsWith('、所持') && mix[7].label.endsWith('、未所持') && mix.every(i => /コスト/.test(i.label)), `${tag}：頭像の名稱「${mix[0].label}」`);
    ok(await page.locator('[data-case="mix8"] [data-portrait-cost]').first().innerText().then(s => s.includes('コスト')), `${tag}：左下角は「コスト」`);
    ok(mix.every(i => /[\u3040-\u30ff]/.test(i.plateText) && !/[()（）]/.test(i.plateText)), `${tag}：名牌は日本語名（中文名の括弧なし：${mix.map(i => i.plateText).join(' / ')}）`);
});

// ======================== C. 窄機與寬螢幕 ========================
for (const width of [320, 1280]) {
    await run({ width }, async ({ page }) => {
        const tag = `${width} zh`;
        const bf = await rowFacts(page, 'big'), mix = await itemsOf(page, 'mix8');
        ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${tag}：頁面沒有橫向捲動`);
        ok(mix.every(i => i.w === 80) && bf.seeW === 72, `${tag}：頭像寬 80px、「+N」圓盤 72px（不隨螢幕縮放）`);
        const peek = await page.evaluate(() => { const ul = document.querySelector('[data-case="big"] [data-jp-row]'), c = ul.getBoundingClientRect(); return Array.from(ul.children).some(li => { const r = li.getBoundingClientRect(); return r.left < c.right - 4 && r.right > c.right + 8; }); });
        ok(peek, `${tag}：右緣有一顆被切一半`);
        ok(bf.scrollW > bf.clientW, `${tag}：31 隻的列可以左右捲`);
        // 名牌兩行以內、高度一致（名稱長短不同，名牌一樣高，整列不參差）
        const plates = await page.evaluate(() => Array.from(document.querySelectorAll('[data-case="mix8"] [data-jp-item]')).map(b => Math.round(b.lastElementChild.getBoundingClientRect().height)));
        ok(new Set(plates).size === 1 && plates[0] >= 38, `${tag}：名牌一樣高（${plates.join(',')}）`);
        if (width === 1280) {
            const rowW = await page.evaluate(() => document.querySelector('[data-case="big"] [data-jp-row]').clientWidth);
            ok(rowW <= 672 - 24 + 1, `${tag}：置中單欄（列寬 ${rowW}px）`);
            // 滑鼠拖移捲動的替代：滾輪橫向捲動可用
            await page.locator('[data-case="big"] [data-jp-row]').hover();
            await page.mouse.wheel(400, 0);
            await page.waitForTimeout(500);
            ok(await page.evaluate(() => document.querySelector('[data-case="big"] [data-jp-row]').scrollLeft) > 0, `${tag}：滑鼠橫向滾輪可以捲動這一列`);
        }
    });
}

// ======================== D. 無障礙（axe）：淺色、深色、日文；深色下持有與未持有仍有分別 ========================
for (const [label, opt] of [['淺色 zh', { width: 390 }], ['深色 zh', { width: 390, dark: true }], ['日文', { width: 390, lang: 'ja' }]]) {
    await run(opt, async ({ page }) => {
        const r = await page.evaluate(async (src) => { if (!window.axe) (0, eval)(src); const res = await window.axe.run(document, { resultTypes: ['violations'] }); return res.violations.map(v => v.id + '×' + v.nodes.length + ' ' + v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' ; ')); }, axeSource);
        ok(r.length === 0, `D axe ${label}：${r.join(' | ') || '無違規'}`);
        if (opt.dark) {
            const mix = await itemsOf(page, 'mix8');
            const own = mix.find(i => i.owned), not = mix.find(i => !i.owned);
            ok(own.plateBg !== not.plateBg && /grayscale/.test(not.wrapFilter) && not.wrapOpacity <= 0.5, `D 深色：持有與未持有仍分得出（名牌 ${own.plateBg}／${not.plateBg}，灰階淡化）`);
        }
    });
}

await browser.close();
console.log(`== jobpanel_row pass ${counters.pass}, fail ${counters.fail} ==`);
process.exit(counters.fail ? 1 : 0);
