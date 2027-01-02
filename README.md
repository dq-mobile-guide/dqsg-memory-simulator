# DQSG 記憶體編成模擬器

ドラゴンクエストスマッシュグロウ（ドラクエスマグロ／DQSG）的記憶體編成模擬器：依職業、Cost 上限與特殊效果條件，自動算出最佳的記憶體編成。

- 網址：<https://dq-mobile-guide.github.io/dqsg-memory-simulator/>（GitHub Pages）
- 介面語言：繁體中文／日文（依瀏覽器語言切換）
- 資料來源：Google 試算表（CSV），讀取成功後存在瀏覽器 localStorage，下次開啟先用快取、同時更新
- 四個頁面（網址 `#` 路由，不帶參數）：**編成**（沒有 `#`）、**持有記憶體**（`#/owned`）、**職業面板**（`#/jobpanel`）、**設定**（`#/settings`）。手機是底部四個分頁，≥768px 是標題列的膠囊分頁；切換頁面時編成頁的狀態與捲動位置都保留，瀏覽器的上一頁／下一頁可用
- 持有記憶體：像遊戲的メモリ図鑑，點一下切換持有張數：0→1→…→該隻的上限（預設 3 張，試算表「數量上限」欄可逐隻指定）→回到 0（5 秒內可復原）；頭像左下角顯示 Cost（和編成頁同一個元件 `PortraitCost`），右上角的徽章在持有張數達到上限（收滿）時從藍色換成金黃色，長按（電腦版右鍵／Shift＋點擊）看詳細並用 − ＋ 調整；張數只是紀錄，編成時「持有＝至少 1 張」。持有頁有三個分頁（全部／主線／活動，第一次預設「全部」；全部分頁依圖鑑編號排序時，主線與活動各自成一區加小標題），分頁與顏色／排序方向／篩選鈕整列凍結在畫面上方；顏色圓點沒有「全部」鈕（點一次篩選、再點一次取消），目前的排序用一行純文字顯示在凍結列下面（不凍結、不能點、方向用文字「正序／倒序」不用箭頭）；上次停留的分頁、排序依據與方向會記住（顏色與其他篩選不記）。編成頁凍結列的「僅限持有」開啟後只用持有的記憶體計算（還沒標記任何持有時不套用），和「排除記憶體」各自獨立：候選池＝持有 −（排除，除非選了忽略排除清單）
- 備份：持有、排除、職業、等級可匯出成一行 JSON 文字／檔案，只供這個工具匯入還原

## 快速開始

```bash
npm install            # 第一次：安裝 esbuild、tailwindcss、playwright 等
npm run build          # src/ → index.html、sw.js、manifest.webmanifest
npm run dev            # 未壓縮 + 監看 src/，改完重新整理瀏覽器即可
npm test               # 完整測試：32 個套件、3 批同時跑，約 7 分鐘（需要 Playwright 的 Chromium，見下方「測試」）
```

| 指令 | 說明 |
| --- | --- |
| `npm run build` | 壓縮並輸出上線檔案 |
| `npm run build:debug` | 未壓縮、附 inline sourcemap |
| `npm run dev` | 同 build:debug，並監看 `src/` 自動重建 |
| `npm run lint` | ESLint（含未定義變數檢查；拆模組後漏 import 會在這裡被抓到） |
| `npm test` | 全部測試套件（邏輯、瀏覽器、無障礙、PWA），預設 3 批同時跑，約 7 分鐘；失敗的套件會單獨重跑一次，分辨是真的壞了還是平行造成的偶發 |
| `npm run test:quick` | eslint + 建置 + 純邏輯測試，約 15 秒；每次改動先跑這個 |
| `npm run test:area -- <區域>` | 只跑某區域的套件：`logic` `algo` `owned` `jobpanel` `compose` `settings` `data` `a11y` `pwa`（可用逗號串多個），見「測試」 |
| `npm run test:logic` | 只跑不需要瀏覽器的邏輯測試（秒級） |
| `npm run test:serial` | 套件一個一個跑（除錯用） |
| `npm run bench` | 演算法速度量測（不是測試，只印時間） |
| `npm run icons` | 重新產生 `app-icons/` 的圖示 |
| `node scripts/mutate-jobpanel-fill.mjs` | 變異驗證（不是測試）：把自動填滿畫面的程式故意改壞 45 處（在暫存複本上，不動 `src/`），看 `jobpanel_ui_fill` 抓不抓得到；`--check` 只檢查改動字串都還對得上、`--only M11,M45` 只跑指定的、`--jobs 2` 並行，有存活者結束碼非 0 |
| `npm run og-image` | 用目前介面重新產生分享預覽圖 `og-image.jpg`（先 `npm run build`） |

## 上線要放哪些檔案

整個專案是純靜態網站，沒有伺服器程式。上傳到 GitHub Pages 的檔案：

| 檔案／資料夾 | 來源 |
| --- | --- |
| `index.html` | `npm run build` 產生（CSS、JS 與 React 都已內嵌，除了廣告外沒有外部腳本；約 564 KB，gzip 後約 164 KB） |
| `sw.js` | `npm run build` 產生（Service Worker，離線用） |
| `manifest.webmanifest` | `npm run build` 產生（複製自 `src/manifest.webmanifest`） |
| `og-image.jpg` | `npm run og-image` 產生，社群分享預覽圖 |
| `app-icons/` | `npm run icons` 產生，favicon、PWA 圖示、apple-touch-icon |
| `memory-icons/` | 記憶體頭像（手動維護，見下方） |

