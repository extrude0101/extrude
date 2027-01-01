# EXTRUDE

A browser-based floor plan, 3D room planner, CFD airflow lab, and preliminary structural framing studio. Zero build step, offline-capable, and privacy-first (`localStorage` + optional Supabase cloud sync).

## Key Capabilities
- **Architectural Drafting (`2D Plan`, `3D Orbit`, `Walk`):** Scaled walls in `mm` / `cm` / `m` / `ft` / `ft/in`, doors/windows, lighting (`Kelvin` + `Evening` mood), multi-floor stacking (`+ Floor`, `Ghost`, `Stack 3D`), undo/redo, command palette (`Ctrl/Cmd + K`), tracing underlay, and 3 starter templates (`Studio retreat`, `One bedroom`, `Shared studio`).
- **Planar-Graph CAD Topology (`planner/cad-kernel.js`):** Half-edge auto-room extraction (area, perimeter, volume, Window-to-Wall Ratio `%`), `L/T/X` wall join classification, real OSNAP (`END`, `INT`, `MID`, `PERP`, `NEAR`), and dynamic CAD vector input (`3200`, `3200<45`, `@3200,0`).
- **Real Browser Physics Airflow (`planner/lbm.js`, `planner/lbm3d-worker.js`, `planner/lbm3d.js`):**
  - 2D **`D2Q9`** Lattice-Boltzmann velocity field + stagnant dead-zone shading.
  - 3D **`D3Q19` + `D3Q7`** thermal stack-effect Smagorinsky LES solver (`32×20×12` Web Worker w/ `24×15×9` in-thread thermal fallback), `Temp °C` / `Speed` vector modes, **rotated OBB + under-table clearance** for interior furniture, and natural-ventilation orifice `ACH` / `L/s` telemetry.
  - **Live Weather Sync (`planner/weather.js`):** Optional free **Open-Meteo** lookup for real prevailing wind direction, speed (`m/s`), and outdoor temp (`°C`).
  - **3-Option Pareto Optimizer (`planner/vent-optimizer.js`):** Evaluates `Max Cross-Breeze`, `Balanced Comfort`, and `Minimal Wall Cuts` through the real LBM solver with per-edit pruning, bathroom privacy rules, and load-bearing awareness.
- **AutoCAD-Style Structural Concept Sheets (`planner/structural.js`):**
  - Clean discipline separation: **`S-101 Framing`** (`S-GRID`, `S-BEAM`, `S-COLS`) and **`S-102 Footings`** (`S-GRID`, `S-FNDN`) over ghosted `22%` walls with furniture hidden.
  - **`IS 456:2000`** / **`ACI 318-19`** top-down gravity mass takedown (`G` through `G+3`), seismic `300 mm` minimum column sizing (`Zone IV/V`), footing overlap detection, and multi-floor **floating-column continuity checks**.
  - **Always stamped `CONCEPT DRAFT — NOT FOR CONSTRUCTION`** (soil testing, 3D seismic/wind FEA, rebar/BBS schedules, and licensed structural engineer sign-off are mandatory before building).
- **Production Exports (`planner/cad-export.js`):**
  - Layered **AutoCAD R12 DXF** (`S-GRID`, `S-BEAM`, `S-COLS`, `S-FNDN`, `WALLS`, `DOORS`, `WINDOWS`, `FURNITURE`)
  - **`IFC4` BIM** (`IFCWALL`, `IFCDOOR`, `IFCWINDOW`, `IFCCOLUMN`, `IFCBEAM`, `IFCFOOTING`, `IFCFURNISHINGELEMENT`, `IFCSPACE`)
  - **Watertight ASCII STL** (walls w/ opening cutouts + rotated house objects w/ 4-leg tables)
  - **14-file runnable OpenFOAM case `.zip`** (`blockMeshDict`, `snappyHexMeshDict`, `0/U,p,k,epsilon`, `controlDict`, `fvSchemes`, `fvSolution`, `constant/triSurface/room_and_furniture.stl`, `Allrun`)
  - Printable **`S-101` / `S-102` Title-Block PNG**, architectural **Plan Sheet PNG**, **Vector SVG**, **Print / PDF**, and round-trip **JSON**
- **Self-Hosted OFL Fonts (`fonts/`):** `Inter` (variable) and `IBM Plex Mono` (`400`, `500`) bundled locally (`~78 KB` total, zero external font requests).
- **Optional Cloud Sync (`planner/sync.js`):** Magic-link Supabase auth + RLS-protected `extrude_plans` table.

## Run Locally
```bash
npx serve .
```
Open `http://localhost:3000/` for the landing page and `/planner/` for the workspace.
