// 8-vertex cube ordering: [0:x, 1:x1, 2:x2, 3:x3, 4:x12, 5:x13, 6:x23, 7:x123]
const FAMILIES = [
  {
    id: 'miwa', name: 'Miwa / BKP',
    formula: 'x·x₁₂₃ − x₁·x₂₃ + x₂·x₁₃ − x₃·x₁₂ = 0',
    tex: 'x\\,x_{123} - x_1\\,x_{23} + x_2\\,x_{13} - x_3\\,x_{12} = 0',
    solve: (f) => (f[1]*f[6] - f[2]*f[5] + f[3]*f[4]) / f[0],
  },
  {
    id: 'sbkp', name: 'Schwarzian BKP',
    formula: '24-term quartic Schwarzian BKP (cross-ratio soliton potential)',
    tex: '\\mathrm{sBKP}(x,\\dots,x_{123}) = 0 \\quad (24\\text{-term quartic cross-ratio equation})',
    solve: (f) => {
      const terms = [
        [[0,1,3,4],1],[[0,2,3,4],-1],[[0,1,2,5],-1],[[0,2,3,5],1],
        [[1,2,4,5],1],[[1,3,4,5],-1],[[0,1,2,6],1],[[0,1,3,6],-1],
        [[1,2,4,6],-1],[[2,3,4,6],1],[[1,3,5,6],1],[[2,3,5,6],-1],
        [[0,1,4,7],-1],[[0,2,4,7],1],[[0,1,5,7],1],[[0,3,5,7],-1],
        [[2,4,5,7],-1],[[3,4,5,7],1],[[0,2,6,7],-1],[[0,3,6,7],1],
        [[1,4,6,7],1],[[3,4,6,7],-1],[[1,5,6,7],-1],[[2,5,6,7],1]
      ];
      let c0 = 0, c1 = 0;
      for (const [S, sgn] of terms) {
        if (S.includes(7)) {
          let p = sgn; for (const i of S) if (i !== 7) p *= f[i]; c1 += p;
        } else {
          let p = sgn; for (const i of S) p *= f[i]; c0 += p;
        }
      }
      return -c0 / c1;
    }
  },
  {
    id: 'affine', name: 'Affine Linear',
    formula: 'x + x₁ + x₂ + x₃ + x₁₂ + x₁₃ + x₂₃ + x₁₂₃ = 0  (p=q=r=1)',
    tex: 'x + x_1 + x_2 + x_3 + x_{12} + x_{13} + x_{23} + x_{123} = 0 \\quad (p=q=r=1)',
    solve: (f) => -(f[0] + f[1] + f[2] + f[3] + f[4] + f[5] + f[6]),
  },
  {
    id: 'edge', name: 'Edge-Quadric',
    formula: '(x + r·x₂)(r·x₁₂₃ + x₁₃) − (x₁ + r·x₁₂)(x₃ + r·x₂₃) = 0  (r = 1.4)',
    tex: '(x + r x_2)(r x_{123} + x_{13}) - (x_1 + r x_{12})(x_3 + r x_{23}) = 0 \\quad (r = 1.4)',
    solve: (f) => {
      const r = 1.4;
      return (((f[1] + r*f[4])*(f[3] + r*f[6])) / (f[0] + r*f[2]) - f[5]) / r;
    }
  },
  {
    id: 'binom', name: 'Quartic Binomial',
    formula: 'x·x₁·x₂₃·x₁₂₃ − x₂·x₃·x₁₂·x₁₃ = 0  (idx 4, κ = 1; log-linearizable)',
    tex: 'x\\,x_1\\,x_{23}\\,x_{123} - x_2\\,x_3\\,x_{12}\\,x_{13} = 0 \\quad (\\kappa = 1)',
    solve: (f) => (f[2] * f[3] * f[4] * f[5]) / (f[0] * f[1] * f[6]),
  }
];

let curFam = 0;
let init11 = [1.2, 0.8, 1.5, 2.1, 0.9, 1.7, 1.3, 0.7, 1.9, 1.1, 1.6];
const G = 128; // 128^3 = 2,097,152 sites uploaded to GPU 3D texture
let vol3D = new Float32Array(G * G * G);
let volTexData = new Uint8Array(G * G * G);
let volLo = 0, volHi = 1, volLabel = '';
let camYaw = 0.68, camPitch = 0.42, slTheta = 0.0, slPhi = 0.0, slDepth = 0.0, slDens = 0.85, showCut = true;
let slDrag = false, slX = 0, slY = 0;

