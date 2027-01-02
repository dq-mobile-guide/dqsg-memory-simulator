// 測試執行器：同時跑多個測試套件（預設 3 批），每個套件回報一行；失敗的套件會單獨重跑一次，分辨是真的壞了還是平行造成的偶發。
//
//   npm test                         全部（套件清單與上次耗時看下面的 --list）
//   npm run test:quick               eslint + build + 純邏輯
//   npm run test:area -- owned       只跑某個區域：logic algo owned compose settings data a11y pwa jobpanel（可用逗號串多個）
//   node tests/run.mjs --only e2e,compact   指定套件
//   node tests/run.mjs --serial      一個一個跑（除錯用）　--workers N 指定批數　--list 列出套件與上次耗時
//   node tests/run.mjs --no-retry    失敗不重跑　--verbose 失敗時印出整份輸出
//   node tests/run.mjs --status      不跑測試，只列出每個套件在「目前內容」下是否已通過（可加 --area／--only 限定範圍）
//   node tests/run.mjs --skip-passed 略過在相同內容下已通過的套件（被中斷後補跑用；結果記在 results.json，每個套件跑完就寫）
//   DQSG_MOBILE=1 npm test           寬度小於 768 的頁面改用手機設定（見 device.mjs）
//
// 新增測試套件時，把它登記在下面的 SUITES（名稱 = tests/ 裡的檔名，不含 .mjs；areas = 屬於哪些區域）。
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '..');
const TIMINGS_FILE = path.join(DIR, 'timings.json');
const LOG_DIR = path.join(os.tmpdir(), 'dqsg-test-logs');

// 區域：logic = 純邏輯（不開瀏覽器）；algo = 演算法相關（邏輯 + 主流程）；data = 換 CSV／頭像時要跑的；jobpanel = 職業面板
const SUITES = {
    'solver.test': { areas: ['logic', 'algo'], browser: false },
    'effects.test': { areas: ['logic', 'algo'], browser: false },
    'mutation.test': { areas: ['logic', 'algo'], browser: false },
    'reference.test': { areas: ['logic', 'algo'], browser: false },
    'owned.test': { areas: ['logic', 'owned', 'data'], browser: false },
    'jobpanel.test': { areas: ['logic', 'jobpanel'], browser: false },
    'jobpanel_data.test': { areas: ['jobpanel', 'data'], browser: false },
    'jobpanel_fill.test': { areas: ['logic', 'jobpanel'], browser: false },
    'jobpanel_ui_shell': { areas: ['jobpanel'], browser: true },
    'jobpanel_row': { areas: ['jobpanel'], browser: true },
    'jobpanel_ui_list': { areas: ['jobpanel'], browser: true },
    'jobpanel_ui_tree': { areas: ['jobpanel'], browser: true },
    'jobpanel_ui_fill': { areas: ['jobpanel'], browser: true },
    'data_check': { areas: ['data'], browser: true },
    'e2e': { areas: ['algo', 'compose', 'data'], browser: true },
    'compact': { areas: ['compose'], browser: true },
    'ref_bar': { areas: ['compose'], browser: true },
    'bar_pops': { areas: ['compose'], browser: true },
    'fx_marks': { areas: ['compose'], browser: true },
    'portrait': { areas: ['data'], browser: true },
    'settings_ui': { areas: ['settings'], browser: true },
    'persist': { areas: ['settings'], browser: true },
    'theme': { areas: ['settings', 'a11y'], browser: true },
    'install': { areas: ['settings', 'pwa', 'a11y'], browser: true },
    'owned_ui_cells': { areas: ['owned'], browser: true },
    'owned_ui_filters': { areas: ['owned'], browser: true },
    'owned_ui_layout': { areas: ['owned'], browser: true },
    'owned_ui_limit': { areas: ['owned'], browser: true },
    'sheet_stack': { areas: ['compose', 'owned', 'settings'], browser: true },
    'a11y': { areas: ['a11y'], browser: true },
    'pwa': { areas: ['pwa'], browser: true },
    'mobile': { areas: ['compose', 'owned', 'jobpanel', 'pwa', 'a11y'], browser: true }
};
const AREAS = [...new Set(Object.values(SUITES).flatMap(s => s.areas))];

