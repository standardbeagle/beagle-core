// Ported from BifrostQL's edit-db router: the '*' wildcard captures the tail (not the matched prefix), never
// mutates the caller's path, and keeps a query and hash that trail it.
import { describe, expect, it } from 'vitest';
import { matchPath } from './matchPath';

describe('matchPath — wildcard tail', () => {
    it('returns the tail after "*" as the remainder (not the matched prefix)', () => {
        const match = matchPath('/users/*', '/users/profile/settings');
        expect(match.isMatch).toBe(true);
        expect(match.remainder).toBe('profile/settings');
        expect(match.path).toBe('/users');
    });

    it('does not mutate the input path (splice bug regression)', () => {
        // The old implementation spliced pathSegments in place; a second match
        // against the same string would then see a corrupted array. Match twice
        // and assert the result is stable.
        const first = matchPath('/users/*', '/users/a/b');
        const second = matchPath('/users/*', '/users/a/b');
        expect(first.remainder).toBe('a/b');
        expect(second.remainder).toBe('a/b');
    });

    it('preserves query and hash that trail the wildcard segment', () => {
        const match = matchPath('/users/*', '/users/a/b?x=1#frag');
        expect(match.isMatch).toBe(true);
        expect(match.remainder).toBe('a/b');
        expect(match.query).toBe('x=1');
        expect(match.hash).toBe('frag');
    });
});

