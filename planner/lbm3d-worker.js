/* ==========================================================================
   EXTRUDE — Off-Thread Web Worker for 3D D3Q19 + D3Q7 Thermal LES CFD
   Runs a finer 32×20×12 (7,680-cell) incompressible Navier-Stokes solver
   coupled with a D3Q7 Boussinesq thermal advection-diffusion field so warm
   indoor air physically rises (stack effect) without blocking the UI thread.
   ========================================================================== */
'use strict';

// D3Q19 velocity set (momentum)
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

// D3Q7 velocity set (thermal advection-diffusion scalar T)
const TX = new Int8Array([0, 1, -1, 0, 0, 0, 0]);
const TY = new Int8Array([0, 0, 0, 1, -1, 0, 0]);
const TZ = new Int8Array([0, 0, 0, 0, 0, 1, -1]);
const TOPP = new Uint8Array([0, 2, 1, 4, 3, 6, 5]);
const TW = new Float32Array([1 / 4, 1 / 8, 1 / 8, 1 / 8, 1 / 8, 1 / 8, 1 / 8]);

function distToSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq ? ((px - x1) * dx + (py - y1) * dy) / lenSq : 0;
  t = Math.max(0, Math.min(1, t));
  return { d: Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)), t };
}

class ThermalLBMSolver3D {
  constructor(nx = 32, ny = 20, nz = 12) {
    this.nx = nx;
    this.ny = ny;
    this.nz = nz;
    const n = nx * ny * nz;
    this.f = new Float32Array(n * 19);
    this.fNext = new Float32Array(n * 19);
    this.g = new Float32Array(n * 7);
    this.gNext = new Float32Array(n * 7);
    this.ux = new Float32Array(n);
    this.uy = new Float32Array(n);
    this.uz = new Float32Array(n);
    this.speed = new Float32Array(n);
    this.temp = new Float32Array(n); // Normalized [0 = outdoor, 1 = peak indoor]
    this.solid = new Uint8Array(n);
    this.bc = new Uint8Array(n); // 0 fluid, 1 inlet, 2 outlet
    this.inVx = new Float32Array(n);
    this.inVy = new Float32Array(n);
    this.inVz = new Float32Array(n);
    this.tau = 0.62;
    this.tauT = 0.72; // Thermal diffusivity relaxation (Pr ≈ 0.71 air)
    this.lesCs = 0.16;
    this.buoyancy = 0.0028; // Boussinesq vertical thermal forcing strength (scaled with ΔT)
    this.tOutC = 22;
    this.deltaTC = 6; // Indoor-outdoor ΔT (°C)
    this.uInLattice = 0.072;
    this.uInPhys = 1.5;
    this.ceilingMm = 2700;
    this.iterations = 0;
    this.residual = 1;
    this.maxSpeedLattice = 0.001;
    this.avgTauEff = this.tau;
    this.avgUzTop = 0;
    this.maxTempNorm = 0;
    this.feqBuf = new Float32Array(19);
    this.resetFields();
  }

  idx(x, y, z) { return (z * this.ny + y) * this.nx + x; }

  resetFields() {
    const n = this.nx * this.ny * this.nz;
    this.ux.fill(0); this.uy.fill(0); this.uz.fill(0); this.speed.fill(0);
    // Start interior gently warm (0.55 normalized) so buoyancy activates right away
    for (let i = 0; i < n; i++) {
      const tInit = this.bc[i] === 1 ? 0.0 : (this.solid[i] ? 0.0 : 0.55);
      this.temp[i] = tInit;
      const b = i * 19;
      for (let k = 0; k < 19; k++) {
        this.f[b + k] = W[k];
        this.fNext[b + k] = W[k];
      }
      const tb = i * 7;
      for (let k = 0; k < 7; k++) {
        this.g[tb + k] = TW[k] * tInit;
        this.gNext[tb + k] = TW[k] * tInit;
      }
    }
    this.iterations = 0;
    this.residual = 1;
    this.maxSpeedLattice = 0.001;
    this.maxTempNorm = 0.55;
  }

