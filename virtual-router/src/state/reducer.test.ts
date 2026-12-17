import { test, expect } from 'vitest';
import { reducer, defaultState, defaultRoute } from './reducer';
import { navigate, back, forward, sync } from './actions';

test('defaultState should have correct initial values', () => {
  expect(defaultState).toEqual({
    path: '/',
    history: [],
    location: 0,
  });
});

test('defaultRoute should have correct initial values', () => {
  expect(defaultRoute).toEqual({
    routePath: '*',
    data: {},
    hash: '',
    query: '',
  });
});

test('NAVIGATE action should update path and add to history', () => {
  const state = defaultState;
  const action = navigate('/about');
  const newState = reducer(state, action);

  expect(newState).toEqual({
    path: '/about',
    history: ['/'],
    location: 0,
  });
});

test('NAVIGATE action should handle relative paths', () => {
  const state = { path: '/users', history: [], location: 0 };
  const action = navigate('profile');
  const newState = reducer(state, action);

  expect(newState).toEqual({
    path: '/users/profile',
    history: ['/users'],
    location: 0,
  });
});

test('NAVIGATE action should handle parent navigation (..)', () => {
  const state = { path: '/users/profile', history: [], location: 0 };
  const action = navigate('..');
  const newState = reducer(state, action);

  expect(newState).toEqual({
    path: '/users',
    history: ['/users/profile'],
    location: 0,
  });
});

test('NAVIGATE action should reset future history when navigating from a past location', () => {
  const state = {
    path: '/page1',
    history: ['/page2', '/page3', '/page4'],
    location: 2,
  };
  const action = navigate('/new-page');
  const newState = reducer(state, action);

  // At location 2 the entries behind the current path are history[2...]; the ones ahead of it
  // (history[0], history[1]) are dropped. This test used to expect the reverse, which kept the entries
  // ahead and lost the ones behind: models/history.kdl found it.
  expect(newState).toEqual({
    path: '/new-page',
    history: ['/page1', '/page4'],
    location: 0,
  });
});

test('BACK action should navigate to previous page', () => {
  const state = {
    path: '/current',
    history: ['/previous', '/older'],
    location: 0,
  };
  const action = back();
  const newState = reducer(state, action);

  expect(newState).toEqual({
    path: '/previous',  // Fixed: now correctly goes to history[0] (1 step back)
    history: ['/previous', '/older'],
    location: 1,  // Location 1 means 1 step back
    head: '/current',  // kept for forward
  });
});

test('BACK action should navigate multiple steps back', () => {
  const state = {
    path: '/current',
    history: ['/page1', '/page2', '/page3'],
    location: 0,
  };
  const action = back(2);
  const newState = reducer(state, action);

  expect(newState).toEqual({
    path: '/page2',  // Fixed: back(2) goes to history[1] (2 steps back)
    history: ['/page1', '/page2', '/page3'],
    location: 2,  // Location 2 means 2 steps back
    head: '/current',  // kept for forward
  });
});

test('BACK action should not change state if no history', () => {
  const state = {
    path: '/current',
    history: [],
    location: 0,
  };
  const action = back();
  const newState = reducer(state, action);

  expect(newState).toBe(state);
});

test('BACK action should not exceed history bounds', () => {
  const state = {
    path: '/current',
    history: ['/previous'],
    location: 0,
  };
  const action = back(5);
  const newState = reducer(state, action);

  expect(newState).toBe(state);
});

test('FORWARD action should not work when going to unknown current state', () => {
  const state = {
    path: '/previous',
    history: ['/previous', '/current'],
    location: 1,
  };
  const action = forward();
  const newState = reducer(state, action);

  // Forward to location 0 is not supported due to design limitation
  expect(newState).toBe(state);
});

test('FORWARD action should not work when going to unknown current state (multi-step)', () => {
  const state = {
    path: '/page3',
    history: ['/page1', '/page2', '/page3', '/page4'],
    location: 2,
  };
  const action = forward(2);
  const newState = reducer(state, action);

  // Forward to location 0 is not supported due to design limitation
  expect(newState).toBe(state);
});

test('FORWARD action should work when not going to location 0', () => {
  const state = {
    path: '/page3',
    history: ['/page1', '/page2', '/page3'],
    location: 3,
  };
  const action = forward(1);
  const newState = reducer(state, action);

  expect(newState).toEqual({
    path: '/page2',  // Forward 1 step: from location 3 to location 2, which is history[1]
    history: ['/page1', '/page2', '/page3'],
    location: 2,
  });
});

test('FORWARD action should not change state if at latest page', () => {
  const state = {
    path: '/current',
    history: ['/previous'],
    location: 0,
  };
  const action = forward();
  const newState = reducer(state, action);

  expect(newState).toBe(state);  // Fixed: returns same state when can't go forward
});

