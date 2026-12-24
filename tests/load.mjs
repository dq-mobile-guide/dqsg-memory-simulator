// 純邏輯模組（CSV 處理、效果解析、演算法）直接在 Node 載入，不含 React、不碰 DOM。
import fs from 'node:fs';
import * as jobs from '../src/logic/jobs.js';
import * as csv from '../src/logic/csv.js';
import * as effects from '../src/logic/effects.js';
import * as solver from '../src/logic/solver.js';
import * as effectKinds from '../src/logic/effect-kinds.js';
import * as effectCatalog from '../src/logic/effect-catalog.js';

export const L = { ...jobs, ...csv, ...effects, ...solver, ...effectKinds, ...effectCatalog };
export const realMemories = () => {
    const text = fs.readFileSync(new URL('./fixture.csv', import.meta.url), 'utf8');
    const { memories, issues } = L.buildMemoriesFromCSV(L.parseCSV(text));
    return { memories, issues };
};

// 在 CSV 後面補幾列測試資料。依標題列的欄名找位置，不依賴欄位順序，試算表新增欄位時也不必改測試（沒給的欄位留空）。
export const appendRows = (csvText, rows) => {
    const header = L.parseCSV(csvText)[0].map(h => h.trim());
    const cell = (c) => (/[",\n\r]/.test(String(c)) ? '"' + String(c).replace(/"/g, '""') + '"' : String(c));
    const lines = rows.map(r => header.map(h => (r[h] === undefined ? '' : cell(r[h]))).join(','));
    return csvText.replace(/\s*$/, '\n') + lines.join('\n') + '\n';
};
