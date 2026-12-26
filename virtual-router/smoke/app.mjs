// A small application over the installed package, as a consumer has it: plain ESM, no bundler, no test
// framework. It fails if the built files cannot run on the installed React.
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/widgets' });
for (const key of ['window', 'document', 'HTMLElement', 'HTMLFormElement', 'HTMLAnchorElement', 'Node', 'MouseEvent', 'Event']) {
    globalThis[key] = dom.window[key];
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const React = await import('react');
const { createRoot } = await import('react-dom/client');
const router = await import('@standardbeagle/virtual-router');
const { PathProvider, Routes, Route, Link, useParams, useNavigation } = router;
const h = React.createElement;
const act = React.act ?? (await import('react-dom/test-utils')).act;

let nav;
let cleaned = 0;
function Spy() {
    nav = useNavigation();
    return null;
}
function User() {
    const { id } = useParams();
    React.useEffect(() => () => { cleaned += 1; }, []);
    return h('h1', null, `user ${id}`);
}

const container = document.getElementById('root');
const root = createRoot(container);
await act(async () => root.render(
    h(React.StrictMode, null, h(PathProvider, { path: '/' },
        h(Spy),
        h(Link, { to: '/users/1' }, 'first'),
        h(Routes, { match: 'best' },
            h(Route, { path: '/' }, 'home'),
            h(Route, { path: '/users/*' }, h(Routes, null, h(Route, { path: '/users/:id' }, h(User))))))),
));
const text = () => container.textContent;
assert.equal(text(), 'firsthome');
await act(async () => container.querySelector('a').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
assert.equal(text(), 'firstuser 1');
await act(async () => nav.navigate('/users/2'));
assert.equal(text(), 'firstuser 2');
await act(async () => nav.back());
assert.equal(text(), 'firstuser 1');
await act(async () => nav.forward());
assert.equal(text(), 'firstuser 2');
const before = cleaned;
await act(async () => nav.navigate('/'));
assert.equal(text(), 'firsthome');
assert.equal(cleaned, before + 1);
await act(async () => root.unmount());
assert.equal(text(), '');

// The built package still tells a developer about a child that is not a <Route>.
const warnings = [];
const warn = console.warn;
console.warn = (message) => warnings.push(message);
const stray = createRoot(container);
await act(async () => stray.render(h(PathProvider, { path: '/' }, h(Routes, null, h('div', null, 'banner')))));
console.warn = warn;
assert.equal(text(), 'banner');
assert.match(warnings.join(), /not a <Route>/);
await act(async () => stray.unmount());

// The connector most used, over the real host router.
const { BrowserRouter, useLocation, useNavigate } = await import('react-router-dom');
const { ReactRouterConnector } = await import('@standardbeagle/virtual-router/connectors/react-router');
let hostPath;
let hostNavigate;
function Host() {
    hostPath = useLocation().pathname;
    hostNavigate = useNavigate();
    return h(ReactRouterConnector, { basePath: '/widgets' }, h(Spy), h(Routes, null, h(Route, { path: '/settings' }, 'settings')));
}
const hosted = createRoot(container);
await act(async () => hosted.render(h(BrowserRouter, null, h(Host))));
await act(async () => nav.navigate('/settings'));
assert.equal(text(), 'settings');
assert.equal(hostPath, '/widgets/settings');

// Only the connector's own navigations add history entries: not the page it starts on, one the host goes
// to, or the browser's Back, after which Forward must still work.
let pushes = 0;
const { pushState } = dom.window.history;
dom.window.history.pushState = function (...args) {
    pushes += 1;
    return pushState.apply(this, args);
};
const popped = (go) => act(async () => {
    const done = new Promise((resolve) => dom.window.addEventListener('popstate', resolve, { once: true }));
    go();
    await done;
});
await act(async () => hosted.unmount());
const again = createRoot(container);
await act(async () => again.render(h(BrowserRouter, null, h(Host))));
assert.deepEqual([nav.path, pushes], ['/settings', 0], 'mount');
await act(async () => hostNavigate('/widgets/b'));
assert.deepEqual([nav.path, pushes], ['/b', 1], 'outside navigation');
await popped(() => dom.window.history.back());
assert.deepEqual([nav.path, hostPath, pushes], ['/settings', '/widgets/settings', 1], 'Back');
await popped(() => dom.window.history.forward());
assert.deepEqual([nav.path, hostPath, pushes], ['/b', '/widgets/b', 1], 'Forward');
await act(async () => nav.navigate('/c'));
assert.deepEqual([nav.path, hostPath, pushes], ['/c', '/widgets/c', 2], 'inside navigation');
await act(async () => again.unmount());

console.log(`smoke ok on react ${React.version}`);