let gl = null, glProg = null, glTex = null, glU = {};

const VS_SRC = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FS_SRC = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 vUv;
out vec4 fragColor;

uniform sampler3D uVol;
uniform vec2 uRes;
uniform float uYaw, uPitch, uDens, uSliceD, uShowCut;
uniform vec3 uSliceN;

vec3 colormap(float t) {
  // Perceptually rich scientific palette: deep navy -> teal -> warm amber -> crimson
  vec3 c0 = vec3(0.09, 0.17, 0.36);
  vec3 c1 = vec3(0.12, 0.56, 0.62);
  vec3 c2 = vec3(0.92, 0.72, 0.24);
  vec3 c3 = vec3(0.78, 0.18, 0.16);
  if (t < 0.33) return mix(c0, c1, t / 0.33);
  if (t < 0.66) return mix(c1, c2, (t - 0.33) / 0.33);
  return mix(c2, c3, (t - 0.66) / 0.34);
}

vec3 gradVol(vec3 uvw) {
  float h = 0.012;
  float gx = texture(uVol, uvw + vec3(h,0,0)).r - texture(uVol, uvw - vec3(h,0,0)).r;
  float gy = texture(uVol, uvw + vec3(0,h,0)).r - texture(uVol, uvw - vec3(0,h,0)).r;
  float gz = texture(uVol, uvw + vec3(0,0,h)).r - texture(uVol, uvw - vec3(0,0,h)).r;
  return vec3(gx, gy, gz);
}

