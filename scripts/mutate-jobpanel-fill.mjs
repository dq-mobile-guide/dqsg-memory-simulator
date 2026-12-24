// 職業面板「自動填滿」介面的變異驗證（放在 scripts/，不是測試套件，也不進 tests/ 的快取雜湊）。
// 做法：每個變異都在整個專案的暫存複本裡（node_modules 用符號連結）改一處原始碼、重新建置，先跑新套件 jobpanel_ui_fill；
// 沒被抓到的，再依序跑 jobpanel 其他瀏覽器套件（shell、tree、list、row），看是不是別的套件抓到。第一個 FAIL 出現就停（抓到了）。
// 原始碼不會被動到（改的是複本），所以不需要「還原」；跑完用 git status 再核對一次。
// 用法：node scripts/mutate-jobpanel-fill.mjs [--check] [--control] [--only M01,M05] [--jobs 2] [--out 結果.json]
//   --check   只檢查每個變異的搜尋字串在檔案裡剛好出現一次（改了原始碼之後先跑這個）
//   --control 多跑一個「不改任何東西」的對照組，確認複本與建置本身是綠的
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';

const ROOT = new URL('..', import.meta.url).pathname;
const UI = 'src/ui/';
const F = { hook: `${UI}use-job-panel-fill.js`, footer: `${UI}job-panel-detail-footer.jsx`, page: `${UI}job-panel-page.jsx`, row: `${UI}job-panel-row.jsx`, sheet: `${UI}job-panel-fill-sheet.jsx`, tree: `${UI}job-panel-tree.jsx`, notices: `${UI}job-panel-notices.jsx`, marks: `${UI}job-panel-marks.jsx` };

