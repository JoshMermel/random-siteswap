# random-siteswap

A browser tool for generating and animating random juggling siteswaps (async, sync, or mixed sync/async) using the juggling-cards model. Try it live at **https://joshmermelstein.com/random-siteswap/**.

It has zero external dependencies, no build step, and includes a web app manifest + service worker so you can install it to your home screen and use it offline.

![Random Siteswaps showing mixed ground-state pattern generation and 3D-IK juggler animation](screenshot.png)

## Features

- **Async, Sync, & Mixed Modes**: Generate vanilla or multiplex patterns in pure async, pure sync, or JugglingLab-style mixed sync/async notation (`!`, crossing `x`, `L`/`R`).
- **Ground vs. Excited State Filter**: Choose `Any`, `Ground`, or `Excited` state:
  - **Async & Mixed**: Ground state is the standard alternating-hand cascade/fountain (`b`), rotated so ground-state patterns start directly in ground state.
  - **Sync**: Ground state is the symmetric fountain `(b,b)` for even object counts, or the minimal packed sync state (e.g. `(4,2)` for 3 balls, `(6,4)` for 5 balls) for odd object counts.
- **Configurable Parameters**: Siteswap length, number of objects, max multiplex height, and optional min/max throw bounds (enforced via valid 2D MHN landing-site swaps).
- **Quick Exploration**: Press `Space` or click **Another one** to roll a new pattern, **← Prev** to step back through your session history, **Copy** to copy the pattern, or **Open in Suggest →** to inspect its Orbits graph and transitions in [Juggle Suggest 2](https://joshmermelstein.com/juggle-suggest2/).
- **3D-IK Juggler Animator**: Smooth HTML5 Canvas animation with hybrid camera zoom + gravity scaling for tall patterns, perceptually distinct high-contrast colors (by orbit or random), and a speed slider.

## Local Development & Tests

The app uses native ES modules with zero build step and zero runtime dependencies.

- **Run locally** (ES modules require HTTP rather than `file://`):
  ```sh
  python3 -m http.server 8000
  ```
- **Run tests** (requires Node 18+):
  ```sh
  npm test
  ```
