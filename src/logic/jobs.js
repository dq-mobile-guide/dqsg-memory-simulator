// 職業（格子配置、推薦排序）、排序基準選項，以及依等級換算 Cost 的規則。

export const JOB_CATEGORIES = [
    {
        category: '基本職',
        jobs: [
        { name: '戰士', slots: ['彩色', '黃色', '黃色'], recommendedSort: 'comprehensive' },
        { name: '魔法使', slots: ['彩色', '紫色', '紫色'], recommendedSort: 'comprehensive' },
        { name: '僧侶', slots: ['彩色', '綠色', '綠色'], recommendedSort: 'heal' },
        { name: '武術家', slots: ['彩色', '紅色', '紅色'], recommendedSort: 'comprehensive' },
        { name: '盜賊', slots: ['彩色', '藍色', '藍色'], recommendedSort: 'comprehensive' }
        ]
    },
    {
        category: '上級職',
        jobs: [
        { name: '聖騎士', slots: ['彩色', '黃色/綠色', '黃色/綠色', '黃色/綠色'], recommendedSort: 'comprehensive' },
        { name: '賢者', slots: ['彩色', '紫色/綠色', '紫色/綠色', '紫色/綠色'], recommendedSort: 'comprehensive' },
        { name: '遊俠', slots: ['彩色', '紅色/藍色', '紅色/藍色', '紅色/藍色'], recommendedSort: 'comprehensive' },
        { name: '戰鬥大師', slots: ['彩色', '紅色/黃色', '紅色/黃色', '紅色/黃色'], recommendedSort: 'comprehensive' }
        ]
    }
];

export const PHYSICAL_JOBS = ['戰士', '盜賊', '武術家', '聖騎士', '遊俠', '戰鬥大師'];

export const SORT_OPTIONS = [
    { value: 'comprehensive' }, { value: 'atk_matk' }, { value: 'atk' }, { value: 'matk' }, { value: 'atk_dex' },
    { value: 'heal' }, { value: 'def' }, { value: 'mdef' }, { value: 'dex' }, { value: 'hp' }
];

// 等級上限依職業類別：上級職開放到 60、基本職維持 55（使用者 2026-12-31）
export const maxLevelOf = (isAdvanced) => isAdvanced ? 60 : 55;

// 本機紀錄與備份接受的最高等級（不分職業）
export const MAX_SAVED_LEVEL = maxLevelOf(true);

// 沒有本機紀錄、或按重置設定時的等級
export const DEFAULT_LEVEL = 60;

// 畫面與計算實際用的等級。存下來的值不跟著改，上級職選的 56～60 切到基本職再切回來才不會遺失
export const effectiveLevel = (level, isAdvanced) => Math.max(1, Math.min(maxLevelOf(isAdvanced), level));

// 選單用：由高到低
export const levelChoices = (isAdvanced) => Array.from({ length: maxLevelOf(isAdvanced) }, (_, i) => maxLevelOf(isAdvanced) - i);

export const calculateCostByLevel = (level, isAdvanced) => {
    const lv = effectiveLevel(level, isAdvanced);
    if (!isAdvanced) return lv * 5 + 5;
    const diff = lv - 1;
    const pairs = Math.floor(diff / 2);
    const remainder = diff % 2;
    return 150 + (pairs * 9) + (remainder * 4);
};

export const isJobAdvanced = (jobName) => {
    const advancedCategory = JOB_CATEGORIES.find(c => c.category === '上級職');
    return advancedCategory ? advancedCategory.jobs.some(j => j.name === jobName) : false;
};

export const DEFAULT_JOB = JOB_CATEGORIES.flatMap(c => c.jobs).find(j => j.name === '聖騎士') || JOB_CATEGORIES[0].jobs[0];
