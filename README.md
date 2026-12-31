# Swarmbreaker

A side-scrolling space shooter for phones, played in landscape. Your ship flies right at a constant speed over a parallax alien wasteland while enemy swarms flock in and form geometric patterns.

**Play it:** https://professorpoj.github.io/Games/

This is a **mechanics prototype**. All the ships, bullets and pickups are placeholder shapes in different colors, ready to be swapped for real art later.

## Play it on your phone (GitHub Pages)

There's no build step. It's plain HTML and JavaScript.

1. Merge this branch into `main`, or deploy straight from this branch.
2. On GitHub, open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to *Deploy from a branch*, pick the branch, choose `/ (root)`, and click **Save**.
4. After a minute the game is live at `https://<your-username>.github.io/<repo-name>/`. Send that link to your friends.

Tips for phones:
- **Android (Chrome):** tapping PLAY, PLAY AGAIN or RESUME switches to fullscreen and locks the screen to landscape, unless you turned it off with the FULLSCREEN button. Dropping out of fullscreen mid-game pauses it.
- **iPhone and iPad:** put the game on the Home Screen and play it from there. It runs full screen with no browser bars, and it has its own icon.
  1. Open the link in **Safari** and tap **Share** (on newer iPhones it may be inside the **•••** button).
  2. Scroll down, tap **Add to Home Screen**, leave **Open as Web App** on if it's there, and tap **Add**.
  3. Open Swarmbreaker from its icon from then on.

  Apple doesn't let websites fill an iPhone's screen from a button (iPads can, but a swipe down ends it, and that's how you steer). So on those phones the **FULLSCREEN** button on the title, pause and "rotate your phone" screens opens these steps as a picture guide, worded for the browser it's in: Safari, Chrome, or the browser inside another app such as Instagram. It also shows once before an iPhone player's first game, with a **PLAY NOW** button to skip it. If a newer iPhone does allow it, the button simply works.
  - **Just for one visit:** tap the page button beside Safari's address, then **Hide Toolbar** (under **•••** on newer iPhones). Tap the edge of the screen to get the bar back.
  - The Home Screen version keeps its own name, settings and best score, separate from Safari's. The online leaderboard is the same.
  - The code is `js/fullscreen.js`, and the icons are in `icons/`.

To run it locally: `python3 -m http.server` in this folder, then open http://localhost:8000. ES modules need a web server; opening `index.html` directly won't work. Add `?debug` to the URL to show FPS and entity counts.

## Updates

Phones update themselves. Whenever the title screen shows (and every 5 minutes while it stays up), the game compares its own files with the ones on the site. If anything changed, it says so and reloads. It never does this during a run, while paused, at game over or while reading the leaderboard. There's no version number to change: pushing is enough. Settings, best score and unsent scores are kept. The code is `js/update.js`.

## Leaderboard

At game over, players type a name (**10 characters at most**) and tap POST. The top 20 shows beside it, and behind **LEADERBOARD** on the title screen. The title screen also shows the best score of all and whose it is. Every run posted gets its own row with the wave it reached, so one player can hold several places. The game remembers the last name used on that phone.

- Names are capitals, numbers, spaces and `- _ !`. Two people using the same name look like one player, so agree on names.
- A score posted with no signal is saved on the phone and sent the next time the leaderboard opens.
- Runs from test links (`?wave=N`, `&boss`, `?bonus`, `?finale`, `?give=`) can't be posted.
- It runs in the browser with no sign-in, so someone technical could post a made-up score. That's fine among friends. To remove a row, delete it under **runs** (or **scores**, for rows from before December 25, 2026) in the Firebase console.
- The board used to keep only each name's best score, under **scores**. Those rows still show. If the database still has the rules from back then, the game keeps posting each name's best there and saves the other runs on the phone until the new `firebase-rules.json` is published, then sends them.

It's connected to the `swarmbreaker-leaderboard` Firebase project. A posted run can't be changed or deleted from the game, only from the Firebase console.

**Connecting it to another database (free):** scores are shared through a Firebase Realtime Database. With no address filled in, each phone keeps its own list and uploads it once connected.

1. At https://console.firebase.google.com, open or create a project. Under **Build → Realtime Database**, click **Create Database**, pick a location and choose **locked mode**.
2. On its **Rules** tab, replace everything with the contents of `firebase-rules.json` and click **Publish**.
3. Copy the address from the **Data** tab (like `https://something-default-rtdb.firebaseio.com`) into `LEADERBOARD.url` in `js/config.js`. It isn't a secret: the rules are what protect it.

## Controls

| Touch (landscape) | Keyboard | Action |
|---|---|---|
| Left half: floating joystick | WASD / arrows | Move in any direction |
| **FIRE** (hold) | Space / , / . | Shoot |
| **SHIELD** (tap on / tap off) | V / E | Bubble that destroys the enemy rounds touching it. How long it lasts and what it stops depend on its level (see **Shield levels** below). It recharges 5x slower than it drains |
| **THROTTLE** (tap on / tap off, once collected) | T / Shift | Full afterburner to run past a swarm you can't beat (see **Throttle** below). Runs on a meter like the shield's |
| **MISSILE** (tap) | M / Q | Fires a salvo of 5 homing missiles that each find a target of their own. Uses one of your missile rounds |
| **PULSE** | X / C | Shockwave that sweeps the screen and hits every enemy ship once for 14 damage, or more at a higher power tier (doesn't touch bullets). Uses one pulse: you start with 2, pink **P** pickups add one (carry up to 5, then they raise its power) |
| **BOMB** | B / L | Drops a very heavy **dumb bomb** (see below). Uses one bomb: you start with 3, amber **B** pickups add one (carry up to 5, then they raise its power tier) |
| **NUKE** (appears while you carry one; **hold** it) | N (hold) | Drops the nuke (see **NUKE** below). It only goes off if you hold the button for 0.6 s (a ring fills up), so it can't be launched by accident, and each one needs a fresh press |
| **AIR** (appears while you carry an A) | F / G | Calls in air support (see **Air support** below) |
| Pause button | P / Esc | Pause |

- **Dumb bomb:** it leaves the ship with **the ship's own velocity** at the moment you let go (move right while dropping and it carries forward; climb and it's tossed up first), then **only gravity** acts on it (700 units/s², no air resistance), so it flies a true parabola, nose following its flight path. Mass doesn't change how fast it falls, but it hits hard: it explodes on contact with the ground, a vehicle, an enemy ship or the mothership, and the **damage scales radially from the impact point**: **3x the pulse** at ground zero (42 to ships and vehicles, 60 to the mothership) falling linearly to nothing 160 units out, measured to each target's nearest edge. The blast also shoves enemy ships away and kicks vehicles up on their suspension. It never hurts you. Tuning is `BOMB` (and `PULSE`) in `js/config.js`.
- **Ammo:** nothing reloads by itself. Pulses, missiles and bombs each need their own pickup: **P**, **H** and **B**. They drop separately at the same rate (Bulwarks drop each 40% of the time, and every beaten boss drops one of each). The HUD shows your stock next to your lives (pink P pips, orange H pips, then amber B pips), and the buttons dim when empty. You start with 2 pulses, 2 missile rounds and 3 bombs, and after you lose a ship you respawn with at least that many.
- **Pulse, bomb and missile power tiers:** once you're carrying the most you can (5 pulses, 5 missile rounds or 5 bombs), the next **P**, **B** or **H** pickup raises that weapon's **power tier** and your stock drops to 3, so an upgrade uses up three pickups. Fill up again for tier 3. Losing a ship costs one tier of each. With 5 aboard at tier 3, another one is worth 2,000 points. The stock on the HUD and the buttons take the tier's colour, and the buttons show **II** or **III**.

  | Tier | Pulse damage (ships / bosses) | Pulse shove | Bomb damage | Bomb blast radius |
  |---|---|---|---|---|
  | 1 | 14 / 20 | none | 42 | 160 |
  | 2 (red) | 22 / 32 | 170 | 63 | 195 |
  | 3 (violet) | 34 / 48 | 320 | 91 | 235 |

  | Tier | Damage per missile (5 in a round) | Splash | Speed | Homing radius | Tightest turn at full speed |
  |---|---|---|---|---|---|
  | 1 | 14 | 50 | Mach 0.72 | 340 | 72 |
  | 2 (red) | 26 | 80 | Mach 0.98 | 560 | 61 |
  | 3 (violet) | 45 | 115 | Mach 1.75 | the whole screen | 58 |

  Stronger pulses throw enemy ships outward as the front goes past them, and vehicles take the same extra damage.

  **Homing:** missiles leave in a fan and level out, each looking for something to chase within its homing radius. They share the targets out: a ship that already has enough on the way to kill it is left alone, so a swarm gets one each and a big target gets several.

  **Tier 3 missiles are supersonic.** They boom as they break the sound barrier, then trail a shock cone (drawn at the real Mach angle) whose shock wave shoves light enemy ships aside without hurting them (see **Shock waves and air pressure**). Missiles brake in hard turns, so the fast ones don't end up circling. Anything inside the splash takes half damage. A heavier bomb falls exactly as fast as a light one. Tuning is `tiers` in `PULSE`, `BOMB` and `HOMING`, plus `TIER_UP`.
- **Engine sounds:** trucks, tanks, trains, hover tanks, robot dogs, the Titan and the troopers' jetpacks each have their own engine note. Revs follow their real speed, they get louder as they work harder, and in stereo they come from where they are on the screen. Hover tanks are the exception: they ride on **plasma boosters**, a rush of burning gas that roars with the thrust they're putting out. **Servos** whir when a turret or a robot arm is actually turning to a new target, and stop when it does. There's one voice per kind of machine, so a crowd doesn't become a roar. Tuning is `VOICES` in `js/engines.js`.
- **Every sound means something:** you can tell by ear what's firing at you, what just blew up and what you picked up. It's all in `js/sounds.js`, one short entry per sound.
  - **You:** your guns drop in pitch as they go blue, orange, red, with wingmen and rear guns as quieter layers. Bombs, missile hits, wingman bombs, losing a wingman, the laser EMP and flying in each have their own sound. **All ten pickups** have their own little phrase, and a power tier plays a run of notes, higher for each tier. Every ten kills in a row plays a step up the scale.
  - **Enemies:** every attack has its own wind-up and shot (snipers tick down faster and faster, darters rev and then tear past, flails whirl). Every kind of ship **dies differently** too: spinners wind down, Deflectors break like mirrors, Gravitons implode, Bulwarks fold up. Your hits sound like what they land on: metal, rock, shell, hide or something not quite there.
  - **Bosses:** the mothership has the classic three-beep alarm, and the others each have their own arrival: the whale's sonar, claws over a war drum, time running backwards, a bugle for the platoon, the Titan's footsteps, a shop bell and a tarantella for the pizzas, and temple horns for the MegaZorg.
  - **In between:** wave start (higher when there's something new in it), a swarm wiped out, a boss beaten, pause, resume, game over, menu buttons, and the land changing colour (12 colours on the wheel, 12 notes in the scale, so each stage is a semitone up).
  - **Background:** thunder that arrives after the flash, hail, gusts off the tornadoes, eruptions, rock giving way, gas vents, the machines at the mines and a Geiger counter in the fallout. They all go through a "distance" filter that makes them quiet and dull, and nothing drones on.
- **Shield sounds:** raising the shield plays a rising energy-bubble sound (pitched higher for the purple and gold shields). An **alarm bell** rings through the **last 3 seconds** before a raised shield runs out, and stops the moment it drops (nothing rings while it recharges). On the 3-second shield levels (1, 5 and 9) that means it rings from the moment you raise a full shield.
- **NUKE** from the yellow-green **N** pickup: a defeated boss (the mothership driven off, either pizza boss beaten or the Titan destroyed) drops one **1 time in 2**. You can carry up to 5 (after that an N is worth 5,000 points). **Hold NUKE** and one drops like the dumb bomb, then goes off on the ground in a blinding flash with a mushroom cloud. It **annihilates the whole wave you're in**: every enemy ship, ground vehicle and bullet, plus anything still to come in that wave, and **it always kills a boss**: the mothership is destroyed outright (no retreat) and the Titan is torn apart with no self-destruct. (There are two exceptions. The **5th Dimensional Eel** is knocked down to our dimension, which leaves just an eel. And the **MegaZorg** only loses a layer of armour, never a core, and can't be skipped by nuking it before it arrives.) Nothing scores and nothing drops (they were annihilated), and there's no wave bonus; you just move on to the next wave, which comes at full strength as usual. **The price: every wingman is gone, and the EMP burns out your neon lasers**, dropping the ship back to the full red blaster, so you need more **U** pickups to earn the lasers again. Everything else is kept: weapon power, orange and red beams, homing missiles, shield level, lives, score, pulses and bombs. If you nuke the wave before a boss, the boss still arrives afterwards. Tuning is `NUKE` in `js/config.js`.
  - **The aftermath:** the mushroom cloud stays behind for 30 seconds while your ships bank over and strafe away from it. It shrinks, sinks to the horizon and slides off to the left as it gets farther away (true perspective), cooling from white-hot to a radioactive green, with fallout raining from the cap and glowing ash drifting past the ship. It's only for show. Tuning is `NUKE.after`; the code is `js/fallout.js`.
- **Shield levels** from cyan **S** pickups. You start at level 1, and **losing a ship costs two of them** (S18 becomes S16, for example). A cyan shield loses nothing. Each S raises it one level; each tier has four levels lasting **3, 5, 8, then 10 s** on a full meter, and the next tier starts again at 3 s but stops more:

  | Levels | Bubble | Stops |
  |---|---|---|
  | 1–4 (3 / 5 / 8 / 10 s) | cyan | Enemy shots (pellets, needles, rings, homing missiles, balls, fragments...) |
  | 5–8 (3 / 5 / 8 / 10 s) | **purple** | + bombs and blasts: truck mortars, tank shells, train missiles |
  | 9–12 (3 / 5 / 8 / 10 s) | **gold** | + **the mothership's big laser beam** (it protects your wingmen too) |
  | 13–16 (3 / 5 / 8 / 10 s) | **ruby** | The same as gold, and **spinning orbs** (2 / 3 / 4 / 5 of them) smash whatever comes near |
  | 17–20 (3 / 5 / 8 / 10 s) | **emerald** | The same as gold, and a **laser rotor** instead of the orbs: 6 / 8 / 10 / 12 laser columns turning round the ship |

  The orbs are heavy balls on springy energy tethers. They swing out as they spin up, lag behind sharp turns, and hit harder the faster they meet their target. Light ships get batted away. They damage ships, vehicles, bosses and asteroids, and fly off when the shield drops. Tuning is `ORBS`.

  **The laser rotor** looks like the front of a jet engine's compressor: every column is swept back against the way it spins. It's a real spinning mass, so it winds up when you raise the shield, the columns stretch out as it gains speed, whatever it cuts slows it down, and it runs down when the shield drops. The columns burn through ships, vehicles, bosses and asteroids, erase every enemy round they touch, and drag light ships round with them. Tuning is `ROTOR`.

  A cyan shield lets bombs straight through, so dodge the crosshairs until you reach purple. The shield button, its ring, the bubble and the HUD meter all take the tier's colour, and the HUD shows `S<level> <seconds>s`. S drops are rare (any enemy at 20% of its normal drop chance, Bulwarks 30%, and every beaten boss drops one). At level 20 an S is worth 3,000 points. Tuning is `SHIELD` in `js/config.js`.
- **Ship looks** (pause menu, **SHIP** button with a live preview): Original, WW1 biplane or X-fighter (four wings crossing in an X with a pointed fuselage). Wingmen match. Purely visual: the hitbox, speed, guns and upgrades are the same, and the choice is remembered.
- **Cannon modules:** every **U** bolts another gun on to your ship, or rebuilds one bigger, in the colour of the bolts it fires: light blue autocannons, then orange heavy cannons with cooling rings and an ammo drum, then red armoured twin barrels, then two pink neon laser emitters. There's a mount for each of the 7 beams on all three ship looks, they recoil and heat up as you fire, and losing power takes them off again. **R** guns get smaller ones under the tail. Only for show: the hitbox is the same. The code is `js/cannons.js`.
- **Joystick:** the stick appears wherever your left thumb lands and follows it if you drag past the edge, so changing direction is always instant. It has a small dead zone and a gentle response curve for fine adjustments. The ship does 425 units/s flat out and gets most of the way there in about 25 ms. Tuning is `speed` and `response` in `PLAYER`, and `CONTROLS`.
- **Auto-fire** can be turned on in the menu.

## Mechanics

- **Fixed 120 Hz simulation with render interpolation.** Movement and collisions behave the same on 60, 90 and 120 Hz screens.
- **Precise ship.** It speeds up and slows down quickly, stops at the screen edges without bouncing, and has a tiny 4-unit hitbox. Fast bullets use swept collision so they can't pass through you between frames.
- **Weapon power 1–4** from yellow **U** (upgrade) pickups, which are deliberately rare (every U drop chance is scaled by `U_DROP_RATE` in `js/config.js`, currently 0.35, i.e. 35% of the original rate). **P** pickups add a pulse, **B** pickups add a bomb and **S** pickups upgrade the shield. **Losing a ship costs two U levels** (the last overdrive steps first, then weapon power levels).
- **Overdrive** (U pickups after max power): at max power your gun fires 7 beam chains. Each extra **U** upgrades one chain, starting with the centre and working outward top/bottom. Damage is relative to the original blue bolt:
  - **Blue** (normal bolts): **0.8×**.
  - **Orange** (U #1–7 past max): **1×**.
  - **Red** (U #8–14): **1.5×**.
  - **Hot neon pink laser** (U #15–16, the 4th tier): the two inner straight chains become continuous lasers (at most **2 lasers**). Each ramps to full power in 0.15 s when you press FIRE and stays on while you hold it, steadily melting everything in its path (enemies, vehicles, the mothership, shootable missiles) at **2×** the chain's damage rate, with molten sparks and embers where it cuts.
  - That's the upgrade cap: after it, U is worth 1,000 points. The HUD pips show each chain's tier (blue / orange / red / pink).
- **Homing missiles** from orange **H** pickups: each one is a round for the MISSILE button (above SHIELD), up to 5, and after that a power tier (see **Ammo** and **power tiers** above). They go for air units, ground vehicles and bosses alike, and pick a new target if theirs is destroyed first.
- **Wingmen** from rare green **W** pickups (Bulwarks drop one half the time). There are two wingmen, top and bottom, and each has its own level:
  - Levels 1–3: 1, 2, then 3 beams, **green** at 0.5× damage
  - Level 4: all beams turn **blue** (0.8×, matching your ship's blue)
  - Level 5: all beams turn **orange** (1×)
  - Level 6: all beams turn **red** (1.5×)
  - Levels 7–8: the two outer beams become **neon lasers** (2×, continuous while you hold FIRE), so two lasers per wingman. They don't need your ship to have lasers
  - Level 9: **bombs** (splash damage that also clears nearby bullets), launched automatically whenever more than 7 enemies are on screen, aimed at the densest cluster ahead. Levels 10–12: faster bombs.

  Each W goes to the weaker wingman, so a lost wingman is rebuilt first until it matches the other. When they're equal, upgrades alternate between them (top, bottom, top...). Once both are at level 12, each W is worth 2,000 points. The HUD shows their levels as `W top/bottom`.

  Wingmen get hit like your ship does: one enemy bullet or collision. **A hit costs that wingman 3 levels** (it blinks for 1.5 s of protection) and it keeps flying; it's only **lost** if the hit takes it below level 1 (so a wingman at level 3 or lower is destroyed). **Losing your ship costs each wingman 3 levels the same way**, and the survivors fly back in with you when you respawn. A newly joined wingman gets 1.5 s of protection. The shield gives each wingman its own small bubble. Tuning is under `WINGMAN` in `js/config.js` (`hitLevelLoss`) and `PLAYER.deathPowerLoss`.
- **Throttle** from the blue **T** pickup: gives you the THROTTLE button. Tap it and the afterburner takes you through the sound barrier to Mach 1.12, so everything else drops back past you. **Whatever goes off the left edge has been outrun:** it's gone for good, but you get no points and no drops for it, and you fly past any pickups too.
  - **It's an escape, not a shield.** Everything still hits you on the way through, and it comes at you faster. Pick your gap (or raise the shield as well).
  - It runs on a meter like the shield: a full burn lasts **2.5 s**, each further T makes it **3.5, 4.5, then 6 s**, and it recharges 5x slower than it burns. Tap again to cut it early. After that a T is worth 2,000 points, and losing a ship costs one level.
  - Ships, trucks, tanks, trains and robot dogs can all be outrun. **Bosses, the Titan and the full trooper squad keep up.**
  - **The escape in waves 61–65 is flown on it.** Everyone has one there (see **The run**), and no T drops.
  - **It isn't in the game until wave 30:** no T drops before then. After that it's about 1 in 10 of the enemies that would drop something, 1 flagship or train in 5, and half of beaten bosses. Tuning is `THROTTLE`.
- **Rear guns** from silver **R** pickups, fired with FIRE like the rest. The HUD shows `R#`, and losing a ship costs one level. At level 5 an R is worth 2,000 points. Beaten bosses and the Titan drop one half the time; tanks and flagships 15% of the time; other ships rarely. Tuning is `REAR`.

  | Level | Rear guns |
  |---|---|
  | 1 | One barrel straight back |
  | 2 | + a pair angled back |
  | 3 | + a steep pair, for 5 barrels |
  | 4, 5 | All bolts orange, then red |

- **Air support** from orange **A** pickups (the ones with wings). Carry up to 2 and press **AIR** to call in an orange fighter for **20 seconds**. It flies itself: it picks targets near you, leads its shots, fires a pair of homing missiles every 3 seconds, turns round for enemies behind you, and dodges. It soaks up 8 hits before pulling out early. One at a time. Half of all beaten bosses drop an A; other drops are rare. Tuning is `AIR`.
  - **Tiers:** once you carry 2, every further **A** moves air support up a tier (a message says what you now get), and losing a ship costs one tier. After tier III, As are worth points.
  - **II, Stealth Lightning** (24 s): a see-through stealth fighter, only an outline. Enemy fire can't lock on to it and goes straight past. Red cannon bolts, 3 homing missiles every 2.2 s, and it's faster and turns harder.
  - **III, Supersonic Blackbird** (15 s): also a see-through outline, and it never slows down. It crosses the screen at Mach 1.2, turns round out of sight and comes back. On each pass its **jam beam** rattles through a swarm **one ship at a time, 19 pulses a second** with an accent on every fourth. A pulse jams a ship's engine: it coughs, stalls, loses its lift, falls and burns on the ground (you get the score and the pickups). Falling ships wreck ground vehicles they land on. Flagships and hover tanks take several pulses, ground vehicles lose their engine and guns for a few seconds, and bosses only take a little damage. Tuning is `AIR.stealth` and `AIR.jammer`; the code is `js/jammer.js`. To try it: `?wave=24&give=U12A4`.
- **Chain multiplier** for quick kills in a row, a bonus for wiping out a whole swarm, a bonus for clearing a wave, and an extra ship every 75,000 points.
- Brief slow motion and screen shake when you're hit. After respawning you're invulnerable for a moment.

### Enemy types (placeholders)

| Type | Shape / color | HP | Attack |
|---|---|---|---|
| Stinger | red triangle | 1 | Single, loosely aimed pellets |
| Darter | orange dart | 2 | Leaves formation, flashes a warning, then rams where you're heading and curves back |
| Whirler | green spinning hexagon | 5 | Rotating rings of bullets (spins faster just before firing) |
| Seeker | cyan diamond with an eye | 5 | Aims a laser sight at you, locks on (turns red), then fires a 3-needle burst |
| Bulwark | large purple octagon | 32 | Flagship: alternates 5-way spread volleys with homing missiles you can shoot down |

### New enemies (one after each boss battle)

Each one debuts on the wave right after a boss fight (the wave banner says **NEW ENEMY**) and flies in **its own swarm**: 1 ship on its debut wave, +1 ship every wave after (the same +1 per wave growth as every swarm, up to 40). They never spawn as Mk II. Each attack is built on real physics. Tuning lives at the top of `js/ordnance.js` and in `js/enemies.js`.

| Type (debut) | Shape / color | HP | Attack |
|---|---|---|---|
| Bouncer (wave 6) | lime ball | 3 | Lobs heavy balls under gravity that **bounce off the actual terrain** (the slope decides the bounce angle) and off the top of the screen. Each bounce loses some energy, and friction with the scrolling ground drags them along with it. Balls can be shot down (2 HP). |
| Splitter (wave 11) | white split block | 4 | Fires a **fission core** that swells, flickers and splits in two, then each half splits again (1 → 2 → 4). Every split pushes the halves apart with equal and opposite kicks, so **momentum is conserved** and the fragments fan out predictably. Shooting a core just makes it split early; the shield erases fragments. |
| Graviton (wave 16) | blue pentagon | 6 | Launches a **gravity well** that drag slows to a drift before it switches on for 4 s (rings show its pull range). Every bullet nearby feels a softened **inverse-square pull** (enemy shots slingshot around it, and your own shots bend and get swallowed by the core), and your ship is dragged toward it at up to 150 units/s, which you can always outfly. The core is deadly to touch (the shield protects you). At most 3 wells at once. |
| Flail (wave 21) | copper diamond + chain | 6 | A spiked mace on a **simulated chain** (verlet links with a heavy head) that swings and trails as the ship flies and rests on the ground when it hangs low. To attack it **spins the mace up** (a dashed line shows its current flight direction, sweeping like a lighthouse) and **lets go when that line points at you**, so the mace flies off with its real momentum, under gravity, and bounces on the terrain. The swinging mace is deadly, blocks your shots and isn't stopped by the shield. Thrown maces can be shot down (4 HP). Kill a Flail and its mace flies off with whatever momentum it had. |
| Deflector (wave 26) | teal chevron + mirror | 8 | Carries a **mirror plate** that it turns (at a limited rate) to face you. Your shots that hit the mirror are **reflected** (angle in = angle out, relative to the moving mirror) and come back as slower orange needles, so firing straight at it shoots yourself. Hit it from above or below, move so the mirror lags behind you, or use lasers, which burn straight through. |

### Ground vehicles

Fast ground units race in from off-screen left (a blinking **!** chevron at the left edge warns you), brake down to match the scroll speed, then hold their own positions in the **right 40% of the screen**. They don't track your X position, so you can line up shots on them. They only fire from inside that zone, and **every shot is aimed inside it too**: mortar bursts, tank crosshairs and missile homing all stay in the right 40%, and missiles self-destruct at the zone's left edge. The left side of the screen is safe from ground fire. Vehicle ordnance is deliberately slow. Only as many vehicles as fit in the zone are on screen at once; the rest wait their turn. Each body rides **spring/damper suspension over the actual terrain**, so it bounces, pitches over bumps, squats when accelerating, dives when braking and rocks back when it fires. Wheels spin with ground speed, and dust kicks up behind them. Flying into a vehicle kills you, and they leave after about 30 seconds if you don't destroy them.

| Vehicle | First wave | Behaviour and weapon |
|---|---|---|
| Mortar truck (yellow) | 2 | Soft long-travel suspension; weaves around its spot. Fires 3-shell mortar salvos that arc up and **airburst** where you're heading. A dashed orange ring marks each burst point and fills in as the shell arrives. Shells can be shot down. |
| Turbine tank (3 tiers) | 4 | Six stiff road wheels, scrolling tracks and gas-turbine exhaust that flares with throttle. Parks at random spots between 45% and 25% in from the right edge, moving to a new one every few seconds. It swings its huge turret anywhere and **shells you across the entire screen** (exempt from the right-40% targeting limit), and paints a **red crosshair** with a blast-radius circle where it predicts you'll be. The crosshair locks and flashes, then a fast tracer shell detonates there in a big blast. Heavy muzzle blast and recoil. Comes in **three tiers**, each with faster targeting (turret swing plus the time from crosshair to lock to shot) and a faster shell. **Blue-grey** (from wave 4): 0.7× targeting, 1× shell. **Purple** (from wave 8): 1× targeting, 1.25× shell. **Dark blood red** (from wave 12): 1.5× targeting, 1.5× shell. A new tier always shows up on its debut wave; after that each tank is a random unlocked tier. |
| Missile train (red) | 6 | A locomotive pulling 3 launcher cars (4 from wave 10) on spring couplings that bunch up and stretch apart. Each car fires **wave-path missiles**: they pop up, lock a heading, then snake toward you along a sine wave that slowly homes. Dotted lines preview the path ahead. Missiles can be shot down. Destroying a launcher car disables it; destroying the locomotive (20 HP, half its old toughness) blows up the whole train, car by car. |

A **purple or gold** shield stops all of this ordnance (shells fizzle on the bubble); a cyan one lets it through. Both the pulse and the dumb bomb damage vehicles. Tuning is under `VEHICLES` in `js/config.js`.

### Robot dogs

Packs of robot dogs, built like cheetahs, with a gun turret on their backs. They **sprint in from the right** (a blinking double chevron marks the spot), dig their paws in, skid round in a cloud of dust and fall in at your speed. Then the turrets go to work: a thin laser sight shows where one is aiming and turns bright when it locks, followed by a **short burst**.

| From wave | Dogs in the pack | | Waves | Colour (same as the Titan) | HP | Shots per burst |
|---|---|---|---|---|---|---|
| 5 | 2 | | 5–10 | aqua | x1 | 3 |
| 9 | 3 | | 11–15 | blue | x1.25 | 3 |
| 14 | 4 | | 16–20 | orange | x1.5 | 4 |
| 20 | 5 | | 21+ | red | x1.8 | 5 |
| 30 | 6 | | | | | |

- **They really gallop.** The legs are springs that push off in turn, and a gyro keeps the back level. A paw on the ground stays put on it, so the stride always matches the speed. Flat out, all four paws are in the air almost half the time.
- **Hits matter:** a hard one trips a dog, so it loses its aim and drops back. One that's destroyed goes **head over heels** and can bowl into the dogs behind it.
- **Fairness:** only one turret fires at a time (two from 3 dogs, three from 6). They run in their own spots in the right 40% of the screen and never chase your X position.
- **In waves:** each new size and colour is guaranteed once, and other waves have a 45% chance. Never on Titan waves or with a train. Each dog replaces two ordinary ships. Destroying the whole pack earns a bonus and sometimes a **U** or a **W**. After about 40 seconds they sprint off ahead.

Any shield stops their shots. Tuning is `DOGS`.

**Testing tips** (these runs can't be posted to the leaderboard):

- `?wave=N` starts a game at wave N, for example `.../Games/?wave=6` to meet the train right away.
- `&boss` skips straight to the boss after that wave: `.../Games/?wave=30&boss`.
- `?bonus` makes the bonus boss follow every boss: `.../Games/?wave=10&bonus`.
- `?finale` starts with the last boss beaten and the Antimatter Bomb on its way.
- `?give=` starts you with pickups already collected, each letter followed by how many: `.../Games/?give=R5A2S15`.

### Crystal Golem (wild card)

A hulking brute of living crystal that can turn up **at any moment**, in any wave or boss fight, starting with the first one. It's on nobody's side: it picks a victim at random and goes berserk on it, whether that's an enemy swarm, a tank, a boss or you.

- **It runs people down.** It sprints both ways across the ground on sprung legs, with only as much grip as its feet can get, so it skids and leans when it turns.
- **It leaps at what's in the air,** both fists flying. It crouches first (0.3 s), and the jump is aimed once, at take-off: after that it's a thrown weight, so move and it sails past. It comes down hard, with a shock wave and a spray of shards. It can't reach the top of the sky.
- **It pounds what's on the road** for a second or so at a time.
- **It flings crystal shards** in every direction, standing or on the run. They're heavy enough to fall in an arc, throwing them kicks it backwards, and they hurt whoever they hit. A shield stops them, but touching the golem itself will wreck you.
- **Breaking it:** slabs of it snap off at two thirds and one third of its health, and each time it gets faster and angrier. At zero it shatters. That's worth 3,000 points and a random pickup, plus a chance of a U.
- You score as usual for anything it destroys. Left alone, it loses interest after 20-27 s and sprints off. A wave never waits for it, and you can outrun it with the throttle.
- It comes about every 3 minutes on average, never twice within a minute and one at a time. It's cut from golden yellow crystal (`looks` in `GOLEM` also has the dark blue one with aqua and pink). Add `?golem` to the link to meet one straight away. Tuning is `GOLEM`; the code is `js/golem.js`.

### Space force platoon

Troopers on **jetpacks**, with automatic blaster rifles and grenades. They come alone from wave 4, in **pairs** from wave 8 and in **trios** from wave 12. At wave 16, and every 10 waves after, a **full squad of five is a miniboss**, with its own health bar, a gold-striped leader and a miniboss haul for beating it. Squads take the place of ordinary ships, so they don't make a wave bigger.

- **They really fly.** The pack only pushes along the body, against gravity, so a trooper has to lean to go anywhere. Hits knock it about, and a hard one breaks its aim.
- **Rifle:** a thin laser sight shows where it's aiming and turns bright when it locks. Then it fires five quick rounds. The recoil pushes the trooper back and makes the barrel climb, so each burst walks upward.
- **Grenades** fly in a real arc and go off when the fuse runs out. A dashed circle marks the spot from the moment of the throw, and it closes in as the fuse burns. **Shoot one in the air** and it goes off early: harmless to you, but it hurts the enemies around it. A purple shield or better stops the blast; a cyan one doesn't.
- **Tactics:** half the squad moves while the rest cover it. Only one rifle fires at a time (two in a squad of three or more). The miniboss squad also throws grenades **all at once**, spread out so there's always a gap.
- **Shot down,** a trooper loses control of its pack, corkscrews away and explodes. It can crash into ground vehicles on the way.

Tuning is `PLATOON`.

### Flying wreckage

Big enemies throw heavy chunks when they blow up: flagships, hover tanks, trucks, tanks, train cars and the Titan. The chunks bounce, settle and ride back along the road, and **a ground vehicle that meets one crashes into it**. Damage grows with the chunk's mass and the speed they meet at, so a truck racing in takes far more than one that's parked. Both are thrown back by the same impulse, and a hard enough hit shatters the chunk. Wreckage never hurts you, and you get the points for anything it destroys. Tuning is `DEBRIS`.

**How it sounds:** each landing is a burst of low random noise with metal grinding in the lower mids, and a piece that's still moving scrapes to a stop. Bigger and faster pieces land harder. There are no tones in it, so nothing pings. Rock, crystal and lobster shell get the thump without the metal. They're `debris`, `rubble` and `slide` in `js/sounds.js`, and the grinding is `scrape` in `js/audio.js`. Armour plates (`armourBreak`) and guns or arms (`partOff`) coming off are made of the same two things: a heavy low crunch, then metal wrenching free.

### Asteroids

From wave 2, a rock falls across the battlefield about every 20 seconds (sometimes two from wave 12). A marker flashes at the top edge a second before.

- They hit **anything** in the way: enemy ships, vehicles, bosses, wingmen and you. They also stop small enemy shots, so you can hide behind one.
- Shots chip them and push them off course. Big ones break into pieces that share their momentum.
- Any shield knocks one away, and the knock shoves you back.
- One that reaches the ground bursts into boulders, which wreck vehicles like any other chunk.

Tuning is `ROCKS`.

### Hover tanks

Armoured gun platforms riding on repulsors, in three species. Each comes in five strength tiers, shown by colour: **aqua, green, orange, red, gold**. Higher tiers have more HP and attack harder and more often; orange adds ram spikes and gold adds horns.

| Species | From wave | Attack | How to dodge |
|---|---|---|---|
| **Hammerhead** | 3 | Turns its cannon on you at a limited rate, glows, locks, then fires one laser blaster pulse. The recoil shoves it back. | Move once the gun glows: the aim locks just before the shot. |
| **Quaker** | 7 | Parks, charges and sends out expanding shock waves (1 at aqua, up to 3 at gold). | Get outside the dashed circle: waves die out there. |
| **Shredder** | 9 | Winds up a rotor of thin warning beams, then they become 2–5 spinning lasers for 3–4 seconds. | Stay outside the dashed circle, or fly between the beams. |

- **Armour:** cracks glow as it wears down. Once **40% of the tank's HP** is gone, the plates blow off, tumble, bounce on the terrain and settle. What's left is a bare core **60% of the size**. It keeps attacking, and with half the mass on the same thrusters it's about a quarter faster.
- **Movement:** they pick their own places to park, clear of you and each other, and never chase your X position. Left alone, one pulls out after about 40 seconds.
- **Shields:** any shield stops all three attacks, but a shock wave still shoves the shielded ship outward. Without a shield, all three hit wingmen too.
- **Fairness:** at most two area attacks (shock waves or spinning lasers) run at once.
- **In waves:** each species' first wave is guaranteed, and so is its next tier every 5 waves after that. Other waves have a 45% chance per species, apart from Titan waves. The most in one wave is 1, then 2 from wave 10 and 3 from wave 20. Each hover tank **replaces 4 ordinary ships, plus 1 per tier**, so waves don't get more crowded.

Every weapon works on them. Tuning is `HOVER` in `js/config.js`.

### Planets in the sky

The sky has a slow celestial cycle, drawn behind the mountain silhouettes so the planets set and rise behind them:

1. The **ringed planet** starts in its usual spot and drifts down and left at **19° below the horizontal** until it has fully set behind the far mountains (about 3 minutes).
2. A **much larger banded gas giant**, with a great storm, rises from behind the left 30% of the range and climbs at **32°** until it has left the screen (about 4 minutes).
3. The ringed planet comes back in from off-screen along its own 19° path, sets again, and the cycle repeats.

The cycle runs continuously (including on the title screen), pauses with the game, and takes on the current colour stage's palette. Speed and angles are at the top of `js/background.js`.

### Landscape stages

Every 5 waves the landscape changes as the next wave starts, crossfading over about 2.5 seconds:

- **Colour:** the sky, planet, mountains, mesas, ground and floating spores turn **one step around the 12-colour wheel (30°)**. Waves 1–5 use the original purple dusk, waves 6–10 shift 30°, and so on, coming back around after wave 60.
- **Decor:** the props on the near background layer switch theme. They keep their own colours so they stay recognisable on any palette:

| Waves | Decor |
|---|---|
| 1–5 | Glowing crystals |
| 6–10 | Alien plants with glowing seed bulbs |
| 11–15 | Alien egg clutches, some hatched |
| 16–20 | Toxic waste drums and glowing puddles |
| 21–25 | Defunct missiles stuck in the ground |
| 26–30 | Air fleet control towers with radar and hangars |
| 31–35 | City metropolis: mixed towers with lit windows |
| 36–40 | Palm trees |
| 41–45 | Nuclear reactors: cooling towers venting steam, reactor domes, with the city going up behind them |
| 46–50 | Downtown: nothing but streets and towers |
| 51–65 | Inside the planet and out again (see below) |

Ships, enemies, bullets and the HUD keep their colours. The decor themes live in `js/decor.js`.

### Shock waves and air pressure

The planet has air, so explosions push it around. Every bomb, blown-up vehicle, flagship, grenade, energy egg and boss drives a **shock wave** through it:

- **The front slows as it spreads,** from several times the speed of sound down to Mach 1 (1,000 units/s, the same speed of sound tier 3 missiles break).
- **The pressure jumps across it.** How much, and how hard the wind behind it blows, comes from the real shock equations (Rankine-Hugoniot), so a front at Mach 2 carries 14 times the pressure jump of one at Mach 1.1.
- **Then it sucks back in.** Behind the front the pressure drops below normal, so ships, debris and smoke are thrown outward and then drawn back. In big blasts the cold there turns to fog.
- **It bounces off the ground,** and where the two fronts meet a vertical one (a Mach stem) races along the surface. Vehicles rock on their springs as it passes.
- **Implosions** run inward, get stronger as they close, meet in the middle and burst back out. A **NUKE** is followed by one when its fireball collapses, a **gravity well** dies in a small one, and the Almighty Lobster's black hole slams shut in a big one.
- **Supersonic missiles** drag a shock along their Mach cone, so it reaches a ship off to the side only after the missile has gone by, weaker the further away it is.

Light ships are thrown about, heavy ones barely move. It does no damage of its own. Your ship only ever feels a gentle nudge (at most 70 units/s, half that with the shield up), and **enemy rounds are never pushed**, so a shot you're dodging won't change course. Tuning is `AIR_SHOCK`.

### The metropolis (waves 40–50)

The company mining this planet runs it from here. Through waves 40 to 50 its city comes in from the right, a little denser, taller and wealthier every wave:

- **Industry first:** foundries, refineries with their flares, ore silos and conveyors, container docks, blast furnaces.
- **Then commerce:** office slabs, stepped towers, landing decks with ships coming and going, housing domes, off-world relays, and an elevated train line.
- **Then finance:** glass spires, sails, lattices and twisting towers with neon edges, holograms, searchlights and live ore prices, up to eleven lanes of flying traffic, and the company's headquarters with a **space elevator** running from its roof to orbit.

It's at its densest when the eel arrives at wave 50. No two blocks are the same and nothing repeats: each one is built just before it comes into view. The mines and most of the weather keep out of town. It's `js/city.js`; `CITY` sets the waves and `STRIPS` how tall and dense it gets.

### Inside the planet (waves 51–60)

Beat the eel and the ground opens. You drop through the city's foundations and the crust into the works that keep the planet running, two waves to a level, deeper each time (the depth is shown next to the wave number):

| Waves | Level | Depth |
|---|---|---|
| 51–52 | **Freight Arteries**: pod tubes, lifts, stacked ore, tunnels to the far side | 120–400 km |
| 53–54 | **Coolant Works**: great fans, falls of coolant, pipes with gauges and sight glasses | 900–1,500 km |
| 55–56 | **The Planetary Mind**: racks of thought, and something that watches you | 2,300–3,200 km |
| 57–58 | **Mantle Forge**: drop hammers, crucibles, rivers of metal | 4,300–5,500 km |
| 59–60 | **The Core**: a small sun in a magnetic cage | 6,900–8,200 km |

They're in `js/depths.js` (`ZONES`). The road has the same bumps on every level, so vehicles drive exactly as they do on the surface. A new level is painted one picture at a time while the floor between the two is still sliding past, so the game doesn't stutter (`Easel` in `js/paint.js`).

### The Antimatter Bomb, and how to win

1. **Beat the boss at wave 60**, the **Armada Arsenal MegaZorg** (below). No bonus boss follows it.
2. **Take the Antimatter Bomb.** It floats in, and comes to you if you wait. A **PLANT** button appears where NUKE goes.
3. **Hold PLANT for a second** (N on a keyboard) and it goes into the core, which starts to disappear.
4. **Escape: 5 waves in 5 minutes, at full throttle** (see **The run** below). The clock starts the moment the bomb goes in, and counts down at the bottom of the screen. It turns red for the last minute and ticks out loud for the last 10 seconds. Waves 61–65 go back up through the forge, the mind and the freight tunnels, through the burning city, and out to the orbital ring. There's no boss after wave 65.
5. **Get clear and you beat the game:** the planet folds up and goes off behind you, for **1,000,000 points** plus 100,000 for every ship you have left, and you can post your score.

#### The run (waves 61–65)

**These waves aren't ships to clear, they're a distance to cover.** Each one is 32,000 units, and it's over when you've flown it, whatever is still in the air.

- **THROTTLE is wide open.** You have one here even if you never picked up a T: a full burn lasts 6 seconds and the tank refills in 3.5, every wave starts with it full, and losing a ship doesn't cost you a level. It lights by itself as you leave the core. Even coasting, you do twice the usual speed.
- **The implosion really is behind you.** It comes on at its own speed, so coast and it rolls in from the left, burn and it drops back. The closer it gets the harder it pulls. If it touches you, that ship is gone, and the next one starts with a good lead. Every 9–16 seconds another piece of the planet goes and it jumps closer. The bar under the clock shows it chasing you along the way out. When it's close and you have fuel, the THROTTLE button turns red and it says **HIT THROTTLE!**
- **Blast doors are shutting all the way along.** They start to close when you're a set distance off, so **the faster you come, the wider they still are**: about 210 units apart at full throttle, 120 if you coast. Two rails of light lead you in, green when you're lined up and amber when you aren't. The doors are solid and stop shots and lasers. Fly into one and you stop dead: it won't cost you a ship, but you have to slide along it to the gap with the implosion coming.
- **Blockades** hang between the doors, with 60% of the usual armour. There's always a clear line through them, straight from one gap to the next, and at full throttle they're behind you before they can take aim.
- **A NUKE** takes out the doors and ships in the rest of that wave and pushes the implosion back, but you still have to fly the distance.
- **When the clock reaches 0:00** the implosion crosses the whole screen and takes you with it, however many ships you have left.
- **It can be done.** Test pilots that see things late and steer imperfectly, like people do, get out with 1 to 1¾ minutes to spare. The worst of them hit ten doors and lost six ships on the way.

Tuning is `FINALE` (the bomb and the clock) and `RUN` (the chase) in `js/config.js`. The rules are in `js/finale.js` and `js/run.js`, and the implosion, the ring and the planet's end in `js/escape.js`. To test it, `?finale` starts with the wave 60 boss just beaten and `?wave=61` starts the escape (`?wave=63` starts it part of the way out, with 3 minutes left).

### Weather and geology

The planet is a super-earth with a thick, alien atmosphere, and it has weather. One system at a time builds up in the background, slowly. **It's only for show:** it's all drawn behind the mesas or further away, and nothing in the game reacts to it.

**You don't get it all at once.** The planet starts out bare, and every five waves brings one new sight, soon after the landscape changes:

| Waves | New in the background |
|---|---|
| 1–5 | Nothing: just the landscape and the planets |
| 6–10 | Thunderstorms |
| 11–15 | Crystal hail |
| 16–20 | Tornadoes |
| 21–25 | Volcanoes |
| 26–30 | Drill rigs and smelters around the volcanoes |
| 31–35 | Colliding plates and their mountains |
| 36–40 | Crystal mines |

Earlier sights can come back later, but sparingly: about two minutes of clear sky between them at first, down to 48 seconds from wave 31. The title screen stays bare. The order is `SIGHTS` at the top of `js/weather.js`, next to `pause` (how often) and `FLOW` (how fast it all moves, mines included).

- **Thunderstorm:** a supercell boils up behind the mountains, lit from inside. Each lightning bolt is a dim leader feeling its way down, then the bright return stroke and a flicker or two. A big one can set off a red sprite above the cloud.
- **Crystal hail:** crystals tumble down on the wind, glinting as their faces turn, and shatter where they land. Bigger ones fall faster.
- **Tornadoes:** a pair of funnels hang from the cloud. Each foot wanders and drags the rest after it, and debris goes round faster where the funnel is tighter.
- **Volcano:** a cone is shoved up out of the ground in jolts, then erupts in surges: lava bombs on real arcs, ash that climbs while it's hot and shears off in the high wind, and lava running down the gullies.
- **Colliding plates:** stress builds until a fault slips and a slab of crust jumps. The cracks between the slabs vent **noble gas** at high pressure, glowing its real colour (neon red-orange, argon violet, krypton green, xenon blue, helium peach). Every slip sends a fresh surge up the vents.

To see one right away, add `?weather=storm`, `hail`, `tornado`, `volcano` or `quake` to the link. It all lives in `js/weather.js`.

**Mining operations** turn up on the mesas now and then in the later waves, wherever there's something worth digging for. Where mountains are pushing up or a volcano is erupting, it's drill rigs over open fissures (with their gas flares), smelters pouring metal, and conveyors of glowing ore. In crystal country it's laser cutters slicing up crystal stands and bucket-wheel excavators eating along a seam. Both have winding towers with their cages going up and down, dump trucks shuttling back and forth, and floodlights. Also only for show. Add `?mine=tectonic` or `?mine=crystal` to the link to see them right away; they're in `js/mining.js`.

### Mothership (boss)

Boss battles come after every 5th wave, and **each boss has its own Mk count**: the mothership after waves 5, 15, 25..., **MechaJelly** (below) after wave 10, **Pizzaborg** (below) after wave 20, the **Space Whale** (below) after wave 30, the **Almighty Lobster of the Cosmic Void** (below) after wave 40, and the **5th Dimensional Eel** (below) after wave 50. The **Armada Arsenal MegaZorg** (below), after wave 60, is the last: escape after that and the game is won. For the mothership, a warning sounds and it moves in on the right side of the screen. Its main weapon is a **big laser**:

1. **Heat-up:** the emitter on its nose glows from red to white, a dashed red line and a shaded danger band show exactly where the beam will go, and the ship slides up or down to line up with you.
2. **Lock:** about half a second before firing, the aim freezes and the line flashes white and red. That's your cue to move out of the band.
3. **Fire:** a thick beam crosses the whole screen for a second. **Only a gold shield (level 9+) stops it**; otherwise you have to dodge. It also destroys wingmen and kills you if you touch the hull.

It also launches small swarms from its hangar. Shoot the hull enough (its meter is at the top of the screen) and it **retreats** for a big bonus and drops pickups. It isn't destroyed. It comes back 10 waves later with more hull and new abilities:

| Visit | Adds |
|---|---|
| Mk 1 (after wave 5) | Heat-up laser, hangar swarms of Stingers; **antenna control towers** on top and bottom |
| Mk 2 (after wave 15) | **Gun turrets** on top and bottom firing aimed spreads; some laser shots **sweep a cone** of 10° above to 10° below horizontal; Darters join the swarms |
| Mk 3 (after wave 25) | **Rocket launchers** on top and bottom, each rippling 3 straight rockets at you (they launch slow, then accelerate; they can be shot down); Whirlers and Seekers join the swarms |
| Mk 4+ | **Homing missile launchers** on top and bottom; fires the laser twice in a row |

**Destructible fittings:** the towers, turrets and launchers are separate targets mounted on the front-facing top and bottom of the hull. Each has its own health (a small bar shows once it's damaged; tougher every visit, like the hull) and is worth points when destroyed: tower 1,500, turret 1,000, rocket launcher 1,500, homing launcher 2,000. A destroyed turret or launcher stops firing, and wrecks keep smoking. Bolts, lasers, bombs, the pulse and wingman bombs all damage them, and they're solid: flying into one kills you. Destroying them doesn't drain the hull meter; you still have to shoot the hull to drive the ship off. Everything is repaired when it comes back. Tuning is `MOTHERSHIP.parts` in `js/config.js`.

Its laser also charges faster on every visit, and the sweep cone widens by 5° each way per visit (15° on Mk 3, 20° on Mk 4, … up to 40°). Tuning is under `MOTHERSHIP` in `js/config.js`.

### MechaJelly (boss)

A **fusion-powered jellyfish airship**: a glass bell with a reactor turning inside, a bridge, an engine and eight tentacles. It's drawn in the same plain style as the mothership: simple shapes, one soft gradient each, laid over one another in layers. It comes after wave 10, and it isn't a hard one. It's there to teach you what an **EMP** does (below).

- **It bobs in a slow sine the whole time**, whatever else it's doing. The bell and tentacles squeeze hardest at the bottom, where a sine needs the most lift, and let go at the top. The tentacles are real chains of weights that the bell drags about.
- **Don't get too close.** Within about 60 units of a tentacle they charge up for half a second, with a circle showing how far it will reach, then let go a **shock wave**: an EMP for 5 seconds, and your **wingmen stall, fall and crash**. It doesn't kill you.
- **Three songs of particles**, always in the same order, with the same rounds on the same beats, so you can learn them: three **rings** (each turned half a gap from the last), **rows** (evens, odds, evens, odds) and a **cascade** (down then up, with a gap in the same place). Every beat has its own note, and the lights round its rim come up just before it.
- **Tentacle flap:** it draws two tentacles back and lights up the slice of sky they're about to crack through. You have nearly a second and a half, and it stops following you with 0.8 seconds to go. This one does kill.
- **Sonic jamming** (its special): it drifts to the middle and gives off an EMP that swells and shrinks three times, further each time. The dashed circle is the furthest it will go: never more than 60% of the screen, so there are always corners to hide in.

The order never changes: rings, flap, rows, flap, cascade, jamming. Beaten, it loses its lift, sinks with its bell for a parachute, and goes off when it hits the ground. It leaves two **W** pickups, because it's hard on wingmen. Test pilots with typical wave 10 gear beat it in about 50 seconds and usually lose no ships; clumsy ones lose one. Tuning is `JELLY`.

### EMPs

MechaJelly gives them off, and so do the MegaZorg's tactical nukes.

- **Every missile in the air shuts down and falls**, yours and theirs. The warheads still work, so yours go off on whatever they land on.
- **While you're knocked out** (5 seconds from MechaJelly, 12 from a tactical nuke) your neon lasers fire red bolts, and your missiles have no motor and no guidance. You can still let a round go: it **drops like the dumb bomb** and explodes where it lands. The MISSILE button says **JAMMED** and the time left is under the shield meter. **You don't lose any tiers.**
- **Wingmen stall and crash** only from MechaJelly's.
- **A purple shield or better stops it**, for you and your wingmen, for as long as it's up.

The rules are in `js/emp.js`.

### Pizzaborg (boss)

A single **cyborg pizza slice** built like a pizza shop's **neon sign**: glowing tubes on a dark board, dripping cheese, one corner replaced with armour plate, and a red eye that follows you. It flies point first and **keeps its point aimed at your ship**. The neon sputters more as it takes damage. It shows up after wave 20, as tough as it was there when it also came at wave 10, and fights in this order:

1. **Toppings:** one by one they power up, lift off the neon layer, fold out fins, guns and an engine, and attack as **fighter ships**: they run in on you, fire once their nose is on you, break off, loop round and come again. The slice takes no damage yet; hitting it just shakes toppings loose sooner, and shooting a topping sends that one off.
   - **Pepperoni Fighter:** twin guns that converge on you.
   - **Olive Interceptor:** small and quick, with fast single shots.
   - **Mushroom Bomber:** slow and tough, with heavy three-way shots.
   - **Pepper Gunship** (Mk 2+): a flying wing that fires three-round bursts.
2. **Eating its cheese:** once every topping has left and you've shot them down (or 12 s after the last one left), it pulls its cheese down into its tip and swallows it. The cheese was its armour, so from here on it can be hurt.
3. **Charge:** rails slide out around the tip, it heats up, and a dashed line shows the wave that's coming.
4. **Sine wave blaster:** three volleys of glowing, see-through cheese chunks fired from the tip along a sine wave, with the next wave shown between volleys. Any shield stops them. Then it rests, recharges and fires again until it's beaten.

Beat it and it gets eaten, bite by bite, down to the crust. It pays a 5,000 x Mk bonus and drops the same pickups as the mothership.

| | Mk 1 | Mk 2 | Mk 3 | Mk 4+ |
|---|---|---|---|---|
| Toppings | 6 | 8 | 10 | 11 |
| Most in the air at once | 4 | 5 | 6 | 7 |
| Waves at once | 1 | 1 | 2 | 2 |
| Health | 420 | 714 | 1,008 | 1,302 (+294 each Mk) |

From Mk 2 the waves also fling off small falling chunks. Tuning is `PIZZABORG` in `js/config.js`.

### Space Whale (boss)

A giant star-speckled whale that swims in after wave 30. Its body is a chain of joints, so it bends, dives and leaps along the path its head takes. Hits anywhere on the body count; **its open mouth takes 2.5x damage**. Touching it is fatal. It repeats this round:

1. **Drift:** it cruises on the right while the gun barnacles on its back and belly take aimed shots. Each barnacle can be shot off for 1,000 points.
2. **Inhale:** it opens up and draws in a current that pulls your ship, your shots and your bombs toward its mouth. Your ship is always faster than the pull, so steer away. It's also the best time to shoot, or to feed it a bomb.
3. **Spout:** it blows a fountain of glowing drops that arc up and rain down. Any shield stops them.
4. **Dive and breach:** it goes underground, where nothing can hit it. The arc of its leap is drawn for 1.6 seconds, then it bursts out along that arc and crashes back down.

Beaten, it goes limp and sinks into the ground. It pays a 15,000 x Mk bonus and the boss pickups. Each return adds 70% more health, a denser spout and one more leap in a row. Tuning is `WHALE`.

### Almighty Lobster of the Cosmic Void (boss)

A giant armoured lobster that glides in after wave 40. It has **nine sections**: two claws, head, body, four tail rings and the tail fan. Each one wears its own plate of shell, and it has to be taken apart piece by piece:

1. **Break the shell.** Hits on a plate only wear that plate down. It cracks in two stages, then comes off in tumbling shards and uncovers the soft, glowing core of that section.
2. **Burst the core.** A bare core takes **double damage**. When it bursts, that section is finished: claws and the tail fan drop off, the rest burns out to a husk (weapons go straight through a husk, but don't fly into one).

It's beaten when all nine cores have burst. The boss meter counts the plates that are left. Homing missiles go for bare cores first.

**Every attack belongs to a part, so taking it apart takes its attacks away:**

| Attack | What happens | Comes from |
|---|---|---|
| Claw jab | It cocks a claw, shows the lane it will punch through, then throws its whole body in behind it | Either claw |
| Claw swipe | It raises a claw and rakes it through the whole arc in front of it. Back off to the left | Either claw |
| Nebula mist | The whiskers light up, thrash, and fling off puffs of glowing plasma that drift across the screen for about 6 seconds. Any shield stops them. A passing claw drags them along | Head |
| Energy eggs | It curls up round the egg sack under its tail, then snaps open: eggs float out, slow down and burst. The rings show how far each will reach. They can be shot. Purple shields and up stop the blast | Tail rings (fewer eggs for each ring destroyed) |
| Shell drones | Things living on the shell lift off and attack. Breaking a plate shakes one loose too | Plates that are still on |

The drones are the **Void Barnacle** (a hovering gun, pushed back by its own recoil), the **Void Krill** (a small crustacean that swims at you in kicks of its tail) and the **Void Sponge** (drifts, swells up, then squeezes out a ring of spores).

It attacks more often the more of it is gone. It pays 1,500 points a plate, 2,500 a core and a 20,000 x Mk bonus, plus the boss pickups. Each return adds 70% more health, more mist, eggs and drones, and from Mk 2 the second claw follows straight on from the first. Tuning is `LOBSTER`.

### 5th Dimensional Eel (boss)

It comes after wave 50. A **black hole** opens and pulls at you, collapses on itself, and through the wormhole it leaves behind slithers something that is **in several moments at once**:

- **It slithers through rips in space.** Half of it can be going into one rip while the front comes out of another, across the screen or behind you. A rip is open for a second before it comes out, and it avoids opening one right on top of you.
- **Its time runs unevenly.** It surges, almost stops, and surges again.
- **Its past selves trail behind it** in shifting colours. They're harmless. The pale dashed outline **ahead** of it is its future self: that's where it will be 0.6 s from now, so don't be there.
- **Deja vu:** now and then one of its past passes turns solid (pale violet) and comes through again two seconds later. You can't shoot the past, but it can hit you.
- **Clock rounds** fly out in a ring, stop dead, then run their whole flight backwards. Shields and rotors stop them.
- **The singularity:** a black hole opens behind you, on the left, and the eel coils round it. It drags your ship in, faster than you can fly once you're close, and bends your shots. Get away to the right as soon as it opens. **THROTTLE** leaves it behind for good (+1,000); if you arrive without any, a **T** drops at the start of the fight.

Its body is one long target and **its head takes double damage**. It pays 25,000 x Mk plus the boss pickups, and comes back with 70% more health each time.

**A NUKE doesn't kill it: it collapses its wavefunction.** The rips, echoes and pull are gone and it's down to one dimension, where it's just an eel: small, lost, with next to no health and nothing but its touch to hurt you. You still get the full bonus for finishing it.

It isn't moved step by step: where its whole body is, is one function of time (`runs(t)` in `js/eel.js`), so its echoes, its future self and the deja vu strikes are that same function asked about other moments. The black hole bends what's behind it with the real lens equation. Tuning is `EEL`. To try it: `?wave=50&boss&give=U17W18S9B6H6T3N1`.

### Armada Arsenal MegaZorg (the final boss)

After wave 60, in the core, a war machine a mile high rises out of the dark. It's a chimera: a **falcon's** head and wings, a **lion** for a chest, a **ram** for a shoulder and a **serpent** for a tail. It's so big it stands behind the road and only its top half shows.

**Every animal has its own attack, and losing the animal loses the attack:**

| Animal | Attack | How to live through it |
|---|---|---|
| **Falcon** (head) | **Gaze:** whatever its eye looks at burns, and it looks from one end of the sky to the other, starting on the side you're furthest from | **It has to blink.** Stay just ahead of the beam and slip through when the eye shuts (for half a second). Only a gold shield or better holds the beam |
| **Falcon** (wings) | **Feathers** that hang in the air, find you, then stoop | Move once they've turned to face you, or shoot them down |
| **Lion** (chest) | **Fire breath:** breathing in drags you toward it, then it breathes out a jet of fire that follows you slowly | Wait for the roar, then head for the side with room. **Hot gas rises, so under is easier than over.** Any shield keeps it off |
| **Ram** (shoulder) | **Battering ram:** it lines up, then its whole head comes down the lane on a hydraulic neck and hits whatever's at the end | Get out of the lane once it stops moving, and stay out until the head has been winched back. **No shield stops it**, and its slipstream shoves you |
| **Serpent** (tail) | **Venom:** it slides round to the front, rears up and spits. Every glob bursts into toxic clouds that hang for about 3 seconds | Keep clear of the marked spots. Globs can be shot down. A cyan shield clears the clouds; purple stops the globs too |

**The rest is the armada's arsenal:**

| Part | Weapon |
|---|---|
| Raised arm | **Tactical nukes**, which the serpent fetches from the magazine on its hip (if the serpent's gone the arm fetches its own, but more slowly) |
| Front arm | **Gatling gun**: it can only swing so fast, so keep moving |
| Every layer of armour | **Cannons** that each pick their own moment, and now and then fire together in a **broadside** |
| Bare cores | **Overload**: rings of plasma, once there's nothing else left |

**Take it apart.** Eight sections wear **armour** over their **works** (the bare machinery), and each layer has its own cannons, which come off with it. Inside the works of the chest, waist and ram are the **three cores** that run it: a fusion heart, a dynamo and a flywheel. Cores take 1.5x damage. Each one you destroy puts its lights out for about 3 seconds, and **when all three are gone, it falls**. The falcon, the wings, the serpent and the arms are up to you.

**Tactical nukes** are thrown at where you were, and a marker shows the spot. The inner circle is the blast, which kills. The outer circle is its **EMP: it knocks out your missiles, and every neon laser on your ship and your wingmen, for 12 seconds** (see **EMPs**). Get clear, raise a shield that stops blasts (purple or better), or **shoot it out of the air**.

It pays 100,000, plus 2,500 a layer and 10,000 a core. Your own NUKE strips a layer of armour off everything, but it can't finish a core. When it's beaten, the Antimatter Bomb arrives by itself.

**How it's drawn:** in the same plain style as the mothership and MechaJelly, out of simple shapes laid one over another, each with one soft gradient, a thin light edge and a soft shadow. The detail is all machinery: hinges, pistons, bellows, fans, gears, vents, hoses, a drum of rounds, a mane of plates like a jet nozzle's, a horn that's a coil of collars, and a serpent of links on a hose that draw apart as it stretches. As it's worn down, panels blow out of it and there are fires inside. All of it is in `js/zorgart.js`.

Its joints are springs, so every hit and every recoil rocks it. The flames are puffs of burning gas that the air slows, swells and lifts. The animals are in `js/beasts.js` and the body in `js/megazorg.js`. Tuning is `ZORG` in `js/config.js`. To try it: `?wave=60&boss&give=U20W16H5P9B9S16`.

### Pizzaborg Supreme (random bonus boss)

The **whole pie**, with a flickering neon PIZZA sign on top. Each time you beat a boss, from the second boss on, there's a **1 in 2 chance** it rolls in for a bonus fight before the next wave. It has the same Mk as the boss you just beat, doesn't use up a boss slot, and never comes twice in a row. It pays its own 5,000 x Mk bonus and a second set of boss pickups.

It fights in the same order as the slice, but it flings its toppings off its spinning rim as they are: **pepperoni** throws itself on a curving frisbee path (the arc is shown first), **mushrooms** float and puff rings of spores, **olives** bounce around under gravity, **peppers** (Mk 2+) fire aimed bursts, and **anchovies** (Mk 3+) swim after you. Then a slice slides back and it fires the sine wave blaster from its core. Beaten, it falls apart into slices.

| | Mk 1 | Mk 2 | Mk 3 | Mk 4+ |
|---|---|---|---|---|
| Toppings | 10 | 14 | 18 | 22 |
| Waves at once | 1 | 2 | 2 | 3 |
| Health | 520 | 884 | 1,248 | 1,612 (+364 each Mk) |

Tuning is `SUPREME` in `js/config.js`.

### Titan mech (miniboss)

Once in **each stretch between two boss battles**, on one of the middle waves (the 2nd to 4th wave after a boss; waves 7–9, 12–14, and so on), a **Titan** rolls in from the right edge: a humanoid robot torso on a tank chassis. Each appearance comes in a new colour: **aqua green**, then **blue**, then **orange**, then **red** (its final, powered-up form, with spiked armour and a blazing core). Later appearances stay red. Every colour has tougher armour, faster aim and fire, and bigger bursts.

- **Physics:** the chassis rides the real terrain on spring/damper suspension with scrolling treads, holding its own station on the right of the screen. The torso sits on a sprung waist joint that sways back when the treads accelerate and rocks with every shot's recoil.
- **Both hands are guns that aim in every direction.** Each arm is a two-bone chain (bicep and forearm) solved with inverse kinematics so the gun hand points along its aim, and the arms swing at a limited rate, so fast moves can outrun them. The left hand fires bursts of needles; the right fires plasma spreads that lead your movement. Each hand glows before it fires.
- **Its face always watches your ship.**
- **Pieces come off one at a time:** every hit wears down the next piece in line (left hand, then left forearm, then left bicep, then the right arm's hand, forearm and bicep). That piece has a blinking dashed marker and its own health bar, and **direct hits on it do 1.5x damage**. Knocked-off pieces are rigid debris: they keep the robot's motion, tumble, bounce on the terrain, tip flat and slide away with the ground, and the exposed joint sparks and smokes. Once one arm is gone, the other hand fires faster.
- **Self-destruct:** with only the torso left, it can't be damaged any more and starts a **5 second countdown** (shown above its head and on the boss bar): it races to get under your ship, vents fire and spits rings of bullets, and a pulsing circle shows the blast radius. Then it explodes with a huge blast that kills anything inside (a purple or gold shield protects you), shoves and damages nearby enemy ships, and throws its torso, head and road wheels across the ground. Get high or far away!
- **Reward:** 500 points per piece and 5,000 for the kill (both x its colour level), plus a U, a W, a B, a P, and a 50% chance of an S.
- The wave doesn't end until it's destroyed. Flying into it kills you. Tuning is `ROBOT` in `js/config.js`.

### Enhanced (Mk II) enemies

From wave 7, some ships spawn as **enhanced Mk II** versions: a gold halo with rotating ticks, gold trim, a slightly bigger hull, about 1.8× HP and 2.5× points. The share grows from 15% at wave 7 to 60%, and from wave 8 an all-Mk II "elite squadron" can appear.

Each Mk II keeps its normal attack but can also launch a **special**. A collapsing gold ring warns you about half a second before it fires, and special rounds are gold:

| Type | Special |
|---|---|
| Stinger Mk II | Scatter fan: 5 fast rounds |
| Darter Mk II | Double afterburner dash (re-aims between legs), laying a trail of hovering mines |
| Whirler Mk II | Three-armed spiral stream for about 2 seconds |
| Seeker Mk II | Three laser sights in a fan, then needle bursts down all three lines |
| Bulwark Mk II | Nova: a ring of 20 heavy rounds plus a 4-missile salvo |

Specials happen two ways:
- **Randomly:** about 30% of a Mk II's attacks are its special instead of the normal attack.
- **In formation patterns:** while a swarm holds a shape, it periodically orders all its Mk II ships to fire specials together. The shape decides the timing:
  - **Burst** (circle, rings, star, sunflower): all at once.
  - **Ripple** (wall, row, wave, grid, spiral): one after another along the shape.
  - **Alternate** (vee, arrow, diamond, triangle, cross): every other ship, in two volleys.

### Swarms

Each swarm follows a moving anchor point. It either flies straight across the screen, weaves up and down, or flies in, holds position, then leaves. Members switch between two behaviors:

- **Murmuration:** a bird-like flock that swirls around the anchor while keeping a loose ball shape and spacing apart.
- **Formation:** members steer into slots in a geometric shape: vee, arrow, wall, row, wave, hex grid, circle, double ring, diamond, star, triangle, sunflower, cross or spiral. Some shapes slowly rotate.

When a ship is destroyed, the formation re-forms around the survivors. Bulwarks lead from behind their escorts.

**Every swarm grows by one ship per wave** (wave 1 swarms have 6 to 9 ships, wave 10 swarms have 9 more, up to 40 per swarm), including the mothership's hangar swarms. Tuning is `SWARM_GROWTH` in `js/config.js`: `startCut` shrinks every swarm from wave 1 on. New enemy types unlock as waves go up. Every 5th wave brings a flagship. Fire rate, bullet speed and enemy HP increase over time. **Bullet density is capped so there's always a way through:** once enemy bullets start piling up on screen (bullets within 160 units of your ship count triple), every enemy, vehicle and the mothership slows its fire, and no new attacks start until it thins out. Mk II specials respect it too: a swarm's coordinated special order includes at most 6 Mk II ships (fewer when the screen is busy), Darter mine trails are spaced so you can slip through, and Whirler spirals cut short when it's crowded. Tuning is `BULLET_DENSITY` in `js/config.js`.

## Code layout

```
index.html            menus and page shell
css/style.css
js/main.js            game loop, menus, fullscreen and orientation handling
js/game.js            game state, spawning, collisions, rendering
js/config.js          tuning values (speeds, controls, caps)
js/input.js           multi-touch controls and keyboard
js/player.js          ship movement, weapons, placeholder ship drawing
js/enemies.js         enemy stats, attacks, placeholder drawing, attack warnings
js/swarm.js           flocking and formation steering, slot assignment
js/formations.js      geometric formation shapes
js/director.js        wave building, difficulty ramp, boss and bonus boss schedule
js/mothership.js      the mothership boss: laser, hangar swarms, abilities per visit
js/pizzaboss.js       what both pizza bosses share: fight phases, armour, sine wave blaster
js/mechajelly.js      MechaJelly: its bob, tentacles, songs, flap and jamming
js/jellyart.js        the layers of simple shapes it's drawn with
js/emp.js             EMPs: dead missiles, lasers knocked out, wingmen stalling
js/pizzaborg.js       the Pizzaborg slice: aiming its point, launching ships, drawing
js/supreme.js         the whole pie, the random bonus boss
js/toppings.js        their toppings as enemies: attack ships, and the pie's flung toppings
js/neon.js            neon tubes and the topping artwork
js/cheese.js          the blaster's sine wave rounds and falling chunks
js/hovertanks.js      hover tanks: three species, five tiers, armour that blows off
js/debris.js          broken-off pieces that fall, bounce, settle and wreck vehicles
js/leaderboard.js     shared high scores (firebase-rules.json is its database's rules)
js/changelog.js       what's new, by date, for the UPDATES page on the title screen (add new things to the top)
js/update.js          reloads the title screen when the site has a newer version
js/fullscreen.js      full screen where the browser allows it, and the guide for iPhones where it doesn't
js/whale.js           the Space Whale: jointed body, inhale, spout and breach
js/lobster.js         the Almighty Lobster: sections, claws, whiskers, tail and its fight
js/lobsterart.js      its shell plates, soft cores and husks
js/brood.js           its nebula mist and energy eggs
js/eel.js             the 5th Dimensional Eel: its course through space and time, and its attacks
js/eelart.js          how it, its rips and the black hole are drawn
js/shelldrones.js     its barnacle, krill and sponge drones
js/megazorg.js        the MegaZorg, the last boss: its body, layers, weapons and how it falls
js/zorgart.js         everything it's made of, painted
js/beasts.js          its animals and their attacks: gaze, feathers, fire breath, battering ram, venom
js/tacnuke.js         its tactical nukes: flight, blast, EMP and mushroom cloud
js/audio.js           the synth everything is played on, the laser's hum and the older sounds
js/sounds.js          the sound bank: guns, deaths, pickups, bosses, menus and the background
js/engines.js         engine, jet and servo sounds of the enemy machines
js/cannons.js         the cannon modules that U pickups bolt on to your ship
js/jammer.js          tier III air support: the supersonic jammer, and ships falling with dead engines
js/throttle.js        the afterburner and running past swarms
js/fallout.js         the mushroom cloud and fallout a NUKE leaves behind
js/missiles.js        homing missiles: thrust, steering, sonic booms and shock cones
js/weather.js         background storms, hail, tornadoes, volcanoes and rising mountains
js/city.js            the metropolis of waves 40-50
js/depths.js          the five levels inside the planet
js/escape.js          the implosion, the orbital ring and the end of the planet
js/finale.js          the Antimatter Bomb, the escape's clock and winning
js/run.js             waves 61-65: outrunning the implosion, blast doors and blockades
js/paint.js           materials, windows, neon and lettering for the city and the levels
js/mining.js          mining operations on the mesas: rigs, smelters, excavators, laser cutters
js/air.js             shock waves, the suction behind them, and implosions
js/asteroids.js       falling asteroids that hit everything
js/orbs.js            the ruby shield's spinning orbs
js/rotor.js           the emerald shield's laser rotor
js/airsupport.js      the allied fighter from A pickups
js/platoon.js         jetpack troopers: flight, squad tactics, rifles and grenades
js/robot.js           the Titan miniboss: treaded robot, IK arms, dismemberment, self-destruct
js/dogs.js            robot dog packs: gallop, skid, turrets
js/golem.js           the Crystal Golem: berserk wild card that fights everyone
js/vehicles.js        ground vehicles: suspension physics, driving AI, placeholder art
js/projectiles.js     mortar / tank shell / wave-missile ordnance, blasts and warning markers
js/ordnance.js        new-enemy physics ordnance: bouncing balls, fission cores, gravity wells, flail maces
js/background.js      procedural tiling parallax layers, palette stages
js/decor.js           background decor themes (one per 5-wave stage)
js/particles.js, js/sprites.js, js/hud.js
```

To swap in real art later, replace `drawPlayer` (player.js), `drawEnemy` (enemies.js), and the bullet and pickup drawing in `game.js`. The gameplay code doesn't depend on how anything is drawn.
