# ⛳ Mini Golf

Mini golf for phones, tablets and computers: **3 courses, 27 holes, real putting physics.** Plain HTML, CSS and JavaScript, with no framework, no build step and no dependencies. It deploys to GitHub Pages as-is.

**Play:** `https://YOUR-USERNAME.github.io/YOUR-REPO/` (once deployed, see below)

## Courses

| Course | Difficulty | What's on it |
|---|---|---|
| Sunny Meadow | Easy | Straight putts, gentle bends, posts, a pond, a mound, a bowl |
| Lakeside | Medium | Bridges, a windmill, pinball posts, bunkers, sliding blocks, a side-hill, an island green, portals |
| Volcano Peak | Hard | A 16% ramp, a cup on a summit, twin windmills, ice, a narrow causeway, a portal maze |

Choose any course from the main menu. Each one keeps its own best score and resume point, and the scorecard offers the next course when you finish.

## Physics

Everything is in real units (centimetres and seconds), and the constants come from measurements rather than "feel" tuning:

| | Value | Source |
|---|---|---|
| Ball | 42.67 mm across | regulation ball |
| Hole | 108 mm across, 102 mm deep | regulation cup |
| Rolling resistance | 70 cm/s² | Stimpmeter: a ball released at 1.83 m/s rolls 2.4 m on this carpet |
| Skid | friction 0.25 | ball on carpet; the putt skids, then rolls at 5/7 of launch speed |
| Rails | restitution 0.72, friction 0.15 | rubber-faced wooden rails |
| Gravity | 9.81 m/s² | |

What that gives you:

- **The hole behaves like a real one.** It's simulated in 3D. Once the ball's centre passes the lip it tips in, falls, and meets the far lip like a rolling ball hitting a step, with angular momentum about the edge conserved. Nothing about dropping in is scripted. A straight putt drops at up to **1.62 m/s**, which matches the published value (Penner, *The physics of putting*, 2002, gives 1.63 m/s). Off-centre putts need to be slower. Faster balls lip out or hop over, and a near-miss crawls out over the lip.
- **Skid, then roll.** A putted ball starts by sliding. Friction spins it up until it rolls, at 5/7 of its launch speed (solid sphere).
- **Rails.** The rail meets the ball at its equator, so friction there scrubs topspin. A head-on bounce comes back at about 40% of the impact speed and has to skid before it rolls again. A 45° bank keeps about 65% and comes off flatter (around 27°). A glancing hit keeps over 90%.
- **Slopes in % grade.** A rolling ball feels 5/7 of g·sinθ. It can't come to rest on anything steeper than about 10%, and side slopes make putts break.
- **Sand, ice, water** change rolling resistance and sliding friction, or cost a stroke.

The physics code is `js/physics.js`. Its header comment explains each part.

## Controls

| | Phone / tablet | Computer |
|---|---|---|
| Aim and power | Press anywhere, pull back like a slingshot | Click and drag, or ← → aim and ↑ ↓ power |
| Putt | Let go | Let go, or Space / Enter |
| Cancel a shot | Slide back to where you started, then let go | Same |
| Pause | ❚❚ button | Esc or P |
| Sound on/off | Pause menu | M |

Power maps linearly to ball speed, like the length of a pendulum putting stroke, up to 4.2 m/s at full pull. The white dotted guide shows your line up to the first rail, including how the ball comes off it. It deliberately doesn't show how far the ball will roll: judging pace is the game. The most you can score on a hole is par + 4.

## Deploy to GitHub Pages

1. Create a new **public** repository on GitHub, e.g. `mini-golf`.
2. Put these files at the root of the repo (`index.html` must be at the top level, not in a subfolder). Either:
   - **In the browser:** on the new repo page, click **Add file → Upload files**, drag in everything from this folder (including the `css`, `js`, `icons` and `tools` folders), then **Commit changes**. Or:
   - **With git:**
     ```bash
     cd mini-golf
     git init
     git add .
     git commit -m "Mini golf"
     git branch -M main
     git remote add origin https://github.com/YOUR-USERNAME/mini-golf.git
     git push -u origin main
     ```
3. In the repo, open **Settings → Pages**. Under **Build and deployment**, set **Source** to **Deploy from a branch**, **Branch** to `main`, folder `/ (root)`, then **Save**.
4. After a minute or two the game is live at `https://YOUR-USERNAME.github.io/mini-golf/`. The **Actions** tab shows deploy progress.

**Updating:** push again and Pages redeploys. The service worker loads from the network first, so players get the new version on their next visit. If you add or rename files, list them in `ASSETS` in `sw.js` and bump `VERSION`.

**Link previews (optional):** chat apps want an absolute image URL. In `index.html`, change `og:image` to `https://YOUR-USERNAME.github.io/mini-golf/og-image.jpg`.

## Run it locally

Double-click `index.html`: it runs straight from the file system. For the offline and install features you need a web server:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

To try it on your phone before deploying, run `python3 -m http.server 8000 --bind 0.0.0.0` and open `http://YOUR-COMPUTER-IP:8000` on a phone on the same Wi-Fi.

Jump straight to a hole with `index.html?course=lakeside&hole=6` (practice mode: nothing is saved). Course ids are `meadow`, `lakeside` and `volcano`.

