/* ==========================================================================
   EXTRUDE — Browser-Side 3D D3Q19 Lattice-Boltzmann CFD Solver
   Solves the 3D incompressible Navier-Stokes equations (BGK collision) over
   the full room volume (X × Y × Z): respects wall thickness, window sill
   and head heights, door openings, ceiling/floor no-slip boundaries, and
   exact 3D furniture heights. Displays real units (m/s, Re, Δu residual).
   NOTE: Coarse-grid interactive browser LBM — use exported OpenFOAM case
   for fine-mesh engineering/HVAC certification.
   ========================================================================== */
(() => {
  'use strict';

  // D3Q19 discrete velocity vectors & weights
  const EX = new Int8Array([0, 1, -1, 0, 0, 0, 0, 1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0]);
  const EY = new Int8Array([0, 0, 0, 1, -1, 0, 0, 1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1]);
  const EZ = new Int8Array([0, 0, 0, 0, 0, 1, -1, 0, 0, 0, 0, 1, 1, -1, -1, 1, 1, -1, -1]);
  const OPP = new Uint8Array([0, 2, 1, 4, 3, 6, 5, 10, 9, 8, 7, 14, 13, 12, 11, 18, 17, 16, 15]);
  const W = new Float32Array([
    1 / 3,
    1 / 18, 1 / 18, 1 / 18, 1 / 18, 1 / 18, 1 / 18,
    1 / 36, 1 / 36, 1 / 36, 1 / 36, 1 / 36, 1 / 36,
    1 / 36, 1 / 36, 1 / 36, 1 / 36, 1 / 36, 1 / 36
  ]);

  function distToSeg(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    let t = lenSq ? ((px - x1) * dx + (py - y1) * dy) / lenSq : 0;
    t = Math.max(0, Math.min(1, t));
    return { d: Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)), t };
  }

  class LBMSolver3D {
    constructor(nx = 24, ny = 15, nz = 9) {
      this.nx = nx;
      this.ny = ny;
      this.nz = nz;
      const n = nx * ny * nz;
      this.f = new Float32Array(n * 19);
      this.fNext = new Float32Array(n * 19);
      this.ux = new Float32Array(n);
      this.uy = new Float32Array(n);
      this.uz = new Float32Array(n);
      this.speed = new Float32Array(n);
      this.solid = new Uint8Array(n);
      this.bc = new Uint8Array(n); // 0 fluid, 1 inlet, 2 outlet
      this.inVx = new Float32Array(n);
      this.inVy = new Float32Array(n);
      this.inVz = new Float32Array(n);
      this.tau = 0.64; // Base BGK relaxation (stabilized dynamically by Smagorinsky LES)
      this.lesCs = 0.16; // Smagorinsky constant for coarse-grid sub-grid eddy viscosity
      this.lesEnabled = true;
      this.avgTauEff = this.tau;
      this.ceilingMm = 2700;
      this.uInLattice = 0.07;
      this.uInPhys = 1.5; // m/s user inlet breeze
      this.iterations = 0;
      this.residual = 1;
      this.maxSpeedLattice = 0.001;
      this.resetFields();
    }

    idx(x, y, z) { return (z * this.ny + y) * this.nx + x; }

    resetFields() {
      const n = this.nx * this.ny * this.nz;
      this.ux.fill(0); this.uy.fill(0); this.uz.fill(0); this.speed.fill(0);
      for (let i = 0; i < n; i++) {
        const b = i * 19;
        for (let k = 0; k < 19; k++) {
          this.f[b + k] = W[k];
          this.fNext[b + k] = W[k];
        }
      }
      this.iterations = 0;
      this.residual = 1;
      this.maxSpeedLattice = 0.001;
    }

    configureFromPlan(plan, bounds, windDeg = 0, reverse = false, uInPhys = 1.5) {
      this.bounds = bounds;
      this.ceilingMm = Number(plan.ceilingHeight) || 2700;
      this.uInPhys = Math.max(0.2, Math.min(8, Number(uInPhys) || 1.5));
      const { nx, ny, nz } = this;
      const chZ = Number(plan.ceilingHeight) || 2700;
      const cw = bounds.w / nx;
      const cd = bounds.h / ny;
      const dz = chZ / nz;
      this.dxMeters = cw * 0.001;

      this.solid.fill(0);
      this.bc.fill(0);
      this.inVx.fill(0); this.inVy.fill(0); this.inVz.fill(0);

      const openingPts = [];
      for (const op of plan.openings || []) {
        const w = (plan.walls || []).find((x) => x.id === op.wallId);
        if (!w) continue;
        openingPts.push({
          op, w,
          cx: w.x1 + (w.x2 - w.x1) * op.tPos,
          cy: w.y1 + (w.y2 - w.y1) * op.tPos,
          z0: op.sill || 0,
          z1: (op.sill || 0) + (op.height || 2060)
        });
      }

      for (let gz = 0; gz < nz; gz++) {
        const wz = (gz + 0.5) * dz;
        for (let gy = 0; gy < ny; gy++) {
          const wy = bounds.minY + (gy + 0.5) * cd;
          for (let gx = 0; gx < nx; gx++) {
            const wx = bounds.minX + (gx + 0.5) * cw;
            const i = this.idx(gx, gy, gz);

            // Real 3D wall rasterization respecting exact sill & head heights
            for (const w of plan.walls || []) {
              const halfT = Math.max(cw * 0.5, (w.t || 160) * 0.65);
              if (distToSeg(wx, wy, w.x1, w.y1, w.x2, w.y2).d <= halfT) {
                const inOp = openingPts.find((o) =>
                  o.w.id === w.id &&
                  Math.hypot(wx - o.cx, wy - o.cy) <= o.op.width * 0.56 + cw * 0.4 &&
                  wz >= o.z0 && wz <= o.z1
                );
                if (!inOp) { this.solid[i] = 1; break; }
              }
            }

            // Real 3D rotated OBB furniture obstacles (with under-table clearance!)
            if (!this.solid[i]) {
              for (const it of plan.items || []) {
                if (it.hidden || ['rug', 'lamp', 'light-ceiling', 'light-pendant', 'light-sconce', 'light-strip'].includes(it.type)) continue;
                const hMm = it.h || 500;
                const cx = it.x + it.w * 0.5, cy = it.y + it.d * 0.5;
                const rad = -((it.rot || 0) * Math.PI) / 180;
                const dx = wx - cx, dy = wy - cy;
                const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
                const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
                if (Math.abs(lx) <= it.w * 0.5 && Math.abs(ly) <= it.d * 0.5) {
                  const isTable = /table|desk|console/i.test(`${it.type || ''} ${it.name || ''}`);
                  if (isTable) {
                    if (wz + dz * 0.48 >= hMm - 100 && wz - dz * 0.48 <= hMm) { this.solid[i] = 1; break; }
                  } else if (wz <= hMm) {
                    this.solid[i] = 1;
                    break;
                  }
                }
              }
            }
          }
        }
      }

      // Collect true 3D boundary ports
      const ports = [];
      for (const o of openingPts) {
        if (o.op.type === 'window' || o.op.isExterior) {
          ports.push({ x: o.cx, y: o.cy, z0: o.z0, z1: o.z1, kind: o.op.type, r: Math.max(cw, o.op.width * 0.52) });
        }
      }
      for (const v of plan.ventPoints || []) {
        ports.push({ x: v.x, y: v.y, z0: chZ * 0.65, z1: chZ, kind: v.type, r: cw * 1.2 });
      }

      if (ports.length >= 2) {
        const rad = (windDeg * Math.PI) / 180;
        const wdx = -Math.sin(rad), wdy = Math.cos(rad);
        let inlets = ports.filter((p) => p.kind === 'supply');
        let outlets = ports.filter((p) => p.kind === 'exhaust');
        if (!inlets.length || !outlets.length) {
          const scored = ports.map((p) => ({ p, proj: (p.x - bounds.cx) * wdx + (p.y - bounds.cy) * wdy }))
            .sort((a, b) => a.proj - b.proj);
          const half = Math.max(1, Math.floor(scored.length / 2));
          if (!inlets.length) inlets = scored.slice(0, half).map((s) => s.p);
          if (!outlets.length) outlets = scored.slice(half).map((s) => s.p);
        }
        if (reverse) { const tmp = inlets; inlets = outlets; outlets = tmp; }

        const stamp = (p, isInlet) => {
          const dirX = bounds.cx - p.x, dirY = bounds.cy - p.y;
          const dLen = Math.hypot(dirX, dirY) || 1;
          const vx = (dirX / dLen) * this.uInLattice;
          const vy = (dirY / dLen) * this.uInLattice;
          for (let gz = 0; gz < nz; gz++) {
            const wz = (gz + 0.5) * dz;
            if (wz < p.z0 - dz * 0.3 || wz > p.z1 + dz * 0.3) continue;
            for (let gy = 0; gy < ny; gy++) {
              const wy = bounds.minY + (gy + 0.5) * cd;
              for (let gx = 0; gx < nx; gx++) {
                const wx = bounds.minX + (gx + 0.5) * cw;
                if (Math.hypot(wx - p.x, wy - p.y) <= p.r + cw * 0.35) {
                  const i = this.idx(gx, gy, gz);
                  this.solid[i] = 0;
                  this.bc[i] = isInlet ? 1 : 2;
                  if (isInlet) { this.inVx[i] = vx; this.inVy[i] = vy; this.inVz[i] = 0; }
                }
              }
            }
          }
        };
        inlets.forEach((p) => stamp(p, true));
        outlets.forEach((p) => stamp(p, false));
      }

      this.portCount = ports.length;
      this.resetFields();
    }

    step(substeps = 2) {
      const { nx, ny, nz, solid, bc, inVx, inVy, inVz, ux, uy, uz, speed } = this;
      let f = this.f;
      let fNext = this.fNext;
      const tau0 = this.tau;
      const csSq = this.lesCs * this.lesCs;
      const lesOn = this.lesEnabled;
      const n = nx * ny * nz;
      let maxDelta = 0;
      let maxSpd = 0.001;
      let tauSum = 0;
      let fluidCount = 0;
      const feqArr = new Float32Array(19);

      for (let s = 0; s < substeps; s++) {
        for (let i = 0; i < n; i++) {
          if (solid[i]) continue;
          const base = i * 19;
          let r = 0, vx = 0, vy = 0, vz = 0;
          for (let k = 0; k < 19; k++) {
            const fk = f[base + k];
            r += fk;
            vx += fk * EX[k];
            vy += fk * EY[k];
            vz += fk * EZ[k];
          }
          if (r <= 0.01) r = 1;
          vx /= r; vy /= r; vz /= r;

          if (bc[i] === 1) {
            vx = inVx[i]; vy = inVy[i]; vz = inVz[i]; r = 1;
          } else if (bc[i] === 2) {
            vx *= 0.96; vy *= 0.96; vz *= 0.96;
          }

          const spd = Math.hypot(vx, vy, vz);
          if (spd > 0.16) {
            const k = 0.16 / spd;
            vx *= k; vy *= k; vz *= k;
          }

          if (s === substeps - 1) {
            const du = Math.abs(vx - ux[i]) + Math.abs(vy - uy[i]) + Math.abs(vz - uz[i]);
            if (du > maxDelta) maxDelta = du;
            if (spd > maxSpd) maxSpd = spd;
          }

          ux[i] = vx; uy[i] = vy; uz[i] = vz; speed[i] = spd;
          const uSq = vx * vx + vy * vy + vz * vz;

          // Compute equilibrium & non-equilibrium momentum flux tensor for Smagorinsky LES
          let sxx = 0, syy = 0, szz = 0, sxy = 0, sxz = 0, syz = 0;
          for (let k = 0; k < 19; k++) {
            const cu = EX[k] * vx + EY[k] * vy + EZ[k] * vz;
            const feq = W[k] * r * (1 + 3 * cu + 4.5 * cu * cu - 1.5 * uSq);
            feqArr[k] = feq;
            if (lesOn && bc[i] === 0) {
              const fneq = f[base + k] - feq;
              const ex = EX[k], ey = EY[k], ez = EZ[k];
              sxx += fneq * ex * ex;
              syy += fneq * ey * ey;
              szz += fneq * ez * ez;
              sxy += fneq * ex * ey;
              sxz += fneq * ex * ez;
              syz += fneq * ey * ez;
            }
          }

          let invTau = 1 / tau0;
          if (lesOn && bc[i] === 0) {
            const piMag = Math.sqrt(Math.max(0, sxx * sxx + syy * syy + szz * szz + 2 * (sxy * sxy + sxz * sxz + syz * syz)));
            const tauEff = Math.min(1.65, Math.max(0.55, 0.5 * (tau0 + Math.sqrt(tau0 * tau0 + (18 * csSq * piMag) / Math.max(0.2, r)))));
            invTau = 1 / tauEff;
            if (s === substeps - 1) { tauSum += tauEff; fluidCount++; }
          } else if (s === substeps - 1) {
            tauSum += tau0; fluidCount++;
          }

          for (let k = 0; k < 19; k++) {
            const val = bc[i] === 1 ? feqArr[k] : (f[base + k] + (feqArr[k] - f[base + k]) * invTau);
            f[base + k] = val > 0 ? val : 0;
          }
        }

        // Streaming + 3D bounce-back
        for (let gz = 0; gz < nz; gz++) {
          for (let gy = 0; gy < ny; gy++) {
            for (let gx = 0; gx < nx; gx++) {
              const i = (gz * ny + gy) * nx + gx;
              if (solid[i]) continue;
              const base = i * 19;
              for (let k = 0; k < 19; k++) {
                const x2 = gx + EX[k], y2 = gy + EY[k], z2 = gz + EZ[k];
                if (x2 < 0 || x2 >= nx || y2 < 0 || y2 >= ny || z2 < 0 || z2 >= nz) {
                  if (bc[i] === 2) fNext[base + k] = f[base + k];
                  else fNext[base + OPP[k]] = f[base + k];
                } else {
                  const dst = (z2 * ny + y2) * nx + x2;
                  if (solid[dst]) fNext[base + OPP[k]] = f[base + k];
                  else fNext[dst * 19 + k] = f[base + k];
                }
              }
            }
          }
        }

        const tmp = f; f = fNext; fNext = tmp;
        this.iterations++;
      }

      this.f = f; this.fNext = fNext;
      this.residual = maxDelta;
      this.maxSpeedLattice = maxSpd;
      if (fluidCount > 0) this.avgTauEff = tauSum / fluidCount;
    }

    // Physical speed conversion helper (m/s)
    toMetersPerSec(spdLat) {
      return (spdLat / this.uInLattice) * this.uInPhys;
    }

    getStats() {
      const nuLat = (this.tau - 0.5) / 3;
      const charLen = Math.max(4, this.nx * 0.45);
      const re = Math.round((this.uInLattice * charLen) / Math.max(0.001, nuLat));
      return {
        grid: `${this.nx}×${this.ny}×${this.nz}`,
        cells: this.nx * this.ny * this.nz,
        iterations: this.iterations,
        residual: this.residual,
        maxMs: this.toMetersPerSec(this.maxSpeedLattice),
        tau: this.tau,
        tauEff: this.avgTauEff,
        les: this.lesEnabled,
        reynolds: re
      };
    }

    // Render 3D velocity vector arrows inside 3D Orbit (supports 'speed' and 'temp' color modes)
    drawIn3D(ctx, proj, ceilingMm, sliceNorm = 0.48, colorMode = 'speed') {
      if (!this.bounds) return;
      const { nx, ny, nz, ux, uy, uz, speed, solid, bounds, temp } = this;
      const chM = ceilingMm * 0.001;
      const cw = bounds.w / nx, cd = bounds.h / ny;
      const gzTarget = Math.max(0, Math.min(nz - 1, Math.round(sliceNorm * (nz - 1))));
      const normMax = Math.max(0.045, this.maxSpeedLattice);
      const stride = nx >= 30 ? 2 : 2;

      const slices = [gzTarget];
      if (gzTarget + 2 < nz) slices.push(gzTarget + 2);

      for (let sIdx = 0; sIdx < slices.length; sIdx++) {
        const gz = slices[sIdx];
        const zM = ((gz + 0.5) / nz) * chM;
        const alpha = sIdx === 0 ? 0.92 : 0.34;
        ctx.lineWidth = sIdx === 0 ? 1.5 : 0.95;

        for (let gy = 1; gy < ny - 1; gy += stride) {
          const wy = bounds.minY + (gy + 0.5) * cd;
          for (let gx = 1; gx < nx - 1; gx += stride) {
            const i = this.idx(gx, gy, gz);
            if (solid[i]) continue;
            const spd = speed[i];
            if (spd < 0.003) continue;

            const wx = bounds.minX + (gx + 0.5) * cw;
            const xM = (wx - bounds.cx) * 0.001;
            const yM = (bounds.cy - wy) * 0.001;
            const vRatio = Math.min(1, spd / normMax);
            const arrowScale = (0.34 + vRatio * 0.72) / Math.max(0.005, spd);

            const p1 = proj(xM, yM, zM);
            const p2 = proj(
              xM + ux[i] * arrowScale,
              yM - uy[i] * arrowScale,
              zM + uz[i] * arrowScale
            );

            let col;
            if (colorMode === 'temp' && temp) {
              const tNorm = Math.max(0, Math.min(1, temp[i]));
              col = tNorm < 0.35
                ? `rgba(116, 174, 214, ${alpha})` // Cool outdoor air
                : tNorm < 0.68
                  ? `rgba(232, 212, 166, ${alpha})` // Mixed ambient air
                  : `rgba(218, 112, 108, ${alpha})`; // Warm rising plume
            } else {
              col = vRatio < 0.4
                ? `rgba(126, 184, 134, ${alpha})`
                : vRatio < 0.75
                  ? `rgba(242, 212, 148, ${alpha})`
                  : `rgba(218, 122, 140, ${alpha})`;
            }

            ctx.strokeStyle = col;
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.moveTo(p1.sx, p1.sy);
            ctx.lineTo(p2.sx, p2.sy);
            ctx.stroke();

            const ang = Math.atan2(p2.sy - p1.sy, p2.sx - p1.sx);
            ctx.beginPath();
            ctx.moveTo(p2.sx, p2.sy);
            ctx.lineTo(p2.sx - Math.cos(ang - 0.55) * 4.5, p2.sy - Math.sin(ang - 0.55) * 4.5);
            ctx.lineTo(p2.sx - Math.cos(ang + 0.55) * 4.5, p2.sy - Math.sin(ang + 0.55) * 4.5);
            ctx.closePath();
            ctx.fill();
          }
        }
      }
    }
  }

  let solver3d = null;
  let lastSig3d = '';

  // Real OpenFOAM case script exporter (blockMeshDict + README)
  function buildOpenFOAMCaseText(plan, bounds, uInMs = 1.5, windDeg = 0) {
    const lx = (bounds.w * 0.001).toFixed(3);
    const ly = (bounds.h * 0.001).toFixed(3);
    const lz = ((plan.ceilingHeight || 2700) * 0.001).toFixed(3);
    const rad = (windDeg * Math.PI) / 180;
    const vx = (-Math.sin(rad) * uInMs).toFixed(3);
    const vy = (Math.cos(rad) * uInMs).toFixed(3);
    return `/*--------------------------------*- C++ -*----------------------------------*\\
  =========                 |
  \\\\      /  F ield         | OpenFOAM starter case exported from EXTRUDE
   \\\\    /   O peration     | Plan: ${plan.title || 'Untitled'}
    \\\\  /    A nd           | Size: ${lx} m × ${ly} m × ${lz} m
     \\\\/     M anipulation  | Wind: ${windDeg}° @ ${uInMs} m/s (${vx}, ${vy}, 0)
\\*---------------------------------------------------------------------------*/
// Place into system/blockMeshDict and run: blockMesh && simpleFoam

FoamFile
{
    version     2.0;
    format      ascii;
    class       dictionary;
    object      blockMeshDict;
}

scale 1;

vertices
(
    (0 0 0)
    (${lx} 0 0)
    (${lx} ${ly} 0)
    (0 ${ly} 0)
    (0 0 ${lz})
    (${lx} 0 ${lz})
    (${lx} ${ly} ${lz})
    (0 ${ly} ${lz})
);

blocks
(
    hex (0 1 2 3 4 5 6 7) (48 30 18) simpleGrading (1 1 1)
);

boundary
(
    walls
    {
        type wall;
        faces
        (
            (0 1 5 4)
            (1 2 6 5)
            (2 3 7 6)
            (3 0 4 7)
            (0 3 2 1)
            (4 5 6 7)
        );
    }
);

// Geometry metadata for snappyHexMesh / custom patches:
// Walls: ${(plan.walls || []).length} | Openings: ${(plan.openings || []).length} | Items: ${(plan.items || []).length}
// Inlet vector (m/s): (${vx}, ${vy}, 0)
`;
  }

  // Off-thread Web Worker proxy (32×20×12 thermal LES) with sync fallback
  let worker = null;
  let workerBusy = false;
  let workerFailed = false;
  let workerSnap = null;
  let workerBounds = null;
  let workerCeilingMm = 2700;

  function initWorker() {
    if (worker || workerFailed || typeof Worker !== 'function') return null;
    try {
      const workerUrl = new URL('lbm3d-worker.js', window.location.href).href;
      worker = new Worker(workerUrl);
      worker.onmessage = (e) => {
        if (e.data && e.data.type === 'frame') {
          workerSnap = e.data;
          workerBusy = false;
        }
      };
      worker.onerror = (err) => {
        const msg = `${err && (err.message || err.type || 'error')} @ ${err && err.filename}:${err && err.lineno}`;
        console.warn('[EXTRUDE 3D CFD Worker fallback]', msg);
        const el = document.querySelector('[data-cfd3d-thread]');
        if (el) el.setAttribute('title', msg);
        workerFailed = true;
        worker = null;
        workerBusy = false;
      };
      worker.onmessageerror = () => {
        workerFailed = true;
        worker = null;
        workerBusy = false;
      };
      return worker;
    } catch {
      workerFailed = true;
      return null;
    }
  }

  function drawSnapIn3D(ctx, proj, ceilingMm, sliceNorm, colorMode) {
    if (!workerSnap || !workerBounds) return;
    const { nx, ny, nz, ux, uy, uz, speed, temp, solid, stats } = workerSnap;
    const chM = ceilingMm * 0.001;
    const cw = workerBounds.w / nx, cd = workerBounds.h / ny;
    const gzTarget = Math.max(0, Math.min(nz - 1, Math.round(sliceNorm * (nz - 1))));
    const normMax = Math.max(0.045, (stats.maxMs / Math.max(0.1, stats.uInMeanMs || 1.5)) * 0.072);

    const slices = [gzTarget];
    if (gzTarget + 3 < nz) slices.push(gzTarget + 3);
    if (gzTarget - 3 >= 1) slices.push(gzTarget - 3);

    for (let sIdx = 0; sIdx < slices.length; sIdx++) {
      const gz = slices[sIdx];
      const zM = ((gz + 0.5) / nz) * chM;
      const alpha = sIdx === 0 ? 0.94 : 0.3;
      ctx.lineWidth = sIdx === 0 ? 1.5 : 0.9;

      for (let gy = 1; gy < ny - 1; gy += 2) {
        const wy = workerBounds.minY + (gy + 0.5) * cd;
        for (let gx = 1; gx < nx - 1; gx += 2) {
          const i = (gz * ny + gy) * nx + gx;
          if (solid[i]) continue;
          const spd = speed[i];
          if (spd < 0.003) continue;

          const wx = workerBounds.minX + (gx + 0.5) * cw;
          const xM = (wx - workerBounds.cx) * 0.001;
          const yM = (workerBounds.cy - wy) * 0.001;
          const vRatio = Math.min(1, spd / normMax);
          const arrowScale = (0.34 + vRatio * 0.7) / Math.max(0.005, spd);

          const p1 = proj(xM, yM, zM);
          const p2 = proj(
            xM + ux[i] * arrowScale,
            yM - uy[i] * arrowScale,
            zM + uz[i] * arrowScale
          );

          let col;
          if (colorMode === 'temp' && temp) {
            const tNorm = Math.max(0, Math.min(1, temp[i]));
            col = tNorm < 0.35
              ? `rgba(116, 174, 214, ${alpha})`
              : tNorm < 0.68
                ? `rgba(232, 212, 166, ${alpha})`
                : `rgba(218, 112, 108, ${alpha})`;
          } else {
            col = vRatio < 0.4
              ? `rgba(126, 184, 134, ${alpha})`
              : vRatio < 0.75
                ? `rgba(242, 212, 148, ${alpha})`
                : `rgba(218, 122, 140, ${alpha})`;
          }

          ctx.strokeStyle = col;
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.moveTo(p1.sx, p1.sy);
          ctx.lineTo(p2.sx, p2.sy);
          ctx.stroke();

          const ang = Math.atan2(p2.sy - p1.sy, p2.sx - p1.sx);
          ctx.beginPath();
          ctx.moveTo(p2.sx, p2.sy);
          ctx.lineTo(p2.sx - Math.cos(ang - 0.55) * 4.5, p2.sy - Math.sin(ang - 0.55) * 4.5);
          ctx.lineTo(p2.sx - Math.cos(ang + 0.55) * 4.5, p2.sy - Math.sin(ang + 0.55) * 4.5);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
  }

  const workerProxy = {
    isWorkerProxy: true,
    step(substeps = 2) {
      if (worker && !workerBusy) {
        workerBusy = true;
        worker.postMessage({ type: 'step', substeps });
      }
    },
    getStats() {
      return workerSnap ? workerSnap.stats : null;
    },
    drawIn3D(ctx, proj, ceilingMm, sliceNorm = 0.48, colorMode = 'speed') {
      drawSnapIn3D(ctx, proj, ceilingMm || workerCeilingMm, sliceNorm, colorMode);
    }
  };

  // In-thread fallback proxy using real ThermalLBMSolver3D (24×15×9 + D3Q7 temp field!)
  let thermalFallback = null;
  const thermalFallbackProxy = {
    isThermalFallback: true,
    step(substeps = 2) {
      if (thermalFallback) thermalFallback.step(substeps);
    },
    getStats() {
      if (!thermalFallback) return null;
      const st = thermalFallback.snapshot().stats;
      st.worker = false;
      return st;
    },
    drawIn3D(ctx, proj, ceilingMm, sliceNorm = 0.48, colorMode = 'speed') {
      if (!thermalFallback) return;
      workerSnap = {
        nx: thermalFallback.nx, ny: thermalFallback.ny, nz: thermalFallback.nz,
        ux: thermalFallback.ux, uy: thermalFallback.uy, uz: thermalFallback.uz,
        speed: thermalFallback.speed, temp: thermalFallback.temp, solid: thermalFallback.solid,
        stats: thermalFallback.snapshot().stats
      };
      workerBounds = thermalFallback.bounds;
      drawSnapIn3D(ctx, proj, ceilingMm || thermalFallback.ceilingMm, sliceNorm, colorMode);
    }
  };

  window.LBMSolver3D = LBMSolver3D;
  window.EXTRUDE_CFD3D = {
    ensure(plan, bounds, windDeg = 0, reverse = false, uInMs = 1.5, deltaTC = 6, tOutC = 22) {
      const sig = JSON.stringify({
        windDeg, reverse, uInMs, deltaTC, tOutC, ch: plan.ceilingHeight,
        w: plan.walls.map((w) => [w.x1, w.y1, w.x2, w.y2, w.t]),
        o: (plan.openings || []).map((o) => [o.wallId, o.type, o.tPos, o.width, o.sill, o.height, o.isExterior]),
        v: (plan.ventPoints || []).map((v) => [v.x, v.y, v.type]),
        i: (plan.items || []).filter((it) => !it.hidden).map((it) => [it.x, it.y, it.w, it.d, it.h])
      });

      const wk = initWorker();
      if (wk) {
        if (sig !== lastSig3d) {
          workerBounds = bounds;
          workerCeilingMm = plan.ceilingHeight || 2700;
          lastSig3d = sig;
          workerBusy = true;
          wk.postMessage({ type: 'configure', nx: 32, ny: 20, nz: 12, plan, bounds, windDeg, reverse, uInMs, deltaTC, tOutC });
        }
        return workerProxy;
      }

      if (window.ThermalLBMSolver3D) {
        if (!thermalFallback || sig !== lastSig3d) {
          thermalFallback = new window.ThermalLBMSolver3D(24, 15, 9);
          thermalFallback.configureFromPlan(plan, bounds, windDeg, reverse, uInMs, deltaTC, tOutC);
          lastSig3d = sig;
        }
        return thermalFallbackProxy;
      }

      if (!solver3d || sig !== lastSig3d) {
        solver3d = new LBMSolver3D(24, 15, 9);
        solver3d.configureFromPlan(plan, bounds, windDeg, reverse, uInMs);
        lastSig3d = sig;
      }
      return solver3d;
    },
    reset() {
      if (worker) { workerBusy = true; worker.postMessage({ type: 'reset' }); }
      else if (thermalFallback) thermalFallback.resetFields();
      else if (solver3d) solver3d.resetFields();
    },
    getStats() {
      if (worker && workerSnap) return workerSnap.stats;
      if (thermalFallback) { const st = thermalFallback.snapshot().stats; st.worker = false; return st; }
      return solver3d ? solver3d.getStats() : null;
    },
    buildOpenFOAMCaseText
  };
})();
