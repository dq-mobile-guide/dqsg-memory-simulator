// === 外觀：跟隨系統／淺色／深色 ===
// 預設「跟隨系統」：不存任何值，<html> 沒有 data-theme，CSS 直接用 prefers-color-scheme（見 styles.css 的深色模式）。
// 使用者在設定頁選「淺色」或「深色」時才存進 localStorage，並把 data-theme 寫在 <html>；選回「跟隨系統」就刪掉存的值。
// index.html 開頭有一段內嵌的小腳本做同樣的讀取，讓第一個畫面就是對的外觀，不會先閃一下淺色。
// 注意：不要因為系統設定剛好和已存的選擇一樣就把已存的值刪掉——很多人的系統會依時間自動切換，刪掉就沒辦法固定外觀了。
export const THEME_KEY = 'dqsg-memory-simulator:theme-v1';

const parse = (v) => (v === 'light' || v === 'dark' ? v : 'auto');

export const loadThemePref = () => {
    try { return parse(localStorage.getItem(THEME_KEY)); } catch (e) { return 'auto'; }
};

export const applyThemePref = (pref) => {
    const el = document.documentElement;
    if (pref === 'light' || pref === 'dark') el.setAttribute('data-theme', pref);
    else el.removeAttribute('data-theme');
};

// 存不進去（無痕模式、空間不足）時，這次開啟仍然套用選擇，只是下次不會記得
export const saveThemePref = (pref) => {
    try {
        if (pref === 'light' || pref === 'dark') localStorage.setItem(THEME_KEY, pref);
        else localStorage.removeItem(THEME_KEY);
    } catch (e) { /* 略過 */ }
    applyThemePref(pref);
};

export const clearThemePref = () => saveThemePref('auto');

export const INITIAL_THEME = loadThemePref();
