// The query and hash of the address, and the page a router with a host starts on.
import { Suspense } from 'react';
import { act, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { beforeEach, expect, test, vi } from 'vitest';
import { PathProvider, Route, Routes, useBlockedNavigation, useHistory, useNavigate, useNavigation, useNavigationBlocker, usePath, useSearchParams, useUrlHash, useUrlQuery } from './index';
import { ReactRouterConnector } from './connectors/react-router';

let location: { pathname: string; search?: string; hash?: string };
const hostNavigate = vi.fn();
vi.mock('react-router-dom', () => ({ useLocation: () => location, useNavigate: () => hostNavigate }));
beforeEach(() => hostNavigate.mockClear());

let go: (path: string) => void;
let queries: URLSearchParams[] = [];
function Address() {
    go = useNavigate();
    const query = useUrlQuery();
    queries.push(query);
    return <p data-testid="address">{`${usePath()} q=${query.getAll('q')} hash=${useUrlHash()}`}</p>;
}
const shown = () => screen.getByTestId('address').textContent;

test('without a host they are those of the router itself', () => {
    render(<PathProvider path="/a?q=1#top"><Address /></PathProvider>);
    expect(shown()).toBe('/a q=1 hash=top');
    act(() => go('?q=2&q=3'));
    expect(shown()).toBe('/a q=2,3 hash=');
    act(() => go('/b#x?y'));
    expect(shown()).toBe('/b q= hash=x?y');
});

test('outside a PathProvider they are empty, as the path is /', () => {
    render(<Address2 />);
    expect(screen.getByTestId('bare').textContent).toBe('/  ');
});
function Address2() {
    return <p data-testid="bare">{`${usePath()} ${useUrlQuery()} ${useUrlHash()}`}</p>;
}

test('a host that passes its query and hash in externalPath needs no connector', () => {
    const app = (at: string) => <PathProvider basePath="/w" externalPath={at}><Address /></PathProvider>;
    const { rerender } = render(app('/w/a?q=1#top'));
    expect(shown()).toBe('/a q=1 hash=top');
    rerender(app('/w/a?q=2'));
    expect(shown()).toBe('/a q=2 hash=');
});

test('a joined provider reads the address of the router it joined', () => {
    location = { pathname: '/w/app/a', search: '?q=1', hash: '#top' };
    const app = () => (
        <ReactRouterConnector basePath="/w">
            <PathProvider join basePath="/app"><Address /></PathProvider>
        </ReactRouterConnector>
    );
    const { rerender } = render(app());
    expect(shown()).toBe('/a q=1 hash=top');
    location = { pathname: '/w/app/a', search: '?q=2' };
    rerender(app());
    expect(shown()).toBe('/a q=2 hash=');
    act(() => go('/a?q=3'));
    expect(hostNavigate.mock.calls).toEqual([['/w/app/a?q=3']]);
});

test('a router of its own inside a connector keeps its own address', () => {
    location = { pathname: '/w/a', search: '?q=1' };
    render(<ReactRouterConnector basePath="/w"><PathProvider path="/x?q=9"><Address /></PathProvider></ReactRouterConnector>);
    expect(shown()).toBe('/x q=9 hash=');
});

test('the query object is the same while the query is', () => {
    location = { pathname: '/w/a', search: '?q=1' };
    const app = () => <ReactRouterConnector basePath="/w"><Address /></ReactRouterConnector>;
    queries = [];
    const { rerender } = render(app());
    location = { pathname: '/w/a', search: '?q=1', hash: '#top' };
    rerender(app());
    expect(new Set(queries).size).toBe(1);
});

test('a host that writes the path its own way still brings its query', () => {
    location = { pathname: '/w/a%20b/', search: '?q=1' };
    const app = () => <ReactRouterConnector basePath="/w"><Address /></ReactRouterConnector>;
    const { rerender } = render(app());
    act(() => go('/a b?q=2'));
    expect(hostNavigate).toHaveBeenLastCalledWith('/w/a b?q=2');
    location = { pathname: '/w/a%20b/', search: '?q=2' };
    rerender(app());
    expect(shown()).toMatch(/ q=2 /);
    location = { pathname: '/w/a%20b/', search: '?q=1' };
    rerender(app());
    expect(shown()).toMatch(/ q=1 /);
    expect(hostNavigate).toHaveBeenCalledTimes(1);
});

test('a blocker holds a navigation that changes only the query', () => {
    location = { pathname: '/w/a', search: '?q=1' };
    const keep = () => 'unsaved';
    let held: ReturnType<typeof useBlockedNavigation> = null;
    const Editor = () => {
        useNavigationBlocker(keep);
        held = useBlockedNavigation();
        return <Address />;
    };
    render(<ReactRouterConnector basePath="/w"><Editor /></ReactRouterConnector>);
    act(() => go('/a'));
    expect(hostNavigate).not.toHaveBeenCalled();
    act(() => held!.proceed());
    expect(hostNavigate.mock.calls).toEqual([['/w/a']]);
});

// What an app that does not use the new hooks sees, as in 1.4.
test('without a reader the router still follows the path alone', () => {
    location = { pathname: '/w/a', search: '?q=1', hash: '#top' };
    let seen: unknown;
    const Old = () => {
        const { path, navigate } = useNavigation();
        const { query, hash } = useSearchParams();
        go = navigate;
        seen = [path, usePath(), query, hash, useHistory()];
        return null;
    };
    const app = () => <ReactRouterConnector basePath="/w" path="/"><Old /></ReactRouterConnector>;
    const { rerender } = render(app());
    expect(seen).toEqual(['/a', '/a', '', '', []]);
    act(() => go('/a'));
    expect(hostNavigate).not.toHaveBeenCalled();
    location = { pathname: '/w/a', search: '?q=2' };
    rerender(app());
    expect(seen).toEqual(['/a', '/a', '', '', []]);
    act(() => go('/b?q=3'));
    expect(hostNavigate.mock.calls).toEqual([['/w/b?q=3']]);
    location = { pathname: '/w/b', search: '?q=3' };
    rerender(app());
    expect(seen).toEqual(['/b', '/b', '', '', ['/a']]);
});

function Pages() {
    return <Routes match="best"><Route path="/">start</Route><Route path="/a">page a</Route></Routes>;
}

test('the first render is the page of the host, unless the app names one', () => {
    location = { pathname: '/w/a' };
    const first = (path?: string) => renderToString(<ReactRouterConnector basePath="/w" path={path}><Suspense><Pages /></Suspense></ReactRouterConnector>);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(first()).toContain('page a');
    expect(first('/')).toContain('start');
    vi.restoreAllMocks();
});

test('a second reader does not undo a navigation the host has not made yet', () => {
    location = { pathname: '/w/a', search: '?q=1' };
    const Router = () => <p data-testid="router">{useNavigation().path}</p>;
    const app = (second: boolean) => (
        <ReactRouterConnector basePath="/w"><Address /><Router />{second && <Address2 />}</ReactRouterConnector>
    );
    const { rerender } = render(app(false));
    act(() => go('?q=2'));
    rerender(app(true));
    expect(screen.getByTestId('router').textContent).toBe('/a?q=2');
    expect(hostNavigate.mock.calls).toEqual([['/w/a?q=2']]);
});

test('going back to a page before the host has left it is reported, though its reader is new', () => {
    location = { pathname: '/w/a', search: '?q=1' };
    const page = (path: string) => <Route path={path}><Address key={path} /></Route>;
    render(<ReactRouterConnector basePath="/w"><Routes match="best">{page('/a')}{page('/b')}</Routes></ReactRouterConnector>);
    act(() => go('/b'));
    act(() => go('/a?q=1'));
    expect(hostNavigate.mock.calls).toEqual([['/w/b'], ['/w/a?q=1']]);
});
