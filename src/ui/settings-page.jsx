import { useRef, useState } from '../react.js';
import { ExcludedPop, SwitchRow } from './bar-pops.jsx';
import { FOCUS_RING } from './common.js';
import { AlertCircle, ArrowRight, Check, Download, ExternalLink, RefreshCw, RotateCcw, Upload } from './icons.jsx';
import { installBtnLabel } from './install.jsx';
import { useMediaQuery } from './hooks.js';
import { Sheet } from './sheet.jsx';

// === 設定頁 ===
// 放不屬於「某一次編成條件」的設定：持有記憶體編成、排除記憶體管理、備份與還原、資料狀態、關於、重置。
// 這裡的每個開關都會記在這台裝置（見 data/settings.js），下次開啟維持原樣。
const REPO_URL = 'https://github.com/dq-mobile-guide/dqsg-memory-simulator';

const Card = ({ id, title, children }) => (
    <section aria-labelledby={id} className="rounded-2xl bg-white border border-slate-200 shadow-xs overflow-hidden">
        <h3 id={id} className="bg-slate-50 border-b border-slate-200 px-4 py-2.5 text-sm font-extrabold text-slate-700">{title}</h3>
        <div className="p-4 space-y-3">{children}</div>
    </section>
);

const THEME_OPTIONS = [['auto', 'themeAuto'], ['light', 'themeLight'], ['dark', 'themeDark']];