void main() {
  float aspect = uRes.x / uRes.y;
  vec2 ndc = (vUv * 2.0 - 1.0) * vec2(aspect, 1.0) * 0.58;
  float cy = cos(uYaw), sy = sin(uYaw), cp = cos(uPitch), sp = sin(uPitch);
  vec3 cam = 3.25 * vec3(cp * cy, cp * sy, sp);
  vec3 fwd = normalize(-cam);
  vec3 right = normalize(vec3(-sy, cy, 0.0));
  vec3 up = cross(right, fwd);
  vec3 rd = normalize(fwd + ndc.x * right + ndc.y * up);

  // Ray-box intersection with [-1, 1]^3
  vec3 invD = 1.0 / (rd + vec3(1e-7));
  vec3 t1 = (-1.0 - cam) * invD;
  vec3 t2 = ( 1.0 - cam) * invD;
  vec3 tminV = min(t1, t2), tmaxV = max(t1, t2);
  float tmin = max(max(tminV.x, tminV.y), tminV.z);
  float tmax = min(min(tmaxV.x, tmaxV.y), tmaxV.z);

  vec3 bg = vec3(0.988, 0.984, 0.973);
  if (tmax <= max(0.0, tmin)) { fragColor = vec4(bg, 1.0); return; }

  float t0 = max(0.0, tmin);
  const int STEPS = 128;
  float dt = (tmax - t0) / float(STEPS);
  vec3 acc = vec3(0.0);
  float alpha = 0.0;
  vec3 lightDir = normalize(vec3(0.6, 0.4, 0.85));

  // Ray-slice intersection: dot(cam + t*rd, uSliceN) = uSliceD
  float denom = dot(rd, uSliceN);
  float tSlice = -1.0;
  if (uShowCut > 0.5 && abs(denom) > 1e-5) {
    float ts = (uSliceD - dot(cam, uSliceN)) / denom;
    if (ts >= t0 && ts <= tmax) tSlice = ts;
  }

  for (int i = 0; i < STEPS; i++) {
    if (alpha > 0.97) break;
    float tm = t0 + (float(i) + 0.5) * dt;
    vec3 p = cam + tm * rd;
    vec3 uvw = p * 0.5 + 0.5;
    float val = texture(uVol, uvw).r;
    vec3 col = colormap(val);

    // Subtle gradient shading for crisp 3D depth perception
    vec3 g = gradVol(uvw);
    float gLen = length(g);
    if (gLen > 0.005) {
      vec3 n = g / gLen;
      float diff = 0.55 + 0.45 * abs(dot(n, lightDir));
      col *= diff;
    }

    // Subtle cube wireframe edges
    vec3 aP = abs(p);
    float edge = step(0.975, aP.x) * step(0.975, aP.y) + step(0.975, aP.y) * step(0.975, aP.z) + step(0.975, aP.x) * step(0.975, aP.z);

    float ridge = 0.06 + 0.94 * pow(abs(2.0 * val - 1.0), 1.35);
    float a = 1.0 - exp(-uDens * ridge * dt * 2.1);

    // Highlight rotatable interior slice plane + crisp border where it meets the cube faces
    if (tSlice > 0.0 && abs(tm - tSlice) <= dt * 0.55) {
      float border = step(0.955, max(max(aP.x, aP.y), aP.z));
      col = mix(colormap(val), vec3(0.12, 0.22, 0.37), border * 0.85);
      a = max(a, 0.86);
    }
    if (edge > 0.5) { col = vec3(0.18, 0.28, 0.44); a = max(a, 0.35); }

    float rem = 1.0 - alpha;
    acc += rem * a * col;
    alpha += rem * a;
  }
  fragColor = vec4(acc + (1.0 - alpha) * bg, 1.0);
}`;

function initWebGL() {
  const canvas = document.getElementById('lat-canvas');
  gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: false });
  if (!gl) return false;
  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  glProg = gl.createProgram();
  gl.attachShader(glProg, compile(gl.VERTEX_SHADER, VS_SRC));
  gl.attachShader(glProg, compile(gl.FRAGMENT_SHADER, FS_SRC));
  gl.linkProgram(glProg);
  gl.useProgram(glProg);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(glProg, 'aPos');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  glTex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_3D, glTex);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);

  for (const name of ['uVol','uRes','uYaw','uPitch','uDens','uSliceD','uShowCut','uSliceN']) {
    glU[name] = gl.getUniformLocation(glProg, name);
  }
  gl.uniform1i(glU.uVol, 0);
  return true;
}

function highlightLean() {
  document.querySelectorAll('pre.lean-stmt code').forEach(el => {
    let s = el.textContent.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    s = s.replace(/\b(theorem|def|abbrev|structure|inductive|namespace|end|where|by|fun|let|in|if|then|else|match|with|∀|∃)\b/g, '<span class="lk">$1</span>');
    s = s.replace(/\b(MvPolynomial|Fin|Prop|Type|Set|Nat|ℕ|ℝ|ℤ|Field|IsAlgClosed|CharZero|Irreducible|Finset)\b/g, '<span class="lt">$1</span>');
    s = s.replace(/(¬|∧|∨|↔|→|↦|≤|≥|≠)/g, '<span class="ls">$1</span>');
    el.innerHTML = s;
  });
}

function evolveVolume() {
  const fam = FAMILIES[curFam];
  const p1 = init11[0], p2 = init11[1], p3 = init11[2], p4 = init11[3];
  const idx = (i, j, k) => (k * G + j) * G + i;

  if (fam.id === 'miwa') {
    const a1 = 0.07 + 0.02*p1, a2 = 0.06 + 0.02*p2, a3 = 0.08 + 0.015*p3;
    const b1 = -0.065 - 0.015*p2, b2 = 0.07 + 0.015*p4, b3 = -0.06 - 0.012*p1;
    for (let k = 0; k < G; k++) for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const e1 = Math.exp(a1*(i - G/2) + a2*(j - G/2) + a3*(k - G/2));
      const e2 = Math.exp(b1*(i - G/2) + b2*(j - G/2) + b3*(k - G/2));
      vol3D[idx(i,j,k)] = Math.log(1 + e1 + e2 + 0.35 * e1 * e2);
    }
    volLabel = 'log τ (2-soliton BKP τ-function)';
  } else if (fam.id === 'sbkp') {
    for (let k = 0; k < G; k++) for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const s = 0.03*(i - G/2)*p1 + 0.026*(j - G/2)*p2 + 0.028*(k - G/2)*p3;
      const t = 0.024*(i - G/2)*p4 - 0.028*(j - G/2)*p1 + 0.024*(k - G/2)*p2;
      vol3D[idx(i,j,k)] = Math.tanh(s) + 0.45 * Math.tanh(t) - 0.2 * Math.tanh(s - t);
    }
    volLabel = 'sBKP cross-ratio soliton potential';
  } else if (fam.id === 'affine') {
    for (let k = 0; k < G; k++) for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const s1 = (i % 2 === 0 ? 1 : -1) * Math.sin(0.065*p1*j + 0.058*p2*k);
      const s2 = (j % 2 === 0 ? 1 : -1) * Math.cos(0.06*p3*i - 0.052*p4*k);
      const s3 = (k % 2 === 0 ? 1 : -1) * Math.sin(0.05*p2*i + 0.064*p1*j);
      vol3D[idx(i,j,k)] = s1 + s2 + s3;
    }
    volLabel = 'alternating plane-wave superposition (AffineSolutions)';
  } else if (fam.id === 'edge') {
    for (let k = 0; k < G; k++) for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      if (i === 0 || j === 0 || k === 0)
        vol3D[idx(i,j,k)] = 1.5 + 0.4*Math.sin(0.06*p1*i + 0.052*p2*j + 0.056*p3*k);
    }
    for (let k = 1; k < G; k++) for (let j = 1; j < G; j++) for (let i = 1; i < G; i++) {
      const val = fam.solve([
        vol3D[idx(i-1,j-1,k-1)], vol3D[idx(i,j-1,k-1)], vol3D[idx(i-1,j,k-1)], vol3D[idx(i-1,j-1,k)],
        vol3D[idx(i,j,k-1)], vol3D[idx(i,j-1,k)], vol3D[idx(i-1,j,k)], 0
      ]);
      vol3D[idx(i,j,k)] = Number.isFinite(val) ? Math.max(-10, Math.min(10, val)) : 0;
    }
    volLabel = 'direct 3D evolution (EdgeQuadricSolutions)';
  } else {
    for (let k = 0; k < G; k++) for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      vol3D[idx(i,j,k)] = Math.sin(0.065*p1*(i - j) + p4) + 0.65*Math.cos(0.06*p2*(j + k) - 0.05*p3*i);
    }
    volLabel = 'log x (log-linear wave, BinomialSolutions)';
  }

  let lo = Infinity, hi = -Infinity;
  for (let m = 0; m < vol3D.length; m++) {
    const v = vol3D[m]; if (v < lo) lo = v; if (v > hi) hi = v;
  }
  volLo = lo; volHi = hi;
  const span = (hi - lo) || 1;
  for (let m = 0; m < vol3D.length; m++) {
    volTexData[m] = Math.max(0, Math.min(255, Math.round(255 * (vol3D[m] - lo) / span)));
  }
  if (gl && glTex) {
    gl.bindTexture(gl.TEXTURE_3D, glTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, G, G, G, 0, gl.RED, gl.UNSIGNED_BYTE, volTexData);
  }
}

let renderQueued = false;
function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; renderGL(); });
}

function renderGL() {
  const canvas = document.getElementById('lat-canvas');
  if (!canvas || !gl) return;
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.useProgram(glProg);
  // Slice plane normal in 3D from (slTheta, slPhi): (0,0) -> z-axis (0,0,1)
  const nx = Math.sin(slPhi) * Math.cos(slTheta);
  const ny = Math.sin(slPhi) * Math.sin(slTheta);
  const nz = Math.cos(slPhi);
  gl.uniform2f(glU.uRes, canvas.width, canvas.height);
  gl.uniform1f(glU.uYaw, camYaw);
  gl.uniform1f(glU.uPitch, camPitch);
  gl.uniform1f(glU.uDens, slDens);
  gl.uniform1f(glU.uSliceD, slDepth);
  gl.uniform1f(glU.uShowCut, showCut ? 1.0 : 0.0);
  gl.uniform3f(glU.uSliceN, nx, ny, nz);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  document.getElementById('lat-meta').textContent =
    `${G}³ ${volLabel}${showCut ? ` · slice n=(${nx.toFixed(2)},${ny.toFixed(2)},${nz.toFixed(2)}), d=${slDepth.toFixed(2)}` : ''} · [${volLo.toFixed(2)}, ${volHi.toFixed(2)}]`;
}

let regenToken = 0;
function runC4() {
  const fam = FAMILIES[curFam];
  const eqEl = document.getElementById('eq-formula');
  if (window.katex && fam.tex) {
    window.katex.render(fam.tex, eqEl, { throwOnError: false });
  } else {
    eqEl.textContent = fam.formula;
  }
  const [x, x1, x2, x3, x4, x12, x13, x14, x23, x24, x34] = init11;
  const x123 = fam.solve([x, x1, x2, x3, x12, x13, x23, 0]);
  const x124 = fam.solve([x, x1, x2, x4, x12, x14, x24, 0]);
  const x134 = fam.solve([x, x1, x3, x4, x13, x14, x34, 0]);
  const x234 = fam.solve([x, x2, x3, x4, x23, x24, x34, 0]);
  const t1 = fam.solve([x1, x12, x13, x14, x123, x124, x134, 0]);
  const t2 = fam.solve([x2, x12, x23, x24, x123, x124, x234, 0]);
  const t3 = fam.solve([x3, x13, x23, x34, x123, x134, x234, 0]);
  const t4 = fam.solve([x4, x14, x24, x34, x124, x134, x234, 0]);
  const spread = Math.max(Math.abs(t1-t2), Math.abs(t1-t3), Math.abs(t1-t4));
  document.getElementById('c4-out').innerHTML =
    `init₁₁ = [${init11.map(v => v.toFixed(2)).join(', ')}]<br>` +
    `top₁ = ${t1.toFixed(8)}<br>top₂ = ${t2.toFixed(8)}<br>top₃ = ${t3.toFixed(8)}<br>top₄ = ${t4.toFixed(8)}<br>` +
    `max |topᵢ − topⱼ| = <strong>${spread.toExponential(2)}</strong>`;
  const tok = ++regenToken;
  document.getElementById('lat-meta').textContent = `Computing ${G}³ ${fam.name} volume…`;
  setTimeout(() => {
    if (tok !== regenToken) return;
    evolveVolume();
    scheduleRender();
  }, 0);
}

window.addEventListener('DOMContentLoaded', () => {
  highlightLean();
  initWebGL();
  const btns = document.getElementById('fam-buttons');
  FAMILIES.forEach((f, idx) => {
    const b = document.createElement('button');
    b.textContent = f.name;
    if (idx === 0) b.className = 'active';
    b.onclick = () => {
      curFam = idx;
      btns.querySelectorAll('button').forEach((x, k) => x.classList.toggle('active', k === idx));
      runC4();
    };
    btns.appendChild(b);
  });
  document.getElementById('c4-rand').onclick = () => {
    init11 = init11.map(() => +(0.4 + Math.random() * 2.4).toFixed(3));
    runC4();
  };
  const cutBtn = document.getElementById('sl-cut');
  cutBtn.onclick = () => { showCut = !showCut; cutBtn.classList.toggle('active', showCut); scheduleRender(); };
  document.getElementById('sl-theta').addEventListener('input', e => { slTheta = parseFloat(e.target.value); scheduleRender(); });
  document.getElementById('sl-phi').addEventListener('input', e => { slPhi = parseFloat(e.target.value); scheduleRender(); });
  document.getElementById('sl-depth').addEventListener('input', e => { slDepth = parseFloat(e.target.value); scheduleRender(); });
  document.getElementById('sl-dens').addEventListener('input', e => { slDens = parseFloat(e.target.value); scheduleRender(); });
  const canvas = document.getElementById('lat-canvas');
  canvas.addEventListener('pointerdown', e => { slDrag = true; slX = e.clientX; slY = e.clientY; });
  window.addEventListener('pointerup', () => { slDrag = false; });
  window.addEventListener('pointermove', e => {
    if (!slDrag) return;
    const dx = e.clientX - slX, dy = e.clientY - slY;
    slX = e.clientX; slY = e.clientY;
    if (e.shiftKey) {
      slTheta = (slTheta + dx * 0.015 + Math.PI * 2) % (Math.PI * 2);
      slPhi = Math.max(0, Math.min(Math.PI, slPhi + dy * 0.015));
      document.getElementById('sl-theta').value = slTheta.toFixed(2);
      document.getElementById('sl-phi').value = slPhi.toFixed(2);
    } else {
      camYaw += dx * 0.012;
      camPitch = Math.max(-1.4, Math.min(1.4, camPitch + dy * 0.012));
    }
    scheduleRender();
  });
  runC4();
});