只改到頁面時，更新 `index.html` 就會生效：頁面是網路優先，網路失敗或超過 4 秒才用快取裡上次載到的版本。`manifest.webmanifest` 有改時 `sw.js` 要一起更新，因為 manifest 與圖示是快取優先，`sw.js` 不換就會繼續用舊的。建置雜湊只算 `index.html` 和 manifest，所以只換 `app-icons/` 時 `sw.js` 不會跟著變，要另外改 `src/sw.js` 讓快取換新。

## 程式結構

```
src/
  index.html            頁面範本（SEO meta、PWA 連結、載入中的靜態內容）；<!--@@STYLE@@--> 與 <!--@@SCRIPT@@--> 由建置換掉
  styles.css            Tailwind v4 輸入 CSS（含少量自訂樣式）
  main.jsx              進入點：掛載 App、註冊 Service Worker
  pwa.js                Service Worker 註冊（失敗一律忽略）
  sw.js                 Service Worker 原始碼（建置時換入版本雜湊，輸出成根目錄的 sw.js）
  manifest.webmanifest  PWA 設定
  react.js              React／ReactDOM 的匯入口（Hook、createRoot、createPortal），其他模組從這裡 import
  i18n.js               繁中／日文字典
  app.jsx               主畫面：條件狀態、計算、結果顯示；頁面切換、持有／排除候選池、備份匯入匯出的串接
  logic/                純邏輯（不含 React、不碰 DOM，測試直接在 Node 載入）
    csv.js              CSV 解析、轉成記憶體資料
    jobs.js             職業、格子配置、排序選項、等級換算 Cost
    effects.js          特殊效果文字解析、條件比對（演算法與畫面標示共用）
    effect-kinds.js     效果分組、屬性、傷害型態
    effect-catalog.js   效果目錄、統計、各種標籤文字
    owned-view.js       持有記憶體頁的資料整理：主線／活動分類與「全部」分頁的分區（splitByGroup）、顏色／持有數量／收滿狀態（收滿、未滿）篩選、排序，以及 CSV 新增欄位自動長出的篩選區（不同值 2～40 種的欄位）
    solver.js           核心演算法（支配剪枝＋搜尋，取前 10 組）
    reference.js        「無指定特殊效果最高值」：同職業、Cost、排除清單，但不套用特殊效果條件；物理職看攻擊力、魔法職看魔力，加上綜合評分，各再跑一次排序取第 1 名（結果列表上方的凍結列與每名的差距都用它）
  data/
    source.js           Google 試算表讀取、逾時、localStorage 快取
    settings.js         本機紀錄（職業、等級、排除記憶體、僅限持有、忽略排除清單）；並以名稱＋No 對回記憶體
    owned.js            持有紀錄（每隻 0～上限張，預設上限 3）：載入、儲存、對回目前資料（依各隻的上限算實際張數，存檔裡的原始張數原樣保留）、批次變更
    owned-view-state.js 持有頁上次停留的分頁、排序依據與方向（自動記住的「上次狀態」，不是設定、不在設定頁、不進備份；讀取時驗證，不認得的值退回預設）
    backup.js           備份文字的產生與解析（驗證格式、版本，只取合法欄位）
    ui-flags.js         介面提示的已讀狀態（NEW 標示、新功能橫幅）
  ui/                   可重用的小元件與共用常數（bar-pops.jsx＝凍結列膠囊的彈窗與共用的職業選擇 JobPicker：基本職／上級職分頁＋職業）
    use-route.js        路由（compose／owned／settings）
    nav.jsx             底部分頁列、標題列分頁、NEW 標示與新功能橫幅
    sheet.jsx           對話框外框（手機從底部升起、桌機置中；鎖背景捲動、焦點圈住、Esc 關閉；可疊層，只有最上層回應 Esc／Tab／點背景）
    owned-page.jsx      持有記憶體頁（凍結列＝三個分頁＋顏色／方向／篩選、排序狀態列、格子與小標題、篩選排序面板、⋯ 選單）
    owned-sheets.jsx    持有頁的詳細面板與第一次進入的詢問
    backup-dialog.jsx   備份匯出／匯入視窗
    settings-page.jsx   設定頁
    install.jsx         手機編成頁的「加到主畫面」橫幅與 iPhone／iPad 的步驟面板（設定頁的卡片寫在 settings-page.jsx）
  data/theme.js         外觀（跟隨系統／淺色／深色）的讀寫與套用（存在 `dqsg-memory-simulator:theme-v1`，只存 light 或 dark；跟隨系統＝不存）
  data/install.js       安裝成 App（加到主畫面）的狀態：在載入模組時就接 `beforeinstallprompt`／`appinstalled`，判斷 kind（prompt／ios／none），`promptInstall()` 觸發安裝
scripts/                make-icons.mjs（圖示）、make-og-image.mjs（預覽圖）、make-dark-theme.mjs（產生深色模式色票）
tests/                  測試（見下）
```

