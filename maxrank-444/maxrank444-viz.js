/* Interactive playgrounds for "The maximal rank of a 4 x 4 x 4 tensor is eight".
 * Zero external dependencies. */
(function () {
  'use strict';

  function cssVar(name, fallback) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }

  function themeColors() {
    return {
      bg: cssVar('--bg', '#fcfbf8'),
      panel: cssVar('--panel', '#ffffff'),
      ink: cssVar('--ink', '#111111'),
      muted: cssVar('--muted', '#525252'),
      line: cssVar('--line', '#b8b2a6'),
      edge: cssVar('--edge', '#3a3a3c'),
      project: cssVar('--project', '#1e3a5f'),
      hl: cssVar('--hl', '#a00000'),
      known: cssVar('--known', '#1b6b3a'),
      partial: cssVar('--partial', '#8a6200'),
      gauge: cssVar('--gauge', '#5b3a70'),
    };
  }

  function setupCanvas(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width));
    const h = Math.max(220, Math.round(rect.height));
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  function project3D(x, y, z, yaw, pitch, scale, cx, cy) {
    const cyaw = Math.cos(yaw), syaw = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const x1 = x * cyaw - y * syaw;
    const y1 = x * syaw + y * cyaw;
    const y2 = y1 * cp - z * sp;
    const z2 = y1 * sp + z * cp;
    const persp = 4.6 / (4.6 - y2 * 0.45);
    return { x: cx + x1 * scale * persp, y: cy - z2 * scale * persp, depth: y2 };
  }

  function attachOrbit(canvas, state, onRedraw) {
    let dragging = false, lx = 0, ly = 0;
    canvas.addEventListener('pointerdown', (e) => {
      dragging = true; lx = e.clientX; ly = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      state.yaw += (e.clientX - lx) * 0.011;
      state.pitch = Math.max(-1.25, Math.min(1.25, state.pitch + (e.clientY - ly) * 0.011));
      lx = e.clientX; ly = e.clientY;
      onRedraw();
    });
    const end = () => { dragging = false; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  function drawAxes(ctx, yaw, pitch, scale, cx, cy, labels, col) {
    const o = project3D(0, 0, 0, yaw, pitch, scale, cx, cy);
    const dirs = [[1.35, 0, 0], [0, 1.35, 0], [0, 0, 1.35]];
    ctx.save();
    ctx.strokeStyle = col.muted;
    ctx.fillStyle = col.muted;
    ctx.lineWidth = 1;
    ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
    dirs.forEach((d, i) => {
      const p = project3D(d[0], d[1], d[2], yaw, pitch, scale, cx, cy);
      ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      ctx.fillText(labels[i], p.x + 4, p.y + 3);
    });
    ctx.restore();
  }

  function det4(M) {
    const m = M;
    function d3(a, b, c, d, e, f, g, h, i) {
      return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    }
    return (
      m[0][0] * d3(m[1][1], m[1][2], m[1][3], m[2][1], m[2][2], m[2][3], m[3][1], m[3][2], m[3][3]) -
      m[0][1] * d3(m[1][0], m[1][2], m[1][3], m[2][0], m[2][2], m[2][3], m[3][0], m[3][2], m[3][3]) +
      m[0][2] * d3(m[1][0], m[1][1], m[1][3], m[2][0], m[2][1], m[2][3], m[3][0], m[3][1], m[3][3]) -
      m[0][3] * d3(m[1][0], m[1][1], m[1][2], m[2][0], m[2][1], m[2][2], m[3][0], m[3][1], m[3][2])
    );
  }

  function matComb4(A, B, lam) {
    return A.map((r, i) => r.map((v, j) => v + lam * B[i][j]));
  }

  function polyCoeffsDet4(A, B) {
    const xs = [-2, -1, 0, 1, 2];
    const ys = xs.map((x) => det4(matComb4(A, B, x)));
    const y_2 = ys[0], y_1 = ys[1], y0 = ys[2], y1 = ys[3], y2 = ys[4];
    const c0 = y0;
    const e1 = (y1 + y_1) / 2 - y0;
    const e2 = (y2 + y_2) / 2 - y0;
    const o1 = (y1 - y_1) / 2;
    const o2 = (y2 - y_2) / 2;
    const c4 = (e2 - 4 * e1) / 12;
    const c2 = e1 - c4;
    const c3 = (o2 - 2 * o1) / 6;
    const c1 = o1 - c3;
    return [c0, c1, c2, c3, c4];
  }

  function complexRoots(coeffs) {
    let deg = coeffs.length - 1;
    while (deg > 0 && Math.abs(coeffs[deg]) < 1e-10) deg--;
    if (deg === 0) return [];
    const lead = coeffs[deg];
    const p = coeffs.slice(0, deg + 1).map((c) => c / lead);

    const roots = [];
    for (let k = 0; k < deg; k++) {
      const ang = (2 * Math.PI * k) / deg + 0.37;
      roots.push({ re: 1.15 * Math.cos(ang), im: 1.15 * Math.sin(ang) });
    }
    function cEval(z) {
      let re = p[deg], im = 0;
      for (let i = deg - 1; i >= 0; i--) {
        const nre = re * z.re - im * z.im + p[i];
        const nim = re * z.im + im * z.re;
        re = nre; im = nim;
      }
      return { re, im };
    }
    for (let it = 0; it < 90; it++) {
      let maxStep = 0;
      for (let i = 0; i < deg; i++) {
        const num = cEval(roots[i]);
        let dre = 1, dim = 0;
        for (let j = 0; j < deg; j++) {
          if (i === j) continue;
          const xr = roots[i].re - roots[j].re;
          const xi = roots[i].im - roots[j].im;
          const nre = dre * xr - dim * xi;
          const nim = dre * xi + dim * xr;
          dre = nre; dim = nim;
        }
        const mag2 = dre * dre + dim * dim + 1e-18;
        const sre = (num.re * dre + num.im * dim) / mag2;
        const sim = (num.im * dre - num.re * dim) / mag2;
        roots[i].re -= sre;
        roots[i].im -= sim;
        maxStep = Math.max(maxStep, Math.hypot(sre, sim));
      }
      if (maxStep < 1e-11) break;
    }
    return roots;
  }

  const STRATA = {
    B6: {
      name: 'B6 · Q² (Split-Quaternionic Double Quadric)',
      factor: 'f_C = (x² + y² − z² − 0.42)²',
      desc: 'Irreducible quadric squared (§9): every regular pencil has paired double eigenvalues; dragging t peels the doubled hyperboloid into two concentric sheets.',
      isDouble: true,
      A: [
        [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]],
        [[0,-1,0,0],[1,0,0,0],[0,0,0,1],[0,0,-1,0]],
        [[0,0,1,0],[0,0,0,1],[1,0,0,0],[0,1,0,0]],
        [[0,0,0,0.65],[0,0,-0.65,0],[0,-0.65,0,0],[0.65,0,0,0]],
      ],
      chart: [
        [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]],
        [[0,-1,0,0],[1,0,0,0],[0,0,0,1],[0,0,-1,0]],
        [[0,0,1,0],[0,0,0,1],[1,0,0,0],[0,1,0,0]],
        [[0,0,0,0.65],[0,0,-0.65,0],[0,-0.65,0,0],[0.65,0,0,0]],
      ],
      u: [1, 0.35, -0.7, 0.55],
      v: [0.45, -1, 0.6, 0.8],
      modes: ['Q² (non-sqfree)', 'Q² (non-sqfree)', 'Q² (non-sqfree)'],
    },
    B5: {
      name: 'B5 · L² Q (Double Plane + Quadric)',
      factor: 'f_C = x² (x² − y² − z² + 0.36)',
      desc: 'Repeated plane (§8) slicing an irreducible one-sheeted hyperboloid: dragging t resolves the singular intersection conic.',
      isDouble: false,
      A: [
        [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]],
        [[0,0,0,0],[0,0,0,0],[0,0,0,1],[0,0,1,0]],
        [[0,0,0,0],[0,0,0,0],[0,0,1,0],[0,0,0,-1]],
        [[0,1,0,0],[0,0,0,0],[0,0,0,-0.6],[0,0,0.6,0]],
      ],
      chart: [
        [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]],
        [[0,0,0,0],[0,0,0,0],[0,0,0,1],[0,0,1,0]],
        [[0,0,0,0],[0,0,0,0],[0,0,1,0],[0,0,0,-1]],
        [[0,1,0,0],[0,0,0,0],[0,0,0,-0.6],[0,0,0.6,0]],
      ],
      u: [1, 0.5, -0.8, 0.6],
      v: [0.7, 1, 0.4, -0.9],
      modes: ['L²Q (non-sqfree)', 'L²Q (non-sqfree)', 'L²Q (non-sqfree)'],
    },
    B1: {
      name: 'B1 · L⁴ (Sharp Witness T* = Λ(ℂ²))',
      factor: 'f_C = x⁴',
      desc: 'Exterior multiplication T* = (I, N, P, D) of Proposition 2.5 (exact rank 8): quadruple plane x = 0 until rank-1 perturbation shatters the 4-fold root.',
      isDouble: true,
      A: [
        [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]],
        [[0,0,1,0],[0,0,0,1],[0,0,0,0],[0,0,0,0]],
        [[0,0,0,1],[0,0,0,0],[0,0,0,0],[0,0,0,0]],
        [[0,1,0,0],[0,0,0,0],[0,0,0,-1],[0,0,0,0]],
      ],
      chart: [
        [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]],
        [[0,0,0,1],[0,0,0,0],[0,0,0,0],[0,0,0,0]],
        [[0,1,0,0],[0,0,0,0],[0,0,0,-1],[0,0,0,0]],
        [[0,0,1,0],[0,0,0,1],[0,0,0,0],[0,0,0,0]],
      ],
      u: [1, 0.4, 0.7, 1],
      v: [0.3, 1, -0.8, 0.9],
      modes: ['L⁴ (non-sqfree)', 'L⁴ (non-sqfree)', 'L⁴ (non-sqfree)'],
    },
    B2: {
      name: 'B2 · L³ M',
      factor: 'f_C = x³ (x + y + 0.5)',
      desc: 'Triple plane plus transverse simple plane: J₃(0) ⊕ J₁(−0.5) base pencil with nilpotent perturbations.',
      isDouble: false,
      A: [
        [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]],
        [[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,1]],
        [[0,1,0,0],[0,0,1,0],[0,0,0,0],[0,0,0,0]],
        [[0,0,1,0],[0,0,0,0],[0,0,0,0],[0,0,0,0.5]],
      ],
      chart: [
        [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]],
        [[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,1]],
        [[0,1,0,0],[0,0,1,0],[0,0,0,0],[0,0,0,0]],
        [[0,0,1,0],[0,0,0,0],[0,0,0,0],[0,0,0,0.5]],
      ],
      u: [0.6, 1, -0.5, 0.8],
      v: [1, -0.4, 0.9, 0.5],
      modes: ['L³M (non-sqfree)', 'L²Q (non-sqfree)', 'L³M (non-sqfree)'],
    },
    B3: {
      name: 'B3 · L² M²',
      factor: 'f_C = (x + y)² (x − y)²',
      desc: 'Two double planes intersecting in a vertical line: J₂(1) ⊕ J₂(−1) block structure that unzips into 4 sheets under t > 0.',
      isDouble: true,
      A: [
        [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]],
        [[1,0,0,0],[0,1,0,0],[0,0,-1,0],[0,0,0,-1]],
        [[0,1,0,0],[0,0,0,0],[0,0,0,1],[0,0,0,0]],
        [[0,0,0,1],[0,0,0,0],[0,0,0,0],[0,0,0,0]],
      ],
      chart: [
        [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]],
        [[1,0,0,0],[0,1,0,0],[0,0,-1,0],[0,0,0,-1]],
        [[0,1,0,0],[0,0,0,0],[0,0,0,1],[0,0,0,0]],
        [[0,0,0,1],[0,0,0,0],[0,0,0,0],[0,0,0,0]],
      ],
      u: [1, -0.7, 0.5, 1],
      v: [0.4, 1, 0.8, -0.6],
      modes: ['L²M² (non-sqfree)', 'L²M² (non-sqfree)', 'L²M² (non-sqfree)'],
    },
    B4: {
      name: 'B4 · L² M N',
      factor: 'f_C = x² (x + y) (x − z)',
      desc: 'One double plane plus two distinct simple planes forming a projective wedge.',
      isDouble: false,
      A: [
        [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]],
        [[0,0,0,0],[0,0,0,0],[0,0,1,0],[0,0,0,0]],
        [[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,-1]],
        [[0,1,0,0],[0,0,1,0],[0,0,0,0],[0,0,0,0]],
      ],
      chart: [
        [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]],
        [[0,0,0,0],[0,0,0,0],[0,0,1,0],[0,0,0,0]],
        [[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,-1]],
        [[0,1,0,0],[0,0,1,0],[0,0,0,0],[0,0,0,0]],
      ],
      u: [0.8, 1, 0.4, -0.7],
      v: [1, 0.6, -0.5, 0.9],
      modes: ['L²MN (non-sqfree)', 'L²MN (non-sqfree)', 'L²MN (non-sqfree)'],
    },
  };

  function initMaxRank444Viz() {
    const labEl = document.getElementById('viz-mr444-quartic');
    if (!labEl) return;

    const c3d = document.getElementById('mr444-canvas-3d');
    const cRoots = document.getElementById('mr444-canvas-roots');
    const stratumBox = document.getElementById('mr444-stratum-pills');
    const tSlider = document.getElementById('mr444-t-slider');
    const tVal = document.getElementById('mr444-t-val');
    const angSlider = document.getElementById('mr444-ang-slider');
    const angVal = document.getElementById('mr444-ang-val');
    const factorEl = document.getElementById('mr444-factor');
    const descEl = document.getElementById('mr444-desc');
    const gapEl = document.getElementById('mr444-gap');
    const statusBadge = document.getElementById('mr444-status');
    const sliceModeBox = document.getElementById('mr444-mode-pills');
    const sliceIdxBox = document.getElementById('mr444-slice-pills');
    const sliceMatEl = document.getElementById('mr444-slice-mat');
    const sliceModesEl = document.getElementById('mr444-slice-modes');

    const state = { key: 'B6', t: 0, ang: 0.65, yaw: 0.68, pitch: 0.34, mode: 2, slice: 0 };
    const copperGL = (window.CopperQuartic && c3d) ? window.CopperQuartic.create(c3d) : null;

    function currentRank1(S, t) {
      return Array.from({ length: 4 }, (_, i) =>
        Array.from({ length: 4 }, (_, j) => t * S.u[i] * S.v[j])
      );
    }

    function evalDetGrid(S, t, x, y, z) {
      const C = S.chart || S.A;
      const M = Array.from({ length: 4 }, (_, i) =>
        Array.from({ length: 4 }, (_, j) =>
          x * C[0][i][j] + y * C[1][i][j] + z * C[2][i][j] + C[3][i][j] + t * S.u[i] * S.v[j]
        )
      );
      return det4(M);
    }

    function draw3DQuartic() {
      const S = STRATA[state.key];
      const dx = Math.cos(state.ang), dy = Math.sin(state.ang), dz = 0.4 * Math.cos(2 * state.ang);
      if (copperGL) {
        copperGL.render({
          yaw: state.yaw,
          pitch: state.pitch,
          dark: false,
          M: S.chart || S.A,
          u: S.u,
          v: S.v,
          t: state.t,
          isDouble: Boolean(S.isDouble),
          pencilDir: [dx, dy, dz],
        });
        return;
      }
      const col = themeColors();
      const { ctx, w, h } = setupCanvas(c3d);
      ctx.clearRect(0, 0, w, h);
      const cx = w * 0.5, cy = h * 0.52, scale = Math.min(w, h) * 0.28;

      drawAxes(ctx, state.yaw, state.pitch, scale, cx, cy, ['x₂', 'x₃', 'x₄'], col);

      const G = 12, lim = 1.25;
      const dots = [];
      for (let ix = 0; ix <= G; ix++) {
        const x = -lim + (2 * lim * ix) / G;
        for (let iy = 0; iy <= G; iy++) {
          const y = -lim + (2 * lim * iy) / G;
          let prev = null;
          for (let iz = 0; iz <= G; iz++) {
            const z = -lim + (2 * lim * iz) / G;
            const val = evalDetGrid(S, state.t, x, y, z);
            if (Math.abs(val) < 0.08) {
              dots.push({ x, y, z, p: project3D(x, y, z, state.yaw, state.pitch, scale, cx, cy) });
            } else if (prev !== null && prev.val * val < 0) {
              const frac = Math.abs(prev.val) / (Math.abs(prev.val) + Math.abs(val));
              const zm = prev.z + frac * ((2 * lim) / G);
              dots.push({ x, y, z: zm, p: project3D(x, y, zm, state.yaw, state.pitch, scale, cx, cy) });
            }
            prev = { z, val };
          }
        }
      }
      if (dots.length < 18) {
        ctx.save();
        ctx.strokeStyle = col.gauge;
        ctx.globalAlpha = 0.35;
        ctx.setLineDash([4, 4]);
        for (let r = 0; r < 6; r++) {
          const z = -0.9 + r * 0.36;
          ctx.beginPath();
          for (let s = 0; s <= 28; s++) {
            const th = (2 * Math.PI * s) / 28;
            const rad = state.key === 'B6' ? Math.sqrt(Math.max(0.02, 1 - z * z)) : 1.05;
            const p = project3D(rad * Math.cos(th), rad * Math.sin(th), z, state.yaw, state.pitch, scale, cx, cy);
            if (s === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
          }
          ctx.stroke();
        }
        ctx.restore();
      } else {
        dots.sort((a, b) => a.p.depth - b.p.depth);
        const dotCol = state.t < 0.02 ? col.hl : col.project;
        for (const d of dots) {
          const alpha = 0.25 + 0.6 * Math.max(0, Math.min(1, (d.p.depth + 1.5) / 3));
          ctx.fillStyle = dotCol;
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          ctx.arc(d.p.x, d.p.y, 2.3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      const pA = project3D(-1.35 * dx, -1.35 * dy, -1.35 * dz, state.yaw, state.pitch, scale, cx, cy);
      const pB = project3D(1.35 * dx, 1.35 * dy, 1.35 * dz, state.yaw, state.pitch, scale, cx, cy);
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y); ctx.lineTo(pB.x, pB.y);
      ctx.strokeStyle = col.known;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.fillStyle = col.known;
      ctx.font = '700 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText('ℓ(θ)', pB.x + 4, pB.y);
    }

    function drawRoots() {
      const col = themeColors();
      const { ctx, w, h } = setupCanvas(cRoots);
      ctx.clearRect(0, 0, w, h);
      const S = STRATA[state.key];
      const dx = Math.cos(state.ang), dy = Math.sin(state.ang), dz = 0.4 * Math.cos(2 * state.ang);
      const R1 = currentRank1(S, state.t);

      const Bdir = Array.from({ length: 4 }, (_, i) =>
        Array.from({ length: 4 }, (_, j) =>
          dx * S.A[1][i][j] + dy * S.A[2][i][j] + dz * S.A[3][i][j] + R1[i][j]
        )
      );
      const A0 = S.A[0];
      const coeffs = polyCoeffsDet4(Bdir, A0);
      const roots = complexRoots(coeffs);

      const cx = w * 0.5, cy = h * 0.5;
      const maxR = Math.max(1.8, ...roots.map((r) => Math.hypot(r.re, r.im) * 1.25));
      const scale = (Math.min(w, h) * 0.41) / maxR;

      ctx.strokeStyle = col.line;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(16, cy); ctx.lineTo(w - 16, cy); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx, 16); ctx.lineTo(cx, h - 16); ctx.stroke();
      ctx.beginPath(); ctx.setLineDash([3, 3]);
      ctx.arc(cx, cy, scale, 0, Math.PI * 2);
      ctx.stroke(); ctx.setLineDash([]);

      ctx.fillStyle = col.muted;
      ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText('Re(λ)', w - 42, cy - 6);
      ctx.fillText('Im(λ)', cx + 6, 22);

      let minGap = Infinity;
      for (let i = 0; i < roots.length; i++) {
        for (let j = i + 1; j < roots.length; j++) {
          minGap = Math.min(minGap, Math.hypot(roots[i].re - roots[j].re, roots[i].im - roots[j].im));
        }
      }
      if (!isFinite(minGap)) minGap = 0;
      const simple = roots.length === 4 && minGap > 0.06;

      roots.forEach((r, idx) => {
        const px = cx + r.re * scale, py = cy - r.im * scale;
        ctx.beginPath();
        ctx.arc(px, py, simple ? 6 : 8, 0, Math.PI * 2);
        ctx.fillStyle = simple ? col.known : col.hl;
        ctx.globalAlpha = 0.85;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = col.panel;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = col.ink;
        ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(`λ${idx + 1}`, px + 9, py - 5);
      });

      tVal.textContent = state.t.toFixed(2);
      angVal.textContent = `${Math.round((state.ang * 180) / Math.PI)}°`;
      factorEl.textContent = `${S.name} · ${S.factor}`;
      descEl.textContent = S.desc;
      gapEl.textContent = `min |λᵢ − λⱼ| = ${minGap.toFixed(4)} (${roots.length} roots)`;
      if (simple) {
        statusBadge.className = 'viz-badge ok';
        statusBadge.textContent = '4 SIMPLE ROOTS · Diagonalizable pencil ⇒ rank ≤ 8';
      } else {
        statusBadge.className = 'viz-badge bad';
        statusBadge.textContent = 'REPEATED ROOT · Non-square-free determinantal stratum';
      }
    }

    function drawSliceInspector() {
      if (!sliceMatEl) return;
      const S = STRATA[state.key];
      const R1 = currentRank1(S, state.t);
      const T = (a, b, c) => S.A[c][a][b] + (c === 1 ? R1[a][b] : 0);
      sliceMatEl.style.gridTemplateColumns = 'repeat(4, minmax(40px, 1fr))';
      sliceMatEl.innerHTML = '';
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          let val;
          if (state.mode === 0) val = T(state.slice, r, c);
          else if (state.mode === 1) val = T(r, state.slice, c);
          else val = T(r, c, state.slice);
          const sp = document.createElement('span');
          sp.textContent = Math.abs(val) < 1e-3 ? '0' : val.toFixed(2).replace(/\.00$/, '');
          sp.style.fontWeight = Math.abs(val) > 1e-3 ? '700' : '400';
          sp.style.opacity = Math.abs(val) > 1e-3 ? '1' : '0.38';
          sliceMatEl.appendChild(sp);
        }
      }
      if (sliceModesEl) {
        sliceModesEl.textContent = `Mode A: ${S.modes[0]}  |  Mode B: ${S.modes[1]}  |  Mode C: ${S.modes[2]}`;
      }
    }

    function redrawAll() {
      draw3DQuartic();
      drawRoots();
      drawSliceInspector();
    }

    Object.keys(STRATA).forEach((k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'viz-pill';
      b.textContent = `${k}: ${STRATA[k].factor.replace('f_C = ', '')}`;
      b.setAttribute('aria-pressed', String(k === state.key));
      b.addEventListener('click', () => {
        state.key = k;
        stratumBox.querySelectorAll('.viz-pill').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        redrawAll();
      });
      stratumBox.appendChild(b);
    });

    if (sliceModeBox) {
      ['Mode A (i)', 'Mode B (j)', 'Mode C (k)'].forEach((lbl, idx) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'viz-pill';
        b.textContent = lbl;
        b.setAttribute('aria-pressed', String(idx === state.mode));
        b.addEventListener('click', () => {
          state.mode = idx;
          sliceModeBox.querySelectorAll('.viz-pill').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
          drawSliceInspector();
        });
        sliceModeBox.appendChild(b);
      });
    }
    if (sliceIdxBox) {
      [0, 1, 2, 3].forEach((idx) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'viz-pill';
        b.textContent = `Slice ${idx + 1}`;
        b.setAttribute('aria-pressed', String(idx === state.slice));
        b.addEventListener('click', () => {
          state.slice = idx;
          sliceIdxBox.querySelectorAll('.viz-pill').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
          drawSliceInspector();
        });
        sliceIdxBox.appendChild(b);
      });
    }

    tSlider.addEventListener('input', () => { state.t = parseFloat(tSlider.value); redrawAll(); });
    angSlider.addEventListener('input', () => { state.ang = parseFloat(angSlider.value); redrawAll(); });
    attachOrbit(c3d, state, draw3DQuartic);
    window.addEventListener('resize', redrawAll);
    redrawAll();

    // Interactive Figure 2: Explicit 8-term integer decomposition of T* = (I, N, P, D) = Λ(C^2)
    const wEl = document.getElementById('viz-mr444-witness');
    if (wEl) {
      const TERMS = [
        { u: [0, 1, -1, 0], v: [0, 0, 1, 1], w: [0, 1, 0, 0] },
        { u: [1, -1, 1, 0], v: [0, 0, 1, 0], w: [1, 1, 0, 0] },
        { u: [-1, 1, 0, 0], v: [0, 1, 1, 0], w: [1, 0, 0, 0] },
        { u: [1, 0, 0, 0], v: [0, 1, 0, 0], w: [1, 0, 0, 1] },
        { u: [0, 0, 1, 0], v: [0, 0, 0, 1], w: [0, 1, 0, -1] },
        { u: [1, 0, 0, 0], v: [1, 0, 0, 0], w: [1, 0, 0, 0] },
        { u: [0, 0, 0, 1], v: [0, 0, 0, 1], w: [1, 0, 0, 0] },
        { u: [1, 0, 0, 0], v: [0, 0, 0, 1], w: [0, 0, 1, 0] },
      ];
      const TARGET = STRATA.B1.A;
      const SLICE_NAMES = ['Slice 1 · I', 'Slice 2 · N = E₁₃ + E₂₄', 'Slice 3 · P = E₁₄', 'Slice 4 · D = E₁₂ − E₃₄'];
      const active = TERMS.map(() => true);

      const pillBox = document.getElementById('mr444-term-pills');
      const presetBox = document.getElementById('mr444-term-presets');
      const badgeEl = document.getElementById('mr444-w-badge');
      const sumEl = document.getElementById('mr444-w-summary');
      const facEl = document.getElementById('mr444-w-factors');
      const slicesEl = document.getElementById('mr444-w-slices');

      const fmtVec = (a) => '(' + a.join(',') + ')';

      function renderWitness() {
        const count = active.filter(Boolean).length;
        const assembled = Array.from({ length: 4 }, () =>
          Array.from({ length: 4 }, () => [0, 0, 0, 0])
        );
        TERMS.forEach((tm, idx) => {
          if (!active[idx]) return;
          for (let k = 0; k < 4; k++) {
            if (tm.w[k] === 0) continue;
            for (let r = 0; r < 4; r++) {
              for (let c = 0; c < 4; c++) {
                assembled[k][r][c] += tm.w[k] * tm.u[r] * tm.v[c];
              }
            }
          }
        });
        let diffEntries = 0;
        let l1Err = 0;
        for (let k = 0; k < 4; k++) {
          for (let r = 0; r < 4; r++) {
            for (let c = 0; c < 4; c++) {
              const d = Math.abs(assembled[k][r][c] - TARGET[k][r][c]);
              if (d > 0) { diffEntries++; l1Err += d; }
            }
          }
        }
        if (badgeEl) {
          badgeEl.className = 'viz-badge ' + (l1Err === 0 ? 'ok' : 'bad');
          badgeEl.textContent = l1Err === 0
            ? `${count} / 8 · EXACT MATCH TO T*`
            : `${count} / 8 · ${diffEntries} MISMATCHED ENTRIES (ℓ¹ err = ${l1Err})`;
        }
        if (sumEl) {
          sumEl.textContent = l1Err === 0
            ? 'All 64 entries of (I, N, P, D) match T* exactly over ℤ. Dropping any term breaks the identity (rank T* = 8).'
            : `Missing ${8 - count} term${8 - count === 1 ? '' : 's'}: highlighted entries differ from T* = Λ(ℂ²).`;
        }
        if (facEl) {
          facEl.innerHTML = TERMS.map((tm, idx) =>
            `<div style="opacity:${active[idx] ? '1' : '0.35'}"><strong>#${idx + 1}</strong> u=${fmtVec(tm.u)} · v=${fmtVec(tm.v)} · w=${fmtVec(tm.w)}</div>`
          ).join('');
        }
        if (slicesEl) {
          slicesEl.innerHTML = '';
          for (let k = 0; k < 4; k++) {
            const box = document.createElement('div');
            box.className = 'viz-metric';
            const title = document.createElement('div');
            title.className = 'k';
            title.textContent = SLICE_NAMES[k];
            box.appendChild(title);
            const mat = document.createElement('div');
            mat.className = 'viz-mat';
            mat.style.gridTemplateColumns = 'repeat(4, minmax(26px, 1fr))';
            for (let r = 0; r < 4; r++) {
              for (let c = 0; c < 4; c++) {
                const v = assembled[k][r][c];
                const tgt = TARGET[k][r][c];
                const sp = document.createElement('span');
                sp.textContent = String(v);
                if (v !== tgt) {
                  sp.style.color = '#a00000';
                  sp.style.fontWeight = '700';
                  sp.title = `target: ${tgt}`;
                } else if (v !== 0) {
                  sp.style.fontWeight = '700';
                } else {
                  sp.style.opacity = '0.35';
                }
                mat.appendChild(sp);
              }
            }
            box.appendChild(mat);
            slicesEl.appendChild(box);
          }
        }
        if (pillBox) {
          pillBox.querySelectorAll('.viz-pill').forEach((b, idx) => {
            b.setAttribute('aria-pressed', String(active[idx]));
          });
        }
      }

      if (pillBox) {
        TERMS.forEach((_, idx) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'viz-pill';
          b.textContent = `T${idx + 1}`;
          b.setAttribute('aria-pressed', 'true');
          b.addEventListener('click', () => {
            active[idx] = !active[idx];
            renderWitness();
          });
          pillBox.appendChild(b);
        });
      }
      if (presetBox) {
        [
          { lbl: 'All 8', mask: [1,1,1,1,1,1,1,1] },
          { lbl: 'First 5', mask: [1,1,1,1,1,0,0,0] },
          { lbl: 'Drop T8', mask: [1,1,1,1,1,1,1,0] },
          { lbl: 'Clear', mask: [0,0,0,0,0,0,0,0] },
        ].forEach((pr) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'viz-pill';
          b.textContent = pr.lbl;
          b.addEventListener('click', () => {
            pr.mask.forEach((v, i) => { active[i] = Boolean(v); });
            renderWitness();
          });
          presetBox.appendChild(b);
        });
      }
      renderWitness();
    }
  }

  function boot() {
    initMaxRank444Viz();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