// id、檔案、要找的原文（必須剛好出現一次）、換成什麼、改了什麼
const MUTATIONS = [
    // —— use-job-panel-fill.js：apply／place／remove／willChange／notice 判斷 ——
    ['M01', F.hook, 'JSON.stringify(plan.result.placement) !== JSON.stringify(cur.placement) || JSON.stringify(plan.result.locked) !== JSON.stringify(cur.locked)', 'JSON.stringify(plan.result.locked) !== JSON.stringify(cur.locked)', 'willChange 不看配置有沒有變（控制列按鈕永遠像沒東西可填）'],
    ['M02', F.hook, 'commit(withAck(withJobEntries(stateRef.current, jobId, entries), jobId, sig));', 'commit(withJobEntries(stateRef.current, jobId, entries));', 'apply 不記持有簽章（自己移除會被誤報「可多填」）'],
    ['M03', F.hook, 'commit(withAck(withJobEntries(stateRef.current, jobId, cur.entries), jobId, sig))', 'commit(withJobEntries(stateRef.current, jobId, cur.entries))', '提醒卡的按鈕不記簽章（按了又出現）'],
    ['M04', F.hook, 'commit(withAck(withJobEntries(stateRef.current, jobId, cur.entries), jobId, sig))', 'commit(withAck(stateRef.current, jobId, sig))', '「知道了」不把 reconcile 後的配置存回（失效的格永遠留在存檔）'],
    ['M05', F.hook, 'if (cur.dropped.length > 0) {', 'if (false) {', '持有減少提醒永遠不出現'],
    ['M06', F.hook, "ackOf(fillState, jobId) !== null || cur.filled > 0 ? 'more' : 'intro'", "'more'", '首次說明被「可多填」取代'],
    ['M07', F.hook, '} else if (plan.gain > 0 && shouldNotify(fillState, jobId, sig)) {', '} else if (plan.gain > 0) {', '簽章相同也一直提醒'],
    ['M08', F.hook, 'locked.add(no);', '/* mutated */', '手動放的格沒標成手動'],
    ['M09', F.hook, 'if (from !== undefined) { delete placement[from]; locked.delete(from); }', 'if (from !== undefined) { locked.delete(from); }', '移到別格時原格沒空出來（同一隻放兩格）'],
    ['M10', F.hook, 'if (Number(k) !== no) entries[k] = cur.entries[k];', 'if (Number(k) === no) entries[k] = cur.entries[k];', '移除時留下被移的格、丟掉其他格'],
    ['M11', F.hook, "t('fillToastCleared', cur.filled, cur.locked.length)", "t('fillToastCleared', cur.filled, 0)", '清除的朗讀不提手動幾格'],
    ['M12', F.hook, 'put.slice(0, 2).forEach(no =>', 'put.slice(0, 3).forEach(no =>', '自動填滿的朗讀多念一格'],
    ['M13', F.hook, "name: m ? getShortName(m) : (e && e.name) || ''", "name: m ? getShortName(m) : ''", '持有減少列的名稱找不到記憶體時不用存檔裡的名稱'],
    // —— job-panel-detail-footer.jsx：detailFooterState ——
    ['M14', F.footer, "return { kind: 'mine', manual: locked.includes(panelNo) };", "return { kind: 'mine', manual: false };", '頁尾 mine 一律當自動'],
    ['M15', F.footer, "return { kind: 'elsewhere', at, occupied: here !== undefined };", "return { kind: 'elsewhere', at, occupied: false };", '頁尾 elsewhere 不管目標格有沒有放'],
    ['M16', F.footer, "if (!owned) return { kind: 'notOwned' };", "if (false) return { kind: 'notOwned' };", '未持有的當成可以放'],
    ['M17', F.footer, '<button type="button" data-jp-detail-act="place" disabled className={PRIMARY}>', '<button type="button" data-jp-detail-act="place" className={PRIMARY}>', '未持有的「放到」沒有停用'],
    ['M18', F.footer, "return { kind: 'swap', otherId: here, manual: locked.includes(panelNo) };", "return { kind: 'swap', otherId: here, manual: false };", '頁尾 swap 不分自動／手動'],
    // —— job-panel-page.jsx：焦點、模式、live 區、視窗 ——
    ['M19', F.page, 'setDetail(null); setAllNo(null); };', 'setDetail(null); };', '頁尾動作後「看全部」彈窗沒關'],
    ['M20', F.page, 'refocusPlace.current = false;', 'refocusPlace.current = false; return;', '頁尾動作後焦點不回放置列'],
    ['M21', F.page, 'const noticeDismiss = () => { focusChip(); fill.dismiss(); };', 'const noticeDismiss = () => { fill.dismiss(); };', '提醒卡「知道了」後焦點掉到頁面最上面'],
    ['M22', F.page, 'const removePlaced = () => {', 'const removePlaced = () => { fill.remove(selNo); return;', '✕ 移除後焦點不移到放置列'],
    ['M23', F.page, "placedAt={state.mode === 'tree' ? placedAt : null} />", 'placedAt={placedAt} />', '列表模式的「看全部」也出現標記'],
    ['M24', F.page, "const detailActions = state.mode === 'tree' && fill.cur && detailPanel ? {", 'const detailActions = fill.cur && detailPanel ? {', '列表模式開的小面板也有頁尾'],
    ['M25', F.page, "{state.mode === 'tree' && jobData && fill.notice && (", '{jobData && fill.notice && (', '列表模式也出現提醒卡'],
    ['M26', F.page, 'onAuto={() => { setFillOpen(false); fill.runAutoFill(); }}', 'onAuto={() => { fill.runAutoFill(); }}', '配置視窗按自動填滿後沒關'],
    ['M27', F.page, '{fill.announcement.text}', "{''}", 'live 區不朗讀結果'],
    ['M28', F.page, 'row.getBoundingClientRect().bottom <= bar.getBoundingClientRect().bottom', 'row.getBoundingClientRect().bottom > bar.getBoundingClientRect().bottom', '回到頂端鈕的顯示條件反過來'],
    // —— job-panel-row.jsx：markFor ——
    ['M29', F.row, "return at.no === panelNo ? { kind: 'here' } : { kind: 'other', no: at.no, color: at.color };", "return at.no !== panelNo ? { kind: 'here' } : { kind: 'other', no: at.no, color: at.color };", '名單標記「本格／別格」對調'],
    ['M30', F.row, "{ kind: 'other', no: at.no, color: at.color }", "{ kind: 'other', no: at.no, color: '黃色' }", '別格小幣的顏色一律黃色'],
    // —— job-panel-fill-sheet.jsx：canFill、gap 文字、標籤 ——
    ['M31', F.sheet, '(g.willMove ? t(\'fillGapWillMove\') : \'\')', "''", '缺口文字少了「按自動填滿會移過來」'],
    ['M32', F.sheet, "return only ? t('fillGapNotOwnedOnly', only) : t('fillGapNotOwned', g.matchCount);", "return t('fillGapNotOwned', g.matchCount);", '缺口文字不點名唯一能放的那隻'],
    ['M33', F.sheet, 'const isManual = manual.has(p.no);', 'const isManual = !manual.has(p.no);', '逐格列的自動／手動標籤對調'],
    ['M34', F.sheet, 'const canFill = plan.result.filled > 0;', 'const canFill = true;', '沒東西可填時自動填滿鈕仍可按'],
    ['M35', F.sheet, 'dim={!(p.no in cur.placement)}', 'dim={false}', '進度小幣沒填的不淡化'],
    ['M36', F.sheet, "t(g.heldManual ? 'fillGapTakenOnlyManual' : 'fillGapTakenOnly', only, g.heldAt)", "t('fillGapTakenOnly', only, g.heldAt)", '缺口文字不分手動放／自動放'],
    // —— job-panel-tree.jsx：樹幣與放置列 ——
    ['M37', F.tree, "data-jpt-placed={placed ? (manual.has(p.no) ? 'manual' : 'auto') : undefined}", "data-jpt-placed={placed ? 'auto' : undefined}", '樹幣一律標成自動'],
    ['M38', F.tree, 'memory={placed} manual={manual.has(p.no)}', 'memory={placed} manual={false}', '樹幣的章一律是自動章'],
    ['M39', F.tree, 'onClick={onRemove}', 'onClick={() => {}}', '放置列的 ✕ 按了沒反應'],
    ['M40', F.tree, "t('fillCoinPlacedLabel', p.no, getShortName(placed), manual.has(p.no))", "t('fillCoinPlacedLabel', p.no, getShortName(placed), false)", '樹幣的無障礙名稱一律說自動'],
    // —— job-panel-notices.jsx：提醒卡 ——
    ['M41', F.notices, "const canAuto = kind !== 'dropped' || notice.gain > 0;", 'const canAuto = true;', '持有減少卡沒有可多填也出現「自動填滿」'],
    ['M42', F.notices, "dropped ? 'border-2 border-slate-800' : 'border border-slate-300'", "'border border-slate-300'", '持有減少卡不是粗框'],
    ['M43', F.notices, "const dismissKey = dropped ? 'fillNoticeGotIt' : kind === 'more' ? 'fillNoticeNotNow' : 'fillNoticeLater';", "const dismissKey = 'fillNoticeLater';", '三種提醒卡的關閉鈕都寫「稍後再說」'],
    ['M44', F.notices, '{canAuto && notice.adjusted.length > 0 && (', '{false && notice.adjusted.length > 0 && (', '提醒卡不說「會調整手動放的…」'],
    // —— job-panel-marks.jsx：章 ——
    ['M45', F.marks, 'const STAMP_ICON = { auto: Sparkles, manual: Pencil, here: Check };', 'const STAMP_ICON = { auto: Pencil, manual: Sparkles, here: Check };', '章的圖形自動／手動對調（標籤與圖例用的圖形不變）']
].map(([id, file, find, replace, note]) => ({ id, file, find, replace, note }));

