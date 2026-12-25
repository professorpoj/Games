// Bakes the impact sounds off the main thread, so the game never stutters for them (see crashlab.js).
import { RECIPES, bake } from './crashlab.js';

// One take of everything first, then the rest.
const most = Math.max(...Object.values(RECIPES).map(([takes]) => takes));
for (let i = 0; i < most; i++) {
  for (const [name, [takes]] of Object.entries(RECIPES)) {
    if (i >= takes) continue;
    const data = bake(name);
    postMessage({ name, data }, [data.buffer]);
  }
}
postMessage({ done: true });
