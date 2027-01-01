/* ==========================================================================
   EXTRUDE — Multi-Objective Pareto Cross-Ventilation & Facade Optimizer
   Uses the real headless 2D D2Q9 LBM solver to evaluate and prune edits,
   respecting load-bearing walls, bathroom privacy, and rotated house objects.
   Returns 3 ranked trade-off options (Max Breeze / Balanced / Minimal Cuts).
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

  function windVectorFromDeg(deg) {
    const rad = (deg * Math.PI) / 180;
    return { vx: -Math.sin(rad), vy: Math.cos(rad) };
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

  // Exact rotated OBB clearance check against tall interior objects
  function isSlotClearOfTallFurniture(wall, tPos, width, items) {
    const cx = wall.x1 + (wall.x2 - wall.x1) * tPos;
    const cy = wall.y1 + (wall.y2 - wall.y1) * tPos;
    const pad = Math.min(340, width * 0.35);
    for (const it of items) {
      if (it.hidden || (it.h || 0) < 1200 || ['rug', 'lamp', 'light-ceiling', 'light-pendant', 'light-sconce', 'light-strip'].includes(it.type)) continue;
      const ix = it.x + it.w * 0.5, iy = it.y + it.d * 0.5;
      const rad = -((it.rot || 0) * Math.PI) / 180;
      const dx = cx - ix, dy = cy - iy;
      const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
      if (Math.abs(lx) <= it.w * 0.5 + pad && Math.abs(ly) <= it.d * 0.5 + pad) {
        return false;
      }
    }
    return true;
  }

  function findBestWallSlot(wall, width, openings, items, preferredTs = [0.5, 0.32, 0.68, 0.22, 0.78, 0.42, 0.58]) {
    for (const t of preferredTs) {
      if (isSlotClearOfExisting(wall, t, width, openings) && isSlotClearOfTallFurniture(wall, t, width, items)) return t;
    }
    for (const t of preferredTs) {
      if (isSlotClearOfExisting(wall, t, width, openings)) return t;
    }
    return null;
  }

  function computeWwrPct(plan, bounds) {
    const chM = (plan.ceilingHeight || 2700) * 0.001;
    const extWalls = (plan.walls || []).filter((w) => w.isExterior);
    const grossWallM2 = Math.max(1, extWalls.reduce((s, w) => s + (Math.hypot(w.x2 - w.x1, w.y2 - w.y1) * 0.001) * chM, 0));
    const glazeM2 = (plan.openings || [])
      .filter((o) => o.type === 'window')
      .reduce((s, o) => s + ((o.width || 1200) * (o.height || 1400)) / 1e6, 0);
    return Math.min(100, Math.round((glazeM2 / grossWallM2) * 100));
  }

  function isWetZoneAt(wx, wy, rooms) {
    for (const rm of rooms || []) {
      if (!/bath|toilet|wc|utility/i.test(`${rm.name} ${rm.type}`)) continue;
      if (wx >= rm.x - 150 && wx <= rm.x + rm.w + 150 && wy >= rm.y - 150 && wy <= rm.y + rm.h + 150) return true;
    }
    return false;
  }

  function measureCoverage(plan, bounds, reverse = false, windDeg = 0) {
    const adapter = typeof window !== 'undefined' ? window.EXTRUDE_FLOW_ADAPTER : null;
    const Solver = (typeof window !== 'undefined' && window.LBMSolver2D) || null;
    if ((adapter && !adapter.isReal2DSolver) || !Solver) return null;
    const aspect = bounds.w / Math.max(1, bounds.h);
    const nx = 40;
    const ny = Math.max(18, Math.min(34, Math.round(nx / Math.max(0.6, aspect))));
    const sim = new Solver(nx, ny);
    sim.configureFromPlan(plan, bounds, reverse, windDeg);
    if ((sim.portCount || 0) < 2) return { activePct: 0, deadPct: 100, ports: sim.portCount || 0 };
    sim.step(120);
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

  function buildStrategy(plan, bounds, windDeg, beforeCov, cfg) {
    const proposed = clone(plan);
    const actions = [];
    let structuralCuts = 0;
    let loadBearingCuts = 0;
    let curCov = beforeCov ? beforeCov.activePct : 0;
    const wind = windVectorFromDeg(windDeg);
    const metas = (proposed.walls || []).map((w) => wallMeta(w, bounds));

    const tryCandidateOpening = (op, label, isLoadBearing) => {
      proposed.openings.push(op);
      const testCov = measureCoverage(proposed, bounds, false, windDeg);
      // Prune edits that actively degrade airflow coverage (unless solving <2 ports bootstrap)
      const beforePorts = (plan.openings || []).filter((o) => o.type === 'window' || o.isExterior).length + (plan.ventPoints || []).length;
      if (testCov && beforePorts >= 2 && testCov.activePct < curCov) {
        proposed.openings.pop();
        return false;
      }
      if (testCov) curCov = testCov.activePct;
      actions.push(label);
      structuralCuts++;
      if (isLoadBearing) loadBearingCuts++;
      return true;
    };

    let extWalls = metas.filter((m) => m.isExterior && m.len >= 1400);
    if (cfg.avoidLoadBearing) {
      const nonLb = extWalls.filter((m) => !m.w.loadBearing);
      if (nonLb.length) extWalls = nonLb;
    }
    const intWalls = metas.filter((m) => !m.isExterior && m.len >= 1200);

    const windward = extWalls
      .map((m) => ({ m, dot: m.nx * wind.vx + m.ny * wind.vy }))
      .filter((x) => x.dot < -0.3)
      .sort((a, b) => a.dot - b.dot);
    const leeward = extWalls
      .map((m) => ({ m, dot: m.nx * wind.vx + m.ny * wind.vy }))
      .filter((x) => x.dot > 0.3)
      .sort((a, b) => b.dot - a.dot);

    // 1. Windward inlet windows (privacy-aware: smaller high window if adjacent to wet room!)
    for (const { m } of windward.slice(0, cfg.maxFacades)) {
      if (structuralCuts >= cfg.maxCuts) break;
      const existing = proposed.openings.filter((o) => o.wallId === m.w.id && (o.type === 'window' || o.isExterior));
      const want = m.len >= 5500 ? cfg.perLongWall : 1;
      for (let i = existing.length; i < want && structuralCuts < cfg.maxCuts; i++) {
        const wCand = Math.min(cfg.maxWinMm, Math.max(900, Math.round((m.len * cfg.winRatio) / 100) * 100));
        const t = findBestWallSlot(m.w, wCand, proposed.openings, proposed.items, i === 0 ? [0.28, 0.5, 0.72] : [0.74, 0.62, 0.38]);
        if (t === null) continue;
        const wx = m.w.x1 + (m.w.x2 - m.w.x1) * t;
        const wy = m.w.y1 + (m.w.y2 - m.w.y1) * t;
        const wet = isWetZoneAt(wx, wy, proposed.rooms);
        const width = wet ? Math.min(750, wCand) : wCand;
        tryCandidateOpening({
          id: uid('win'), wallId: m.w.id, type: 'window', tPos: t,
          width, height: wet ? 600 : cfg.winH, sill: wet ? 1550 : 720,
          isExterior: true, proposedByOptimizer: true
        }, wet ? `Added ${width} mm high privacy bath window` : `Added ${width} mm windward inlet window`, Boolean(m.w.loadBearing));
      }
    }

    // 2. Leeward outlet windows (cross-ventilation pull!)
    for (const { m } of leeward.slice(0, cfg.maxFacades)) {
      if (structuralCuts >= cfg.maxCuts) break;
      const existing = proposed.openings.filter((o) => o.wallId === m.w.id && (o.type === 'window' || o.isExterior));
      const want = m.len >= 5500 ? cfg.perLongWall : 1;
      for (let i = existing.length; i < want && structuralCuts < cfg.maxCuts; i++) {
        const wCand = Math.min(cfg.maxWinMm - 200, Math.max(900, Math.round((m.len * (cfg.winRatio - 0.02)) / 100) * 100));
        const t = findBestWallSlot(m.w, wCand, proposed.openings, proposed.items, [0.34, 0.66, 0.5, 0.22, 0.78]);
        if (t === null) continue;
        const wx = m.w.x1 + (m.w.x2 - m.w.x1) * t;
        const wy = m.w.y1 + (m.w.y2 - m.w.y1) * t;
        const wet = isWetZoneAt(wx, wy, proposed.rooms);
        const width = wet ? Math.min(750, wCand) : wCand;
        tryCandidateOpening({
          id: uid('win'), wallId: m.w.id, type: 'window', tPos: t,
          width, height: wet ? 600 : Math.min(1400, cfg.winH), sill: wet ? 1550 : 800,
          isExterior: true, proposedByOptimizer: true
        }, wet ? `Added ${width} mm high leeward bath vent window` : `Added ${width} mm leeward outlet window`, Boolean(m.w.loadBearing));
      }
    }

    // 3. Interior transfer doors so airflow moves through all rooms
    if (cfg.addInteriorDoors) {
      intWalls.forEach((m) => {
        if (structuralCuts >= cfg.maxCuts) return;
        const hasDoor = proposed.openings.some((o) => o.wallId === m.w.id && o.type === 'door');
        if (hasDoor) return;
        const t = findBestWallSlot(m.w, 860, proposed.openings, proposed.items, [0.5, 0.35, 0.65]);
        if (t === null) return;
        tryCandidateOpening({
          id: uid('door'), wallId: m.w.id, type: 'door', tPos: t,
          width: 860, height: 2100, sill: 0, isExterior: false, proposedByOptimizer: true
        }, 'Added 860 mm interior transfer door', Boolean(m.w.loadBearing));
      });
    }

    // 4. Wet-room exhaust fans (non-structural ceiling vents!)
    if (cfg.addWetExhaust) {
      (proposed.rooms || []).forEach((rm) => {
        if (!/bath|toilet|wc|utility/i.test(`${rm.name} ${rm.type}`)) return;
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
    }

    const afterCov = measureCoverage(proposed, bounds, false, windDeg);
    const wwrPct = computeWwrPct(proposed, bounds);
    return {
      key: cfg.key,
      title: cfg.title,
      tagline: cfg.tagline,
      plan: proposed,
      actions,
      structuralCuts,
      loadBearingCuts,
      wwrPct,
      before: beforeCov,
      after: afterCov,
      deltaPct: beforeCov && afterCov ? afterCov.activePct - beforeCov.activePct : 0
    };
  }

  function generateParetoOptions(plan, bounds, windDeg = 0) {
    const beforeCov = measureCoverage(plan, bounds, false, windDeg);
    const windLabel = (WIND_DIRS.find((d) => d.deg === windDeg) || WIND_DIRS[0]).label;

    const options = [
      buildStrategy(plan, bounds, windDeg, beforeCov, {
        key: 'max-breeze',
        title: 'Max Cross-Breeze',
        tagline: 'Peak whole-house airflow & lowest dead zones',
        avoidLoadBearing: false,
        maxFacades: 2,
        perLongWall: 2,
        winRatio: 0.24,
        maxWinMm: 1800,
        winH: 1450,
        maxCuts: 6,
        addInteriorDoors: true,
        addWetExhaust: true
      }),
      buildStrategy(plan, bounds, windDeg, beforeCov, {
        key: 'balanced',
        title: 'Balanced Comfort',
        tagline: 'Strong breeze with restrained solar glazing',
        avoidLoadBearing: false,
        maxFacades: 2,
        perLongWall: 1,
        winRatio: 0.17,
        maxWinMm: 1300,
        winH: 1250,
        maxCuts: 4,
        addInteriorDoors: true,
        addWetExhaust: true
      }),
      buildStrategy(plan, bounds, windDeg, beforeCov, {
        key: 'minimal-cuts',
        title: 'Minimal Wall Cuts',
        tagline: 'Avoids load-bearing walls; surgical additions',
        avoidLoadBearing: true,
        maxFacades: 2,
        perLongWall: 1,
        winRatio: 0.16,
        maxWinMm: 1200,
        winH: 1200,
        maxCuts: 2,
        addInteriorDoors: false,
        addWetExhaust: true
      })
    ];

    return { windDeg, windLabel, before: beforeCov, options };
  }

  // Backward-compatible wrapper returning the top Max Cross-Breeze option
  function propose(plan, bounds, windDeg = 0) {
    const res = generateParetoOptions(plan, bounds, windDeg);
    const top = res.options[0];
    return { ...top, windDeg, windLabel: res.windLabel, options: res.options };
  }

  const api = { WIND_DIRS, windVectorFromDeg, measureCoverage, generateParetoOptions, propose };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.EXTRUDE_VENT_OPTIMIZER = api;
})();
