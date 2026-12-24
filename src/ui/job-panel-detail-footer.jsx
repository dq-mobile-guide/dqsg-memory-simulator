import { FOCUS_RING } from './common.js';

// === 職業面板：小面板的頁尾（只有從樹狀模式開的小面板才有；列表開的沒有，純查詢）===
// 狀態列＋按鈕＋一行說明，依「這隻目前在配置裡的位置」分六種（文字見專案文件 job-panel-visual-design.md「小面板」）：
//   empty      這格是空的、這隻沒放在別處         ［放到記憶體面板N］
//   swap       這格已經放了別隻（自動／手動）       ［換成這隻］（換下來的回到可選名單）
//   mine       這隻就放在這格（自動／手動）         ［移除］
//   elsewhere  這隻放在別格 M                      ［移到記憶體面板N］（M 會空出來；N 原本的被換下）
//   notOwned   還沒持有                           ［放到記憶體面板N］停用＋［到持有頁］
// 手動放的一律標成手動；動作之後不自動重排（要重排按「自動填滿」）。動作由頁面接（fill.place／fill.remove），這裡只畫與回報。
// panel N＝點開小面板時的那一格（從樹狀底部卡、或底部卡的「看全部」彈窗點進來）。
export const detailFooterState = ({ panelNo, memoryId, owned, placement, locked }) => {
    const at = Object.keys(placement).map(Number).find(no => placement[no] === memoryId);
    const here = placement[panelNo];
    if (!owned) return { kind: 'notOwned' };
    if (at === panelNo) return { kind: 'mine', manual: locked.includes(panelNo) };
    if (at !== undefined) return { kind: 'elsewhere', at, occupied: here !== undefined };
    if (here !== undefined) return { kind: 'swap', otherId: here, manual: locked.includes(panelNo) };
    return { kind: 'empty' };
};

const BTN = `flex-1 min-h-[44px] inline-flex items-center justify-center rounded-xl px-3 text-sm font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${FOCUS_RING}`;
const PRIMARY = `${BTN} bg-slate-800 text-white hover:bg-slate-700`;
const OUTLINE = `${BTN} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;

export const JobPanelDetailFooter = ({ t, panelNo, memory, owned, fill, getShortName, onPlace, onRemove, onGoOwned }) => {
    const { cur, byId } = fill;
    const st = detailFooterState({ panelNo, memoryId: memory.id, owned, placement: cur.placement, locked: cur.locked });
    const other = st.kind === 'swap' ? byId.get(st.otherId) : null;
    const kindWord = (manual) => t(manual ? 'fillTagManual' : 'fillTagAuto');
    let status; let note; let button;
    if (st.kind === 'empty') {
        status = t('fillDetEmpty', panelNo); note = t('fillDetEmptyNote');
        button = <button type="button" data-jp-detail-act="place" onClick={() => onPlace(memory.id)} className={PRIMARY}>{t('fillDetPlace', panelNo)}</button>;
    } else if (st.kind === 'swap') {
        status = t('fillDetSwap', panelNo, other ? getShortName(other) : '', kindWord(st.manual)); note = t('fillDetSwapNote');
        button = <button type="button" data-jp-detail-act="swap" onClick={() => onPlace(memory.id)} className={PRIMARY}>{t('fillDetSwapBtn')}</button>;
    } else if (st.kind === 'mine') {
        status = t(st.manual ? 'fillDetManual' : 'fillDetAuto', panelNo); note = t(st.manual ? 'fillDetManualNote' : 'fillDetAutoNote');
        button = <button type="button" data-jp-detail-act="remove" onClick={() => onRemove(panelNo)} className={OUTLINE}>{t('fillDetRemove')}</button>;
    } else if (st.kind === 'elsewhere') {
        status = t('fillDetElsewhere', st.at); note = t('fillDetMoveNote', st.at, panelNo, st.occupied);
        button = <button type="button" data-jp-detail-act="move" onClick={() => onPlace(memory.id)} className={PRIMARY}>{t('fillDetMove', panelNo)}</button>;
    } else {
        status = t('fillDetNotOwned'); note = t('fillDetNotOwnedNote', t('navOwned'));
        button = (<>
            <button type="button" data-jp-detail-act="place" disabled className={PRIMARY}>{t('fillDetPlace', panelNo)}</button>
            <button type="button" data-jp-detail-act="owned" onClick={onGoOwned} className={OUTLINE}>{t('fillDetGoOwned')}</button>
        </>);
    }
    return (
        <div data-jp-detail-actions={st.kind} className="flex flex-col gap-2">
            <p data-jp-detail-status="true" className="text-sm font-bold leading-snug text-slate-800">{status}</p>
            <div className="flex gap-2">{button}</div>
            <p data-jp-detail-note="true" className="text-xs leading-snug text-slate-600">{note}</p>
        </div>
    );
};
