// === CSV 處理工具 ===
export const parseCSV = (str) => {
    const arr = [];
    let quote = false;
    let row = 0, col = 0;
    for (let c = 0; c < str.length; c++) {
        let cc = str[c], nc = str[c+1];
        arr[row] = arr[row] || [];
        arr[row][col] = arr[row][col] || '';

        if (cc === '"' && quote && nc === '"') { arr[row][col] += cc; ++c; continue; }
        if (cc === '"') { quote = !quote; continue; }
        if (cc === ',' && !quote) { ++col; continue; }
        if (cc === '\r' && nc === '\n' && !quote) { ++row; col = 0; ++c; continue; }
        if (cc === '\n' && !quote) { ++row; col = 0; continue; }
        if (cc === '\r' && !quote) { ++row; col = 0; continue; }
        arr[row][col] += cc;
    }
    // 略過全空白的列，但保留每筆記錄在試算表裡的列號（標題為第 1 列），資料異常時才能指出是哪一列
    const records = [];
    arr.forEach((r, i) => {
        if (r && r.some(cell => cell && cell.trim() !== '')) {
            r.sheetRow = i + 1;
            records.push(r);
        }
    });
    return records;
};

// 欄位定義。aliases 是可接受的欄名（不分大小寫），label 是顯示在異常訊息裡的名稱。
// 必要欄位缺少時整份資料視為讀取失敗；能力值欄位缺少時該項以 0 計並提醒。
export const CSV_FIELDS = {
    name:    { label: 'Name',   aliases: ['name', '名稱', '名字', '日文名稱'], required: true },
    cName:   { label: 'C_Name', aliases: ['c_name', 'cname', '中文名稱', '中譯'] },
    color:   { label: 'Color',  aliases: ['顏色', 'color', '屬性'], required: true },
    cost:    { label: 'Cost',   aliases: ['cost', '花費'], required: true },
    hp:      { label: 'HP',     aliases: ['hp', '血量'], stat: true },
    atk:     { label: 'ATK',    aliases: ['攻擊力', 'atk', '攻擊'], stat: true },
    matk:    { label: 'M_ATK',  aliases: ['攻擊魔力', 'm_atk', 'matk', '魔攻'], stat: true },
    heal:    { label: 'HEAL',   aliases: ['回復魔力', 'heal', '回復', '回血'], stat: true },
    def:     { label: 'DEF',    aliases: ['守備力', 'def', '防禦'], stat: true },
    mdef:    { label: 'M_DEF',  aliases: ['魔法守備力', 'm_def', 'mdef', '魔防'], stat: true },
    dex:     { label: 'DEX',    aliases: ['靈巧', 'dex', '速度'], stat: true },
    effects: { label: 'Extra',  aliases: ['特殊效果', 'extra', 'effects', '效果', '特性'] }
};

export const STAT_FIELDS = Object.keys(CSV_FIELDS).filter(f => CSV_FIELDS[f].stat);

// 「No」欄只用來對應頭像檔名（memory-icons/<No>.webp），缺少時不影響任何計算
export const NO_ALIASES = ['no', 'no.', '編號', '圖鑑編號'];

// 「數量上限」欄：這隻記憶體最多能持有幾張（持有頁用）。空白＝預設 3 張；其他必須是 1～99 的整數，
// 不合法的值（0、小數、文字…）一律當成預設並在資料檢查裡提醒。不影響任何計算，也不會被當成篩選用的新增欄位。
export const LIMIT_ALIASES = ['數量上限', '数量上限', 'limit', 'max_qty', 'qty_limit', '持有上限', '所持上限', '上限'];
export const DEFAULT_LIMIT = 3;
export const MAX_LIMIT = 99;
// 這隻記憶體的持有上限（memory.limit 只有在和預設不同時才會存在）
export const limitOf = (m) => (m && Number.isInteger(m.limit) && m.limit >= 1 && m.limit <= MAX_LIMIT ? m.limit : DEFAULT_LIMIT);

export const sanitizeNo = (raw) => {
    const v = String(raw == null ? '' : raw).trim();
    return /^[A-Za-z0-9-]{1,16}$/.test(v) ? v : '';
};

// 同一格的多個特殊效果可用 , ， 、 ; ； 或換行分開
export const EFFECT_SEPARATOR = /[,，、;；\r\n]+/;

