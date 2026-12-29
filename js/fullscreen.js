// Getting rid of the browser's bars.
//
// Most browsers let a page fill the screen when a button is pressed. iPhones don't: Apple keeps that
// for iPads (and there, dragging down ends it, which is how you steer). What does work on every
// iPhone is a Home Screen icon: opened from that, the game is an app, with no bars at all. So those
// phones get a button too, and it opens a guide in the words of the browser it's being read in.
const { userAgent: UA } = navigator;
const SEEN = 'swarmbreaker-fullscreen';

/** iPhone, iPod or iPad (which says it's a Mac, but Macs have no touch screen). */
export const apple = /iPhone|iPod|iPad/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
const ipad = apple && !/iPhone|iPod/.test(UA);

/** Opened from its icon on an iPhone or iPad's Home Screen: it's full screen already. */
export const isApp = () => navigator.standalone === true;
export const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
const canFill = () => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);

let knocks = 0;
/** Knocked out of full screen in the middle of a game. True if it's time to stop asking for it. */
export const knockedOut = () => apple && ++knocks >= 2;

/** How this phone or computer gets there: 'button', 'guide', or '' if there's nothing to do. */
export function way(touch) {
  if (isApp()) return '';
  if (canFill() && knocks < 2) return 'button';
  return touch && !matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches ? 'guide' : '';
}

export function fill() {
  const el = document.documentElement, ask = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!ask || isFull() || isApp()) return Promise.resolve();
  return Promise.resolve(ask.call(el, { navigationUI: 'hide' })).catch(() => {});
}
export const unfill = () => (document.exitFullscreen || document.webkitExitFullscreen).call(document);

/** Whether to show an iPhone player the guide before their first game. They only see it once. */
export function firstTime(touch) {
  try {
    return apple && way(touch) === 'guide' && !localStorage.getItem(SEEN);
  } catch {
    return false; // private browsing: it would come back every time
  }
}
export function seen() {
  try {
    localStorage.setItem(SEEN, '1');
  } catch {
    /* it just can't remember */
  }
}

// ------------------------------------------------------------- the guide

const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const PICTURES = {
  share: svg('<path d="M12 15.5V3.5M8 7.2l4-4 4 4M8 10.5H5.5v10h13v-10H16"/>'),
  add: svg('<rect x="4" y="4" width="16" height="16" rx="3.6"/><path d="M12 8.2v7.6M8.2 12h7.6"/>'),
  safari: svg('<circle cx="12" cy="12" r="8.6"/><path d="M15.6 8.4l-2.4 4.8-4.8 2.4 2.4-4.8z"/>'),
  chrome: svg('<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="12" r="3.6"/><path d="M12 8.4h7.7M8.9 13.8L5 7.1M15.1 13.8l-3.9 6.7"/>'),
  play: '<img src="icons/apple-touch-icon.png" width="42" height="42" alt="">',
};

if (apple && !isApp()) new Image().src = 'icons/apple-touch-icon.png'; // so it's there when it's wanted

/** Which browser this is: 'safari', 'other' (Chrome, Firefox or Edge) or 'inside' some other app. */
function browser() {
  if (/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|Brave/.test(UA)) return 'other';
  return /Version\/[\d.]+.*Safari\//.test(UA) ? 'safari' : 'inside';
}

/** What to say: { intro, steps: [[picture, what to do, more about it]], extra, copy: offer to copy the link }. */
export function guide() {
  if (!apple) {
    return {
      intro: "This browser can't fill the screen, but Chrome does it by itself.",
      steps: [['chrome', 'Open this page in Chrome', 'You may be inside another app. Copy the link and paste it there'], ['play', 'Press PLAY', 'It goes full screen and turns sideways on its own']],
      copy: true,
    };
  }
  const where = browser(), fresh = +(/Version\/(\d+)/.exec(UA)?.[1] || 0) >= 26; // iOS 26 moved everything
  const add = `Scroll down the list to find it${fresh ? ', and leave Open as Web App on' : ''}. Then tap Add`;
  const share = ['share', 'Tap Share', where === 'other' ? 'It\'s beside the address' : 'It\'s in Safari\'s bar. Not there? Tap ••• first'];
  const play = ['play', 'Play from the icon', 'It\'s on your Home Screen now. No bars, every time'];
  return {
    intro: ipad ? 'A swipe down ends full screen on an iPad. Playing from your Home Screen fixes that. You only do this once.' : 'iPhones only let apps fill the screen, so turn the game into one. It takes 10 seconds, and you only do it once.',
    steps: where === 'inside' ? [['safari', 'Open this page in Safari', 'You\'re inside another app. Look for ••• or a compass, or copy the link'], ['share', 'Tap Share, then Add to Home Screen', add], play] : [share, ['add', 'Add to Home Screen', add], play],
    extra: where === 'safari' ? `<b>Just for now:</b> tap the page button beside the address, then ${fresh ? '•••, then ' : ''}<b>Hide Toolbar</b>.` : '',
    copy: where === 'inside',
  };
}

/** Put it on the page. */
export function showGuide(el) {
  const g = guide(), $ = (name) => el.querySelector(`[data-guide="${name}"]`);
  $('intro').textContent = g.intro;
  $('steps').innerHTML = g.steps.map(([picture, what, more]) => `<li>${PICTURES[picture]}<div><strong>${what}</strong><span>${more}</span></div></li>`).join('');
  $('extra').innerHTML = g.extra || '';
  $('extra').hidden = !g.extra;
  $('copy').hidden = !g.copy;
  $('copy').textContent = 'COPY LINK';
}

export async function copyLink(button) {
  const url = location.origin + location.pathname;
  try {
    await navigator.clipboard.writeText(url);
  } catch { // browsers inside other apps often don't allow that
    const box = Object.assign(document.createElement('input'), { value: url });
    document.body.append(box);
    box.select();
    box.setSelectionRange(0, url.length);
    document.execCommand('copy');
    box.remove();
  }
  button.textContent = 'COPIED';
}
