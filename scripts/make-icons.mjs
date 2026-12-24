// 產生網站圖示（favicon、PWA 圖示、apple-touch-icon）。圖案是通用的四色圓盤＋星號，不使用遊戲內的任何美術。
//
//   node scripts/make-icons.mjs        # 輸出到 app-icons/（需要 playwright 的 Chromium；npx playwright install chromium）
//
// 輸出：
//   favicon.svg             瀏覽器分頁圖示（SVG，圓角）
//   favicon-32.png          不支援 SVG 圖示的瀏覽器用
//   icon-192.png / icon-512.png        PWA 圖示（圓角，四角透明）
//   icon-maskable-512.png   PWA「可遮罩」圖示（滿版背景，內容都在中央 80% 安全區內）
//   apple-touch-icon.png    iOS 主畫面圖示 180×180（滿版、不透明；iOS 會自己裁圓角）
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'app-icons');
fs.mkdirSync(OUT, { recursive: true });

// 五角星（中心 cx,cy；外半徑 R、內半徑 r）
const star = (cx, cy, R, r) => Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? r : R;
    return `${(cx + rad * Math.cos(a)).toFixed(1)},${(cy + rad * Math.sin(a)).toFixed(1)}`;
}).join(' ');

const svg = ({ rx }) => {
    const discs = [
        [176, 176, '#ef4444', '#fca5a5'], [336, 176, '#facc15', '#fef08a'],
        [176, 336, '#22c55e', '#86efac'], [336, 336, '#38bdf8', '#bae6fd']
    ];
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1d4ed8"/><stop offset="1" stop-color="#3730a3"/></linearGradient>
  </defs>
  <rect width="512" height="512" rx="${rx}" fill="url(#bg)"/>
${discs.map(([x, y, fill, hi]) => `  <circle cx="${x}" cy="${y}" r="72" fill="${fill}" stroke="#fff" stroke-width="14"/>
  <ellipse cx="${x - 20}" cy="${y - 26}" rx="26" ry="14" fill="${hi}" opacity=".75" transform="rotate(-30 ${x - 20} ${y - 26})"/>`).join('\n')}
  <polygon points="${star(256, 256, 30, 13)}" fill="#fff" stroke="#fde047" stroke-width="5" stroke-linejoin="round"/>
</svg>
`;
};

fs.writeFileSync(path.join(OUT, 'favicon.svg'), svg({ rx: 112 }));

const browser = await chromium.launch();
const render = async (rx, size, file) => {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg({ rx })}`);
    await page.screenshot({ path: path.join(OUT, file), omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
    await page.close();
    console.log(file, `${size}×${size}`);
};
await render(112, 32, 'favicon-32.png');
await render(112, 192, 'icon-192.png');
await render(112, 512, 'icon-512.png');
await render(0, 512, 'icon-maskable-512.png');
await render(0, 180, 'apple-touch-icon.png');
await browser.close();
