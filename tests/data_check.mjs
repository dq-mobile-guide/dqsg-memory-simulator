// 新資料檢查：換上最新的試算表快照（tests/real.csv）與新頭像（memory-icons/）後跑這支，確認資料本身沒問題、頭像齊全、新資料載得進頁面。
// 其他測試套件用的是凍結的 tests/fixture.csv，所以換 CSV 不必改它們；只有想把新資料納入回歸測試時，才把 real.csv 複製成 fixture.csv（並更新受影響的預期值）。
//
//   換資料的步驟：  cp 新的.csv tests/real.csv  →  把新頭像放進 memory-icons/  →  npm run build  →  node tests/data_check.mjs（或 npm run test:area -- data）
import fs from 'node:fs';
import { newPage, browser, ok, counters, L, ROOT } from './harness.mjs';
import { facetValueZh } from '../src/logic/owned-view.js';

const realCsv = fs.readFileSync(ROOT + 'tests/real.csv', 'utf8');
const ICONS = ROOT + 'memory-icons/';
// 遊戲裡灰階預留、沒有截圖的編號（有了截圖就從這裡拿掉；測試會提醒）
const PLACEHOLDERS = ['E-038', 'E-039', 'E-040', 'E-041'];
const COLORS = ['黃色', '藍色', '紅色', '綠色', '紫色'];   // 程式內部的顏色名（試算表的 黃／青／赤／綠／紫 讀進來後會統一成這些）
const RARITIES = ['よくみかける', 'めずらしい', '超めずらしい'];
const notes = [];

// ======================== 1. 資料本身 ========================
const rows = L.parseCSV(realCsv);
const { memories, issues } = L.buildMemoriesFromCSV(rows);
ok(issues.length === 0, '資料異常：' + JSON.stringify(issues));
ok(memories.length >= 130, `記憶體筆數 ${memories.length}`);
ok(memories.every(m => m.no !== ''), '每筆都要有 No：' + memories.filter(m => m.no === '').map(m => m.jpName));
ok(new Set(memories.map(m => m.no)).size === memories.length, 'No 不可重複：' + memories.map(m => m.no).filter((n, i, a) => a.indexOf(n) !== i));
ok(memories.every(m => COLORS.includes(m.color)), '顏色要能辨識成 ' + COLORS + '：' + memories.filter(m => !COLORS.includes(m.color)).map(m => `${m.no}=${m.color}`));
ok(memories.every(m => m.cost > 0 && ['hp', 'atk', 'matk', 'heal', 'def', 'mdef', 'dex'].every(k => Number.isFinite(m[k]) && m[k] >= 0)), '數值要是非負數字、Cost 要大於 0');
// 編號格式：主線 001…、活動 E-001…，且各自連續（中間不跳號，漏列時會馬上看出來）
const mainNos = memories.filter(m => /^\d+$/.test(m.no)).map(m => Number(m.no));
const eventNos = memories.filter(m => /^E-\d+$/.test(m.no)).map(m => Number(m.no.slice(2)));
ok(mainNos.length + eventNos.length === memories.length, '編號只能是 001… 或 E-001… 的格式');
const gaps = (a) => { const s = [...a].sort((x, y) => x - y); return s.filter((v, i) => v !== i + 1); };
ok(gaps(mainNos).length === 0, '主線編號應從 001 連續：' + gaps(mainNos));
ok(gaps(eventNos).length === 0, '活動編號應從 E-001 連續：' + gaps(eventNos));
// 稀有度、系統：新值提醒（不算失敗）
const col = (name) => { const i = rows[0].findIndex(h => h.trim().toLowerCase() === name); return i === -1 ? [] : [...new Set(rows.slice(1).map(r => String(r[i] ?? '').trim()).filter(Boolean))]; };
const rare = col('rarity');
ok(rare.every(v => RARITIES.includes(v)), '稀有度有不認得的值：' + rare.filter(v => !RARITIES.includes(v)) + '（要在 owned-view.js 的 RARITY_ZH 與排序補上）');
// 只有含假名（日文專用字）而沒翻成中文的才提醒；純漢字的（怪人系、鳥系…）日文與中文寫法相同
const untranslated = col('system').filter(v => !/[?？]/.test(v) && /[\u3040-\u30ff]/.test(v) && facetValueZh('System', v) === v);
if (untranslated.length) notes.push('這些「系統」值沒有中文翻譯，繁中介面會顯示日文原文：' + untranslated.join('、'));