## Project layout

```
index.html              page shell, HUD and menus
css/style.css           styles (safe areas, big touch targets, no zoom/pull-to-refresh)
js/levels.js            the courses and holes as plain data  ← edit this to make your own
js/physics.js           real-units ball physics: skid/roll, rails, slopes, 3D cup; no DOM
js/render.js            canvas renderer and camera (fit + auto-rotate)
js/audio.js             synthesised sound effects
js/game.js              game flow, course menu, input, HUD, saving, sharing
sw.js                   offline cache (network-first)
manifest.webmanifest    install-to-home-screen info
icons/                  app icons and favicon
tools/check-levels.js   level checker (Node, no dependencies)
```

## Make your own holes and courses

Courses live in `js/levels.js` as `{ id, name, difficulty, blurb, holes: [...] }`. Add a course object to the list at the bottom of the file and it shows up in the menu.

Each hole is a plain object, in **centimetres**:

```js
{
  name: 'Corner Pocket',
  par: 3,
  hint: 'Shown when the hole starts',
  tee: [30, 220],                          // start position
  cup: [90, 40],
  boundary: roundRect(0, 0, 120, 250, 14), // outer rail polygon
  walls:   [rect(40, 120, 60, 6)],         // solid blocks
  bumpers: [[60, 170, 3]],                 // round posts [x, y, radius]
  zones: [
    { type: 'sand',  poly: blob(30, 80, 15, 10) },
    { type: 'water', rect: [80, 150, 40, 30] },
    { type: 'slope', rect: [0, 60, 120, 40], dir: [1, 0], grade: 4 },  // 4% tilt to the right
  ],
  movers: [{ type: 'spinner', x: 60, y: 90, len: 25, width: 3, arms: 3, speed: 1.5 }],
},
```

- The ball is 4.27 cm across and the hole 10.8 cm. Holes around 80–140 cm wide and 200–300 cm long fit a phone screen well.
- y points **down**. Put the tee near the bottom and the cup near the top.
- Helpers available inside the file: `rect`, `roundRect`, `arc`, `blob` (organic shapes), `band` (wavy rivers) and `corridor` (straight hole with narrow waists for windmills).
- Zone types: `sand`, `ice`, `water`, `bridge` and `land` (both go over water; list them after it), `slope` (`dir` and `grade` in %), and `funnel` (a cone; positive `grade` dips towards the centre, negative is a mound).
- Movers: `spinner` and `slider`. Leave at least 6 cm between a mover's furthest reach and any wall so the ball can't get squeezed.
- Portals: `portals: [{ a: [x, y], b: [x, y] }]`. The ball keeps its speed and direction.

Then check your work with the game's own physics:

```bash
node tools/check-levels.js                   # every hole (several minutes)
node tools/check-levels.js volcano           # one course
node tools/check-levels.js volcano 4         # one hole
node tools/check-levels.js --par             # simulate a practised player to suggest par (slow)
node tools/check-levels.js --par --casual    # ...or a first-timer
```

The checker confirms the tee and cup are on open ground. It fires thousands of random shots to make sure the ball can never escape or roll forever, and it searches for the fewest strokes it can find. `--par` simulates a player who picks safe shots and hits them with human-sized aim, power and timing errors (±1.8°, ±4.5% power for practised; ±3.5°, ±10% for a first-timer).

## Tuning

The constants at the top of `js/physics.js`:

| Constant | What it does |
|---|---|
| `STIMP` | carpet speed in cm (higher = faster carpet, the ball rolls further) |
| `MU_SLIDE` | how long the initial skid lasts |
| `RAIL_E`, `RAIL_MU` | rail bounce and grip |
| `MAX_SPEED` | ball speed at 100% power (cm/s) |
| `CUP_R`, `BALL_R` | hole and ball size; a bigger hole is more forgiving |
| `SURFACE` | per-surface multipliers for sand, ice and bridges |

How far you have to drag for full power is `dragRange()` in `js/game.js`. It's 42% of the shorter screen side, clamped between 130 and 300 px.

## Design notes

- **Fixed 240 Hz physics steps**, with 4 sub-steps whenever the ball is at the hole. The ball can't tunnel through a rail even at full power, and it's deterministic, which is what lets the level checker replay the game exactly.
- **Static layer caching:** grass, rails, sand and the cup are drawn once per hole (or screen resize) into an offscreen canvas. Each frame only copies that and draws the moving parts. Device pixel ratio is capped at 2.
- **Camera:** the hole fills the space below the HUD and turns 90° when that gives a bigger picture (landscape). Drag input goes through the inverse transform, so controls feel the same either way.
- **Pointer Events** cover mouse, touch and pen with one code path. `touch-action: none` and a few iOS handlers stop scrolling, zooming and pull-to-refresh from stealing the drag.
- **No assets to load:** sounds are synthesised and all graphics are drawn in code.

## Ideas for next steps

- Pass-and-play for 2–4 players on one device
- A hole-select practice menu
- A daily challenge hole with a shareable result
- An online leaderboard (needs a small backend such as Supabase or Firebase)

## License

Add the license you want before publishing (MIT is a common choice for small games).
