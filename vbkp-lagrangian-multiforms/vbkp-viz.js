/* Interactive playground for "Local rigidity of eight-point BKP multiforms and uniqueness for lattice KP".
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
      project: cssVar('--project', '#1e3a5f'),
      hl: cssVar('--hl', '#a00000'),
      known: cssVar('--known', '#1b6b3a'),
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

  function initVBKPViz() {
    const surfEl = document.getElementById('viz-vbkp-surface');
    if (!surfEl) return;

    const canvas = surfEl.querySelector('canvas');
    const actionEl = document.getElementById('vbkp-action');
    const baseActionEl = document.getElementById('vbkp-base-action');
    const defectEl = document.getElementById('vbkp-defect');
    const badgeEl = document.getElementById('vbkp-badge');
    const pushedEl = document.getElementById('vbkp-pushed');
    const modeBtns = surfEl.querySelectorAll('[data-vbkp-mode]');

    const G = 4;
    const heights = Array.from({ length: G }, () => Array(G).fill(0));
    let mode = 'kp';
    let hitPolys = [];

    function Ax(i, j, k) { return 0.35 * Math.cos(0.6 * i + 0.4 * j + 0.7 * k) + 0.08 * j * k; }
    function Ay(i, j, k) { return 0.30 * Math.sin(0.5 * i - 0.7 * j + 0.4 * k) - 0.06 * i * k; }
    function Az(i, j, k) { return 0.28 * Math.cos(0.3 * i + 0.8 * j - 0.5 * k) + 0.07 * i * j; }

    function Lxy(i, j, k) { return Ax(i, j, k) + Ay(i + 1, j, k) - Ax(i, j + 1, k) - Ay(i, j, k); }
    function Lxz(i, j, k) { return Ax(i, j, k) + Az(i + 1, j, k) - Ax(i, j, k + 1) - Az(i, j, k); }
    function Lyz(i, j, k) { return Ay(i, j, k) + Az(i, j + 1, k) - Ay(i, j, k + 1) - Az(i, j, k); }

    function bkpDefect(i, j, k) {
      return 0.42 + 0.18 * Math.sin(1.1 * i + 0.9 * j + 0.7 * k);
    }

    function computeAction(hGrid) {
      let total = 0;
      let volume = 0;
      let obs = 0;
      for (let i = 0; i < G; i++) {
        for (let j = 0; j < G; j++) {
          const h = hGrid[i][j];
          total += Lxy(i, j, h);
          volume += h;
          if (mode === 'bkp') {
            for (let k = 0; k < h; k++) obs += bkpDefect(i, j, k);
          }
        }
      }
      for (let i = 0; i < G - 1; i++) {
        for (let j = 0; j < G; j++) {
          const h1 = hGrid[i][j], h2 = hGrid[i + 1][j];
          if (h1 > h2) {
            for (let k = h2; k < h1; k++) total += Lyz(i + 1, j, k);
          } else if (h2 > h1) {
            for (let k = h1; k < h2; k++) total -= Lyz(i + 1, j, k);
          }
        }
      }
      for (let i = 0; i < G; i++) {
        for (let j = 0; j < G - 1; j++) {
          const h1 = hGrid[i][j], h2 = hGrid[i][j + 1];
          if (h1 > h2) {
            for (let k = h2; k < h1; k++) total -= Lxz(i, j + 1, k);
          } else if (h2 > h1) {
            for (let k = h1; k < h2; k++) total += Lxz(i, j + 1, k);
          }
        }
      }
      return { total: total + obs, volume, obs };
    }

    const flatGrid = Array.from({ length: G }, () => Array(G).fill(0));

    function iso(i, j, k, cx, cy, s) {
      return { x: cx + (i - j) * s * 0.92, y: cy + (i + j) * s * 0.48 - k * s * 0.78 };
    }

    function drawSurface() {
      const col = themeColors();
      const { ctx, w, h } = setupCanvas(canvas);
      ctx.clearRect(0, 0, w, h);
      const s = Math.min(w, h) * 0.125;
      const cx = w * 0.5, cy = h * 0.45;
      hitPolys = [];

      const cells = [];
      for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) cells.push([i, j]);
      cells.sort((a, b) => (a[0] + a[1]) - (b[0] + b[1]));

      const baseRes = computeAction(flatGrid);
      const curRes = computeAction(heights);
      const diff = curRes.total - baseRes.total;

      for (const [i, j] of cells) {
        const hk = heights[i][j];
        const isInterior = i > 0 && i < G - 1 && j > 0 && j < G - 1;

        for (let k = 0; k < hk; k++) {
          const p10 = iso(i + 1, j, k, cx, cy, s);
          const p11 = iso(i + 1, j + 1, k, cx, cy, s), p01 = iso(i, j + 1, k, cx, cy, s);
          const q10 = iso(i + 1, j, k + 1, cx, cy, s), q11 = iso(i + 1, j + 1, k + 1, cx, cy, s);
          const q01 = iso(i, j + 1, k + 1, cx, cy, s);
          const sideCol = mode === 'kp' ? col.known : col.hl;

          ctx.beginPath();
          ctx.moveTo(p01.x, p01.y); ctx.lineTo(p11.x, p11.y); ctx.lineTo(q11.x, q11.y); ctx.lineTo(q01.x, q01.y);
          ctx.closePath();
          ctx.fillStyle = sideCol; ctx.globalAlpha = 0.24; ctx.fill();
          ctx.globalAlpha = 0.7; ctx.strokeStyle = sideCol; ctx.lineWidth = 1; ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(p10.x, p10.y); ctx.lineTo(p11.x, p11.y); ctx.lineTo(q11.x, q11.y); ctx.lineTo(q10.x, q10.y);
          ctx.closePath();
          ctx.fillStyle = sideCol; ctx.globalAlpha = 0.36; ctx.fill();
          ctx.globalAlpha = 0.7; ctx.strokeStyle = sideCol; ctx.stroke();
        }

        const t00 = iso(i, j, hk, cx, cy, s), t10 = iso(i + 1, j, hk, cx, cy, s);
        const t11 = iso(i + 1, j + 1, hk, cx, cy, s), t01 = iso(i, j + 1, hk, cx, cy, s);
        ctx.beginPath();
        ctx.moveTo(t00.x, t00.y); ctx.lineTo(t10.x, t10.y); ctx.lineTo(t11.x, t11.y); ctx.lineTo(t01.x, t01.y);
        ctx.closePath();
        if (isInterior) {
          ctx.fillStyle = hk > 0 ? (mode === 'kp' ? col.known : col.hl) : col.project;
          ctx.globalAlpha = hk > 0 ? 0.45 : 0.16;
          ctx.fill();
          hitPolys.push({ i, j, poly: [t00, t10, t11, t01] });
        } else {
          ctx.fillStyle = col.muted;
          ctx.globalAlpha = 0.10;
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.strokeStyle = isInterior ? col.ink : col.line;
        ctx.lineWidth = isInterior ? 1.5 : 1;
        ctx.stroke();

        if (isInterior) {
          const mx = (t00.x + t11.x) * 0.5, my = (t00.y + t11.y) * 0.5;
          ctx.fillStyle = col.ink;
          ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`h=${hk}`, mx, my + 4);
        }
      }
      ctx.textAlign = 'left';

      baseActionEl.textContent = baseRes.total.toFixed(6);
      actionEl.textContent = curRes.total.toFixed(6);
      defectEl.textContent = `${diff >= 0 ? '+' : ''}${diff.toFixed(6)}`;
      pushedEl.textContent = `${curRes.volume} elementary 3-cube(s) traversed`;
      if (Math.abs(diff) < 1e-9) {
        badgeEl.className = 'viz-badge ok';
        badgeEl.textContent = 'dL = 0 · Action invariant under surface deformation';
      } else {
        badgeEl.className = 'viz-badge bad';
        badgeEl.textContent = 'dL ≠ 0 · Eight-point BKP closure obstruction active';
      }
    }

    function pointInPoly(px, py, poly) {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
        if (((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi)) {
          inside = !inside;
        }
      }
      return inside;
    }

    canvas.addEventListener('click', (e) => {
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left, py = e.clientY - rect.top;
      for (let idx = hitPolys.length - 1; idx >= 0; idx--) {
        const h = hitPolys[idx];
        if (pointInPoly(px, py, h.poly)) {
          if (e.shiftKey) heights[h.i][h.j] = Math.max(0, heights[h.i][h.j] - 1);
          else heights[h.i][h.j] = (heights[h.i][h.j] + 1) % 4;
          drawSurface();
          break;
        }
      }
    });

    modeBtns.forEach((b) => {
      b.addEventListener('click', () => {
        mode = b.dataset.vbkpMode;
        modeBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        drawSurface();
      });
    });

    const resetBtn = document.getElementById('vbkp-reset');
    const bumpBtn = document.getElementById('vbkp-bump');
    if (resetBtn) resetBtn.addEventListener('click', () => {
      for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) heights[i][j] = 0;
      drawSurface();
    });
    if (bumpBtn) bumpBtn.addEventListener('click', () => {
      heights[1][1] = 2; heights[1][2] = 1; heights[2][1] = 1; heights[2][2] = 3;
      drawSurface();
    });

    window.addEventListener('resize', drawSurface);
    heights[1][1] = 1; heights[2][2] = 2;
    drawSurface();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initVBKPViz);
  else initVBKPViz();
})();
