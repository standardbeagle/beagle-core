import { useReducer, createContext, useCallback, useContext, useMemo, useEffect, useRef, useState, useSyncExternalStore, ReactNode, Dispatch } from 'react';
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
    /** The router that owns the location: this one, or the one it has joined. */
    readonly root: RootLocation;
}

/** The query and hash of the host's address as written in it: '?a=1' and '#top', or ''. */
export interface HostAddress {
    readonly search: string;
    /** null while the host does not know it yet. */
    readonly hash: string | null;
}

interface RootLocation {
    /** The router's path, with the query and hash it has itself. */
    readonly path: string;
    /** The host's path as the router writes it; undefined without a host. */
    readonly hostPath?: string;
    /** A hook of the host's router. Only components that read the query or hash run it. */
    readonly useHostAddress: () => HostAddress | null;
    /** Tells the router the query and hash a reading component found in the host. */
    readonly read: (suffix: string, hostPath: string) => void;
    /** Counts a component that reads them; the result ends it. */
    readonly addReader: () => () => void;
}

const RouterContext = createContext<RouterHandle | null>(null);

interface PathProviderProps {
    /** The path to start at. Without one the router starts at `externalPath`, or at '/'. */
    path?: string;
    children: ReactNode;
    basePath?: string;
    /** The host router's path, for a router that follows it. */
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

/** The path part and what follows it: ['/a', '?x=1#top']. */
function splitSuffix(path: string): [string, string] {
    const cut = path.search(/[?#]/);
    return cut === -1 ? [path, ''] : [path.slice(0, cut), path.slice(cut)];
}

/** The same place, though a host may write it encoded or with a trailing slash. */
function samePath(a: string, b: string): boolean {
    const plain = (path: string) => {
        const [base] = splitSuffix(path);
        const trimmed = base.length > 1 ? base.replace(/\/$/, '') : base;
        try {
            return decodeURI(trimmed);
        } catch {
            return trimmed;
        }
    };
    return plain(a) === plain(b);
}

export function PathProvider(props: PathProviderProps) {
    const parent = useContext(RouterContext);
    const route = useContext(RouteContext);
    if (props.join && parent) {
        // The base is where this provider sits in the parent: given, or the prefix the parent's route matched.
        const base = props.basePath && props.basePath !== '/'
            ? props.basePath
            : route.routePath.endsWith('*') && route.routePath !== '*' ? (route as RouteContextData & { path?: string }).path ?? '/' : '/';
        return <JoinedProvider parent={parent} base={base} initialPath={props.path ?? '/'}>{props.children}</JoinedProvider>;
    }
    return <OwnProvider {...props} />;
}

const useNoHostAddress = () => null;

interface OwnProviderProps extends PathProviderProps {
    /**
     * For the connectors, whose `externalPath` has no query or hash: reads those from the host's router.
     * A hook that components call, not a value: in Next.js a component that reads the query opts its page
     * out of static rendering, which only a component that asks for the query may do.
     */
    useHostAddress?: () => HostAddress | null;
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

/** A provider with a router of its own. The connectors use it directly, to pass `useHostAddress`. */
export function OwnProvider({ path, children, basePath = '/', externalPath, onChange, useHostAddress = useNoHostAddress }: OwnProviderProps) {
    const [state, rawDispatch] = useReducer(reducer, undefined, (): NavContext => {
        const start = path === undefined && externalPath !== undefined ? stripBasePath(basePath, externalPath) : path;
        return start ? { path: start, history: [], location: 0 } : defaultState;
    });
    // The path the host router is known to have: the last one it handed in or was told through onChange.
    const hostPathRef = useRef(state.path);

    // The state a navigation is judged against: where the router is after every move so far, rendered or not.
    // Only `move` changes it. A render can show a state between two moves and must not take it back there.
    const stateRef = useRef<NavContext>(state);
    // Whose move brought it there. A move of the app is owed to the host; one taken from the host never is,
    // and the host's next address replaces it, whether this one was rendered or not.
    const movedBy = useRef<'app' | 'host'>('app');

    const { register, ask } = useBlockers();
    const [held, setHeld] = useState<{ action: Action<any>; message: string; nextPath: string } | null>(null);

    const move = useCallback((by: 'app' | 'host', action: Action<any>) => {
        const next = reducer(stateRef.current, action);
        // A navigation to where the router is already does not make the host's move the app's.
        if (by === 'host' || next.path !== stateRef.current.path) movedBy.current = by;
        stateRef.current = next;
        rawDispatch(action);
    }, []);
    const followHost = useCallback((full: string) => {
        hostPathRef.current = full;
        move('host', createSyncAction(full) as Action<any>);
    }, [move]);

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
        move('app', action);
    }, [ask, move]);

    const blocked = useMemo<BlockedNavigation | null>(() => held && {
        message: held.message,
        nextPath: held.nextPath,
        proceed: () => {
            setHeld(null);
            move('app', held.action);
        },
        cancel: () => setHeld(null),
    }, [held, move]);

    // The host's query and hash, known only while a component reads them. Without a reader the router
    // follows the host's path alone.
    const readers = useRef(0);
    const suffixRef = useRef('');
    const lastRead = useRef<string | null>(null);

    // Called before the effects of the components that see the new query, so that a navigation in one of
    // them starts from it. Another path is left to the sync below, and so is a move that is not reported yet.
    const read = useCallback((next: string, path: string) => {
        const full = path + next;
        const before = lastRead.current;
        // Another reader brought this already; the router may have moved on since.
        if (full === before) return;
        lastRead.current = full;
        suffixRef.current = next;
        const current = stateRef.current.path;
        if (current === full) {
            // The host moved here too. A first reader cannot tell: the host may still have to make the
            // router's last move but one, and then this one must be reported.
            if (before !== null) hostPathRef.current = full;
        } else if (current === hostPathRef.current && samePath(current, path)) {
            followHost(full);
        }
    }, [followHost]);
    const addReader = useCallback(() => {
        readers.current += 1;
        return () => {
            readers.current -= 1;
            if (readers.current === 0) {
                suffixRef.current = '';
                lastRead.current = null;
            }
        };
    }, []);

    // Sync from external router → internal state
    const hostPath = externalPath === undefined ? undefined : stripBasePath(basePath, externalPath);
    useEffect(() => {
        if (hostPath === undefined) return;
        const full = hostPath + suffixRef.current;
        // The router took this address already (in `read`), or told the host of it. Any move since is the
        // app's, and still to be reported.
        if (full === hostPathRef.current) return;
        // The app reached it by itself in this render, and an effect of a child may have gone on from it.
        if (movedBy.current === 'app' && full === state.path) {
            hostPathRef.current = full;
            return;
        }
        followHost(full);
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
    const root = useMemo<RootLocation>(() => ({ path: state.path, hostPath, useHostAddress, read, addReader }),
        [state.path, hostPath, useHostAddress, read, addReader]);
    const handle = useMemo<RouterHandle>(() => ({ state, dispatch, register, held: blocked, root }), [state, dispatch, register, blocked, root]);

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
    const root = parent.root;
    const handle = useMemo<RouterHandle>(() => ({ state, dispatch, register, held, root }), [state, dispatch, register, held, root]);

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

/** The hash of the router's path if it is at the host's path and query, else ''. */
function ownHash(path: string, hostPath: string | undefined, hostSearch: string): string {
    const [, suffix] = splitSuffix(path);
    const [search, ...hash] = suffix.split('#');
    const same = hostPath !== undefined && samePath(path, hostPath)
        && new URLSearchParams(search).toString() === new URLSearchParams(hostSearch).toString();
    return same && hash.length ? `#${hash.join('#')}` : '';
}

/**
 * The query and hash of the address: the host's under a connector, else the router's own. While the router
 * is on a path the host has not followed to yet, or the host on one the router has not, the router's own
 * belong to the path that is shown.
 */
function useAddressSuffix(): string {
    const root = useContext(RouterContext)?.root;
    // The hook is the provider's for its whole life, so a component always runs the same one.
    const host = (root?.useHostAddress ?? useNoHostAddress)();
    const hostPath = root?.hostPath;
    const hostAt = host && hostPath + host.search;
    const last = useRef<{ at: string | null; hash: string }>({ at: null, hash: '' });
    // A hash the host does not know yet: as it was at the same address, that of the router's own move, or none.
    const hash = host && (host.hash ?? (last.current.at === hostAt ? last.current.hash : ownHash(root!.path, hostPath, host.search)));
    const hostSuffix = host && host.search + hash;
    const addReader = root?.addReader;
    const read = root?.read;
    useBrowserLayoutEffect(() => { last.current = { at: hostAt, hash: hash ?? '' }; }, [hostAt, hash]);
    useBrowserLayoutEffect(() => addReader?.(), [addReader]);
    useBrowserLayoutEffect(() => {
        if (hostSuffix !== null && hostPath !== undefined) read?.(hostSuffix, hostPath);
    }, [read, hostSuffix, hostPath]);

    if (!root) return '';
    if (hostSuffix !== null && hostPath !== undefined && samePath(root.path, hostPath)) return hostSuffix;
    return splitSuffix(root.path)[1];
}

/**
 * The query of the address, also when only the query changes. Under a connector it is the query of the
 * host's address; without a host it is the query of the router's own path.
 */
export function useUrlQuery(): URLSearchParams {
    const [search] = useAddressSuffix().split('#');
    return useMemo(() => new URLSearchParams(search), [search]);
}

const neverChanges = () => () => {};

/**
 * The hash of the address without its '#', also when only the hash changes. A browser does not send it to
 * the server, so under a connector it is '' there and while the page hydrates.
 */
export function useUrlHash(): string {
    const suffix = useAddressSuffix();
    const cut = suffix.indexOf('#');
    const hash = cut === -1 ? '' : suffix.slice(cut + 1);
    const hosted = useContext(RouterContext)?.root.hostPath !== undefined;
    return useSyncExternalStore(neverChanges, () => hash, () => (hosted ? '' : hash));
}