建置流程（`build.mjs`）：esbuild 把 `src/main.jsx` 連同 React、ReactDOM 打包成單一 IIFE（JSX 用 automatic runtime，不必在每個檔案 import React；React 版本由 `package.json` 固定，並保留其 MIT 授權聲明）→ Tailwind v4 把 `src/` 裡用到的 class 預先編譯成 CSS → 內嵌進 `src/index.html` → 輸出 `index.html`、`sw.js`、`manifest.webmanifest`。

注意：Tailwind 是把 `src/` 的檔案切成字串來找 class，**寫不出完整名稱的動態拼接（例如 `'bg-' + color`）不會被偵測到**，請寫成完整的 class 字串。

## 資料與頭像

- 試算表的每一列是一張記憶體；記憶體的內部 id 是「第幾列」，所以**不要把 id 存到會長期保存的地方**。本機紀錄存的是 `{No, 名稱}`，載入時以名稱＋No → 名稱 → No 的順序對回記憶體（排序或插入列後仍可還原）。
- 試算表可以直接新增欄位：不認得的欄位會原樣收進記憶體的 `extra`，在持有記憶體頁的詳細面板顯示；不同值有 2～40 種的欄位，還會自動在篩選與排序面板長出篩選區與排序選項，不必改程式。
- 認得的兩個欄位 `System`（系統）、`Rarity`（稀有度）：欄名顯示為繁中「系統／稀有度」、日文「系統／レアリティ」；繁中介面把內容翻成中文（系統沿用特殊效果文字的詞彙：史萊姆系、惡魔系、殭屍系、蟲系、獸系、水系、元素系、機械系、龍系；稀有度：常見／稀有／超稀有），日文介面維持試算表的日文原文。翻譯只用在顯示，篩選與紀錄仍用原文；對照表沒有的值（新增的系統、占位的「???系」）照原文顯示。稀有度固定由常見排到超稀有，「???系」永遠排最後。對照表在 `src/logic/owned-view.js`（稀有度）與 `src/logic/effect-catalog.js` 的 `ZH_REPLACEMENTS`（系統）。
- 持有頁篩選面板的欄位順序：持有數量 → 收滿狀態 → 稀有度 → 其他新增欄位（系統等，照試算表欄位順序）→ 排序依據（`orderFacetsForFilter`；認得的欄位在 `KNOWN_FACETS` 設 `filterFirst`）。選項一排放不下、而且有 6 個以上的欄位（目前是系統，14 種；稀有度只有 3 個，日文版會排成兩排也不收折）預設收成一排，標題旁的按鈕「展開其餘 N 項／收合」切換（`FacetBlock`，在 `owned-page.jsx`）：一排放幾個是用每個選項都已選（多一個勾勾）時的寬度推算，所以選取後不會被擠出一排而消失；收折時藏起來的選項用 `visibility:hidden`（不能聚焦、讀屏讀不到），按鈕會標示其中已選幾項，開啟面板時若已選的在藏起來的選項裡就自動展開；換寬度（視窗縮放、換語言）會重新計算。
- 本機儲存（localStorage，都不會上傳）：`dqsg-memory-simulator:settings-v1`（職業、等級、排除、僅限持有、忽略排除清單）、`…:owned-v1`（持有紀錄＋是否已回答第一次詢問）、`…:ui-v1`（NEW 標示、橫幅是否已關閉）、`…:owned-view-v1`（持有頁上次停留的分頁、排序依據與方向；不認得的值退回預設，排序依據在目前資料裡沒有這個欄位時顯示圖鑑編號），另有 `dqsg-memories-cache-v1`（CSV 快取）。「重置設定」只重置條件與排除，持有紀錄不動；設定頁的「重置所有本機紀錄」才會全部清掉。顏色與其他篩選不記憶，語言也沒有記憶（依瀏覽器語言）；「重置所有本機紀錄」會連同持有頁記住的分頁與排序一起清掉。
- 「數量上限」欄（欄名 `數量上限`，也認得 `数量上限`、`Limit`、`Max_Qty`、`Qty_Limit`、`持有上限`、`所持上限`、`上限`，不分大小寫）：這隻記憶體最多能持有幾張。**空白＝預設 3 張**，其他必須是 1～99 的整數（容許全形數字）；不合法的值（0、小數、文字、超過 99）退回預設 3，並在資料檢查（瀏覽器主控台、狀態列的異常數）列出試算表的列號，不會讓整列被略過。沒有這一欄＝全部都是 3 張。這一欄不會被當成新增欄位（不進 `extra`、不長篩選區），也不影響任何計算。解析在 `src/logic/csv.js`（`LIMIT_ALIASES`、`limitOf`；記憶體物件只有上限不是 3 時才帶 `limit`）。
- 持有張數與上限：實際張數＝ min(存檔張數, 該隻上限)。存檔只擋在全站最大的 99 張，**不依上限裁切**：試算表暫時讀不到數量上限（連線失敗改用備用資料、欄位被拿掉）時，已經收的張數不會被悄悄存成較少的張數；改這一隻的張數時才依目前的上限壓住，匯出備份也是原始張數（`src/data/owned.js` 的 `split`、`applyQtyChanges`）。收滿＝實際張數 ≥ 上限（`isFull`，在 `owned-view.js`）。
- 持有頁篩選面板的「收滿狀態」：繁中「收滿／未滿」、日文「コンプ済／未コンプ」，可複選（都不選或兩個都選＝全部），算 1 項；未滿包含完全沒持有的。持有數量按鈕＝ 0 到目前資料裡最高的上限（最少 0～3、最多 0～10；再高的上限用收滿／未滿篩選）。
- 「No」欄用來對應頭像：`memory-icons/<No>.webp`（例如 `E-034.webp`）。缺圖時畫面會用顏色圓盤代替，不影響計算。
- 頭像是 288px 的 webp，刻意不縮小（縮小後在高解析度螢幕會模糊）。

