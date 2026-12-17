// Behaviours BifrostQL's edit-db router had and this package lacked, ported so edit-db can use this
// package instead of its own copy: single best-match routes, a Route's `element` prop, stable hook
// identities, navigation blockers with a held navigation the app confirms or cancels, and a nested
// PathProvider that joins its parent's router.
import { describe, expect, it } from 'vitest';
import { act, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import {
  PathProvider,
  Routes,
  Route,
  useBlockedNavigation,
  useNavigation,
  useNavigationBlocker,
  useParams,
  useRawParams,
  usePath,
  useSearchParams,
} from './index';

function Id() {
  const { table, id } = useParams();
  return <p>{`table=${table} id=${id ?? '-'}`}</p>;
}

describe("Routes with match='best' picks the single most specific match", () => {
  it("renders '/:table/edit' for a create URL, never '/:table/:id' with id='edit'", () => {
    render(
      <PathProvider path="/users/edit">
        <Routes match="best">
          <Route path="/:table/:id" element={<Id />} />
          <Route path="/:table/edit" element={<p>create</p>} />
        </Routes>
      </PathProvider>,
    );
    expect(screen.getByText('create')).toBeTruthy();
    expect(screen.queryByText(/id=edit/)).toBeNull();
  });

  it('captures a real id', () => {
    render(
      <PathProvider path="/users/5">
        <Routes match="best">
          <Route path="/:table/:id" element={<Id />} />
          <Route path="/:table/edit" element={<p>create</p>} />
        </Routes>
      </PathProvider>,
    );
    expect(screen.getByText('table=users id=5')).toBeTruthy();
  });

  it('takes a root with a query to the start page', () => {
    render(
      <PathProvider path="/?filter=x">
        <Routes match="best">
          <Route path="/:table" element={<p>grid</p>} />
          <Route path="/" element={<p>start</p>} />
        </Routes>
      </PathProvider>,
    );
    expect(screen.getByText('start')).toBeTruthy();
  });

  it('renders every match by default, layering a wildcard layout with its page', () => {
    render(
      <PathProvider path="/users/5">
        <Routes>
          <Route path="/users/*">
            <p>layout</p>
          </Route>
          <Route path="/:table/:id" element={<Id />} />
        </Routes>
      </PathProvider>,
    );
    expect(screen.getByText('layout')).toBeTruthy();
    expect(screen.getByText('table=users id=5')).toBeTruthy();
  });
});

describe('stable identities', () => {
  it('useSearchParams keeps its object while the query is unchanged', () => {
    const { result, rerender } = renderHook(() => useSearchParams(), {
      wrapper: ({ children }: { children: ReactNode }) => <PathProvider path="/a?x=1">{children}</PathProvider>,
    });
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });

  it('useNavigation keeps its object while the router state is unchanged', () => {
    const { result, rerender } = renderHook(() => useNavigation(), {
      wrapper: ({ children }: { children: ReactNode }) => <PathProvider path="/a">{children}</PathProvider>,
    });
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });
});

describe('navigation blockers', () => {
  function useGuarded(dirty: boolean) {
    useNavigationBlocker((next, current) => (dirty && next !== current ? 'Discard unsaved changes?' : null));
    return { nav: useNavigation(), held: useBlockedNavigation() };
  }
  const wrap = ({ children }: { children: ReactNode }) => <PathProvider path="/orders">{children}</PathProvider>;

  it('holds a navigation a blocker refuses, until the app proceeds', () => {
    const { result } = renderHook(() => useGuarded(true), { wrapper: wrap });
    act(() => result.current.nav.navigate('/customers'));
    expect(result.current.nav.path).toBe('/orders');
    expect(result.current.held?.message).toBe('Discard unsaved changes?');
    act(() => result.current.held!.proceed());
    expect(result.current.nav.path).toBe('/customers');
    expect(result.current.held).toBeNull();
  });

  it('drops the held navigation when the app cancels', () => {
    const { result } = renderHook(() => useGuarded(true), { wrapper: wrap });
    act(() => result.current.nav.navigate('/customers'));
    act(() => result.current.held!.cancel());
    expect(result.current.nav.path).toBe('/orders');
    expect(result.current.held).toBeNull();
  });

  it('asks before back and forward too', () => {
    const { result, rerender } = renderHook(({ dirty }) => useGuarded(dirty), { wrapper: wrap, initialProps: { dirty: false } });
    act(() => result.current.nav.navigate('/customers'));
    rerender({ dirty: true });
    act(() => result.current.nav.back());
    expect(result.current.nav.path).toBe('/customers');
    expect(result.current.held).not.toBeNull();
  });

  it('lets a navigation through once its blocker unmounts', () => {
    const { result, rerender } = renderHook(({ dirty }) => useGuarded(dirty), { wrapper: wrap, initialProps: { dirty: true } });
    rerender({ dirty: false });
    act(() => result.current.nav.navigate('/customers'));
    expect(result.current.nav.path).toBe('/customers');
  });
});

describe('a nested PathProvider with join', () => {
  // The host router, with the embedded app mounted under /db.
  function Host({ children }: { children: ReactNode }) {
    return (
      <PathProvider path="/db/orders">
        <Routes>
          <Route path="/db/*">{children}</Route>
        </Routes>
        <HostProbe />
      </PathProvider>
    );
  }
  let host: ReturnType<typeof useNavigation> | undefined;
  function HostProbe() {
    host = useNavigation();
    return null;
  }

  function useInner() {
    return { path: usePath(), nav: useNavigation(), held: useBlockedNavigation() };
  }
  const joined = ({ children }: { children: ReactNode }) => (
    <Host>
      <PathProvider path="/" join>
        {children}
      </PathProvider>
    </Host>
  );

  it("reads the parent's location under its base", () => {
    const { result } = renderHook(useInner, { wrapper: joined });
    expect(result.current.path).toBe('/orders');
  });

  it('navigates the parent, and follows the parent', () => {
    const { result } = renderHook(useInner, { wrapper: joined });
    act(() => result.current.nav.navigate('/customers'));
    expect(host!.path).toBe('/db/customers');
    expect(result.current.path).toBe('/customers');
    act(() => host!.navigate('/db/products'));
    expect(result.current.path).toBe('/products');
  });

  it("shares the parent's history: back from the inner router goes back in the host", () => {
    const { result } = renderHook(useInner, { wrapper: joined });
    act(() => result.current.nav.navigate('/customers'));
    expect(result.current.nav.hasBack).toBe(true);
    act(() => result.current.nav.back());
    expect(host!.path).toBe('/db/orders');
    expect(result.current.path).toBe('/orders');
  });

  it("an inner blocker holds a navigation the host starts", () => {
    function useDirtyInner() {
      useNavigationBlocker((next, current) => (next !== current ? 'unsaved' : null));
      return useInner();
    }
    const { result } = renderHook(useDirtyInner, { wrapper: joined });
    act(() => host!.navigate('/settings'));
    expect(host!.path).toBe('/db/orders');
    expect(result.current.held?.message).toBe('unsaved');
    act(() => result.current.held!.proceed());
    expect(host!.path).toBe('/settings');
  });

  it('a host blocker holds a navigation the inner router starts', () => {
    function HostGuard() {
      useNavigationBlocker(() => 'host has unsaved work');
      return null;
    }
    const withGuard = ({ children }: { children: ReactNode }) => (
      <PathProvider path="/db/orders">
        <HostGuard />
        <HostProbe />
        <Routes>
          <Route path="/db/*">
            <PathProvider path="/" join>
              {children}
            </PathProvider>
          </Route>
        </Routes>
      </PathProvider>
    );
    const { result } = renderHook(useInner, { wrapper: withGuard });
    act(() => result.current.nav.navigate('/customers'));
    expect(result.current.path).toBe('/orders');
    expect(result.current.held?.message).toBe('host has unsaved work');
    act(() => result.current.held!.cancel());
    expect(host!.path).toBe('/db/orders');
  });

  it('keeps its own router when no parent exists', () => {
    const { result } = renderHook(useInner, {
      wrapper: ({ children }: { children: ReactNode }) => (
        <PathProvider path="/orders" join>
          {children}
        </PathProvider>
      ),
    });
    act(() => result.current.nav.navigate('/customers'));
    act(() => result.current.nav.back());
    expect(result.current.path).toBe('/orders');
  });

  it('stays independent without join', () => {
    const { result } = renderHook(useInner, {
      wrapper: ({ children }: { children: ReactNode }) => (
        <Host>
          <PathProvider path="/inner">{children}</PathProvider>
        </Host>
      ),
    });
    act(() => result.current.nav.navigate('/elsewhere'));
    expect(result.current.path).toBe('/elsewhere');
    expect(host!.path).toBe('/db/orders');
  });
});


describe('raw parameters', () => {
  // edit-db encodes each part of a composite key and joins them with '::'; decoding the segment before
  // the split would turn an escaped ':' inside a part into a delimiter.
  it('useRawParams gives the segment as written; useParams decodes it', () => {
    let raw: Record<string, string | undefined> = {};
    let decoded: Record<string, string | undefined> = {};
    function Row() {
      raw = useRawParams();
      decoded = useParams();
      return null;
    }
    render(
      <PathProvider path="/orders/a%3A%3Ab::7">
        <Routes match="best">
          <Route path="/:table/:id" element={<Row />} />
        </Routes>
      </PathProvider>,
    );
    expect(raw.id).toBe('a%3A%3Ab::7');
    expect(decoded.id).toBe('a::b::7');
  });
});