  configureFromPlan(plan, bounds, windDeg = 0, reverse = false, uInPhys = 1.5, deltaTC = 6, tOutC = 22) {
    this.bounds = bounds;
    this.ceilingMm = Number(plan.ceilingHeight) || 2700;
    this.uInPhys = Math.max(0.2, Math.min(8, Number(uInPhys) || 1.5));
    this.deltaTC = Math.max(0, Math.min(20, Number(deltaTC) ?? 6));
    this.tOutC = Number(tOutC) ?? 22;
    this.buoyancy = 0.00048 * this.deltaTC;

    const { nx, ny, nz } = this;
    const cw = bounds.w / nx;
    const cd = bounds.h / ny;
    const dz = this.ceilingMm / nz;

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

          for (const w of plan.walls || []) {
            const halfT = Math.max(cw * 0.45, (w.t || 160) * 0.65);
            if (distToSeg(wx, wy, w.x1, w.y1, w.x2, w.y2).d <= halfT) {
              const inOp = openingPts.find((o) =>
                o.w.id === w.id &&
                Math.hypot(wx - o.cx, wy - o.cy) <= o.op.width * 0.55 + cw * 0.35 &&
                wz >= o.z0 && wz <= o.z1
              );
              if (!inOp) { this.solid[i] = 1; break; }
            }
          }

          if (!this.solid[i]) {
            for (const it of plan.items || []) {
              if (it.hidden || ['rug', 'lamp', 'light-ceiling', 'light-pendant', 'light-sconce', 'light-strip'].includes(it.type)) continue;
              const hMm = it.h || 500;
              // Exact rotated OBB test in furniture local coordinates
              const cx = it.x + it.w * 0.5, cy = it.y + it.d * 0.5;
              const rad = -((it.rot || 0) * Math.PI) / 180;
              const dx = wx - cx, dy = wy - cy;
              const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
              const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
              if (Math.abs(lx) <= it.w * 0.5 && Math.abs(ly) <= it.d * 0.5) {
                // Tables & desks allow air to pass underneath the tabletop!
                const isTable = /table|desk|island-open|console/i.test(`${it.type || ''} ${it.name || ''}`);
                if (isTable) {
                  if (wz + dz * 0.48 >= hMm - 100 && wz - dz * 0.48 <= hMm) {
                    this.solid[i] = 1;
                    break;
                  }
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

    const ports = [];
    for (const o of openingPts) {
      if (o.op.type === 'window' || o.op.isExterior) {
        ports.push({ x: o.cx, y: o.cy, z0: o.z0, z1: o.z1, kind: o.op.type, r: Math.max(cw, o.op.width * 0.5) });
      }
    }
    for (const v of plan.ventPoints || []) {
      ports.push({ x: v.x, y: v.y, z0: this.ceilingMm * 0.65, z1: this.ceilingMm, kind: v.type, r: cw * 1.15 });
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
          if (wz < p.z0 - dz * 0.25 || wz > p.z1 + dz * 0.25) continue;
          for (let gy = 0; gy < ny; gy++) {
            const wy = bounds.minY + (gy + 0.5) * cd;
            for (let gx = 0; gx < nx; gx++) {
              const wx = bounds.minX + (gx + 0.5) * cw;
              if (Math.hypot(wx - p.x, wy - p.y) <= p.r + cw * 0.28) {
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

    this.resetFields();
  }

  step(substeps = 2) {
    const { nx, ny, nz, solid, bc, inVx, inVy, inVz, ux, uy, uz, speed, temp, feqBuf } = this;
    let f = this.f, fNext = this.fNext;
    let g = this.g, gNext = this.gNext;
    const tau0 = this.tau;
    const invTauT = 1 / this.tauT;
    const csSq = this.lesCs * this.lesCs;
    const buoy = this.buoyancy;
    const n = nx * ny * nz;
    let maxDelta = 0, maxSpd = 0.001, tauSum = 0, fluidCount = 0, maxT = 0;
    let uzTopSum = 0, uzTopCount = 0;

    for (let s = 0; s < substeps; s++) {
      for (let gz = 0; gz < nz; gz++) {
        const isFloorLayer = gz === 0;
        const isTopHalf = gz >= Math.floor(nz * 0.65);
        for (let gy = 0; gy < ny; gy++) {
          for (let gx = 0; gx < nx; gx++) {
            const i = (gz * ny + gy) * nx + gx;
            if (solid[i]) continue;

            // --- D3Q7 Thermal Scalar Macroscopic Update ---
            const tb = i * 7;
            let T = 0;
            for (let k = 0; k < 7; k++) T += g[tb + k];
            if (bc[i] === 1) T = 0.0; // Cool outdoor air entering
            else if (isFloorLayer && bc[i] === 0) T = Math.min(1.0, T + 0.025); // Warm floor / solar load
            else if (bc[i] === 0) T = Math.min(1.0, Math.max(0.0, T + 0.0018)); // Subtle internal occupancy heat
            else T = Math.min(1.0, Math.max(0.0, T));
            temp[i] = T;

            // --- D3Q19 Momentum Macroscopic Update + Boussinesq Buoyancy ---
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

            // Boussinesq thermal buoyancy force in +Z (warm air rises!)
            if (bc[i] === 0 && buoy > 0) {
              vz += buoy * (T - 0.35);
            }

            if (bc[i] === 1) {
              vx = inVx[i]; vy = inVy[i]; vz = inVz[i]; r = 1;
            } else if (bc[i] === 2) {
              vx *= 0.97; vy *= 0.97; vz *= 0.97;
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
              if (T > maxT) maxT = T;
              if (isTopHalf && bc[i] === 0) { uzTopSum += vz; uzTopCount++; }
            }

            ux[i] = vx; uy[i] = vy; uz[i] = vz; speed[i] = spd;
            const uSq = vx * vx + vy * vy + vz * vz;

            // Equilibrium + Smagorinsky LES non-eq stress tensor
            let sxx = 0, syy = 0, szz = 0, sxy = 0, sxz = 0, syz = 0;
            for (let k = 0; k < 19; k++) {
              const cu = EX[k] * vx + EY[k] * vy + EZ[k] * vz;
              const feq = W[k] * r * (1 + 3 * cu + 4.5 * cu * cu - 1.5 * uSq);
              feqBuf[k] = feq;
              if (bc[i] === 0) {
                const fn = f[base + k] - feq;
                const ex = EX[k], ey = EY[k], ez = EZ[k];
                sxx += fn * ex * ex; syy += fn * ey * ey; szz += fn * ez * ez;
                sxy += fn * ex * ey; sxz += fn * ex * ez; syz += fn * ey * ez;
              }
            }

            let invTau = 1 / tau0;
            if (bc[i] === 0) {
              const piMag = Math.sqrt(Math.max(0, sxx * sxx + syy * syy + szz * szz + 2 * (sxy * sxy + sxz * sxz + syz * syz)));
              const tauEff = Math.min(1.65, Math.max(0.55, 0.5 * (tau0 + Math.sqrt(tau0 * tau0 + (18 * csSq * piMag) / Math.max(0.2, r)))));
              invTau = 1 / tauEff;
              if (s === substeps - 1) { tauSum += tauEff; fluidCount++; }
            } else if (s === substeps - 1) {
              tauSum += tau0; fluidCount++;
            }

            for (let k = 0; k < 19; k++) {
              const val = bc[i] === 1 ? feqBuf[k] : (f[base + k] + (feqBuf[k] - f[base + k]) * invTau);
              f[base + k] = val > 0 ? val : 0;
            }

            // D3Q7 Thermal collision
            for (let k = 0; k < 7; k++) {
              const tcu = TX[k] * vx + TY[k] * vy + TZ[k] * vz;
              const geq = TW[k] * T * (1 + 4 * tcu);
              const gv = bc[i] === 1 ? geq : (g[tb + k] + (geq - g[tb + k]) * invTauT);
              g[tb + k] = gv > 0 ? gv : 0;
            }
          }
        }
      }

      // Streaming (Momentum + Thermal)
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
            const tb = i * 7;
            for (let k = 0; k < 7; k++) {
              const x2 = gx + TX[k], y2 = gy + TY[k], z2 = gz + TZ[k];
              if (x2 < 0 || x2 >= nx || y2 < 0 || y2 >= ny || z2 < 0 || z2 >= nz) {
                if (bc[i] === 2) gNext[tb + k] = g[tb + k];
                else gNext[tb + TOPP[k]] = g[tb + k];
              } else {
                const dst = (z2 * ny + y2) * nx + x2;
                if (solid[dst]) gNext[tb + TOPP[k]] = g[tb + k];
                else gNext[dst * 7 + k] = g[tb + k];
              }
            }
          }
        }
      }

      let tmp = f; f = fNext; fNext = tmp;
      tmp = g; g = gNext; gNext = tmp;
      this.iterations++;
    }

    this.f = f; this.fNext = fNext;
    this.g = g; this.gNext = gNext;
    this.residual = maxDelta;
    this.maxSpeedLattice = maxSpd;
    this.maxTempNorm = maxT;
    this.avgUzTop = uzTopCount ? uzTopSum / uzTopCount : 0;
    if (fluidCount > 0) this.avgTauEff = tauSum / fluidCount;
  }

  snapshot() {
    const nuLat = (this.tau - 0.5) / 3;
    const charLen = Math.max(4, this.nx * 0.45);
    const re = Math.round((this.uInLattice * charLen) / Math.max(0.001, nuLat));
    let inSum = 0, inCnt = 0, outSum = 0, outCnt = 0;
    const n = this.nx * this.ny * this.nz;
    for (let i = 0; i < n; i++) {
      if (this.solid[i]) continue;
      if (this.bc[i] === 1) { inSum += this.speed[i]; inCnt++; }
      else if (this.bc[i] === 2) { outSum += this.speed[i]; outCnt++; }
    }
    const toMs = (v) => (v / this.uInLattice) * this.uInPhys;
    return {
      nx: this.nx, ny: this.ny, nz: this.nz,
      ux: new Float32Array(this.ux),
      uy: new Float32Array(this.uy),
      uz: new Float32Array(this.uz),
      speed: new Float32Array(this.speed),
      temp: new Float32Array(this.temp),
      solid: new Uint8Array(this.solid),
      stats: {
        grid: `${this.nx}×${this.ny}×${this.nz}`,
        cells: n,
        iterations: this.iterations,
        residual: this.residual,
        maxMs: toMs(this.maxSpeedLattice),
        tau: this.tau,
        tauEff: this.avgTauEff,
        reynolds: re,
        tOutC: this.tOutC,
        deltaTC: this.deltaTC,
        tMaxC: this.tOutC + this.maxTempNorm * this.deltaTC,
        avgUzTop: this.avgUzTop,
        uInMeanMs: inCnt ? toMs(inSum / inCnt) : 0,
        uOutMeanMs: outCnt ? toMs(outSum / outCnt) : 0,
        inletCells: inCnt,
        outletCells: outCnt,
        worker: true
      }
    };
  }
}

// Dual export: Node CommonJS, main-thread fallback, or dedicated Web Worker
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { ThermalLBMSolver3D };
} else if (typeof importScripts === 'function' && typeof self !== 'undefined') {
  let solver = null;
  self.onmessage = (e) => {
    const msg = e.data || {};
    if (msg.type === 'configure') {
      solver = new ThermalLBMSolver3D(msg.nx || 32, msg.ny || 20, msg.nz || 12);
      solver.configureFromPlan(msg.plan, msg.bounds, msg.windDeg, msg.reverse, msg.uInMs, msg.deltaTC, msg.tOutC);
      solver.step(2);
      const snap = solver.snapshot();
      self.postMessage({ type: 'frame', ...snap }, [snap.ux.buffer, snap.uy.buffer, snap.uz.buffer, snap.speed.buffer, snap.temp.buffer, snap.solid.buffer]);
    } else if (msg.type === 'step' && solver) {
      solver.step(msg.substeps || 2);
      const snap = solver.snapshot();
      self.postMessage({ type: 'frame', ...snap }, [snap.ux.buffer, snap.uy.buffer, snap.uz.buffer, snap.speed.buffer, snap.temp.buffer, snap.solid.buffer]);
    } else if (msg.type === 'reset' && solver) {
      solver.resetFields();
      const snap = solver.snapshot();
      self.postMessage({ type: 'frame', ...snap }, [snap.ux.buffer, snap.uy.buffer, snap.uz.buffer, snap.speed.buffer, snap.temp.buffer, snap.solid.buffer]);
    }
  };
} else if (typeof window !== 'undefined') {
  window.ThermalLBMSolver3D = ThermalLBMSolver3D;
}
