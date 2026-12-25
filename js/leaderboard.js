// Shared high scores, one row per name (its best run), in a Firebase Realtime Database
// over plain REST: no SDK and no sign-in. firebase-rules.json is what keeps it honest:
// a row can only be written with a valid name and a higher score than it already has.
//
// Every score is saved on this device first and marked `sent` once the shared board has
// it, so nothing is lost offline, or before the database is connected.
import { LEADERBOARD } from './config.js';

const STORE = 'swarmbreaker-board';
export const NAME_MAX = 10, ROWS = 10;
const base = LEADERBOARD.url.replace(/\/+$/, '');
export const shared = !!base;

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    return { name: s?.name || '', scores: s?.scores || {}, best: s?.best || null };
  } catch {
    return { name: '', scores: {}, best: null };
  }
}
const local = load();
function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify(local));
  } catch {
    /* storage unavailable (private mode) */
  }
}

/** What's being typed: arcade capitals, only characters the database accepts, 10 at most. */
export const tidyName = (s) => s.toUpperCase().replace(/[^A-Z0-9 _!-]/g, '').replace(/^ +/, '').slice(0, NAME_MAX);
export const lastName = () => local.name;
/** The top row, { name, score }, as it was when this device last saw the shared board, or null. */
export const best = () => local.best;

async function request(path, options) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 8000);
  try {
    const res = await fetch(`${base}/scores${path}`, { ...options, cache: 'no-store', signal: stop.signal });
    if (!res.ok) throw new Error(`leaderboard: HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Put one name's score on the shared board, unless the board already has one as good. */
async function send(name) {
  const row = local.scores[name], path = `/${encodeURIComponent(name)}.json`;
  const there = await request(path);
  if (!there || there.score < row.score) {
    await request(path, { method: 'PUT', body: JSON.stringify({ score: row.score, wave: row.wave, at: { '.sv': 'timestamp' } }) });
  }
  row.sent = true;
  save();
}

/** Save a run under a name, if it beats that name's best on this device. */
export function record(name, score, wave) {
  local.name = name;
  if (!(local.scores[name]?.score >= score)) local.scores[name] = { score, wave, sent: false };
  save();
}

/** The top rows, after sending anything still waiting. `online` is false if the shared board
 *  can't be reached, `waiting` is true if a score couldn't be sent yet. */
export async function top() {
  let rows = {}, online = shared, waiting = false;
  if (shared) {
    try {
      for (const name in local.scores) if (!local.scores[name].sent) await send(name);
    } catch {
      waiting = true; // stays unsent, and goes next time
    }
    try {
      rows = (await request(`.json?orderBy="score"&limitToLast=${ROWS}`)) || {};
    } catch {
      online = false;
    }
  }
  if (!online) rows = local.scores;
  const list = Object.entries(rows).map(([name, r]) => ({ name, score: r.score, wave: r.wave }));
  list.sort((a, b) => b.score - a.score);
  if (shared && online && list.length) {
    local.best = { name: list[0].name, score: list[0].score };
    save();
  }
  return { online, waiting, list: list.slice(0, ROWS) };
}
