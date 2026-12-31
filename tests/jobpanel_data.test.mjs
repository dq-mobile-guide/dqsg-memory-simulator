// 職業面板資料 × 最新試算表（tests/real.csv）的對照測試：
//   1. 每格符合的隻數與代表記憶體，要和依遊戲截圖整理的預期表逐格一致
//   2. 守門：每一格至少要有 1 隻符合——試算表改版（系統改名、數值調整）讓某格變成 0 隻時要報警，不能靜默顯示 0
//   3. 資料本身的規律（基本職面板 1～4 的 Cost 門檻、面板 7 的條件、顏色對得到試算表）
// 這支測試綁在 real.csv 上，所以不放進 logic 區域（換 CSV 的時候才跑：npm run test:area -- data）。
// 換了新的 real.csv 之後如果這裡報錯：先看是哪一種——
//   「某格沒有符合的記憶體」＝試算表的 System 名稱或能力值可能改了，或遊戲改版讓格子條件要更新（src/data/job-panels.js）；
//   「符合隻數／名單不同」＝多半是試算表正常新增了記憶體，重算後更新下面的預期表。
import fs from 'node:fs';
import { L } from './load.mjs';
import { JOB_PANEL_JOBS, jobPanelByName } from '../src/data/job-panels.js';
import { listPanel, matchPanel, mergeConds, systemOf } from '../src/logic/job-panel.js';
import { autoFill } from '../src/logic/job-panel-fill.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FAIL:', msg); } };

const { memories: db, issues } = L.buildMemoriesFromCSV(L.parseCSV(fs.readFileSync(new URL('./real.csv', import.meta.url), 'utf8')));
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

