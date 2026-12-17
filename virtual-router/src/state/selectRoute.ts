import type { PathMatch } from '../types.ts';
import { matchPath } from './matchPath.ts';

/** Higher is more specific: a literal segment ranks above a `:param`, which ranks above `*`. */
export function routeSpecificity(route: string): number {
    let score = 0;
    for (const segment of route.split('/')) {
        if (segment === '' || segment === '*') continue;
        score += segment.startsWith(':') ? 1 : 100;
    }
    return score;
}

/**
 * The single most specific route that matches the path, or null. Where a literal segment and a `:param`
 * both match ('/:table/edit' and '/:table/:id' for '/users/edit'), the literal wins, so a route keyword
 * is never captured as a parameter. Ties keep declaration order.
 */
export function selectRoute(routePaths: readonly string[], path: string): { route: string; match: PathMatch } | null {
    let best: { route: string; match: PathMatch } | null = null;
    for (const route of routePaths) {
        const match = matchPath(route, path);
        if (!match.isMatch) continue;
        if (best === null || routeSpecificity(route) > routeSpecificity(best.route)) best = { route, match };
    }
    return best;
}
