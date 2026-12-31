// 設定面板的調整：等級選項文字、手機版凍結列的「條件」鈕與條件抽屜、職業選擇（基本職／上級職分頁＋職業）旁的 ⓘ（點開只顯示目前選的職業的格子配置與說明）、格子顏色與格子標籤。
import { newPage, noOverflow, SHOTS, browser, ok, counters, L, clickJob, idle, toggleConditions } from './harness.mjs';

const JA = { '戰士': '戦士', '聖騎士': 'パラディン', '魔法使': '魔法使い', '戰鬥大師': 'バトルマスター', '武術家': '武闘家', '盜賊': '盗賊', '遊俠': 'レンジャー' };
// 日文的職業膠囊（編成頁凍結列、職業面板）用縮寫；選單與其他地方一律全名
const JA_SHORT = { '聖騎士': 'パラ', '遊俠': 'レンジャ', '戰鬥大師': 'バトマス' };
const jobs = L.JOB_CATEGORIES.flatMap(c => c.jobs);
const slotsOf = (name) => jobs.find(j => j.name === name).slots.length;
const costFor = (jobName, lv) => {
    const adv = L.JOB_CATEGORIES.find(c => c.jobs.some(j => j.name === jobName)).category === '上級職';
    if (!adv) return lv * 5 + 5;
    const d = lv - 1;
    return 150 + Math.floor(d / 2) * 9 + (d % 2) * 4;
};
const openSettings = async (page, vw) => { if (vw < 1024) { await toggleConditions(page); await idle(page); } };
const closeSettings = async (page, vw) => { if (vw < 1024) { await toggleConditions(page); await idle(page); } };
const infoBtn = (page) => page.locator('[data-slot-info-toggle]');
const panel = (page) => page.locator('#slot-preview');
const visibleSlots = (page) => page.locator('[data-preview-slot]:visible').count();

