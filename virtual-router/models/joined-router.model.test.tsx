// A joined PathProvider inside a host router, against models/joined-router.kdl: the editor and the host
// each register a blocker while they hold unsaved work, and navigations start on either side.
import { useCallback, type ReactNode } from 'react';
import { vi } from 'vitest';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { defineHookDriver, hookModel } from '../../tools/statewalk-react-hooks/src/index.ts';
import * as router from '../src/index';

vi.mock('react', async (importOriginal) =>
  (await import('../../tools/statewalk-react-hooks/src/react-instrument.ts')).instrumentReact(await importOriginal()));

const here = dirname(fileURLToPath(import.meta.url));

interface World {
  dirty: { ed: boolean; hd: boolean };
  host?: ReturnType<typeof router.useNavigation>;
  hostHeld?: ReturnType<typeof router.useBlockedNavigation>;
}
const world: World = { dirty: { ed: false, hd: false } };

function HostSide() {
  world.host = router.useNavigation();
  world.hostHeld = router.useBlockedNavigation();
  const blocker = useCallback((next: string, current: string) => (world.dirty.hd && next !== current ? 'host: unsaved' : null), []);
  router.useNavigationBlocker(blocker);
  return null;
}

function Host({ children }: { children: ReactNode }) {
  return (
    <router.PathProvider path="/db/orders">
      <HostSide />
      <router.Routes match="best">
        <router.Route path="/db/*">
          <router.PathProvider path="/" join>
            {children}
          </router.PathProvider>
        </router.Route>
        <router.Route path="/settings" element={<p>settings</p>} />
      </router.Routes>
    </router.PathProvider>
  );
}

function useEditor() {
  const blocker = useCallback((next: string, current: string) => (world.dirty.ed && next !== current ? 'editor: unsaved' : null), []);
  router.useNavigationBlocker(blocker);
  return { nav: router.useNavigation(), held: router.useBlockedNavigation() };
}

hookModel(
  defineHookDriver<Record<string, never>, ReturnType<typeof useEditor>>({
    name: 'joined-router',
    hookMachine: 'Router',
    setup: () => {
      world.dirty = { ed: false, hd: false };
      return world;
    },
    wrapper: () => Host,
    hook: () => useEditor(),
    actions: {
      editor_go: ({ result }) => void result!.nav.navigate('/customers'),
      editor_go_held: ({ result }) => void result!.nav.navigate('/customers'),
      host_leave: () => void world.host!.navigate('/settings'),
      host_leave_held: () => void world.host!.navigate('/settings'),
      back: ({ result }) => void result!.nav.back(),
      discard: ({ result }) => {
        world.dirty = { ed: false, hd: false };
        result!.held!.proceed();
      },
      stay: ({ result }) => void result!.held!.cancel(),
      edit: ({ instance }) => {
        world.dirty[instance as 'ed' | 'hd'] = true;
      },
      save: ({ instance }) => {
        world.dirty[instance as 'ed' | 'hd'] = false;
      },
    },
    observe: {
      Router: ({ phase, result }) => {
        if (phase !== 'Mounted') return { state: phase };
        const hostPath = world.host!.path;
        // The editor's view must agree with the host's location under its base, whatever is held.
        const state = hostPath === '/settings' ? 'Outside'
          : hostPath === '/db/orders' && result?.nav.path === '/orders' ? 'Orders'
          : hostPath === '/db/customers' && result?.nav.path === '/customers' ? 'Customers'
          : `Disagree(host=${hostPath}, editor=${result?.nav.path})`;
        // While the editor is mounted, both sides must see the same held navigation (2 when they differ);
        // once the host has left, the editor's last render is frozen and only the host's view counts.
        const hostHeld = world.hostHeld ? 1 : 0;
        const editorHeld = result?.held ? 1 : 0;
        const held = hostPath === '/settings' ? hostHeld : hostHeld === editorHeld ? hostHeld : 2;
        return { state, fields: { held } };
      },
      Edits: ({ instance }) => ({ state: world.dirty[instance as 'ed' | 'hd'] ? 'Dirty' : 'Clean' }),
    },
  }),
  { model: join(here, 'joined-router.kdl') },
);
