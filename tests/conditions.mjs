// 手機／平板的條件抽屜：凍結列的「條件」鈕開啟；已開著就按它的關閉鈕（桌面的條件面板固定在左欄，不用呼叫）。
// 舊版是點頂端的「修改條件」摘要列來展開、再點一次收合；現在改成抽屜，測試用這個函式維持「開／關切換」的寫法。
export const toggleConditions = async (page) => {
    const sheet = page.locator('[role="dialog"]#settings-panel');
    if (await sheet.count() > 0) await sheet.locator('[data-sheet-close]').click();
    else await page.locator('[data-open-conditions]').click();
};
