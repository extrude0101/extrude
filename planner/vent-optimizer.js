/* ==========================================================================
   EXTRUDE — Smart Cross-Ventilation Optimizer (Preliminary 2D LBM Heuristic)
   Analyzes prevailing wind direction, perimeter walls, interior partitions,
   and furniture clearances to propose optimal windows, transfer doors/gates,
   and wet-room exhaust vents so air moves across the whole floor plan.
   Never modifies the user's plan without explicit Apply (always Undoable).
   ========================================================================== */
(() => {
  'use strict';

  const WIND_DIRS = [
    { label: 'N', deg: 0 },
    { label: 'NE', deg: 45 },
    { label: 'E', deg: 90 },
    { label: 'SE', deg: 135 },
    { label: 'S', deg: 180 },
    { label: 'SW', deg: 225 },
    { label: 'W', deg: 270 },
    { label: 'NW', deg: 315 }
  ];

  const uid = (p = 'opt') => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const clone = (o) => JSON.parse(JSON.stringify(o));

  // Wind FROM direction in plan coords (0° = N/top blows downward +Y, 90° = E/right blows -X)
  function windVectorFromDeg(deg) {
    const rad = (deg * Math.PI) / 180;
    return {
      // Direction wind blows INTO the house
      vx: -Math.sin(rad),
      vy: Math.cos(rad)
    };
  }

  function wallMeta(w, bounds) {
    const dx = w.x2 - w.x1, dy = w.y2 - w.y1;
    const len = Math.hypot(dx, dy) || 1;
    const mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2;
    const horiz = Math.abs(dx) >= Math.abs(dy);
    const tol = 260;
    const isN = horiz && Math.abs(my - bounds.minY) < tol;
    const isS = horiz && Math.abs(my - bounds.maxY) < tol;
    const isW = !horiz && Math.abs(mx - bounds.minX) < tol;
    const isE = !horiz && Math.abs(mx - bounds.maxX) < tol;
    const isExterior = Boolean(w.isExterior || isN || isS || isW || isE);
    // Outward normal pointing outside the building
    let nx = 0, ny = 0;
    if (isN) ny = -1;
    else if (isS) ny = 1;
    else if (isW) nx = -1;
    else if (isE) nx = 1;
    else if (horiz) ny = 1;
    else nx = 1;
    return { w, len, mx, my, horiz, isExterior, isN, isS, isW, isE, nx, ny };
  }

  function isSlotClearOfExisting(wall, tPos, width, openings) {
    const len = Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1) || 1;
    const margin = Math.min(0.45, (width / 2 + 220) / len);
    if (tPos < margin || tPos > 1 - margin) return false;
    for (const op of openings) {
      if (op.wallId !== wall.id) continue;
      const distMm = Math.abs(op.tPos - tPos) * len;
      if (distMm < (op.width + width) * 0.5 + 320) return false;
    }
    return true;
  }

  function isSlotClearOfTallFurniture(wall, tPos, width, items) {
    const cx = wall.x1 + (wall.x2 - wall.x1) * tPos;
    const cy = wall.y1 + (wall.y2 - wall.y1) * tPos;
    const pad = Math.min(340, width * 0.35);
    for (const it of items) {
      if (it.hidden || (it.h || 0) < 1200 || ['rug', 'lamp', 'light-ceiling', 'light-pendant', 'light-sconce', 'light-strip'].includes(it.type)) continue;
      if (cx >= it.x - pad && cx <= it.x + it.w + pad && cy >= it.y - pad && cy <= it.y + it.d + pad) {
        return false;
      }
    }
    return true;
  }

  // Pick the best clear parametric position along a wall segment
  function findBestWallSlot(wall, width, openings, items, preferredTs = [0.5, 0.32, 0.68, 0.22, 0.78, 0.42, 0.58]) {
    for (const t of preferredTs) {
      if (isSlotClearOfExisting(wall, t, width, openings) && isSlotClearOfTallFurniture(wall, t, width, items)) {
        return t;
      }
    }
    // Relax tall-furniture check only if truly blocked everywhere
    for (const t of preferredTs) {
      if (isSlotClearOfExisting(wall, t, width, openings)) return t;
    }
    return null;
  }

  // Quick headless 2D LBM evaluation returning real % of active airflow cells & stagnant %
  function measureCoverage(plan, bounds, reverse = false, windDeg = 0) {
    const adapter = window.EXTRUDE_FLOW_ADAPTER;
    if (!adapter || !adapter.isReal2DSolver || !window.LBMSolver2D) return null;
    const aspect = bounds.w / Math.max(1, bounds.h);
    const nx = 44;
    const ny = Math.max(20, Math.min(38, Math.round(nx / Math.max(0.6, aspect))));
    const sim = new window.LBMSolver2D(nx, ny);
    sim.configureFromPlan(plan, bounds, reverse, windDeg);
    if ((sim.portCount || 0) < 2) {
      return { activePct: 0, deadPct: 100, ports: sim.portCount || 0 };
    }
    sim.step(140);
    let fluid = 0, active = 0;
    const thresh = 0.008;
    for (let i = 0; i < nx * ny; i++) {
      if (sim.solid[i]) continue;
      fluid++;
      if (sim.speed[i] >= thresh) active++;
    }
    const activePct = fluid > 0 ? Math.round((active / fluid) * 100) : 0;
    return { activePct, deadPct: Math.max(0, 100 - activePct), ports: sim.portCount || 0 };
  }

  function propose(plan, bounds, windDeg = 0) {
    const proposed = clone(plan);
    const actions = [];
    const wind = windVectorFromDeg(windDeg);
    const metas = (proposed.walls || []).map((w) => wallMeta(w, bounds));
    const extWalls = metas.filter((m) => m.isExterior && m.len >= 1400);
    const intWalls = metas.filter((m) => !m.isExterior && m.len >= 1200);

    const beforeCov = measureCoverage(plan, bounds, false, windDeg);

    // 1. Score exterior walls by alignment with incoming wind (windward = dot < -0.35, leeward = dot > 0.35)
    const windward = extWalls
      .map((m) => ({ m, dot: m.nx * wind.vx + m.ny * wind.vy }))
      .filter((x) => x.dot < -0.3)
      .sort((a, b) => a.dot - b.dot);
    const leeward = extWalls
      .map((m) => ({ m, dot: m.nx * wind.vx + m.ny * wind.vy }))
      .filter((x) => x.dot > 0.3)
      .sort((a, b) => b.dot - a.dot);

    // Ensure at least 2 windward inlet openings on long windward facades
    windward.slice(0, 2).forEach(({ m }) => {
      const existingOnWall = proposed.openings.filter((o) => o.wallId === m.w.id && (o.type === 'window' || o.isExterior));
      const wantCount = m.len >= 5500 ? 2 : 1;
      for (let i = existingOnWall.length; i < wantCount; i++) {
        const width = Math.min(1800, Math.max(1100, Math.round((m.len * 0.24) / 100) * 100));
        const t = findBestWallSlot(m.w, width, proposed.openings, proposed.items, i === 0 ? [0.28, 0.5, 0.72] : [0.74, 0.62, 0.38]);
        if (t !== null) {
          proposed.openings.push({
            id: uid('win'), wallId: m.w.id, type: 'window', tPos: t,
            width, height: 1450, sill: 720, isExterior: true, proposedByOptimizer: true
          });
          actions.push(`Added ${width} mm windward inlet window`);
        }
      }
    });

    // Ensure at least 1–2 leeward outlet openings for true cross-ventilation pull!
    leeward.slice(0, 2).forEach(({ m }) => {
      const existingOut = proposed.openings.filter((o) => o.wallId === m.w.id && (o.type === 'window' || o.isExterior));
      const wantCount = m.len >= 5500 ? 2 : 1;
      for (let i = existingOut.length; i < wantCount; i++) {
        const width = Math.min(1600, Math.max(1000, Math.round((m.len * 0.22) / 100) * 100));
        const t = findBestWallSlot(m.w, width, proposed.openings, proposed.items, [0.34, 0.66, 0.5, 0.22, 0.78]);
        if (t !== null) {
          proposed.openings.push({
            id: uid('win'), wallId: m.w.id, type: 'window', tPos: t,
            width, height: 1400, sill: 800, isExterior: true, proposedByOptimizer: true
          });
          actions.push(`Added ${width} mm leeward outlet window`);
        }
      }
    });

    // 2. Ensure interior partitions have transfer doors/gates so air moves through the WHOLE house
    intWalls.forEach((m) => {
      const hasDoor = proposed.openings.some((o) => o.wallId === m.w.id && o.type === 'door');
      if (!hasDoor) {
        const width = 860;
        const t = findBestWallSlot(m.w, width, proposed.openings, proposed.items, [0.5, 0.35, 0.65, 0.25, 0.75]);
        if (t !== null) {
          proposed.openings.push({
            id: uid('door'), wallId: m.w.id, type: 'door', tPos: t,
            width, height: 2100, sill: 0, isExterior: false, proposedByOptimizer: true
          });
          actions.push(`Added ${width} mm interior airflow door`);
        }
      }
    });

    // 3. Ensure enclosed wet rooms (Bathroom / Toilet / WC / Utility) have an exhaust fan point
    //    (avoid placing an exhaust fan in the center of main Living areas, which short-circuits cross-flow!)
    (proposed.rooms || []).forEach((rm) => {
      const isWet = /bath|toilet|wc|utility/i.test(`${rm.name} ${rm.type}`);
      if (!isWet) return;
      const hasVent = (proposed.ventPoints || []).some((v) => v.x >= rm.x && v.x <= rm.x + rm.w && v.y >= rm.y && v.y <= rm.y + rm.h);
      if (!hasVent) {
        proposed.ventPoints.push({
          id: uid('vp'), type: 'exhaust',
          x: Math.round(rm.x + rm.w * 0.5),
          y: Math.round(rm.y + rm.h * 0.5),
          label: `${rm.name} exhaust`,
          proposedByOptimizer: true
        });
        actions.push(`Added exhaust fan in ${rm.name}`);
      }
    });

    // 4. Add a gentle supply vent if plan still has < 2 total ports
    const portTotal =
      proposed.openings.filter((o) => o.type === 'window' || o.isExterior).length +
      (proposed.ventPoints || []).length;
    if (portTotal < 2) {
      proposed.ventPoints.push({
        id: uid('vp'), type: 'supply',
        x: Math.round(bounds.minX + 600),
        y: Math.round(bounds.minY + bounds.h * 0.5),
        label: 'Fresh air supply'
      });
      actions.push('Added fresh air supply vent');
    }

    const afterCov = measureCoverage(proposed, bounds, false, windDeg);
    const windLabel = (WIND_DIRS.find((d) => d.deg === windDeg) || WIND_DIRS[0]).label;

    return {
      plan: proposed,
      actions,
      windDeg,
      windLabel,
      before: beforeCov,
      after: afterCov,
      deltaPct: beforeCov && afterCov ? afterCov.activePct - beforeCov.activePct : 0
    };
  }

  window.EXTRUDE_VENT_OPTIMIZER = {
    WIND_DIRS,
    windVectorFromDeg,
    measureCoverage,
    propose
  };
})();
