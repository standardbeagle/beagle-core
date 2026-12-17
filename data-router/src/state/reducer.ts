import { DataContext, Action } from '../types';
import { handleActions } from 'redux-actions';
import { combineXPaths, getDataAtXPath, setDataAtXPath } from './xpath-utils';
import type { OptimisticUpdate } from '../types';

export const defaultState: DataContext = { 
    data: {}, 
    xpath: '/', 
    history: [], 
    location: 0,
    asyncStates: {},
    pendingOperations: new Set(),
    commandQueue: {
        pending: [],
        executing: new Map(),
        maxConcurrent: 3
    },
    optimisticUpdates: {}
};


let layerOrder = 0;

function layersFor(updates: Record<string, OptimisticUpdate>, xpath: string): OptimisticUpdate[] {
    return Object.values(updates)
        .filter((u) => u.xpath === xpath)
        .sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
}

/** The xpath's current request, still loading. */
function isCurrent(state: DataContext, xpath: string, requestId: string): boolean {
    const entry = state.asyncStates[xpath];
    return entry?.requestId === requestId && entry.status === 'loading';
}

/**
 * Removes one optimistic layer and re-applies the rest over the base: `confirmed` when the change was
 * confirmed (a server's answer), else the base it started from. With no layer left the base is dropped.
 */
function settleLayer(state: DataContext, xpath: string, optimisticId: string, confirmed: { value: any } | undefined) {
    const layer = state.optimisticUpdates[optimisticId];
    const optimisticUpdates = { ...state.optimisticUpdates };
    delete optimisticUpdates[optimisticId];
    const recorded = state.optimisticBase && xpath in state.optimisticBase;
    const base = confirmed
        ? confirmed.value
        : recorded
            ? state.optimisticBase![xpath]
            : layer
                ? getDataAtXPath(layer.originalData, xpath)
                : getDataAtXPath(state.data, xpath);
    const remaining = layersFor(optimisticUpdates, xpath);
    const value = remaining.reduce((cur, u) => (u.apply ? u.apply(cur) : u.optimisticData), base);
    const optimisticBase = { ...(state.optimisticBase ?? {}) };
    if (remaining.length > 0) optimisticBase[xpath] = base;
    else delete optimisticBase[xpath];
    return {
        data: setDataAtXPath(state.data, xpath, value, 'replace'),
        optimisticUpdates,
        optimisticBase,
    };
}

