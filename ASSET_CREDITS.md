# EXTRUDE — Asset Credits, Architecture Constraints & Disclaimers

## Host Window Controls
- EXTRUDE runs as a web application inside the host browser/IDE viewport.
- Outer window minimize, maximize, and close buttons belong to the host application frame. EXTRUDE does not fake native window buttons inside page content.
- Inside the workspace, the right **Inspector / Library / Checks / Room** panel provides its own collapse/expand toggle (preserving active tab and scroll position), sticky tabs, and a draggable resize handle with snap heights on compact screens.

## 3D Furniture Assets (Locally Bundled, Zero Hotlinking)
- **Kenney Furniture Kit (31 `.glb` models):** Created/distributed by **Kenney** (`https://www.kenney.nl/assets/furniture-kit`).
  - **License:** **Creative Commons Zero (CC0 1.0 Public Domain)** — full included license saved at `assets/kenney-furniture/LICENSE.txt`.
  - **Stored locally:** `assets/kenney-furniture/*.glb` (`~455 KB` total). Loaded on demand via `planner/scene3d-glb.js`, normalized to bottom-center origin, and scaled to each item's exact millimeter dimensions (`w × d × h`).
  - **Honest labeling:** Items mapped to a local `.glb` display **`CC0 3D GLB`**; items without a bundled mesh (`Straight staircase`, `Pendant light`, `LED cove strip`) display **`Procedural 3D`** and fall back cleanly.
- **3D Rendering Runtime:** **Three.js `0.169.0`** (`MIT License`), vendored locally in `planner/vendor/three/` (`three.module.min.js`, `GLTFLoader.js`, `OrbitControls.js`, `BufferGeometryUtils.js`).

## Self-Hosted Typography
- **Inter** (variable `.woff2`) — `SIL Open Font License 1.1`, stored locally at `fonts/inter-var.woff2`.
- **IBM Plex Mono** (`400`, `500` `.woff2`) — `SIL Open Font License 1.1`, stored locally at `fonts/ibm-plex-mono-400.woff2` and `fonts/ibm-plex-mono-500.woff2`.

## Engineering Disclaimers
- **2D / 3D Airflow (`D2Q9` / `D3Q19` + `D3Q7` LES):** Real coarse-grid incompressible Navier–Stokes solvers with thermal buoyancy, Smagorinsky LES, and rotated furniture obstacles — intended for interactive architectural intuition. Export the **14-file OpenFOAM `.zip + STL`** case for certified fine-mesh engineering/HVAC CFD.
- **Structural Concept Sheets (`S-101` / `S-102`):** Preliminary `IS 456:2000` / `ACI 318-19` gravity concept only — **NOT FOR CONSTRUCTION**. Requires geotechnical soil testing, 3D seismic/wind FEA, rebar/BBS schedules, and a licensed structural engineer's stamp before building.

## Local Storage
- Plan data, recent projects (`extrude.projects.v1`), preferences (`extrude.prefs.v1`), and panel layout state (`extrude.panel.v1`) are saved locally in this browser and device only. Optional Supabase cloud sync is user-initiated.
