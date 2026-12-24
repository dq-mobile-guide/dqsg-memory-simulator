// 進入點：把 App 掛到 #root（頁面範本在 src/index.html，樣式在 src/styles.css）。

import { App } from './app.jsx';
import { registerServiceWorker } from './pwa.js';
import { createRoot } from './react.js';

const root = createRoot(document.getElementById('root'));

root.render(<App />);
registerServiceWorker();
