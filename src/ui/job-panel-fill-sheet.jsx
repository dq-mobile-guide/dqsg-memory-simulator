import { FOCUS_RING } from './common.js';
import { Pencil, Sparkles } from './icons.jsx';
import { SlotCoin } from './job-panel-list.jsx';
import { MemoryPortrait } from './memory-portrait.jsx';
import { Sheet } from './sheet.jsx';

// === 職業面板：「記憶體面板配置」視窗（樹狀模式凍結列的「已填 N/10」晶片打開）===
// 標題與副標（職業・已填・手動幾格）、進度小幣一排（實線＝已填、虛線淡化＝沒填）、主按鈕「自動填滿」（有可再填時寫明可多填幾格）＋「清除」、
// 逐格列（格號幣・頭像・名稱・Cost・標籤：手動＝墨底白字＋鉛筆、自動＝淡底＋星星；標籤一律有文字與圖示，不靠顏色）、
// 缺口列（虛線框「還沒有放」＋原因；整份資料裡符合的只有 1 隻時才點名是哪一隻）、底部固定說明。
// 按「自動填滿」或「清除」後由頁面關閉視窗、改用頁面的提示條回報結果（視窗開著時提示條在視窗外，鍵盤與讀屏使用者碰不到「復原」）。
const TAG = 'shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold leading-tight';

export const gapText = (t, g, byId, getShortName) => {
    const only = g.onlyId !== null && byId.get(g.onlyId) ? getShortName(byId.get(g.onlyId)) : null;
    if (g.kind === 'noMatch') return t('fillGapNoMatch');
    if (g.kind === 'notOwned') return only ? t('fillGapNotOwnedOnly', only) : t('fillGapNotOwned', g.matchCount);
    if (g.kind === 'unplaced') return t('fillGapUnplaced', g.ownedCount);
    if (only && g.heldAt !== null) return t(g.heldManual ? 'fillGapTakenOnlyManual' : 'fillGapTakenOnly', only, g.heldAt) + (g.willMove ? t('fillGapWillMove') : '');
    return t('fillGapTaken');
};

export const JobPanelFillSheet = ({ t, jobLabel, jobData, fill, getShortName, onAuto, onClear, onClose }) => {
    const { cur, plan, gaps, byId } = fill;
    const manual = new Set(cur.locked);
    const gapOf = new Map(gaps.map(g => [g.no, g]));
    const canFill = plan.result.filled > 0;
    return (
        <Sheet id="jobpanel-fill" titleId="jobpanel-fill-title" onClose={onClose} closeLabel={t('refClose')} dataAttr={{ 'data-jobpanel-fill': 'true' }}
            footer={<p data-jp-fill-note="true" className="text-xs leading-relaxed text-slate-600">{t('fillNote')}</p>}>
            <h2 id="jobpanel-fill-title" className="pr-10 text-lg font-extrabold leading-tight text-slate-800">{t('fillTitle')}</h2>
            <p data-jp-fill-sub="true" className="mt-0.5 text-sm font-bold text-slate-600 tabular-nums">{t('fillSub', jobLabel, cur.filled, cur.total, cur.locked.length)}</p>

            <div role="img" aria-label={t('fillProgress', cur.filled, cur.total)} data-jp-fill-progress="true" className="mt-3 grid w-full gap-1"
                style={{ gridTemplateColumns: `repeat(${jobData.panels.length}, minmax(0, 1fr))`, maxWidth: `calc(${jobData.panels.length} * 2.25rem + ${jobData.panels.length - 1} * 0.25rem)` }}>
                {jobData.panels.map(p => <SlotCoin key={p.no} color={p.color} no={p.no} dim={!(p.no in cur.placement)} fluid />)}
            </div>

            <div className="mt-3 flex gap-2">
                <button type="button" data-jp-fill-auto="true" onClick={onAuto} disabled={!canFill}
                    className={`flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 px-3 text-sm font-bold text-white hover:bg-slate-700 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${FOCUS_RING}`}>
                    <Sparkles aria-hidden="true" className="w-4 h-4" />
                    {plan.gain > 0 ? t('fillAutoGain', plan.gain) : t('fillAuto')}
                </button>
                <button type="button" data-jp-fill-clear="true" onClick={onClear} disabled={cur.filled === 0}
                    className={`min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${FOCUS_RING}`}>
                    {t('fillClear')}
                </button>
            </div>
            {!canFill && <p data-jp-fill-nothing="true" className="mt-2 text-xs leading-snug text-slate-600">{t('fillNothingToFill')}</p>}

            <ol role="list" data-jp-fill-rows="true" className="mt-3 flex flex-col gap-1.5">
                {jobData.panels.map(p => {
                    const m = byId.get(cur.placement[p.no]);
                    if (m) {
                        const isManual = manual.has(p.no);
                        return (
                            <li key={p.no} data-jp-fill-row={p.no} data-jp-fill-kind={isManual ? 'manual' : 'auto'} className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2">
                                <SlotCoin color={p.color} no={p.no} />
                                <span aria-hidden="true" className="block w-11 h-11 shrink-0"><MemoryPortrait memory={m} className="w-full h-full object-contain" showLabel={false} /></span>
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-bold leading-tight text-slate-800 line-clamp-2 break-words">{getShortName(m)}</span>
                                    <span className="block text-xs font-bold text-slate-600 tabular-nums">{t('costWord')} {m.cost}</span>
                                </span>
                                {isManual
                                    ? <span className={`${TAG} bg-slate-800 text-white`}><Pencil aria-hidden="true" className="w-3 h-3" />{t('fillTagManual')}</span>
                                    : <span className={`${TAG} border border-slate-300 bg-slate-100 text-slate-700`}><Sparkles aria-hidden="true" className="w-3 h-3" />{t('fillTagAuto')}</span>}
                            </li>
                        );
                    }
                    const g = gapOf.get(p.no);
                    return (
                        <li key={p.no} data-jp-fill-gap={p.no} data-jp-fill-gap-kind={g ? g.kind : undefined} className="flex items-center gap-2.5 rounded-xl border border-dashed border-slate-300 px-2.5 py-2">
                            <SlotCoin color={p.color} no={p.no} dim />
                            <span className="min-w-0 flex-1">
                                <span className="block text-sm font-bold leading-tight text-slate-700">{t('fillGapTitle')}</span>
                                {g && <span className="block text-xs leading-snug text-slate-600">{gapText(t, g, byId, getShortName)}</span>}
                            </span>
                        </li>
                    );
                })}
            </ol>
        </Sheet>
    );
};
