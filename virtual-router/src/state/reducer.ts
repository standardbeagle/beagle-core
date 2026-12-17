
import { NavContext, RouteContextData, Action } from '../types.ts';
import { handleActions } from 'redux-actions';
import { combinePaths } from './combinePaths.ts';

export const defaultState: NavContext = { path: '/', history: [], location: 0 };
export const defaultRoute: RouteContextData = { routePath: '*', data: {}, hash: '', query: '' };

export const reducer = handleActions({
    NAVIGATE: (state: NavContext, action: Action<any>): NavContext => {
        const newPath = combinePaths(state.path, action.payload);

        // Don't add to history if navigating to the same path
        if (newPath === state.path) {
            return state;
        }

        // history is newest first and `location` counts back from the newest entry, so at location L the
        // current path is history[L - 1] and the entries behind it are history[L...]. A navigate keeps
        // those, drops everything ahead of the current path, and pushes the current path.
        return {
            path: newPath,
            history: [state.path, ...state.history.slice(state.location)],
            location: 0,
        }
    },
    BACK: (state: NavContext, action: Action<any>): NavContext => {
        const steps = Math.max(1, action.payload); // Ensure at least 1 step
        const targetLocation = state.location + steps;
        
        // Check bounds - can't go back beyond available history
        if (targetLocation > state.history.length) {
            return state;
        }
        
        // targetLocation represents steps back, so history index is targetLocation - 1
        const historyIndex = targetLocation - 1;
        const newPath = state.history[historyIndex];
        if (!newPath) {
            return state;
        }
        
        return {
            path: newPath,
            history: state.history,
            location: targetLocation,
            // Leaving the newest entry: keep its path, which history does not hold, for forward.
            head: state.location === 0 ? state.path : state.head,
        }
    },
    FORWARD: (state: NavContext, action: Action<any>): NavContext => {
        const steps = Math.max(1, action.payload); // Ensure at least 1 step
        const targetLocation = state.location - steps;

        // Check bounds - can't go forward beyond current position (location 0)
        if (targetLocation < 0) {
            return state;
        }

        // Location 0 is the newest entry, whose path BACK kept in `head`. A state built without it (by
        // hand, or with no back before it) cannot go there.
        if (targetLocation === 0) {
            if (state.head === undefined) return state;
            return { path: state.head, history: state.history, location: 0 };
        }

        const historyIndex = targetLocation - 1;
        const newPath = state.history[historyIndex];
        if (!newPath) {
            return state;
        }

        return {
            path: newPath,
            history: state.history,
            location: targetLocation,
            head: state.head,
        }
    },
    SYNC: (state: NavContext, action: Action<any>): NavContext => {
        const newPath = action.payload;
        if (newPath === state.path) {
            return state;
        }
        return {
            path: newPath,
            history: state.history,
            location: state.location,
            head: state.head,
        };
    }
},
    defaultState
)

