import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { OwnProvider, type HostAddress } from '../provider';
import type { ConnectorProps } from './types';

function useHostAddress(): HostAddress {
    const { search = '', hash = '' } = useLocation();
    return { search, hash };
}

export function ReactRouterConnector({ basePath, children, path }: ConnectorProps) {
    const location = useLocation();
    const navigate = useNavigate();

    const handleChange = useCallback((newPath: string) => {
        navigate(newPath);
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
