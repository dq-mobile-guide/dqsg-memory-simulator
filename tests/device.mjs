// 手機模式開關：DQSG_MOBILE=1 時，寬度小於 768 的頁面改用手機設定（isMobile＋hasTouch：hover:none、pointer:coarse、meta viewport 生效）。預設關閉。
// 單獨一檔：e2e、portrait、pwa 自己啟動瀏覽器，不能 import harness.mjs（它一載入就開一個）。
// 限制：開關在建立頁面時決定，之後 setViewportSize 跨過 768 不會改變；page.click 送的仍是滑鼠事件。
export const MOBILE = process.env.DQSG_MOBILE === '1';
export const deviceOptions = (viewport) => (MOBILE && viewport.width < 768 ? { isMobile: true, hasTouch: true } : {});

// 手機模式下內容撐寬時 window.innerWidth 會跟著變寬（永遠通過），所以比的是設定的視窗寬度
export const noOverflow = (page) => page.evaluate((w) => document.documentElement.scrollWidth <= w + 1, page.viewportSize().width);
