import { useCallback } from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { OwnProvider, type HostAddress } from '../provider';
import type { ConnectorProps } from './types';

function useHostAddress(): HostAddress {
    const { searchStr, hash } = useLocation();
    return { search: searchStr, hash: hash && `#${hash}` };
}

export function TanStackRouterConnector({ basePath, children, path }: ConnectorProps) {
    const location = useLocation();
    const navigate = useNavigate();

    const handleChange = useCallback((newPath: string) => {
        navigate({ to: newPath });
    }, [navigate]);

    return (
        <OwnProvider
            path={path}
            basePath={basePath}
            externalPath={location.pathname}
            onChange={handleChange}
            useHostAddress={useHostAddress}
        >
            {children}
        </OwnProvider>
    );
}
