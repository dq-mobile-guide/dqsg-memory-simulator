// === 職業面板頁的設定（上次看的職業、僅限持有、樹狀／列表） ===
// 這不是編成頁的「設定」：職業面板頁有自己獨立的職業與「僅限持有」，和編成頁互不影響；
// 在頁面上改職業、切開關時自動留下，下次打開接著用。
// 和設定、持有紀錄、介面已讀狀態分開存；不放進備份匯出。
// 「重置設定」不會清掉它（職業面板的設定不算編成設定）；「重置所有本機紀錄」會一起清掉。
// localStorage 讀寫都包 try/catch：無痕視窗或空間被封鎖時頁面照常運作（只是不記得上次的選擇）。
import { DEFAULT_JOB } from '../logic/jobs.js';
import { JOB_PANEL_JOBS } from './job-panels.js';

const STATE_KEY = 'dqsg-memory-simulator:jobpanel-v1';

export const JOB_PANEL_MODES = ['tree', 'list'];
export const DEFAULT_JOB_PANEL_STATE = { job: DEFAULT_JOB.name, ownedOnly: false, mode: 'tree' };

// 讀到的內容可能被改過或來自舊版：不認得的值一律退回預設（職業要是目前資料裡有的九個職業之一）。
export const sanitizeJobPanelState = (raw) => {
    const out = { ...DEFAULT_JOB_PANEL_STATE };
    if (!raw || typeof raw !== 'object') return out;
    if (typeof raw.job === 'string' && JOB_PANEL_JOBS.some(j => j.name === raw.job)) out.job = raw.job;
    if (raw.ownedOnly === true) out.ownedOnly = true;
    if (JOB_PANEL_MODES.includes(raw.mode)) out.mode = raw.mode;
    return out;
};

export const loadJobPanelState = () => {
    try { return sanitizeJobPanelState(JSON.parse(localStorage.getItem(STATE_KEY))); } catch (e) { return { ...DEFAULT_JOB_PANEL_STATE }; }
};

export const saveJobPanelState = (state) => {
    try { localStorage.setItem(STATE_KEY, JSON.stringify({ v: 1, ...sanitizeJobPanelState(state) })); } catch (e) { /* 略過 */ }
};

export const clearJobPanelState = () => {
    try { localStorage.removeItem(STATE_KEY); } catch (e) { /* 略過 */ }
};
