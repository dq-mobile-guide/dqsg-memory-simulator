// 註冊 Service Worker（離線開啟用；sw.js 由 build.mjs 輸出在 index.html 旁邊）。
// 註冊失敗（不支援、file:// 開啟、隱私模式等）不影響網頁本身，一律忽略。
export const registerServiceWorker = () => {
    if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
    const register = () => { navigator.serviceWorker.register('sw.js').catch(() => { /* 略過 */ }); };
    // 等頁面載入完再註冊，避免和首次載入搶頻寬
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
};
