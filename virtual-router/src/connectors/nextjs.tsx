import { useCallback, useSyncExternalStore } from 'react';
// With the extension: Next.js has no export map, and its pages router loads this package in plain Node.
import { usePathname, useRouter, useSearchParams } from 'next/navigation.js';
import { OwnProvider, type HostAddress } from '../provider';
import type { ConnectorProps } from './types';

function onHashChange(notify: () => void) {
    window.addEventListener('hashchange', notify);
    window.addEventListener('popstate', notify);
    return () => {
        window.removeEventListener('hashchange', notify);
        window.removeEventListener('popstate', notify);
    };
}

const plain = (path: string) => {
    try {
        return decodeURI(path).replace(/\/$/, '');
    } catch {
        return path.replace(/\/$/, '');
    }
};

// Next.js has no hook for the hash, and its navigations fire no event. They do give useSearchParams a new
// object, so this renders; getSnapshot is a new function each time, which makes React read it again after
// the commit, when Next.js has written the address. Until the browser's address is the one Next.js renders
// (it is behind on a push and ahead on Back) its hash belongs to another page, and this one's is unknown.
function useHostAddress(): HostAddress {
    const pathname = usePathname() ?? '';
    const query = useSearchParams()?.toString() ?? '';
    const hash = useSyncExternalStore(onHashChange, () => {
        const { pathname: path, search, hash } = window.location;
        // The end of the path: Next.js leaves the basePath of its configuration out.
        return plain(path).endsWith(plain(pathname)) && new URLSearchParams(search).toString() === query ? hash : null;
    }, () => '');
    return { search: query && `?${query}`, hash };
}

export function NextRouterConnector({ basePath, children, path }: ConnectorProps) {
    const pathname = usePathname();
    const router = useRouter();

    const handleChange = useCallback((newPath: string) => {
        router.push(newPath);
    }, [router]);

    return (
        <OwnProvider
            path={path}
            basePath={basePath}
            // null in the pages router while it does not know the address of a dynamic page yet.
            externalPath={pathname ?? undefined}
            onChange={handleChange}
            useHostAddress={useHostAddress}
        >
            {children}
        </OwnProvider>
    );
}
