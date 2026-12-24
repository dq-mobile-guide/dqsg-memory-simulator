import { mergeConds } from '../logic/job-panel.js';
import { condLabel } from '../logic/job-panel-text.js';
import { COND_TAG, SlotCoin } from './job-panel-list.jsx';
import { JobPanelCell, markFor } from './job-panel-row.jsx';
import { Sheet } from './sheet.jsx';

// === 職業面板頁：「看全部」彈窗 ===
// 按一列最後的「+N／すべて」開啟：列出這一格符合的全部記憶體。列表模式與樹狀模式共用（兩邊一樣）。
// 外框是 Sheet（手機從底部升起、≥768px 置中；Esc、點背景、✕ 關閉；關閉後焦點回到「+N」按鈕，焦點由頁面在開啟前放好）。
// 版面：上面一塊固定（圓幣＋「記憶體面板N」＋可放／持有隻數＋條件標籤），下面名單自己捲動；
//   名單分「持有 N 隻」「未持有 N 隻」兩組（持有的在前，Cost 由低到高，未持有灰階）；「僅限持有」開啟時只列持有的、不分組，頂端寫一行說明。
// 名單區自己捲動、彈窗外框不捲：Sheet 的 ✕ 鈕是定位在內容裡的，外框一捲就會跟著捲走，所以把名單區的高度限制在外框上限（88vh）之內。
// 點頭像開小面板（疊在這個彈窗上，Esc 先關小面板），不改持有張數。
// placedAt：樹狀模式才傳（自動填滿的標記：放在這一格＝✓ 章、放在別格＝小幣＋格號，和底部卡的名單一樣）；列表模式開的不傳，外觀不變。
const GRID = 'grid grid-cols-4 gap-1.5';

export const JobPanelAllSheet = ({ t, lang, panel, result, onlyOwned, qtyById, getShortName, getDisplayName, onPick, onClose, placedAt = null }) => {
    const owned = result.list.filter(m => (qtyById.get(m.id) || 0) > 0);
    const notOwned = result.list.filter(m => !((qtyById.get(m.id) || 0) > 0));
    const conds = mergeConds(panel.conds);
    const grid = (list, labelId) => (
        <ul role="list" aria-labelledby={labelId} className={GRID}>
            {list.map(m => (
                <li key={m.id} className="min-w-0">
                    <JobPanelCell t={t} memory={m} owned={(qtyById.get(m.id) || 0) > 0} getShortName={getShortName} getDisplayName={getDisplayName} onPick={onPick}
                        mark={markFor(placedAt, panel.no, m.id)} />
                </li>
            ))}
        </ul>
    );
    return (
        <Sheet id="jobpanel-all" titleId="jobpanel-all-title" onClose={onClose} closeLabel={t('refClose')} widthClass="md:max-w-md" dataAttr={{ 'data-jobpanel-all': panel.no }}>
            {/* 88vh（Sheet 的上限）減掉面板自己的上下留白、拖曳把手與底部安全區；名單區用剩下的高度 */}
            <div className="flex flex-col max-h-[calc(88vh-3.5rem-var(--safe-b))]">
                <div data-jp-all-head="true" className="shrink-0 pr-10 pb-2.5 border-b border-slate-200">
                    <div className="flex items-center gap-2.5">
                        <SlotCoin color={panel.color} no={panel.no} />
                        <div className="min-w-0">
                            <h2 id="jobpanel-all-title" className="text-lg font-extrabold leading-tight text-slate-900">{t('jobPanelNo', panel.no)}</h2>
                            <p data-jp-all-count="true" className="text-xs font-bold leading-snug text-slate-600 tabular-nums">{t('jobPanelCount', result.matchCount, result.ownedCount)}</p>
                        </div>
                    </div>
                    <ul aria-label={t('jobPanelCondLabel')} data-jp-all-conds="true" className="mt-2 flex flex-wrap gap-1">
                        {conds.map(c => <li key={c.key} className={COND_TAG}>{condLabel(c, t, lang)}</li>)}
                    </ul>
                    {onlyOwned && <p data-jp-all-note="true" className="mt-2 text-xs font-bold leading-snug text-slate-600">{t('jobPanelAllOnlyOwned')}</p>}
                </div>
                <div data-jp-all-scroll="true" className="min-h-0 flex-1 overflow-y-auto overscroll-contain -mx-5 px-5 pt-3 pb-1">
                    {onlyOwned ? grid(result.list, 'jobpanel-all-title') : (
                        <div className="space-y-4">
                            {owned.length > 0 && (
                            <section data-jp-all-group="owned">
                                <h3 id="jobpanel-all-owned" className="mb-1.5 text-sm font-extrabold text-slate-800 tabular-nums">{t('jobPanelAllOwned', owned.length)}</h3>
                                {grid(owned, 'jobpanel-all-owned')}
                            </section>
                            )}
                            {notOwned.length > 0 && (
                            <section data-jp-all-group="not-owned">
                                <h3 id="jobpanel-all-not-owned" className="mb-1.5 text-sm font-extrabold text-slate-600 tabular-nums">{t('jobPanelAllNotOwned', notOwned.length)}</h3>
                                {grid(notOwned, 'jobpanel-all-not-owned')}
                            </section>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </Sheet>
    );
};
