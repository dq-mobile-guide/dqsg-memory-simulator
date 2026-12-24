// === 介面提示的已讀狀態 ===
// 「持有記憶體」「職業面板」分頁上的 NEW 標示（各自進過一次就消失，旗標彼此獨立）、
// 桌機版「新功能」橫幅是否已關閉、手機版「加到主畫面」提示是否已關閉。
// 和設定、持有紀錄分開存；「重置所有本機紀錄」會一起清掉。
const UI_KEY = 'dqsg-memory-simulator:ui-v1';

const loadUiFlags = () => {
    const out = { ownedSeen: false, jobPanelSeen: false, bannerDismissed: false, installDismissed: false };
    try {
        const raw = JSON.parse(localStorage.getItem(UI_KEY));
        if (raw && typeof raw === 'object') {
            out.ownedSeen = raw.ownedSeen === true;
            out.jobPanelSeen = raw.jobPanelSeen === true;
            out.bannerDismissed = raw.bannerDismissed === true;
            out.installDismissed = raw.installDismissed === true;
        }
    } catch (e) { /* 讀不到就用預設值 */ }
    return out;
};

export const saveUiFlags = (flags) => {
    try { localStorage.setItem(UI_KEY, JSON.stringify({ v: 1, ...flags })); } catch (e) { /* 略過 */ }
};

export const clearUiFlags = () => {
    try { localStorage.removeItem(UI_KEY); } catch (e) { /* 略過 */ }
};

export const INITIAL_UI_FLAGS = loadUiFlags();
