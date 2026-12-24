import { limitOf, totalQty } from '../data/owned.js';
import { loadOwnedView, saveOwnedView } from '../data/owned-view-state.js';
import { FULL_STATES, buildFacets, countActiveFilters, facetLabelKey, filterMemories, groupOf, orderFacetsForFilter, presentColors, qtyChipValues, sortMemories, splitByGroup } from '../logic/owned-view.js';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from '../react.js';
import { FOCUS_RING } from './common.js';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Check, ChevronDown, ChevronLeft, ChevronRight, Download, Filter, MoreVertical, Upload, X } from './icons.jsx';
import { MemoryPortrait, PortraitCost } from './memory-portrait.jsx';
import { OwnedDetail, OwnedFirstRun } from './owned-sheets.jsx';

// === 持有記憶體頁 ===
// 像遊戲的メモリ図鑑：每列 4 隻（寬螢幕更多），上方是持有進度；進度卡下面的「分頁（全部／主線／活動）＋顏色／排序／篩選」整列凍結在畫面上方。
// 點頭像：0 → 1 → … → 該隻的上限（預設 3，試算表的「數量上限」欄可逐隻指定）→ 0 循環；長按（電腦版：按右鍵）開詳細面板，裡面也能用 − ＋ 調整。
// 只記住「上次停留的分頁、排序依據與方向」（第一次是全部、圖鑑編號、正序），顏色與其他篩選每次都從全部開始。
// 目前的排序用一行純文字顯示在凍結列下面（不凍結、不能點：排序與方向的操作都在凍結列上）。
const DOT_STYLES = {
    '黃色': 'bg-slot-yellow border-slot-yellow-edge', '綠色': 'bg-green-500 border-green-600', '紫色': 'bg-purple-500 border-purple-600',
    '紅色': 'bg-red-500 border-red-600', '藍色': 'bg-blue-500 border-blue-600', '彩色': 'bg-linear-to-br from-pink-400 via-green-400 to-blue-400 border-white'
};
const LONG_PRESS_MS = 480;
const SORT_LABELS = { no: 'ownedSortNo', color: 'ownedSortColor', cost: 'ownedSortCost' };

// 一隻記憶體：整個格子是一顆按鈕（頭像＋名稱），避免一百多隻變成兩百多個 Tab 停駐點
const OwnedCell = ({ memory, qty, full, costLabel, label, shortName, onCycle, onDetail }) => {
    const timer = useRef(null);
    const fired = useRef(false);
    const origin = useRef(null);
    const clear = () => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } };
    useEffect(() => clear, []);
    return (
        <button type="button" data-owned-cell={memory.id} data-qty={qty} data-full={full ? 'true' : undefined} aria-label={label}
            onPointerDown={(e) => {
                fired.current = false;
                if (e.pointerType === 'mouse') return; // 電腦版用右鍵／Shift＋點擊；滑鼠長按不開面板
                origin.current = { x: e.clientX, y: e.clientY };
                clear();
                timer.current = setTimeout(() => { timer.current = null; fired.current = true; if (navigator.vibrate) navigator.vibrate(12); onDetail(memory); }, LONG_PRESS_MS);
            }}
            onPointerMove={(e) => { if (timer.current && origin.current && Math.hypot(e.clientX - origin.current.x, e.clientY - origin.current.y) > 10) clear(); }}
            onPointerUp={clear} onPointerCancel={clear} onPointerLeave={clear}
            onContextMenu={(e) => { e.preventDefault(); clear(); onDetail(memory); }}
            onClick={(e) => {
                if (fired.current) { fired.current = false; e.preventDefault(); return; } // 長按放開後的 click 不算點擊
                if (e.shiftKey) { onDetail(memory); return; }
                onCycle(memory);
            }}
            className={`group w-full scroll-mt-[var(--owned-pad,0px)] flex flex-col items-center gap-1 rounded-xl p-1 select-none touch-manipulation [-webkit-touch-callout:none] [-webkit-tap-highlight-color:transparent] hover:bg-slate-50 ${FOCUS_RING}`}>
            <span className="relative block w-full aspect-square">
                <span className={`block w-full h-full transition-[filter,opacity] ${qty > 0 ? '' : 'grayscale opacity-45'}`}>
                    {/* 還沒有頭像的記憶體只顯示顏色色塊、不附名稱：名稱在下面的名牌上，色塊上的字再被「未持有」的灰階與淡化蓋過去，對比度不夠 */}
                    <MemoryPortrait memory={memory} className="w-full h-full object-contain" showLabel={false} />
                </span>
                {/* 左下角的 Cost：和編成頁的頭像一樣；放在變灰、變淡的那一層外面，未持有的也看得清楚 */}
                <PortraitCost label={costLabel} cost={memory.cost} />
                {/* 右上角的徽章：一律「×張數」（1 張也是 ×1，和多張長得一樣才好辨識）；藍色＝持有中；收滿（張數達到上限）換成金黃色，一眼就看得出哪些已經不用再收 */}
                {qty >= 1 && (
                <span aria-hidden="true" data-owned-badge="count" data-badge-full={full ? 'true' : undefined} className={`absolute -right-1 -top-0.5 min-w-6 h-6 px-1.5 rounded-full border-2 border-white shadow-sm flex items-center justify-center text-xs font-black leading-none ${full ? 'bg-gold-400 text-ink' : 'bg-blue-600 text-white'}`}>
                    ×{qty}
                </span>
                )}
            </span>
            <span aria-hidden="true" className={`w-full rounded-lg px-1 py-1 text-xs leading-tight font-bold text-center line-clamp-2 break-words ${qty > 0 ? 'bg-blue-100 text-blue-900' : 'bg-slate-200 text-slate-600'}`}>
                {shortName}
            </span>
        </button>
    );
};

