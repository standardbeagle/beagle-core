'use client';
import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { NextRouterConnector } from '@standardbeagle/virtual-router/connectors/nextjs';
import { Embedded } from './embedded.jsx';

export function Host({ base, reads }) {
    const router = useRouter();
    return (
        <main>
            <NextLink id="host-q9" href={`${base}/a?q=9`}>host ?q=9</NextLink>
            <button id="host-replace" onClick={() => router.replace(`${base}/b?q=8`)}>host replace</button>
            <NextRouterConnector basePath={base}><Embedded reads={reads} /></NextRouterConnector>
        </main>
    );
}
