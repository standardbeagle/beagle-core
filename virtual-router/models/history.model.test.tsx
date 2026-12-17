// The virtual router's history against models/history.kdl: navigate, relative navigate, back and
// forward in every order the model allows, with the router's own hooks read after every step.
// A consumer effect depends on useNavigate()'s function, so a navigate that changes identity on every
// render shows as churn.
import { useEffect } from 'react';
import { vi } from 'vitest';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { defineHookDriver, hookModel, virtualRouter } from '../../tools/statewalk-react-hooks/src/index.ts';
import * as router from '../src/index';

vi.mock('react', async (importOriginal) =>
  (await import('../../tools/statewalk-react-hooks/src/react-instrument.ts')).instrumentReact(await importOriginal()));

const here = dirname(fileURLToPath(import.meta.url));

function useConsumer() {
  const path = router.usePath();
  const navigate = router.useNavigate();
  const nav = router.useNavigation();
  useEffect(() => {}, [navigate]);
  return { path, nav };
}

const DEPTH = 3;

hookModel(
  defineHookDriver<Record<string, never>, ReturnType<typeof useConsumer>, { next: number }>({
    name: 'virtual-router-history',
    hookMachine: 'Router',
    setup: () => ({ next: 0 }),
    router: () => virtualRouter(router, { initial: '/' }),
    hook: () => useConsumer(),
    actions: {
      navigate: ({ kit, setup }) => {
        const to = `/p${++setup.next}`;
        kit.router!.navigate(to);
        return { fields: { to } };
      },
      navigate_child: ({ kit }) => {
        const from = kit.router!.location();
        kit.router!.navigate('child');
        return { fields: { to: from === '/' ? '/child' : `${from}/child` } };
      },
    },
    observe: ({ phase, result }) => {
      if (phase !== 'Mounted' || !result) return { state: phase };
      const { history, location } = result.nav;
      // history is newest first; location counts back from the newest entry. back(k) lands on
      // history[location + k - 1]; forward(k) on history[location - k - 1], or on the path the router
      // left at location 0, which it does not keep, so that one is not reported.
      const fields: Record<string, unknown> = { path: result.path };
      for (let k = 1; k <= DEPTH; k++) {
        fields[`back${k}`] = history[location + k - 1] ?? '-';
        if (k > location) fields[`fwd${k}`] = '-';
        else if (location - k >= 1) fields[`fwd${k}`] = history[location - k - 1] ?? '-';
      }
      return { state: `B${history.length - location}F${location}`, fields };
    },
  }),
  { model: join(here, 'history.kdl') },
);
