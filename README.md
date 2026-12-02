# Dragon Courier

**▶ Play now: [linding62.github.io/dragon-courier](https://linding62.github.io/dragon-courier/)**

A small browser game made for the AI Dev NYC 2026 Game Night Hackathon.

A dragon has to deliver 50 cheeseburgers from Pier 60 to Hudson Yards on Manhattan's west side, in at most two moves. Each move is a real-time 3D leg: fly over the city or swim up the Hudson, and steer around cranes, helicopters, balloons, barges, ferries and pilings. Three collisions and the cargo is lost.

- **Flight routes:** Battery Park – Pier 25 – Little Island – Pier 60 – Hudson Yards
- **River routes:** Little Island – High Line, Pier 60 – High Line, High Line – Hudson Yards
- **Storm shortcut:** the direct flight Pier 60 → Hudson Yards wins in one move, but it is denser, with gusts, rain and lightning.

## Play

**Play in your browser: https://linding62.github.io/dragon-courier/**

To run it locally there is no install and no build step. Open `index.html` in Chrome or Edge (it works straight from the file), or serve the folder:

```
python -m http.server 5000
```

and open http://localhost:5000.

**Controls in a 3D leg:** arrow keys or WASD to steer (climb and dive when flying, speed up and slow down when swimming), or press and drag.

## Files

| File | What it does |
| --- | --- |
| `game.js` | Rules: stops, routes, legal moves, win and lose |
| `ui.js` | Map clicks, status, event log, Restart |
| `scene.js`, `shaders.js` | Animated 2D waterfront map (WebGL2) under the SVG |
| `course.js` | One 3D leg: obstacles, steering, collisions (no drawing) |
| `travel.js`, `models.js`, `shaders3d.js` | Real-time 3D view: city, traffic, water, dragon, storm |
| `art-data.js` | Images inlined as base64 so the game runs from `file://` |
| `public/` | Map SVG, baked city texture, dragon and wing sprites |
| `tools/bake.html` | Offline baker for the city texture |
| `trailer/` | 24-second trailer |

Plain HTML, CSS and JavaScript with raw WebGL2. No libraries.
