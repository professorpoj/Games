import { Game } from './game.js';
import { DT, MAX_STEPS_PER_FRAME } from './config.js';
import { drawShip, HERO_COLORS } from './player.js';
import { loadout } from './cannons.js';
import { tidyName, lastName, record, top, best, shared } from './leaderboard.js';
import { autoUpdate } from './update.js';
import { CHANGELOG } from './changelog.js';
import { way, fill, unfill, isFull, isApp, knockedOut, firstTime, seen, showGuide, copyLink } from './fullscreen.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const game = new Game(canvas, $('safe-probe'));
const screens = { title: $('title'), paused: $('pause'), gameover: $('gameover'), scores: $('scores'), updates: $('updates'), guide: $('guide') };
const isTouch = () => game.input.showTouch;

let run = { score: 0, wave: 0 }; // the run that just ended (the game carries on behind the menu)

function refreshUI() {
  const s = game.settings;
  const labels = {
    autoFire: `AUTO-FIRE: ${s.autoFire ? 'ON' : 'OFF'}`,
    sound: `SOUND: ${s.sound ? 'ON' : 'OFF'}`,
    ship: `SHIP: ${{ original: 'ORIGINAL', biplane: 'WW1 BIPLANE', xfighter: 'X-FIGHTER' }[s.ship]}`,
  };
  for (const el of document.querySelectorAll('[data-setting]')) el.textContent = labels[el.dataset.setting];
  const binds = { score: run.score, wave: run.wave };
  for (const el of document.querySelectorAll('[data-bind]')) el.textContent = binds[el.dataset.bind];
  document.body.classList.toggle('touch', isTouch());
  // It fills the screen if the browser can, and says how to if it can't.
  const full = way(isTouch());
  for (const el of document.querySelectorAll('[data-action="fullscreen"]')) el.hidden = !full || (el.dataset.only && el.dataset.only !== full);
}

const tag = $('tag'), tagline = tag.textContent;
const checkForUpdate = autoUpdate(() => !screens.title.classList.contains('hidden'), (text) => (tag.textContent = text || tagline));

function showScreen(state) {
  for (const [k, el] of Object.entries(screens)) el.classList.toggle('hidden', k !== state);
  if (state === 'gameover') {
    $('over').textContent = game.won ? 'YOU WIN' : game.finale.state === 'caught' || game.finale.run.took ? 'THE IMPLOSION CAUGHT YOU' : 'GAME OVER';
    askName();
  }
  if (state === 'gameover' || state === 'scores') showBoard();
  if (state === 'title') {
    checkForUpdate();
    showBest();
    if (shared) top().then(showBest);
  }
  refreshUI();
}
game.onStateChange = showScreen;
game.onTouchDetected = refreshUI;

// ---------------------------------------------------------------- leaderboard

const form = $('name-form'), nameBox = $('name'), note = $('post-note');
let posted = null; // the run just posted, picked out on the board

function askName() {
  const { practice, wave } = game.director;
  run = { score: game.score, wave };
  posted = null;
  form.hidden = practice || run.score <= 0;
  note.textContent = practice ? "Test links don't count for the leaderboard" : '';
  nameBox.value = lastName();
}

nameBox.addEventListener('input', (e) => {
  if (!e.isComposing) nameBox.value = tidyName(nameBox.value);
});
nameBox.addEventListener('compositionend', () => (nameBox.value = tidyName(nameBox.value)));
for (const ev of ['keydown', 'keyup']) nameBox.addEventListener(ev, (e) => e.stopPropagation()); // typing isn't flying

// Pressing a button mustn't drop focus first: the layout would shift and the tap would miss it.
screens.gameover.addEventListener('mousedown', (e) => e.target.closest('button') && e.preventDefault());

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = tidyName(nameBox.value).trim();
  if (!name) {
    nameBox.focus();
    return;
  }
  nameBox.blur(); // puts the phone's keyboard away
  form.hidden = true;
  game.sfx.play('posted');
  note.textContent = 'Posting...';
  posted = record(name, run.score, run.wave);
  showBoard();
});

/** The title screen's best score and whose it is: the shared board's, or this phone's own until it's been seen. */
function showBest() {
  const { name, score } = best() || { name: lastName(), score: game.hiScore };
  $('best-score').textContent = Number(score).toLocaleString('en-US');
  $('best-name').textContent = score > 0 ? name : '';
}

/** Draws the top scores into every .board. Names go in as text, never as HTML. */
let boardCall = 0;
async function showBoard() {
  const boards = [...document.querySelectorAll('.board')], call = ++boardCall;
  const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text });
  const mine = (r) => (posted ? r.name === posted.name && r.score === posted.score : r.name === lastName());
  const paint = (status, list) => {
    for (const b of boards) {
      b.replaceChildren(el('h3', '', 'LEADERBOARD'), el('p', 'note', status));
      b.classList.toggle('long', list.length > 10); // two columns where there's room
      if (!list.length) continue;
      const ol = el('ol', '', '');
      list.forEach((r, i) => {
        const li = el('li', mine(r) ? 'me' : '', '');
        li.append(el('span', 'rank', `${i + 1}`), el('span', 'who', r.name), el('span', 'wave', `W${r.wave}`), el('span', 'pts', Number(r.score).toLocaleString('en-US')));
        ol.append(li);
      });
      b.append(ol);
      const me = posted && ol.querySelector('.me');
      if (me) ol.scrollTop = me.offsetTop - ol.offsetTop - (ol.clientHeight - me.offsetHeight) / 2;
    }
  };
  paint('Loading...', []);
  const { online, waiting, oldRules, list } = await top();
  if (call !== boardCall) return; // a newer one is on its way
  if (posted) {
    note.textContent = waiting ? "Saved. It'll post when you're back online"
      : list.some(mine) ? ''
      : oldRules ? `Saved. ${posted.name} has a better score up` : 'Saved, but not in the top 20';
  }
  paint(online ? (list.length ? '' : 'No scores yet. Be the first!')
    : shared ? "Can't reach the leaderboard. Scores on this phone:" : 'Scores on this phone', list);
}

