// 站內安裝提示（加到主畫面）：手機編成頁的可關閉橫幅、設定頁「安裝成 App」卡片、
// Chrome／Edge 的 beforeinstallprompt（單次使用）、navigator.install()、iPhone／iPad 的步驟面板、
// 已安裝或 App 內建瀏覽器不顯示、關閉後記住、重置會清掉、日文與 320px、axe（淺色／深色）。
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { newPage, browser, ok, counters, ROOT, idle, noOverflow } from './harness.mjs';
import { gotoRoute } from './owned_helpers.mjs';

const require = createRequire(ROOT + 'package.json');
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const UI_KEY = 'dqsg-memory-simulator:ui-v1';

const IOS_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const LINE_UA = IOS_UA + ' Line/14.7.0';
const setUa = (ua) => `Object.defineProperty(navigator,'userAgent',{get:()=>${JSON.stringify(ua)}});`;
const STANDALONE_NAV = `Object.defineProperty(navigator,'standalone',{get:()=>true});`;
const STANDALONE_MM = `(() => { const mm = window.matchMedia.bind(window); window.matchMedia = (q) => /display-mode:\\s*standalone/.test(q) ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : mm(q); })();`;
const WEB_INSTALL_API = `Navigator.prototype.install = async function () { window.__installCalls = (window.__installCalls || 0) + 1; if (window.__installAbort) { const e = new Error('canceled'); e.name = 'AbortError'; throw e; } };`;
// 在 DOMContentLoaded 就觸發（比 React 第一次顯示還早）：事件要在載入模組時就接住，不能等畫面
const EARLY_BIP = `document.addEventListener('DOMContentLoaded', () => { const ev = new Event('beforeinstallprompt', { cancelable: true }); ev.prompt = async () => { window.__promptCalls = (window.__promptCalls || 0) + 1; }; ev.userChoice = Promise.resolve({ outcome: 'accepted' }); window.dispatchEvent(ev); });`;

// 假的 beforeinstallprompt：outcome＝使用者選擇；fail＝prompt() 丟錯
const fire = (page, outcome = 'accepted', fail = false) => page.evaluate(([outcome, fail]) => {
    const ev = new Event('beforeinstallprompt', { cancelable: true });
    ev.prompt = async () => { window.__promptCalls = (window.__promptCalls || 0) + 1; if (fail) throw new Error('boom'); };
    ev.userChoice = new Promise((r) => setTimeout(() => r({ outcome }), 30));
    window.dispatchEvent(ev);
    return ev.defaultPrevented;
}, [outcome, fail]);
const calls = (page, key = '__promptCalls') => page.evaluate((k) => window[k] || 0, key);
const banner = (page) => page.locator('[data-install-banner]');
const bannerVisible = async (page) => (await banner(page).count()) > 0 && await banner(page).isVisible();
const card = (page) => page.locator('#set-install-title');
const flags = (page) => page.evaluate((k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, UI_KEY);
const toast = (page) => page.locator('[data-toast-text]').allInnerTexts().then((a) => a.join('|'));
const settle = async (page) => { await idle(page); await page.waitForTimeout(120); };
const axe = async (page, tag) => {
    await idle(page);
    const r = await page.evaluate(async (src) => {
        if (!window.axe) (0, eval)(src);
        const res = await window.axe.run(document, { resultTypes: ['violations'] });
        return res.violations.map(v => ({ id: v.id, n: v.nodes.length, sample: v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' ; ') }));
    }, axeSource);
    ok(r.length === 0, `${tag}：axe 違規 ${JSON.stringify(r)}`);
};