// 篩選面板裡的一個欄位（稀有度、系統…）。選項一排放得下、或本來就不多（少於 6 個）就全部列出；放不下（例如系統有十幾種）就先收折成一排，
// 標題旁的按鈕展開／收合。「一排放幾個」用每個選項都在已選狀態（多一個勾勾）時的寬度推算，
// 所以選取之後選項不會被擠到第二排而看不見。收折時看不到的選項用 visibility:hidden：不會被 Tab 或讀屏讀到，
// 按鈕上會標示藏起來的選項裡已選了幾項；開啟面板時如果已選的項目被藏起來，會自動展開。
const CHECK_EXTRA = 20; // 已選的選項多一個 16px 的勾勾加 4px 的間距
const COLLAPSE_MIN = 6; // 選項少於 6 個的欄位（稀有度只有 3 個，日文版會排成兩排）不收折：藏起 1～2 個選項沒有意義
const FacetBlock = ({ t, name, label, values, selected, valueLabel, chip, onToggle }) => {
    const [expanded, setExpanded] = useState(false);
    const [layout, setLayout] = useState({ visible: values.length, rowH: 0 });
    const listRef = useRef(null);
    const decided = useRef(false);
    const listId = useId();
    const labelsKey = values.map(valueLabel).join('|');

    const measure = () => {
        const list = listRef.current;
        if (!list) return;
        const kids = Array.from(list.children);
        const css = getComputedStyle(list);
        const room = list.clientWidth - (parseFloat(css.paddingLeft) || 0) - (parseFloat(css.paddingRight) || 0);
        if (kids.length === 0 || room <= 0) return;
        const gap = parseFloat(css.columnGap) || 6;
        let line = 0; let visible = 0;
        for (const kid of kids) {
            const w = kid.offsetWidth + (kid.getAttribute('aria-pressed') === 'true' ? 0 : CHECK_EXTRA);
            const next = line === 0 ? w : line + gap + w;
            if (line > 0 && next > room) break;
            line = next; visible += 1;
        }
        const rowH = kids[0].offsetHeight;
        setLayout(prev => (prev.visible === visible && prev.rowH === rowH ? prev : { visible, rowH }));
    };
    useLayoutEffect(measure, [labelsKey]);
    useEffect(() => {
        const list = listRef.current;
        if (!list || typeof ResizeObserver === 'undefined') return undefined;
        let width = list.clientWidth;
        const watcher = new ResizeObserver(() => { if (list.clientWidth !== width) { width = list.clientWidth; measure(); } });
        watcher.observe(list);
        return () => watcher.disconnect();
    }, []);

    const hidden = layout.rowH > 0 && values.length >= COLLAPSE_MIN ? Math.max(0, values.length - layout.visible) : 0;
    const hiddenSelected = hidden > 0 ? values.slice(layout.visible).filter(v => selected.includes(v)).length : 0;
    useLayoutEffect(() => {
        if (decided.current || layout.rowH === 0) return;
        decided.current = true;
        if (hiddenSelected > 0) setExpanded(true);
    }, [layout]);
    const collapsed = hidden > 0 && !expanded;

    return (
        <div data-owned-facet={name} data-collapsed={collapsed ? 'true' : 'false'}>
            <div className="flex items-center gap-2">
                <p className="min-w-0 flex-1 text-sm font-bold text-slate-800">{label} <span className="ml-1 text-xs font-medium text-slate-600">{t('ownedFilterQtyHint')}</span></p>
                {hidden > 0 && (
                <button type="button" data-owned-facet-toggle={name} aria-expanded={!collapsed} aria-controls={listId} onClick={() => setExpanded(v => !v)}
                    className={`shrink-0 -my-1 min-h-[36px] pl-2.5 pr-1.5 rounded-full text-sm font-bold text-blue-800 hover:bg-blue-50 inline-flex items-center gap-0.5 ${FOCUS_RING}`}>
                    {collapsed ? t('facetExpand', hidden, hiddenSelected) : t('facetCollapse')}
                    <ChevronDown className={`w-4 h-4 transition-transform ${collapsed ? '' : 'rotate-180'}`} />
                </button>
                )}
            </div>
            <div id={listId} ref={listRef} style={collapsed && layout.rowH > 0 ? { maxHeight: layout.rowH + 8 } : undefined}
                className={`mt-1 -mx-1 -mb-1 px-1 py-1 flex flex-wrap gap-1.5 ${collapsed ? 'overflow-hidden' : ''}`}>
                {values.map((v, i) => {
                    const on = selected.includes(v);
                    return (
                    <button key={v} type="button" data-owned-facet-chip={v} aria-pressed={on} onClick={() => onToggle(name, v)} className={`${chip(on)} ${collapsed && i >= layout.visible ? 'invisible' : ''}`}>
                        {on && <Check className="w-4 h-4 mr-1" />}{valueLabel(v)}
                    </button>
                    );
                })}
            </div>
        </div>
    );
};