export const reducer = handleActions({
    NAVIGATE: (state: DataContext, action: Action<any>): DataContext => {
        const newXPath = combineXPaths(state.xpath, action.payload);

        if (newXPath === state.xpath) {
            return state;
        }

        // history is newest first; at location L the current xpath is history[L - 1] and the entries
        // behind it are history[L...]. Keep those, drop the ones ahead, push the current xpath.
        return {
            ...state,
            xpath: newXPath,
            history: [state.xpath, ...state.history.slice(state.location)],
            location: 0,
            head: undefined,
        };
    },
    
    BACK: (state: DataContext, action: Action<any>): DataContext => {
        const steps = Math.max(1, action.payload);
        const targetLocation = state.location + steps;
        
        if (targetLocation > state.history.length) {
            return state;
        }
        
        const historyIndex = targetLocation - 1;
        const newXPath = state.history[historyIndex];
        if (!newXPath) {
            return state;
        }
        
        return {
            ...state,
            xpath: newXPath,
            location: targetLocation,
            // Leaving the newest entry: keep its xpath, which history does not hold, for forward.
            head: state.location === 0 ? state.xpath : state.head,
        };
    },
    
    FORWARD: (state: DataContext, action: Action<any>): DataContext => {
        const steps = Math.max(1, action.payload);
        const targetLocation = state.location - steps;
        
        if (targetLocation < 0) {
            return state;
        }
        
        if (targetLocation === 0) {
            if (state.head === undefined) return state;
            return { ...state, xpath: state.head, location: 0, head: undefined };
        }
        
        const historyIndex = targetLocation - 1;
        const newXPath = state.history[historyIndex];
        if (!newXPath) {
            return state;
        }
        
        return {
            ...state,
            xpath: newXPath,
            location: targetLocation
        };
    },
    
    DATA_OPERATION: (state: DataContext, action: Action<any>): DataContext => {
        const { xpath, operation, data } = action.payload;
        const absoluteXPath = combineXPaths(state.xpath, xpath);
        
        const newData = setDataAtXPath(state.data, absoluteXPath, data, operation);
        
        return {
            ...state,
            data: newData
        };
    },

    // Optimistic changes are layers over a confirmed base value. A layer that settles is removed and the
    // others are re-applied over the new base, so one change settling never erases another. A fetch's
    // answer lands only while it is the xpath's current request and still loading, so an older or a
    // cancelled one changes nothing; a mutation with a pending layer always settles its own layer.
    ASYNC_START: (state: DataContext, action: Action<any>): DataContext => {
        const { xpath, requestId, optimisticData, optimisticApply } = action.payload;
        const absoluteXPath = combineXPaths(state.xpath, xpath);
        
        let newData = state.data;
        let newOptimisticUpdates = state.optimisticUpdates;
        let newBase = state.optimisticBase;
        
        if (optimisticData !== undefined || optimisticApply !== undefined) {
            const optimisticId = `${requestId}_${absoluteXPath}`;
            const current = getDataAtXPath(state.data, absoluteXPath);
            const value = optimisticApply ? optimisticApply(current) : optimisticData;
            if (layersFor(state.optimisticUpdates, absoluteXPath).length === 0) {
                newBase = { ...(state.optimisticBase ?? {}), [absoluteXPath]: current };
            }
            newOptimisticUpdates = {
                ...state.optimisticUpdates,
                [optimisticId]: {
                    id: optimisticId,
                    xpath: absoluteXPath,
                    originalData: state.data,
                    optimisticData: value,
                    rollbackOnError: true,
                    apply: optimisticApply,
                    order: ++layerOrder,
                }
            };
            newData = setDataAtXPath(state.data, absoluteXPath, value, 'replace');
        }
        
        return {
            ...state,
            data: newData,
            asyncStates: {
                ...state.asyncStates,
                [absoluteXPath]: {
                    status: 'loading',
                    timestamp: Date.now(),
                    requestId
                }
            },
            pendingOperations: new Set([...state.pendingOperations, requestId]),
            optimisticUpdates: newOptimisticUpdates,
            optimisticBase: newBase,
        };
    },

    ASYNC_SUCCESS: (state: DataContext, action: Action<any>): DataContext => {
        const { xpath, requestId, data, timestamp } = action.payload;
        const absoluteXPath = combineXPaths(state.xpath, xpath);
        const optimisticId = `${requestId}_${absoluteXPath}`;
        const layer = state.optimisticUpdates[optimisticId];
        const current = isCurrent(state, absoluteXPath, requestId);

        const newPendingOperations = new Set(state.pendingOperations);
        newPendingOperations.delete(requestId);
        if (!current && !layer) {
            return { ...state, pendingOperations: newPendingOperations };
        }

        const settled = settleLayer(state, absoluteXPath, optimisticId, { value: data });
        return {
            ...state,
            ...settled,
            asyncStates: current
                ? { ...state.asyncStates, [absoluteXPath]: { status: 'success', timestamp, requestId } }
                : state.asyncStates,
            pendingOperations: newPendingOperations,
        };
    },
    
    ASYNC_ERROR: (state: DataContext, action: Action<any>): DataContext => {
        const { xpath, requestId, error, shouldRollback } = action.payload;
        const absoluteXPath = combineXPaths(state.xpath, xpath);
        const optimisticId = `${requestId}_${absoluteXPath}`;
        const layer = state.optimisticUpdates[optimisticId];
        const current = isCurrent(state, absoluteXPath, requestId);

        const newPendingOperations = new Set(state.pendingOperations);
        newPendingOperations.delete(requestId);
        if (!current && !layer) {
            return { ...state, pendingOperations: newPendingOperations };
        }

        // Without a rollback the layer's value becomes the base; with one, only this layer is undone.
        const settled = layer
            ? settleLayer(state, absoluteXPath, optimisticId, shouldRollback ? undefined : { value: layer.optimisticData })
            : {};
        return {
            ...state,
            ...settled,
            asyncStates: current
                ? { ...state.asyncStates, [absoluteXPath]: { status: 'error', error, timestamp: Date.now(), requestId } }
                : state.asyncStates,
            pendingOperations: newPendingOperations,
        };
    },

    ASYNC_CANCEL: (state: DataContext, action: Action<any>): DataContext => {
        const { xpath, requestId } = action.payload;
        const absoluteXPath = combineXPaths(state.xpath, xpath);
        const optimisticId = `${requestId}_${absoluteXPath}`;
        const layer = state.optimisticUpdates[optimisticId];

        const newPendingOperations = new Set(state.pendingOperations);
        newPendingOperations.delete(requestId);
        const settled = layer ? settleLayer(state, absoluteXPath, optimisticId, undefined) : {};
        // Cancelling an older change's layer leaves the current request's state alone. Otherwise the
        // xpath goes idle under this request id, so the cancelled answer, when it comes, is not current.
        const touchesState = !layer || state.asyncStates[absoluteXPath]?.requestId === requestId;
        return {
            ...state,
            ...settled,
            asyncStates: touchesState
                ? { ...state.asyncStates, [absoluteXPath]: { status: 'idle', timestamp: Date.now(), requestId } }
                : state.asyncStates,
            pendingOperations: newPendingOperations,
        };
    },

    COMMAND_QUEUE_UPDATE: (state: DataContext, action: Action<any>): DataContext => {
        const { operation, command, commandId } = action.payload;
        
        switch (operation) {
            case 'add':
                if (!command) return state;
                return {
                    ...state,
                    commandQueue: {
                        ...state.commandQueue,
                        pending: [...state.commandQueue.pending, command]
                    }
                };
                
            case 'execute':
                if (!command) return state;
                const newExecuting = new Map(state.commandQueue.executing);
                newExecuting.set(command.id, command);
                
                return {
                    ...state,
                    commandQueue: {
                        ...state.commandQueue,
                        pending: state.commandQueue.pending.filter(c => c.id !== command.id),
                        executing: newExecuting
                    }
                };
                
            case 'remove':
                if (!commandId) return state;
                const updatedExecuting = new Map(state.commandQueue.executing);
                updatedExecuting.delete(commandId);
                
                return {
                    ...state,
                    commandQueue: {
                        ...state.commandQueue,
                        executing: updatedExecuting
                    }
                };
                
            default:
                return state;
        }
    }
}, defaultState);