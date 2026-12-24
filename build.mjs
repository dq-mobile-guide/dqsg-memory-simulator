// 把 src/ 打包成可上線的單一 index.html。
//
//   src/index.html   頁面範本（SEO meta、載入中的靜態內容）。<!--@@STYLE@@--> 與 <!--@@SCRIPT@@--> 會被換成編譯後的 CSS 與 JS。
//   src/styles.css   Tailwind v4 的輸入 CSS（含少量自訂樣式）。
//   src/main.jsx     程式進入點；其餘模組見 README.md 的「程式結構」。
//   src/sw.js        Service Worker 原始碼；__BUILD_HASH__ 會換成這次建置的雜湊，輸出成 sw.js。
//   src/manifest.webmanifest   PWA 設定，原樣複製成 manifest.webmanifest。
//   index.html       建置結果：JS 與 CSS 都已編譯、壓縮並內嵌（React 也打包在內，除了廣告外沒有外部腳本）。
//   sw.js、manifest.webmanifest   隨 index.html 一起建置的輸出；哪幾個要一起更新見 README（上線另需 app-icons/、memory-icons/、og-image.jpg）。
//
// 用法（在這個資料夾）：
//   npm install                 # 第一次使用：安裝 esbuild、tailwindcss 等（見 package.json）
//   npm run build               # 產生壓縮後的 index.html、sw.js、manifest.webmanifest
//   npm run build:debug         # 未壓縮、附 inline sourcemap，方便除錯
//   npm run dev                 # 同 build:debug，並監看 src/ 改動自動重建（重新整理瀏覽器即可）
//
// Tailwind 要用到哪些 class，是把 src/ 底下所有檔案切成字串後交給 Tailwind 判斷；
// 寫不出完整 class 名稱的動態拼接（例如 'bg-' + color）不會被偵測到，請寫成完整的 class 字串。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { build as esbuild, transform } from 'esbuild';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const SRC = path.join(ROOT, 'src');
const OUT = path.join(ROOT, 'index.html');
const minify = !process.argv.includes('--no-minify');
const watch = process.argv.includes('--watch');

// Tailwind v4 官方支援的瀏覽器下限。編譯結果裡的原生 CSS 巢狀寫法，會依這個下限轉成舊寫法。
const CSS_TARGETS = ['chrome111', 'safari16.4', 'firefox128'];

const listFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true })
    .flatMap(e => e.isDirectory() ? listFiles(path.join(dir, e.name)) : [path.join(dir, e.name)]);

const require = createRequire(path.join(ROOT, 'package.json'));
const loadTailwind = async () => {
    let twDir;
    try { twDir = path.dirname(require.resolve('tailwindcss/package.json')); }
    catch { throw new Error('找不到 tailwindcss 套件，請先執行 npm install'); }
    const twPkg = JSON.parse(fs.readFileSync(path.join(twDir, 'package.json'), 'utf8'));
    if (!/^4\./.test(twPkg.version)) throw new Error(`需要 tailwindcss v4，目前安裝的是 ${twPkg.version}`);
    const { compile } = await import(pathToFileURL(path.join(twDir, 'dist/lib.mjs')).href);
    return { twDir, twPkg, compile };
};