// 找出每個欄位在標題列的位置。
// 第一輪只認欄名與別名完全相同；第二輪才容許「欄名包含別名」，而且不能借走已經屬於其他欄位的欄
// （例如沒有 ATK 欄時，不可以把 M_ATK 當成 ATK 讀進來）。
export const resolveCSVColumns = (headers) => {
    const index = {};
    const fuzzy = [];
    const taken = new Set();
    const knownAliases = new Set();
    Object.values(CSV_FIELDS).forEach(def => def.aliases.forEach(a => knownAliases.add(a.toLowerCase())));
    NO_ALIASES.forEach(a => knownAliases.add(a));
    LIMIT_ALIASES.forEach(a => knownAliases.add(a));
    for (const [field, def] of Object.entries(CSV_FIELDS)) {
        index[field] = -1;
        for (const alias of def.aliases) {
            const i = headers.indexOf(alias.toLowerCase());
            if (i !== -1) { index[field] = i; taken.add(i); break; }
        }
    }
    for (const [field, def] of Object.entries(CSV_FIELDS)) {
        if (index[field] !== -1) continue;
        search: for (const alias of def.aliases) {
            const key = alias.toLowerCase();
            for (let i = 0; i < headers.length; i++) {
                if (taken.has(i) || knownAliases.has(headers[i]) || !headers[i].includes(key)) continue;
                index[field] = i; taken.add(i);
                fuzzy.push({ field, col: i });
                break search;
            }
        }
    }
    return { index, fuzzy };
};

// 數值儲存格：空白代表「沒填」，其餘必須是單純的數字（容許全形數字與千分位逗號）。
// 格式不對回傳 null，不再把「55~60」「12pt」這類內容悄悄讀成別的數字。
export const parseNumberCell = (raw) => {
    const text = String(raw == null ? '' : raw).trim()
        .replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
        .replace(/[,\s]/g, '');
    if (text === '') return { blank: true, value: 0 };
    return /^[+-]?\d+(\.\d+)?$/.test(text) ? { blank: false, value: Number(text) } : null;
};

// 回傳 null 表示空白或認不得的顏色（以前一律當成「彩色」，會悄悄混進彩色格的計算）
export const normalizeColor = (rawColor) => {
    const c = String(rawColor == null ? '' : rawColor).trim().toLowerCase();
    if (!c) return null;
    if (c.includes('彩') || c.includes('虹') || c.includes('rainbow')) return '彩色';
    if (c.includes('紅') || c.includes('赤') || c.includes('red')) return '紅色';
    if (c.includes('綠') || c.includes('緑') || c.includes('green')) return '綠色';
    if (c.includes('藍') || c.includes('青') || c.includes('blue')) return '藍色';
    if (c.includes('紫') || c.includes('purple')) return '紫色';
    if (c.includes('黃') || c.includes('黄') || c.includes('yellow')) return '黃色';
    return null;
};

