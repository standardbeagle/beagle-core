// data-router's xpath navigation against the history model it shares with virtual-router: navigate,
// relative navigate, back and forward in every order, read through its own hooks after every step.
import { createElement, useEffect, type ReactNode } from 'react';
import { vi } from 'vitest';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { defineHookDriver, hookModel, virtualRouter } from '../../tools/statewalk-react-hooks/src/index.ts';
import { DataProvider } from '../src/provider';
import { useNavigate, useNavigation } from '../src/hooks/useNavigate';

vi.mock('react', async (importOriginal) =>
  (await import('../../tools/statewalk-react-hooks/src/react-instrument.ts')).instrumentReact(await importOriginal()));

const here = dirname(fileURLToPath(import.meta.url));
const DEPTH = 3;

// The router harness's shape over data-router: a provider taking the starting path, and navigation
// whose path is the xpath.
const asRouter = {
  PathProvider: ({ path, children }: { path: string; children: ReactNode }) => createElement(DataProvider, { initialXPath: path }, children),
  useNavigation: () => {
    const nav = useNavigation();
    return { ...nav, path: nav.xpath };
  },
};

function useConsumer() {
  const navigate = useNavigate();
  const nav = useNavigation();
  useEffect(() => {}, [navigate]);
  return { path: nav.xpath, nav };
}

hookModel(
  defineHookDriver<Record<string, never>, ReturnType<typeof useConsumer>, { next: number }>({
    name: 'data-router-history',
    hookMachine: 'Router',
    setup: () => ({ next: 0 }),
    router: () => virtualRouter(asRouter, { initial: '/' }),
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
