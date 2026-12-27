// Runs the README's samples in a browser's DOM and checks that they do what the README says.
import './dom.mjs';
import assert from 'node:assert/strict';
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { PathProvider } from '@standardbeagle/virtual-router';
import { PeoplePanel } from './PeoplePanel';
import { App as ReactRouterApp } from './react-router';
import { App as TanStackApp } from './tanstack';
import { OwnHost } from './OwnHost';
import { ResultList } from './ResultList';

const container = document.getElementById('root');
const text = () => container.textContent;
const settle = () => new Promise((resolve) => setTimeout(resolve, 100));
const click = async (label) => {
    const target = [...container.querySelectorAll('a, button')].find((element) => element.textContent === label);
    assert(target, `no "${label}" in: ${text()}`);
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await settle();
};
const show = async (app, address = '/') => {
    history.replaceState(null, '', address);
    const root = createRoot(container);
    root.render(app);
    await settle();
    return () => root.unmount();
};
const address = () => location.pathname + location.search + location.hash;

let close = await show(<PeoplePanel />);
assert.equal(text(), 'AdaGrace');
await click('Grace');
assert.equal(text(), 'GraceAll people');
await click('All people');
assert.equal(text(), 'AdaGrace');
assert.equal(address(), '/');
close();

// The settings under a host: from the address, inside, and back with the browser.
for (const [name, App] of [['React Router', ReactRouterApp], ['TanStack Router', TanStackApp]]) {
    close = await show(<App />, '/settings/members?page=2');
    assert.match(text(), /Members, page 2/, name);
    await click('Next page');
    assert.match(text(), /Members, page 3/, name);
    assert.equal(address(), '/settings/members?page=3', name);
    history.back();
    await settle();
    assert.match(text(), /Members, page 2/, name);
    await click('Profile');
    assert.equal(container.querySelector('h2').textContent, 'Profile', name);
    assert.equal(address(), '/settings', name);
    close();
}

close = await show(<OwnHost />);
assert.match(text(), /Members, page 2/);
await click('Next page');
assert.match(text(), /\/settings\/members\?page=3.*Members, page 3/);
close();

close = await show(<PathProvider path="/results"><ResultList /></PathProvider>);
assert.match(text(), /\/results, sorted by name, at the top/);
await click('Sort by date');
assert.match(text(), /\/results, sorted by date, at the top/);
await click('Details');
assert.match(text(), /\/results, sorted by name, at details/);
await click('Clear');
assert.match(text(), /\/results, sorted by name, at the top/);
close();
console.log(`README samples ok on React ${React.version}`);
process.exit(0);
