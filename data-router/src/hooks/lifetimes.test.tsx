// Lifetime defects found by the statewalk models in data-router/models, each pinned here: answers
// landing out of order, cancel that cancels nothing, optimistic changes that erase each other, StrictMode
// remounts that kill the command queue, timers that outlive the component.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import { DataProvider } from '../provider';
import { useAsyncData } from './useAsyncData';
import { useAsyncMutation } from './useAsyncMutation';
import { useOptimisticUpdates, useOptimisticList } from './useOptimisticUpdates';
import { useAutoInvalidation } from './useInvalidation';
import { useNavigate } from './useNavigate';
import { useDataAtXPath } from './useData';
import { useAsyncBatch } from './useAsyncBatch';

function deferred<T>() {
    let resolve!: (v: T) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

/** A fetcher whose every call is a deferred the test settles, with the signal it was given. */
function controlled<T>() {
    const calls: Array<ReturnType<typeof deferred<T>> & { signal?: AbortSignal }> = [];
    const fn = vi.fn((signal?: AbortSignal) => {
        const d = deferred<T>();
        calls.push({ ...d, signal });
        return d.promise;
    });
    return { fn, calls };
}

const wrapper = (initialData: Record<string, unknown> = {}) =>
    ({ children }: { children: ReactNode }) => <DataProvider initialData={initialData}>{children}</DataProvider>;
const strictWrapper = (initialData: Record<string, unknown> = {}) =>
    ({ children }: { children: ReactNode }) => (
        <StrictMode>
            <DataProvider initialData={initialData}>{children}</DataProvider>
        </StrictMode>
    );

async function flush() {
    await act(async () => {
        for (let i = 0; i < 5; i++) await Promise.resolve();
    });
}

afterEach(() => {
    vi.useRealTimers();
});

describe('useAsyncData', () => {
    it('an older fetch answering after a refetch does not replace the newer answer', async () => {
        const f = controlled<{ n: number }>();
        const { result } = renderHook(() => useAsyncData('/item', f.fn, { retryCount: 0 }), { wrapper: wrapper() });
        await flush();
        act(() => void result.current.refetch().catch(() => {}));
        await flush();
        expect(f.calls).toHaveLength(2);
        await act(async () => f.calls[1].resolve({ n: 2 }));
        await flush();
        await act(async () => f.calls[0].resolve({ n: 1 }));
        await flush();
        expect(result.current.data).toEqual({ n: 2 });
    });

    it('cancel stops loading, and the cancelled answer changes nothing', async () => {
        const f = controlled<{ n: number }>();
        const { result } = renderHook(() => useAsyncData('/item', f.fn, { retryCount: 0 }), { wrapper: wrapper() });
        await flush();
        expect(result.current.isLoading).toBe(true);
        act(() => result.current.cancel());
        expect(result.current.isLoading).toBe(false);
        await act(async () => f.calls[0].resolve({ n: 1 }));
        await flush();
        expect(result.current.data).toBeUndefined();
    });

    it('a StrictMode mount leaves one fetch in flight', async () => {
        const f = controlled<{ n: number }>();
        renderHook(() => useAsyncData('/item', f.fn, { retryCount: 0 }), { wrapper: strictWrapper() });
        await flush();
        expect(f.calls.filter((c) => !c.signal?.aborted)).toHaveLength(1);
    });

    it('refetch still settles after a StrictMode remount', async () => {
        const f = controlled<{ n: number }>();
        const { result } = renderHook(() => useAsyncData('/item', f.fn, { retryCount: 0, enabled: false }), { wrapper: strictWrapper() });
        let settled = false;
        act(() => void result.current.refetch().then(() => (settled = true)));
        await flush();
        await act(async () => f.calls.at(-1)!.resolve({ n: 1 }));
        await flush();
        expect(settled).toBe(true);
    });

    it('unmount during a retry wait stops the retry', async () => {
        vi.useFakeTimers();
        const fetcher = vi.fn(() => Promise.reject(new Error('down')));
        const { unmount } = renderHook(() => useAsyncData('/item', fetcher, { retryCount: 2, retryDelay: 1000 }), { wrapper: wrapper() });
        await flush();
        expect(fetcher).toHaveBeenCalledTimes(1);
        unmount();
        await act(async () => {
            vi.advanceTimersByTime(10_000);
        });
        await flush();
        expect(fetcher).toHaveBeenCalledTimes(1);
    });
});

describe('useAsyncMutation', () => {
    function twoMutations() {
        const m = controlled<string[]>();
        const server: string[] = [];
        const mutationFn = (item: string) => m.fn().then(() => {
            server.push(item);
            return [...server];
        });
        const hook = renderHook(
            () => useAsyncMutation<string[], string>('/items', mutationFn, { optimisticUpdate: (cur, item) => [...(cur ?? []), item] }),
            { wrapper: wrapper({ items: [] }) },
        );
        return { m, hook };
    }

    it('one optimistic mutation succeeding keeps the other pending one shown', async () => {
        const { m, hook } = twoMutations();
        act(() => void hook.result.current.mutateAsync('a').catch(() => {}));
        act(() => void hook.result.current.mutateAsync('b').catch(() => {}));
        await flush();
        expect(hook.result.current.data).toEqual(['a', 'b']);
        await act(async () => m.calls[0].resolve([]));
        await flush();
        expect(hook.result.current.data).toEqual(['a', 'b']);
    });

    it('one optimistic mutation failing removes only its own change', async () => {
        const { m, hook } = twoMutations();
        act(() => void hook.result.current.mutateAsync('a').catch(() => {}));
        act(() => void hook.result.current.mutateAsync('b').catch(() => {}));
        await flush();
        await act(async () => m.calls[0].reject(new Error('refused')));
        await flush();
        expect(hook.result.current.data).toEqual(['b']);
        await act(async () => m.calls[1].resolve([]));
        await flush();
        expect(hook.result.current.data).toEqual(['b']);
    });

    it('a fire-and-forget mutate that fails leaves no unhandled rejection', async () => {
        const unhandled = vi.fn();
        process.on('unhandledRejection', unhandled);
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const { result } = renderHook(() => useAsyncMutation('/x', () => Promise.reject(new Error('no'))), { wrapper: wrapper() });
            act(() => {
                result.current.mutate(1);
            });
            await flush();
            await new Promise((r) => setTimeout(r, 0));
            expect(unhandled).not.toHaveBeenCalled();
        } finally {
            process.off('unhandledRejection', unhandled);
            error.mockRestore();
        }
    });
});