## 離線與安裝（PWA）

- **底部安全區域**：`viewport-fit=cover` 讓頁面延伸到手機的圓角、瀏海與底部「上滑條」底下，所以固定在畫面邊緣的元素都要讓開。`src/styles.css` 定義 `--safe-t/-r/-b/-l`（＝ `env(safe-area-inset-*)`）、`--tab-h`（分頁列本體 4rem）、`--tab-total`（＝ `--tab-h` ＋ `--safe-b`）；加到主畫面（`display-mode: standalone`）時 `--safe-b` 至少 14px（沒有回報安全區域的手機也不會讓分頁列貼著螢幕邊）。底部分頁列高度＝ `--tab-total`（背景延伸到最底，按鈕在上滑條上方）；快捷鈕、提示訊息、頁面底部留白、從底部升起的面板（`sheet.jsx`）、標題列與頁面左右都引用這些變數，**不要直接寫 `env()`**。`tests/owned_ui_layout.mjs` 第 J 段用覆寫 `--safe-*` 與 CDP 模擬 standalone 來驗證（真機的 env() 無法在瀏覽器測試裡模擬）。

- 第一次載入後，Service Worker 會預先快取：頁面（React 已內嵌在裡面）、manifest、圖示。之後沒有網路也能開啟，並使用上次存下的記憶體資料。
- 頁面採**網路優先**：有網路一定拿到最新版；網路失敗或超過 4 秒才使用快取。
- 記憶體頭像是「看過的才快取」（先給快取、背景更新），不會在第一次載入時一次下載全部頭像。404 不會被快取。
- 每次建置的 `sw.js` 內含 `index.html` ＋ manifest 的雜湊；內容變了，新版啟用時會自動清掉舊版外殼快取（頭像快取保留）。
- 不介入：Google 試算表、廣告等其他網域的請求。
- **站內安裝提示**（`src/data/install.js`、`src/ui/install.jsx`）：
  - 手機（<768px）編成頁上方一條可關閉的橫幅；設定頁另有「安裝成 App」卡片（關掉橫幅後仍找得到，桌機也只有這張卡片）。
  - `kind = 'prompt'`：瀏覽器能直接跳出安裝視窗（Chrome／Edge 的 `beforeinstallprompt`，或支援 `navigator.install()` 的瀏覽器）。事件只能用一次，所以按下去就先丟掉，使用者取消後按鈕消失，等瀏覽器再觸發才回來；用 `navigator.install()` 時取消（`AbortError`）不算錯誤，按鈕保留。
  - `kind = 'ios'`：iPhone／iPad 的 Safari 沒有安裝 API，按鈕改成「看步驟」，打開三步驟面板（分享 → 加入主畫面 → 新增）。
  - `kind = 'none'`：已經在 App 裡開啟（`display-mode: standalone`、`navigator.standalone`）、已安裝、LINE／Facebook／Instagram 等 App 內建瀏覽器、其他不支援的瀏覽器——什麼都不顯示，不放一顆按了沒用的按鈕。
  - 橫幅按 ✕ 後記在 `dqsg-memory-simulator:ui-v1` 的 `installDismissed`（「重置所有本機紀錄」會清掉）；`beforeinstallprompt` 可能比畫面更早觸發，所以監聽放在模組載入時，介面用 `useSyncExternalStore` 訂閱。
  - 測試：`tests/install.mjs`（假事件、`navigator.install` 模擬、iOS／LINE／standalone 的 UA 與 matchMedia 模擬；真的安裝流程無法在自動測試裡跑，要在 Chrome 與 iPhone 上實機點過）。
- 頁面不依賴任何 CDN；`tests/pwa.mjs` 會檢查頁面沒有 unpkg 等外部腳本（只允許廣告），且保留 React、Tailwind 的授權聲明。

## 測試

瀏覽器測試用 Playwright（版本固定 1.63，對應沙箱內預先安裝的 Chromium；用自己的環境時先 `npx playwright install chromium`）。測試不連網：攔截請求，由本機提供頁面、CSV 與頭像（讀取專案根目錄的 `memory-icons/`，所以測試前要先有這個資料夾）。

### 怎麼跑、什麼時候跑什麼

