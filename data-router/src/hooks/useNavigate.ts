import { useCallback, useContext } from 'react';
import { DataContext, DataDispatchContext } from '../provider';
import { NavigationObject } from '../types';
import { navigate, back, forward } from '../state/actions';

export function useNavigate(): (xpath: string) => void {
    const dispatch = useContext(DataDispatchContext);
    if (!dispatch) {
        throw new Error('useNavigate must be used within a DataProvider');
    }
    // Stable for the provider's lifetime: a new function every render re-ran every effect using it.
    return useCallback((xpath: string) => dispatch(navigate(xpath)), [dispatch]);
}

export function useNavigation(): NavigationObject {
    const dispatch = useContext(DataDispatchContext);
    const dataState = useContext(DataContext);
    
    if (!dispatch || !dataState) {
        throw new Error('useNavigation must be used within a DataProvider');
    }

    const go = useCallback((xpath: string) => dispatch(navigate(xpath)), [dispatch]);
    const goBack = useCallback((count: number = 1) => dispatch(back(count)), [dispatch]);
    const goForward = useCallback((count: number = 1) => dispatch(forward(count)), [dispatch]);
    
    return {
        navigate: go,
        back: goBack,
        forward: goForward,
        hasBack: dataState.location < dataState.history.length,
        hasForward: dataState.location > 0,
        xpath: dataState.xpath,
        history: dataState.history,
        location: dataState.location,
    };
}

export function useHistory(): readonly string[] {
    const dataState = useContext(DataContext);
    if (!dataState) {
        throw new Error('useHistory must be used within a DataProvider');
    }
    return dataState.history;
}