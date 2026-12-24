// 職業面板頁的文字：條件標籤，以及每格效果（遊戲原文是日文）的繁中翻譯。純函式，不碰 React 與 DOM。
// 注意：目前沒有任何畫面顯示各格的效果（使用者 12-13：記憶體面板不放增加的能力）；panelEffectText 與 PANEL_ZH_TERMS 先留著、有測試，使用者確認過用語（12-13），之後若要在某處顯示可直接用。
import { toZh } from './effect-catalog.js';
import { facetValueZh } from './owned-view.js';

// 效果文字：日文介面照遊戲原文；繁中介面翻成 app 既有的用語（咒文、吐息、傷害、會心率、魔力暴走率… 見 effect-catalog.js 的 ZH_REPLACEMENTS），
// 這張表只補面板才有的詞（基礎能力值、通常攻擊速度、狀態異常）。詞彙是依一般用語翻譯、不是遊戲內的正式名稱，要調整只需改這張表。
// 順序有影響：長的詞放前面（例如「呪文しゅび力」要在「呪文」被換掉之前處理）。
export const PANEL_ZH_TERMS = [
    ['HP回復効果', 'HP回復效果'], ['かいふく魔力', '回復魔力'], ['こうげき魔力', '攻擊魔力'], ['呪文しゅび力', '魔法守備力'], ['呪文封じ', '咒文封印'],
    ['通常攻撃の速度', '普通攻擊速度'], ['全状態異常', '全狀態異常'], ['みのまもり', '守備力'], ['きようさ', '靈巧'], ['ちから', '力量'], ['最大HP', '最大 HP']
];

export const panelEffectText = (text, lang) => (lang === 'zh-TW' ? toZh(PANEL_ZH_TERMS.reduce((acc, [from, to]) => acc.split(from).join(to), String(text))) : String(text));

// 條件標籤。c 是 mergeConds 的一項：{ key, min, max }（能力值；只有下限＝「以上」、只有上限＝「以下」、兩者都有＝區間）或 { key: 'system', eq }（系統，照試算表的值；繁中介面翻成中文）。
// t 是介面的 t(key, ...args)；能力值名稱用 app 既有的全稱（最大 HP、攻擊力、…），Cost 用 costWord（繁中 Cost、日文コスト）。
export const condLabel = (c, t, lang) => {
    if (c.key === 'system') return lang === 'zh-TW' ? facetValueZh('system', c.eq) : String(c.eq);
    const name = c.key === 'cost' ? t('costWord') : t(c.key);
    if (c.min !== null && c.max !== null) return t('jobPanelCondRange', name, c.min, c.max);
    if (c.min !== null) return t('jobPanelCondMin', name, c.min);
    return t('jobPanelCondMax', name, c.max);
};
