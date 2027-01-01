/* ==========================================================================
   EXTRUDE — CAD Workspace UI Bridge & Public Automation API (EXTRUDE_API)
   Connects the slim bottom CAD command line, Natural-Language preview bar,
   Automation Recipes, CAD Layers, Parametric Constraints, Reusable Blocks,
   Option A/B Revisions, Pre-Export Audit, and CSV Schedule extraction.
   ========================================================================== */
(() => {
  'use strict';

  const CLI = window.EXTRUDE_CLI;
  const CON = window.EXTRUDE_CONSTRAINTS;
  const BLOCKS_KEY = 'extrude.blocks.v1';

  function loadBlocks() {
    try { return JSON.parse(localStorage.getItem(BLOCKS_KEY) || '[]'); } catch { return []; }
  }
  function saveBlocks(list) {
    try { localStorage.setItem(BLOCKS_KEY, JSON.stringify(list)); } catch {}
  }

  window.EXTRUDE_INIT_CAD_WORKSPACE = function initCadWorkspace(api) {
    if (!CLI || !CON || !api) return;

    const cliForm = document.querySelector('[data-cad-cli-form]');
    const cliInput = document.querySelector('[data-cad-cli-input]');
    const cliOut = document.querySelector('[data-cad-cli-out]');
    const cliPrompt = document.querySelector('[data-cad-cli-prompt]');
    const cliPreview = document.querySelector('[data-cad-cli-preview]');
    const cliPreviewText = document.querySelector('[data-cad-cli-preview-text]');
    const cliApplyBtn = document.querySelector('[data-cad-cli-apply]');
    const cliCancelBtn = document.querySelector('[data-cad-cli-cancel]');
    const cliRecipesBtn = document.querySelector('[data-cad-cli-recipes-btn]');
    const cliRecipesEl = document.querySelector('[data-cad-cli-recipes]');
    const layerListEl = document.querySelector('[data-cad-layer-list]');
    const paramW = document.querySelector('[data-param-w]');
    const paramD = document.querySelector('[data-param-d]');
    const constraintStatus = document.querySelector('[data-constraint-status]');
    const revListEl = document.querySelector('[data-cad-rev-list]');
    const blockListEl = document.querySelector('[data-cad-block-list]');
    const preExportMsg = document.querySelector('[data-pre-export-msg]');

    let pendingCmd = null;
    let lastCmd = '';
    let histIdx = -1;

    const setOut = (text, isErr = false) => {
      if (!cliOut) return;
      cliOut.textContent = text || '';
      cliOut.classList.toggle('is-err', Boolean(isErr));
    };

    const uid = (p = 'cad') => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

    function findWallBySide(plan, side) {
      const walls = plan.walls || [];
      if (!walls.length) return null;
      const b = api.getBounds();
      const s = String(side || 'north').toLowerCase();
      let best = walls[0], score = -Infinity;
      for (const w of walls) {
        const mx = (w.x1 + w.x2) * 0.5, my = (w.y1 + w.y2) * 0.5;
        const dx = Math.abs(w.x2 - w.x1), dy = Math.abs(w.y2 - w.y1);
        let sc = 0;
        if (s === 'north' || s === 'n') sc = (dx > dy ? 1e5 : 0) - my;
        else if (s === 'south' || s === 's') sc = (dx > dy ? 1e5 : 0) + my;
        else if (s === 'west' || s === 'w') sc = (dy > dx ? 1e5 : 0) - mx;
        else if (s === 'east' || s === 'e') sc = (dy > dx ? 1e5 : 0) + mx;
        else sc = -Math.hypot(mx - b.cx, my - b.cy);
        if (sc > score) { score = sc; best = w; }
      }
      return best;
    }

    function execute(cmd, args) {
      const plan = api.getPlan();
      const sel = api.getSelection();
      const b = api.getBounds();

      switch (cmd) {
        case 'HELP':
          return { ok: true, msg: 'WALL len < deg | ROOM WxD | DOOR w side [off] | WINDOW w side | MOVE dx,dy | COPY dx,dy | ROTATE deg | MIRROR | ARRAY n dx,dy | CENTER | RESIZE WIDTH mm | DIST | FIT | UNDO | REDO | MACRO name cmds' };

        case 'WALL': {
          // WALL 4200 < 90  |  WALL @3000,0  |  WALL 3200
          const join = args.join(' ');
          const last = plan.walls[plan.walls.length - 1];
          const sx = last ? last.x2 : b.minX;
          const sy = last ? last.y2 : b.minY;
          let ex = sx, ey = sy;
          let m = join.match(/^@\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
          if (m) { ex = Math.round(sx + Number(m[1])); ey = Math.round(sy + Number(m[2])); }
          else {
            m = join.match(/^(\d+(?:\.\d+)?)\s*<\s*(-?\d+(?:\.\d+)?)$/);
            if (m) {
              const len = Number(m[1]), rad = (Number(m[2]) * Math.PI) / 180;
              ex = Math.round(sx + Math.cos(rad) * len);
              ey = Math.round(sy + Math.sin(rad) * len);
            } else {
              const len = Number(args[0]);
              if (!len || len < 150) return { ok: false, msg: 'Usage: WALL 4200 < 90  or  WALL @3000,0' };
              ex = Math.round(sx + len);
            }
          }
          plan.walls.push({ id: uid('w'), x1: sx, y1: sy, x2: ex, y2: ey, t: 160, isExterior: false });
          api.commit(`WALL added (${Math.round(Math.hypot(ex - sx, ey - sy))} mm)`);
          return { ok: true, msg: `Wall ${Math.round(Math.hypot(ex - sx, ey - sy))} mm` };
        }

        case 'ROOM': {
          const m = (args[0] || '').match(/^(\d+)x(\d+)$/i);
          if (!m) return { ok: false, msg: 'Usage: ROOM 4200x3600 [Name]' };
          const rw = Number(m[1]), rd = Number(m[2]);
          const ox = Math.round(b.maxX + 600), oy = Math.round(b.minY);
          const nm = args.slice(1).join(' ') || 'New Room';
          plan.walls.push(
            { id: uid('w'), x1: ox, y1: oy, x2: ox + rw, y2: oy, t: 160, isExterior: true },
            { id: uid('w'), x1: ox + rw, y1: oy, x2: ox + rw, y2: oy + rd, t: 160, isExterior: true },
            { id: uid('w'), x1: ox + rw, y1: oy + rd, x2: ox, y2: oy + rd, t: 160, isExterior: true },
            { id: uid('w'), x1: ox, y1: oy + rd, x2: ox, y2: oy, t: 160, isExterior: true }
          );
          plan.rooms.push({ id: uid('rm'), name: nm, type: 'Living', x: ox, y: oy, w: rw, h: rd });
          api.commit(`ROOM ${nm} (${rw}×${rd} mm)`);
          api.fitView();
          return { ok: true, msg: `Added ${nm} (${rw}×${rd} mm)` };
        }

        case 'DOOR':
        case 'WINDOW': {
          const width = Math.max(450, Math.min(3600, Number(args[0]) || (cmd === 'DOOR' ? 900 : 1400)));
          const side = args[1] || 'north';
          const w = findWallBySide(plan, side);
          if (!w) return { ok: false, msg: 'No host wall available' };
          const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1;
          let tPos = 0.5;
          if (args[2] !== undefined && !isNaN(Number(args[2]))) {
            tPos = Math.max(0.12, Math.min(0.88, (Number(args[2]) + width * 0.5) / len));
          }
          const op = {
            id: uid('op'), wallId: w.id, type: cmd === 'DOOR' ? 'door' : 'window',
            tPos, width, height: cmd === 'DOOR' ? 2100 : 1450, sill: cmd === 'DOOR' ? 0 : 720,
            isExterior: Boolean(w.isExterior)
          };
          plan.openings.push(op);
          api.setSelection([{ kind: 'opening', id: op.id }]);
          api.commit(`${cmd} ${width} mm on ${side} wall`);
          return { ok: true, msg: `Placed ${width} mm ${cmd.toLowerCase()} on ${side}` };
        }

        case 'CENTER': {
          const opSel = sel.find((s) => s.kind === 'opening');
          const op = opSel ? plan.openings.find((x) => x.id === opSel.id) : plan.openings[plan.openings.length - 1];
          if (!op) return { ok: false, msg: 'Select a door or window first' };
          op.tPos = 0.5;
          api.commit('Centered opening on host wall');
          return { ok: true, msg: 'Opening centered (t = 0.50)' };
        }

        case 'MOVE':
        case 'COPY': {
          const m = (args[0] || '').replace('@', '').split(',');
          const dx = Number(m[0]) || 0, dy = Number(m[1]) || 0;
          const items = sel.filter((s) => s.kind === 'item').map((s) => plan.items.find((i) => i.id === s.id)).filter(Boolean);
          if (!items.length) return { ok: false, msg: `Select item(s) first (Usage: ${cmd} dx,dy)` };
          if (cmd === 'MOVE') {
            items.forEach((it) => { if (!it.locked) { it.x += dx; it.y += dy; } });
            api.commit(`Moved ${items.length} item(s) by ${dx},${dy} mm`);
            return { ok: true, msg: `Moved ${items.length} item(s)` };
          }
          const added = items.map((it) => ({ ...JSON.parse(JSON.stringify(it)), id: uid('i'), x: it.x + dx, y: it.y + dy }));
          plan.items.push(...added);
          api.setSelection(added.map((a) => ({ kind: 'item', id: a.id })));
          api.commit(`Copied ${added.length} item(s)`);
          return { ok: true, msg: `Copied ${added.length} item(s)` };
        }

        case 'ARRAY': {
          const count = Math.max(1, Math.min(20, Number(args[0]) || 3));
          const m = (args[1] || '600,0').replace('@', '').split(',');
          const dx = Number(m[0]) || 600, dy = Number(m[1]) || 0;
          const items = sel.filter((s) => s.kind === 'item').map((s) => plan.items.find((i) => i.id === s.id)).filter(Boolean);
          if (!items.length) return { ok: false, msg: 'Select item(s) first (Usage: ARRAY 4 600,0)' };
          const added = [];
          for (let k = 1; k < count; k++) {
            items.forEach((it) => {
              const cp = { ...JSON.parse(JSON.stringify(it)), id: uid('i'), x: it.x + dx * k, y: it.y + dy * k };
              plan.items.push(cp); added.push(cp);
            });
          }
          api.commit(`Arrayed ${count} copies`);
          return { ok: true, msg: `Created ${added.length} arrayed copy(ies)` };
        }

        case 'ARRAY_CHAIRS': {
          const count = Math.max(2, Math.min(12, Number(args[0]) || 6));
          const tblSel = sel.find((s) => s.kind === 'item');
          const tbl = (tblSel && plan.items.find((i) => i.id === tblSel.id)) || plan.items.find((i) => /table/i.test(`${i.type} ${i.name}`));
          if (!tbl) return { ok: false, msg: 'Select or place a table first' };
          const cx = tbl.x + tbl.w * 0.5, cy = tbl.y + tbl.d * 0.5;
          const rx = tbl.w * 0.5 + 310, ry = tbl.d * 0.5 + 310;
          for (let k = 0; k < count; k++) {
            const ang = (k / count) * Math.PI * 2;
            plan.items.push({
              id: uid('i'), catalogId: 'chair-dining', type: 'chair', name: `Dining chair ${k + 1}`,
              x: Math.round(cx + Math.cos(ang) * rx - 220),
              y: Math.round(cy + Math.sin(ang) * ry - 220),
              w: 440, d: 440, h: 800, z: 0, rot: Math.round(((ang * 180) / Math.PI) + 90),
              finish: 'default', massKg: 7, layer: 'A-FURN'
            });
          }
          api.commit(`Placed ${count} chairs around ${tbl.name}`);
          return { ok: true, msg: `Arrayed ${count} chairs evenly` };
        }

        case 'ROTATE': {
          const deg = Number(args[0]) || 90;
          const items = sel.filter((s) => s.kind === 'item').map((s) => plan.items.find((i) => i.id === s.id)).filter(Boolean);
          if (!items.length) return { ok: false, msg: 'Select item(s) first' };
          items.forEach((it) => { if (!it.locked) it.rot = ((it.rot || 0) + deg + 360) % 360; });
          api.commit(`Rotated ${items.length} item(s) by ${deg}°`);
          return { ok: true, msg: `Rotated ${deg}°` };
        }

        case 'MIRROR': {
          const items = sel.filter((s) => s.kind === 'item').map((s) => plan.items.find((i) => i.id === s.id)).filter(Boolean);
          if (!items.length) return { ok: false, msg: 'Select item(s) first' };
          items.forEach((it) => { if (!it.locked) it.mirror = !it.mirror; });
          api.commit(`Mirrored ${items.length} item(s)`);
          return { ok: true, msg: `Mirrored ${items.length} item(s)` };
        }

        case 'RESIZE': {
          const axis = (args[0] || 'WIDTH').toUpperCase();
          const val = Number(args[1]);
          if (!val || val < 1500) return { ok: false, msg: 'Usage: RESIZE WIDTH 4200' };
          const r = CON.resizePlanDimension(plan, axis === 'WIDTH' ? val : null, axis === 'DEPTH' ? val : null);
          if (!r.ok) return { ok: false, msg: r.reason };
          api.commit(`Resized plan to ${r.widthMm} × ${r.depthMm} mm`);
          api.fitView();
          return { ok: true, msg: `Resized ${r.widthMm}×${r.depthMm} mm` };
        }

        case 'DIST': {
          return { ok: true, msg: `Footprint: ${Math.round(b.w)} × ${Math.round(b.h)} mm (diag ${Math.round(Math.hypot(b.w, b.h))} mm)` };
        }

        case 'SYNC_ROOMS': {
          document.querySelector('[data-action="sync-auto-rooms"]')?.click();
          return { ok: true, msg: 'Synced room labels & areas from wall graph' };
        }

        case 'OPTION_B': {
          saveRevisionSnapshot('Option A (saved)');
          const r = CON.resizePlanDimension(plan, Math.round(b.w * 1.15), null);
          if (!r.ok) return { ok: false, msg: r.reason };
          api.commit(`Created Option B (+15% width → ${r.widthMm} mm)`);
          api.fitView();
          renderRevisions();
          return { ok: true, msg: `Saved Option A & widened plan to ${r.widthMm} mm` };
        }

        case 'DIMS': {
          api.setShowDims((args[0] || 'ON').toUpperCase() !== 'OFF');
          return { ok: true, msg: `Dimensions ${(args[0] || 'ON').toUpperCase()}` };
        }

        case 'LAYER': {
          const id = (args[0] || '').toUpperCase();
          const mode = (args[1] || 'TOGGLE').toUpperCase();
          const lay = CON.ensureLayers(plan).find((l) => l.id === id || l.name.toUpperCase() === id);
          if (!lay) return { ok: false, msg: 'Layers: A-WALL, A-OPEN, A-FURN, A-DIMS, A-ANNO, E-ELEC, P-PLMB, R-REF' };
          if (mode === 'ON') lay.visible = true;
          else if (mode === 'OFF') lay.visible = false;
          else if (mode === 'LOCK') lay.locked = true;
          else if (mode === 'UNLOCK') lay.locked = false;
          else lay.visible = !lay.visible;
          api.commit(`Layer ${lay.id}: ${lay.visible ? 'visible' : 'hidden'}`);
          renderLayers();
          return { ok: true, msg: `${lay.id} updated` };
        }

        case 'HIDE': {
          sel.filter((s) => s.kind === 'item').forEach((s) => {
            const it = plan.items.find((x) => x.id === s.id); if (it) it.hidden = true;
          });
          api.commit('Hidden selected object(s)');
          return { ok: true, msg: 'Hidden selected' };
        }

        case 'ISOLATE': {
          const ids = new Set(sel.filter((s) => s.kind === 'item').map((s) => s.id));
          if (!ids.size) return { ok: false, msg: 'Select object(s) to isolate' };
          plan.items.forEach((it) => { it.hidden = !ids.has(it.id); });
          api.commit(`Isolated ${ids.size} object(s)`);
          return { ok: true, msg: `Isolated ${ids.size} object(s)` };
        }

        case 'OFFSET': {
          const distMm = Number(args[0]) || 600;
          const wSel = sel.find((s) => s.kind === 'wall');
          const w = wSel ? plan.walls.find((x) => x.id === wSel.id) : null;
          if (!w) return { ok: false, msg: 'Select a wall first (Usage: OFFSET 600)' };
          const dx = w.x2 - w.x1, dy = w.y2 - w.y1, len = Math.hypot(dx, dy) || 1;
          const nx = -dy / len, ny = dx / len;
          plan.walls.push({ id: uid('w'), x1: Math.round(w.x1 + nx * distMm), y1: Math.round(w.y1 + ny * distMm), x2: Math.round(w.x2 + nx * distMm), y2: Math.round(w.y2 + ny * distMm), t: w.t || 160, isExterior: false });
          api.commit(`Offset wall by ${distMm} mm`);
          return { ok: true, msg: `Offset ${distMm} mm` };
        }

        case 'DELETE': {
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete' }));
          return { ok: true, msg: 'Deleted selection' };
        }

        case 'FIT': api.fitView(); return { ok: true, msg: 'Zoomed to fit' };
        case 'UNDO': api.undo(); return { ok: true, msg: 'Undid last action' };
        case 'REDO': api.redo(); return { ok: true, msg: 'Redid action' };
        case 'TRIM': {
          const wSel = sel.find((s) => s.kind === 'wall');
          const res = CON.trimWall(plan, wSel ? wSel.id : (plan.walls[plan.walls.length - 1] || {}).id);
          if (res.ok) api.commit(res.msg);
          return res;
        }
        case 'EXTEND': {
          const wSel = sel.find((s) => s.kind === 'wall');
          const res = CON.extendWall(plan, wSel ? wSel.id : (plan.walls[plan.walls.length - 1] || {}).id);
          if (res.ok) api.commit(res.msg);
          return res;
        }
        case 'FILLET': {
          const ws = sel.filter((s) => s.kind === 'wall');
          const rMm = Number(args[0]) || 0;
          const res = CON.filletWalls(plan, ws[0]?.id, ws[1]?.id, rMm);
          if (res.ok) api.commit(res.msg);
          return res;
        }

        default:
          return { ok: false, msg: `Unknown command "${cmd}". Try HELP or a natural sentence.` };
      }
    }

    const host = CLI.createCommandHost({ execute });

    // Stable public plugin / automation API
    window.EXTRUDE_API = {
      version: '1.0',
      exec: (line) => host.exec(line),
      registerCommand: (name, fn) => host.registerCommand(name, fn),
      getPlan: () => api.getPlan(),
      getSelection: () => api.getSelection(),
      getBounds: () => api.getBounds(),
      getLayers: () => CON.ensureLayers(api.getPlan()),
      setLayerVisible: (id, v) => { const l = CON.getLayer(api.getPlan(), id); if (l) { l.visible = Boolean(v); renderLayers(); } },
      getLog: () => host.getLog(),
      getSchedules: () => CON.buildSchedules(api.getPlan(), api.getTopo())
    };

    /* --- UI Rendering Helpers --- */
    function renderLayers() {
      if (!layerListEl) return;
      const layers = CON.ensureLayers(api.getPlan());
      layerListEl.innerHTML = '';
      layers.forEach((l) => {
        const li = document.createElement('li'); li.className = 'cad-layer-row';
        li.innerHTML = `<div class="cad-layer-meta"><span class="cad-layer-swatch" style="background:${l.color}"></span><span><strong>${l.id}</strong> ${l.name}</span></div>`;
        const btns = document.createElement('div'); btns.className = 'cad-layer-btns';
        const vis = document.createElement('button'); vis.type = 'button'; vis.className = `cad-mini-btn${l.visible ? ' is-on' : ''}`;
        vis.textContent = l.visible ? 'On' : 'Off';
        vis.addEventListener('click', () => { l.visible = !l.visible; renderLayers(); });
        const lck = document.createElement('button'); lck.type = 'button'; lck.className = `cad-mini-btn${l.locked ? ' is-on' : ''}`;
        lck.textContent = l.locked ? 'Lock' : 'Free';
        lck.addEventListener('click', () => { l.locked = !l.locked; renderLayers(); });
        btns.append(vis, lck); li.appendChild(btns); layerListEl.appendChild(li);
      });
    }

    function renderConstraintStatus() {
      if (!constraintStatus) return;
      const res = CON.analyzeConstraints(api.getPlan());
      if (!res.conflicts.length) {
        constraintStatus.textContent = res.active.length ? `${res.active.length} active constraint(s) · 0 conflicts.` : 'No constraint conflicts.';
        constraintStatus.style.color = '';
      } else {
        constraintStatus.textContent = `${res.conflicts.length} conflict(s): ${res.conflicts[0].title}`;
        constraintStatus.style.color = '#ff9ca3';
      }
      const b = api.getBounds();
      if (paramW && !paramW.matches(':focus')) paramW.placeholder = String(Math.round(b.w));
      if (paramD && !paramD.matches(':focus')) paramD.placeholder = String(Math.round(b.h));
    }

    function saveRevisionSnapshot(label) {
      const plan = api.getPlan();
      if (!Array.isArray(plan.revisions)) plan.revisions = [];
      const snap = JSON.parse(JSON.stringify({ walls: plan.walls, openings: plan.openings, items: plan.items, rooms: plan.rooms }));
      const b = api.getBounds();
      plan.revisions.unshift({
        id: uid('rev'), label: label || `Option ${plan.revisions.length + 1}`,
        ts: Date.now(), areaSqm: +((b.w * b.h) / 1e6).toFixed(1),
        items: plan.items.length, snap
      });
      plan.revisions = plan.revisions.slice(0, 6);
    }

    function renderRevisions() {
      if (!revListEl) return;
      const revs = api.getPlan().revisions || [];
      revListEl.innerHTML = '';
      revs.forEach((r) => {
        const li = document.createElement('li'); li.className = 'cad-rev-row';
        li.innerHTML = `<span><strong>${r.label}</strong> · ${r.areaSqm}m² · ${r.items}i</span>`;
        const b = document.createElement('button'); b.type = 'button'; b.className = 'cad-mini-btn'; b.textContent = 'Restore';
        b.addEventListener('click', () => {
          const p = api.getPlan();
          p.walls = JSON.parse(JSON.stringify(r.snap.walls));
          p.openings = JSON.parse(JSON.stringify(r.snap.openings));
          p.items = JSON.parse(JSON.stringify(r.snap.items));
          p.rooms = JSON.parse(JSON.stringify(r.snap.rooms));
          api.commit(`Restored ${r.label}`);
        });
        li.appendChild(b); revListEl.appendChild(li);
      });
    }

    function renderBlocks() {
      if (!blockListEl) return;
      const blocks = loadBlocks();
      blockListEl.innerHTML = '';
      blocks.forEach((bl, idx) => {
        const li = document.createElement('li'); li.className = 'cad-rev-row';
        li.innerHTML = `<span>Block: <strong>${bl.name}</strong> (${bl.items.length})</span>`;
        const acts = document.createElement('div'); acts.className = 'cad-layer-btns';
        const ins = document.createElement('button'); ins.type = 'button'; ins.className = 'cad-mini-btn is-on'; ins.textContent = 'Insert';
        ins.addEventListener('click', () => {
          const p = api.getPlan();
          const b = api.getBounds();
          bl.items.forEach((it) => p.items.push({ ...JSON.parse(JSON.stringify(it)), id: uid('i'), x: Math.round(b.cx - it.w * 0.5), y: Math.round(b.cy - it.d * 0.5) }));
          api.commit(`Inserted block "${bl.name}"`);
        });
        const del = document.createElement('button'); del.type = 'button'; del.className = 'cad-mini-btn'; del.textContent = '×';
        del.addEventListener('click', () => { blocks.splice(idx, 1); saveBlocks(blocks); renderBlocks(); });
        acts.append(ins, del); li.appendChild(acts); blockListEl.appendChild(li);
      });
    }

    // Build Automation Recipes strip
    if (cliRecipesEl) {
      CLI.RECIPES.forEach((rc) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'cad-recipe-chip';
        b.textContent = rc.label; b.title = rc.desc;
        b.addEventListener('click', () => {
          const res = host.exec(rc.cmd);
          setOut(res.msg, !res.ok);
          cliRecipesEl.hidden = true;
        });
        cliRecipesEl.appendChild(b);
      });
    }

    cliRecipesBtn && cliRecipesBtn.addEventListener('click', () => {
      if (cliRecipesEl) cliRecipesEl.hidden = !cliRecipesEl.hidden;
    });

    cliForm && cliForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const raw = (cliInput.value || '').trim();
      const toRun = raw || lastCmd;
      if (!toRun) { setOut('Enter a command or try HELP'); return; }

      // Natural language check -> show editable preview before applying!
      if (raw && raw.split(' ').length >= 3 && !/^[A-Z_]+(\s|$)/i.test(raw.trim().split(' ')[0].replace(/[^A-Z_]/gi, '')) || (raw && CLI.translateNaturalLanguage(raw))) {
        const nl = CLI.translateNaturalLanguage(raw);
        if (nl) {
          pendingCmd = nl.cmd;
          if (cliPreview && cliPreviewText) {
            cliPreview.hidden = false;
            cliPreviewText.textContent = `Preview → ${nl.summary}  [${nl.cmd}]`;
          }
          setOut('Confirm or Esc to cancel');
          return;
        }
      }

      lastCmd = toRun;
      const res = host.exec(toRun);
      setOut(res.msg, !res.ok);
      cliInput.value = '';
      histIdx = -1;
      if (cliPrompt) cliPrompt.textContent = `CMD (${toRun.split(' ')[0].toUpperCase()}):`;
    });

    cliApplyBtn && cliApplyBtn.addEventListener('click', () => {
      if (!pendingCmd) return;
      lastCmd = pendingCmd;
      const res = host.exec(pendingCmd);
      setOut(res.msg, !res.ok);
      pendingCmd = null;
      if (cliPreview) cliPreview.hidden = true;
      if (cliInput) cliInput.value = '';
    });

    cliCancelBtn && cliCancelBtn.addEventListener('click', () => {
      pendingCmd = null;
      if (cliPreview) cliPreview.hidden = true;
      setOut('Cancelled');
    });

    cliInput && cliInput.addEventListener('keydown', (e) => {
      const h = host.getHistory();
      if (e.key === 'Escape') {
        pendingCmd = null;
        if (cliPreview) cliPreview.hidden = true;
        cliInput.value = '';
        cliInput.blur();
      } else if (e.key === 'ArrowUp' && h.length) {
        e.preventDefault();
        histIdx = histIdx < 0 ? h.length - 1 : Math.max(0, histIdx - 1);
        cliInput.value = h[histIdx];
      } else if (e.key === 'ArrowDown' && h.length) {
        e.preventDefault();
        histIdx = histIdx >= h.length - 1 ? -1 : histIdx + 1;
        cliInput.value = histIdx < 0 ? '' : h[histIdx];
      }
    });

    // Parametric UI Buttons
    document.querySelector('[data-action="param-resize"]')?.addEventListener('click', () => {
      const w = Number(paramW?.value) || null;
      const d = Number(paramD?.value) || null;
      if (!w && !d) { setOut('Enter width or depth in mm', true); return; }
      const r = CON.resizePlanDimension(api.getPlan(), w, d);
      if (!r.ok) { setOut(r.reason, true); return; }
      api.commit(`Parametric resize → ${r.widthMm}×${r.depthMm} mm`);
      api.fitView();
      renderConstraintStatus();
    });

    document.querySelector('[data-action="relax-constraints"]')?.addEventListener('click', () => {
      const n = CON.relaxConstraints(api.getPlan());
      api.commit(n ? `Relaxed ${n} constraint(s)` : 'No locked constraints to relax');
      renderConstraintStatus();
    });

    document.querySelector('[data-action="save-revision"]')?.addEventListener('click', () => {
      const revs = api.getPlan().revisions || [];
      saveRevisionSnapshot(`Option ${String.fromCharCode(65 + revs.length)}`);
      renderRevisions();
      api.commit('Saved revision snapshot');
    });

    document.querySelector('[data-action="save-block"]')?.addEventListener('click', () => {
      const items = api.getSelection().filter((s) => s.kind === 'item').map((s) => api.getPlan().items.find((i) => i.id === s.id)).filter(Boolean);
      if (!items.length) { setOut('Select furniture item(s) to save as a block', true); return; }
      const list = loadBlocks();
      list.unshift({ name: items[0].name || `Block ${list.length + 1}`, items: JSON.parse(JSON.stringify(items)) });
      saveBlocks(list.slice(0, 12));
      renderBlocks();
      setOut(`Saved block "${list[0].name}"`);
    });

    document.querySelector('[data-action="pre-export-check"]')?.addEventListener('click', () => {
      const res = CON.runPreExportCheck(api.getPlan(), api.getTopo());
      if (preExportMsg) {
        preExportMsg.hidden = false;
        preExportMsg.style.color = res.issues.some((i) => i.level === 'error') ? '#ff9ca3' : (res.issues.length ? '#f2cf94' : '#a3d1a7');
        preExportMsg.textContent = res.issues.length
          ? res.issues.map((i) => `• ${i.msg}`).join('  ')
          : 'Audit clean: no missing names, disconnected walls, or constraint conflicts.';
      }
    });

    document.querySelector('[data-action="export-csv"]')?.addEventListener('click', () => {
      const csv = CON.schedulesToCSV(api.getPlan(), api.getTopo());
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.download = `${(api.getPlan().title || 'extrude').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-schedules.csv`;
      a.href = url; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setOut('Exported schedules CSV');
    });

    // DXF Plan Import
    const dxfInput = document.querySelector('[data-dxf-file-input]');
    document.querySelector('[data-action="import-dxf"]')?.addEventListener('click', () => dxfInput && dxfInput.click());
    dxfInput && dxfInput.addEventListener('change', () => {
      const file = dxfInput.files && dxfInput.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const res = CON.importDXF(String(reader.result || ''));
        if (!res.ok) { setOut(res.msg, true); return; }
        const p = api.getPlan();
        p.walls = res.walls;
        p.openings = [];
        api.commit(`Imported ${res.count} wall(s) from DXF`);
        api.fitView();
        setOut(`Imported ${res.count} walls from ${file.name}`);
      };
      reader.readAsText(file);
      dxfInput.value = '';
    });

    // View-Only Client Share Link (#view=<base64>)
    document.querySelector('[data-action="copy-share-link"]')?.addEventListener('click', async () => {
      try {
        const p = api.getPlan();
        const slim = { title: p.title, ceilingHeight: p.ceilingHeight, walls: p.walls, openings: p.openings, items: p.items, rooms: p.rooms };
        const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(slim))));
        const url = `${window.location.origin}${window.location.pathname}#view=${b64}`;
        if (navigator.clipboard) await navigator.clipboard.writeText(url);
        setOut(`Copied view-only link (${Math.round(url.length / 1024)} KB)`);
      } catch {
        setOut('Plan too large for URL hash — use Export JSON instead', true);
      }
    });

    // Load read-only shared link if present
    if (window.location.hash && window.location.hash.startsWith('#view=')) {
      try {
        const decoded = JSON.parse(decodeURIComponent(escape(atob(window.location.hash.slice(6)))));
        if (decoded && Array.isArray(decoded.walls)) {
          const p = api.getPlan();
          p.title = `${decoded.title || 'Shared plan'} (view-only)`;
          p.walls = decoded.walls;
          p.openings = decoded.openings || [];
          p.items = decoded.items || [];
          p.rooms = decoded.rooms || [];
          if (decoded.ceilingHeight) p.ceilingHeight = decoded.ceilingHeight;
          api.commit('Opened shared view-only plan');
          api.fitView();
        }
      } catch { setOut('Invalid share link payload', true); }
    }

    // Visual Custom Alias Editor & Action Log Macro Builder
    const aliasModal = document.querySelector('[data-alias-modal]');
    const aliasBackdrop = document.querySelector('[data-alias-backdrop]');
    const aliasListEl = document.querySelector('[data-alias-list]');
    const aliasLogEl = document.querySelector('[data-alias-log]');
    const aliasForm = document.querySelector('[data-alias-form]');
    const aliasKeyIn = document.querySelector('[data-alias-key]');
    const aliasValIn = document.querySelector('[data-alias-val]');

    function renderAliasesAndLog() {
      if (aliasListEl) {
        const all = host.getAliases();
        aliasListEl.innerHTML = Object.entries(all).slice(0, 28)
          .map(([k, v]) => `<span class="cad-recipe-chip"><strong>${k}</strong> → ${v}</span>`).join('');
      }
      if (aliasLogEl) {
        const lg = host.getLog();
        aliasLogEl.innerHTML = lg.length
          ? lg.slice(-10).map((e) => `<li>${e.raw}</li>`).join('')
          : '<li style="color:#888">No commands executed yet.</li>';
      }
    }
    const closeAlias = () => { if (aliasModal) aliasModal.hidden = true; if (aliasBackdrop) aliasBackdrop.hidden = true; };
    document.querySelector('[data-action="open-aliases"]')?.addEventListener('click', () => {
      renderAliasesAndLog();
      if (aliasModal) aliasModal.hidden = false;
      if (aliasBackdrop) aliasBackdrop.hidden = false;
    });
    document.querySelector('[data-alias-close]')?.addEventListener('click', closeAlias);
    aliasBackdrop && aliasBackdrop.addEventListener('click', closeAlias);
    aliasForm && aliasForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (host.setAlias(aliasKeyIn.value, aliasValIn.value)) {
        setOut(`Saved alias ${aliasKeyIn.value.toUpperCase()} → ${aliasValIn.value.toUpperCase()}`);
        aliasKeyIn.value = ''; aliasValIn.value = '';
        renderAliasesAndLog();
      }
    });
    document.querySelector('[data-action="log-to-macro"]')?.addEventListener('click', () => {
      const cmds = host.getLog().map((e) => e.raw);
      if (!cmds.length) { setOut('Run commands first to save as macro', true); return; }
      const name = `seq${Object.keys(host.getMacros()).length + 1}`;
      const r = host.exec(`MACRO ${name} ${cmds.join('; ')}`);
      setOut(r.msg);
    });

    api.onRefresh = () => {
      renderLayers();
      renderConstraintStatus();
      renderRevisions();
    };
    renderLayers();
    renderConstraintStatus();
    renderRevisions();
    renderBlocks();
  };
})();
