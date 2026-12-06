# AGENTS.md

Guidelines for AI coding agents working on **Drawer Editor**.

## Project Overview

**Drawer Editor** is a 100% client-side, zero-backend 3D parametric drawer organizer and divider editor designed to run in the browser and deploy directly on GitHub Pages.

- **Repository:** `ricardozago/drawer-editor`
- **Live URL:** `https://ricardozago.github.io/drawer-editor/`
- **Language:** UI and user-facing copy are in Brazilian Portuguese (`pt-BR`).

## File Structure

- `index.html` — Main HTML layout, UI controls, and CDN script tags (`Three.js r128`, `OrbitControls`, `JSZip 3.10.1`). Loads `presets.js` and `app.js` (`type="module"`).
- `style.css` — Dark Maker UI theme, responsive 3-column workspace, 2D/3D viewport styles, and numeric input styling.
- `presets.js` — Defines `window.DEFAULT_CONFIG` and `window.DRAWER_PRESETS` (6 built-in presets).
- `cad-engine.js` — ES module implementing the parametric CSG engine using `manifold-3d@3.5.5` (WebAssembly) via jsDelivr CDN, plus `generateMeshData`, `exportBinarySTL`, and `export3MF`.
- `app.js` — ES module managing application state, 2D canvas editor (cell selection, splitting, merging, divider dragging, exact L/P mm resizing), Three.js 3D preview, Undo/Redo history, JSON import/export, and STL/3MF download triggers.
- `README.md` — Project documentation.

## Local Development & Testing

Because `app.js` and `cad-engine.js` use ES modules (`<script type="module">`) and load `manifold-3d` WASM from a CDN, **do not open `index.html` via `file://`**. Serve via HTTP:

```bash
python3 -m http.server 8080 --directory .
```

Then open `http://localhost:8080`.

To verify there are no JS errors and that Manifold3D WASM initializes in a headless browser:

```bash
google-chrome --headless --disable-gpu --no-sandbox --enable-logging=stderr --v=0 --virtual-time-budget=8000 --dump-dom http://localhost:8080/
```

## Key Conventions & Constraints

1. **Zero Backend:** Never introduce `/api/*` endpoints or server dependencies. All CAD generation, stats calculation, and STL/3MF exports must remain 100% client-side.
2. **WASM Memory Management (`cad-engine.js`):** Every intermediate `CrossSection` and `Manifold` instance created during CSG operations must be registered with `track(...)` so `.delete()` is called in the `finally` block. Failing to free WASM objects will leak memory on slider/input updates.
3. **Coordinate Systems:**
   - `cad-engine.js`, exported `.stl`, and exported `.3mf` use **Z-up** CAD coordinates (centered at `X=0, Y=0`, `Z` from `0` to `height`).
   - The Three.js viewport uses **Y-up**, so `applyCadMesh` rotates imported `BufferGeometry` by `-Math.PI / 2` around X.
4. **Module Scope:** `app.js` is an ES module. Avoid naming collisions between imported symbols from `cad-engine.js` and local UI handler functions (e.g., `exportBinarySTL as cadExportSTL`, `export3MF as cadExport3MF`).
5. **Measurement Inputs:** Numeric inputs in the sidebar and `#cellToolbar` (`inputCellW`, `inputCellD`) support live preview on `input` and commit to Undo/Redo history on `change` / `Enter`. Keep `NaN`/empty guards intact when modifying input bindings.
