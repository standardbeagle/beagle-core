export const combinePaths = (current: string, newPath: string): string => {
    // An empty target is the current location, query included (as an empty href is)
    if (!newPath || newPath === '') {
        return normalizePath(current || '/');
    }

    // If new path is absolute, return it directly (after normalizing)
    if (newPath.startsWith('/')) {
        return normalizePath(newPath);
    }

    // Extract base path (remove query params and hash)
    const [currentBase] = (current || '/').split(/[?#]/);

    // A query or hash alone replaces the current one on the same path; joined as a segment it made
    // '/a/b/c/?x=1', a path no route matches.
    if (newPath.startsWith('?') || newPath.startsWith('#')) {
        return normalizePath(currentBase) + newPath;
    }
    return mergePaths(currentBase, newPath);
}

export const mergePaths = (current: string, newPath: string): string => {
    // Handle empty inputs
    if (!newPath || newPath === '') {
        return normalizePath(current || '/');
    }
    
    if (!current || current === '') {
        return normalizePath('/' + newPath);
    }
    
    // Split paths and filter out empty segments
    const currentSegments = current.split('/').filter(s => s !== '');
    const newSegments = newPath.split('/').filter(s => s !== '');
    
    const resultSegments: string[] = [...currentSegments];
    
    for (const segment of newSegments) {
        if (segment === '..') {
            // Go up one level (but not above root)
            if (resultSegments.length > 0) {
                resultSegments.pop();
            }
        } else if (segment === '.') {
            // Current directory - do nothing
            continue;
        } else if (segment !== '') {
            // Regular segment - add it
            resultSegments.push(segment);
        }
    }
    
    // Always return a path starting with /
    return '/' + resultSegments.join('/');
}

// Helper function to normalize paths
const normalizePath = (path: string): string => {
    if (!path || path === '') {
        return '/';
    }
    
    // Ensure path starts with /
    if (!path.startsWith('/')) {
        path = '/' + path;
    }
    
    // Remove duplicate slashes
    path = path.replace(/\/+/g, '/');
    
    // Remove a trailing slash from the path part unless it's the root
    const cut = path.search(/[?#]/);
    const base = cut === -1 ? path : path.slice(0, cut);
    const rest = cut === -1 ? '' : path.slice(cut);
    if (base.length > 1 && base.endsWith('/')) {
        path = base.slice(0, -1) + rest;
    }
    
    return path;
}
