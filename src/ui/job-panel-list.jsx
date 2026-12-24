import { PANEL_CAP, mergeConds } from '../logic/job-panel.js';
import { condLabel } from '../logic/job-panel-text.js';
import { FOCUS_RING } from './common.js';
import { SlotCoin } from './job-panel-marks.jsx';
import { JobPanelRow } from './job-panel-row.jsx';

// === 職業面板：列表模式 ===
// 一格（記憶體面板）一張卡，連續排列：圓幣（格子顏色＋編號）、「記憶體面板N」、可放／持有隻數、條件標籤、效果、橫向一列的名單（JobPanelRow，最多 8 隻）。
// 格子顏色只表示「這格只收哪個顏色」，所以用圓幣；持有與否另外用名牌與灰階表示（顏色分工見專案文件 job-panel-visual-design.md）。

// 圓幣（SlotCoin）放在 job-panel-marks.jsx（row 也要用，放這裡會變成 list↔row 互相 import）；這裡原樣再匯出，其他檔案照舊從這裡 import。
export { SlotCoin };

// 標籤條的色條（格子顏色，只是輔助；格號才是主要資訊）
export const SLOT_BAR = { '黃色': 'bg-slot-yellow', '綠色': 'bg-green-500', '紅色': 'bg-red-500', '藍色': 'bg-blue-500', '紫色': 'bg-purple-500' };

// 標籤條：每格一顆按鈕，點了直接跳到那張卡（跳轉由頁面處理，見 job-panel-page.jsx）。
// 這是頁內導覽，不是分頁（tabs）：用 nav＋一般按鈕，沒有「目前所在」的標示（手動捲動時也不會跟著亮）。
// 持有 0 隻的格：虛線框、字色淡一階、色條減淡，一眼看出這格現在填不了。
export const JobPanelTags = ({ t, panels, results, onJump }) => (
    <nav aria-label={t('jobPanelTagsLabel')} data-jp-tags="true" className="jp-fade-x -mx-3 md:-mx-5 px-3 md:px-5 py-1">
        <ul role="list" className="flex w-max gap-1.5">
            {panels.map((p, i) => {
                const empty = results[i].ownedCount === 0;
                return (
                    <li key={p.no}>
                        <button type="button" data-jp-tag={p.no} data-jp-tag-empty={empty ? 'true' : undefined} aria-label={t('jobPanelTagLabel', p.no, results[i].ownedCount)}
                            onClick={() => onJump(p.no)}
                            className={`relative h-9 min-w-9 px-2 overflow-hidden rounded-lg border bg-white text-sm font-extrabold tabular-nums cursor-pointer ${FOCUS_RING} ${empty ? 'border-dashed border-slate-400 text-slate-500 hover:bg-slate-50' : 'border-slate-300 text-slate-800 hover:bg-slate-50'}`}>
                            <span aria-hidden="true" data-jp-tag-bar={p.color} className={`absolute inset-x-0 top-0 h-1 ${SLOT_BAR[p.color] || SLOT_BAR['黃色']} ${empty ? 'opacity-40' : ''}`} />
                            <span aria-hidden="true" className="relative top-px">{p.no}</span>
                        </button>
                    </li>
                );
            })}
        </ul>
    </nav>
);

const TAG = 'inline-flex items-center rounded-sm border px-2 py-0.5 text-xs font-semibold leading-tight';
// 條件標籤一律中性色（含系統條件，不加「系統：」前綴）。卡片不顯示各格增加的能力（效果）：使用者 12-13 指示，視覺定案的示意圖本來就沒有。
export const COND_TAG = `${TAG} border-slate-300 bg-slate-100 text-slate-700`;

const PanelCard = ({ t, lang, panel, result, onlyOwned, qtyById, getShortName, getDisplayName, onPick, onSeeAll }) => {
    const conds = mergeConds(panel.conds);
    return (
        <li data-jp-card={panel.no} data-jp-color={panel.color} className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
            <div className="flex items-center gap-2.5">
                <SlotCoin color={panel.color} no={panel.no} />
                <div className="min-w-0">
                    {/* tabIndex -1：標籤條跳轉後，焦點移到這個標題（螢幕閱讀器與鍵盤接著從這張卡往下），不另外畫外框 */}
                    <h3 id={`jp-card-${panel.no}`} tabIndex={-1} data-jp-card-title="true" className="text-base font-extrabold leading-tight text-slate-800 outline-hidden">{t('jobPanelNo', panel.no)}</h3>
                    <p data-jp-card-count="true" className="text-xs font-bold leading-snug text-slate-600 tabular-nums">{t('jobPanelCount', result.matchCount, result.ownedCount)}</p>
                </div>
            </div>
            <ul aria-label={t('jobPanelCondLabel')} data-jp-conds="true" className="mt-2 flex flex-wrap gap-1">
                {conds.map(c => <li key={c.key} className={COND_TAG}>{condLabel(c, t, lang)}</li>)}
            </ul>
            <div className="mt-1.5">
                <JobPanelRow t={t} panelNo={panel.no} result={result} onlyOwned={onlyOwned} qtyById={qtyById} getShortName={getShortName} getDisplayName={getDisplayName} onPick={onPick} onSeeAll={onSeeAll} />
            </div>
        </li>
    );
};

// results：每格的 listPanel 結果（和 jobData.panels 同順序），由頁面算好，標籤條也要用
export const JobPanelList = ({ t, lang, jobData, results, qtyById, onlyOwned, getShortName, getDisplayName, onPick, onSeeAll }) => (
    <>
        {/* 頁頂一句說明，不凍結，往下捲就看不到了 */}
        <p data-jobpanel-note="true" className="mb-3 text-sm leading-relaxed text-slate-600">{t('jobPanelListNote', t('jobPanelSeeAllShort'), PANEL_CAP)}</p>
        <ol role="list" data-jobpanel-list="true" className="flex flex-col gap-3">
            {jobData.panels.map((p, i) => (
                <PanelCard key={p.no} t={t} lang={lang} panel={p} result={results[i]} onlyOwned={onlyOwned} qtyById={qtyById}
                    getShortName={getShortName} getDisplayName={getDisplayName} onPick={(m, el) => onPick(m, p, el)} onSeeAll={(el) => onSeeAll(p, el)} />
            ))}
        </ol>
    </>
);