// 預期表（2026-12-31 的 real.csv，145 列）：counts＝面板 1…N 的符合隻數；names＝小名單的完整內容（不分順序）；
// includes＝大名單裡一定要有的代表；costRange＝面板 1～4 符合者的最低與最高 Cost
const EXPECT = {
    戰士: {
        counts: [31, 29, 26, 23, 3, 1, 7, 6],
        costRange: [[5, 103], [10, 103], [20, 103], [30, 103]],
        names: {
            5: ['ひとつめピエロ', 'おおめだま', 'ブラディーポ'], 6: ['ムーンキメラ'],
            7: ['戦士', 'パラディン【黄】', 'バトルマスター【黄】', 'レック', 'ライアン', 'デスピサロ軍', 'デスピサロ'],
            8: ['プロトキラー', 'ムーンキメラ', 'デスピサロ軍', 'キラーマシン', 'スカルゴン軍', 'デスピサロ']
        }
    },
    魔法使: {
        counts: [26, 26, 23, 21, 3, 1, 8, 5],
        costRange: [[10, 100], [10, 100], [24, 100], [37, 100]],
        names: {
            5: ['ライムスライム', 'ぶちスライム', 'ベホイムスライム'], 6: ['サタンメイル'],
            7: ['魔法使い', '賢者【紫】', 'バーバラ', 'マーニャ', 'ネリア', 'ブライ', 'りゅうおう', 'ムドー'],
            8: ['しろバラのきし', 'りゅうおう', 'リザードマン', 'ムドー', 'キングスイカ岩']
        }
    },
    僧侶: {
        counts: [31, 31, 26, 25, 1, 2, 8, 4],
        costRange: [[10, 99], [10, 99], [22, 99], [30, 99]],
        names: {
            5: ['亡者のひとだま'], 6: ['ビッグハンマー', 'きりさきピエロ'],
            7: ['僧侶', '賢者【緑】', 'パラディン【緑】', 'ミネア', 'クリフト', 'ソロ', 'ムドー軍', '老王デスタムーア'],
            8: ['アイスゴーレム', 'ムドー軍', 'マリンスライム', 'スカルゴン']
        }
    },
    武術家: {
        counts: [31, 31, 26, 25, 1, 2, 6, 2],
        costRange: [[10, 102], [10, 102], [29, 102], [34, 102]],
        names: {
            5: ['レッドアーチャー'], 6: ['ミニデーモン', 'あくましんかん'],
            7: ['武闘家', 'レンジャー【赤】', 'バトルマスター【赤】', 'アリーナ', 'デュラン', '幻魔王デスタムーア'],
            8: ['あくましんかん', 'スカイドラゴン']
        }
    },
    盜賊: {
        counts: [26, 26, 23, 21, 2, 2, 5, 3],
        costRange: [[10, 100], [10, 100], [21, 100], [33, 100]],
        names: {
            5: ['スマイルロック', 'さまようよろい'], 6: ['マミー', 'ブラッドハンド'],
            7: ['盗賊', 'レンジャー【青】', 'トルネコ', 'りゅうおう軍', '大魔王デスタムーア'],
            8: ['レモンスライム', 'エルダーフレイム', 'りゅうおう軍']
        }
    },
    聖騎士: {
        counts: [8, 11, 2, 1, 1, 1, 1, 1, 1, 1, 1],
        includes: { 1: 'ムーンキメラ', 2: 'ビッグハンマー' },
        names: { 3: ['はじまり', '戦士'], 4: ['僧侶'], 5: ['ひとつめピエロ'], 6: ['ドラキーマ'], 7: ['亡者のひとだま'], 8: ['エビルホーク'], 9: ['パラディン【緑】'], 10: ['パラディン【黄】'], 11: ['ムーンキメラ'] }
    },
    賢者: {
        counts: [11, 7, 1, 1, 1, 2, 1, 2, 1, 1, 1],
        includes: { 1: 'ビッグハンマー', 2: 'しろバラのきし' },
        names: { 3: ['僧侶'], 4: ['魔法使い'], 5: ['ぼうれい剣士'], 6: ['ベビーマジシャン', 'バルザック'], 7: ['ベホイムスライム'], 8: ['ビッグハンマー', '亡者のひとだま'], 9: ['賢者【紫】'], 10: ['賢者【緑】'], 11: ['ライムスライム'] }
    },
    遊俠: {
        counts: [10, 8, 1, 1, 1, 1, 2, 1, 1, 1, 1],
        includes: { 1: 'レッドアーチャー', 2: 'レモンスライム' },
        names: { 3: ['武闘家'], 4: ['盗賊'], 5: ['スマイルロック'], 6: ['ミニデーモン'], 7: ['ひくいどり', 'ガルーダ'], 8: ['レッドアーチャー'], 9: ['レンジャー【青】'], 10: ['レンジャー【赤】'], 11: ['レモンスライム'] }
    },
    戰鬥大師: {
        counts: [8, 10, 2, 1, 1, 1, 1, 1, 1, 1, 1],
        includes: { 1: 'ムーンキメラ', 2: 'レッドアーチャー' },
        names: { 3: ['はじまり', '戦士'], 4: ['武闘家'], 5: ['ミニデーモン'], 6: ['ドラキーマ'], 7: ['レッドアーチャー'], 8: ['ムーンキメラ'], 9: ['バトルマスター【赤】'], 10: ['バトルマスター【黄】'], 11: ['ひとつめピエロ'] }
    }
};

// ---- 0. 試算表本身
ok(db.length === 145 && issues.length === 0, `real.csv：145 隻、沒有資料異常（實際 ${db.length} 隻、${issues.length} 項異常）`);
ok(JOB_PANEL_JOBS.every(j => EXPECT[j.name]) && Object.keys(EXPECT).length === JOB_PANEL_JOBS.length, '預期表涵蓋全部 9 職');

