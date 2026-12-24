// 結果卡片標示「符合哪個特殊效果條件」的瀏覽器測試：簡潔模式的頭像下方標籤、展開卡片裡被強調的效果。
import { newPage, noOverflow, SHOTS, browser, ok, counters, L, idle, toggleConditions } from './harness.mjs';
import { realMemories } from './load.mjs';

const { memories } = realMemories();
const byId = new Map(memories.map(m => [m.id, m]));
const JOB = L.DEFAULT_JOB.name;
const catalog = L.buildEffectCatalog(memories);
const FIRE = '炎属性物理ダメージ', ICE = '氷属性物理ダメージ';

const openSettings = async (page, vw) => {
    if (vw < 1024) { await toggleConditions(page); await idle(page); }
};
const openEffects = async (page, vw) => {
    await openSettings(page, vw);
    if (!(await page.locator('#effects-panel').isVisible().catch(() => false))) await page.click('button[aria-controls="effects-panel"]');
    await page.waitForSelector('#effects-panel');
    await idle(page);
};
const closeSettings = async (page, vw) => {
    if (vw >= 1024) await page.getByRole('button', { name: /完成|完了/ }).click();
    else { await toggleConditions(page); await idle(page); }
    await idle(page);
};
// 在特殊效果選單搜尋並選取一個條件；回傳選到的 kind（以選取後出現的標籤判斷）
const pickEffect = async (page, search, labelRe) => {
    const input = page.locator('#effects-panel input').first();
    await input.fill(search);
    await idle(page);
    await page.locator('#effects-panel button').filter({ hasText: labelRe }).first().click();
    await idle(page);
};
// 目前畫面上每張卡片、每格的頭像 → 實際標出的條件種類
const readMarks = (page) => page.evaluate(() => Array.from(document.querySelectorAll('article')).map(art =>
    Array.from(art.querySelectorAll('[data-portrait-slot]')).map(li => {
        const btn = li.querySelector('[data-portrait-exclude]');
        const chips = Array.from(li.querySelectorAll('[data-req-chip]'));
        const liBox = li.getBoundingClientRect();
        return {
            id: btn ? Number(btn.dataset.portraitExclude) : null,
            kinds: chips.map(c => c.dataset.reqChip),
            texts: chips.map(c => Array.from(c.querySelectorAll(':scope > [aria-hidden="true"]')).map(e => e.textContent).join('').replace(/\s+/g, '')),
            sr: chips.map(c => c.querySelector('.sr-only').textContent),
            inside: chips.every(c => { const r = c.getBoundingClientRect(); return r.left >= liBox.left - 1 && r.right <= liBox.right + 1; })
        };
    })));

const expectedKinds = (id, reqs) => reqs.filter(r => L.memoryMeetsRequirement(byId.get(id), r, JOB)).map(r => r.kind);

const checkMarks = async (page, reqs, tag) => {
    const cards = await readMarks(page);
    ok(cards.length >= 1, `${tag}：應有結果卡片`);
    let marked = 0, slots = 0;
    cards.forEach((slotsOfCard, ci) => slotsOfCard.forEach((s, si) => {
        if (s.id === null) return;
        slots++;
        const exp = expectedKinds(s.id, reqs);
        const got = s.kinds;
        const same = exp.length === got.length && exp.every(k => got.includes(k));
        ok(same, `${tag} #${ci + 1} 第 ${si + 1} 格（${byId.get(s.id).cName}）：應標 [${exp}]，實際 [${got}]`);
        ok(s.inside, `${tag} #${ci + 1} 第 ${si + 1} 格：標籤不應超出該格寬度`);
        if (got.length) marked++;
    }));
    return { marked, slots };
};

