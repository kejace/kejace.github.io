/* WebGL2 implicit surface renderer for the FKN two-flat Cayley pencil:
 *   f_c(x, y, z) = x + y + z + c * x * y * z = 0
 * Uses the same GGX PBR, ACES tone mapping, contour-ink, and silhouette-outline
 * ray-marching pipeline as maxrank-444, highlighting the three invariant lines
 * {x = 0, y + z = 0}, {y = 0, x + z = 0}, {z = 0, x + y = 0} that stay fixed
 * as the flat trace hyperplane (c = 0) bends into the Cayley cubic (c != 0).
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
uniform float uParamC;

const float PI = 3.14159265359;
const float TAU = 6.28318530718;
const float CLIP_R = 1.60;

float fieldVal(vec3 p) {
  return p.x + p.y + p.z + uParamC * p.x * p.y * p.z;
}

vec3 fieldGrad(vec3 p) {
  return vec3(
    1.0 + uParamC * p.y * p.z,
    1.0 + uParamC * p.x * p.z,
    1.0 + uParamC * p.x * p.y
  );
}

vec3 oklchPhase(float t, float L, float C) {
  float ang = TAU * t + 0.45;
  float a = C * cos(ang);
  float b = C * sin(ang);
  float l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  float m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  float s_ = L - 0.0894841775 * a - 1.2914855480 * b;
  float l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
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

vec2 intersectSphere(vec3 ro, vec3 rd, float R) {
  float b = dot(ro, rd);
  float c = dot(ro, ro) - R * R;
  float disc = b * b - c;
  if (disc < 0.0) return vec2(1.0, -1.0);
  float s = sqrt(disc);
  return vec2(max(0.0, -b - s), -b + s);
}

// Minimum distance from p to the three invariant lines on f_c = 0:
// (0, 1, -1)/sqrt(2), (1, 0, -1)/sqrt(2), (1, -1, 0)/sqrt(2)
float distToInvariantLines(vec3 p) {
  vec3 d1 = vec3(0.0, 0.70710678, -0.70710678);
  vec3 d2 = vec3(0.70710678, 0.0, -0.70710678);
  vec3 d3 = vec3(0.70710678, -0.70710678, 0.0);
  float l1 = length(p - dot(p, d1) * d1);
  float l2 = length(p - dot(p, d2) * d2);
  float l3 = length(p - dot(p, d3) * d3);
  return min(l1, min(l2, l3));
}

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 ndc = vUv * vec2(aspect, 1.0);
  vec3 ro = uCamPos;
  vec3 rd = normalize(uCamFwd + ndc.x * uFov * uCamRight + ndc.y * uFov * uCamUp);

  vec3 bg = mix(vec3(0.962, 0.938, 0.896), vec3(0.918, 0.882, 0.822), clamp(length(vUv) * 0.72, 0.0, 1.0));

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

  vec3 pSafe = hit ? pHit : (ro + rd * max(span.x, 2.5));
  vec3 gRaw = fieldGrad(pSafe);
  float gLen = length(gRaw);
  vec3 N = gLen > 1e-6 ? (gRaw / gLen) : normalize(vec3(1.0, 1.0, 1.0));
  vec3 V = -rd;
  if (dot(N, V) < 0.0) N = -N;

  float NdotV = max(dot(N, V), 0.0);
  float dNLen = length(fwidth(N));

  // Intrinsic coordinates on the trace plane + normal height deviation from tr(U) = 0
  vec3 eN = vec3(0.57735027);
  vec3 eU = vec3(0.70710678, -0.70710678, 0.0);
  vec3 eV = vec3(0.40824829, 0.40824829, -0.81649658);
  vec2 planeXY = vec2(dot(pSafe, eU), dot(pSafe, eV));
  float rad = length(planeXY);
  float dRad = fwidth(rad);
  float azim = fract(atan(planeXY.y, planeXY.x) / TAU + 1.0);
  float dAzim = (abs(planeXY.x * dFdx(planeXY.y) - planeXY.y * dFdx(planeXY.x)) +
                 abs(planeXY.x * dFdy(planeXY.y) - planeXY.y * dFdy(planeXY.x))) /
                (max(dot(planeXY, planeXY), 1e-6) * TAU);
  float traceDev = dot(pSafe, eN);
  float dTraceDev = fwidth(traceDev);

  // Highlight the 3 invariant lines {lambda_i = 0, lambda_j + lambda_k = 0}
  float dInv = distToInvariantLines(pSafe);
  float lineCore = 1.0 - smoothstep(0.012, 0.032, dInv);
  float lineCasing = (1.0 - smoothstep(0.028, 0.058, dInv)) * (1.0 - lineCore);

  vec3 color = bg;

  if (hit) {
    vec2 hatchUV = gl_FragCoord.xy * mat2(0.866, -0.5, 0.5, 0.866);
    float edgeFade = 1.0 - smoothstep(0.84 * CLIP_R, 0.995 * CLIP_R, length(pHit));

    const float inkStrength = 1.05;
    const float hatchAmount = 0.42;
    vec3 paper = vec3(0.945, 0.895, 0.805);
    float cMag = clamp(abs(uParamC) / 1.4, 0.0, 1.0);
    // Subtle tint: cool slate-green at c = 0 (integrable flat trace plane), warmer shift as |c| grows
    vec3 flatTint = vec3(0.87, 0.92, 0.89);
    vec3 curvedTint = mix(paper, oklchPhase(azim + 0.12, 0.74, 0.11), 0.14);
    vec3 baseMat = mix(flatTint, curvedTint, smoothstep(0.0, 0.25, cMag));

    vec3 Lkey = normalize(vec3(0.66, 0.78, 0.98));
    float NdotL = max(dot(N, Lkey), 0.0);
    color = baseMat * 0.26;
    color += pbrLight(N, V, Lkey, vec3(2.48, 2.26, 1.98), baseMat, 0.50, 0.06);
    color += pbrLight(N, V, normalize(vec3(-0.85, 0.22, 0.52)), vec3(0.84, 1.02, 1.12), baseMat, 0.60, 0.02);
    color += pbrLight(N, V, normalize(vec3(0.08, -0.88, 0.36)), vec3(0.56, 0.50, 0.48), baseMat, 0.64, 0.02);

    // Polar rings and height-deviation contours off the flat trace plane
    float radMajor = isoLine(rad, 0.32, dRad, 0.88 * inkStrength);
    float radMinor = isoLine(rad, 0.1067, dRad, 0.44 * inkStrength) * 0.42;
    float rMask = smoothstep(0.08, 0.22, rad);
    float phaseMajor = isoLine(azim, 1.0 / 6.0, dAzim, 0.86 * inkStrength) * rMask;
    float devLine = isoLine(traceDev, 0.18, dTraceDev, 0.80 * inkStrength) * smoothstep(0.02, 0.12, abs(uParamC));

    float silEdge = smoothstep(0.34, 0.10, NdotV);
    float crease = smoothstep(0.16, 0.44, dNLen) * 0.70;
    float penOutline = clamp(max(silEdge * 0.94, crease) * inkStrength, 0.0, 1.0);

    float shadowMask = smoothstep(0.74, 0.22, NdotL);
    float deepShadow = smoothstep(0.42, 0.06, NdotL);
    float h1 = 1.0 - smoothstep(0.24, 0.46, abs(fract(hatchUV.x / 4.8) - 0.5) * 2.0);
    float h2 = 1.0 - smoothstep(0.22, 0.44, abs(fract(hatchUV.y / 5.4) - 0.5) * 2.0);
    float hatch = clamp((h1 * shadowMask * 0.64 + h2 * deepShadow * 0.58) * hatchAmount, 0.0, 0.85);

    vec3 inkCol = vec3(0.052, 0.028, 0.018);
    vec3 tealInk = mix(vec3(0.08, 0.40, 0.28), vec3(0.05, 0.31, 0.39), smoothstep(0.0, 0.25, cMag));
    float darkInk = clamp(max(max(radMajor * 0.84, radMinor), max(penOutline, hatch)), 0.0, 1.0);
    float obsInk = clamp(max(phaseMajor * 0.78, devLine * 0.92), 0.0, 1.0);
    color = mix(color, tealInk, obsInk * 0.82);
    color = mix(color, inkCol, darkInk * 0.92);
    color += vec3(0.92, 0.68, 0.46) * pow(1.0 - NdotV, 4.0) * 0.48;

    // Three invariant lines (green at c = 0, vermilion when bent c != 0)
    vec3 lineColor = mix(vec3(0.14, 0.62, 0.34), vec3(1.95, 0.52, 0.18), smoothstep(0.01, 0.22, abs(uParamC)));
    color *= (1.0 - 0.55 * lineCasing);
    color = mix(color, lineColor, lineCore * 0.86);

    color = aces(color);
    color = pow(color, vec3(1.0 / 2.2));
    color = mix(bg, color, edgeFade);
  }

  // Reference wireframe circle of the flat trace plane tr(U) = 0 when c != 0
  if (abs(uParamC) > 0.03) {
    float denom = dot(rd, eN);
    if (abs(denom) > 1e-4) {
      float tPl = -dot(ro, eN) / denom;
      if (tPl > 0.0) {
        vec3 pPl = ro + tPl * rd;
        float rPl = length(pPl);
        if (rPl < CLIP_R * 0.96) {
          float ring = 1.0 - smoothstep(0.012, 0.032, abs(rPl - 1.15));
          if (ring > 0.001) {
            bool inFront = (!hit) || (tPl < tHit + 0.02);
            vec3 refCol = vec3(0.12, 0.42, 0.26);
            color = mix(color, refCol, ring * (inFront ? 0.55 : 0.18));
          }
        }
      }
    }
  }

  outColor = vec4(color, 1.0);
}`;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.warn('cayley-gl shader error:', gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function createCayleyRenderer(canvas) {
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
      console.warn('cayley-gl link error:', gl.getProgramInfoLog(prog));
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
      uParamC: gl.getUniformLocation(prog, 'uParamC'),
    };

    function render(params) {
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(220, Math.round(rect.width || canvas.clientWidth || 440));
      const cssH = Math.max(220, Math.round(rect.height || canvas.clientHeight || 340));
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

      const dist = 3.75;
      const cy = Math.cos(params.yaw), sy = Math.sin(params.yaw);
      const cp = Math.cos(params.pitch), sp = Math.sin(params.pitch);
      const camPos = [dist * cp * sy, dist * sp, dist * cp * cy];
      const invL = 1 / Math.hypot(camPos[0], camPos[1], camPos[2]);
      const fwd = [-camPos[0] * invL, -camPos[1] * invL, -camPos[2] * invL];
      let rx = -fwd[2], ry = 0, rz = fwd[0];
      const rL = Math.hypot(rx, ry, rz) || 1;
      rx /= rL; rz /= rL;
      const ux = ry * fwd[2] - rz * fwd[1];
      const uy = rz * fwd[0] - rx * fwd[2];
      const uz = rx * fwd[1] - ry * fwd[0];

      gl.uniform2f(loc.uResolution, pw, ph);
      gl.uniform3f(loc.uCamPos, camPos[0], camPos[1], camPos[2]);
      gl.uniform3f(loc.uCamRight, rx, ry, rz);
      gl.uniform3f(loc.uCamUp, ux, uy, uz);
      gl.uniform3f(loc.uCamFwd, fwd[0], fwd[1], fwd[2]);
      gl.uniform1f(loc.uFov, 0.56);
      gl.uniform1f(loc.uParamC, params.c);

      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    return { render };
  }

  window.CayleyGL = { create: createCayleyRenderer };
})();
