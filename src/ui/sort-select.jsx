import { SORT_OPTIONS } from '../logic/jobs.js';
import { useEffect, useRef, useState } from '../react.js';
import { SORT_ICONS, SORT_NOTES, STAT_DEFS } from './common.js';
import { Check, ChevronDown, Star } from './icons.jsx';

// === 排序基準選單 ===
// 原生 <select> 的選項放不了圖示與備註，所以改成自製的單選清單（ARIA select-only combobox）：
// 按鈕顯示目前選項，清單直接在原位置展開（不用浮層，不會被裁切）；
// 鍵盤：↑↓ Home End 移動、Enter／空白鍵選取、Esc 關閉、Tab 離開時關閉；焦點一直留在按鈕，用 aria-activedescendant 指向目前項目。
export const SortIcons = ({ value }) => (
    <span aria-hidden="true" className="flex items-center gap-1 w-9 shrink-0">
        {(SORT_ICONS[value] || []).map(key => {
            if (key === 'star') return <Star key={key} className="w-4 h-4 text-amber-500 fill-current" />;
            const def = STAT_DEFS.find(d => d.key === key);
            return def ? <def.Icon key={key} className={`w-4 h-4 ${def.iconCls}`} /> : null;
        })}
    </span>
);

export const SortLabel = ({ value, t }) => (
    <span className="min-w-0 flex-1 truncate">
        {t(value)}
        {SORT_NOTES[value] && <span className="ml-1.5 text-xs font-normal text-slate-600">（{t(SORT_NOTES[value])}）</span>}
    </span>
);

export const SortSelect = ({ id, labelId, value, onChange, t }) => {
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(0);
    const wrapRef = useRef(null);
    const listRef = useRef(null);
    const n = SORT_OPTIONS.length;
    const selectedIdx = Math.max(0, SORT_OPTIONS.findIndex(o => o.value === value));
    const optId = (i) => `${id}-opt-${i}`;
    const openList = () => { setActive(selectedIdx); setOpen(true); };
    const choose = (i) => { onChange(SORT_OPTIONS[i].value); setOpen(false); };

    // 點選單以外的地方就關閉
    useEffect(() => {
        if (!open) return;
        const onDown = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); };
        document.addEventListener('pointerdown', onDown);
        return () => document.removeEventListener('pointerdown', onDown);
    }, [open]);
    // 展開後確保清單在畫面內（手機上設定面板可能已經捲到下方）
    useEffect(() => {
        if (open && listRef.current && listRef.current.scrollIntoView) listRef.current.scrollIntoView({ block: 'nearest' });
    }, [open]);

    const onKeyDown = (e) => {
        if (!open) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openList(); }
            return;
        }
        switch (e.key) {
            case 'ArrowDown': e.preventDefault(); setActive(a => Math.min(a + 1, n - 1)); break;
            case 'ArrowUp': e.preventDefault(); setActive(a => Math.max(a - 1, 0)); break;
            case 'Home': e.preventDefault(); setActive(0); break;
            case 'End': e.preventDefault(); setActive(n - 1); break;
            case 'Enter': case ' ': e.preventDefault(); choose(active); break;
            case 'Escape': e.preventDefault(); setOpen(false); break;
            case 'Tab': setOpen(false); break;
            default: break;
        }
    };

    return (
        <div ref={wrapRef}>
            <div className="relative">
                <button type="button" id={id} role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-list`}
                    aria-labelledby={labelId} aria-activedescendant={open ? optId(active) : undefined} data-value={value}
                    onClick={() => (open ? setOpen(false) : openList())} onKeyDown={onKeyDown}
                    className="w-full min-h-[44px] pl-3 pr-10 py-2 border border-slate-300 rounded-xl hover:bg-slate-50 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-hidden transition-all font-semibold text-base bg-white text-left flex items-center gap-2 cursor-pointer">
                    <SortIcons value={value} />
                    <SortLabel value={value} t={t} />
                </button>
                <div className="absolute inset-y-0 right-0 flex items-center px-3 pointer-events-none text-slate-500">
                    <ChevronDown className={`w-5 h-5 transition-transform ${open ? 'rotate-180' : ''}`} />
                </div>
            </div>
            {open && (
                <ul ref={listRef} id={`${id}-list`} role="listbox" aria-labelledby={labelId}
                    onMouseDown={(e) => e.preventDefault()}
                    className="mt-1.5 border border-slate-300 rounded-xl bg-white overflow-hidden shadow-xs scroll-mb-24">
                    {SORT_OPTIONS.map((opt, i) => {
                        const selected = opt.value === value;
                        return (
                            <li key={opt.value} id={optId(i)} role="option" aria-selected={selected} data-value={opt.value}
                                onClick={() => choose(i)} onMouseMove={() => { if (active !== i) setActive(i); }}
                                className={`min-h-[44px] px-3 py-2 flex items-center gap-2 cursor-pointer text-base ${i > 0 ? 'border-t border-slate-100' : ''} ${
                                            selected ? (active === i ? 'bg-blue-100' : 'bg-blue-50') : (active === i ? 'bg-slate-100' : 'bg-white')} ${selected ? 'font-bold text-blue-900' : 'font-medium text-slate-800'}`}>
                                <SortIcons value={opt.value} />
                                <SortLabel value={opt.value} t={t} />
                                {selected && <Check className="w-4 h-4 shrink-0 text-blue-700" />}
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
};
