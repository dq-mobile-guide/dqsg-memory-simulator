import { FOCUS_RING } from './common.js';
import { Check, Download, PlusSquare, ShareIos, X } from './icons.jsx';
import { Sheet } from './sheet.jsx';

// === 加到主畫面（安裝成 App）===
// 手機（<768px）編成頁上方一條可關閉的提示；設定頁另有一張「安裝成 App」卡片（關掉提示後仍找得到）。
// 狀態與觸發方式見 data/install.js：kind = 'prompt'（按下去跳出瀏覽器的安裝視窗）或 'ios'（打開步驟說明）。
export const installBtnLabel = (t, kind) => t(kind === 'ios' ? 'installHowBtn' : 'installBtn');

export const InstallBanner = ({ t, kind, onInstall, onDismiss }) => (
    <section data-install-banner="true" aria-label={t('installBannerTitle')} className="md:hidden mx-3 mt-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 shadow-xs">
            <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-800 text-white">
                <Download className="w-5 h-5" />
            </span>
            <p className="min-w-[9rem] flex-1 text-sm leading-snug text-slate-700">
                <b className="block font-extrabold text-slate-900">{t('installBannerTitle')}</b>
                {t('installBannerDesc')}
            </p>
            <div className="ml-auto flex shrink-0 items-center gap-1">
                <button type="button" data-install-btn="banner" onClick={onInstall}
                    className={`min-h-[44px] px-4 rounded-full bg-slate-800 text-white text-sm font-bold whitespace-nowrap hover:bg-slate-700 ${FOCUS_RING}`}>
                    {installBtnLabel(t, kind)}
                </button>
                <button type="button" data-install-dismiss="true" onClick={onDismiss} aria-label={t('installClose')}
                    className={`flex h-11 w-11 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 ${FOCUS_RING}`}>
                    <X className="w-4 h-4" />
                </button>
            </div>
        </div>
    </section>
);

const STEPS = [[ShareIos, 'installStep1'], [PlusSquare, 'installStep2'], [Check, 'installStep3']];

// iPhone／iPad 的 Safari 沒有安裝 API：照步驟操作。步驟順序固定，所以用編號。
export const InstallHelp = ({ t, onClose }) => (
    <Sheet id="install-help" titleId="install-help-title" onClose={onClose} closeLabel={t('refClose')} dataAttr={{ 'data-install-help': 'true' }}>
        <h2 id="install-help-title" className="pr-8 text-lg font-extrabold text-slate-900">{t('installHelpTitle')}</h2>
        <ol className="mt-4 space-y-3">
            {STEPS.map(([Icon, key], i) => (
            <li key={key} className="flex items-center gap-3">
                <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700"><Icon className="w-5 h-5" /></span>
                <span className="min-w-0 flex-1 text-sm font-semibold leading-snug text-slate-800"><span className="mr-1.5 font-black text-slate-500">{i + 1}.</span>{t(key)}</span>
            </li>
            ))}
        </ol>
        <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">{t('installHelpNote')}</p>
    </Sheet>
);
