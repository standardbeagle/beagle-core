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

// Next.js has no hook for the hash, and its navigations fire no event. They do give useSearchParams a new
// object, so this renders; getSnapshot is a new function each time, which makes React read it again after
// the commit, when Next.js has written the address.
function useHostAddress(): HostAddress {
    const query = useSearchParams()?.toString() ?? '';
    const hash = useSyncExternalStore(onHashChange, () => window.location.hash, () => '');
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
