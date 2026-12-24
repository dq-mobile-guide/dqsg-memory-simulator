import { newPage, browser, SHOTS } from './harness.mjs';
for (const w of [360, 390]) {
  const { page } = await newPage({ width: w, height: 800 }, { dpr: 2 });
  await page.waitForTimeout(500);
  const bar = page.locator('[data-ref-bar]');
  await bar.scrollIntoViewIfNeeded();
  await page.screenshot({ path: SHOTS + `_bar_${w}.png`, clip: { ...(await bar.boundingBox()), height: 140 } });
  console.log(w, JSON.stringify(await bar.boundingBox()));
}
await browser.close();
