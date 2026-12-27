// Navigations made in effects under a host router, by an app that reads neither query nor hash.
import { StrictMode, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { act, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { PathProvider, Route, Routes, useNavigate, useNavigation } from './index';

function Redirect({ to, layout }: { to: string; layout?: boolean }) {
    const navigate = useNavigate();
    (layout ? useLayoutEffect : useEffect)(() => navigate(to), [to]);
    return null;
}
const Here = () => <p data-testid="at">{useNavigation().path}</p>;

let pushes: string[];
let push: (to: string) => void;
function Host({ at, path, children }: { at: string; path?: string; children: ReactNode }) {
    const [address, setAddress] = useState(at);
    push = setAddress;
    return (
        <PathProvider path={path!} basePath="/w" externalPath={address} onChange={(to) => { pushes.push(to); setAddress(to); }}>
            <Here />
            {children}
        </PathProvider>
    );
}
const at = () => screen.getByTestId('at').textContent;

for (const strict of [false, true]) {
    const show = (page: ReactNode) => {
        pushes = [];
        render(strict ? <StrictMode>{page}</StrictMode> : page);
    };
    const mode = strict ? ' in StrictMode' : '';

    for (const layout of [false, true]) {
        test(`an index page redirects on mount${layout ? ' in a layout effect' : ''}${mode}`, () => {
            show(<Host at="/w" path="/"><Routes match="best"><Route path="/" element={<Redirect to="/home" layout={layout} />} /></Routes></Host>);
            expect(at()).toBe('/home');
            expect(pushes).toEqual(['/w/home']);
        });
    }

    test(`a page the router went to redirects${mode}`, () => {
        show(<Host at="/w/a" path="/a"><Routes match="best"><Route path="/b" element={<Redirect to="/c" />} /><Route path="/a" element={<Redirect to="/b" />} /></Routes></Host>);
        expect(at()).toBe('/c');
        expect(pushes.at(-1)).toBe('/w/c');
    });

    test(`a page the host went to redirects${mode}`, () => {
        show(<Host at="/w/a" path="/a"><Routes match="best"><Route path="/b" element={<Redirect to="/c" />} /></Routes></Host>);
        act(() => push('/w/b'));
        expect(at()).toBe('/c');
        expect(pushes).toEqual(['/w/c']);
    });

    test(`a joined router starts at its own path${mode}`, () => {
        show(<Host at="/w" path="/"><PathProvider path="/start" join><p /></PathProvider></Host>);
        expect(at()).toBe('/start');
        expect(pushes).toEqual(['/w/start']);
    });
}
