import { buildEffectStats, countEffect, effectChipLabel, effectFullLabel, normalizeSearch, requirementLabel, sortFxItems, toZh } from '../logic/effect-catalog.js';
import { DAMAGE_TYPE_KEYS, ELEMENT_COLUMNS, ELEMENT_STYLES, FX_GROUPS, FX_GROUP_KEYS, elementKind, elementOfKind } from '../logic/effect-kinds.js';
import { getReqBudget, getReqMin } from '../logic/effects.js';
import { createPortal, useEffect, useMemo, useRef, useState } from '../react.js';
import { FOCUS_RING } from './common.js';
import { ElementIcon } from './element-icon.jsx';
import { useMediaQuery } from './hooks.js';
import { AlertCircle, Check, ChevronDown, Search, X } from './icons.jsx';

const SEARCH_RESULT_LIMIT = 60;

export const EffectPicker = ({ catalog, memories, jobName, slotCount, lang, t, requirements, setRequirements, onNotice, query, setQuery }) => {
    const isDesktop = useMediaQuery('(min-width: 1024px)');
    const compact = !isDesktop;
    const [open, setOpen] = useState(false);          // 手機：展開頁面內的面板；桌面：開啟對話框
    const [tab, setTab] = useState('damage');
    const [dtype, setDtype] = useState(1);              // 屬性傷害的型態：0 全般、1 物理、2 咒文、3 吐息（見 DAMAGE_TYPE_TEXT）
    const [focusKind, setFocusKind] = useState('');     // 目前在調整門檻的條件
    const dialogRef = useRef(null);
    const stats = useMemo(() => buildEffectStats(memories, jobName), [memories, jobName]);

    const itemOf = (kind) => catalog.byKind.get(kind);
    const countOf = (kind, thr = 0) => countEffect(stats, kind, thr);
    const isOn = (kind) => requirements.some(r => r.kind === kind);
    // 格數預算：每個條件至少佔 1 格，保證張數合計不能超過職業格數
    const budgetUsed = getReqBudget(requirements);
    const budgetFull = budgetUsed >= slotCount;
    // 灰掉（0 張）的原因：只在限定其他職業的記憶體上，或是被 Cost 上限、排除清單擋掉
    const whyOff = (kind) => { const st = stats.get(kind); return t(st && st.limitedOut > 0 ? 'fxUnavailableLimit' : 'fxUnavailable'); };
    const labelOf = (item) => effectChipLabel(item, lang);
    const fullLabelOf = (item) => effectFullLabel(item, lang, t);
    const reqLabel = (r) => requirementLabel(r, catalog, lang, t);
    // 符合張數不足保證張數：這個條件目前不可能滿足（例如 Cost 上限調低、換了職業）
    const isShort = (r) => countOf(r.kind, r.thr) < getReqMin(r);

    const toggle = (kind) => {
        if (!isOn(kind) && budgetFull) { onNotice(t('fxBudgetFull', budgetUsed, slotCount)); return; }
        setRequirements(prev => {
            if (prev.some(r => r.kind === kind)) return prev.filter(r => r.kind !== kind);
            if (getReqBudget(prev) + 1 > slotCount) return prev;
            return [...prev, { kind, thr: 0, min: 1 }];
        });
        setFocusKind(kind);
    };
    const removeReq = (kind) => setRequirements(prev => prev.filter(r => r.kind !== kind));
    // 改門檻時符合張數會跟著變：保證張數若超過新的符合張數就降到符合張數，並提示
    const setThreshold = (kind, thr) => {
        const cur = requirements.find(r => r.kind === kind);
        const count = countOf(kind, thr);
        const clamped = cur && count >= 1 && getReqMin(cur) > count ? count : null;
        setRequirements(prev => prev.map(r => (r.kind === kind
            ? Object.assign({}, r, { thr, min: Math.min(getReqMin(r), Math.max(1, count)) })
            : r)));
        if (clamped !== null) onNotice(t('fxMinClamped', clamped));
    };
    // 改保證張數：合計不得超過格數（其他條件占用的格數以外，最多只能到剩下的格數）
    const setMin = (kind, m) => setRequirements(prev => {
        const others = prev.reduce((sum, r) => sum + (r.kind === kind ? 0 : getReqMin(r)), 0);
        const cap = Math.max(1, slotCount - others);
        return prev.map(r => (r.kind === kind ? Object.assign({}, r, { min: Math.min(Math.max(1, m), cap) }) : r));
    });
    const focusReq = requirements.find(r => r.kind === focusKind) || requirements[requirements.length - 1] || null;

    // 畫面尺寸在手機與桌面間切換時，收起展開中的面板／對話框
    useEffect(() => { setOpen(false); }, [isDesktop]);

    // 對話框：鎖住背景捲動、焦點留在對話框內（Tab 循環）、Esc 關閉、關閉後焦點回到開啟它的按鈕
    useEffect(() => {
        if (!(open && isDesktop)) return;
        const previous = document.activeElement;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const root = dialogRef.current;
        const focusables = () => Array.from(root.querySelectorAll('button:not([disabled]), input, [tabindex]:not([tabindex="-1"])')).filter(el => el.offsetParent !== null);
        // 不預設點進搜尋欄（桌面版一開就跳到搜尋欄很干擾）：焦點先放在對話框本身，Tab 才進入第一個控制項
        root.setAttribute('tabindex', '-1');
        root.focus({ preventScroll: true });
        const onKey = (e) => {
            if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); return; }
            if (e.key !== 'Tab') return;
            const els = focusables();
            if (els.length === 0) return;
            const first = els[0];
            const last = els[els.length - 1];
            if (!root.contains(document.activeElement)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
            else if (e.shiftKey && (document.activeElement === first || document.activeElement === root)) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        };
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = previousOverflow;
            if (previous && previous.focus) previous.focus();
        };
    }, [open, isDesktop]);

    // 分類頁籤：沒有任何效果的分類不顯示；「可選數」不含目前用不到（0 張）的效果
    const tabInfos = FX_GROUPS.map(g => {
        const items = catalog.items.filter(it => it.group === g);
        return { g, exists: items.length > 0, available: items.filter(it => countOf(it.kind) > 0).length, selected: items.filter(it => isOn(it.kind)).length };
    }).filter(x => x.exists);
    const activeTab = tabInfos.some(x => x.g === tab) ? tab : (tabInfos[0] ? tabInfos[0].g : '');
    const onTabKeyDown = (e) => {
        const idx = tabInfos.findIndex(x => x.g === activeTab);
        let next = -1;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (idx + 1) % tabInfos.length;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (idx - 1 + tabInfos.length) % tabInfos.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = tabInfos.length - 1;
        if (next < 0) return;
        e.preventDefault();
        const g = tabInfos[next].g;
        setTab(g);
        setQuery('');
        requestAnimationFrame(() => { const el = document.getElementById(`fx-tab-${g}`); if (el) el.focus(); });
    };

    // 搜尋
    const tokens = normalizeSearch(query.trim()).split(/\s+/).filter(Boolean);
    const searching = tokens.length > 0;
    const found = searching
        ? sortFxItems(catalog.items.filter(it => tokens.every(tk => it.search.includes(tk)))).filter(it => countOf(it.kind) > 0 || isOn(it.kind))
        : [];

    const chipCls = (on, off, block) => `inline-flex items-center gap-1.5 px-3 rounded-xl border text-sm transition-colors ${compact ? 'min-h-[44px]' : 'min-h-[40px]'} ${block ? 'w-full justify-start text-left' : ''} ${FOCUS_RING} ${
                on ? 'bg-emerald-50 border-emerald-600 text-emerald-900 font-bold'
                    : off ? 'bg-slate-50 border-slate-200 text-slate-500 cursor-not-allowed'
                    : 'bg-white border-slate-300 text-slate-700 font-medium hover:bg-slate-50'}`;

    // 灰掉有兩種原因：目前沒有符合的記憶體（0 張），或格數已被其他條件占滿（還沒選的條件不能再加）
    const renderChip = (item, block = false, label = null) => {
        const on = isOn(item.kind);
        const n = countOf(item.kind);
        const off = n === 0 && !on;
        const blocked = !on && !off && budgetFull;
        const dim = off || blocked;
        const why = off ? whyOff(item.kind) : blocked ? t('fxBudgetFull', budgetUsed, slotCount) : '';
        const el = elementOfKind(item.kind);
        return (
            <button key={item.kind} type="button" aria-pressed={on} disabled={dim}
                aria-label={`${fullLabelOf(item)}，${dim ? why : t('fxMatches', n)}`}
                title={dim ? why : undefined}
                onClick={() => toggle(item.kind)} className={chipCls(on, dim, block)}>
                {on && <Check className="w-3.5 h-3.5 shrink-0" />}
                {el && <ElementIcon element={el} className={`w-5 h-5 ${dim ? 'opacity-50' : ''}`} />}
                <span className={block ? 'flex-1 min-w-0 break-words' : ''}>{label || labelOf(item)}</span>
                <span className={`shrink-0 text-xs px-1.5 rounded-full ${on ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100 text-slate-600'}`}>{off ? '—' : n}</span>
                {item.limits.length > 0 && <span aria-hidden="true" className="shrink-0 text-xs">◆</span>}
            </button>
        );
    };

    const elementLabel = (col) => (col === 0 ? t('fxPlainShort') : lang === 'zh-TW' ? toZh(ELEMENT_COLUMNS[col]) : ELEMENT_COLUMNS[col]);
    // 屬性傷害：先選型態（全般／物理／咒文／吐息），再按屬性按鈕（無、火、冰、風、土、雷、光、闇）。手機與桌面是同一種操作，桌面的按鈕比較大。
    const renderElementCell = (col, ty) => {
        const kind = elementKind(col, ty);
        const item = kind ? itemOf(kind) : null;
        const on = !!kind && isOn(kind);
        const n = item ? countOf(kind) : 0;
        const off = n === 0 && !on;
        const blocked = !on && !off && budgetFull;
        const dim = off || blocked;
        const mark = item && item.limits.length > 0 ? '◆' : '';
        const name = item ? fullLabelOf(item) : (col === 0 ? `${t('fxPlain')}${t('fxTypeAll')}` : (lang === 'zh-TW' ? toZh(kind) : kind));
        const why = !kind || off ? (!kind ? t('fxUnavailable') : whyOff(kind)) : t('fxBudgetFull', budgetUsed, slotCount);
        return (
            <button key={col} type="button" aria-pressed={on} disabled={dim}
                aria-label={`${name}，${dim ? why : t('fxMatches', n)}`}
                title={dim ? why : undefined}
                onClick={() => toggle(kind)}
                className={`flex flex-col gap-0.5 items-center justify-center rounded-xl border transition-colors ${compact ? 'min-h-[76px]' : 'min-h-[68px]'} ${FOCUS_RING} ${
                            on ? 'bg-emerald-700 border-emerald-800 text-white'
                                : dim ? 'bg-slate-50 border-slate-200 text-slate-500 cursor-not-allowed'
                                : `${ELEMENT_STYLES[col]} hover:brightness-95`}`}>
                {/* 手機：圖示在名稱上方（欄位窄），「無」沒有圖示，用空白占位讓 8 個名稱對齊；桌面：圖示在名稱前面，「無」直接置中。 */}
                <span className={compact ? 'flex flex-col items-center gap-1' : 'flex items-center gap-1.5'}>
                    <ElementIcon element={ELEMENT_COLUMNS[col]} spacer={compact} className={`${compact ? 'w-5 h-5' : 'w-6 h-6'} ${dim ? 'opacity-50' : ''}`} />
                    <span className={`${compact ? 'text-base' : 'text-lg'} font-bold leading-none`}>{elementLabel(col)}</span>
                </span>
                <span className={`${compact ? 'text-xs' : 'text-sm'} leading-none`}>{off ? '—' : (compact ? n : t('fxCountUnit', n))}{mark}</span>
            </button>
        );
    };

    const fxItems = (g, sub) => sortFxItems(catalog.items.filter(it => it.group === g && (sub === undefined || it.sub === sub)));
    const subTitle = (text) => <div className="text-sm font-bold text-slate-700">{text}</div>;

    const renderDamage = () => (
        <div className="flex flex-col gap-2">
            {subTitle(t('fxElementDamage'))}
            <div role="group" aria-label={t('fxDamageType')} className={`flex gap-1 p-1 bg-slate-200 rounded-xl ${compact ? '' : 'max-w-md'}`}>
                {DAMAGE_TYPE_KEYS.map((key, ty) => {
                    const picked = ELEMENT_COLUMNS.filter((_, c) => { const k = elementKind(c, ty); return !!k && isOn(k); }).length;
                    return (
                        <button key={key} type="button" aria-pressed={dtype === ty} onClick={() => setDtype(ty)}
                            className={`flex-1 min-h-[44px] rounded-lg text-sm font-bold flex items-center justify-center gap-1.5 ${FOCUS_RING} ${dtype === ty ? 'bg-white text-blue-900 shadow-xs' : 'text-slate-700 hover:bg-slate-100'}`}>
                            {t(key)}
                            {picked > 0 && <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-700 text-white text-xs font-bold flex items-center justify-center">{picked}</span>}
                        </button>
                    );
                })}
            </div>
            <div className="grid grid-cols-8 gap-1">{ELEMENT_COLUMNS.map((_, c) => renderElementCell(c, dtype))}</div>
            <p className="text-xs text-slate-600 leading-relaxed">{t('fxDamageHelp')}</p>
        </div>
    );

    const renderPanel = () => {
        if (catalog.items.length === 0) return <span className="text-sm text-slate-600">{t('noEffects')}</span>;
        if (searching) {
            return (
                <div className="flex flex-col gap-2">
                    <p className="text-sm text-slate-600" role="status">
                        {found.length === 0 ? t('effectsNoMatch') : t('fxSearchCount', query.trim(), found.length) + (found.length > SEARCH_RESULT_LIMIT ? t('fxSearchMore') : '')}
                    </p>
                    <div className="flex flex-wrap gap-1.5">{found.slice(0, SEARCH_RESULT_LIMIT).map(it => renderChip(it, false, fullLabelOf(it)))}</div>
                </div>
            );
        }
        switch (activeTab) {
            case 'star':
                return <div className={compact ? 'flex flex-col gap-1.5' : 'grid grid-cols-2 gap-2'}>{fxItems('star').map(it => renderChip(it, true))}</div>;
            case 'damage':
                return renderDamage();
            case 'resist':
                return (
                    <div className="flex flex-col gap-4">
                        {[['status', 'fxStatus'], ['other', 'fxResOther'], ['family', 'fxResFamily']].map(([sub, key]) => (
                            fxItems('resist', sub).length > 0 && (
                                <div key={sub} className="flex flex-col gap-1.5">
                                    {subTitle(t(key))}
                                    <div className="flex flex-wrap gap-1.5">{fxItems('resist', sub).map(it => renderChip(it))}</div>
                                </div>
                            )
                        ))}
                    </div>
                );
            default:
                return <div className="flex flex-wrap gap-1.5">{fxItems(activeTab).map(it => renderChip(it))}</div>;
        }
    };

    const renderTabs = () => (
        <div role="tablist" aria-label={t('fxCategories')} aria-orientation={compact ? 'horizontal' : 'vertical'} onKeyDown={onTabKeyDown}
            className={compact ? 'flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1 custom-scrollbar' : 'flex flex-col gap-1'}>
            {tabInfos.map(info => {
                const active = !searching && info.g === activeTab;
                return (
                    <button key={info.g} id={`fx-tab-${info.g}`} type="button" role="tab" aria-selected={active} aria-controls="fx-panel"
                        tabIndex={info.g === activeTab ? 0 : -1}
                        onClick={() => { setTab(info.g); setQuery(''); }}
                        className={`shrink-0 flex items-center gap-1.5 border text-sm font-bold ${FOCUS_RING} ${compact ? 'min-h-[44px] px-3.5 rounded-full' : 'min-h-[48px] px-3.5 rounded-xl text-left'} ${
                                    active ? 'bg-blue-700 border-blue-700 text-white' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'}`}>
                        <span className={compact ? '' : 'flex-1'}>{t(FX_GROUP_KEYS[info.g])}</span>
                        {info.selected > 0 && <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-700 text-white text-xs font-bold flex items-center justify-center">{info.selected}</span>}
                        <span className={`text-xs font-medium ${active ? 'text-blue-100' : 'text-slate-600'}`}>{info.available}</span>
                    </button>
                );
            })}
        </div>
    );

    const renderSearch = () => (
        <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
                placeholder={t('fxSearchHint')} aria-label={t('effectsSearch')} autoComplete="off"
                className="w-full min-h-[44px] pl-9 pr-3 py-2 text-base md:text-sm border border-slate-400 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-hidden" />
        </div>
    );

    const renderTags = () => (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('fxSelectedList')}>
            {requirements.map(r => {
                const focused = !!focusReq && focusReq.kind === r.kind;
                const short = isShort(r);
                const el = elementOfKind(r.kind);
                return (
                    <span key={r.kind} data-short={short ? 'true' : undefined}
                        className={`inline-flex items-center rounded-full border ${short ? 'bg-red-50 border-red-300' : 'bg-emerald-50 border-emerald-300'} ${focused ? (short ? 'ring-2 ring-red-600' : 'ring-2 ring-emerald-600') : ''}`}>
                        <button type="button" onClick={() => setFocusKind(r.kind)}
                            className={`${compact ? 'min-h-[44px]' : 'min-h-[40px]'} pl-3.5 pr-1 rounded-l-full text-sm font-bold text-left inline-flex items-center gap-1.5 ${short ? 'text-red-900' : 'text-emerald-900'} ${FOCUS_RING}`}>
                            {el && <ElementIcon element={el} className="w-4 h-4" />}
                            {short && <><AlertCircle className="w-3.5 h-3.5 shrink-0" /><span className="sr-only">{t('fxShortSr')}</span></>}
                            <span>{reqLabel(r)}</span>
                        </button>
                        <button type="button" onClick={() => removeReq(r.kind)} aria-label={t('fxRemove', reqLabel(r))}
                            className={`${compact ? 'min-h-[44px]' : 'min-h-[40px]'} w-10 rounded-r-full flex items-center justify-center ${short ? 'text-red-900 hover:bg-red-100' : 'text-emerald-900 hover:bg-emerald-100'} ${FOCUS_RING}`}>
                            <X className="w-3.5 h-3.5" />
                        </button>
                    </span>
                );
            })}
        </div>
    );

    const renderStrip = () => {
        const item = focusReq ? itemOf(focusReq.kind) : null;
        if (!focusReq || !item) return null;
        const n = countOf(focusReq.kind, focusReq.thr);
        const stat = stats.get(focusReq.kind);
        const limitedOut = stat ? stat.limitedOut : 0;
        const options = item.values.length > 1 ? [0, ...item.values.slice(1)] : [];
        const min = getReqMin(focusReq);
        const othersUsed = budgetUsed - min;
        // 只有多張記憶體符合時才需要選保證張數（已設成 2 以上、但符合張數後來變少時也要留著，才能調回來）
        const showMin = n > 1 || min > 1;
        const stripEl = elementOfKind(focusReq.kind);
        return (
            <div role="group" aria-label={t('fxThresholdLabel')} className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2.5 flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-2">
                    <strong className="min-w-0 break-words text-sm text-emerald-900 inline-flex items-center gap-1.5 self-center">
                        {stripEl && <ElementIcon element={stripEl} className="w-5 h-5" />}
                        <span>{fullLabelOf(item)}</span>
                    </strong>
                    <span className={`text-sm whitespace-nowrap ${n < min ? 'text-red-700 font-bold' : 'text-emerald-900'}`}>{t('fxMatches', n)}</span>
                </div>
                {options.length > 0 ? (
                    <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-emerald-900 shrink-0">{t('fxThreshold')}</span>
                        <div className="flex flex-1 gap-1.5">
                            {options.map(v => (
                                <button key={v} type="button" aria-pressed={focusReq.thr === v} onClick={() => setThreshold(focusReq.kind, v)}
                                    className={`flex-1 min-h-[44px] rounded-lg border text-sm font-bold ${FOCUS_RING} ${focusReq.thr === v ? 'bg-emerald-700 border-emerald-800 text-white' : 'bg-white border-emerald-300 text-emerald-900 hover:bg-emerald-100'}`}>
                                    {v === 0 ? t('fxAny') : t('fxAtLeast', v)}
                                </button>
                            ))}
                        </div>
                    </div>
                ) : (
                    <p className="text-sm text-emerald-900">{item.values.length === 1 ? t('fxSingleValue', item.values[0]) : t('fxNoValue')}</p>
                )}
                {showMin && (
                    <div className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-2">
                            <span id="fx-min-label" className="text-sm font-bold text-emerald-900 shrink-0">{t('fxMinLabel')}</span>
                            <div role="group" aria-labelledby="fx-min-label" className="flex flex-1 gap-1.5">
                                {Array.from({ length: slotCount }, (_, i) => i + 1).map(m => {
                                    const overBudget = m > slotCount - othersUsed;
                                    const overCount = m > n;
                                    const reason = overCount ? t('fxMinBlockedCount', n) : overBudget ? t('fxMinBlockedBudget', slotCount, othersUsed) : '';
                                    return (
                                        <button key={m} type="button" aria-pressed={min === m} disabled={overBudget || overCount}
                                            title={reason || undefined} aria-label={`${t('fxMinLabel')} ${t('fxMinOption', m)}${reason ? `，${reason}` : ''}`}
                                            onClick={() => setMin(focusReq.kind, m)}
                                            className={`flex-1 min-h-[44px] rounded-lg border text-sm font-bold ${FOCUS_RING} ${
                                                        min === m ? 'bg-emerald-700 border-emerald-800 text-white'
                                                            : (overBudget || overCount) ? 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed'
                                                            : 'bg-white border-emerald-300 text-emerald-900 hover:bg-emerald-100'}`}>
                                            {t('fxMinOption', m)}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                        {n < min
                            ? <p role="alert" className="text-xs font-bold text-red-700">{t('fxMinShort', n, min)}</p>
                            : <p className="text-xs text-emerald-900">{t('fxMinNote')}</p>}
                    </div>
                )}
                {item.limits.length > 0 && (
                    <p className="text-xs text-emerald-900">{t('fxLimitNote')}{limitedOut > 0 ? ` ${t('fxLimitOut', limitedOut)}` : ''}</p>
                )}
            </div>
        );
    };

    const summary = requirements.length > 0 ? requirements.map(reqLabel).join('、') : t('effectsNone');
    const hasReqs = requirements.length > 0;
    const anyShort = requirements.some(isShort);
    // 目前占用的格數（保證張數合計）。滿了就用橘色提醒，不能再增加條件或保證張數。
    const renderBudget = () => (
        <span data-budget={budgetUsed} data-budget-full={budgetFull ? 'true' : undefined} title={t('fxBudgetNote', slotCount)}
            className={`inline-flex items-center text-xs font-bold px-2 py-1 rounded-full border whitespace-nowrap ${budgetFull ? 'bg-amber-50 border-amber-400 text-amber-900' : 'bg-white border-emerald-200 text-emerald-800'}`}>
            {t('fxBudget', budgetUsed, slotCount)}
        </span>
    );
    const clearAll = () => { setRequirements([]); setFocusKind(''); };

    return (
        <div>
            <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls="effects-panel" aria-haspopup={isDesktop ? 'dialog' : undefined}
                className={`w-full min-h-[44px] px-3 py-2 rounded-xl border bg-white text-left flex items-center gap-2 transition-colors hover:bg-slate-50 ${FOCUS_RING} ${hasReqs ? 'border-emerald-300' : 'border-slate-300'}`}>
                <span id="effects-label" className="text-sm font-bold text-slate-700 shrink-0">{t('effectsLabel')}</span>
                <span className={`flex-1 min-w-0 truncate text-sm ${hasReqs ? (anyShort ? 'text-red-700 font-bold' : 'text-emerald-800 font-bold') : 'text-slate-500'}`}>{anyShort && <span aria-hidden="true">⚠ </span>}{summary}</span>
                {isDesktop
                    ? <span className="shrink-0 text-sm font-bold text-blue-700">{t('fxOpen')}</span>
                    : <ChevronDown className={`w-4 h-4 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />}
            </button>

            {/* 桌面：已選條件固定顯示在按鈕下方，可直接取消 */}
            {isDesktop && !open && hasReqs && (
                <div className="mt-2 flex flex-col gap-1.5">
                    {renderTags()}
                    <div>{renderBudget()}</div>
                </div>
            )}

            {/* 手機：在頁面內展開 */}
            {compact && open && (
                <div id="effects-panel" role="group" aria-labelledby="effects-label" className="mt-2 flex flex-col gap-3">
                    {hasReqs ? (
                        <>
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-full">{t('effectsSelected', requirements.length)}</span>
                                    {renderBudget()}
                                </div>
                                <button type="button" onClick={clearAll}
                                    className={`text-xs font-bold text-slate-600 hover:text-slate-900 underline underline-offset-2 px-1.5 py-1.5 rounded-sm ${FOCUS_RING}`}>
                                    {t('effectsClear')}
                                </button>
                            </div>
                            {renderTags()}
                        </>
                    ) : (
                        <p className="text-xs text-slate-600">{t('fxNoneSelected')}</p>
                    )}
                    {renderSearch()}
                    {renderTabs()}
                    <div id="fx-panel" role="tabpanel" aria-labelledby={`fx-tab-${activeTab}`} className="min-h-[200px]">{renderPanel()}</div>
                    {renderStrip()}
                    <p className="text-xs text-slate-600">{t('fxCountNote')} {t('fxBudgetNote', slotCount)}</p>
                </div>
            )}

            {/* 桌面：對話框。掛到 body 最上層，才不會被頁面裡其他有層級的元素蓋住 */}
            {isDesktop && open && createPortal(
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
                    onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
                    <div id="effects-panel" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="effects-dialog-title"
                        style={{ height: 'min(720px, calc(100vh - 2rem))' }}
                        className="w-full max-w-4xl bg-white rounded-2xl shadow-2xl flex flex-col overflow-hidden outline-hidden">
                        <div className="flex items-center gap-4 px-5 py-4 border-b border-slate-200">
                            <div className="flex-1 min-w-0 flex items-center gap-3">
                                <h2 id="effects-dialog-title" className="text-lg font-bold text-slate-900">{t('fxDialogTitle')}</h2>
                                {hasReqs && renderBudget()}
                            </div>
                            <div className="w-80">{renderSearch()}</div>
                            <button type="button" onClick={() => setOpen(false)} aria-label={t('fxClose')}
                                className={`w-11 h-11 shrink-0 flex items-center justify-center rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 ${FOCUS_RING}`}>
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                        <div className="flex-1 min-h-0 flex">
                            <div className="w-56 shrink-0 p-3 border-r border-slate-200 bg-slate-50 overflow-y-auto">{renderTabs()}</div>
                            <div id="fx-panel" role="tabpanel" aria-labelledby={`fx-tab-${activeTab}`} className="flex-1 min-w-0 p-5 overflow-y-auto custom-scrollbar">{renderPanel()}</div>
                        </div>
                        <p className="px-5 py-2 text-xs text-slate-600 border-t border-slate-100">{t('fxCountNote')} {t('fxBudgetNote', slotCount)}</p>
                        {focusReq && <div className="px-5 pb-3">{renderStrip()}</div>}
                        <div className="flex items-center gap-3 px-5 py-3.5 border-t border-slate-200 bg-slate-50">
                            <div className="flex-1 min-w-0">
                                {hasReqs ? renderTags() : <span className="text-sm text-slate-600">{t('fxNoneSelected')}</span>}
                            </div>
                            {hasReqs && (
                                <button type="button" onClick={clearAll}
                                    className={`min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-700 hover:bg-slate-100 ${FOCUS_RING}`}>{t('effectsClear')}</button>
                            )}
                            <button type="button" onClick={() => setOpen(false)}
                                className={`min-h-[44px] px-5 rounded-xl border border-blue-700 bg-blue-700 text-sm font-bold text-white hover:bg-blue-800 ${FOCUS_RING}`}>{t('fxDone', requirements.length)}</button>
                        </div>
                    </div>
                </div>,
                document.body
            )}
        </div>
    );
};
