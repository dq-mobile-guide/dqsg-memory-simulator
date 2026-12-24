// 網頁預設職業是聖騎士（4 格）。舊測試是以戰士（3 格）寫的，載入後先切到戰士再測。
// 設定面板的職業選擇是「基本職／上級職」分頁＋該類別的職業（共用元件，data-job-picker="set"）：職業不在目前分頁時，先切到另一個分頁。
import { toggleConditions } from './conditions.mjs';
const JA = { '戰士': '戦士', '聖騎士': 'パラディン' };

const jobButton = async (page, name) => {
    const picker = page.locator('[data-job-picker="set"]');
    const btn = picker.getByRole('button', { name, exact: true });
    if (await btn.count() === 0) {
        const tabs = picker.getByRole('tab');
        for (let i = 0; i < await tabs.count(); i++) {
            if ((await tabs.nth(i).getAttribute('aria-selected')) !== 'true') { await tabs.nth(i).click(); break; }
        }
    }
    return btn;
};
export const clickJob = async (page, name) => { await (await jobButton(page, name)).click(); };
export const jobPressed = async (page, name) => (await jobButton(page, name)).getAttribute('aria-pressed');

export const switchJob = async (page, viewport, locale, job = '戰士') => {
    const name = (locale || '').startsWith('ja') ? (JA[job] || job) : job;
    const phone = viewport.width < 1024;
    if (phone) { await toggleConditions(page); await page.waitForTimeout(900); }
    await clickJob(page, name);
    await page.waitForTimeout(500);
    if (phone) { await toggleConditions(page); await page.waitForTimeout(400); }
};