// ---- 1. 逐格符合隻數與名單
const results = {};
JOB_PANEL_JOBS.forEach(job => {
    const ex = EXPECT[job.name];
    results[job.name] = job.panels.map(p => listPanel(db, p));
    ok(job.panels.length === ex.counts.length, `${job.name}：預期表有 ${ex.counts.length} 格，資料有 ${job.panels.length} 格`);
    job.panels.forEach((p, i) => {
        const r = results[job.name][i];
        const where = `${job.name} 面板${p.no}`;
        ok(r.matchCount === ex.counts[i], `${where}：符合 ${ex.counts[i]} 隻，實際 ${r.matchCount} 隻（${r.list.map(m => m.jpName).join('、')}）`);
        if (ex.names[p.no]) ok(same(r.list.map(m => m.jpName), ex.names[p.no]), `${where}：名單應為 ${ex.names[p.no].join('、')}，實際 ${r.list.map(m => m.jpName).join('、')}`);
        if (ex.includes && ex.includes[p.no]) ok(r.list.some(m => m.jpName === ex.includes[p.no]), `${where}：名單裡要有 ${ex.includes[p.no]}`);
        if (ex.costRange && ex.costRange[i]) {
            const costs = r.list.map(m => m.cost);
            ok(Math.min(...costs) === ex.costRange[i][0] && Math.max(...costs) === ex.costRange[i][1], `${where}：Cost 範圍 ${ex.costRange[i].join('～')}，實際 ${Math.min(...costs)}～${Math.max(...costs)}`);
        }
        ok(r.list.every(m => m.color === p.color), `${where}：名單全部是 ${p.color}`);
    });
});

// ---- 2. 守門：每格至少 1 隻（0 隻就是資料或試算表出了問題，不能讓頁面靜默顯示「0」）
JOB_PANEL_JOBS.forEach(job => job.panels.forEach((p, i) => {
    ok(results[job.name][i].matchCount >= 1, `【守門】${job.name} 面板${p.no} 沒有任何符合的記憶體：試算表的 System 名稱或能力值可能改了，或遊戲改版需要更新 src/data/job-panels.js（條件：${JSON.stringify(mergeConds(p.conds))}）`);
}));
// 使用到的系統名稱都要在試算表裡出現過（系統改名時，這裡會直接指出是哪一個）
{
    const seen = new Set(db.map(systemOf).filter(Boolean));
    const used = new Set();
    JOB_PANEL_JOBS.forEach(j => j.panels.forEach(p => p.conds.forEach(([k, , v]) => { if (k === 'system') used.add(v); })));
    [...used].forEach(s => ok(seen.has(s), `【守門】格子條件用到的系統「${s}」在試算表的 System 欄找不到`));
    ok(used.size >= 8, `格子條件用到的系統至少 8 種（實際 ${used.size}）`);
}

// ---- 3. 資料的規律
{
    const COLOR_OF = { 戰士: '黃色', 魔法使: '紫色', 武術家: '紅色', 盜賊: '藍色', 僧侶: '綠色' };
    const ADV_COLORS = { 聖騎士: ['黃色', '綠色'], 戰鬥大師: ['黃色', '紅色'], 遊俠: ['紅色', '藍色'], 賢者: ['綠色', '紫色'] };
    const csvColors = new Set(db.map(m => m.color));
    JOB_PANEL_JOBS.forEach(j => j.panels.forEach(p => ok(csvColors.has(p.color) && L.normalizeColor(p.color) === p.color, `${j.name} 面板${p.no}：顏色 ${p.color} 是試算表認得的顏色`)));
    Object.entries(COLOR_OF).forEach(([name, c]) => ok(jobPanelByName(name).panels.every(p => p.color === c), `${name}：8 格全部是${c}`));
    Object.entries(ADV_COLORS).forEach(([name, cs]) => {
        const got = new Set(jobPanelByName(name).panels.map(p => p.color));
        ok(got.size === 2 && cs.every(c => got.has(c)), `${name}：只有${cs.join('、')}兩色`);
    });
    ok(JSON.stringify(jobPanelByName('聖騎士').panels.map(p => p.color)) === JSON.stringify(['黃色', '綠色', '黃色', '綠色', '黃色', '黃色', '綠色', '綠色', '綠色', '黃色', '黃色']), '聖騎士 11 格的顏色順序與文件一致');

    // 基本職：面板 1～4 是單一 Cost 門檻（5／10／20／30，五職相同）；面板 7 五職都是「Cost≥10、???系」；面板 8 的第二條是一個能力值上限
    const EIGHT = { 戰士: ['def', 100], 魔法使: ['matk', 100], 武術家: ['atk', 90], 盜賊: ['dex', 65], 僧侶: ['heal', 85] };
    Object.entries(EIGHT).forEach(([name, [key, max]]) => {
        const ps = jobPanelByName(name).panels;
        [5, 10, 20, 30].forEach((t, i) => ok(JSON.stringify(ps[i].conds) === JSON.stringify([['cost', '>=', t]]), `${name} 面板${i + 1}：Cost≥${t}`));
        ok(JSON.stringify(ps[6].conds) === JSON.stringify([['cost', '>=', 10], ['system', '=', '???系']]), `${name} 面板7：Cost≥10、???系`);
        ok(ps[7].conds.length === 2 && JSON.stringify(ps[7].conds[1]) === JSON.stringify([key, '<=', max]), `${name} 面板8：${key}≤${max}`);
        ok([5, 6, 7, 8].every(n => ps[n - 1].conds.length === 2), `${name}：面板 5～8 各 2 條條件`);
    });
    // 上級職：面板 1、2 逐級 Cost（10／30／50／70）；面板 3、4 是「???系」加一個 ≤8 的能力值
    JOB_PANEL_JOBS.filter(j => j.tree === 'advanced').forEach(j => {
        [1, 2].forEach(n => ok(j.panels[n - 1].conds.map(c => c[2]).join() === '10,30,50,70' && j.panels[n - 1].conds.every(c => c[0] === 'cost' && c[1] === '>='), `${j.name} 面板${n}：逐級 Cost 10／30／50／70`));
        [3, 4].forEach(n => {
            const c = j.panels[n - 1].conds;
            ok(c.length === 2 && c[0][0] === 'system' && c[0][2] === '???系' && c[1][1] === '<=' && c[1][2] === 8, `${j.name} 面板${n}：???系 ＋ 能力值≤8`);
        });
    });
}

