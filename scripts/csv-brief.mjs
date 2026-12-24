// 試算表 CSV 的摘要、比對與頭像檢查：不用把整份 CSV 打開來讀。每個子命令最多輸出 30 行左右。
//
//   node scripts/csv-brief.mjs brief  <檔.csv>                資料列數、編號範圍、顏色與稀有度統計、欄位
//   node scripts/csv-brief.mjs diff   <舊.csv> <新.csv>       新增、移除、內容改過的編號與欄位
//   node scripts/csv-brief.mjs icons  <檔.csv> [頭像資料夾]   編號對 memory-icons/ 檔名：缺圖、多餘圖示（有問題時結束碼 1）
//
// CSV 解析沿用網站自己的 parseCSV，讀法才會和頁面一致（含有換行的引號欄位）。
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseCSV, NO_ALIASES, sanitizeNo } from '../src/logic/csv.js';

// 遊戲裡灰階預留、沒有截圖的編號。要和 tests/data_check.mjs 的 PLACEHOLDERS 同步。
const PLACEHOLDERS = ['E-038', 'E-039', 'E-040', 'E-041'];
const MAX_LINES = 30;
const MAX_WIDTH = 160;

const out = [];
const say = (line) => out.push(line.length > MAX_WIDTH ? line.slice(0, MAX_WIDTH - 1) + '…' : line);
const flush = () => {
    const rest = out.length - MAX_LINES;
    console.log((rest > 0 ? [...out.slice(0, MAX_LINES - 1), `…（另 ${rest + 1} 行沒列出）`] : out).join('\n'));
};
const die = (message) => { console.error(message); process.exit(2); };

const load = (file) => {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) { die(`讀不到 ${file}：${e.code || e.message}`); }
    const [head, ...body] = parseCSV(text.replace(/^\uFEFF/, ''));
    if (!head) die(`${file} 是空的`);
    const headers = head.map(h => (h || '').trim());
    const noCol = headers.findIndex(h => NO_ALIASES.includes(h.toLowerCase()));
    if (noCol === -1) die(`${file} 找不到編號欄（${NO_ALIASES.join('、')}）`);
    const col = (name) => headers.findIndex(h => h.toLowerCase() === name.toLowerCase());
    const nameCol = col('Name');
    const rows = body.map(cells => ({ cells, no: sanitizeNo(cells[noCol]), name: nameCol === -1 ? '' : (cells[nameCol] || '').trim() }));
    return { headers, col, rows };
};

// E-001、E-002、E-003 → E-001～E-003；不是「前綴＋數字」的編號原樣列出
const split = (no) => { const m = /^(.*?)(\d+)$/.exec(no); return m ? { prefix: m[1], num: Number(m[2]), width: m[2].length } : null; };
const ranges = (nos) => {
    const groups = [];
    for (const no of [...nos].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) {
        const p = split(no);
        const last = groups[groups.length - 1];
        if (p && last && last.p && last.p.prefix === p.prefix && p.num === last.p.num + 1) { last.to = no; last.p = p; }
        else groups.push({ from: no, to: no, p });
    }
    return groups.map(g => (g.from === g.to ? g.from : `${g.from}～${g.to}`)).join('、');
};

const tally = (rows, i) => {
    const count = new Map();
    for (const r of rows) { const v = (r.cells[i] || '').trim() || '（空白）'; count.set(v, (count.get(v) || 0) + 1); }
    return [...count].sort((a, b) => b[1] - a[1]).map(([v, n]) => `${v} ${n}`).join('、');
};

const brief = (file) => {
    const { headers, col, rows } = load(file);
    const unnamed = rows.filter(r => !r.name).length;
    say(`資料列：${rows.length}${unnamed ? `（其中 ${unnamed} 列沒有 Name）` : ''}`);
    say(`欄位：${headers.length}（${headers.join(', ')}）`);
    const groups = new Map();
    for (const { no } of rows) {
        const p = split(no);
        if (!p) continue;
        if (!groups.has(p.prefix)) groups.set(p.prefix, []);
        groups.get(p.prefix).push({ no, ...p });
    }
    for (const [prefix, list] of groups) {
        list.sort((a, b) => a.num - b.num);
        const have = new Set(list.map(x => x.num));
        const gaps = [];
        for (let n = list[0].num; n <= list[list.length - 1].num; n++) if (!have.has(n)) gaps.push(prefix + String(n).padStart(list[0].width, '0'));
        say(`編號 ${list[0].no}～${list[list.length - 1].no}：${list.length} 列${gaps.length ? `，缺號 ${ranges(gaps)}` : '，無缺號'}`);
    }
    const nos = rows.map(r => r.no).filter(Boolean);
    const dup = [...new Set(nos.filter((n, i) => nos.indexOf(n) !== i))];
    if (dup.length) say(`重複編號：${ranges(dup)}`);
    const odd = rows.length - rows.filter(r => split(r.no)).length;
    if (odd) say(`編號空白或格式不同：${odd} 列`);
    for (const name of ['Color', 'Rarity']) if (col(name) !== -1) say(`${name}：${tally(rows, col(name))}`);
};

