// 職業面板頁的外殼：凍結列（職業晶片與選擇視窗、僅限持有、樹狀｜列表兩顆圖示鈕；日文職業晶片用縮寫、選單用全名）、設定的保存與獨立性、釘住與 scroll-padding、
// 版面（320～1280、中日文、九個職業最長的組合）、本機儲存失敗時照常運作、重置、無障礙。內容區（樹、列表）在後續項目加上。
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { browser, counters, ok, newPage, ROOT, SET_KEY, store, settle, seed, reload, gotoRoute, phone, OWNED_KEY } from './owned_helpers.mjs';
import { init as jpInit } from './jobpanel_helpers.mjs';

const require = createRequire(ROOT + 'package.json');
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const JP_KEY = 'dqsg-memory-simulator:jobpanel-v1';
const answered = { [OWNED_KEY]: { v: 1, answered: true, items: [] } }; // 先標記「已回答第一次詢問」，不讓詢問視窗搶走焦點

const jp = {
    chip: (page) => page.locator('[data-jp-job-chip]'),
    chipText: (page) => page.locator('[data-jp-job-chip]').innerText().then(s => s.trim()),
    own: (page) => page.locator('[data-jp-owned]'),
    mode: (page, m) => page.locator(`[data-jp-mode="${m}"]`),
    pop: (page) => page.locator('#jobpanel-job-pop'),
    active: (page) => page.evaluate(() => (document.activeElement && (document.activeElement.getAttribute('data-pick-job') || document.activeElement.getAttribute('data-jp-job-chip') && 'chip' || document.activeElement.id || document.activeElement.tagName)) || ''),
    pick: async (page, name, category) => {
        await page.locator('[data-jp-job-chip]').click();
        if (category) await page.locator(`#jobpanel-job-pop [data-job-tab="${category}"]`).click();
        await page.locator(`#jobpanel-job-pop [data-pick-job="${name}"]`).click();
        await settle(page, 150);
    }
};
// 兩顆模式圖示鈕：名稱在 aria-label 與 title、沒有可見文字、圖示對輔助科技隱藏；樹狀是節點連線圖（有圓圈）、列表是橫線加項目點（沒有圓圈）
const modeFacts = (page, m) => page.locator(`[data-jp-mode="${m}"]`).evaluate((el) => ({
    label: el.getAttribute('aria-label'), title: el.getAttribute('title'), text: el.textContent.trim(),
    svgs: el.querySelectorAll('svg[aria-hidden="true"]').length, allSvgs: el.querySelectorAll('svg').length, circles: el.querySelectorAll('svg circle').length, paths: el.querySelectorAll('svg path').length
}));
const checkModeIcons = async (page, tag, names) => {
    const tr = await modeFacts(page, 'tree'), li = await modeFacts(page, 'list');
    ok(tr.label === names[0] && tr.title === names[0] && li.label === names[1] && li.title === names[1], `${tag}：圖示鈕的名稱（aria-label 與 title）是「${names[0]}」「${names[1]}」（${tr.label}/${li.label}）`);
    ok(tr.text === '' && li.text === '' && tr.allSvgs === 1 && tr.svgs === 1 && li.allSvgs === 1 && li.svgs === 1, `${tag}：圖示鈕沒有可見文字、各一個對輔助科技隱藏的圖示`);
    ok(tr.circles >= 3 && li.circles === 0 && li.paths >= 6, `${tag}：樹狀是節點連線圖（${tr.circles} 個圓）、列表是橫線與項目點（${li.paths} 筆線、${li.circles} 個圓），兩顆圖示不同`);
};
const gotoJp = async (page) => { await gotoRoute(page, 'jobpanel'); await page.waitForSelector('[data-jobpanel-bar]'); };
const boxes = (page, sels) => page.evaluate((ss) => ss.map(s => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; }), sels);

