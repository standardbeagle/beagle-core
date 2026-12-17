// Ported from BifrostQL's edit-db router (examples/edit-db/src/hooks/usePath.test.ts), whose fixes
// never reached this package: first-match by specificity (a create URL '/:table/edit' must not be read as
// '/:table/:id' with id='edit') and the start page for a root with a query.
import { describe, expect, it } from 'vitest';
import { routeSpecificity, selectRoute } from './selectRoute';

// The DataPanel route block from main-frame.tsx, in declaration order.
const DATA_PANEL_ROUTES = [
    '/:table/from/:filterTable/:id/edit/:editId',
    '/:table/from/:filterTable/:id',
    '/:table/:id/edit/:editId',
    '/:table/:id',
    '/:table/edit/:editId',
    '/:table/edit',
    '/:table',
];

describe('routeSpecificity', () => {
    it('ranks literal segments above params above wildcard', () => {
        expect(routeSpecificity('/:table/edit')).toBeGreaterThan(routeSpecificity('/:table/:id'));
        expect(routeSpecificity('/:table/:id')).toBeGreaterThan(routeSpecificity('/:table/*'));
    });
});

describe('selectRoute — create-flow keyword vs :id', () => {
    it('matches the literal /:table/edit for a create path, NOT /:table/:id', () => {
        const best = selectRoute(DATA_PANEL_ROUTES, '/users/edit');
        expect(best?.route).toBe('/:table/edit');
        // The bug: "edit" leaked in as id and fired $id="edit".
        expect(best?.match.data.id).toBeUndefined();
        expect(best?.match.data.table).toBe('users');
    });

    it('still captures a real id for /:table/:id', () => {
        const best = selectRoute(DATA_PANEL_ROUTES, '/users/5');
        expect(best?.route).toBe('/:table/:id');
        expect(best?.match.data.id).toBe('5');
    });

    it('matches the edit-existing route with both id and editId', () => {
        const best = selectRoute(DATA_PANEL_ROUTES, '/users/5/edit/9');
        expect(best?.route).toBe('/:table/:id/edit/:editId');
        expect(best?.match.data.id).toBe('5');
        expect(best?.match.data.editId).toBe('9');
    });

    it('matches the bare table route', () => {
        const best = selectRoute(DATA_PANEL_ROUTES, '/users');
        expect(best?.route).toBe('/:table');
        expect(best?.match.data.table).toBe('users');
    });

    it('returns null when nothing matches', () => {
        expect(selectRoute(['/:table/:id'], '/')).toBeNull();
    });
});

// H-35: the Data pane was blank before a table was picked. "/?x" (the root
// with a query) matched neither "/" nor "/:table".
describe('selectRoute: the start page', () => {
    const MAIN = [...DATA_PANEL_ROUTES, '/', '/*'];

    it.each(['/', '/?filter=x', '/?', '/#top'])('takes %s to the start page', (path) => {
        expect(selectRoute(MAIN, path)?.route).toMatch(/^\/\*?$/);
        expect(selectRoute(MAIN, path)?.match.data.table).toBeUndefined();
    });

    it('reads the query of a path with a trailing slash', () => {
        const best = selectRoute(MAIN, '/users/?filter=name%3Dx#h');
        expect(best?.route).toBe('/:table');
        expect(best?.match.data.table).toBe('users');
        expect(best?.match.query).toBe('filter=name%3Dx');
        expect(best?.match.hash).toBe('h');
    });

    it('takes a path no grid route matches to the start page, not to nothing', () => {
        expect(selectRoute(MAIN, '/a/b/c')?.route).toBe('/*');
        // Control: a table path still opens the grid.
        expect(selectRoute(MAIN, '/users?filter=x')?.route).toBe('/:table');
    });
});

