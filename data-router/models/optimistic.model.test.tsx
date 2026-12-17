// useAsyncMutation's optimistic updates against models/optimistic.kdl. The server is the kit's: a
// mutation stays out until the scenario settles it, and a success answers with the server's list.
import { createElement, type ReactNode } from 'react';
import { vi } from 'vitest';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { defineHookDriver, hookModel, type Kit } from '../../tools/statewalk-react-hooks/src/index.ts';
import { DataProvider } from '../src/provider';
import { useAsyncMutation } from '../src/hooks/useAsyncMutation';

vi.mock('react', async (importOriginal) =>
  (await import('../../tools/statewalk-react-hooks/src/react-instrument.ts')).instrumentReact(await importOriginal()));

const model = join(dirname(fileURLToPath(import.meta.url)), 'optimistic.kdl');
const itemOf = (instance: string) => (instance === 'm1' ? 'a' : 'b');

function pending(kit: Kit, item: string) {
  return kit.requests.all().find((r) => r.label === 'mutate' && r.status === 'pending' && r.args[0] === item);
}

hookModel(
  defineHookDriver({
    name: 'use-async-mutation-optimistic',
    setup: (kit) => {
      const server: string[] = [];
      return {
        mutate: kit.deferred<[string], string[]>('mutate', {
          respond: (req) => {
            server.push(req.args[0] as string);
            return [...server];
          },
        }),
      };
    },
    wrapper: () => ({ children }: { children: ReactNode }) => createElement(DataProvider, { initialData: { items: [] } }, children),
    hook: (_props, { setup }) =>
      useAsyncMutation<string[], string>('/items', setup.mutate, { optimisticUpdate: (current, item) => [...(current ?? []), item] }),
    actions: {
      start: ({ result, instance }) => {
        void result!.mutateAsync(itemOf(instance)).catch(() => {});
      },
      succeed: ({ kit, instance }) => {
        const req = pending(kit, itemOf(instance));
        if (!req) return 'unsupported';
        kit.requests.resolve(req.n);
      },
      fail: ({ kit, instance }) => {
        const req = pending(kit, itemOf(instance));
        if (!req) return 'unsupported';
        kit.requests.reject(req.n);
      },
    },
    observe: {
      Hook: ({ phase }) => ({ state: phase }),
      Mutation: ({ kit, result, instance }) => {
        const item = itemOf(instance);
        const req = kit.requests.all().find((r) => r.label === 'mutate' && r.args[0] === item);
        const state = !req ? 'None' : req.status === 'pending' ? 'Pending' : req.status === 'resolved' ? 'Succeeded' : 'Failed';
        return { state, fields: { visible: Array.isArray(result?.data) && result!.data.includes(item) ? 1 : 0 } };
      },
    },
  }),
  { model },
);
