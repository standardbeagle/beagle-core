// TanStack Router with server rendering: one route for the embedded part and everything under it.
import { StrictMode } from 'react';
import { createRootRoute, createRoute, createRouter, HeadContent, Link, Outlet, redirect, Scripts, useNavigate } from '@tanstack/react-router';
import { TanStackRouterConnector } from '@standardbeagle/virtual-router/connectors/tanstack';
import { Embedded } from './embedded.jsx';

const root = createRootRoute({
    head: () => ({ meta: [{ title: 'host' }], scripts: [{ src: '/client.js', type: 'module' }] }),
    component: () => (
        <html>
            <head><HeadContent /></head>
            <body><Outlet /><Scripts /></body>
        </html>
    ),
});

function Page() {
    const navigate = useNavigate();
    return (
        <StrictMode>
            <Link id="host-q9" to="/w/$" params={{ _splat: 'a' }} search={{ q: 9 }}>host ?q=9</Link>
            <button id="host-replace" onClick={() => navigate({ to: '/w/$', params: { _splat: 'b' }, search: { q: 8 }, replace: true })}>host replace</button>
            <Link id="host-redirected" to="/w/c">host redirects</Link>
            <TanStackRouterConnector basePath="/w"><Embedded /></TanStackRouterConnector>
        </StrictMode>
    );
}

const page = createRoute({ getParentRoute: () => root, path: '/w/$', component: Page });
const redirected = createRoute({
    getParentRoute: () => root,
    path: '/w/c',
    beforeLoad: () => { throw redirect({ to: '/w/$', params: { _splat: 'b' }, search: { q: 8 }, replace: true }); },
});

export const createAppRouter = () => createRouter({ routeTree: root.addChildren([page, redirected]) });