// ---------------------------------------------------------------- 結果快取
// 每個套件的結果依「輸入內容雜湊」記在 RESULTS_FILE（預設 <暫存目錄>/dqsg-test-logs/results.json）。
// 輸入 = src、建置產物（index.html、sw.js、manifest）、memory-icons、app-icons、og-image、build.mjs、package.json、
// 兩份 CSV、tests/ 裡不是套件的 .mjs（helper），再加上該套件自己的檔案；其中任何一個變了，這個套件的舊結果就失效。
const RESULTS_FILE = process.env.DQSG_TEST_RESULTS || path.join(LOG_DIR, 'results.json');
const walk = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])) : []);
const digest = (parts) => { const h = crypto.createHash('sha256'); for (const p of parts) { h.update(p); h.update('\0'); } return h.digest('hex').slice(0, 16); };
let baseHashMemo;
const baseHash = () => (baseHashMemo ??= digest([
    ...(process.env.DQSG_MOBILE === '1' ? ['DQSG_MOBILE'] : []),   // 手機模式的結果不能算成一般模式已通過
    ...walk(path.join(ROOT, 'src')), ...walk(path.join(ROOT, 'memory-icons')), ...walk(path.join(ROOT, 'app-icons')),
    ...['index.html', 'sw.js', 'manifest.webmanifest', 'og-image.jpg', 'build.mjs', 'package.json'].map(f => path.join(ROOT, f)),
    path.join(DIR, 'fixture.csv'), path.join(DIR, 'real.csv'),
    ...fs.readdirSync(DIR).filter(f => f.endsWith('.mjs') && !(f.slice(0, -4) in SUITES)).map(f => path.join(DIR, f))
].filter(f => fs.existsSync(f)).sort().flatMap(f => [path.relative(ROOT, f), fs.readFileSync(f)])));
const hashes = {};
const hashOf = (name) => (hashes[name] ??= digest([baseHash(), fs.readFileSync(path.join(DIR, name + '.mjs'))]));
const loadResults = () => { try { return JSON.parse(fs.readFileSync(RESULTS_FILE, 'utf8')); } catch { return {}; } };
const record = (r) => {
    const all = loadResults();
    all[r.name] = { hash: hashOf(r.name), good: r.good, flaky: !!r.flaky, pass: r.pass, fail: r.fail, secs: Math.round(r.secs), ts: new Date().toISOString() };
    fs.mkdirSync(path.dirname(RESULTS_FILE), { recursive: true });
    fs.writeFileSync(RESULTS_FILE + '.tmp', JSON.stringify(all, null, 1));
    fs.renameSync(RESULTS_FILE + '.tmp', RESULTS_FILE);
};

// ---------------------------------------------------------------- 參數
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const csvArg = (name) => (value(name) || '').split(',').map(s => s.trim()).filter(Boolean);

const loadTimings = () => { try { return JSON.parse(fs.readFileSync(TIMINGS_FILE, 'utf8')); } catch { return {}; } };
const timings = loadTimings();
const expected = (name) => timings[name] ?? 60;

if (flag('--list')) {
    for (const [name, s] of Object.entries(SUITES).sort((a, b) => expected(b[0]) - expected(a[0]))) {
        console.log(`${name.padEnd(18)} ${String(timings[name] ?? '?').padStart(5)} s  ${s.browser ? '瀏覽器' : '邏輯  '}  ${s.areas.join(',')}`);
    }
    console.log('區域：' + AREAS.join(' '));
    process.exit(0);
}

