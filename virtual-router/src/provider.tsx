import { useReducer, createContext, useCallback, useContext, useMemo, useEffect, useRef, useState, ReactNode, Dispatch } from 'react';
import { reducer } from './state/reducer';
import { RouteContextData, Action, NavContext } from './types';
import { defaultState, defaultRoute } from './state/reducer';
import { matchPath } from './state/matchPath';
import { combinePaths } from './state/combinePaths';
import { createSyncAction } from './state/actions';
import { useBrowserLayoutEffect } from './useBrowserLayoutEffect';

export const PathContext = createContext(defaultState);
export const PathDispatchContext = createContext<Dispatch<Action<any>> | null>(null);
export const RouteContext = createContext<RouteContextData>(defaultRoute);

/**
 * Asked before every navigation with the path it would land on and the current one. Returns the
 * sentence to confirm with when the move would lose something (unsaved work), or null to let it through.
 */
export type NavigationBlocker = (nextPath: string, currentPath: string) => string | null;

/** A navigation a blocker held: the app shows `message` and calls proceed or cancel. */
export interface BlockedNavigation {
    readonly message: string;
    readonly nextPath: string;
    proceed(): void;
    cancel(): void;
}

/** What a nested provider, and the blocker hooks, need from the router they sit in. */
interface RouterHandle {
    readonly state: NavContext;
    /** Navigates after asking the blockers. */
    readonly dispatch: (action: Action<any>) => void;
    readonly register: (blocker: NavigationBlocker) => () => void;
    readonly held: BlockedNavigation | null;
}

const RouterContext = createContext<RouterHandle | null>(null);

interface PathProviderProps {
    path: string;
    children: ReactNode;
    basePath?: string;
    externalPath?: string;
    onChange?: (path: string) => void;
    /**
     * Inside another PathProvider, join its router instead of keeping one of its own: this provider's
     * location is the parent's under `basePath` (by default, the prefix of the parent's route it renders
     * in), its navigate, back and forward move the parent, and its blockers are asked about the parent's
     * navigations too. With no PathProvider above it, it keeps its own router as usual, starting at `path`.
     */
    join?: boolean;
}

function stripBasePath(basePath: string, fullPath: string): string {
    if (!basePath || basePath === '/') return fullPath;
    if (fullPath === basePath || fullPath.startsWith(basePath + '/') || fullPath.startsWith(basePath + '?') || fullPath.startsWith(basePath + '#')) {
        const stripped = fullPath.slice(basePath.length);
        return stripped === '' || stripped.startsWith('?') || stripped.startsWith('#') ? '/' + stripped : stripped;
    }
    return fullPath;
}

function prependBasePath(basePath: string, internalPath: string): string {
    if (!basePath || basePath === '/') return internalPath;
    if (internalPath === '/') return basePath;
    if (internalPath.startsWith('/?') || internalPath.startsWith('/#')) return basePath + internalPath.slice(1);
    return basePath + internalPath;
}

export function PathProvider(props: PathProviderProps) {
    const parent = useContext(RouterContext);
    const route = useContext(RouteContext);
    if (props.join && parent) {
        // The base is where this provider sits in the parent: given, or the prefix the parent's route matched.
        const base = props.basePath && props.basePath !== '/'
            ? props.basePath
            : route.routePath.endsWith('*') && route.routePath !== '*' ? (route as RouteContextData & { path?: string }).path ?? '/' : '/';
        return <JoinedProvider parent={parent} base={base} initialPath={props.path}>{props.children}</JoinedProvider>;
    }
    return <OwnProvider {...props} />;
}

function useBlockers() {
    const blockers = useRef(new Set<{ blocker: NavigationBlocker }>());
    // Each registration is its own entry: two components passing the same function each keep theirs.
    const register = useCallback((blocker: NavigationBlocker) => {
        const entry = { blocker };
        blockers.current.add(entry);
        return () => { blockers.current.delete(entry); };
    }, []);
    const ask = useCallback((next: string, current: string): string | null => {
        for (const { blocker } of blockers.current) {
            const message = blocker(next, current);
            if (message) return message;
        }
        return null;
    }, []);
    return { register, ask };
}

