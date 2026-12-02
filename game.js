// Rules only: no DOM. Loaded by index.html.
const START = 'Pier 60';
const GOAL = 'Hudson Yards';
const MOVES = 2;
const BURGERS = 50;

// Coordinates are those of public/west-side-waterfront.svg (viewBox 0 0 1000 500).
const STOPS = {
  'Battery Park': [215, 345],
  'Pier 25': [317, 289],
  'Little Island': [445, 230],
  'Pier 60': [569, 190],
  'High Line': [694, 268],
  'Hudson Yards': [842, 194],
};

const ROUTES = [
  { a: 'Battery Park', b: 'Pier 25', mode: 'fly' },
  { a: 'Pier 25', b: 'Little Island', mode: 'fly' },
  { a: 'Little Island', b: 'Pier 60', mode: 'fly' },
  { a: 'Pier 60', b: 'Hudson Yards', mode: 'fly', storm: true }, // the short way, through a storm
  { a: 'Little Island', b: 'High Line', mode: 'swim' },
  { a: 'Pier 60', b: 'High Line', mode: 'swim' },
  { a: 'High Line', b: 'Hudson Yards', mode: 'swim' },
];

const newGame = () => ({ at: START, movesLeft: MOVES, status: 'playing' });

const findRoute = (x, y) =>
  ROUTES.find(r => (r.a === x && r.b === y) || (r.a === y && r.b === x));

function legalMoves(state) {
  if (state.status !== 'playing') return [];
  return ROUTES
    .filter(r => r.a === state.at || r.b === state.at)
    .map(r => ({ to: r.a === state.at ? r.b : r.a, route: r }));
}

// Returns { ok, state, message }. A rejected move returns the same state object.
function move(state, to) {
  const reject = why => ({ ok: false, state, message: `Rejected: ${why} Nothing changed.` });
  if (state.status !== 'playing') return reject('the game is over, press Restart.');
  if (to === state.at) return reject(`you are already at ${to}.`);
  const route = findRoute(state.at, to);
  if (!route) return reject(`no route links ${state.at} and ${to}.`);

  const movesLeft = state.movesLeft - 1;
  const status = to === GOAL ? 'won' : movesLeft === 0 ? 'lost' : 'playing';
  const verb = route.mode === 'fly' ? 'Flew' : 'Swam';
  return {
    ok: true,
    state: { at: to, movesLeft, status },
    message: `${verb} ${state.at} → ${to}. Moves left ${state.movesLeft} → ${movesLeft}.`,
  };
}

// Three collisions on one leg end the delivery.
function crash(state, to) {
  return { state: { ...state, status: 'lost' }, message: `Crashed on the way from ${state.at} to ${to}.` };
}
