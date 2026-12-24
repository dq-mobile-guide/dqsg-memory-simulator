import { useEffect, useState } from '../react.js';

// === 頁面切換（網址 # 路由） ===
// 四個頁面：compose（編成，網址沒有 #）、owned（#/owned）、jobpanel（#/jobpanel）、settings（#/settings）。
// 只用來切換頁面，不帶任何參數；網址與瀏覽器的上一頁／下一頁都會同步。
export const ROUTES = ['compose', 'owned', 'jobpanel', 'settings'];

const parseRoute = () => {
    const hash = typeof window === 'undefined' ? '' : window.location.hash;
    if (hash === '#/owned') return 'owned';
    if (hash === '#/jobpanel') return 'jobpanel';
    if (hash === '#/settings') return 'settings';
    return 'compose';
};

export const routeHref = (route) => (route === 'compose' ? window.location.pathname + window.location.search : `#/${route}`);

export const useRoute = () => {
    const [route, setRoute] = useState(parseRoute);
    useEffect(() => {
        const sync = () => setRoute(parseRoute());
        window.addEventListener('popstate', sync);
        window.addEventListener('hashchange', sync);
        return () => { window.removeEventListener('popstate', sync); window.removeEventListener('hashchange', sync); };
    }, []);
    const navigate = (next) => {
        if (next === route || !ROUTES.includes(next)) return;
        try { window.history.pushState(null, '', routeHref(next)); } catch (e) { window.location.hash = next === 'compose' ? '' : `/${next}`; }
        setRoute(next);
    };
    return [route, navigate];
};
