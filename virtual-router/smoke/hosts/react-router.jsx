// React Router with server rendering: the same tree on the server and in the browser.
import { useNavigate, Link } from 'react-router-dom';
import { ReactRouterConnector } from '@standardbeagle/virtual-router/connectors/react-router';
import { Embedded } from './embedded.jsx';

export function App() {
    const navigate = useNavigate();
    return (
        <main>
            <Link id="host-q9" to="/w/a?q=9">host ?q=9</Link>
            <button id="host-replace" onClick={() => navigate('/w/b?q=8', { replace: true })}>host replace</button>
            <ReactRouterConnector basePath="/w"><Embedded /></ReactRouterConnector>
        </main>
    );
}