// ---- 3b. 條件與顏色逐格對照另外輸入的表（不是從資料檔複製）。
// 為什麼需要：試算表只能驗證「現有記憶體」的結果；門檻若剛好落在沒有記憶體的位置（例如戰士面板6 的 Cost≥80、遊俠面板7 的 ATK≥40），
// 改成 81、41 名單也不會變，只靠符合隻數看不出來。這張表把每一格的條件文字釘住，之後新增記憶體時門檻才不會悄悄失準。
{
    const T4 = 'cost>=10 cost>=30 cost>=50 cost>=70';
    const BASE_1_4 = ['cost>=5', 'cost>=10', 'cost>=20', 'cost>=30'];
    const TEXT = {
        戰士: [...BASE_1_4, 'cost>=60 あくま系', 'cost>=80 鳥系', 'cost>=10 ???系', 'cost>=80 def<=100'],
        魔法使: [...BASE_1_4, 'cost>=40 スライム系', 'cost>=65 物質系', 'cost>=10 ???系', 'cost>=90 matk<=100'],
        僧侶: [...BASE_1_4, 'cost>=60 エレメント系', 'cost>=70 怪人系', 'cost>=10 ???系', 'cost>=80 heal<=85'],
        武術家: [...BASE_1_4, 'cost>=70 怪人系', 'cost>=50 あくま系', 'cost>=10 ???系', 'cost>=80 atk<=90'],
        盜賊: [...BASE_1_4, 'cost>=40 物質系', 'cost>=60 ゾンビ系', 'cost>=10 ???系', 'cost>=80 dex<=65'],
        聖騎士: [T4, T4, '???系 def<=8', '???系 hp<=8', 'cost<=60 atk>=30 あくま系', 'cost>=25 鳥系 cost<=30', 'cost>=65 heal<=60 エレメント系', 'cost>=60 cost<=65 鳥系', 'def>=12 heal<=40 ???系 cost<=15', 'def>=12 atk<=40 ???系 cost<=15', 'cost<=85 dex>=20 cost>=70 鳥系'],
        賢者: [T4, T4, '???系 hp<=8', '???系 matk<=8', 'cost>=45 heal>=60 cost<=50', 'heal>=25 cost<=50 あくま系', 'cost>=50 matk>=50 スライム系', 'cost>=65 heal>=55 cost<=70', 'matk>=12 heal<=40 ???系 cost<=15', 'matk>=12 heal<=40 ???系 cost<=15', 'cost>=40 mdef>=50 dex<=50 スライム系'],
        遊俠: [T4, T4, '???系 atk<=8', '???系 matk<=8', 'heal>=20 cost<=70 matk<=20', 'cost>=45 あくま系 cost<=50', 'atk>=40 cost<=70 鳥系', 'cost>=70 cost<=90 怪人系', 'dex>=12 ???系 atk<=75 cost<=15', 'atk>=12 ???系 matk<=50 cost<=15', 'dex<=65 matk>=30 cost>=65 スライム系'],
        戰鬥大師: [T4, T4, '???系 atk<=8', '???系 atk<=8', 'cost>=45 あくま系 cost<=50', 'cost>=25 heal<=10 鳥系', 'heal<=40 def>=40 怪人系', 'cost<=85 cost>=70 鳥系', 'dex>=15 ???系 matk<=1 cost<=15', 'hp>=15 ???系 heal<=1 cost<=15', 'cost>=35 cost<=60 atk>=30 あくま系']
    };
    const COLORS = { 聖騎士: '黃綠黃綠黃黃綠綠綠黃黃', 戰鬥大師: '黃赤黃赤赤黃赤黃赤黃黃', 遊俠: '赤青赤青青赤青赤青赤青', 賢者: '綠紫綠紫紫綠紫綠紫綠紫' };
    const COLOR_NAME = { 黃: '黃色', 綠: '綠色', 赤: '紅色', 青: '藍色', 紫: '紫色' };
    const asText = (p) => p.conds.map(c => (c[0] === 'system' ? c[2] : `${c[0]}${c[1]}${c[2]}`)).sort().join(' ');
    JOB_PANEL_JOBS.forEach(j => {
        const ex = TEXT[j.name];
        ok(ex && ex.length === j.panels.length, `${j.name}：文件表的格數與資料相同`);
        j.panels.forEach((p, i) => ok(ex && asText(p) === ex[i].split(' ').sort().join(' '), `${j.name} 面板${p.no}：條件應為「${ex && ex[i]}」，資料是「${p.conds.map(c => (c[0] === 'system' ? c[2] : `${c[0]}${c[1]}${c[2]}`)).join(' ')}」`));
        if (COLORS[j.name]) ok(j.panels.map(p => p.color).join() === [...COLORS[j.name]].map(c => COLOR_NAME[c]).join(), `${j.name}：11 格的顏色順序與文件一致`);
    });
}