let selected = Object.keys(SUITES);
const unknownIn = (names, pool, what) => { const bad = names.filter(n => !pool.includes(n)); if (bad.length) { console.error(`不認得的${what}：${bad.join(', ')}（可用：${pool.join(' ')}）`); process.exit(2); } };
if (flag('--quick')) args.push('--area', 'logic');
if (value('--only')) {
    const names = csvArg('--only');
    unknownIn(names, Object.keys(SUITES), '套件');
    selected = selected.filter(n => names.includes(n));
} else if (value('--area')) {
    const areas = csvArg('--area');
    unknownIn(areas, AREAS, '區域');
    selected = selected.filter(n => SUITES[n].areas.some(a => areas.includes(a)));
}
if (flag('--status')) {
    const all = loadResults();
    const rows = selected.map(n => { const r = all[n]; return { n, state: !r ? 'none' : r.hash !== hashOf(n) ? 'stale' : r.good ? 'pass' : 'fail' }; });
    const ok = rows.filter(r => r.state === 'pass').length;
    const by = (st) => rows.filter(r => r.state === st).map(r => r.n);
    const parts = [];
    if (by('fail').length) parts.push('失敗：' + by('fail').join('、'));
    for (const [st, label] of [['stale', '內容已變'], ['none', '沒跑過']]) { const x = by(st); if (x.length) parts.push(`${label} ${x.length} 個${x.length <= 4 ? '（' + x.join('、') + '）' : ''}`); }
    console.log(`測試快取（輸入雜湊 ${baseHash()}）：${ok}/${rows.length} 個套件在目前內容下已通過${parts.length ? '；' + parts.join('；') : ''}`);
    process.exit(0);
}
if (flag('--skip-passed')) {
    const all = loadResults();
    const skipped = selected.filter(n => all[n] && all[n].good && all[n].hash === hashOf(n));
    selected = selected.filter(n => !skipped.includes(n));
    if (skipped.length) console.log(`略過 ${skipped.length} 個在相同內容下已通過的套件`);
    if (!selected.length) { console.log('全部已通過，沒有要跑的套件。'); process.exit(0); }
}
const workers = flag('--serial') ? 1 : Math.max(1, Number(value('--workers')) || Math.min(3, os.cpus().length + 1));
const retry = !flag('--no-retry');
const verbose = flag('--verbose');

// ---------------------------------------------------------------- 建置是否過期（瀏覽器套件測的是 index.html）
if (selected.some(n => SUITES[n].browser) && !flag('--no-build-check')) {
    const newest = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((m, e) => Math.max(m, e.isDirectory() ? newest(path.join(dir, e.name)) : fs.statSync(path.join(dir, e.name)).mtimeMs), 0);
    const built = fs.existsSync(path.join(ROOT, 'index.html')) ? fs.statSync(path.join(ROOT, 'index.html')).mtimeMs : 0;
    const src = Math.max(newest(path.join(ROOT, 'src')), fs.statSync(path.join(ROOT, 'build.mjs')).mtimeMs);
    if (built < src) { console.error('index.html 比 src/ 舊（或不存在）。請先 npm run build，再跑測試。（略過檢查：--no-build-check）'); process.exit(2); }
}