// 用編號對列；沒有編號的列用 Name，重複時加上第幾次出現
const keyed = (rows) => {
    const seen = new Map();
    return new Map(rows.map(r => {
        const base = r.no || `名稱 ${r.name || '（空白）'}`;
        const n = (seen.get(base) || 0) + 1;
        seen.set(base, n);
        return [n === 1 ? base : `${base}#${n}`, r];
    }));
};
// 只差在空白的兩個值要看得出來
const show = (a, b) => {
    const quote = a.trim() === b.trim() || /[\r\n]/.test(a + b);
    return [a, b].map(v => { const t = quote ? JSON.stringify(v) : v || '（空白）'; return t.length > 30 ? t.slice(0, 29) + '…' : t; }).join('→');
};

const diff = (oldFile, newFile) => {
    const a = load(oldFile), b = load(newFile);
    const before = keyed(a.rows), after = keyed(b.rows);
    const added = [...after.keys()].filter(k => !before.has(k));
    const removed = [...before.keys()].filter(k => !after.has(k));
    const shared = b.headers.filter(h => a.headers.includes(h));
    const changed = [];
    const byColumn = new Map();
    for (const [key, row] of after) {
        const prev = before.get(key);
        if (!prev) continue;
        const cells = shared
            .map(h => [h, prev.cells[a.headers.indexOf(h)] || '', row.cells[b.headers.indexOf(h)] || ''])
            .filter(([, x, y]) => x !== y);
        if (!cells.length) continue;
        cells.forEach(([h]) => byColumn.set(h, (byColumn.get(h) || 0) + 1));
        changed.push(`  ${key}：${cells.map(([h, x, y]) => `${h} ${show(x, y)}`).join('，')}`);
    }
    say(`資料列 ${a.rows.length} → ${b.rows.length}：新增 ${added.length}、移除 ${removed.length}、改動 ${changed.length}`);
    const newCols = b.headers.filter(h => !a.headers.includes(h)), goneCols = a.headers.filter(h => !b.headers.includes(h));
    if (newCols.length) say(`新增欄位（內容不列入改動）：${newCols.join(', ')}`);
    if (goneCols.length) say(`移除欄位：${goneCols.join(', ')}`);
    if (added.length) say(`新增：${ranges(added)}`);
    if (removed.length) say(`移除：${ranges(removed)}`);
    if (changed.length) {
        say(`改動欄位：${[...byColumn].map(([h, n]) => `${h} ${n}`).join('、')}`);
        changed.forEach(say);
    }
};

const icons = (file, dir = fileURLToPath(new URL('../memory-icons', import.meta.url))) => {
    const { rows } = load(file);
    let files;
    try { files = fs.readdirSync(dir).filter(f => f.endsWith('.webp')).map(f => f.slice(0, -5)); } catch (e) { die(`讀不到頭像資料夾 ${dir}：${e.code || e.message}`); }
    const have = new Set(files);
    const sheet = new Set(rows.map(r => r.no).filter(Boolean));
    const named = rows.filter(r => r.name);
    const missing = named.filter(r => r.no && !have.has(r.no) && !PLACEHOLDERS.includes(r.no)).map(r => r.no);
    const noNumber = named.filter(r => !r.no).length;
    const orphan = files.filter(f => !sheet.has(f));
    const stale = PLACEHOLDERS.filter(n => have.has(n));
    say(`資料列 ${rows.length}、頭像 ${files.length}`);
    say(`缺圖：${missing.length ? `${missing.length}（${ranges(missing)}）` : '無'}`);
    say(`多餘圖示：${orphan.length ? `${orphan.length}（${ranges(orphan)}）` : '無'}`);
    say(`豁免（灰階預留，與 tests/data_check.mjs 的 PLACEHOLDERS 同步）：${ranges(PLACEHOLDERS)}`);
    if (stale.length) say(`豁免清單裡已經有頭像，請拿掉：${ranges(stale)}`);
    if (noNumber) say(`有 Name 但沒有編號：${noNumber} 列`);
    if (missing.length || orphan.length || stale.length || noNumber) process.exitCode = 1;
};

const [command, ...args] = process.argv.slice(2);
if (command === 'brief' && args.length === 1) brief(args[0]);
else if (command === 'diff' && args.length === 2) diff(args[0], args[1]);
else if (command === 'icons' && (args.length === 1 || args.length === 2)) icons(args[0], args[1]);
else die('用法：node scripts/csv-brief.mjs brief <csv> ｜ diff <舊> <新> ｜ icons <csv> [頭像資料夾]');
flush();
