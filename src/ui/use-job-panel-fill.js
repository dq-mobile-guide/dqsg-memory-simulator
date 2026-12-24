import { ackOf, entriesFromResult, jobEntries, loadFillState, ownedSignature, reconcileFill, saveFillState, shouldNotify, withAck, withJobEntries } from '../data/job-panel-fill-state.js';
import { gapRows, refillPlan } from '../logic/job-panel-fill.js';
import { useMemo, useRef, useState } from '../react.js';

// === 職業面板：自動填滿的狀態（配置、持有簽章、可再填試算、缺口列、動作）===
// 配置存在本機（src/data/job-panel-fill-state.js），每個職業一份。載入與持有／資料變動時用 reconcileFill 重新驗證：失效的格退回數字幣、已填數跟著減少。
// 「失效」的資訊不會自動存回去：reconcile 後的結果只在記憶體裡，使用者做了動作（自動填滿、清除、手動放／移除、按「知道了」）才存，
// 所以持有減少的提醒在使用者看過之前，重新載入也還在。
// 動作一律走 apply：存新配置、記下目前的持有簽章（ack；自己移除一格不會被誤報成「可再填」）、把結果文字交給讀屏朗讀（announcement）。
// 職業面板不出提示條、也沒有復原（使用者 12-19 決定）；清除與移除都直接生效。
// 自動填滿直接用 refillPlan 的 result：試算與按下去的實際結果是同一個計算。
export const useJobPanelFill = ({ t, jobData, memories, qtyById, getShortName }) => {
    const [fillState, setFillState] = useState(loadFillState);
    // 變更結果只給讀屏朗讀（頁面的 sr-only 狀態區）；n 每次加 1，同一段文字連續出現兩次也會重新朗讀
    const [announcement, setAnnouncement] = useState({ text: '', n: 0 });
    const stateRef = useRef(fillState);
    stateRef.current = fillState;
    const jobId = jobData ? jobData.id : null;

    const cur = useMemo(
        () => (jobData ? reconcileFill(jobData, memories, { qtyById, entries: jobEntries(fillState, jobId) }) : null),
        [jobData, memories, qtyById, fillState]
    );
    const sig = useMemo(() => (jobData ? ownedSignature(jobData, memories, qtyById) : ''), [jobData, memories, qtyById]);
    const plan = useMemo(
        () => (cur ? refillPlan(jobData, memories, { qtyById, placement: cur.placement, locked: cur.locked }) : null),
        [jobData, memories, qtyById, cur]
    );
    const gaps = useMemo(
        () => (cur && plan ? gapRows(jobData, memories, { qtyById, placement: cur.placement, locked: cur.locked, plan }) : []),
        [jobData, memories, qtyById, cur, plan]
    );
    const byId = useMemo(() => new Map(memories.map(m => [m.id, m])), [memories]);

    const commit = (next) => { stateRef.current = next; setFillState(next); saveFillState(next); };
    const apply = (entries, message) => {
        commit(withAck(withJobEntries(stateRef.current, jobId, entries), jobId, sig));
        setAnnouncement(prev => ({ text: message, n: prev.n + 1 }));
    };
    // 按「自動填滿」會不會有任何變動（和 runAutoFill 實際存的是同一個結果）；沒有變動時控制列的按鈕變淡
    const willChange = useMemo(
        () => !!(cur && plan) && (JSON.stringify(plan.result.placement) !== JSON.stringify(cur.placement) || JSON.stringify(plan.result.locked) !== JSON.stringify(cur.locked)),
        [cur, plan]
    );

    const nameOf = (id) => { const m = byId.get(id); return m ? getShortName(m) : ''; };
    // 朗讀文字：「已填 8／10：記憶體面板5 放入獨眼小丑」；有調整手動時講明誰移到哪（「亡者的靈魂移到記憶體面板7，記憶體面板2 改放冰巨像兵」）
    const fillMessage = (plan0) => {
        const r = plan0.result;
        if (!willChange) return t('fillToastNoChange');
        const parts = plan0.adjusted.map(a => t('fillToastMoved', nameOf(a.was), a.movedTo, a.no, nameOf(a.now)));
        const put = plan0.newNos.filter(no => !plan0.adjusted.some(a => a.movedTo === no));
        put.slice(0, 2).forEach(no => parts.push(t('fillToastPut', no, nameOf(r.placement[no]))));
        if (put.length > 2) parts.push(t('fillToastMore', put.length - 2));
        return [t('fillToastDone', r.filled, r.total), parts.join('；')].filter(Boolean).join('：');
    };

    // 移除一格：存新配置＋ack（自己移除不會被誤報成「可再填」）。手動或自動放的都一樣移除。
    const remove = (no) => {
        if (!cur || !(no in cur.placement)) return;
        const entries = {};
        Object.keys(cur.entries).forEach(k => { if (Number(k) !== no) entries[k] = cur.entries[k]; });
        apply(entries, t('fillToastRemoved', no, nameOf(cur.placement[no])));
    };

    // 手動放：把記憶體 memoryId 放到第 no 格（小面板頁尾的［放到／換成／移到］）。放好的格一律是手動（locked），不自動重排。
    //   這隻原本放在別格 M → M 空出來（移過來）；第 no 格原本放著別隻 → 那隻被換下來，回到可選名單（不再放任何格）。
    //   和 remove 一樣走 apply：存檔＋ack＋朗讀（文字依「放入／換成／移過來」分開）。已經放在這格就什麼都不做。
    const place = (no, memoryId) => {
        if (!cur || !byId.has(memoryId) || cur.placement[no] === memoryId) return;
        const placement = { ...cur.placement };
        const locked = new Set(cur.locked);
        const from = Object.keys(placement).map(Number).find(n => placement[n] === memoryId);
        const displaced = placement[no];
        if (from !== undefined) { delete placement[from]; locked.delete(from); }
        placement[no] = memoryId;
        locked.add(no);
        const name = nameOf(memoryId);
        let message;
        if (from !== undefined && displaced !== undefined) message = t('fillToastMovedSwap', name, from, no, nameOf(displaced));
        else if (from !== undefined) message = t('fillToastMovedTo', name, from, no);
        else if (displaced !== undefined) message = t('fillToastSwapped', no, name, nameOf(displaced));
        else message = t('fillToastPlaced', no, name);
        apply(entriesFromResult({ placement, locked: [...locked] }, memories), message);
    };

    // 頁頂提醒（一次最多一張；優先序 持有減少 > 可多填 > 首次說明；畫的部分在 job-panel-notices.jsx）
    //   dropped：reconcileFill 回報有失效的格（還在存檔裡、使用者沒處理過）。reconcile 後的內容不會自動存回去，所以重新載入也還看得到，直到使用者按鈕為止
    //   more：試算能多填（plan.gain > 0），而且持有簽章和上次看過的不同（shouldNotify），而且以前用過（有 ack 或已有配置）
    //   intro：能填、沒配置、從沒記過 ack
    //   newNos／adjusted 附上格子顏色，提醒卡用格號小幣畫
    const colorOf = (no) => { const p = jobData && jobData.panels.find(x => x.no === no); return p ? p.color : '黃色'; };
    let notice = null;
    if (cur && plan) {
        const stored = jobEntries(fillState, jobId);
        const more = { gain: plan.gain, newNos: plan.newNos.map(no => ({ no, color: colorOf(no) })), adjusted: plan.adjusted.map(a => a.no) };
        if (cur.dropped.length > 0) {
            const rows = cur.dropped.filter(d => Number.isFinite(d.no)).map(d => {
                const m = d.id !== null && d.id !== undefined ? byId.get(d.id) : null;
                const e = stored[d.no];
                return { no: d.no, color: colorOf(d.no), name: m ? getShortName(m) : (e && e.name) || '' };
            });
            notice = { kind: 'dropped', count: cur.dropped.length, rows, ...more };
        } else if (plan.gain > 0 && shouldNotify(fillState, jobId, sig)) {
            notice = { kind: ackOf(fillState, jobId) !== null || cur.filled > 0 ? 'more' : 'intro', ...more };
        }
    }
    // 「先不用／稍後再說／知道了」：記下目前的持有簽章；同時把 reconcile 後的配置存回去（失效的格這時才真的從存檔拿掉）
    const dismiss = () => { if (cur) commit(withAck(withJobEntries(stateRef.current, jobId, cur.entries), jobId, sig)); };

    return {
        cur, plan, gaps, byId, sig, remove, place, notice, dismiss, announcement, willChange,
        runAutoFill: () => { if (plan && cur) apply(entriesFromResult(plan.result, memories), fillMessage(plan)); },
        runClear: () => { if (cur && cur.filled > 0) apply({}, t('fillToastCleared', cur.filled, cur.locked.length)); }
    };
};
