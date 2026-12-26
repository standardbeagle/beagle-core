// The behaviours an application leans on, under StrictMode (effects mount, unmount and mount again), for
// every React version in CI: navigation, params, nested routes, back and forward, and unmounting.
import { StrictMode, createRef, useCallback, useEffect, useState, version } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { expect, test } from 'vitest';
import {
    Link, PathProvider, Route, Routes, useBlockedNavigation, useNavigation, useNavigationBlocker, useParams, usePath,
} from './index';

// scripts/test-react.sh says which React it installed: a matrix that tested one version twice would pass.
test('runs on the React version the run asked for', () => {
    const wanted = (globalThis as { process?: { env: { EXPECT_REACT?: string } } }).process?.env.EXPECT_REACT;
    if (wanted) expect(version).toBe(wanted);
});

const log: string[] = [];
let nav: ReturnType<typeof useNavigation>;

function Spy() {
    nav = useNavigation();
    return <p data-testid="path">{usePath()}</p>;
}

function Item() {
    const { user, item } = useParams();
    const [count, setCount] = useState(0);
    useEffect(() => {
        log.push('mount item');
        return () => { log.push('unmount item'); };
    }, []);
    return <button onClick={() => setCount(count + 1)}>{`${user}/${item} clicked ${count}`}</button>;
}

function App() {
    return (
        <StrictMode>
            <PathProvider path="/">
                <Spy />
                <Routes match="best">
                    <Route path="/">home</Route>
                    <Route path="/users/*">
                        <Routes>
                            <Route path="/users/:user/items/:item"><Item /></Route>
                        </Routes>
                    </Route>
                </Routes>
            </PathProvider>
        </StrictMode>
    );
}

test('nested params follow navigate, back and forward', () => {
    render(<App />);
    act(() => nav.navigate('/users/ann/items/1'));
    expect(screen.getByRole('button').textContent).toBe('ann/1 clicked 0');
    act(() => nav.navigate('/users/bob/items/2'));
    expect(screen.getByRole('button').textContent).toBe('bob/2 clicked 0');
    act(() => nav.back());
    expect(screen.getByRole('button').textContent).toBe('ann/1 clicked 0');
    act(() => nav.forward());
    expect(screen.getByRole('button').textContent).toBe('bob/2 clicked 0');
    act(() => nav.back(2));
    expect(screen.getByTestId('path').textContent).toBe('/');
    expect(screen.queryByRole('button')).toBeNull();
});

test('leaving a route unmounts it: effects are cleaned up and its state is gone on return', () => {
    render(<App />);
    log.length = 0;
    act(() => nav.navigate('/users/ann/items/1'));
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('button').textContent).toBe('ann/1 clicked 1');
    act(() => nav.navigate('/'));
    // StrictMode mounts, unmounts and mounts once more; one mount must be left standing until the route is left.
    expect(log).toEqual(['mount item', 'unmount item', 'mount item', 'unmount item']);
    act(() => nav.back());
    expect(screen.getByRole('button').textContent).toBe('ann/1 clicked 0');
});

function Guard() {
    useNavigationBlocker(useCallback(() => 'unsaved', []));
    return null;
}

function Held() {
    const held = useBlockedNavigation();
    return held ? <button onClick={held.proceed}>proceed</button> : null;
}

function Guarded() {
    const [guard, setGuard] = useState(true);
    return (
        <StrictMode>
            <PathProvider path="/">
                <Spy />
                <Held />
                {guard && <Guard />}
                <button onClick={() => setGuard(false)}>drop guard</button>
            </PathProvider>
        </StrictMode>
    );
}

test('a blocker holds a navigation while mounted and is gone once unmounted', () => {
    render(<Guarded />);
    act(() => nav.navigate('/a'));
    expect(screen.getByTestId('path').textContent).toBe('/');
    act(() => fireEvent.click(screen.getByText('proceed')));
    expect(screen.getByTestId('path').textContent).toBe('/a');
    fireEvent.click(screen.getByText('drop guard'));
    act(() => nav.navigate('/b'));
    expect(screen.getByTestId('path').textContent).toBe('/b');
});

test('a joined provider moves its host under StrictMode', () => {
    render(
        <StrictMode>
            <PathProvider path="/db">
                <Spy />
                <Routes>
                    <Route path="/db/*">
                        <PathProvider path="/orders" join>
                            <Inner />
                        </PathProvider>
                    </Route>
                </Routes>
            </PathProvider>
        </StrictMode>,
    );
    expect(screen.getByTestId('path').textContent).toBe('/db/orders');
    expect(screen.getByTestId('inner').textContent).toBe('/orders');
    fireEvent.click(screen.getByText('go'));
    expect(screen.getByTestId('path').textContent).toBe('/db/users');
    act(() => nav.back());
    expect(screen.getByTestId('inner').textContent).toBe('/orders');
});

function Inner() {
    const path = usePath();
    return (
        <>
            <p data-testid="inner">{path}</p>
            <Link to="/users">go</Link>
        </>
    );
}

test('Link forwards its ref to the anchor', () => {
    const ref = createRef<HTMLAnchorElement>();
    render(<PathProvider path="/"><Link ref={ref} to="/x">x</Link></PathProvider>);
    expect(ref.current?.getAttribute('href')).toBe('/x');
});
