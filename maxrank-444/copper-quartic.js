/* WebGL2 Copperplate & Clay implicit quartic surface renderer for maxrank-444.
 * Shading pipeline (GGX PBR, ACES tone mapping, archival Swiss copperplate
 * engraving with cross-hatching, latitude/cobalt-ink contours, silhouette
 * pen outline, and vermilion pencil-line overlay) adapted from hodge.computer.
 */
(function () {
  'use strict';

  const VS_SRC = `#version 300 es
precision highp float;
const vec2 VERTS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = VERTS[gl_VertexID];
  vUv = p;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

  const FS_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
layout(location = 0) out vec4 outColor;

uniform vec2 uResolution;
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamFwd;
uniform float uFov;
uniform float uThemeDark;

// Four 4x4 slice matrices for the affine chart:
// M(p) = (p.x * uM0 + p.y * uM1 + p.z * uM2 + uM3) + uPerturb * outer(uVecU, uVecV)
uniform mat4 uM0;
uniform mat4 uM1;
uniform mat4 uM2;
uniform mat4 uM3;
uniform vec4 uVecU;
uniform vec4 uVecV;
uniform float uPerturb;
uniform float uIsDouble;     // 1.0 when stratum has even multiplicity at t=0
uniform vec3 uPencilDir;     // unit direction of pencil line l(theta) through origin

const float PI = 3.14159265359;
const float TAU = 6.28318530718;
const float CLIP_R = 1.55;

mat4 evalMatrix(vec3 p) {
  mat4 M = p.x * uM0 + p.y * uM1 + p.z * uM2 + uM3;
  if (uPerturb > 1e-5) {
    // outer(uVecU, uVecV): column j is uVecV[j] * uVecU
    M += uPerturb * mat4(
      uVecV.x * uVecU,
      uVecV.y * uVecU,
      uVecV.z * uVecU,
      uVecV.w * uVecU
    );
  }
  return M;
}

float evalDet(vec3 p) {
  return determinant(evalMatrix(p));
}

// Effective signed field: for even-multiplicity strata near t = 0, shift slightly
// so double sheets (L^4, L^2 M^2, Q^2) render as crisp thin copperplate shells
// that visibly split apart as uPerturb increases.
float fieldVal(vec3 p) {
  float d = evalDet(p);
  float dblShift = uIsDouble * 0.012 * exp(-10.0 * uPerturb);
  return d - dblShift;
}

vec3 fieldGrad(vec3 p) {
  const float e = 0.0025;
  return vec3(
    evalDet(p + vec3(e, 0.0, 0.0)) - evalDet(p - vec3(e, 0.0, 0.0)),
    evalDet(p + vec3(0.0, e, 0.0)) - evalDet(p - vec3(0.0, e, 0.0)),
    evalDet(p + vec3(0.0, 0.0, e)) - evalDet(p - vec3(0.0, 0.0, e))
  ) / (2.0 * e);
}

// --- hodge.computer PBR + Copperplate helpers ---
float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float valueNoise3D(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i + vec3(0,0,0));
  float n100 = hash31(i + vec3(1,0,0));
  float n010 = hash31(i + vec3(0,1,0));
  float n110 = hash31(i + vec3(1,1,0));
  float n001 = hash31(i + vec3(0,0,1));
  float n101 = hash31(i + vec3(1,0,1));
  float n011 = hash31(i + vec3(0,1,1));
  float n111 = hash31(i + vec3(1,1,1));
  return mix(
    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
    f.z
  );
}

vec3 oklchPhase(float t, float L, float C) {
  float ang = TAU * t + 0.45;
  float a = C * cos(ang);
  float b = C * sin(ang);
  float l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  float m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  float s_ = L - 0.0894841775 * a - 1.2914855480 * b;
  float l = l_*l_*l_, m = m_*m_*m_, s = s_*s_*s_;
  vec3 rgb = vec3(
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  );
  return max(rgb, 0.0);
}

float distributionGGX(vec3 N, vec3 H, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float NdotH = max(dot(N, H), 0.0);
  float d = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / max(PI * d * d, 1e-5);
}

float geometrySchlickGGX(float NdotV, float roughness) {
  float r = roughness + 1.0;
  float k = (r * r) / 8.0;
  return NdotV / max(NdotV * (1.0 - k) + k, 1e-5);
}

float geometrySmith(vec3 N, vec3 V, vec3 L, float roughness) {
  return geometrySchlickGGX(max(dot(N, V), 0.0), roughness) *
         geometrySchlickGGX(max(dot(N, L), 0.0), roughness);
}

vec3 fresnelSchlick(float cosTheta, vec3 F0) {
  return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

vec3 pbrLight(vec3 N, vec3 V, vec3 L, vec3 lightColor, vec3 albedo, float roughness, float metallic) {
  vec3 H = normalize(V + L);
  float NdotL = max(dot(N, L), 0.0);
  float NdotV = max(dot(N, V), 0.0);
  vec3 F0 = mix(vec3(0.035), albedo, metallic);
  float NDF = distributionGGX(N, H, roughness);
  float G = geometrySmith(N, V, L, roughness);
  vec3 F = fresnelSchlick(max(dot(H, V), 0.0), F0);
  vec3 specular = (NDF * G * F) / max(4.0 * NdotV * NdotL, 0.002);
  vec3 kD = (1.0 - F) * (1.0 - metallic);
  return (kD * albedo / PI + specular) * lightColor * NdotL;
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

float isoLine(float value, float stepSize, float valueWidth, float widthPx) {
  float coord = value / stepSize;
  float fw = max(valueWidth / stepSize, 1e-5);
  float dist = abs(fract(coord - 0.5) - 0.5) / fw;
  float aliasFade = 1.0 - smoothstep(0.32, 0.72, fw);
  return (1.0 - smoothstep(widthPx - 0.45, widthPx + 0.55, dist)) * aliasFade;
}

// Ray-sphere intersection for bounding ball |p| <= R
vec2 intersectSphere(vec3 ro, vec3 rd, float R) {
  float b = dot(ro, rd);
  float c = dot(ro, ro) - R * R;
  float disc = b * b - c;
  if (disc < 0.0) return vec2(1.0, -1.0);
  float s = sqrt(disc);
  return vec2(max(0.0, -b - s), -b + s);
}

// Shortest distance from ray to pencil line l(theta) = { s * uPencilDir : |s| <= CLIP_R }
float rayToPencilLine(vec3 ro, vec3 rd, out float tRay, out float sLine) {
  vec3 d = normalize(uPencilDir);
  float a = 1.0;
  float b = dot(rd, d);
  float e = dot(ro, rd);
  float f = dot(ro, d);
  float denom = max(1.0 - b * b, 1e-5);
  tRay = (b * f - e) / denom;
  sLine = (f - b * e) / denom;
  sLine = clamp(sLine, -CLIP_R * 0.96, CLIP_R * 0.96);
  vec3 pLine = sLine * d;
  tRay = max(0.0, dot(pLine - ro, rd));
  vec3 pRay = ro + tRay * rd;
  return length(pRay - pLine);
}

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 ndc = vUv * vec2(aspect, 1.0);
  vec3 ro = uCamPos;
  vec3 rd = normalize(uCamFwd + ndc.x * uFov * uCamRight + ndc.y * uFov * uCamUp);

  // Archival warm parchment / deep bronze-slate background
  vec3 bgLight = mix(vec3(0.962, 0.938, 0.896), vec3(0.918, 0.882, 0.822), clamp(length(vUv) * 0.72, 0.0, 1.0));
  vec3 bgDark  = mix(vec3(0.052, 0.056, 0.072), vec3(0.024, 0.026, 0.038), clamp(length(vUv) * 0.72, 0.0, 1.0));
  vec3 bg = mix(bgLight, bgDark, uThemeDark);

  vec2 span = intersectSphere(ro, rd, CLIP_R);
  bool hit = false;
  float tHit = 1e9;
  vec3 pHit = vec3(0.0);

  if (span.x < span.y) {
    const int STEPS = 112;
    float dt = (span.y - span.x) / float(STEPS);
    float tPrev = span.x;
    float fPrev = fieldVal(ro + tPrev * rd);
    for (int i = 1; i <= STEPS; i++) {
      float tCur = span.x + dt * float(i);
      float fCur = fieldVal(ro + tCur * rd);
      if (fPrev == 0.0 || fCur == 0.0 || (fPrev < 0.0) != (fCur < 0.0)) {
        // 10-step bisection refinement for razor-sharp surface & derivatives
        float a = tPrev, b = tCur, fa = fPrev;
        for (int j = 0; j < 10; j++) {
          float m = 0.5 * (a + b);
          float fm = fieldVal(ro + m * rd);
          if ((fa < 0.0) == (fm < 0.0)) { a = m; fa = fm; } else { b = m; }
        }
        tHit = 0.5 * (a + b);
        pHit = ro + tHit * rd;
        hit = true;
        break;
      }
      tPrev = tCur;
      fPrev = fCur;
    }
  }

  // Evaluate screen-space derivatives cleanly across pixel quads
  vec3 pSafe = hit ? pHit : (ro + rd * max(span.x, 2.5));
  vec3 gRaw = fieldGrad(pSafe);
  float gLen = length(gRaw);
  vec3 N = gLen > 1e-6 ? (gRaw / gLen) : normalize(pSafe + vec3(0.001));
  vec3 V = -rd;
  if (dot(N, V) < 0.0) N = -N;

  float NdotV = max(dot(N, V), 0.0);
  float stereoR2 = dot(pSafe, pSafe);
  float sphereW = (stereoR2 - 1.0) / (1.0 + stereoR2);
  float dSphereW = fwidth(sphereW);
  float dNLen = length(fwidth(N));

  // Observable on the quartic surface: complex-like phase from cylindrical angle + slice coordinate
  float azim = fract(atan(pSafe.y, pSafe.x) / TAU + 1.0);
  float dAzim = (abs(pSafe.x * dFdx(pSafe.y) - pSafe.y * dFdx(pSafe.x)) +
                 abs(pSafe.x * dFdy(pSafe.y) - pSafe.y * dFdy(pSafe.x))) /
                (max(dot(pSafe.xy, pSafe.xy), 1e-6) * TAU);
  float logGrad = log2(max(gLen, 1e-4));
  float dLogGrad = fwidth(logGrad);

  // Singular locus / divisor-style vermilion accent where |grad f_C| is small OR pencil pierces surface
  float singProx = 1.0 - smoothstep(0.04, 0.28, gLen);
  vec3 dPen = normalize(uPencilDir);
  float distToPencil = length(pSafe - dot(pSafe, dPen) * dPen);
  float pierceProx = 1.0 - smoothstep(0.022, 0.075, distToPencil);
  float divisorCore = clamp(max(pierceProx, singProx * 0.55), 0.0, 1.0);
  float divisorCasing = (1.0 - smoothstep(0.055, 0.125, distToPencil)) * (1.0 - divisorCore);

  vec3 color = bg;

  if (hit) {
    vec2 hatchUV = gl_FragCoord.xy * mat2(0.866, -0.5, 0.5, 0.866);
    float edgeFade = 1.0 - smoothstep(0.84 * CLIP_R, 0.995 * CLIP_R, length(pHit));

    // Copperplate engraving: warm parchment / burnished copper rim, sepia & verdigris-teal contour ink
    const float inkStrength = 1.08;
    const float hatchAmount = 0.46;
    const float phaseTint = 0.22;
    vec3 paper = mix(vec3(0.945, 0.895, 0.805), vec3(0.835, 0.845, 0.865), uThemeDark);
    vec3 baseMat = mix(paper, oklchPhase(azim + 0.14, 0.73, 0.12), 0.36 * phaseTint);

    vec3 Lkey = normalize(vec3(0.66, 0.78, 0.98));
    float NdotL = max(dot(N, Lkey), 0.0);
    color = baseMat * mix(0.26, 0.18, uThemeDark);
    color += pbrLight(N, V, Lkey, mix(vec3(2.50, 2.26, 1.98), vec3(2.42, 2.38, 2.48), uThemeDark), baseMat, 0.50, 0.06);
    color += pbrLight(N, V, normalize(vec3(-0.85, 0.22, 0.52)), mix(vec3(0.84, 1.02, 1.12), vec3(0.76, 1.16, 1.32), uThemeDark), baseMat, 0.60, 0.02);
    color += pbrLight(N, V, normalize(vec3(0.08, -0.88, 0.36)), vec3(0.56, 0.50, 0.48), baseMat, 0.64, 0.02);

    float latMajor = isoLine(sphereW, 0.22, dSphereW, 0.92 * inkStrength);
    float latMinor = isoLine(sphereW, 0.0733, dSphereW, 0.48 * inkStrength) * 0.46;
    float rMask = smoothstep(0.08, 0.22, length(pHit.xy));
    float phaseMajor = isoLine(azim, 1.0 / 6.0, dAzim, 0.94 * inkStrength) * rMask;
    float phaseMinor = isoLine(azim, 1.0 / 18.0, dAzim, 0.48 * inkStrength) * rMask * 0.50;
    float modLine = isoLine(logGrad, 0.85, dLogGrad, 0.68 * inkStrength);

    float silEdge = smoothstep(0.36, 0.11, NdotV);
    float crease = smoothstep(0.16, 0.44, dNLen) * 0.72;
    float penOutline = clamp(max(silEdge * 0.96, crease) * inkStrength, 0.0, 1.0);

    float shadowMask = smoothstep(0.74, 0.22, NdotL);
    float deepShadow = smoothstep(0.42, 0.06, NdotL);
    float h1 = 1.0 - smoothstep(0.24, 0.46, abs(fract(hatchUV.x / 4.8) - 0.5) * 2.0);
    float h2 = 1.0 - smoothstep(0.22, 0.44, abs(fract(hatchUV.y / 5.4) - 0.5) * 2.0);
    float hatch = clamp((h1 * shadowMask * 0.68 + h2 * deepShadow * 0.62) * hatchAmount, 0.0, 0.88);

    vec3 inkCol = mix(vec3(0.052, 0.028, 0.018), vec3(0.014, 0.020, 0.026), uThemeDark);
    vec3 tealInk = mix(vec3(0.05, 0.31, 0.39), vec3(0.16, 0.66, 0.74), uThemeDark);
    float darkInk = clamp(max(max(latMajor * 0.90, latMinor), max(penOutline, hatch)), 0.0, 1.0);
    float obsInk = clamp(max(max(phaseMajor * 0.92, phaseMinor), modLine * 0.65), 0.0, 1.0);
    color = mix(color, tealInk, obsInk * 0.84);
    color = mix(color, inkCol, darkInk * 0.94);
    color += mix(vec3(0.94, 0.66, 0.44), vec3(0.86, 0.56, 0.34), uThemeDark) * pow(1.0 - NdotV, 4.0) * 0.62;

    color *= (1.0 - 0.80 * divisorCasing);
    color = mix(color, vec3(2.35, 0.62, 0.20) * mix(1.0, 1.15, uThemeDark), divisorCore * 0.88);

    color = aces(color);
    color = pow(color, vec3(1.0 / 2.2));
    color = mix(bg, color, edgeFade);
  }

  // Draw the pencil line l(theta) in burnished-copper ink (occluded smoothly behind the surface)
  float tLine, sLine;
  float dLine = rayToPencilLine(ro, rd, tLine, sLine);
  float lineRad = 0.014;
  float lineMask = 1.0 - smoothstep(lineRad * 0.55, lineRad * 1.35, dLine);
  if (lineMask > 0.001) {
    bool inFront = (!hit) || (tLine < tHit + 0.02);
    vec3 penCol = mix(vec3(0.76, 0.28, 0.12), vec3(0.96, 0.48, 0.24), uThemeDark);
    color = mix(color, penCol, lineMask * (inFront ? 0.92 : 0.22));
  }

  outColor = vec4(color, 1.0);
}`;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.warn('copper-quartic shader compile error:', gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function toColMajor(mat4x4) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        out[c * 4 + r] = mat4x4[r][c];
      }
    }
    return out;
  }

  function createCopperQuarticRenderer(canvas) {
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      depth: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) return null;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VS_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FS_SRC);
    if (!vs || !fs) return null;

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('copper-quartic link error:', gl.getProgramInfoLog(prog));
      gl.deleteProgram(prog);
      return null;
    }

    const vao = gl.createVertexArray();
    const loc = {
      uResolution: gl.getUniformLocation(prog, 'uResolution'),
      uCamPos: gl.getUniformLocation(prog, 'uCamPos'),
      uCamRight: gl.getUniformLocation(prog, 'uCamRight'),
      uCamUp: gl.getUniformLocation(prog, 'uCamUp'),
      uCamFwd: gl.getUniformLocation(prog, 'uCamFwd'),
      uFov: gl.getUniformLocation(prog, 'uFov'),
      uThemeDark: gl.getUniformLocation(prog, 'uThemeDark'),
      uM0: gl.getUniformLocation(prog, 'uM0'),
      uM1: gl.getUniformLocation(prog, 'uM1'),
      uM2: gl.getUniformLocation(prog, 'uM2'),
      uM3: gl.getUniformLocation(prog, 'uM3'),
      uVecU: gl.getUniformLocation(prog, 'uVecU'),
      uVecV: gl.getUniformLocation(prog, 'uVecV'),
      uPerturb: gl.getUniformLocation(prog, 'uPerturb'),
      uIsDouble: gl.getUniformLocation(prog, 'uIsDouble'),
      uPencilDir: gl.getUniformLocation(prog, 'uPencilDir'),
    };

    function render(params) {
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(200, Math.round(rect.width || canvas.clientWidth || 400));
      const cssH = Math.max(200, Math.round(rect.height || canvas.clientHeight || 320));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pw = Math.floor(cssW * dpr);
      const ph = Math.floor(cssH * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }

      gl.viewport(0, 0, pw, ph);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);

      // Orbit camera at distance 3.6 looking at origin
      const dist = 3.65;
      const cy = Math.cos(params.yaw), sy = Math.sin(params.yaw);
      const cp = Math.cos(params.pitch), sp = Math.sin(params.pitch);
      const camPos = [dist * cp * sy, dist * sp, dist * cp * cy];
      // Forward = -normalize(camPos)
      const invL = 1 / Math.hypot(camPos[0], camPos[1], camPos[2]);
      const fwd = [-camPos[0] * invL, -camPos[1] * invL, -camPos[2] * invL];
      // Right = normalize(cross(fwd, worldUp))
      let rx = -fwd[2], ry = 0, rz = fwd[0];
      const rL = Math.hypot(rx, ry, rz) || 1;
      rx /= rL; rz /= rL;
      // Up = cross(right, fwd)
      const ux = ry * fwd[2] - rz * fwd[1];
      const uy = rz * fwd[0] - rx * fwd[2];
      const uz = rx * fwd[1] - ry * fwd[0];

      gl.uniform2f(loc.uResolution, pw, ph);
      gl.uniform3f(loc.uCamPos, camPos[0], camPos[1], camPos[2]);
      gl.uniform3f(loc.uCamRight, rx, ry, rz);
      gl.uniform3f(loc.uCamUp, ux, uy, uz);
      gl.uniform3f(loc.uCamFwd, fwd[0], fwd[1], fwd[2]);
      gl.uniform1f(loc.uFov, 0.56);
      gl.uniform1f(loc.uThemeDark, params.dark ? 1.0 : 0.0);

      gl.uniformMatrix4fv(loc.uM0, false, toColMajor(params.M[0]));
      gl.uniformMatrix4fv(loc.uM1, false, toColMajor(params.M[1]));
      gl.uniformMatrix4fv(loc.uM2, false, toColMajor(params.M[2]));
      gl.uniformMatrix4fv(loc.uM3, false, toColMajor(params.M[3]));
      gl.uniform4fv(loc.uVecU, new Float32Array(params.u));
      gl.uniform4fv(loc.uVecV, new Float32Array(params.v));
      gl.uniform1f(loc.uPerturb, params.t);
      gl.uniform1f(loc.uIsDouble, params.isDouble ? 1.0 : 0.0);
      gl.uniform3fv(loc.uPencilDir, new Float32Array(params.pencilDir));

      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    return { render };
  }

  window.CopperQuartic = { create: createCopperQuarticRenderer };
})();
