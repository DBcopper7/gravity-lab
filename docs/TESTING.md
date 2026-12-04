# Verification notes

Last checked: **4 December 2026**.

## Automated checks

From the project directory, with Node.js 22 or newer:

```sh
npm run check
npm test
```

The latest local run passed **all 17 tests**. No test framework or package installation is required.

| Area | Coverage |
| --- | --- |
| Orbital motion | A softened two-body orbit stays bounded over 10,000 simulation frames, with small energy drift. |
| Conservation | Pairwise gravity preserves total linear momentum; collisions preserve mass and momentum, including overlapping chains. |
| Stability and controls | Overlapping bodies remain finite, collisions can be disabled, zero gravity produces straight-line motion, and trail history remains bounded. |
| Scene handling | Presets are deterministic; trajectory previews do not mutate the simulation; empty and zero-duration steps are supported. |
| Snapshot validation | Roundtrips, unknown-field removal, invalid-value rejection, unique IDs after import, and reloading a body formed by many high-mass collisions. |
| Local server | HTML and JavaScript MIME types, HEAD requests, missing files, malformed URLs, method restrictions, hidden-file protection, path traversal, and escaping symlinks. |

The repository's CI workflow is configured to run the same syntax checks and tests on pushes to `main` and on pull requests.

## Browser checks

These flows were manually verified against the running hosted preview:

- All four presets: Solar drift, Binary dance, Event horizon, and the empty scene.
- Pause, 2× speed, gravity up to 5×, disabling trails and collisions, and resetting the physics settings.
- Zoom controls; drag-launching a star; inspecting and removing a body; adding an orbiting body with the visible button.
- Opening a share link and restoring its scene.
- Downloading a JSON snapshot, switching to an empty scene, and loading the saved snapshot.
- Downloading the canvas as a PNG.
- Opening the help dialog and checking the narrow layout for horizontal overflow.

The screenshots in this directory show the actual running application.

## Scope of verification

The narrow-layout check used a **390 px-wide iframe with a 375 CSS px content viewport**. It verified layout and dialog behavior; it was **not a physical mobile-device test**. Multitouch gestures, the full keyboard shortcut set, and behavior across multiple browser engines were not separately verified. The automated suite checks physics and server behavior; it does not replace browser interaction testing.