// ======================== A. 預設、選職業、兩個開關、記住 ========================
for (const [vw, vh] of [[390, 844], [1280, 900]]) {
    const tag = `A 凍結列 ${vw}px`;
    const { page, errors } = await newPage({ width: vw, height: vh }, { initScript: seed(answered) });
    await gotoJp(page);
    ok(await jp.chipText(page) === '聖騎士' && await jp.own(page).getAttribute('aria-pressed') === 'false' && await jp.own(page).getAttribute('data-jp-owned') === 'off', `${tag}：預設是聖騎士、僅限持有關`);
    ok(await jp.mode(page, 'tree').getAttribute('aria-pressed') === 'true' && await jp.mode(page, 'list').getAttribute('aria-pressed') === 'false', `${tag}：預設是樹狀`);
    await checkModeIcons(page, tag, ['樹狀', '列表']);
    ok(await store(page, JP_KEY) === null, `${tag}：還沒動過任何設定就不寫入本機`);
    ok(await page.locator('[data-jobpanel-bar]').getAttribute('data-stuck') === null && (await page.locator('[data-jobpanel-bar] [role="group"]').first().getAttribute('aria-label')) === '職業面板設定', `${tag}：凍結列有名稱、一開始沒有釘住`);
    ok((await jp.chip(page).getAttribute('aria-label')) === '選擇職業（目前：聖騎士）' && await jp.chip(page).getAttribute('aria-expanded') === 'false', `${tag}：職業晶片的名稱含目前職業、收合中`);

    // 選職業視窗
    await jp.chip(page).click();
    ok(await jp.pop(page).isVisible() && await jp.chip(page).getAttribute('aria-expanded') === 'true', `${tag}：點職業晶片開出選擇視窗`);
    ok(await jp.active(page) === '聖騎士', `${tag}：開啟時焦點移到目前的職業（${await jp.active(page)}）`);
    ok(await jp.pop(page).locator('[data-job-tab="上級職"]').getAttribute('aria-selected') === 'true', `${tag}：開在目前職業所屬的類別（上級職）`);
    await page.keyboard.press('Escape'); await settle(page, 150);
    ok(await jp.pop(page).count() === 0 && await jp.active(page) === 'chip', `${tag}：Esc 關閉視窗、焦點回職業晶片`);
    ok(await store(page, JP_KEY) === null, `${tag}：只開關視窗不會寫入`);
    await jp.chip(page).click();
    await page.locator('#jobpanel-title').click(); // 點視窗外面
    await settle(page, 150);
    ok(await jp.pop(page).count() === 0, `${tag}：點視窗外面關閉`);
    await jp.chip(page).click();
    await page.locator('#jobpanel-job-pop [data-bar-pop-close]').click();
    ok(await jp.pop(page).count() === 0 && await jp.active(page) === 'chip', `${tag}：× 關閉、焦點回職業晶片`);
    await jp.chip(page).click();
    await jp.chip(page).click();
    ok(await jp.pop(page).count() === 0, `${tag}：再點一次職業晶片收合`);

    // 換成基本職（要先切到基本職分頁）
    await jp.pick(page, '戰士', '基本職');
    ok(await jp.chipText(page) === '戰士' && await jp.pop(page).count() === 0 && await jp.active(page) === 'chip', `${tag}：選了戰士：晶片換字、視窗收起、焦點回晶片`);
    ok(await page.locator('[data-jobpanel-page]').getAttribute('data-job') === '戰士', `${tag}：頁面狀態同步（data-job）`);
    ok(JSON.stringify(await store(page, JP_KEY)) === JSON.stringify({ v: 1, job: '戰士', ownedOnly: false, mode: 'tree' }), `${tag}：選職業後寫入本機 ${JSON.stringify(await store(page, JP_KEY))}`);
    await jp.chip(page).click();
    ok(await jp.pop(page).locator('[data-job-tab="基本職"]').getAttribute('aria-selected') === 'true' && await jp.active(page) === '戰士', `${tag}：再開時停在基本職、焦點在戰士`);
    await page.keyboard.press('Escape');

    // 僅限持有、模式
    await jp.own(page).click();
    ok(await jp.own(page).getAttribute('aria-pressed') === 'true' && await jp.own(page).getAttribute('data-jp-owned') === 'on', `${tag}：僅限持有打開`);
    await jp.mode(page, 'list').click();
    ok(await jp.mode(page, 'list').getAttribute('aria-pressed') === 'true' && await jp.mode(page, 'tree').getAttribute('aria-pressed') === 'false' && await page.locator('[data-jobpanel-page]').getAttribute('data-mode') === 'list', `${tag}：切到列表（兩顆鈕只有一顆是按下狀態）`);
    ok(JSON.stringify(await store(page, JP_KEY)) === JSON.stringify({ v: 1, job: '戰士', ownedOnly: true, mode: 'list' }), `${tag}：三項都寫入本機`);
    await jp.mode(page, 'list').click();
    ok(await jp.mode(page, 'list').getAttribute('aria-pressed') === 'true', `${tag}：再點同一個模式不會取消（兩者擇一）`);
    // 鍵盤：Tab 順序與 Enter／空白鍵
    await jp.chip(page).focus();
    await page.keyboard.press('Tab');
    ok(await page.evaluate(() => document.activeElement.hasAttribute('data-jp-owned')), `${tag}：Tab 從職業晶片到「僅限持有」`);
    await page.keyboard.press('Space');
    ok(await jp.own(page).getAttribute('aria-pressed') === 'false', `${tag}：空白鍵切換「僅限持有」`);
    await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
    ok(await jp.mode(page, 'tree').getAttribute('aria-pressed') === 'true', `${tag}：Tab 到樹狀、Enter 切回樹狀`);

    // 重新載入：停在職業面板頁、設定都回來
    await reload(page);
    ok(await page.evaluate(() => location.hash) === '#/jobpanel' && await jp.chipText(page) === '戰士' && await jp.own(page).getAttribute('aria-pressed') === 'false' && await jp.mode(page, 'tree').getAttribute('aria-pressed') === 'true', `${tag}：重新載入後職業與開關都記得`);
    // 換頁再回來
    await jp.own(page).click(); await jp.mode(page, 'list').click();
    await gotoRoute(page, 'owned'); await gotoRoute(page, 'jobpanel');
    ok(await jp.chipText(page) === '戰士' && await jp.own(page).getAttribute('aria-pressed') === 'true' && await jp.mode(page, 'list').getAttribute('aria-pressed') === 'true', `${tag}：換到別頁再回來設定還在`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== B. 和編成頁互相獨立；重置設定不清、重置所有本機紀錄才清 ========================
{
    const tag = 'B 獨立與重置';
    const { page, errors } = await newPage({ width: 1280, height: 900 }, { initScript: seed(answered) });
    const composeJob = () => page.locator('[data-ref-chip="job"]').innerText().then(s => s.trim());
    const before = await composeJob();
    await gotoJp(page);
    await jp.pick(page, '賢者');
    await jp.own(page).click();
    await gotoRoute(page, 'compose');
    ok(await composeJob() === before && before.includes('聖騎士'), `${tag}：職業面板換了職業，編成頁的職業不變（${before}）`);
    const set1 = await store(page, SET_KEY);
    ok(!set1 || (set1.job !== '賢者' && set1.ownedOnly !== true), `${tag}：編成頁的設定紀錄沒被影響 ${JSON.stringify(set1)}`);
    // 編成頁換成戰士，職業面板不跟著動
    await page.locator('[data-job-picker="set"] [data-job-tab="基本職"]').click();
    await page.locator('[data-job-picker="set"] [data-pick-job="戰士"]').click();
    await settle(page, 300);
    ok((await composeJob()).includes('戰士'), `${tag}：編成頁真的換成戰士了（${await composeJob()}）`);
    await gotoJp(page);
    ok(await jp.chipText(page) === '賢者' && await jp.own(page).getAttribute('aria-pressed') === 'true', `${tag}：編成頁換職業後，職業面板仍是賢者、僅限持有開著`);
    // 重置設定（編成頁的重置鈕）：不清職業面板的設定
    await gotoRoute(page, 'compose');
    await page.getByRole('button', { name: '重置設定' }).click();
    await settle(page, 400);
    ok(JSON.stringify(await store(page, JP_KEY)) === JSON.stringify({ v: 1, job: '賢者', ownedOnly: true, mode: 'tree' }), `${tag}：按「重置設定」後職業面板的設定還在 ${JSON.stringify(await store(page, JP_KEY))}`);
    await gotoJp(page);
    ok(await jp.chipText(page) === '賢者', `${tag}：重置設定後職業面板頁仍是賢者`);
    // 重置所有本機紀錄：一起清掉
    await gotoRoute(page, 'settings');
    await page.locator('[data-settings-reset-all]').click();
    const nav = page.waitForNavigation();
    await page.locator('[data-reset-all-confirm]').click();
    await nav;
    await page.waitForSelector('[data-portrait-strip]', { state: 'attached' });
    ok(await store(page, JP_KEY) === null, `${tag}：「重置所有本機紀錄」把職業面板的設定一起清掉`);
    await page.evaluate(() => { location.hash = '#/jobpanel'; });
    await page.waitForSelector('[data-jobpanel-bar]');
    ok(await jp.chipText(page) === '聖騎士' && await jp.own(page).getAttribute('aria-pressed') === 'false' && await jp.mode(page, 'tree').getAttribute('aria-pressed') === 'true', `${tag}：清掉後回到預設`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== C. 本機儲存壞掉或被封鎖時照常運作 ========================
{
    const tag = 'C 儲存失敗';
    // 1. 紀錄是壞掉的 JSON、內容亂寫
    for (const [label, raw] of [['不是合法 JSON', '{壞掉'], ['職業不存在', JSON.stringify({ job: '勇者', ownedOnly: 'yes', mode: 'grid' })], ['是陣列', '[1,2]']]) {
        const { page, errors } = await newPage({ width: 390, height: 844 }, { initScript: seed(answered) + `;localStorage.setItem(${JSON.stringify(JP_KEY)}, ${JSON.stringify(raw)});` });
        await gotoJp(page);
        ok(await jp.chipText(page) === '聖騎士' && await jp.own(page).getAttribute('aria-pressed') === 'false' && await jp.mode(page, 'tree').getAttribute('aria-pressed') === 'true', `${tag}：${label} → 用預設`);
        ok(errors.length === 0, `${tag}：${label}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
    // 2. 讀寫都丟錯（無痕視窗、空間被封鎖）：頁面照常運作，設定只留在這次開著的頁面
    {
        const block = `(() => { const s = Storage.prototype; const g = s.getItem, st = s.setItem; s.getItem = function (k) { if (String(k).includes('jobpanel')) throw new Error('blocked'); return g.call(this, k); }; s.setItem = function (k, v) { if (String(k).includes('jobpanel')) throw new Error('quota'); return st.call(this, k, v); }; })();`;
        const { page, errors } = await newPage({ width: 390, height: 844 }, { initScript: seed(answered) + ';' + block });
        await gotoJp(page);
        ok(await jp.chipText(page) === '聖騎士', `${tag}：讀取被封鎖 → 預設職業`);
        await jp.pick(page, '遊俠'); await jp.own(page).click(); await jp.mode(page, 'list').click();
        ok(await jp.chipText(page) === '遊俠' && await jp.own(page).getAttribute('aria-pressed') === 'true' && await jp.mode(page, 'list').getAttribute('aria-pressed') === 'true', `${tag}：寫入被封鎖時，畫面上的選擇照樣運作`);
        await gotoRoute(page, 'compose'); await gotoRoute(page, 'jobpanel');
        ok(await page.locator('[data-jobpanel-bar]').isVisible(), `${tag}：換頁再回來也沒壞`);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
}

// ======================== D. 釘住：凍結列釘在標題列下方、scroll-padding、離開頁面還原 ========================
for (const [vw, vh] of [[390, 760], [1280, 700]]) {
    const tag = `D 釘住 ${vw}px`;
    const { page, errors } = await newPage({ width: vw, height: vh }, { initScript: seed(answered) });
    await gotoJp(page);
    // 目前還沒有內容：塞一段很長的測試內容，並在 1500px 處放一個記號
    await page.evaluate(() => {
        const body = document.querySelector('[data-jobpanel-body]');
        body.style.minHeight = '4000px';
        const mark = document.createElement('div'); mark.id = 'jp-mark'; mark.style.cssText = 'position:absolute;top:1500px;height:40px;width:100%'; mark.textContent = 'mark';
        body.style.position = 'relative'; body.appendChild(mark);
    });
    const geom = async () => page.evaluate(() => {
        const bar = document.querySelector('[data-jobpanel-bar]').getBoundingClientRect(); const h = document.querySelector('[data-app-header]').getBoundingClientRect();
        return { barTop: bar.top, barBottom: bar.bottom, hdrBottom: h.bottom, stuck: document.querySelector('[data-jobpanel-bar]').getAttribute('data-stuck'), pad: getComputedStyle(document.documentElement).getPropertyValue('--jp-pad'), sp: document.documentElement.style.scrollPaddingTop, cover: (() => { const c = document.querySelector('[data-jobpanel-status-cover]'); return !!c && getComputedStyle(c).display !== 'none'; })() };
    });
    let g = await geom();
    ok(g.stuck === null && !g.cover, `${tag}：沒捲動時不顯示釘住狀態`);
    await page.evaluate(() => window.scrollTo(0, 700)); await settle(page, 200);
    g = await geom();
    const expectTop = phone(vw) ? 0 : g.hdrBottom;
    ok(Math.abs(g.barTop - expectTop) <= 1.5, `${tag}：捲動後凍結列釘在${phone(vw) ? '畫面最上方' : '標題列正下方'}（${Math.round(g.barTop)} ≈ ${Math.round(expectTop)}）`);
    ok(g.stuck === 'true' && g.cover === phone(vw), `${tag}：釘住後有陰影狀態${phone(vw) ? '、狀態列底色' : '（桌機沒有狀態列底色）'}`);
    const padPx = parseFloat(g.pad);
    ok(Math.abs(padPx - (g.barBottom + 6)) <= 1.5 && g.sp === g.pad.trim(), `${tag}：--jp-pad ＝ 釘住的列底緣＋6px，且同步成整頁的 scroll-padding-top（${g.pad.trim()}／${g.sp}）`);
    // scrollIntoView 的目標不會被釘住的列蓋住
    await page.evaluate(() => document.getElementById('jp-mark').scrollIntoView({ block: 'start', behavior: 'instant' })); await settle(page, 200);
    const mt = await page.evaluate(() => ({ m: document.getElementById('jp-mark').getBoundingClientRect().top, bb: document.querySelector('[data-jobpanel-bar]').getBoundingClientRect().bottom }));
    ok(mt.m >= mt.bb - 1, `${tag}：scrollIntoView 停下來的目標在凍結列下方（目標 ${Math.round(mt.m)}、列底 ${Math.round(mt.bb)}）`);
    // 釘住時開職業視窗：視窗在凍結列下方、不超出畫面寬度
    await jp.chip(page).click();
    const pb = await boxes(page, ['#jobpanel-job-pop', '[data-jobpanel-bar]']);
    ok(pb[0].t >= pb[1].b - 14 && pb[0].l >= 0 && pb[0].r <= vw, `${tag}：釘住時職業視窗緊接在凍結列下方、沒超出畫面`);
    await page.keyboard.press('Escape');
    // 離開頁面：變數與 scroll-padding 都還原
    await gotoRoute(page, 'compose');
    const left = await page.evaluate(() => ({ v: document.documentElement.style.getPropertyValue('--jp-pad'), sp: document.documentElement.style.scrollPaddingTop }));
    ok(left.v === '' && left.sp === '', `${tag}：離開職業面板後 --jp-pad 與 scroll-padding-top 都清掉`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== E. 版面：320～1280、中日文、最長的職業名稱，不橫向捲動、不重疊、點擊區夠大 ========================
const JOBS_ZH_JA = [['戰士', 'zh-TW'], ['戰鬥大師', 'zh-TW'], ['戰鬥大師', 'ja-JP'], ['魔法使', 'ja-JP'], ['聖騎士', 'ja-JP']];
for (const vw of [320, 340, 390, 768, 1280]) {
    for (const [job, locale] of JOBS_ZH_JA) {
        const tag = `E 版面 ${vw}px ${locale} ${job}`;
        const state = JSON.stringify({ v: 1, job, ownedOnly: true, mode: 'list' });
        const { page, errors } = await newPage({ width: vw, height: 800 }, { locale, initScript: seed(answered) + `;localStorage.setItem(${JSON.stringify(JP_KEY)}, ${JSON.stringify(state)});` });
        await gotoJp(page);
        const b = await boxes(page, ['[data-jp-job-chip]', '[data-jp-owned]', '[data-jp-mode="tree"]', '[data-jp-mode="list"]', '[data-jobpanel-bar]']);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        ok(over <= 0, `${tag}：沒有橫向捲動（${over}px）`);
        ok(b.slice(0, 4).every(r => r.l >= 0 && r.r <= vw), `${tag}：四個控制項都在畫面內`);
        const items = b.slice(0, 4);
        const sepOk = items.every((r, i) => items.every((q, j) => j <= i || r.r <= q.l + 0.5 || q.r <= r.l + 0.5 || r.b <= q.t + 0.5 || q.b <= r.t + 0.5));
        ok(sepOk, `${tag}：控制項互不重疊`);
        ok(items.every(r => r.h >= 32) && items[0].w >= 44 && items[1].w >= 44 && items[2].w >= 40 && items[3].w >= 40, `${tag}：點擊區夠大（高 ≥ 32px、晶片與開關寬 ≥ 44px、圖示鈕寬 ≥ 40px：${items.map(r => Math.round(r.w) + '×' + Math.round(r.h)).join(' ')}）`);
        const oneRow = Math.abs(items[0].t - items[3].t) < 8;
        if (vw >= 340) ok(oneRow, `${tag}：凍結列一行`);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
}
{
    // 窄機＋日文最長組合會換成兩行，換行後仍整齊（切換鈕靠右、不超出）
    const state = JSON.stringify({ v: 1, job: '戰鬥大師', ownedOnly: true, mode: 'tree' });
    const { page } = await newPage({ width: 320, height: 800 }, { locale: 'ja-JP', initScript: seed(answered) + `;localStorage.setItem(${JSON.stringify(JP_KEY)}, ${JSON.stringify(state)});` });
    await gotoJp(page);
    const b = await boxes(page, ['[data-jp-job-chip]', '[data-jp-mode="list"]']);
    ok(b[1].t > b[0].b - 4 && b[1].r <= 320 && b[1].r >= 320 - 20, 'E 版面 320px ja 戰鬥大師：放不下時切換鈕換到第二行、靠右、不超出畫面');
    await page.context().close();
}

// ======================== E1. 樹頂配置控制列與「回到頂端」鈕（取代原本的窄螢幕晶片縮寫）========================
// 「已填 N/11 ›」與「自動填滿」在樹狀白底框內、圖例上方，不在凍結列；凍結列因此 320～390 寬（僅限持有開／關）都是一行
for (const [vw, locale, ownedOnly] of [[390, 'zh-TW', true], [390, 'ja-JP', true], [375, 'zh-TW', true], [360, 'ja-JP', true], [340, 'zh-TW', true], [320, 'ja-JP', true], [320, 'zh-TW', false], [768, 'zh-TW', false], [1280, 'ja-JP', false]]) {
    const ja = locale === 'ja-JP';
    const tag = `E1 控制列 ${vw}px ${locale}${ownedOnly ? ' 僅限持有' : ''}`;
    // 持有三分之一的記憶體（jpInit）：自動填滿有東西可填，按鈕文字是帶「可多填 N 格」的完整版（最長的情形）
    const { page, errors } = await newPage({ width: vw, height: 800 }, { locale, initScript: jpInit('聖騎士', 'tree', ownedOnly) });
    await gotoJp(page);
    const f = await page.evaluate(() => {
        const bar = document.querySelector('[data-jobpanel-bar]'), box = document.querySelector('[data-jobpanel-treebox]');
        const row = box.querySelector('[data-jp-fillrow]'), legend = box.querySelector('[data-jpt-legend]');
        const chip = row.querySelector('[data-jp-fill-chip]'), auto = row.querySelector('[data-jp-fillrow-auto]');
        const r = (e) => { const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom, l: b.left, r: b.right }; };
        return {
            inBar: bar.querySelectorAll('[data-jp-fill-chip],[data-jp-fillrow-auto]').length, rowBeforeLegend: !!(row.compareDocumentPosition(legend) & Node.DOCUMENT_POSITION_FOLLOWING),
            chipText: chip.innerText.replace(/\s+/g, ''), chipAcc: chip.getAttribute('aria-label'), autoText: auto.innerText.replace(/\s+/g, ''), autoDisabled: auto.getAttribute('aria-disabled'), autoAcc: auto.getAttribute('aria-label'), gain: (auto.querySelector('[data-jp-fillrow-gain]') || {}).textContent || '',
            rc: r(chip), ra: r(auto), box: r(box), row: r(row), legend: r(legend), job: r(bar.querySelector('[data-jp-job-chip]')), mode: r(bar.querySelector('[data-jp-mode="list"]')),
            over: document.documentElement.scrollWidth - document.documentElement.clientWidth
        };
    });
    ok(f.inBar === 0, `${tag}：凍結列裡沒有「已填」晶片與自動填滿鈕`);
    ok(f.rowBeforeLegend && f.row.b <= f.legend.t + 1, `${tag}：控制列在圖例上方`);
    ok(f.rc.l >= f.box.l && f.ra.r <= f.box.r && f.rc.t >= f.box.t && f.ra.b <= f.box.b, `${tag}：兩顆鈕都在白底框內`);
    ok(f.chipText === (ja ? '配置0/11' : '已填0/11'), `${tag}：晶片文字（${f.chipText}）`);
    ok(f.chipAcc === (ja ? 'メモリパネルの配置：11枠中0枠を配置済み' : '記憶體面板配置，已填 0 格，共 11 格'), `${tag}：晶片的無障礙名稱（${f.chipAcc}）`);
    ok(f.autoText.startsWith(ja ? '自動配置' : '自動填滿') && f.autoDisabled === null, `${tag}：自動填滿鈕可用（${f.autoText}）`);
    const gn = f.gain.replace('+', '');
    ok(/^\+\d+$/.test(f.gain) && f.autoAcc === (ja ? `自動配置（あと${gn}枠）` : `自動填滿（可多填 ${gn} 格）`), `${tag}：可多填時尾端是「+N」徽章，完整句在無障礙名稱（${f.gain}／${f.autoAcc}）`);
    ok(Math.abs(f.job.t - f.mode.t) < 8, `${tag}：凍結列一行`);
    ok(Math.abs(f.rc.t - f.ra.t) < 8, `${tag}：控制列一行（${Math.round(f.rc.t)}／${Math.round(f.ra.t)}）`);
    ok(f.over <= 0, `${tag}：沒有橫向捲動（${f.over}px）`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}
{
    // 回到頂端鈕、自動填滿／清除沒有提示條（只有 sr-only 狀態區）、沒有變動時按鈕變淡（aria-disabled）
    for (const [vw, vh, locale] of [[390, 844, 'zh-TW'], [1280, 900, 'ja-JP']]) {
        const ja = locale === 'ja-JP';
        const tag = `E1b 回頂端 ${vw}px ${locale}`;
        const { page, errors } = await newPage({ width: vw, height: vh }, { locale, initScript: jpInit('聖騎士', 'tree', false) });
        await gotoJp(page);
        const top = page.locator('[data-jp-top]');
        const scrollTo = async (y) => { await page.evaluate((yy) => window.scrollTo(0, yy), y); await settle(page, 150); };
        ok(await top.count() === 0, `${tag}：在頂端時沒有回頂端鈕`);
        await scrollTo(1500);
        ok(await top.count() === 1, `${tag}：捲到控制列後面，出現回頂端鈕`);
        const t1 = await top.evaluate((e) => { const r = e.getBoundingClientRect(); return { b: r.bottom, r: r.right, w: r.width, label: e.getAttribute('aria-label'), title: e.getAttribute('title'), text: e.textContent.trim(), vh: window.innerHeight, vw: document.documentElement.clientWidth }; });
        ok(t1.label === (ja ? 'ページの先頭へ' : '回到頂端') && t1.title === t1.label && t1.text === '', `${tag}：名稱在 aria-label 與 title、沒有可見文字（${t1.label}）`);
        ok(t1.r <= t1.vw - 8 && t1.b <= t1.vh - 8 && t1.w >= 36, `${tag}：在畫面右下、不貼邊、夠大（${Math.round(t1.r)}／${Math.round(t1.b)}）`);
        await top.focus(); // 鍵盤使用者停在鈕上，用 Home／PageUp 捲回上面
        await scrollTo(30);
        ok(await top.count() === 0, `${tag}：回到上面（控制列看得到）就消失`);
        ok(await page.evaluate(() => !!document.activeElement && document.activeElement.hasAttribute('data-jp-fill-chip')), `${tag}：鈕消失時焦點移到「已填」晶片，不掉到頁面最上層`);
        await scrollTo(1500);
        await top.click(); await settle(page, 150);
        const after = await page.evaluate(() => ({ y: window.scrollY, chip: document.activeElement && document.activeElement.hasAttribute('data-jp-fill-chip') }));
        ok(after.y === 0 && after.chip, `${tag}：按下直接跳到頂端、焦點在「已填」晶片（y=${after.y}）`);
        ok(await top.count() === 0, `${tag}：跳完後鈕消失`);
        // 底部卡開著：鈕在卡的上方
        await page.locator('[data-jpt-coin="1"]').click(); await settle(page, 150);
        await scrollTo(1500);
        const g = await page.evaluate(() => { const t = document.querySelector('[data-jp-top]'), d = document.querySelector('[data-jobpanel-dock]'); return t && d ? { tb: t.getBoundingClientRect().bottom, dt: d.getBoundingClientRect().top } : null; });
        ok(g && g.tb <= g.dt - 4, `${tag}：底部卡開著，回頂端鈕在卡的上方（${g && Math.round(g.tb)}／${g && Math.round(g.dt)}）`);
        await page.keyboard.press('Escape'); await settle(page, 100);
        await scrollTo(0);
        // 自動填滿（控制列）：沒有提示條，只有 sr-only 狀態區；填完沒有可再變動的 → 變淡
        const auto = page.locator('[data-jp-fillrow-auto]');
        await auto.click(); await settle(page, 200);
        const a1 = await page.evaluate(() => ({ toast: document.querySelectorAll('[data-toast-text],[data-toast-action]').length, live: document.querySelector('[data-jp-live]').textContent.trim(), n: Number(document.querySelector('[data-jp-fill-chip]').dataset.jpFillN), dis: document.querySelector('[data-jp-fillrow-auto]').getAttribute('aria-disabled'), notice: !!document.querySelector('[data-jp-notice]'), focusAuto: document.activeElement && document.activeElement.hasAttribute('data-jp-fillrow-auto') }));
        ok(a1.toast === 0, `${tag}：自動填滿後沒有提示條`);
        ok(a1.n > 0 && a1.live.includes(`${a1.n}`) && a1.live.length > 5, `${tag}：狀態區有朗讀文字、晶片數字更新（${a1.n}／${a1.live}）`);
        ok(a1.dis === 'true' && a1.focusAuto && !a1.notice, `${tag}：填完後自動填滿鈕變淡（aria-disabled）、焦點還在鈕上、提醒卡消失`);
        const live1 = a1.live;
        await auto.click({ force: true }); await settle(page, 150); // aria-disabled 不是 disabled：真的點得到，Playwright 要 force
        ok(await page.evaluate(() => document.querySelector('[data-jp-live]').textContent.trim()) === live1, `${tag}：變淡時按了不做事、不重新朗讀`);
        // 清除（配置視窗）：視窗收起、沒有提示條、沒有復原
        await page.locator('[data-jp-fill-chip]').click(); await settle(page, 200);
        await page.locator('[data-jp-fill-clear]').click(); await settle(page, 250);
        const c1 = await page.evaluate(() => ({ toast: document.querySelectorAll('[data-toast-text],[data-toast-action]').length, sheet: !!document.querySelector('[data-jobpanel-fill]'), n: Number(document.querySelector('[data-jp-fill-chip]').dataset.jpFillN), live: document.querySelector('[data-jp-live]').textContent.trim(), chip: document.activeElement && document.activeElement.hasAttribute('data-jp-fill-chip') }));
        ok(!c1.sheet && c1.n === 0 && c1.toast === 0 && c1.chip, `${tag}：清除後視窗關閉、已填 0、沒有提示條、焦點回「已填」晶片`);
        ok(c1.live !== live1 && c1.live.includes(ja ? 'クリア' : '清除'), `${tag}：狀態區朗讀清除結果（${c1.live}）`);
        // 列表模式沒有控制列與回頂端鈕
        await page.locator('[data-jp-mode="list"]').click(); await settle(page, 150);
        await scrollTo(1500);
        ok(await page.locator('[data-jp-fillrow], [data-jp-top]').count() === 0, `${tag}：列表模式沒有控制列、沒有回頂端鈕`);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
}

// ======================== E2. 九個職業 × 中日文：晶片文字（日文縮寫／繁中全名）、無障礙名稱含看得到的字、選單一律全名、340px 一行 ========================
{
    const JOBS = ['戰士', '魔法使', '僧侶', '武術家', '盜賊', '聖騎士', '賢者', '遊俠', '戰鬥大師'];
    const FULL_JA = { '戰士': '戦士', '魔法使': '魔法使い', '僧侶': '僧侶', '武術家': '武闘家', '盜賊': '盗賊', '聖騎士': 'パラディン', '賢者': '賢者', '遊俠': 'レンジャー', '戰鬥大師': 'バトルマスター' };
    const SHORT_JA = { '聖騎士': 'パラ', '遊俠': 'レンジャ', '戰鬥大師': 'バトマス' };
    for (const locale of ['zh-TW', 'ja-JP']) {
        const ja = locale === 'ja-JP';
        for (const job of JOBS) {
            const tag = `E2 ${locale} ${job}`;
            // 樹狀模式量「一行」：「已填」晶片已不在凍結列，340px 樹狀、列表一樣一行
            const state = JSON.stringify({ v: 1, job, ownedOnly: true, mode: 'tree' });
            const { page, errors } = await newPage({ width: 340, height: 800 }, { locale, initScript: seed(answered) + `;localStorage.setItem(${JSON.stringify(JP_KEY)}, ${JSON.stringify(state)});` });
            await gotoJp(page);
            const full = ja ? FULL_JA[job] : job;
            const short = ja ? (SHORT_JA[job] || full) : job;
            const shown = await jp.chipText(page);
            ok(shown === short, `${tag}：晶片顯示「${short}」（實際「${shown}」）`);
            const acc = await jp.chip(page).getAttribute('aria-label');
            ok(acc.includes(full) && acc.includes(shown), `${tag}：晶片的無障礙名稱含全名與看得到的字（${acc}）`);
            ok(acc === (ja ? `職業を選ぶ（現在：${full.includes(short) ? full : full + '／' + short}）` : `選擇職業（目前：${job}）`), `${tag}：無障礙名稱格式（${acc}）`);
            const b = await boxes(page, ['[data-jp-job-chip]', '[data-jp-mode="list"]']);
            ok(Math.abs(b[0].t - b[1].t) < 8, `${tag}：340px 凍結列一行`);
            await jp.chip(page).click();
            const names = await jp.pop(page).locator('[data-pick-job]').evaluateAll(els => els.map(e => e.textContent.trim()));
            ok(names.includes(full) || names.some(n => n.includes(full)), `${tag}：選單裡是全名「${full}」（${names.join('、')}）`);
            ok(!names.some(n => Object.values(SHORT_JA).some(sh => n === sh && !Object.values(FULL_JA).includes(sh))), `${tag}：選單裡沒有縮寫`);
            await page.keyboard.press('Escape');
            if (job === '戰士') await checkModeIcons(page, tag, ja ? ['ツリー', 'リスト'] : ['樹狀', '列表']);
            ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
            await page.context().close();
        }
    }
    // 日文：切到上級職時選單裡四個上級職都是全名（縮寫只出現在晶片）
    const { page } = await newPage({ width: 390, height: 800 }, { locale: 'ja-JP', initScript: seed(answered) });
    await gotoJp(page);
    await jp.chip(page).click();
    const adv = await jp.pop(page).locator('[data-pick-job]').evaluateAll(els => els.map(e => e.textContent.trim()));
    ok(['パラディン', 'レンジャー', 'バトルマスター', '賢者'].every(n => adv.some(a => a.includes(n))), `E2 ja 上級職選單全名（${adv.join('、')}）`);
    await page.context().close();
}

// ======================== F. 無障礙（axe）：收合、職業視窗展開、日文、深色 ========================
{
    const scan = async (page, tag, contrast = true) => {
        await settle(page, 200);
        const r = await page.evaluate(async ([src, c]) => {
            if (!window.axe) (0, eval)(src);
            const res = await window.axe.run(document, { resultTypes: ['violations'], rules: c ? {} : { 'color-contrast': { enabled: false } } });
            return res.violations.map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, sample: v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' ; ') }));
        }, [axeSource, contrast]);
        ok(r.length === 0, `${tag}：axe 違規 ${JSON.stringify(r)}`);
    };
    for (const [vw, vh, locale, dark] of [[390, 844, 'zh-TW', false], [1280, 900, 'zh-TW', false], [390, 844, 'ja-JP', false], [1280, 900, 'zh-TW', true]]) {
        const tag = `F axe ${vw}px ${locale}${dark ? ' 深色' : ''}`;
        const { page, errors } = await newPage({ width: vw, height: vh }, { locale, initScript: seed(answered) });
        if (dark) await page.emulateMedia({ colorScheme: 'dark' });
        await gotoJp(page);
        await scan(page, `${tag} 預設`);
        await jp.own(page).click();
        await scan(page, `${tag} 僅限持有開`, !dark);
        await jp.chip(page).click();
        await scan(page, `${tag} 職業視窗展開`, !dark);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
}

await browser.close();
console.log(`== jobpanel_ui_shell pass ${counters.pass}, fail ${counters.fail} ==`);
process.exit(counters.fail ? 1 : 0);
