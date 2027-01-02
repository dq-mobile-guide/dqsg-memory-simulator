// 職業面板頁・自動填滿的介面測試（對象是自動填滿的畫面，純邏輯另在 jobpanel_fill.test.mjs，控制列／回到頂端／無提示條另在 jobpanel_ui_shell.mjs，Tab 順序另在 jobpanel_ui_tree.mjs）：
//   A 「記憶體面板配置」視窗：晶片打開與 Esc 關閉、進度小幣、逐格列（自動／手動）、缺口列（原因文字與「只有 1 隻才點名」）、自動填滿與清除（關視窗、結果、存檔、朗讀）、
//     沒有東西可填、重新載入還原、「重置設定」不清／「重置所有本機紀錄」清掉
//   B 樹幣與放置列：放了記憶體的幣（頭像＋自動／手動章、無障礙名稱）與沒放的幣（數字幣）、沒有頭像時的「Cost N」圓、圖例三項、
//     底部卡的放置列（自動／手動／尚未放置＋原因）、✕ 移除（結果、焦點、不誤報「可再填」）、名單頭像的標記（✓ 本格／別格小幣）、列表模式沒有任何標記
//   C 提醒卡、D 小面板頁尾與「看全部」標記、E 持有變動與壞資料（同一支檔案）
// 預期值都由 src/logic 的 autoFill／gapRows／refillPlan 在 Node 算（輸入與頁面相同的持有資料），畫面只負責「照實呈現」；
// 加上幾個寫死的字串與數字（繁中／日文），防止文字或規則被悄悄改掉。
import fs from 'node:fs';
import { browser, counters, ok, store, settle, reload, seed, newPage, gotoRoute, OWNED_KEY } from './owned_helpers.mjs';
import { ROOT } from './harness.mjs';
import { sanitizeNo } from '../src/logic/csv.js';
import { DICTIONARY } from '../src/i18n.js';
import { jobPanelByName } from '../src/data/job-panels.js';
import { matchPanel } from '../src/logic/job-panel.js';
import { autoFill, gapRows, refillPlan } from '../src/logic/job-panel-fill.js';
import { FILL_STATE_KEY, ownedSignature } from '../src/data/job-panel-fill-state.js';
import { ALL_JOBS, JP_KEY, byId, expectOf, gotoJp, jp, ownedSeed, qtyById, real, scan } from './jobpanel_helpers.mjs';

// ---------------------------------------------------------------- 預期值與資料
const LANG = { 'zh-TW': 'zh-TW', 'ja-JP': 'ja' };
const T = (lang) => (key, ...a) => { const v = DICTIONARY[lang][key]; return v === undefined ? key : typeof v === 'function' ? v(...a) : v; };
const SHORT = { 'zh-TW': (m) => m.cName || m.jpName, 'ja-JP': (m) => m.jpName };
const COUNT = (s) => Object.keys(s).length;
// 有沒有頭像檔（沒有的記憶體在樹上是「Cost N」圓；測試頁對不存在的檔回 404，和正式站一樣）
const hasIcon = (m) => fs.existsSync(`${ROOT}memory-icons/${sanitizeNo(m.no)}.webp`);
const NOS = (placement) => Object.keys(placement).map(Number).sort((a, b) => a - b);
const jobId = (job) => jobPanelByName(job).id;
const sigOf = (job) => ownedSignature(jobPanelByName(job), real, qtyById);
const entriesOf = (placement, lockedNos = []) => Object.fromEntries(Object.entries(placement).map(([no, id]) => {
    const m = byId.get(id);
    return [no, { no: sanitizeNo(m.no), name: m.jpName, locked: lockedNos.includes(Number(no)) }];
}));
const fillOf = (job) => autoFill(jobPanelByName(job), real, { qtyById });
const gapsOf = (job, placement, locked = []) => gapRows(jobPanelByName(job), real, { qtyById, placement, locked });
// 缺口列的文字（獨立於 gapText 再寫一份）
const gapTextOf = (Tt, short, g) => {
    const only = g.onlyId !== null ? short(byId.get(g.onlyId)) : null;
    if (g.kind === 'noMatch') return Tt('fillGapNoMatch');
    if (g.kind === 'notOwned') return only ? Tt('fillGapNotOwnedOnly', only) : Tt('fillGapNotOwned', g.matchCount);
    if (g.kind === 'unplaced') return Tt('fillGapUnplaced', g.ownedCount);
    if (only && g.heldAt !== null) return Tt(g.heldManual ? 'fillGapTakenOnlyManual' : 'fillGapTakenOnly', only, g.heldAt) + (g.willMove ? Tt('fillGapWillMove') : '');
    return Tt('fillGapTaken');
};
// 按「自動填滿」之後朗讀的文字（沒有調整手動時）
const autoMessage = (Tt, short, res) => {
    const nos = NOS(res.placement);
    const parts = nos.slice(0, 2).map(no => Tt('fillToastPut', no, short(byId.get(res.placement[no]))));
    if (nos.length > 2) parts.push(Tt('fillToastMore', nos.length - 2));
    return [Tt('fillToastDone', res.filled, res.total), parts.join('；')].filter(Boolean).join('：');
};
// 一隻記憶體只有它能放進某一格（持有）、但它也符合另一格，那一格還有別的持有候選：手動把它放在「另一格」→ 原本那格出現「唯一能放的…手動放在…」缺口
const findTakenOnly = () => {
    for (const job of ALL_JOBS) {
        const d = jobPanelByName(job);
        for (const p of d.panels) {
            const matches = real.filter(m => matchPanel(m, p));
            if (matches.length !== 1 || !(qtyById.get(matches[0].id) > 0)) continue;
            const m = matches[0];
            for (const q of d.panels) {
                if (q.no === p.no || !matchPanel(m, q)) continue;
                if (real.some(x => x.id !== m.id && qtyById.get(x.id) > 0 && matchPanel(x, q))) return { job, p: p.no, q: q.no, id: m.id };
            }
        }
    }
    return null;
};

// ---------------------------------------------------------------- 開頁
// entries＝這個職業的配置（存檔格式）；ack＝記下目前的持有簽章（不出提醒卡）；owned＝false 時一隻都沒持有
const initFill = (job, { mode = 'tree', entries = null, ack = true, owned = true } = {}) => {
    const items = { [JP_KEY]: { v: 1, job, mode, ownedOnly: false } };
    if (owned) Object.assign(items, ownedSeed); else items[OWNED_KEY] = { v: 1, answered: true, items: [] };
    // ack：true＝目前的持有簽章（不出提醒卡）、false＝沒記過、字串＝記成那個簽章（和現在不同＝持有變動過）
    if (entries || ack) items[FILL_STATE_KEY] = { v: 1, jobs: entries ? { [jobId(job)]: entries } : {}, ...(ack ? { ack: { [jobId(job)]: ack === true ? sigOf(job) : ack } } : {}) };
    return seed(items);
};
const openFill = async (viewport, { locale = 'zh-TW', job = '聖騎士', icons = 'all', ...rest } = {}) => {
    const r = await newPage(viewport, { locale, icons, initScript: initFill(job, rest) });
    await gotoJp(r.page);
    return r;
};

// ---------------------------------------------------------------- 讀畫面
const chipInfo = (page) => page.evaluate(() => {
    const c = document.querySelector('[data-jp-fill-chip]');
    return c ? { n: Number(c.dataset.jpFillN), text: c.textContent.trim(), label: c.getAttribute('aria-label') } : null;
});
const rowAuto = (page) => page.evaluate(() => {
    const b = document.querySelector('[data-jp-fillrow-auto]');
    const g = b.querySelector('[data-jp-fillrow-gain]');
    return { disabled: b.getAttribute('aria-disabled') === 'true', gain: g ? g.textContent.trim() : null, label: b.getAttribute('aria-label') };
});
const live = (page) => page.evaluate(() => document.querySelector('[data-jp-live]').textContent.replace(/\u00A0/g, '').trim());
const chipFocused = (page) => page.evaluate(() => !!document.activeElement && document.activeElement.hasAttribute('data-jp-fill-chip'));
const sheetGone = (page) => page.waitForSelector('[data-jobpanel-fill]', { state: 'detached', timeout: 3000 }).then(() => true, () => false);
const openSheet = async (page) => { await page.locator('[data-jp-fill-chip]').click(); await page.waitForSelector('[data-jobpanel-fill]'); await settle(page, 150); };
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const sheetInfo = (page) => page.evaluate(() => {
    const s = document.querySelector('[data-jobpanel-fill]');
    if (!s) return null;
    const auto = s.querySelector('[data-jp-fill-auto]');
    const clear = s.querySelector('[data-jp-fill-clear]');
    const prog = s.querySelector('[data-jp-fill-progress]');
    const pc = [...prog.querySelectorAll('[data-jp-coin]')];
    const n = (x) => x.innerText.replace(/\s+/g, ' ').trim();
    return {
        title: s.querySelector('#jobpanel-fill-title').textContent.trim(), sub: s.querySelector('[data-jp-fill-sub]').textContent.trim(),
        prog: { role: prog.getAttribute('role'), label: prog.getAttribute('aria-label'), nums: pc.map(c => c.textContent.trim()).join(','), dim: pc.filter(c => c.dataset.jpCoinDim === 'true').length },
        auto: { text: auto.textContent.trim(), disabled: auto.disabled }, clear: { text: clear.textContent.trim(), disabled: clear.disabled },
        nothing: s.querySelector('[data-jp-fill-nothing]') ? s.querySelector('[data-jp-fill-nothing]').textContent.trim() : null,
        note: s.querySelector('[data-jp-fill-note]').textContent.trim(),
        rows: [...s.querySelectorAll('[data-jp-fill-row]')].map(li => ({ no: Number(li.dataset.jpFillRow), kind: li.dataset.jpFillKind, text: n(li), coin: li.querySelector('[data-jp-coin]').textContent.trim() })),
        gaps: [...s.querySelectorAll('[data-jp-fill-gap]')].map(li => ({ no: Number(li.dataset.jpFillGap), kind: li.dataset.jpFillGapKind, text: n(li.querySelector('span.min-w-0')), dim: li.querySelector('[data-jp-coin]').dataset.jpCoinDim === 'true' }))
    };
});

// 配置視窗的逐格列與缺口列對預期：placement／locked＝現在的配置；gaps＝gapRows 的結果
const checkSheet = (info, { tag, job, locale, placement, lockedNos = [], gaps }) => {
    const d = jobPanelByName(job);
    const Tt = T(LANG[locale]); const short = SHORT[locale];
    const placed = NOS(placement);
    ok(info.title === Tt('fillTitle') && info.sub === Tt('fillSub', Tt(job), placed.length, d.panels.length, lockedNos.length), `${tag}：標題與副標「${info.title}」「${info.sub}」`);
    ok(info.prog.role === 'img' && info.prog.label === Tt('fillProgress', placed.length, d.panels.length) && info.prog.nums === d.panels.map(p => p.no).join(',') && info.prog.dim === d.panels.length - placed.length,
        `${tag}：進度小幣 ${d.panels.length} 顆、沒填的 ${d.panels.length - placed.length} 顆淡化、名稱「${info.prog.label}」`);
    ok(info.rows.map(r => r.no).join() === placed.join() && info.gaps.map(g => g.no).join() === d.panels.map(p => p.no).filter(no => !(no in placement)).join(), `${tag}：逐格列 ${placed.join('、')}、缺口列順序（${info.rows.length}／${info.gaps.length}）`);
    ok(info.rows.every(r => r.coin === String(r.no) && r.kind === (lockedNos.includes(r.no) ? 'manual' : 'auto')), `${tag}：每列的格號幣與自動／手動標記`);
    ok(info.rows.every(r => { const m = byId.get(placement[r.no]); return r.text.includes(short(m)) && r.text.includes(`${Tt('costWord')} ${m.cost}`) && r.text.endsWith(Tt(lockedNos.includes(r.no) ? 'fillTagManual' : 'fillTagAuto')); }), `${tag}：每列有名稱、Cost、標籤文字（不靠顏色）`);
    ok(info.gaps.every(g => g.dim && g.text.startsWith(Tt('fillGapTitle')) && g.kind === gaps.find(x => x.no === g.no).kind), `${tag}：缺口列虛線淡化幣、標題「${Tt('fillGapTitle')}」、種類對`);
    ok(info.gaps.every(g => g.text === `${Tt('fillGapTitle')} ${gapTextOf(Tt, short, gaps.find(x => x.no === g.no))}`), `${tag}：缺口原因文字 ${info.gaps.map(g => g.no + ':' + g.kind).join(' ')}`);
    ok(info.note === Tt('fillNote'), `${tag}：底部說明文字`);
};

