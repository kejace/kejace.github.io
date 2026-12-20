/* Interactive playgrounds for "Linearisability of higher-dimensional dispersionless Hirota equations".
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
      odd: cssVar('--odd', '#c05621'),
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

  function initFKNViz() {
    const triEl = document.getElementById('viz-fkn-trichotomy');
    if (triEl) {
      const canvas = triEl.querySelector('canvas');
      const slider = document.getElementById('fkn-c-slider');
      const valEl = document.getElementById('fkn-c-val');
      const branchEl = document.getElementById('fkn-branch-badge');
      const eqEl = document.getElementById('fkn-branch-eq');
      const gtValEl = document.getElementById('fkn-gt-val');
      const gtBar = document.getElementById('fkn-gt-bar');
      const gtStatus = document.getElementById('fkn-gt-status');
      const state = { yaw: 0.65, pitch: 0.42, c: 0 };

      function drawTrichotomy() {
        const col = themeColors();
        const { ctx, w, h } = setupCanvas(canvas);
        ctx.clearRect(0, 0, w, h);
        const cx = w * 0.5, cy = h * 0.54, scale = Math.min(w, h) * 0.27;
        const c = state.c;

        drawAxes(ctx, state.yaw, state.pitch, scale, cx, cy, ['λ₁', 'λ₂', 'λ₃'], col);

        const N = 22, lim = 1.25;
        const zCap = 1.65;
        const pts = [];
        for (let i = 0; i <= N; i++) {
          const row = [];
          const u = -lim + (2 * lim * i) / N;
          for (let j = 0; j <= N; j++) {
            const v = -lim + (2 * lim * j) / N;
            const denom = 1 + c * u * v;
            if (Math.abs(denom) < 0.14) {
              row.push(null);
            } else {
              const z = -(u + v) / denom;
              if (Math.abs(z) > zCap) row.push(null);
              else row.push({ x: u, y: v, z, denom, p: project3D(u, v, z * 0.65, state.yaw, state.pitch, scale, cx, cy) });
            }
          }
          pts.push(row);
        }

        const quads = [];
        for (let i = 0; i < N; i++) {
          for (let j = 0; j < N; j++) {
            const a = pts[i][j], b = pts[i + 1][j], d = pts[i + 1][j + 1], e = pts[i][j + 1];
            if (!a || !b || !d || !e) continue;
            if (a.denom * d.denom < 0 || b.denom * e.denom < 0) continue;
            const depth = (a.p.depth + b.p.depth + d.p.depth + e.p.depth) * 0.25;
            const zAvg = (a.z + b.z + d.z + e.z) * 0.25;
            quads.push({ a, b, d, e, depth, zAvg });
          }
        }
        quads.sort((q1, q2) => q1.depth - q2.depth);

        const tint = Math.abs(c) < 1e-6 ? col.known : (c > 0 ? col.hl : col.project);
        ctx.lineWidth = 0.7;
        for (const q of quads) {
          ctx.beginPath();
          ctx.moveTo(q.a.p.x, q.a.p.y);
          ctx.lineTo(q.b.p.x, q.b.p.y);
          ctx.lineTo(q.d.p.x, q.d.p.y);
          ctx.lineTo(q.e.p.x, q.e.p.y);
          ctx.closePath();
          const alpha = 0.16 + 0.18 * Math.max(0, Math.min(1, (q.zAvg + zCap) / (2 * zCap)));
          ctx.fillStyle = tint;
          ctx.globalAlpha = alpha;
          ctx.fill();
          ctx.globalAlpha = 0.55;
          ctx.strokeStyle = tint;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;

        const o = project3D(0, 0, 0, state.yaw, state.pitch, scale, cx, cy);
        ctx.beginPath();
        ctx.arc(o.x, o.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = col.ink;
        ctx.fill();

        valEl.textContent = (c >= 0 ? '+' : '') + c.toFixed(2);
        if (Math.abs(c) < 0.015) {
          branchEl.className = 'viz-badge ok';
          branchEl.textContent = 'c = 0 · Flat Trace Hyperplane';
          eqEl.textContent = 'tr(U) = 0  (λ₁ + λ₂ + λ₃ = 0)';
        } else if (c > 0) {
          branchEl.className = 'viz-badge bad';
          branchEl.textContent = 'c > 0 · Split Cayley / Determinant';
          eqEl.textContent = `det(I + √${c.toFixed(2)} U) = det(I − √${c.toFixed(2)} U)`;
        } else {
          branchEl.className = 'viz-badge info';
          branchEl.textContent = 'c < 0 · Conjugate / Unitary Cayley';
          eqEl.textContent = `Im det(I + i√${(-c).toFixed(2)} U) = 0`;
        }
        const rs = 0.75;
        const gtRes = Math.abs(c) * rs;
        gtValEl.textContent = `|E_model| = |−c·rs| = ${gtRes.toFixed(4)}`;
        const pct = Math.min(100, (gtRes / 1.5) * 100);
        gtBar.style.width = `${Math.max(gtRes < 0.005 ? 2 : 6, pct)}%`;
        gtBar.style.backgroundColor = gtRes < 0.015 ? col.known : col.hl;
        gtStatus.className = gtRes < 0.015 ? 'viz-badge ok' : 'viz-badge bad';
        gtStatus.textContent = gtRes < 0.015
          ? 'GT PASSES (linearisable, Thm 1.4)'
          : 'GT OBSTRUCTED (non-linearisable, c ≠ 0)';
      }

      slider.addEventListener('input', () => {
        const v = parseFloat(slider.value);
        state.c = Math.abs(v) < 0.04 ? 0 : v;
        drawTrichotomy();
      });
      triEl.querySelectorAll('[data-fkn-c]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.c = parseFloat(btn.dataset.fknC);
          slider.value = String(state.c);
          drawTrichotomy();
        });
      });
      attachOrbit(canvas, state, drawTrichotomy);
      window.addEventListener('resize', drawTrichotomy);
      drawTrichotomy();
    }

    const orbEl = document.getElementById('viz-fkn-orbits');
    if (orbEl) {
      const canvas = orbEl.querySelector('canvas');
      const dimBox = document.getElementById('fkn-dim-pills');
      const orbBox = document.getElementById('fkn-orbit-pills');
      const tSlider = document.getElementById('fkn-t-slider');
      const tVal = document.getElementById('fkn-t-val');
      const countEl = document.getElementById('fkn-orbit-count');
      const sigEl = document.getElementById('fkn-orbit-sig');
      const curvEl = document.getElementById('fkn-curv-val');
      const state = { n: 5, orbitIdx: 0, t: 0.45, yaw: 0.55, pitch: 0.35 };

      function orbitsFor(n) {
        const list = [{ id: 'splitPos', label: 'splitPos (det = +1)', kind: 'splitPos', q: 0 }];
        if (n % 2 === 0) {
          list.push({ id: 'splitNeg', label: 'splitNeg (det = −1)', kind: 'splitNeg', q: 0 });
        }
        const maxQ = Math.floor(n / 2);
        for (let q = 0; q <= maxQ; q++) {
          list.push({ id: `conj-${q}`, label: `conjugate (q = ${q})`, kind: 'conj', q });
        }
        return list;
      }

      function rebuildOrbitPills() {
        const list = orbitsFor(state.n);
        if (state.orbitIdx >= list.length) state.orbitIdx = 0;
        orbBox.innerHTML = '';
        list.forEach((o, idx) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'viz-pill';
          b.textContent = o.label;
          b.setAttribute('aria-pressed', String(idx === state.orbitIdx));
          b.addEventListener('click', () => {
            state.orbitIdx = idx;
            rebuildOrbitPills();
            drawOrbitCone();
          });
          orbBox.appendChild(b);
        });
        const formula = state.n % 2 === 0 ? `${state.n}/2 + 3 = ${list.length}` : `⌊${state.n}/2⌋ + 2 = ${list.length}`;
        countEl.textContent = `Real det-orbits in dim n = ${state.n}: ${formula} (+ 1 flat trace orbit)`;
      }

      function drawOrbitCone() {
        const col = themeColors();
        const { ctx, w, h } = setupCanvas(canvas);
        ctx.clearRect(0, 0, w, h);
        const list = orbitsFor(state.n);
        const orb = list[state.orbitIdx] || list[0];
        const a = state.t, b = state.t * 0.5;
        tVal.textContent = a.toFixed(2);

        const shear = a;
        const bVal = b;
        const r = Math.sqrt(shear * shear + bVal * bVal);
        const cx = w * 0.5, cy = h * 0.52, scale = Math.min(w, h) * 0.30;
        drawAxes(ctx, state.yaw, state.pitch, scale, cx, cy, ['ξ₁', 'ξ₂', 'ξ₃'], col);

        const rings = 9, segs = 36;
        const coneCol = orb.kind === 'conj' ? col.gauge : (orb.kind === 'splitNeg' ? col.odd : col.project);
        ctx.lineWidth = 1.1;

        for (const sign of [-1, 1]) {
          for (let ri = 1; ri <= rings; ri++) {
            const z = sign * (ri / rings) * 1.15;
            ctx.beginPath();
            for (let si = 0; si <= segs; si++) {
              const th = (2 * Math.PI * si) / segs;
              const ux = Math.cos(th), uy = Math.sin(th);
              const qval = (1 + 0.55 * shear) * ux * ux - 1.1 * bVal * ux * uy + (1 - 0.55 * shear) * uy * uy;
              const rad = Math.abs(z) / Math.sqrt(Math.max(0.22, qval));
              const p = project3D(rad * ux, rad * uy, z, state.yaw, state.pitch, scale, cx, cy);
              if (si === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
            }
            ctx.strokeStyle = coneCol;
            ctx.globalAlpha = 0.25 + 0.55 * (ri / rings);
            ctx.stroke();
          }
          for (let g = 0; g < 12; g++) {
            const th = (2 * Math.PI * g) / 12;
            const ux = Math.cos(th), uy = Math.sin(th);
            const qval = (1 + 0.55 * shear) * ux * ux - 1.1 * bVal * ux * uy + (1 - 0.55 * shear) * uy * uy;
            const rad = 1.15 / Math.sqrt(Math.max(0.22, qval));
            const p0 = project3D(0, 0, 0, state.yaw, state.pitch, scale, cx, cy);
            const p1 = project3D(rad * ux, rad * uy, sign * 1.15, state.yaw, state.pitch, scale, cx, cy);
            ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
            ctx.globalAlpha = 0.35;
            ctx.stroke();
          }
        }
        ctx.globalAlpha = 1;

        if (orb.kind === 'splitPos') {
          sigEl.textContent = `det U = +1 · real split Hessian potential`;
        } else if (orb.kind === 'splitNeg') {
          sigEl.textContent = `det U = −1 · reflected-sign split potential (even n)`;
        } else {
          sigEl.textContent = `Im det(J_{${state.n - orb.q},${orb.q}} + iU) = 0 · conjugate form (q = ${orb.q})`;
        }
        const weylNorm = (0.5 + 0.35 * r * r) / Math.pow(1 + r * r, 1.5);
        curvEl.textContent = `Weyl obstruction ≠ 0 (|W(g)| ≈ ${weylNorm.toFixed(3)}) — non-Ricci-type`;
      }

      [4, 5, 6, 7].forEach((n) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'viz-pill';
        b.textContent = `n = ${n}`;
        b.setAttribute('aria-pressed', String(n === state.n));
        b.addEventListener('click', () => {
          state.n = n;
          dimBox.querySelectorAll('.viz-pill').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
          rebuildOrbitPills();
          drawOrbitCone();
        });
        dimBox.appendChild(b);
      });
      tSlider.addEventListener('input', () => {
        state.t = parseFloat(tSlider.value);
        drawOrbitCone();
      });
      attachOrbit(canvas, state, drawOrbitCone);
      window.addEventListener('resize', drawOrbitCone);
      rebuildOrbitPills();
      drawOrbitCone();
    }
  }

  function boot() {
    initFKNViz();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
