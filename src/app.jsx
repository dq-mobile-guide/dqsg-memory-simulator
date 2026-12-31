// 主畫面（App 元件）：條件狀態、計算、結果顯示都在這裡；可重用的小元件放在 ui/，純邏輯放在 logic/。

import { buildBackup } from './data/backup.js';
import { INITIAL_OWNED, applyQtyChanges, clearOwned, listResolvedOwned, resolveOwnedQty, sameEntries, saveOwned, totalQty } from './data/owned.js';
import { INITIAL_SAVED, clearSavedSettings, memoryKey, resolveExcluded, saveSettings } from './data/settings.js';
import { INITIAL_UI_FLAGS, clearUiFlags, saveUiFlags } from './data/ui-flags.js';
import { INITIAL_THEME, THEME_KEY, applyThemePref, clearThemePref, loadThemePref, saveThemePref } from './data/theme.js';
import { clearOwnedView } from './data/owned-view-state.js';
import { clearFillState } from './data/job-panel-fill-state.js';
import { clearJobPanelState } from './data/job-panel-state.js';
import { FALLBACK_MEMORIES, INITIAL_CACHED_MEMORIES, fetchMemoriesFromSheet, saveCachedMemories } from './data/source.js';
import { DICTIONARY, detectInitialLang } from './i18n.js';
import { buildEffectCatalog, effectFullLabel, effectShortLabel, requirementLabel } from './logic/effect-catalog.js';
import { elementOfKind } from './logic/effect-kinds.js';
import { findMatchingEffect, fitRequirementsToSlots } from './logic/effects.js';
import { DEFAULT_JOB, DEFAULT_LEVEL, JOB_CATEGORIES, calculateCostByLevel, effectiveLevel, isJobAdvanced, levelChoices } from './logic/jobs.js';
import { computeReference, mainAttackKey } from './logic/reference.js';
import { STAR_MARK, computeCombinations, getStarSlotIndex, isStarEffect, isStarPriorityMemory } from './logic/solver.js';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from './react.js';
import { COLOR_BADGE_STYLES, COLOR_STYLES, DEFAULT_EXPANDED_COUNT, FOCUS_RING, REF_PILLS, HOT_CELL, REF_THEMES, SORT_HIGHLIGHT, SORT_ICONS, STAT_DEFS, copyText, getPageUrl, jobChipNames } from './ui/common.js';
import { BackupDialog } from './ui/backup-dialog.jsx';
import { BarPopover, ExcludedPop, FxPop, JobCostPop, JobPicker, OwnedOnlyPop, SortPop } from './ui/bar-pops.jsx';
import { EffectPicker } from './ui/effect-picker.jsx';
import { useMediaQuery } from './ui/hooks.js';
import { Sheet } from './ui/sheet.jsx';
import { ElementIcon } from './ui/element-icon.jsx';
import { ExcludeConfirmDialog } from './ui/exclude-dialog.jsx';
import { Activity, AlertCircle, ArrowDown, Ban, Calculator, Check, ChevronDown, Coins, Copy, Globe, Info, RefreshCw, RotateCcw, Settings2, Sparkles, Star, Sword, Undo2 } from './ui/icons.jsx';
import { MemoryPortrait, PortraitCost } from './ui/memory-portrait.jsx';
import { BottomTabBar, HeaderTabs, NewFeatureBanner } from './ui/nav.jsx';
import { getInstallSnapshot, promptInstall, subscribeInstall } from './data/install.js';
import { InstallBanner, InstallHelp } from './ui/install.jsx';
import { JobPanelPage } from './ui/job-panel-page.jsx';
import { OwnedPage } from './ui/owned-page.jsx';
import { SettingsPage } from './ui/settings-page.jsx';
import { SortSelect } from './ui/sort-select.jsx';
import { useRoute } from './ui/use-route.js';

