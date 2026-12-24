// === 屬性小圖示 ===
// 對應遊戲裡的屬性：炎（火焰）、氷（雪花）、風（旋風）、土（山）、雷（閃電）、光（閃光）、闇（月牙）。
// 圖形是依各屬性代表色自行繪製的簡化圖示，不是遊戲素材。「無」沒有圖示，與遊戲一致。
// 底色是白色圓形，選取後的綠底按鈕上也看得清楚。裝飾用途，文字名稱一律在旁邊，所以對輔助科技隱藏。
const ELEMENT_GLYPHS = {
    '炎': (<>
        <path d="M12 1.5c.9 3.6 6.2 6.1 6.2 11.6a6.2 6.2 0 0 1-12.4 0c0-2.3 1.1-4 2.4-5.4.2 1.7 1 2.7 2 3.1C9.6 7.4 10.4 4.1 12 1.5z" fill="#dc2626"/>
        <path d="M12.1 11.2c.5 1.7 2.7 2.8 2.7 5a2.8 2.8 0 0 1-5.6 0c0-1.3.7-2.2 1.4-3 .2.8.6 1.2 1.1 1.4-.2-1.2-.1-2.6.4-3.4z" fill="#fbbf24"/>
    </>),
    '氷': (<g fill="none" stroke="#0284c7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2L12 22M20.66 7L3.34 17M20.66 17L3.34 7"/>
        <path d="M9.7 3.1L12 5.4L14.3 3.1M18.56 5.56L17.72 8.7L20.86 9.54M20.86 14.46L17.72 15.3L18.56 18.44M14.3 20.9L12 18.6L9.7 20.9M5.44 18.44L6.28 15.3L3.14 14.46M3.14 9.54L6.28 8.7L5.44 5.56" strokeWidth="1.6"/>
    </g>),
    '雷': <path d="M13.5 1.5L4.5 13.5h6l-1.5 9 10.5-13h-6.5l2.5-8z" fill="#facc15" stroke="#ca8a04" strokeWidth="1.2" strokeLinejoin="round"/>,
    '土': (<>
        <path d="M10 21L16 10.5L22.5 21z" fill="#b45309"/>
        <path d="M1.5 21L9 6.5L16.5 21z" fill="#92400e"/>
    </>),
    '風': (<g fill="none" stroke="#16a34a" strokeWidth="2.2" strokeLinecap="round">
        <path d="M2.5 9h11a3.2 3.2 0 1 0-3.2-3.2"/>
        <path d="M2.5 13.5h16a3.2 3.2 0 1 1-3.2 3.2"/>
        <path d="M2.5 18h7.5a2.5 2.5 0 1 1-2.5 2.5"/>
    </g>),
    '光': <path d="M12 1.5L14.4 9.6L22.5 12L14.4 14.4L12 22.5L9.6 14.4L1.5 12L9.6 9.6z" fill="#fde047" stroke="#d97706" strokeWidth="1.3" strokeLinejoin="round"/>,
    '闇': <path d="M20.5 14.6A9 9 0 1 1 9.4 3.5a7.2 7.2 0 0 0 11.1 11.1z" fill="#7c3aed"/>
};

// spacer：沒有圖示的「無」用同樣大小的空白占位，讓同一列的文字對齊
export const ElementIcon = ({ element, className = 'w-5 h-5', spacer = false }) => {
    const glyph = ELEMENT_GLYPHS[element];
    if (!glyph) return spacer ? <span aria-hidden="true" className={`${className} shrink-0 inline-block`} /> : null;
    return (
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" data-element={element} className={`${className} shrink-0`}>
            <circle cx="12" cy="12" r="11.25" fill="#fff" stroke="#cbd5e1" strokeWidth="1.25"/>
            <g transform="translate(3 3) scale(0.75)">{glyph}</g>
        </svg>
    );
};
