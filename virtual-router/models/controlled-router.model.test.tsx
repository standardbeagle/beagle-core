// A controlled PathProvider and its host against models/controlled-router.kdl, with a new onChange on
// every host render (as an inline callback or react-router's useNavigate gives) and with a stable one.
// The unprotected variant reports every move of the router, whoever made it; the model must refuse it.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { expect, vi } from 'vitest';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { defineHookDriver, hookModel, type HookModelOptions } from '../../tools/statewalk-react-hooks/src/index.ts';
import * as router from '../src/index';

vi.mock('react', async (importOriginal) =>
  (await import('../../tools/statewalk-react-hooks/src/react-instrument.ts')).instrumentReact(await importOriginal()));

const here = dirname(fileURLToPath(import.meta.url));
type Variant = 'inline' | 'stable' | 'unprotected';

interface World {
  host: string;
  setHost: (path: string) => void;
  rerenderHost: () => void;
  navigate: (path: string) => void;
  reports: number;
  /** Where the host goes when told of a path; null refuses. */
  answer: (path: string) => string | null;
  /** Navigated to right after the provider has taken over a new host path, before it renders it. */
  crossing: string | null;
}
let world: World;

function onReport(next: string) {
  world.reports++;
  // Two routers correcting each other would never settle; the count has already failed the step.
  if (world.reports > 5) return;
  const to = world.answer(next);
  if (to !== null) world.setHost(to);
}

function Crossing({ page }: { page: string }) {
  useEffect(() => {
    const to = world.crossing;
    world.crossing = null;
    if (to !== null) world.navigate(to);
  }, [page]);
  return null;
}

function EveryMove() {
  const path = router.usePath();
  const last = useRef(path);
  useEffect(() => {
    if (path === last.current) return;
    last.current = path;
    onReport(`/w${path}`);
  }, [path]);
  return null;
}

const hostOf = (variant: Variant) => function Host({ children }: { children: ReactNode }) {
  const [page, setPage] = useState('/w/a');
  const [, setTick] = useState(0);
  world.host = page;
  world.setHost = setPage;
  world.rerenderHost = () => setTick((n) => n + 1);
  const inline = (next: string) => onReport(next);
  const stable = useCallback(inline, []);
  const guarded = variant !== 'unprotected';
  return (
    <>
      <router.PathProvider
        path={guarded ? '/' : '/a'}
        basePath="/w"
        externalPath={page}
        onChange={guarded ? (variant === 'stable' ? stable : inline) : undefined}
      >
        {guarded ? null : <EveryMove />}
        {children}
      </router.PathProvider>
      <Crossing page={page} />
    </>
  );
};

function useInside() {
  const path = router.usePath();
  world.navigate = router.useNavigate();
  return path;
}

const PAIRS: Record<string, string> = {
  '/w/a /a': 'A', '/w/b /b': 'B', '/w/a /b': 'HostARouterB', '/w/b /a': 'HostBRouterA',
};

/** Each step counts its own reports. */
const step = (run: () => void) => () => {
  world.reports = 0;
  world.answer = (path) => path;
  run();
};
const answering = (answer: World['answer'], to: string) => step(() => {
  world.answer = answer;
  world.navigate(to);
});

const driver = (variant: Variant) => defineHookDriver<Record<string, never>, string>({
  name: `controlled-router-${variant}`,
  hookMachine: 'Pair',
  setup: () => {
    world = {
      host: '', setHost: () => {}, rerenderHost: () => {}, navigate: () => {},
      reports: 0, answer: (path) => path, crossing: null,
    };
    return world;
  },
  wrapper: () => hostOf(variant),
  hook: () => useInside(),
  actions: {
    host_rerender: step(() => world.rerenderHost()),
    outside_a: step(() => world.setHost('/w/a')),
    outside_b: step(() => world.setHost('/w/b')),
    inside_a: step(() => world.navigate('/a')),
    inside_b: step(() => world.navigate('/b')),
    inside_a_refused: answering(() => null, '/a'),
    inside_b_refused: answering(() => null, '/b'),
    inside_rewritten: answering(() => '/w/b', '/old'),
    both_at_once: step(() => {
      world.setHost('/w/b');
      world.navigate('/c');
    }),
    crossed: step(() => {
      world.crossing = '/a';
      world.setHost('/w/b');
    }),
  },
  observe: ({ phase, result }) => {
    if (phase !== 'Mounted') return { state: phase };
    const pair = `${world.host} ${result}`;
    return { state: PAIRS[pair] ?? `Host and router at ${pair}`, fields: { reports: world.reports } };
  },
});

const check = (variant: Variant, verify?: HookModelOptions['verify']) => hookModel(driver(variant), {
  model: join(here, 'controlled-router.kdl'),
  name: `statewalk controlled-router.kdl, ${variant}`,
  verify,
});

check('inline');
check('stable');
check('unprotected', (run) => {
  expect(run.ok).toBe(false);
  expect(run.summary.errors).toBe(0);
  expect(run.summary.passed).toBeGreaterThan(0);
  const echoes = run.scenarios.filter(({ failure }) => /outside_b/.test(failure?.at ?? '')
    && failure!.mismatches?.some((m) => /reports/.test(m.instance + m.expected + m.observed)));
  expect(echoes.length).toBeGreaterThan(0);
});
