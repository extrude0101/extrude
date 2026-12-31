/* ==========================================================================
   EXTRUDE — Preliminary Room Checks (Planning Aids, Not Engineering Output)
   Covers: Ventilation/airflow layout review, Load awareness (mass heatmap),
   Door clearance, Furniture overlaps, Blocked windows, Circulation gaps,
   Fixture reachability, and Room completeness.
   ========================================================================== */
(() => {
  'use strict';

  function rectsOverlap(a, b, pad = 0) {
    return (
      a.x + pad < b.x + b.w &&
      a.x + a.w - pad > b.x &&
      a.y + pad < b.y + b.d &&
      a.y + a.d - pad > b.y
    );
  }

  function openingWorldPos(op, walls) {
    const w = walls.find((x) => x.id === op.wallId);
    if (!w) return null;
    const dx = w.x2 - w.x1, dy = w.y2 - w.y1;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const nx = -uy, ny = ux;
    const cx = w.x1 + dx * op.tPos;
    const cy = w.y1 + dy * op.tPos;
    return { w, len, ux, uy, nx, ny, cx, cy };
  }

  function runChecks(plan, bounds) {
    const results = [];
    const airflowPaths = [];
    const loadCells = [];

    const walls = plan.walls || [];
    const openings = plan.openings || [];
    const items = (plan.items || []).filter((i) => !i.hidden);
    const rooms = plan.rooms || [];
    const vents = plan.ventPoints || [];
    const settings = plan.settings || {};

    /* ----------------------------------------------------------------------
       1. Door Swing & Clearance Conflicts
       ---------------------------------------------------------------------- */
    let doorConflicts = 0;
    for (const op of openings) {
      if (op.type !== 'door') continue;
      const p = openingWorldPos(op, walls);
      if (!p) continue;
      // Check beyond wall ends
      const half = op.width / 2;
      const distStart = p.tPos !== undefined ? op.tPos * p.len : op.tPos * p.len;
      const posFromStart = op.tPos * p.len;
      if (posFromStart < half + 40 || p.len - posFromStart < half + 40) {
        doorConflicts++;
        results.push({
          id: `door-edge-${op.id}`,
          group: 'Layout',
          status: 'review',
          title: 'Door close to wall end',
          reason: `Opening (${op.width} mm) sits within 40 mm of a corner or wall endpoint.`,
          assumption: 'Minimum 40 mm jamb clearance assumed.',
          fixHint: 'Select the door and adjust its offset distance along the wall.',
          targets: [{ kind: 'opening', id: op.id }]
        });
      }

      // Approximate swing clearance square centered in front of door
      const swingSide = op.flipSwing ? -1 : 1;
      const sx = p.cx + p.nx * swingSide * (op.width * 0.48);
      const sy = p.cy + p.ny * swingSide * (op.width * 0.48);
      const swingRect = { x: sx - op.width * 0.44, y: sy - op.width * 0.44, w: op.width * 0.88, d: op.width * 0.88 };

      for (const it of items) {
        if (it.type === 'rug' || (it.h || 0) < 120) continue;
        if (rectsOverlap(swingRect, it, 25)) {
          doorConflicts++;
          results.push({
            id: `door-swing-${op.id}-${it.id}`,
            group: 'Clearance',
            status: 'review',
            title: `Door swing overlaps ${it.name}`,
            reason: `The ${op.width} mm door arc intersects "${it.name}" and may restrict opening.`,
            assumption: 'Uses an approximate square swing zone based on door width.',
            fixHint: 'Flip the door swing, shorten width, or move the item clear of the arc.',
            targets: [{ kind: 'opening', id: op.id }, { kind: 'item', id: it.id }]
          });
        }
      }
    }
    if (doorConflicts === 0 && openings.some((o) => o.type === 'door')) {
      results.push({
        id: 'door-ok',
        group: 'Clearance',
        status: 'ok',
        title: 'Door swings appear clear',
        reason: 'No solid furniture overlaps detected inside door swing zones.',
        assumption: 'Checked against non-rug objects taller than 120 mm.',
        fixHint: '',
        targets: []
      });
    }

    /* ----------------------------------------------------------------------
       2. Furniture Overlaps & Rug / Tall Cabinet Collisions
       ---------------------------------------------------------------------- */
    let overlapCount = 0;
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j];
        if (a.type === 'rug' && b.type === 'rug') continue;
        const oneRug = a.type === 'rug' || b.type === 'rug';
        if (oneRug) {
          const other = a.type === 'rug' ? b : a;
          if (['wardrobe', 'kitchen', 'fridge', 'shower', 'tub', 'toilet', 'vanity'].includes(other.type)) {
            if (rectsOverlap(a, b, 40)) {
              overlapCount++;
              results.push({
                id: `rug-cab-${a.id}-${b.id}`,
                group: 'Clearance',
                status: 'review',
                title: `Rug under fixed unit (${other.name})`,
                reason: `Area rug overlaps fixed/wet fixture "${other.name}".`,
                assumption: 'Rugs are normally placed clear of cabinets and wet zones.',
                fixHint: 'Select the rug or fixture to resize or reposition it.',
                targets: [{ kind: 'item', id: a.id }, { kind: 'item', id: b.id }]
              });
            }
          }
          continue;
        }
        if (a.type === 'lamp' || b.type === 'lamp') continue;
        // Allow chairs tucked gently up to 220 mm under tables/desks
        const chairTable =
          ((a.type === 'chair' || a.type === 'chair-office') && (b.type === 'table' || b.type === 'desk' || b.type === 'table-round')) ||
          ((b.type === 'chair' || b.type === 'chair-office') && (a.type === 'table' || a.type === 'desk' || a.type === 'table-round'));
        if (chairTable) continue;

        if (rectsOverlap(a, b, 30)) {
          overlapCount++;
          results.push({
            id: `ov-${a.id}-${b.id}`,
            group: 'Clearance',
            status: 'review',
            title: `Overlap: ${a.name} & ${b.name}`,
            reason: `Both footprints intersect on the floor plane.`,
            assumption: 'Ignores rugs, lamps, and chairs tucked at tables.',
            fixHint: 'Select either piece to move or resize it.',
            targets: [{ kind: 'item', id: a.id }, { kind: 'item', id: b.id }]
          });
        }
      }
    }
    if (overlapCount === 0 && items.length > 0) {
      results.push({
        id: 'overlap-ok',
        group: 'Clearance',
        status: 'ok',
        title: 'No furniture collisions flagged',
        reason: 'Placed footprints do not unexpectedly intersect.',
        assumption: 'Checked in 2D floor projection; excludes lamps and tucked chairs.',
        fixHint: '',
        targets: []
      });
    }

    /* ----------------------------------------------------------------------
       3. Blocked Windows (tall items >= sill height close to glazing)
       ---------------------------------------------------------------------- */
    for (const op of openings) {
      if (op.type !== 'window') continue;
      const p = openingWorldPos(op, walls);
      if (!p) continue;
      const sill = op.sill !== undefined ? op.sill : 720;
      const testRect = {
        x: p.cx - op.width * 0.42 - 220,
        y: p.cy - 220,
        w: op.width * 0.84 + 440,
        d: 440
      };
      for (const it of items) {
        if (it.type === 'rug' || it.type === 'plant' || it.type === 'lamp') continue;
        if ((it.h || 0) > sill + 160 && rectsOverlap(testRect, it, 40)) {
          results.push({
            id: `win-block-${op.id}-${it.id}`,
            group: 'Daylight',
            status: 'review',
            title: `Tall item near window (${it.name})`,
            reason: `"${it.name}" (${it.h} mm tall) sits beside a window with a ${sill} mm sill.`,
            assumption: 'Flags furniture taller than sill + 160 mm within ~220 mm of the window.',
            fixHint: 'Consider lowering the item height, shifting it sideways, or raising the sill.',
            targets: [{ kind: 'opening', id: op.id }, { kind: 'item', id: it.id }]
          });
        }
      }
    }

    /* ----------------------------------------------------------------------
       4. Narrow Circulation Heuristic (quick major-piece gap check)
       ---------------------------------------------------------------------- */
    const solidMajor = items.filter((i) => !['rug', 'lamp', 'plant', 'chair', 'chair-office'].includes(i.type) && (i.h || 0) >= 350);
    let tightGaps = 0;
    for (let i = 0; i < solidMajor.length; i++) {
      for (let j = i + 1; j < solidMajor.length; j++) {
        const a = solidMajor[i], b = solidMajor[j];
        if (rectsOverlap(a, b, 0)) continue;
        const gx = Math.max(0, Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w)));
        const gy = Math.max(0, Math.max(a.y - (b.y + b.d), b.y - (a.y + a.d)));
        const dist = Math.hypot(gx, gy);
        // Only flag meaningful near-parallel aisle gaps between 180mm and 560mm
        const alignedX = !(a.x + a.w < b.x || b.x + b.w < a.x);
        const alignedY = !(a.y + a.d < b.y || b.y + b.d < a.y);
        if ((alignedX || alignedY) && dist >= 180 && dist < 560) {
          tightGaps++;
          if (tightGaps <= 3) {
            results.push({
              id: `aisle-${a.id}-${b.id}`,
              group: 'Circulation',
              status: 'review',
              title: `Narrow gap (${Math.round(dist)} mm)`,
              reason: `Space between "${a.name}" and "${b.name}" is under 560 mm.`,
              assumption: 'Guidance threshold of 600–750 mm commonly used for walking paths (not a code ruling).',
              fixHint: 'Slide either item outward if this serves as a primary walkway.',
              targets: [{ kind: 'item', id: a.id }, { kind: 'item', id: b.id }]
            });
          }
        }
      }
    }

    /* ----------------------------------------------------------------------
       5. Ventilation & Airflow (Layout review — preliminary)
       ---------------------------------------------------------------------- */
    const windowOps = openings.filter((o) => o.type === 'window');
    const extDoorOps = openings.filter((o) => o.type === 'door' && (o.isExterior || (walls.find((w) => w.id === o.wallId) || {}).isExterior));
    const exhaustVents = vents.filter((v) => v.type === 'exhaust');
    const supplyVents = vents.filter((v) => v.type === 'supply');

    const totalOpenPoints = windowOps.length + extDoorOps.length + exhaustVents.length + supplyVents.length;
    const targetRate = settings.targetAirflowLps ? `${settings.targetAirflowLps} L/s (user-entered)` : 'Not entered';
    const occupancy = settings.occupancy ? `${settings.occupancy} occupant(s)` : 'Not entered';

    if (totalOpenPoints === 0) {
      results.push({
        id: 'vent-none',
        group: 'Ventilation (layout review)',
        status: 'missing',
        title: 'No openings or vents marked',
        reason: 'This plan has no windows, exterior doors, exhaust fans, or supply vents.',
        assumption: `Inputs — Occupancy: ${occupancy}; Target rate: ${targetRate}. Layout review only; not code compliance.`,
        fixHint: 'Add a window, mark an exterior door, or place a vent point in the Room tab.',
        targets: []
      });
    } else if (totalOpenPoints === 1) {
      const only = windowOps[0] || extDoorOps[0];
      results.push({
        id: 'vent-single',
        group: 'Ventilation (layout review)',
        status: 'review',
        title: 'Single opening — limited cross-flow path',
        reason: 'Only one opening or vent is marked. A drawn window alone is not proof of adequate ventilation.',
        assumption: `Inputs — Occupancy: ${occupancy}; Target rate: ${targetRate}. Professional HVAC check recommended for habitable/wet rooms.`,
        fixHint: 'Add an opposing window, mark an exterior door, or place an exhaust/supply vent to sketch a path.',
        targets: only ? [{ kind: 'opening', id: only.id }] : []
      });
    } else {
      // Build conceptual inlet -> outlet airflow lines between distinct points
      const pts = [];
      for (const op of [...windowOps, ...extDoorOps]) {
        const p = openingWorldPos(op, walls);
        if (p) pts.push({ x: p.cx, y: p.cy, kind: op.type });
      }
      for (const v of vents) pts.push({ x: v.x, y: v.y, kind: v.type });

      if (pts.length >= 2) {
        // Pair farthest points for a clear conceptual cross-flow path
        let bestPair = [pts[0], pts[1]], bestD = 0;
        for (let i = 0; i < pts.length; i++) {
          for (let j = i + 1; j < pts.length; j++) {
            const d = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
            if (d > bestD) { bestD = d; bestPair = [pts[i], pts[j]]; }
          }
        }
        airflowPaths.push({
          x1: bestPair[0].x, y1: bestPair[0].y,
          x2: bestPair[1].x, y2: bestPair[1].y,
          label: 'Conceptual path'
        });
      }

      results.push({
        id: 'vent-path',
        group: 'Ventilation (layout review)',
        status: settings.occupancy && settings.targetAirflowLps ? 'ok' : 'missing',
        title: settings.occupancy && settings.targetAirflowLps ? 'Potential cross-flow path drawn' : 'Ventilation assumptions incomplete',
        reason: `${windowOps.length} window(s), ${extDoorOps.length} exterior door(s), ${exhaustVents.length} exhaust / ${supplyVents.length} supply vent(s) marked. A drawn opening is not proof of adequate ventilation.`,
        assumption: `Occupancy: ${occupancy} · Target rate: ${targetRate}. Layout review only — verify against local building code with a qualified professional.`,
        fixHint: settings.occupancy && settings.targetAirflowLps ? '' : 'Enter occupancy and optional target airflow rate (L/s) under Room settings.',
        targets: []
      });
    }

    /* ----------------------------------------------------------------------
       6. Load Awareness (Preliminary — user-entered mass only, NOT capacity)
       ---------------------------------------------------------------------- */
    let totalMass = 0;
    let missingMass = 0;
    const missingTargets = [];
    for (const it of items) {
      if (it.massKg !== undefined && it.massKg !== null && it.massKg !== '' && Number(it.massKg) >= 0) {
        totalMass += Number(it.massKg);
      } else {
        missingMass++;
        missingTargets.push({ kind: 'item', id: it.id });
      }
    }

    // Heatmap grid (1000 mm × 1000 mm cells)
    const cellSize = 1000;
    for (let x = bounds.minX; x < bounds.maxX; x += cellSize) {
      for (let y = bounds.minY; y < bounds.maxY; y += cellSize) {
        const cw = Math.min(cellSize, bounds.maxX - x);
        const cd = Math.min(cellSize, bounds.maxY - y);
        let cellMass = 0;
        for (const it of items) {
          if (it.massKg === undefined || it.massKg === null || it.massKg === '') continue;
          const ox = Math.max(0, Math.min(x + cw, it.x + it.w) - Math.max(x, it.x));
          const oy = Math.max(0, Math.min(y + cd, it.y + it.d) - Math.max(y, it.y));
          if (ox > 0 && oy > 0) {
            const frac = (ox * oy) / Math.max(1, it.w * it.d);
            cellMass += Number(it.massKg) * frac;
          }
        }
        if (cellMass > 1) {
          const sqm = Math.max(0.2, (cw * cd) / 1e6);
          loadCells.push({ x, y, w: cw, d: cd, massKg: cellMass, kgPerSqm: cellMass / sqm });
        }
      }
    }

    const peakCell = loadCells.reduce((m, c) => (c.kgPerSqm > (m ? m.kgPerSqm : 0) ? c : m), null);
    const lbWalls = walls.filter((w) => w.loadBearing).length;
    const floorType = settings.floorType || 'Not specified';

    results.push({
      id: 'load-summary',
      group: 'Load awareness (preliminary)',
      status: missingMass > 0 || floorType === 'Not specified' ? 'missing' : (peakCell && peakCell.kgPerSqm > 120 ? 'review' : 'ok'),
      title: `Total entered mass: ${Math.round(totalMass)} kg`,
      reason: missingMass > 0
        ? `${missingMass} item(s) missing user-entered mass. Structural capacity cannot be inferred from a 2D plan.`
        : `Peak furniture concentration ~${peakCell ? Math.round(peakCell.kgPerSqm) : 0} kg/m² (mass only, NOT slab capacity).`,
      assumption: `Floor type: ${floorType} · Load-bearing walls marked: ${lbWalls}. Does NOT verify joists, spans, or code limits.`,
      fixHint: 'Enter item weights in the Inspector and consult a structural engineer for heavy fixtures or wall changes.',
      targets: missingTargets.slice(0, 3)
    });

    /* ----------------------------------------------------------------------
       7. Room Completeness & Daylight Orientation Note
       ---------------------------------------------------------------------- */
    if (!rooms.length || rooms.some((r) => !r.name || !r.name.trim())) {
      results.push({
        id: 'room-meta',
        group: 'Documentation',
        status: 'missing',
        title: 'Room labels incomplete',
        reason: 'Add named rooms to organize exports, area breakdowns, and checks.',
        assumption: 'Rooms help label plans without altering wall geometry.',
        fixHint: 'Open the Room tab to add or rename rooms.',
        targets: []
      });
    } else {
      results.push({
        id: 'room-meta-ok',
        group: 'Documentation',
        status: 'ok',
        title: `${rooms.length} room(s) named`,
        reason: 'Room names and types are ready for plan exports and title blocks.',
        assumption: 'Calculated bounds reflect enclosed coordinates entered.',
        fixHint: '',
        targets: []
      });
    }

    if (settings.northDeg !== undefined && settings.northDeg !== '' && windowOps.length > 0) {
      results.push({
        id: 'daylight-info',
        group: 'Daylight (illustrative)',
        status: 'ok',
        title: `North orientation set (${settings.northDeg}°)`,
        reason: 'Illustrative compass vector is available on the 2D plan. Not a physical daylight simulation.',
        assumption: 'Ignores latitude, season, shading trees, and surrounding buildings.',
        fixHint: '',
        targets: []
      });
    } else {
      results.push({
        id: 'daylight-missing',
        group: 'Daylight (illustrative)',
        status: 'missing',
        title: 'North orientation not set',
        reason: 'Set compass North in Room settings to show an illustrative sun/orientation arrow.',
        assumption: 'Illustrative preview only; not a daylight simulation.',
        fixHint: 'Enter North angle (0°–359°) under Room settings.',
        targets: []
      });
    }

    return {
      results,
      airflowPaths,
      loadCells,
      summary: {
        ok: results.filter((r) => r.status === 'ok').length,
        review: results.filter((r) => r.status === 'review').length,
        missing: results.filter((r) => r.status === 'missing').length,
        totalMassKg: Math.round(totalMass),
        missingMassCount: missingMass
      }
    };
  }

  window.EXTRUDE_CHECKS = { runChecks };
})();
