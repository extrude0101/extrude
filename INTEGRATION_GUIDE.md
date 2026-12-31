# EXTRUDE — Step-by-Step Integration Guide

Everything in this folder is already wired and working locally (landing page, `2D Plan`, `3D Orbit`, `Walk`, units `mm/cm/m/ft/ft-in`, multi-floor stacking, lighting, checks, `Illustrative airflow`, and exports: `Plan Sheet PNG`, `Vector SVG`, `AutoCAD R12 DXF`, `Print / Save as PDF`, `JSON`).

Follow the steps below for each optional production integration.

---

## Step 1 — Deploy to the Web (Vercel, Netlify, or Cloudflare Pages)

Both `vercel.json` and `netlify.toml` are already included in the project root.

### Option A: Vercel (fastest)
1. Install Node (already installed) and sign in:
   ```powershell
   npx vercel login
   ```
2. Deploy from the project folder:
   ```powershell
   cd C:\Users\avik\.gemini\antigravity\scratch\extrude-landing
   npx vercel --prod
   ```
3. Vercel automatically uses `vercel.json` so `/` loads the landing page and `/planner/` loads the workspace.

### Option B: Netlify (drag & drop)
1. Go to `https://app.netlify.com/drop`.
2. Drag the entire `extrude-landing` folder onto the drop zone.
3. Netlify reads `netlify.toml` automatically.

### Option C: Cloudflare Pages
1. Run:
   ```powershell
   npx wrangler pages deploy C:\Users\avik\.gemini\antigravity\scratch\extrude-landing --project-name=extrude
   ```

---

## Step 2 — Bundle Real CC0 3D Furniture Meshes (Kenney Furniture Kit)

Right now all **30 items** use normalized first-party `Procedural 3D` Canvas2D models (`planner/catalog.js`). To upgrade to real `.glb` 3D meshes:

1. **Download & verify license:**
   - Open `https://kenney.nl/assets/furniture-kit` in your browser and download the archive.
   - Extract it into `C:\Users\avik\.gemini\antigravity\scratch\extrude-landing\assets\kenney-furniture\`.
   - Keep `License.txt` inside that folder and note it in `ASSET_CREDITS.md`.
2. **Add Three.js + GLTFLoader:**
   - Either install via npm (`npm init -y && npm install three vite`) or download `three.module.min.js` + `GLTFLoader.js` locally into `planner/vendor/` so the app stays offline-safe.
3. **Map models in `planner/catalog.js`:**
   - Add `modelPath: '../assets/kenney-furniture/Models/GLTF format/bedDouble.glb'` on each matching item.
   - Normalize scale (`box.setFromObject(mesh)`) to match the item's exact `w`, `d`, `h` millimetres converted to metres (`* 0.001`), keeping `2D Plan` symbols unchanged.
4. **Update the badge label:**
   - In `planner/planner.js`, show `CC0 GLB` when `entry.modelPath` is set and keep `Procedural 3D` as the honest fallback if a model fails to load.

---

## Step 3 — Connect a Real CFD / Airflow Solver (Optional)

`planner/planner.js` already reserves `window.EXTRUDE_FLOW_ADAPTER`.

1. Host a lightweight solver backend (e.g., an OpenFOAM API container on Fly.io/Railway/Cloud Run, or a compiled WASM solver).
2. Before `planner.js` loads, define:
   ```js
   window.EXTRUDE_FLOW_ADAPTER = {
     name: 'OpenFOAM API',
     async solve({ walls, openings, ventPoints, settings }) {
       const res = await fetch('https://your-solver.example.com/solve', {
         method: 'POST',
         headers: { 'Content-Type': 'application/json' },
         body: JSON.stringify({ walls, openings, ventPoints, settings })
       });
       // Return { meshCells, residuals, velocityField, units: 'm/s', converged: true }
       return res.json();
     }
   };
   ```
3. Only switch the UI badge away from **"Illustrative airflow · Not CFD"** once your solver returns real mesh resolution, boundary conditions, units, and convergence residuals.

---

## Step 4 — Enable Cloud Save / Sync (Supabase Example)

`planner/sync.js` already defines `window.EXTRUDE_SYNC`. To save plans in the cloud:

1. Create a free project at `https://supabase.com`.
2. In the Supabase SQL Editor, run:
   ```sql
   create table extrude_plans (
     id text primary key,
     user_id uuid references auth.users not null,
     title text not null,
     data jsonb not null,
     updated_at timestamptz default now()
   );
   alter table extrude_plans enable row level security;
   create policy "Users own their plans" on extrude_plans
     for all using (auth.uid() = user_id);
   ```
3. In `planner/sync.js`, set `enabled: true` and implement `pushPlan(plan)` and `pullPlans()` using your Supabase URL, publishable anon key, and signed-in user session.
4. Keep `localStorage` as the instant offline cache so editing never blocks on network latency.

---

## Step 5 — Self-Host Fonts for Strict Offline Mode

1. Download `Inter` (`400`, `500`, `600`) and `IBM Plex Mono` (`400`, `500`) `.woff2` files into `fonts/`.
2. Replace the `<link href="https://fonts.googleapis.com/...">` tags in `index.html` and `planner/index.html` with local `@font-face` rules pointing to `/fonts/...`.

---

## Step 6 — Engineering & Code Rule Packs (Optional)

- Replace the preliminary heuristics in `planner/checks.js` only with verified local building-code tables (e.g., ASHRAE 62.2 / local ventilation schedules) citing the exact edition and jurisdiction.
- Keep **Load awareness (preliminary)** clearly labeled as user-entered mass (`kg`) unless connected to a validated structural engineering calculation reviewed by a licensed engineer.