describe('useOptimisticUpdates', () => {
    it('optimisticUpdateIds are the ids apply returned, and rollbackAll rolls every one back', () => {
        const { result } = renderHook(() => useOptimisticUpdates<number>('/n'), { wrapper: wrapper({ n: 0 }) });
        let id = '';
        act(() => {
            id = result.current.apply(1);
        });
        expect(result.current.optimisticUpdateIds).toEqual([id]);
        act(() => result.current.rollbackAll());
        expect(result.current.hasOptimisticUpdates).toBe(false);
    });

    it('rolling back the first of two list additions keeps the second', () => {
        const { result } = renderHook(
            () => ({ list: useOptimisticList<string>('/items'), items: useDataAtXPath('/items') as string[] }),
            { wrapper: wrapper({ items: [] }) },
        );
        let first = '';
        act(() => {
            first = result.current.list.addItem('a');
        });
        act(() => {
            result.current.list.addItem('b');
        });
        act(() => result.current.list.rollback(first));
        expect(result.current.items).toEqual(['b']);
    });
});

describe('useAutoInvalidation', () => {
    it('debounces across re-renders, and a pending invalidation does not outlive the component', () => {
        vi.useFakeTimers();
        const onInvalidate = vi.fn();
        const { result, rerender, unmount } = renderHook(() => useAutoInvalidation(['/a'], { debounceMs: 100, onInvalidate }), { wrapper: wrapper() });
        act(() => result.current.trigger());
        rerender();
        act(() => result.current.trigger());
        act(() => {
            vi.advanceTimersByTime(100);
        });
        expect(onInvalidate).toHaveBeenCalledTimes(1);
        act(() => result.current.trigger());
        unmount();
        act(() => {
            vi.advanceTimersByTime(100);
        });
        expect(onInvalidate).toHaveBeenCalledTimes(1);
    });
});

describe('useNavigate', () => {
    it('returns the same function across renders', () => {
        const { result, rerender } = renderHook(() => useNavigate(), { wrapper: wrapper() });
        const first = result.current;
        rerender();
        expect(result.current).toBe(first);
    });
});

describe('useAsyncBatch', () => {
    it('unmount during a retry wait stops the retry', async () => {
        vi.useFakeTimers();
        const fetcher = vi.fn(() => Promise.reject(new Error('down')));
        const operations = [{ xpath: '/a', fetcher }];
        const { result, unmount } = renderHook(() => useAsyncBatch(operations, { retryCount: 2, retryDelay: 1000 }), { wrapper: wrapper() });
        act(() => void result.current.execute().catch(() => {}));
        await flush();
        expect(fetcher).toHaveBeenCalledTimes(1);
        unmount();
        await act(async () => {
            vi.advanceTimersByTime(10_000);
        });
        await flush();
        expect(fetcher).toHaveBeenCalledTimes(1);
    });
});
