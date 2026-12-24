import { matchPanel } from '../logic/job-panel.js';
import { groupOf } from '../logic/owned-view.js';
import { Check } from './icons.jsx';
import { JobPanelDetailFooter } from './job-panel-detail-footer.jsx';
import { SlotCoin } from './job-panel-list.jsx';
import { MemoryFacts } from './owned-sheets.jsx';
import { Sheet } from './sheet.jsx';

// === 職業面板頁：小面板（點名單裡的頭像開啟）===
// 上半部和持有頁的詳細面板一樣（MemoryFacts：頭像、名稱、能力值、CSV 新增欄位）。下面只有兩塊（使用者 12-16 指示縮短：太長、條件可以從別處看、
// 名單只列全部符合的所以不必逐條打勾；能力值不再加墨色框，免得使用者誤會）：
//   1. 「同職業符合的記憶體面板」：這隻符合的全部記憶體面板（含目前這一格；只是列出，不能點）。
//   2. 持有狀態（持有中／未持有）與「張數到持有頁改」的提示。這裡沒有 − ＋，也不顯示張數。
// 從樹狀模式開的（actions 有值）多一個固定頁尾：放到／換成／移除／移到／停用＋到持有頁（見 job-panel-detail-footer.jsx）；從列表開的 actions 是 null，沒有頁尾。
// 不顯示各格增加的能力（效果）：使用者 12-13 指示。
// 疊在「看全部」彈窗上時，由 Sheet 的層堆疊處理 Esc、Tab 與焦點（只有最上層回應；關掉後焦點回到點開它的頭像）。
export const JobPanelDetail = ({ t, memory, panel, jobData, owned, name, fullName, onClose, actions = null }) => {
    const matching = jobData.panels.filter(p => matchPanel(memory, p));
    const footer = actions && actions.fill && actions.fill.cur ? (
        <JobPanelDetailFooter t={t} panelNo={panel.no} memory={memory} owned={owned} fill={actions.fill} getShortName={actions.getShortName}
            onPlace={actions.onPlace} onRemove={actions.onRemove} onGoOwned={actions.onGoOwned} />
    ) : null;
    return (
        <Sheet id="jobpanel-detail" titleId="jobpanel-detail-title" onClose={onClose} closeLabel={t('refClose')} widthClass="md:max-w-md" dataAttr={{ 'data-jobpanel-detail': memory.id }} footer={footer}>
            <MemoryFacts t={t} memory={memory} name={name} fullName={fullName} groupLabel={t(groupOf(memory) === 'main' ? 'tabMain' : 'tabEvent')}
                titleId="jobpanel-detail-title" />

            {matching.length > 0 && (
            <section data-jp-detail-section="also" aria-labelledby="jobpanel-detail-also" className="mt-4 border-t border-slate-200 pt-3">
                <h3 id="jobpanel-detail-also" className="text-sm font-extrabold text-slate-800">{t('jobPanelDetailAlso')}</h3>
                <ul role="list" data-jp-detail-also="true" className="mt-1.5 flex flex-wrap gap-1.5">
                    {matching.map(p => (
                    <li key={p.no} data-jp-detail-also-no={p.no} className="inline-flex">
                        <SlotCoin color={p.color} no={p.no} />
                        <span className="sr-only">{t('jobPanelNo', p.no)}</span>
                    </li>
                    ))}
                </ul>
            </section>
            )}

            <div data-jp-detail-owned={owned ? 'true' : 'false'} className="mt-4 border-t border-slate-200 pt-3 flex items-start gap-3">
                <span className={`shrink-0 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-sm font-bold ${owned ? 'bg-blue-100 text-blue-900' : 'bg-slate-200 text-slate-600'}`}>
                    {owned && <Check aria-hidden="true" className="w-4 h-4" />}
                    {owned ? t('jobPanelDetailOwned') : t('jobPanelDetailNotOwned')}
                </span>
                <p className="min-w-0 pt-1 text-xs font-medium leading-snug text-slate-600">{t('jobPanelDetailOwnedNote', t('navOwned'))}</p>
            </div>
        </Sheet>
    );
};
