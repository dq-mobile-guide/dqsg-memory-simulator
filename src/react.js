// React 與 ReactDOM 由 esbuild 一起打包進 index.html（不再從 CDN 載入）。其他模組一律從這裡匯入，
// 版本由 package.json 固定；JSX 由 esbuild 的 automatic runtime 處理（不需要在每個檔案 import React）。
export { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
export { createPortal } from 'react-dom';
export { createRoot } from 'react-dom/client';