// ---- 4. 剛好壓在邊界上的真實案例：賢者面板7 的ベホイムスライム（Cost 50、M_ATK 50），差 1 就不符合
{
    const sage7 = jobPanelByName('賢者').panels.find(p => p.no === 7);
    const m = db.find(x => x.jpName === 'ベホイムスライム');
    ok(m && m.cost === 50 && m.matk === 50 && systemOf(m) === 'スライム系', 'ベホイムスライム：Cost 50、M_ATK 50、スライム系（試算表 12-08 更正後）');
    ok(m && matchPanel(m, sage7), '賢者 面板7：ベホイムスライム 剛好在邊界上，符合');
    ok(m && !matchPanel({ ...m, cost: 49 }, sage7) && !matchPanel({ ...m, matk: 49 }, sage7), '差 1 就不符合（Cost 49、M_ATK 49 各自）');
    ok(m && !matchPanel({ ...m, extra: { ...m.extra, System: 'エレメント系' } }, sage7), '系統是舊版試算表的「エレメント系」時不符合（更正前的 0 隻）');
}

// ---- 5. 自動填滿：全部持有時每個職業都填得滿（基本職 8／8、上級職 11／11）；有缺口就是資料或試算表出了問題
{
    const all = new Map(db.map(m => [m.id, 1]));
    for (const job of JOB_PANEL_JOBS) {
        const want = job.tree === 'advanced' ? 11 : 8;
        const r = autoFill(job, db, { qtyById: all });
        ok(r.total === want && r.filled === want && r.gaps.length === 0, `自動填滿：全部持有時 ${job.name} ${r.filled}／${r.total}（應為 ${want}／${want}）${r.gaps.map(g => `；缺第 ${g.no} 格（${g.reason}）`).join('')}`);
    }
}

console.log(`pass ${pass}, fail ${fail}`);
process.exit(fail ? 1 : 0);
