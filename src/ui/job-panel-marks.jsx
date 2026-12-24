import { useEffect, useState } from '../react.js';
import { COLOR_STYLES } from './common.js';
import { Check, Pencil, Sparkles } from './icons.jsx';
import { iconUrl } from './memory-portrait.jsx';

// === 職業面板：圓幣（SlotCoin）、自動填滿的「章」與樹幣頭像 ===
// 圓幣原本在 job-panel-list.jsx，搬到這裡是因為名單（row）也要用小幣，放在 list 會變成 list↔row 互相 import；list 仍匯出 SlotCoin，其他檔案不用改。
// 圓幣：黃／綠幣內的數字用墨色，紅／藍／紫用白字（對比 ≥ 3:1，數字是 20px 粗體＝大字）。
// 邊線用各色 700 的字面值，因為深色模式會把 -700 的色票反轉，邊線會變淡。
const COIN = {
    '黃色': 'bg-slot-yellow border-slot-yellow-edge text-ink',
    '綠色': 'bg-green-500 border-[oklch(52.7%_0.154_150.069)] text-ink',
    '紅色': 'bg-red-500 border-[oklch(50.5%_0.213_27.518)] text-white',
    '藍色': 'bg-blue-500 border-[oklch(48.8%_0.243_264.376)] text-white',
    '紫色': 'bg-purple-500 border-[oklch(49.6%_0.265_301.924)] text-white'
};
// dim＝沒填的格（配置視窗的進度小幣）：虛線＋淡化，不靠顏色分辨
// fluid＝隨容器寬度縮放（配置視窗的進度小幣一排 10 顆，手機放得下）
// mini＝名單頭像右上角的小幣（這隻放在別格：格子色＋格號，外圈留一圈底色與頭像分開）
const COIN_SIZE = {
    fluid: 'w-full max-w-9 aspect-square text-[clamp(0.7rem,3.6vw,1.25rem)] border-2',
    mini: 'shrink-0 w-[1.375rem] h-[1.375rem] text-[0.7rem] border-[1.5px] ring-2 ring-white',
    normal: 'shrink-0 w-9 h-9 text-xl border-2'
};
export const SlotCoin = ({ color, no, dim = false, fluid = false, mini = false, className = '' }) => (
    <span aria-hidden="true" data-jp-coin={color} data-jp-coin-dim={dim ? 'true' : undefined} data-jp-coin-mini={mini ? 'true' : undefined}
        className={`${COIN_SIZE[fluid ? 'fluid' : mini ? 'mini' : 'normal']} rounded-full flex items-center justify-center font-black leading-none tabular-nums ${COIN[color] || COIN['黃色']} ${dim ? 'border-dashed opacity-40' : ''} ${className}`}>{no}</span>
);

// 章（Stamp）：自動＝白底墨框＋✦、手動＝墨底白字＋鉛筆、本格＝墨底白字＋✓（名單頭像上，放在這一格）。
// 三種都有不同的圖形，不靠顏色分辨；用 var(--color-white)／slate 色票，深色模式自動反轉。章是純裝飾（aria-hidden），意思寫在按鈕的無障礙名稱裡。
// 大小由呼叫端的 className 決定，圖形固定佔章的 62%。
const STAMP = {
    auto: 'border-2 border-slate-800 bg-white text-slate-800',
    manual: 'border-2 border-white bg-slate-800 text-white',
    here: 'border-2 border-white bg-slate-800 text-white'
};
const STAMP_ICON = { auto: Sparkles, manual: Pencil, here: Check };
export const Stamp = ({ kind, className = '' }) => {
    const Icon = STAMP_ICON[kind];
    return (
        <span aria-hidden="true" data-jp-stamp={kind} className={`flex items-center justify-center rounded-full ${STAMP[kind]} ${className}`}>
            <Icon className="w-[62%] h-[62%]" />
        </span>
    );
};

// 樹狀圖上「放了記憶體的幣」的臉：頭像＋右上章，用 HTML 疊在 SVG 上（頭像要能處理載入失敗，章要用圖示元件）。
// 位置與寬度（百分比）由樹狀圖算好用 style 傳進來；元件自己是 inline-size 容器，裡面的大小都用 cqi（容器寬度的 1%），
// 所以手機（幣約 65px）到電腦版（約 110px）都等比縮放，不必猜像素。底板（格子色淡底＋實線邊）畫在 SVG 裡，這裡只放頭像與章。
// 沒有頭像（檔案不存在或載入失敗）時是格子色的圓加「Cost N」：目前 4 隻（E-038～E-041）。
export const TreeCoinFace = ({ memory, manual, costText, style }) => {
    const src = iconUrl(memory.no);
    const [failed, setFailed] = useState(false);
    useEffect(() => { setFailed(false); }, [src]);
    return (
        <span aria-hidden="true" data-jpt-face={memory.no} data-jpt-face-kind={manual ? 'manual' : 'auto'} style={style}
            className="absolute aspect-square -translate-x-1/2 -translate-y-1/2 pointer-events-none [container-type:inline-size]">
            <span className="absolute inset-[7%] flex items-center justify-center">
                {src && !failed
                    ? <img src={src} alt="" width="288" height="288" decoding="async" draggable="false" data-jpt-face-img={memory.no} onError={() => setFailed(true)} className="w-full h-full object-contain" />
                    : <span data-jpt-face-fallback="true" className={`flex w-full h-full items-center justify-center rounded-full border-2 px-[6%] text-center font-black leading-tight text-[clamp(0.6875rem,17cqi,1.125rem)] ${COLOR_STYLES[memory.color]}`}>{costText}</span>}
            </span>
            <Stamp kind={manual ? 'manual' : 'auto'} className="absolute -right-[3%] -top-[3%] w-[34cqi] h-[34cqi]" />
        </span>
    );
};
