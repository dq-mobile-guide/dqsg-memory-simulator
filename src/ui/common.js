// 介面共用的常數與小工具（顏色、能力值定義、複製文字…）。

import { Heart, PlusCircle, Shield, Sword, Target, Wand2 } from './icons.jsx';

export const COLOR_STYLES = {
    '彩色': 'bg-linear-to-br from-pink-400 via-green-400 to-blue-400 text-white shadow-xs border-white',
    '紅色': 'bg-red-500 text-white shadow-xs border-red-600',
    '綠色': 'bg-green-500 text-white shadow-xs border-green-600',
    '藍色': 'bg-blue-500 text-white shadow-xs border-blue-600',
    '紫色': 'bg-purple-500 text-white shadow-xs border-purple-600',
    '黃色': 'bg-slot-yellow text-ink shadow-xs border-slot-yellow-edge',
    '黃色/綠色': 'bg-linear-to-br from-slot-yellow from-50% to-green-500 to-50% text-white shadow-xs border-slate-300',
    '紫色/綠色': 'bg-linear-to-br from-purple-500 from-50% to-green-500 to-50% text-white shadow-xs border-slate-300',
    '紅色/藍色': 'bg-linear-to-br from-red-500 from-50% to-blue-500 to-50% text-white shadow-xs border-slate-300',
    '紅色/黃色': 'bg-linear-to-br from-red-500 from-50% to-slot-yellow to-50% text-white shadow-xs border-slate-300'
};

// 名稱旁的小色塊（文字很小，必須達到 WCAG AA 的 4.5:1）：單色改用較深的色階，混色維持漸層
export const COLOR_BADGE_STYLES = {
    ...COLOR_STYLES,
    '紅色': 'bg-red-600 text-white shadow-xs border-red-700',
    '綠色': 'bg-green-700 text-white shadow-xs border-green-800',
    '藍色': 'bg-blue-600 text-white shadow-xs border-blue-700',
    '紫色': 'bg-purple-600 text-white shadow-xs border-purple-700'
};

// === UI 輔助 ===

// 職業的膠囊標籤（編成頁的凍結列、職業面板的凍結列）：標籤上日文用縮寫（t('jobShort')：パラ、レンジャ、バトマス；繁中不縮），選單裡一律全名。
// 無障礙名稱要包含看得到的字（語音操控說「バトマス」才點得到），縮寫不是全名的一部分時兩個都放。
export const jobChipNames = (t, name) => {
    const full = t(name);
    const short = t('jobShort', name);
    return { full, short, accName: full.includes(short) ? full : `${full}／${short}` };
};

// 鍵盤焦點外框（全站按鈕共用）
// 最高組合預覽面板的配色：攻擊力用和「攻」數值同色系的琥珀、魔力用紫、綜合評分用綠，一眼看出打開的是哪一項。
// 標題列是淺色（和名次卡的深色標題區隔），面板整體淡色底＋同色外框。class 必須寫成完整字串，Tailwind 才抓得到。
export const REF_THEMES = {
    atk: {
        panel: 'border-amber-400 bg-amber-50 shadow-[0_24px_48px_-12px_rgba(217,119,6,0.35),0_0_0_4px_rgba(217,119,6,0.15)]',
        head: 'bg-amber-200 text-amber-950', chip: 'bg-white/70 border-amber-500 text-amber-950', close: 'hover:bg-amber-950/10',
        strip: 'bg-amber-100', notch: 'bg-amber-200 border-amber-400', underline: 'decoration-amber-500'
    },
    matk: {
        panel: 'border-purple-400 bg-purple-50 shadow-[0_24px_48px_-12px_rgba(147,51,234,0.35),0_0_0_4px_rgba(147,51,234,0.15)]',
        head: 'bg-purple-200 text-purple-950', chip: 'bg-white/70 border-purple-500 text-purple-950', close: 'hover:bg-purple-950/10',
        strip: 'bg-purple-100', notch: 'bg-purple-200 border-purple-400', underline: 'decoration-purple-500'
    },
    comp: {
        panel: 'border-emerald-500 bg-emerald-50 shadow-[0_24px_48px_-12px_rgba(5,150,105,0.35),0_0_0_4px_rgba(5,150,105,0.15)]',
        head: 'bg-emerald-200 text-emerald-950', chip: 'bg-white/70 border-emerald-600 text-emerald-950', close: 'hover:bg-emerald-950/10',
        strip: 'bg-emerald-100', notch: 'bg-emerald-200 border-emerald-500', underline: 'decoration-emerald-500'
    }
};

// 凍結列膠囊彈窗的配色：灰（職業／排序）、靛（特殊效果）、紅（排除記憶體），與膠囊同色。class 要寫成完整字串。
export const POP_THEMES = {
    neutral: {
        panel: 'border-slate-400 bg-white shadow-[0_24px_48px_-12px_rgba(15,23,42,0.35),0_0_0_4px_rgba(100,116,139,0.15)]',
        head: 'bg-slate-200 text-slate-900', close: 'hover:bg-slate-950/10', notch: 'bg-slate-200 border-slate-400'
    },
    fx: {
        panel: 'border-indigo-400 bg-white shadow-[0_24px_48px_-12px_rgba(79,70,229,0.35),0_0_0_4px_rgba(99,102,241,0.15)]',
        head: 'bg-indigo-100 text-indigo-950', close: 'hover:bg-indigo-950/10', notch: 'bg-indigo-100 border-indigo-400'
    },
    own: {
        panel: 'border-teal-500 bg-white shadow-[0_24px_48px_-12px_rgba(13,148,136,0.35),0_0_0_4px_rgba(20,184,166,0.15)]',
        head: 'bg-teal-100 text-teal-950', close: 'hover:bg-teal-950/10', notch: 'bg-teal-100 border-teal-500'
    },
    ex: {
        panel: 'border-red-400 bg-white shadow-[0_24px_48px_-12px_rgba(220,38,38,0.35),0_0_0_4px_rgba(239,68,68,0.15)]',
        head: 'bg-red-100 text-red-950', close: 'hover:bg-red-950/10', notch: 'bg-red-100 border-red-400'
    }
};

