import { FOCUS_RING } from './common.js';
import { Info, Sparkles } from './icons.jsx';
import { SlotCoin } from './job-panel-marks.jsx';

// === 職業面板：樹狀頁頂提醒卡（圖例卡上方，一次最多一張）===
// 三種，優先序 持有減少 > 可多填 > 首次說明（由 use-job-panel-fill.js 判斷，這裡只畫）：
//   dropped  持有減少：粗墨框（2px）卡，列出不再持有、已從配置移除的格（格號＋名稱）；只有真的能再填時才有「自動填滿」＋一行說明，否則只有「知道了」
//   more     可多填：「可以多填 N 格」＋多填的格號小幣；會動到手動放的格時多一行「會調整手動放的記憶體面板N」；「自動填滿」＋文字鈕「先不用」
//   intro    首次說明（沒有配置、沒用過）：簡介＋「自動填滿」＋文字鈕「稍後再說」
// 是頁面內容的一張卡，不是對話框也不是 toast：不擋操作、不搶焦點、載入時不朗讀（沒有 role=alert／status）。
// 按下任何一顆鈕後卡就消失（自動填滿＝有了配置；其他＝記下目前的持有簽章），所以按完由頁面把焦點移到凍結列的晶片，不會掉到頁面最上面。
const BTN = `inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl px-4 text-sm font-bold cursor-pointer ${FOCUS_RING}`;
const nosText = (nos) => nos.join('、');

export const JobPanelNotice = ({ t, notice, onAuto, onDismiss }) => {
    if (!notice) return null;
    const { kind } = notice;
    const dropped = kind === 'dropped';
    const canAuto = kind !== 'dropped' || notice.gain > 0;
    const title = dropped ? t('fillNoticeDroppedTitle', notice.count)
        : kind === 'more' ? t('fillNoticeMoreTitle', notice.gain) : t('fillNoticeIntroTitle');
    const Icon = dropped ? Info : Sparkles;
    const dismissKey = dropped ? 'fillNoticeGotIt' : kind === 'more' ? 'fillNoticeNotNow' : 'fillNoticeLater';
    return (
        <section data-jp-notice={kind} aria-labelledby="jp-notice-title"
            className={`mb-3 rounded-2xl bg-white px-3 pt-3 pb-2.5 shadow-xs ${dropped ? 'border-2 border-slate-800' : 'border border-slate-300'}`}>
            <div className="flex items-start gap-2.5">
                <span aria-hidden="true" className="mt-0.5 flex w-7 h-7 shrink-0 items-center justify-center rounded-full bg-slate-800 text-white"><Icon className="w-4 h-4" /></span>
                <div className="min-w-0 flex-1">
                    <h3 id="jp-notice-title" className="text-base font-extrabold leading-snug text-slate-800">{title}</h3>

                    {kind === 'intro' && <p data-jp-notice-body="true" className="mt-0.5 text-sm leading-relaxed text-slate-600">{t('fillNoticeIntroBody', notice.gain)}</p>}

                    {dropped && notice.rows.length > 0 && (
                        <ul role="list" data-jp-notice-rows="true" className="mt-1.5 flex flex-col gap-1">
                            {notice.rows.map(r => (
                                <li key={r.no} className="flex items-center gap-2 text-sm font-bold leading-tight text-slate-700">
                                    <SlotCoin mini color={r.color} no={r.no} />
                                    <span className="min-w-0 break-words">{t('jobPanelNo', r.no)}{r.name ? `：${r.name}` : ''}</span>
                                </li>
                            ))}
                        </ul>
                    )}

                    {kind === 'more' && (
                        <ul role="list" data-jp-notice-nos="true" aria-label={t('fillNoticeNosLabel')} className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
                            {notice.newNos.map(n => (
                                <li key={n.no} className="inline-flex items-center gap-1.5 text-sm font-bold leading-tight text-slate-700">
                                    <SlotCoin mini color={n.color} no={n.no} />{t('jobPanelNo', n.no)}
                                </li>
                            ))}
                        </ul>
                    )}
                    {dropped && notice.gain > 0 && (
                        <p data-jp-notice-more="true" className="mt-2 text-sm leading-snug text-slate-700">{t('fillNoticeDroppedMore', notice.gain, nosText(notice.newNos.map(n => n.no)))}</p>
                    )}
                    {canAuto && notice.adjusted.length > 0 && (
                        <p data-jp-notice-adjust="true" className="mt-1.5 text-sm font-bold leading-snug text-slate-700">{t('fillNoticeAdjust', nosText(notice.adjusted))}</p>
                    )}
                </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-end gap-1">
                <button type="button" data-jp-notice-dismiss="true" onClick={onDismiss}
                    className={`${BTN} px-3 text-slate-700 hover:bg-slate-100`}>{t(dismissKey)}</button>
                {canAuto && (
                    <button type="button" data-jp-notice-auto="true" onClick={onAuto}
                        className={`${BTN} bg-slate-800 text-white hover:bg-slate-700`}>
                        <Sparkles aria-hidden="true" className="w-4 h-4" />{t('fillAuto')}
                    </button>
                )}
            </div>
        </section>
    );
};