// ======================== A. 沒有條件：完全不出現標籤 ========================
for (const [vw, vh] of [[390, 844], [1280, 900]]) {
    const { page, errors } = await newPage({ width: vw, height: vh });
    ok(await page.locator('[data-req-chip]').count() === 0, `${vw}px 無條件：不應有任何標籤`);
    ok(await page.locator('[data-fx-matched]').count() === 0, `${vw}px 無條件：不應有被強調的效果`);
    ok(errors.length === 0, `${vw}px 無條件：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== B. 一個條件／兩個條件，三種寬度，兩種語言 ========================
const CASES = [
    { vw: 320, vh: 700, locale: 'zh-TW' }, { vw: 390, vh: 844, locale: 'zh-TW' },
    { vw: 768, vh: 900, locale: 'zh-TW' }, { vw: 1280, vh: 900, locale: 'zh-TW' },
    { vw: 390, vh: 844, locale: 'ja-JP' }
];
for (const { vw, vh, locale } of CASES) {
    const tag = `${vw}px ${locale}`;
    const ja = locale === 'ja-JP';
    const { page, errors } = await newPage({ width: vw, height: vh }, { locale });
    await openEffects(page, vw);

    ok(catalog.byKind.has(FIRE) && catalog.byKind.has(ICE), `${tag}：資料中應有炎／氷屬性物理傷害`);

    // 條件 1：炎屬性物理傷害
    await pickEffect(page, ja ? '物理' : '物理', ja ? /炎属性物理ダメージ/ : /火屬性物理傷害/);
    await closeSettings(page, vw);
    const reqs1 = [{ kind: FIRE, thr: 0, min: 1 }];
    const r1 = await checkMarks(page, reqs1, `${tag} 單一條件`);
    ok(r1.marked > 0 && r1.marked < r1.slots, `${tag} 單一條件：應有部分（非全部、非零）頭像被標示：${r1.marked}/${r1.slots}`);
    ok(await noOverflow(page), `${tag} 單一條件：不應橫向捲動`);
    // 標籤文字：簡短（不含屬性字）、含數值；螢幕閱讀器文字含完整條件
    const marks1 = (await readMarks(page)).flat().filter(s => s.kinds.length);
    ok(marks1.every(s => (ja ? /物理ダメージ/ : /物理傷害/).test(s.texts[0]) && /\+\d+%$/.test(s.texts[0])), `${tag}：標籤應為「物理…+N%」：${marks1[0] && marks1[0].texts}`);
    ok(marks1.every(s => s.sr[0].startsWith(ja ? '条件に一致：' : '符合條件：') && /炎|火/.test(s.sr[0])), `${tag}：螢幕閱讀器文字：${marks1[0] && marks1[0].sr}`);

    // 條件 2：再加氷屬性物理傷害（兩個條件，同一張可能兩個都符合）
    await openEffects(page, vw);
    await pickEffect(page, '物理', ja ? /氷属性物理ダメージ/ : /冰屬性物理傷害/);
    await closeSettings(page, vw);
    const reqs2 = [...reqs1, { kind: ICE, thr: 0, min: 1 }];
    const r2 = await checkMarks(page, reqs2, `${tag} 兩個條件`);
    ok(r2.marked >= r1.marked, `${tag}：多一個條件，被標示的頭像不應變少（${r1.marked} → ${r2.marked}）`);
    ok(await noOverflow(page), `${tag} 兩個條件：不應橫向捲動`);
    if (vw === 390 && !ja) await (await page.locator('article').first()).screenshot({ path: SHOTS + 'fx_marks_two.png' });
    ok(errors.length === 0, `${tag}：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== C. 數值門檻：只標示達門檻的效果 ========================
{
    const vw = 1280;
    const { page, errors } = await newPage({ width: vw, height: 900 });
    const item = catalog.byKind.get(FIRE); // 數值檔位 3／5／10
    ok(item.values.length >= 3, '炎屬性物理傷害應有多個數值檔位');
    await openEffects(page, vw);
    await pickEffect(page, '物理', /火屬性物理傷害/);
    const strip = page.locator('[role="group"][aria-label="數值門檻"]');
    await strip.waitFor();
    const top = item.values[item.values.length - 1];
    await strip.getByRole('button', { name: `≥ ${top}%`, exact: true }).click();
    await closeSettings(page, vw);
    await checkMarks(page, [{ kind: item.kind, thr: top, min: 1 }], `門檻 ≥${top}%`);
    const shown = (await readMarks(page)).flat().filter(s => s.kinds.length).map(s => s.texts[0]);
    ok(shown.every(x => x.endsWith(`+${top}%`) || Number(/\+(\d+)%/.exec(x)[1]) >= top), `門檻 ≥${top}%：標籤數值都應 ≥ ${top}：${shown}`);
    ok(errors.length === 0, `門檻：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

// ======================== D. 展開的卡片：被條件選中的那條效果有強調 ========================
{
    const vw = 1280;
    const { page, errors } = await newPage({ width: vw, height: 900 });
    await openEffects(page, vw);
    await pickEffect(page, '物理', /火屬性物理傷害/);
    await pickEffect(page, '物理', /冰屬性物理傷害/);
    await closeSettings(page, vw);
    const reqs = [{ kind: FIRE, thr: 0, min: 1 }, { kind: ICE, thr: 0, min: 1 }];
    await page.locator('[data-view-mode="top3"]').click();
    await idle(page);
    const expanded = page.locator('article[data-card-expanded="true"]');
    ok(await expanded.count() === 3, `前 3 組應展開，實際 ${await expanded.count()}`);
    // 每張展開的記憶體資訊格：被強調的效果文字集合 = 引擎判斷的集合
    const cells = await page.evaluate(() => Array.from(document.querySelectorAll('article[data-card-expanded="true"]')).flatMap(art =>
        Array.from(art.querySelectorAll('[data-slot-index]:not([data-slot-compact])')).map(c => {
            const btn = art.querySelector(`[data-portrait-slot="${c.dataset.slotIndex}"] [data-portrait-exclude]`);
            return {
                id: btn ? Number(btn.dataset.portraitExclude) : null,
                marked: Array.from(c.querySelectorAll('[data-fx-matched="true"]')).map(e => e.textContent.replace(/^✓\s*/, '').replace(/符合條件.*$/, '').replace(/\s+/g, ''))
            };
        })));
    ok(cells.length >= 4, `展開後應有完整資訊的記憶體格：${cells.length}`);
    let withMarks = 0;
    for (const c of cells) {
        const mem = byId.get(c.id);
        if (!mem) { ok(false, `找不到對應記憶體 id=${c.id}`); continue; }
        const exp = new Set(reqs.map(r => L.findMatchingEffect(mem, r, JOB)).filter(Boolean).map(f => f.text.replace(/\s+/g, '')));
        const got = new Set(c.marked);
        ok(got.size === exp.size && [...exp].every(x => [...got].some(g => g.includes(x) || x.includes(g))),
            `${mem.cName}：被強調的效果應為 [${[...exp]}]，實際 [${[...got]}]`);
        if (got.size) withMarks++;
    }
    ok(withMarks > 0, '展開卡片中至少要有一張記憶體有被強調的效果');
    ok(errors.length === 0, `展開：頁面錯誤 ${errors.join('|')}`);
    await page.context().close();
}

console.log(`fx_marks: pass ${counters.pass}, fail ${counters.fail}`);
await browser.close();
process.exit(counters.fail ? 1 : 0);
