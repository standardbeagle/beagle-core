// @vitest-environment node
// Rendering on the server: the right page, and nothing on the console. React 18 logs an error in
// development for things it accepts in the browser, so this runs without a DOM.
import { StrictMode, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Link, PathProvider, Route, Routes, useBlockedNavigation, useNavigation, useNavigationBlocker, useParams } from './index';

beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
    expect(vi.mocked(console.error).mock.calls).toEqual([]);
    vi.restoreAllMocks();
});

const never = () => null;

function User() {
    const { id } = useParams();
    const { path } = useNavigation();
    useNavigationBlocker(never);
    return <h1>{`user ${id} at ${path}, held: ${useBlockedNavigation() !== null}`}</h1>;
}

const html = (app: ReactNode) => renderToString(<StrictMode>{app}</StrictMode>);

test('there is no DOM, as on a server', () => {
    expect(typeof document).toBe('undefined');
});

test('a PathProvider renders the route of its path', () => {
    expect(html(
        <PathProvider path="/users/7">
            <Link to="/">home</Link>
            <Routes>
                <Route path="/">start</Route>
                <Route path="/users/:id"><User /></Route>
            </Routes>
        </PathProvider>,
    )).toBe('<a href="/">home</a><h1>user 7 at /users/7, held: false</h1>');
});

test('so do a controlled provider and one that joins it', () => {
    expect(html(
        <PathProvider path="/app/users/7" basePath="/w" externalPath="/w/app/users/7" onChange={never}>
            <Routes match="best">
                <Route path="/app/*">
                    <PathProvider path="/" join>
                        <Routes><Route path="/users/:id"><User /></Route></Routes>
                    </PathProvider>
                </Route>
            </Routes>
        </PathProvider>,
    )).toBe('<h1>user 7 at /users/7, held: false</h1>');
});
