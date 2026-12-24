// === 職業面板的資料：9 個職業各格的顏色、條件與效果 ===
// 來源：遊戲內職業面板畫面（使用者截圖，2026-12 整理）。
// 遊戲改版、新增職業或條件有變時，這裡和 tests/jobpanel_data.test.mjs 的預期表要一起更新。這個檔案只放資料，比對邏輯在 src/logic/job-panel.js。
//
// 欄位：
//   id      英文代號（之後存本機資料會用到，不要改）
//   name    與 src/logic/jobs.js 的職業名稱一致，用名稱對回編成頁的職業
//   tree    使用哪份樹骨架（見 job-panel-trees.js）：'base'＝基本職五職共用、'advanced'＝上級職四職共用
//   panels[].no       記憶體面板編號（以遊戲內該格詳情彈窗的標題為準；樹上的節點 mN 就是面板 N）
//   panels[].color    這格只收這個顏色的記憶體；鍵與 src/logic/csv.js 的 normalizeColor 相同（黃色／綠色／紅色／藍色／紫色）
//   panels[].conds    條件，全部都要符合，以上／以下含邊界：[能力值鍵, 運算子, 數值]
//                     能力值鍵 cost／hp／atk／matk／heal／def／dex 是記憶體物件的欄位；
//                     system 是試算表的「系統」欄（在 memory.extra 裡，值照試算表字面，例如 '???系'）。
//                     上級職面板 1、2 有四級 Cost 門檻（效果逐級解鎖），全部寫在這裡；整格「符合」以最嚴的一級為準。
//   panels[].effects  效果，遊戲原文（日文）

