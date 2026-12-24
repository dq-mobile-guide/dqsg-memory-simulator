import { facetLabelKey } from '../logic/owned-view.js';
import { isStarEffect } from '../logic/solver.js';
import { useRef } from '../react.js';
import { FOCUS_RING, STAT_DEFS } from './common.js';
import { Check, Minus, Plus, Upload } from './icons.jsx';
import { MemoryPortrait } from './memory-portrait.jsx';
import { Sheet } from './sheet.jsx';

// === 持有頁的兩個面板 ===

// 記憶體的「基本資料」：頭像、名稱與副標、記憶體本身的特殊效果、能力值、CSV 新增欄位（有才顯示）。
// 持有頁的詳細面板（OwnedDetail）與職業面板頁的唯讀小面板（job-panel-detail.jsx）共用，兩邊長得一樣。
// highlightKeys：要加墨色框的能力值鍵（小面板把「這格條件用到的能力值」框起來；持有頁不傳）。框是 ring，不改版面大小。
export const MemoryFacts = ({ t, memory, name, fullName, groupLabel, titleId, highlightKeys = [] }) => {
    const extra = memory.extra ? Object.entries(memory.extra) : [];
    const no = memory.no ? `${groupLabel} ${memory.no}` : groupLabel;
    const sub = [memory.cName && memory.cName !== name ? memory.cName : (memory.jpName !== name ? memory.jpName : ''), no, `${t('costWord')} ${memory.cost}`].filter(Boolean).join(' · ');
    return (
        <>
            <div className="flex items-center gap-3 pr-8">
                <MemoryPortrait memory={memory} className="w-24 h-24 shrink-0 object-contain" showLabel={false} />
                <div className="min-w-0">
                    <h2 id={titleId} className="text-lg font-extrabold text-slate-900 break-words" title={fullName}>{name}</h2>
                    <p className="mt-0.5 text-sm font-medium text-slate-600 break-words">{sub}</p>
                    {memory.effects.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                        {memory.effects.map(e => (
                        <span key={e} className={`text-xs px-2 py-0.5 border rounded-full font-semibold ${isStarEffect(e) ? 'bg-amber-50 text-amber-900 border-amber-300' : 'bg-emerald-50 text-emerald-900 border-emerald-300'}`}>{e}</span>
                        ))}
                    </div>
                    )}
                </div>
            </div>

            <div role="group" aria-label={t('detailStats')} data-owned-detail-stats="true" className="mt-4 grid grid-cols-7 gap-1 text-center">
                {STAT_DEFS.map(def => (
                <div key={def.key} data-stat-hl={highlightKeys.includes(def.key) ? 'true' : undefined}
                    className={`rounded-lg bg-slate-50 border py-1.5 min-w-0 ${highlightKeys.includes(def.key) ? 'border-slate-800 ring-1 ring-slate-800' : 'border-slate-200'}`}>
                    <span className="block text-xs font-bold text-slate-600 truncate">{def.key === 'hp' ? 'HP' : t(def.short)}</span>
                    <span className={`block text-base font-black ${def.valCls}`}>{memory[def.key]}</span>
                </div>
                ))}
            </div>

            {extra.length > 0 && (
            <dl data-owned-detail-extra="true" className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                {extra.map(([k, v]) => (
                <div key={k} className="contents">
                    <dt className="font-bold text-slate-600">{facetLabelKey(k) ? t(facetLabelKey(k)) : k}</dt>
                    <dd className="font-bold text-slate-800 break-words">{t('facetValue', k, v)}</dd>
                </div>
                ))}
            </dl>
            )}
        </>
    );
};

// 詳細面板：長按（電腦版右鍵）開啟。上半部是 MemoryFacts，下面是 − ＋ 調整持有張數。
export const OwnedDetail = ({ t, memory, qty, limit, name, fullName, groupLabel, onSet, onClose }) => {
    return (
        <Sheet id="owned-detail" titleId="owned-detail-title" onClose={onClose} closeLabel={t('refClose')} widthClass="md:max-w-md" dataAttr={{ 'data-owned-detail': memory.id }}>
            <MemoryFacts t={t} memory={memory} name={name} fullName={fullName} groupLabel={groupLabel} titleId="owned-detail-title" />

            <div className="mt-4 border-t border-slate-200 pt-3 flex items-center gap-3">
                <div className="min-w-0 flex-1">
                    <p className="text-base font-extrabold text-slate-900">{t('detailQty')}</p>
                    <p className="text-xs font-medium text-slate-600">{t('detailQtyNote', limit)}</p>
                </div>
                <button type="button" data-detail-minus="true" disabled={qty <= 0} onClick={() => onSet(qty - 1)} aria-label={t('detailMinus')}
                    className={`w-11 h-11 shrink-0 rounded-full border border-slate-300 bg-white text-slate-800 flex items-center justify-center hover:bg-slate-50 disabled:opacity-40 disabled:hover:bg-white ${FOCUS_RING}`}>
                    <Minus className="w-5 h-5" />
                </button>
                <span data-detail-qty={qty} role="status" aria-live="polite" className={`w-8 shrink-0 text-center text-2xl font-black tabular-nums ${qty >= limit ? 'text-amber-700' : 'text-slate-900'}`}>{qty}</span>
                <button type="button" data-detail-plus="true" disabled={qty >= limit} onClick={() => onSet(qty + 1)} aria-label={t('detailPlus')}
                    className={`w-11 h-11 shrink-0 rounded-full border border-slate-300 bg-white text-slate-800 flex items-center justify-center hover:bg-slate-50 disabled:opacity-40 disabled:hover:bg-white ${FOCUS_RING}`}>
                    <Plus className="w-5 h-5" />
                </button>
            </div>
        </Sheet>
    );
};

// 第一次進入：問要不要先全部設為持有。關掉視窗（✕、Esc、點背景）＝保持空白。
export const OwnedFirstRun = ({ t, onChoose }) => {
    const primaryRef = useRef(null);
    return (
        <Sheet id="owned-first-run" titleId="owned-first-run-title" onClose={() => onChoose('blank')} closeLabel={t('refClose')} initialFocusRef={primaryRef} dataAttr={{ 'data-owned-first-run': 'true' }}>
            <h2 id="owned-first-run-title" className="text-lg font-extrabold text-slate-900 pr-8">{t('firstTitle')}</h2>
            <p className="mt-1 text-sm text-slate-600 leading-relaxed">{t('firstDesc')}</p>
            <div className="mt-4 space-y-2">
                <button ref={primaryRef} type="button" data-first-run="all" onClick={() => onChoose('all')}
                    className={`w-full min-h-[48px] rounded-xl bg-blue-600 text-white font-bold hover:bg-blue-700 flex items-center justify-center gap-2 ${FOCUS_RING}`}>
                    <Check className="w-5 h-5" /> {t('firstAll')}
                </button>
                <button type="button" data-first-run="import" onClick={() => onChoose('import')}
                    className={`w-full min-h-[48px] rounded-xl border border-slate-300 bg-white text-slate-800 font-bold hover:bg-slate-50 flex items-center justify-center gap-2 ${FOCUS_RING}`}>
                    <Upload className="w-5 h-5" /> {t('firstImport')}
                </button>
                <button type="button" data-first-run="blank" onClick={() => onChoose('blank')}
                    className={`w-full min-h-[48px] rounded-xl text-slate-700 font-bold hover:bg-slate-100 ${FOCUS_RING}`}>
                    {t('firstBlank')}
                </button>
            </div>
        </Sheet>
    );
};