// === 主程式 Component ===
export function App() {
    // 語言狀態
    const [lang, setLang] = useState(detectInitialLang);

    const defaultJob = DEFAULT_JOB;

    // 職業、等級、排除清單取自上次的本機紀錄（沒有或不合法就是預設值）；其餘設定一律用預設值
    const [selectedJob, setSelectedJob] = useState(INITIAL_SAVED.job);
    const [sortBy, setSortBy] = useState(INITIAL_SAVED.job.recommendedSort);

    const [selectedLevelOption, setSelectedLevelOption] = useState(INITIAL_SAVED.level);
    const [manualCostLimit, setManualCostLimit] = useState(INITIAL_SAVED.manualCost);
    // 輸入框顯示的文字；只有合法數字才會同步到 manualCostLimit
    const [manualCostText, setManualCostText] = useState(String(INITIAL_SAVED.manualCost));

    const [requirements, setRequirements] = useState([]);   // 特殊效果條件：[{ kind, thr, min }]（min = 保證張數）
    const [effectQuery, setEffectQuery] = useState('');
    // 已有快取就能立刻對回記憶體；沒有快取時，等資料載入後再對回（pendingExcludedRef 放尚未對回的已存清單）
    const [excludedMemories, setExcludedMemories] = useState(() => resolveExcluded(INITIAL_SAVED.excluded, INITIAL_CACHED_MEMORIES || []));
    const pendingExcludedRef = useRef(INITIAL_CACHED_MEMORIES ? [] : INITIAL_SAVED.excluded);
    const excludedRef = useRef(excludedMemories);
    excludedRef.current = excludedMemories;
    // 忽略排除清單（清單保留，用全部記憶體計算）：設定頁的開關，會記在這台裝置；清單是空的就沒有東西可忽略
    const [ignoreExclusions, setIgnoreExclusions] = useState(INITIAL_SAVED.ignoreExcluded && INITIAL_SAVED.excluded.length > 0);

    // 持有記憶體：存「編號與名稱」的清單（entries），對回目前資料後得到 id → 張數。「僅限持有」是設定頁的開關，同樣會記住。
    const [ownedEntries, setOwnedEntries] = useState(INITIAL_OWNED.entries);
    const [ownedAnswered, setOwnedAnswered] = useState(INITIAL_OWNED.answered); // 第一次進入持有頁的詢問回答過了嗎
    const [ownedOnly, setOwnedOnly] = useState(INITIAL_SAVED.ownedOnly);
    const [uiFlags, setUiFlags] = useState(INITIAL_UI_FLAGS);                    // NEW 標示與橫幅的已讀狀態
    const install = useSyncExternalStore(subscribeInstall, getInstallSnapshot, getInstallSnapshot); // 能不能「加到主畫面」：{ kind: 'prompt' | 'ios' | 'none' }
    const [installHelp, setInstallHelp] = useState(false);                        // iPhone／iPad 的步驟說明
    const installBusy = useRef(false);
    const [themePref, setThemePref] = useState(INITIAL_THEME);                    // 外觀：auto（跟隨系統）／light／dark
    const [route, navigate] = useRoute();                                       // 目前頁面：compose | owned | jobpanel | settings
    const [backupMode, setBackupMode] = useState(null);                         // 備份視窗：'export' | 'import' | null
    const scrollByRoute = useRef({});
    const prevRouteRef = useRef(route);

    const [results, setResults] = useState([]);
    // 計算當下的職業格子、Cost 上限與排序，結果卡片依此顯示，避免設定變動後與舊結果對不上。
    // 在第一次計算完成前為 null。
    const [resultMeta, setResultMeta] = useState(null);
    const hasComputedRef = useRef(false);

    const [copiedKey, setCopiedKey] = useState(null); // 'r<index>'，短暫顯示「已複製」
    const [toast, setToast] = useState(null);         // { kind: 'exclude', id, label }、{ kind: 'info', message }、{ kind: 'action', message, actionLabel, onAction, duration }
    const resultsRef = useRef(null);
    const headerRef = useRef(null);   // 網站標題列（量高度用）
    const refBarRef = useRef(null);   // 凍結的「條件與上限」列
    const [reference, setReference] = useState(null);   // 同條件下的最高 攻／魔、綜合評分（與 results 同時更新）
    const [refPreview, setRefPreview] = useState(null); // 凍結列點開的最高組合：'main' | 'comp' | null（一次只顯示一組）
    const [notchX, setNotchX] = useState(null);           // 預覽面板小箭頭的水平位置（px）
    const [previewTop, setPreviewTop] = useState(null);   // 預覽面板上緣位置（px，從凍結列頂端算起）：貼在被點的最高值按鈕正下方
    const [barPop, setBarPop] = useState(null);         // 凍結列膠囊點開的簡易視窗：'job' | 'sort' | 'fx' | 'ex' | null（與最高組合預覽一次只開一個）
    const [popGeom, setPopGeom] = useState(null);         // 簡易視窗的位置與小箭頭
    const [barStuck, setBarStuck] = useState(false);    // 凍結列目前是否已釘在畫面上方（只用來加陰影）
    const refocusResultsRef = useRef(false); // 排除確認後，結果重算完要把焦點移到結果標題（原本的頭像按鈕會被換掉）
    const [resultsVisible, setResultsVisible] = useState(false);

    // 版面狀態：lg 以下設定面板預設收合；說明與特殊效果預設收合；結果預設只展開前幾組
    const [settingsOpen, setSettingsOpen] = useState(false);
    const isDesktop = useMediaQuery('(min-width: 1024px)'); // 桌面：左欄固定顯示條件面板；手機：點凍結列的「條件」開抽屜
    const [showScoreInfo, setShowScoreInfo] = useState(false);
    const [showSlotInfo, setShowSlotInfo] = useState(false); // 目前選的職業的格子配置與說明，預設收合（不存本機紀錄）
    const [viewMode, setViewMode] = useState('compact'); // 結果顯示方式：compact 簡潔（預設）／top3 只展開前 3 組／all 全部展開
    const [detailed, setDetailed] = useState(false);   // 完整細節：每格顯示全部能力，並展開與 #1 相同的格（簡潔模式下不會是 true）
    const [pendingExclude, setPendingExclude] = useState(null); // 等待確認排除的記憶體
    const [expandOverrides, setExpandOverrides] = useState({}); // 個別結果卡的展開/收合（以組合為 key）

    const [memoriesDatabase, setMemoriesDatabase] = useState(INITIAL_CACHED_MEMORIES || []);
    const [isFetchingData, setIsFetchingData] = useState(!INITIAL_CACHED_MEMORIES);
    // type: loading | success（可帶 issueCount：資料檢查發現的異常數）| cached（顯示快取、背景更新中）| cachedError（更新失敗、沿用快取）| error（改用備用資料）
    const [fetchStatus, setFetchStatus] = useState(
        INITIAL_CACHED_MEMORIES ? { type: 'cached', count: INITIAL_CACHED_MEMORIES.length } : { type: 'loading', count: 0 }
    );

    const isAdvanced = isJobAdvanced(selectedJob.name);
    const isManual = selectedLevelOption === 'manual';
    const jobLevel = effectiveLevel(isManual ? DEFAULT_LEVEL : Number(selectedLevelOption), isAdvanced);
    // 選單顯示值；selectedLevelOption 保留使用者選的原值（也是寫進本機紀錄與備份的值）
    const shownLevelOption = isManual ? 'manual' : String(jobLevel);
    const autoCalculatedCost = calculateCostByLevel(jobLevel, isAdvanced);
    const effectiveCostLimit = isManual ? manualCostLimit : autoCalculatedCost;
    const manualCostInvalid = manualCostText === '' || Number(manualCostText) < 1;

    // 特殊效果目錄，以及選擇器統計「符合張數」用的記憶體（Cost 不超過上限、沒被排除）
    const effectCatalog = useMemo(() => buildEffectCatalog(memoriesDatabase), [memoriesDatabase]);
    const activeExcluded = useMemo(() => ignoreExclusions ? [] : excludedMemories, [ignoreExclusions, excludedMemories]);
    // 持有：id → 張數。「僅限持有」開著、而且至少標記了一隻持有時，編成只用持有的記憶體；候選池 ＝ 持有 − 排除
    const ownedQtyById = useMemo(() => resolveOwnedQty(ownedEntries, memoriesDatabase), [ownedEntries, memoriesDatabase]);
    const ownedCount = ownedQtyById.size;
    const ownedLimitActive = ownedOnly && ownedCount > 0;
    const ownedIdsKey = ownedLimitActive ? [...ownedQtyById.keys()].sort((a, b) => a - b).join(',') : '';
    const ownedPoolIds = useMemo(() => (ownedLimitActive ? new Set(ownedQtyById.keys()) : null), [ownedLimitActive, ownedIdsKey]);
    const poolDatabase = useMemo(
        () => memoriesDatabase.filter(m => !activeExcluded.includes(m.id) && (!ownedPoolIds || ownedPoolIds.has(m.id))),
        [memoriesDatabase, activeExcluded, ownedPoolIds]
    );
    const selectableMemories = useMemo(
        () => poolDatabase.filter(m => m.cost <= effectiveCostLimit),
        [poolDatabase, effectiveCostLimit]
    );

    // 翻譯函數
    const t = (key, ...args) => {
        const dict = DICTIONARY[lang];
        if (!dict) return key;

        // 處理雙色格翻譯 (例如：黃色/綠色)
        if (typeof key === 'string' && key.includes('/')) {
            return key.split('/').map(k => dict[k] || k).join('/');
        }

        const val = dict[key];
        if (typeof val === 'function') return val(...args);
        return val || key;
    };

    // 語言初始值在 useState 以 detectInitialLang 決定，不在 effect 內再切換（避免觸發重複載入）

    // 其他分頁改了外觀（設定頁的選擇存在 localStorage）時，這個分頁跟著變
    useEffect(() => {
        const onStorage = (e) => {
            if (e.key !== null && e.key !== THEME_KEY) return;   // key 為 null＝整個儲存空間被清掉
            const p = loadThemePref();
            applyThemePref(p);
            setThemePref(p);
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, []);

    // 監聽語言改變以更新網頁 Meta 資訊
    useEffect(() => {
        document.documentElement.lang = lang;
        document.title = lang === 'ja'
            ? 'DQSG メモリ編成シミュレーター | ドラクエスマグロ攻略'
            : 'DQSG 記憶體編成模擬器 | 最佳化自動計算';

        const metaDesc = document.querySelector('meta[name="description"]');
        if (metaDesc) {
            metaDesc.content = lang === 'ja'
                ? 'ドラゴンクエストスマッシュグロウ（ドラクエスマグロ）のメモリ編成を自動計算するシミュレーターです。職業やコスト上限、必須の特殊効果に合わせて、おすすめのメモリ編成を検索できます。'
                : 'DQSG (Dragon Quest Smash/Grow) 記憶體最佳化編成模擬器，自動根據職業與Cost上限計算最強能力值組合。';
        }
    }, [lang]);

    // 載入記憶體資料：只在頁面開啟時執行一次。
    // 有快取就已先用快取顯示（見上方 state 初始值），這裡再於背景向 Google Sheets 取最新資料。
    useEffect(() => {
        let cancelled = false;
        const cachedJson = INITIAL_CACHED_MEMORIES ? JSON.stringify(INITIAL_CACHED_MEMORIES) : null;

        const applyData = (data) => {
            setMemoriesDatabase(data);
            // id 是列號，資料更新後可能位移：把目前的排除清單（或還沒對回的已存清單）用名稱／編號對回新資料，而不是清空
            const oldDb = INITIAL_CACHED_MEMORIES || [];
            const entries = [
                ...pendingExcludedRef.current,
                ...excludedRef.current.map(id => oldDb.find(m => m.id === id)).filter(Boolean).map(memoryKey)
            ];
            pendingExcludedRef.current = [];
            setExcludedMemories(resolveExcluded(entries, data));
        };

        fetchMemoriesFromSheet()
            .then(({ memories: fresh, issues }) => {
                if (cancelled) return;
                saveCachedMemories(fresh);
                // 內容沒變就不重設資料，避免動到使用者目前的結果與排除清單
                if (JSON.stringify(fresh) !== cachedJson) applyData(fresh);
                setFetchStatus({ type: 'success', count: fresh.length, issueCount: issues.filter(x => x.level === 'warn').length });
            })
            .catch(error => {
                console.warn('API Error:', error);
                if (cancelled) return;
                if (INITIAL_CACHED_MEMORIES) {
                    setFetchStatus({ type: 'cachedError', count: INITIAL_CACHED_MEMORIES.length });
                } else {
                    applyData(FALLBACK_MEMORIES);
                    setFetchStatus({ type: 'error', count: 0 });
                }
            })
            .finally(() => {
                if (!cancelled) setIsFetchingData(false);
            });

        return () => { cancelled = true; };
    }, []);

    // 資料載入或更新後，移除資料庫裡已不存在的特殊效果條件
    useEffect(() => {
        if (isFetchingData) return;
        setRequirements(prev => {
            const next = prev.filter(r => effectCatalog.byKind.has(r.kind));
            return next.length === prev.length ? prev : next;
        });
    }, [isFetchingData, effectCatalog]);

    // 本機紀錄：職業、等級、排除清單有變就存起來。
    // 資料還沒載入時不動已存的排除清單；用備用資料（連線失敗）時只更新職業與等級，排除清單沿用已存的。
    useEffect(() => {
        if (memoriesDatabase.length === 0) return;
        const entries = fetchStatus.type === 'error' ? undefined
            : excludedMemories.map(id => memoriesDatabase.find(m => m.id === id)).filter(Boolean).map(memoryKey);
        saveSettings({
            job: selectedJob.name, level: selectedLevelOption, manualCost: isManual ? manualCostLimit : undefined,
            ownedOnly, ignoreExcluded: fetchStatus.type === 'error' ? undefined : ignoreExclusions
        }, entries);
    }, [selectedJob, selectedLevelOption, isManual, manualCostLimit, excludedMemories, memoriesDatabase, fetchStatus.type, ownedOnly, ignoreExclusions]);

    // 持有紀錄：有變就存。資料更新後把項目的名稱與編號改成目前資料的寫法（備用資料時不動，免得被假資料改寫）
    useEffect(() => {
        if (memoriesDatabase.length === 0 || fetchStatus.type === 'error') return;
        setOwnedEntries(prev => {
            const next = applyQtyChanges(prev, memoriesDatabase, new Map());
            return sameEntries(prev, next) ? prev : next;
        });
    }, [memoriesDatabase, fetchStatus.type]);
    useEffect(() => { saveOwned(ownedEntries, ownedAnswered); }, [ownedEntries, ownedAnswered]);
    useEffect(() => { saveUiFlags(uiFlags); }, [uiFlags]);

    // 進過持有頁、職業面板頁，各自的 NEW 標示就不再出現（旗標彼此獨立）
    useEffect(() => {
        if (route === 'owned' && !uiFlags.ownedSeen) setUiFlags(prev => ({ ...prev, ownedSeen: true }));
        if (route === 'jobpanel' && !uiFlags.jobPanelSeen) setUiFlags(prev => ({ ...prev, jobPanelSeen: true }));
    }, [route, uiFlags.ownedSeen, uiFlags.jobPanelSeen]);
    const navSeen = { owned: uiFlags.ownedSeen, jobpanel: uiFlags.jobPanelSeen };

    // 換頁：記住離開那頁的捲動位置；編成頁回來時還原（狀態本來就留著），其他頁從頂端開始。彈出的視窗一律關閉，焦點移到新頁的標題。
    useLayoutEffect(() => {
        const prev = prevRouteRef.current;
        if (prev === route) return;
        scrollByRoute.current[prev] = window.scrollY;
        prevRouteRef.current = route;
        setBarPop(null); setRefPreview(null);
        window.scrollTo(0, route === 'compose' ? (scrollByRoute.current.compose || 0) : 0);
        const heading = document.getElementById({ owned: 'owned-title', jobpanel: 'jobpanel-title', settings: 'settings-page-title' }[route] || 'results-title');
        if (heading) { heading.setAttribute('tabindex', '-1'); heading.focus({ preventScroll: true }); }
    }, [route]);

    // 條件改變時自動重算。計算只要幾毫秒，延遲一下是為了合併連續操作（例如輸入數字）。
    // 舊結果會留在畫面上直到新結果出現，所以不會閃爍。
    useEffect(() => {
        if (isFetchingData) return;
        const handle = setTimeout(() => {
            const snapshot = { jobName: selectedJob.name, slots: selectedJob.slots, costLimit: effectiveCostLimit, sortBy, requirements };
            try {
                const activeDatabase = poolDatabase;
                setResults(computeCombinations(activeDatabase, snapshot.costLimit, sortBy, requirements, snapshot.slots, snapshot.jobName));
                // 同職業、同 Cost、同排除清單、但不指定特殊效果時，「依主攻排序」「依綜合評分排序」的第 1 名，當作每張結果卡比較的上限
                // 最高值不套用特殊效果條件（職業、Cost、排除清單照常套用），所以條件傳空陣列
                setReference(computeReference(activeDatabase, snapshot.costLimit, [], snapshot.slots, snapshot.jobName));
            } catch (error) {
                console.error('Simulation error:', error);
                setResults([]);
                setReference(null);
            }
            setResultMeta(snapshot);
            hasComputedRef.current = true;
        }, hasComputedRef.current ? 120 : 30);
        return () => clearTimeout(handle);
    }, [isFetchingData, selectedJob, sortBy, effectiveCostLimit, requirements, poolDatabase]);

    // 排除清單清空了，就沒有東西可以「忽略」：自動關掉忽略
    // （資料還在載入、排除清單還沒對回記憶體時不要動它，否則記住的開關會在載入前被關掉）
    useEffect(() => {
        if (!isFetchingData && excludedMemories.length === 0 && ignoreExclusions) setIgnoreExclusions(false);
    }, [isFetchingData, excludedMemories, ignoreExclusions]);

    // 排除後結果重算、頭像按鈕被換掉時，鍵盤焦點改放在結果標題，不會掉回頁面最上層
    useEffect(() => {
        if (!refocusResultsRef.current) return;
        refocusResultsRef.current = false;
        const heading = document.getElementById('results-title');
        if (heading) { heading.setAttribute('tabindex', '-1'); heading.focus({ preventScroll: true }); }
    }, [results]);

    // 提示訊息數秒後自動消失
    useEffect(() => {
        if (!toast) return;
        const handle = setTimeout(() => setToast(null), toast.duration || 6000);
        return () => clearTimeout(handle);
    }, [toast]);

    // 「已複製」只顯示一下
    useEffect(() => {
        if (copiedKey === null) return;
        const handle = setTimeout(() => setCopiedKey(null), 2000);
        return () => clearTimeout(handle);
    }, [copiedKey]);

    const hasResults = !!resultMeta && results.length > 0;
    const barVisible = !!resultMeta; // 凍結列在第一次計算完成後一直顯示（沒有結果時也要能取消條件、恢復排除的記憶體）

    // 凍結列：量網站標題列的高度（≥768px 標題列會凍結，其餘為 0）當作釘住的位置，並判斷是否已釘住（加陰影用）。
    // 同時把「標題列＋凍結列」的高度存成 --ref-pad，結果卡片裡的按鈕用它當 scroll-margin-top，鍵盤移動焦點時不會被釘住的列蓋住。
    useEffect(() => {
        if (!barVisible) return undefined;
        const update = () => {
            const headerSticks = window.matchMedia('(min-width: 768px)').matches && !!headerRef.current;
            const offset = headerSticks ? Math.round(headerRef.current.getBoundingClientRect().height) : 0;
            document.documentElement.style.setProperty('--hdr-h', `${offset}px`);
            const bar = refBarRef.current;
            setBarStuck(!!bar && window.scrollY > 0 && bar.getBoundingClientRect().top <= offset + 1);
            document.documentElement.style.setProperty('--ref-pad', `${offset + (bar ? Math.ceil(bar.getBoundingClientRect().height) : 0) + 6}px`);
        };
        update();
        window.addEventListener('scroll', update, { passive: true });
        window.addEventListener('resize', update);
        // 條件標籤增減造成凍結列高度改變時也要重新量
        const observer = typeof ResizeObserver === 'function' && refBarRef.current ? new ResizeObserver(update) : null;
        if (observer) observer.observe(refBarRef.current);
        return () => {
            window.removeEventListener('scroll', update); window.removeEventListener('resize', update);
            if (observer) observer.disconnect();
            document.documentElement.style.removeProperty('--ref-pad');
        };
    }, [barVisible, hasResults]);

    // 最高組合預覽面板上緣的小箭頭：對準被點的最高值按鈕（面板寬度、按鈕位置會隨視窗與語言改變，所以要量）
    useLayoutEffect(() => {
        if (!refPreview || !reference) { setNotchX(null); setPreviewTop(null); return undefined; }
        const place = () => {
            const bar = refBarRef.current;
            const btn = bar && bar.querySelector(`[data-ref-btn="${refPreview}"]`);
            const panel = document.getElementById('ref-preview');
            if (!btn || !panel) return;
            const b = btn.getBoundingClientRect();
            const p = panel.getBoundingClientRect();
            // 面板上緣貼在按鈕正下方（蓋住凍結列下面幾列），小箭頭才會直接指到按鈕；10px = 箭頭突出的 9px + 1px 間隙
            setPreviewTop(Math.round(b.bottom - bar.getBoundingClientRect().top + 10));
            // 面板有 2px 邊框，絕對定位以內緣為準；箭頭寬 16px，離左右邊至少留 14px 不要蓋到圓角
            setNotchX(Math.round(Math.max(14, Math.min(b.left + b.width / 2 - p.left - 2, p.width - 18))));
        };
        place();
        window.addEventListener('resize', place);
        return () => window.removeEventListener('resize', place);
    }, [refPreview, reference, lang, hasResults]);

    // 沒有最高值資料（連不指定特殊效果都湊不出組合）時不可能還開著預覽
    useEffect(() => { if (!reference) setRefPreview(null); }, [reference]);

    // Esc 關閉最高組合預覽；若有對話框開著（它們自己處理 Esc），就不重複處理
    useEffect(() => {
        if (!refPreview) return undefined;
        const onKey = (e) => {
            if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
            const panel = document.getElementById('ref-preview');
            const refocus = !!panel && panel.contains(document.activeElement);
            const key = refPreview;
            setRefPreview(null);
            if (refocus) requestAnimationFrame(() => { const btn = document.querySelector(`[data-ref-btn="${key}"]`); if (btn) btn.focus(); });
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [refPreview]);

    // 膠囊簡易視窗：位置（手機貼滿凍結列寬度，≥768px 固定寬度並盡量對齊膠囊）與小箭頭
    useLayoutEffect(() => {
        if (!barPop) { setPopGeom(null); return undefined; }
        const place = () => {
            const bar = refBarRef.current;
            const btn = bar && bar.querySelector(`[data-ref-chip="${barPop}"]`);
            if (!btn) return;
            const bb = bar.getBoundingClientRect();
            const b = btn.getBoundingClientRect();
            const wide = window.matchMedia('(min-width: 768px)').matches;
            const width = wide ? Math.min(440, bb.width - 16) : bb.width - 16;
            const left = wide ? Math.round(Math.max(8, Math.min(b.left - bb.left - 12, bb.width - 8 - width))) : 8;
            const notchX = Math.round(Math.max(14, Math.min(b.left + b.width / 2 - (bb.left + left) - 2, width - 18)));
            setPopGeom({ wide, left, width, notchX, top: Math.round(b.bottom - bb.top + 10) });
        };
        place();
        window.addEventListener('resize', place);
        return () => window.removeEventListener('resize', place);
    }, [barPop, lang, hasResults, requirements.length, excludedMemories.length]);

    // 沒有結果、或視窗對應的標籤已消失（最後一個條件被取消、排除清單清空）時關閉
    useEffect(() => {
        if (!barVisible || (barPop === 'fx' && requirements.length === 0) || (barPop === 'ex' && excludedMemories.length === 0)) setBarPop(null);
    }, [barVisible, barPop, requirements.length, excludedMemories.length]);

    // Esc、點視窗與膠囊以外的地方關閉
    useEffect(() => {
        if (!barPop) return undefined;
        const onKey = (e) => {
            if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
            const key = barPop;
            setBarPop(null);
            requestAnimationFrame(() => { const btn = document.querySelector(`[data-ref-chip="${key}"]`); if (btn) btn.focus(); });
        };
        const onDown = (e) => {
            const el = e.target;
            if (el && el.closest && (el.closest('#bar-pop') || el.closest('[data-ref-chip]'))) return;
            setBarPop(null);
        };
        window.addEventListener('keydown', onKey);
        document.addEventListener('pointerdown', onDown, true);
        return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown, true); };
    }, [barPop]);

    const toggleBarPop = (key) => {
        if (barPop === key) { setBarPop(null); return; }
        setRefPreview(null);
        setBarPop(key);
    };

    // 手機上，結果不在畫面內時顯示底部的「查看結果」捷徑
    useEffect(() => {
        const el = resultsRef.current;
        if (!hasResults || !el || typeof IntersectionObserver === 'undefined') {
            setResultsVisible(false);
            return;
        }
        const observer = new IntersectionObserver(([entry]) => setResultsVisible(entry.isIntersecting));
        observer.observe(el);
        return () => observer.disconnect();
    }, [hasResults]);

    const getDisplayName = (mem) => {
        if (lang === 'zh-TW') {
            return mem.cName ? `${mem.jpName} (${mem.cName})` : mem.jpName;
        }
        return mem.jpName;
    };

    const handleJobSelect = (job) => {
        setSelectedJob(job);
        setSortBy(job.recommendedSort);
        // 格數變少（例如上級職 4 格 → 基本職 3 格）時，條件的保證張數合計可能超過新的格數，自動調整並提示
        const fit = fitRequirementsToSlots(requirements, job.slots.length);
        if (fit.changed) {
            setRequirements(fit.next);
            setToast({ kind: 'info', message: t('noticeJobSlots', job.slots.length, fit.dropped, fit.lowered) });
        }
    };

    const handleManualCostChange = (e) => {
        const text = e.target.value.replace(/[^0-9]/g, '').slice(0, 3);
        setManualCostText(text);
        if (text !== '' && Number(text) >= 1) setManualCostLimit(Number(text));
    };

    // 離開輸入框時，若內容不合法就還原成目前有效的數值
    const handleManualCostBlur = () => setManualCostText(String(manualCostLimit));

    // 點頭像排除前先跳確認：頭像整張都能點，避免滑動時誤觸（簡潔模式與展開卡片共用）。展開卡片裡的 ⊘ 按鈕是專用小按鈕，不需確認。
    const requestExclude = (mem) => setPendingExclude(mem);
    const confirmExclude = () => {
        if (pendingExclude) { handleExcludeMemory(pendingExclude); refocusResultsRef.current = true; }
        setPendingExclude(null);
    };

    // 排除一張記憶體。正在「忽略排除清單」時再排除：一律先關掉忽略（否則排除了卻看不到結果變化）。
    // 該記憶體已在清單中（忽略時它會出現在結果裡）：不重複加入，只重新套用排除清單並提示。
    const handleExcludeMemory = (mem) => {
        const wasIgnoring = ignoreExclusions;
        const already = excludedMemories.includes(mem.id);
        if (wasIgnoring) setIgnoreExclusions(false);
        if (already) {
            if (wasIgnoring) setToast({ kind: 'info', message: t('alreadyExcludedToast', getDisplayName(mem)) });
            return;
        }
        setExcludedMemories(prev => prev.includes(mem.id) ? prev : [...prev, mem.id]);
        setToast({ kind: 'exclude', id: mem.id, label: getDisplayName(mem), reapplied: wasIgnoring });
    };

    const handleRestoreMemory = (id) => {
        if (excludedMemories.length <= 1) refocusResultsRef.current = true; // 最後一張恢復後，標籤會消失，焦點改放結果標題
        setExcludedMemories(prev => prev.filter(eid => eid !== id));
        setToast(prev => (prev && prev.kind === 'exclude' && prev.id === id) ? null : prev);
    };

    const handleRestoreAll = () => {
        refocusResultsRef.current = true;
        setExcludedMemories([]);
        setIgnoreExclusions(false);
        setToast(prev => (prev && prev.kind === 'exclude') ? null : prev);
    };

    const handleReset = () => {
        setSelectedJob(defaultJob);
        setSortBy(defaultJob.recommendedSort);
        setSelectedLevelOption(String(DEFAULT_LEVEL));
        setManualCostLimit(255);
        setManualCostText('255');
        setRequirements([]);
        setEffectQuery('');
        setExcludedMemories([]);
        setIgnoreExclusions(false);
        setOwnedOnly(false);
        setToast(null);
        pendingExcludedRef.current = [];
        clearSavedSettings();
    };

    // === 持有記憶體 ===
    const handleOwnedSetMany = (changes) => setOwnedEntries(prev => applyQtyChanges(prev, memoriesDatabase, changes));
    const handleOwnedSetQty = (mem, qty) => handleOwnedSetMany(new Map([[mem.id, qty]]));

    // 第一次進入持有頁的詢問：全部設為持有（各 1 張，可復原）／匯入備份／保持空白（關掉視窗也是這個）
    const handleFirstRun = (choice) => {
        setOwnedAnswered(true);
        if (choice === 'import') { setBackupMode('import'); return; }
        if (choice !== 'all') return;
        const on = new Map(memoriesDatabase.map(m => [m.id, 1]));
        const off = new Map(memoriesDatabase.map(m => [m.id, 0]));
        handleOwnedSetMany(on);
        setToast({ kind: 'action', duration: 5000, message: t('ownedBulkSet', on.size), actionLabel: t('undo'), onAction: () => { handleOwnedSetMany(off); setToast(null); } });
    };

    // === 備份 ===
    const buildExportText = () => buildBackup({
        job: selectedJob.name, level: selectedLevelOption, manualCost: manualCostLimit,
        excluded: excludedMemories.map(id => memoriesDatabase.find(m => m.id === id)).filter(Boolean).map(memoryKey),
        owned: listResolvedOwned(ownedEntries, memoriesDatabase)
    });
    const summarizeBackup = (data) => {
        const parts = [];
        if (data.owned) { const map = resolveOwnedQty(data.owned, memoriesDatabase); parts.push(t('backupSumOwned', map.size, totalQty(map))); }
        if (data.excluded) parts.push(t('backupSumExcluded', resolveExcluded(data.excluded, memoriesDatabase).length));
        if (data.job) parts.push(t('backupSumJob', t(data.job)));
        // 摘要寫匯入後畫面會顯示的等級（基本職最高 55）
        if (data.level) parts.push(data.level === 'manual' ? t('backupSumCost', data.manualCost)
            : t('backupSumLevel', effectiveLevel(Number(data.level), isJobAdvanced(data.job || selectedJob.name))));
        return t('backupSumPrefix') + parts.join(' · ');
    };
    // 匯入：有讀到的項目取代目前的（備份裡沒有的項目維持原樣）
    const applyBackup = (data) => {
        if (data.job) {
            const job = JOB_CATEGORIES.flatMap(c => c.jobs).find(j => j.name === data.job);
            if (job) handleJobSelect(job);
        }
        if (data.level) {
            setSelectedLevelOption(data.level);
            if (data.level === 'manual') { setManualCostLimit(data.manualCost); setManualCostText(String(data.manualCost)); }
        }
        let excludedCount = excludedMemories.length;
        if (data.excluded) {
            const ids = resolveExcluded(data.excluded, memoriesDatabase);
            pendingExcludedRef.current = [];
            setExcludedMemories(ids);
            excludedCount = ids.length;
        }
        let ownedN = ownedQtyById.size;
        if (data.owned) {
            setOwnedEntries(applyQtyChanges(data.owned, memoriesDatabase, new Map()));
            setOwnedAnswered(true);
            ownedN = resolveOwnedQty(data.owned, memoriesDatabase).size;
        }
        setBackupMode(null);
        setToast({ kind: 'info', message: t('backupImported', ownedN, excludedCount) });
    };

    // 設定頁的「重置所有本機紀錄」：清掉全部本機紀錄後重新載入（網址的 # 也一併拿掉）
    // 按下安裝：iPhone／iPad 打開步驟；其他跳出瀏覽器的安裝視窗（成功或失敗用提示條告知；使用者自己取消就不吵他）
    const handleInstall = async () => {
        if (install.kind === 'ios') { setInstallHelp(true); return; }
        if (installBusy.current) return;
        installBusy.current = true;
        try {
            const result = await promptInstall();
            if (result === 'accepted') setToast({ kind: 'info', message: t('installDone') });
            else if (result === 'error') setToast({ kind: 'info', message: t('installFail') });
        } finally { installBusy.current = false; }
    };

    const handleResetAll = () => {
        clearSavedSettings(); clearOwned(); clearUiFlags(); clearOwnedView(); clearJobPanelState(); clearFillState(); clearThemePref();
        window.location.assign(window.location.pathname + window.location.search);
    };

    const scrollToResults = () => {
        if (resultsRef.current) resultsRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    // 手機／平板：凍結列的「條件」鈕開啟條件抽屜（凍結列的彈窗與最高值預覽先收起來）
    const openConditions = () => { setBarPop(null); setRefPreview(null); setSettingsOpen(true); };
    const closeConditions = () => setSettingsOpen(false);
    // 視窗變寬到桌面版時，條件面板改成固定在左欄，抽屜就不需要了
    useEffect(() => { if (isDesktop) setSettingsOpen(false); }, [isDesktop]);

    // 底部捷徑：先收合設定，再捲到結果
    const handleShortcut = () => {
        setSettingsOpen(false);
        setTimeout(scrollToResults, 60);
    };

    const toggleCard = (key, expanded) => setExpandOverrides(prev => ({ ...prev, [key]: !expanded }));

    // 切換顯示方式：個別卡片的展開/收合重置；回到簡潔模式時一併關掉完整細節（簡潔模式沒有每格的細節）
    const changeViewMode = (mode) => {
        setViewMode(mode);
        setExpandOverrides({});
        if (mode === 'compact') setDetailed(false);
    };

    // 完整細節：簡潔模式下按它，會改成「只展開前 3 組」並開啟完整細節，讓按鈕一按就有反應
    const toggleDetailed = () => {
        if (viewMode === 'compact') {
            setViewMode('top3');
            setExpandOverrides({});
            setDetailed(true);
        } else {
            setDetailed(v => !v);
        }
    };

    // 摘要列用的短名稱
    const getShortName = (mem) => (lang === 'zh-TW' && mem.cName) ? mem.cName : mem.jpName;

    const copyWithFeedback = async (text, key) => {
        const ok = await copyText(text);
        if (ok) setCopiedKey(key);
        else setToast({ kind: 'info', message: t('copyFailed') });
    };

    // 把一組編成整理成可貼到聊天室或筆記的純文字
    const buildResultText = (res, index) => {
        const lines = [];
        lines.push(`${t('title')} #${index + 1}`);
        lines.push(`${t(resultMeta.jobName)} / ${t('costWord')} ${res.totalCost}/${resultMeta.costLimit} / ${t('score')} ${res.score}`);
        res.placement.forEach((slot, idx) => {
            const slotLabel = `${idx === getStarSlotIndex(resultMeta.slots) ? STAR_MARK : ''}${t(resultMeta.slots[idx])}${t('格')}`;
            if (slot && slot.memory) {
                lines.push(`${slotLabel}: ${getDisplayName(slot.memory)} (${t('costWord')} ${slot.memory.cost})${slot.isMatched ? ' x1.2' : ''}`);
            } else {
                lines.push(`${slotLabel}: ${t('unequipped')}`);
            }
        });
        lines.push(STAT_DEFS.map(def => `${t(def.short)} ${res.stats[def.key]}`).join(' / '));
        lines.push(getPageUrl());
        return lines.join('\n');
    };

    // ★ 格的標記。圖示本身只是裝飾，說明文字給輔助科技與滑鼠停留提示使用。
    // tipKey：預設說明「這是 ★ 格」；頭像上的星號改用 starActiveTip，說明「這張記憶體的 ★ 效果在此格有效」。
    const renderStarBadge = (className = '', tipKey = 'starSlotTip', sizeClass = 'w-5 h-5 text-xs') => (
        <span title={t(tipKey)} className={`inline-flex ${sizeClass} shrink-0 items-center justify-center rounded-full bg-amber-400 text-amber-950 border border-white font-black leading-none shadow-sm ${className}`}>
            <span aria-hidden="true">★</span>
            <span className="sr-only">{t(tipKey)}</span>
        </span>
    );

    const renderSlotText = (slotColor) => {
        if (slotColor === '彩色') {
            return <div style={{ writingMode: 'vertical-rl' }} className="tracking-widest font-black drop-shadow-md">{t('彩色')}{t('格')}</div>;
        }
        if (slotColor.includes('/')) {
            const colors = slotColor.split('/');
            return (
                <div className="flex flex-col items-center justify-center font-black drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.8)] text-white">
                <div style={{ writingMode: 'vertical-rl' }} className="tracking-widest leading-none pt-1">{t(colors[0])}</div>
                <div className="text-xs my-1 opacity-90 rotate-90 leading-none">/</div>
                <div style={{ writingMode: 'vertical-rl' }} className="tracking-widest leading-none pb-1">{t(colors[1])}</div>
                </div>
            );
        }
        return <div style={{ writingMode: 'vertical-rl' }} className="tracking-widest font-black drop-shadow-md">{t(slotColor)}{t('格')}</div>;
    };

    // 資料載入狀態的顯示文字：每次渲染時依目前語言組出，切換語言時會自動更新
    const dataIssueCount = fetchStatus.type === 'success' ? (fetchStatus.issueCount || 0) : 0;
    const fetchOk = (fetchStatus.type === 'success' || fetchStatus.type === 'cached') && dataIssueCount === 0;
    const fetchMessage = {
        success: () => t('successFetch', fetchStatus.count) + (dataIssueCount ? t('dataIssues', dataIssueCount) : ''),
        cached: () => t('cachedFetch', fetchStatus.count),
        cachedError: () => t('cachedError', fetchStatus.count),
        error: () => t('errorFetch')
    }[fetchStatus.type]?.() || '';

    if (isFetchingData) {
        return (
        <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center text-slate-600 font-bold gap-3" role="status" aria-live="polite">
            <RefreshCw className="w-10 h-10 animate-spin text-blue-500" />
            <p>{t('loading')}</p>
        </div>
        );
    }

    const firstIds = hasResults
        ? new Set(results[0].placement.filter(Boolean).map(slot => slot.memory.id))
        : new Set();
    const highlightedStats = resultMeta ? (SORT_HIGHLIGHT[resultMeta.sortBy] || []) : [];
    // 一般模式每格只列排序相關的能力；完整細節模式列全部
    const slotStatDefs = detailed ? STAT_DEFS : STAT_DEFS.filter(def => highlightedStats.includes(def.key));
    const srSummary = resultMeta
        ? (results.length > 0 ? t('srUpdated', results.length, results[0].score) : t('noResultTitle'))
        : '';
    const shortcutVisible = route === 'compose' && hasResults && !resultsVisible;
    // 第一次進入持有頁、而且還沒標記任何持有：先問要不要全部設為持有
    const firstRunOpen = route === 'owned' && !ownedAnswered && ownedEntries.length === 0 && memoriesDatabase.length > 0;

    const starIdx = getStarSlotIndex(selectedJob.slots);
    const infoButtonCls = `w-9 h-9 shrink-0 flex items-center justify-center rounded-full text-blue-700 hover:bg-blue-50 ${FOCUS_RING}`;
    const selectCls = 'w-full pl-3 pr-10 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-hidden transition-all font-semibold text-base bg-white appearance-none cursor-pointer';

    // 這張記憶體符合哪些特殊效果條件。用「計算當下」的條件（resultMeta），不是畫面上剛改過、還沒重算的條件。
    // 每個條件回傳：符合的那條效果、完整名稱與簡稱（含該記憶體實際的數值，例如 +10%）、屬性（有的話用屬性圖示）。
    const matchedEffects = (mem) => resultMeta.requirements.flatMap(req => {
        const fx = findMatchingEffect(mem, req, resultMeta.jobName);
        if (!fx) return [];
        const item = effectCatalog.byKind.get(req.kind);
        const suffix = fx.value !== null ? `+${fx.value}%` : '';
        return [{
            kind: req.kind, fx, element: elementOfKind(req.kind),
            full: (item ? effectFullLabel(item, lang, t) : req.kind) + suffix,
            shortName: item ? effectShortLabel(item, lang, t) : req.kind,
            suffix
        }];
    });

    // 格子顏色的短標籤（彩色 → 彩／虹，雙色 → 黃/綠），文字加上顏色，不只靠色塊辨識
    const slotShort = (slotColor) => slotColor.split('/').map(c => t(c).charAt(0)).join('/');

    // 配置圖：像遊戲編成畫面一樣，上方是格子顏色，下方是頭像（含 Cost），一眼看出每格放哪張
    const renderPortraitStrip = (res, i, spaced = true) => (
        <ol aria-label={t('portraitStripLabel')} data-portrait-strip="true"
            className={`list-none m-0 p-0 flex justify-center gap-1.5 sm:gap-3 ${spaced ? 'mb-3' : ''}`}>
            {res.placement.map((slot, idx) => {
                const slotColor = resultMeta.slots[idx];
                const isStarSlot = idx === getStarSlotIndex(resultMeta.slots);
                const mem = slot && slot.memory;
                const differs = i > 0 && !!mem && !firstIds.has(mem.id); // 與 #1 不同的記憶體：頭像外圍加藍色細框
                // 「忽略排除」時，本來在排除清單中的記憶體會回到結果裡：紅色細框＋名稱下註記（紅框優先於藍框）
                const inList = ignoreExclusions && !!mem && excludedMemories.includes(mem.id);
                // 最後一格（★ 格）放的是帶「★」特殊效果、且顏色與該格相符的記憶體時，頭像右上角加黃色星號
                const showStar = isStarSlot && !!mem && isStarPriorityMemory(mem, resultMeta.slots);
                const matched = mem ? matchedEffects(mem) : [];
                return (
                    <li key={idx} data-portrait-slot={idx} data-star-slot={isStarSlot ? 'true' : undefined}
                        className="flex flex-col items-center gap-1 flex-1 min-w-0 max-w-[104px]">
                        <span title={isStarSlot ? t('starSlotTip') : undefined}
                            className={`inline-flex items-center justify-center gap-0.5 h-6 max-w-full px-2 rounded-full border text-xs font-black leading-none whitespace-nowrap drop-shadow-[0_1px_1px_rgba(0,0,0,0.35)] ${COLOR_STYLES[slotColor]}`}>
                            {isStarSlot && <span aria-hidden="true">★</span>}
                            <span aria-hidden="true">{slotShort(slotColor)}</span>
                            <span className="sr-only">{`${isStarSlot ? t('starSlotTip') + ' ' : ''}${t(slotColor)}${t('格')}`}</span>
                        </span>
                        {mem ? (
                            <>
                            {/* 整張頭像就是「排除」按鈕：點下去會先跳確認視窗，不會直接排除 */}
                            <button type="button" data-portrait-exclude={mem.id} data-portrait-in-list={inList ? 'true' : undefined}
                                onClick={() => requestExclude(mem)}
                                title={`${getDisplayName(mem)}${inList ? `（${t('inExcludedList')}）` : ''}：${t('excludeTitle')}`}
                                aria-label={`${getDisplayName(mem)}（${t('costWord')} ${mem.cost}${slot.isMatched ? ' ×1.2' : ''}${inList ? `，${t('inExcludedList')}` : ''}）：${t('excludeTitle')}`}
                                className={`relative block w-full aspect-square rounded-xl p-0 m-0 border-0 bg-transparent text-left transition-shadow hover:ring-2 hover:ring-red-300 ${FOCUS_RING} ${inList ? 'ring-2 ring-red-400 bg-red-100/70' : differs ? 'ring-2 ring-indigo-300 bg-indigo-50/70 hover:ring-red-300' : ''}`}>
                                <MemoryPortrait key={mem.id} memory={mem} className="w-full h-full object-contain" />
                                <PortraitCost label={t('costWord')} cost={mem.cost} />
                                {/* ★ 星號：位置與右下角的顏色珠上下對稱（顏色珠中心約在 76.5%／78%，星號放在 76.5%／22%）。1.2x 在更上層，可以蓋住星號一小部分。 */}
                                {showStar && (
                                    <span data-portrait-star="true" style={{ left: '76.5%', top: '22%', transform: 'translate(-50%, -50%)' }} className="absolute z-[5] inline-flex">
                                        {renderStarBadge('', 'starActiveTip', 'w-[18px] h-[18px] text-[0.6875rem]')}
                                    </span>
                                )}
                                {slot.isMatched && (
                                    <span title={t('matchedTip')} className="absolute -right-1 -top-1 z-10 rounded-full border border-yellow-400 bg-yellow-100 px-1 py-px text-[0.625rem] font-black leading-none text-yellow-800 pointer-events-none">1.2x</span>
                                )}
                            </button>
                            <span className="w-full text-center text-xs font-bold leading-tight text-slate-700 line-clamp-2 break-words" title={getDisplayName(mem)}>
                                {getShortName(mem)}
                            </span>
                            {inList && (
                            <span data-portrait-in-list-tag="true"
                                className="max-w-full truncate rounded-full border border-red-300 bg-red-100 px-1.5 py-px text-[0.625rem] font-extrabold leading-tight text-red-700 whitespace-nowrap">
                                {t('inExcludedList')}
                            </span>
                            )}
                            {matched.length > 0 && (
                            <span data-req-chips="true" className="flex w-full flex-col items-center gap-0.5">
                                {matched.map(c => (
                                <span key={c.kind} data-req-chip={c.kind} title={c.full}
                                    className="flex max-w-full flex-col items-center justify-center rounded-md border border-emerald-300 bg-emerald-50 px-1 py-px text-center text-[0.625rem] font-extrabold leading-tight text-emerald-900 break-words">
                                    <span aria-hidden="true" className="max-w-full">{c.shortName}</span>
                                    {(c.element || c.suffix) && (
                                    <span aria-hidden="true" className="inline-flex items-center gap-0.5 whitespace-nowrap">
                                        {c.element && <ElementIcon element={c.element} className="w-3 h-3" />}
                                        {c.suffix}
                                    </span>
                                    )}
                                    <span className="sr-only">{t('reqMatchSr', c.full)}</span>
                                </span>
                                ))}
                            </span>
                            )}
                            </>
                        ) : (
                            <div className="w-full aspect-square rounded-full border-2 border-dashed border-slate-300 flex items-center justify-center px-1 text-center text-xs font-bold text-slate-500">
                                {t('unequippedShort')}
                            </div>
                        )}
                    </li>
                );
            })}
        </ol>
    );

    // 名次裡的 HP 欄位名稱一律簡寫成「HP」（排序選單與複製文字維持原樣）
    const statLabel = (def) => (def.key === 'hp' ? 'HP' : t(def.short));
    const mainKey = resultMeta ? mainAttackKey(resultMeta.jobName) : 'atk';
    const compScore = (res) => res.stats.atk + res.stats.matk + res.stats[mainKey];
    // 與上限的差距：一律紅字加括號；剛好等於上限時改標綠色「最高」
    const gapEl = (kind, value) => {
        if (!reference) return null;
        const gap = (kind === 'comp' ? reference.compValue : reference.mainValue) - value;
        return (
            <span data-gap={kind} className="mt-0.5 flex justify-center w-full">
                {gap <= 0 ? (
                <span className="text-[0.625rem] font-black leading-none text-emerald-800 bg-emerald-100 border border-emerald-300 rounded-sm px-1 py-0.5">
                    <span aria-hidden="true">{t('refAtMax')}</span><span className="sr-only">{t('refAtMaxSr')}</span>
                </span>
                ) : (
                <span className="text-[0.6875rem] font-bold leading-none tabular-nums text-red-700">
                    <span aria-hidden="true">(−{gap})</span><span className="sr-only">{t('refGapSr', gap)}</span>
                </span>
                )}
            </span>
        );
    };
    // 綜合評分格：排在最後一格；排序依據是綜合評分時用同一種框標示
    const renderCompCell = (res, baseCls) => (
        <div data-stat-cell="comp" className={`${baseCls} ${resultMeta.sortBy === 'comprehensive' ? HOT_CELL : 'bg-white'}`}>
            <span className="text-xs text-slate-600 font-bold flex items-center gap-0.5"><Star className="w-3 h-3 text-yellow-500 fill-current" /> {t('compShort')}</span>
            <span className="text-sm @xl:text-base md:text-base font-black text-slate-800">{compScore(res)}</span>
            {gapEl('comp', compScore(res))}
        </div>
    );

    // 簡潔模式的數值列：只有一排，永遠不換行。
    // 窄版（手機）：總 Cost、攻、魔、排序基準、綜合（綜合固定在最後一格）。
    // 排序基準若是單一能力值，直接用該能力值那一格；攻擊+靈巧多顯示巧。綜合評分與攻擊+魔力只有 攻、魔（HP 不再顯示，騰出空間給綜合格）；兩項加總的排序都不另外顯示加總值（評分在標題列）。
    // 寬版（卡片寬度 ≥ 36rem）：總 Cost ＋ 全部 7 項能力值 ＋ 綜合，排序相關的欄位仍有標示。
    const renderCompactStats = (res, i, ariaLabel) => {
        const sortBy = resultMeta.sortBy;
        const icons = SORT_ICONS[sortBy] || [];
        const singleStat = icons.length === 1 && icons[0] !== 'star' ? icons[0] : null;
        // 綜合評分與攻擊+魔力：總 Cost、攻、魔；攻擊+靈巧：總 Cost、攻、魔、巧（都不放加總格）
        const narrowKeys = (sortBy === 'comprehensive' || sortBy === 'atk_matk') ? ['atk', 'matk'] : sortBy === 'atk_dex' ? ['atk', 'matk', 'dex'] : ['atk', 'matk'].concat(singleStat ? [singleStat] : []);
        const hot = highlightedStats;
        const hotCls = HOT_CELL;
        const over = res.totalCost > resultMeta.costLimit;
        return (
            <div role="group" aria-label={ariaLabel || t('compactStatsLabel', i + 1)} data-compact-stats="true"
                className="flex flex-nowrap gap-px bg-slate-200 border-b border-slate-200 text-center">
                <div data-stat-cell="cost" className="flex flex-col items-center justify-center min-w-0 flex-[1.4] py-1.5 bg-slate-50 whitespace-nowrap">
                    <span className="text-xs text-slate-600 font-bold">{t('totalCost')}</span>
                    <span className={`text-sm @xl:text-base font-black ${over ? 'text-red-600' : 'text-slate-800'}`}>
                        {res.totalCost} <span className="text-xs font-bold text-slate-500">/ {resultMeta.costLimit}</span>
                    </span>
                </div>
                {STAT_DEFS.map(def => (
                    <div key={def.key} data-stat-cell={def.key} data-stat-narrow={narrowKeys.includes(def.key) ? 'true' : undefined}
                        className={`${narrowKeys.includes(def.key) ? 'flex' : 'hidden @xl:flex'} flex-col items-center justify-center min-w-0 flex-1 py-1.5 whitespace-nowrap ${hot.includes(def.key) ? hotCls : 'bg-white'}`}>
                        <span className="text-xs text-slate-600 font-bold flex items-center gap-0.5"><def.Icon className={`w-3 h-3 ${def.iconCls}`} /> {statLabel(def)}</span>
                        <span className={`text-sm @xl:text-base font-black ${def.valCls}`}>{res.stats[def.key]}</span>
                        {def.key === mainKey && gapEl('main', res.stats[def.key])}
                    </div>
                ))}
                {renderCompCell(res, 'flex flex-col items-center justify-center min-w-0 flex-[1.1] py-1.5 whitespace-nowrap')}
            </div>
        );
    };

    // 結果中的一格。與 #1 相同的格（一般模式）縮成一行；其餘顯示完整資訊。
    const renderSlot = (res, i, slot, idx) => {
        const slotColor = resultMeta.slots[idx];
        const isStarSlot = idx === getStarSlotIndex(resultMeta.slots);
        const hasMemory = !!slot && !!slot.memory;
        const differsFromFirst = i > 0 && hasMemory && !firstIds.has(slot.memory.id);
        const sameAsFirst = i > 0 && hasMemory && !differsFromFirst;
        const matchedFxTexts = new Set(hasMemory ? matchedEffects(slot.memory).map(c => c.fx.text) : []); // 符合特殊效果條件的那幾條效果文字

        if (sameAsFirst && !detailed) {
            return (
                <div key={idx} data-slot-index={idx} data-slot-compact="true" data-star-slot={isStarSlot ? 'true' : undefined}
                    className="flex items-center gap-2 rounded-xl bg-white/70 border border-slate-200 px-2.5 py-1.5 min-h-[40px] self-start">
                    <span title={isStarSlot ? t('starSlotTip') : undefined} className={`w-6 h-6 shrink-0 rounded-md border flex items-center justify-center text-xs font-black leading-none ${COLOR_STYLES[slotColor]}`}>
                        {isStarSlot && (<><span aria-hidden="true">★</span><span className="sr-only">{t('starSlotTip')}</span></>)}
                    </span>
                    <span className="truncate min-w-0 text-sm font-bold text-slate-600" title={getDisplayName(slot.memory)}>{getDisplayName(slot.memory)}</span>
                    <span className={`text-xs px-1.5 py-0.5 rounded-sm border shrink-0 ${COLOR_BADGE_STYLES[slot.memory.color]}`}>{t(slot.memory.color)}</span>
                    <span className="ml-auto pl-1 text-xs font-bold text-slate-500 shrink-0 whitespace-nowrap">{t('sameAsFirst')}</span>
                </div>
            );
        }

        return (
            <div key={idx} data-slot-index={idx} data-star-slot={isStarSlot ? 'true' : undefined}
                className={`flex overflow-hidden rounded-xl bg-white border shadow-xs min-h-[96px] transition-colors ${differsFromFirst ? 'border-indigo-300 ring-1 ring-indigo-200' : 'border-slate-200'}`}>
                <div className={`w-10 md:w-12 shrink-0 flex flex-col items-center justify-center gap-1 text-xs font-bold border-r border-slate-200/50 ${COLOR_STYLES[slotColor]}`}>
                    {isStarSlot && renderStarBadge()}
                    {renderSlotText(slotColor)}
                </div>

                <div className="flex-1 min-w-0 px-3 py-2 flex flex-col justify-center gap-1.5">
                    {hasMemory ? (
                    <>
                        <div className="flex items-center gap-1.5 min-w-0">
                            <span className="truncate min-w-0 font-bold text-sm md:text-base text-slate-800" title={getDisplayName(slot.memory)}>
                                {getDisplayName(slot.memory)}
                            </span>
                            <span className={`text-xs px-1.5 py-0.5 rounded-sm border shrink-0 ${COLOR_BADGE_STYLES[slot.memory.color]}`}>
                                {t(slot.memory.color)}
                            </span>
                            <button
                                type="button"
                                onClick={() => handleExcludeMemory(slot.memory)}
                                title={t('excludeTitle')}
                                aria-label={`${t('excludeTitle')}: ${getDisplayName(slot.memory)}`}
                                className={`ml-auto w-9 h-9 shrink-0 flex items-center justify-center text-slate-500 hover:text-red-700 bg-slate-50 hover:bg-red-50 border border-slate-300 hover:border-red-300 rounded-lg transition-colors ${FOCUS_RING}`}
                            >
                                <Ban className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 font-medium">
                            <span className="bg-slate-100 px-1.5 py-0.5 rounded-sm text-slate-700 border border-slate-200">{t('costWord')} {slot.memory.cost}</span>
                            {slotStatDefs.map(def => {
                                const base = slot.memory[def.key];
                                if (!base) return null;
                                const value = Math.floor(base * (slot.isMatched ? 1.2 : 1));
                                return <span key={def.key} className={slot.isMatched ? def.matchCls : ''}>{statLabel(def)} {value}</span>;
                            })}
                            {slot.isMatched && (
                            <span className={`border text-xs font-black px-1.5 py-0.5 rounded-sm flex items-center gap-0.5 ${slotColor === '彩色' ? 'bg-linear-to-r from-pink-100 to-blue-100 text-blue-800 border-blue-300' : 'bg-yellow-100 text-yellow-800 border-yellow-400'}`}>
                                <Sparkles className="w-3 h-3" /> 1.2x
                            </span>
                            )}
                            {differsFromFirst && (
                            <span className="text-xs font-bold text-indigo-800 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded-sm">
                                {t('diffTag')}
                            </span>
                            )}
                        </div>

                        {slot.memory.effects.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                            {slot.memory.effects.map(e => {
                            const meets = matchedFxTexts.has(e);
                            return (
                            <span key={e} data-fx-matched={meets ? 'true' : undefined} className={`text-xs px-2 py-0.5 border rounded-sm font-semibold ${meets ? 'bg-emerald-50 text-emerald-900 border-emerald-400 ring-1 ring-emerald-300' : isStarEffect(e) ? 'bg-amber-50 text-amber-900 border-amber-300' : 'bg-slate-50 text-slate-700 border-slate-200'}`}>
                                {meets && <><span aria-hidden="true">✓ </span><span className="sr-only">{t('reqMatchSr', e)}</span></>}
                                {e}
                            </span>
                            );
                            })}
                        </div>
                        )}
                    </>
                    ) : (
                    <div className="text-slate-600 text-sm font-bold flex items-center justify-center">
                        {t('unequipped')}
                    </div>
                    )}
                </div>
            </div>
        );
    };

    // 編成頁凍結列的職業膠囊：日文用縮寫（見 jobChipNames）
    const jobChip = resultMeta ? jobChipNames(t, resultMeta.jobName) : null;

    // 凍結列（條件膠囊＋最高值）。有結果時放在結果標題下面；沒有結果時放在「找不到組合」卡片上方，排除清單與特殊效果才有地方取消。
    const refBarEl = resultMeta && (
                <div ref={refBarRef} data-ref-bar="true" data-stuck={barStuck ? 'true' : undefined}
                    className={`sticky top-0 md:top-[var(--hdr-h,62px)] z-20 -mx-2 px-2 py-1.5 -mt-1.5 mb-1.5 bg-slate-100 ${barStuck ? 'shadow-[0_8px_10px_-8px_rgba(15,23,42,0.35)]' : ''}`}>
                    <div role="group" aria-label={t('refBarLabel')}
                        className="rounded-xl bg-white border border-slate-200 shadow-xs px-3 py-2 flex flex-col gap-1.5 lg:flex-row lg:items-center lg:justify-between lg:gap-x-4">
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2.5 min-w-0 text-xs font-bold">
                            {[
                                ['job', `${jobChip.short} · ${t('costWord')} ${resultMeta.costLimit}`, 'text-slate-800 bg-slate-200/70 border-transparent hover:bg-slate-300/70 aria-expanded:ring-2 aria-expanded:ring-slate-500', 'bar-pop',
                                    // 日文標籤是縮寫時，無障礙名稱補上全名（繁中不縮，不需要）
                                    jobChip.accName !== jobChip.short ? `${jobChip.accName} · ${t('costWord')} ${resultMeta.costLimit}` : undefined],
                                ['sort', t('refChipSort', t(resultMeta.sortBy)), 'text-slate-700 bg-slate-100 border-slate-200 hover:bg-slate-200 aria-expanded:ring-2 aria-expanded:ring-slate-500', 'bar-pop'],
                                ...(resultMeta.requirements.length > 0 ? [['fx', t('sumEffects', resultMeta.requirements.length), 'text-indigo-800 bg-indigo-50 border-indigo-200 hover:bg-indigo-100 aria-expanded:ring-2 aria-expanded:ring-indigo-500', 'bar-pop']] : []),
                                ['own', ownedOnly ? t(ownedCount > 0 ? 'ownedChipOn' : 'ownedChipIdle') : t('ownedChipOff'),
                                    !ownedOnly ? 'text-slate-600 bg-white border-slate-300 border-dashed hover:bg-slate-50 aria-expanded:ring-2 aria-expanded:ring-slate-500'
                                        : ownedCount > 0 ? 'text-teal-900 bg-teal-50 border-teal-300 hover:bg-teal-100 aria-expanded:ring-2 aria-expanded:ring-teal-600'
                                            : 'text-amber-800 bg-amber-50 border-amber-300 hover:bg-amber-100 aria-expanded:ring-2 aria-expanded:ring-amber-500', 'bar-pop'],
                                ...(excludedMemories.length > 0 ? [['ex', ignoreExclusions ? t('excludedChipIgnoring', excludedMemories.length) : t('excludedChip', excludedMemories.length), ignoreExclusions ? 'text-amber-800 bg-amber-50 border-amber-300 hover:bg-amber-100 aria-expanded:ring-2 aria-expanded:ring-amber-500' : 'text-red-700 bg-red-50 border-red-200 hover:bg-red-100 aria-expanded:ring-2 aria-expanded:ring-red-500', 'bar-pop']] : [])
                            ].map(([key, label, cls, ctl, accLabel]) => (
                                <button key={key} type="button" data-ref-chip={key} aria-label={accLabel} data-ignoring={key === 'ex' ? (ignoreExclusions ? 'true' : 'false') : undefined} data-own-state={key === 'own' ? (ownedOnly ? (ownedCount > 0 ? 'on' : 'idle') : 'off') : undefined} aria-expanded={barPop === key} aria-controls={ctl} aria-haspopup="true"
                                    onClick={() => toggleBarPop(key)}
                                    className={`inline-flex items-center min-h-[30px] px-2.5 py-1 rounded-full border cursor-pointer ${cls} ${FOCUS_RING}`}>
                                    {label}
                                </button>
                            ))}
                            {/* 手機／平板（<1024px）：改條件的入口，放在膠囊的最右下（桌面的條件面板固定在左欄，不需要）。
                                這一段版面在 <1024px 一律上下排（膠囊＋條件鈕在上、最高值在下）：若在平板改成左右並排，ml-auto 只會靠到左半邊的右緣，鈕就落在整條列的中間。 */}
                            <button type="button" data-open-conditions="true" aria-haspopup="dialog" aria-label={t('editConditions')}
                                onClick={openConditions}
                                className={`lg:hidden ml-auto inline-flex items-center gap-1 min-h-[34px] px-3 rounded-full bg-slate-800 text-white hover:bg-slate-700 cursor-pointer ${FOCUS_RING}`}>
                                <Settings2 aria-hidden="true" className="w-4 h-4" />
                                {t('conditionsBtn')}
                            </button>
                        </div>
                        {reference && (
                        <div data-ref-values="true" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-bold text-slate-700 border-t border-slate-100 pt-1.5 lg:border-0 lg:pt-0 shrink-0">
                            <span className="text-slate-500">{t('refTitle')}</span>
                            {[
                                ['main', t(STAT_DEFS.find(d => d.key === mainKey).short), t(mainKey), reference.mainValue, STAT_DEFS.find(d => d.key === mainKey)],
                                ['comp', t('comprehensive'), t('comprehensive'), reference.compValue, null]
                            ].map(([kind, shortName, fullName, value, def]) => {
                                const open = refPreview === kind;
                                const Ico = def ? def.Icon : Star;
                                return (
                                <button key={kind} type="button" data-ref-btn={kind} aria-expanded={open} aria-controls="ref-preview"
                                    onClick={() => { setBarPop(null); setRefPreview(open ? null : kind); }}
                                    className={`inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-full border cursor-pointer ${REF_PILLS[kind === 'comp' ? 'comp' : mainKey]} ${FOCUS_RING}`}>
                                    <Ico aria-hidden="true" className={`w-3 h-3 ${def ? def.iconCls : 'text-yellow-500 fill-current'}`} />
                                    <span className={kind === 'comp' ? 'hidden min-[431px]:inline' : undefined}>{shortName}</span>
                                    {kind === 'comp' && <span className="min-[431px]:hidden">{t('compShort')}</span>}
                                    {' '}
                                    <b className={`text-sm ${def ? def.valCls : 'text-slate-800'}`}>{value}</b>
                                    <span className="sr-only">{t('refBtnSuffix', fullName)}</span>
                                </button>
                                );
                            })}
                        </div>
                        )}
                    </div>
                    {barPop && (() => {
                        const closePop = () => { const key = barPop; setBarPop(null); const btn = document.querySelector(`[data-ref-chip="${key}"]`); if (btn) btn.focus(); };
                        const common = { id: 'bar-pop', geom: popGeom, onClose: closePop, closeLabel: t('refClose') };
                        if (barPop === 'job') return (
                            <BarPopover {...common} theme="neutral" title={t('barPopJob')}>
                                <JobCostPop t={t} selectedJob={selectedJob} onSelectJob={handleJobSelect}
                                    isAdvanced={isAdvanced} isManual={isManual} levelOption={shownLevelOption} setLevelOption={setSelectedLevelOption}
                                    manualCostText={manualCostText} onManualChange={handleManualCostChange} onManualBlur={handleManualCostBlur} manualInvalid={manualCostInvalid} />
                            </BarPopover>
                        );
                        if (barPop === 'sort') return (
                            <BarPopover {...common} theme="neutral" title={t('barPopSort')}>
                                <SortPop t={t} value={sortBy} onChoose={(v) => { setSortBy(v); closePop(); }} />
                            </BarPopover>
                        );
                        if (barPop === 'fx') return (
                            <BarPopover {...common} theme="fx" title={t('barPopFx', requirements.length)}>
                                <FxPop t={t} requirements={requirements} labelOf={(r) => requirementLabel(r, effectCatalog, lang, t)}
                                    elementOf={elementOfKind} onRemove={(kind) => setRequirements(prev => prev.filter(r => r.kind !== kind))} />
                            </BarPopover>
                        );
                        if (barPop === 'own') return (
                            <BarPopover {...common} theme="own" title={t('ownedPopTitle')}>
                                <OwnedOnlyPop t={t} on={ownedOnly} onToggle={() => setOwnedOnly(v => !v)} ownedCount={ownedCount} total={memoriesDatabase.length}
                                    onGoOwned={() => { setBarPop(null); navigate('owned'); }} />
                            </BarPopover>
                        );
                        const exMems = excludedMemories.map(id => memoriesDatabase.find(m => m.id === id)).filter(Boolean);
                        // 被點的「恢復」按鈕會消失，焦點先放回視窗（最後一張恢復後視窗會關閉，焦點改由結果標題接手）
                        const restoreInPop = (id) => { handleRestoreMemory(id); requestAnimationFrame(() => { const el = document.getElementById('bar-pop'); if (el) el.focus({ preventScroll: true }); }); };
                        return (
                            <BarPopover {...common} theme="ex" title={t('excludedPanelTitle', exMems.length)}>
                                <ExcludedPop t={t} memories={exMems} getName={getDisplayName} onRestore={restoreInPop} onRestoreAll={handleRestoreAll}
                                    ignoring={ignoreExclusions} onToggleIgnore={() => setIgnoreExclusions(v => !v)} />
                            </BarPopover>
                        );
                    })()}
                    {refPreview && reference && (() => {
                        const pres = refPreview === 'main' ? reference.main : reference.comp;
                        const idsOf = (r) => r.placement.map(slot => (slot && slot.memory ? slot.memory.id : 0)).join('-');
                        const title = t('refBestOf', refPreview === 'main' ? t(mainKey) : t('comprehensive'));
                        const themeKey = refPreview === 'comp' ? 'comp' : mainKey;
                        const th = REF_THEMES[themeKey];
                        // @container：讓面板裡的能力值欄位數和同寬度的名次卡一致（窄 4 格、寬 9 格）
                        return (
                        <section id="ref-preview" data-ref-preview={refPreview} data-ref-theme={themeKey} aria-label={title}
                            style={previewTop !== null ? { top: previewTop } : undefined}
                            className={`@container absolute inset-x-2 z-30 rounded-2xl border-2 ${previewTop === null ? 'top-full' : ''} ${th.panel}`}>
                            {notchX !== null && <span aria-hidden="true" data-ref-notch="true" style={{ left: notchX - 8 }}
                                className={`pointer-events-none absolute -top-[9px] z-10 w-4 h-4 rotate-45 rounded-tl-[3px] border-l-2 border-t-2 ${th.notch}`} />}
                            <div className="rounded-[14px] overflow-hidden max-h-[calc(75vh-4px)] overflow-y-auto">
                                <div className={`flex items-center gap-2 ${th.head} pl-3 pr-1.5 py-1.5`}>
                                    <h3 className="text-sm font-bold">{title}</h3>
                                    {results[0] && idsOf(pres) === idsOf(results[0]) && <span className={`text-xs font-bold border rounded-full px-2 py-0.5 whitespace-nowrap shrink-0 ${th.chip}`}>{t('refSameAsFirst')}</span>}
                                    <button type="button" data-ref-close="true" onClick={() => { setRefPreview(null); const btn = document.querySelector(`[data-ref-btn="${refPreview}"]`); if (btn) btn.focus(); }}
                                        aria-label={t('refClose')} className={`ml-auto min-h-[36px] min-w-[36px] rounded-full text-lg leading-none ${th.close} ${FOCUS_RING}`}>
                                        <span aria-hidden="true">✕</span>
                                    </button>
                                </div>
                                {renderCompactStats(pres, 0, title)}
                                <div className={`px-3 pt-2.5 pb-3 ${th.strip}`}>{renderPortraitStrip(pres, 0, false)}</div>
                            </div>
                        </section>
                        );
                    })()}
                </div>
    );

    // 條件面板的內容（桌面在左欄、手機在抽屜裡）
    const settingsBody = (
            <div className="space-y-4">

                {/* 職業選擇：第一排基本職／上級職，第二排該類別的職業；右邊的 ⓘ 點開才顯示「目前選的職業」的格子配置與說明 */}
                <h3 className="sr-only">{t('barPopCategory')}</h3>
                <JobPicker scope="set" t={t} selectedJob={selectedJob} onSelectJob={handleJobSelect}
                    trailing={(
                        <button
                            type="button"
                            onClick={() => setShowSlotInfo(v => !v)}
                            aria-expanded={showSlotInfo}
                            aria-controls="slot-preview"
                            aria-label={t('slotInfoOf', t(selectedJob.name))}
                            title={t('slotInfoOf', t(selectedJob.name))}
                            data-slot-info-toggle="true"
                            className={infoButtonCls}
                        >
                            <Info className="w-4 h-4" />
                        </button>
                    )}
                    below={showSlotInfo ? (
                    <div id="slot-preview" data-slot-preview={selectedJob.name} className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                        <p className="mb-2 text-sm font-bold text-slate-700">{t('slotInfoOf', t(selectedJob.name))}</p>
                        <div data-slot-job={selectedJob.name} className="flex gap-1.5 pr-2 pt-2">
                        {selectedJob.slots.map((slotColor, idx) => {
                            const gradient = slotColor.includes('/') || slotColor === '彩色';
                            return (
                            <span key={idx} data-preview-slot={idx} data-star-slot={idx === starIdx ? 'true' : undefined}
                                className={`relative w-10 h-10 rounded-xl border-2 flex items-center justify-center text-[0.6875rem] font-bold shadow-inner ${COLOR_STYLES[slotColor]}`}>
                                {idx === starIdx && renderStarBadge('absolute -top-2 -right-2 z-10')}
                                {/* 色塊上的文字：白字加深色描邊（不加底框）；黃色底用深色字。完整顏色名稱留給輔助科技 */}
                                {slotColor === '黃色' ? (
                                <span>{t(slotColor)}</span>
                                ) : (
                                <>
                                <span aria-hidden="true" className="text-[0.6875rem] font-black leading-none text-paper whitespace-nowrap [text-shadow:-1px_-1px_0_#0f172a,1px_-1px_0_#0f172a,-1px_1px_0_#0f172a,1px_1px_0_#0f172a]">{gradient ? slotShort(slotColor) : t(slotColor)}</span>
                                <span className="sr-only">{t(slotColor)}</span>
                                </>
                                )}
                            </span>
                            );
                        })}
                        </div>
                        <div className="mt-3 rounded-lg border border-blue-100 bg-blue-50/70 p-2.5 text-xs text-slate-600">
                            <Sparkles className="w-3 h-3 inline mr-1 text-amber-500" />
                            {t('slotDesc1')}<br/>
                            <ul className="list-disc pl-4 mt-1 space-y-0.5 text-blue-800 font-medium">
                            <li><b>{t('彩色')}{t('格')}：</b>{t('slotDesc2')}</li>
                            <li><b>2色{t('格')}：</b>{t('slotDesc3')}</li>
                            <li><b className="text-amber-700">{STAR_MARK}{t('格')}：</b>{t('slotDesc4')}</li>
                            </ul>
                        </div>
                    </div>
                    ) : null}
                />

                <div className="grid grid-cols-1 gap-4">

                {/* 排序基準：下拉選單，評分說明收進 ⓘ */}
                <div>
                    <div className="flex items-center gap-1 mb-1">
                        <span id="sort-label" onClick={() => { const b = document.getElementById('sort-by'); if (b) b.focus(); }} className="text-sm font-bold text-slate-700">{t('sortBase')}</span>
                        <button
                            type="button"
                            onClick={() => setShowScoreInfo(v => !v)}
                            aria-expanded={showScoreInfo}
                            aria-controls="score-info"
                            aria-label={t('scoreInfoLabel')}
                            className={infoButtonCls}
                        >
                            <Info className="w-4 h-4" />
                        </button>
                    </div>
                    <SortSelect id="sort-by" labelId="sort-label" value={sortBy} onChange={setSortBy} t={t} />
                    {showScoreInfo && (
                    <div id="score-info" className="mt-2 flex items-start gap-2 text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200 leading-relaxed">
                        <Info className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
                        <div>
                        <span className="font-bold text-slate-700">{t('scoreInfoTitle')}</span><br/>
                        {t('scoreInfo1')}<br/>
                        {t('scoreInfo2')}<br/>
                        {t('scoreInfo3')}
                        </div>
                    </div>
                    )}
                </div>

                {/* Cost 上限設定 */}
                <div>
                    <label htmlFor="cost-level" className="text-sm font-bold text-slate-700 mb-1 flex items-center gap-1 min-h-[36px]">
                    <Coins className="w-4 h-4 text-amber-500" />
                    {t('costLimit')}
                    </label>

                    <div className="relative">
                        <select
                        id="cost-level"
                        value={shownLevelOption}
                        onChange={(e) => setSelectedLevelOption(e.target.value)}
                        className={selectCls}
                        >
                        <option value="manual">{t('manualCost')}</option>
                        {levelChoices(isAdvanced).map(lv => {
                            const calculatedCost = calculateCostByLevel(lv, isAdvanced);
                            return (
                            <option key={lv} value={lv}>
                                Lv {lv} : {t('costWord')} {calculatedCost}
                            </option>
                            );
                        })}
                        </select>
                        <div className="absolute inset-y-0 right-0 flex items-center px-3 pointer-events-none text-slate-500">
                        <ChevronDown className="w-5 h-5" />
                        </div>
                    </div>

                    {isManual ? (
                        <div className="mt-2">
                        <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 flex items-center gap-3">
                        <label htmlFor="cost-manual" className="text-sm text-slate-600 font-bold whitespace-nowrap">{t('customVal')}</label>
                        <input
                            id="cost-manual"
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            autoComplete="off"
                            value={manualCostText}
                            onChange={handleManualCostChange}
                            onBlur={handleManualCostBlur}
                            aria-invalid={manualCostInvalid}
                            aria-describedby={manualCostInvalid ? 'cost-manual-error' : undefined}
                            className={`flex-1 min-w-0 px-3 py-2 border rounded-lg focus:ring-2 outline-hidden font-bold text-base ${manualCostInvalid ? 'border-red-400 focus:ring-red-400 focus:border-red-500' : 'border-slate-300 focus:ring-blue-500 focus:border-blue-500'}`}
                            placeholder={t('inputLimit')}
                        />
                        </div>
                        {manualCostInvalid && (
                            <p id="cost-manual-error" className="mt-1.5 text-xs font-bold text-red-700">{t('costInvalid')}</p>
                        )}
                        </div>
                    ) : (
                        <p className="mt-1.5 text-xs text-slate-600 flex items-center gap-1.5">
                            <Calculator className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                            {t('currentLimit')} ({t(isAdvanced ? '上級職' : '基本職')})：<b className="text-sm text-blue-800">{autoCalculatedCost}</b>
                        </p>
                    )}
                </div>
                </div>

                {/* 特殊效果條件：手機在頁面內展開，桌面開啟對話框 */}
                <EffectPicker
                    catalog={effectCatalog}
                    memories={selectableMemories}
                    jobName={selectedJob.name}
                    slotCount={selectedJob.slots.length}
                    lang={lang}
                    t={t}
                    requirements={requirements}
                    setRequirements={setRequirements}
                    onNotice={(message) => setToast({ kind: 'info', message })}
                    query={effectQuery}
                    setQuery={setEffectQuery}
                />

                {/* 操作列：結果會自動更新，所以只保留重置 */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                    type="button"
                    onClick={handleReset}
                    className={`w-full px-3 py-2 min-h-[44px] bg-slate-200 text-slate-800 hover:bg-slate-300 font-bold text-sm rounded-xl shadow-xs transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${FOCUS_RING}`}
                >
                    <RotateCcw className="w-4 h-4" /> {t('reset')}
                </button>
                <p className="w-full flex items-center gap-1.5 text-xs text-slate-600">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    {t('autoNote')}
                </p>
                <p data-saved-note className="w-full flex items-start gap-1.5 text-xs text-slate-600">
                    <Info className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                    <span className="whitespace-pre-line">{t('savedNote')}</span>
                </p>
                </div>
            </div>
    );

    return (
        <div className="min-h-screen bg-slate-100 font-sans text-slate-800 pb-[calc(var(--tab-total)_+_6rem)] md:pb-[calc(7rem_+_var(--safe-b))] lg:pb-[calc(3rem_+_var(--safe-b))]">
        <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:top-2 focus:left-2 focus:bg-white focus:text-blue-700 focus:font-bold focus:px-4 focus:py-2 focus:rounded-lg focus:shadow-lg">
            {t('skipToMain')}
        </a>

        <header ref={headerRef} data-app-header="true" className="bg-ink text-paper border-b-[3px] border-gold-400 -ml-[var(--safe-l)] -mr-[var(--safe-r)] pl-[calc(1rem_+_var(--safe-l))] pr-[calc(1rem_+_var(--safe-r))] pt-[calc(0.75rem_+_var(--safe-t))] pb-3 shadow-lg md:sticky md:top-0 z-20 flex md:flex-wrap lg:flex-nowrap items-center justify-between gap-x-3 gap-y-2">
            <h1 className="text-base md:text-xl font-bold flex items-center gap-2 min-w-0">
                <Sword className="w-5 h-5 md:w-6 md:h-6 shrink-0" />
                <span className="truncate">{t('title')}</span>
            </h1>

            {/* 頁面分頁（≥768px；手機是畫面底部的分頁列）。768～1023px 放不下四個分頁，換到標題列的第二行；≥1024px 與標題、語系切換同一行 */}
            <HeaderTabs t={t} route={route} navigate={navigate} seen={navSeen} />

            {/* 語系切換 */}
            <div className="relative flex items-center bg-paper/10 rounded-lg px-2 border border-paper/20 shrink-0 focus-within:ring-2 focus-within:ring-white/80">
                <Globe className="w-4 h-4 text-paper/70" />
                <select
                    value={lang}
                    onChange={(e) => setLang(e.target.value)}
                    aria-label={t('language')}
                    className="bg-transparent text-sm font-bold text-paper outline-hidden cursor-pointer py-2 pl-1 pr-5 appearance-none"
                >
                    <option value="ja" className="text-slate-800">日本語</option>
                    <option value="zh-TW" className="text-slate-800">繁體中文</option>
                </select>
                <ChevronDown className="w-3 h-3 text-paper/70 absolute right-2 pointer-events-none" />
            </div>
        </header>

        {route === 'compose' && install.kind !== 'none' && !uiFlags.installDismissed && (
        <InstallBanner t={t} kind={install.kind} onInstall={handleInstall} onDismiss={() => setUiFlags(prev => ({ ...prev, installDismissed: true }))} />
        )}

        {route === 'compose' && !uiFlags.ownedSeen && !uiFlags.bannerDismissed && (
        <NewFeatureBanner t={t} onGo={() => navigate('owned')} onDismiss={() => setUiFlags(prev => ({ ...prev, bannerDismissed: true }))} />
        )}

        <main id={route === 'compose' ? 'main-content' : undefined} className={`max-w-7xl mx-auto mt-4 px-3 md:px-5 ${route === 'compose' ? '' : 'hidden'}`}>

            {/* 資料狀態（排除的記憶體在結果上方的凍結列：點「排除記憶體」膠囊） */}
            <div className="mb-3 relative flex flex-wrap items-center gap-2">
                <div role="status" aria-live="polite" className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full border ${
                            fetchOk ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-300'
                        }`}>
                    {fetchOk ? <Check className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                    {fetchMessage}
                </div>
            </div>

            {/* 寬螢幕（lg 以上）：左邊設定、右邊結果；較窄的螢幕維持單欄 */}
            <div className="lg:grid lg:grid-cols-[360px_minmax(0,1fr)] lg:gap-6 lg:items-start">

            {/* 寬螢幕（lg 以上）：條件面板固定在左欄；較窄的螢幕改在凍結列點「條件」開抽屜（同一份內容，一次只渲染一處，id 才不會重複） */}
            <div className="hidden lg:block lg:sticky lg:top-[72px] lg:max-h-[calc(100vh-88px)] lg:overflow-y-auto lg:p-1 lg:-m-1 custom-scrollbar">
            {isDesktop && (
            <section id="settings-panel" aria-labelledby="settings-title" className="bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden">
            <h2 id="settings-title" className="flex bg-slate-50 border-b border-slate-200 px-4 py-3 font-bold text-slate-700 items-center gap-2 text-base">
                <Settings2 className="w-5 h-5 text-slate-500" />
                {t('settings')}
            </h2>
            <div className="p-4">{settingsBody}</div>
            </section>
            )}
            </div>

            <div className="min-w-0">

            {/* 給輔助科技的結果更新通知 */}
            <div className="sr-only" role="status" aria-live="polite">{srSummary}</div>

            {/* 運算結果 */}
            {resultMeta && results.length === 0 && (
            <>
            {refBarEl}
            <div className="bg-white rounded-2xl shadow-xs border border-slate-200 p-8 text-center text-slate-600">
                <Activity className="w-12 h-12 mx-auto mb-3 text-slate-300" />
                <p className="font-bold text-slate-700">{t('noResultTitle')}</p>
                <p className="text-sm mt-1">{t('noResultDesc')}</p>
                {ownedLimitActive && <p data-owned-empty-hint="true" className="text-sm mt-2 font-bold text-teal-800">{t('noResultOwnedHint')}</p>}
            </div>
            </>
            )}

            {hasResults && (
            <section ref={resultsRef} aria-labelledby="results-title" className="space-y-3 scroll-mt-20">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                    <h2 id="results-title" className="text-lg font-extrabold text-slate-800 flex flex-wrap items-center gap-2 ml-1">
                    <Star className="w-5 h-5 text-yellow-500 fill-current" />
                    {t('recResult')} (Top {results.length})
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                        <div role="group" aria-label={t('viewControlLabel')} className="inline-flex rounded-full border border-slate-300 bg-white p-0.5">
                            {[['compact', 'viewCompact'], ['top3', 'collapseToTop'], ['all', 'expandAll']].map(([mode, labelKey]) => (
                            <button
                                key={mode}
                                type="button"
                                data-view-mode={mode}
                                onClick={() => changeViewMode(mode)}
                                aria-pressed={viewMode === mode}
                                className={`min-h-[34px] px-3 text-xs font-bold rounded-full whitespace-nowrap ${FOCUS_RING} ${viewMode === mode ? 'bg-slate-800 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                            >
                                {t(labelKey)}
                            </button>
                            ))}
                        </div>
                        <button
                            type="button"
                            onClick={toggleDetailed}
                            aria-pressed={detailed}
                            title={t('detailModeTip')}
                            className={`min-h-[38px] px-3 text-xs font-bold border rounded-full ${FOCUS_RING} ${detailed ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}`}
                        >
                            {t('detailMode')}
                        </button>
                    </div>
                </div>
                {/* 凍結列：標題與檢視按鈕照常捲走，條件與最高值釘在畫面上方（手機貼頂端、≥768px 貼在網站標題列下方） */}
                {refBarEl}
                <p data-exclude-hint="true" className="ml-1 text-xs font-medium text-slate-600 flex items-center gap-1">
                    <Ban className="w-3.5 h-3.5 shrink-0" /> {t('excludeHint')}
                </p>
                {reference && (
                <p data-ref-hint="true" className="ml-1 text-xs font-medium text-slate-600 flex items-center gap-1">
                    <Info className="w-3.5 h-3.5 shrink-0" /> {t('refHint')}
                </p>
                )}

                {results.map((res, i) => {
                const scoreDiff = res.score - results[0].score;
                const cardKey = res.placement.map(slot => (slot && slot.memory ? slot.memory.id : 0)).join('-');
                const compact = viewMode === 'compact';
                const expanded = !compact && (expandOverrides[cardKey] !== undefined ? expandOverrides[cardKey] : (viewMode === 'all' || i < DEFAULT_EXPANDED_COUNT));
                const memberNames = res.placement.filter(Boolean).map(slot => getShortName(slot.memory)).join(' / ');
                return (
                <article key={cardKey} data-card-expanded={expanded ? 'true' : 'false'} data-card-compact={compact ? 'true' : undefined} className="@container bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden transition-shadow hover:shadow-lg [&_button]:scroll-mt-[var(--ref-pad,0px)]">

                    <div className="bg-ink text-paper flex items-center gap-2 pr-3">
                    {compact ? (
                    <div className="flex-1 min-w-0 flex items-center gap-2 pl-4 pr-2 py-3 min-h-[52px]">
                        <span className={`text-xs px-2.5 py-1 rounded-sm font-black shrink-0 ${i === 0 ? 'bg-gold-400 text-ink' : 'bg-slate-300 text-slate-900'}`}>#{i + 1}</span>
                        <span className="sr-only sm:not-sr-only tracking-wide text-sm md:text-base font-bold">{t('recComb')}</span>
                    </div>
                    ) : (
                    <button
                        type="button"
                        onClick={() => toggleCard(cardKey, expanded)}
                        aria-expanded={expanded}
                        className="flex-1 min-w-0 flex items-center gap-2 pl-4 pr-2 py-3 min-h-[52px] text-left focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold-300"
                    >
                        <span className={`text-xs px-2.5 py-1 rounded-sm font-black shrink-0 ${i === 0 ? 'bg-gold-400 text-ink' : 'bg-slate-300 text-slate-900'}`}>#{i + 1}</span>
                        <span className="sr-only sm:not-sr-only tracking-wide text-sm md:text-base font-bold">{t('recComb')}</span>
                        <ChevronDown className={`w-4 h-4 shrink-0 text-paper/70 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                    </button>
                    )}
                    <div className="flex items-center gap-2 shrink-0">
                        {i > 0 && (
                        <>
                        <span className="hidden md:inline-flex text-xs font-bold text-paper bg-paper/10 px-2.5 py-1 rounded-full border border-paper/30">
                            {scoreDiff === 0 ? t('vsFirstTie') : t('vsFirstDiff', scoreDiff)}
                        </span>
                        <span className="md:hidden inline-flex text-xs font-bold text-paper bg-paper/10 px-2 py-1 rounded-full border border-paper/30">
                            {scoreDiff === 0 ? t('vsFirstShortTie') : t('vsFirstShortDiff', scoreDiff)}
                        </span>
                        </>
                        )}
                        <div className="text-sm font-black text-paper bg-paper/10 px-3 py-1 rounded-full border border-paper/25 flex items-center gap-1.5 shadow-inner whitespace-nowrap">
                            {t('score')} {res.score}
                        </div>
                        <button
                            type="button"
                            onClick={() => copyWithFeedback(buildResultText(res, i), `r${i}`)}
                            aria-label={t('copyResultLabel')}
                            className="min-h-[36px] text-xs font-bold text-paper bg-paper/10 hover:bg-paper/20 border border-paper/30 px-3 py-1.5 rounded-full flex items-center gap-1.5 transition-colors whitespace-nowrap focus:outline-hidden focus-visible:ring-2 focus-visible:ring-white"
                        >
                            {copiedKey === `r${i}` ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            {copiedKey === `r${i}` ? t('resultCopied') : t('copyResult')}
                        </button>
                    </div>
                    </div>

                    {compact ? (
                    <>
                    {renderCompactStats(res, i)}
                    <div className="px-3 pt-2.5 pb-3 bg-slate-50/80">
                        {renderPortraitStrip(res, i, false)}
                    </div>
                    </>
                    ) : !expanded ? (
                    <div onClick={() => toggleCard(cardKey, expanded)} className="px-4 py-2.5 flex items-center gap-3 text-sm cursor-pointer">
                        <span aria-hidden="true" data-mini-portraits="true" className="flex shrink-0 -space-x-1">
                            {res.placement.filter(Boolean).map(slot => (
                                <MemoryPortrait key={slot.memory.id} memory={slot.memory} showLabel={false} className="w-7 h-7 object-contain" />
                            ))}
                        </span>
                        <span className="truncate min-w-0 flex-1 text-slate-700 font-medium" title={memberNames}>{memberNames}</span>
                        <span className={`shrink-0 text-xs font-bold whitespace-nowrap ${res.totalCost > resultMeta.costLimit ? 'text-red-600' : 'text-slate-600'}`}>
                            {t('costWord')} {res.totalCost}/{resultMeta.costLimit}
                        </span>
                    </div>
                    ) : (
                    <>
                    <div className="grid grid-cols-3 md:grid-cols-9 gap-[1px] bg-slate-200 border-b border-slate-200 text-center relative z-10 shadow-xs">
                    <div className="py-1.5 bg-slate-50 flex flex-col items-center justify-center">
                        <span className="text-xs text-slate-600 font-bold">{t('totalCost')}</span>
                        <span className={`text-sm md:text-base font-black ${res.totalCost > resultMeta.costLimit ? 'text-red-600' : 'text-slate-800'}`}>
                        {res.totalCost} <span className="text-xs font-bold text-slate-500">/ {resultMeta.costLimit}</span>
                        </span>
                    </div>
                    {STAT_DEFS.map(def => {
                        const highlighted = highlightedStats.includes(def.key);
                        return (
                        <div key={def.key} className={`py-1.5 flex flex-col items-center justify-center ${highlighted ? HOT_CELL : 'bg-white'}`}>
                            <span className="text-xs text-slate-600 font-bold flex items-center gap-0.5"><def.Icon className={`w-3 h-3 ${def.iconCls}`} /> {statLabel(def)}</span>
                            <span className={`text-sm md:text-base font-black ${def.valCls}`}>{res.stats[def.key]}</span>
                            {def.key === mainKey && gapEl('main', res.stats[def.key])}
                        </div>
                        );
                    })}
                    {renderCompCell(res, 'py-1.5 flex flex-col items-center justify-center')}
                    </div>

                    <div className="p-3 bg-slate-50/80">
                    {renderPortraitStrip(res, i)}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2.5">
                        {res.placement.map((slot, idx) => renderSlot(res, i, slot, idx))}
                    </div>
                    </div>
                    </>
                    )}

                </article>
                );
                })}
            </section>
            )}
            </div>

            </div>
        </main>

        {route === 'owned' && (
        <OwnedPage t={t} memories={memoriesDatabase} qtyById={ownedQtyById} onSetQty={handleOwnedSetQty} onSetMany={handleOwnedSetMany}
            onToast={setToast} onOpenBackup={setBackupMode} getShortName={getShortName} getDisplayName={getDisplayName}
            firstRunOpen={firstRunOpen} onFirstRun={handleFirstRun} />
        )}

        {route === 'jobpanel' && <JobPanelPage t={t} lang={lang} memories={memoriesDatabase} qtyById={ownedQtyById} getShortName={getShortName} getDisplayName={getDisplayName} onGoOwned={() => navigate('owned')} />}

        {route === 'settings' && (
        <SettingsPage t={t} ownedOnly={ownedOnly} onToggleOwnedOnly={() => setOwnedOnly(v => !v)} ownedCount={ownedCount} total={memoriesDatabase.length}
            onGoOwned={() => navigate('owned')}
            exMems={excludedMemories.map(id => memoriesDatabase.find(m => m.id === id)).filter(Boolean)} getName={getDisplayName}
            onRestore={handleRestoreMemory} onRestoreAll={handleRestoreAll} ignoring={ignoreExclusions} onToggleIgnore={() => setIgnoreExclusions(v => !v)}
            onOpenBackup={setBackupMode} fetchOk={fetchOk} fetchMessage={fetchMessage} onReload={() => window.location.reload()} onResetAll={handleResetAll}
            themePref={themePref} onThemeChange={(p) => { setThemePref(p); saveThemePref(p); }} installKind={install.kind} onInstall={handleInstall} />
        )}

        {installHelp && <InstallHelp t={t} onClose={() => setInstallHelp(false)} />}

        {backupMode && (
        <BackupDialog t={t} mode={backupMode} exportText={backupMode === 'export' ? buildExportText() : ''} onClose={() => setBackupMode(null)}
            onImport={applyBackup} summarize={summarizeBackup} />
        )}

        {/* 手機：畫面底部的分頁列 */}
        <BottomTabBar t={t} route={route} navigate={navigate} seen={navSeen} />

        {/* 排除前的確認視窗 */}
        {pendingExclude && (
        <ExcludeConfirmDialog
            memory={pendingExclude}
            name={getDisplayName(pendingExclude)}
            ignoring={ignoreExclusions}
            alreadyExcluded={ignoreExclusions && excludedMemories.includes(pendingExclude.id)}
            t={t}
            onConfirm={confirmExclude}
            onCancel={() => setPendingExclude(null)}
        />
        )}

        {/* 排除後的復原提示 / 一般提示 */}
        {toast && (
        <div className={`fixed inset-x-0 z-[60] flex justify-center px-3 pointer-events-none ${shortcutVisible ? 'bottom-[calc(var(--tab-total)_+_6rem)] md:bottom-[calc(var(--safe-b)_+_6rem)]' : 'bottom-[calc(var(--tab-total)_+_1rem)] md:bottom-[calc(var(--safe-b)_+_1rem)]'} lg:bottom-[calc(var(--safe-b)_+_1.5rem)]`}>
            <div role="status" aria-live="polite" className="pointer-events-auto bg-ink text-paper border border-paper/20 rounded-xl shadow-xl px-4 py-3 flex items-center gap-3 text-sm max-w-md">
                <span data-toast-text="true" className="min-w-0 break-words">{toast.kind === 'exclude' ? t(toast.reapplied ? 'excludedToastReapplied' : 'excludedToast', toast.label) : toast.message}</span>
                {toast.kind === 'action' && (
                <button
                    type="button"
                    data-toast-action="true"
                    onClick={toast.onAction}
                    className="shrink-0 min-h-[36px] flex items-center gap-1 font-bold text-toast-accent hover:text-toast-accent-hi px-2 rounded-sm focus:outline-hidden focus-visible:ring-2 focus-visible:ring-paper"
                >
                    <Undo2 className="w-4 h-4" /> {toast.actionLabel}
                </button>
                )}
                {toast.kind === 'exclude' && (
                <button
                    type="button"
                    onClick={() => handleRestoreMemory(toast.id)}
                    className="shrink-0 min-h-[36px] flex items-center gap-1 font-bold text-toast-accent hover:text-toast-accent-hi px-2 rounded-sm focus:outline-hidden focus-visible:ring-2 focus-visible:ring-paper"
                >
                    <Undo2 className="w-4 h-4" /> {t('undo')}
                </button>
                )}
            </div>
        </div>
        )}

        {/* 手機／平板：條件抽屜（內容和桌面左欄的條件面板相同）。結果在後面即時更新，底部按鈕關閉並回到結果 */}
        {!isDesktop && settingsOpen && (
        <Sheet id="settings-panel" titleId="conditions-title" onClose={closeConditions} closeLabel={t('refClose')} widthClass="md:max-w-lg"
            footer={(
                <button type="button" data-conditions-done="true" onClick={hasResults ? handleShortcut : closeConditions}
                    className={`w-full min-h-[48px] bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-xl shadow-lg flex items-center justify-center gap-2 ${FOCUS_RING}`}>
                    {hasResults ? <><Star className="w-5 h-5 fill-current" />{t('viewResults', results[0].score)}</> : t('refClose')}
                </button>
            )}>
            <h2 id="conditions-title" className="text-lg font-extrabold text-slate-800 pr-12 mb-4">{t('settings')}</h2>
            {settingsBody}
        </Sheet>
        )}

        {/* 單欄時：結果不在畫面內的快速捷徑（會順便收合設定） */}
        {shortcutVisible && (
        <div className="lg:hidden fixed bottom-[var(--tab-total)] md:bottom-0 inset-x-0 z-30 pt-3 pb-3 md:pb-[calc(0.75rem_+_var(--safe-b))] pl-[calc(0.75rem_+_var(--safe-l))] pr-[calc(0.75rem_+_var(--safe-r))] pointer-events-none bg-linear-to-t from-slate-100 via-slate-100/90 to-transparent">
            <button
                type="button"
                onClick={handleShortcut}
                className={`pointer-events-auto w-full min-h-[48px] bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-xl shadow-lg flex items-center justify-center gap-2 ${FOCUS_RING}`}
            >
                <Star className="w-5 h-5 fill-current" />
                {t('viewResults', results[0].score)}
                <ArrowDown className="w-5 h-5" />
            </button>
        </div>
        )}
        </div>
    );
}
