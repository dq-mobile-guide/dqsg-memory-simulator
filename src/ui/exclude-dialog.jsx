import { useEffect, useRef } from '../react.js';
import { FOCUS_RING } from './common.js';
import { Ban } from './icons.jsx';
import { MemoryPortrait } from './memory-portrait.jsx';

// === 排除確認視窗 ===
// 頭像整張都是排除按鈕，所以排除前一律先確認，避免在手機上滑動時誤觸。
// 預設焦點在「取消」；Esc、點背景＝取消；Tab 只在視窗內循環；開啟時鎖住背景捲動，關閉後焦點回到原本的按鈕
// （按鈕已被重新計算移除時，改回結果標題）。
export const ExcludeConfirmDialog = ({ memory, name, t, onConfirm, onCancel, ignoring = false, alreadyExcluded = false }) => {
    const rootRef = useRef(null);
    const cancelRef = useRef(null);
    const cancelRefFn = useRef(onCancel);
    cancelRefFn.current = onCancel;
    useEffect(() => {
        const previous = document.activeElement;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        if (cancelRef.current) cancelRef.current.focus();
        const onKey = (e) => {
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelRefFn.current(); return; }
            if (e.key !== 'Tab' || !rootRef.current) return;
            const els = Array.from(rootRef.current.querySelectorAll('button:not([disabled])'));
            if (els.length === 0) return;
            const first = els[0];
            const last = els[els.length - 1];
            if (!rootRef.current.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
            else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        };
        document.addEventListener('keydown', onKey, true);
        return () => {
            document.removeEventListener('keydown', onKey, true);
            document.body.style.overflow = previousOverflow;
            let target = previous && document.contains(previous) ? previous : document.getElementById('results-title');
            if (target && target.focus) {
                if (!target.matches('button, a, input, select, textarea, [tabindex]')) target.setAttribute('tabindex', '-1');
                target.focus({ preventScroll: true });
            }
        };
    }, []);
    return (
        <div data-exclude-dialog="true" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60"
            onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
            <div ref={rootRef} role="dialog" aria-modal="true" aria-labelledby="exclude-dialog-title" aria-describedby="exclude-dialog-desc"
                className="w-full max-w-sm bg-white rounded-2xl shadow-2xl p-5 space-y-4">
                <div className="flex items-center gap-3">
                    <MemoryPortrait memory={memory} className="w-16 h-16 shrink-0 object-contain" showLabel={false} />
                    <div className="min-w-0">
                        <h2 id="exclude-dialog-title" className="text-base font-extrabold text-slate-800">{t(alreadyExcluded ? 'excludeConfirmTitleAlready' : 'excludeConfirmTitle')}</h2>
                        <p data-exclude-dialog-name="true" className="mt-0.5 text-sm font-bold text-slate-700 break-words">{name}</p>
                    </div>
                </div>
                <div id="exclude-dialog-desc" className="space-y-2">
                    <p className="text-sm text-slate-600 leading-relaxed">{t(alreadyExcluded ? 'excludeConfirmDescAlready' : 'excludeConfirmDesc')}</p>
                    {ignoring && !alreadyExcluded && (
                    <p data-exclude-ignoring-note="true" className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 leading-relaxed">{t('excludeConfirmIgnoringNote')}</p>
                    )}
                </div>
                <div className="flex gap-2">
                    <button ref={cancelRef} type="button" data-exclude-cancel="true" onClick={onCancel}
                        className={`flex-1 min-h-[44px] rounded-xl border border-slate-300 bg-white text-slate-800 font-bold hover:bg-slate-50 ${FOCUS_RING}`}>
                        {t('excludeConfirmCancel')}
                    </button>
                    <button type="button" data-exclude-confirm="true" onClick={onConfirm}
                        className={`flex-1 min-h-[44px] rounded-xl bg-red-600 text-white font-bold hover:bg-red-700 flex items-center justify-center gap-1.5 ${FOCUS_RING}`}>
                        <Ban className="w-4 h-4" /> {t(alreadyExcluded ? 'excludeConfirmOkAlready' : 'excludeConfirmOk')}
                    </button>
                </div>
            </div>
        </div>
    );
};
