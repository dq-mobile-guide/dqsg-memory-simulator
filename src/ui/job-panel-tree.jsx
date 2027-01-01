import { JOB_PANEL_TREES } from '../data/job-panel-trees.js';
import { mergeConds } from '../logic/job-panel.js';
import { condLabel } from '../logic/job-panel-text.js';
import { FOCUS_RING } from './common.js';
import { Pencil, Sparkles, X } from './icons.jsx';
import { gapText } from './job-panel-fill-sheet.jsx';
import { COND_TAG, SLOT_BAR } from './job-panel-list.jsx';
import { Stamp, TreeCoinFace } from './job-panel-marks.jsx';
import { JobPanelRow } from './job-panel-row.jsx';
import { MemoryPortrait } from './memory-portrait.jsx';

// === 職業面板：樹狀圖（向量 SVG）===
// 骨架（節點座標、連線）在 src/data/job-panel-trees.js：基本職五職共用一份、上級職四職共用一份；各格的顏色在 job-panels.js。座標單位是遊戲拼接圖的像素。
// 畫法（沿用視覺方案 v7 的示意圖）：
//   - 線與「路徑節點」（能力值圓、六角、強化、獲得、永続、抽選）畫成灰階形狀，整體縮到 0.6 倍（形狀保留，記憶體面板才醒目）；不可點。
//   - 記憶體面板畫成圓幣（外徑 128 單位）：顏色＝格子顏色；幣內一個數字「持有／可放」（持有大、可放小）；持有 0 隻＝淡化＋虛線；
//     幣下方標籤「記憶體面板N」；選取中的格加墨色外圈（外圈內側留一圈底色，黃色幣上也看得清楚）。
//
// 可點的部分用真正的 <button> 疊在 SVG 上（位置用百分比對應 viewBox），不用 SVG 裡的 role="button"：
//   原生按鈕自帶鍵盤（Enter／Space）與焦點外框，Safari 也畫得出來，aria-pressed 表示目前選取。SVG 本身只負責畫（aria-hidden），名稱都在按鈕上。
//   按鈕是直徑 284 單位（r=142）的圓，手機上約 80px，遠大於 24px 的最小點擊目標。Tab 順序＝記憶體面板編號由小到大。
const NS = 0.6;
const W = 12;
const HIT_R = 142;
const ON_R = 112; const ON_SW = 16; const OFF_R = 102; const OFF_SW = 10;
const LBL_Y = 181;

const hexPoints = (x, y, r) => [0, 1, 2, 3, 4, 5].map(i => {
    const a = (60 * i - 90) * Math.PI / 180;
    return `${(x + r * Math.cos(a)).toFixed(1)},${(y + r * Math.sin(a)).toFixed(1)}`;
}).join(' ');

// 路徑節點：依型別畫形狀（座標都是節點中心的相對位置），整個縮到 0.6 倍
const glyph = ({ type, x, y }) => {
    switch (type) {
        case 'stat': return (<><circle className="jpt-node" cx={x} cy={y} r="60" strokeWidth={W} /><circle className="jpt-gem" cx={x} cy={y} r="15" /></>);
        case 'stat_hex': return (<><polygon className="jpt-node" points={hexPoints(x, y, 72)} strokeWidth={W} /><circle className="jpt-gem" cx={x} cy={y} r="15" /></>);
        case 'enhance': return (<><rect className="jpt-node" x={x - 62} y={y - 62} width="124" height="124" rx="20" strokeWidth={W} /><path className="jpt-mark" d={`M${x - 24} ${y + 20}L${x} ${y - 22}L${x + 24} ${y + 20}`} strokeWidth="12" /></>);
        case 'obtain_square': return (<><rect className="jpt-node" x={x - 58} y={y - 58} width="116" height="116" rx="18" strokeWidth={W} /><path className="jpt-mark" d={`M${x - 22} ${y + 18}L${x} ${y - 22}L${x + 22} ${y + 18}`} strokeWidth="12" /></>);
        case 'obtain_diamond': return (<><polygon className="jpt-node" points={`${x},${y - 92} ${x + 92},${y} ${x},${y + 92} ${x - 92},${y}`} strokeWidth={W} /><path className="jpt-mark" d={`M${x - 24} ${y - 18}h48v20a24 24 0 0 1-48 0z`} strokeWidth="10" /></>);
        case 'permanent': return (<><circle className="jpt-node" cx={x} cy={y} r="64" strokeWidth={W} /><circle className="jpt-mark" cx={x} cy={y} r="34" strokeWidth="10" /></>);
        case 'big_hex': return (<><polygon className="jpt-node" points={hexPoints(x, y, 90)} strokeWidth="14" /><circle className="jpt-mark" cx={x} cy={y} r="30" strokeWidth="10" /></>);
        // 抽選：遊戲裡是圓框加「？」。和其他路徑節點一樣只畫、不可點（使用者 2026-12-31）
        case 'lottery': return (<><circle className="jpt-node" cx={x} cy={y} r="80" strokeWidth={W} /><path className="jpt-mark" d={`M${x - 24} ${y - 20}C${x - 24} ${y - 50} ${x + 24} ${y - 50} ${x + 24} ${y - 20}C${x + 24} ${y} ${x} ${y - 2} ${x} ${y + 16}M${x} ${y + 42}v0.1`} strokeWidth="14" /></>);
        default: return null;
    }
};

