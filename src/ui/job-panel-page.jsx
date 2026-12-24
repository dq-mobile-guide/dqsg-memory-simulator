import { JOB_CATEGORIES } from '../logic/jobs.js';
import { JOB_PANEL_MODES, loadJobPanelState, saveJobPanelState } from '../data/job-panel-state.js';
import { jobPanelByName } from '../data/job-panels.js';
import { listPanel } from '../logic/job-panel.js';
import { useEffect, useMemo, useRef, useState } from '../react.js';
import { BarPopover, JobPicker } from './bar-pops.jsx';
import { FOCUS_RING, jobChipNames } from './common.js';
import { ArrowUp, Check, ChevronDown, ChevronRight, List, Sparkles, TreeDiagram } from './icons.jsx';
import { JobPanelAllSheet } from './job-panel-all-sheet.jsx';
import { JobPanelDetail } from './job-panel-detail.jsx';
import { JobPanelFillSheet } from './job-panel-fill-sheet.jsx';
import { JobPanelNotice } from './job-panel-notices.jsx';
import { JobPanelList, JobPanelTags } from './job-panel-list.jsx';
import { JobPanelDock, JobPanelTree, JobPanelTreeLegend } from './job-panel-tree.jsx';
import { useJobPanelFill } from './use-job-panel-fill.js';

// === 職業面板頁 ===
// 置中單欄。凍結列一列：職業晶片（點開選職業）、「僅限持有」開關、樹狀｜列表切換；說明文字與內容都在凍結列下面捲動。
// 樹狀｜列表切換是兩顆圖示鈕（名稱放 aria-label 與 title）；職業晶片放不下全名時日文用縮寫（t('jobShort')），選單裡一律全名。
// 職業、「僅限持有」、模式都記在本機（src/data/job-panel-state.js），和編成頁各自獨立。
// 內容區：列表模式是 JobPanelList（一格一張卡）；樹狀模式是 JobPanelTree（向量樹，點格子選取；下方釘底部名單卡）。
// 點名單裡的頭像開唯讀小面板（JobPanelDetail，只看、不改張數）。Safari 點按鈕不會讓按鈕取得焦點，Sheet 關閉時要把焦點還給「開啟時的焦點」，
// 所以開啟前先明確把焦點放到被點的頭像（preventScroll，不讓頁面跳動）。
// 資料（memories、qtyById、取名函式）由 app.jsx 傳入，和編成頁、持有頁同一份。
// 標題的 id 給 app.jsx 換頁時移焦點用（見 route 的 useLayoutEffect）。
const ALL_JOBS = JOB_CATEGORIES.flatMap(c => c.jobs);

const MODE_KEY = { tree: 'jobPanelModeTree', list: 'jobPanelModeList' };
const MODE_ICON = { tree: TreeDiagram, list: List };
// 底部名單卡開著時，從這些元件開始的點按不算「點外面」（它們有自己的作用，卡片留著）
const TAP_KEEPS_DOCK = 'button, a[href], input, select, textarea, label, summary, [role="button"], [role="tab"], [role="option"], [role="switch"], [tabindex]:not([tabindex="-1"])';

