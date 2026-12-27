import React from 'react';
import type { ComponentProps } from 'react';
import { useCallback, useContext, useMemo, forwardRef, Children, isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import type { NavContext, RouteParams, SearchParams, NavigationObject } from './types.ts';
import { combineRoutes } from './state/combineRoutes.ts';
import { matchPath } from './state/matchPath.ts';
import { selectRoute } from './state/selectRoute.ts';
import { PathContext, PathDispatchContext, RouteContext } from './provider.tsx';
import { navigate, back, forward } from './state/actions.ts';

export { PathProvider, useNavigationBlocker, useBlockedNavigation, useUrlQuery, useUrlHash } from './provider.tsx';
export type { NavigationBlocker, BlockedNavigation } from './provider.tsx';
export { selectRoute, routeSpecificity } from './state/selectRoute.ts';
export { matchPath } from './state/matchPath.ts';
export { combinePaths } from './state/combinePaths.ts';
export type { ConnectorProps } from './connectors/types';

export function usePath(): string {
    const pathState = useContext(PathContext) as NavContext;
    // Extract just the path portion, without query parameters or hash
    const fullPath = pathState.path;
    const queryIndex = fullPath.indexOf('?');
    const hashIndex = fullPath.indexOf('#');
    
    let endIndex = fullPath.length;
    if (queryIndex !== -1) endIndex = Math.min(endIndex, queryIndex);
    if (hashIndex !== -1) endIndex = Math.min(endIndex, hashIndex);
    
    return fullPath.substring(0, endIndex);
}

export function useHistory(): readonly string[] {
    const pathState = useContext(PathContext);
    if (!pathState) {
        throw new Error('useHistory must be used within a PathProvider');
    }
    return pathState.history;
}

// The functions are stable for the provider's lifetime: a new one every render re-ran every effect and
// memo that depends on it.
export function useNavigate(): (url: string) => void {
    const dispatch = useContext(PathDispatchContext);
    if (!dispatch) {
        throw new Error('useNavigate must be used within a PathProvider');
    }
    return useCallback((path: string) => dispatch(navigate(path)), [dispatch]);
}

export function useNavigation(): NavigationObject {
    const dispatch = useContext(PathDispatchContext);
    const pathState = useContext(PathContext);

    if (!dispatch || !pathState) {
        throw new Error('useNavigation must be used within a PathProvider');
    }

    const go = useCallback((path: string) => dispatch(navigate(path)), [dispatch]);
    const goBack = useCallback((count: number = 1) => dispatch(back(count)), [dispatch]);
    const goForward = useCallback((count: number = 1) => dispatch(forward(count)), [dispatch]);

    // One object while the router state is unchanged: callers memoise on it.
    const { path, history, location } = pathState;
    return useMemo(() => ({
        navigate: go,
        back: goBack,
        forward: goForward,
        hasBack: location < history.length,
        hasForward: location > 0,
        path,
        history,
        location,
    }), [go, goBack, goForward, path, history, location]);
}

export function useParams<T extends RouteParams = RouteParams>(): T {
    const routeContext = useContext(RouteContext);
    if (!routeContext) {
        throw new Error('useParams must be used within a PathProvider');
    }
    return routeContext.data as T;
}

/**
 * The route's parameters as written in the path, not URL-decoded: for a parameter that carries its own
 * encoding (an id joined from escaped parts), which a decode before the split would break.
 */
export function useRawParams<T extends RouteParams = RouteParams>(): T {
    return (useContext(RouteContext).rawData ?? {}) as T;
}

export function useSearchParams(): SearchParams {
    const routeContext = useContext(RouteContext);
    if (!routeContext) {
        throw new Error('useSearchParams must be used within a PathProvider');
    }
    const { query, hash } = routeContext;
    // Keyed on the query string: a new URLSearchParams every render re-keys every memo built on it.
    return useMemo(() => ({ search: new URLSearchParams(query), hash, query }), [query, hash]);
}

// Export error handling from ErrorContext
export { useRouteError, useRouteErrors, ErrorProvider } from './ErrorContext';
export { RouterErrorBoundary } from './ErrorBoundary';

// Export form handling components
export { Form, SubmitButton, FormLink, useFormData, useFormSubmission } from './FormHandler';

interface LinkProps extends Omit<ComponentProps<'a'>, 'href' | 'onClick'> {
    to: string;
    children: ReactNode;
}

export const Link = forwardRef<HTMLAnchorElement, LinkProps>(({ to, children, ...rest }, ref) => {
    const navigate = useNavigate();

    const handleClick = (event: React.MouseEvent<HTMLAnchorElement, MouseEvent>) => {
        if (!event.defaultPrevented) {
            event.preventDefault();
            navigate(to);
        }
    };

    return (
        <a 
            {...rest}
            href={to}
            ref={ref}
            onClick={handleClick}
        >
            {children}
        </a>
    );
});

Link.displayName = 'Link';

interface RoutesProps {
    children?: ReactNode;
    /**
     * 'all' (the default) renders every matching route, so a wildcard layout and its page layer.
     * 'best' renders only the one most specific match, as React Router does: a literal segment wins over
     * a `:param` ('/:table/edit' over '/:table/:id'), so a keyword is never read as a parameter. Use
     * 'best' for sibling pages.
     */
    match?: 'best' | 'all';
}

export function Routes({ children, match = 'all' }: RoutesProps): ReactElement {
    const routeContext = useContext(RouteContext);
    const pathContext = useContext(PathContext);

    if (!routeContext || !pathContext) {
        throw new Error('Routes must be used within a PathProvider');
    }

    const routes: RouteRenderData[] = [];
    flattenRoutes(routes, children, routeContext.routePath, match);

    if (match === 'all') {
        const active = routes
            .map((route) => ({ ...route, match: matchPath(route.routePath, pathContext.path) }))
            .filter((route) => route.match.isMatch);
        return (
            <>
                {active.map(({ content, match }, index) => (
                    <RouteContext.Provider key={index} value={{ ...match }}>
                        {content}
                    </RouteContext.Provider>
                ))}
            </>
        );
    }

    const best = selectRoute(routes.map((route) => route.routePath), pathContext.path);
    if (!best) return <></>;
    const content = routes.find((route) => route.routePath === best.route)!.content;
    return <RouteContext.Provider value={{ ...best.match }}>{content}</RouteContext.Provider>;
}

interface RouteProps {
    path: string;
    /** What the route renders: `element`, or the Route's children when it has none. */
    element?: ReactNode;
    children?: ReactNode;
}

export function Route(_: RouteProps): ReactElement {
    return <></>;
}

interface RouteRenderData {
    routePath: string;
    content: ReactNode;
}

// Replaced by the consumer's bundler; the library build leaves it as written.
declare const process: { env: { NODE_ENV?: string } };

let warnedNotRoute = false;

function warnNotRoute() {
    if (warnedNotRoute) return;
    try {
        if (process.env.NODE_ENV === 'production') return;
    } catch {
        return; // No bundler and no Node: there is no development mode to tell.
    }
    warnedNotRoute = true;
    console.warn(
        '@standardbeagle/virtual-router: <Routes> has a child that is not a <Route>. With the default ' +
        'match="all" its children render at its `path` prop, or on every path without one; match="best" ' +
        'takes it only with a `path`. Use <Route path="..."> instead: a later major version may ignore it.',
    );
}

function flattenRoutes(result: RouteRenderData[], children: ReactNode, base: string, mode: 'best' | 'all') {
    Children.forEach(children, (element) => {
        if (!isValidElement(element)) return;

        if (element.type === React.Fragment) {
            flattenRoutes(result, (element.props as { children?: ReactNode }).children, base, mode);
            return;
        }

        const props = element.props as Partial<RouteProps>;
        const isRoute = element.type === Route;
        if (!isRoute) {
            warnNotRoute();
            // As since 1.2.0, any element is a route: a wrapper of your own around a path keeps working.
            // One without a path takes the enclosing route's, so it shows on every path; 'best' renders
            // one page only, and such a stray must not take that place.
            if (mode === 'best' && props.path === undefined) return;
        }

        result.push({
            routePath: combineRoutes(base, props.path as string),
            content: isRoute && props.element !== undefined ? props.element : props.children,
        });
    });
}