function OwnProvider({ path, children, basePath = '/', externalPath, onChange }: PathProviderProps) {
    const initialState = useMemo(() =>
        path ? { path: path, history: [], location: 0 } : defaultState,
        [path]
    );

    const [state, rawDispatch] = useReducer(reducer, initialState);
    // The path the host router is known to have: the last one it handed in or was told through onChange.
    const hostPathRef = useRef(state.path);

    // The state a navigation is judged against: kept current between a dispatch and the next render.
    const stateRef = useRef<NavContext>(state);
    useBrowserLayoutEffect(() => { stateRef.current = state; }, [state]);

    const { register, ask } = useBlockers();
    const [held, setHeld] = useState<{ action: Action<any>; message: string; nextPath: string } | null>(null);

    const apply = useCallback((action: Action<any>) => {
        stateRef.current = reducer(stateRef.current, action);
        rawDispatch(action);
    }, []);

    // Every navigation asks the blockers first; one that refuses holds the navigation for the app.
    const dispatch = useCallback((action: Action<any>) => {
        const current = stateRef.current;
        const next = reducer(current, action).path;
        if (next !== current.path) {
            const message = ask(next, current.path);
            if (message) {
                setHeld({ action, message, nextPath: next });
                return;
            }
        }
        apply(action);
    }, [ask, apply]);

    const blocked = useMemo<BlockedNavigation | null>(() => held && {
        message: held.message,
        nextPath: held.nextPath,
        proceed: () => {
            setHeld(null);
            apply(held.action);
        },
        cancel: () => setHeld(null),
    }, [held, apply]);

    // Sync from external router → internal state
    useEffect(() => {
        if (externalPath === undefined) return;
        const internalPath = stripBasePath(basePath, externalPath);
        hostPathRef.current = internalPath;
        if (internalPath !== state.path) {
            apply(createSyncAction(internalPath) as Action<any>);
        }
    }, [externalPath, basePath]);

    // Sync from internal navigation → external router: report a path the host does not have. While a move
    // still waits to render (the sync above, or a navigation of a child's effect) this render is outdated,
    // and the next one decides. It depends on the whole state: a move away and back before a render leaves
    // the path equal, and the host may have moved in between.
    useEffect(() => {
        if (!onChange || state.path !== stateRef.current.path || state.path === hostPathRef.current) return;
        hostPathRef.current = state.path;
        onChange(prependBasePath(basePath, state.path));
    }, [state, onChange, basePath]);

    // Memoize context values to prevent unnecessary re-renders
    const pathContextValue = useMemo(() => state, [state.path, state.history, state.location]);
    const routeContextValue = useMemo(() => {
        // Parse the current path to extract query, hash, etc.
        const match = matchPath('*', state.path);
        return {
            routePath: '*',
            data: {},
            query: match.query,
            hash: match.hash,
            path: match.path
        };
    }, [state.path]);
    const handle = useMemo<RouterHandle>(() => ({ state, dispatch, register, held: blocked }), [state, dispatch, register, blocked]);

    return (
        <RouterContext.Provider value={handle}>
            <PathContext.Provider value={pathContextValue}>
                <PathDispatchContext.Provider value={dispatch}>
                    <RouteContext.Provider value={routeContextValue}>
                        {children}
                    </RouteContext.Provider>
                </PathDispatchContext.Provider>
            </PathContext.Provider>
        </RouterContext.Provider>
    );
}

/**
 * A provider that is a view of its parent's router under `base`: no history of its own, so back and
 * forward are the parent's, and nothing has to be kept in sync.
 */
function JoinedProvider({ parent, base, initialPath, children }: { parent: RouterHandle; base: string; initialPath: string; children: ReactNode }) {
    const strip = useCallback((full: string) => stripBasePath(base, full), [base]);
    const parentState = parent.state;
    const state = useMemo<NavContext>(() => ({
        path: strip(parentState.path),
        history: parentState.history.map(strip),
        location: parentState.location,
        head: parentState.head === undefined ? undefined : strip(parentState.head),
    }), [parentState, strip]);

    const stateRef = useRef(state);
    stateRef.current = state;
    const parentDispatch = parent.dispatch;

    // A navigate resolves against this provider's path and moves the parent; back and forward are the
    // parent's own.
    const dispatch = useCallback((action: Action<any>) => {
        if (action.type === 'NAVIGATE' || action.type === 'SYNC') {
            const next = combinePaths(stateRef.current.path, action.payload as string);
            parentDispatch({ type: action.type, payload: prependBasePath(base, next) });
            return;
        }
        parentDispatch(action);
    }, [parentDispatch, base]);

    // A starting path, when the parent is at this provider's root: the embedding's initial location.
    useEffect(() => {
        if (initialPath && initialPath !== '/' && stateRef.current.path === '/') {
            parentDispatch(createSyncAction(prependBasePath(base, initialPath)) as Action<any>);
        }
        // Mount only: later changes to the starting path are not navigations.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Blockers are asked about the parent's navigations, in this provider's paths.
    const parentRegister = parent.register;
    const register = useCallback((blocker: NavigationBlocker) =>
        parentRegister((next, current) => blocker(strip(next), strip(current))), [parentRegister, strip]);

    const held = useMemo<BlockedNavigation | null>(() => parent.held && {
        message: parent.held.message,
        nextPath: strip(parent.held.nextPath),
        proceed: parent.held.proceed,
        cancel: parent.held.cancel,
    }, [parent.held, strip]);

    const routeContextValue = useMemo(() => {
        const match = matchPath('*', state.path);
        return { routePath: '*', data: {}, query: match.query, hash: match.hash, path: match.path };
    }, [state.path]);
    const handle = useMemo<RouterHandle>(() => ({ state, dispatch, register, held }), [state, dispatch, register, held]);

    return (
        <RouterContext.Provider value={handle}>
            <PathContext.Provider value={state}>
                <PathDispatchContext.Provider value={dispatch}>
                    <RouteContext.Provider value={routeContextValue}>
                        {children}
                    </RouteContext.Provider>
                </PathDispatchContext.Provider>
            </PathContext.Provider>
        </RouterContext.Provider>
    );
}

/**
 * Asks `blocker` before every navigation while the calling component is mounted, including the
 * navigations of a router this one has joined. Pass a stable function that reads current state.
 */
export function useNavigationBlocker(blocker: NavigationBlocker): void {
    const router = useContext(RouterContext);
    const register = router?.register;
    useEffect(() => register?.(blocker), [register, blocker]);
}

/** The navigation a blocker is holding, for the app to confirm or cancel; null when none is. */
export function useBlockedNavigation(): BlockedNavigation | null {
    return useContext(RouterContext)?.held ?? null;
}

