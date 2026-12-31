# EXTRUDE

A browser-based floor plan and 3D room planner. Draw walls to scale in millimetres (or `cm`, `m`, `ft`, `ft/in`), place openings, lights, and real-size furniture, review preliminary layout checks, and explore your plan in 2D, 3D Orbit, or eye-level Walk mode.

## Structure
- `index.html`, `styles.css`, `app.js` — Architectural editorial landing page with interactive 3D hero studio preview and 3 scaled starter templates (`Studio retreat`, `One bedroom`, `Shared studio`).
- `planner/` — Full client-side workspace:
  - `planner/index.html`, `planner/planner.css`, `planner/planner.js` — 2D drafting, multi-floor stacking (`+ Floor`, `Ghost`, `Stack 3D`), lighting (`Light` tool + Kelvin/intensity/Evening mood), unit switcher (`mm`, `cm`, `m`, `ft`, `ft/in`), undo/redo, local autosave (`localStorage`), command palette (`Ctrl/Cmd + K`), and exports (`Plan Sheet PNG`, `Vector SVG`, `AutoCAD R12 DXF`, `Print / Save as PDF`, `JSON`).
  - `planner/catalog.js` — Normalized first-party procedural 2D symbols and multi-part 3D furniture geometry (30 items across 10 categories).
  - `planner/checks.js` — Preliminary layout review (clearances, overlaps, ventilation/illustrative airflow, load mass awareness, documentation).
  - `planner/sync.js` — Optional cloud-sync adapter hook (defaults to local-only storage).
- `ASSET_CREDITS.md` — Asset source, license, and disclaimer record.
- `INTEGRATION_GUIDE.md` — Step-by-step guide for deployment, optional CC0 GLB 3D meshes, CFD solver adapters, cloud sync, and self-hosted fonts.

## Run Locally
Zero build step required — open `index.html` directly or serve the folder statically:

```bash
npx serve .
```
