// Sheet 疊層：彈窗上再開彈窗時，只有最上層回應 Esc／Tab／點背景；捲動鎖最後一層關閉才還原；焦點各回各自的按鈕。
// 目前網站裡還沒有真正疊層的畫面（職業面板的「看全部」視窗會用到），所以這裡用 esbuild 把真正的 src/ui/sheet.jsx 打包成一個
// 小測試頁（A → B → C 三層），分「並列」（B、C 與 A 同層）與「巢狀」（B 在 A 的內容裡、C 在 B 的內容裡）兩種擺法各測一次。
// CSS 取自建置後的 index.html（Tailwind 只編進原始碼用到的類別，Sheet 的類別都在裡面）。
import fs from 'node:fs';
import { build } from 'esbuild';
import { browser, counters, ok, ROOT } from './harness.mjs';

const ENTRY = `
import { createRoot, useState } from '../react.js';
import { Sheet } from './sheet.jsx';
const MODE = window.__MODE;
const log = (s) => window.__log.push(s);
const App = () => {
    const [open, setOpen] = useState({ a: false, b: false, c: false });
    const set = (patch) => setOpen(o => ({ ...o, ...patch }));
    window.__set = set;
    const close = (k) => () => { log('close-' + k); set({ [k]: false }); };
    const sheetC = open.c && (
        <Sheet id="sheet-c" titleId="t-c" onClose={close('c')} closeLabel="關閉 C" dataAttr={{ 'data-layer': 'c' }}>
            <h2 id="t-c">C</h2><button id="c1">c1</button><button id="c2">c2</button>
        </Sheet>);
    const sheetB = open.b && (
        <Sheet id="sheet-b" titleId="t-b" onClose={close('b')} closeLabel="關閉 B" dataAttr={{ 'data-layer': 'b' }}>
            <h2 id="t-b">B</h2><button id="b1">b1</button>
            <button id="b-combo" role="combobox" aria-expanded="false" aria-haspopup="listbox">combo</button>
            <button id="open-c" onClick={() => set({ c: true })}>open C</button>
            {MODE === 'nested' && sheetC}
        </Sheet>);
    const sheetA = open.a && (
        <Sheet id="sheet-a" titleId="t-a" onClose={close('a')} closeLabel="關閉 A" dataAttr={{ 'data-layer': 'a' }}>
            <h2 id="t-a">A</h2><input id="a-input" aria-label="a" />
            <button id="open-b" onClick={() => set({ b: true })}>open B</button>
            {MODE === 'nested' && sheetB}
        </Sheet>);
    return (
        <div>
            <div style={{ height: 3000 }}>很長的頁面</div>
            <button id="open-a" onClick={() => set({ a: true })}>open A</button>
            {sheetA}
            {MODE !== 'nested' && sheetB}
            {MODE !== 'nested' && sheetC}
        </div>);
};
createRoot(document.getElementById('root')).render(<App />);
`;

const bundled = await build({
    stdin: { contents: ENTRY, resolveDir: ROOT + 'src/ui', loader: 'jsx', sourcefile: 'sheet-stack-harness.jsx' },
    bundle: true, write: false, format: 'iife', jsx: 'automatic', target: 'es2019', loader: { '.js': 'jsx' },
    define: { 'process.env.NODE_ENV': '"production"' }
});
const js = bundled.outputFiles[0].text;
const css = /<style>([\s\S]*?)<\/style>/.exec(fs.readFileSync(ROOT + 'index.html', 'utf8'))[1];

const openPage = async (mode) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'zh-TW' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.setContent(`<!doctype html><html lang="zh-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body><div id="root"></div></body></html>`);
    // setContent 不會重跑 init script，直接設；focusin 紀錄每一次焦點落在哪個視窗（用來抓「焦點閃到別層再被搶回來」）
    await page.evaluate((m) => {
        window.__MODE = m; window.__log = []; window.__fl = [];
        document.addEventListener('focusin', (e) => { const d = e.target.closest && e.target.closest('[role="dialog"]'); window.__fl.push(d ? d.id : (e.target.id || e.target.tagName)); });
    }, mode);
    await page.addScriptTag({ content: js });
    await page.waitForSelector('#open-a');
    const t = {
        page, errors,
        flush: () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 40))))),
        log: () => page.evaluate(() => window.__log.slice()),
        focusLog: () => page.evaluate(() => window.__fl.slice()),
        clearFocusLog: () => page.evaluate(() => { window.__fl.length = 0; }),
        clearLog: () => page.evaluate(() => { window.__log.length = 0; }),
        overflow: () => page.evaluate(() => document.body.style.overflow),
        active: () => page.evaluate(() => (document.activeElement && (document.activeElement.id || document.activeElement.tagName)) || ''),
        count: (sel) => page.locator(sel).count(),
        layerOfFocus: () => page.evaluate(() => { const d = document.activeElement && document.activeElement.closest('[role="dialog"]'); return d ? d.id : ''; }),
        click: async (id) => { await page.click('#' + id); await t.flush(); },
        esc: async () => { await page.keyboard.press('Escape'); await t.flush(); },
        set: async (patch) => { await page.evaluate((p) => window.__set(p), patch); await t.flush(); }
    };
    return t;
};