// ======================== A. 不能安裝的環境：什麼都不顯示 ========================
{
    const { page, errors } = await newPage({ width: 390, height: 844 });
    ok(!(await bannerVisible(page)), 'A：一般瀏覽器（沒有安裝事件）不顯示橫幅');
    await gotoRoute(page, 'settings');
    ok(await card(page).count() === 0, 'A：設定頁也沒有「安裝成 App」卡片');
    ok(errors.length === 0, `A：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== B. Chrome／Edge：beforeinstallprompt ========================
{
    const { page, errors } = await newPage({ width: 390, height: 844 });
    const prevented = await fire(page, 'accepted');
    await settle(page);
    ok(prevented === true, 'B：有呼叫 preventDefault（不讓瀏覽器自己跳出迷你資訊列）');
    ok(await bannerVisible(page), 'B：事件之後手機編成頁出現橫幅');
    ok((await banner(page).innerText()).includes('加到主畫面') && (await page.locator('[data-install-btn="banner"]').innerText()).trim() === '安裝', 'B：橫幅文字「加到主畫面」、按鈕「安裝」');
    const box = await page.locator('[data-install-btn="banner"]').boundingBox();
    const xbox = await page.locator('[data-install-dismiss]').boundingBox();
    ok(box.height >= 44 && xbox.width >= 44 && xbox.height >= 44, `B：按鈕與關閉鈕都 ≥ 44px（${Math.round(box.height)}、${Math.round(xbox.width)}×${Math.round(xbox.height)}）`);
    ok(await noOverflow(page), 'B：橫幅不造成橫向溢出');

    await gotoRoute(page, 'owned');
    ok(await banner(page).count() === 0, 'B：只在編成頁顯示（持有頁沒有）');
    await page.locator('[data-first-run="blank"]').click();   // 第一次進持有頁的詢問會擋住導覽
    await settle(page);
    await gotoRoute(page, 'settings');
    ok(await card(page).count() === 1 && (await page.locator('[data-install-btn="settings"]').innerText()).trim() === '安裝', 'B：設定頁出現「安裝成 App」卡片，按鈕「安裝」');
    await gotoRoute(page, 'compose');

    await page.locator('[data-install-btn="banner"]').click();
    await settle(page);
    ok(await calls(page) === 1, 'B：按下去呼叫一次 prompt()');
    ok((await toast(page)).includes('已安裝'), `B：接受後提示條說已安裝（${await toast(page)}）`);
    ok(!(await bannerVisible(page)), 'B：安裝後橫幅消失');
    await gotoRoute(page, 'settings');
    ok(await card(page).count() === 0, 'B：安裝後設定頁卡片也消失');
    ok(errors.length === 0, `B：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}
{
    // 使用者取消：事件已經用掉（單次使用），按鈕消失、不顯示錯誤；瀏覽器再觸發一次才會回來
    const { page, errors } = await newPage({ width: 390, height: 844 });
    await fire(page, 'dismissed');
    await settle(page);
    await page.locator('[data-install-btn="banner"]').click();
    await settle(page);
    ok(await calls(page) === 1, 'B2：取消：呼叫過一次 prompt()');
    ok(!(await bannerVisible(page)), 'B2：取消後橫幅先消失（事件只能用一次）');
    ok(!(await toast(page)).includes('已安裝') && !(await toast(page)).includes('無法'), `B2：取消不顯示任何提示（${await toast(page)}）`);
    await fire(page, 'accepted');
    await settle(page);
    ok(await bannerVisible(page), 'B2：瀏覽器再觸發一次 beforeinstallprompt，橫幅回來');
    ok(errors.length === 0, `B2：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}
{
    // prompt() 丟錯：告知失敗與替代做法
    const { page, errors } = await newPage({ width: 390, height: 844 });
    await fire(page, 'accepted', true);
    await settle(page);
    await page.locator('[data-install-btn="banner"]').click();
    await settle(page);
    ok((await toast(page)).includes('無法開啟安裝視窗'), `B3：prompt() 失敗時提示條告知（${await toast(page)}）`);
    ok(errors.length === 0, `B3：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}
{
    // appinstalled：從瀏覽器選單裝好之後，提示與卡片都收掉
    const { page } = await newPage({ width: 390, height: 844 });
    await fire(page);
    await settle(page);
    ok(await bannerVisible(page), 'B4：先有橫幅');
    await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
    await settle(page);
    ok(!(await bannerVisible(page)), 'B4：appinstalled 之後橫幅消失');
    await gotoRoute(page, 'settings');
    ok(await card(page).count() === 0, 'B4：卡片也消失');
    await page.context().close();
}
{
    // 比 React 第一次顯示還早的事件也要接得住
    const { page, errors } = await newPage({ width: 390, height: 844 }, { initScript: EARLY_BIP });
    await settle(page);
    ok(await bannerVisible(page), 'B5：載入完成前就觸發的 beforeinstallprompt 也接得到');
    ok(errors.length === 0, `B5：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== C. 關閉、記住、重置 ========================
{
    const { page, errors } = await newPage({ width: 390, height: 844 });
    await fire(page);
    await settle(page);
    await page.locator('[data-install-dismiss]').click();
    await settle(page);
    ok(!(await bannerVisible(page)), 'C：按 ✕ 後橫幅消失');
    ok((await flags(page))?.installDismissed === true, `C：存進本機紀錄 ${JSON.stringify(await flags(page))}`);
    await gotoRoute(page, 'settings');
    ok(await card(page).count() === 1, 'C：關掉橫幅後，設定頁卡片仍在（找得到）');
    await page.reload();
    await page.waitForSelector('[data-portrait-strip]', { state: 'attached' });
    await fire(page);
    await settle(page);
    ok(!(await bannerVisible(page)), 'C：重新載入後，再有安裝事件也不再顯示橫幅');
    await gotoRoute(page, 'settings');
    ok(await card(page).count() === 1, 'C：重新載入後設定頁卡片仍在');
    await page.locator('[data-install-btn="settings"]').click();
    await settle(page);
    ok(await calls(page) === 1, 'C：從設定頁卡片也能安裝');

    // 重置所有本機紀錄：關閉的記錄也清掉
    await page.locator('[data-settings-reset-all]').click();
    const nav = page.waitForNavigation();
    await page.locator('[data-reset-all-confirm]').click();
    await nav;
    await page.waitForSelector('[data-portrait-strip]', { state: 'attached' });
    ok((await flags(page))?.installDismissed !== true, `C：重置後不再記得已關閉 ${JSON.stringify(await flags(page))}`);
    await fire(page);
    await settle(page);
    ok(await bannerVisible(page), 'C：重置後橫幅回來');
    ok(errors.length === 0, `C：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== D. 桌機：橫幅不顯示，設定頁卡片可以裝 ========================
{
    const { page, errors } = await newPage({ width: 1280, height: 900 });
    await fire(page);
    await settle(page);
    ok(!(await bannerVisible(page)), 'D：≥768px 不顯示橫幅（只有設定頁卡片）');
    await gotoRoute(page, 'settings');
    ok(await card(page).count() === 1, 'D：桌機設定頁有卡片');
    await page.locator('[data-install-btn="settings"]').click();
    await settle(page);
    ok(await calls(page) === 1, 'D：桌機從卡片觸發安裝');
    ok(errors.length === 0, `D：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== E. navigator.install()（將來的瀏覽器） ========================
{
    const { page, errors } = await newPage({ width: 390, height: 844 }, { initScript: WEB_INSTALL_API });
    ok(await bannerVisible(page), 'E：支援 navigator.install() 時，不用等事件就有橫幅');
    await page.evaluate(() => { window.__installAbort = true; });
    await page.locator('[data-install-btn="banner"]').click();
    await settle(page);
    ok(await calls(page, '__installCalls') === 1 && await bannerVisible(page), 'E：使用者取消（AbortError）：按鈕保留，可再試');
    ok(!(await toast(page)).includes('無法'), `E：取消不當成錯誤（${await toast(page)}）`);
    await page.evaluate(() => { window.__installAbort = false; });
    await page.locator('[data-install-btn="banner"]').click();
    await settle(page);
    ok(await calls(page, '__installCalls') === 2 && (await toast(page)).includes('已安裝'), 'E：再按一次成功，提示已安裝');
    ok(!(await bannerVisible(page)), 'E：成功後橫幅消失');
    ok(errors.length === 0, `E：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== F. iPhone／iPad：步驟面板 ========================
{
    const { page, errors } = await newPage({ width: 390, height: 844 }, { initScript: setUa(IOS_UA) });
    ok(await bannerVisible(page), 'F：iPhone Safari 沒有安裝事件，仍顯示橫幅');
    const label = (await page.locator('[data-install-btn="banner"]').innerText()).trim();
    ok(label === '看步驟', `F：按鈕是「看步驟」而不是「安裝」（${label}）`);
    await page.locator('[data-install-btn="banner"]').focus();
    await page.keyboard.press('Enter');
    await settle(page);
    const dlg = page.locator('[data-install-help] [role="dialog"]');
    ok(await dlg.isVisible() && await dlg.getAttribute('aria-modal') === 'true', 'F：開啟步驟對話框（aria-modal）');
    ok(await dlg.locator('ol li').count() === 3, 'F：三個步驟');
    const txt = await dlg.innerText();
    ok(txt.includes('分享') && txt.includes('加入主畫面') && txt.includes('Safari'), 'F：步驟寫到「分享」「加入主畫面」，並提醒 LINE 內建瀏覽器要改用 Safari');
    ok(await page.evaluate(() => document.body.style.overflow === 'hidden'), 'F：背景鎖捲動');
    await axe(page, 'F iPhone 步驟面板（淺色）');
    await page.keyboard.press('Escape');
    await settle(page);
    ok(await page.locator('[data-install-help]').count() === 0, 'F：Esc 關閉');
    ok(await page.evaluate(() => document.activeElement?.getAttribute('data-install-btn') === 'banner'), 'F：關閉後焦點回到「看步驟」按鈕');
    await gotoRoute(page, 'settings');
    ok(await card(page).count() === 1 && (await page.locator('[data-install-btn="settings"]').innerText()).trim() === '看步驟', 'F：設定頁卡片也是「看步驟」');
    await page.locator('[data-install-btn="settings"]').click();
    await settle(page);
    ok(await page.locator('[data-install-help]').count() === 1, 'F：從設定頁也能打開步驟');
    await page.keyboard.press('Escape');
    ok(errors.length === 0, `F：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== G. 不該顯示的環境 ========================
for (const [name, init] of [
    ['LINE 內建瀏覽器（iOS）', setUa(LINE_UA)],
    ['iOS 已加到主畫面（navigator.standalone）', setUa(IOS_UA) + STANDALONE_NAV],
    ['display-mode: standalone（已安裝的 App 內）', STANDALONE_MM]
]) {
    const { page, errors } = await newPage({ width: 390, height: 844 }, { initScript: init });
    if (name.startsWith('display-mode')) await fire(page);   // 就算瀏覽器還給事件，已經在 App 裡就不提示
    await settle(page);
    ok(!(await bannerVisible(page)), `G：${name}：不顯示橫幅`);
    await gotoRoute(page, 'settings');
    ok(await card(page).count() === 0, `G：${name}：設定頁沒有卡片`);
    ok(errors.length === 0, `G：${name}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== H. 日文、320px、深色 ========================
{
    const { page, errors } = await newPage({ width: 320, height: 640 }, { locale: 'ja-JP', initScript: setUa(IOS_UA) });
    ok(await bannerVisible(page), 'H：日文 320px 有橫幅');
    const t = await banner(page).innerText();
    ok(t.includes('ホーム画面に追加') && t.includes('手順を見る'), `H：日文文字 ${t.replace(/\s+/g, ' ')}`);
    ok(await noOverflow(page), 'H：320px 不橫向溢出');
    const btn = await page.locator('[data-install-btn="banner"]').boundingBox();
    const x = await page.locator('[data-install-dismiss]').boundingBox();
    ok(btn.height >= 44 && x.width >= 44 && btn.x >= 0 && x.x + x.width <= 320, 'H：320px 按鈕完整在畫面內且 ≥ 44px');
    await page.locator('[data-install-btn="banner"]').click();
    await settle(page);
    const jt = await page.locator('[data-install-help]').innerText();
    ok(jt.includes('共有') && jt.includes('ホーム画面に追加') && jt.includes('Safari'), 'H：日文步驟說明');
    await page.keyboard.press('Escape');
    await gotoRoute(page, 'settings');
    ok((await card(page).innerText()).includes('アプリとしてインストール'), 'H：日文卡片標題');
    ok(await noOverflow(page), 'H：320px 設定頁不橫向溢出');
    ok(errors.length === 0, `H：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}
for (const scheme of ['light', 'dark']) {
    const { page, errors } = await newPage({ width: 390, height: 844 }, { initScript: setUa(IOS_UA) });
    await page.emulateMedia({ colorScheme: scheme });
    await settle(page);
    await axe(page, `H 編成頁（橫幅，${scheme}）`);
    await page.locator('[data-install-btn="banner"]').click();
    await axe(page, `H 步驟面板（${scheme}）`);
    await page.keyboard.press('Escape');
    await gotoRoute(page, 'settings');
    await axe(page, `H 設定頁（安裝卡片，${scheme}）`);
    ok(errors.length === 0, `H：${scheme}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

console.log(`install: pass ${counters.pass}, fail ${counters.fail}`);
await browser.close();
process.exit(counters.fail ? 1 : 0);
