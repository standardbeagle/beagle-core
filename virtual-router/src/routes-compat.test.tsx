// What <Routes> accepted in 1.2.0 and must keep accepting in 1.x: any element is a route. Run against the
// published 1.2.0, the two 'all' tests pass there too.
import type { ReactElement, ReactNode } from 'react';
import { render, screen, act } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { PathProvider, Route, Routes, useNavigate, useParams } from './index';

function Private(_: { path: string; children: ReactNode }): ReactElement {
    return <></>;
}

function Name() {
    return <span>{`user ${useParams().id}`}</span>;
}

let go: (path: string) => void;
function Go() {
    go = useNavigate();
    return null;
}

afterEach(() => vi.restoreAllMocks());

test.each(['all', 'best'] as const)('a wrapper of your own with a path is a route (match="%s")', (match) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(
        <PathProvider path="/">
            <Go />
            <Routes match={match}>
                <Route path="/">home</Route>
                <Private path="/users/:id"><Name /></Private>
            </Routes>
        </PathProvider>,
    );
    expect(screen.queryByText(/user/)).toBeNull();
    act(() => go('/users/7'));
    expect(screen.getByText('user 7')).toBeTruthy();
    expect(screen.queryByText('home')).toBeNull();
});

test('an element without a path shows its children on every path, as before', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(
        <PathProvider path="/">
            <Go />
            <Routes>
                <div>banner</div>
                <Route path="/a">page a</Route>
            </Routes>
        </PathProvider>,
    );
    expect(screen.getByText('banner')).toBeTruthy();
    act(() => go('/a'));
    expect(screen.getByText(/banner/)).toBeTruthy();
    expect(screen.getByText(/page a/)).toBeTruthy();
});

test('a child that is not a Route is warned about once', async () => {
    vi.resetModules();
    const fresh = await import('./index');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const tree = (
        <fresh.PathProvider path="/">
            <fresh.Routes><div>one</div><div>two</div></fresh.Routes>
        </fresh.PathProvider>
    );
    const view = render(tree);
    view.rerender(tree);
    expect(warn).toHaveBeenCalledTimes(1);
});