const scenario = async (label, fn) => {
    try { await fn(); } catch (e) { ok(false, `${label}：測試中斷（${String(e.message).split('\n')[0]}）`); }
};

for (const mode of ['sibling', 'nested']) {
    const T = (s) => `${mode === 'nested' ? '巢狀' : '並列'}：${s}`;

    // ---- 1. 三層疊起來：Esc 一層一層關、焦點一層一層回、捲動鎖到最後才還原 ----
    await scenario(T('1 三層疊起來'), async () => {
        const t = await openPage(mode);
        await t.page.evaluate(() => { document.body.style.overflow = 'auto'; }); // 原本的值要在全部關掉後還原
        await t.click('open-a');
        ok(await t.overflow() === 'hidden' && await t.active() === 'sheet-a', T(`開第一層：鎖捲動、焦點進視窗（${await t.active()}）`));
        await t.click('open-b');
        ok(await t.count('[role="dialog"]') === 2 && await t.active() === 'sheet-b' && await t.overflow() === 'hidden', T('開第二層：兩個視窗、焦點移到上層'));
        await t.click('open-c');
        ok(await t.count('[role="dialog"]') === 3 && await t.active() === 'sheet-c', T('開第三層'));

        await t.esc();
        ok(JSON.stringify(await t.log()) === '["close-c"]' && await t.count('#sheet-c') === 0 && await t.count('#sheet-b') === 1 && await t.count('#sheet-a') === 1, T(`Esc 只關最上層（${JSON.stringify(await t.log())}）`));
        ok(await t.active() === 'open-c' && await t.overflow() === 'hidden', T(`關掉第三層：焦點回到「open C」、捲動仍鎖住（${await t.active()}）`));
        await t.esc();
        ok(JSON.stringify(await t.log()) === '["close-c","close-b"]' && await t.active() === 'open-b' && await t.overflow() === 'hidden', T('再 Esc：只關第二層，焦點回「open B」'));
        await t.esc();
        ok(JSON.stringify(await t.log()) === '["close-c","close-b","close-a"]' && await t.count('[role="dialog"]') === 0, T('再 Esc：第一層關掉，全部關完'));
        ok(await t.active() === 'open-a' && await t.overflow() === 'auto', T(`最後一層關閉：焦點回「open A」、捲動鎖還原成原本的值（${await t.overflow()}）`));
        await t.esc();
        ok((await t.log()).length === 3, T('沒有視窗時按 Esc 沒有任何反應'));
        ok(t.errors.length === 0, T(`頁面錯誤 ${t.errors.join('|')}`));
        await t.page.context().close();
    });

    // ---- 2. Tab 只在最上層循環；展開中的下拉選單自己吃 Esc；關閉鈕只關自己 ----
    await scenario(T('2 Tab 與選單'), async () => {
        const t = await openPage(mode);
        await t.click('open-a'); await t.click('open-b'); await t.click('open-c');
        await t.clearFocusLog();
        for (let i = 0; i < 8; i++) await t.page.keyboard.press('Tab');
        for (let i = 0; i < 5; i++) await t.page.keyboard.press('Shift+Tab');
        const seen = new Set(await t.focusLog());
        ok(seen.size === 1 && seen.has('sheet-c'), T(`三層疊著，Tab／Shift+Tab 只在最上層循環，焦點途中也沒閃到別層（${[...seen].join(',')}）`));
        await t.page.locator('#sheet-c [data-sheet-close]').click(); await t.flush();
        ok(JSON.stringify(await t.log()) === '["close-c"]' && await t.count('#sheet-b') === 1, T('按上層的 × 只關上層'));
        await t.clearFocusLog();
        for (let i = 0; i < 8; i++) await t.page.keyboard.press('Tab');
        const seen2 = new Set(await t.focusLog());
        ok(seen2.size === 1 && seen2.has('sheet-b'), T(`上層關掉後換第二層循環（${[...seen2].join(',')}）`));
        await t.page.focus('#b-combo');
        await t.page.evaluate(() => document.getElementById('b-combo').setAttribute('aria-expanded', 'true'));
        await t.esc();
        ok(await t.count('#sheet-b') === 1 && (await t.log()).length === 1, T('展開中的下拉選單吃掉 Esc，視窗不關'));
        await t.page.evaluate(() => document.getElementById('b-combo').setAttribute('aria-expanded', 'false'));
        await t.esc();
        ok(await t.count('#sheet-b') === 0 && await t.count('#sheet-a') === 1, T('選單收起後 Esc 才關視窗，下層留著'));
        await t.page.context().close();
    });

    // ---- 3. 點背景：只有最上層會被關；剛開啟的 0.4 秒內忽略 ----
    await scenario(T('3 點背景'), async () => {
        const t = await openPage(mode);
        const backdrop = (k) => t.page.evaluate((x) => { const el = document.querySelector(`[data-layer="${x}"]`); if (el) el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); }, k);
        // 開啟後 60 毫秒內點背景：忽略
        await t.page.evaluate(async () => { document.getElementById('open-a').focus(); document.getElementById('open-a').click(); await new Promise(r => setTimeout(r, 60)); const el = document.querySelector('[data-layer="a"]'); if (el) el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
        await t.flush();
        ok(await t.count('#sheet-a') === 1 && (await t.log()).length === 0, T('剛開啟 0.4 秒內點背景不關'));
        await t.click('open-b');
        await t.page.waitForTimeout(450);
        await backdrop('a'); await t.flush();
        ok(await t.count('#sheet-a') === 1 && await t.count('#sheet-b') === 1 && (await t.log()).length === 0, T('B 開著時，點 A 的背景不會關 A（A 不是最上層）'));
        await t.page.mouse.click(5, 5); await t.flush();
        ok(JSON.stringify(await t.log()) === '["close-b"]' && await t.count('#sheet-a') === 1, T(`實際點畫面角落：只關最上層 B（${JSON.stringify(await t.log())}）`));
        // 最後一層改用合成的 mousedown 關閉：真實滑鼠點背景時，瀏覽器在 mousedown 之後的預設動作會把焦點移到 body（舊版同樣如此），
        // 那不是 Sheet 管得到的，所以焦點回原按鈕的檢查用合成事件
        await backdrop('a'); await t.flush();
        ok(JSON.stringify(await t.log()) === '["close-b","close-a"]' && await t.count('[role="dialog"]') === 0, T('再點一次背景：關 A'));
        ok(await t.overflow() === '' && await t.active() === 'open-a', T('全關完：捲動鎖還原、焦點回「open A」') + ` [${JSON.stringify(await t.overflow())}／${await t.active()}]`);
        await t.page.context().close();
    });

    // ---- 4. 下層先被關掉（換頁時整疊一起卸載、或程式先關下層）：不鎖死捲動、不丟焦點、不留殘影 ----
    await scenario(T('4 下層先關'), async () => {
        const t = await openPage(mode);
        await t.page.evaluate(() => { document.body.style.overflow = 'auto'; });
        await t.click('open-a'); await t.click('open-b');
        await t.set({ a: false });
        if (mode === 'sibling') {
            ok(await t.count('#sheet-b') === 1 && await t.overflow() === 'hidden', T('先關下層 A：B 還在，捲動仍鎖住'));
            ok(await t.layerOfFocus() === 'sheet-b', T(`先關下層 A：焦點仍留在上層 B，沒有被拉回頁面（${await t.active()}）`));
            await t.esc();
            ok(JSON.stringify(await t.log()) === '["close-b"]', T('A 沒了以後，Esc 由 B 處理'));
        } else {
            ok(await t.count('[role="dialog"]') === 0, T('先關下層 A：裡面的 B 一起沒了'));
        }
        ok(await t.overflow() === 'auto' && await t.active() === 'open-a', T(`全部關掉：捲動鎖還原、焦點回到最底層的按鈕（${await t.overflow()}／${await t.active()}）`));
        // 疊的紀錄沒有殘留：重新開一個，Esc 只會關它，也不會多出紀錄（巢狀時 B 是被下層連帶卸載的，先把它的開關狀態也歸零）
        await t.set({ a: false, b: false, c: false });
        await t.clearLog();
        await t.click('open-a');
        ok(await t.overflow() === 'hidden', T('下層先關過之後重新開：照常鎖捲動'));
        await t.esc();
        ok(JSON.stringify(await t.log()) === '["close-a"]' && await t.overflow() === 'auto', T('重新開的視窗：Esc 只關它一個'));

        // 三層一起卸載
        await t.click('open-a'); await t.click('open-b'); await t.click('open-c');
        await t.clearLog();
        await t.set({ a: false, b: false, c: false });
        ok(await t.count('[role="dialog"]') === 0 && await t.overflow() === 'auto' && await t.active() === 'open-a', T(`三層同時卸載：捲動鎖還原、焦點回「open A」（${await t.overflow()}／${await t.active()}）`));
        await t.esc();
        ok((await t.log()).length === 0, T('卸載後 Esc 沒有任何反應（沒有留下殘餘的監聽）'));
        ok(t.errors.length === 0, T(`頁面錯誤 ${t.errors.join('|')}`));
        await t.page.context().close();
    });
}

await browser.close();
console.log(`== sheet_stack pass ${counters.pass}, fail ${counters.fail} ==`);
process.exit(counters.fail ? 1 : 0);
