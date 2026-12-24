// 「等頁面靜下來」：取代固定睡眠（page.waitForTimeout）。
// 固定睡眠是猜一個夠長的時間，所以寫得很保守（300～900 毫秒），約佔整個測試時間的一半；這裡改成直接看頁面有沒有事情還在做：
//   1. 還沒到時間的計時器（app 的重算延遲 120 毫秒、長按判定、捲動延遲…）。進頁面前由 trackTimers 包住 setTimeout 來記錄；
//      1 秒以上的長計時器（提示訊息自動消失、「已複製」復原…）不等，要測它們就明確睡（waitForTimeout）。
//   2. 還在跑的 CSS 動畫與轉場（無限循環的動畫，例如脈動的徽章，不算）。
//   3. 還在捲動的頁面（平滑捲動）。
//   4. 以上都沒有之後，再連續 3 個畫面都沒變化（讓 React 的 effect、ResizeObserver、IntersectionObserver 的回呼跑完）。
// 超過 cap（預設 3 秒）還沒靜下來就放行（跟舊的固定睡眠一樣），並記一次逾時，結束時會提醒。
//
//   用法：建立 context 之後  await ctx.addInitScript(trackTimers);   之後任何需要等的地方  await idle(page);
//   長按、按住不放這類「時間長度本身就是測試條件」的地方，不要用 idle，用明確的 page.waitForTimeout。
let timeouts = 0;
process.on('exit', () => { if (timeouts) console.log(`提醒：idle 有 ${timeouts} 次等不到頁面靜止（已用上限放行），可能有動畫或計時器一直在跑。`); });

export const trackTimers = () => {
    const LIMIT = 1000;
    const pending = new Set();
    const rawSet = window.setTimeout.bind(window);
    const rawClear = window.clearTimeout.bind(window);
    window.__dqsg = { pending, setTimeout: rawSet };
    window.setTimeout = function (fn, delay, ...rest) {
        if (typeof fn !== 'function' || (Number(delay) || 0) >= LIMIT) return rawSet(fn, delay, ...rest);
        const id = rawSet(function (...args) { pending.delete(id); return fn.apply(this, args); }, delay, ...rest);
        pending.add(id);
        return id;
    };
    window.clearTimeout = function (id) { pending.delete(id); return rawClear(id); };
};

export const idle = async (page, { cap = 3000 } = {}) => {
    const settled = await page.evaluate(async (limit) => {
        const t0 = performance.now();
        const track = window.__dqsg;
        const frame = () => (document.visibilityState === 'visible'
            ? new Promise(r => requestAnimationFrame(() => r()))
            : new Promise(r => (track ? track.setTimeout : window.setTimeout)(r, 16)));
        const animating = () => document.getAnimations().some((a) => {
            if (a.playState !== 'running') return false;
            // 捲動驅動的動畫（職業面板標籤條兩端的淡出）跟著捲動位置走，不是「還沒演完」，不能算在等待裡
            if (typeof DocumentTimeline === 'function' && !(a.timeline instanceof DocumentTimeline)) return false;
            const t =a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
            return !(t && t.iterations === Infinity);
        });
        let lastY = window.scrollY, calm = 0;
        while (performance.now() - t0 < limit) {
            await frame();
            const y = window.scrollY;
            const quiet = (!track || track.pending.size === 0) && !animating() && y === lastY;
            lastY = y;
            calm = quiet ? calm + 1 : 0;
            if (calm >= 3) return true;
        }
        return false;
    }, cap);
    if (!settled) timeouts++;
};
