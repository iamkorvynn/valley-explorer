# Valley Explorer — Collect 20 Fireflies

A small first-person game set in a realistic, code-only three.js mountain
valley: a reflective lake, cliff waterfall, alpha-cut pine forest, snowy
ridged mountains, a log cabin with glowing windows, a dock, and a dense field of wildflowers
(white, yellow, pink, purple, poppy and cornflower drifts). No models, no texture files — every texture is drawn in code.

Twenty glowing fireflies are hidden around the lake — in the meadow, the
pine forest, by the cabin and dock, and under the waterfall. Find them all
as the light slowly fades from golden hour to dusk. Your best time is saved
in the browser.

## How to play

- **Move:** WASD / arrow keys
- **Look:** mouse (click the scene to lock the pointer) or drag
- **Sprint:** hold Shift
- **Touch:** left virtual joystick to move, drag the right side to look,
  tap Sprint to toggle it
- Walk into a firefly to collect it. Deep water, steep rock and the cabin
  walls will turn you back — wading at the shore is fine.

## Run

Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

Live version: https://iamkorvynn.github.io/valley-explorer/

## Structure

- `index.html` — page shell, HUD, start/win screens
- `css/styles.css` — styles
- `js/app.js` — the valley scene and the game
- `js/three.min.js` — three.js (vendored)

## The look

Ten techniques keep it from looking plastic: terrain displacement with
ridged noise, procedural rock/moss/snow shading, alpha-cut foliage cards,
instanced grass/flowers/trees/stones, soft shadows, subsurface-scattering
backlight, planar lake reflection, animated water normals, patchy
volumetric mist, and emissive windows/lamps/fireflies with gentle bloom.
ACES tone mapping throughout. Quality scales down automatically on weak
or software GPUs.
