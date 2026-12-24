// === 安裝成 App（加到主畫面）===
// 兩條路：
//   'prompt'：瀏覽器能直接跳出安裝視窗（Chrome／Edge 的 beforeinstallprompt；將來支援 navigator.install() 的瀏覽器也走這條）。
//   'ios'   ：iPhone／iPad 的 Safari 沒有安裝 API，只能請使用者用「分享 → 加入主畫面」，由介面顯示步驟。
// 其他情況（已經是 App 開啟、LINE／Facebook 等 App 內建瀏覽器、Firefox 桌面版…）一律 'none'：不顯示任何安裝提示，
// 不放一顆按了沒用的按鈕。
// beforeinstallprompt 可能在畫面還沒準備好時就觸發，所以在載入這個模組時就開始監聽，狀態放在模組裡，
// 介面用 useSyncExternalStore 訂閱。事件只能用一次：按下安裝後立刻丟掉，要等瀏覽器再觸發一次才會再出現按鈕。

let deferred = null;       // 瀏覽器給的 beforeinstallprompt 事件
let installed = false;     // 這次開啟期間已經安裝
const listeners = new Set();

const standalone = () => {
    try { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true; } catch (e) { return false; }
};
const ua = () => { try { return navigator.userAgent || ''; } catch (e) { return ''; } };
const isIos = () => {
    try { return /iPad|iPhone|iPod/.test(ua()) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); } catch (e) { return false; }
};
// App 內建瀏覽器沒有「加入主畫面」，請使用者先改用 Safari／Chrome 開啟比放步驟更誠實
const inAppBrowser = () => /\bLine\/|FBAN|FBAV|Instagram|MicroMessenger|KAKAOTALK|Twitter/i.test(ua());
const hasInstallApi = () => { try { return typeof Navigator !== 'undefined' && typeof Navigator.prototype.install === 'function'; } catch (e) { return false; } };

const compute = () => {
    let kind = 'none';
    if (!installed && !standalone()) {
        if (hasInstallApi() || deferred) kind = 'prompt';
        else if (isIos() && !inAppBrowser()) kind = 'ios';
    }
    return { kind };
};

let snapshot = compute();
const emit = () => { snapshot = compute(); listeners.forEach((fn) => fn()); };

export const subscribeInstall = (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const getInstallSnapshot = () => snapshot;

if (typeof window !== 'undefined') {
    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();           // 不讓瀏覽器自己跳出迷你資訊列，改由我們的按鈕觸發
        deferred = e;
        emit();
    });
    window.addEventListener('appinstalled', () => { installed = true; deferred = null; emit(); });
}

// 回傳 'accepted'（已安裝）、'dismissed'（使用者取消）、'error'（沒辦法開啟安裝視窗）
export const promptInstall = async () => {
    if (hasInstallApi()) {
        try { await navigator.install(); installed = true; emit(); return 'accepted'; } catch (e) {
            return e && e.name === 'AbortError' ? 'dismissed' : 'error';   // 取消是正常選擇：按鈕保留，可再試
        }
    }
    if (!deferred) return 'error';
    const ev = deferred;
    deferred = null; emit();          // 單次使用：先丟掉，再等使用者選擇
    try {
        await ev.prompt();
        const choice = await ev.userChoice;
        if (choice && choice.outcome === 'accepted') { installed = true; emit(); return 'accepted'; }
        return 'dismissed';
    } catch (e) { return 'error'; }
};
