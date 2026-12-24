import { FOCUS_RING } from './common.js';
import { SlotCoin, Stamp } from './job-panel-marks.jsx';
import { MemoryPortrait, PortraitCost } from './memory-portrait.jsx';

// === 職業面板：一格（記憶體面板）符合的記憶體，橫向一列 ===
// 列表模式的每一張卡、樹狀模式的底部小卡共用這一個元件（兩邊長得一樣）。名單由 src/logic/job-panel.js 的 listPanel 算好傳進來
// （持有的在前、Cost 由低到高；最多 8 隻；超過的收進最後一顆「+N／看全部」）。
//
// 外觀沿用持有頁：持有＝彩色頭像＋淡藍名牌；未持有＝灰階淡化頭像＋灰名牌；沒有頭像的記憶體是顏色圓盤＋左下角 Cost。不顯示張數。
// 「+N」是實心墨框的圓盤（虛線＝沒有、實線墨框＝可以按）。點頭像開唯讀小面板、點「+N」開「看全部」視窗，兩者都由上層接（onPick、onSeeAll），
// 這個元件不改持有張數。
//
// 橫向捲動：原生捲動加上 scroll-snap（停下來時第一隻對齊左邊，不會卡在半隻）。每個頭像都是 <button>，用鍵盤 Tab 過去時瀏覽器會自動把它捲進畫面，
// 所以捲動容器本身不需要 tabindex。一顆頭像寬 80px：390px 寬的手機一列露出 4 隻多一點，第 5 隻露出一截，看得出可以左右滑。
const ITEM = 'shrink-0 w-20 snap-start';
const ITEM_BTN = `group w-full flex flex-col items-center gap-1 rounded-xl p-1 select-none touch-manipulation [-webkit-touch-callout:none] [-webkit-tap-highlight-color:transparent] hover:bg-slate-50 ${FOCUS_RING}`;
// 沒有符合的、或「僅限持有」下一隻都沒有時，用虛線框的一句話（虛線＝沒有）
const NOTE = 'rounded-xl border border-dashed border-slate-300 px-3 py-3 text-sm font-bold leading-snug text-slate-600';

// 一隻記憶體的頭像格（按鈕）：一列的每一格與「看全部」彈窗的格狀共用，兩邊長得一樣。寬度由外層決定（列裡 w-20、彈窗是 4 欄格子）。
// mark＝自動填滿的標記（只有樹狀底部卡傳；列表與彈窗不傳，外觀完全不變）：{ kind: 'here' } 放在這一格＝右上 ✓ 章；{ kind: 'other', no, color } 放在別格＝右上小幣＋格號
export const JobPanelCell = ({ t, memory: m, owned, getShortName, getDisplayName, onPick, mark = null }) => (
    <button type="button" data-jp-item={m.id} data-owned={owned ? 'true' : 'false'} data-jp-mark={mark ? (mark.kind === 'here' ? 'here' : String(mark.no)) : undefined}
        aria-label={t('jobPanelCellLabel', getDisplayName(m), m.cost, owned) + (mark ? (mark.kind === 'here' ? t('fillCellHere') : t('fillCellElsewhere', mark.no)) : '')}
        onClick={(e) => onPick(m, e.currentTarget)} className={ITEM_BTN}>
        <span className="relative block w-full aspect-square">
            {/* 未持有的灰階淡化；Cost 放在這一層外面，未持有的也看得清楚。沒有頭像時是顏色圓盤，不附名稱（名稱在下面的名牌上） */}
            <span className={`block w-full h-full transition-[filter,opacity] ${owned ? '' : 'grayscale opacity-45'}`}>
                <MemoryPortrait memory={m} className="w-full h-full object-contain" showLabel={false} />
            </span>
            <PortraitCost label={t('costWord')} cost={m.cost} />
            {mark && (mark.kind === 'here'
                ? <Stamp kind="here" className="absolute -top-1 -right-1 w-[1.375rem] h-[1.375rem]" />
                : <SlotCoin mini color={mark.color} no={mark.no} className="absolute -top-1 -right-1" />)}
        </span>
        <span aria-hidden="true" className={`w-full min-h-[2.375rem] flex items-center justify-center rounded-lg px-1 py-1 text-xs leading-tight font-bold text-center ${owned ? 'bg-blue-100 text-blue-900' : 'bg-slate-200 text-slate-600'}`}>
            <span className="line-clamp-2 break-words">{getShortName(m)}</span>
        </span>
    </button>
);

// 標記怎麼決定（底部卡的名單與「看全部」彈窗共用）：placedAt＝Map(記憶體 id → { no, color })，目前放在哪一格（只有樹狀模式傳；沒傳就沒有標記）。
// 放在「正在看的這一格」→ here（✓ 章）；放在別格 → other（小幣＋格號）；沒放 → null
export const markFor = (placedAt, panelNo, memoryId) => {
    const at = placedAt ? placedAt.get(memoryId) : null;
    if (!at) return null;
    return at.no === panelNo ? { kind: 'here' } : { kind: 'other', no: at.no, color: at.color };
};

// placedAt：Map(記憶體 id → { no, color })＝目前放在哪一格（只有樹狀底部卡傳；沒傳就沒有標記）
export const JobPanelRow = ({ t, panelNo, result, onlyOwned = false, qtyById = new Map(), getShortName, getDisplayName, onPick = () => {}, onSeeAll = () => {}, placedAt = null }) => {
    const { matchCount, list, shown, more } = result;
    if (matchCount === 0) return <p data-jp-row-state="none" className={NOTE}>{t('jobPanelRowNone')}</p>;
    if (list.length === 0) return <p data-jp-row-state="no-owned" className={NOTE}>{t('jobPanelRowNoOwned', matchCount)}</p>;
    return (
        <ul role="list" data-jp-row="true" data-jp-row-state="list" data-only-owned={onlyOwned ? 'true' : undefined} data-more={more} aria-label={t('jobPanelRowLabel', panelNo)}
            className="flex gap-1 overflow-x-auto snap-x snap-mandatory overscroll-x-contain scroll-px-1 px-1 py-1.5 [scrollbar-width:thin]">
            {shown.map(m => {
                const mark = markFor(placedAt, panelNo, m.id);
                return (
                    <li key={m.id} className={ITEM}>
                        <JobPanelCell t={t} memory={m} owned={(qtyById.get(m.id) || 0) > 0} getShortName={getShortName} getDisplayName={getDisplayName} onPick={onPick} mark={mark} />
                    </li>
                );
            })}
            {more > 0 && (
                <li className={ITEM}>
                    <button type="button" data-jp-see-all="true" aria-label={t('jobPanelSeeAll', list.length)} onClick={(e) => onSeeAll(e.currentTarget)} className={ITEM_BTN}>
                        <span className="flex flex-col items-center justify-center gap-1 w-full aspect-square rounded-full border-[2.5px] border-slate-800 bg-slate-100 text-slate-800 group-hover:bg-slate-200">
                            <span aria-hidden="true" className="text-xl font-black leading-none tabular-nums">+{more}</span>
                            <span aria-hidden="true" className="text-xs font-bold leading-none">{t('jobPanelSeeAllShort')}</span>
                        </span>
                    </button>
                </li>
            )}
        </ul>
    );
};