// ======================== A. 等級選項沒有「依等級計算」 ========================
for (const [vw, vh, locale] of [[390, 844, 'zh-TW'], [1280, 900, 'zh-TW'], [390, 844, 'ja-JP'], [1280, 900, 'ja-JP']]) {
    const tag = `A 選項 ${vw}px ${locale}`;
    const ja = locale.startsWith('ja');
    const { page, errors } = await newPage({ width: vw, height: vh }, { locale });
    await openSettings(page, vw);
    const opts = await page.locator('#cost-level option').allInnerTexts();
    ok(opts.length === 61, `${tag}：上級職共 61 個選項（自行輸入 + Lv60~1），實際 ${opts.length}`);
    ok(opts.every(o => !/依等級|レベルで計算/.test(o)), `${tag}：選項不應再有「依等級計算」字樣 ${opts.slice(0, 3)}`);
    const word = ja ? 'コスト' : 'Cost';
    const re = new RegExp(`^Lv \\d+ : ${word} \\d+$`);
    const autos = opts.slice(1).map(o => o.trim());
    ok(autos.every(o => re.test(o)), `${tag}：自動選項格式為「Lv N : ${word} M」 ${autos.filter(o => !re.test(o)).slice(0, 3)}`);
    ok(autos[0] === `Lv 60 : ${word} 415` && autos[59] === `Lv 1 : ${word} ${costFor('聖騎士', 1)}`, `${tag}：第一個與最後一個 ${autos[0]} / ${autos[59]}`);
    ok(/自行輸入|直接入力/.test(opts[0]), `${tag}：第一個仍是自行輸入 ${opts[0]}`);
    // 換成基本職，Cost 數值跟著變，文字格式不變
    await clickJob(page, ja ? '戦士' : '戰士');
    const opts2 = (await page.locator('#cost-level option').allInnerTexts()).slice(1).map(o => o.trim());
    ok(opts2.length === 55 && opts2[0] === `Lv 55 : ${word} ${costFor('戰士', 55)}` && opts2.every(o => re.test(o)), `${tag}：基本職選項 ${opts2[0]}`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== B. 手機版：凍結列的「條件」鈕與條件抽屜（取代舊的「修改條件」摘要列） ========================
// 條件鈕放在凍結列膠囊的最右下；點開是抽屜（內容與桌面左欄的條件面板相同），改條件時後面的膠囊與結果即時更新；桌面版不顯示條件鈕
const jobChipText = async (page) => (await page.locator('[data-ref-chip="job"]').innerText()).trim();

// B0. 平板直立（600～1023px）：凍結列要上下排——條件鈕在膠囊那一列的最右，最高值在它下面一列。
// （曾經平板用左右並排：ml-auto 只靠到左半邊膠囊群的右緣，鈕就停在整條列的中間、還被擠到第二列。）
for (const [vw, vh, locale] of [[600, 900, 'zh-TW'], [768, 1024, 'zh-TW'], [810, 1080, 'zh-TW'], [1000, 800, 'zh-TW'], [1023, 800, 'zh-TW'], [768, 1024, 'ja-JP'], [1023, 800, 'ja-JP']]) {
    const tag = `B0 平板版面 ${vw}px ${locale}`;
    const { page, errors } = await newPage({ width: vw, height: vh }, { locale });
    await page.waitForSelector('[data-ref-bar]');
    const g = await page.evaluate(() => {
        const bar = document.querySelector('[data-ref-bar]');
        const outer = bar.querySelector('[role="group"]');
        const cs = getComputedStyle(outer);
        const o = outer.getBoundingClientRect();
        const rect = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; };
        return {
            innerL: o.left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth),
            innerR: o.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth),
            btn: rect(bar.querySelector('[data-open-conditions]')),
            chips: Array.from(bar.querySelectorAll('[data-ref-chip]')).map(rect),
            vals: bar.querySelector('[data-ref-values]') ? rect(bar.querySelector('[data-ref-values]')) : null
        };
    });
    ok(Math.abs(g.btn.r - g.innerR) <= 1.5, `${tag}：條件鈕貼齊凍結列最右（不是停在中間） ${Math.round(g.btn.r)} vs ${Math.round(g.innerR)}`);
    ok(g.chips.some(c => c.t < g.btn.b - 0.5 && c.b > g.btn.t + 0.5), `${tag}：條件鈕和膠囊在同一列（沒有被擠到第二列單獨一排）`);
    ok(g.vals !== null && g.vals.t >= g.btn.b - 0.5, `${tag}：最高值在條件鈕下面一列（不和膠囊並排）`);
    ok(g.vals !== null && g.vals.l <= g.innerL + 1.5, `${tag}：最高值靠左排列 ${g.vals && Math.round(g.vals.l)} vs ${Math.round(g.innerL)}`);
    ok(await noOverflow(page), `${tag}：不應橫向捲動`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

for (const [vw, vh, locale] of [[320, 700, 'zh-TW'], [360, 800, 'zh-TW'], [390, 844, 'zh-TW'], [768, 900, 'zh-TW'], [1280, 900, 'zh-TW'], [320, 700, 'ja-JP'], [390, 844, 'ja-JP']]) {
    const tag = `B 條件鈕 ${vw}px ${locale}`;
    const ja = locale.startsWith('ja');
    const costWord = ja ? 'コスト' : 'Cost';
    const desktop = vw >= 1024;
    const { page, errors } = await newPage({ width: vw, height: vh }, { locale });
    const jobName = (n) => ja ? JA[n] : n;
    const chipName = (n) => ja ? (JA_SHORT[n] || JA[n]) : n;
    await page.waitForSelector('[data-ref-bar]');
    ok(await jobChipText(page) === `${chipName('聖騎士')} · ${costWord} ${costFor('聖騎士', 60)}`, `${tag}：預設的職業膠囊「${await jobChipText(page)}」`);
    ok(await page.locator('button[aria-controls="settings-panel"]').count() === 0, `${tag}：舊的「修改條件」摘要列已移除`);
    const btn = page.locator('[data-open-conditions]');
    ok(await btn.count() === 1, `${tag}：凍結列有一顆條件鈕`);
    if (desktop) {
        ok(!(await btn.isVisible()), `${tag}：桌面版不顯示條件鈕`);
        const panel = page.locator('#settings-panel');
        ok(await panel.isVisible() && await panel.getAttribute('role') === null && await page.locator('[role="dialog"]#settings-panel').count() === 0, `${tag}：桌面版條件面板固定在左欄（不是對話框）`);
        ok(await page.locator('#cost-level').count() === 1, `${tag}：只有一份條件面板（id 不重複）`);
        ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
        await page.context().close();
        continue;
    }
    // 位置：在凍結列膠囊的最右下（和最後一排膠囊同一排、靠右；那一排放不下就單獨一排靠右），不超出畫面、不和膠囊重疊
    const geo = await page.evaluate(() => {
        const bar = document.querySelector('[data-ref-bar]');
        const b = bar.querySelector('[data-open-conditions]').getBoundingClientRect();
        const chips = Array.from(bar.querySelectorAll('[data-ref-chip]')).map(e => e.getBoundingClientRect());
        // 比對基準是整條凍結列的內側右緣（不是膠囊群的右緣：平板曾經膠囊群只佔左半邊，量那個會量不出按鈕停在中間）
        const outer = bar.querySelector('[role="group"]');
        const cs = getComputedStyle(outer);
        const o = outer.getBoundingClientRect();
        const box = { left: o.left, right: o.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth), top: o.top, bottom: o.bottom, height: o.height };
        const r = (x) => ({ l: x.left, r: x.right, t: x.top, b: x.bottom, h: x.height });
        return { btn: r(b), chips: chips.map(r), box: r(box) };
    });
    const lastBottom = Math.max(...geo.chips.map(c => c.b));
    // 同一排＝和條件鈕在垂直方向上有重疊的膠囊（那一排放不下時條件鈕會單獨一排，這時沒有同排的膠囊）
    const sameRow = geo.chips.filter(c => c.t < geo.btn.b - 0.5 && c.b > geo.btn.t + 0.5);
    ok(Math.abs(geo.btn.r - geo.box.r) <= 1.5, `${tag}：條件鈕貼齊凍結列最右 ${Math.round(geo.btn.r)} vs ${Math.round(geo.box.r)}`);
    ok(geo.btn.b >= lastBottom - 4, `${tag}：條件鈕在最下面一排 ${Math.round(geo.btn.b)} ≥ ${Math.round(lastBottom)}`);
    ok(geo.chips.every(c => c.r <= geo.btn.l + 0.5 || c.l >= geo.btn.r - 0.5 || c.b <= geo.btn.t + 0.5 || c.t >= geo.btn.b - 0.5), `${tag}：條件鈕不和膠囊重疊`);
    ok(sameRow.every(c => c.r <= geo.btn.l + 0.5), `${tag}：同一排的膠囊都在條件鈕左邊`);
    ok(geo.btn.l >= 0 && geo.btn.r <= vw + 0.5 && geo.btn.h >= 32, `${tag}：條件鈕在畫面內、高度 ${Math.round(geo.btn.h)}px`);
    ok((await btn.innerText()).trim() === (ja ? '条件' : '條件') && await btn.getAttribute('aria-haspopup') === 'dialog' && (await btn.getAttribute('aria-label')).includes(ja ? '条件' : '條件'), `${tag}：文字與無障礙名稱`);
    ok(await noOverflow(page), `${tag}：不應橫向捲動`);
    ok(await page.locator('[role="dialog"]#settings-panel').count() === 0, `${tag}：一開始抽屜是關著的`);

    // 開抽屜：對話框、標題、條件內容、背景鎖住；等級在抽屜裡以 Lv 顯示
    await btn.click();
    await idle(page);
    const dlg = page.locator('[role="dialog"]#settings-panel');
    ok(await dlg.count() === 1 && await dlg.getAttribute('aria-modal') === 'true', `${tag}：抽屜是 modal 對話框`);
    const titleId = await dlg.getAttribute('aria-labelledby');
    ok(titleId === 'conditions-title' && (await page.locator('#conditions-title').innerText()).trim().length > 0, `${tag}：抽屜有標題並用 aria-labelledby 指到`);
    ok(await dlg.locator('[data-job-picker="set"]').count() === 1 && await dlg.locator('#sort-by').count() === 1 && await dlg.locator('#cost-level').count() === 1, `${tag}：抽屜裡有職業、排序、Cost`);
    ok(await dlg.locator('#effects-label').count() === 1, `${tag}：抽屜裡有特殊效果選擇`);
    ok((await dlg.locator('button', { hasText: ja ? 'リセット' : '重置設定' }).count()) === 1, `${tag}：抽屜裡有「${ja ? 'リセット' : '重置設定'}」`);
    ok(await page.locator('[data-conditions-done]').isVisible(), `${tag}：底部有關閉並回到結果的按鈕`);
    ok(await page.evaluate(() => document.body.style.overflow === 'hidden'), `${tag}：背景捲動鎖住`);
    ok(await noOverflow(page), `${tag}：抽屜開著也不應橫向捲動`);
    const dbb = await dlg.boundingBox();
    ok(dbb.x >= 0 && dbb.x + dbb.width <= vw + 1 && dbb.y >= 0 && dbb.y + dbb.height <= vh + 1, `${tag}：抽屜在畫面內 ${Math.round(dbb.width)}×${Math.round(dbb.height)}`);
    ok(await page.evaluate(() => !document.querySelector('[data-ref-chip="fx"]')), `${tag}：還沒有特殊效果，就沒有特殊效果膠囊`);

    // 改等級：抽屜開著時，後面的凍結列膠囊即時更新
    await page.locator('#cost-level').selectOption('40');
    await idle(page);
    ok(await jobChipText(page) === `${chipName('聖騎士')} · ${costWord} ${costFor('聖騎士', 40)}`, `${tag}：Lv 40 → 膠囊即時變成「${await jobChipText(page)}」`);
    // 關閉：按底部按鈕 → 抽屜消失、焦點回到條件鈕、背景捲動解鎖
    await page.locator('[data-conditions-done]').click();
    await idle(page);
    ok(await page.locator('[role="dialog"]#settings-panel').count() === 0, `${tag}：按底部按鈕後抽屜關閉`);
    ok(await page.evaluate(() => document.activeElement && document.activeElement.hasAttribute('data-open-conditions') || document.body.style.overflow !== 'hidden'), `${tag}：關閉後背景捲動解鎖`);
    ok(await page.evaluate(() => document.body.style.overflow !== 'hidden'), `${tag}：body 不再被鎖住`);

    // 抽屜裡跳出的提示（例如換成格數較少的職業、特殊效果被調整）要顯示在抽屜上面，不能被抽屜蓋住
    if (vw === 390 && !ja) {
        await btn.click();
        await idle(page);
        await page.locator('button[aria-controls="effects-panel"]').click();
        await idle(page);
        await page.locator('#effects-panel input').first().fill('物理');
        await idle(page);
        const chips = page.locator('#fx-panel button');
        for (let i = 1; i <= 4; i++) { await chips.nth(i).click(); await page.waitForTimeout(150); } // 4 個特殊效果＝聖騎士 4 格全滿
        ok(/已選 4 項/.test(await page.locator('#effects-panel').innerText()), `${tag}：選了 4 個特殊效果`);
        await clickJob(page, '戰士'); // 3 格：多的特殊效果被調整，會跳出提示
        await page.waitForTimeout(200);
        const toast = page.locator('[data-toast-text]');
        ok(await toast.count() === 1 && await toast.isVisible(), `${tag}：換成格數較少的職業時有提示`);
        const onTop = await page.evaluate(() => {
            const t = document.querySelector('[data-toast-text]');
            if (!t) return false;
            const r = t.getBoundingClientRect();
            const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            return !!e && (e === t || t.contains(e) || e.contains(t));
        });
        ok(onTop, `${tag}：提示在抽屜上面（沒有被蓋住）`);
        await clickJob(page, '聖騎士');
        const clear = page.locator('#effects-panel').getByRole('button', { name: /全部清除/ });
        if (await clear.count() > 0) await clear.click();
        await idle(page);
        await closeSettings(page, vw);
        ok(await page.locator('[data-ref-chip="fx"]').count() === 0, `${tag}：清除後沒有特殊效果膠囊`);
        ok(await jobChipText(page) === `聖騎士 · Cost ${costFor('聖騎士', 40)}`, `${tag}：職業回到聖騎士「${await jobChipText(page)}」`);
    }
    // 自行輸入：膠囊改顯示輸入的 Cost
    await openSettings(page, vw);
    await page.locator('#cost-level').selectOption('manual');
    await page.locator('#cost-manual').fill('180');
    await closeSettings(page, vw);
    ok(await jobChipText(page) === `${chipName('聖騎士')} · ${costWord} 180`, `${tag}：自行輸入 → 「${await jobChipText(page)}」`);
    // 換職業（基本職）+ 回到依等級
    await openSettings(page, vw);
    await clickJob(page, jobName('戰士'));
    await page.locator('#cost-level').selectOption('12');
    await closeSettings(page, vw);
    ok(await jobChipText(page) === `${chipName('戰士')} · ${costWord} ${costFor('戰士', 12)}`, `${tag}：換職業且回到依等級 → 「${await jobChipText(page)}」`);
    // Esc 也能關；再開一次，等級選單顯示的是 Lv 12
    await btn.click();
    await idle(page);
    ok((await page.locator('#cost-level').inputValue()) === '12', `${tag}：抽屜裡等級選單是 Lv 12`);
    await page.keyboard.press('Escape');
    await idle(page);
    ok(await page.locator('[role="dialog"]#settings-panel').count() === 0, `${tag}：Esc 關閉抽屜`);
    // 重新載入：還原的職業與等級
    await page.reload();
    await page.waitForSelector('[data-portrait-strip]');
    ok(await jobChipText(page) === `${chipName('戰士')} · ${costWord} ${costFor('戰士', 12)}`, `${tag}：重新載入後仍是「${await jobChipText(page)}」`);
    ok(await noOverflow(page), `${tag}：重新載入後不應橫向捲動`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== C. 職業分類標題旁的 ⓘ：點開只顯示「目前選的職業」的格子配置與說明 ========================
const ALL_JOBS = [['戰士', 0], ['魔法使', 0], ['僧侶', 0], ['武術家', 0], ['盜賊', 0], ['聖騎士', 1], ['賢者', 1], ['遊俠', 1], ['戰鬥大師', 1]];
const bgOf = (loc) => loc.evaluate(e => { const cs = getComputedStyle(e); return cs.backgroundColor + '|' + cs.backgroundImage; });
// 預覽格子與結果配置圖上同一格的顏色標籤，背景必須完全相同（色階一致）
const resultsFor = (page, name, ja) => page.waitForFunction(([n, word]) => Array.from(document.querySelectorAll('[data-ref-chip="job"]')).some(e => new RegExp(`^${n} · ${word} \\d+$`).test(e.textContent.trim())), [name, ja ? 'コスト' : 'Cost']);
const previewMatchesStrip = async (page, slots) => {
    const strip = page.locator('article').first().locator('[data-portrait-slot]');
    const bad = [];
    for (let i = 0; i < slots.length; i++) {
        const a = await bgOf(page.locator(`[data-preview-slot="${i}"]`));
        const b = await bgOf(strip.nth(i).locator('> span').first());
        if (a !== b) bad.push(`${i}: ${a} ≠ ${b}`);
    }
    return bad;
};
for (const [vw, vh, locale] of [[320, 700, 'zh-TW'], [390, 844, 'zh-TW'], [768, 900, 'zh-TW'], [1280, 900, 'zh-TW'], [320, 700, 'ja-JP'], [390, 844, 'ja-JP'], [1280, 900, 'ja-JP']]) {
    const tag = `C ⓘ ${vw}px ${locale}`;
    const ja = locale.startsWith('ja');
    const jobName = (n) => ja ? JA[n] || n : n;
    const chipOf = (n) => ja ? (JA_SHORT[n] || JA[n] || n) : n;
    const infoLabelOf = (n) => ja ? `「${jobName(n)}」の枠構成と説明` : `「${n}」的格子配置與說明`;
    const { page, errors } = await newPage({ width: vw, height: vh }, { locale });
    await openSettings(page, vw);

    // 預設：職業選擇是兩個分頁（基本職／上級職，沒有格數文字），分頁右側一個 ⓘ，收合，沒有任何格子配置，也沒有舊的「展開」列
    const picker = page.locator('[data-job-picker="set"]');
    ok(await page.locator('[data-slot-info-toggle]').count() === 1, `${tag}：職業分頁旁只有一個 ⓘ`);
    ok(await page.locator('[data-slot-preview-toggle]').count() === 0, `${tag}：舊的「格子配置 展開」列應已移除`);
    ok(await page.locator('[data-preview-slot]').count() === 0 && await panel(page).count() === 0, `${tag}：預設沒有任何格子配置`);
    {
        const tabs = picker.getByRole('tab');
        const names = await tabs.allInnerTexts();
        ok(await tabs.count() === 2 && names.join('|') === (ja ? '基本職|上級職' : '基本職|上級職'), `${tag}：兩個分頁「${names.join('|')}」，不含格數`);
        ok(await picker.getByRole('tab', { selected: true }).innerText() === '上級職', `${tag}：預設分頁是目前職業（聖騎士）所在的上級職`);
        const jobsShown = await picker.getByRole('tabpanel').getByRole('button').allInnerTexts();
        ok(jobsShown.length === 4 && jobsShown.map(x => x.trim()).join('|') === ['聖騎士', '賢者', '遊俠', '戰鬥大師'].map(jobName).join('|'), `${tag}：上級職分頁列出 4 個職業 ${jobsShown}`);
        ok(await page.locator('[id^="job-category-"]').count() === 0, `${tag}：舊的分類標題（含格數）已移除`);
        const b = infoBtn(page);
        ok(await b.getAttribute('aria-expanded') === 'false' && await b.getAttribute('aria-controls') === 'slot-preview', `${tag}：ⓘ 預設收合、aria-controls`);
        ok(await b.getAttribute('aria-label') === infoLabelOf('聖騎士'), `${tag}：ⓘ 的名稱「${await b.getAttribute('aria-label')}」`);
        ok(await b.locator('svg').count() === 1 && await b.locator('svg').getAttribute('aria-hidden') === 'true', `${tag}：ⓘ 圖示對輔助科技隱藏`);
        // 位置：與分頁同一列、在分頁右側
        const tb = await picker.getByRole('tablist').boundingBox();
        const bb = await b.boundingBox();
        ok(bb.x >= tb.x + tb.width - 1 && bb.y + bb.height / 2 > tb.y && bb.y + bb.height / 2 < tb.y + tb.height, `${tag}：ⓘ 應在分頁右側同一列`);
        ok(bb.width >= 32 && bb.height >= 32 && bb.x + bb.width <= vw, `${tag}：ⓘ 夠大且在畫面內 ${Math.round(bb.width)}x${Math.round(bb.height)}`);
    }
    if (vw === 390 && !ja) await page.screenshot({ path: SHOTS + 'info_closed_390.png' });

    // 點 ⓘ（目前選的是上級職聖騎士）：只出現聖騎士的配置，區塊在職業按鈕列之下
    await infoBtn(page).click();
    ok(await infoBtn(page).getAttribute('aria-expanded') === 'true', `${tag}：ⓘ 展開`);
    ok(await panel(page).count() === 1 && await panel(page).isVisible(), `${tag}：只有一個區塊`);
    ok(await panel(page).locator('[data-slot-job]').count() === 1 && await panel(page).locator('[data-slot-job]').getAttribute('data-slot-job') === '聖騎士', `${tag}：只列出目前選的職業`);
    const ptext = await panel(page).innerText();
    ok(ptext.includes(infoLabelOf('聖騎士')), `${tag}：標題是「${infoLabelOf('聖騎士')}」`);
    for (const other of ['賢者', '遊俠', '戰鬥大師', '戰士', '魔法使', '僧侶', '武術家', '盜賊']) ok(!ptext.includes(jobName(other)), `${tag}：不應出現其他職業 ${other}`);
    ok(await panel(page).locator('[data-preview-slot]').count() === 4 && await panel(page).locator('[data-star-slot="true"]').count() === 1, `${tag}：聖騎士 4 格、1 個 ★ 格`);
    ok(/1\.2/.test(ptext) && /★/.test(ptext) && (ja ? /虹色枠/.test(ptext) : /彩色格/.test(ptext)), `${tag}：區塊內含說明文字`);
    {
        const lastChip = await picker.getByRole('button', { name: jobName('戰鬥大師'), exact: true }).boundingBox();
        const pb = await panel(page).boundingBox();
        ok(pb.y >= lastChip.y + lastChip.height - 1 && pb.x >= 0 && pb.x + pb.width <= vw + 1, `${tag}：區塊在上級職按鈕之下且在畫面內`);
        // 切到基本職分頁：職業按鈕換成基本職，選到的仍是聖騎士，區塊仍顯示聖騎士（標題寫明職業），位置在基本職按鈕之下
        await picker.getByRole('tab', { name: '基本職', exact: true }).click();
        const basics = await picker.getByRole('tabpanel').getByRole('button').allInnerTexts();
        ok(basics.map(x => x.trim()).join('|') === ['戰士', '魔法使', '僧侶', '武術家', '盜賊'].map(jobName).join('|'), `${tag}：基本職分頁列出 5 個職業 ${basics}`);
        ok(await panel(page).count() === 1 && (await panel(page).innerText()).includes(infoLabelOf('聖騎士')), `${tag}：換分頁不改變選到的職業與區塊`);
        const lastBasic = await picker.getByRole('button', { name: jobName('盜賊'), exact: true }).boundingBox();
        const pb2 = await panel(page).boundingBox();
        ok(pb2.y >= lastBasic.y + lastBasic.height - 1, `${tag}：基本職分頁時區塊在基本職按鈕之下`);
        await picker.getByRole('tab', { name: '上級職', exact: true }).click();
    }
    ok(await noOverflow(page), `${tag}：展開後不應橫向捲動`);
    ok((await previewMatchesStrip(page, jobs.find(j => j.name === '聖騎士').slots)).length === 0, `${tag}：聖騎士預覽格的顏色與結果配置圖一致`);
    if (vw === 390 && !ja) await page.screenshot({ path: SHOTS + 'info_open_390.png' });

    // 再點一次收合
    await infoBtn(page).click();
    ok(await panel(page).count() === 0 && await infoBtn(page).getAttribute('aria-expanded') === 'false', `${tag}：再點 ⓘ 收合`);
    await infoBtn(page).click();

    // 逐一切換 9 個職業（展開狀態保留）：只顯示該職業、區塊跟著它所屬的分類、顏色與結果配置圖一致、文字無底框
    for (const [name, cat] of ALL_JOBS) {
        const t2 = `${tag} ${name}`;
        await clickJob(page, jobName(name));
        await resultsFor(page, chipOf(name), ja);
        // 日文膠囊是縮寫時，無障礙名稱要含全名（語音操控說全名也點得到）；繁中不縮，沒有另外的名稱
        const chipEl = page.locator('[data-ref-chip="job"]').first();
        const chipAria = await chipEl.getAttribute('aria-label');
        const accJob = ja && JA_SHORT[name] ? (JA[name].includes(JA_SHORT[name]) ? JA[name] : `${JA[name]}／${JA_SHORT[name]}`) : null;
        ok(accJob ? (chipAria || '').startsWith(`${accJob} · コスト`) && chipAria.includes(JA_SHORT[name]) : chipAria === null, `${t2}：職業膠囊的無障礙名稱（${chipAria}）含全名與看得到的縮寫`);
        await idle(page);
        ok(await panel(page).count() === 1 && await infoBtn(page).getAttribute('aria-expanded') === 'true', `${t2}：換職業後仍展開`);
        const jobRows = panel(page).locator('[data-slot-job]');
        ok(await jobRows.count() === 1 && await jobRows.getAttribute('data-slot-job') === name, `${t2}：只顯示 ${name}`);
        ok((await panel(page).innerText()).includes(infoLabelOf(name)), `${t2}：標題換成「${infoLabelOf(name)}」`);
        const n = slotsOf(name);
        ok(await panel(page).locator('[data-preview-slot]').count() === n && await panel(page).locator('[data-star-slot="true"]').count() === 1, `${t2}：${n} 格、1 個 ★`);
        // 分頁跟著選到的職業所屬的類別；區塊在職業按鈕列之下
        ok(await picker.getByRole('tab', { selected: true }).innerText() === (cat === 0 ? '基本職' : '上級職'), `${t2}：分頁跟著職業換到${cat === 0 ? '基本職' : '上級職'}`);
        const rowBox = await picker.getByRole('tabpanel').boundingBox();
        const pb = await panel(page).boundingBox();
        ok(pb.y >= rowBox.y + rowBox.height - 1, `${t2}：區塊在職業按鈕列之下`);
        const bad = await previewMatchesStrip(page, jobs.find(j => j.name === name).slots);
        ok(bad.length === 0, `${t2}：預覽格的顏色要與結果配置圖相同（同一色階）${bad}`);
        const labels = await panel(page).locator('[data-preview-slot] > span:not(.absolute)').evaluateAll(els => els.map(e => ({ bg: getComputedStyle(e).backgroundColor, cls: e.className })));
        ok(labels.length > 0 && labels.every(l => l.bg === 'rgba(0, 0, 0, 0)'), `${t2}：格子文字不可有底框 ${JSON.stringify(labels.filter(l => l.bg !== 'rgba(0, 0, 0, 0)').slice(0, 2))}`);
        ok(await noOverflow(page), `${t2}：不應橫向捲動`);
        const sb = await panel(page).locator('[data-preview-slot]').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [r.left, r.right]; }));
        ok(sb.every(([l, r]) => l >= 0 && r <= vw), `${t2}：格子都在畫面內`);
        if (vw === 390 && !ja && name === '武術家') await page.screenshot({ path: SHOTS + 'info_open_base_390.png' });
    }
    // 基本職與上級職的單色／混色色階一致：基本職的單色格不可比上級職的混色更深（背景色用同一組 500 色階）
    await clickJob(page, jobName('武術家'));
    const red = await bgOf(page.locator('[data-preview-slot="1"]'));
    await clickJob(page, jobName('遊俠'));
    const mix = await bgOf(page.locator('[data-preview-slot="1"]'));
    ok(red.startsWith('oklch(') || red.startsWith('rgb(') || red.startsWith('color('), `${tag}：紅色格背景 ${red}`);
    ok(mix.includes('linear-gradient') && mix.includes(red.split('|')[0]), `${tag}：遊俠的紅/藍格漸層用的紅色與武術家的紅色格相同（紅色：${red}；混色：${mix}）`);

    // 鍵盤：Enter / Space 開關
    await infoBtn(page).focus();
    await page.keyboard.press('Enter');
    ok(await panel(page).count() === 0, `${tag}：Enter 收合`);
    await page.keyboard.press('Space');
    ok(await panel(page).count() === 1, `${tag}：Space 展開`);
    await page.keyboard.press('Enter');
    ok(await page.locator('[data-preview-slot]').count() === 0, `${tag}：再收合後沒有格子`);
    ok(await page.locator('article').count() === 10, `${tag}：展開收合不影響結果（仍是 10 組）`);
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== D. 展開狀態不進本機紀錄，重新載入又是收合 ========================
{
    const { page, errors } = await newPage({ width: 1280, height: 900 });
    await infoBtn(page).click();
    ok(await visibleSlots(page) === slotsOf('聖騎士'), `D：先展開，顯示聖騎士 ${slotsOf('聖騎士')} 格`);
    const s = await page.evaluate(() => localStorage.getItem('dqsg-memory-simulator:settings-v1'));
    ok(s && !/slot|preview|layout|info/i.test(s), `D：本機紀錄不含格子配置狀態 ${s}`);
    await page.reload();
    await page.waitForSelector('[data-portrait-strip]');
    ok(await visibleSlots(page) === 0 && await infoBtn(page).getAttribute('aria-expanded') === 'false', 'D：重新載入後回到收合');
    ok(errors.length === 0, `D：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== E. 桌面版設定欄：收合時整體較短 ========================
{
    const { page } = await newPage({ width: 1280, height: 900 });
    const h0 = (await page.locator('#settings-panel').boundingBox()).height;
    await infoBtn(page).click();
    const h1 = (await page.locator('#settings-panel').boundingBox()).height;
    ok(h1 > h0 + 100, `E：收合時設定面板較短 ${Math.round(h0)} < ${Math.round(h1)}`);
    await page.screenshot({ path: SHOTS + 'info_open_1280.png' });
    await page.context().close();
}

console.log(`settings_ui: pass ${counters.pass}, fail ${counters.fail}`);
await browser.close();
process.exit(counters.fail ? 1 : 0);
