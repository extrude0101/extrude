/* ==========================================================================
   EXTRUDE — Pure-Math CAD Topology Kernel (Zero DOM dependencies)
   Provides:
   1. Planar Graph + Half-Edge Auto-Room Extraction (area, perimeter, volume, WWR)
   2. Wall Junction Analysis (END, L-CORNER, T-JUNCTION, X-CROSS)
   3. Real Object Snaps / OSNAP (END, INT, MID, PERP, NEAR)
   4. Dynamic CAD Input Parser (@dx,dy | len<deg | exact length)
   5. Physical HVAC Ventilation Metrics (Q m³/s, L/s, ACH, mean turnover s)
   ========================================================================== */
(function (root) {
  'use strict';

  const EPS = 1e-6;
  const UNIT_TO_MM = { mm: 1, cm: 10, m: 1000, ft: 304.8, ftin: 304.8 };

  function segIntersect(a1, a2, b1, b2) {
    const dx1 = a2.x - a1.x, dy1 = a2.y - a1.y;
    const dx2 = b2.x - b1.x, dy2 = b2.y - b1.y;
    const det = dx1 * dy2 - dy1 * dx2;
    if (Math.abs(det) < EPS) return null;
    const t = ((b1.x - a1.x) * dy2 - (b1.y - a1.y) * dx2) / det;
    const u = ((b1.x - a1.x) * dy1 - (b1.y - a1.y) * dx1) / det;
    if (t >= -1e-4 && t <= 1 + 1e-4 && u >= -1e-4 && u <= 1 + 1e-4) {
      return {
        t: Math.max(0, Math.min(1, t)),
        u: Math.max(0, Math.min(1, u)),
        x: a1.x + t * dx1,
        y: a1.y + t * dy1
      };
    }
    return null;
  }

  function pointOnSeg(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < EPS) return { t: 0, dist: Math.hypot(p.x - a.x, p.y - a.y), x: a.x, y: a.y };
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
    const x = a.x + t * dx, y = a.y + t * dy;
    return { t, dist: Math.hypot(p.x - x, p.y - y), x, y };
  }

  function polygonSignedArea(poly) {
    let s = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      s += a.x * b.y - b.x * a.y;
    }
    return s * 0.5;
  }

  function polygonCentroid(poly) {
    let cx = 0, cy = 0, a2 = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const f = p.x * q.y - q.x * p.y;
      cx += (p.x + q.x) * f;
      cy += (p.y + q.y) * f;
      a2 += f;
    }
    if (Math.abs(a2) < EPS) {
      const sx = poly.reduce((m, p) => m + p.x, 0) / Math.max(1, poly.length);
      const sy = poly.reduce((m, p) => m + p.y, 0) / Math.max(1, poly.length);
      return { x: sx, y: sy };
    }
    return { x: cx / (3 * a2), y: cy / (3 * a2) };
  }

  function pointInPolygon(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const hit = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi + EPS) + xi);
      if (hit) inside = !inside;
    }
    return inside;
  }

  /* ------------------------------------------------------------------------
     1. Planar Graph + Half-Edge Auto-Room Extraction
     ------------------------------------------------------------------------ */
  function extractTopology(walls = [], openings = [], ceilingHeightMm = 2700, snapTol = 50) {
    if (!walls.length) {
      return { vertices: [], edges: [], joints: [], rooms: [], totalAreaSqm: 0, totalVolumeM3: 0, avgWwrPct: 0 };
    }

    // Collect split parameter lists per wall for T-junctions & X-intersections
    const splits = walls.map(() => [0, 1]);
    for (let i = 0; i < walls.length; i++) {
      const wi = walls[i];
      const a1 = { x: wi.x1, y: wi.y1 }, a2 = { x: wi.x2, y: wi.y2 };
      for (let j = i + 1; j < walls.length; j++) {
        const wj = walls[j];
        const b1 = { x: wj.x1, y: wj.y1 }, b2 = { x: wj.x2, y: wj.y2 };
        const ix = segIntersect(a1, a2, b1, b2);
        if (ix) {
          if (ix.t > 0.01 && ix.t < 0.99) splits[i].push(ix.t);
          if (ix.u > 0.01 && ix.u < 0.99) splits[j].push(ix.u);
        }
        // T-junction proximity snap (endpoint of one wall resting near interior of another)
        const checkT = (pt, wIdx, s1, s2) => {
          const hit = pointOnSeg(pt, s1, s2);
          if (hit.dist <= snapTol && hit.t > 0.01 && hit.t < 0.99) {
            splits[wIdx].push(hit.t);
          }
        };
        checkT(a1, j, b1, b2);
        checkT(a2, j, b1, b2);
        checkT(b1, i, a1, a2);
        checkT(b2, i, a1, a2);
      }
    }

    // Canonical vertex clustering
    const vertices = [];
    function getOrCreateVertex(x, y) {
      for (let i = 0; i < vertices.length; i++) {
        if (Math.hypot(vertices[i].x - x, vertices[i].y - y) <= snapTol) {
          return i;
        }
      }
      vertices.push({ id: vertices.length, x: Math.round(x), y: Math.round(y), adj: [] });
      return vertices.length - 1;
    }

    // Build deduplicated planar undirected edges
    const edgeKeySet = new Set();
    const edges = [];
    walls.forEach((w, wi) => {
      const ts = splits[wi].sort((a, b) => a - b);
      const uniqueTs = [];
      for (const t of ts) {
        if (!uniqueTs.length || t - uniqueTs[uniqueTs.length - 1] > 0.01) uniqueTs.push(t);
      }
      for (let k = 0; k < uniqueTs.length - 1; k++) {
        const t0 = uniqueTs[k], t1 = uniqueTs[k + 1];
        const x1 = w.x1 + (w.x2 - w.x1) * t0;
        const y1 = w.y1 + (w.y2 - w.y1) * t0;
        const x2 = w.x1 + (w.x2 - w.x1) * t1;
        const y2 = w.y1 + (w.y2 - w.y1) * t1;
        if (Math.hypot(x2 - x1, y2 - y1) < snapTol * 0.8) continue;
        const u = getOrCreateVertex(x1, y1);
        const v = getOrCreateVertex(x2, y2);
        if (u === v) continue;
        const key = u < v ? `${u}:${v}` : `${v}:${u}`;
        if (edgeKeySet.has(key)) continue;
        edgeKeySet.add(key);
        const edgeIdx = edges.length;
        edges.push({
          id: edgeIdx, u, v, wallId: w.id, t: w.t || 160,
          isExterior: Boolean(w.isExterior), loadBearing: Boolean(w.loadBearing),
          len: Math.hypot(vertices[v].x - vertices[u].x, vertices[v].y - vertices[u].y)
        });
      }
    });

    // Build directed half-edges sorted CCW around each vertex
    const halfEdges = [];
    edges.forEach((e) => {
      const h0 = halfEdges.length;
      const h1 = h0 + 1;
      const a = vertices[e.u], b = vertices[e.v];
      halfEdges.push({ id: h0, from: e.u, to: e.v, twin: h1, edgeId: e.id, ang: Math.atan2(b.y - a.y, b.x - a.x) });
      halfEdges.push({ id: h1, from: e.v, to: e.u, twin: h0, edgeId: e.id, ang: Math.atan2(a.y - b.y, a.x - b.x) });
      a.adj.push(h0);
      b.adj.push(h1);
    });

    vertices.forEach((v) => {
      v.adj.sort((hA, hB) => halfEdges[hA].ang - halfEdges[hB].ang);
    });

    // Classify joints (END / CORNER / T / X)
    const joints = vertices.map((v) => {
      const deg = v.adj.length;
      let kind = 'end';
      if (deg === 2) kind = 'corner';
      else if (deg === 3) kind = 't';
      else if (deg >= 4) kind = 'x';
      return { x: v.x, y: v.y, degree: deg, kind };
    });

    // Trace minimal faces using half-edge next rule (rightmost turn => CCW interior loops)
    const visited = new Uint8Array(halfEdges.length);
    const rawFaces = [];
    for (let h = 0; h < halfEdges.length; h++) {
      if (visited[h]) continue;
      const cycleVerts = [];
      const cycleEdges = new Set();
      let cur = h;
      let guard = 0;
      while (!visited[cur] && guard++ < 256) {
        visited[cur] = 1;
        const he = halfEdges[cur];
        cycleVerts.push({ x: vertices[he.from].x, y: vertices[he.from].y });
        cycleEdges.add(he.edgeId);
        // At destination vertex, find twin index in sorted outgoing list and pick previous
        const dst = vertices[he.to];
        if (!dst.adj.length) break;
        const twinPos = dst.adj.indexOf(he.twin);
        if (twinPos < 0) break;
        cur = dst.adj[(twinPos - 1 + dst.adj.length) % dst.adj.length];
      }
      if (cycleVerts.length >= 3 && cur === h) {
        const signed = polygonSignedArea(cycleVerts);
        rawFaces.push({ poly: cycleVerts, signedArea: signed, edgeIds: [...cycleEdges] });
      }
    }

    // In Y-down coordinates, interior minimal faces have POSITIVE signed area
    // and the unbounded outer face has the largest NEGATIVE signed area (or vice-versa).
    // Determine dominant sign of smaller faces robustly.
    const posFaces = rawFaces.filter((f) => f.signedArea > 500000); // > 0.5 m²
    const negFaces = rawFaces.filter((f) => f.signedArea < -500000);
    // The unbounded outer face always has the single largest |area|
    const allSig = rawFaces.filter((f) => Math.abs(f.signedArea) > 500000);
    let maxAbs = 0, outerSign = 0;
    for (const f of allSig) {
      if (Math.abs(f.signedArea) > maxAbs) { maxAbs = Math.abs(f.signedArea); outerSign = Math.sign(f.signedArea); }
    }
    const interior = (outerSign < 0 ? posFaces : negFaces);

    // Map openings onto parent wall ids
    const wallOpenings = {};
    for (const op of openings || []) {
      if (!wallOpenings[op.wallId]) wallOpenings[op.wallId] = [];
      wallOpenings[op.wallId].push(op);
    }

    const chM = (ceilingHeightMm || 2700) * 0.001;
    const rooms = interior.map((f, idx) => {
      const areaSqm = Math.abs(f.signedArea) / 1e6;
      let perimMm = 0;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (let i = 0; i < f.poly.length; i++) {
        const a = f.poly[i], b = f.poly[(i + 1) % f.poly.length];
        perimMm += Math.hypot(b.x - a.x, b.y - a.y);
        if (a.x < minX) minX = a.x; if (a.x > maxX) maxX = a.x;
        if (a.y < minY) minY = a.y; if (a.y > maxY) maxY = a.y;
      }
      // Compute glazing area & WWR for this room's boundary edges
      const usedOps = new Set();
      let glazingAreaSqm = 0;
      let extWallLenMm = 0;
      for (const eid of f.edgeIds) {
        const e = edges[eid];
        if (e.isExterior) extWallLenMm += e.len;
        const ops = wallOpenings[e.wallId] || [];
        for (const op of ops) {
          if (op.type !== 'window' || usedOps.has(op.id)) continue;
          const parent = walls.find((w) => w.id === e.wallId);
          if (!parent) continue;
          const ox = parent.x1 + (parent.x2 - parent.x1) * op.tPos;
          const oy = parent.y1 + (parent.y2 - parent.y1) * op.tPos;
          const hit = pointOnSeg({ x: ox, y: oy }, vertices[e.u], vertices[e.v]);
          if (hit.dist <= snapTol + 80) {
            usedOps.add(op.id);
            glazingAreaSqm += ((op.width || 1200) * (op.height || 1400)) / 1e6;
          }
        }
      }
      const perimM = perimMm / 1000;
      const grossWallAreaSqm = Math.max(0.1, (extWallLenMm > 0 ? extWallLenMm / 1000 : perimM) * chM);
      const wwrPct = Math.min(100, (glazingAreaSqm / grossWallAreaSqm) * 100);
      const c = polygonCentroid(f.poly);
      return {
        id: `auto-rm-${idx + 1}`,
        poly: f.poly,
        centroid: c,
        bbox: { x: minX, y: minY, w: maxX - minX, h: maxY - minY },
        areaSqm,
        perimeterM: perimM,
        volumeM3: areaSqm * chM,
        glazingAreaSqm,
        wwrPct
      };
    }).sort((a, b) => b.areaSqm - a.areaSqm);

    const totalAreaSqm = rooms.reduce((s, r) => s + r.areaSqm, 0);
    const totalVolumeM3 = rooms.reduce((s, r) => s + r.volumeM3, 0);
    const totalGlaze = rooms.reduce((s, r) => s + r.glazingAreaSqm, 0);
    const avgWwrPct = rooms.length
      ? rooms.reduce((s, r) => s + r.wwrPct * r.areaSqm, 0) / Math.max(0.01, totalAreaSqm)
      : 0;

    return { vertices, edges, joints, rooms, totalAreaSqm, totalVolumeM3, totalGlazeSqm: totalGlaze, avgWwrPct };
  }

  /* ------------------------------------------------------------------------
     2. Real Object Snaps (OSNAP): END -> INT -> MID -> PERP -> NEAR
     ------------------------------------------------------------------------ */
  function findOsnap(wx, wy, walls = [], tolMm = 260, basePt = null) {
    let best = null;

    // Priority 1: END
    let dEnd = tolMm;
    for (const w of walls) {
      for (const [ex, ey] of [[w.x1, w.y1], [w.x2, w.y2]]) {
        const d = Math.hypot(wx - ex, wy - ey);
        if (d < dEnd) { dEnd = d; best = { x: ex, y: ey, type: 'end', label: 'END', dist: d }; }
      }
    }
    if (best) return best;

    // Priority 2: INT (wall intersections)
    let dInt = tolMm * 0.9;
    for (let i = 0; i < walls.length; i++) {
      const wi = walls[i];
      for (let j = i + 1; j < walls.length; j++) {
        const wj = walls[j];
        const ix = segIntersect({ x: wi.x1, y: wi.y1 }, { x: wi.x2, y: wi.y2 }, { x: wj.x1, y: wj.y1 }, { x: wj.x2, y: wj.y2 });
        if (!ix) continue;
        const d = Math.hypot(wx - ix.x, wy - ix.y);
        if (d < dInt) { dInt = d; best = { x: Math.round(ix.x), y: Math.round(ix.y), type: 'int', label: 'INT', dist: d }; }
      }
    }
    if (best) return best;

    // Priority 3: MID (wall midpoint)
    let dMid = tolMm * 0.78;
    for (const w of walls) {
      const mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2;
      const d = Math.hypot(wx - mx, wy - my);
      if (d < dMid) { dMid = d; best = { x: Math.round(mx), y: Math.round(my), type: 'mid', label: 'MID', dist: d }; }
    }
    if (best) return best;

    // Priority 4: PERP (perpendicular foot from active wallStart)
    if (basePt) {
      let dPerp = tolMm * 0.85;
      for (const w of walls) {
        const hit = pointOnSeg(basePt, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
        if (hit.t <= 0.02 || hit.t >= 0.98) continue;
        const dCursor = Math.hypot(wx - hit.x, wy - hit.y);
        if (dCursor < dPerp) { dPerp = dCursor; best = { x: Math.round(hit.x), y: Math.round(hit.y), type: 'perp', label: 'PERP', dist: dCursor }; }
      }
      if (best) return best;
    }

    // Priority 5: NEAR (on wall centerline)
    let dNear = tolMm * 0.55;
    for (const w of walls) {
      const hit = pointOnSeg({ x: wx, y: wy }, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
      if (hit.dist < dNear) { dNear = hit.dist; best = { x: Math.round(hit.x), y: Math.round(hit.y), type: 'near', label: 'NEAR', dist: hit.dist }; }
    }
    return best;
  }

  /* ------------------------------------------------------------------------
     3. Dynamic CAD Input Parser (@dx,dy | len<deg | exact len)
     ------------------------------------------------------------------------ */
  function parseCadInput(rawText, unit = 'mm') {
    const s = String(rawText || '').trim();
    if (!s) return null;
    const scale = UNIT_TO_MM[unit] || 1;

    // Relative Cartesian: @dx,dy
    let m = s.match(/^@\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (m) {
      return { kind: 'rel', dx: Number(m[1]) * scale, dy: Number(m[2]) * scale };
    }
    // Polar: length<angle° (optional leading @)
    m = s.match(/^@?\s*(\d+(?:\.\d+)?)\s*<\s*(-?\d+(?:\.\d+)?)$/);
    if (m) {
      return { kind: 'polar', len: Number(m[1]) * scale, deg: Number(m[2]) };
    }
    // Plain length
    m = s.match(/^(\d+(?:\.\d+)?)$/);
    if (m) {
      return { kind: 'len', len: Number(m[1]) * scale };
    }
    return null;
  }

  /* ------------------------------------------------------------------------
     4. Real Physical HVAC Metrics from Live 3D LBM Velocity Field
     ------------------------------------------------------------------------ */
  function computeVentilationMetrics(solver3d, roomVolumeM3, plan = null) {
    if (!solver3d || !solver3d.bounds) return null;
    const { nx, ny, nz, bc, speed, solid, bounds } = solver3d;

    let inletCells = 0, inletSpeedSumMs = 0;
    let outletCells = 0, outletSpeedSumMs = 0;
    const n = nx * ny * nz;
    for (let i = 0; i < n; i++) {
      if (solid[i]) continue;
      if (bc[i] === 1) {
        inletCells++;
        inletSpeedSumMs += solver3d.toMetersPerSec(speed[i]);
      } else if (bc[i] === 2) {
        outletCells++;
        outletSpeedSumMs += solver3d.toMetersPerSec(speed[i]);
      }
    }

    // Real orifice/window discharge equation: Q = Cd * A_eff * u_mean
    // (Cd = 0.61 standard sharp-edged architectural opening discharge coeff.)
    const Cd = 0.61;
    let effOpenAreaM2 = 0;
    if (plan && Array.isArray(plan.openings)) {
      const extOps = plan.openings.filter((o) => o.type === 'window' || o.isExterior);
      const areaSum = extOps.reduce((s, o) => s + ((o.width || 1200) * (o.height || 1400)) / 1e6, 0);
      // Natural cross-ventilation bottleneck ≈ half of total exterior opening area (windward side)
      effOpenAreaM2 = areaSum * 0.5;
    }
    if (effOpenAreaM2 < 0.2) {
      const dyM = (bounds.h / ny) * 0.001;
      const dzM = ((solver3d.ceilingMm || 2700) / nz) * 0.001;
      effOpenAreaM2 = Math.max(0.4, Math.min(inletCells, 8) * dyM * dzM * 0.5);
    }

    const uInMean = inletCells ? inletSpeedSumMs / inletCells : 0;
    const uOutMean = outletCells ? outletSpeedSumMs / outletCells : uInMean;
    const uEff = (uInMean + uOutMean) * 0.5;
    // Assume operable window fraction = 0.45 (casement/sliding partial open)
    const operableFraction = 0.45;
    const flowM3s = Cd * (effOpenAreaM2 * operableFraction) * uEff;
    const flowLps = flowM3s * 1000;
    const vol = Math.max(10, roomVolumeM3 || ((bounds.w * bounds.h * 2700) / 1e9));
    const ach = (flowM3s * 3600) / vol;
    const turnoverSec = flowM3s > 0.005 ? vol / flowM3s : 0;

    return {
      flowM3s,
      flowLps,
      ach,
      turnoverSec,
      roomVolumeM3: vol,
      effOpenAreaM2,
      inletCells,
      outletCells
    };
  }

  /* ------------------------------------------------------------------------
     5. Crisp AutoCAD-style OSNAP Vector Glyph Renderer
     ------------------------------------------------------------------------ */
  function drawOsnapMarker(ctx, sx, sy, snap, light = false) {
    if (!snap) return;
    const col = light ? '#8d465a' : '#d89aa8';
    ctx.save();
    ctx.translate(sx, sy);
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.8;
    ctx.fillStyle = light ? 'rgba(255,255,255,0.85)' : 'rgba(20,19,21,0.85)';

    if (snap.type === 'end') {
      ctx.fillRect(-5, -5, 10, 10);
      ctx.strokeRect(-5, -5, 10, 10);
    } else if (snap.type === 'mid') {
      ctx.beginPath();
      ctx.moveTo(0, -6); ctx.lineTo(6, 5); ctx.lineTo(-6, 5); ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else if (snap.type === 'int') {
      ctx.beginPath();
      ctx.moveTo(-5, -5); ctx.lineTo(5, 5);
      ctx.moveTo(5, -5); ctx.lineTo(-5, 5);
      ctx.stroke();
    } else if (snap.type === 'perp') {
      ctx.beginPath();
      ctx.moveTo(-5, -5); ctx.lineTo(-5, 5); ctx.lineTo(5, 5);
      ctx.moveTo(-5, 0); ctx.lineTo(0, 0); ctx.lineTo(0, 5);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(-5, -5); ctx.lineTo(5, -5); ctx.lineTo(-5, 5); ctx.lineTo(5, 5); ctx.closePath();
      ctx.stroke();
    }

    ctx.font = '600 8px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const label = snap.label || snap.type.toUpperCase();
    const tw = ctx.measureText(label).width + 6;
    ctx.fillStyle = light ? '#262124' : '#211e20';
    ctx.fillRect(9, -7, tw, 13);
    ctx.fillStyle = col;
    ctx.fillText(label, 12, 0);
    ctx.restore();
  }

  const api = {
    extractTopology,
    findOsnap,
    parseCadInput,
    computeVentilationMetrics,
    drawOsnapMarker,
    pointInPolygon,
    polygonSignedArea
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.EXTRUDE_CAD = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
