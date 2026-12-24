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

export const calculateCostByLevel = (level, isAdvanced) => {
    const lv = Math.max(1, Math.min(55, level));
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