`tests/run.mjs` 是執行器：同時跑多個套件（預設 3 批；瀏覽器套件大多在等，不吃滿 CPU，所以批數可以比核心數多），依 `tests/timings.json` 記的上次耗時由長到短排，每個套件回報一行，失敗時才印出失敗訊息。其他參數：`--only e2e,compact` 指定套件、`--workers N` 批數、`--serial` 一個一個跑、`--list` 列出套件與耗時、`--no-retry` 失敗不重跑、`--verbose` 失敗時印整份輸出、`--status` 不跑測試只列出每個套件在目前內容下是否已通過、`--skip-passed` 略過已通過的套件（被中斷後補跑用；`npm run test:status`／`npm run test:resume` 是同義捷徑）。每個套件跑完就把結果連同「輸入內容雜湊」記到 `<暫存目錄>/dqsg-test-logs/results.json`（可用環境變數 `DQSG_TEST_RESULTS` 改位置）；輸入包含 `src/`、建置產物、`memory-icons/`、`app-icons/`、`build.mjs`、`package.json`、兩份 CSV、`tests/` 裡不是套件的 `.mjs`（helper）與該套件自己的檔案，任何一個變了，該套件的舊結果就失效。`npm test`（不加參數）永遠全跑，不看快取。新增測試套件時，要在 `run.mjs` 開頭的 `SUITES` 登記（名稱＝檔名、屬於哪些區域）。瀏覽器測試測的是建置後的 `index.html`，所以改了 `src/` 要先 `npm run build`（執行器發現 `index.html` 比 `src/` 舊會停下來提醒）。

| 改了什麼 | 跑什麼 |
| --- | --- |
| 任何改動 | 先 `npm run test:quick` |
| 持有頁（`owned-page.jsx`、`owned-view.js`、`owned-view-state.js`） | `npm run test:area -- owned` |
| 編成結果、簡潔模式、凍結列、特殊效果選擇器 | `npm run test:area -- compose,algo` |
| 設定區、本機紀錄 | `npm run test:area -- settings` |
| 試算表換版、新增頭像 | `npm run test:area -- data`（步驟見下） |
| 離線、建置、Service Worker | `npm run test:area -- pwa` |
| 共用檔（`i18n.js`、`styles.css`、`app.jsx`、`src/ui/sheet.jsx`、`tests/harness.mjs`、`tests/idle.mjs`），或要交付 `index.html` 之前 | `npm test` 全跑 |

### 資料與測試分開

大部分套件用**凍結的** `tests/fixture.csv`，所以試算表多了記憶體不會讓它們的筆數、稀有度數量、特定效果張數之類的預期值失效。`tests/real.csv` 是最新的試算表快照，由 `data_check.mjs` 與 `jobpanel_data.test.mjs` 讀。換資料的步驟：把新 CSV 存成 `tests/real.csv` → 新頭像放進 `memory-icons/` → `npm run build` → `npm run test:area -- data`（檢查資料沒有異常、編號連續、顏色與稀有度認得、每筆都有頭像〔預留的 E-038～041 除外〕、每個頭像都對得到一列、新資料載得進頁面）。只有想把新資料納入回歸測試時，才把 `real.csv` 複製成 `fixture.csv`，並一併更新 `owned.test`、`owned_ui_*`、`e2e` 裡的數量預期。

### 等待：不要用固定睡眠

`tests/idle.mjs` 的 `idle(page)` 取代固定睡眠（`page.waitForTimeout`）：它看頁面有沒有事情還在做（還沒到時間的計時器、還在跑的動畫與轉場（無限循環的、以及跟著捲動位置走的捲動驅動動畫，例如職業面板標籤條兩端的淡出，不算）、還在捲動），都沒有之後再等 3 個畫面，才放行。固定睡眠要猜一個夠長的時間，所以寫得很保守，原本佔了整個測試時間的將近一半。`harness.newPage` 已經替頁面裝好計時器追蹤；自己另外建 context 的測試要在建立後呼叫 `ctx.addInitScript(trackTimers)`。只有「時間長度本身就是測試條件」（長按、1 秒以上的提示自動消失）才用明確的 `page.waitForTimeout`。

