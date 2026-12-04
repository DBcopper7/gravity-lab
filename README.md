# Gravity Lab

**A tiny universe. A very large temptation to break it.**

Launch a planet into orbit, throw a second star into the system, or drop a black hole into the middle of everything. Gravity Lab is a real-time, interactive gravity playground built with vanilla JavaScript and the Canvas 2D API.

![Gravity Lab, an interactive orbital playground](docs/preview.jpg)

## Try it

The project runs on GitHub Pages or any static host. Enable Pages using the instructions below, or run it locally with one command.

To run it locally, install **Node.js 22 or newer**, then:

```sh
git clone https://github.com/DBcopper7/gravity-lab.git
cd gravity-lab
npm start
```

Open **http://localhost:8080**. There is no dependency installation or required build step. `npm run build` optionally copies the app to `dist/` for static hosting.

If port 8080 is already in use, choose another port:

```sh
PORT=8081 npm start
```

On Windows PowerShell, use `$env:PORT=8081; npm start`.

## What you can do

| Feature | What happens |
| --- | --- |
| Launch celestial bodies | Choose a planet, star, or black hole, then drag across the canvas to set its starting velocity. |
| Explore presets | Try **Solar drift**, **Binary dance**, **Event horizon**, or **Blank canvas**. |
| Bend the rules | Adjust gravity, simulation speed, orbital trails, and collisions. |
| Watch collisions | Bodies merge while preserving total mass and linear momentum. |
| Explore the scene | Pan and zoom to follow the action. |
| Keep an experiment | Save and load a scene as JSON, or share a snapshot through a link. |
| Capture a wallpaper | Export the canvas as a PNG image. |

The simulation supports up to **180 bodies**. It runs entirely in your browser, with no accounts, API keys, analytics, or application backend.

<details>
<summary>See the Event horizon preset</summary>

![The Event horizon preset running in Gravity Lab](docs/event-horizon.jpg)

</details>

## Controls

| Action | Control |
| --- | --- |
| Pause or resume | **Space** |
| Reset the current scene | **R** |
| Select planet / star / black hole | **1** / **2** / **3** |
| Zoom in / out | **+** / **−** |
| Cancel a launch or close an open dialog | **Esc** |
| Launch a body | Select a body type, then click and drag on the canvas |
| Add a planet using the keyboard | Focus **Add an orbiting planet** and press **Enter** |
| Pan the view | Right-drag or **Shift**-drag |
| Zoom around the pointer | Scroll on the canvas |
| Open the instructions | **?** |
| Inspect or remove a body | Click a body, then use its information card |

The visible controls also work with touch. Use two fingers to pan or pinch to zoom. Keyboard shortcuts are disabled while you are editing a form field.

## How it works

Each body attracts every other body according to a softened, two-dimensional version of Newtonian gravity. Softening prevents the force from becoming infinite when two positions nearly overlap. The engine advances in small integration steps, and collisions merge bodies instead of making them bounce.

The preview line estimates the path of the body you are about to launch. Other bodies keep moving, so the actual path can change as the system evolves.

Distances, masses, and time use arbitrary simulation units; the interface's **m⊕** label is illustrative. This is a creative physics sandbox, **not an astronomical prediction tool**. The black-hole effect uses the same gravity engine with a larger mass; it does not simulate relativity, light bending, or a physical event horizon. Collisions conserve momentum but intentionally dissipate kinetic energy.

### Project structure

```text
gravity-lab/
  index.html               App shell and accessible controls
  styles.css               Responsive interface
  src/
    app.js                 Interaction and rendering
    physics.js             Gravity, integration, collisions, validation
    presets.js             Starting universes
  scripts/
    serve.mjs              Local static server
    build.mjs              Optional static asset copy
    check.mjs              JavaScript syntax checks
  tests/                   Physics and server regression tests
  docs/preview.jpg         Actual application screenshot
```

## Development

```sh
npm run check
npm test
```

Tests use Node's built-in test runner, so they need no testing framework. GitHub Actions runs the same checks for changes to `main` and for pull requests.

See [verification notes](docs/TESTING.md) for the 17 automated tests, the browser flows checked, and the limits of the mobile layout check.

The local server binds to `127.0.0.1`, serves standard browser modules with the appropriate MIME types, and rejects path traversal, hidden files, and symlinks outside the project directory. It is intended for local development.

To deploy on GitHub Pages, choose **Settings → Pages → Deploy from a branch → main → / (root)**. All application assets use relative paths, so the app also works under a repository subdirectory. Any static host can serve the project without a build.

## Experiment ideas

- Add a second star near an otherwise stable solar system.
- Launch a small planet against the direction of an existing orbit.
- Turn collisions off and compare how close encounters behave.
- Try a weaker gravitational field and see which bodies escape.
- Start from an empty scene and build your own binary system.

## Contributing

Small, focused improvements are welcome. Describe the behavior you want to change, include a screenshot for interface changes, and run the checks before submitting a pull request. Useful next experiments include editable body properties, a Barnes–Hut solver for larger scenes, and recording short animations.

## License

[MIT](LICENSE) © 2026 DBcopper7.
