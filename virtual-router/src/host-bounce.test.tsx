// A host router that goes to an address and leaves it at once, as a redirect or a guard does. Real React
// Router and TanStack Router, and React's own scheduling: inside act() a host's two moves can land in one
// render, which is not what a browser does. The app asked for neither move, so nothing may be reported.
import { StrictMode, useEffect, useLayoutEffect, type ReactNode } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { BrowserRouter, Navigate as HostNavigate, Route as HostRoute, Routes as HostRoutes, useLocation, useNavigate as useHostNavigate } from 'react-router-dom';
import { StaticRouter } from 'react-router-dom/server';
import * as TanStack from '@tanstack/react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useNavigate, usePath, useUrlQuery } from './index';
import { ReactRouterConnector } from './connectors/react-router';
import { TanStackRouterConnector } from './connectors/tanstack';

/** How the host leaves /w/b. */
type Guard = 'layout effect' | 'layout effect, once' | 'effect' | 'effect, once' | 'Navigate' | 'beforeLoad';

let root: Root | undefined;
let container: HTMLElement;
let writes: string[];
let go: { host: (to: string) => void; inside: (to: string) => void };

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false);
    vi.stubGlobal('scrollTo', () => {});
    window.history.replaceState(null, '', '/w/a');
    go = { host: () => {}, inside: () => {} };
    container = document.createElement('div');
    document.body.append(container);
    writes = [];
    for (const name of ['pushState', 'replaceState'] as const) {
        const write = window.history[name];
        vi.spyOn(window.history, name).mockImplementation((...args) => {
            const entry = `${name.replace('State', '')} ${args[2]}`;
            // StrictMode runs the effect of a host's <Navigate> twice, which replaces the address with itself.
            if (entry !== writes.at(-1) || name === 'pushState') writes.push(entry);
            write.apply(window.history, args);
        });
    }
});
afterEach(() => {
    root?.unmount();
    root = undefined;
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

function Query() {
    return <i>{`?${useUrlQuery()}`}</i>;
}
function Inside({ reads }: { reads: boolean }) {
    go.inside = useNavigate();
    return <><b>{usePath()}</b>{reads && <Query />}</>;
}

function useGuard(guard: Guard, at: string, leave: () => void, left: { current: boolean }) {
    const check = (kind: string) => {
        if (!guard.startsWith(kind) || at !== '/w/b' || (guard.endsWith('once') && left.current)) return;
        left.current = true;
        leave();
    };
    useLayoutEffect(() => check('layout'), [at]);
    useEffect(() => check('effect'), [at]);
}

function reactRouterHost(guard: Guard, reads: boolean) {
    const left = { current: false };
    return function Host() {
        const navigate = useHostNavigate();
        go.host = navigate;
        useGuard(guard, useLocation().pathname, () => navigate('/w/a', { replace: true }), left);
        return (
            <>
                <HostRoutes>
                    {guard === 'Navigate' && <HostRoute path="/w/b" element={<HostNavigate to="/w/a" replace />} />}
                    <HostRoute path="*" element={null} />
                </HostRoutes>
                <ReactRouterConnector basePath="/w"><Inside reads={reads} /></ReactRouterConnector>
            </>
        );
    };
}

function tanStackHost(guard: Guard, reads: boolean) {
    const left = { current: false };
    const top = TanStack.createRootRoute({
        component: function Host() {
            const navigate = TanStack.useNavigate();
            useGuard(guard, TanStack.useLocation().pathname, () => { void navigate({ to: '/w/a', replace: true } as never); }, left);
            return (
                <>
                    <TanStack.Outlet />
                    <TanStackRouterConnector basePath="/w"><Inside reads={reads} /></TanStackRouterConnector>
                </>
            );
        },
    });
    const page = (path: string, more = {}) => TanStack.createRoute({ getParentRoute: () => top, path, component: () => null, ...more });
    const Leave = TanStack.Navigate as (props: { to: string; replace: boolean }) => null;
    const router = TanStack.createRouter({
        routeTree: top.addChildren([page('/w/a'), page('/w/c'), page('/w/b', {
            ...(guard === 'Navigate' && { component: () => <Leave to="/w/a" replace /> }),
            ...(guard === 'beforeLoad' && { beforeLoad: () => { throw TanStack.redirect({ to: '/w/a', replace: true } as never); } }),
        })]),
    } as never);
    go.host = (to) => { void router.navigate({ to } as never); };
    return <TanStack.RouterProvider router={router as never} />;
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 150));
const shown = () => ({ host: window.location.pathname, inside: container.querySelector('b')?.textContent });

async function open(app: ReactNode, strict: boolean) {
    root = createRoot(container);
    root.render(strict ? <StrictMode>{app}</StrictMode> : app);
    await settled();
    expect(shown()).toEqual({ host: '/w/a', inside: '/a' });
    writes.length = 0;
}

const guards: Guard[] = ['layout effect', 'layout effect, once', 'effect', 'effect, once', 'Navigate'];
const hosts = {
    'React Router': {
        guards,
        app: (guard: Guard, reads: boolean) => {
            const Host = reactRouterHost(guard, reads);
            return <BrowserRouter><Host /></BrowserRouter>;
        },
    },
    'TanStack Router': { guards: [...guards, 'beforeLoad'] as Guard[], app: tanStackHost },
};

for (const [name, host] of Object.entries(hosts)) {
    for (const guard of host.guards) for (const strict of [false, true]) for (const reads of [false, true]) {
        const mode = `${name}, ${guard}${strict ? ', StrictMode' : ''}${reads ? ', query read' : ''}`;

        test(`the host goes to an address and back at once: ${mode}`, async () => {
            await open(host.app(guard, reads), strict);
            go.host('/w/b');
            await settled();
            expect(writes).toEqual(['push /w/b', 'replace /w/a']);
            expect(shown()).toEqual({ host: '/w/a', inside: '/a' });

            // They still follow each other.
            go.inside('/c');
            await settled();
            expect(shown()).toEqual({ host: '/w/c', inside: '/c' });
            window.history.back();
            await settled();
            expect(shown()).toEqual({ host: '/w/a', inside: '/a' });
            expect(writes).toEqual(['push /w/b', 'replace /w/a', 'push /w/c']);
        });

        test(`the host sends a navigation of the app back: ${mode}`, async () => {
            await open(host.app(guard, reads), strict);
            go.inside('/b');
            await settled();
            // TanStack Router writes its two moves as one if the second comes soon enough.
            expect([['push /w/b', 'replace /w/a'], ['push /w/a']]).toContainEqual(writes);
            expect(shown()).toEqual({ host: '/w/a', inside: '/a' });
        });
    }
}

test('a navigation to the address the host is leaving does not bring it back', async () => {
    const Host = reactRouterHost('layout effect, once', false);
    function Eager() {
        const { pathname } = useLocation();
        // After the router's own effects: it is on its way to /b already.
        useEffect(() => { if (pathname === '/w/b') go.inside('/b'); }, [pathname]);
        return <Host />;
    }
    await open(<BrowserRouter><Eager /></BrowserRouter>, false);
    go.host('/w/b');
    await settled();
    expect(writes).toEqual(['push /w/b', 'replace /w/a']);
    expect(shown()).toEqual({ host: '/w/a', inside: '/a' });
});

test('the host goes to an address and back at once after hydration', async () => {
    const Host = reactRouterHost('layout effect, once', true);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    container.innerHTML = renderToString(<StaticRouter location="/w/a"><Host /></StaticRouter>);
    // This runs beside a DOM, where React 18 warns about the host's layout effect on the server.
    error.mockClear();
    root = hydrateRoot(container, <BrowserRouter><Host /></BrowserRouter>);
    await settled();
    expect(error.mock.calls).toEqual([]);
    writes.length = 0;
    go.host('/w/b');
    await settled();
    expect(writes).toEqual(['push /w/b', 'replace /w/a']);
    expect(shown()).toEqual({ host: '/w/a', inside: '/a' });
});
