import { calculateCostByLevel, JOB_CATEGORIES, SORT_OPTIONS } from '../logic/jobs.js';
import { useEffect, useRef, useState } from '../react.js';
import { FOCUS_RING, POP_THEMES } from './common.js';
import { ElementIcon } from './element-icon.jsx';
import { ArrowRight, Check, ChevronDown, Coins, X } from './icons.jsx';
import { MemoryPortrait } from './memory-portrait.jsx';
import { SortIcons, SortLabel } from './sort-select.jsx';

// === 凍結列膠囊點開的簡易視窗 ===
// 外框（BarPopover）：浮在內容上方、不推擠版面，上緣小箭頭對準被點的膠囊；內容各自一個小元件。

export const BarPopover = ({ id, theme, title, geom, onClose, closeLabel, children }) => {
    const th = POP_THEMES[theme];
    return (
        <section id={id} data-bar-pop={id} data-pop-theme={theme} aria-label={title} tabIndex={-1}
            style={geom ? { top: geom.top, ...(geom.wide ? { left: geom.left, width: geom.width } : null) } : undefined}
            className={`absolute z-30 rounded-2xl border-2 outline-hidden ${geom ? '' : 'top-full'} ${geom && geom.wide ? '' : 'inset-x-2'} ${th.panel}`}>
            {geom && geom.notchX !== null && <span aria-hidden="true" data-bar-pop-notch="true" style={{ left: geom.notchX - 8 }}
                className={`pointer-events-none absolute -top-[9px] z-10 w-4 h-4 rotate-45 rounded-tl-[3px] border-l-2 border-t-2 ${th.notch}`} />}
            <div className="rounded-[14px] overflow-hidden">
                <div className={`flex items-center gap-2 ${th.head} pl-3 pr-1.5 py-1.5`}>
                    <h3 className="text-sm font-bold">{title}</h3>
                    <button type="button" data-bar-pop-close="true" onClick={onClose} aria-label={closeLabel}
                        className={`ml-auto min-h-[36px] min-w-[36px] rounded-full text-lg leading-none ${th.close} ${FOCUS_RING}`}>
                        <span aria-hidden="true">✕</span>
                    </button>
                </div>
                {children}
            </div>
        </section>
    );
};

// 職業選擇（設定面板與凍結列的職業視窗共用）：第一排 基本職／上級職（分頁按鈕），第二排該類別的職業。
// 目前看的類別是本元件自己的狀態，職業從別處被改掉時會跟著換到該職業所在的類別。
const categoryOf = (jobName) => (JOB_CATEGORIES.find(c => c.jobs.some(j => j.name === jobName)) || JOB_CATEGORIES[0]).category;

export const JobPicker = ({ scope, t, selectedJob, onSelectJob, trailing = null, below = null }) => {
    const [category, setCategory] = useState(() => categoryOf(selectedJob.name));
    useEffect(() => { setCategory(categoryOf(selectedJob.name)); }, [selectedJob.name]);
    const cat = JOB_CATEGORIES.find(c => c.category === category) || JOB_CATEGORIES[0];
    return (
        <div data-job-picker={scope} className="space-y-2.5">
            <div className="flex items-center gap-1">
                <div role="tablist" aria-label={t('barPopCategory')} className="flex-1 min-w-0 grid grid-cols-2 gap-1 p-1 rounded-full bg-slate-100">
                    {JOB_CATEGORIES.map(c => {
                        const on = c.category === cat.category;
                        return (
                            <button key={c.category} type="button" role="tab" aria-selected={on} data-job-tab={c.category}
                                onClick={() => setCategory(c.category)}
                                className={`min-h-[38px] rounded-full text-sm font-bold ${FOCUS_RING} ${on ? 'bg-slate-800 text-white shadow-xs' : 'text-slate-700 hover:bg-slate-200'}`}>
                                {t(c.category)}
                            </button>
                        );
                    })}
                </div>
                {trailing}
            </div>
            <div role="tabpanel" aria-label={t(cat.category)} className="flex flex-wrap gap-1.5">
                {cat.jobs.map(job => {
                    const on = selectedJob.name === job.name;
                    return (
                        <button key={job.name} type="button" data-pick-job={job.name} aria-pressed={on} onClick={() => onSelectJob(job)}
                            className={`px-3.5 py-2 min-h-[40px] rounded-full text-sm font-bold border transition-all ${FOCUS_RING} ${on
                                ? 'bg-blue-600 text-white border-blue-600 shadow-md'
                                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50 hover:border-slate-400'}`}>
                            {t(job.name)}
                        </button>
                    );
                })}
            </div>
            {below}
        </div>
    );
};

