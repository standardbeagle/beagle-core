import { useContext, useCallback } from 'react';
import { DataContext, DataDispatchContext } from '../provider';
import { generateRequestId } from '../state/actions';
import { combineXPaths, getDataAtXPath } from '../state/xpath-utils';

export interface OptimisticUpdateConfig<T = any> {
    rollbackOnError?: boolean;
    onRollback?: (originalData: T) => void;
    onCommit?: (newData: T) => void;
}

export interface OptimisticUpdateResult<T = any> {
    /** Applies a value, or an updater over the current value (re-applied when an earlier change settles). */
    apply: (newData: T | ((current: T) => T)) => string;
    rollback: (updateId: string) => void;
    commit: (updateId: string) => void;
    rollbackAll: () => void;
    getOriginalData: (updateId: string) => T | undefined;
    hasOptimisticUpdates: boolean;
    optimisticUpdateIds: string[];
}

/** An optimistic id is `${updateId}_${xpath}`; the update id itself holds underscores ('req_<time>_<rand>'). */
function updateIdOf(optimisticId: string, xpath: string): string {
    return optimisticId.slice(0, optimisticId.length - xpath.length - 1);
}

export function useOptimisticUpdates<T = any>(
    xpath: string,
    config: OptimisticUpdateConfig<T> = {}
): OptimisticUpdateResult<T> {
    const dataState = useContext(DataContext);
    const dispatch = useContext(DataDispatchContext);
    
    if (!dataState || !dispatch) {
        throw new Error('useOptimisticUpdates must be used within a DataProvider');
    }

    const {
        onRollback,
        onCommit
    } = config;

    const absoluteXPath = combineXPaths(dataState.xpath, xpath);

    // A value, or an updater over the current value. An updater is re-applied when an earlier change
    // settles under it, so rolling one change back keeps the later ones.
    const apply = useCallback((newData: T | ((current: T) => T)): string => {
        const updateId = generateRequestId();
        
        dispatch({
            type: 'ASYNC_START',
            payload: {
                xpath: absoluteXPath,
                requestId: updateId,
                operation: 'mutate',
                priority: 'normal',
                ...(typeof newData === 'function'
                    ? { optimisticApply: newData as (current: T) => T }
                    : { optimisticData: newData })
            }
        });
        
        return updateId;
    }, [absoluteXPath, dispatch]);

    const rollback = useCallback((updateId: string) => {
        const optimisticId = `${updateId}_${absoluteXPath}`;
        const optimisticUpdate = dataState.optimisticUpdates[optimisticId];
        
        if (optimisticUpdate) {
            dispatch({
                type: 'ASYNC_CANCEL',
                payload: {
                    xpath: absoluteXPath,
                    requestId: updateId
                }
            });
            
            onRollback?.(optimisticUpdate.originalData);
        }
    }, [absoluteXPath, dataState.optimisticUpdates, dispatch, onRollback]);

    const commit = useCallback((updateId: string) => {
        const optimisticId = `${updateId}_${absoluteXPath}`;
        const optimisticUpdate = dataState.optimisticUpdates[optimisticId];
        
        if (optimisticUpdate) {
            // Committing makes this change part of the base: applied to the base, not the value it saw.
            const base = dataState.optimisticBase && absoluteXPath in dataState.optimisticBase
                ? dataState.optimisticBase[absoluteXPath]
                : getDataAtXPath(optimisticUpdate.originalData, absoluteXPath);
            const committed = optimisticUpdate.apply ? optimisticUpdate.apply(base) : optimisticUpdate.optimisticData;
            dispatch({
                type: 'ASYNC_SUCCESS',
                payload: {
                    xpath: absoluteXPath,
                    requestId: updateId,
                    data: committed,
                    timestamp: Date.now()
                }
            });
            
            onCommit?.(committed);
        }
    }, [absoluteXPath, dataState.optimisticUpdates, dataState.optimisticBase, dispatch, onCommit]);

    const rollbackAll = useCallback(() => {
        Object.entries(dataState.optimisticUpdates).forEach(([optimisticId, update]) => {
            if (update.xpath === absoluteXPath) {
                rollback(updateIdOf(optimisticId, absoluteXPath));
            }
        });
    }, [dataState.optimisticUpdates, absoluteXPath, rollback]);

    const getOriginalData = useCallback((updateId: string): T | undefined => {
        const optimisticId = `${updateId}_${absoluteXPath}`;
        const optimisticUpdate = dataState.optimisticUpdates[optimisticId];
        
        return optimisticUpdate ? getDataAtXPath(optimisticUpdate.originalData, absoluteXPath) : undefined;
    }, [dataState.optimisticUpdates, absoluteXPath]);

    const optimisticUpdateIds = Object.values(dataState.optimisticUpdates)
        .filter(update => update.xpath === absoluteXPath)
        .map(update => updateIdOf(update.id, absoluteXPath));

    return {
        apply,
        rollback,
        commit,
        rollbackAll,
        getOriginalData,
        hasOptimisticUpdates: optimisticUpdateIds.length > 0,
        optimisticUpdateIds
    };
}

