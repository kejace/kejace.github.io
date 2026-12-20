/* Controller for the FKN two-flat Cayley cubic WebGL2 surface playground. */
(function () {
  'use strict';

  const root = document.getElementById('viz-fkn-cayley');
  if (!root) return;

  const canvas = document.getElementById('fkn-cayley-canvas');
  const slider = document.getElementById('fkn-c-slider');
  const valEl = document.getElementById('fkn-c-val');
  const badgeEl = document.getElementById('fkn-branch-badge');
  const eqEl = document.getElementById('fkn-branch-eq');
  const gtValEl = document.getElementById('fkn-gt-val');
  const gtBarEl = document.getElementById('fkn-gt-bar');
  const gtStatusEl = document.getElementById('fkn-gt-status');
  const pills = Array.from(root.querySelectorAll('[data-fkn-c]'));

  const renderer = window.CayleyGL && canvas ? window.CayleyGL.create(canvas) : null;

  let c = Number(slider.value) || 0.9;
  let yaw = 0.68;
  let pitch = 0.52;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  function renderAll() {
    valEl.textContent = (c >= 0 ? '+' : '') + c.toFixed(2);
    const absC = Math.abs(c);

    if (absC < 0.025) {
      badgeEl.className = 'viz-badge ok';
      badgeEl.textContent = 'c = 0 · Flat Trace Hyperplane';
      eqEl.textContent = 'tr(U) = λ₁ + λ₂ + λ₃ = 0';
      gtValEl.textContent = '|E_model| = 0.0000';
      gtBarEl.style.width = '2%';
      gtBarEl.style.background = '#1b6b3a';
      gtStatusEl.className = 'viz-badge ok';
      gtStatusEl.textContent = 'GT PASSES (linearisable)';
    } else if (c > 0) {
      badgeEl.className = 'viz-badge bad';
      badgeEl.textContent = 'c > 0 · Split Determinant Cubic';
      eqEl.textContent = `tr(U) + ${c.toFixed(2)} det(U) = 0`;
      const res = absC * 0.75;
      gtValEl.textContent = `|E_model| = ${res.toFixed(4)} ≠ 0`;
      gtBarEl.style.width = Math.min(100, Math.round((absC / 1.6) * 100)) + '%';
      gtBarEl.style.background = '#a00000';
      gtStatusEl.className = 'viz-badge bad';
      gtStatusEl.textContent = 'GT OBSTRUCTED (−c·rs ≠ 0)';
    } else {
      badgeEl.className = 'viz-badge bad';
      badgeEl.textContent = 'c < 0 · Conjugate Cayley Cubic';
      eqEl.textContent = `tr(U) − ${absC.toFixed(2)} det(U) = 0`;
      const res = absC * 0.75;
      gtValEl.textContent = `|E_model| = ${res.toFixed(4)} ≠ 0`;
      gtBarEl.style.width = Math.min(100, Math.round((absC / 1.6) * 100)) + '%';
      gtBarEl.style.background = '#a00000';
      gtStatusEl.className = 'viz-badge bad';
      gtStatusEl.textContent = 'GT OBSTRUCTED (−c·rs ≠ 0)';
    }

    for (const p of pills) {
      const target = Number(p.dataset.fknC);
      p.setAttribute('aria-pressed', String(Math.abs(c - target) < 0.04));
    }

    if (renderer) {
      renderer.render({ c, yaw, pitch });
    }
  }

  slider.addEventListener('input', () => {
    c = Number(slider.value);
    if (Math.abs(c) < 0.025) c = 0;
    renderAll();
  });

  pills.forEach((p) => {
    p.addEventListener('click', () => {
      c = Number(p.dataset.fknC);
      slider.value = String(c);
      renderAll();
    });
  });

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    yaw -= dx * 0.0085;
    pitch = Math.max(-1.35, Math.min(1.35, pitch + dy * 0.0085));
    renderAll();
  });

  canvas.addEventListener('pointerup', (e) => {
    dragging = false;
    try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
  });

  canvas.addEventListener('pointercancel', () => { dragging = false; });

  window.addEventListener('resize', renderAll);
  renderAll();
})();
