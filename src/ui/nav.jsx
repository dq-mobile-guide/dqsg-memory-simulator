import { FOCUS_RING } from './common.js';
import { ArrowRight, ClipboardCheck, Layers, Network, Settings2, X } from './icons.jsx';
import { routeHref } from './use-route.js';

// === 頁面導覽 ===
// 手機（<768px）：畫面底部四個分頁；≥768px：標題列裡的膠囊分頁（目前頁面白底、其他描邊）。
// 標題列的分頁：768～1023px 獨佔第二行（四個分頁加上標題與語系切換擠不進一行）；≥1024px 與標題同一行，
// 分頁不縮小（min-w-max），空間不夠時由標題截斷，不讓分頁蓋到語系切換。
// 底部分頁列的高度＝ --tab-h ＋ 底部安全區域（--safe-b，見 styles.css）：加到主畫面後，分頁列的按鈕要在手機的「上滑條」上方，
// 白色背景則延伸到螢幕最底，不會露出一條縫。
// 「持有記憶體」「職業面板」在各自進去過一次之前帶 NEW 標示（已讀狀態用 seen 傳入，以路由名為鍵）；
// 桌機版另有一條可關閉的「新功能」橫幅（只介紹持有記憶體）。
export const NAV_ITEMS = [
    { route: 'compose', label: 'navCompose', Icon: Layers },
    { route: 'owned', label: 'navOwned', Icon: ClipboardCheck, isNew: true },
    { route: 'jobpanel', label: 'navJobPanel', Icon: Network, isNew: true },
    { route: 'settings', label: 'navSettings', Icon: Settings2 }
];

// 文字用 orange-700：白字在上面的對比超過 4.5:1
const NewTag = ({ t, className = '' }) => (
    <span data-new-tag="true" className={`inline-flex items-center rounded-full bg-orange-700 px-1.5 py-px text-[0.625rem] font-black leading-tight text-white ${className}`}>
        <span aria-hidden="true">NEW</span>
        <span className="sr-only">{t('navNewSr')}</span>
    </span>
);

const go = (navigate, route) => (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button > 0) return; // 讓瀏覽器照常處理「在新分頁開啟」
    e.preventDefault();
    navigate(route);
};

export const BottomTabBar = ({ t, route, navigate, seen = {} }) => (
    <nav aria-label={t('navLabel')} data-tab-bar="true"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-[var(--tab-total)] pb-[var(--safe-b)] pl-[var(--safe-l)] pr-[var(--safe-r)] grid grid-cols-4 bg-white border-t border-slate-200 shadow-[0_-4px_12px_-6px_rgba(15,23,42,0.25)]">
        {NAV_ITEMS.map(({ route: r, label, Icon, isNew }) => {
            const on = route === r;
            return (
                <a key={r} href={routeHref(r)} data-nav={r} aria-current={on ? 'page' : undefined} onClick={go(navigate, r)}
                    className={`relative flex flex-col items-center justify-center gap-0.5 text-xs font-bold ${FOCUS_RING} ${on ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'}`}>
                    <span className={`flex h-8 w-14 items-center justify-center rounded-full ${on ? 'bg-gold-300' : ''}`}>
                        <Icon className="w-5 h-5" />
                    </span>
                    <span>{t(label)}</span>
                    {isNew && !seen[r] && <NewTag t={t} className="absolute left-1/2 top-1.5 ml-3" />}
                </a>
            );
        })}
    </nav>
);

export const HeaderTabs = ({ t, route, navigate, seen = {} }) => (
    <nav aria-label={t('navLabel')} data-header-tabs="true" className="hidden md:flex order-last basis-full lg:order-none lg:flex-1 lg:min-w-max items-center gap-2 lg:ml-2">
        {NAV_ITEMS.map(({ route: r, label, Icon, isNew }) => {
            const on = route === r;
            return (
                <a key={r} href={routeHref(r)} data-nav={r} aria-current={on ? 'page' : undefined} onClick={go(navigate, r)}
                    className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full border-2 text-sm font-bold whitespace-nowrap focus:outline-hidden focus-visible:ring-2 focus-visible:ring-gold-300 focus-visible:ring-offset-2 focus-visible:ring-offset-ink ${on
                        ? 'bg-gold-400 text-ink border-gold-400 shadow-md'
                        : 'text-paper border-paper/35 hover:bg-paper/10'}`}>
                    <Icon className="w-4 h-4" />
                    {t(label)}
                    {isNew && !seen[r] && <NewTag t={t} />}
                </a>
            );
        })}
    </nav>
);

export const NewFeatureBanner = ({ t, onGo, onDismiss }) => (
    <section data-new-banner="true" aria-label={t('bannerTitle')} className="hidden md:flex max-w-7xl mx-auto mt-3 px-3 md:px-5">
        <div className="flex-1 min-w-0 flex items-center gap-3 rounded-2xl border border-orange-300 bg-orange-50 px-4 py-2.5">
            <NewTag t={t} />
            <p className="min-w-0 flex-1 text-sm text-orange-950">
                <b className="font-extrabold">{t('bannerTitle')}</b>
                <span className="ml-2 text-orange-900">{t('bannerDesc')}</span>
            </p>
            <button type="button" data-new-banner-go="true" onClick={onGo}
                className={`shrink-0 min-h-[36px] px-3.5 rounded-full bg-orange-700 text-white text-sm font-bold hover:bg-orange-800 inline-flex items-center gap-1.5 ${FOCUS_RING}`}>
                {t('bannerGo')} <ArrowRight className="w-4 h-4" />
            </button>
            <button type="button" data-new-banner-close="true" onClick={onDismiss} aria-label={t('bannerClose')}
                className={`shrink-0 w-9 h-9 rounded-full flex items-center justify-center text-orange-900 hover:bg-orange-100 ${FOCUS_RING}`}>
                <X className="w-4 h-4" />
            </button>
        </div>
    </section>
);
