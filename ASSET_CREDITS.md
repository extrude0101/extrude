# EXTRUDE — Asset Credits, Architecture Constraints & Disclaimers

## Host Window Controls
- EXTRUDE runs as a web application inside the host browser/IDE viewport (e.g., Antigravity).
- Outer window minimize, maximize, and close buttons are owned by the host application frame. EXTRUDE does not fake native window buttons inside page content.
- Inside the workspace, the right **Inspector / Library / Checks / Room** panel provides its own collapse/expand toggle (preserving active tab and scroll position), sticky tabs, and a draggable resize handle with snap heights on compact screens.

## 2D Architectural Symbols & 3D Furniture Assets
- **Active asset source:** First-party procedural geometry (`planner/catalog.js`) — **zero external hotlinked models** and **zero unclear licenses**.
- **Rendering path constraint:** This repository currently has no `package.json`, bundler, or WebGL/glTF runtime (pure zero-dependency HTML5 Canvas2D). Every catalog item therefore carries `assetKind: 'procedural-3d'` and is honestly labeled **Procedural 3D** in the catalog UI rather than claiming external GLB meshes are bundled.
- **Future external CC0 GLB pipeline slot:** Each item schema reserves `modelPath: null` so a locally hosted, license-reviewed CC0 asset pack (such as **Kenney Furniture Kit**, `https://kenney.nl/assets/furniture-kit`) can be integrated once a WebGL/glTF renderer (e.g., Three.js) is added to the project. Do not hotlink external models at runtime.

## Typography
- **Inter** — Google Fonts CDN (`SIL Open Font License 1.1`), with local system grotesk fallbacks.
- **IBM Plex Mono** — Google Fonts CDN (`SIL Open Font License 1.1`), with local system monospace fallbacks.

## Airflow & Load Awareness Disclaimers
- **Illustrative airflow:** Animates conceptual streamlines and particles between marked openings (windows, exterior doors) and user-placed supply/exhaust vents. It is **not** Computational Fluid Dynamics (CFD), **not** a ventilation adequacy calculation, and **not** building-code compliance. A clean adapter hook (`window.EXTRUDE_FLOW_ADAPTER`) is reserved for a future validated solver integration.
- **Load awareness (preliminary):** Sums only user-entered item masses (`kg`) and displays relative density (`kg/m²`). It cannot determine structural floor capacity or safety without verified materials, spans, supports, local code basis, and a qualified structural engineer.

## Local Storage
- Plan data, recent projects (`extrude.projects.v1`), preferences (`extrude.prefs.v1`), and panel layout state (`extrude.panel.v1`) are saved locally in this browser and device only. Export JSON anytime for backup or transfer.