test('FORWARD action should not exceed future bounds', () => {
  const state = {
    path: '/page2',
    history: ['/page1', '/page2', '/page3'],
    location: 1,
  };
  const action = forward(5);
  const newState = reducer(state, action);

  expect(newState).toBe(state);
});

test('Complex navigation scenario', () => {
  let state = defaultState;

  // Navigate to multiple pages
  state = reducer(state, navigate('/home'));
  state = reducer(state, navigate('/about'));
  state = reducer(state, navigate('/contact'));

  expect(state).toEqual({
    path: '/contact',
    history: ['/about', '/home', '/'],
    location: 0,
  });

  // Go back twice  
  state = reducer(state, back(2));
  expect(state).toEqual({
    path: '/home',  // Fixed: back(2) from location 0 goes to history[1] (2nd step back)
    history: ['/about', '/home', '/'],
    location: 2,  // Location 2 means we're 2 steps back
    head: '/contact',  // kept for forward
  });

  // Navigate from history position (should trim future)
  state = reducer(state, navigate('/new-page'));
  expect(state).toEqual({
    path: '/new-page',
    // /home and what was behind it stay; /about and /contact, ahead of /home, are dropped. This used to
    // expect ['/home', '/about'], which lost '/' (models/history.kdl found it).
    history: ['/home', '/'],
    location: 0,
  });

  // Back twice reaches the start, and forward climbs back to the new page.
  state = reducer(state, back());
  expect(state.path).toBe('/home');
  state = reducer(state, back());
  expect(state.path).toBe('/');
  state = reducer(state, forward(2));
  expect(state.path).toBe('/new-page');
});

test('Navigate to same path should not change state', () => {
  const state = { path: '/users', history: ['/home'], location: 0 };
  const action = navigate('/users');
  const newState = reducer(state, action);

  expect(newState).toBe(state);  // Should return exact same state object
});

test('Edge case: navigate with empty string', () => {
  const state = { path: '/users', history: [], location: 0 };
  const action = navigate('');
  const newState = reducer(state, action);

  expect(newState).toBe(state);  // Fixed: empty string returns same state
});

test('Edge case: navigate with only slash', () => {
  const state = { path: '/users/profile', history: [], location: 0 };
  const action = navigate('/');
  const newState = reducer(state, action);

  expect(newState).toEqual({
    path: '/',
    history: ['/users/profile'],
    location: 0,
  });
});

test('SYNC action should update path without modifying history', () => {
  const state = {
    path: '/current',
    history: ['/previous', '/older'],
    location: 0,
  };
  const action = sync('/external/path');
  const newState = reducer(state, action);

  expect(newState).toEqual({
    path: '/external/path',
    history: ['/previous', '/older'],
    location: 0,
  });
});

test('SYNC action should return same state for same path', () => {
  const state = { path: '/current', history: ['/prev'], location: 0 };
  const action = sync('/current');
  const newState = reducer(state, action);

  expect(newState).toBe(state);
});

test('Unknown action should return current state', () => {
  const state = { path: '/test', history: [], location: 0 };
  const action = { type: 'UNKNOWN_ACTION', payload: 'test' };
  const newState = reducer(state, action);

  expect(newState).toBe(state);
});
// Found by models/history.kdl: forward never reached the newest entry, and a navigate after back kept the
// newest entries instead of the older ones.
test('forward after back returns to the path back left', () => {
  let state = reducer(defaultState, navigate('/a'));
  state = reducer(state, back());
  expect(state.path).toBe('/');
  state = reducer(state, forward());
  expect(state.path).toBe('/a');
  expect(state.location).toBe(0);
});

test('forward after two backs walks back up in order', () => {
  let state = reducer(defaultState, navigate('/a'));
  state = reducer(state, navigate('/b'));
  state = reducer(state, back(2));
  expect(state.path).toBe('/');
  state = reducer(state, forward());
  expect(state.path).toBe('/a');
  state = reducer(state, forward());
  expect(state.path).toBe('/b');
});

test('navigate after back keeps the entries behind the current path and drops the ones ahead', () => {
  let state = reducer(defaultState, navigate('/a'));
  state = reducer(state, navigate('/b'));
  state = reducer(state, back());
  expect(state.path).toBe('/a');
  state = reducer(state, navigate('/c'));
  expect(state.path).toBe('/c');
  expect(state.location).toBe(0);
  expect(state.history).toEqual(['/a', '/']);
  state = reducer(state, back());
  expect(state.path).toBe('/a');
  state = reducer(state, back());
  expect(state.path).toBe('/');
  state = reducer(state, forward());
  state = reducer(state, forward());
  expect(state.path).toBe('/c');
});