/** What's new, by day (see changelog.js). */
function showUpdates() {
  const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text }), list = $('news');
  list.replaceChildren(...CHANGELOG.flatMap(([day, items]) => {
    const ul = el('ul', '');
    for (const [name, about] of items) {
      const li = el('li', '');
      li.append(el('strong', name), el('span', about));
      ul.append(li);
    }
    return [el('h3', day), ul];
  }));
  showScreen('updates');
  list.scrollTop = 0;
  list.focus({ preventScroll: true }); // so the arrow keys scroll it
}

let wantFull = true; // until the player turns it off with the FULLSCREEN button
function lockLandscape() {
  try {
    screen.orientation?.lock?.('landscape').catch(() => {});
  } catch {
    /* unsupported (iOS) */
  }
}

/**
 * Phones play fullscreen, in landscape (iPhones do it from the Home Screen: see fullscreen.js).
 * The back gesture, the keyboard, a call or switching apps can all end it, so every button that
 * goes into the game asks for it again.
 */
function enterGame() {
  if (isTouch() && wantFull) fill().then(lockLandscape);
}
for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) {
  // Knocked out of it mid-game: pause, so RESUME can bring it back. But if it keeps happening on an
  // iPad (a swipe down does it, and that's how you steer), stop asking and offer the guide instead.
  document.addEventListener(ev, () => {
    if (isFull() || !isTouch() || game.state !== 'playing') return;
    if (knockedOut()) wantFull = false;
    game.pause();
  });
}

let behind = 'title'; // the menu the guide was opened from
function openGuide(from) {
  behind = from;
  showGuide(screens.guide);
  $('guide').querySelector('[data-action="guide-play"]').hidden = from !== 'play';
  showScreen('guide');
}

function toggleFullscreen() {
  if (way(isTouch()) === 'guide') return openGuide(game.state);
  wantFull = !isFull();
  if (wantFull) fill().then(lockLandscape);
  else unfill();
}

function play() {
  enterGame();
  game.start();
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  game.sfx.unlock();
  if (btn.dataset.setting) game.toggleSetting(btn.dataset.setting);
  if (!['play', 'restart', 'resume'].includes(btn.dataset.action)) game.sfx.ui('tap'); // those make their own
  switch (btn.dataset.action) {
    case 'play':
      if (firstTime(isTouch())) openGuide('play');
      else play();
      break;
    case 'guide-play':
      seen();
      play();
      break;
    case 'guide-back':
      seen();
      showScreen(behind === 'play' ? 'title' : behind);
      break;
    case 'guide-copy':
      copyLink(btn);
      break;
    case 'resume':
      enterGame();
      game.resume();
      break;
    case 'restart':
      play();
      break;
    case 'menu':
      game.toTitle();
      break;
    case 'scores':
      showScreen('scores');
      break;
    case 'updates':
      showUpdates();
      break;
    case 'fullscreen':
      toggleFullscreen();
      break;
  }
  refreshUI();
});

let resizeQueued = false;
function onResize() {
  if (resizeQueued) return;
  resizeQueued = true;
  requestAnimationFrame(() => {
    resizeQueued = false;
    game.resize();
    if (window.innerHeight > window.innerWidth && isTouch()) game.pause();
  });
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 200));
window.visualViewport?.addEventListener('resize', onResize);
// A Home Screen app can be told its size late, or wrongly at first.
if (isApp()) {
  window.addEventListener('pageshow', onResize);
  for (const ms of [300, 1200]) setTimeout(onResize, ms);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) game.pause();
});

/** Pause menu: a live preview of the chosen ship look (the menu can cover the real one). */
const preview = $('ship-preview');
function drawPreview(now) {
  const c = preview.getContext('2d');
  c.clearRect(0, 0, preview.width, preview.height);
  drawShip(c, preview.width / 2 - 6, preview.height / 2, 0, 0, now / 1000, 2.5, HERO_COLORS, game.settings.ship, { tiers: loadout(game.player), kick: 0, heat: 0, laser: 0 });
}

// Fixed-timestep loop with render interpolation: identical game feel at 60/90/120 Hz.
let last = performance.now();
let acc = 0;
function frame(now) {
  const real = Math.min((now - last) / 1000, 0.1);
  last = now;
  game.realtime(real);
  if (game.state !== 'paused') {
    acc += real * game.timeScale;
    let steps = 0;
    while (acc >= DT && steps < MAX_STEPS_PER_FRAME) {
      game.step(DT);
      acc -= DT;
      steps++;
    }
    if (steps === MAX_STEPS_PER_FRAME || game.state === 'paused') acc = 0;
  }
  game.render(game.state === 'paused' ? 1 : acc / DT);
  if (game.state === 'paused') drawPreview(now);
  requestAnimationFrame(frame);
}

showScreen('title');
requestAnimationFrame(frame);

window.__game = game; // handy for debugging from the console
