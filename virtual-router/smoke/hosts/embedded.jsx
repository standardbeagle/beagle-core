'use client';
// The embedded part every host shows: its page, and the address as the hooks read it.
import { Suspense, useEffect } from 'react';
import { Link, Route, Routes, usePath, useUrlHash, useUrlQuery } from '@standardbeagle/virtual-router';

function Query() {
    return <p id="query">{`query ${useUrlQuery()}`}</p>;
}

function Hash() {
    return <p id="hash">{`hash ${useUrlHash()}`}</p>;
}

/** Keeps every address that an effect of the page could act on. */
function Seen() {
    const query = useUrlQuery();
    const hash = useUrlHash();
    const seen = `${usePath()}${query.size ? `?${query}` : ''}${hash && `#${hash}`}`;
    useEffect(() => { (window.seen ??= []).push(seen); }, [seen]);
    return null;
}

function Path() {
    return <p id="path">{`path ${usePath()}`}</p>;
}

/** `reads`: with the new hooks ('suspended': below a Suspense, as a statically rendered Next.js page needs). */
export function Embedded({ reads = true }) {
    const address = <><Query /><Hash /><Seen /></>;
    return (
        <section>
            <Routes match="best">
                <Route path="/"><h1>start page</h1></Route>
                <Route path="/a"><h1>page a</h1></Route>
                <Route path="/b"><h1>page b</h1></Route>
            </Routes>
            <Path />
            {reads === 'suspended' ? <Suspense fallback={<p>reading</p>}>{address}</Suspense> : reads && address}
            <Link id="in-q2" to="?q=2">in ?q=2</Link>
            <Link id="in-b3" to="/b?q=3#x">in /b?q=3#x</Link>
            <Link id="in-b" to="/b">in /b</Link>
            <Link id="in-hash" to="#y">in #y</Link>
        </section>
    );
}