const SUITES = ['jobpanel_ui_fill', 'jobpanel_ui_shell', 'jobpanel_ui_tree', 'jobpanel_ui_list', 'jobpanel_row'];

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const only = opt('--only', '') ? opt('--only', '').split(',') : null;
const jobs = Number(opt('--jobs', '2'));
const outFile = opt('--out', '');

const count = (text, needle) => text.split(needle).length - 1;

const makeCopy = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dqsg-mut-'));
    fs.cpSync(ROOT, dir, {
        recursive: true,
        filter: (src) => { const rel = path.relative(ROOT, src); return !(rel === 'node_modules' || rel.startsWith(`node_modules${path.sep}`) || rel.startsWith(`tests${path.sep}shots`)); }
    });
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(dir, 'node_modules'));
    return dir;
};

// 跑一個套件；第一個 FAIL 出現就停（抓到了）。沒有 FAIL 但結束碼不是 0（例外、逾時）也算抓到，標成 crash／timeout
const runSuite = (dir, name, timeoutMs = 300000) => new Promise((resolve) => {
    const p = spawn('node', [`tests/${name}.mjs`], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
    let buf = '';
    let done = false;
    const finish = (r) => { if (done) return; done = true; clearTimeout(timer); try { p.kill('SIGKILL'); } catch (e) { /* 已結束 */ } resolve(r); };
    const timer = setTimeout(() => finish({ status: 'timeout', first: '' }), timeoutMs);
    const scan = () => { const m = /FAIL: ([^\n]*)/.exec(buf); if (m) finish({ status: 'fail', first: m[1].slice(0, 220) }); };
    p.stdout.on('data', (d) => { buf += d; scan(); });
    p.stderr.on('data', (d) => { buf += d; });
    p.on('close', (code) => {
        scan();
        const sum = /== .* ==/.exec(buf);
        finish(code === 0 ? { status: 'pass', first: sum ? sum[0] : '' } : { status: 'crash', first: buf.trim().split('\n').slice(-3).join(' | ').slice(0, 240) });
    });
});

const runOne = async (m) => {
    const dir = makeCopy();
    try {
        if (m.file) {
            const target = path.join(dir, m.file);
            const text = fs.readFileSync(target, 'utf8');
            if (count(text, m.find) !== 1) return { ...m, status: 'bad-pattern', first: `搜尋字串出現 ${count(text, m.find)} 次` };
            fs.writeFileSync(target, text.replace(m.find, () => m.replace));
        }
        execFileSync('node', ['build.mjs'], { cwd: dir, stdio: 'ignore' });
        const tried = [];
        for (const s of SUITES) {
            const r = await runSuite(dir, s);
            tried.push(`${s}:${r.status}`);
            if (r.status !== 'pass') return { ...m, status: s === SUITES[0] ? 'caught' : 'caught-elsewhere', by: s, how: r.status, first: r.first, tried };
            if (!m.file) break;   // 對照組只跑新套件
        }
        return { ...m, status: m.file ? 'SURVIVED' : 'control-pass', tried };
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
};

const list = MUTATIONS.filter(m => !only || only.includes(m.id));
if (args.includes('--check')) {
    let bad = 0;
    for (const m of list) {
        const n = count(fs.readFileSync(path.join(ROOT, m.file), 'utf8'), m.find);
        if (n !== 1) { bad++; console.log(`BAD ${m.id} ${m.file}：出現 ${n} 次`); }
    }
    console.log(`檢查 ${list.length} 個變異的搜尋字串：${bad ? bad + ' 個有問題' : '全部剛好出現一次'}`);
    process.exit(bad ? 1 : 0);
}
if (args.includes('--control')) list.unshift({ id: 'CTRL', file: '', find: '', replace: '', note: '對照組（不改任何東西）' });

const results = [];
let next = 0;
const worker = async () => {
    while (next < list.length) {
        const m = list[next++];
        const t0 = Date.now();
        const r = await runOne(m);
        r.sec = Math.round((Date.now() - t0) / 1000);
        results.push(r);
        console.log(`${r.id} ${r.status}${r.by ? ` by ${r.by}（${r.how}）` : ''} ${r.sec}s ${r.note}${r.first ? ` ← ${r.first}` : ''}`);
    }
};
await Promise.all(Array.from({ length: Math.max(1, jobs) }, worker));
results.sort((a, b) => a.id.localeCompare(b.id));
if (outFile) fs.writeFileSync(outFile, JSON.stringify(results.map(({ id, file, note, status, by, how, first, tried, sec }) => ({ id, file, note, status, by, how, first, tried, sec })), null, 2));
const bad = results.filter(r => r.status === 'SURVIVED' || r.status === 'bad-pattern');
console.log(`== 變異 ${results.length} 個：被新套件抓到 ${results.filter(r => r.status === 'caught').length}、被其他套件抓到 ${results.filter(r => r.status === 'caught-elsewhere').length}、存活 ${results.filter(r => r.status === 'SURVIVED').length}、字串有問題 ${results.filter(r => r.status === 'bad-pattern').length} ==`);
process.exit(bad.length || results.some(r => r.id === 'CTRL' && r.status !== 'control-pass') ? 1 : 0);
