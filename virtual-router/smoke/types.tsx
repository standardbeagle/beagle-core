// The published declarations, checked by the consumer's compiler against the installed @types/react.
import { createRef } from 'react';
import { Link, PathProvider, Route, Routes, useNavigate, useParams } from '@standardbeagle/virtual-router';

function Page() {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    return <button onClick={() => navigate('..')}>{id}</button>;
}

export const app = (
    <PathProvider path="/">
        <Link ref={createRef<HTMLAnchorElement>()} to="/a">a</Link>
        <Routes match="best">
            <Route path="/:id"><Page /></Route>
            <Route path="/b" element={<p />} />
        </Routes>
    </PathProvider>
);
