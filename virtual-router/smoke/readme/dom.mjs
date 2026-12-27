import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<div id="root"></div>', { url: 'http://localhost/', pretendToBeVisual: true });
window.scrollTo = () => {};
Object.assign(globalThis, { window, self: window, sessionStorage: window.sessionStorage, scrollTo: window.scrollTo });
for (const key of ['document', 'location', 'history', 'HTMLElement', 'HTMLFormElement', 'HTMLAnchorElement', 'Element', 'Node', 'MouseEvent', 'Event', 'MutationObserver']) {
    globalThis[key] = window[key];
}