export const OwnedPage = ({ t, memories, qtyById, onSetQty, onSetMany, onToast, onOpenBackup, getShortName, getDisplayName, firstRunOpen, onFirstRun }) => {
    // 分頁、排序依據、排序方向：用上次留下的（第一次是全部、圖鑑編號、正序）；顏色與其他篩選每次從全部開始
    const [tab, setTab] = useState(() => loadOwnedView().tab);
    const [color, setColor] = useState('');
    const [qtys, setQtys] = useState([]);
    const [fullSel, setFullSel] = useState([]);   // 收滿狀態：'full'（收滿）、'notfull'（未滿）
    const [facetSel, setFacetSel] = useState({});
    const [sortKey, setSortKey] = useState(() => loadOwnedView().sortKey);
    const [dir, setDir] = useState(() => loadOwnedView().dir);
    const [barStuck, setBarStuck] = useState(false);   // 凍結列目前是否已釘在畫面上方（加陰影、補狀態列底色用）
    const [colorEdge, setColorEdge] = useState({ left: false, right: false });   // 顏色圓點是否有被擠出可視範圍（顯示邊緣箭頭）
    const barRef = useRef(null);
    const colorStripRef = useRef(null);
    const [filterOpen, setFilterOpen] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [detailId, setDetailId] = useState(null);
    const [notchX, setNotchX] = useState(null);
    const [scrollMax, setScrollMax] = useState(null);
    const filterBtnRef = useRef(null);
    const filterPopRef = useRef(null);
    const filterScrollRef = useRef(null);
    const menuBtnRef = useRef(null);
    const menuRef = useRef(null);
    const headingRef = useRef(null);

    const groups = useMemo(() => ({
        all: memories,
        main: memories.filter(m => groupOf(m) === 'main'),
        event: memories.filter(m => groupOf(m) === 'event')
    }), [memories]);
    const hasTabs = groups.event.length > 0 && groups.main.length > 0;
    const activeTab = hasTabs ? tab : (groups.main.length > 0 ? 'main' : 'event');
    const tabLabel = (g) => t(g === 'all' ? 'tabAll' : g === 'main' ? 'tabMain' : 'tabEvent');
    const facets = useMemo(() => buildFacets(memories), [memories]);
    const filterFacets = useMemo(() => orderFacetsForFilter(facets), [facets]);
    // 排序依據：內建的圖鑑編號／顏色／Cost，加上試算表新增欄位。記住的排序依據如果現在的資料沒有這個欄位，就退回圖鑑編號
    const sortOptions = useMemo(() => [...Object.keys(SORT_LABELS), ...facets.map(f => f.name)], [facets]);
    const effSortKey = sortOptions.includes(sortKey) ? sortKey : 'no';
    // 換分頁、改排序時順便記下來（只在使用者操作時存，不在載入時存，資料暫時讀不到欄位時不會把記住的排序洗掉）
    const remember = (patch) => saveOwnedView({ tab, sortKey: effSortKey, dir, ...patch });
    const chooseTab = (next) => { setTab(next); remember({ tab: next }); };
    const chooseSort = (next) => { setSortKey(next); remember({ sortKey: next }); };
    const toggleDir = () => { const next = dir === 'asc' ? 'desc' : 'asc'; setDir(next); remember({ dir: next }); };
    const facetLabel = (name) => { const key = facetLabelKey(name); return key ? t(key) : name; };
    const facetValue = (name, value) => t('facetValue', name, value);
    const colors = useMemo(() => presentColors(memories), [memories]);

    const heldOf = (list) => list.reduce((n, m) => n + (qtyById.has(m.id) ? 1 : 0), 0);
    const ownedN = heldOf(memories);
    const totalN = memories.length;
    const pct = totalN === 0 ? 0 : Math.round(ownedN / totalN * 100);

    const filters = { color, qtys, full: fullSel, facets: facetSel };
    const qtyChips = useMemo(() => qtyChipValues(memories), [memories]);
    const view = useMemo(
        () => sortMemories(filterMemories(groups[activeTab], filters, qtyById), effSortKey, dir),
        [groups, activeTab, color, qtys, fullSel, facetSel, qtyById, effSortKey, dir]
    );
    // 「全部」分頁依圖鑑編號排序時，主線與活動各自一區加小標題；其他排序兩組混排，不分區
    const sections = useMemo(
        () => (hasTabs && activeTab === 'all' && effSortKey === 'no' ? splitByGroup(view, dir) : null),
        [view, hasTabs, activeTab, effSortKey, dir]
    );
    const activeCount = countActiveFilters(filters);
    const filtering = !!color || activeCount > 0;
    const detailMemory = detailId === null ? null : memories.find(m => m.id === detailId) || null;

    // 篩選面板：小箭頭對準漏斗按鈕；內容的最大高度依畫面剩餘的空間決定（手機要避開底部分頁列），
    // 內容比較多（例如試算表新增了「系統」「稀有度」）時在面板裡捲動，「清除篩選／完成」永遠看得到。
    useLayoutEffect(() => {
        if (!filterOpen) { setNotchX(null); setScrollMax(null); return undefined; }
        // 面板下方可用的高度（手機要避開固定在底部的分頁列）與面板上下兩條固定區域（標題、按鈕列）的高度
        const measure = () => {
            const btn = filterBtnRef.current; const pop = filterPopRef.current; const scroller = filterScrollRef.current;
            if (!btn || !pop || !scroller) return null;
            const bar = document.querySelector('[data-tab-bar]');
            const limit = bar && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect().top : window.innerHeight;
            const b = btn.getBoundingClientRect(); const p = pop.getBoundingClientRect();
            const chrome = p.height - scroller.getBoundingClientRect().height;
            return { b, p, room: limit - 12 - p.top - chrome };
        };
        const place = () => {
            const m = measure();
            if (!m) return;
            setNotchX(Math.round(Math.max(14, Math.min(m.b.left + m.b.width / 2 - m.p.left - 2, m.p.width - 18))));
            setScrollMax(Math.max(120, Math.min(420, Math.floor(m.room))));
        };
        // 小螢幕：下方放不下像樣的高度時，開啟的當下把頁面往上捲一點，讓面板有空間
        const first = measure();
        if (first && first.room < 200) window.scrollBy({ top: Math.ceil(200 - first.room), behavior: 'instant' });
        place();
        window.addEventListener('resize', place);
        window.addEventListener('scroll', place, { passive: true });
        return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place); };
    }, [filterOpen]);
    useEffect(() => {
        if (!filterOpen && !menuOpen) return undefined;
        const close = (focusBack) => {
            const btn = filterOpen ? filterBtnRef.current : menuBtnRef.current;
            setFilterOpen(false); setMenuOpen(false);
            if (focusBack && btn) btn.focus();
        };
        const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[aria-modal="true"]')) close(true); };
        const onDown = (e) => {
            const el = e.target;
            if (el && el.closest && (el.closest('[data-owned-filter-pop]') || el.closest('[data-owned-filter]') || el.closest('[data-owned-menu-pop]') || el.closest('[data-owned-menu]'))) return;
            close(false);
        };
        window.addEventListener('keydown', onKey);
        document.addEventListener('pointerdown', onDown, true);
        return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown, true); };
    }, [filterOpen, menuOpen]);

    // 凍結列：電腦版（≥768px）網站標題列會凍結，凍結列釘在標題列下方；手機釘在畫面最上方（加到主畫面時在狀態列下方）。
    // 量標題列高度存成 --hdr-h，量「釘住的位置＋凍結列高度」存成 --owned-pad：記憶體格子用它當 scroll-margin-top，
    // 鍵盤 Tab 移動焦點時不會被釘住的列蓋住。釘住後加底部陰影，手機再補一條蓋住狀態列的底色（捲動的內容才不會從時間、電量旁邊透出來）。
    useEffect(() => {
        const update = () => {
            const bar = barRef.current;
            if (!bar) return;
            const headerSticks = window.matchMedia('(min-width: 768px)').matches;
            const header = document.querySelector('[data-app-header]');
            const offset = headerSticks && header ? Math.round(header.getBoundingClientRect().height) : 0;
            document.documentElement.style.setProperty('--hdr-h', `${offset}px`);
            const top = parseFloat(getComputedStyle(bar).top) || 0;
            const rect = bar.getBoundingClientRect();
            setBarStuck(window.scrollY > 0 && rect.top <= top + 1);
            document.documentElement.style.setProperty('--owned-pad', `${Math.round(top + rect.height + 6)}px`);
        };
        update();
        window.addEventListener('scroll', update, { passive: true });
        window.addEventListener('resize', update);
        const observer = typeof ResizeObserver === 'function' && barRef.current ? new ResizeObserver(update) : null;
        if (observer) observer.observe(barRef.current);
        return () => {
            window.removeEventListener('scroll', update); window.removeEventListener('resize', update);
            if (observer) observer.disconnect();
            document.documentElement.style.removeProperty('--owned-pad');
        };
    }, []);

    // 顏色圓點放不下（出現第 6 色「彩色」又遇到很窄的螢幕）時只有圓點可以左右滑，被擠出去的那一側邊緣顯示淡淡的箭頭
    const measureColorEdge = () => {
        const strip = colorStripRef.current;
        if (!strip) return;
        const over = strip.scrollWidth > strip.clientWidth + 1;
        const next = { left: over && strip.scrollLeft > 1, right: over && strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 1 };
        setColorEdge(prev => (prev.left === next.left && prev.right === next.right ? prev : next));
    };
    useLayoutEffect(measureColorEdge, [colors.length]);
    useEffect(() => {
        const strip = colorStripRef.current;
        window.addEventListener('resize', measureColorEdge);
        const observer = strip && typeof ResizeObserver === 'function' ? new ResizeObserver(measureColorEdge) : null;
        if (observer) observer.observe(strip);
        return () => { window.removeEventListener('resize', measureColorEdge); if (observer) observer.disconnect(); };
    }, []);

    const qtyOf = (m) => qtyById.get(m.id) || 0;

    // 改一隻的張數，並給 5 秒的「復原」提示
    const changeQty = (m, next) => {
        const prev = qtyOf(m);
        if (next === prev) return;
        onSetQty(m, next);
        const name = getShortName(m);
        onToast({
            kind: 'action', duration: 5000,
            message: next > 0 ? t('ownedToastSet', name, next) : t('ownedToastNone', name),
            actionLabel: t('undo'),
            onAction: () => { onSetQty(m, prev); onToast(null); }
        });
    };
    const cycle = (m) => changeQty(m, (qtyOf(m) + 1) % (limitOf(m) + 1));

    // 批次：scope 的記憶體全部設為持有（沒有的補 1 張，已持有的不動），或全部清除；都能在 5 秒內復原
    const bulk = (list, mode) => {
        const changes = new Map();
        const before = new Map();
        list.forEach(m => {
            const q = qtyOf(m);
            if (mode === 'set' && q === 0) { changes.set(m.id, 1); before.set(m.id, 0); }
            if (mode === 'clear' && q > 0) { changes.set(m.id, 0); before.set(m.id, q); }
        });
        setMenuOpen(false);
        if (changes.size === 0) { onToast({ kind: 'info', message: t('ownedNoChange') }); return; }
        onSetMany(changes);
        onToast({
            kind: 'action', duration: 5000,
            message: t(mode === 'set' ? 'ownedBulkSet' : 'ownedBulkClear', changes.size),
            actionLabel: t('undo'),
            onAction: () => { onSetMany(before); onToast(null); }
        });
    };

    const toggleQtyFilter = (n) => setQtys(prev => (prev.includes(n) ? prev.filter(x => x !== n) : [...prev, n].sort()));
    const toggleFull = (v) => setFullSel(prev => (prev.includes(v) ? prev.filter(x => x !== v) : [...prev, v].sort((a, b) => FULL_STATES.indexOf(a) - FULL_STATES.indexOf(b))));
    const toggleFacet = (name, value) => setFacetSel(prev => {
        const cur = prev[name] || [];
        return { ...prev, [name]: cur.includes(value) ? cur.filter(x => x !== value) : [...cur, value] };
    });
    const clearFilters = () => { setColor(''); setQtys([]); setFullSel([]); setFacetSel({}); };

    const conditionText = [
        color ? t(color) : null,
        qtys.length > 0 ? t('ownedQtyCond', qtys) : null,
        fullSel.length > 0 ? fullSel.map(v => t(v === 'full' ? 'ownedFull' : 'ownedNotFull')).join('、') : null,
        ...Object.entries(facetSel).filter(([, v]) => v.length > 0).map(([n, v]) => `${facetLabel(n)}：${v.map(x => facetValue(n, x)).join('、')}`)
    ].filter(Boolean).join(' · ');

    const TABS = ['all', 'main', 'event'];
    const onTabKey = (e) => {
        if (!hasTabs || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
        e.preventDefault();
        const next = TABS[(TABS.indexOf(activeTab) + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
        chooseTab(next);
        requestAnimationFrame(() => { const el = document.getElementById(`owned-tab-${next}`); if (el) el.focus(); });
    };

    const chip = (on) => `inline-flex items-center justify-center min-h-[40px] px-3.5 rounded-full border text-sm font-bold ${FOCUS_RING} ${on
        ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}`;
    const menuItem = `w-full min-h-[44px] px-3 text-left text-sm font-bold text-slate-800 hover:bg-slate-100 flex items-center gap-2 ${FOCUS_RING}`;
    const sortLabel = (k) => (SORT_LABELS[k] ? t(SORT_LABELS[k]) : facetLabel(k));

    return (
        <main id="main-content" data-owned-page="true" className="max-w-5xl mx-auto mt-4 px-3 md:px-5">
            <div className="flex items-center gap-2 mb-3">
                <h2 ref={headingRef} id="owned-title" tabIndex={-1} className="flex-1 min-w-0 text-xl font-extrabold text-slate-800 outline-hidden">{t('ownedTitle')}</h2>
                <div className="relative">
                    <button ref={menuBtnRef} type="button" data-owned-menu="true" aria-expanded={menuOpen} aria-controls="owned-menu-pop" aria-label={t('ownedMenu')} title={t('ownedMenu')}
                        onClick={() => { setFilterOpen(false); setMenuOpen(v => !v); }}
                        className={`w-11 h-11 rounded-full border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 flex items-center justify-center ${FOCUS_RING}`}>
                        <MoreVertical className="w-5 h-5" />
                    </button>
                    {menuOpen && (
                    <div ref={menuRef} id="owned-menu-pop" data-owned-menu-pop="true"
                        className="absolute right-0 top-full mt-2 z-30 w-72 max-w-[calc(100vw-24px)] rounded-2xl border-2 border-slate-300 bg-white shadow-xl overflow-hidden">
                        {/* 「全部」分頁的範圍就是全部，不再多列一組「本分頁」的項目 */}
                        {hasTabs && activeTab !== 'all' && (
                        <>
                        <button type="button" data-owned-bulk="tab-set" onClick={() => bulk(groups[activeTab], 'set')} className={menuItem}><Check className="w-4 h-4 text-blue-700" />{t('ownedMenuSetTab', tabLabel(activeTab))}</button>
                        <button type="button" data-owned-bulk="tab-clear" onClick={() => bulk(groups[activeTab], 'clear')} className={`${menuItem} border-t border-slate-100`}><X className="w-4 h-4 text-red-600" />{t('ownedMenuClearTab', tabLabel(activeTab))}</button>
                        </>
                        )}
                        <button type="button" data-owned-bulk="all-set" onClick={() => bulk(memories, 'set')} className={`${menuItem} ${hasTabs && activeTab !== 'all' ? 'border-t border-slate-100' : ''}`}><Check className="w-4 h-4 text-blue-700" />{t('ownedMenuSetAll')}</button>
                        <button type="button" data-owned-bulk="all-clear" onClick={() => bulk(memories, 'clear')} className={`${menuItem} border-t border-slate-100`}><X className="w-4 h-4 text-red-600" />{t('ownedMenuClearAll')}</button>
                        <button type="button" data-owned-export="true" onClick={() => { setMenuOpen(false); onOpenBackup('export'); }} className={`${menuItem} border-t-2 border-slate-200`}><Download className="w-4 h-4 text-slate-600" />{t('menuExport')}</button>
                        <button type="button" data-owned-import="true" onClick={() => { setMenuOpen(false); onOpenBackup('import'); }} className={`${menuItem} border-t border-slate-100`}><Upload className="w-4 h-4 text-slate-600" />{t('menuImport')}</button>
                    </div>
                    )}
                </div>
            </div>

            <section aria-label={t('ownedProgressLabel')} className="rounded-2xl bg-white border border-slate-200 shadow-xs p-3 mb-1.5">
                <div className="flex items-end gap-3">
                    <div className="shrink-0">
                        <p className="text-xs font-bold text-slate-600">{t('ownedHeld')} · {t('ownedTotalQty', totalQty(qtyById))}</p>
                        <p className="leading-none mt-1"><b data-owned-count="true" className="text-2xl font-black text-slate-900">{ownedN}</b> <span className="text-sm font-bold text-slate-600">/ {totalN}</span></p>
                    </div>
                    <div role="progressbar" aria-label={t('ownedProgressLabel')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
                        className="flex-1 min-w-0 h-2.5 mb-1.5 rounded-full bg-slate-200 overflow-hidden">
                        <div style={{ width: `${pct}%` }} className="h-full rounded-full bg-linear-to-r from-gold-300 to-gold-400 transition-[width]" />
                    </div>
                    <b className="mb-0.5 text-lg font-black text-blue-800 tabular-nums">{pct}%</b>
                </div>
            </section>

            {/* 手機加到主畫面時狀態列是半透明的，凍結列釘住後，狀態列後面補一層底色，捲動的內容不會從時間、電量旁邊透出來 */}
            {barStuck && <div aria-hidden="true" data-owned-status-cover="true" className="md:hidden fixed inset-x-0 top-0 h-[var(--safe-t)] bg-slate-100 z-20 pointer-events-none" />}

            {/* 凍結列：分頁（全部／主線／活動）＋ 顏色、排序方向、篩選與排序；說明文字、排序狀態列、摘要照常捲走 */}
            <div ref={barRef} data-owned-bar="true" data-stuck={barStuck ? 'true' : undefined}
                className={`sticky top-[var(--safe-t)] md:top-[var(--hdr-h,62px)] z-20 -mx-3 md:-mx-5 px-3 md:px-5 py-1.5 bg-slate-100 flex flex-col gap-1.5 ${barStuck ? 'shadow-[0_8px_10px_-8px_rgba(15,23,42,0.35)]' : ''}`}>
                {hasTabs && (
                <div role="tablist" aria-label={t('ownedTabsLabel')} onKeyDown={onTabKey} className="grid grid-cols-3 gap-1 p-1 rounded-full bg-white border border-slate-200">
                    {TABS.map(g => {
                        const on = g === activeTab;
                        return (
                        <button key={g} id={`owned-tab-${g}`} type="button" role="tab" aria-selected={on} aria-controls="owned-panel" tabIndex={on ? 0 : -1} data-owned-tab={g}
                            onClick={() => chooseTab(g)}
                            className={`min-h-[44px] min-w-0 px-1 rounded-full flex flex-col items-center justify-center leading-tight ${FOCUS_RING} ${on ? 'bg-slate-800 text-white shadow-xs' : 'text-slate-700 hover:bg-slate-100'}`}>
                            <span className="text-sm font-bold">{tabLabel(g)}</span>
                            <span className={`text-[0.6875rem] font-bold tabular-nums ${on ? 'text-slate-200' : 'text-slate-600'}`}>{heldOf(groups[g])}/{groups[g].length}</span>
                        </button>
                        );
                    })}
                </div>
                )}
                <div className="relative">
                    <div className="flex items-center gap-1.5">
                        {/* 沒有「全部」鈕：點顏色就篩選，再點一次取消。顏色放得下時不用滑；放不下時只有圓點左右滑，被擠出去的那側邊緣有淡淡的箭頭 */}
                        <div className="relative flex-1 min-w-0">
                            <div ref={colorStripRef} role="group" aria-label={t('ownedColorLabel')} onScroll={measureColorEdge}
                                className={`-mx-1.5 -my-1.5 px-1.5 py-1.5 flex items-center ${colors.length > 5 ? 'gap-1' : 'gap-1.5'} overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}>
                                {colors.map(c => (
                                <button key={c} type="button" data-owned-color={c} aria-pressed={color === c} aria-label={t(c)} title={color === c ? `${t(c)}（${t('ownedColorUndo')}）` : t(c)} onClick={() => setColor(color === c ? '' : c)}
                                    className={`w-9 h-9 shrink-0 rounded-full border-2 bg-white flex items-center justify-center ${FOCUS_RING} ${color === c ? 'border-slate-900' : 'border-transparent hover:border-slate-300'}`}>
                                    <span aria-hidden="true" className={`w-6 h-6 rounded-full border flex items-center justify-center ${DOT_STYLES[c] || 'bg-slate-300 border-slate-400'}`}>
                                        {color === c && <Check className="w-3.5 h-3.5 text-white drop-shadow-[0_0_1.5px_rgba(15,23,42,0.8)]" />}
                                    </span>
                                </button>
                                ))}
                            </div>
                            {colorEdge.left && (
                            <span aria-hidden="true" data-owned-color-arrow="left" className="pointer-events-none absolute inset-y-0 left-0 w-8 flex items-center bg-linear-to-r from-slate-100/95 to-transparent text-slate-800/50"><ChevronLeft className="w-5 h-5" /></span>
                            )}
                            {colorEdge.right && (
                            <span aria-hidden="true" data-owned-color-arrow="right" className="pointer-events-none absolute inset-y-0 right-0 w-8 flex items-center justify-end bg-linear-to-l from-slate-100/95 to-transparent text-slate-800/50"><ChevronRight className="w-5 h-5" /></span>
                            )}
                        </div>
                        <div className="shrink-0 flex items-center gap-1.5">
                            {/* 正序／倒序：只放圖示，不寫字 */}
                            <button type="button" data-owned-dir={dir} onClick={toggleDir}
                                aria-label={t(dir === 'asc' ? 'ownedDirAsc' : 'ownedDirDesc')} title={t(dir === 'asc' ? 'ownedDirAsc' : 'ownedDirDesc')}
                                className={`w-10 h-10 rounded-full border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 flex items-center justify-center ${FOCUS_RING}`}>
                                {dir === 'asc' ? <ArrowUpNarrowWide className="w-5 h-5" /> : <ArrowDownWideNarrow className="w-5 h-5" />}
                            </button>
                            <button ref={filterBtnRef} type="button" data-owned-filter="true" data-active-count={activeCount} aria-expanded={filterOpen} aria-controls="owned-filter-pop"
                                aria-label={activeCount > 0 ? t('ownedFilterBtnActive', activeCount) : t('ownedFilterBtn')} title={t('ownedFilterBtn')}
                                onClick={() => { setMenuOpen(false); setFilterOpen(v => !v); }}
                                className={`relative w-10 h-10 rounded-full border flex items-center justify-center ${FOCUS_RING} ${activeCount > 0 ? 'bg-slate-800 border-slate-800 text-white' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'}`}>
                                <Filter className="w-5 h-5" />
                                {activeCount > 0 && (
                                <span aria-hidden="true" data-owned-filter-badge="true" className="absolute -right-1 -top-1 min-w-5 h-5 px-1 rounded-full bg-orange-700 text-white text-xs font-black leading-5 text-center border-2 border-white">{activeCount}</span>
                                )}
                            </button>
                        </div>
                    </div>

                {filterOpen && (
                <section ref={filterPopRef} id="owned-filter-pop" data-owned-filter-pop="true" aria-label={t('ownedFilterTitle')} tabIndex={-1}
                    className="absolute right-0 top-full mt-3 z-30 w-[min(100%,26rem)] rounded-2xl border-2 border-slate-400 bg-white shadow-[0_24px_48px_-12px_rgba(15,23,42,0.35),0_0_0_4px_rgba(100,116,139,0.15)]">
                    {notchX !== null && <span aria-hidden="true" style={{ left: notchX - 8 }} className="pointer-events-none absolute -top-[9px] z-10 w-4 h-4 rotate-45 rounded-tl-[3px] border-l-2 border-t-2 bg-slate-200 border-slate-400" />}
                    <div className="rounded-[14px] overflow-hidden">
                        <div className="flex items-center gap-2 bg-slate-200 text-slate-900 pl-3 pr-1.5 py-1.5">
                            <h3 className="text-sm font-bold">{t('ownedFilterTitle')}</h3>
                            <button type="button" onClick={() => { setFilterOpen(false); if (filterBtnRef.current) filterBtnRef.current.focus(); }} aria-label={t('refClose')}
                                className={`ml-auto min-h-[36px] min-w-[36px] rounded-full text-lg leading-none hover:bg-slate-950/10 ${FOCUS_RING}`}><span aria-hidden="true">✕</span></button>
                        </div>
                        <div ref={filterScrollRef} style={scrollMax !== null ? { maxHeight: scrollMax } : undefined} className="max-h-[min(60vh,420px)] overflow-y-auto overscroll-contain p-3 space-y-4">
                            <div>
                                <p className="text-sm font-bold text-slate-800">{t('ownedFilterQty')} <span className="ml-1 text-xs font-medium text-slate-600">{t('ownedFilterQtyHint')}</span></p>
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                    {qtyChips.map(n => (
                                    <button key={n} type="button" data-owned-qty-chip={n} aria-pressed={qtys.includes(n)} onClick={() => toggleQtyFilter(n)} className={chip(qtys.includes(n))}>
                                        {qtys.includes(n) && <Check className="w-4 h-4 mr-1" />}{t('ownedQtyChip', n)}
                                    </button>
                                    ))}
                                </div>
                            </div>
                            <div data-owned-full-filter="true">
                                <p className="text-sm font-bold text-slate-800">{t('ownedFilterFull')} <span className="ml-1 text-xs font-medium text-slate-600">{t('ownedFilterQtyHint')}</span></p>
                                <div role="group" aria-label={t('ownedFilterFull')} className="mt-2 flex flex-wrap gap-1.5">
                                    {FULL_STATES.map(v => (
                                    <button key={v} type="button" data-owned-full-chip={v} aria-pressed={fullSel.includes(v)} onClick={() => toggleFull(v)} className={chip(fullSel.includes(v))}>
                                        {fullSel.includes(v) && <Check className="w-4 h-4 mr-1" />}{t(v === 'full' ? 'ownedFull' : 'ownedNotFull')}
                                    </button>
                                    ))}
                                </div>
                            </div>
                            {filterFacets.map(f => (
                            <FacetBlock key={f.name} t={t} name={f.name} label={facetLabel(f.name)} values={f.values} selected={facetSel[f.name] || []}
                                valueLabel={(v) => facetValue(f.name, v)} chip={chip} onToggle={toggleFacet} />
                            ))}
                            <div>
                                <p className="text-sm font-bold text-slate-800">{t('ownedFilterSort')} <span className="ml-1 text-xs font-medium text-slate-600">{t('ownedFilterSortHint')}</span></p>
                                <div role="group" aria-label={t('ownedFilterSort')} className="mt-2 flex flex-wrap gap-1.5">
                                    {sortOptions.map(k => (
                                    <button key={k} type="button" data-owned-sort={k} aria-pressed={effSortKey === k} onClick={() => chooseSort(k)} className={chip(effSortKey === k)}>{sortLabel(k)}</button>
                                    ))}
                                </div>
                            </div>
                        </div>
                        <div className="flex gap-2 border-t border-slate-200 p-3">
                            <button type="button" data-owned-clear="true" onClick={clearFilters} className={`flex-1 min-h-[44px] rounded-xl border border-slate-300 bg-white text-slate-800 font-bold hover:bg-slate-50 ${FOCUS_RING}`}>{t('ownedFilterClear')}</button>
                            <button type="button" data-owned-done="true" onClick={() => { setFilterOpen(false); if (filterBtnRef.current) filterBtnRef.current.focus(); }} className={`flex-1 min-h-[44px] rounded-xl bg-blue-600 text-white font-bold hover:bg-blue-700 ${FOCUS_RING}`}>{t('ownedFilterDone')}</button>
                        </div>
                    </div>
                </section>
                )}
                </div>
            </div>

            {/* 目前的排序（純文字，不能點：改排序與方向都在凍結列上）；有篩選時同一行接上筆數、條件與清除。整列不凍結 */}
            <p data-owned-summary={filtering ? 'true' : undefined} aria-live="polite" className="mb-1 px-1 min-h-[36px] flex flex-wrap items-center gap-x-2 text-sm font-bold text-slate-700">
                <span data-owned-sort-status="true">{t('ownedSortLine', sortLabel(effSortKey), t(dir === 'asc' ? 'ownedDirAscShort' : 'ownedDirDescShort'))}</span>
                {filtering && (
                <>
                <span aria-hidden="true">·</span>
                <span data-owned-shown="true">{t('ownedShowing', view.length)}</span>
                {conditionText && <span className="text-slate-600 font-medium">· {conditionText}</span>}
                <button type="button" data-owned-clear-summary="true" onClick={clearFilters} className={`ml-auto min-h-[36px] px-2 rounded-lg text-sm font-bold text-blue-800 hover:bg-blue-50 ${FOCUS_RING}`}>{t('ownedFilterClear')}</button>
                </>
                )}
            </p>

            <p className="mb-2 px-1 text-xs font-medium text-slate-600">{t('ownedHint')}</p>

            <div id="owned-panel" role={hasTabs ? 'tabpanel' : undefined} aria-labelledby={hasTabs ? `owned-tab-${activeTab}` : undefined} className="rounded-2xl bg-white border border-slate-200 shadow-xs p-2 md:p-3">
                {view.length === 0 ? (
                <div data-owned-empty="true" className="py-10 text-center text-slate-600">
                    <p className="font-bold text-slate-700">{t('ownedEmpty')}</p>
                    {filtering && <button type="button" onClick={clearFilters} className={`mt-3 min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white text-blue-800 font-bold hover:bg-slate-50 ${FOCUS_RING}`}>{t('ownedFilterClear')}</button>}
                </div>
                ) : (
                (sections || [{ group: null, items: view }]).map((sec, i) => {
                    const heading = sec.group ? `owned-group-${sec.group}` : null;
                    return (
                    <section key={sec.group || 'grid'} aria-labelledby={heading || undefined} data-owned-section={sec.group || undefined} className={i > 0 ? 'mt-4' : undefined}>
                        {sec.group && (
                        <h3 id={heading} data-owned-group-heading={sec.group} className="mb-2 px-1 pb-1.5 border-b border-slate-200 flex items-baseline gap-2">
                            <span className="text-base font-extrabold text-slate-800">{tabLabel(sec.group)}</span>
                            <span className="text-xs font-bold text-slate-600 tabular-nums">{t('ownedGroupCount', sec.items.length)}</span>
                        </h3>
                        )}
                        <ul data-owned-grid="true" aria-label={sec.group ? undefined : (hasTabs ? tabLabel(activeTab) : t('ownedTitle'))} className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-8 gap-x-1 gap-y-2">
                            {sec.items.map(m => {
                                const q = qtyOf(m);
                                const full = q >= limitOf(m);
                                return (
                                <li key={m.id}>
                                    <OwnedCell memory={m} qty={q} full={full} costLabel={t('costWord')} shortName={getShortName(m)} label={t('ownedCellLabel', getDisplayName(m), m.cost, q, full)} onCycle={cycle} onDetail={(mem) => setDetailId(mem.id)} />
                                </li>
                                );
                            })}
                        </ul>
                    </section>
                    );
                })
                )}
            </div>

            {detailMemory && (
            <OwnedDetail t={t} memory={detailMemory} qty={qtyOf(detailMemory)} limit={limitOf(detailMemory)} name={getShortName(detailMemory)} fullName={getDisplayName(detailMemory)}
                groupLabel={tabLabel(groupOf(detailMemory))} onSet={(n) => { onSetQty(detailMemory, n); }} onClose={() => setDetailId(null)} />
            )}
            {firstRunOpen && !detailMemory && <OwnedFirstRun t={t} onChoose={onFirstRun} />}
        </main>
    );
};
