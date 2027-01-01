/* ==========================================================================
   EXTRUDE — Production Preliminary Structural Framing & Load Takedown Engine
   Follows IS 456:2000 (India) & ACI 318-19 (US) conservative gravity rules
   with IS 13920 ductile-frame minimum sizing & collapse red-flag detection.

   SAFETY MANDATE:
   This is a PRELIMINARY CONCEPT DRAFTING AID — NOT FOR CONSTRUCTION.
   Never replaces geotechnical soil testing (SBC), seismic/wind 3D FEA
   analysis, rebar/BBS detailing, or a licensed structural engineer's stamp.
   ========================================================================== */
(function (root) {
  'use strict';

  const WALL_MATERIALS = {
    brick:    { label: 'Burnt clay brick (19 kN/m³)', unitWeight: 19.0 },
    aac:      { label: 'AAC lightweight block (6.5 kN/m³)', unitWeight: 6.5 },
    concrete: { label: 'Solid RCC wall (25 kN/m³)', unitWeight: 25.0 },
    hollow:   { label: 'Hollow concrete block (14 kN/m³)', unitWeight: 14.0 }
  };

  const CONCRETE_GRADES = {
    M20: { fck: 20, label: 'M20 (20 MPa)' },
    M25: { fck: 25, label: 'M25 (25 MPa)' },
    M30: { fck: 30, label: 'M30 (30 MPa)' }
  };

  const DESIGN_CODES = {
    IS456: {
      label: 'IS 456:2000 (India)',
      factor: (dl, ll) => 1.5 * (dl + ll),
      colCapKN: (bMm, dMm, fck, fy = 500, rho = 0.012) => {
        // Conservative IS 456 short-column formula (Cl. 39.3):
        // Pu = 0.4 * fck * Ac + 0.67 * fy * Asc  (in N -> /1000 for kN)
        // Extra 0.90 factor accounts for nominal accidental eccentricity.
        const Ag = bMm * dMm;
        const Asc = Ag * rho;
        const Ac = Ag - Asc;
        return 0.9 * (0.4 * fck * Ac + 0.67 * fy * Asc) / 1000;
      }
    },
    ACI318: {
      label: 'ACI 318-19 (US)',
      factor: (dl, ll) => 1.2 * dl + 1.6 * ll,
      colCapKN: (bMm, dMm, fck, fy = 420, rho = 0.012) => {
        // Tied column (ACI 318 Cl. 22.4.2): phi=0.65, alpha=0.80
        const Ag = bMm * dMm;
        const Ast = Ag * rho;
        const phiPn = 0.65 * 0.8 * (0.85 * fck * (Ag - Ast) + fy * Ast);
        return phiPn / 1000;
      }
    }
  };

  const COL_SECTIONS = [
    [230, 300],
    [300, 300],
    [230, 380],
    [300, 380],
    [230, 450],
    [300, 450],
    [300, 530],
    [350, 530],
    [350, 600],
    [400, 600],
    [450, 600]
  ];

  const round50 = (v) => Math.ceil(v / 50) * 50;
  const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);

  function clusterCoords(vals, tol = 280) {
    if (!vals.length) return [];
    const sorted = [...vals].sort((a, b) => a - b);
    const groups = [[sorted[0]]];
    for (let i = 1; i < sorted.length; i++) {
      const g = groups[groups.length - 1];
      if (sorted[i] - g[g.length - 1] <= tol) g.push(sorted[i]);
      else groups.push([sorted[i]]);
    }
    return groups.map((g) => Math.round(g.reduce((s, x) => s + x, 0) / g.length));
  }

  function idxToAlpha(i) {
    let s = '', n = i;
    do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0);
    return s;
  }

  /* ------------------------------------------------------------------------
     Auto-Frame: Generates AutoCAD-aligned S-GRID, S-COLS, S-BEAM, S-FNDN
     and computes top-down DL + LL gravity takedown across G+N storeys.
     ------------------------------------------------------------------------ */
  function analyzeStructure(plan, topo = null, opts = {}) {
    const walls = plan.walls || [];
    const openings = plan.openings || [];
    const rooms = plan.rooms || [];
    const chM = (plan.ceilingHeight || 2700) * 0.001;

    const codeKey = DESIGN_CODES[opts.code] ? opts.code : 'IS456';
    const code = DESIGN_CODES[codeKey];
    const matKey = WALL_MATERIALS[opts.wallMaterial] ? opts.wallMaterial : 'brick';
    const mat = WALL_MATERIALS[matKey];
    const gradeKey = CONCRETE_GRADES[opts.concreteGrade] ? opts.concreteGrade : 'M25';
    const grade = CONCRETE_GRADES[gradeKey];
    const totalStoreys = Math.max(1, Math.min(5, Number(opts.storeys) || 1)); // G=1, G+1=2, G+2=3, G+3=4
    const maxSpanMm = Math.max(3000, Math.min(6000, Number(opts.maxSpanMm) || 4500));
    const sbcKpa = Math.max(50, Math.min(500, Number(opts.sbcKpa) || 150)); // User assumption; NEVER certified
    const seismicZone = opts.seismicZone || 'III'; // India II..V / generic Low..High
    const highSeismic = seismicZone === 'IV' || seismicZone === 'V';
    const slabThickMm = Math.max(125, Math.min(200, Number(opts.slabThickMm) || 150));
    const slabDL = (slabThickMm * 0.001) * 25.0 + 1.5; // RCC slab + floor finish (kN/m²)
    const floorLL = 2.0; // Residential habitable live load (kN/m²)
    const roofLL = 1.5;  // Accessible/flat terrace live load (kN/m²)

    if (!walls.length) {
      return {
        gridX: [], gridY: [], columns: [], beams: [], footings: [], warnings: [],
        summary: { storeys: totalStoreys, totalDeadKN: 0, totalLiveKN: 0, totalFactoredKN: 0, maxSpanM: 0, status: 'empty' },
        assumptions: { codeKey, matKey, gradeKey, sbcKpa, seismicZone, slabThickMm, maxSpanMm },
        notForConstruction: true
      };
    }

    // 1. Seed column coordinates from corners, T/X wall junctions, and max-span subdivisions
    const rawPts = [];
    const joints = (topo && topo.joints && topo.joints.length) ? topo.joints : null;
    if (joints) {
      for (const j of joints) {
        if (j.kind === 'corner' || j.kind === 't' || j.kind === 'x') rawPts.push({ x: j.x, y: j.y, reason: j.kind });
      }
    } else {
      for (const w of walls) rawPts.push({ x: w.x1, y: w.y1, reason: 'end' }, { x: w.x2, y: w.y2, reason: 'end' });
    }

    // Subdivide any wall longer than maxSpanMm so beams stay economical & deflection-safe
    for (const w of walls) {
      const len = dist(w.x1, w.y1, w.x2, w.y2);
      if (len > maxSpanMm) {
        const segs = Math.ceil(len / maxSpanMm);
        for (let k = 1; k < segs; k++) {
          const t = k / segs;
          rawPts.push({
            x: Math.round(w.x1 + (w.x2 - w.x1) * t),
            y: Math.round(w.y1 + (w.y2 - w.y1) * t),
            reason: 'span-split'
          });
        }
      }
    }

    // 2. Snap onto orthogonal AutoCAD structural grid axes (A, B, C... / 1, 2, 3...)
    const gxCoords = clusterCoords(rawPts.map((p) => p.x), 340);
    const gyCoords = clusterCoords(rawPts.map((p) => p.y), 340);
    const gridX = gxCoords.map((x, idx) => ({ id: `gx-${idx}`, label: idxToAlpha(idx), x }));
    const gridY = gyCoords.map((y, idx) => ({ id: `gy-${idx}`, label: String(idx + 1), y }));

    const nearestGrid = (val, arr) => {
      let best = arr[0], bd = Infinity;
      for (const v of arr) { const d = Math.abs(v - val); if (d < bd) { bd = d; best = v; } }
      return best;
    };

    // Place unique columns at snapped grid intersections that match actual structural support points
    const colMap = new Map();
    for (const p of rawPts) {
      const sx = nearestGrid(p.x, gxCoords);
      const sy = nearestGrid(p.y, gyCoords);
      const key = `${sx}:${sy}`;
      if (!colMap.has(key)) {
        colMap.set(key, { x: sx, y: sy, reason: p.reason });
      }
    }

    // Ensure full orthogonal perimeter stability on corners
    const minX = Math.min(...gxCoords), maxX = Math.max(...gxCoords);
    const minY = Math.min(...gyCoords), maxY = Math.max(...gyCoords);
    for (const [cx, cy] of [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]]) {
      const key = `${cx}:${cy}`;
      if (!colMap.has(key)) colMap.set(key, { x: cx, y: cy, reason: 'corner-stability' });
    }

    const columns = [...colMap.values()]
      .sort((a, b) => (a.y - b.y) || (a.x - b.x))
      .map((c, idx) => {
        const gxl = gridX.find((g) => g.x === c.x)?.label || '?';
        const gyl = gridY.find((g) => g.y === c.y)?.label || '?';
        return {
          id: `col-${idx + 1}`,
          mark: `C${idx + 1}`,
          gridRef: `${gxl}-${gyl}`,
          x: c.x, y: c.y,
          reason: c.reason,
          tributaryAreaM2: 0,
          deadKN: 0, liveKN: 0, serviceKN: 0, factoredKN: 0,
          bMm: highSeismic ? 300 : 230,
          dMm: 300,
          capacityKN: 0,
          utilizationPct: 0,
          ok: true
        };
      });

    // 3. Connect adjacent aligned columns with continuous primary & tie beams (S-BEAM)
    const beams = [];
    const beamSet = new Set();
    const hasWallAlong = (a, b) => {
      const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
      const horiz = Math.abs(a.y - b.y) < 120;
      return walls.some((w) => {
        if (horiz && Math.abs(w.y1 - w.y2) < 150 && Math.abs((w.y1 + w.y2) * 0.5 - my) < 260) {
          const wMin = Math.min(w.x1, w.x2) - 250, wMax = Math.max(w.x1, w.x2) + 250;
          return mx >= wMin && mx <= wMax;
        }
        if (!horiz && Math.abs(w.x1 - w.x2) < 150 && Math.abs((w.x1 + w.x2) * 0.5 - mx) < 260) {
          const wMin = Math.min(w.y1, w.y2) - 250, wMax = Math.max(w.y1, w.y2) + 250;
          return my >= wMin && my <= wMax;
        }
        return false;
      });
    };

    const addBeam = (a, b) => {
      const key = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
      if (beamSet.has(key)) return;
      const spanMm = dist(a.x, a.y, b.x, b.y);
      if (spanMm < 400) return;
      const spanM = spanMm * 0.001;
      // Rule of thumb deflection-safe beam depth: D ≈ clearSpan / 12, rounded to 50 mm, min 300 mm
      const bMm = highSeismic ? 250 : 230;
      const dMm = Math.max(300, round50(spanMm / 12));
      const selfWtKN = (bMm * 0.001) * (dMm * 0.001) * spanM * 25.0;
      beamSet.add(key);
      beams.push({
        id: `bm-${beams.length + 1}`,
        mark: `B${beams.length + 1}`,
        aId: a.id, bId: b.id,
        x1: a.x, y1: a.y, x2: b.x, y2: b.y,
        spanMm, spanM, bMm, dMm, selfWtKN,
        hasWall: hasWallAlong(a, b),
        isPerimeter: (Math.abs(a.x - minX) < 100 && Math.abs(b.x - minX) < 100) ||
                     (Math.abs(a.x - maxX) < 100 && Math.abs(b.x - maxX) < 100) ||
                     (Math.abs(a.y - minY) < 100 && Math.abs(b.y - minY) < 100) ||
                     (Math.abs(a.y - maxY) < 100 && Math.abs(b.y - maxY) < 100)
      });
    };

    // Horizontal beams along each Y grid row (connect adjacent columns)
    for (const gy of gyCoords) {
      const row = columns.filter((c) => Math.abs(c.y - gy) < 120).sort((a, b) => a.x - b.x);
      for (let i = 0; i < row.length - 1; i++) addBeam(row[i], row[i + 1]);
    }
    // Vertical beams along each X grid col (connect adjacent columns)
    for (const gx of gxCoords) {
      const col = columns.filter((c) => Math.abs(c.x - gx) < 120).sort((a, b) => a.y - b.y);
      for (let i = 0; i < col.length - 1; i++) addBeam(col[i], col[i + 1]);
    }

    // 4. Net Wall Dead Load (minus real door/window cutouts!)
    const wallLoads = walls.map((w) => {
      const lenM = dist(w.x1, w.y1, w.x2, w.y2) * 0.001;
      const tM = Math.max(0.1, (w.t || 160) * 0.001);
      const grossVol = lenM * chM * tM;
      const opVol = openings
        .filter((o) => o.wallId === w.id)
        .reduce((s, o) => s + ((o.width || 900) * 0.001) * ((o.height || 1500) * 0.001) * tM, 0);
      const netVol = Math.max(0, grossVol - opVol);
      return { w, deadKN: netVol * mat.unitWeight };
    });

    // 5. Tributary Area & Exact Load Takedown (Top-Down G+N Storeys)
    const fpAreaM2 = ((maxX - minX) * (maxY - minY)) / 1e6;
    // Voronoi-like exact rectangular cell tributary area per column along grid axes
    for (const c of columns) {
      const xi = gxCoords.indexOf(c.x);
      const yi = gyCoords.indexOf(c.y);
      const dxL = xi > 0 ? (c.x - gxCoords[xi - 1]) * 0.5 : 0;
      const dxR = xi < gxCoords.length - 1 ? (gxCoords[xi + 1] - c.x) * 0.5 : 0;
      const dyT = yi > 0 ? (c.y - gyCoords[yi - 1]) * 0.5 : 0;
      const dyB = yi < gyCoords.length - 1 ? (gyCoords[yi + 1] - c.y) * 0.5 : 0;
      const tribM2 = Math.max(0.8, ((dxL + dxR) * (dyT + dyB)) / 1e6);
      c.tributaryAreaM2 = tribM2;

      // Distribute connected beams half-share to each end column
      const beamDLPerFloor = beams
        .filter((b) => b.aId === c.id || b.bId === c.id)
        .reduce((s, b) => s + b.selfWtKN * 0.5, 0);

      // Distribute wall dead load linearly by inverse distance to endpoints
      let wallDLPerFloor = 0;
      for (const wl of wallLoads) {
        const dA = dist(c.x, c.y, wl.w.x1, wl.w.y1);
        const dB = dist(c.x, c.y, wl.w.x2, wl.w.y2);
        const span = Math.max(200, dist(wl.w.x1, wl.w.y1, wl.w.x2, wl.w.y2));
        if (dA < 450 && dB < 450) wallDLPerFloor += wl.deadKN;
        else if (dA < 450) wallDLPerFloor += wl.deadKN * 0.5;
        else if (dB < 450) wallDLPerFloor += wl.deadKN * 0.5;
        else if (Math.abs((dA + dB) - span) < 250) wallDLPerFloor += wl.deadKN * 0.35;
      }

      const slabDLFloor = tribM2 * slabDL;
      const habitableFloors = Math.max(1, totalStoreys - 1);
      const roofFloors = 1;
      const totalDL = (slabDLFloor + beamDLPerFloor + wallDLPerFloor) * totalStoreys;
      const totalLL = tribM2 * (floorLL * habitableFloors + roofLL * roofFloors);

      // Pick smallest safe column section (respecting IS 13920 300mm minimum in high seismic zones!)
      const allowed = highSeismic ? COL_SECTIONS.filter(([b]) => b >= 300) : COL_SECTIONS;
      let chosen = allowed[allowed.length - 1];
      let bestCap = 0;
      let finalColDL = 0;
      let finalFactored = 0;
      for (const [bMm, dMm] of allowed) {
        const colSelfKN = (bMm * 0.001) * (dMm * 0.001) * chM * 25.0 * totalStoreys;
        const pServ = totalDL + colSelfKN + totalLL;
        const pFact = code.factor(totalDL + colSelfKN, totalLL);
        const cap = code.colCapKN(bMm, dMm, grade.fck);
        if (pFact <= cap * 0.92) {
          chosen = [bMm, dMm];
          bestCap = cap;
          finalColDL = colSelfKN;
          finalFactored = pFact;
          break;
        }
        chosen = [bMm, dMm];
        bestCap = cap;
        finalColDL = colSelfKN;
        finalFactored = pFact;
      }

      c.bMm = chosen[0];
      c.dMm = chosen[1];
      c.deadKN = totalDL + finalColDL;
      c.liveKN = totalLL;
      c.serviceKN = c.deadKN + c.liveKN;
      c.factoredKN = finalFactored;
      c.capacityKN = bestCap;
      c.utilizationPct = Math.round((c.factoredKN / Math.max(1, bestCap)) * 100);
      c.ok = c.utilizationPct <= 95;
    }

    // 6. Isolated Footing Pad Sizing (Service Load × 1.10 self-weight / SBC_user)
    const footings = columns.map((c, idx) => {
      const pFdnKN = c.serviceKN * 1.1; // +10% footing + soil backfill weight
      const reqAreaM2 = pFdnKN / sbcKpa;
      const sideM = Math.max(1.0, Math.ceil(Math.sqrt(reqAreaM2) * 10) / 10); // min 1.0 m square pad
      return {
        id: `fnd-${idx + 1}`,
        mark: `F${idx + 1}`,
        colId: c.id,
        x: c.x, y: c.y,
        sideMm: Math.round(sideM * 1000),
        sideM,
        areaM2: sideM * sideM,
        pressureKpa: pFdnKN / (sideM * sideM),
        overlap: false
      };
    });

    // Check overlapping footings -> Combined Footing / Raft Foundation warning!
    let overlapCount = 0;
    for (let i = 0; i < footings.length; i++) {
      for (let j = i + 1; j < footings.length; j++) {
        const a = footings[i], b = footings[j];
        const minGap = (a.sideMm + b.sideMm) * 0.5 + 100;
        if (dist(a.x, a.y, b.x, b.y) < minGap) {
          a.overlap = true; b.overlap = true; overlapCount++;
        }
      }
    }

    // 6b. Multi-floor vertical column continuity check (detects floating/offset upper-floor supports!)
    const floatingColumns = [];
    if (Array.isArray(plan.floors) && plan.floors.length > 1) {
      const groundCols = columns;
      for (let fIdx = 1; fIdx < plan.floors.length; fIdx++) {
        const uf = plan.floors[fIdx];
        if (!uf || !Array.isArray(uf.walls)) continue;
        const uPts = [];
        for (const w of uf.walls) uPts.push([w.x1, w.y1], [w.x2, w.y2]);
        const uniqueUpper = [];
        for (const [ux, uy] of uPts) {
          if (!uniqueUpper.some((p) => dist(p[0], p[1], ux, uy) < 240)) uniqueUpper.push([ux, uy]);
        }
        for (const [ux, uy] of uniqueUpper) {
          const supported = groundCols.some((c) => dist(c.x, c.y, ux, uy) <= 380);
          if (!supported) {
            floatingColumns.push({ floorIdx: fIdx, floorName: uf.name || `Floor ${fIdx}`, x: ux, y: uy });
          }
        }
      }
    }

    // 7. Honest Structural Collapse Red-Flag Checks
    const warnings = [];
    const maxSpanM = beams.reduce((m, b) => Math.max(m, b.spanM), 0);
    const longBeams = beams.filter((b) => b.spanM > 5.0);
    const overloadedCols = columns.filter((c) => !c.ok);

    if (floatingColumns.length > 0) {
      warnings.push({
        level: 'critical',
        title: `${floatingColumns.length} floating upper-floor support(s)`,
        detail: `Upper floor wall corner(s) do not align over a Ground column — requires transfer beam or aligned column stack (major seismic risk).`
      });
    }

    if (overlapCount > 0) {
      warnings.push({
        level: 'critical',
        title: `${overlapCount} overlapping footing zone(s)`,
        detail: `Adjacent isolated footings collide at SBC ${sbcKpa} kN/m². Consider combined/strap footing or raft slab.`
      });
    }
    if (overloadedCols.length > 0) {
      warnings.push({
        level: 'critical',
        title: `${overloadedCols.length} column(s) near/over axial limit`,
        detail: `Increase concrete grade (M30+), widen column grid, or reduce storey count.`
      });
    }
    if (longBeams.length > 0) {
      warnings.push({
        level: 'review',
        title: `${longBeams.length} long span beam(s) > 5.0 m`,
        detail: `Longest clear span is ${maxSpanM.toFixed(2)} m. Deepen beam (min ${round50(maxSpanM * 1000 / 12)} mm) or add intermediate column.`
      });
    }
    if (highSeismic) {
      warnings.push({
        level: 'review',
        title: `Seismic Zone ${seismicZone}: Ductile detailing required`,
        detail: `Min column enforced at 300 mm. Mandatory IS 13920 / ACI 318 special moment frame confining ties & engineer 3D dynamic analysis.`
      });
    }
    warnings.push({
      level: 'missing',
      title: 'NOT FOR CONSTRUCTION — Missing site data',
      detail: 'Geotechnical soil test (SBC), groundwater level, wind gust speed, rebar/BBS schedules, and licensed structural engineer sign-off are mandatory before building.'
    });

    const totalDeadKN = columns.reduce((s, c) => s + c.deadKN, 0);
    const totalLiveKN = columns.reduce((s, c) => s + c.liveKN, 0);
    const totalFactoredKN = columns.reduce((s, c) => s + c.factoredKN, 0);
    const maxUtilPct = columns.reduce((m, c) => Math.max(m, c.utilizationPct), 0);

    return {
      gridX, gridY, columns, beams, footings, floatingColumns, warnings,
      summary: {
        storeys: totalStoreys,
        footprintM2: fpAreaM2,
        totalDeadKN,
        totalLiveKN,
        totalFactoredKN,
        totalMassTonnes: (totalDeadKN + totalLiveKN) / 9.81,
        maxSpanM,
        maxUtilPct,
        overlapCount,
        floatingCount: floatingColumns.length,
        colCount: columns.length,
        beamCount: beams.length,
        status: overlapCount > 0 || overloadedCols.length > 0 || floatingColumns.length > 0 ? 'critical' : 'concept'
      },
      assumptions: { codeKey, matKey, gradeKey, sbcKpa, seismicZone, slabThickMm, maxSpanMm },
      notForConstruction: true
    };
  }

  // Draw authentic AutoCAD-style discipline sheets:
  //   sheetMode = 'framing'    (S-101: S-GRID + S-BEAM + S-COLS only — zero footing clutter)
  //   sheetMode = 'foundation' (S-102: S-GRID + S-FNDN + S-COLS anchors only — zero beam clutter)
  function drawStructural2D(ctx, w2s, sc, struct, light = false, sheetMode = 'framing') {
    if (!struct || !struct.columns.length) return;
    const showBeams = sheetMode === 'framing' || sheetMode === 'both';
    const showFootings = sheetMode === 'foundation' || sheetMode === 'both';

    const minX = Math.min(...struct.gridX.map((g) => g.x));
    const maxX = Math.max(...struct.gridX.map((g) => g.x));
    const minY = Math.min(...struct.gridY.map((g) => g.y));
    const maxY = Math.max(...struct.gridY.map((g) => g.y));
    const pMin = w2s(minX, minY), pMax = w2s(maxX, maxY);
    const pad = 42;

    ctx.save();
    // 1. S-GRID dashed axes + bubble markers (A, B, C... / 1, 2, 3...)
    ctx.strokeStyle = light ? 'rgba(65,98,128,0.34)' : 'rgba(130,174,210,0.28)';
    ctx.lineWidth = 0.85;
    ctx.setLineDash([7, 4, 1.5, 4]);
    for (const g of struct.gridX) {
      const p = w2s(g.x, minY);
      ctx.beginPath(); ctx.moveTo(p.sx, pMin.sy - pad); ctx.lineTo(p.sx, pMax.sy + pad * 0.45); ctx.stroke();
    }
    for (const g of struct.gridY) {
      const p = w2s(minX, g.y);
      ctx.beginPath(); ctx.moveTo(pMin.sx - pad, p.sy); ctx.lineTo(pMax.sx + pad * 0.45, p.sy); ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.font = '600 9px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const g of struct.gridX) {
      const p = w2s(g.x, minY);
      ctx.fillStyle = light ? '#f4f0ec' : '#141315';
      ctx.strokeStyle = light ? '#3f6280' : '#82aed2';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(p.sx, pMin.sy - pad - 10, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = light ? '#26435c' : '#a8cce8';
      ctx.fillText(g.label, p.sx, pMin.sy - pad - 9.5);
    }
    for (const g of struct.gridY) {
      const p = w2s(minX, g.y);
      ctx.fillStyle = light ? '#f4f0ec' : '#141315';
      ctx.strokeStyle = light ? '#3f6280' : '#82aed2';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(pMin.sx - pad - 10, p.sy, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = light ? '#26435c' : '#a8cce8';
      ctx.fillText(g.label, pMin.sx - pad - 10, p.sy + 0.5);
    }

    // 2. S-FNDN isolated footing pads (S-102 Foundation sheet only!)
    if (showFootings) {
      for (const f of struct.footings) {
        const half = f.sideMm * 0.5;
        const tl = w2s(f.x - half, f.y - half);
        const sz = f.sideMm * sc;
        ctx.strokeStyle = f.overlap ? '#e06c75' : (light ? 'rgba(138,110,64,0.72)' : 'rgba(232,202,138,0.68)');
        ctx.fillStyle = f.overlap ? 'rgba(224,108,117,0.14)' : 'rgba(232,202,138,0.06)';
        ctx.lineWidth = f.overlap ? 1.8 : 1.1;
        ctx.setLineDash([5, 3]);
        ctx.fillRect(tl.sx, tl.sy, sz, sz);
        ctx.strokeRect(tl.sx, tl.sy, sz, sz);
        ctx.setLineDash([]);
        if (sz > 38) {
          ctx.font = '600 7.5px "IBM Plex Mono", monospace';
          const lbl = `${f.mark} ${f.sideM.toFixed(1)}m`;
          const tw = ctx.measureText(lbl).width + 6;
          ctx.fillStyle = light ? 'rgba(248,244,240,0.92)' : 'rgba(20,19,21,0.9)';
          ctx.fillRect(tl.sx + sz / 2 - tw / 2, tl.sy + sz - 14, tw, 11);
          ctx.fillStyle = f.overlap ? '#ff9ca3' : '#e8ca8a';
          ctx.fillText(lbl, tl.sx + sz / 2, tl.sy + sz - 8.5);
        }
      }
    }

    const drawnLabelBoxes = [];
    const overlapsBox = (x, y, w, h) => drawnLabelBoxes.some((b) => !(x + w < b.x || x > b.x + b.w || y + h < b.y || y > b.y + b.h));

    // 3. S-BEAM continuous primary beams (S-101 Framing sheet only!)
    if (showBeams) {
      for (const b of struct.beams) {
        const p1 = w2s(b.x1, b.y1), p2 = w2s(b.x2, b.y2);
        const long = b.spanM > 5.0;
        const bw = Math.max(4, b.bMm * sc);
        ctx.strokeStyle = long ? '#e5a95a' : '#6ca2cc';
        ctx.lineWidth = bw;
        ctx.lineCap = 'butt';
        ctx.beginPath(); ctx.moveTo(p1.sx, p1.sy); ctx.lineTo(p2.sx, p2.sy); ctx.stroke();

        // Crisp dark inner centerline like AutoCAD double-line beam drafting
        ctx.strokeStyle = light ? '#f4f0ec' : '#141315';
        ctx.lineWidth = Math.max(1, bw - 3.2);
        ctx.beginPath(); ctx.moveTo(p1.sx, p1.sy); ctx.lineTo(p2.sx, p2.sy); ctx.stroke();

        if (b.spanMm * sc > 88) {
          const mx = (p1.sx + p2.sx) * 0.5, my = (p1.sy + p2.sy) * 0.5;
          const horiz = Math.abs(p2.sx - p1.sx) >= Math.abs(p2.sy - p1.sy);
          const lx = horiz ? mx : mx + 16;
          const ly = horiz ? my - 11 : my;
          ctx.font = '600 7.5px "IBM Plex Mono", monospace';
          const lbl = `${b.mark} ${b.bMm}×${b.dMm}`;
          const tw = ctx.measureText(lbl).width + 6;
          const th = 12;
          if (!overlapsBox(lx - tw / 2, ly - th / 2, tw, th)) {
            drawnLabelBoxes.push({ x: lx - tw / 2, y: ly - th / 2, w: tw, h: th });
            ctx.fillStyle = light ? 'rgba(248,244,240,0.94)' : 'rgba(20,19,21,0.94)';
            ctx.fillRect(lx - tw / 2, ly - th / 2, tw, th);
            ctx.fillStyle = long ? '#f2cf7e' : '#a8cce8';
            ctx.fillText(lbl, lx, ly + 0.5);
          }
        }
      }
    }

    // 4. S-COLS solid hatched RCC pillars (compact non-colliding badges!)
    for (const c of struct.columns) {
      const p = w2s(c.x, c.y);
      const pw = Math.max(11, c.bMm * sc);
      const pd = Math.max(11, c.dMm * sc);
      ctx.fillStyle = c.ok ? '#a3556a' : '#d6525e';
      ctx.strokeStyle = light ? '#1a1719' : '#f2ece9';
      ctx.lineWidth = 1.4;
      ctx.fillRect(p.sx - pw / 2, p.sy - pd / 2, pw, pd);
      ctx.strokeRect(p.sx - pw / 2, p.sy - pd / 2, pw, pd);
      ctx.strokeStyle = 'rgba(255,255,255,0.48)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(p.sx - pw / 2, p.sy - pd / 2); ctx.lineTo(p.sx + pw / 2, p.sy + pd / 2);
      ctx.moveTo(p.sx + pw / 2, p.sy - pd / 2); ctx.lineTo(p.sx - pw / 2, p.sy + pd / 2);
      ctx.stroke();

      // Compact mark badge (C1) — add kN only if space permits without overlapping neighbors
      ctx.font = '600 7.5px "IBM Plex Mono", monospace';
      const fullTag = showBeams ? `${c.mark} · ${Math.round(c.factoredKN)}kN` : c.mark;
      const shortTag = c.mark;
      const candidates = [fullTag, shortTag];
      for (const tag of candidates) {
        const tw = ctx.measureText(tag).width + 6;
        const th = 12;
        const bx = p.sx - tw / 2;
        const by = p.sy - pd / 2 - th - 3;
        if (!overlapsBox(bx, by, tw, th)) {
          drawnLabelBoxes.push({ x: bx, y: by, w: tw, h: th });
          ctx.fillStyle = light ? '#262124' : '#211e20';
          ctx.fillRect(bx, by, tw, th);
          ctx.fillStyle = c.ok ? '#eee8e5' : '#ff9ca3';
          ctx.fillText(tag, p.sx, by + th * 0.5 + 0.5);
          break;
        }
      }
    }

    // 5. Floating upper-floor support alert diamonds (multi-floor vertical continuity check!)
    if (Array.isArray(struct.floatingColumns) && struct.floatingColumns.length) {
      for (const fc of struct.floatingColumns) {
        const p = w2s(fc.x, fc.y);
        ctx.fillStyle = 'rgba(224,82,94,0.28)';
        ctx.strokeStyle = '#ff6b78';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(p.sx, p.sy - 9); ctx.lineTo(p.sx + 9, p.sy);
        ctx.lineTo(p.sx, p.sy + 9); ctx.lineTo(p.sx - 9, p.sy);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Render structural columns & overhead beams directly in 3D Orbit!
  function drawStructural3D(ctx, proj, b, ceilingMm, struct) {
    if (!struct || !struct.columns.length) return;
    const chM = ceilingMm * 0.001;
    ctx.save();
    // Footing pads on z = -0.05
    for (const f of struct.footings) {
      const h = f.sideMm * 0.0005;
      const cx = (f.x - b.cx) * 0.001, cy = (b.cy - f.y) * 0.001;
      const p0 = proj(cx - h, cy - h, 0), p1 = proj(cx + h, cy - h, 0), p2 = proj(cx + h, cy + h, 0), p3 = proj(cx - h, cy + h, 0);
      ctx.strokeStyle = f.overlap ? 'rgba(224,108,117,0.85)' : 'rgba(232,202,138,0.42)';
      ctx.lineWidth = 1.1; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(p0.sx, p0.sy); ctx.lineTo(p1.sx, p1.sy); ctx.lineTo(p2.sx, p2.sy); ctx.lineTo(p3.sx, p3.sy); ctx.closePath(); ctx.stroke();
    }
    ctx.setLineDash([]);
    // RCC Columns (vertical solid shafts)
    for (const c of struct.columns) {
      const cx = (c.x - b.cx) * 0.001, cy = (b.cy - c.y) * 0.001;
      const pBot = proj(cx, cy, 0), pTop = proj(cx, cy, chM);
      ctx.strokeStyle = c.ok ? '#c77a8f' : '#e05a67';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(pBot.sx, pBot.sy); ctx.lineTo(pTop.sx, pTop.sy); ctx.stroke();
    }
    // Overhead RCC Beams connecting columns at ceiling level
    for (const bm of struct.beams) {
      const p1 = proj((bm.x1 - b.cx) * 0.001, (b.cy - bm.y1) * 0.001, chM);
      const p2 = proj((bm.x2 - b.cx) * 0.001, (b.cy - bm.y2) * 0.001, chM);
      ctx.strokeStyle = bm.spanM > 5 ? '#f2cf7e' : '#82aed2';
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(p1.sx, p1.sy); ctx.lineTo(p2.sx, p2.sy); ctx.stroke();
    }
    ctx.restore();
  }

  const api = {
    WALL_MATERIALS, CONCRETE_GRADES, DESIGN_CODES,
    analyzeStructure, drawStructural2D, drawStructural3D
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EXTRUDE_STRUCT = api;
})(typeof window !== 'undefined' ? window : globalThis);
