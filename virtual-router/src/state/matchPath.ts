import { PathMatch, RouteParams } from "../types.ts";

/**
 * Matches a route pattern against a path. The query and hash are split off the whole path first, so a
 * root with a query ('/?x=1') or a trailing slash before one ('/users/?x=1') matches as its path does.
 * A '*' after a prefix captures the rest of the path as `remainder`, with `path` the matched prefix; a
 * route that is only '*' (or '/*') matches everything and reports the whole path.
 */
export const matchPath = (routePath: string, path: string): PathMatch => {
    const normalizedRoutePath = routePath || "/";
    const [pathPart, query, hash] = splitPath(path || "/");

    const routeSegments = normalizedRoutePath.split('/').filter(s => s !== "");
    const pathSegments = pathPart.split('/').filter(s => s !== "");
    const whole = '/' + pathSegments.map(decode).join('/');

    // Universal wildcard route
    if (routeSegments.length === 1 && routeSegments[0] === "*") {
        return { isMatch: true, data: {}, remainder: "", path: whole, query, hash, routePath: normalizedRoutePath };
    }

    const data: RouteParams = {};
    const rawData: RouteParams = {};
    for (let i = 0; i < routeSegments.length; ++i) {
        const routeSegment = routeSegments[i];

        // A wildcard captures the tail: the segments from here on (never the matched prefix).
        if (routeSegment === "*") {
            return {
                isMatch: true,
                data,
                rawData,
                remainder: pathSegments.slice(i).join('/'),
                path: '/' + pathSegments.slice(0, i).map(decode).join('/'),
                query,
                hash,
                routePath: normalizedRoutePath,
            };
        }

        const pathSegment = pathSegments[i];
        if (pathSegment === undefined || pathSegment === "") return noMatch(normalizedRoutePath);

        // Handle parameter routes (e.g., :id)
        if (routeSegment.startsWith(':')) {
            data[routeSegment.substring(1)] = decode(pathSegment);
            rawData[routeSegment.substring(1)] = pathSegment;
            continue;
        }

        // Exact segment matching
        if (routeSegment !== decode(pathSegment)) return noMatch(normalizedRoutePath);
    }

    // Every route segment matched; the path may not be longer than the route.
    if (pathSegments.length > routeSegments.length) return noMatch(normalizedRoutePath);
    return { isMatch: true, data, rawData, remainder: "", path: whole, query, hash, routePath: normalizedRoutePath };
}

const noMatch = (routePath: string): PathMatch => ({
    isMatch: false, data: {}, remainder: "", path: "", query: "", hash: "", routePath,
});

/** URL-decodes a segment; a malformed one is kept as written. */
const decode = (segment: string): string => {
    try {
        return decodeURIComponent(segment);
    } catch {
        return segment;
    }
};

/** Splits a path into its path part, its query (without '?') and its hash (without '#'). */
const splitPath = (path: string): [string, string, string] => {
    let pathPart = path;
    let query = "";
    let hash = "";
    const hashIndex = pathPart.indexOf('#');
    if (hashIndex !== -1) {
        hash = pathPart.substring(hashIndex + 1);
        pathPart = pathPart.substring(0, hashIndex);
    }
    const queryIndex = pathPart.indexOf('?');
    if (queryIndex !== -1) {
        query = pathPart.substring(queryIndex + 1);
        pathPart = pathPart.substring(0, queryIndex);
    }
    return [pathPart || "/", query, hash];
};