const buildOnce = async () => {
    const t0 = Date.now();
    const template = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
    for (const marker of ['<!--@@STYLE@@-->', '<!--@@SCRIPT@@-->']) {
        if (template.split(marker).length !== 2) throw new Error(`src/index.html 必須剛好有一個 ${marker}`);
    }

    // ---------- 1. JS：src/main.jsx → 單一 IIFE（React 與 ReactDOM 一併打包進來，JSX 用 automatic runtime） ----------
    const result = await esbuild({
        entryPoints: [path.join(SRC, 'main.jsx')],
        bundle: true,
        write: false,
        format: 'iife',
        jsx: 'automatic',
        jsxDev: !minify,
        define: { 'process.env.NODE_ENV': minify ? '"production"' : '"development"' },
        target: 'es2019',
        charset: 'utf8',          // 保留中日文字面值，不轉成 \u 跳脫
        legalComments: 'inline',  // 保留 React 的授權聲明（MIT 要求隨附著作權與授權聲明）
        minify,
        sourcemap: minify ? false : 'inline',
        logLevel: 'warning',
        loader: { '.js': 'jsx' }
    });
    const js = result.outputFiles[0].text;
    // React DOM 內有字串形式的 "</script"（例如建立 <script> 元素的寫法）；內嵌進 <script> 標籤前改成等價的 <\/script
    const safeJs = js.replaceAll('</script', '<\\/script');

    // ---------- 2. Tailwind v4：預先編譯成 CSS ----------
    const { twDir, twPkg, compile } = await loadTailwind();
    const input = fs.readFileSync(path.join(SRC, 'styles.css'), 'utf8');
    const compiler = await compile(input, {
        base: twDir,
        loadStylesheet: async (id, base) => {
            let file;
            if (id === 'tailwindcss') file = path.join(twDir, 'index.css');
            else if (id.startsWith('tailwindcss/')) file = path.join(twDir, id.slice('tailwindcss/'.length) + (id.endsWith('.css') ? '' : '.css'));
            else file = path.resolve(base, id);
            return { path: file, base: path.dirname(file), content: fs.readFileSync(file, 'utf8') };
        }
    });
    // 以空白、引號、反引號、大括號、角括號切開 src/ 內所有檔案；真正的 class 判斷交給 Tailwind，多切出來的字串不會產生任何 CSS
    const candidates = new Set();
    for (const f of listFiles(SRC)) {
        if (!/\.(html|js|jsx)$/.test(f)) continue;
        for (const s of fs.readFileSync(f, 'utf8').split(/[\s"'`{}<>]+/)) if (s) candidates.add(s);
    }
    const rawCss = compiler.build([...candidates]);
    const { code: css } = await transform(rawCss, { loader: 'css', target: CSS_TARGETS, minify, legalComments: 'inline' });
    if (css.includes('</style')) throw new Error('CSS 含有 </style，無法安全內嵌');

    // ---------- 3. 組裝 index.html ----------
    // 注意：用函式當取代內容，避免 JS/CSS 裡的 $& 之類字樣被 String.replace 當成特殊符號
    const html = template
        .replace('<!--@@STYLE@@-->', () => `<style>\n${css}${css.endsWith('\n') ? '' : '\n'}    </style>`)
        .replace('<!--@@SCRIPT@@-->', () => `<script>\n${safeJs}</script>`);
    fs.writeFileSync(OUT, html);

    // ---------- 4. PWA：manifest 與 Service Worker ----------
    // 雜湊 = index.html 與 manifest 的內容；任何一個變了，快取名稱就變，舊快取會在新版啟用時被清掉
    const manifest = fs.readFileSync(path.join(SRC, 'manifest.webmanifest'), 'utf8');
    JSON.parse(manifest); // 格式錯誤就在建置時失敗
    const hash = crypto.createHash('sha256').update(html).update(manifest).digest('hex').slice(0, 10);
    const swSrc = fs.readFileSync(path.join(SRC, 'sw.js'), 'utf8');
    if (swSrc.split('__BUILD_HASH__').length !== 2) throw new Error('src/sw.js 必須剛好有一個 __BUILD_HASH__');
    fs.writeFileSync(path.join(ROOT, 'sw.js'), swSrc.replace('__BUILD_HASH__', () => hash));
    fs.writeFileSync(path.join(ROOT, 'manifest.webmanifest'), manifest);

    const kb = (s) => (Buffer.byteLength(s) / 1024).toFixed(0);
    console.log(`Tailwind ${twPkg.version}：${candidates.size} 個候選字串 → CSS ${kb(css)} KB；JS ${kb(safeJs)} KB（含 React）`);
    console.log(`src/ → index.html (${kb(html)} KB)${minify ? '，已壓縮' : '，未壓縮（含 inline sourcemap）'}、sw.js（${hash}）、manifest.webmanifest，${Date.now() - t0} ms`);
};

await buildOnce();

if (watch) {
    console.log('監看 src/ 中…（Ctrl+C 結束）');
    let timer = null;
    fs.watch(SRC, { recursive: true }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => buildOnce().catch(e => console.error('建置失敗：', e.message)), 150);
    });
}
