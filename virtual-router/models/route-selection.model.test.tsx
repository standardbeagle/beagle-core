// Routes match="best" over edit-db's data-panel route table, against models/route-selection.kdl.
import { useContext, type ReactNode } from 'react';
import { vi } from 'vitest';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { defineHookDriver, hookModel, virtualRouter } from '../../tools/statewalk-react-hooks/src/index.ts';
import * as router from '../src/index';
import { RouteContext } from '../src/provider';

vi.mock('react', async (importOriginal) =>
  (await import('../../tools/statewalk-react-hooks/src/react-instrument.ts')).instrumentReact(await importOriginal()));

const here = dirname(fileURLToPath(import.meta.url));

// What renders: the route's name and the parameters it was given.
const shown: { screen: string; params: Record<string, string | undefined>; query: string } = { screen: 'None', params: {}, query: '' };
function Screen({ name }: { name: string }) {
  const route = useContext(RouteContext);
  shown.screen = name;
  shown.params = route.data;
  shown.query = route.query;
  return null;
}

function Panel({ children }: { children: ReactNode }) {
  return (
    <>
      <router.Routes match="best">
        <router.Route path="/:table/from/:filterTable/:id/edit/:editId" element={<Screen name="EditRow" />} />
        <router.Route path="/:table/from/:filterTable/:id" element={<Screen name="Record" />} />
        <router.Route path="/:table/:id/edit/:editId" element={<Screen name="EditRow" />} />
        <router.Route path="/:table/:id" element={<Screen name="Record" />} />
        <router.Route path="/:table/edit/:editId" element={<Screen name="EditRow" />} />
        <router.Route path="/:table/edit" element={<Screen name="Create" />} />
        <router.Route path="/:table" element={<Screen name="Grid" />} />
        <router.Route path="/" element={<Screen name="Start" />} />
        <router.Route path="/*" element={<Screen name="Start" />} />
      </router.Routes>
      {children}
    </>
  );
}

const go = (to: string) => ({ kit }: { kit: { router?: { navigate(to: string): unknown } } }) => {
  kit.router!.navigate(to);
};

hookModel(
  defineHookDriver({
    name: 'route-selection',
    hookMachine: 'Screen',
    router: () => virtualRouter(router, { initial: '/' }),
    wrapper: () => Panel,
    hook: () => router.usePath(),
    actions: {
      open_table: go('/orders'),
      open_create: go('edit'),
      open_record: go('5'),
      edit_record: go('edit/9'),
      close: ({ kit }) => {
        kit.router!.navigate(shown.screen === 'EditRow' ? '../..' : '..');
      },
      filter: go('?filter=x'),
    },
    observe: ({ phase }) => {
      if (phase !== 'Mounted') return { state: phase };
      const p = shown.params;
      return {
        state: shown.screen,
        fields: { table: p.table ?? '-', id: p.id ?? '-', editId: p.editId ?? '-', filtered: shown.query ? 1 : 0 },
      };
    },
  }),
  { model: join(here, 'route-selection.kdl') },
);