// 職業與 Cost 視窗：職業選擇（兩排）＋ Cost 上限
export const JobCostPop = ({ t, selectedJob, onSelectJob, isAdvanced, isManual, levelOption, setLevelOption,
    manualCostText, onManualChange, onManualBlur, manualInvalid }) => (
    <div className="p-3 space-y-3">
        <JobPicker scope="pop" t={t} selectedJob={selectedJob} onSelectJob={onSelectJob} />
        <div className="border-t border-slate-100 pt-3">
            <label htmlFor="pop-cost-level" className="text-sm font-bold text-slate-700 mb-1 flex items-center gap-1">
                <Coins className="w-4 h-4 text-amber-500" />
                {t('barPopCostLabel')}
            </label>
            <div className="relative">
                <select id="pop-cost-level" value={levelOption} onChange={(e) => setLevelOption(e.target.value)}
                    className="w-full pl-3 pr-10 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-hidden transition-all font-semibold text-base bg-white appearance-none cursor-pointer">
                    <option value="manual">{t('manualCost')}</option>
                    {Array.from({ length: 55 }, (_, i) => 55 - i).map(lv => (
                        <option key={lv} value={lv}>Lv {lv} : {t('costWord')} {calculateCostByLevel(lv, isAdvanced)}</option>
                    ))}
                </select>
                <div className="absolute inset-y-0 right-0 flex items-center px-3 pointer-events-none text-slate-500">
                    <ChevronDown className="w-5 h-5" />
                </div>
            </div>
            {isManual && (
                <div className="mt-2 bg-slate-50 p-2 rounded-xl border border-slate-200 flex items-center gap-3">
                    <label htmlFor="pop-cost-manual" className="text-sm text-slate-600 font-bold whitespace-nowrap">{t('customVal')}</label>
                    <input id="pop-cost-manual" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off"
                        value={manualCostText} onChange={onManualChange} onBlur={onManualBlur} aria-invalid={manualInvalid}
                        className={`flex-1 min-w-0 px-3 py-1.5 border rounded-lg focus:ring-2 outline-hidden font-bold text-base ${manualInvalid ? 'border-red-400 focus:ring-red-400' : 'border-slate-300 focus:ring-blue-500 focus:border-blue-500'}`}
                        placeholder={t('inputLimit')} />
                </div>
            )}
        </div>
    </div>
);

// 排序：小視窗清單，高度只放約 5 又 1/2 列，其餘上下滑動（半列露出提示還能滑）
export const SortPop = ({ t, value, onChoose }) => {
    const listRef = useRef(null);
    useEffect(() => {
        const el = listRef.current && listRef.current.querySelector('[aria-selected="true"]');
        if (el && listRef.current) listRef.current.scrollTop = Math.max(0, el.offsetTop - 44);
    }, []);
    return (
        <ul ref={listRef} role="listbox" aria-label={t('barPopSort')} data-sort-scroll="true"
            className="relative max-h-[246px] overflow-y-auto overscroll-contain">
            {SORT_OPTIONS.map((opt, i) => {
                const selected = opt.value === value;
                return (
                    <li key={opt.value} role="option" aria-selected={selected} data-value={opt.value} tabIndex={0}
                        onClick={() => onChoose(opt.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onChoose(opt.value); } }}
                        className={`min-h-[44px] px-3 py-2 flex items-center gap-2 cursor-pointer text-base ${i > 0 ? 'border-t border-slate-100' : ''} ${FOCUS_RING}
                            ${selected ? 'bg-blue-50 font-bold text-blue-900' : 'bg-white hover:bg-slate-100 font-medium text-slate-800'}`}>
                        <SortIcons value={opt.value} />
                        <SortLabel value={opt.value} t={t} />
                        {selected && <Check className="w-4 h-4 shrink-0 text-blue-700" />}
                    </li>
                );
            })}
        </ul>
    );
};

// 目前指定的特殊效果：全部列出，每條可 ×取消
export const FxPop = ({ requirements, labelOf, elementOf, onRemove, t }) => (
    <ul className="p-3 flex flex-wrap gap-2">
        {requirements.map(r => {
            const el = elementOf(r.kind);
            return (
                <li key={r.kind} data-pop-fx={r.kind} className="inline-flex items-center rounded-full border bg-emerald-50 border-emerald-300 max-w-full">
                    <span className="min-h-[40px] pl-3.5 pr-1 text-sm font-bold text-emerald-900 inline-flex items-center gap-1.5 min-w-0">
                        {el && <ElementIcon element={el} className="w-4 h-4 shrink-0" />}
                        <span className="truncate">{labelOf(r)}</span>
                    </span>
                    <button type="button" onClick={() => onRemove(r.kind)} aria-label={t('fxRemove', labelOf(r))}
                        className={`min-h-[40px] w-10 shrink-0 rounded-r-full flex items-center justify-center text-emerald-900 hover:bg-emerald-100 ${FOCUS_RING}`}>
                        <X className="w-3.5 h-3.5" />
                    </button>
                </li>
            );
        })}
    </ul>
);