// ---------------------------------------------------------------- 執行
fs.mkdirSync(LOG_DIR, { recursive: true });
for (const n of selected) hashOf(n);   // 先固定「開跑時」的內容雜湊，之後才寫紀錄
const runSuite = (name) => new Promise((resolve) => {
    const t0 = performance.now();
    const child = spawn(process.execPath, [path.join(DIR, name + '.mjs')], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    child.on('close', (code) => {
        const secs = (performance.now() - t0) / 1000;
        const log = path.join(LOG_DIR, name + '.log');
        fs.writeFileSync(log, out);
        const counts = [...out.matchAll(/pass (\d+)[,;]?\s*fail (\d+)/gi)].pop();
        const pass = counts ? Number(counts[1]) : null;
        const fail = counts ? Number(counts[2]) : (code === 0 ? 0 : 1);
        const fails = out.split('\n').filter(l => /^FAIL/.test(l));
        resolve({ name, secs, code, pass, fail, fails, log, out, good: code === 0 && fail === 0 });
    });
});

const fmt = (r, extra = '') => `${r.good ? '✓' : '✗'} ${r.name.padEnd(18)} ${r.secs.toFixed(1).padStart(6)} s  ${r.pass === null ? '' : 'pass ' + r.pass}${r.fail ? '  fail ' + r.fail : ''}${extra}`;
const total = selected.length;
console.log(`跑 ${total} 個套件，${workers} 批同時（${selected.filter(n => SUITES[n].browser).length} 個瀏覽器套件）`);
const start = performance.now();
const queue = [...selected].sort((a, b) => expected(b) - expected(a));       // 最久的先開跑，批與批之間才會平均
const results = [];
await Promise.all(Array.from({ length: Math.min(workers, queue.length) }, async () => {
    while (queue.length) {
        const r = await runSuite(queue.shift());
        results.push(r);
        record(r);
        console.log(fmt(r));
    }
}));

// 失敗的套件單獨重跑一次：重跑通過 = 平行／機器忙碌造成的偶發（會標示出來，不會被吞掉）；重跑仍失敗 = 真的壞了
const flaky = [];
if (retry) {
    for (const r of results.filter(x => !x.good)) {
        console.log(`重跑 ${r.name}（單獨）…`);
        const again = await runSuite(r.name);
        console.log(fmt(again, '  （重跑）'));
        if (again.good) { flaky.push(r.name); Object.assign(r, { good: true, flaky: true, first: { fails: r.fails } }); } else Object.assign(r, again);
        record(r);
    }
}

// ---------------------------------------------------------------- 總結
const bad = results.filter(r => !r.good);
const wall = (performance.now() - start) / 1000;
const sum = results.reduce((s, r) => s + r.secs, 0);
const asserts = results.reduce((s, r) => s + (r.pass || 0), 0);
for (const r of bad) {
    console.log(`\n── ${r.name} 失敗（完整輸出：${r.log}）`);
    const lines = verbose ? r.out.split('\n') : (r.fails.length ? r.fails.slice(0, 20) : r.out.split('\n').slice(-20));
    console.log(lines.join('\n'));
    if (!verbose && r.fails.length > 20) console.log(`…另有 ${r.fails.length - 20} 筆 FAIL`);
}
if (flaky.length) console.log(`\n⚠ 不穩定（平行時失敗、單獨重跑通過）：${flaky.join(', ')}。請留意是否為偶發的計時問題。`);
console.log(`\n${bad.length ? `失敗：${bad.length}/${total} 個套件（${bad.map(r => r.name).join(', ')}）` : `全部通過：${total} 個套件`}；通過 ${asserts.toLocaleString()} 個斷言；實際 ${wall.toFixed(0)} 秒（各套件加總 ${sum.toFixed(0)} 秒，${workers} 批）`);

// 更新各套件的預估耗時（供下次排班用）。只在有明顯變動（>15%）或新套件時才寫檔，避免每次都改到版本控制的檔案。
if (!flag('--no-save') && process.env.DQSG_MOBILE !== '1') {
    let changed = false;
    const next = { ...timings };
    for (const r of results.filter(x => x.good && !x.flaky)) {
        const t = Math.max(1, Math.round(r.secs));
        if (!(r.name in next) || Math.abs(t - next[r.name]) > Math.max(2, next[r.name] * 0.15)) { next[r.name] = t; changed = true; }
    }
    if (changed) fs.writeFileSync(TIMINGS_FILE, JSON.stringify(Object.fromEntries(Object.entries(next).filter(([k]) => k in SUITES).sort()), null, 2) + '\n');
}
process.exit(bad.length ? 1 : 0);