// 幣內數字：持有（大）／可放（小）。位數多時整體縮小，免得超出圓幣（現有資料最多 2 位數）
const numScale = (owned, match) => {
    const digits = String(owned).length + String(match).length;
    return digits <= 4 ? 1 : 4 / digits;
};

// fill＝{ cur, byId }（自動填滿的配置與記憶體對照；樹狀模式才傳）。放了記憶體的格：底板是格子色淡底＋實線邊，幣內不寫數字，
// 改疊頭像與右上章（自動／手動，見 job-panel-marks.jsx）；沒放的格維持數字幣。
export const JobPanelTree = ({ t, jobName, jobData, results, selNo, onSelect, fill = null, getShortName = () => '' }) => {
    const tree = JOB_PANEL_TREES[jobData.tree];
    if (!tree) return null;
    const [vx, vy, vw, vh] = tree.viewBox.split(/\s+/).map(Number);
    const byId = new Map(tree.nodes.map(n => [n.id, n]));
    const manual = new Set(fill && fill.cur ? fill.cur.locked : []);
    const placedOf = (no) => (fill && fill.cur ? fill.byId.get(fill.cur.placement[no]) || null : null);
    const coins = jobData.panels.map((p, i) => ({ panel: p, result: results[i], node: byId.get(`m${p.no}`), placed: placedOf(p.no) })).filter(c => c.node);
    return (
        <div role="group" aria-label={t('jobPanelTreeLabel', jobName)} data-jobpanel-tree={jobData.tree} className="relative">
            <svg viewBox={tree.viewBox} aria-hidden="true" focusable="false" className="block w-full h-auto">
                <g className="jpt-line" strokeWidth="10">
                    {tree.edges.map(([a, b]) => {
                        const p = byId.get(a); const q = byId.get(b);
                        return p && q ? <line key={`${a}-${b}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} /> : null;
                    })}
                </g>
                {tree.nodes.filter(n => n.type !== 'memory').map(n => (
                    <g key={n.id} transform={`translate(${n.x} ${n.y}) scale(${NS}) translate(${-n.x} ${-n.y})`}>{glyph(n)}</g>
                ))}
                {coins.map(({ panel: p, result: r, node: n, placed }) => {
                    const off = r.ownedCount === 0;
                    const k = numScale(r.ownedCount, r.matchCount);
                    const sel = selNo === p.no;
                    return (
                        <g key={p.no} data-jpt-color={p.color} data-jpt-node={p.no}>
                            {sel && (<>
                                <circle className="jpt-sel-gap" cx={n.x} cy={n.y} r="127" strokeWidth="6" />
                                <circle className="jpt-sel" cx={n.x} cy={n.y} r="135" strokeWidth="10" />
                            </>)}
                            {placed ? (
                                <circle className="jpt-coin-fill" cx={n.x} cy={n.y} r={ON_R} strokeWidth={ON_SW} />
                            ) : (<>
                                <circle className={off ? 'jpt-coin-off' : 'jpt-coin-on'} cx={n.x} cy={n.y} r={off ? OFF_R : ON_R} strokeWidth={off ? OFF_SW : ON_SW} />
                                <text className={off ? 'jpt-num jpt-num-off' : 'jpt-num'} x={n.x} y={n.y + (off ? 34 : 36) * k} fontSize={(off ? 104 : 112) * k}>
                                    {r.ownedCount}<tspan className="jpt-den" fontSize={(off ? 70 : 76) * k}>/{r.matchCount}</tspan>
                                </text>
                            </>)}
                            <text className={sel ? 'jpt-label jpt-label-sel' : 'jpt-label'} x={n.x} y={n.y + LBL_Y} fontSize="41">{t('jobPanelNo', p.no)}</text>
                        </g>
                    );
                })}
            </svg>
            {/* 放了記憶體的幣：頭像與章疊在 SVG 上（不接收點擊，下面的按鈕照常運作） */}
            {coins.map(({ panel: p, node: n, placed }) => placed && (
                <TreeCoinFace key={p.no} memory={placed} manual={manual.has(p.no)} costText={`${t('costWord')} ${placed.cost}`}
                    style={{ left: `${(n.x - vx) / vw * 100}%`, top: `${(n.y - vy) / vh * 100}%`, width: `${(ON_R + ON_SW / 2) * 2 / vw * 100}%` }} />
            ))}
            {coins.map(({ panel: p, result: r, node: n, placed }) => (
                <button key={p.no} type="button" data-jpt-coin={p.no} data-jpt-empty={r.ownedCount === 0 ? 'true' : undefined} data-jpt-placed={placed ? (manual.has(p.no) ? 'manual' : 'auto') : undefined} aria-pressed={selNo === p.no}
                    aria-label={placed ? t('fillCoinPlacedLabel', p.no, getShortName(placed), manual.has(p.no)) : t('jobPanelTreeCoinLabel', p.no, r.ownedCount, r.matchCount)} onClick={(e) => onSelect(p, e.currentTarget)}
                    style={{ left: `${(n.x - vx) / vw * 100}%`, top: `${(n.y - vy) / vh * 100}%`, width: `${HIT_R * 2 / vw * 100}%`, aspectRatio: '1', transform: 'translate(-50%, -50%)' }}
                    className={`absolute rounded-full cursor-pointer touch-manipulation [-webkit-tap-highlight-color:transparent] hover:bg-slate-900/5 ${FOCUS_RING}`} />
            ))}
        </div>
    );
};

// 圖例（樹的上方一行）：說明幣內數字與淡化幣。用迷你圓幣當記號，文字另外寫，不靠顏色表示意思
const MiniCoin = ({ color, off }) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" data-jpt-color={color} className="w-[22px] h-[22px] shrink-0">
        <circle className={off ? 'jpt-coin-off' : 'jpt-coin-on'} cx="12" cy="12" r={off ? 8 : 9} strokeWidth={off ? 2 : 2.6} strokeDasharray={off ? '3.6 2.6' : undefined} />
    </svg>
);
// 放了記憶體的幣、自動章、手動章三項：記號與幣上的一樣（形狀與圖形不同，不靠顏色）
const MiniPlaced = ({ color }) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" data-jpt-color={color} className="w-[22px] h-[22px] shrink-0">
        <circle className="jpt-coin-fill" cx="12" cy="12" r="9" strokeWidth="2.6" />
    </svg>
);
export const JobPanelTreeLegend = ({ t, color }) => (
    <p data-jpt-legend="true" className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-bold leading-snug text-slate-600">
        <span className="inline-flex items-center gap-1.5"><MiniCoin color={color} />{t('jobPanelTreeLegendNum')}</span>
        <span className="inline-flex items-center gap-1.5"><MiniCoin color={color} off />{t('jobPanelTreeLegendOff')}</span>
        <span data-jpt-legend-item="placed" className="inline-flex items-center gap-1.5"><MiniPlaced color={color} />{t('fillLegendPlaced')}</span>
        <span data-jpt-legend-item="auto" className="inline-flex items-center gap-1.5"><Stamp kind="auto" className="w-[22px] h-[22px] shrink-0" />{t('fillTagAuto')}</span>
        <span data-jpt-legend-item="manual" className="inline-flex items-center gap-1.5"><Stamp kind="manual" className="w-[22px] h-[22px] shrink-0" />{t('fillTagManual')}</span>
        <span className="basis-full">{t('jobPanelTreeLegendTap')}</span>
    </p>
);

// 底部名單卡：樹狀模式點了格子之後，釘在畫面下方（手機在底部分頁列上方、電腦版在畫面底部），內容與列表模式每張卡的名單同一個元件（JobPanelRow）。
// 外框墨色 2px；左邊 6px 色條＝格子顏色；內容太高時卡內自己捲動。位置與高度由頁面量（要讓被選的幣不被它蓋住，見 job-panel-page.jsx）。
// 放置列（點格後底部卡多一列）：place＝{ memory, manual, gap, byId }；有放＝頭像、名稱、「自動填入／手動放置・Cost N」、✕ 移除；沒放＝虛線框「尚未放置」＋原因（缺口列的同一段文字）。
// 外層有 tabIndex -1：按 ✕ 後（按鈕消失）頁面把焦點移到這裡，鍵盤與讀屏使用者不會掉到頁面最上面。placedAt＝名單頭像的標記（見 JobPanelRow）。
const PlaceRow = ({ t, panelNo, place, getShortName, onRemove }) => {
    const { memory: m, manual, gap, byId } = place;
    return (
        <div data-jp-place="true" tabIndex={-1} role="group" aria-label={t('fillPlaceLabel', panelNo)} className="mt-1.5 outline-hidden">
            {m ? (
                <div data-jp-place-state={manual ? 'manual' : 'auto'} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white py-1 pl-1.5 pr-1">
                    <span aria-hidden="true" className="block w-11 h-11 shrink-0"><MemoryPortrait memory={m} className="w-full h-full object-contain" showLabel={false} /></span>
                    <span className="min-w-0 flex-1">
                        <span data-jp-place-name="true" className="block text-sm font-bold leading-tight text-slate-800 line-clamp-2 break-words">{getShortName(m)}</span>
                        <span className="flex items-center gap-1 text-xs font-bold text-slate-600 tabular-nums">
                            {manual ? <Pencil aria-hidden="true" className="w-3 h-3 shrink-0" /> : <Sparkles aria-hidden="true" className="w-3 h-3 shrink-0" />}
                            {t(manual ? 'fillPlaceManual' : 'fillPlaceAuto')}・{t('costWord')} {m.cost}
                        </span>
                    </span>
                    <button type="button" data-jp-place-remove="true" aria-label={t('fillRemoveLabel', getShortName(m))} onClick={onRemove}
                        className={`shrink-0 w-10 h-10 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer ${FOCUS_RING}`}>
                        <X className="w-5 h-5" />
                    </button>
                </div>
            ) : (
                <div data-jp-place-state="empty" className="rounded-xl border border-dashed border-slate-300 px-3 py-2">
                    <p className="text-sm font-bold leading-tight text-slate-700">{t('fillPlaceNone')}</p>
                    {gap && <p data-jp-place-reason="true" className="text-xs leading-snug text-slate-600">{gapText(t, gap, byId, getShortName)}</p>}
                </div>
            )}
        </div>
    );
};

export const JobPanelDock = ({ t, lang, dockRef, panel, result, onlyOwned, qtyById, getShortName, getDisplayName, onPick, onSeeAll, onClose, place = null, placedAt = null, onRemove = () => {} }) => (
    <div className="fixed inset-x-0 bottom-[calc(var(--tab-total)+0.5rem)] md:bottom-4 z-25 pointer-events-none">
        <div className="mx-auto max-w-2xl px-3 md:px-5">
            <section ref={dockRef} id="jobpanel-dock" data-jobpanel-dock={panel.no} data-jp-color={panel.color} aria-labelledby="jobpanel-dock-title"
                className="pointer-events-auto relative overflow-hidden rounded-2xl border-2 border-slate-900 bg-white shadow-lg">
                <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1.5 ${SLOT_BAR[panel.color] || SLOT_BAR['黃色']}`} />
                <div className="max-h-[calc(100dvh-var(--tab-total)-12rem)] md:max-h-[calc(100dvh-12rem)] overflow-y-auto overscroll-contain pl-[1.1rem] pr-2 pt-1.5 pb-2.5">
                    <div className="flex items-center gap-2">
                        <h3 id="jobpanel-dock-title" className="text-base font-extrabold leading-tight text-slate-900">{t('jobPanelNo', panel.no)}</h3>
                        <p data-jp-dock-count="true" className="min-w-0 flex-1 text-xs font-bold leading-snug text-slate-600 tabular-nums">{t('jobPanelCount', result.matchCount, result.ownedCount)}</p>
                        <button type="button" data-jp-dock-close="true" onClick={onClose} aria-label={t('refClose')}
                            className={`shrink-0 w-10 h-10 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer ${FOCUS_RING}`}>
                            <X className="w-5 h-5" />
                        </button>
                    </div>
                    <ul aria-label={t('jobPanelCondLabel')} data-jp-dock-conds="true" className="flex flex-wrap gap-1">
                        {mergeConds(panel.conds).map(c => <li key={c.key} className={COND_TAG}>{condLabel(c, t, lang)}</li>)}
                    </ul>
                    {place && <PlaceRow t={t} panelNo={panel.no} place={place} getShortName={getShortName} onRemove={onRemove} />}
                    <div className="mt-1.5">
                        <JobPanelRow t={t} panelNo={panel.no} result={result} onlyOwned={onlyOwned} qtyById={qtyById} getShortName={getShortName} getDisplayName={getDisplayName} onPick={onPick} onSeeAll={onSeeAll} placedAt={placedAt} />
                    </div>
                </div>
            </section>
        </div>
    </div>
);