| 檔案 | 內容 |
| --- | --- |
| `solver.test.mjs` | 演算法與窮舉結果比對、各種條件組合 |
| `effects.test.mjs` | 效果比對與畫面標示的一致性、標籤文字 |
| `reference.test.mjs` | 最高值與 solver 一致、任何排序的任一名都不超過最高值、綜合評分算式 |
| `mutation.test.mjs` | 故意改壞演算法，確認測試抓得到 |
| `e2e.mjs` | 特殊效果選擇器、保證張數、手機／桌面基本流程 |
| `portrait.mjs` | 配置圖、頭像、★ 格、日文 Cost 字樣（圖檔與試算表的對應檢查在 `data_check.mjs`） |
| `data_check.mjs` | 新資料檢查（用 `real.csv`）：資料異常、編號連續、顏色與稀有度、頭像齊全且每個頭像都對得到一列、新資料載得進頁面與持有頁 |
| `compact.mjs` | 簡潔模式（手機不顯示 HP 格、綜合格在最後）、排除確認 |
| `ref_bar.mjs` | 凍結列（條件＋無指定特殊效果最高值（淡色橢圓按鈕）、捲動時釘住、鍵盤焦點不被遮住）、點最高值看該組合（單組、切換、Esc、關閉；欄位數與名次卡一致；攻＝琥珀／魔＝紫／綜合＝綠的淺色標題與指向按鈕的小箭頭）、差距紅字與「最高」標示、排序／職業／排除／特殊效果變動後同步 |
| `bar_pops.mjs` | 凍結列四個膠囊的彈窗：位置（貼在膠囊正下方、小箭頭對準）、職業（基本職／上級職兩排）與 Cost、排序小視窗、特殊效果清單、排除記憶體（含忽略開關）、與最高組合預覽互斥、沒有結果時凍結列仍在（可取消條件、恢復排除）、日文 |
| `fx_marks.mjs` | 結果卡片標示「符合哪個特殊效果條件」 |
| `persist.mjs` | 本機紀錄 |
| `theme.mjs` | 外觀：跟隨系統／淺色／深色（蓋過系統、記住、重新載入、已存的選擇不被刪、跨分頁同步、重置、壞值）、日文與 320px、深色版 axe 對比（編成／持有／設定頁與各對話框）、減少動態、數字字型、原始碼沒有 px 字級、最高值格與最高組合彈窗的數字／底色分得開（「攻」數字對比與色差、彈窗格子與頭像區底色、淺色／深色／桌面）、強制色彩模式下最高值格有 outline |
| `install.mjs` | 站內安裝提示：Chrome／Edge `beforeinstallprompt`（preventDefault、單次使用、取消後消失再觸發回來、prompt 失敗提示、`appinstalled`、比畫面更早的事件）、`navigator.install()`（取消保留按鈕）、iPhone 步驟面板（Enter 開、Esc 關、焦點回原鈕、鎖捲動）、一般瀏覽器／LINE／已安裝時不顯示、關閉會記住與重置清掉、手機才有橫幅、日文與 320px、axe（淺色／深色，橫幅、面板、設定頁） |
| `settings_ui.mjs` | 設定區（Cost 選項、手機摘要、職業選擇（基本職／上級職分頁）旁 ⓘ 點開只顯示目前選的職業的格子配置與說明、格子顏色與標籤） |
| `owned.test.mjs` | 持有功能的純邏輯：分類、張數上限（預設 3、每隻自己的上限、存檔原始張數保留）、收滿／未滿篩選、CSV「數量上限」欄、改名後對回、對不到的項目保留、備份往返與各種錯誤、篩選排序、CSV 新增欄位、新增欄位不影響演算法 |
| `jobpanel.test.mjs` | 職業面板的純邏輯：條件比對（以上／以下含邊界、顏色、系統〔System 在 `extra`、「???系」照字面〕）、條件標籤合併（逐級 Cost 取最嚴、上下限成區間）、名單排序（持有在前、Cost 由低到高）與每格 8 隻上限、僅限持有、9 職 84 格的邊界逐格驗證、資料結構 |
| `jobpanel_data.test.mjs` | 職業面板資料 × 最新試算表（`real.csv`，換資料時才跑）：9 職 84 格各自符合的隻數與名單和測試裡的預期表逐格一致、守門（任何一格 0 隻符合、格子用到的系統名稱在試算表裡找不到，就報警）、資料規律（基本職面板 1～4 的 Cost 門檻、顏色）、賢者面板7 壓在邊界上的真實案例 |
| `jobpanel_fill.test.mjs` | 職業面板的自動填滿（`src/logic/job-panel-fill.js`，純邏輯、不綁 `real.csv`）：隨機小規模資料（含隨機鎖定）對照暴力解——填滿數最大、且是優先順序（候選少的格先、Cost 低的先、Cost 相同依 id）最前面的那個配置；打亂輸入順序結果不變；逐條規則（增廣讓出、鎖定不動、失效原因、缺口原因、持有變動、固定點、壞輸入、輸入不被改動）；fixture × 9 職業 × 隨機持有的不變式與獨立算出的最大配對大小。另含配置儲存模組（`src/data/job-panel-fill-state.js`）：壞資料清洗（版本不符、壞格、`__proto__`、原型鏈）、假 `localStorage` 讀寫（讀取被封鎖、寫不進去、沒有 `localStorage` 都不丟例外）、`reconcileFill` 重新驗證（存編號＋名稱，編號重排、改名、持有變動、被移除的記憶體、重複與壞格各自回報原因）。 |
| `jobpanel_ui_shell.mjs` | 職業面板頁外殼：凍結列（職業晶片與選擇視窗〔Esc／點外面／×、焦點進出〕、僅限持有、樹狀｜列表兩者擇一、鍵盤操作）、設定記在本機且重新載入與換頁後還在、和編成頁互相獨立、「重置設定」不清而「重置所有本機紀錄」才清、本機儲存壞掉或被封鎖時照常運作、釘住（凍結列在標題列下方、`--jp-pad` 與整頁 scroll-padding-top、scrollIntoView 不被蓋住、離開頁面還原）、320～1280 中日文最長職業名稱的版面（不橫向捲動、不重疊、點擊區）、axe（含日文、深色） |
| `jobpanel_row.mjs` | 職業面板的記憶體橫向一列（列表與樹狀共用）：用 esbuild 把真元件打包成測試頁，真實資料與格子條件逐狀態檢查——剛好 8 隻（沒有「+N」）、超過 8 隻（8 顆＋「+N／看全部」，N 與無障礙名稱的總數）、「僅限持有」只算持有的、持有 0 隻與 0 隻符合的空狀態、沒有頭像（顏色圓盤＋Cost）、持有在前且 Cost 由低到高、未持有灰階淡化＋名牌不同色、沒有張數徽章；原生橫向捲動（snap、右緣露出半顆、鍵盤 Tab 自動捲進畫面、滾輪）、點頭像與「+N」只觸發回呼不改持有、「+N」圓盤放得下三位數；繁中、日文、320／390／1280px、axe（淺色、深色、日文） |
| `jobpanel_ui_list.mjs` | 職業面板頁・列表模式整頁：九個職業的卡片（可放／持有隻數、條件標籤：逐級 Cost 取最嚴、上下限成區間、系統照字面；聖騎士逐格寫死預期）、名單排序（持有在前、Cost 由低到高）與 8 隻上限和「+N」、0 隻符合與持有 0 隻的空狀態、僅限持有；標籤條跳轉（每一顆直接到位、卡片停在凍結列下 6px、焦點到標題、320～1280 雙向、鍵盤；橫向捲動與兩端淡出）；唯讀小面板（條件逐條列：聖騎士6 的 Cost 25 以上、Cost 30 以下是兩列、符合標記與這隻的數值、能力值加框、同職業也符合的格、持有徽章、沒有張數控制、焦點與捲動鎖定）；「看全部」彈窗（持有／未持有分組、不超過 88% 畫面且外框不捲、四欄、疊著小面板時 Esc 逐層關、焦點回「+N」、僅限持有不分組）；本機保存、持有變動後名單跟著變；日文、深色、版面（320～1280）、axe（含小面板與彈窗開著） |
| `jobpanel_ui_tree.mjs` | 職業面板頁・樹狀模式整頁：九個職業的骨架（基本職 29 節點／28 連線、上級職 48／47、幣數＝格子數、每顆幣放在 m面板編號 節點上、顏色與「持有／可放」數字、持有 0 隻＝淡色虛線）；選格（按下與取消、換選、鍵盤 Tab 順序與 Enter／空白鍵／Esc／✕、選取外圈）；底部名單卡的內容（和純邏輯與列表模式一致）；卡內開小面板與彈窗的疊層與焦點；不被蓋住（每顆幣雙向各選一遍：被選的幣與標籤在凍結列下、底部卡上、底部卡在分頁列上；390、320 日文、768、1280、深色）；模式切換保留選取、換職業清除、僅限持有、重新載入不記選取；點底部卡外面收起（滑鼠與手指；卡片本身、按鈕、幣、視窗背景、職業選單、拖曳、右鍵都不收）；版面與點擊區、日文、axe |
| `jobpanel_ui_fill.mjs` | 職業面板頁・自動填滿的畫面（變異驗證後補 2 組）：A 「記憶體面板配置」視窗（晶片開啟與 Esc、進度小幣、逐格列自動／手動、缺口原因與「只有 1 隻才點名」、自動填滿與清除〔含手動格的朗讀〕、重新載入還原、重置設定不清而重置所有本機紀錄清）；B 樹幣頭像與章（章的圖形一致且三種不同）、放置列、✕ 移除、名單頭像標記；C 頁頂提醒卡（持有減少／可多填／首次說明）的內容、優先序與按鈕；D 小面板頁尾八種情境與看全部彈窗的標記；E 持有變動、壞存檔、儲存丟例外、axe；預期值由 `autoFill`／`gapRows`／`refillPlan` 在 Node 算，另寫死一批字串防悄悄被改 |
| `jobpanel_helpers.mjs` | （不是套件）上面兩支與之後職業面板整頁測試共用：持有資料（每 3 隻持有 1 隻）、開頁、取卡片、焦點與狀態、axe |
| `owned_ui_cells.mjs` | 持有頁（導覽與格子）：分頁導覽與上一頁、NEW／橫幅、第一次詢問、點擊循環與復原、長按／右鍵、詳細面板、批次、備份匯出入、CSV 新欄位、「僅限持有」與排除並存及候選池、設定頁與各項設定的記憶、重置、日文 |
| `owned_ui_filters.mjs` | 持有頁（篩選與凍結列）：篩選排序（方向鈕只有圖示、持有數量按鈕為「0張」…、稀有度排在持有數量後面、系統收折成一排與展開／收合、鍵盤操作）、凍結列（3 個分頁與顏色／方向／篩選同一排、捲動後釘住並有陰影、加到主畫面時讓開狀態列並補底色、鍵盤焦點不被蓋住）、顏色列沒有「全部」鈕（第 6 色在窄螢幕才出現邊緣箭頭）、全部分頁的小標題、純文字排序狀態列、記住分頁與排序（含壞掉或過期的紀錄） |
| `owned_ui_limit.mjs` | 持有頁（上限與收滿）：頭像左下角 Cost（位置、字級、不擋點擊、不變淡、無障礙名稱）、收滿徽章換成金黃色（含對比度）、每隻不同的上限（點擊循環、詳細面板、持有數量按鈕）、「收滿／未滿」篩選與組合、存檔原始張數不被改壞、日文「コンプ済／未コンプ」、axe |
| `owned_ui_layout.mjs` | 持有頁（版面與無障礙）：320～1280 版面無橫向捲動、手機底部安全區域（分頁列、快捷鈕、提示訊息、面板在上滑條上方）、axe |
| `sheet_stack.mjs` | 對話框外框（`sheet.jsx`）疊層：用 esbuild 把真正的 Sheet 打包成小測試頁（A→B→C 三層，並列與巢狀兩種擺法）：Esc 一次只關最上層、Tab 只在最上層循環（焦點途中也不閃到別層）、展開中的下拉選單吃掉 Esc、點背景只關最上層、剛開啟 0.4 秒內忽略點背景、捲動鎖最後一層關閉才還原成原本的值、每層關閉後焦點回自己的按鈕、下層先被關掉或整疊一起卸載時不鎖死捲動也不丟焦點 |
| `a11y.mjs` | axe-core 無障礙掃描（含色彩對比），多種寬度與語言 |
| `pwa.mjs` | 圖示／manifest 靜態檢查；本機伺服器＋真的 Service Worker：離線重新整理、網路優先、更新清舊快取 |
| `mobile.mjs` | 手機專屬（不論 `DQSG_MOBILE` 有沒有開都用手機設定），用真的觸控（tap、按住、滑動）：條件抽屜開關、凍結列膠囊彈窗、持有頁點擊／長按／滑動、職業面板選格與點外面收起、iPhone 安裝步驟面板、手機不套用 hover 樣式（800px 桌面設定當對照）、320／390px 中日文不橫向捲動。模擬不到螢幕鍵盤、網址列伸縮、安全區域與 Safari 引擎差異 |

