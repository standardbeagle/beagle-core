// useAsyncData against models/async-data.kdl: the fetcher is the kit's, so every fetch stays out until
// the scenario answers it, in any order.
import { createElement, type ReactNode } from 'react';
import { vi } from 'vitest';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { defineHookDriver, hookModel } from '../../tools/statewalk-react-hooks/src/index.ts';
import { DataProvider } from '../src/provider';
import { useAsyncData } from '../src/hooks/useAsyncData';

vi.mock('react', async (importOriginal) =>
  (await import('../../tools/statewalk-react-hooks/src/react-instrument.ts')).instrumentReact(await importOriginal()));

const model = join(dirname(fileURLToPath(import.meta.url)), 'async-data.kdl');

hookModel(
  defineHookDriver({
    name: 'use-async-data',
    // The hook hands each fetch an AbortSignal; the kit marks a fetch the hook aborts.
    setup: (kit) => ({ fetcher: kit.deferred<[AbortSignal?], { request: number }>('fetch', { signal: (args) => args[0] as AbortSignal | undefined }) }),
    wrapper: () => ({ children }: { children: ReactNode }) => createElement(DataProvider, { initialData: {} }, children),
    hook: (_props, { setup }) => useAsyncData<{ request: number }>('/items', setup.fetcher, { retryCount: 0 }),
    actions: {
      refetch: ({ result }) => {
        void result!.refetch().catch(() => {});
      },
      cancel: ({ result }) => {
        result!.cancel();
      },
    },
    observe: ({ phase, result }) => ({
      state: phase,
      shown: result?.data?.request ?? null,
      fields: {
        shown: result?.data?.request ? `r${result.data.request}` : 'none',
        loading: result?.isLoading ? 1 : 0,
        failed: result?.isError ? 1 : 0,
      },
    }),
  }),
  { model },
);
