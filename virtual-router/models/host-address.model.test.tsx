// A connector's router against models/host-address.kdl: the real connector and provider over a host router
// that keeps its history in memory. Three variants without a protection must be refused by the model:
// `path-only` syncs the path without the query, `start-route` starts at a fixed route instead of the
// host's page, `echo` reports every move, whoever made it.
import { act } from '@testing-library/react';
import { StrictMode, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { expect, vi } from 'vitest';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { defineHookDriver, hookModel, type HookModelOptions } from '../../tools/statewalk-react-hooks/src/index.ts';
import * as router from '../src/index';
import { ReactRouterConnector } from '../src/connectors/react-router';

type Variant = 'inline' | 'path-only' | 'start-route' | 'echo';

/** The host's router: a history of addresses, as the browser keeps them. */
class HostHistory {
  entries = ['/w/a?q=1'];
  index = 0;
  listeners = new Set<() => void>();
  subscribe = (notify: () => void) => {
    this.listeners.add(notify);
    return () => { this.listeners.delete(notify); };
  };
  address = () => this.entries[this.index];
  changed() { for (const notify of [...this.listeners]) notify(); }
  push(to: string) {
    this.entries = [...this.entries.slice(0, this.index + 1), to];
    this.index++;
    this.changed();
  }
  replace(to: string) {
    this.entries[this.index] = to;
    this.changed();
  }
  back() {
    this.index = Math.max(0, this.index - 1);
    this.changed();
  }
}

interface World {
  host: HostHistory;
  root: Root | null;
  container: HTMLElement;
  reading: boolean;
  navigate: (path: string) => void;
  path: string;
  /** The address the host last rendered. */
  taken: string;
  /** Lets the script see whether the router has settled. */
  settle: () => void;
  reports: number;
  /** The address the host leaves as soon as it has rendered it, as a guard does. */
  bounce: string | null;
  /** The addresses it left so in this step, and how often the router sent it to one of them after that. */
  left: string[];
  abandoned: number;
  shown: string[];
  /** What is still to happen in this step, each once the router shows the host's address. */
  script: Array<() => void>;
}
let world: World;

function useHost() {
  const at = useSyncExternalStore(world.host.subscribe, world.host.address, world.host.address);
  useLayoutEffect(() => {
    if (at !== world.bounce) return;
    world.bounce = null;
    world.left.push(at);
    world.host.back();
  }, [at]);
  useEffect(() => {
    world.taken = at;
    world.settle();
  }, [at]);
  return at;
}

vi.mock('react-router-dom', () => ({
  useLocation: () => {
    const { pathname, search, hash } = new URL(useHost(), 'http://host');
    return { pathname, search, hash };
  },
  // A new function on every render, as react-router gives after each of its moves.
  useNavigate: () => (to: string) => report(to),
}));

function report(to: string) {
  world.reports++;
  if (world.left.includes(to)) world.abandoned++;
  // Two routers correcting each other would never settle; the count has already failed the step.
  if (world.reports < 6) world.host.push(to);
}

const address = (path: string, query: URLSearchParams, hash: string) =>
  path + (query.size ? `?${query}` : '') + (hash && `#${hash}`);

function Reader() {
  const shown = address(router.usePath(), router.useUrlQuery(), router.useUrlHash());
  const navigate = router.useNavigate();
  useEffect(() => {
    world.shown.push(shown);
    world.settle();
    // As an app does that puts a wrong query right.
    if (shown.endsWith('?q=wrong')) navigate('?q=1');
  }, [shown, navigate]);
  return <>{shown}</>;
}

function Inside() {
  const navigate = router.useNavigate();
  world.navigate = navigate;
  const path = router.usePath();
  useEffect(() => {
    // As an app does with a page that has moved.
    if (path === '/old') navigate('/a?q=1');
  }, [path, navigate]);
  useEffect(() => {
    world.path = path;
    world.settle();
  });
  // By path, as the page of a route has it: a new page mounts a new reader.
  return world.reading ? <Reader key={path} /> : null;
}

function EveryMove() {
  const { path } = router.useNavigation();
  const last = useRef<string | null>(null);
  useEffect(() => {
    // The page it starts on is no move.
    if (last.current === null ? path !== inside() : path === last.current) return;
    if (last.current !== null) report(`/w${path}`);
    last.current = path;
  }, [path]);
  return null;
}

/** The user's next move, after the last one has settled. */
function Script() {
  const [, setTick] = useState(0);
  world.settle = () => setTick((n) => n + 1);
  useEffect(() => {
    const path = inside();
    const settled = world.taken === world.host.address() && world.container.textContent === (world.reading ? path : '') && world.path === path.split(/[?#]/)[0];
    if (settled) world.script.shift()?.();
  });
  return null;
}

function PathOnly({ children }: { children: ReactNode }) {
  const { pathname } = new URL(useHost(), 'http://host');
  return <router.PathProvider basePath="/w" externalPath={pathname} onChange={report}>{children}</router.PathProvider>;
}

const app = (variant: Variant) => variant === 'path-only'
  ? <PathOnly><Inside /></PathOnly>
  : (
    <ReactRouterConnector basePath="/w" path={variant === 'start-route' ? '/' : undefined}>
      <Inside />
      {variant === 'echo' && <EveryMove />}
    </ReactRouterConnector>
  );

const STATES: Record<string, string> = {
  '/a': 'A', '/a?q=1': 'A1', '/a?q=2': 'A2', '/a?q=2#top': 'AH', '/b?q=1': 'B1',
};
/** The host's address as the router writes it. */
const inside = () => world.host.address().slice('/w'.length);

const driver = (variant: Variant) => {
  const render = (strict: boolean) => {
    const page = <>{app(variant)}<Script key="script" /></>;
    return strict ? <StrictMode>{page}</StrictMode> : page;
  };
  let strictly = false;
  const show = () => world.root!.render(render(strictly));
  let allowed: string[] = [];
  /** One step: it counts its own reports, and may show the addresses the host has on the way. */
  const step = (first: () => void, ...then: Array<() => void>) => () => {
    world.reports = 0;
    world.bounce = null;
    world.left = [];
    world.abandoned = 0;
    world.shown = [];
    world.script = [...then];
    allowed = [inside()];
    first();
  };
  const reading = (on: boolean) => () => {
    world.reading = on;
    show();
  };
  const open = (strict: boolean, at = '/a?q=1') => step(() => {
    strictly = strict;
    world.host.entries = [`/w${at}`];
    allowed.push(at);
    world.root = createRoot(world.container);
    show();
  });
  const hydrate = (strict: boolean) => step(() => {
    strictly = strict;
    world.root = hydrateRoot(world.container, render(strict), { onRecoverableError: () => { world.shown.push('hydration mismatch'); } });
  });
  const bounce = (to: string, move: () => void) => () => {
    allowed.push(to);
    world.bounce = `/w${to}`;
    move();
  };
  const hostBounce = (to: string) => bounce(to, () => world.host.push(`/w${to}`));
  const targets = Object.entries(STATES).flatMap(([path, name]) => {
    const go = () => world.navigate(path);
    const back = () => world.host.back();
    return [
      [`host_push_${name}`, step(() => world.host.push(`/w${path}`))],
      [`host_replace_${name}`, step(() => world.host.replace(`/w${path}`))],
      [`inside_${name}`, step(go)],
      [`inside_${name}_back_again`, step(go, back, go)],
      [`unread_${name}`, step(reading(false), () => world.host.push(`/w${path}`), reading(true))],
      [`unread_inside_${name}_back`, step(reading(false), go, back, reading(true))],
    ];
  });
  return defineHookDriver({
    name: `host-address-${variant}`,
    hookMachine: 'Address',
    fakeTimers: false,
    setup: async () => {
      await act(async () => world?.root?.unmount());
      world = {
        host: new HostHistory(), root: null, container: document.createElement('div'),
        reading: true, navigate: () => {}, path: '', taken: '', settle: () => {}, reports: 0, bounce: null, left: [], abandoned: 0, shown: [], script: [],
      };
      return world;
    },
    hook: () => null,
    actions: {
      open: open(false),
      open_strict: open(true),
      open_wrong: open(false, '/a?q=wrong'),
      open_wrong_strict: open(true, '/a?q=wrong'),
      open_old: open(false, '/old'),
      open_old_strict: open(true, '/old'),
      serve: step(() => {
        const error = console.error;
        // This runs beside a DOM, where React 18 warns about layout effects; server-render.test.tsx has none.
        console.error = () => {};
        world.container.innerHTML = renderToString(render(false));
        console.error = error;
      }),
      hydrate: hydrate(false),
      hydrate_strict: hydrate(true),
      host_rerender: step(show),
      host_push_back: step(() => {
        allowed.push('/c?q=3');
        world.host.push('/w/c?q=3');
      }, () => world.host.back()),
      host_push_wrong: step(() => {
        allowed.push('/a?q=wrong');
        world.host.push('/w/a?q=wrong');
      }),
      host_push_old: step(() => {
        allowed.push('/old');
        world.host.push('/w/old');
      }),
      unread_old: step(reading(false), () => world.host.push('/w/old'), reading(true)),
      agreed_A2: step(() => {
        world.host.push('/w/a?q=2');
        world.navigate('/a?q=2');
      }),
      host_bounce: step(hostBounce('/c?q=3')),
      unread_host_bounce: step(reading(false), hostBounce('/c?q=3'), reading(true)),
      host_bounce_query: step(hostBounce('/a?q=3')),
      inside_refused: step(bounce('/c?q=3', () => world.navigate('/c?q=3'))),
      crossed: step(() => {
        world.host.push('/w/b?q=1');
        world.navigate('/c?q=3');
        allowed.push('/c?q=3');
      }),
      ...Object.fromEntries(targets),
    },
    observe: () => {
      if (!world.container.innerHTML && !world.root) return { state: 'None' };
      const shown = world.container.textContent!;
      const strays = world.shown.filter((address) => ![...allowed, inside()].includes(address));
      if (world.script.length) return { state: `Stuck at ${shown}, host at ${inside()}` };
      const state = shown !== inside() ? `Host at ${inside()}, router at ${shown}` : world.root ? STATES[shown] ?? `Both at ${shown}` : 'Served';
      return { state, fields: { reports: world.reports, strays: strays.length, abandoned: world.abandoned } };
    },
  });
};

const check = (variant: Variant, verify?: HookModelOptions['verify']) => hookModel(driver(variant), {
  model: join(dirname(fileURLToPath(import.meta.url)), 'host-address.kdl'),
  name: `statewalk host-address.kdl, ${variant}`,
  verify,
  timeout: 300_000,
});

/** The model refuses the variant, at a step of this kind, and not because the driver failed. */
const refusedAt = (action: RegExp): HookModelOptions['verify'] => (run) => {
  expect(run.ok).toBe(false);
  expect(run.scenarios.filter(({ outcome }) => outcome === 'error').map(({ failure }) => failure?.message)).toEqual([]);
  expect(run.scenarios.filter(({ failure }) => action.test(failure?.at ?? '')).length).toBeGreaterThan(0);
};

check('inline');
check('path-only', refusedAt(/open/));
check('start-route', refusedAt(/serve/));
check('echo', refusedAt(/host_push/));
