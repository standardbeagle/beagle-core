import { useContext, useEffect, useRef, useCallback } from 'react';
import { DataContext, DataDispatchContext } from '../provider';
import { asyncStart, asyncSuccess, asyncError, asyncCancel, generateRequestId } from '../state/actions';
import { combineXPaths, getDataAtXPath } from '../state/xpath-utils';
import { CommandQueueManager } from '../state/command-queue';

export interface AsyncDataConfig {
    enabled?: boolean;
    staleTime?: number;
    cacheTime?: number;
    refetchOnWindowFocus?: boolean;
    refetchOnReconnect?: boolean;
    retryCount?: number;
    retryDelay?: number;
    onSuccess?: (data: any) => void;
    onError?: (error: Error) => void;
}

export interface AsyncDataResult<T = any> {
    data: T | undefined;
    isLoading: boolean;
    isError: boolean;
    isSuccess: boolean;
    isIdle: boolean;
    error: Error | undefined;
    refetch: () => Promise<T>;
    cancel: () => void;
    invalidate: () => void;
}

export function useAsyncData<T = any>(
    xpath: string,
    fetcher: (signal?: AbortSignal) => Promise<T>,
    config: AsyncDataConfig = {}
): AsyncDataResult<T> {
    const dataState = useContext(DataContext);
    const dispatch = useContext(DataDispatchContext);
    
    if (!dataState || !dispatch) {
        throw new Error('useAsyncData must be used within a DataProvider');
    }

    const {
        enabled = true,
        staleTime = 0,
        cacheTime = 5 * 60 * 1000, // 5 minutes
        refetchOnWindowFocus = false,
        refetchOnReconnect = false,
        retryCount = 3,
        retryDelay = 1000,
        onSuccess,
        onError
    } = config;

    const absoluteXPath = combineXPaths(dataState.xpath, xpath);
    const asyncState = dataState.asyncStates[absoluteXPath];
    const currentData = getDataAtXPath(dataState.data, absoluteXPath);
    
    const commandQueueRef = useRef<CommandQueueManager>();
    const currentRequestIdRef = useRef<string>();
    // Every fetch this hook started and has not finished, by request id: unmount and cancel abort them.
    const inFlightRef = useRef(new Map<string, AbortController>());

    if (!commandQueueRef.current) {
        commandQueueRef.current = new CommandQueueManager(dispatch);
    }

    // The queue lives as long as the component: a StrictMode remount gets a new one rather than the
    // destroyed one, and unmount aborts whatever is still out.
    useEffect(() => {
        if (!commandQueueRef.current) commandQueueRef.current = new CommandQueueManager(dispatch);
        const inFlight = inFlightRef.current;
        return () => {
            inFlight.forEach((controller) => controller.abort());
            inFlight.clear();
            commandQueueRef.current?.destroy();
            commandQueueRef.current = undefined;
        };
    }, [dispatch]);

    useEffect(() => {
        if (commandQueueRef.current) {
            commandQueueRef.current.updateQueue(dataState.commandQueue);
        }
    }, [dataState.commandQueue]);

    const executeRequest = useCallback(async (requestId: string, signal: AbortSignal): Promise<T> => {
        dispatch(asyncStart(absoluteXPath, requestId, 'fetch'));
        for (let attempt = 0; ; attempt++) {
            try {
                const result = await fetcher(signal);
                if (signal.aborted) throw abortError();
                // The reducer drops the answer unless this is still the xpath's current request.
                dispatch(asyncSuccess(absoluteXPath, requestId, result));
                onSuccess?.(result);
                return result;
            } catch (error) {
                if (signal.aborted) throw abortError();
                const errorInstance = error instanceof Error ? error : new Error(String(error));
                if (attempt < retryCount) {
                    await wait(retryDelay * Math.pow(2, attempt), signal);
                    continue;
                }
                dispatch(asyncError(absoluteXPath, requestId, errorInstance, false));
                onError?.(errorInstance);
                throw errorInstance;
            }
        }
    }, [absoluteXPath, fetcher, dispatch, retryCount, retryDelay, onSuccess, onError]);

    const refetch = useCallback(async (): Promise<T> => {
        const requestId = generateRequestId();
        currentRequestIdRef.current = requestId;
        const controller = new AbortController();
        inFlightRef.current.set(requestId, controller);
        const run = executeRequest(requestId, controller.signal).finally(() => inFlightRef.current.delete(requestId));
        
        if (commandQueueRef.current) {
            const command = commandQueueRef.current.createCommand(
                absoluteXPath,
                'fetch',
                run,
                'normal'
            );
            
            commandQueueRef.current.enqueue(command);
            return command.promise;
        }
        
        return run;
    }, [absoluteXPath, executeRequest]);

    /** Stops the current fetch: it is aborted, loading ends, and its answer changes nothing. */
    const cancelRequest = useCallback((requestId: string | undefined) => {
        // Nothing in flight, nothing to cancel: a settled fetch keeps its result or its error.
        if (!requestId || !inFlightRef.current.has(requestId)) return;
        inFlightRef.current.get(requestId)?.abort();
        inFlightRef.current.delete(requestId);
        dispatch(asyncCancel(absoluteXPath, requestId));
    }, [absoluteXPath, dispatch]);

    const cancel = useCallback(() => {
        cancelRequest(currentRequestIdRef.current);
    }, [cancelRequest]);

    const invalidate = useCallback(() => {
        if (commandQueueRef.current) {
            commandQueueRef.current.cancelByXPath(absoluteXPath);
        }
        
        if (asyncState) {
            dispatch({
                type: 'ASYNC_CANCEL',
                payload: {
                    xpath: absoluteXPath,
                    requestId: asyncState.requestId || generateRequestId()
                }
            });
        }
    }, [absoluteXPath, asyncState, dispatch]);

    const isStale = useCallback(() => {
        if (!asyncState?.timestamp) return true;
        return Date.now() - asyncState.timestamp > staleTime;
    }, [asyncState?.timestamp, staleTime]);

    // The fetch this effect run started is this run's to stop: a StrictMode remount, a new xpath or an
    // unmount cancels it, so only one fetch per mounted xpath is ever in flight.
    useEffect(() => {
        if (enabled && (!asyncState || asyncState.status === 'idle')) {
            refetch().catch(() => {
            });
            const started = currentRequestIdRef.current;
            return () => {
                if (inFlightRef.current.has(started!)) cancelRequest(started);
            };
        }
        return undefined;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [enabled, absoluteXPath]);

    useEffect(() => {
        if (!refetchOnWindowFocus) return;

        const handleFocus = () => {
            if (enabled && isStale()) {
                refetch().catch(() => {
                });
            }
        };

        window.addEventListener('focus', handleFocus);
        return () => window.removeEventListener('focus', handleFocus);
    }, [enabled, refetchOnWindowFocus, refetch, isStale]);

    useEffect(() => {
        if (!refetchOnReconnect) return;

        const handleOnline = () => {
            if (enabled && isStale()) {
                refetch().catch(() => {
                });
            }
        };

        window.addEventListener('online', handleOnline);
        return () => window.removeEventListener('online', handleOnline);
    }, [enabled, refetchOnReconnect, refetch, isStale]);

    // cacheTime 0 drops the data when the component unmounts, not whenever invalidate's identity
    // changes (every async state change), which cleared the data the moment it arrived.
    const invalidateRef = useRef(invalidate);
    invalidateRef.current = invalidate;
    const cacheTimeRef = useRef(cacheTime);
    cacheTimeRef.current = cacheTime;
    useEffect(() => {
        return () => {
            if (cacheTimeRef.current === 0) {
                invalidateRef.current();
            }
        };
    }, []);

    const status = asyncState?.status || 'idle';

    return {
        data: currentData,
        isLoading: status === 'loading',
        isError: status === 'error',
        isSuccess: status === 'success',
        isIdle: status === 'idle',
        error: asyncState?.error,
        refetch,
        cancel,
        invalidate
    };
}

function abortError(): Error {
    const e = new Error('The fetch was cancelled.');
    e.name = 'AbortError';
    return e;
}

/** Resolves after ms, or rejects at once when the signal aborts (and clears the timer). */
function wait(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        if (signal.aborted) return reject(abortError());
        const timer = setTimeout(() => {
            signal.removeEventListener('abort', onAbort);
            resolve();
        }, ms);
        const onAbort = () => {
            clearTimeout(timer);
            reject(abortError());
        };
        signal.addEventListener('abort', onAbort, { once: true });
    });
}
