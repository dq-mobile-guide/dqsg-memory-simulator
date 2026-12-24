import { sanitizeNo } from '../logic/csv.js';
import { useEffect, useState } from '../react.js';
import { COLOR_STYLES } from './common.js';

// 記憶體頭像：依 CSV 的 No 讀 memory-icons/<No>.webp（圖已含 S 徽章與顏色寶珠）。
// 沒有圖或載入失敗時，改用該顏色的圓形色塊（大尺寸時附名稱），版面不會跑掉。
export const iconUrl = (no) => {
    const v = sanitizeNo(no);
    return v ? `memory-icons/${v}.webp` : '';
};

export const MemoryPortrait = ({ memory, className = '', showLabel = true }) => {
    const src = iconUrl(memory.no);
    const [failed, setFailed] = useState(false);
    useEffect(() => { setFailed(false); }, [src]);
    if (!src || failed) {
        return (
            <span aria-hidden="true" data-portrait-fallback="true"
                className={`flex items-center justify-center rounded-full border-2 overflow-hidden px-1 text-center text-xs font-black leading-tight ${COLOR_STYLES[memory.color]} ${className}`}>
                {showLabel && <span className="line-clamp-3 break-words">{memory.jpName}</span>}
            </span>
        );
    }
    return <img src={src} alt="" width="288" height="288" loading="lazy" decoding="async" draggable="false"
        data-portrait-img={memory.no} onError={() => setFailed(true)} className={className} />;
};

// 頭像左下角的 Cost（編成頁與持有頁共用，兩邊的樣子一致）：小字「Cost／コスト」加大字數值，白字深色描邊，疊在頭像上不擋點擊。
// 呼叫端的外層要是 relative。純裝飾（aria-hidden）：Cost 已寫在按鈕的無障礙名稱裡。
export const PortraitCost = ({ label, cost }) => (
    <span aria-hidden="true" data-portrait-cost="true" className="absolute left-0.5 bottom-0 flex flex-col items-start leading-none text-paper pointer-events-none [text-shadow:-1px_-1px_0_#0f172a,1px_-1px_0_#0f172a,-1px_1px_0_#0f172a,1px_1px_0_#0f172a,0_0_3px_#0f172a]">
        <span className="text-[0.625rem] font-bold">{label}</span>
        <span className="text-base font-black">{cost}</span>
    </span>
);