export const JOB_PANEL_JOBS = [
    {
        id: 'warrior', name: '戰士', tree: 'base',
        panels: [
            { no: 1, color: '黃色', conds: [['cost', '>=', 5]], effects: ['最大HP+9'] },
            { no: 2, color: '黃色', conds: [['cost', '>=', 10]], effects: ['物理耐性+3%'] },
            { no: 3, color: '黃色', conds: [['cost', '>=', 20]], effects: ['呪文耐性+3%'] },
            { no: 4, color: '黃色', conds: [['cost', '>=', 30]], effects: ['ブレス耐性+3%'] },
            { no: 5, color: '黃色', conds: [['cost', '>=', 60], ['system', '=', 'あくま系']], effects: ['物理耐性+3%', '物理ダメージ+5%'] },
            { no: 6, color: '黃色', conds: [['cost', '>=', 80], ['system', '=', '鳥系']], effects: ['物理ダメージ+5%', '必殺技物理ダメージ+5%'] },
            { no: 7, color: '黃色', conds: [['cost', '>=', 10], ['system', '=', '???系']], effects: ['ブレス耐性+3%', '必殺技物理ダメージ+5%'] },
            { no: 8, color: '黃色', conds: [['cost', '>=', 80], ['def', '<=', 100]], effects: ['呪文耐性+3%', '物理ダメージ+5%'] }
        ]
    },
    {
        id: 'mage', name: '魔法使', tree: 'base',
        panels: [
            { no: 1, color: '紫色', conds: [['cost', '>=', 5]], effects: ['こうげき魔力+9'] },
            { no: 2, color: '紫色', conds: [['cost', '>=', 10]], effects: ['物理耐性+3%'] },
            { no: 3, color: '紫色', conds: [['cost', '>=', 20]], effects: ['呪文耐性+3%'] },
            { no: 4, color: '紫色', conds: [['cost', '>=', 30]], effects: ['ブレス耐性+3%'] },
            { no: 5, color: '紫色', conds: [['cost', '>=', 40], ['system', '=', 'スライム系']], effects: ['魔力の暴走率+3%', '呪文ダメージ+5%'] },
            { no: 6, color: '紫色', conds: [['cost', '>=', 65], ['system', '=', '物質系']], effects: ['呪文ダメージ+5%', '必殺技呪文ダメージ+5%'] },
            { no: 7, color: '紫色', conds: [['cost', '>=', 10], ['system', '=', '???系']], effects: ['呪文封じ耐性+3%', '必殺技呪文ダメージ+5%'] },
            { no: 8, color: '紫色', conds: [['cost', '>=', 90], ['matk', '<=', 100]], effects: ['全属性ダメージ+2%', '呪文ダメージ+5%'] }
        ]
    },
    {
        id: 'priest', name: '僧侶', tree: 'base',
        panels: [
            { no: 1, color: '綠色', conds: [['cost', '>=', 5]], effects: ['かいふく魔力+9'] },
            { no: 2, color: '綠色', conds: [['cost', '>=', 10]], effects: ['物理耐性+3%'] },
            { no: 3, color: '綠色', conds: [['cost', '>=', 20]], effects: ['呪文耐性+3%'] },
            { no: 4, color: '綠色', conds: [['cost', '>=', 30]], effects: ['ブレス耐性+3%'] },
            { no: 5, color: '綠色', conds: [['cost', '>=', 60], ['system', '=', 'エレメント系']], effects: ['HP回復効果+5%', '物理ダメージ+5%'] },
            { no: 6, color: '綠色', conds: [['cost', '>=', 70], ['system', '=', '怪人系']], effects: ['呪文ダメージ+5%', '必殺技呪文ダメージ+5%'] },
            { no: 7, color: '綠色', conds: [['cost', '>=', 10], ['system', '=', '???系']], effects: ['物理ダメージ+5%', '必殺技物理ダメージ+5%'] },
            { no: 8, color: '綠色', conds: [['cost', '>=', 80], ['heal', '<=', 85]], effects: ['HP回復効果+5%', '呪文ダメージ+5%'] }
        ]
    },
    {
        id: 'monk', name: '武術家', tree: 'base',
        panels: [
            { no: 1, color: '紅色', conds: [['cost', '>=', 5]], effects: ['ちから+9'] },
            { no: 2, color: '紅色', conds: [['cost', '>=', 10]], effects: ['物理耐性+3%'] },
            { no: 3, color: '紅色', conds: [['cost', '>=', 20]], effects: ['呪文耐性+3%'] },
            { no: 4, color: '紅色', conds: [['cost', '>=', 30]], effects: ['ブレス耐性+3%'] },
            { no: 5, color: '紅色', conds: [['cost', '>=', 70], ['system', '=', '怪人系']], effects: ['会心率+2%', '物理ダメージ+5%'] },
            { no: 6, color: '紅色', conds: [['cost', '>=', 50], ['system', '=', 'あくま系']], effects: ['物理ダメージ+5%', '必殺技物理ダメージ+5%'] },
            { no: 7, color: '紅色', conds: [['cost', '>=', 10], ['system', '=', '???系']], effects: ['物理ダメージ+5%', '必殺技物理ダメージ+5%'] },
            { no: 8, color: '紅色', conds: [['cost', '>=', 80], ['atk', '<=', 90]], effects: ['会心率+2%', '物理ダメージ+5%'] }
        ]
    },
    {
        id: 'thief', name: '盜賊', tree: 'base',
        panels: [
            { no: 1, color: '藍色', conds: [['cost', '>=', 5]], effects: ['きようさ+9'] },
            { no: 2, color: '藍色', conds: [['cost', '>=', 10]], effects: ['物理耐性+3%'] },
            { no: 3, color: '藍色', conds: [['cost', '>=', 20]], effects: ['呪文耐性+3%'] },
            { no: 4, color: '藍色', conds: [['cost', '>=', 30]], effects: ['ブレス耐性+3%'] },
            { no: 5, color: '藍色', conds: [['cost', '>=', 40], ['system', '=', '物質系']], effects: ['全状態異常成功率+3%', '物理ダメージ+5%'] },
            { no: 6, color: '藍色', conds: [['cost', '>=', 60], ['system', '=', 'ゾンビ系']], effects: ['物理ダメージ+5%', '必殺技物理ダメージ+5%'] },
            { no: 7, color: '藍色', conds: [['cost', '>=', 10], ['system', '=', '???系']], effects: ['通常攻撃の速度+3%', '必殺技物理ダメージ+5%'] },
            { no: 8, color: '藍色', conds: [['cost', '>=', 80], ['dex', '<=', 65]], effects: ['通常攻撃の速度+3%', '物理ダメージ+5%'] }
        ]
    },
    {
        id: 'paladin', name: '聖騎士', tree: 'advanced',
        panels: [
            { no: 1, color: '黃色', conds: [['cost', '>=', 10], ['cost', '>=', 30], ['cost', '>=', 50], ['cost', '>=', 70]], effects: ['最大HP+9', '物理ダメージ+5%', 'ちから+9', '必殺技物理ダメージ+5%'] },
            { no: 2, color: '綠色', conds: [['cost', '>=', 10], ['cost', '>=', 30], ['cost', '>=', 50], ['cost', '>=', 70]], effects: ['みのまもり+9', '物理ダメージ+5%', '呪文しゅび力+9', '必殺技物理ダメージ+5%'] },
            { no: 3, color: '黃色', conds: [['system', '=', '???系'], ['def', '<=', 8]], effects: ['最大HP+9', '物理ダメージ+3%'] },
            { no: 4, color: '綠色', conds: [['system', '=', '???系'], ['hp', '<=', 8]], effects: ['みのまもり+9', '必殺技物理ダメージ+3%'] },
            { no: 5, color: '黃色', conds: [['cost', '<=', 60], ['atk', '>=', 30], ['system', '=', 'あくま系']], effects: ['呪文しゅび力+9', '呪文耐性+3%', '必殺技物理ダメージ+3%'] },
            { no: 6, color: '黃色', conds: [['cost', '>=', 25], ['system', '=', '鳥系'], ['cost', '<=', 30]], effects: ['最大HP+9', 'ブレス耐性+3%', '物理ダメージ+3%'] },
            { no: 7, color: '綠色', conds: [['cost', '>=', 65], ['heal', '<=', 60], ['system', '=', 'エレメント系']], effects: ['みのまもり+9', '物理ダメージ+3%', '必殺技物理ダメージ+3%'] },
            { no: 8, color: '綠色', conds: [['cost', '>=', 60], ['cost', '<=', 65], ['system', '=', '鳥系']], effects: ['ちから+9', '物理耐性+3%', '物理ダメージ+3%'] },
            { no: 9, color: '綠色', conds: [['def', '>=', 12], ['heal', '<=', 40], ['system', '=', '???系'], ['cost', '<=', 15]], effects: ['呪文しゅび力+9', '必殺技物理ダメージ+3%', '全属性耐性+3%', '物理ダメージ+5%'] },
            { no: 10, color: '黃色', conds: [['def', '>=', 12], ['atk', '<=', 40], ['system', '=', '???系'], ['cost', '<=', 15]], effects: ['ちから+9', '物理ダメージ+3%', '物理ダメージ+3%', '必殺技物理ダメージ+5%'] }
        ]
    },
    {
        id: 'sage', name: '賢者', tree: 'advanced',
        panels: [
            { no: 1, color: '綠色', conds: [['cost', '>=', 10], ['cost', '>=', 30], ['cost', '>=', 50], ['cost', '>=', 70]], effects: ['かいふく魔力+9', '呪文ダメージ+5%', '呪文しゅび力+9', '必殺技呪文ダメージ+5%'] },
            { no: 2, color: '紫色', conds: [['cost', '>=', 10], ['cost', '>=', 30], ['cost', '>=', 50], ['cost', '>=', 70]], effects: ['こうげき魔力+9', '呪文ダメージ+5%', 'みのまもり+9', '必殺技呪文ダメージ+5%'] },
            { no: 3, color: '綠色', conds: [['system', '=', '???系'], ['hp', '<=', 8]], effects: ['こうげき魔力+9', '呪文ダメージ+4%'] },
            { no: 4, color: '紫色', conds: [['system', '=', '???系'], ['matk', '<=', 8]], effects: ['かいふく魔力+9', '呪文ダメージ+4%'] },
            { no: 5, color: '紫色', conds: [['cost', '>=', 45], ['heal', '>=', 60], ['cost', '<=', 50]], effects: ['呪文しゅび力+9', '呪文耐性+3%', '必殺技呪文ダメージ+4%'] },
            { no: 6, color: '綠色', conds: [['heal', '>=', 25], ['cost', '<=', 50], ['system', '=', 'あくま系']], effects: ['こうげき魔力+9', 'ブレス耐性+3%', '呪文ダメージ+4%'] },
            { no: 7, color: '紫色', conds: [['cost', '>=', 50], ['matk', '>=', 50], ['system', '=', 'スライム系']], effects: ['かいふく魔力+9', 'HP回復効果+5%', '必殺技呪文ダメージ+4%'] },
            { no: 8, color: '綠色', conds: [['cost', '>=', 65], ['heal', '>=', 55], ['cost', '<=', 70]], effects: ['こうげき魔力+9', '物理耐性+3%', '呪文ダメージ+4%'] },
            { no: 9, color: '紫色', conds: [['matk', '>=', 12], ['heal', '<=', 40], ['system', '=', '???系'], ['cost', '<=', 15]], effects: ['こうげき魔力+9', '魔力の暴走率+3%', '必殺技呪文ダメージ+4%', '呪文ダメージ+6%'] },
            { no: 10, color: '綠色', conds: [['matk', '>=', 12], ['heal', '<=', 40], ['system', '=', '???系'], ['cost', '<=', 15]], effects: ['みのまもり+9', '全属性ダメージ+3%', '呪文ダメージ+4%', '必殺技呪文ダメージ+6%'] }
        ]
    },
    {
        id: 'ranger', name: '遊俠', tree: 'advanced',
        panels: [
            { no: 1, color: '紅色', conds: [['cost', '>=', 10], ['cost', '>=', 30], ['cost', '>=', 50], ['cost', '>=', 70]], effects: ['ちから+9', '物理ダメージ+10%', 'みのまもり+9', '必殺技物理ダメージ+10%'] },
            { no: 2, color: '藍色', conds: [['cost', '>=', 10], ['cost', '>=', 30], ['cost', '>=', 50], ['cost', '>=', 70]], effects: ['こうげき魔力+9', '呪文ダメージ+10%', '呪文しゅび力+9', '必殺技呪文ダメージ+10%'] },
            { no: 3, color: '紅色', conds: [['system', '=', '???系'], ['atk', '<=', 8]], effects: ['ちから+9', '物理ダメージ+8%'] },
            { no: 4, color: '藍色', conds: [['system', '=', '???系'], ['matk', '<=', 8]], effects: ['こうげき魔力+9', '呪文ダメージ+8%'] },
            { no: 5, color: '藍色', conds: [['heal', '>=', 20], ['cost', '<=', 70], ['matk', '<=', 20]], effects: ['呪文しゅび力+9', '呪文耐性+3%', '呪文ダメージ+8%'] },
            { no: 6, color: '紅色', conds: [['cost', '>=', 45], ['system', '=', 'あくま系'], ['cost', '<=', 50]], effects: ['最大HP+9', 'ブレス耐性+3%', '必殺技物理ダメージ+8%'] },
            { no: 7, color: '藍色', conds: [['atk', '>=', 40], ['cost', '<=', 70], ['system', '=', '鳥系']], effects: ['ちから+9', '通常攻撃の速度+2%', '必殺技呪文ダメージ+8%'] },
            { no: 8, color: '紅色', conds: [['cost', '>=', 70], ['cost', '<=', 90], ['system', '=', '怪人系']], effects: ['みのまもり+9', '物理耐性+3%', '物理ダメージ+8%'] },
            { no: 9, color: '藍色', conds: [['dex', '>=', 12], ['system', '=', '???系'], ['atk', '<=', 75], ['cost', '<=', 15]], effects: ['最大HP+9', '通常攻撃の速度+3%', '呪文ダメージ+8%', '必殺技呪文ダメージ+10%'] },
            { no: 10, color: '紅色', conds: [['atk', '>=', 12], ['system', '=', '???系'], ['matk', '<=', 50], ['cost', '<=', 15]], effects: ['きようさ+9', '全状態異常耐性+3%', '物理ダメージ+8%', '必殺技物理ダメージ+10%'] }
        ]
    },
    {
        id: 'fighter', name: '戰鬥大師', tree: 'advanced',
        panels: [
            { no: 1, color: '黃色', conds: [['cost', '>=', 10], ['cost', '>=', 30], ['cost', '>=', 50], ['cost', '>=', 70]], effects: ['最大HP+9', '物理ダメージ+5%', '呪文しゅび力+9', '必殺技物理ダメージ+5%'] },
            { no: 2, color: '紅色', conds: [['cost', '>=', 10], ['cost', '>=', 30], ['cost', '>=', 50], ['cost', '>=', 70]], effects: ['ちから+9', '物理ダメージ+5%', 'みのまもり+9', '必殺技物理ダメージ+5%'] },
            { no: 3, color: '黃色', conds: [['system', '=', '???系'], ['atk', '<=', 8]], effects: ['ちから+9', '物理ダメージ+4%'] },
            { no: 4, color: '紅色', conds: [['system', '=', '???系'], ['atk', '<=', 8]], effects: ['最大HP+9', '物理ダメージ+4%'] },
            { no: 5, color: '紅色', conds: [['cost', '>=', 45], ['system', '=', 'あくま系'], ['cost', '<=', 50]], effects: ['呪文しゅび力+9', '呪文耐性+3%', '必殺技物理ダメージ+4%'] },
            { no: 6, color: '黃色', conds: [['cost', '>=', 25], ['heal', '<=', 10], ['system', '=', '鳥系']], effects: ['ちから+9', 'ブレス耐性+3%', '物理ダメージ+4%'] },
            { no: 7, color: '紅色', conds: [['heal', '<=', 40], ['def', '>=', 40], ['system', '=', '怪人系']], effects: ['最大HP+9', '会心率+2%', '必殺技物理ダメージ+4%'] },
            { no: 8, color: '黃色', conds: [['cost', '<=', 85], ['cost', '>=', 70], ['system', '=', '鳥系']], effects: ['ちから+9', '物理耐性+3%', '物理ダメージ+4%'] },
            { no: 9, color: '紅色', conds: [['dex', '>=', 15], ['system', '=', '???系'], ['matk', '<=', 1], ['cost', '<=', 15]], effects: ['ちから+9', '会心率+3%', '必殺技物理ダメージ+4%', '物理ダメージ+6%'] },
            { no: 10, color: '黃色', conds: [['hp', '>=', 15], ['system', '=', '???系'], ['heal', '<=', 1], ['cost', '<=', 15]], effects: ['みのまもり+9', '物理ダメージ+3%', '物理ダメージ+4%', '必殺技物理ダメージ+6%'] }
        ]
    }
];

export const jobPanelByName = (name) => JOB_PANEL_JOBS.find(j => j.name === name) || null;