// 排除的記憶體：頭像＋名稱，點「恢復」；「全部恢復」；「忽略排除清單」開關（忽略時清單保留，用全部記憶體計算）
export const ExcludedPop = ({ memories, getName, onRestore, onRestoreAll, ignoring, onToggleIgnore, t }) => (
    <div>
        <ul className="max-h-[246px] overflow-y-auto overscroll-contain">
            {memories.map((mem, i) => (
                <li key={mem.id} data-pop-excluded={mem.id} className={`flex items-center gap-2.5 px-3 py-1.5 min-h-[52px] ${i > 0 ? 'border-t border-slate-100' : ''}`}>
                    <span className="w-10 h-10 shrink-0 flex items-center justify-center">
                        <MemoryPortrait memory={mem} showLabel={false} className="w-10 h-10 object-contain" />
                    </span>
                    <span data-pop-excluded-name="true" className="min-w-0 flex-1 text-sm font-bold text-slate-800 leading-snug break-words">{getName(mem)}</span>
                    <button type="button" data-restore-memory={mem.id} onClick={() => onRestore(mem.id)} title={t('restore')}
                        aria-label={`${t('restore')}: ${getName(mem)}`}
                        className={`min-h-[36px] px-2.5 rounded-lg text-xs font-bold text-red-700 border border-red-300 hover:bg-red-50 inline-flex items-center gap-1 ${FOCUS_RING}`}>
                        {t('popRestore')} <X className="w-3 h-3" />
                    </button>
                </li>
            ))}
        </ul>
        <div className="border-t border-slate-100 px-3 py-1.5 flex items-center justify-between gap-2">
            <p className="min-w-0 text-xs text-slate-500">{t('excludedPanelHint')}</p>
            <button type="button" data-restore-all="true" onClick={onRestoreAll}
                className={`shrink-0 min-h-[36px] px-2 rounded-lg text-xs font-bold text-blue-700 hover:bg-blue-50 ${FOCUS_RING}`}>
                {t('restoreAll')}
            </button>
        </div>
        <div className="mx-3 mb-3 flex items-center justify-between gap-3 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5">
            <span id="ignore-excl-label" className="min-w-0 text-sm font-bold text-slate-800 leading-snug">
                {t('ignoreExclusions')}
                <span id="ignore-excl-desc" className="block text-xs font-medium text-slate-500">{t('ignoreExclusionsDesc')}</span>
            </span>
            <button type="button" role="switch" aria-checked={ignoring} data-ignore-switch="true"
                aria-labelledby="ignore-excl-label" aria-describedby="ignore-excl-desc" onClick={onToggleIgnore}
                className={`relative inline-block w-12 h-7 shrink-0 rounded-full transition-colors ${ignoring ? 'bg-amber-500' : 'bg-slate-300'} ${FOCUS_RING}`}>
                <span aria-hidden="true" className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow transition-transform ${ignoring ? 'translate-x-5' : ''}`}></span>
            </button>
        </div>
    </div>
);

// 開關列（設定頁與凍結列視窗共用）：左邊說明、右邊開關。idBase 用來串起 aria-labelledby／describedby。
export const SwitchRow = ({ idBase, label, desc, checked, onToggle, tone = 'teal', dataAttr = {} }) => (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5">
        <span id={`${idBase}-label`} className="min-w-0 text-sm font-bold text-slate-800 leading-snug">
            {label}
            {desc && <span id={`${idBase}-desc`} className="block text-xs font-medium text-slate-600">{desc}</span>}
        </span>
        <button type="button" role="switch" aria-checked={checked} {...dataAttr}
            aria-labelledby={`${idBase}-label`} aria-describedby={desc ? `${idBase}-desc` : undefined} onClick={onToggle}
            className={`relative inline-block w-12 h-7 shrink-0 rounded-full transition-colors ${checked ? (tone === 'amber' ? 'bg-amber-600' : 'bg-teal-700') : 'bg-slate-400'} ${FOCUS_RING}`}>
            <span aria-hidden="true" className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : ''}`}></span>
        </button>
    </div>
);

// 僅限持有：只有開關、已持有數、一行說明，以及前往持有頁的按鈕（不提排除清單）
export const OwnedOnlyPop = ({ t, on, onToggle, ownedCount, total, onGoOwned }) => (
    <div className="p-3 space-y-3">
        <SwitchRow idBase="own-pop" label={t('ownedSwitchLabel')} desc={t('ownedSwitchCount', ownedCount, total)} checked={on} onToggle={onToggle} dataAttr={{ 'data-owned-only-switch': 'pop' }} />
        <p className="text-xs text-slate-600 leading-relaxed">{t('ownedPopNote')}</p>
        <button type="button" data-owned-go="true" onClick={onGoOwned}
            className={`w-full min-h-[44px] rounded-xl border-2 border-teal-700 bg-white text-teal-900 font-bold hover:bg-teal-50 flex items-center justify-center gap-1.5 ${FOCUS_RING}`}>
            {t('ownedPopGo')} <ArrowRight className="w-4 h-4" />
        </button>
    </div>
);