// ======================== A1. 配置視窗的完整流程（聖騎士、390、繁中） ========================
{
    const tag = 'A1 配置視窗流程 390 繁中';
    const job = '聖騎士'; const d = jobPanelByName(job); const Tt = T('zh-TW'); const short = SHORT['zh-TW'];
    const full = fillOf(job);
    const total = d.panels.length;
    ok(total === 11 && full.filled > 0 && full.filled < total, `${tag}：測試資料前提：聖騎士 ${total} 格、自動填滿會填 ${full.filled} 格（有填得到、也有缺口）`);
    const { page, errors } = await openFill({ width: 390, height: 844 }, { job, ack: true });
    let chip = await chipInfo(page);
    ok(chip.n === 0 && chip.text === '已填 0/11' && chip.label === Tt('fillChipLabel', 0, total) && chip.label === '記憶體面板配置，已填 0 格，共 11 格', `${tag}：沒配置：晶片「${chip.text}」「${chip.label}」`);
    // 打開：晶片是 aria-haspopup=dialog，視窗是對話框
    ok(await page.locator('[data-jp-fill-chip]').getAttribute('aria-haspopup') === 'dialog', `${tag}：晶片 aria-haspopup=dialog`);
    await openSheet(page);
    ok(await page.locator('[data-jobpanel-fill] [role="dialog"], [data-jobpanel-fill][role="dialog"]').count() >= 1 || await page.locator('[aria-modal="true"]').count() === 1, `${tag}：視窗是 modal 對話框`);
    let s = await sheetInfo(page);
    const gaps0 = gapsOf(job, {});
    checkSheet(s, { tag: `${tag} 初始`, job, locale: 'zh-TW', placement: {}, gaps: gaps0 });
    ok(s.auto.text === Tt('fillAutoGain', full.filled) && s.auto.text === `自動填滿（可多填 ${full.filled} 格）` && !s.auto.disabled && s.clear.text === '清除' && s.clear.disabled && s.nothing === null, `${tag}：沒配置：主按鈕「${s.auto.text}」可按、清除停用、沒有「沒東西可填」`);
    ok(s.title === '記憶體面板配置' && s.sub === '聖騎士・已填 0／11' && s.rows.length === 0 && s.gaps.length === 11, `${tag}：標題「${s.title}」副標「${s.sub}」11 列缺口`);
    ok(s.gaps.filter(g => g.kind === 'unplaced').length === full.filled, `${tag}：持有的符合者還沒放的格＝「還沒放（按自動填滿會放進來）」${full.filled} 格`);
    // Esc：關閉、焦點回晶片
    await page.keyboard.press('Escape');
    ok(await sheetGone(page) && await chipFocused(page), `${tag}：Esc 關視窗、焦點回到晶片`);
    ok(await live(page) === '', `${tag}：只是開關視窗，沒有朗讀任何結果`);
    // 自動填滿：關視窗、晶片更新、存檔、朗讀、焦點回晶片
    await openSheet(page);
    await page.locator('[data-jp-fill-auto]').click();
    ok(await sheetGone(page), `${tag}：按「自動填滿」後視窗關閉`);
    await settle(page, 150);
    chip = await chipInfo(page);
    ok(chip.n === full.filled && chip.text === `已填 ${full.filled}/11` && await chipFocused(page), `${tag}：晶片「${chip.text}」、焦點在晶片`);
    ok(await live(page) === autoMessage(Tt, short, full), `${tag}：朗讀「${await live(page)}」`);
    const st = await store(page, FILL_STATE_KEY);
    ok(st.v === 1 && Object.keys(st.jobs).join() === 'paladin' && JSON.stringify(st.jobs.paladin) === JSON.stringify(entriesOf(full.placement)) && st.ack.paladin === sigOf(job), `${tag}：存檔只有聖騎士、格號→{no,name,locked:false}、ack 是目前簽章`);
    ok(await rowAuto(page).then(a => a.disabled && a.gain === null), `${tag}：控制列的自動填滿變淡、沒有「+N」`);
    // 填完後再開：逐格列、缺口列
    await openSheet(page);
    s = await sheetInfo(page);
    checkSheet(s, { tag: `${tag} 填滿後`, job, locale: 'zh-TW', placement: full.placement, gaps: gapsOf(job, full.placement) });
    ok(s.sub === `聖騎士・已填 ${full.filled}／11` && s.auto.text === '自動填滿' && !s.auto.disabled && !s.clear.disabled && s.gaps.every(g => g.kind === 'notOwned'), `${tag}：填滿後：副標「${s.sub}」、主按鈕「${s.auto.text}」仍可按、清除可按、缺口都是「還沒持有」`);
    ok(s.gaps.some(g => /^還沒有放 只有「.+」能放，還沒持有$/.test(g.text)), `${tag}：整份資料只有 1 隻符合的格，點名那一隻（${s.gaps[0].text}）`);
    // 清除：關視窗、回到沒配置、存檔的格拿掉（ack 還在）、朗讀、焦點回晶片
    await page.locator('[data-jp-fill-clear]').click();
    ok(await sheetGone(page), `${tag}：按「清除」後視窗關閉`);
    await settle(page, 150);
    chip = await chipInfo(page);
    ok(chip.n === 0 && await chipFocused(page) && await live(page) === `已清除 ${full.filled} 格配置`, `${tag}：清除後晶片「${chip.text}」、朗讀「${await live(page)}」、焦點在晶片`);
    const st2 = await store(page, FILL_STATE_KEY);
    ok(st2 && Object.keys(st2.jobs).length === 0 && st2.ack.paladin === sigOf(job), `${tag}：清除後存檔沒有聖騎士的格、ack 留著（${JSON.stringify(st2)}）`);
    ok(await page.locator('[data-jp-notice]').count() === 0, `${tag}：清除不會冒出「可以多填」的提醒（自己清的不誤報）`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== A1b. 沒有東西可填（一隻都沒持有） ========================
{
    const tag = 'A1b 沒有東西可填 390 繁中';
    const job = '聖騎士'; const d = jobPanelByName(job); const Tt = T('zh-TW');
    const { page, errors } = await openFill({ width: 390, height: 844 }, { job, owned: false, ack: false });
    ok((await chipInfo(page)).n === 0 && (await rowAuto(page)).disabled && await page.locator('[data-jp-notice]').count() === 0, `${tag}：晶片 0、控制列自動填滿變淡、沒有提醒卡`);
    await openSheet(page);
    const s = await sheetInfo(page);
    const gaps = gapRows(d, real, { qtyById: new Map(), placement: {}, locked: [] });
    ok(s.nothing === Tt('fillNothingToFill') && s.auto.disabled && s.auto.text === '自動填滿' && s.clear.disabled, `${tag}：「${s.nothing}」、自動填滿與清除都停用`);
    ok(s.gaps.length === d.panels.length && s.gaps.every(g => g.kind === 'notOwned' || g.kind === 'noMatch') && s.gaps.every(g => g.kind === gaps.find(x => x.no === g.no).kind), `${tag}：全部是缺口，原因只有「沒有符合」或「還沒持有」（沒有「還沒放」）`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== A2. 缺口原因：不同職業、中日文 ========================
{
    const seen = new Set();
    for (const [job, locale, vw, vh] of [['魔法使', 'zh-TW', 390, 844], ['賢者', 'zh-TW', 390, 844], ['戰士', 'zh-TW', 390, 844], ['聖騎士', 'ja-JP', 390, 844], ['魔法使', 'ja-JP', 320, 640]]) {
        const tag = `A2 缺口 ${job} ${locale} ${vw}px`;
        const full = fillOf(job); const Tt = T(LANG[locale]);
        const gaps = gapsOf(job, full.placement);
        gaps.forEach(g => seen.add(g.kind));
        const { page, errors } = await openFill({ width: vw, height: vh }, { locale, job, entries: entriesOf(full.placement) });
        const chip = await chipInfo(page);
        ok(chip.n === full.filled && chip.text === Tt('fillChip', full.filled, full.total), `${tag}：已填 ${chip.n}（${chip.text}）`);
        await openSheet(page);
        const s = await sheetInfo(page);
        checkSheet(s, { tag, job, locale, placement: full.placement, gaps });
        if (locale === 'zh-TW') ok(s.title === '記憶體面板配置' && s.rows.every(r => r.text.endsWith('自動')) && s.gaps.every(g => g.text.startsWith('還沒有放 ')), `${tag}：繁中標題／標籤「自動」／缺口標題「還沒有放」`);
        else ok(s.title === 'メモリパネルの配置' && s.rows.every(r => r.text.endsWith('自動')) && s.gaps.every(g => g.text.startsWith('未配置 ')) && s.auto.text === '自動配置' && s.clear.text === 'クリア', `${tag}：日文標題／標籤「自動」／缺口標題「未配置」／「自動配置」「クリア」`);
        ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), `${tag}：沒有橫向捲動`);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
    ok(['noMatch', 'notOwned', 'taken'].every(k => seen.has(k)), `A2：這幾個職業湊齊了三種缺口原因（${[...seen].join('、')}）`);
    // 寫死的幾句：資料裡沒有符合（賢者 7）、符合的持有記憶體都放在別格（魔法使 3）
    const { page, errors } = await openFill({ width: 390, height: 844 }, { job: '賢者', entries: entriesOf(fillOf('賢者').placement) });
    await openSheet(page);
    const sage = await sheetInfo(page);
    ok(sage.gaps.find(g => g.no === 7).text === '還沒有放 資料裡沒有符合這格條件的記憶體', `A2：賢者 記憶體面板7「${sage.gaps.find(g => g.no === 7).text}」`);
    await page.context().close();
    const m = await openFill({ width: 390, height: 844 }, { job: '魔法使', entries: entriesOf(fillOf('魔法使').placement) });
    await openSheet(m.page);
    const mage = await sheetInfo(m.page);
    ok(mage.gaps.find(g => g.no === 3).text === '還沒有放 符合的持有記憶體都放在別格了', `A2：魔法使 記憶體面板3「${mage.gaps.find(g => g.no === 3).text}」`);
    ok(errors.length === 0 && m.errors.length === 0, `A2：頁面錯誤 ${errors.concat(m.errors).join('|')}`);
    await m.page.context().close();
}

// ======================== A2b. 還沒放（部分配置）與手動放的「唯一能放」缺口 ========================
{
    const tag = 'A2b 部分配置 390 繁中';
    const job = '聖騎士'; const d = jobPanelByName(job); const Tt = T('zh-TW'); const short = SHORT['zh-TW'];
    const full = fillOf(job);
    const keepNos = NOS(full.placement).slice(0, 3);
    const part = Object.fromEntries(keepNos.map(no => [no, full.placement[no]]));
    const plan = refillPlan(d, real, { qtyById, placement: part, locked: [] });
    ok(plan.gain === full.filled - 3 && plan.gain > 0, `${tag}：前提：只留 3 格、可多填 ${plan.gain} 格`);
    const { page, errors } = await openFill({ width: 390, height: 844 }, { job, entries: entriesOf(part) });
    ok((await chipInfo(page)).n === 3 && await page.locator('[data-jp-notice]').count() === 0, `${tag}：已填 3、有 ack 所以沒有提醒卡`);
    const ra = await rowAuto(page);
    ok(!ra.disabled && ra.gain === `+${plan.gain}` && ra.label === Tt('fillAutoGain', plan.gain), `${tag}：控制列自動填滿可按、徽章「${ra.gain}」、名稱「${ra.label}」`);
    await openSheet(page);
    const s = await sheetInfo(page);
    checkSheet(s, { tag, job, locale: 'zh-TW', placement: part, gaps: gapsOf(job, part) });
    ok(s.gaps.filter(g => g.kind === 'unplaced').length === plan.gain && s.auto.text === Tt('fillAutoGain', plan.gain), `${tag}：「還沒放」${plan.gain} 格、主按鈕「${s.auto.text}」`);
    // 控制列的自動填滿：直接填、不開視窗、不關任何東西；結果與 plan.result 相同
    await page.keyboard.press('Escape'); await sheetGone(page);
    await page.locator('[data-jp-fillrow-auto]').click();
    await settle(page, 150);
    const after = await chipInfo(page);
    const st = await store(page, FILL_STATE_KEY);
    ok(after.n === full.filled && JSON.stringify(st.jobs.paladin) === JSON.stringify(entriesOf(full.placement)) && await page.locator('[data-jobpanel-fill]').count() === 0, `${tag}：控制列按下去＝填成 ${after.n} 格，存檔與 autoFill 結果相同，沒有開視窗`);
    ok(await live(page) === Tt('fillToastDone', full.filled, full.total) + '：' + NOS(full.placement).filter(no => !(no in part)).slice(0, 2).map(no => Tt('fillToastPut', no, short(byId.get(full.placement[no])))).join('；') + (plan.gain > 2 ? '；' + Tt('fillToastMore', plan.gain - 2) : ''), `${tag}：朗讀只講新放的格（${await live(page)}）`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();

    // 手動放在別格、把唯一能放的記憶體佔走
    const ft = findTakenOnly();
    ok(ft !== null, 'A2b：資料裡找得到「唯一符合者被手動放在另一格」的情境');
    if (ft) {
        const t2 = `A2b 手動佔走唯一符合者 ${ft.job} 格${ft.p}←格${ft.q}`;
        const dd = jobPanelByName(ft.job); const placement = { [ft.q]: ft.id };
        const gaps = gapsOf(ft.job, placement, [ft.q]);
        const g = gaps.find(x => x.no === ft.p);
        ok(g.kind === 'taken' && g.onlyId === ft.id && g.heldAt === ft.q && g.heldManual, `${t2}：Node 算出的缺口：taken、唯一是這隻、手動放在格${ft.q}（willMove=${g.willMove}）`);
        const r = await openFill({ width: 390, height: 844 }, { job: ft.job, entries: entriesOf(placement, [ft.q]) });
        await openSheet(r.page);
        const s2 = await sheetInfo(r.page);
        checkSheet(s2, { tag: t2, job: ft.job, locale: 'zh-TW', placement, lockedNos: [ft.q], gaps });
        const row = s2.rows.find(x => x.no === ft.q);
        const gt = s2.gaps.find(x => x.no === ft.p).text;
        ok(row.kind === 'manual' && row.text.endsWith('手動') && s2.sub === `${T('zh-TW')(ft.job)}・已填 1／${dd.panels.length}・手動 1 格`, `${t2}：手動列「${row.text}」、副標「${s2.sub}」`);
        ok(gt.includes(`唯一能放的「${short(byId.get(ft.id))}」手動放在記憶體面板${ft.q}`) && gt.endsWith('；按自動填滿會移過來') === g.willMove, `${t2}：缺口文字「${gt}」`);
        ok(r.errors.length === 0, `${t2}：頁面錯誤 ${r.errors.join('|')}`);
        await r.page.context().close();
    }
}

// ======================== A3. 重新載入還原；A4 重置 ========================
{
    const tag = 'A3 重新載入 390 繁中';
    const job = '聖騎士'; const full = fillOf(job);
    const { page, errors } = await openFill({ width: 390, height: 844 }, { job, ack: false });
    await openSheet(page);
    await page.locator('[data-jp-fill-auto]').click();
    await sheetGone(page); await settle(page, 150);
    const before = await store(page, FILL_STATE_KEY);
    await reload(page);
    const chip = await chipInfo(page);
    ok(await page.evaluate(() => location.hash) === '#/jobpanel' && chip.n === full.filled, `${tag}：重新載入後還在職業面板、已填 ${chip.n}`);
    ok(JSON.stringify(await store(page, FILL_STATE_KEY)) === JSON.stringify(before), `${tag}：載入不改存檔`);
    ok(await page.locator('[data-jpt-coin][data-jpt-placed]').count() === full.filled, `${tag}：樹上放了記憶體的幣 ${full.filled} 顆`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}
{
    const tag = 'A4 重置 1280 繁中';
    const job = '聖騎士'; const full = fillOf(job);
    const { page, errors } = await openFill({ width: 1280, height: 900 }, { job, entries: entriesOf(full.placement) });
    const seeded = await store(page, FILL_STATE_KEY);
    ok((await chipInfo(page)).n === full.filled && COUNT(seeded.jobs.paladin) === full.filled, `${tag}：先有 ${full.filled} 格的配置`);
    await gotoRoute(page, 'compose');
    await page.getByRole('button', { name: '重置設定' }).click();
    await settle(page, 400);
    ok(JSON.stringify(await store(page, FILL_STATE_KEY)) === JSON.stringify(seeded), `${tag}：按「重置設定」後配置還在（職業面板的配置不算編成設定）`);
    await gotoJp(page);
    ok((await chipInfo(page)).n === full.filled, `${tag}：回到職業面板仍是已填 ${full.filled}`);
    await gotoRoute(page, 'settings');
    await page.locator('[data-settings-reset-all]').click();
    const nav = page.waitForNavigation();
    await page.locator('[data-reset-all-confirm]').click();
    await nav;
    await page.waitForSelector('[data-portrait-strip]', { state: 'attached' });
    ok(await store(page, FILL_STATE_KEY) === null, `${tag}：「重置所有本機紀錄」把自動填滿的配置一起清掉`);
    await page.evaluate(() => { location.hash = '#/jobpanel'; });
    await page.waitForSelector('[data-jobpanel-bar]');
    ok((await chipInfo(page)).n === 0, `${tag}：清掉後回到沒配置`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== B1／B3／B4. 樹幣、放置列、名單標記（390 繁中、1280 日文） ========================
const coinState = (page, p, memNo) => page.evaluate(({ p, no }) => {
    const b = document.querySelector(`[data-jpt-coin="${p}"]`);
    const g = document.querySelector(`[data-jpt-node="${p}"]`);
    const face = no ? document.querySelector(`[data-jpt-face="${no}"]`) : null;
    const num = g.querySelector('.jpt-num');
    return {
        placed: b.dataset.jptPlaced || null, label: b.getAttribute('aria-label'), num: num ? num.textContent : null, fill: !!g.querySelector('.jpt-coin-fill'),
        numCoin: !!g.querySelector('.jpt-coin-on, .jpt-coin-off'), faceKind: face ? face.dataset.jptFaceKind : null, img: !!(face && face.querySelector('[data-jpt-face-img]')),
        fallback: face && face.querySelector('[data-jpt-face-fallback]') ? face.querySelector('[data-jpt-face-fallback]').textContent.trim() : null,
        stamp: face && face.querySelector('[data-jp-stamp]') ? face.querySelector('[data-jp-stamp]').dataset.jpStamp : null, hidden: face ? face.getAttribute('aria-hidden') : null
    };
}, { p, no: memNo });
const placeInfo = (page) => page.evaluate(() => {
    const el = document.querySelector('[data-jp-place]');
    if (!el) return null;
    const st = el.querySelector('[data-jp-place-state]');
    const rm = el.querySelector('[data-jp-place-remove]');
    const nm = el.querySelector('[data-jp-place-name]');
    const rs = el.querySelector('[data-jp-place-reason]');
    return {
        role: el.getAttribute('role'), label: el.getAttribute('aria-label'), state: st.dataset.jpPlaceState, text: st.innerText.replace(/\s+/g, ' ').trim(), name: nm ? nm.textContent.trim() : null,
        removeLabel: rm ? rm.getAttribute('aria-label') : null, reason: rs ? rs.textContent.trim() : null,
        items: [...document.querySelectorAll('[data-jobpanel-dock] [data-jp-item]')].map(b => {
            const mini = b.querySelector('[data-jp-coin-mini]');
            const stamp = b.querySelector('[data-jp-stamp]');
            return { id: Number(b.dataset.jpItem), mark: b.dataset.jpMark || null, stamp: stamp ? stamp.dataset.jpStamp : null, mini: mini ? { no: mini.textContent.trim(), color: mini.dataset.jpCoin } : null, label: b.getAttribute('aria-label') };
        })
    };
});
const activeIsPlace = (page) => page.evaluate(() => !!document.activeElement && document.activeElement.hasAttribute('data-jp-place'));

for (const [vw, vh, locale] of [[390, 844, 'zh-TW'], [1280, 900, 'ja-JP']]) {
    const lang = LANG[locale]; const Tt = T(lang); const short = SHORT[locale];
    const job = '聖騎士'; const d = jobPanelByName(job); const full = fillOf(job);
    const placedNos = NOS(full.placement);
    const manualNos = placedNos.slice(0, 2);   // 前兩格當手動
    const colorOf = new Map(d.panels.map(p => [p.no, p.color]));
    const exp = expectOf(job);
    const tag = `B 樹幣與放置列 ${vw}px ${locale}`;
    const { page, errors } = await openFill({ width: vw, height: vh }, { locale, job, entries: entriesOf(full.placement, manualNos) });
    ok((await chipInfo(page)).n === full.filled && await page.locator('[data-jobpanel-fill]').count() === 0,`${tag}：已填 ${full.filled}（前兩格 ${manualNos.join('、')} 是手動）`);

    // B1 每一顆幣
    for (const p of d.panels) {
        const m = full.placement[p.no] !== undefined ? byId.get(full.placement[p.no]) : null;
        const c = await coinState(page, p.no, m ? m.no : null);
        const r = exp[p.no - 1].r;
        if (m) {
            const manual = manualNos.includes(p.no);
            const faceOk = hasIcon(m) ? c.img && !c.fallback : !c.img && c.fallback === `${Tt('costWord')} ${m.cost}`;
            ok(c.placed === (manual ? 'manual' : 'auto') && c.faceKind === c.placed && c.stamp === c.placed && faceOk && c.hidden === 'true' && c.fill && c.num === null && !c.numCoin
                && c.label === Tt('fillCoinPlacedLabel', p.no, short(m), manual), `${tag}：格${p.no} 放了「${short(m)}」：${c.placed}、${hasIcon(m) ? '頭像' : 'Cost N 圓'}＋${c.stamp}章、「${c.label}」`);
        } else {
            ok(c.placed === null && c.stamp === null && !c.fill && c.numCoin && c.num === `${r.ownedCount}/${r.matchCount}` && c.label === Tt('jobPanelTreeCoinLabel', p.no, r.ownedCount, r.matchCount), `${tag}：格${p.no} 沒放：數字幣 ${c.num}、「${c.label}」`);
        }
    }
    ok(await page.locator('[data-jpt-face]').count() === full.filled && await page.locator('[data-jpt-face] [data-jp-stamp="manual"]').count() === 2 && await page.locator('[data-jpt-face] [data-jp-stamp="auto"]').count() === full.filled - 2, `${tag}：頭像 ${full.filled} 個：手動章 2、自動章 ${full.filled - 2}`);
    // B2 圖例三項
    const legend = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-jpt-legend-item]')].map(e => [e.dataset.jptLegendItem, { text: e.textContent.trim(), stamp: e.querySelector('[data-jp-stamp]') ? e.querySelector('[data-jp-stamp]').dataset.jpStamp : null, fill: !!e.querySelector('.jpt-coin-fill') }])));
    ok(legend.placed.text === Tt('fillLegendPlaced') && legend.placed.fill && legend.auto.text === Tt('fillTagAuto') && legend.auto.stamp === 'auto' && legend.manual.text === Tt('fillTagManual') && legend.manual.stamp === 'manual', `${tag}：圖例三項「${legend.placed.text}」「${legend.auto.text}」「${legend.manual.text}」`);

    // B3／B4 每一格：放置列＋名單標記
    for (const p of d.panels) {
        await page.locator(`[data-jpt-coin="${p.no}"]`).click();
        await settle(page, 120);
        const pi = await placeInfo(page);
        const m = full.placement[p.no] !== undefined ? byId.get(full.placement[p.no]) : null;
        ok(pi && pi.role === 'group' && pi.label === Tt('fillPlaceLabel', p.no), `${tag}：格${p.no} 放置列是有名稱的群組「${pi && pi.label}」`);
        if (m) {
            const manual = manualNos.includes(p.no);
            ok(pi.state === (manual ? 'manual' : 'auto') && pi.name === short(m) && pi.text.includes(`${Tt(manual ? 'fillPlaceManual' : 'fillPlaceAuto')}・${Tt('costWord')} ${m.cost}`) && pi.removeLabel === Tt('fillRemoveLabel', short(m)) && pi.reason === null,
                `${tag}：格${p.no} 放置列：${pi.state}「${pi.name}」「${pi.removeLabel}」`);
        } else {
            const g = gapsOf(job, full.placement).find(x => x.no === p.no);
            ok(pi.state === 'empty' && pi.text.startsWith(Tt('fillPlaceNone')) && pi.removeLabel === null && pi.name === null && pi.reason === gapTextOf(Tt, short, g), `${tag}：格${p.no} 沒放：「${pi.text}」原因「${pi.reason}」`);
        }
        // 名單頭像的標記：放在這格＝✓ 章；放在別格＝小幣（格子色＋格號）；沒放＝沒有
        const shown = exp[p.no - 1].r.shown;
        const wantMarks = shown.map(x => {
            const at = placedNos.find(no => full.placement[no] === x.id);
            return at === undefined ? { id: x.id, mark: null, stamp: null, mini: null } : at === p.no ? { id: x.id, mark: 'here', stamp: 'here', mini: null } : { id: x.id, mark: String(at), stamp: null, mini: { no: String(at), color: colorOf.get(at) } };
        });
        ok(JSON.stringify(pi.items.map(({ id, mark, stamp, mini }) => ({ id, mark, stamp, mini }))) === JSON.stringify(wantMarks), `${tag}：格${p.no} 名單標記 ${wantMarks.filter(w => w.mark).map(w => w.mark).join(',') || '無'}（${shown.length} 隻）`);
        ok(pi.items.every((it, i) => it.label.endsWith(wantMarks[i].mark === 'here' ? Tt('fillCellHere') : wantMarks[i].mark ? Tt('fillCellElsewhere', Number(wantMarks[i].mark)) : it.label.slice(-1))), `${tag}：格${p.no} 名單頭像的無障礙名稱帶「放在哪」`);
    }
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== B5. ✕ 移除（390 繁中） ========================
{
    const tag = 'B5 移除 390 繁中';
    const job = '聖騎士'; const d = jobPanelByName(job); const Tt = T('zh-TW'); const short = SHORT['zh-TW'];
    const full = fillOf(job);
    const no = NOS(full.placement)[1]; const m = byId.get(full.placement[no]);
    const rest = { ...full.placement }; delete rest[no];
    const { page, errors } = await openFill({ width: 390, height: 844 }, { job, entries: entriesOf(full.placement) });
    await page.locator(`[data-jpt-coin="${no}"]`).click(); await settle(page, 120);
    await page.locator('[data-jp-place-remove]').click(); await settle(page, 200);
    ok(await live(page) === Tt('fillToastRemoved', no, short(m)) && await activeIsPlace(page), `${tag}：朗讀「${await live(page)}」、焦點移到放置列（✕ 消失後不掉到最上面）`);
    const c = await coinState(page, no, m.no);
    const r = expectOf(job)[no - 1].r;
    ok(c.placed === null && c.stamp === null && c.num === `${r.ownedCount}/${r.matchCount}` && (await chipInfo(page)).n === full.filled - 1, `${tag}：格${no} 退回數字幣 ${c.num}、已填 ${full.filled - 1}`);
    const pi = await placeInfo(page);
    const g = gapsOf(job, rest).find(x => x.no === no);
    ok(await page.locator('[data-jobpanel-dock]').getAttribute('data-jobpanel-dock') === String(no) && pi.state === 'empty' && g.kind === 'unplaced' && pi.reason === gapTextOf(Tt, short, g), `${tag}：底部卡還開著，放置列變成「尚未放置」＋原因「${pi.reason}」`);
    const st = await store(page, FILL_STATE_KEY);
    ok(!(String(no) in st.jobs.paladin) && COUNT(st.jobs.paladin) === full.filled - 1 && st.ack.paladin === sigOf(job), `${tag}：存檔拿掉第 ${no} 格、其餘還在、ack 還是目前簽章`);
    ok(await page.locator('[data-jp-notice]').count() === 0, `${tag}：自己移除不會被誤報成「可以多填」`);
    const ra = await rowAuto(page);
    ok(!ra.disabled && ra.gain === '+1', `${tag}：控制列的自動填滿可按、徽章「${ra.gain}」（移掉的那格可以再填）`);
    const dockItem = await page.locator('[data-jobpanel-dock] [data-jp-item]').count();
    ok(dockItem > 0 && await page.locator(`[data-jobpanel-dock] [data-jp-mark="here"]`).count() === 0, `${tag}：移除後名單頭像不再有「✓ 本格」`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
    void d;
}

// ======================== B6. 列表模式沒有標記；B7 沒有頭像時是「Cost N」圓 ========================
{
    const tag = 'B6 列表模式 390 繁中';
    const job = '聖騎士'; const full = fillOf(job);
    const { page, errors } = await openFill({ width: 390, height: 844 }, { job, entries: entriesOf(full.placement, [NOS(full.placement)[0]]) });
    await page.locator('[data-jp-mode="list"]').click(); await settle(page, 200);
    ok(await page.locator('[data-jp-card]').count() > 0 && await page.locator('[data-jp-fillrow], [data-jp-fill-chip], [data-jp-mark], [data-jp-stamp], [data-jpt-face], [data-jp-live] >> text=/./').count() === 0, `${tag}：列表模式沒有控制列、晶片、標記、章、樹上頭像`);
    ok(await page.locator('[data-jp-notice]').count() === 0, `${tag}：列表模式沒有提醒卡`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}
{
    const tag = 'B7 沒有頭像 390 繁中';
    const job = '聖騎士'; const Tt = T('zh-TW'); const full = fillOf(job);
    const { page, errors } = await openFill({ width: 390, height: 844 }, { job, icons: 'none', entries: entriesOf(full.placement, [NOS(full.placement)[0]]) });
    const faces = await page.evaluate(() => [...document.querySelectorAll('[data-jpt-face]')].map(f => ({ no: f.dataset.jptFace, fb: f.querySelector('[data-jpt-face-fallback]') ? f.querySelector('[data-jpt-face-fallback]').textContent.trim() : null, img: !!f.querySelector('img'), stamp: f.querySelector('[data-jp-stamp]') ? f.querySelector('[data-jp-stamp]').dataset.jpStamp : null })));
    const want = NOS(full.placement).map(no => byId.get(full.placement[no]));
    ok(faces.length === full.filled && faces.every(f => !f.img && f.stamp) && want.every(m => faces.some(f => f.no === m.no && f.fb === `${Tt('costWord')} ${m.cost}`)), `${tag}：頭像讀不到時是格子色圓＋「Cost N」，章還在（${faces.map(f => f.fb).join('、')}）`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ---------------------------------------------------------------- C／D 共用
const STALE = '9-stale';
// 依 use-job-panel-fill.js 的 fillMessage：按「自動填滿」（含調整手動）之後朗讀的文字
const planMessage = (Tt, short, plan) => {
    const r = plan.result;
    const nm = (id) => (id === null || id === undefined ? '' : short(byId.get(id)));
    const parts = plan.adjusted.map(a => Tt('fillToastMoved', nm(a.was), a.movedTo, a.no, nm(a.now)));
    const put = plan.newNos.filter(no => !plan.adjusted.some(a => a.movedTo === no));
    put.slice(0, 2).forEach(no => parts.push(Tt('fillToastPut', no, nm(r.placement[no]))));
    if (put.length > 2) parts.push(Tt('fillToastMore', put.length - 2));
    return [Tt('fillToastDone', r.filled, r.total), parts.join('；')].filter(Boolean).join('：');
};
const noticeInfo = (page) => page.evaluate(() => {
    const els = [...document.querySelectorAll('[data-jp-notice]')];
    const el = els[0];
    if (!el) return { count: 0 };
    const q = (s) => el.querySelector(s);
    const btn = (s) => { const b = q(s); return b ? { text: b.textContent.trim(), h: b.getBoundingClientRect().height } : null; };
    return {
        count: els.length, kind: el.dataset.jpNotice, title: q('#jp-notice-title').textContent.trim(), heading: q('#jp-notice-title').tagName, role: el.getAttribute('role'), live: el.getAttribute('aria-live'),
        body: q('[data-jp-notice-body]') ? q('[data-jp-notice-body]').textContent.trim() : null,
        rows: [...el.querySelectorAll('[data-jp-notice-rows] li')].map(li => li.querySelector('span.min-w-0').textContent.trim()),
        nos: [...el.querySelectorAll('[data-jp-notice-nos] li')].map(li => ({ text: li.lastChild.textContent.trim(), coin: li.querySelector('[data-jp-coin-mini]').textContent.trim(), color: li.querySelector('[data-jp-coin]').dataset.jpCoin })),
        nosLabel: q('[data-jp-notice-nos]') ? q('[data-jp-notice-nos]').getAttribute('aria-label') : null,
        more: q('[data-jp-notice-more]') ? q('[data-jp-notice-more]').textContent.trim() : null, adjust: q('[data-jp-notice-adjust]') ? q('[data-jp-notice-adjust]').textContent.trim() : null,
        dismiss: btn('[data-jp-notice-dismiss]'), auto: btn('[data-jp-notice-auto]'), border: getComputedStyle(el).borderTopWidth,
        above: el.getBoundingClientRect().bottom <= document.querySelector('[data-jobpanel-treebox]').getBoundingClientRect().top + 1, over: el.scrollWidth > el.clientWidth + 1,
        stoleFocus: !!document.activeElement && el.contains(document.activeElement)
    };
});
const checkNotice = (n, tag, Tt, want) => {
    ok(n.count === 1 && n.kind === want.kind && n.title === want.title && n.heading === 'H3' && n.role === null && n.live === null && !n.over && n.above, `${tag}：只有一張「${want.kind}」提醒卡「${n.title}」、在圖例上方、是頁面內容（沒有 role／aria-live）、不溢出`);
    ok(n.dismiss && n.dismiss.text === want.dismiss && n.dismiss.h >= 43.5 && (want.auto ? !!n.auto && n.auto.text === Tt('fillAuto') && n.auto.h >= 43.5 : n.auto === null), `${tag}：按鈕「${n.dismiss && n.dismiss.text}」${want.auto ? '＋「' + (n.auto && n.auto.text) + '」' : '（沒有自動填滿）'}，高度夠`);
    ok(n.border === (want.kind === 'dropped' ? '2px' : '1px') && !n.stoleFocus,`${tag}：外框 ${n.border}（持有減少是粗框）、載入時沒搶焦點`);
};
const detailGone = (page) => page.waitForSelector('[data-jobpanel-detail]', { state: 'detached', timeout: 3000 }).then(() => true, () => false);
const footerInfo = (page) => page.evaluate(() => {
    const f = document.querySelector('[data-jobpanel-detail] [data-jp-detail-actions]');
    if (!f) return null;
    return { kind: f.dataset.jpDetailActions, status: f.querySelector('[data-jp-detail-status]').textContent.trim(), note: f.querySelector('[data-jp-detail-note]').textContent.trim(),
        buttons: [...f.querySelectorAll('[data-jp-detail-act]')].map(b => ({ act: b.dataset.jpDetailAct, text: b.textContent.trim(), disabled: b.disabled, h: b.getBoundingClientRect().height })) };
});

// ======================== C1／C2／C3. 提醒卡三種的內容（繁中 390、日文 320） ========================
for (const [vw, vh, locale] of [[390, 844, 'zh-TW'], [320, 640, 'ja-JP']]) {
    const Tt = T(LANG[locale]); const short = SHORT[locale];
    const job = '聖騎士'; const d = jobPanelByName(job); const full = fillOf(job);
    const colorOf = new Map(d.panels.map(p => [p.no, p.color]));
    const part = Object.fromEntries(NOS(full.placement).slice(0, 3).map(no => [no, full.placement[no]]));
    const plan = refillPlan(d, real, { qtyById, placement: part, locked: [] });
    const lost = d.panels.find(p => real.some(m => matchPanel(m, p)) && !real.some(m => qtyById.get(m.id) > 0 && matchPanel(m, p)));
    const m0 = real.find(m => matchPanel(m, lost));
    const ghost = { [lost.no]: { no: sanitizeNo(m0.no), name: m0.jpName, locked: false } };
    const run = async (tag, opts, fn) => {
        const { page, errors } = await openFill({ width: vw, height: vh }, { locale, job, ...opts });
        await fn(await noticeInfo(page), page);
        ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), `${tag}：沒有橫向捲動`);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    };
    // 首次說明：沒配置、沒記過
    await run(`C1 首次說明 ${vw}px ${locale}`, { ack: false }, (n) => {
        checkNotice(n, `C1 首次說明 ${vw}px ${locale}`, Tt, { kind: 'intro', title: Tt('fillNoticeIntroTitle'), dismiss: Tt('fillNoticeLater'), auto: true });
        ok(n.body === Tt('fillNoticeIntroBody', full.filled) && n.rows.length === 0 && n.nos.length === 0 && n.more === null && n.adjust === null, `C1 ${locale}：說明「${n.body}」（現在可以填 ${full.filled} 格）`);
    });
    // 可多填：有配置、持有簽章和上次看過的不同
    await run(`C2 可多填 ${vw}px ${locale}`, { entries: entriesOf(part), ack: STALE }, (n) => {
        checkNotice(n, `C2 可多填 ${vw}px ${locale}`, Tt, { kind: 'more', title: Tt('fillNoticeMoreTitle', plan.gain), dismiss: Tt('fillNoticeNotNow'), auto: true });
        ok(n.nosLabel === Tt('fillNoticeNosLabel') && JSON.stringify(n.nos) === JSON.stringify(plan.newNos.map(no => ({ text: Tt('jobPanelNo', no), coin: String(no), color: colorOf.get(no) }))) && n.adjust === null && n.body === null,
            `C2 ${locale}：多填的格 ${plan.newNos.join('、')}（格子色小幣＋格號）、沒有「調整手動」`);
    });
    // 持有減少：存檔裡有一隻現在沒持有 → 粗框、列出格號與名稱、沒有可多填 → 只有「知道了」
    await run(`C3 持有減少 ${vw}px ${locale}`, { entries: { ...entriesOf(full.placement), ...ghost }, ack: false }, async (n, page) => {
        checkNotice(n, `C3 持有減少 ${vw}px ${locale}`, Tt, { kind: 'dropped', title: Tt('fillNoticeDroppedTitle', 1), dismiss: Tt('fillNoticeGotIt'), auto: false });
        ok(JSON.stringify(n.rows) === JSON.stringify([`${Tt('jobPanelNo', lost.no)}：${short(m0)}`]) && n.more === null && n.adjust === null, `C3 ${locale}：列出「${n.rows.join('、')}」`);
        ok((await chipInfo(page)).n === full.filled, `C3 ${locale}：已填數只算站得住的 ${full.filled} 格`);
    });
    // 持有減少＋還能多填：優先序 持有減少 > 可多填；多一行說明與「自動填滿」
    await run(`C4 持有減少且可多填 ${vw}px ${locale}`, { entries: { ...entriesOf(part), ...ghost }, ack: STALE }, (n) => {
        checkNotice(n, `C4 持有減少且可多填 ${vw}px ${locale}`, Tt, { kind: 'dropped', title: Tt('fillNoticeDroppedTitle', 1), dismiss: Tt('fillNoticeGotIt'), auto: true });
        ok(n.more === Tt('fillNoticeDroppedMore', plan.gain, plan.newNos.join('、')) && n.rows.length === 1, `C4 ${locale}：優先顯示持有減少（簽章也變了、也能多填，仍然只出這一張）；「${n.more}」`);
    });
}

// ======================== C5. 提醒卡的操作（繁中 390） ========================
{
    const tag = 'C5 提醒卡操作 390 繁中';
    const Tt = T('zh-TW'); const short = SHORT['zh-TW'];
    const job = '聖騎士'; const d = jobPanelByName(job); const full = fillOf(job); const sig = sigOf(job);
    const part = Object.fromEntries(NOS(full.placement).slice(0, 3).map(no => [no, full.placement[no]]));
    const lost = d.panels.find(p => real.some(m => matchPanel(m, p)) && !real.some(m => qtyById.get(m.id) > 0 && matchPanel(m, p)));
    const m0 = real.find(m => matchPanel(m, lost));
    const ghost = { [lost.no]: { no: sanitizeNo(m0.no), name: m0.jpName, locked: false } };
    const noticeGone = async (page) => (await noticeInfo(page)).count === 0;
    // 首次說明：「稍後再說」＝記下簽章、不填；重新載入不再出現
    let r = await openFill({ width: 390, height: 844 }, { job, ack: false });
    ok(await store(r.page, FILL_STATE_KEY) === null && await live(r.page) === '', `${tag}：首次說明：還沒有任何存檔、沒有朗讀`);
    await r.page.locator('[data-jp-notice-dismiss]').click(); await settle(r.page, 150);
    let st = await store(r.page, FILL_STATE_KEY);
    ok(await noticeGone(r.page) && await chipFocused(r.page) && (await chipInfo(r.page)).n === 0 && await live(r.page) === '' && JSON.stringify(st) === JSON.stringify({ v: 1, jobs: {}, ack: { paladin: sig } }), `${tag}：稍後再說：卡消失、焦點到晶片、沒填、沒朗讀、只記簽章（${JSON.stringify(st)}）`);
    await reload(r.page);
    ok(await noticeGone(r.page) && (await chipInfo(r.page)).n === 0, `${tag}：重新載入後不再出現`);
    ok(r.errors.length === 0, `${tag}：頁面錯誤 ${r.errors.join('|')}`);
    await r.page.context().close();
    // 首次說明：「自動填滿」＝填
    r = await openFill({ width: 390, height: 844 }, { job, ack: false });
    await r.page.locator('[data-jp-notice-auto]').click(); await settle(r.page, 150);
    st = await store(r.page, FILL_STATE_KEY);
    ok(await noticeGone(r.page) && await chipFocused(r.page) && (await chipInfo(r.page)).n === full.filled && await live(r.page) === autoMessage(Tt, short, full) && JSON.stringify(st.jobs.paladin) === JSON.stringify(entriesOf(full.placement)) && st.ack.paladin === sig,
        `${tag}：卡上的自動填滿：卡消失、焦點到晶片、填 ${full.filled} 格、朗讀、存檔與 ack`);
    await r.page.context().close();
    // 列表模式沒有提醒卡，換回樹狀還在
    r = await openFill({ width: 390, height: 844 }, { job, ack: false });
    await r.page.locator('[data-jp-mode="list"]').click(); await settle(r.page, 150);
    ok(await r.page.locator('[data-jp-notice]').count() === 0, `${tag}：列表模式沒有提醒卡`);
    await r.page.locator('[data-jp-mode="tree"]').click(); await settle(r.page, 150);
    ok((await noticeInfo(r.page)).kind === 'intro', `${tag}：換回樹狀，提醒卡還在（沒按過）`);
    await r.page.context().close();
    // 可多填：「先不用」＝記下簽章、配置不動
    r = await openFill({ width: 390, height: 844 }, { job, entries: entriesOf(part), ack: STALE });
    await r.page.locator('[data-jp-notice-dismiss]').click(); await settle(r.page, 150);
    st = await store(r.page, FILL_STATE_KEY);
    ok(await noticeGone(r.page) && await chipFocused(r.page) && (await chipInfo(r.page)).n === 3 && JSON.stringify(st.jobs.paladin) === JSON.stringify(entriesOf(part)) && st.ack.paladin === sig, `${tag}：先不用：卡消失、配置不動（3 格）、ack 換成目前簽章`);
    await reload(r.page);
    ok(await noticeGone(r.page), `${tag}：先不用之後重新載入不再出現`);
    await r.page.context().close();
    // 可多填且會動到手動放的格：說明「會調整手動放的…」，按自動填滿的結果＝ plan.result
    const ft = findTakenOnly();
    if (ft) {
        const dd = jobPanelByName(ft.job); const placement = { [ft.q]: ft.id };
        const plan = refillPlan(dd, real, { qtyById, placement, locked: [ft.q] });
        ok(plan.gain > 0 && plan.adjusted.length > 0, `${tag}：前提：手動放在格${ft.q} 會被調整（可多填 ${plan.gain}、調整 ${plan.adjusted.map(a => a.no).join('、')}）`);
        r = await openFill({ width: 390, height: 844 }, { job: ft.job, entries: entriesOf(placement, [ft.q]), ack: false });
        const n = await noticeInfo(r.page);
        ok(n.kind === 'more' && n.adjust === Tt('fillNoticeAdjust', plan.adjusted.map(a => a.no).join('、')), `${tag}：已有配置、沒記過簽章＝「可多填」（不是首次說明）；「${n.adjust}」`);
        await r.page.locator('[data-jp-notice-auto]').click(); await settle(r.page, 150);
        st = await store(r.page, FILL_STATE_KEY);
        ok(JSON.stringify(st.jobs[dd.id]) === JSON.stringify(entriesOf(plan.result.placement, plan.result.locked)) && await live(r.page) === planMessage(Tt, short, plan) && await noticeGone(r.page),
            `${tag}：調整後的配置＝試算結果、朗讀講明誰移到哪（${await live(r.page)}）`);
        ok(r.errors.length === 0, `${tag}：頁面錯誤 ${r.errors.join('|')}`);
        await r.page.context().close();
    }
    // 持有減少：「知道了」才把失效的格從存檔拿掉；重新載入前一直還在
    r = await openFill({ width: 390, height: 844 }, { job, entries: { ...entriesOf(full.placement), ...ghost }, ack: false });
    const seeded = await store(r.page, FILL_STATE_KEY);
    ok(JSON.stringify(seeded.jobs.paladin[lost.no]) === JSON.stringify(ghost[lost.no]), `${tag}：持有減少：載入時不自動改存檔（失效的格還在存檔裡）`);
    await reload(r.page);
    ok((await noticeInfo(r.page)).kind === 'dropped' && JSON.stringify(await store(r.page, FILL_STATE_KEY)) === JSON.stringify(seeded), `${tag}：重新載入後提醒仍在、存檔仍未改（使用者沒處理前不消失）`);
    await r.page.locator('[data-jp-notice-dismiss]').click(); await settle(r.page, 150);
    st = await store(r.page, FILL_STATE_KEY);
    ok(await noticeGone(r.page) && await chipFocused(r.page) && JSON.stringify(st.jobs.paladin) === JSON.stringify(entriesOf(full.placement)) && st.ack.paladin === sig && await live(r.page) === '', `${tag}：知道了：失效的格這時才從存檔拿掉、其餘不動、記下簽章`);
    await r.page.context().close();
    // 持有減少＋可多填：按「自動填滿」＝移掉失效的、填到最多
    r = await openFill({ width: 390, height: 844 }, { job, entries: { ...entriesOf(part), ...ghost }, ack: STALE });
    await r.page.locator('[data-jp-notice-auto]').click(); await settle(r.page, 150);
    st = await store(r.page, FILL_STATE_KEY);
    ok(await noticeGone(r.page) && JSON.stringify(st.jobs.paladin) === JSON.stringify(entriesOf(full.placement)) && (await chipInfo(r.page)).n === full.filled, `${tag}：持有減少卡上的自動填滿：失效的格拿掉、填成 ${full.filled} 格`);
    await r.page.context().close();
}

// ======================== D1. 小面板頁尾：六種狀態與動作（繁中 390；日文 1280 看文字） ========================
const kindOf = (st, q, m, owned) => {
    const at = NOS(st.placement).find(no => st.placement[no] === m.id);
    if (!owned) return { kind: 'notOwned' };
    if (at === q) return { kind: 'mine', manual: st.locked.includes(q) };
    if (at !== undefined) return { kind: 'elsewhere', at, occupied: st.placement[q] !== undefined };
    if (st.placement[q] !== undefined) return { kind: 'swap', other: st.placement[q], manual: st.locked.includes(q) };
    return { kind: 'empty' };
};
const variantOf = (k) => (k.kind === 'mine' || k.kind === 'swap' ? `${k.kind}-${k.manual ? 'manual' : 'auto'}` : k.kind === 'elsewhere' ? `elsewhere-${k.occupied ? 'occupied' : 'free'}` : k.kind);
// 部分配置：自動填滿結果的前一半，偶數位置（第 1、3…）當手動
const partialState = (job) => {
    const nos = NOS(fillOf(job).placement); const full = fillOf(job);
    const keep = nos.slice(0, Math.max(2, Math.ceil(nos.length / 2)));
    return { placement: Object.fromEntries(keep.map(no => [no, full.placement[no]])), locked: keep.filter((_, i) => i % 2 === 0) };
};
const VARIANTS = ['empty', 'swap-auto', 'swap-manual', 'mine-auto', 'mine-manual', 'elsewhere-free', 'elsewhere-occupied', 'notOwned'];
const findVariants = () => {
    const found = {};
    for (const job of ALL_JOBS) {
        const st = partialState(job);
        expectOf(job).forEach(({ panel, r }) => r.shown.forEach(m => {
            const k = kindOf(st, panel.no, m, qtyById.get(m.id) > 0);
            const v = variantOf(k);
            if (!found[v]) found[v] = { job, q: panel.no, id: m.id, k };
        }));
    }
    return found;
};
const wantFooter = (Tt, short, q, k) => {
    const kw = (manual) => Tt(manual ? 'fillTagManual' : 'fillTagAuto');
    if (k.kind === 'empty') return { status: Tt('fillDetEmpty', q), note: Tt('fillDetEmptyNote'), buttons: [['place', Tt('fillDetPlace', q), false]] };
    if (k.kind === 'swap') return { status: Tt('fillDetSwap', q, short(byId.get(k.other)), kw(k.manual)), note: Tt('fillDetSwapNote'), buttons: [['swap', Tt('fillDetSwapBtn'), false]] };
    if (k.kind === 'mine') return { status: Tt(k.manual ? 'fillDetManual' : 'fillDetAuto', q), note: Tt(k.manual ? 'fillDetManualNote' : 'fillDetAutoNote'), buttons: [['remove', Tt('fillDetRemove'), false]] };
    if (k.kind === 'elsewhere') return { status: Tt('fillDetElsewhere', k.at), note: Tt('fillDetMoveNote', k.at, q, k.occupied), buttons: [['move', Tt('fillDetMove', q), false]] };
    return { status: Tt('fillDetNotOwned'), note: Tt('fillDetNotOwnedNote', Tt('navOwned')), buttons: [['place', Tt('fillDetPlace', q), true], ['owned', Tt('fillDetGoOwned'), false]] };
};
// 動作之後的配置與朗讀（放到／換成／移到／移除：放好的一律手動、不重排其他格）
const afterAction = (Tt, short, st, q, m, k) => {
    const placement = { ...st.placement }; let locked = st.locked.slice();
    if (k.kind === 'mine') { delete placement[q]; locked = locked.filter(n => n !== q); return { placement, locked, msg: Tt('fillToastRemoved', q, short(m)) }; }
    const displaced = st.placement[q];
    if (k.kind === 'elsewhere') { delete placement[k.at]; locked = locked.filter(n => n !== k.at); }
    placement[q] = m.id; if (!locked.includes(q)) locked.push(q);
    const msg = k.kind === 'empty' ? Tt('fillToastPlaced', q, short(m)) : k.kind === 'swap' ? Tt('fillToastSwapped', q, short(m), short(byId.get(displaced)))
        : displaced === undefined ? Tt('fillToastMovedTo', short(m), k.at, q) : Tt('fillToastMovedSwap', short(m), k.at, q, short(byId.get(displaced)));
    return { placement, locked, msg };
};

{
    const found = findVariants();
    for (const v of VARIANTS) ok(!!found[v], `D1：資料裡找得到頁尾「${v}」的情境${found[v] ? `（${found[v].job} 格${found[v].q} ${short0(found[v].id)}）` : ''}`);
    function short0(id) { return SHORT['zh-TW'](byId.get(id)); }
    for (const [v, vw, vh, locale] of [...VARIANTS.map(x => [x, 390, 844, 'zh-TW']), ['swap-manual', 1280, 900, 'ja-JP'], ['notOwned', 1280, 900, 'ja-JP'], ['elsewhere-occupied', 320, 640, 'ja-JP']]) {
        const sc = found[v]; if (!sc) continue;
        const tag = `D1 頁尾 ${v} ${vw}px ${locale}`;
        const Tt = T(LANG[locale]); const short = SHORT[locale];
        const st = partialState(sc.job); const m = byId.get(sc.id); const d = jobPanelByName(sc.job);
        const { page, errors } = await openFill({ width: vw, height: vh }, { locale, job: sc.job, entries: entriesOf(st.placement, st.locked) });
        const seeded = JSON.stringify(await store(page, FILL_STATE_KEY));
        await page.locator(`[data-jpt-coin="${sc.q}"]`).click(); await settle(page, 120);
        await page.locator(`[data-jobpanel-dock] [data-jp-item="${sc.id}"]`).click(); await page.waitForSelector('[data-jobpanel-detail]'); await settle(page, 150);
        const f = await footerInfo(page); const want = wantFooter(Tt, short, sc.q, sc.k);
        ok(f && f.kind === sc.k.kind && f.status === want.status && f.note === want.note && JSON.stringify(f.buttons.map(b => [b.act, b.text, b.disabled])) === JSON.stringify(want.buttons) && f.buttons.every(b => b.h >= 43.5),
            `${tag}：頁尾「${f && f.kind}」「${f && f.status}」按鈕 ${f && f.buttons.map(b => b.text).join('／')}`);
        ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1) && await page.locator('[data-jp-detail-section="also"]').count() === 1, `${tag}：沒有橫向捲動、仍有「這隻符合的記憶體面板」區塊`);
        if (locale !== 'zh-TW' && v !== 'swap-manual') { ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`); await page.context().close(); continue; }
        if (v === 'empty') {
            await page.keyboard.press('Escape');
            ok(await detailGone(page) && await jp.active(page) === `item:${sc.id}` && JSON.stringify(await store(page, FILL_STATE_KEY)) === seeded, `${tag}：Esc 關小面板、焦點回到那隻頭像、配置沒動`);
            await page.locator(`[data-jobpanel-dock] [data-jp-item="${sc.id}"]`).click(); await page.waitForSelector('[data-jobpanel-detail]'); await settle(page, 150);
        }
        if (v === 'notOwned') {
            await page.locator('[data-jobpanel-detail] [data-jp-detail-act="owned"]').click(); await settle(page, 250);
            ok(await page.evaluate(() => location.hash) === '#/owned' && JSON.stringify(await store(page, FILL_STATE_KEY)) === seeded, `${tag}：「到持有頁」換到持有頁、配置沒動`);
        } else {
            const after = afterAction(Tt, short, st, sc.q, m, sc.k);
            await page.locator(`[data-jobpanel-detail] [data-jp-detail-act="${want.buttons[0][0]}"]`).click();
            ok(await detailGone(page), `${tag}：按「${want.buttons[0][1]}」後小面板關閉`);
            await settle(page, 200);
            const stored = await store(page, FILL_STATE_KEY);
            ok(JSON.stringify(stored.jobs[d.id]) === JSON.stringify(entriesOf(after.placement, after.locked)) && stored.ack[d.id] === sigOf(sc.job), `${tag}：存檔＝只改動該改的格（沒有重排其他格）、ack 是目前簽章`);
            ok(await live(page) === after.msg && await activeIsPlace(page) && (await chipInfo(page)).n === COUNT(after.placement) && await page.locator('[data-jp-notice]').count() === 0, `${tag}：朗讀「${await live(page)}」、焦點回放置列、已填 ${COUNT(after.placement)}、沒有提醒卡`);
            const c = await coinState(page, sc.q, sc.k.kind === 'mine' ? null : m.no);
            ok(await page.locator('[data-jobpanel-dock]').getAttribute('data-jobpanel-dock') === String(sc.q) && c.placed === (sc.k.kind === 'mine' ? null : 'manual'), `${tag}：底部卡還開在格${sc.q}、這格的幣是${sc.k.kind === 'mine' ? '數字幣' : '手動'}`);
            if (sc.k.kind === 'elsewhere') ok((await coinState(page, sc.k.at, null)).placed === null, `${tag}：原本那格（${sc.k.at}）空出來、退回數字幣`);
        }
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
}

// ======================== D2. 「看全部」彈窗的標記與頁尾；列表模式沒有 ========================
{
    const tag = 'D2 看全部 390 繁中';
    const Tt = T('zh-TW'); const short = SHORT['zh-TW'];
    let pick = null;
    for (const job of ALL_JOBS) { const e = expectOf(job).find(x => x.r.more > 0); if (e) { pick = { job, q: e.panel.no, r: e.r }; break; } }
    ok(pick !== null, `${tag}：前提：有一格的名單超過一列（「+N」）`);
    if (pick) {
        const { job, q, r } = pick; const d = jobPanelByName(job); const st = partialState(job);
        const colorOf = new Map(d.panels.map(p => [p.no, p.color]));
        const wantMarks = Object.fromEntries(r.list.map(x => {
            const at = NOS(st.placement).find(no => st.placement[no] === x.id);
            return [x.id, at === undefined ? null : at === q ? 'here' : `${at}:${colorOf.get(at)}`];
        }));
        let { page, errors } = await openFill({ width: 390, height: 844 }, { job, entries: entriesOf(st.placement, st.locked) });
        await page.locator(`[data-jpt-coin="${q}"]`).click(); await settle(page, 120);
        await page.locator('[data-jobpanel-dock] [data-jp-see-all]').click(); await page.waitForSelector('[data-jobpanel-all]'); await settle(page, 150);
        const marks = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-jobpanel-all] [data-jp-item]')].map(b => {
            const mini = b.querySelector('[data-jp-coin-mini]');
            return [b.dataset.jpItem, b.dataset.jpMark === 'here' ? (b.querySelector('[data-jp-stamp="here"]') ? 'here' : 'here?') : mini ? `${mini.textContent.trim()}:${mini.dataset.jpCoin}` : b.dataset.jpMark || null];
        })));
        ok(JSON.stringify(marks) === JSON.stringify(Object.fromEntries(Object.entries(wantMarks).map(([k, v]) => [k, v]))) || Object.entries(wantMarks).every(([k, v]) => marks[k] === v), `${tag}：${job} 格${q}：彈窗裡 ${r.list.length} 隻的標記與底部卡一致（✓ 本格／別格小幣／沒放）`);
        // 從彈窗開小面板、按動作：小面板與彈窗一起關、焦點回放置列
        const target = r.list.map(x => ({ x, k: kindOf(st, q, x, qtyById.get(x.id) > 0) })).find(({ k }) => k.kind !== 'mine' && k.kind !== 'notOwned');
        ok(!!target, `${tag}：彈窗裡有一隻可以放（${target && target.k.kind}）`);
        if (target) {
            await page.locator(`[data-jobpanel-all] [data-jp-item="${target.x.id}"]`).click(); await page.waitForSelector('[data-jobpanel-detail]'); await settle(page, 150);
            const f = await footerInfo(page); const want = wantFooter(Tt, short, q, target.k);
            ok(f && f.kind === target.k.kind && f.status === want.status && f.buttons[0].act === want.buttons[0][0], `${tag}：從彈窗開的小面板有頁尾「${f && f.kind}」`);
            const after = afterAction(Tt, short, st, q, target.x, target.k);
            await page.locator(`[data-jobpanel-detail] [data-jp-detail-act="${want.buttons[0][0]}"]`).click();
            await detailGone(page); await page.waitForSelector('[data-jobpanel-all]', { state: 'detached', timeout: 3000 }).catch(() => {}); await settle(page, 200);
            const stored = await store(page, FILL_STATE_KEY);
            ok(await page.locator('[data-jobpanel-all], [data-jobpanel-detail]').count() === 0 && await activeIsPlace(page) && await live(page) === after.msg && JSON.stringify(stored.jobs[d.id]) === JSON.stringify(entriesOf(after.placement, after.locked)),
                `${tag}：動作後彈窗與小面板都關了、焦點回放置列、朗讀「${await live(page)}」、存檔對`);
        }
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
        // 列表模式：同一格的「看全部」沒有標記，小面板沒有頁尾
        ({ page, errors } = await openFill({ width: 390, height: 844 }, { job, mode: 'list', entries: entriesOf(st.placement, st.locked) }));
        await page.locator(`[data-jp-card="${q}"] [data-jp-see-all]`).click(); await page.waitForSelector('[data-jobpanel-all]'); await settle(page, 150);
        ok(await page.locator('[data-jobpanel-all] [data-jp-mark], [data-jobpanel-all] [data-jp-stamp], [data-jobpanel-all] [data-jp-coin-mini]').count() === 0, `${tag}：列表模式的「看全部」沒有任何標記`);
        await page.locator('[data-jobpanel-all] [data-jp-item]').first().click(); await page.waitForSelector('[data-jobpanel-detail]'); await settle(page, 150);
        ok(await page.locator('[data-jp-detail-actions]').count() === 0 && await page.locator('[data-jp-detail-section="also"]').count() === 1, `${tag}：列表模式開的小面板沒有頁尾（純查詢）`);
        await page.keyboard.press('Escape'); await detailGone(page);
        await page.keyboard.press('Escape'); await settle(page, 200);
        await page.locator(`[data-jp-card="${q}"] [data-jp-item]`).first().click(); await page.waitForSelector('[data-jobpanel-detail]'); await settle(page, 150);
        ok(await page.locator('[data-jp-detail-actions]').count() === 0 && await page.locator('[data-jp-mark]').count() === 0, `${tag}：列表卡片開的小面板也沒有頁尾、名單沒有標記`);
        ok(errors.length === 0, `${tag}：列表頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
}

// ======================== E1. 持有變動：簽章不變不吵、持有增加可多填、持有減少失效 ========================
const ownedItemsNow = ownedSeed[OWNED_KEY].items;
const setOwned = (page, items) => page.evaluate(({ k, items: it }) => { const o = JSON.parse(localStorage.getItem(k)); o.items = it; localStorage.setItem(k, JSON.stringify(o)); }, { k: OWNED_KEY, items });
const ownedItem = (m, qty = 1) => ({ no: m.no, name: m.jpName, qty });
{
    const job = '聖騎士'; const d = jobPanelByName(job); const Tt = T('zh-TW'); const short = SHORT['zh-TW'];
    const full = fillOf(job); const fullNos = NOS(full.placement);
    const mine = (m) => ownedItemsNow.some(x => x.no === m.no && x.name === m.jpName);
    const entries = entriesOf(full.placement);
    // a) 張數增減、別職業才用得到的記憶體增減：持有簽章不變，不出任何提醒
    {
        const tag = 'E1a 張數與無關記憶體 390 繁中';
        const unrelated = real.find(m => !mine(m) && !d.panels.some(p => matchPanel(m, p)));
        ok(!!unrelated, `${tag}：前提：有一隻不符合聖騎士任何一格的記憶體（${unrelated && SHORT['zh-TW'](unrelated)}）`);
        const { page, errors } = await openFill({ width: 390, height: 844 }, { job, entries });
        await setOwned(page, [...ownedItemsNow.map(x => ({ ...x, qty: x.qty + 1 })), ownedItem(unrelated)]);
        await reload(page);
        ok(await page.locator('[data-jp-notice]').count() === 0 && (await chipInfo(page)).n === full.filled, `${tag}：每隻張數 +1、多持有一隻無關的：沒有提醒、已填 ${full.filled} 不變`);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
    // b) 持有增加：符合某個沒填的格 → 可多填（簽章變了）
    {
        const tag = 'E1b 持有增加 390 繁中';
        const lost = d.panels.find(p => real.some(m => matchPanel(m, p)) && !real.some(m => qtyById.get(m.id) > 0 && matchPanel(m, p)));
        const add = real.find(m => matchPanel(m, lost));
        const qty2 = new Map(qtyById); qty2.set(add.id, 1);
        const plan = refillPlan(d, real, { qtyById: qty2, placement: full.placement, locked: [] });
        ok(plan.gain >= 1, `${tag}：前提：多持有「${short(add)}」之後可多填 ${plan.gain} 格（${plan.newNos.join('、')}）`);
        const { page, errors } = await openFill({ width: 390, height: 844 }, { job, entries });
        await setOwned(page, [...ownedItemsNow, ownedItem(add)]);
        await reload(page);
        const n = await noticeInfo(page);
        ok(n.kind === 'more' && n.title === Tt('fillNoticeMoreTitle', plan.gain) && JSON.stringify(n.nos.map(x => x.coin)) === JSON.stringify(plan.newNos.map(String)), `${tag}：出現「${n.title}」（格 ${n.nos.map(x => x.coin).join('、')}）`);
        await page.locator('[data-jp-notice-auto]').click(); await settle(page, 150);
        const st = await store(page, FILL_STATE_KEY);
        ok((await chipInfo(page)).n === plan.result.filled && JSON.stringify(st.jobs.paladin) === JSON.stringify(entriesOf(plan.result.placement, plan.result.locked)) && st.ack.paladin === ownedSignature(d, real, qty2), `${tag}：按自動填滿：已填 ${plan.result.filled}、存檔對、ack 換成新的簽章`);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
    // c) 持有減少：放著的那隻被拿掉 → 失效、退回數字幣、「已填」跟著減少；提醒列出它
    {
        const tag = 'E1c 持有減少 390 繁中';
        const rmNo = fullNos[0]; const rm = byId.get(full.placement[rmNo]);
        const qty2 = new Map(qtyById); qty2.delete(rm.id);
        const valid = { ...full.placement }; delete valid[rmNo];
        const plan = refillPlan(d, real, { qtyById: qty2, placement: valid, locked: [] });
        const { page, errors } = await openFill({ width: 390, height: 844 }, { job, entries });
        await setOwned(page, ownedItemsNow.filter(x => !(x.no === rm.no && x.name === rm.jpName)));
        await reload(page);
        const n = await noticeInfo(page);
        ok(n.kind === 'dropped' && JSON.stringify(n.rows) === JSON.stringify([`${Tt('jobPanelNo', rmNo)}：${short(rm)}`]) && n.title === Tt('fillNoticeDroppedTitle', 1) && (n.auto !== null) === (plan.gain > 0), `${tag}：拿掉「${short(rm)}」：持有減少提醒列出格${rmNo}（可多填 ${plan.gain}）`);
        const c = await coinState(page, rmNo, rm.no);
        ok((await chipInfo(page)).n === full.filled - 1 && c.placed === null && c.num !== null, `${tag}：已填 ${full.filled - 1}、格${rmNo} 退回數字幣`);
        await page.locator('[data-jp-notice-dismiss]').click(); await settle(page, 150);
        const st = await store(page, FILL_STATE_KEY);
        ok(JSON.stringify(st.jobs.paladin) === JSON.stringify(entriesOf(valid)) && st.ack.paladin === ownedSignature(d, real, qty2) && await page.locator('[data-jp-notice]').count() === 0, `${tag}：知道了：失效的格拿掉、記下新簽章、不再提醒`);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
    }
}

// Lv58 新增面板11 之前存滿 10 格的配置：四個上級職都要提示「可多填 1 格」（含新格記憶體本來就符合別格的聖騎士、遊俠）
for (const job of ['聖騎士', '賢者', '遊俠', '戰鬥大師']) {
    const tag = `E1d 舊 10 格配置 ${job}`;
    const d = jobPanelByName(job); const Tt = T('zh-TW');
    const before = { ...d, panels: d.panels.filter(p => p.no !== 11) };
    const all = new Map(real.map(m => [m.id, 1]));
    const old = autoFill(before, real, { qtyById: all });
    const plan = refillPlan(d, real, { qtyById: all, placement: old.placement, locked: [] });
    ok(plan.gain === 1 && COUNT(old.placement) === plan.result.filled - 1, `${tag}：前提：舊配置 ${COUNT(old.placement)} 格、加上面板11 可多填 ${plan.gain} 格`);
    const { page, errors } = await openFill({ width: 390, height: 844 }, { job, entries: entriesOf(old.placement), ack: ownedSignature(before, real, all) });
    await setOwned(page, real.map(m => ownedItem(m)));
    await reload(page);
    const n = await noticeInfo(page);
    ok(n.kind === 'more' && n.title === Tt('fillNoticeMoreTitle', 1), `${tag}：出現可多填提示卡（${n.kind} ${n.title}）`);
    ok((await rowAuto(page)).gain === '+1', `${tag}：控制列的自動填滿帶「+1」`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== E2. 壞資料與存檔失敗：不丟例外、頁面照常 ========================
{
    const job = '聖騎士'; const Tt = T('zh-TW'); const short = SHORT['zh-TW'];
    const full = fillOf(job); const firstNo = NOS(full.placement)[0]; const firstEntry = entriesOf(full.placement)[firstNo];
    const withRaw = (raw, extra = '') => seed({ ...ownedSeed, [JP_KEY]: { v: 1, job, mode: 'tree', ownedOnly: false } }) + `;try{localStorage.setItem(${JSON.stringify(FILL_STATE_KEY)},${JSON.stringify(raw)});}catch(e){};${extra}`;
    const open2 = async (initScript) => { const r = await newPage({ width: 390, height: 844 }, { initScript }); await gotoJp(r.page); return r; };
    const rawCases = [
        ['不是 JSON', '{bad json'], ['版本不是 1', JSON.stringify({ v: 2, jobs: { paladin: { [firstNo]: firstEntry } } })], ['陣列', '[]'], ['null', 'null'], ['字串', '"x"'], ['數字', '123'],
        ['jobs 不是物件', JSON.stringify({ v: 1, jobs: [] })], ['職業不存在', JSON.stringify({ v: 1, jobs: { nonexistent: { 1: firstEntry } } })]
    ];
    for (const [name, raw] of rawCases) {
        const tag = `E2 壞資料「${name}」`;
        const r = await open2(withRaw(raw));
        ok((await chipInfo(r.page)).n === 0 && await page0(r.page), `${tag}：整份當成沒有：已填 0、頁面正常`);
        await openSheet(r.page);
        ok((await sheetInfo(r.page)).rows.length === 0, `${tag}：配置視窗沒有逐格列`);
        await r.page.locator('[data-jp-fill-auto]').click(); await settle(r.page, 150);
        const st = await store(r.page, FILL_STATE_KEY);
        ok((await chipInfo(r.page)).n === full.filled && JSON.stringify(st.jobs.paladin) === JSON.stringify(entriesOf(full.placement)) && st.v === 1, `${tag}：之後照常自動填滿並存成正確格式`);
        ok(r.errors.length === 0, `${tag}：頁面錯誤 ${r.errors.join('|')}`);
        await r.page.context().close();
    }
    function page0(page) { return page.locator('[data-jobpanel-treebox]').count().then(c => c === 1); }
    {
        // 單格壞掉、格子不存在、對不到記憶體：壞的單格靜靜丟掉，對不到記憶體的算「持有減少」
        const tag = 'E2 部分壞掉';
        const secondNo = NOS(full.placement)[1];
        const raw = JSON.stringify({ v: 1, jobs: { paladin: {
            [firstNo]: firstEntry, [secondNo]: { no: '', name: '' }, 3: { name: 123 }, 99: firstEntry, 4: { no: 'ZZ-999', name: '不存在的記憶體', locked: false }
        } } });
        const r = await open2(withRaw(raw));
        const n = await noticeInfo(r.page);
        ok((await chipInfo(r.page)).n === 1 && n.kind === 'dropped' && JSON.stringify(n.rows) === JSON.stringify([`${Tt('jobPanelNo', 4)}：不存在的記憶體`]), `${tag}：好的 1 格留下；壞格與不存在的格靜靜丟掉；對不到記憶體的格 4 算失效（${n.rows.join('、')}）`);
        const c = await coinState(r.page, firstNo, byId.get(full.placement[firstNo]).no);
        ok(c.placed === 'auto', `${tag}：留下的那格照常畫（格${firstNo} ${short(byId.get(full.placement[firstNo]))}）`);
        ok(r.errors.length === 0, `${tag}：頁面錯誤 ${r.errors.join('|')}`);
        await r.page.context().close();
    }
    {
        // 存檔寫不進去（空間不足、無痕視窗）：畫面照常運作，只是不記得
        const tag = 'E2 存檔寫入失敗';
        const r = await open2(seed({ ...ownedSeed, [JP_KEY]: { v: 1, job, mode: 'tree', ownedOnly: false } }) + `;Storage.prototype.setItem=function(){throw new DOMException('full','QuotaExceededError');};`);
        await r.page.locator('[data-jp-notice-auto]').click(); await settle(r.page, 150);
        ok((await chipInfo(r.page)).n === full.filled && await live(r.page) === autoMessage(Tt, short, full) && await page0(r.page), `${tag}：自動填滿照常生效（已填 ${full.filled}）、照常朗讀`);
        await r.page.locator(`[data-jpt-coin="${firstNo}"]`).click(); await settle(r.page, 120);
        await r.page.locator('[data-jp-place-remove]').click(); await settle(r.page, 150);
        ok((await chipInfo(r.page)).n === full.filled - 1, `${tag}：移除也照常生效（已填 ${full.filled - 1}）`);
        ok(r.errors.length === 0, `${tag}：頁面錯誤 ${r.errors.join('|')}`);
        await r.page.context().close();
    }
    {
        // 讀不到存檔（只有這一把讀取丟例外）：當成沒有配置
        const tag = 'E2 存檔讀取失敗';
        const r = await open2(seed({ ...ownedSeed, [JP_KEY]: { v: 1, job, mode: 'tree', ownedOnly: false } }) + `;(()=>{const g=Storage.prototype.getItem;Storage.prototype.getItem=function(k){if(k===${JSON.stringify(FILL_STATE_KEY)})throw new Error('denied');return g.call(this,k);};})();`);
        ok((await chipInfo(r.page)).n === 0 && (await noticeInfo(r.page)).kind === 'intro', `${tag}：當成沒有配置、顯示首次說明`);
        ok(r.errors.length === 0, `${tag}：頁面錯誤 ${r.errors.join('|')}`);
        await r.page.context().close();
    }
}

// ======================== E3. axe：樹（有提醒卡）、配置視窗、放置列、小面板頁尾、看全部（淺色繁中／日文、深色、桌面） ========================
for (const [vw, vh, locale, dark] of [[390, 844, 'zh-TW', false], [390, 844, 'ja-JP', false], [390, 844, 'zh-TW', true], [1280, 900, 'zh-TW', false]]) {
    const tag = `E3 axe ${vw}px ${locale}${dark ? ' 深色' : ''}`;
    const job = '聖騎士'; const st = partialState(job);
    const q = NOS(st.placement)[0]; const shownId = expectOf(job)[q - 1].r.shown[0].id;
    const r = await newPage({ width: vw, height: vh }, { locale, initScript: initFill(job, { entries: entriesOf(st.placement, st.locked), ack: STALE }) });
    if (dark) await r.page.emulateMedia({ colorScheme: 'dark' });
    await gotoJp(r.page);
    const page = r.page;
    ok((await noticeInfo(page)).kind === 'more', `${tag}：有「可多填」提醒卡`);
    await scan(page, `${tag} 樹＋提醒卡`);
    await openSheet(page);
    await scan(page, `${tag} 配置視窗`, !dark);
    await page.keyboard.press('Escape'); await sheetGone(page);
    await page.locator(`[data-jpt-coin="${q}"]`).click(); await settle(page, 120);
    await scan(page, `${tag} 放置列`, !dark);
    await page.locator(`[data-jobpanel-dock] [data-jp-item="${shownId}"]`).click(); await page.waitForSelector('[data-jobpanel-detail]'); await settle(page, 150);
    ok(await footerInfo(page) !== null, `${tag}：小面板有頁尾`);
    await scan(page, `${tag} 小面板頁尾`, !dark);
    await page.keyboard.press('Escape'); await detailGone(page);
    ok(r.errors.length === 0, `${tag}：頁面錯誤 ${r.errors.join('|')}`);
    await r.ctx.close();
}

// ======================== A5. 清除含手動格：朗讀「含手動 N 格」（變異驗證 M11 補的） ========================
for (const [vw, vh, locale] of [[390, 844, 'zh-TW'], [1280, 900, 'ja-JP']]) {
    const tag = `A5 清除含手動 ${vw}px ${locale}`;
    const Tt = T(LANG[locale]);
    const job = '聖騎士'; const full = fillOf(job); const manualNos = NOS(full.placement).slice(0, 2);
    const { page, errors } = await openFill({ width: vw, height: vh }, { locale, job, entries: entriesOf(full.placement, manualNos) });
    await openSheet(page);
    const s = await sheetInfo(page);
    ok(s.sub === Tt('fillSub', Tt(job), full.filled, full.total, 2) && s.rows.filter(r => r.kind === 'manual').length === 2, `${tag}：配置視窗副標「${s.sub}」、手動 2 格`);
    await page.locator('[data-jp-fill-clear]').click();
    ok(await sheetGone(page), `${tag}：清除後視窗關閉`);
    await settle(page, 150);
    const want = locale === 'zh-TW' ? `已清除 ${full.filled} 格配置（含手動 2 格）` : `${full.filled}枠の配置をクリアしました（手動2枠を含む）`;
    const st = await store(page, FILL_STATE_KEY);
    ok(await live(page) === want && want === Tt('fillToastCleared', full.filled, 2), `${tag}：朗讀「${await live(page)}」`);
    ok((await chipInfo(page)).n === 0 && Object.keys(st.jobs).length === 0 && await page.locator('[data-jp-notice]').count() === 0, `${tag}：清掉後已填 0、存檔沒有配置、沒有提醒`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== B8. 章的圖形：自動／手動／本格三種各是不同圖形，且與標籤用的圖形一致（變異驗證 M45 補的） ========================
{
    const tag = 'B8 章的圖形 390 繁中';
    const job = '聖騎士'; const full = fillOf(job); const manualNos = NOS(full.placement).slice(0, 2);
    const { page, errors } = await openFill({ width: 390, height: 844 }, { job, entries: entriesOf(full.placement, manualNos) });
    const icon = (sel) => page.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerHTML : null; }, sel);
    const legend = { auto: await icon('[data-jpt-legend-item="auto"] [data-jp-stamp] svg'), manual: await icon('[data-jpt-legend-item="manual"] [data-jp-stamp] svg') };
    const onTree = { auto: await icon('[data-jpt-face-kind="auto"] [data-jp-stamp] svg'), manual: await icon('[data-jpt-face-kind="manual"] [data-jp-stamp] svg') };
    await openSheet(page);
    const tagIcon = { auto: await icon('[data-jp-fill-row][data-jp-fill-kind="auto"] svg'), manual: await icon('[data-jp-fill-row][data-jp-fill-kind="manual"] svg') };
    await page.keyboard.press('Escape'); await sheetGone(page);
    await page.locator(`[data-jpt-coin="${manualNos[0]}"]`).click(); await settle(page, 120);
    const here = await icon('[data-jobpanel-dock] [data-jp-stamp="here"] svg');
    await page.locator('[data-jp-owned]').click(); await settle(page, 120);
    const check = await icon('[data-jp-owned] svg');
    ok([legend.auto, legend.manual, onTree.auto, onTree.manual, tagIcon.auto, tagIcon.manual, here, check].every(x => typeof x === 'string' && x.length > 0), `${tag}：八處圖形都讀得到`);
    ok(legend.auto === tagIcon.auto && legend.manual === tagIcon.manual && onTree.auto === legend.auto && onTree.manual === legend.manual, `${tag}：圖例、樹上的章、標籤用的圖形一致（自動＝星星、手動＝鉛筆）`);
    ok(here === check && new Set([legend.auto, legend.manual, here]).size === 3, `${tag}：「本格」章是勾勾（和「僅限持有」打勾同一個圖形）、三種章的圖形兩兩不同（不靠顏色分辨）`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

await browser.close();
console.log(`== jobpanel_ui_fill pass ${counters.pass}, fail ${counters.fail} ==`);
process.exit(counters.fail ? 1 : 0);