export function useOptimisticList<T = any>(
    xpath: string,
    config: OptimisticUpdateConfig<T[]> = {}
): OptimisticUpdateResult<T[]> & {
    addItem: (item: T, position?: number) => string;
    updateItem: (index: number, item: T) => string;
    removeItem: (index: number) => string;
    moveItem: (fromIndex: number, toIndex: number) => string;
} {
    const baseResult = useOptimisticUpdates<T[]>(xpath, config);
    const dataState = useContext(DataContext);
    const absoluteXPath = combineXPaths(dataState.xpath, xpath);
    const currentList = getDataAtXPath(dataState.data, absoluteXPath) as T[] || [];

    // Each change is an updater over the list as it is when applied, so a change survives an earlier
    // one being rolled back or committed.
    const addItem = useCallback((item: T, position?: number): string => {
        return baseResult.apply((current) => {
            const newList = [...(current ?? [])];
            if (position !== undefined && position >= 0 && position <= newList.length) {
                newList.splice(position, 0, item);
            } else {
                newList.push(item);
            }
            return newList;
        });
    }, [baseResult]);

    const updateItem = useCallback((index: number, item: T): string => {
        if (index < 0 || index >= currentList.length) {
            throw new Error(`Index ${index} is out of bounds for list of length ${currentList.length}`);
        }
        
        return baseResult.apply((current) => {
            const newList = [...(current ?? [])];
            if (index < newList.length) newList[index] = item;
            return newList;
        });
    }, [currentList, baseResult]);

    const removeItem = useCallback((index: number): string => {
        if (index < 0 || index >= currentList.length) {
            throw new Error(`Index ${index} is out of bounds for list of length ${currentList.length}`);
        }
        
        const removed = currentList[index];
        return baseResult.apply((current) => {
            const newList = [...(current ?? [])];
            const at = newList[index] === removed ? index : newList.indexOf(removed);
            if (at >= 0) newList.splice(at, 1);
            return newList;
        });
    }, [currentList, baseResult]);

    const moveItem = useCallback((fromIndex: number, toIndex: number): string => {
        if (fromIndex < 0 || fromIndex >= currentList.length || 
            toIndex < 0 || toIndex >= currentList.length) {
            throw new Error('Move indices are out of bounds');
        }
        
        return baseResult.apply((current) => {
            const newList = [...(current ?? [])];
            if (fromIndex >= newList.length) return newList;
            const [movedItem] = newList.splice(fromIndex, 1);
            newList.splice(Math.min(toIndex, newList.length), 0, movedItem);
            return newList;
        });
    }, [currentList, baseResult]);

    return {
        ...baseResult,
        addItem,
        updateItem,
        removeItem,
        moveItem
    };
}

export function useOptimisticObject<T extends Record<string, any>>(
    xpath: string,
    config: OptimisticUpdateConfig<T> = {}
): OptimisticUpdateResult<T> & {
    updateProperty: <K extends keyof T>(key: K, value: T[K]) => string;
    updateProperties: (updates: Partial<T>) => string;
    removeProperty: <K extends keyof T>(key: K) => string;
    mergeObject: (updates: Partial<T>) => string;
} {
    const baseResult = useOptimisticUpdates<T>(xpath, config);

    const updateProperty = useCallback(<K extends keyof T>(key: K, value: T[K]): string => {
        return baseResult.apply((current) => ({ ...(current ?? {}), [key]: value } as T));
    }, [baseResult]);

    const updateProperties = useCallback((updates: Partial<T>): string => {
        return baseResult.apply((current) => ({ ...(current ?? {}), ...updates } as T));
    }, [baseResult]);

    const removeProperty = useCallback(<K extends keyof T>(key: K): string => {
        return baseResult.apply((current) => {
            const newObject = { ...(current ?? {}) } as T;
            delete newObject[key];
            return newObject;
        });
    }, [baseResult]);

    const mergeObject = useCallback((updates: Partial<T>): string => baseResult.apply((current) => {
        const newObject = { ...(current ?? {}) } as T;
        Object.entries(updates).forEach(([key, value]) => {
            if (typeof newObject[key as keyof T] === 'object' && typeof value === 'object' && 
                newObject[key as keyof T] !== null && value !== null) {
                (newObject as any)[key] = { ...newObject[key as keyof T], ...value };
            } else {
                (newObject as any)[key] = value;
            }
        });
        return newObject;
    }), [baseResult]);

    return {
        ...baseResult,
        updateProperty,
        updateProperties,
        removeProperty,
        mergeObject
    };
}