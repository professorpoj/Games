# Ideas log

Ideas that are parked for later. Nothing here is built yet.

## Music (parked December 2026)

**Goal:** music for people playing on their phones.

**Current plan:** no music in the game for now. Players can run their own music
app and set the volume themselves; the game only plays its sound effects.

### Option A: player's own music, ducked by the game's sound effects

- A web page can ask to mix with other audio, but can't reliably make the phone
  lower another app's music. iPhone Safari has a "transient" audio session type,
  but a WebKit comment says it is treated as plain mixing
  (https://bugs.webkit.org/show_bug.cgi?id=264473). No dependable way found for
  Android browsers.
- Real ducking needs one of:
  1. a "load your own songs" picker, so the game plays the files itself (won't
     work with Spotify or Apple Music streaming), or
  2. packaging the game as an installed app.
- Duck only for big moments (mothership beam, Titan blast, bombs, nuke, ship
  exploding). The guns fire constantly, so ducking on everything would keep the
  music quiet all game.
- Not tested on a real phone.

### Option B: a short MP3 loop shipped with the game

- A 60 second loop is roughly 0.7 MB at 96 kbps or 1 MB at 128 kbps.
- Load it in the background after the game starts, so it doesn't delay the menu.
- Start it on the first tap (browsers block sound before that), add a Music
  on/off button, and pause it with the game.
- MP3s can leave a small gap at the loop point; trim or crossfade it.
- The repo is public: only use original or suitably licensed music.

### Option C: music generated in code

- The sound effects are already synthesized in `js/audio.js`; a looping synth
  track could be made the same way, with almost no download and no licensing.
- It would sound like retro arcade music, not a recorded song.
