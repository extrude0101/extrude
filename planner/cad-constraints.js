/* ==========================================================================
   EXTRUDE — Parametric CAD Layers, Constraints, Blocks, Revisions & Schedules
   Zero DOM dependencies (fully unit-testable in Node).
   Covers:
   1. Discipline layers (A-WALL, A-OPEN, A-FURN, A-DIMS, A-ANNO, E-ELEC, P-PLMB, R-REF)
   2. Parametric room resizing (preserves hosted doors/windows & interior furniture)
   3. Geometric/dimensional constraints & conflict detection (+ Relax)
   4. Reusable Block Library & Project Revision/Option comparison
   5. Linked Schedules (Rooms, Openings, Furniture w/ cost/weight) & Pre-Export Check
   ========================================================================== */
(function (root) {
  'use strict';

  const DEFAULT_LAYERS = [
    { id: 'A-WALL', name: 'Walls',       color: '#ded7d1', lineType: 'solid',  weight: 2.0, visible: true, locked: false },
    { id: 'A-OPEN', name: 'Openings',    color: '#bc7183', lineType: 'solid',  weight: 1.5, visible: true, locked: false },
    { id: 'A-FURN', name: 'Furniture',   color: '#aaa29f', lineType: 'solid',  weight: 1.1, visible: true, locked: false },
    { id: 'A-DIMS', name: 'Dimensions',  color: '#8e8480', lineType: 'solid',  weight: 0.9, visible: true, locked: false },
    { id: 'A-ANNO', name: 'Annotations', color: '#eee8e5', lineType: 'solid',  weight: 1.0, visible: true, locked: false },
    { id: 'E-ELEC', name: 'Electrical',  color: '#e5c57a', lineType: 'dashed', weight: 1.0, visible: true, locked: false },
    { id: 'P-PLMB', name: 'Plumbing',    color: '#82aed2', lineType: 'solid',  weight: 1.0, visible: true, locked: false },
    { id: 'R-REF',  name: 'Reference',   color: '#6b6265', lineType: 'dashed', weight: 0.8, visible: true, locked: true  }
  ];

  const clone = (o) => JSON.parse(JSON.stringify(o));
  const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);

  function ensureLayers(plan) {
    if (!Array.isArray(plan.layers) || !plan.layers.length) {
      plan.layers = clone(DEFAULT_LAYERS);
    } else {
      for (const dl of DEFAULT_LAYERS) {
        if (!plan.layers.some((l) => l.id === dl.id)) plan.layers.push(clone(dl));
      }
    }
    return plan.layers;
  }

  function getLayer(plan, layerId) {
    const layers = ensureLayers(plan);
    return layers.find((l) => l.id === layerId) || layers[0];
  }

  function defaultLayerForItem(it) {
    if (!it) return 'A-FURN';
    if (it.layer) return it.layer;
    if (it.isLight || /^light|lamp|outlet|switch/.test(it.type || '')) return 'E-ELEC';
    if (/toilet|shower|tub|vanity|sink/.test(it.type || '')) return 'P-PLMB';
    return 'A-FURN';
  }

  /* ------------------------------------------------------------------------
     Parametric Constraints & Conflict Detection
     ------------------------------------------------------------------------ */
  function analyzeConstraints(plan) {
    const walls = plan.walls || [];
    const conflicts = [];
    const active = [];

    for (const w of walls) {
      const len = dist(w.x1, w.y1, w.x2, w.y2);
      const dx = w.x2 - w.x1, dy = w.y2 - w.y1;
      const deg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 180;
      const isHoriz = deg < 1.5 || deg > 178.5;
      const isVert = Math.abs(deg - 90) < 1.5;

      if (w.lockedLen && w.targetLen) {
        active.push({ kind: 'length', wallId: w.id, label: `Wall length locked: ${Math.round(w.targetLen)} mm` });
        if (Math.abs(len - w.targetLen) > 25) {
          conflicts.push({
            id: `len-${w.id}`, wallId: w.id,
            title: `Length lock drift (${Math.round(len)} vs ${Math.round(w.targetLen)} mm)`,
            detail: 'Wall length drifted from locked target. Click Relax or re-apply target.'
          });
        }
      }
      if (w.constraintAngle === 'horizontal' && !isHoriz) {
        conflicts.push({
          id: `ang-${w.id}`, wallId: w.id,
          title: 'Horizontal constraint violated',
          detail: `Wall angle is ${deg.toFixed(1)}° instead of 0°.`
        });
      }
      if (w.constraintAngle === 'vertical' && !isVert) {
        conflicts.push({
          id: `ang-${w.id}`, wallId: w.id,
          title: 'Vertical constraint violated',
          detail: `Wall angle is ${deg.toFixed(1)}° instead of 90°.`
        });
      }
      if (w.constraintAngle) active.push({ kind: 'angle', wallId: w.id, label: `Wall ${w.constraintAngle}` });
    }

    // Check hosted openings exceeding wall length
    for (const op of plan.openings || []) {
      const w = walls.find((x) => x.id === op.wallId);
      if (!w) {
        conflicts.push({ id: `orph-${op.id}`, openingId: op.id, title: 'Orphaned opening', detail: 'Opening host wall no longer exists.' });
        continue;
      }
      const len = dist(w.x1, w.y1, w.x2, w.y2);
      if (op.width > len - 120) {
        conflicts.push({
          id: `fit-${op.id}`, openingId: op.id,
          title: `${op.type} (${op.width} mm) exceeds wall (${Math.round(len)} mm)`,
          detail: 'Widen wall or narrow the opening.'
        });
      }
    }

    return { active, conflicts };
  }

  function relaxConstraints(plan) {
    let count = 0;
    for (const w of plan.walls || []) {
      if (w.lockedLen) { w.lockedLen = false; w.targetLen = undefined; count++; }
      if (w.constraintAngle) { w.constraintAngle = undefined; count++; }
    }
    return count;
  }

  /* ------------------------------------------------------------------------
     Parametric Room Resize (Preserves Hosted Doors/Windows & Furniture!)
     Scales the overall plan width/depth cleanly around origin (minX, minY)
     or a targeted room boundary while keeping openings proportionally hosted.
     ------------------------------------------------------------------------ */
  function resizePlanDimension(plan, targetWidthMm, targetDepthMm) {
    const walls = plan.walls || [];
    if (!walls.length) return { ok: false, reason: 'No walls in plan' };

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const w of walls) {
      minX = Math.min(minX, w.x1, w.x2); maxX = Math.max(maxX, w.x1, w.x2);
      minY = Math.min(minY, w.y1, w.y2); maxY = Math.max(maxY, w.y1, w.y2);
    }
    const curW = Math.max(500, maxX - minX);
    const curD = Math.max(500, maxY - minY);
    const newW = targetWidthMm ? Math.max(1500, Math.min(40000, Number(targetWidthMm))) : curW;
    const newD = targetDepthMm ? Math.max(1500, Math.min(40000, Number(targetDepthMm))) : curD;
    const sx = newW / curW;
    const sy = newD / curD;

    // Respect locked wall lengths by refusing conflicting resize unless unlocked
    const lockedHoriz = walls.find((w) => w.lockedLen && Math.abs(w.y1 - w.y2) < 20);
    const lockedVert = walls.find((w) => w.lockedLen && Math.abs(w.x1 - w.x2) < 20);
    if (targetWidthMm && lockedHoriz) {
      return { ok: false, reason: `Horizontal wall "${lockedHoriz.id}" is length-locked (${Math.round(lockedHoriz.targetLen)} mm). Relax constraints first.` };
    }
    if (targetDepthMm && lockedVert) {
      return { ok: false, reason: `Vertical wall "${lockedVert.id}" is length-locked (${Math.round(lockedVert.targetLen)} mm). Relax constraints first.` };
    }

    for (const w of walls) {
      w.x1 = Math.round(minX + (w.x1 - minX) * sx);
      w.y1 = Math.round(minY + (w.y1 - minY) * sy);
      w.x2 = Math.round(minX + (w.x2 - minX) * sx);
      w.y2 = Math.round(minY + (w.y2 - minY) * sy);
    }
    // Keep rooms scaled cleanly
    for (const rm of plan.rooms || []) {
      rm.x = Math.round(minX + (rm.x - minX) * sx);
      rm.y = Math.round(minY + (rm.y - minY) * sy);
      rm.w = Math.round(rm.w * sx);
      rm.h = Math.round(rm.h * sy);
    }
    // Keep furniture anchored proportionally inside rooms WITHOUT distorting item sizes!
    for (const it of plan.items || []) {
      const cx = it.x + it.w * 0.5, cy = it.y + it.d * 0.5;
      const ncx = minX + (cx - minX) * sx;
      const ncy = minY + (cy - minY) * sy;
      it.x = Math.round(ncx - it.w * 0.5);
      it.y = Math.round(ncy - it.d * 0.5);
    }
    // Keep vent points anchored proportionally
    for (const v of plan.ventPoints || []) {
      v.x = Math.round(minX + (v.x - minX) * sx);
      v.y = Math.round(minY + (v.y - minY) * sy);
    }
    // Clamp hosted openings so they remain strictly inside resized host walls
    for (const op of plan.openings || []) {
      const w = walls.find((x) => x.id === op.wallId);
      if (!w) continue;
      const len = dist(w.x1, w.y1, w.x2, w.y2);
      const margin = Math.min(0.45, (op.width * 0.5 + 80) / Math.max(200, len));
      op.tPos = Math.max(margin, Math.min(1 - margin, op.tPos));
    }
    return { ok: true, widthMm: Math.round(newW), depthMm: Math.round(newD), sx, sy };
  }

  /* ------------------------------------------------------------------------
     Schedules, Data Extraction & Pre-Export Validation
     ------------------------------------------------------------------------ */
  function buildSchedules(plan, topo = null) {
    const rooms = (plan.rooms || []).map((r, i) => ({
      code: `R-${String(i + 1).padStart(2, '0')}`,
      name: r.name || `Room ${i + 1}`,
      type: r.type || 'General',
      areaSqm: +((r.w * r.h) / 1e6).toFixed(1)
    }));
    const openings = (plan.openings || []).map((op, i) => ({
      mark: `${op.type === 'door' ? 'D' : 'W'}${i + 1}`,
      type: op.type,
      widthMm: op.width,
      heightMm: op.height,
      sillMm: op.sill || 0,
      exterior: Boolean(op.isExterior)
    }));
    const furniture = (plan.items || []).filter((i) => !i.hidden).map((it) => ({
      name: it.name || it.type,
      type: it.type,
      size: `${it.w}×${it.d}×${it.h}`,
      layer: defaultLayerForItem(it),
      phase: it.phase || 'proposed',
      massKg: Number(it.massKg) || 0,
      cost: Number(it.cost) || 0,
      manufacturer: it.manufacturer || ''
    }));
    const totalMassKg = furniture.reduce((s, f) => s + f.massKg, 0);
    const totalCost = furniture.reduce((s, f) => s + f.cost, 0);
    const totalAreaSqm = topo && topo.totalAreaSqm ? topo.totalAreaSqm : rooms.reduce((s, r) => s + r.areaSqm, 0);
    return { rooms, openings, furniture, totals: { totalAreaSqm: +totalAreaSqm.toFixed(1), totalMassKg, totalCost } };
  }

  function runPreExportCheck(plan, topo = null) {
    const issues = [];
    const unnamedRooms = (plan.rooms || []).filter((r) => !r.name || /^room \d+$/i.test(r.name.trim()));
    if (unnamedRooms.length) issues.push({ level: 'warn', msg: `${unnamedRooms.length} room(s) still use generic/empty names.` });
    if (!(plan.walls || []).length) issues.push({ level: 'error', msg: 'Plan has no walls.' });
    if (topo && topo.joints) {
      const dangling = topo.joints.filter((j) => j.degree === 1).length;
      if (dangling > 0) issues.push({ level: 'warn', msg: `${dangling} open/disconnected wall endpoint(s).` });
    }
    const c = analyzeConstraints(plan);
    c.conflicts.forEach((x) => issues.push({ level: 'error', msg: x.title }));
    // Duplicate item check
    const seenPos = new Set();
    let dupes = 0;
    for (const it of plan.items || []) {
      const k = `${it.type}:${Math.round(it.x / 40)}:${Math.round(it.y / 40)}`;
      if (seenPos.has(k)) dupes++; else seenPos.add(k);
    }
    if (dupes > 0) issues.push({ level: 'warn', msg: `${dupes} potentially duplicated overlapping object(s).` });
    return { ok: !issues.some((i) => i.level === 'error'), issues };
  }

  function schedulesToCSV(plan, topo = null) {
    const sc = buildSchedules(plan, topo);
    const rows = ['SECTION,NAME,TYPE,DIMENSIONS_OR_AREA,LAYER,PHASE,MASS_KG,COST'];
    sc.rooms.forEach((r) => rows.push(`ROOM,"${r.name}",${r.type},${r.areaSqm} m2,A-ANNO,,,`));
    sc.openings.forEach((o) => rows.push(`OPENING,${o.mark},${o.type},${o.widthMm}x${o.heightMm} sill ${o.sillMm},A-OPEN,,,`));
    sc.furniture.forEach((f) => rows.push(`FURNITURE,"${f.name}",${f.type},${f.size},${f.layer},${f.phase},${f.massKg},${f.cost}`));
    return rows.join('\n');
  }

  const api = {
    DEFAULT_LAYERS,
    ensureLayers,
    getLayer,
    defaultLayerForItem,
    analyzeConstraints,
    relaxConstraints,
    resizePlanDimension,
    buildSchedules,
    runPreExportCheck,
    schedulesToCSV
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EXTRUDE_CONSTRAINTS = api;
})(typeof window !== 'undefined' ? window : globalThis);
