import { useEffect, useRef } from '../react.js';
import { FOCUS_RING } from './common.js';
import { X } from './icons.jsx';

// === 對話框外框 ===
// 手機：從畫面底部升起的面板（內容底部讓開手機的上滑條）；≥768px：置中的對話框。
// 可選的 footer 固定在面板底部（內容很長時仍看得到）。
// 開啟時鎖住背景捲動、Tab 只在視窗內循環、Esc 或點背景關閉（剛開啟的 0.4 秒內忽略點背景，避免長按放開時被誤關），
// 關閉後焦點回到原本的按鈕。
// 可以疊層（例如「看全部」視窗上再開小面板）：開著的 Sheet 依開啟順序排成一疊（模組層級的 stack），
// 只有最上層回應 Esc、Tab 循環與點背景；捲動鎖用計數，最後一層關閉才還原；每層關閉後焦點回到自己開啟前的按鈕。
// 下層先被關掉（例如換頁時整疊一起卸載）時，焦點要回去的按鈕交給上面那層，等它也關了再回去。
const stack = [];
let scrollLocks = 0;
let savedOverflow = '';
const lockScroll = () => {
    if (scrollLocks++ === 0) { savedOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; }
};
const unlockScroll = () => {
    if (--scrollLocks === 0) document.body.style.overflow = savedOverflow;
};

export const Sheet = ({ id, title, titleId, onClose, closeLabel, children, widthClass = 'md:max-w-md', initialFocusRef = null, dataAttr = {}, footer = null }) => {
    const rootRef = useRef(null);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;
    const openedAt = useRef(0);
    const entryRef = useRef(null);
    useEffect(() => {
        openedAt.current = Date.now();
        const entry = { previous: document.activeElement, fallbacks: [] };
        entryRef.current = entry;
        stack.push(entry);
        lockScroll();
        const root = rootRef.current;
        if (initialFocusRef && initialFocusRef.current) initialFocusRef.current.focus({ preventScroll: true });
        else if (root) root.focus({ preventScroll: true });
        const focusables = () => Array.from(root.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')).filter(el => el.offsetParent !== null);
        const onKey = (e) => {
            if (stack[stack.length - 1] !== entry) return; // 不是最上層：交給上面那層處理
            if (e.key === 'Escape') {
                // 展開中的下拉選單（排序等）自己處理 Esc：只關選單，不要連整個面板一起關掉
                const a = document.activeElement;
                if (a && root && root.contains(a) && a.getAttribute('role') === 'combobox' && a.getAttribute('aria-expanded') === 'true') return;
                e.preventDefault(); e.stopPropagation(); onCloseRef.current(); return;
            }
            if (e.key !== 'Tab' || !root) return;
            const els = focusables();
            if (els.length === 0) { e.preventDefault(); return; }
            const first = els[0];
            const last = els[els.length - 1];
            if (!root.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
            else if (e.shiftKey && (document.activeElement === first || document.activeElement === root)) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        };
        document.addEventListener('keydown', onKey, true);
        return () => {
            document.removeEventListener('keydown', onKey, true);
            const i = stack.indexOf(entry);
            const wasTop = i === stack.length - 1;
            stack.splice(i, 1);
            unlockScroll();
            if (!wasTop) { stack[i].fallbacks.push(entry.previous, ...entry.fallbacks); return; } // 上面還有一層：焦點等它關了再回去
            const back = [entry.previous, ...entry.fallbacks].find(el => el && document.contains(el) && el.focus);
            if (back) back.focus({ preventScroll: true });
        };
    }, []);
    return (
        <div {...dataAttr} className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-slate-900/60 max-md:pl-[var(--safe-l)] max-md:pr-[var(--safe-r)] md:p-4"
            onMouseDown={(e) => { if (e.target === e.currentTarget && Date.now() - openedAt.current > 400 && stack[stack.length - 1] === entryRef.current) onClose(); }}>
            <div ref={rootRef} id={id} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
                className={`w-full ${widthClass} max-h-[88vh] overflow-y-auto overscroll-contain bg-white rounded-t-3xl md:rounded-3xl shadow-2xl outline-hidden`}>
                <div aria-hidden="true" className="md:hidden mx-auto mt-2 h-1.5 w-10 rounded-full bg-slate-300" />
                <div className="relative px-5 pt-3 pb-[calc(1.25rem_+_var(--safe-b))] md:pb-5 md:pt-5">
                    {onClose && (
                    <button type="button" data-sheet-close="true" onClick={onClose} aria-label={closeLabel}
                        className={`absolute right-2 top-2 md:right-3 md:top-3 w-10 h-10 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 ${FOCUS_RING}`}>
                        <X className="w-5 h-5" />
                    </button>
                    )}
                    {children}
                </div>
                {footer && (
                <div data-sheet-footer="true" className="sticky bottom-0 bg-white border-t border-slate-200 px-5 pt-3 pb-[calc(0.75rem_+_var(--safe-b))] md:pb-3">
                    {footer}
                </div>
                )}
            </div>
        </div>
    );
};
