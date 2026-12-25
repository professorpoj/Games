// Shared high scores, one row per run, in a Firebase Realtime Database over plain REST: no SDK
// and no sign-in. firebase-rules.json is what keeps it honest: runs/<id> can be added with a valid
// name and score, and never changed after that.
//
// Every run is saved on this device first and marked `sent` once the shared board has it, so
// nothing is lost offline, or before the database is connected.
//
// The board used to keep one row per name, its best, under scores/<name>. Those rows still show
// among the rest. A database whose rules don't have `runs` yet still gets each name's best there,
// and the runs themselves follow once it does.
import { LEADERBOARD } from './config.js';

const STORE = 'swarmbreaker-board';
export const NAME_MAX = 10, ROWS = 20;
const base = LEADERBOARD.url.replace(/\/+$/, '');
export const shared = !!base;

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10).padEnd(8, '0');

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    // Phones that played before runs had rows of their own kept { name: { score, wave, sent } }.
    const runs = s?.runs || Object.entries(s?.scores || {}).map(([name, r]) => ({ id: newId(), name, score: r.score, wave: r.wave, sent: r.sent }));
    return { name: s?.name || '', runs, best: s?.best || null };
  } catch {
    return { name: '', runs: [], best: null };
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
save();

/** What's being typed: arcade capitals, only characters the database accepts, 10 at most. */
export const tidyName = (s) => s.toUpperCase().replace(/[^A-Z0-9 _!-]/g, '').replace(/^ +/, '').slice(0, NAME_MAX);
export const lastName = () => local.name;
/** The top row, { name, score }, as it was when this device last saw the shared board, or null. */
export const best = () => local.best;

async function request(path, options) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 8000);
  try {
    const res = await fetch(`${base}/${path}`, { ...options, cache: 'no-store', signal: stop.signal });
    if (!res.ok) throw Object.assign(new Error(`leaderboard: HTTP ${res.status}`), { denied: res.status === 401 || res.status === 403 });
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const put = (path, row) => request(path, { method: 'PUT', body: JSON.stringify({ ...row, at: { '.sv': 'timestamp' } }) });

/** Add a run to the shared board. It looks first, in case an earlier try got there but the reply didn't. */
async function send(run) {
  const path = `runs/${run.id}.json`, { name, score, wave } = run;
  if (!(await request(path))) await put(path, { name, score, wave });
  run.sent = true;
  save();
}

/** For a database without `runs`: the name's row, if this beats it. */
async function sendBest(run) {
  const path = `scores/${encodeURIComponent(run.name)}.json`, { score, wave } = run;
  const there = await request(path);
  if (!there || there.score < score) await put(path, { score, wave });
  run.best = true; // seen to, though the run itself is still to be sent
  save();
}

/** Save a run under a name. */
export function record(name, score, wave) {
  const run = { id: newId(), name, score, wave, sent: false };
  local.name = name;
  local.runs = [...local.runs, run].sort((a, b) => b.score - a.score).filter((r, i) => !r.sent || i < ROWS);
  save();
  return run;
}

/** The top rows, after sending anything still waiting. `online` is false if the shared board
 *  can't be reached, `waiting` is true if a run couldn't be sent yet, `oldRules` if the database
 *  only takes one row per name so far. */
export async function top() {
  let rows = local.runs, online = shared, waiting = false, oldRules = false;
  if (shared) {
    const ifAllowed = (e) => {
      if (!e.denied) throw e;
      oldRules = true;
    };
    try {
      for (const run of local.runs) {
        if (!run.sent && !oldRules) await send(run).catch(ifAllowed);
        if (!run.sent && !run.best) await sendBest(run);
      }
    } catch {
      waiting = true; // stays unsent, and goes next time
    }
    try {
      const query = `.json?orderBy="score"&limitToLast=${ROWS}`;
      const [runs, bests] = await Promise.all([request(`runs${query}`).catch(ifAllowed), request(`scores${query}`)]);
      rows = Object.values(runs || {});
      const have = new Set(rows.map((r) => `${r.name}/${r.score}`));
      for (const [name, r] of Object.entries(bests || {})) if (!have.has(`${name}/${r.score}`)) rows.push({ ...r, name });
    } catch {
      online = false;
    }
  }
  const list = rows.map(({ name, score, wave }) => ({ name, score, wave })).sort((a, b) => b.score - a.score).slice(0, ROWS);
  if (shared && online && list.length) {
    local.best = { name: list[0].name, score: list[0].score };
    save();
  }
  return { online, waiting, oldRules, list };
}