export const JobPanelPage = ({ t, lang, memories, qtyById, getShortName, getDisplayName, onGoOwned }) => {
    const [state, setState] = useState(loadJobPanelState);
    const [jobOpen, setJobOpen] = useState(false);
    const [barStuck, setBarStuck] = useState(false);
    const barRef = useRef(null);
    const jobBtnRef = useRef(null);
    const popRef = useRef(null);
    const bodyRef = useRef(null);
    // 小面板：記「哪一隻、從哪一格點的」，記憶體物件每次由目前的資料查（持有或資料更新時不會拿到舊的）
    const [detail, setDetail] = useState(null);
    // 「看全部」彈窗：記是哪一格（名單由 results 查，持有變動時跟著更新）
    const [allNo, setAllNo] = useState(null);
    // 樹狀模式選取的格（記憶體面板編號）；不存本機
    const [selNo, setSelNo] = useState(null);
    // 「記憶體面板配置」視窗（樹狀模式凍結列的晶片打開）
    const [fillOpen, setFillOpen] = useState(false);
    const dockRef = useRef(null);
    // 「回到頂端」鈕：樹狀模式、控制列已經捲到凍結列後面才出現
    const [showTop, setShowTop] = useState(false);

    const update = (patch) => {
        const next = { ...state, ...patch };
        setState(next);
        saveJobPanelState(next);
    };
    const job = ALL_JOBS.find(j => j.name === state.job) || ALL_JOBS[0];
    const jobData = jobPanelByName(job.name);
    // 晶片顯示縮寫；無障礙名稱要包含看得到的字（見 jobChipNames）
    const { short: jobShort, accName: jobAccName } = jobChipNames(t, job.name);
    // 每格的名單（卡片與標籤條共用）
    const results = useMemo(
        () => (jobData ? jobData.panels.map(p => listPanel(memories, p, { qtyById, onlyOwned: state.ownedOnly })) : []),
        [jobData, memories, qtyById, state.ownedOnly]
    );
    // 自動填滿：配置、持有簽章、可再填試算、缺口列、動作（見 use-job-panel-fill.js）
    const fill = useJobPanelFill({ t, jobData, memories, qtyById, getShortName });
    // 標籤條跳轉：直接到位（不用平滑捲動，也不追蹤目前在哪一格）。落點由整頁的 scroll-padding-top（下面量到的凍結區高度）決定，
    // 所以卡片剛好停在凍結區正下方；焦點移到該卡標題。最後幾格內容不夠長時，頁面捲到底就停（尾端不補空白）。
    const jumpTo = (no) => {
        const card = bodyRef.current && bodyRef.current.querySelector(`[data-jp-card="${no}"]`);
        if (!card) return;
        card.scrollIntoView({ block: 'start', behavior: 'instant' });
        const title = card.querySelector('[data-jp-card-title]');
        if (title) title.focus({ preventScroll: true });
    };

    const openDetail = (m, panel, el) => {
        if (el && el.focus) el.focus({ preventScroll: true });
        setDetail({ id: m.id, panelNo: panel.no });
    };
    const openAll = (panel, el) => {
        if (el && el.focus) el.focus({ preventScroll: true });
        setAllNo(panel.no);
    };
    const allIdx = allNo !== null && jobData ? jobData.panels.findIndex(p => p.no === allNo) : -1;
    // 彈窗裡點頭像：小面板顯示的「條件」是這個彈窗那一格的
    const openDetailFromAll = (m, el) => openDetail(m, jobData.panels[allIdx], el);
    const detailMemory = detail ? memories.find(m => m.id === detail.id) : null;
    const detailPanel = detail && jobData ? jobData.panels.find(p => p.no === detail.panelNo) : null;

    // 樹狀模式的底部名單卡：選了格、而且目前是樹狀模式才顯示。換模式不清除選取（回到樹狀時還在）；換職業才清除（見 JobPicker 的 onSelectJob）。
    const selIdx = selNo !== null && jobData ? jobData.panels.findIndex(p => p.no === selNo) : -1;
    const dockOn = state.mode === 'tree' && selIdx >= 0;
    // 自動填滿的標記：記憶體 id → 放在哪一格（名單頭像用）；底部卡的放置列資料
    const placedAt = useMemo(() => {
        const map = new Map();
        if (fill.cur && jobData) jobData.panels.forEach(pn => { const id = fill.cur.placement[pn.no]; if (id !== undefined) map.set(id, { no: pn.no, color: pn.color }); });
        return map;
    }, [fill.cur, jobData]);
    const place = dockOn && fill.cur ? {
        memory: fill.byId.get(fill.cur.placement[selNo]) || null, manual: fill.cur.locked.includes(selNo),
        gap: fill.gaps.find(g => g.no === selNo) || null, byId: fill.byId
    } : null;
    // 提醒卡按完就消失：焦點移到樹頂控制列的「已填」晶片（不會消失），再做動作
    const focusChip = () => { const chip = bodyRef.current && bodyRef.current.querySelector('[data-jp-fill-chip]'); if (chip) chip.focus({ preventScroll: true }); };
    const noticeAuto = () => { focusChip(); fill.runAutoFill(); };
    const noticeDismiss = () => { focusChip(); fill.dismiss(); };
    // 移除後 ✕ 消失，焦點先移到放置列外層（它不會被換掉）
    const removePlaced = () => {
        const row = dockRef.current && dockRef.current.querySelector('[data-jp-place]');
        if (row) row.focus({ preventScroll: true });
        fill.remove(selNo);
    };
    // 小面板頁尾的動作（放到／換成／移到／移除）：先關掉小面板與「看全部」彈窗（提示條才不會蓋在彈窗上），再做動作；
    // 焦點回到底部卡的放置列（它不會被換掉；等彈窗關完、Sheet 把焦點還回去之後再移，見下面的 effect）。到持有頁＝換頁。
    // 只有樹狀模式開的小面板有頁尾（actions＝null 就沒有）；模式不能在彈窗開著時切換，所以不用另記「從哪裡開的」。
    const refocusPlace = useRef(false);
    const finishAction = () => { refocusPlace.current = true; setDetail(null); setAllNo(null); };
    useEffect(() => {
        if (!refocusPlace.current || detail || allNo !== null) return;
        refocusPlace.current = false;
        const row = dockRef.current && dockRef.current.querySelector('[data-jp-place]');
        if (row) row.focus({ preventScroll: true });
    }, [detail, allNo]);
    const detailActions = state.mode === 'tree' && fill.cur && detailPanel ? {
        fill, getShortName,
        onPlace: (id) => { finishAction(); fill.place(detailPanel.no, id); },
        onRemove: (no) => { finishAction(); fill.remove(no); },
        onGoOwned: () => { if (onGoOwned) onGoOwned(); }
    } : null;
    const closeDock = () => {
        const coin = bodyRef.current && bodyRef.current.querySelector(`[data-jpt-coin="${selNo}"]`);
        setSelNo(null);
        if (coin) coin.focus({ preventScroll: true });
    };
    // 底部卡釘在畫面下方，不能蓋住被選的幣：量卡片上緣到畫面底的高度，當成頁面的底部留白（最底下的幾格也捲得上來）與 scroll-padding-bottom
    // （多留 24px＝幣下方標籤的高度），再用 scrollIntoView({ block: 'nearest' }) 只在被選的幣在可見範圍外時才捲動（直接到位，不用平滑捲動）。
    useEffect(() => {
        if (!dockOn) return undefined;
        const root = document.documentElement;
        const body = bodyRef.current;
        const dock = dockRef.current;
        if (!body || !dock) return undefined;
        const measure = () => {
            const clear = Math.ceil(window.innerHeight - dock.getBoundingClientRect().top);
            body.style.paddingBottom = `${clear}px`;
            root.style.scrollPaddingBottom = `${clear + 24}px`;
            root.style.setProperty('--jp-dock', `${clear}px`);
        };
        measure();
        const coin = body.querySelector(`[data-jpt-coin="${selNo}"]`);
        if (coin) coin.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
        if (observer) observer.observe(dock);
        window.addEventListener('resize', measure);
        // Esc 收起底部卡（有視窗開著時由視窗自己處理 Esc）
        const onKey = (e) => {
            if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[aria-modal="true"]') || jobOpen) return;
            closeDock();
        };
        window.addEventListener('keydown', onKey);
        // 點卡片外面收起（使用者 12-20：原本只有 ✕／Esc 能關，點旁邊沒反應）。卡片不是對話框、沒有背景，所以自己判斷「外面」：
        //   · 用 pointerdown＋pointerup 而不是 click：iPhone Safari 點在沒有事件處理的空白處不一定發 click；
        //   · 手指／滑鼠移動超過 10px（拖曳、選字）或瀏覽器接手捲動（pointercancel）都不算點，所以滑動捲頁不會誤關；
        //   · 不算「外面」的起點：卡片本身、按鈕與連結等可操作的元件（幣有自己的選取／取消，「僅限持有」「自動填滿」照常動作而卡片留著）、
        //     視窗／小面板開著（點它們的背景只關它們，不連帶關卡片）、職業選單開著（點外面只關選單）、滑鼠右鍵。
        let tap = null;
        const onDown = (e) => {
            tap = null;
            const el = e.target;
            if (!el || !el.closest || (e.pointerType === 'mouse' && e.button !== 0) || !e.isPrimary) return;
            if (dock.contains(el) || el.closest(TAP_KEEPS_DOCK) || document.querySelector('[aria-modal="true"], #jobpanel-job-pop')) return;
            tap = { id: e.pointerId, x: e.clientX, y: e.clientY };
        };
        const onUp = (e) => {
            const t = tap;
            tap = null;
            if (t && t.id === e.pointerId && Math.hypot(e.clientX - t.x, e.clientY - t.y) <= 10) closeDock();
        };
        const onCancel = () => { tap = null; };
        document.addEventListener('pointerdown', onDown, true);
        document.addEventListener('pointerup', onUp, true);
        document.addEventListener('pointercancel', onCancel, true);
        return () => {
            if (observer) observer.disconnect();
            window.removeEventListener('resize', measure);
            window.removeEventListener('keydown', onKey);
            document.removeEventListener('pointerdown', onDown, true);
            document.removeEventListener('pointerup', onUp, true);
            document.removeEventListener('pointercancel', onCancel, true);
            body.style.paddingBottom = '';
            root.style.scrollPaddingBottom = '';
            root.style.removeProperty('--jp-dock');
        };
    }, [dockOn, selNo]);

    // 回到頂端鈕：控制列（樹頂）的底緣捲到凍結列底緣以上＝已經看不到控制列，才顯示。捲動時量（和凍結列的量法同一套，不另用 IntersectionObserver：它不知道凍結列蓋住多少）。
    // 位置在底部卡（或分頁列）上方：底部卡開著時 --jp-dock＝卡上緣到畫面底的高度（見上面的 effect）。直接跳（不平滑），焦點回控制列的「已填」晶片。
    useEffect(() => {
        if (state.mode !== 'tree' || !jobData) { setShowTop(false); return undefined; }
        const calc = () => {
            const row = bodyRef.current && bodyRef.current.querySelector('[data-jp-fillrow]');
            const bar = barRef.current;
            const show = !!row && !!bar && row.getBoundingClientRect().bottom <= bar.getBoundingClientRect().bottom;
            // 鍵盤使用者停在鈕上、用 Home／PageUp 捲回上面時鈕會消失：焦點移到控制列的「已填」晶片，不要掉到 body（Modern Web Guidance：scroll-position-aware-elements）
            const a = document.activeElement;
            if (!show && a && a.hasAttribute && a.hasAttribute('data-jp-top')) { const chip = row && row.querySelector('[data-jp-fill-chip]'); if (chip) chip.focus({ preventScroll: true }); }
            setShowTop(show);
        };
        calc();
        window.addEventListener('scroll', calc, { passive: true });
        window.addEventListener('resize', calc);
        return () => { window.removeEventListener('scroll', calc); window.removeEventListener('resize', calc); };
    }, [state.mode, jobData]);
    const goTop = () => {
        const chip = bodyRef.current && bodyRef.current.querySelector('[data-jp-fill-chip]');
        if (chip) chip.focus({ preventScroll: true });
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    };

    // 職業視窗：Esc 與點視窗外面關閉；開啟時焦點移到目前的職業（鍵盤使用者不必先 Tab 過整列）；關閉（Esc、選職業、× ）後焦點回職業晶片
    const closeJob = (focusBack) => {
        setJobOpen(false);
        if (focusBack && jobBtnRef.current) jobBtnRef.current.focus();
    };
    useEffect(() => {
        if (!jobOpen) return undefined;
        const current = popRef.current && popRef.current.querySelector('[data-pick-job][aria-pressed="true"]');
        if (current) current.focus({ preventScroll: true });
        const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[aria-modal="true"]')) closeJob(true); };
        const onDown = (e) => {
            const el = e.target;
            if (el && el.closest && (el.closest('#jobpanel-job-pop') || el.closest('[data-jp-job-chip]'))) return;
            closeJob(false);
        };
        window.addEventListener('keydown', onKey);
        document.addEventListener('pointerdown', onDown, true);
        return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown, true); };
    }, [jobOpen]);

    // 凍結列：電腦版（≥768px）網站標題列會凍結，凍結列釘在標題列下方；手機釘在畫面最上方（加到主畫面時在狀態列下方）。
    // 量「釘住的位置＋凍結列高度」存成 --jp-pad，同時設成整頁的 scroll-padding-top：鍵盤 Tab 移動焦點、scrollIntoView 時，
    // 目標不會被釘住的列蓋住（後續的列表跳轉也靠這個值，不另外加 scroll-margin）。釘住後加底部陰影，手機再補一條蓋住狀態列的底色。
    useEffect(() => {
        const root = document.documentElement;
        const update = () => {
            const bar = barRef.current;
            if (!bar) return;
            const headerSticks = window.matchMedia('(min-width: 768px)').matches;
            const header = document.querySelector('[data-app-header]');
            root.style.setProperty('--hdr-h', `${headerSticks && header ? Math.round(header.getBoundingClientRect().height) : 0}px`);
            const top = parseFloat(getComputedStyle(bar).top) || 0;
            const rect = bar.getBoundingClientRect();
            setBarStuck(window.scrollY > 0 && rect.top <= top + 1);
            const pad = `${Math.round(top + rect.height + 6)}px`;
            root.style.setProperty('--jp-pad', pad);
            root.style.scrollPaddingTop = pad;
        };
        update();
        window.addEventListener('scroll', update, { passive: true });
        window.addEventListener('resize', update);
        const observer = typeof ResizeObserver === 'function' && barRef.current ? new ResizeObserver(update) : null;
        if (observer) observer.observe(barRef.current);
        return () => {
            window.removeEventListener('scroll', update); window.removeEventListener('resize', update);
            if (observer) observer.disconnect();
            root.style.removeProperty('--jp-pad');
            root.style.scrollPaddingTop = '';
        };
    }, []);

    return (
        <main id="main-content" data-jobpanel-page="true" data-job={state.job} data-mode={state.mode} className="max-w-2xl mx-auto mt-4 px-3 md:px-5">
            <h2 id="jobpanel-title" tabIndex={-1} className="mb-2 text-xl font-extrabold text-slate-800 outline-hidden">{t('jobPanelTitle')}</h2>

            {/* 手機加到主畫面時狀態列是半透明的，凍結列釘住後，狀態列後面補一層底色，捲動的內容不會從時間、電量旁邊透出來 */}
            {barStuck && <div aria-hidden="true" data-jobpanel-status-cover="true" className="md:hidden fixed inset-x-0 top-0 h-[var(--safe-t)] bg-slate-100 z-20 pointer-events-none" />}

            <div ref={barRef} data-jobpanel-bar="true" data-stuck={barStuck ? 'true' : undefined}
                className={`sticky top-[var(--safe-t)] md:top-[var(--hdr-h,62px)] z-20 -mx-3 md:-mx-5 px-3 md:px-5 py-1.5 bg-slate-100 ${barStuck ? 'shadow-[0_8px_10px_-8px_rgba(15,23,42,0.35)]' : ''}`}>
                <div role="group" aria-label={t('jobPanelBarLabel')} className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5">
                    <button ref={jobBtnRef} type="button" data-jp-job-chip="true" aria-expanded={jobOpen} aria-controls="jobpanel-job-pop" aria-label={t('jobPanelJobBtn', jobAccName)}
                        onClick={() => setJobOpen(v => !v)}
                        className={`inline-flex items-center gap-1 min-h-[36px] pl-3.5 pr-2.5 rounded-full border border-transparent bg-slate-200/70 text-sm font-bold text-slate-800 hover:bg-slate-300/70 aria-expanded:ring-2 aria-expanded:ring-slate-500 cursor-pointer ${FOCUS_RING}`}>
                        {jobShort}
                        <ChevronDown aria-hidden="true" className="w-4 h-4 text-slate-600" />
                    </button>
                    {/* 「僅限持有」：開＝實心墨色＋打勾，關＝虛線（不靠顏色分辨） */}
                    <button type="button" data-jp-owned={state.ownedOnly ? 'on' : 'off'} aria-pressed={state.ownedOnly}
                        onClick={() => update({ ownedOnly: !state.ownedOnly })}
                        className={`inline-flex items-center gap-1 min-h-[36px] px-3 rounded-full border text-sm font-bold cursor-pointer ${FOCUS_RING} ${state.ownedOnly
                            ? 'bg-slate-800 border-slate-800 text-white hover:bg-slate-700'
                            : 'bg-white border-slate-300 border-dashed text-slate-600 hover:bg-slate-50'}`}>
                        {state.ownedOnly && <Check aria-hidden="true" className="w-4 h-4" />}
                        {t('ownedChipOn')}
                    </button>
                    <div role="group" aria-label={t('jobPanelModeLabel')} className="ml-auto inline-flex gap-0.5 p-0.5 rounded-full bg-white border border-slate-300">
                        {JOB_PANEL_MODES.map(m => {
                            const on = state.mode === m;
                            const Icon = MODE_ICON[m];
                            return (
                                <button key={m} type="button" data-jp-mode={m} aria-pressed={on} aria-label={t(MODE_KEY[m])} title={t(MODE_KEY[m])} onClick={() => update({ mode: m })}
                                    className={`inline-flex items-center justify-center h-8 w-10 rounded-full cursor-pointer ${FOCUS_RING} ${on ? 'bg-slate-800 text-white' : 'text-slate-700 hover:bg-slate-100'}`}>
                                    <Icon aria-hidden="true" className="w-[18px] h-[18px]" />
                                </button>
                            );
                        })}
                    </div>
                </div>
                {state.mode === 'list' && jobData && (
                    <div className="mt-0.5">
                        <JobPanelTags t={t} panels={jobData.panels} results={results} onJump={jumpTo} />
                    </div>
                )}
                {jobOpen && (
                    <div ref={popRef}>
                        <BarPopover id="jobpanel-job-pop" theme="neutral" title={t('jobPanelJobPop')} geom={null} onClose={() => closeJob(true)} closeLabel={t('refClose')}>
                            <div className="p-3">
                                <JobPicker scope="jobpanel" t={t} selectedJob={job} onSelectJob={(j) => { update({ job: j.name }); setSelNo(null); closeJob(true); }} />
                            </div>
                        </BarPopover>
                    </div>
                )}
            </div>

            <section ref={bodyRef} data-jobpanel-body="true" aria-label={t(job.name)} className="mt-3 min-h-[50vh]">
                {state.mode === 'list' && jobData && (
                    <JobPanelList t={t} lang={lang} jobData={jobData} results={results} qtyById={qtyById} onlyOwned={state.ownedOnly}
                        getShortName={getShortName} getDisplayName={getDisplayName} onPick={openDetail} onSeeAll={openAll} />
                )}
                {state.mode === 'tree' && jobData && fill.notice && (
                    <JobPanelNotice t={t} notice={fill.notice} onAuto={noticeAuto} onDismiss={noticeDismiss} />
                )}
                {state.mode === 'tree' && jobData && (
                    <div data-jobpanel-treebox="true" className="rounded-2xl border border-slate-200 bg-white px-2 pt-2.5 pb-3 shadow-xs">
                        {/* 配置控制列（不凍結，只在樹頂）：左「已填 N/10 ›」開配置視窗（0 格＝白底墨色實線框邀請去設定，有填＝淡底），右「自動填滿」直接填（沒有會變動的結果時變淡＋aria-disabled，不用 disabled 才不會掉焦點） */}
                        {fill.cur && fill.plan && (
                            <div data-jp-fillrow="true" className="mb-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-slate-100 pb-2.5">
                                <button type="button" data-jp-fill-chip="true" data-jp-fill-n={fill.cur.filled} aria-haspopup="dialog" aria-label={t('fillChipLabel', fill.cur.filled, fill.cur.total)}
                                    onClick={(e) => { e.currentTarget.focus({ preventScroll: true }); setFillOpen(true); }}
                                    className={`inline-flex items-center gap-0.5 min-h-[36px] rounded-full border text-sm font-bold tabular-nums cursor-pointer ${FOCUS_RING} ${fill.cur.filled === 0
                                        ? 'pl-[11px] pr-2 bg-white border-2 border-slate-800 text-slate-800 hover:bg-slate-50'
                                        : 'pl-3 pr-2 border-transparent bg-slate-200/70 text-slate-800 hover:bg-slate-300/70'}`}>
                                    {t('fillChip', fill.cur.filled, fill.cur.total)}
                                    <ChevronRight aria-hidden="true" className="w-4 h-4 text-slate-600" />
                                </button>
                                {/* 可多填時按鈕尾端多一顆「+N」小徽章（320 放不下「自動填滿（可多填 N 格）」整句）；完整句放在無障礙名稱與 title */}
                                <button type="button" data-jp-fillrow-auto="true" aria-disabled={fill.willChange ? undefined : 'true'}
                                    aria-label={fill.plan.gain > 0 ? t('fillAutoGain', fill.plan.gain) : undefined} title={fill.plan.gain > 0 ? t('fillAutoGain', fill.plan.gain) : undefined}
                                    onClick={() => { if (fill.willChange) fill.runAutoFill(); }}
                                    className={`ml-auto inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-full bg-slate-800 text-sm font-bold text-white ${FOCUS_RING} ${fill.willChange ? 'hover:bg-slate-700 cursor-pointer' : 'opacity-40 cursor-not-allowed'}`}>
                                    <Sparkles aria-hidden="true" className="w-4 h-4 shrink-0" />
                                    {t('fillAuto')}
                                    {fill.plan.gain > 0 && <span aria-hidden="true" data-jp-fillrow-gain={fill.plan.gain} className="rounded-full bg-white/25 px-1.5 text-xs font-bold leading-5 tabular-nums">+{fill.plan.gain}</span>}
                                </button>
                            </div>
                        )}
                        <JobPanelTreeLegend t={t} color={jobData.panels[0].color} />
                        <JobPanelTree t={t} jobName={t(job.name)} jobData={jobData} results={results} selNo={selNo} fill={fill} getShortName={getShortName}
                            onSelect={(p) => setSelNo(prev => (prev === p.no ? null : p.no))} />
                    </div>
                )}
            </section>

            {dockOn && (
                <>
                    <p role="status" className="sr-only">{t('jobPanelTreeSelected', selNo, results[selIdx].ownedCount, results[selIdx].matchCount)}</p>
                    <JobPanelDock t={t} lang={lang} dockRef={dockRef} panel={jobData.panels[selIdx]} result={results[selIdx]} onlyOwned={state.ownedOnly} qtyById={qtyById}
                        getShortName={getShortName} getDisplayName={getDisplayName} onPick={(m, el) => openDetail(m, jobData.panels[selIdx], el)}
                        onSeeAll={(el) => openAll(jobData.panels[selIdx], el)} onClose={closeDock}
                        place={place} placedAt={placedAt} onRemove={removePlaced} />
                </>
            )}

            {allIdx >= 0 && (
                <JobPanelAllSheet t={t} lang={lang} panel={jobData.panels[allIdx]} result={results[allIdx]} onlyOwned={state.ownedOnly} qtyById={qtyById}
                    getShortName={getShortName} getDisplayName={getDisplayName} onPick={openDetailFromAll} onClose={() => setAllNo(null)}
                    placedAt={state.mode === 'tree' ? placedAt : null} />
            )}
            {fillOpen && state.mode === 'tree' && jobData && fill.cur && fill.plan && (
                <JobPanelFillSheet t={t} jobLabel={t(job.name)} jobData={jobData} fill={fill} getShortName={getShortName}
                    onAuto={() => { setFillOpen(false); fill.runAutoFill(); }} onClear={() => { setFillOpen(false); fill.runClear(); }} onClose={() => setFillOpen(false)} />
            )}
            {/* 小面板放在「看全部」彈窗之後：疊在上面（Sheet 的層堆疊也依開啟順序） */}
            {detailMemory && detailPanel && (
                <JobPanelDetail t={t} lang={lang} memory={detailMemory} panel={detailPanel} jobData={jobData} owned={(qtyById.get(detailMemory.id) || 0) > 0}
                    name={getShortName(detailMemory)} fullName={getDisplayName(detailMemory)} onClose={() => setDetail(null)} actions={detailActions} />
            )}
            {showTop && (
                <button type="button" data-jp-top="true" aria-label={t('jobPanelToTop')} title={t('jobPanelToTop')} onClick={goTop}
                    style={{ right: 'max(0.75rem, calc((100vw - 42rem) / 2 + 0.75rem))' }}
                    className={`fixed z-[26] bottom-[calc(var(--jp-dock,var(--tab-total))+0.75rem)] md:bottom-[calc(var(--jp-dock,var(--safe-b))+0.75rem)] inline-flex items-center justify-center h-10 w-10 rounded-full bg-slate-800 text-white shadow-md hover:bg-slate-700 cursor-pointer ${FOCUS_RING}`}>
                    <ArrowUp aria-hidden="true" className="w-5 h-5" />
                </button>
            )}
            {/* 變更結果（放入／換成／移過來／移除／清除／自動填滿）不出提示條，只給讀屏朗讀；畫面上看得到的是控制列的「已填 N/10」與樹上的幣 */}
            <p role="status" data-jp-live="true" className="sr-only">{fill.announcement.text}{fill.announcement.n % 2 === 1 ? '\u00A0' : ''}</p>
        </main>
    );
};
