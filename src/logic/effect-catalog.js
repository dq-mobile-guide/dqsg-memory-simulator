import { DAMAGE_TYPE_TEXT, ELEMENTS, FX_GROUP_SEARCH, STATUS_NAMES } from './effect-kinds.js';
import { effectApplies, getFx, getReqMin } from './effects.js';
import { STAR_MARK } from './solver.js';

// 依種類文字判斷所屬分組。認不得的種類一律放進「其他」，所以資料新增效果時不會遺漏。
export const classifyKind = (kind) => {
    if (kind.startsWith(STAR_MARK)) return { group: 'star', sub: '', chip: kind };
    let m = kind.match(/^最初から(.+)を所持$/);
    if (m) return { group: 'skill', sub: '', chip: m[1] };
    m = kind.match(/^(.)属性(物理|呪文|ブレス)?ダメージ$/);
    if (m && ELEMENTS.includes(m[1])) {
        return { group: 'damage', sub: 'element', chip: m[1], element: ELEMENTS.indexOf(m[1]), dtype: DAMAGE_TYPE_TEXT.indexOf(m[2] || '') };
    }
    if (kind === '物理ダメージ' || kind === '呪文ダメージ' || kind === 'ブレスダメージ') return { group: 'damage', sub: 'plain', chip: kind };
    m = kind.match(/^(.+系)ダメージ$/) || kind.match(/^(.+)にダメージ$/);
    if (m) return { group: 'family', sub: '', chip: m[1] };
    m = kind.match(/^(.+)への耐性$/);
    if (m) return { group: 'resist', sub: 'family', chip: m[1] };
    m = kind.match(/^(.+)耐性$/);
    if (m) return { group: 'resist', sub: STATUS_NAMES.includes(m[1]) ? 'status' : 'other', chip: m[1] };
    return { group: 'misc', sub: '', chip: kind };
};

// 繁中顯示用的詞彙對照（只用在傷害、耐性、系統等固定句型；技能名稱與 ★ 角色專屬效果保留原文）。
// 詞彙是依一般用語翻譯，不是遊戲內的正式名稱；要調整只需改這張表。
export const ZH_REPLACEMENTS = [
    ['魔力の暴走率', '魔力暴走率'], ['会心率', '會心率'],
    ['属性', '屬性'], ['にダメージ', '傷害'], ['ダメージ', '傷害'], ['への耐性', '耐性'],
    ['呪文', '咒文'], ['ブレス', '吐息'], ['やけど', '燒傷'], ['眠り', '睡眠'], ['マヒ', '麻痺'],
    ['あくま系', '惡魔系'], ['ゾンビ系', '殭屍系'], ['スライム系', '史萊姆系'], ['むし系', '蟲系'], ['けもの系', '獸系'],
    ['みず系', '水系'], ['エレメント系', '元素系'], ['マシン系', '機械系'], ['ドラゴン系', '龍系'], ['炎', '火'], ['氷', '冰']
];

export const toZh = (text) => ZH_REPLACEMENTS.reduce((acc, pair) => acc.split(pair[0]).join(pair[1]), text);

export const keepsOriginal = (item) => item.group === 'star' || item.group === 'skill';

// 效果的顯示名稱。chip 是最短的稱呼（屬性傷害只剩屬性字、技能只剩技能名），full 是完整名稱。
export const effectChipLabel = (item, lang) => (lang === 'zh-TW' && !keepsOriginal(item) ? toZh(item.chip) : item.chip);

export const effectFullLabel = (item, lang, t) => {
    if (item.group === 'skill') return `${t('fxGroupSkill')}：${item.chip}`;
    if (item.group === 'star') return item.kind;
    const text = lang === 'zh-TW' ? toZh(item.kind) : item.kind;
    return item.sub === 'plain' ? `${t('fxPlain')}${text}` : text;
};

