import { backupFileName, parseBackup } from '../data/backup.js';
import { useEffect, useMemo, useRef, useState } from '../react.js';
import { FOCUS_RING, copyText } from './common.js';
import { Check, Copy, Download, Upload } from './icons.jsx';
import { Sheet } from './sheet.jsx';

// === 備份視窗（匯出／匯入） ===
// 匯出：顯示一段可複製的文字，也能下載成檔案。匯入：貼上文字或選擇檔案，檢查通過後顯示內容摘要，按「匯入」才會取代目前的紀錄。
export const BackupDialog = ({ t, mode, exportText, onClose, onImport, summarize }) => {
    const isExport = mode === 'export';
    const [text, setText] = useState('');
    const [copied, setCopied] = useState(false);
    const [fileError, setFileError] = useState(false);
    const fileRef = useRef(null);
    const areaRef = useRef(null);
    const parsed = useMemo(() => (isExport ? null : parseBackup(text)), [isExport, text]);
    useEffect(() => {
        if (!copied) return undefined;
        const handle = setTimeout(() => setCopied(false), 2000);
        return () => clearTimeout(handle);
    }, [copied]);

    const download = () => {
        try {
            const url = URL.createObjectURL(new Blob([exportText], { type: 'application/json' }));
            const a = document.createElement('a');
            a.href = url; a.download = backupFileName();
            document.body.appendChild(a); a.click(); document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (e) { /* 下載不了時，文字仍可複製 */ }
    };
    const readFile = async (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file) return;
        try { setText(await file.text()); setFileError(false); } catch (err) { setFileError(true); }
    };

    const errorKey = parsed && !parsed.ok && parsed.reason !== 'empty' ? `backupErr_${parsed.reason}` : null;
    const btn = `min-h-[44px] px-4 rounded-xl font-bold flex items-center justify-center gap-2 ${FOCUS_RING}`;
    return (
        <Sheet id="backup-dialog" titleId="backup-title" onClose={onClose} closeLabel={t('refClose')} initialFocusRef={areaRef} widthClass="md:max-w-lg" dataAttr={{ 'data-backup-dialog': mode }}>
            <h2 id="backup-title" className="text-lg font-extrabold text-slate-900 pr-8">{t(isExport ? 'backupExportTitle' : 'backupImportTitle')}</h2>
            <p className="mt-1 text-sm text-slate-600 leading-relaxed">{t(isExport ? 'backupExportDesc' : 'backupImportDesc')}</p>
            <label htmlFor="backup-text" className="mt-3 block text-sm font-bold text-slate-700">{t('backupTextLabel')}</label>
            <textarea ref={areaRef} id="backup-text" data-backup-text="true" rows={5} spellCheck={false} readOnly={isExport}
                value={isExport ? exportText : text} onChange={isExport ? undefined : (e) => { setText(e.target.value); setFileError(false); }}
                onFocus={isExport ? (e) => e.target.select() : undefined}
                aria-invalid={!isExport && !!errorKey} aria-describedby={isExport ? undefined : 'backup-status'}
                placeholder={isExport ? undefined : t('backupPlaceholder')}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-hidden resize-y break-all" />
            {isExport ? (
            <div className="mt-3 flex gap-2">
                <button type="button" data-backup-copy="true" onClick={async () => { if (await copyText(exportText)) setCopied(true); }} className={`${btn} flex-1 bg-blue-600 text-white hover:bg-blue-700`}>
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}{copied ? t('resultCopied') : t('copyResult')}
                </button>
                <button type="button" data-backup-download="true" onClick={download} className={`${btn} flex-1 border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}>
                    <Download className="w-4 h-4" />{t('backupDownload')}
                </button>
            </div>
            ) : (
            <>
            <div id="backup-status" role="status" aria-live="polite" data-backup-status="true" className="mt-2 min-h-[1.25rem] text-sm">
                {fileError && <p className="font-bold text-red-700">{t('backupFileError')}</p>}
                {errorKey && <p data-backup-error="true" className="font-bold text-red-700">{t(errorKey)}</p>}
                {parsed && parsed.ok && (
                <p data-backup-summary="true" className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 font-bold text-emerald-900 leading-relaxed">{summarize(parsed.data)}</p>
                )}
            </div>
            <input ref={fileRef} type="file" accept=".json,.txt,application/json,text/plain" onChange={readFile} data-backup-file="true" className="sr-only" tabIndex={-1} aria-hidden="true" />
            <div className="mt-3 flex gap-2">
                <button type="button" data-backup-pick="true" onClick={() => fileRef.current && fileRef.current.click()} className={`${btn} flex-1 border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}>
                    <Upload className="w-4 h-4" />{t('backupPick')}
                </button>
                <button type="button" data-backup-apply="true" disabled={!(parsed && parsed.ok)} onClick={() => onImport(parsed.data)}
                    className={`${btn} flex-1 bg-blue-600 text-white hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-600 disabled:hover:bg-slate-300`}>
                    {t('backupApply')}
                </button>
            </div>
            </>
            )}
        </Sheet>
    );
};
