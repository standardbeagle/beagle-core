// React Router with server rendering: the same tree on the server and in the browser.
import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { ReactRouterConnector } from '@standardbeagle/virtual-router/connectors/react-router';
import { Embedded } from './embedded.jsx';

export function App() {
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const left = useRef(false);
    // A guard that sends the user back once: a router that asks for /w/c again would stay there.
    useLayoutEffect(() => {
        if (pathname !== '/w/c' || left.current) return;
        left.current = true;
        navigate('/w/b?q=8', { replace: true });
    }, [pathname, navigate]);
    return (
        <main>
            <Link id="host-q9" to="/w/a?q=9">host ?q=9</Link>
            <button id="host-replace" onClick={() => navigate('/w/b?q=8', { replace: true })}>host replace</button>
            <Link id="host-redirected" to="/w/c?q=5">host redirects</Link>
            <ReactRouterConnector basePath="/w"><Embedded /></ReactRouterConnector>
        </main>
    );
}