// 把 CSV 轉成記憶體清單，同時檢查資料。回傳 { memories, issues }。
//   issues[].level：'warn'（需要處理，會顯示在狀態列）或 'info'（只在主控台提示）
//   issues[].action：'skipped'（該列不參與計算）或 'zero'（保留，空白的能力值以 0 計）
// 必要欄位（Name、Color、Cost）找不到，或完全沒有能力值欄位時直接丟出錯誤，由呼叫端改用快取或備用資料。
export const buildMemoriesFromCSV = (csvArray) => {
    if (csvArray.length < 2) throw new Error('CSV 沒有資料列');
    const rawHeaders = csvArray[0].map(h => h ? h.replace(/^\uFEFF/, '').trim() : '');
    const headers = rawHeaders.map(h => h.toLowerCase());
    const { index, fuzzy } = resolveCSVColumns(headers);
    const fields = Object.keys(CSV_FIELDS);
    const missing = fields.filter(f => index[f] === -1);

    const missingRequired = missing.filter(f => CSV_FIELDS[f].required);
    if (missingRequired.length) throw new Error(`缺少必要欄位：${missingRequired.map(f => CSV_FIELDS[f].label).join('、')}`);
    if (STAT_FIELDS.every(f => index[f] === -1)) throw new Error('找不到任何能力值欄位');

    const noCol = headers.findIndex(h => NO_ALIASES.includes(h));
    const limitCol = headers.findIndex(h => LIMIT_ALIASES.includes(h));
    // 不認得的欄位（日後新增的「系統」「稀有度」之類）不影響計算，原樣收進 memory.extra，持有記憶體頁的詳細資料與篩選會自動用到
    const mappedCols = new Set([...Object.values(index), noCol, limitCol]);
    const extraCols = rawHeaders.map((h, i) => ({ h, i })).filter(({ h, i }) => h !== '' && h.length <= 30 && !mappedCols.has(i));

    const issues = [];
    fuzzy.forEach(({ field, col }) => issues.push({
        level: 'info', kind: 'column',
        reason: `找不到欄位「${CSV_FIELDS[field].label}」，改用欄名含有它的「${rawHeaders[col]}」欄`
    }));
    missing.filter(f => CSV_FIELDS[f].stat || f === 'effects').forEach(f => issues.push({
        level: 'warn', kind: 'column',
        reason: `找不到欄位「${CSV_FIELDS[f].label}」，${CSV_FIELDS[f].stat ? '所有記憶體的這項能力都以 0 計' : '所有記憶體都視為沒有特殊效果'}`
    }));

    const memories = [];
    csvArray.slice(1).forEach((row, i) => {
        const get = (field) => (index[field] === -1 || row[index[field]] == null) ? '' : String(row[index[field]]).trim();
        // 只有 No 之類的編號、其餘全空白的列是預留位置，不算異常
        if (fields.every(f => get(f) === '')) return;

        const sheetRow = row.sheetRow || (i + 2);
        const name = get('name');
        const label = name || get('cName') || `第 ${sheetRow} 列`;
        const report = (reason, action) => issues.push({ level: 'warn', kind: 'row', sheetRow, label, reason, action });
        const skip = (reason) => report(reason, 'skipped');

        if (!name) return skip('名稱空白');

        const cost = parseNumberCell(get('cost'));
        if (cost === null) return skip(`Cost 不是有效數字（「${get('cost')}」）`);
        if (cost.blank) return skip('Cost 空白');
        if (cost.value <= 0) return skip(`Cost 必須大於 0（目前是 ${cost.value}）`);

        const color = normalizeColor(get('color'));
        if (!color) return skip(get('color') === '' ? '顏色空白' : `顏色無法辨識（「${get('color')}」）`);

        const stats = {};
        const blanks = [];
        for (const f of STAT_FIELDS) {
            if (index[f] === -1) { stats[f] = 0; continue; } // 整欄缺少已在欄位層級提醒
            const n = parseNumberCell(get(f));
            if (n === null) return skip(`${CSV_FIELDS[f].label} 不是有效數字（「${get(f)}」）`);
            if (n.blank) blanks.push(CSV_FIELDS[f].label);
            stats[f] = n.value;
        }
        if (blanks.length) report(`${blanks.join('、')} 空白，以 0 計`, 'zero');

        // 數量上限：空白或沒有這一欄＝預設；有填但不合法＝預設並提醒（不略過這一列）
        let limit = DEFAULT_LIMIT;
        if (limitCol !== -1) {
            const rawLimit = row[limitCol] == null ? '' : String(row[limitCol]).trim();
            const n = parseNumberCell(rawLimit);
            if (n !== null && !n.blank && Number.isInteger(n.value) && n.value >= 1 && n.value <= MAX_LIMIT) limit = n.value;
            else if (rawLimit !== '') report(`數量上限必須是 1～${MAX_LIMIT} 的整數（「${rawLimit}」），以預設 ${DEFAULT_LIMIT} 張計`, 'default');
        }

        const rawEffects = get('effects');
        const extra = {};
        extraCols.forEach(({ h, i }) => { const v = row[i] == null ? '' : String(row[i]).trim(); if (v !== '') extra[h] = v.slice(0, 80); });
        memories.push({
            id: i + 1,
            no: noCol === -1 ? '' : sanitizeNo(row[noCol]),
            jpName: name,
            cName: get('cName'),
            color: color,
            cost: cost.value,
            hp: stats.hp,
            atk: stats.atk,
            matk: stats.matk,
            heal: stats.heal,
            def: stats.def,
            mdef: stats.mdef,
            dex: stats.dex,
            effects: rawEffects ? rawEffects.split(EFFECT_SEPARATOR).map(x => x.trim()).filter(Boolean) : [],
            ...(limit !== DEFAULT_LIMIT ? { limit } : {}),
            ...(Object.keys(extra).length > 0 ? { extra } : {})
        });
    });
    return { memories, issues };
};

// 把資料檢查的結果列在瀏覽器主控台，方便對照試算表修正
export const reportDataIssues = (issues) => {
    const warns = issues.filter(x => x.level === 'warn');
    if (warns.length) {
        const lines = warns.map(x => x.kind === 'row'
            ? `  第 ${x.sheetRow} 列「${x.label}」：${x.reason}${x.action === 'skipped' ? '（已略過，不參與計算）' : ''}`
            : `  欄位：${x.reason}`);
        console.warn(`[資料檢查] 試算表有 ${warns.length} 項異常：\n${lines.join('\n')}`);
    }
    issues.filter(x => x.level === 'info').forEach(x => console.info(`[資料檢查] ${x.reason}`));
};