// 最高值按鈕（橢圓）的淡色底，顏色與點開後的面板一致
export const REF_PILLS = {
    atk: 'bg-amber-50 border-amber-200 hover:bg-amber-100 aria-expanded:ring-2 aria-expanded:ring-amber-400',
    matk: 'bg-purple-50 border-purple-200 hover:bg-purple-100 aria-expanded:ring-2 aria-expanded:ring-purple-400',
    comp: 'bg-emerald-50 border-emerald-200 hover:bg-emerald-100 aria-expanded:ring-2 aria-expanded:ring-emerald-500'
};

export const FOCUS_RING = 'focus:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2';

// 能力值欄位定義：圖示與顏色集中在這裡。文字色用 700 級，確保在白底上對比足夠。
// 「最高值／排序基準」的格子：白底（＝卡片的中性底）＋金色內框。
// 不用暖黃填色：攻的數值色是琥珀系，放在暖黃底上色相疊在一起、也和彈窗的琥珀色底混在一起，看不清楚。
// ring 是 box-shadow，Windows 高對比（強制色彩）模式會把它拿掉，所以那時改用 outline（Highlight 系統色）標示。
export const HOT_CELL = 'bg-white ring-2 ring-inset ring-gold-400 forced-colors:outline-2 forced-colors:-outline-offset-2 forced-colors:outline-[Highlight]';

export const STAT_DEFS = [
    { key: 'hp',   short: 'hp',     Icon: Heart,      iconCls: 'text-rose-500 fill-current',    valCls: 'text-rose-700',    matchCls: 'text-rose-700 font-bold' },
    { key: 'atk',  short: 's_atk',  Icon: Sword,      iconCls: 'text-amber-500 fill-current',   valCls: 'text-atk',         matchCls: 'text-atk font-bold' },
    { key: 'matk', short: 's_matk', Icon: Wand2,      iconCls: 'text-purple-500 fill-current',  valCls: 'text-purple-700',  matchCls: 'text-purple-700 font-bold' },
    { key: 'heal', short: 's_heal', Icon: PlusCircle, iconCls: 'text-emerald-600',              valCls: 'text-emerald-700', matchCls: 'text-emerald-700 font-bold' },
    { key: 'def',  short: 's_def',  Icon: Shield,     iconCls: 'text-blue-500 fill-current',    valCls: 'text-blue-700',    matchCls: 'text-blue-700 font-bold' },
    { key: 'mdef', short: 's_mdef', Icon: Shield,     iconCls: 'text-indigo-500',               valCls: 'text-indigo-700',  matchCls: 'text-indigo-700 font-bold' },
    { key: 'dex',  short: 's_dex',  Icon: Target,     iconCls: 'text-orange-500',               valCls: 'text-orange-700',  matchCls: 'text-orange-700 font-bold' }
];

// 目前排序依據對應到哪些能力值欄位（結果卡上會被標示出來）
// 綜合評分 = 攻擊 + 魔攻 + 職業主攻，所以兩欄都標示
export const SORT_HIGHLIGHT = {
    comprehensive: ['atk', 'matk'], atk_matk: ['atk', 'matk'],
    atk: ['atk'], matk: ['matk'], atk_dex: ['atk', 'dex'], heal: ['heal'], def: ['def'], mdef: ['mdef'], dex: ['dex'], hp: ['hp']
};

// 排序下拉每個選項前的小圖示：沿用結果卡「能力值總和」的圖示與顏色，加總的選項並排兩個。
// 綜合評分用星形（與「推薦編成結果」標題同一個）。
export const SORT_ICONS = {
    comprehensive: ['star'], atk_matk: ['atk', 'matk'], atk: ['atk'], matk: ['matk'], atk_dex: ['atk', 'dex'],
    heal: ['heal'], def: ['def'], mdef: ['mdef'], dex: ['dex'], hp: ['hp']
};

// 選項後面的灰色小備註：這個排序主要提升哪一類攻擊的傷害（只有攻擊類的選項有）
export const SORT_NOTES = { atk_matk: 'sortNoteAdventure', atk: 'sortNotePhysical', matk: 'sortNoteMagic', atk_dex: 'sortNoteBreath' };

// 結果預設展開前幾組，其餘收成一行摘要
export const DEFAULT_EXPANDED_COUNT = 3;

// 目前網頁網址（去掉查詢參數與 #），複製編成時附在最後一行
export const getPageUrl = () => window.location.href.split(/[?#]/)[0];

// 複製文字：優先用 Clipboard API，不支援（或非安全環境）時退回 execCommand
export const copyText = async (text) => {
    try {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
            return true;
        }
    } catch (e) { /* 改用備援方式 */ }
    try {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(area);
        return ok;
    } catch (e) {
        return false;
    }
};
