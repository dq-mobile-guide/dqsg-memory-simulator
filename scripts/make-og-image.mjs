// 重新產生社群分享預覽圖 og-image.jpg（1200×630）：左邊標題文字，右邊是目前介面（日文、簡潔模式、已選一個特殊效果）的螢幕截圖。
//
//   npm run build && node scripts/make-og-image.mjs
//
// 截圖使用建置後的 index.html、tests/fixture.csv（資料快照）與 memory-icons/（與瀏覽器測試相同的離線環境），
// 介面改版後重新執行即可更新預覽圖。需要 playwright 的 Chromium。
import fs from 'node:fs';
import { newPage, browser, ROOT } from '../tests/harness.mjs';

const SHOT = { width: 1100, height: 823 };       // 右側畫面的截圖大小（比例要和下面的畫框一致）
const { page, errors } = await newPage(SHOT, { locale: 'ja-JP', dpr: 2 });

// 選一個特殊效果，讓截圖裡看得到「符合條件」的標示
await page.click('button[aria-controls="effects-panel"]');
await page.locator('#effects-panel input').first().fill('物理');
await page.waitForTimeout(250);
await page.locator('#effects-panel button').filter({ hasText: /炎属性物理ダメージ/ }).first().click();
await page.getByRole('button', { name: /完了|完成/ }).click();
await page.waitForTimeout(1200);
await page.evaluate(() => window.scrollTo(0, 0));
const png = await page.screenshot({ clip: { x: 0, y: 0, ...SHOT } });
if (errors.length) throw new Error('頁面有錯誤：' + errors.join(' | '));
await page.context().close();

const html = `<!doctype html><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; }
  body { width: 1200px; height: 630px; overflow: hidden; position: relative; color: #fff;
         font-family: 'Noto Sans CJK JP', 'Noto Sans JP', 'Hiragino Sans', sans-serif;
         background: linear-gradient(135deg, #1d4ed8 0%, #3730a3 100%); }
  .pill { position: absolute; left: 66px; top: 120px; padding: 12px 30px; border-radius: 999px; font-size: 26px; font-weight: 700;
          letter-spacing: .14em; background: rgba(255,255,255,.14); border: 2px solid rgba(255,255,255,.45); }
  h1 { position: absolute; left: 66px; top: 190px; font-size: 66px; line-height: 1.12; font-weight: 900; letter-spacing: .01em; }
  .sub { position: absolute; left: 66px; top: 360px; font-size: 34px; font-weight: 700; color: rgba(255,255,255,.88); }
  .desc { position: absolute; left: 66px; top: 432px; font-size: 25px; line-height: 1.6; font-weight: 500; color: rgba(255,255,255,.82); }
  .frame { position: absolute; left: 566px; top: 88px; width: 600px; height: 454px; padding: 10px; border-radius: 26px; background: #fff;
           box-shadow: 0 24px 60px rgba(15, 23, 42, .45); }
  .frame img { width: 580px; height: 434px; display: block; border-radius: 17px; object-fit: cover; object-position: top left; }
</style>
<div class="pill">DQSG</div>
<h1>メモリ編成<br>シミュレーター</h1>
<div class="sub">記憶體編成模擬器</div>
<div class="desc">職業・コスト・特殊効果から<br>最適な編成を自動計算</div>
<div class="frame"><img src="data:image/png;base64,${png.toString('base64')}"></div>`;

const out = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await out.setContent(html);
await out.waitForTimeout(400);
const jpg = await out.screenshot({ type: 'jpeg', quality: 88 });
fs.writeFileSync(ROOT + 'og-image.jpg', jpg);
console.log(`og-image.jpg ${(jpg.length / 1024).toFixed(0)} KB`);
await browser.close();