export const SettingsPage = ({ t, ownedOnly, onToggleOwnedOnly, ownedCount, total, onGoOwned, exMems, getName, onRestore, onRestoreAll,
    ignoring, onToggleIgnore, onOpenBackup, fetchOk, fetchMessage, onReload, onResetAll, themePref, onThemeChange, installKind = 'none', onInstall }) => {
    const [confirmReset, setConfirmReset] = useState(false);
    const systemDark = useMediaQuery('(prefers-color-scheme: dark)'); // 「跟隨系統」旁標示目前系統是淺色還是深色（指引：system 選項要顯示目前的系統設定）
    const cancelRef = useRef(null);
    const btn = `min-h-[44px] px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 ${FOCUS_RING}`;
    const link = `min-h-[44px] px-3 rounded-xl font-bold text-sm text-blue-800 hover:bg-blue-50 inline-flex items-center gap-1.5 ${FOCUS_RING}`;
    return (
        <main id="main-content" data-settings-page="true" className="max-w-2xl mx-auto mt-4 px-3 md:px-5 space-y-3">
            <h2 id="settings-page-title" tabIndex={-1} className="text-xl font-extrabold text-slate-800 outline-hidden">{t('pageSettings')}</h2>

            <Card id="set-owned-title" title={t('setOwnedTitle')}>
                <SwitchRow idBase="set-own" label={t('ownedSwitchLabel')} desc={t('ownedSwitchCount', ownedCount, total)} checked={ownedOnly} onToggle={onToggleOwnedOnly} dataAttr={{ 'data-owned-only-switch': 'settings' }} />
                <p className="text-xs text-slate-600 leading-relaxed">{t('setOwnedDesc')}</p>
                <button type="button" data-owned-go="true" onClick={onGoOwned} className={`${btn} w-full border-2 border-teal-700 bg-white text-teal-900 hover:bg-teal-50`}>
                    {t('setOwnedGo')} <ArrowRight className="w-4 h-4" />
                </button>
            </Card>

            <Card id="set-excl-title" title={t('setExclTitle')}>
                {exMems.length === 0 ? (
                <p data-settings-excl-none="true" className="text-sm text-slate-600 leading-relaxed">{t('setExclNone')}</p>
                ) : (
                <div data-settings-excl="true" className="-mx-4 -mb-3 border-t border-slate-100">
                    <ExcludedPop t={t} memories={exMems} getName={getName} onRestore={onRestore} onRestoreAll={onRestoreAll} ignoring={ignoring} onToggleIgnore={onToggleIgnore} />
                </div>
                )}
            </Card>

            <Card id="set-theme-title" title={t('setThemeTitle')}>
                <fieldset className="min-w-0">
                    <legend className="mb-2 text-sm text-slate-600 leading-relaxed">{t('setThemeDesc')}</legend>
                    <div data-theme-options="true" className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
                        {THEME_OPTIONS.map(([value, label]) => (
                        <label key={value} className="relative block">
                            <input type="radio" name="theme-pref" value={value} data-theme-pref={value} checked={themePref === value} onChange={() => onThemeChange(value)} className="peer sr-only" />
                            <span className="flex min-h-[44px] cursor-pointer flex-col items-center justify-center rounded-lg px-2 py-1 text-center text-sm font-bold leading-tight text-slate-700 hover:bg-slate-200 peer-checked:bg-slate-800 peer-checked:text-white peer-checked:hover:bg-slate-800 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 peer-focus-visible:ring-offset-2">
                                {t(label)}
                                {value === 'auto' && <span data-theme-now="true" className="text-[0.6875rem] font-semibold">{t(systemDark ? 'themeNowDark' : 'themeNowLight')}</span>}
                            </span>
                        </label>
                        ))}
                    </div>
                </fieldset>
            </Card>

            {installKind !== 'none' && (
            <Card id="set-install-title" title={t('setInstallTitle')}>
                <p className="text-sm text-slate-600 leading-relaxed">{t('setInstallDesc')}</p>
                <button type="button" data-install-btn="settings" onClick={onInstall} className={`${btn} w-full bg-slate-800 text-white hover:bg-slate-700`}>
                    <Download className="w-4 h-4" />{installBtnLabel(t, installKind)}
                </button>
            </Card>
            )}

            <Card id="set-backup-title" title={t('setBackupTitle')}>
                <p className="text-sm text-slate-600 leading-relaxed">{t('setBackupDesc')}</p>
                <div className="flex gap-2">
                    <button type="button" data-settings-export="true" onClick={() => onOpenBackup('export')} className={`${btn} flex-1 border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}><Download className="w-4 h-4" />{t('menuExport')}</button>
                    <button type="button" data-settings-import="true" onClick={() => onOpenBackup('import')} className={`${btn} flex-1 border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}><Upload className="w-4 h-4" />{t('menuImport')}</button>
                </div>
            </Card>

            <Card id="set-data-title" title={t('setDataTitle')}>
                <p role="status" className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full border ${fetchOk ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-300'}`}>
                    {fetchOk ? <Check className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                    {fetchMessage}
                </p>
                <div>
                    <button type="button" data-settings-reload="true" onClick={onReload} className={`${btn} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}><RefreshCw className="w-4 h-4" />{t('setReload')}</button>
                </div>
            </Card>

            <Card id="set-about-title" title={t('setAboutTitle')}>
                <div className="flex flex-wrap gap-1 -mx-1">
                    <a href={`${REPO_URL}/commits/main`} target="_blank" rel="noopener noreferrer" className={link}>{t('setAboutChangelog')}<ExternalLink className="w-3.5 h-3.5" /></a>
                    <a href={`${REPO_URL}/issues`} target="_blank" rel="noopener noreferrer" className={link}>{t('setAboutIssues')}<ExternalLink className="w-3.5 h-3.5" /></a>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <h4 className="text-sm font-bold text-slate-800">{t('setPrivacyTitle')}</h4>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">{t('setPrivacyBody')}</p>
                </div>
            </Card>

            <Card id="set-reset-title" title={t('setResetTitle')}>
                <p className="text-sm text-slate-600 leading-relaxed">{t('setResetDesc')}</p>
                <button type="button" data-settings-reset-all="true" onClick={() => setConfirmReset(true)} className={`${btn} w-full border-2 border-red-600 bg-white text-red-700 hover:bg-red-50`}><RotateCcw className="w-4 h-4" />{t('setResetBtn')}</button>
            </Card>

            {confirmReset && (
            <Sheet id="reset-all-dialog" titleId="reset-all-title" onClose={() => setConfirmReset(false)} closeLabel={t('refClose')} initialFocusRef={cancelRef} widthClass="md:max-w-sm" dataAttr={{ 'data-reset-all-dialog': 'true' }}>
                <h2 id="reset-all-title" className="text-lg font-extrabold text-slate-900 pr-8">{t('setResetConfirmTitle')}</h2>
                <p className="mt-1 text-sm text-slate-600 leading-relaxed">{t('setResetConfirmDesc')}</p>
                <div className="mt-4 flex gap-2">
                    <button ref={cancelRef} type="button" onClick={() => setConfirmReset(false)} className={`${btn} flex-1 border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}>{t('excludeConfirmCancel')}</button>
                    <button type="button" data-reset-all-confirm="true" onClick={onResetAll} className={`${btn} flex-1 bg-red-600 text-white hover:bg-red-700`}>{t('setResetConfirmOk')}</button>
                </div>
            </Sheet>
            )}
        </main>
    );
};
