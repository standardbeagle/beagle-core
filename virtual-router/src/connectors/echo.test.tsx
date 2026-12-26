// A path that comes from the host router must not be sent back to it: an echo pushed a second history
// entry, and after the browser's Back it pushed again, which threw away the forward history.
import { StrictMode, useCallback, useState } from 'react';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { BrowserRouter, useNavigate as useHostNavigate } from 'react-router-dom';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { PathProvider, useNavigate, usePath } from '../index';
import { ReactRouterConnector } from './react-router';

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

let navigate: (path: string) => void;
let hostNavigate: ReturnType<typeof useHostNavigate>;

function Spy() {
    navigate = useNavigate();
    return <p data-testid="path">{usePath()}</p>;
}

const path = () => screen.getByTestId('path').textContent;

describe.each([['inline', false], ['stable', true]])('controlled PathProvider with an %s onChange', (_, stable) => {
    const calls: string[] = [];

    function Host() {
        const [external, setExternal] = useState('/w/a');
        const record = (next: string) => { calls.push(next); setExternal(next); };
        const kept = useCallback(record, []);
        return (
            <>
                <button onClick={() => setExternal('/w/b')}>outside</button>
                <PathProvider path="/" basePath="/w" externalPath={external} onChange={stable ? kept : record}>
                    <Spy />
                </PathProvider>
            </>
        );
    }

    test.each([['plain', false], ['StrictMode', true]])('reports only its own navigations (%s)', (_, strict) => {
        calls.length = 0;
        render(strict ? <StrictMode><Host /></StrictMode> : <Host />);
        expect(path()).toBe('/a');
        expect(calls).toEqual([]);

        fireEvent.click(screen.getByText('outside'));
        expect(path()).toBe('/b');
        expect(calls).toEqual([]);

        act(() => navigate('/c'));
        expect(calls).toEqual(['/w/c']);
        act(() => navigate('/b'));
        expect(calls).toEqual(['/w/c', '/w/b']);
    });
});

function Connected() {
    hostNavigate = useHostNavigate();
    return <ReactRouterConnector basePath="/widgets"><Spy /></ReactRouterConnector>;
}

const popped = (go: () => void) => act(async () => {
    const done = new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }));
    go();
    await done;
});

test('ReactRouterConnector adds no history entry of its own, on mount, outside navigation or Back', async () => {
    window.history.replaceState(null, '', '/widgets/a?x=1');
    const push = vi.spyOn(window.history, 'pushState');
    const entries = window.history.length;
    render(<BrowserRouter><Connected /></BrowserRouter>);
    expect(path()).toBe('/a');
    expect(push).toHaveBeenCalledTimes(0);
    expect(window.location.search).toBe('?x=1');

    act(() => hostNavigate('/widgets/b'));
    expect(path()).toBe('/b');
    expect(push).toHaveBeenCalledTimes(1);
    expect(window.history.length).toBe(entries + 1);

    await popped(() => window.history.back());
    expect(path()).toBe('/a');
    expect(push).toHaveBeenCalledTimes(1);

    await popped(() => window.history.forward());
    expect(path()).toBe('/b');
    expect(window.location.pathname).toBe('/widgets/b');

    act(() => navigate('/c'));
    expect(push).toHaveBeenCalledTimes(2);
    expect(window.location.pathname).toBe('/widgets/c');
});
