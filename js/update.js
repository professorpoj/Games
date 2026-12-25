// Keeps every phone on the newest version. A home screen app can wake up days later still
// running the copy it started with, and browsers reuse files for 10 minutes anyway. So
// whenever the title screen shows, each file this page loaded is compared with the one on
// the site, and if any differ the page reloads. There's no version number to remember to
// change, and a run is never interrupted: off the title screen nothing happens.

const AGAIN = 60e3;     // checks are at least this far apart (ms)
const IDLE = 300e3;     // how often to look while the title screen just sits there
const RETRY = 15e3;     // after a failed check, for example while the phone's signal comes back
const NOTICE = 900;     // the "updating" line shows this long before the reload
const MAX = 3, WINDOW = 600e3; // at most 3 reloads in 10 minutes, so it can never get stuck in a loop
const LOG = 'swarmbreaker-updates';

const page = location.href.split('#')[0];
let files, running, ready = false, last = -Infinity, busy = false;

/** The text of every file, or an error if the site can't be read properly right now. */
async function read(cache) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 20e3);
  const get = async (url) => {
    const res = await fetch(url, { cache, signal: stop.signal });
    if (res.ok) return res.text();
    if (res.status === 404 && url !== page) return null; // a file the new version dropped
    throw new Error(`update check: HTTP ${res.status}`);
  };
  try {
    return await Promise.all(files.map(get));
  } finally {
    clearTimeout(timer);
  }
}

/** The times of recent reloads, or null if there have been too many (or they can't be counted). */
function reloads() {
  try {
    const recent = JSON.parse(sessionStorage.getItem(LOG) || '[]').filter((t) => Date.now() - t < WINDOW);
    sessionStorage.setItem(LOG, JSON.stringify(recent));
    return recent.length < MAX ? recent : null;
  } catch {
    return null;
  }
}

/** `onTitle()` says whether the title screen is showing, `say(text)` shows a line on it.
 *  Returns the check to run whenever the title screen comes up. */
export function autoUpdate(onTitle, say) {
  async function check() {
    if (busy || !ready || !onTitle() || document.hidden || Date.now() - last < AGAIN) return;
    busy = true;
    last = Date.now();
    try {
      running ??= await read('force-cache');
      // 'no-cache' asks the site about each file and refreshes the browser's copy, so the
      // reload can't end up with a mix of old and new ones.
      const site = await read('no-cache');
      if (site.some((text, i) => text !== null && text !== running[i])) {
        const recent = reloads();
        if (!recent) return;
        last = -Infinity; // if a run starts first, look again as soon as it's over
        if (!onTitle()) return;
        say('Updating to the newest version...');
        await new Promise((done) => setTimeout(done, NOTICE));
        if (onTitle()) {
          sessionStorage.setItem(LOG, JSON.stringify([...recent, Date.now()]));
          location.reload();
        } else say('');
      }
    } catch {
      last = Date.now() - AGAIN + RETRY;
      setTimeout(check, RETRY + 100);
    } finally {
      busy = false;
    }
  }

  addEventListener('load', async () => {
    const own = performance.getEntriesByType('resource').map((r) => r.name)
      .filter((url) => url.startsWith(location.origin) && /\.(js|css)$/.test(url));
    files = [page, ...new Set(own)];
    running = await read('force-cache').catch(() => null); // what this page is made of, from the browser's cache
    ready = true;
    check();
  });
  document.addEventListener('visibilitychange', check);
  addEventListener('online', check);
  setInterval(check, IDLE);
  return check;
}
