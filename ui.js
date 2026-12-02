const $ = id => document.getElementById(id);
const VERB = { fly: 'Fly', swim: 'Swim' };
let state, log;

function restart() {
  Travel.stop();
  state = newGame();
  log = [{ text: `Restarted at ${state.at} with ${state.movesLeft} moves and ${BURGERS} cheeseburgers.` }];
  Scene.place(state.at);
  render();
}

// A legal move is flown or swum in 3D first. It only counts once the dragon arrives.
function tryMove(to) {
  if (Travel.leg) return;
  const from = state.at, result = move(state, to);
  if (!result.ok || !Travel.ready) return apply(result);
  Scene.pause(true);
  Travel.start({
    from, to, mode: findRoute(from, to).mode,
    onArrive: () => apply(result),
    onCrash: () => apply({ ok: true, ...crash(state, to) }),
  });
}

function apply(result) {
  state = result.state;
  log.unshift({ text: result.message, bad: !result.ok });
  if (result.ok) Scene.place(state.at, state.status);
  if (result.ok && state.status === 'won') log.unshift({ text: `${BURGERS} cheeseburgers delivered to ${GOAL}.` });
  if (result.ok && state.status === 'lost') log.unshift({ text: `${state.movesLeft ? 'The cargo is lost' : `Out of moves at ${state.at}`}. No delivery.` });
  Scene.pause(false);
  render();
}

function drawRoute(route) {
  const [x1, y1] = STOPS[route.a], [x2, y2] = STOPS[route.b];
  const x = x1 + (x2 - x1) * .45, y = y1 + (y2 - y1) * .45 - 20;
  return `<path class="route ${route.mode}" d="M${x1} ${y1}L${x2} ${y2}"/>` +
    `<g class="tag ${route.mode}"><rect x="${x - 24}" y="${y - 11}" width="48" height="22" rx="6"/>` +
    `<text x="${x}" y="${y + 5}" fill="#0a2630">${VERB[route.mode].toUpperCase()}</text></g>`;
}

function drawStorm(route) {
  const [x1, y1] = STOPS[route.a], [x2, y2] = STOPS[route.b];
  const x = (x1 + x2) / 2, y = (y1 + y2) / 2, d = `M${x1 + 20} ${y1}L${x2 - 20} ${y2}`;
  return `<g class="storm"><path class="dash" d="${d}"/><path class="bolt" d="M${x + 4} ${y - 15}l-9 13h8l-6 13 13-17h-8l6-9z"/>` +
    `<rect x="${x - 62}" y="${y - 44}" width="124" height="24" rx="12"/>` +
    `<text x="${x}" y="${y - 27}">STORM · HARD</text></g>`;
}

function drawStop(name, legal) {
  const [x, y] = STOPS[name];
  const option = legal.find(m => m.to === name);
  const here = name === state.at;
  const cls = here ? 'here' : option ? `legal ${option.route.mode}` : '';
  const label = here ? `${name}, you are here` : option ? `${VERB[option.route.mode]} to ${name}` : `${name}, no legal move`;
  return `<g class="stop ${cls}" data-stop="${name}" role="button" tabindex="0" aria-label="${label}">` +
    `<circle cx="${x}" cy="${y}" r="55" fill="transparent"/><circle class="ring" cx="${x}" cy="${y}" r="18"/></g>`;
}

function render() {
  const legal = legalMoves(state);
  const focused = document.activeElement?.dataset?.stop;
  const [dx, dy] = STOPS[state.at];
  $('overlay').innerHTML =
    ROUTES.filter(r => r.storm).map(drawStorm).join('') +
    legal.map(m => drawRoute(m.route)).join('') +
    Object.keys(STOPS).map(name => drawStop(name, legal)).join('') +
    (Scene.ready ? '' : `<text class="dragon" x="${dx}" y="${dy - 22}">🐉</text>`);
  if (focused) $('overlay').querySelector(`[data-stop="${focused}"]`).focus();

  $('moves').textContent = state.movesLeft;
  $('status').className = state.status;
  $('status').textContent = {
    playing: `You are at ${state.at}. Pick a glowing stop.`,
    won: `You win! ${BURGERS} cheeseburgers delivered.`,
    lost: state.movesLeft ? 'You lose. Three collisions, cargo lost.' : `You lose. Out of moves at ${state.at}.`,
  }[state.status];
  $('choices').innerHTML = legal.map(m =>
    `<button class="${m.route.mode}" data-stop="${m.to}">${VERB[m.route.mode]} to ${m.to}</button>`).join('');
  $('log').replaceChildren(...log.map(e => {
    const li = document.createElement('li');
    li.textContent = e.text;
    if (e.bad) li.className = 'bad';
    return li;
  }));
  $('log').scrollTop = 0;
}

const pick = e => e.target.closest('[data-stop]')?.dataset.stop;
for (const el of [$('overlay'), $('choices')]) {
  el.addEventListener('click', e => { const to = pick(e); if (to) tryMove(to); });
}
$('overlay').addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const to = pick(e);
  if (to) { e.preventDefault(); tryMove(to); }
});
$('restart').addEventListener('click', restart);
$('legRestart').addEventListener('click', restart);
Scene.onready = () => render();
$('portrait').src = DRAGON_SRC;
restart();
