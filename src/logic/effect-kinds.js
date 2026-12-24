// === 特殊效果選擇器 ===
// 資料裡的特殊效果依「種類」整理成 6 組；使用者選的條件是「種類 + 數值門檻」（見上方 parseEffect）。
export const FX_GROUPS = ['star', 'skill', 'damage', 'family', 'resist', 'misc'];

export const FX_GROUP_KEYS = { star: 'fxGroupStar', skill: 'fxGroupSkill', damage: 'fxGroupDamage', family: 'fxGroupFamily', resist: 'fxGroupResist', misc: 'fxGroupMisc' };

export const FX_GROUP_SEARCH = {
    star: '★ 角色專屬 キャラ専用', skill: '初期技能 初期スキル 最初から', damage: '傷害 ダメージ', family: '系統特攻 系統特効 魔物',
    resist: '耐性 抗性', misc: '其他 その他'
};

export const ELEMENTS = ['炎', '氷', '風', '土', '雷', '光', '闇'];

// 傷害型態（順序＝畫面上切換鈕的順序，索引 0 是「全般」）：全般、物理、咒文（魔法）、吐息（ブレス）
export const DAMAGE_TYPE_KEYS = ['fxTypeAll', 'fxTypePhys', 'fxTypeSpell', 'fxTypeBreath'];

export const DAMAGE_TYPE_TEXT = ['', '物理', '呪文', 'ブレス'];

export const STATUS_NAMES = ['凍結', 'やけど', '眠り', '毒', 'マヒ', '幻惑', '混乱', '呪い', '麻痺', '即死', '封印', '魅了', '睡眠'];

// 屬性按鈕的底色（未選取時用來分辨屬性；選取後統一用綠色實心）
export const ELEMENT_STYLES = [
    'bg-white border-slate-400 border-dashed text-slate-700',   // 無（不帶屬性）
    'bg-red-50 border-red-300 text-red-900', 'bg-sky-50 border-sky-300 text-sky-900', 'bg-teal-50 border-teal-300 text-teal-900',
    'bg-stone-100 border-stone-400 text-stone-800', 'bg-yellow-50 border-yellow-300 text-yellow-900', 'bg-white border-slate-400 text-slate-700',
    'bg-violet-50 border-violet-300 text-violet-900'
];

// 屬性按鈕列：第一個是「無」（不帶屬性），後面是 7 種屬性。欄位 0 = 無，欄位 1～7 = ELEMENTS[0～6]
export const ELEMENT_COLUMNS = ['無'].concat(ELEMENTS);

// 欄位 × 型態 對應的效果種類。「無 × 全般」在資料裡不存在，回傳空字串（畫面上是灰掉的格子）
export const elementKind = (col, dtype) => {
    if (col === 0) return DAMAGE_TYPE_TEXT[dtype] ? `${DAMAGE_TYPE_TEXT[dtype]}ダメージ` : '';
    return `${ELEMENTS[col - 1]}属性${DAMAGE_TYPE_TEXT[dtype]}ダメージ`;
};

// 效果種類屬於哪個屬性（例如「炎属性物理ダメージ」→「炎」）；不帶屬性的回傳空字串
export const elementOfKind = (kind) => {
    const m = /^([炎氷風土雷光闇])属性/.exec(kind);
    return m ? m[1] : '';
};
