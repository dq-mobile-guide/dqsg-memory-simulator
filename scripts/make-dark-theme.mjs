// 產生 src/styles.css 裡的「深色色票」。用法：node scripts/make-dark-theme.mjs
//
// 為什麼要有這支：深色模式靠「把 Tailwind 的色票變數整組換掉」，元件的 class（bg-slate-100、text-blue-800…）完全不用改。
// 其他顏色（blue、emerald、red…）把色階反轉（50↔950、100↔900…），「淺底＋深字」會自動變成「深底＋淺字」，對比比例不變；
// 灰藍（slate）因為小字對比要夠，另外手調（下面的 SLATE_DARK）。
// 色票要寫兩份：一份在 @media (prefers-color-scheme: dark)（系統是深色、使用者沒指定淺色），
// 一份在 :root[data-theme="dark"]（使用者在設定頁指定深色）。內容必須一模一樣，所以由這支一次改寫兩處，
// 不要手改 styles.css 裡 DARK-TOKENS:BEGIN／END 之間的內容。
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const STYLES = new URL('../src/styles.css', import.meta.url);
const themeCss = fs.readFileSync(require.resolve('tailwindcss/theme.css'), 'utf8');

const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const FAMILIES = ['blue', 'emerald', 'red', 'amber', 'indigo', 'purple', 'teal', 'yellow', 'orange', 'green', 'violet', 'sky', 'rose', 'pink'];
const SLATE_DARK = { 50: '#0f1529', 100: '#151c36', 200: '#212a47', 300: '#323d62', 400: '#6f7b9a', 500: '#8d98b6', 600: '#a9b3cd', 700: '#c3cbe0', 800: '#dde2ef', 900: '#eef1f8', 950: '#f8f9fc' };
const GOLD_DARK = { 50: '#3a2800', 200: '#6f4d00', 300: '#a87500', 400: '#f0b323', 500: '#f6cf5d', 700: '#fbe7a6' };
const CARD_DARK = '#1b2340'; // 白色卡片在深色下的底色（比頁面底 slate-100 亮一點，才有層次）

const lines = [];
for (const s of STEPS) lines.push(`--color-slate-${s}: ${SLATE_DARK[s]};`);
for (const f of FAMILIES) {
    for (const s of STEPS) {
        const m = themeCss.match(new RegExp(`--color-${f}-${STEPS[STEPS.length - 1 - STEPS.indexOf(s)]}:\\s*([^;]+);`));
        if (!m) throw new Error(`Tailwind 預設色票找不到 ${f}-${s}`);
        lines.push(`--color-${f}-${s}: ${m[1].trim()};`);
    }
}
for (const [s, v] of Object.entries(GOLD_DARK)) lines.push(`--color-gold-${s}: ${v};`);
lines.push('--color-atk: oklch(87.9% 0.169 91.605);');   // 「攻」數值色：深色版維持原本的亮黃（＝反轉後的 amber-700）
lines.push(`--color-white: ${CARD_DARK};`, '--color-gray-200: var(--color-slate-200);');

const css = fs.readFileSync(STYLES, 'utf8');
const re = /(\/\* DARK-TOKENS:BEGIN \*\/)[\s\S]*?(\/\* DARK-TOKENS:END \*\/)/g;
const count = (css.match(re) || []).length;
if (count !== 2) throw new Error(`styles.css 裡應該有 2 組 DARK-TOKENS 標記，實際 ${count}`);
const body = '\n        ' + lines.join('\n        ') + '\n        ';
fs.writeFileSync(STYLES, css.replace(re, (_, a, b) => `${a}${body}${b}`));
console.log(`已改寫 ${count} 處深色色票，每處 ${lines.length} 個變數`);