`harness.mjs` 是瀏覽器測試共用的載入工具（預設封鎖 Service Worker，避免和攔截請求互相干擾；也預設移除 `Navigator.prototype.install`，因為新版 Chromium〔這個環境的 158〕在 https 頁面自帶 Web Install API，會讓安裝提示永遠出現，要測有安裝 API 的情境由測試自己的 `initScript` 補上，見 `install.mjs`）；`conditions.mjs` 的 `toggleConditions(page)` 開／關手機版的條件抽屜（凍結列的「條件」鈕；桌面的條件面板固定在左欄，不需要）；`load.mjs` 讓邏輯測試直接 import `src/logic/`；`owned_helpers.mjs` 是四支 `owned_ui_*` 共用的工具。除錯時截圖會存到 `tests/shots/`（不進版控）。

## 外觀（淺色／深色）與色票

- 設定頁「外觀」三選一：跟隨系統（預設）、淺色、深色。沒有 `data-theme` 時 CSS 用 `prefers-color-scheme`；選了淺色或深色才在 `<html>` 加 `data-theme`，並存進 localStorage。`index.html` 開頭有一小段同步執行的腳本先讀這個值，第一個畫面就是對的外觀，不要加 `defer`／`type=module`。
- 色票在 `src/styles.css`：淺色色票寫在 `@theme`（`slate` 偏海軍藍、`gold` 金色、固定不反轉的 `ink`／`paper`／`slot-yellow`／`toast-accent`）；深色色票是兩份相同的區塊（`prefers-color-scheme: dark` 內一份、`[data-theme="dark"]` 一份），**由 `node scripts/make-dark-theme.mjs` 產生**，不要手改標記（`DARK-TOKENS`）之間的內容。要改深色色票，改 `scripts/make-dark-theme.mjs` 裡的 slate／gold 對照表後重跑，再 `npm test`（`theme.mjs` 會掃深色版的對比）。
- 寫 class 的規則：要「淺色深色都不變」的顏色（標題列、疊在圖片上的文字、金色徽章）用 `ink`／`paper`／`gold-*`；一般的 `white`／`slate-*` 會在深色下反轉。新增淺色專用的顏色時，記得在深色看過一次。
- 數字專用字型 `DQ Numerals`：Barlow Condensed（SIL OFL 1.1）只留數字與 `+ - . %` 等符號，轉成 woff2 後以 base64 內嵌在 `styles.css`（兩個字重），用 `unicode-range` 限定只套用在數字，中日文仍走系統字型。授權聲明保留在 `styles.css` 的註解。
- **「最高值／排序基準」格與最高組合彈窗的配色**：格子用白底＋金色內框（共用常數 `HOT_CELL`，在 `src/ui/common.js`），**不要用暖黃填色**——「攻」的數值色（`text-atk`，琥珀系，淺色 `oklch(47.3% 0.137 46.2)`、深色在 `make-dark-theme.mjs` 另外指定亮黃）在暖黃底上色相疊在一起、對比只有 4.5～4.8（其他能力值 6.6 以上），又和彈窗的琥珀色標題／頭像區混在一起。ring 是 box-shadow，Windows 強制色彩模式會被拿掉，所以 `HOT_CELL` 另有 `forced-colors:outline-*` 備案。`theme.mjs` 第 H 段量這些色塊（WCAG 對比與 OKLab 色差）；新增或改色票後，建議用同樣方式掃一遍：在瀏覽器裡把頁面所有文字的前景色與有效底色算出對比與色差，列出對比 < 5 或色差 < 45 的組合（頭像上的疊字不算）。
- 字級一律用 rem（不要寫 `text-[11px]`），讓使用者調大系統字級時整站跟著放大；`theme.mjs` 會檢查原始碼沒有 px 字級。

## 更新分享預覽圖與圖示

- 介面改版後：`npm run build && npm run og-image`，再把 `og-image.jpg` 上傳。社群平台（Facebook、LINE、X）會依網址快取預覽圖，需要到各平台的偵錯工具重新抓取才會更新。
- 圖示（四色圓盤＋星號，通用圖案，不含遊戲美術）在 `scripts/make-icons.mjs` 裡以 SVG 描述；改完 `npm run icons`。
