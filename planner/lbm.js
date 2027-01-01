/* ==========================================================================
   EXTRUDE — Browser-Side D2Q9 2D Lattice-Boltzmann Airflow Solver (LBM)
   Real simplified incompressible 2D fluid solver running locally via JS.
   NOT certified 3D engineering CFD or building-code compliance.
   Attaches cleanly to window.EXTRUDE_FLOW_ADAPTER.
   ========================================================================== */
(() => {
  'use strict';

  // D2Q9 lattice directions & weights
  const EX = new Int8Array([0, 1, 0, -1, 0, 1, -1, -1, 1]);
  const EY = new Int8Array([0, 0, 1, 0, -1, 1, 1, -1, -1]);
  const OPP = new Uint8Array([0, 3, 4, 1, 2, 7, 8, 5, 6]);
  const W = new Float32Array([4 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 36, 1 / 36, 1 / 36, 1 / 36]);

  function distToSeg(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    let t = lenSq ? ((px - x1) * dx + (py - y1) * dy) / lenSq : 0;
    t = Math.max(0, Math.min(1, t));
    return { d: Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)), t };
  }

  class LBMSolver2D {
    constructor(nx, ny) {
      this.nx = nx;
      this.ny = ny;
      const n = nx * ny;
      this.f = new Float32Array(n * 9);
      this.fNext = new Float32Array(n * 9);
      this.ux = new Float32Array(n);
      this.uy = new Float32Array(n);
      this.rho = new Float32Array(n);
      this.speed = new Float32Array(n);
      this.solid = new Uint8Array(n);   // 1 = solid obstacle/wall
      this.bc = new Uint8Array(n);      // 0 = fluid, 1 = inlet, 2 = outlet
      this.inVx = new Float32Array(n);
      this.inVy = new Float32Array(n);
      this.tau = 0.72;
      this.iterations = 0;
      this.residual = 1;
      this.maxSpeed = 0.001;
      this.resetFields();
    }

    resetFields() {
      const n = this.nx * this.ny;
      for (let i = 0; i < n; i++) {
        this.rho[i] = 1;
        this.ux[i] = 0;
        this.uy[i] = 0;
        this.speed[i] = 0;
        for (let k = 0; k < 9; k++) {
          this.f[i * 9 + k] = W[k];
          this.fNext[i * 9 + k] = W[k];
        }
      }
      this.iterations = 0;
      this.residual = 1;
      this.maxSpeed = 0.001;
    }

    configureFromPlan(plan, bounds, reverse = false, windDeg = null) {
      const { nx, ny } = this;
      const cw = bounds.w / nx;
      const ch = bounds.h / ny;
      this.bounds = bounds;
      this.solid.fill(0);
      this.bc.fill(0);
      this.inVx.fill(0);
      this.inVy.fill(0);

      // Rasterize perimeter walls & tall furniture obstacles
      const openingPts = [];
      for (const op of plan.openings || []) {
        const w = (plan.walls || []).find((x) => x.id === op.wallId);
        if (!w) continue;
        const cx = w.x1 + (w.x2 - w.x1) * op.tPos;
        const cy = w.y1 + (w.y2 - w.y1) * op.tPos;
        openingPts.push({ op, w, cx, cy });
      }

      for (let gy = 0; gy < ny; gy++) {
        const wy = bounds.minY + (gy + 0.5) * ch;
        for (let gx = 0; gx < nx; gx++) {
          const wx = bounds.minX + (gx + 0.5) * cw;
          const idx = gy * nx + gx;

          // Solid walls (skipping opening spans)
          for (const w of plan.walls || []) {
            const halfT = Math.max(cw * 0.55, (w.t || 160) * 0.65);
            const r = distToSeg(wx, wy, w.x1, w.y1, w.x2, w.y2);
            if (r.d <= halfT) {
              // Check if cell falls inside an opening cutout on this wall (generous by 0.5 cell so grid never seals an opening)
              const inOp = openingPts.find((o) => o.w.id === w.id && Math.hypot(wx - o.cx, wy - o.cy) <= o.op.width * 0.55 + cw * 0.45);
              if (!inOp) {
                this.solid[idx] = 1;
                break;
              }
            }
          }

          // Tall furniture (>= 900 mm) acts as flow obstacle in 2D slice
          if (!this.solid[idx]) {
            for (const it of plan.items || []) {
              if (it.hidden || (it.h || 0) < 900 || ['lamp', 'light-ceiling', 'light-pendant', 'light-sconce', 'light-strip', 'rug'].includes(it.type)) continue;
              if (wx >= it.x && wx <= it.x + it.w && wy >= it.y && wy <= it.y + it.d) {
                this.solid[idx] = 1;
                break;
              }
            }
          }
        }
      }

      // Collect boundary ports from windows, exterior doors, and vent points
      const ports = [];
      for (const o of openingPts) {
        if (o.op.type === 'window' || o.op.isExterior) {
          ports.push({ x: o.cx, y: o.cy, kind: o.op.type, r: Math.max(cw, o.op.width * 0.5) });
        }
      }
      for (const v of plan.ventPoints || []) {
        ports.push({ x: v.x, y: v.y, kind: v.type, r: cw * 1.4 });
      }

      if (ports.length >= 2) {
        // Choose windward inlets vs leeward outlets when windDeg is supplied
        let inlets = ports.filter((p) => p.kind === 'supply');
        let outlets = ports.filter((p) => p.kind === 'exhaust');
        if (windDeg !== null && (!inlets.length || !outlets.length)) {
          const rad = (windDeg * Math.PI) / 180;
          const wx = -Math.sin(rad), wy = Math.cos(rad);
          const scored = ports.map((p) => ({
            p,
            proj: (p.x - bounds.cx) * wx + (p.y - bounds.cy) * wy
          })).sort((a, b) => a.proj - b.proj);
          if (!inlets.length) inlets = [scored[0].p];
          if (!outlets.length) outlets = [scored[scored.length - 1].p];
          // Add secondary windward/leeward ports on large houses
          const half = Math.max(1, Math.floor(scored.length / 2));
          if (ports.length >= 4) {
            inlets = scored.slice(0, half).map((x) => x.p);
            outlets = scored.slice(half).map((x) => x.p);
          }
        }
        if (!inlets.length || !outlets.length) {
          let pA = ports[0], pB = ports[1], maxD = 0;
          for (let i = 0; i < ports.length; i++) {
            for (let j = i + 1; j < ports.length; j++) {
              const d = Math.hypot(ports[i].x - ports[j].x, ports[i].y - ports[j].y);
              if (d > maxD) { maxD = d; pA = ports[i]; pB = ports[j]; }
            }
          }
          if (!inlets.length) inlets = [pA];
          if (!outlets.length) outlets = [pB];
        }
        if (reverse) { const tmp = inlets; inlets = outlets; outlets = tmp; }

        const uMag = 0.065; // Stable low-Mach lattice speed
        const stampPort = (p, isInlet) => {
          const dirX = bounds.cx - p.x;
          const dirY = bounds.cy - p.y;
          const dLen = Math.hypot(dirX, dirY) || 1;
          const vx = (dirX / dLen) * uMag;
          const vy = (dirY / dLen) * uMag;

          for (let gy = 0; gy < ny; gy++) {
            const wy = bounds.minY + (gy + 0.5) * ch;
            for (let gx = 0; gx < nx; gx++) {
              const wx = bounds.minX + (gx + 0.5) * cw;
              if (Math.hypot(wx - p.x, wy - p.y) <= p.r + cw * 0.5) {
                const idx = gy * nx + gx;
                this.solid[idx] = 0;
                this.bc[idx] = isInlet ? 1 : 2;
                if (isInlet) { this.inVx[idx] = vx; this.inVy[idx] = vy; }
              }
            }
          }
        };
        inlets.forEach((p) => stampPort(p, true));
        outlets.forEach((p) => stampPort(p, false));
      }

      this.portCount = ports.length;
      this.resetFields();
    }

    step(substeps = 4) {
      const { nx, ny, solid, bc, inVx, inVy, ux, uy, rho, speed } = this;
      let f = this.f;
      let fNext = this.fNext;
      const invTau = 1 / this.tau;
      const n = nx * ny;
      let maxDelta = 0;
      let maxSpd = 0.001;

      for (let s = 0; s < substeps; s++) {
        // Collision + macro quantities
        for (let i = 0; i < n; i++) {
          if (solid[i]) continue;
          const base = i * 9;
          let r = 0, vx = 0, vy = 0;
          for (let k = 0; k < 9; k++) {
            const fk = f[base + k];
            r += fk;
            vx += fk * EX[k];
            vy += fk * EY[k];
          }
          if (r <= 0.01) r = 1;
          vx /= r;
          vy /= r;

          if (bc[i] === 1) {
            vx = inVx[i];
            vy = inVy[i];
            r = 1;
          } else if (bc[i] === 2) {
            // Simple open outflow damping
            const gx = i % nx, gy = (i / nx) | 0;
            const nIdx = gx > 1 ? i - 1 : i + 1;
            if (!solid[nIdx]) {
              vx = ux[nIdx] * 0.96;
              vy = uy[nIdx] * 0.96;
            }
          }

          // Clamp velocity for guaranteed stability
          const spd = Math.hypot(vx, vy);
          if (spd > 0.16) {
            vx *= 0.16 / spd;
            vy *= 0.16 / spd;
          }

          const du = Math.abs(vx - ux[i]) + Math.abs(vy - uy[i]);
          if (s === substeps - 1 && du > maxDelta) maxDelta = du;
          if (s === substeps - 1 && spd > maxSpd) maxSpd = spd;

          rho[i] = r;
          ux[i] = vx;
          uy[i] = vy;
          speed[i] = Math.hypot(vx, vy);

          const uSq = vx * vx + vy * vy;
          for (let k = 0; k < 9; k++) {
            const cu = EX[k] * vx + EY[k] * vy;
            const feq = W[k] * r * (1 + 3 * cu + 4.5 * cu * cu - 1.5 * uSq);
            const val = bc[i] === 1 ? feq : (f[base + k] + (feq - f[base + k]) * invTau);
            f[base + k] = val > 0 ? val : 0;
          }
        }

        // Streaming + bounce-back
        for (let gy = 0; gy < ny; gy++) {
          for (let gx = 0; gx < nx; gx++) {
            const i = gy * nx + gx;
            if (solid[i]) continue;
            const base = i * 9;
            for (let k = 0; k < 9; k++) {
              const nx2 = gx + EX[k];
              const ny2 = gy + EY[k];
              if (nx2 < 0 || nx2 >= nx || ny2 < 0 || ny2 >= ny) {
                // Open outlet ports let air exit the domain; solid walls bounce back
                if (bc[i] === 2) fNext[base + k] = f[base + k];
                else fNext[base + OPP[k]] = f[base + k];
              } else {
                const dst = ny2 * nx + nx2;
                if (solid[dst]) {
                  fNext[base + OPP[k]] = f[base + k];
                } else {
                  fNext[dst * 9 + k] = f[base + k];
                }
              }
            }
          }
        }
        // Swap local & instance buffers
        const tmp = f; f = fNext; fNext = tmp;
        this.iterations++;
      }

      this.f = f;
      this.fNext = fNext;
      this.residual = maxDelta;
      this.maxSpeed = maxSpd;
    }

    drawField(ctx, w2s, scale, showDeadZones = false) {
      if (!this.bounds) return;
      const { nx, ny, speed, ux, uy, solid, bounds } = this;
      const cw = bounds.w / nx;
      const ch = bounds.h / ny;
      const normMax = Math.max(0.055, this.maxSpeed);

      // 1. Velocity-magnitude contour tint (+ optional stagnant dead-zone markers)
      for (let gy = 0; gy < ny; gy++) {
        const wy = bounds.minY + gy * ch;
        for (let gx = 0; gx < nx; gx++) {
          const i = gy * nx + gx;
          if (solid[i]) continue;
          const v = Math.min(1, speed[i] / normMax);
          const p = w2s(bounds.minX + gx * cw, wy);
          if (speed[i] < 0.008) {
            if (showDeadZones && this.iterations > 40) {
              ctx.fillStyle = 'rgba(185, 106, 125, 0.17)';
              ctx.fillRect(p.sx, p.sy, cw * scale + 0.5, ch * scale + 0.5);
            }
            continue;
          }
          if (v < 0.05) continue;
          // Calm sage -> warm cream-amber tint matching obsidian editorial palette
          const r = Math.round(92 + v * 145);
          const g = Math.round(148 + v * 68);
          const b = Math.round(114 - v * 28);
          ctx.fillStyle = `rgba(${r},${g},${b},${(0.08 + v * 0.34).toFixed(2)})`;
          ctx.fillRect(p.sx, p.sy, cw * scale + 0.6, ch * scale + 0.6);
        }
      }

      // 2. Crisp velocity vector arrows sampled every 3 cells
      const step = 3;
      ctx.lineWidth = 1.05;
      for (let gy = 1; gy < ny - 1; gy += step) {
        const wy = bounds.minY + (gy + 0.5) * ch;
        for (let gx = 1; gx < nx - 1; gx += step) {
          const i = gy * nx + gx;
          if (solid[i]) continue;
          const spd = speed[i];
          if (spd < 0.004) continue;
          const p = w2s(bounds.minX + (gx + 0.5) * cw, wy);
          const len = Math.min(18, (spd / normMax) * 18 + 3);
          const ang = Math.atan2(uy[i], ux[i]);
          const ex = p.sx + Math.cos(ang) * len;
          const ey = p.sy + Math.sin(ang) * len;
          ctx.strokeStyle = spd / normMax > 0.55 ? 'rgba(245, 224, 178, 0.82)' : 'rgba(138, 194, 145, 0.72)';
          ctx.beginPath();
          ctx.moveTo(p.sx, p.sy);
          ctx.lineTo(ex, ey);
          ctx.stroke();
          // Tiny arrowhead
          ctx.beginPath();
          ctx.moveTo(ex, ey);
          ctx.lineTo(ex - Math.cos(ang - 0.55) * 4, ey - Math.sin(ang - 0.55) * 4);
          ctx.moveTo(ex, ey);
          ctx.lineTo(ex - Math.cos(ang + 0.55) * 4, ey - Math.sin(ang + 0.55) * 4);
          ctx.stroke();
        }
      }
    }
  }

  let activeSolver = null;
  let lastSig = '';

  window.LBMSolver2D = LBMSolver2D;

  window.EXTRUDE_FLOW_ADAPTER = {
    name: '2D Lattice-Boltzmann (D2Q9 BGK)',
    isReal2DSolver: true,
    ensure(plan, bounds, reverse, windDeg = 0) {
      const aspect = bounds.w / Math.max(1, bounds.h);
      const nx = 60;
      const ny = Math.max(24, Math.min(54, Math.round(nx / Math.max(0.6, aspect))));
      const sig = JSON.stringify({
        nx, ny, reverse, windDeg,
        w: plan.walls.map((w) => [w.x1, w.y1, w.x2, w.y2, w.t]),
        o: (plan.openings || []).map((o) => [o.wallId, o.type, o.tPos, o.width, o.isExterior]),
        v: (plan.ventPoints || []).map((v) => [v.x, v.y, v.type]),
        i: (plan.items || []).filter((it) => (it.h || 0) >= 900 && !it.hidden).map((it) => [it.x, it.y, it.w, it.d])
      });
      if (!activeSolver || sig !== lastSig) {
        activeSolver = new LBMSolver2D(nx, ny);
        activeSolver.configureFromPlan(plan, bounds, reverse, windDeg);
        lastSig = sig;
      }
      return activeSolver;
    },
    reset() {
      if (activeSolver) activeSolver.resetFields();
    },
    getStats() {
      if (!activeSolver) return null;
      return {
        grid: `${activeSolver.nx}×${activeSolver.ny}`,
        iterations: activeSolver.iterations,
        residual: activeSolver.residual,
        maxSpeed: activeSolver.maxSpeed,
        tau: activeSolver.tau,
        ports: activeSolver.portCount || 0
      };
    }
  };
})();