// 屬性傷害的簡稱：屬性由圖示表示，文字只留傷害型態（物理傷害／咒文傷害／吐息傷害／傷害）；其他種類用完整名稱
export const effectShortLabel = (item, lang, t) => {
    if (item.sub !== 'element') return effectFullLabel(item, lang, t);
    const text = `${DAMAGE_TYPE_TEXT[item.dtype]}ダメージ`;
    return lang === 'zh-TW' ? toZh(text) : text;
};

// 條件標籤：完整名稱＋數值門檻＋保證張數（特殊效果選擇器與摘要共用）
export const requirementLabel = (req, catalog, lang, t) => {
    const item = catalog.byKind.get(req.kind);
    const min = getReqMin(req);
    return (item ? effectFullLabel(item, lang, t) : req.kind) + (req.thr ? ` ≥${req.thr}%` : '') + (min > 1 ? ` · ${t('fxMinTag', min)}` : '');
};

// 搜尋：不分大小寫，片假名與平假名視為相同；多個關鍵字以空白分開，需全部符合
export const toHira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

export const normalizeSearch = (s) => toHira(s.toLowerCase());

export const buildSearchText = (item) => {
    const zh = toZh(item.kind);
    const aliases = zh.replace(/物理傷害/g, '物理傷害 物傷').replace(/咒文傷害/g, '咒文傷害 咒傷 魔傷 魔法傷害').replace(/吐息傷害/g, '吐息傷害 吐傷 吐息');
    const plain = item.sub === 'plain' ? '無屬性 無属性' : '';
    return normalizeSearch([item.kind, item.chip, zh, aliases, plain, FX_GROUP_SEARCH[item.group]].join(' '));
};

// 目錄：資料庫裡出現過的每一種效果（種類、分組、出現過的數值、限定標記）
export const buildEffectCatalog = (memories) => {
    const byKind = new Map();
    memories.forEach(mem => getFx(mem).forEach(fx => {
        if (!fx.kind) return;
        let item = byKind.get(fx.kind);
        if (!item) {
            item = Object.assign({ kind: fx.kind, values: [], limits: [], total: 0, order: byKind.size }, classifyKind(fx.kind));
            byKind.set(fx.kind, item);
        }
        item.total++;
        if (fx.value !== null && !item.values.includes(fx.value)) item.values.push(fx.value);
        if (fx.limit && !item.limits.includes(fx.limit)) item.limits.push(fx.limit);
    }));
    const items = Array.from(byKind.values());
    items.forEach(item => {
        item.values.sort((a, b) => a - b);
        item.search = buildSearchText(item);
    });
    return { items, byKind };
};

// 顯示順序：★ 與技能照資料順序；其餘出現次數多的在前
export const sortFxItems = (items) => items.slice().sort((a, b) => (
    (a.group === 'star' || a.group === 'skill') ? a.order - b.order : (b.total - a.total) || a.kind.localeCompare(b.kind)
));

// 依目前能用的記憶體與職業，統計每種效果「各張記憶體的最高數值」。
// limitedOut：這種效果只出現在限定其他職業的記憶體上，因而不計入的張數。
export const buildEffectStats = (memories, jobName) => {
    const stats = new Map();
    const entry = (kind) => {
        let s = stats.get(kind);
        if (!s) { s = { vals: [], limitedOut: 0 }; stats.set(kind, s); }
        return s;
    };
    memories.forEach(mem => {
        const best = new Map();
        const blocked = new Set();
        getFx(mem).forEach(fx => {
            if (effectApplies(fx, jobName)) {
                const v = fx.value === null ? 0 : fx.value;
                if (!best.has(fx.kind) || best.get(fx.kind) < v) best.set(fx.kind, v);
            } else {
                blocked.add(fx.kind);
            }
        });
        best.forEach((v, kind) => entry(kind).vals.push(v));
        blocked.forEach(kind => { if (!best.has(kind)) entry(kind).limitedOut++; });
    });
    return stats;
};

export const countEffect = (stats, kind, thr) => {
    const s = stats.get(kind);
    if (!s) return 0;
    return thr ? s.vals.filter(v => v >= thr).length : s.vals.length;
};