// ======================== 2. 頭像 ========================
const files = fs.readdirSync(ICONS).filter(f => f.endsWith('.webp')).map(f => f.replace(/\.webp$/, ''));
const hasIcon = new Set(files);
const missing = memories.filter(m => !hasIcon.has(m.no) && !PLACEHOLDERS.includes(m.no)).map(m => m.no);
ok(missing.length === 0, '缺頭像：' + missing + '（若是遊戲裡的灰階預留列，請加進 data_check.mjs 的 PLACEHOLDERS）');
const stale = PLACEHOLDERS.filter(n => hasIcon.has(n));
ok(stale.length === 0, '這些預留編號已經有頭像了，請從 PLACEHOLDERS 拿掉：' + stale);
// 頭像檔可以比資料先到：試算表裡只有 No 的預留列（資料尚未填入）也算有對應
const sheetNos = new Set(rows.map(r => String(r[0] ?? '').trim()));
const orphan = files.filter(f => !memories.some(m => m.no === f) && !sheetNos.has(f));
ok(orphan.length === 0, '每個頭像檔都要對應到試算表的一列，找不到：' + orphan);
// 規格：288×288、含透明度的 WEBP（VP8X 標頭）、大小合理
const bad = [];
for (const f of files) {
    const b = fs.readFileSync(ICONS + f + '.webp');
    const riff = b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP';
    const ext = riff && b.toString('latin1', 12, 16) === 'VP8X';
    const w = ext ? 1 + (b[24] | (b[25] << 8) | (b[26] << 16)) : 0;
    const h = ext ? 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) : 0;
    const alpha = ext && (b[20] & 0x10) !== 0;
    if (!(riff && ext && w === 288 && h === 288 && alpha && b.length > 5000 && b.length < 60000)) bad.push(`${f}（${ext ? w + '×' + h : '格式不符'}${alpha ? '' : '，無透明度'}，${(b.length / 1024).toFixed(0)} KB）`);
}
ok(bad.length === 0, '頭像規格應為 288×288 含透明度的 WEBP、5～60 KB：' + bad.join('；'));

// ======================== 3. 新資料載得進頁面 ========================
for (const [vw, vh] of [[390, 844], [1280, 900]]) {
    const { page, errors } = await newPage({ width: vw, height: vh }, { csvText: realCsv });
    const body = await page.locator('body').innerText();
    ok(body.includes(`成功載入 ${memories.length} 筆`), `${vw}px：應顯示成功載入 ${memories.length} 筆`);
    await page.locator('[data-nav="owned"]:visible').click();
    await page.waitForSelector('[data-owned-cell]');
    ok(await page.locator('[data-owned-cell]').count() === memories.length, `${vw}px：持有頁（全部分頁）應有 ${memories.length} 格，實際 ${await page.locator('[data-owned-cell]').count()}`);
    ok(await page.locator('[data-owned-cell] img').evaluateAll(els => els.filter(i => i.complete && i.naturalWidth === 0).length) === 0, `${vw}px：持有頁不應有載入失敗的頭像`);
    ok(errors.length === 0, `${vw}px：頁面錯誤 ${errors.join(' | ')}`);
    await page.context().close();
}

for (const n of notes) console.log('注意：' + n);
console.log(`data_check: pass ${counters.pass}, fail ${counters.fail}（${memories.length} 筆、${files.length} 張頭像）`);
await browser.close();
process.exit(counters.fail ? 1 : 0);
