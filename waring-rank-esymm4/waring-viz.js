(function () {
  "use strict";

  function binom(n, r) {
    if (r < 0 || r > n) return 0;
    if (r === 0 || r === n) return 1;
    let k = Math.min(r, n - r);
    let res = 1;
    for (let i = 1; i <= k; i++) res = (res * (n - k + i)) / i;
    return Math.round(res);
  }

  function W(k, m, w) {
    if (w <= k) {
      const sign = w % 2 === 0 ? 1 : -1;
      return sign * binom(m + 1 - k - w, k - w);
    }
    if (w > k && m - w <= k - 2) {
      const sign = (m - w + 1) % 2 === 0 ? 1 : -1;
      return sign * binom(w - k - 1, k - 2 - (m - w));
    }
    return 0;
  }

  function exactRank(n, k) {
    let s = 0;
    for (let i = 0; i <= k - 2; i++) s += binom(n - 1, i);
    return binom(n, k) + 2 * s;
  }

  function leeLower(n, k) {
    let s = 0;
    for (let i = 0; i <= k - 1; i++) s += binom(n - 1, i);
    return 2 * s;
  }

  function leeUpper(n, k) {
    let s = 0;
    for (let r = 0; r <= k; r++) s += binom(n, r);
    return s;
  }

  function factorialBig(d) {
    let f = 1n;
    for (let i = 2n; i <= BigInt(d); i++) f *= i;
    return f;
  }

  function esymmBig(d, xs) {
    const dp = new Array(d + 1).fill(0n);
    dp[0] = 1n;
    for (let i = 0; i < xs.length; i++) {
      const v = BigInt(xs[i]);
      const hi = Math.min(i + 1, d);
      for (let j = hi; j >= 1; j--) {
        dp[j] = dp[j] + dp[j - 1] * v;
      }
    }
    return dp[d];
  }

  function powBig(base, exp) {
    let b = base;
    let e = exp;
    let out = 1n;
    while (e > 0) {
      if (e & 1) out *= b;
      b *= b;
      e >>= 1;
    }
    return out;
  }

  // Exact BigInt evaluation of both sides of Proposition 3.3:
  // 2^(2k) * (2k)! * sigma_{2k, n}(x) = sum_{s in {+-1}^m} W_{k,m}(w(s)) * (2 x_0 + sum_{i=1}^m s_i x_i)^(2k)
  function verifyIdentityBig(k, xs) {
    const n = xs.length;
    const m = n - 1;
    const d = 2 * k;
    const scale = (1n << BigInt(d)) * factorialBig(d);
    const lhs = scale * esymmBig(d, xs);

    // Precompute W_{k,m}(w) as BigInt
    const wVals = new Array(m + 1);
    for (let w = 0; w <= m; w++) wVals[w] = BigInt(W(k, m, w));

    const x0 = 2n * BigInt(xs[0]);
    const tail = xs.slice(1).map((v) => BigInt(v));
    let totalTail = 0n;
    for (const v of tail) totalTail += v;

    let rhs = 0n;
    let termsUsed = 0;

    // Enumerate only subsets I of [m] with |I| = w where W(k, m, w) != 0
    function visitSubsets(w, start, curNegSum) {
      if (w === 0) {
        const lin = x0 + totalTail - 2n * curNegSum;
        rhs += wVals[curTargetW] * powBig(lin, d);
        termsUsed++;
        return;
      }
      for (let i = start; i <= m - w; i++) {
        visitSubsets(w - 1, i + 1, curNegSum + tail[i]);
      }
    }

    let curTargetW = 0;
    for (let w = 0; w <= m; w++) {
      if (wVals[w] === 0n) continue;
      curTargetW = w;
      visitSubsets(w, 0, 0n);
    }

    return { lhs, rhs, diff: lhs - rhs, termsUsed, scale };
  }

  // Export for Node.js self-test if running outside browser
  if (typeof window === "undefined") {
    module.exports = { binom, W, exactRank, leeLower, leeUpper, verifyIdentityBig };
    return;
  }

  const canvas = document.getElementById("waring-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  const nSlider = document.getElementById("waring-n");
  const nValEl = document.getElementById("waring-n-val");
  const kButtons = Array.from(document.querySelectorAll("[data-k]"));
  const randBtn = document.getElementById("waring-rand");

  const exactEl = document.getElementById("w-exact");
  const borderEl = document.getElementById("w-border");
  const boundsEl = document.getElementById("w-bounds");
  const layerEl = document.getElementById("w-layer");
  const badgeEl = document.getElementById("w-check-badge");
  const ptEl = document.getElementById("w-point");
  const evalEl = document.getElementById("w-eval");

  let state = {
    k: 2,
    n: 6,
    selectedW: null,
    x: [1, -2, 3, -1, 2, 1],
    barRects: [],
  };

  function makeDefaultPoint(n) {
    const seed = [1, -2, 3, -1, 2, 1, -3, 2, -1, 4];
    return seed.slice(0, n);
  }

  function makeRandomPoint(n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      let v = Math.floor(Math.random() * 7) - 3;
      if (v === 0) v = i % 2 === 0 ? 1 : -1;
      out.push(v);
    }
    return out;
  }

  function setK(newK) {
    state.k = newK;
    const minN = 2 * newK;
    const maxN = 10;
    nSlider.min = String(minN);
    nSlider.max = String(maxN);
    if (state.n < minN) state.n = minN;
    if (state.n > maxN) state.n = maxN;
    nSlider.value = String(state.n);
    state.selectedW = null;
    state.x = makeDefaultPoint(state.n);
    for (const btn of kButtons) {
      btn.setAttribute("aria-pressed", String(Number(btn.dataset.k) === newK));
    }
    update();
  }

  function formatBigCompact(v) {
    const s = v.toString();
    if (s.length <= 18) return s;
    const sign = s[0] === "-" ? "-" : "";
    const digits = sign ? s.slice(1) : s;
    return `${sign}${digits.slice(0, 6)}...${digits.slice(-4)} (${digits.length} digits)`;
  }

  function updateSidebar() {
    const { k, n } = state;
    const m = n - 1;
    const U = exactRank(n, k);
    const cat = binom(n, k);
    const L = leeLower(n, k);
    const Ulee = leeUpper(n, k);
    const saved = binom(n - 1, k - 1);

    nValEl.textContent = `n = ${n}`;
    exactEl.textContent = `${U} terms`;
    if (k === 2) {
      borderEl.innerHTML = `Complex border rank <u>rank</u><sub>&#8450;</sub>(&sigma;<sub>4,${n}</sub>) = <strong>${U}</strong> (Theorem 1.6)`;
    } else {
      borderEl.innerHTML = `Unweighted complex rank = weighted rank over any char-0 field (Theorem 1.1)`;
    }

    const gapSign = L < cat ? " (below catalecticant!)" : "";
    boundsEl.innerHTML =
      `Middle catalecticant C(${n},${k}) = <strong>${cat}</strong><br>` +
      `Lee lower L(${n},${k}) = <strong>${L}</strong>${gapSign}<br>` +
      `Lee upper &sum;C(${n},r) = <strong>${Ulee}</strong> &rarr; saves <strong>${saved}</strong>`;

    if (state.selectedW !== null && state.selectedW <= m) {
      const w = state.selectedW;
      const wv = W(k, m, w);
      const cnt = binom(m, w);
      const region =
        w <= k
          ? "Lower cap (w &le; k)"
          : m - w <= k - 2
            ? "Upper cap (m &minus; w &le; k &minus; 2)"
            : "Zero-weight gap (omitted)";
      layerEl.innerHTML =
        `<strong>w = ${w}</strong> &middot; ${region}<br>` +
        `Weight W<sub>${k},${m}</sub>(${w}) = <strong>${wv}</strong> &middot; Layer size C(${m},${w}) = <strong>${cnt}</strong>`;
    } else {
      layerEl.textContent =
        "Click any bar on the top chart to inspect its layer weight W(w) and count C(m, w).";
    }

    const check = verifyIdentityBig(k, state.x);
    const ok = check.diff === 0n && check.termsUsed === U;
    badgeEl.textContent = ok ? "EXACT MATCH · RESIDUAL = 0" : "MISMATCH";
    badgeEl.className = ok ? "viz-badge ok" : "viz-badge bad";
    ptEl.textContent = `x = (${state.x.join(", ")})`;
    evalEl.textContent =
      `2^${2 * k}·(${2 * k})!·σ = ${formatBigCompact(check.lhs)} | ` +
      `Sum (${check.termsUsed} terms) = ${formatBigCompact(check.rhs)}`;
  }

  function draw() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(300, Math.floor(rect.width));
    const height = Math.max(340, Math.floor(rect.height));
    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);

    const { k, n } = state;
    const m = n - 1;

    // --- TOP PANEL: Weight spectrum W_{k,m}(w) ---
    const padL = 46;
    const padR = 16;
    const topY = 24;
    const topH = 148;
    const plotW = width - padL - padR;

    ctx.fillStyle = "#1e3a5f";
    ctx.font = "700 11px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "left";
    ctx.fillText(`Weight spectrum W_{${k},${m}}(w) across Hamming weight w = 0..${m}`, padL, 15);

    const weights = [];
    let maxAbs = 1;
    for (let w = 0; w <= m; w++) {
      const v = W(k, m, w);
      weights.push(v);
      if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
    }

    const zeroY = topY + topH * 0.54;
    const scaleY = (topH * 0.42) / maxAbs;

    // Horizontal axis
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, zeroY);
    ctx.lineTo(padL + plotW, zeroY);
    ctx.stroke();

    const slotW = plotW / (m + 1);
    const barW = Math.max(10, Math.min(34, slotW * 0.66));
    state.barRects = [];

    for (let w = 0; w <= m; w++) {
      const cx = padL + slotW * (w + 0.5);
      const x0 = cx - barW / 2;
      const v = weights[w];
      const isSelected = state.selectedW === w;

      if (v === 0) {
        // Dashed zero-gap box
        ctx.save();
        ctx.setLineDash([3, 2]);
        ctx.strokeStyle = isSelected ? "#1e3a5f" : "#cbd5e1";
        ctx.fillStyle = isSelected ? "rgba(30,58,95,0.08)" : "rgba(148,163,184,0.10)";
        ctx.fillRect(x0, zeroY - 12, barW, 24);
        ctx.strokeRect(x0, zeroY - 12, barW, 24);
        ctx.restore();
        ctx.fillStyle = "#64748b";
        ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.textAlign = "center";
        ctx.fillText("0", cx, zeroY + 3.5);
      } else {
        const bh = Math.max(8, Math.abs(v) * scaleY);
        const by = v > 0 ? zeroY - bh : zeroY;
        const inLower = w <= k;
        ctx.fillStyle = inLower
          ? v > 0
            ? "#1e3a5f"
            : "#2b6cb0"
          : v > 0
            ? "#c05621"
            : "#9b2c2c";
        ctx.fillRect(x0, by, barW, bh);
        if (isSelected) {
          ctx.strokeStyle = "#111111";
          ctx.lineWidth = 2;
          ctx.strokeRect(x0 - 1, by - 1, barW + 2, bh + 2);
        }
        ctx.fillStyle = "#111111";
        ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.textAlign = "center";
        ctx.fillText(String(v), cx, v > 0 ? by - 4 : by + bh + 10);
      }

      // w label
      ctx.fillStyle = isSelected ? "#111111" : "#525252";
      ctx.font = `${isSelected ? "700" : "500"} 10px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.textAlign = "center";
      ctx.fillText(`w=${w}`, cx, topY + topH + 8);

      state.barRects.push({ w, x: x0 - 4, y: topY, width: barW + 8, height: topH + 12 });
    }

    // Divider
    const divY = topY + topH + 22;
    ctx.strokeStyle = "#e6e2da";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(12, divY);
    ctx.lineTo(width - 12, divY);
    ctx.stroke();

    // --- BOTTOM PANEL: Rank growth vs n ---
    const botTitleY = divY + 15;
    const botY = divY + 26;
    const botH = height - botY - 26;
    const nMin = 2 * k;
    const nMax = 10;
    const ns = [];
    for (let nn = nMin; nn <= nMax; nn++) ns.push(nn);

    ctx.fillStyle = "#1e3a5f";
    ctx.font = "700 11px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "left";
    ctx.fillText(`Exact rank U(n,${k}) vs Lee bounds & catalecticant (n = ${nMin}..${nMax})`, padL, botTitleY);

    let maxVal = 1;
    for (const nn of ns) maxVal = Math.max(maxVal, leeUpper(nn, k));

    function xForN(nn) {
      if (ns.length === 1) return padL + plotW / 2;
      return padL + ((nn - nMin) / (nMax - nMin)) * plotW;
    }
    function yForVal(val) {
      return botY + botH - (val / maxVal) * (botH - 8);
    }

    // Gridlines
    ctx.strokeStyle = "#f1efe9";
    ctx.lineWidth = 1;
    for (let g = 0; g <= 3; g++) {
      const gy = botY + (botH * g) / 3;
      ctx.beginPath();
      ctx.moveTo(padL, gy);
      ctx.lineTo(padL + plotW, gy);
      ctx.stroke();
      const gv = Math.round(maxVal * (1 - g / 3));
      ctx.fillStyle = "#64748b";
      ctx.font = "500 9.5px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "right";
      ctx.fillText(String(gv), padL - 6, gy + 3);
    }

    function drawSeries(fn, color, dash, lw) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      if (dash) ctx.setLineDash(dash);
      ctx.beginPath();
      ns.forEach((nn, idx) => {
        const px = xForN(nn);
        const py = yForVal(fn(nn, k));
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();
    }

    drawSeries((nn, kk) => leeUpper(nn, kk), "#94a3b8", [4, 3], 1.5);
    drawSeries((nn, kk) => binom(nn, kk), "#1b6b3a", [2, 2], 1.5);
    drawSeries((nn, kk) => leeLower(nn, kk), "#c05621", [5, 3], 1.5);
    drawSeries((nn, kk) => exactRank(nn, kk), "#1e3a5f", null, 2.4);

    // Highlight current n
    const curX = xForN(n);
    ctx.strokeStyle = "rgba(30,58,95,0.22)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(curX, botY);
    ctx.lineTo(curX, botY + botH);
    ctx.stroke();

    const pts = [
      { v: leeUpper(n, k), c: "#94a3b8" },
      { v: exactRank(n, k), c: "#1e3a5f" },
      { v: binom(n, k), c: "#1b6b3a" },
      { v: leeLower(n, k), c: "#c05621" },
    ];
    for (const p of pts) {
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.arc(curX, yForVal(p.v), p.c === "#1e3a5f" ? 4.2 : 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // x-axis labels
    ctx.fillStyle = "#525252";
    ctx.font = "500 10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "center";
    for (const nn of ns) {
      ctx.fillStyle = nn === n ? "#1e3a5f" : "#525252";
      ctx.font = `${nn === n ? "700" : "500"} 10px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillText(`n=${nn}`, xForN(nn), botY + botH + 14);
    }

    // Compact legend
    const legend = [
      { label: "Lee upper", c: "#94a3b8" },
      { label: "Exact U(n,k)", c: "#1e3a5f" },
      { label: "Catalecticant", c: "#1b6b3a" },
      { label: "Lee lower", c: "#c05621" },
    ];
    let lx = padL + 6;
    const ly = botY + 10;
    ctx.font = "600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "left";
    for (const item of legend) {
      ctx.fillStyle = item.c;
      ctx.fillRect(lx, ly - 6, 8, 3);
      ctx.fillStyle = "#333";
      ctx.fillText(item.label, lx + 11, ly - 2);
      lx += ctx.measureText(item.label).width + 22;
    }
  }

  function update() {
    updateSidebar();
    draw();
  }

  kButtons.forEach((btn) => {
    btn.addEventListener("click", () => setK(Number(btn.dataset.k)));
  });

  nSlider.addEventListener("input", () => {
    state.n = Number(nSlider.value);
    state.selectedW = null;
    state.x = makeDefaultPoint(state.n);
    update();
  });

  randBtn.addEventListener("click", () => {
    state.x = makeRandomPoint(state.n);
    update();
  });

  canvas.addEventListener("click", (ev) => {
    const rect = canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    for (const r of state.barRects) {
      if (x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height) {
        state.selectedW = state.selectedW === r.w ? null : r.w;
        update();
        return;
      }
    }
  });

  window.addEventListener("resize", draw);
  setK(2);
})();
