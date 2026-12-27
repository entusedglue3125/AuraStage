/**
 * WebGLLiquidGlass — GPU WebGL 1.0 Liquid Glass Shader & FBO Pipeline.
 *
 * Combines ybouane/liquidglass's biconvex SDF optical refraction, 9-tap separable
 * Gaussian blur FBO passes, RGB chromatic dispersion, Fresnel reflection, and
 * 4-light Blinn-Phong specular shading with cursor-reactive specular lighting
 * (inspired by liquidGL) and clean WebKitGTK 6.0 / Chromium compatibility.
 */

export interface WebGLGlassParams {
  width: number;
  height: number;
  dpr: number;
  cornerRadius: number;
  blurAmount: number;
  refraction: number;
  chromAberration: number;
  edgeHighlight: number;
  specular: number;
  fresnel: number;
  saturation: number;
  brightness: number;
  tintStrength: number;
  zRadius: number;
  pointerX: number; // normalized 0..1
  pointerY: number; // normalized 0..1
  hoverBoost: number; // 0..1
  hasBackdrop: boolean;
  preferScreenBackdrop?: boolean;
  /** Panel rect inside viewport when sampling full-window backdrop texture */
  panelRect: { left: number; top: number; width: number; height: number };
  viewportSize: { width: number; height: number };
  /** 'standard' uses existing biconvex glass; 'liquid' uses gnome-liquid-glass superellipse + Snell's law pipeline */
  glassStyle?: 'standard' | 'liquid';
  /** Flush flat top edge for screen-anchored top notches (no top bevel/rim/rounding) */
  topFlat?: boolean;
  /** Concave top shoulder fillet radius in CSS px (fused seamlessly into the single SDF when topFlat is true) */
  shoulderPx?: number;
  /** Optional subtle translucent scrim drawn inside the unified SDF (0..1 alpha) */
  scrimTopAlpha?: number;
  scrimBottomAlpha?: number;
  /** Optional dark smoked crystal body fill alpha inside FS_LIQUID_GLASS_RIM (0 = transparent rim-only) */
  bodyFillAlpha?: number;
  /** Physical Index of Refraction for Snell's law (liquid mode, typical 1.50 - 1.84) */
  ior?: number;
  /** Superellipse cross-section exponent n (liquid mode, higher = crisper meniscus rim & flatter center) */
  profileN?: number;
  /** Optical refraction displacement thickness in CSS px (liquid mode) */
  displacementPx?: number;
  /** Rim highlight width in CSS px (liquid mode) */
  rimWidth?: number;
  /** Specular exponent (liquid mode) */
  shininess?: number;
  /** Directional light angle in degrees (liquid mode, default 315) */
  lightAngleDeg?: number;
  /** Inner ambient-occlusion intensity (0..1, liquid mode) */
  aoIntensity?: number;
  /** Inner ambient-occlusion falloff radius in CSS px (liquid mode) */
  aoRadius?: number;
  /** Contrast multiplier around 0.5 gray (liquid mode) */
  contrast?: number;
  /** Surface sheen strength (liquid mode) */
  sheenIntensity?: number;
  /** Anti-aliasing edge feather in CSS px (liquid mode) */
  edgeSmoothing?: number;
  /** Height scale max_z in CSS px (liquid mode) */
  maxZ?: number;
}

export const BLUR_PASSES = 3;

export const VS_QUAD = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

export const FS_BLIT = `
precision mediump float;
uniform sampler2D u_tex;
uniform vec2 u_scale;
uniform vec2 u_offset;
varying vec2 v_uv;
void main() {
  vec2 uv = clamp(v_uv * u_scale + u_offset, vec2(0.001), vec2(0.999));
  gl_FragColor = texture2D(u_tex, uv);
}`;

export const FS_BLUR = `
precision mediump float;
uniform sampler2D u_tex;
uniform vec2 u_dir;
varying vec2 v_uv;
void main() {
  vec4 s  = texture2D(u_tex, v_uv) * 0.227027;
  s += texture2D(u_tex, clamp(v_uv + u_dir * 1.0, vec2(0.001), vec2(0.999))) * 0.194594;
  s += texture2D(u_tex, clamp(v_uv - u_dir * 1.0, vec2(0.001), vec2(0.999))) * 0.194594;
  s += texture2D(u_tex, clamp(v_uv + u_dir * 2.0, vec2(0.001), vec2(0.999))) * 0.121622;
  s += texture2D(u_tex, clamp(v_uv - u_dir * 2.0, vec2(0.001), vec2(0.999))) * 0.121622;
  s += texture2D(u_tex, clamp(v_uv + u_dir * 3.0, vec2(0.001), vec2(0.999))) * 0.054054;
  s += texture2D(u_tex, clamp(v_uv - u_dir * 3.0, vec2(0.001), vec2(0.999))) * 0.054054;
  s += texture2D(u_tex, clamp(v_uv + u_dir * 4.0, vec2(0.001), vec2(0.999))) * 0.016216;
  s += texture2D(u_tex, clamp(v_uv - u_dir * 4.0, vec2(0.001), vec2(0.999))) * 0.016216;
  gl_FragColor = s;
}`;

const SDF_AND_BEVEL_GLSL = `
float rrSDF(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return min(max(q.x, q.y), 0.0) + length(max(q, vec2(0.0))) - r;
}

float bevelHeight(float d, float zR) {
  if (d <= 0.0) return 0.0;
  if (d >= zR) return zR;
  return sqrt(d * (2.0 * zR - d));
}
`;

/**
 * Full WebGL Liquid Glass fragment shader (biconvex refraction, chromatic dispersion,
 * edge-weighted Gaussian blur mix, Fresnel reflection, multi-light Blinn-Phong specular,
 * and top-biased inner rim highlight).
 */
export const FS_GLASS = `
precision highp float;

uniform sampler2D u_bgTex;
uniform sampler2D u_blurTex;
uniform vec2 u_size;
uniform float u_radius;
uniform float u_refract;
uniform float u_chroma;
uniform float u_edgeHL;
uniform float u_spec;
uniform float u_fresnel;
uniform float u_sat;
uniform float u_tint;
uniform float u_zRadius;
uniform float u_brightness;
uniform vec2 u_pointer;
uniform float u_hover;

varying vec2 v_uv;

${SDF_AND_BEVEL_GLSL}

void main() {
  vec2 localPx = (v_uv - 0.5) * u_size;
  vec2 half_ = u_size * 0.5;
  float r = min(u_radius, min(half_.x, half_.y));
  float sdf = rrSDF(localPx, half_, r);
  if (sdf > 0.5) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float mask = 1.0 - smoothstep(-1.2, 0.5, sdf);
  float maxD = min(half_.x, half_.y);
  float inside = -sdf;

  // Keep bevel strictly inside corner radius (r * 0.65) so SDF normals never cross medial-axis X-creases
  float zR = max(2.0, min(u_zRadius, min(r * 0.65, maxD * 0.55)));
  float edge = smoothstep(zR * 1.45, 0.0, inside);

  float e = 2.0;
  float hC = bevelHeight(inside, zR);
  float hR = bevelHeight(-rrSDF(localPx + vec2(e, 0.0), half_, r), zR);
  float hL = bevelHeight(-rrSDF(localPx - vec2(e, 0.0), half_, r), zR);
  float hU = bevelHeight(-rrSDF(localPx + vec2(0.0, e), half_, r), zR);
  float hD = bevelHeight(-rrSDF(localPx - vec2(0.0, e), half_, r), zR);
  vec2 hGrad = vec2(hR - hL, hU - hD) / (2.0 * e);
  vec3 N = normalize(vec3(-hGrad, 1.0));

  float depth = smoothstep(0.0, zR, inside);

  // Smooth bevel-only biconvex refraction (zero center distortion)
  float ior = 1.5;
  float refrPow = 1.0 - 1.0 / ior;
  float thickNorm = (hC * 2.0) / max(zR * 2.0, 1.0);
  vec2 exitRefr = hGrad * refrPow;
  vec2 entryRefr = hGrad * refrPow;
  vec2 throughRefr = entryRefr * thickNorm * 0.45;
  vec2 refrPx = (exitRefr + entryRefr + throughRefr) * u_refract * 20.0;
  vec2 refr = refrPx / max(u_size, vec2(1.0));

  // Subtle chromatic dispersion concentrated along the curved rim
  float caS = u_chroma * 14.0 * edge;
  vec2 caD = N.xy * caS / max(u_size, vec2(1.0));
  vec2 baseUV = v_uv + refr;

  vec3 sharp = vec3(
    texture2D(u_bgTex, clamp(baseUV + caD, vec2(0.002), vec2(0.998))).r,
    texture2D(u_bgTex, clamp(baseUV,       vec2(0.002), vec2(0.998))).g,
    texture2D(u_bgTex, clamp(baseUV - caD, vec2(0.002), vec2(0.998))).b
  );
  vec3 blur = vec3(
    texture2D(u_blurTex, clamp(baseUV + caD, vec2(0.002), vec2(0.998))).r,
    texture2D(u_blurTex, clamp(baseUV,       vec2(0.002), vec2(0.998))).g,
    texture2D(u_blurTex, clamp(baseUV - caD, vec2(0.002), vec2(0.998))).b
  );

  // Clear transparent glass: lightly softened interior, crisp optical refraction at rim
  float edgeMix = mix(0.62, 0.16, edge);
  vec3 col = mix(sharp, blur, edgeMix);

  // Brightness & vibrancy saturation
  col *= 1.0 + u_brightness;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(lum), col, 1.0 + u_sat);

  // Minimal clear-glass tint so underlying content shows through transparently
  col = mix(col, col * vec3(0.98, 0.99, 1.03) + vec3(0.02, 0.025, 0.035), u_tint);

  // Fresnel grazing reflection
  float fres = pow(1.0 - abs(N.z), 4.0) * u_fresnel;

  // Rim-weighted Blinn-Phong specular highlights (keeps interior text clean)
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec2 pShift = (u_pointer - 0.5) * 0.65;
  vec3 L1 = normalize(vec3(0.35 + pShift.x, 0.65 - pShift.y, 1.0));
  vec3 H1 = normalize(L1 + V);
  float sp1 = pow(max(dot(N, H1), 0.0), 96.0);

  vec3 L2 = normalize(vec3(-0.35, -0.55, 1.0));
  vec3 H2 = normalize(L2 + V);
  float sp2 = pow(max(dot(N, H2), 0.0), 56.0) * 0.28;

  float totalSpec = (sp1 + sp2) * u_spec * (0.15 + 0.85 * edge);

  // Soft cursor radial sheen inside glass
  float ptrDist = length(v_uv - vec2(u_pointer.x, 1.0 - u_pointer.y));
  float ptrSheen = exp(-ptrDist * ptrDist * 8.0) * (0.02 + 0.08 * u_hover);

  // Crisp 1.1px top-biased Liquid Glass border stroke
  float borderWidth = 1.1;
  float innerStroke = smoothstep(-borderWidth - 0.9, -borderWidth, sdf)
                    * (1.0 - smoothstep(-0.8, 0.1, sdf));
  float topBias = 0.5 + 0.5 * (localPx.y / max(half_.y, 1.0));
  innerStroke *= (0.35 + 0.65 * topBias);

  float rim = edge * u_edgeHL * 0.16;
  float innerGlow = smoothstep(4.5, 0.0, inside) * u_edgeHL * 0.12;
  float envRefl = (N.y * 0.5 + 0.5) * fres * 0.08;

  vec3 fin = col;
  fin += vec3(totalSpec + ptrSheen);
  fin += vec3(rim + innerGlow);
  fin += vec3(innerStroke * (0.34 + u_edgeHL * 0.28));
  fin += vec3(envRefl);
  fin = mix(fin, vec3(1.0), fres * 0.16);

  gl_FragColor = vec4(clamp(fin, 0.0, 1.0), mask);
}`;

/**
 * Transparent WebGL optical rim + Fresnel + Blinn-Phong specular pass
 * layered over CSS backdrop-filter when no offscreen backdrop texture is present.
 */
export const FS_GLASS_RIM = `
precision highp float;

uniform vec2 u_size;
uniform float u_radius;
uniform float u_edgeHL;
uniform float u_spec;
uniform float u_fresnel;
uniform float u_chroma;
uniform float u_zRadius;
uniform vec2 u_pointer;
uniform float u_hover;

varying vec2 v_uv;

${SDF_AND_BEVEL_GLSL}

void main() {
  vec2 localPx = (v_uv - 0.5) * u_size;
  vec2 half_ = u_size * 0.5;
  float r = min(u_radius, min(half_.x, half_.y));
  float sdf = rrSDF(localPx, half_, r);
  if (sdf > 0.5) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float mask = 1.0 - smoothstep(-1.2, 0.5, sdf);
  float maxD = min(half_.x, half_.y);
  float inside = -sdf;
  float zR = max(2.0, min(u_zRadius, min(r * 0.65, maxD * 0.55)));
  float edge = smoothstep(zR * 1.45, 0.0, inside);

  float e = 2.0;
  float hR = bevelHeight(-rrSDF(localPx + vec2(e, 0.0), half_, r), zR);
  float hL = bevelHeight(-rrSDF(localPx - vec2(e, 0.0), half_, r), zR);
  float hU = bevelHeight(-rrSDF(localPx + vec2(0.0, e), half_, r), zR);
  float hD = bevelHeight(-rrSDF(localPx - vec2(0.0, e), half_, r), zR);
  vec2 hGrad = vec2(hR - hL, hU - hD) / (2.0 * e);
  vec3 N = normalize(vec3(-hGrad, 1.0));

  float fres = pow(1.0 - abs(N.z), 3.8) * u_fresnel;

  vec3 V = vec3(0.0, 0.0, 1.0);
  vec2 pShift = (u_pointer - 0.5) * 0.65;
  vec3 L1 = normalize(vec3(0.35 + pShift.x, 0.65 - pShift.y, 1.0));
  vec3 H1 = normalize(L1 + V);
  float sp1 = pow(max(dot(N, H1), 0.0), 96.0);

  vec3 L2 = normalize(vec3(-0.35, -0.55, 1.0));
  vec3 H2 = normalize(L2 + V);
  float sp2 = pow(max(dot(N, H2), 0.0), 56.0) * 0.28;

  float totalSpec = (sp1 + sp2) * u_spec * (0.15 + 0.85 * edge);

  float ptrDist = length(v_uv - vec2(u_pointer.x, 1.0 - u_pointer.y));
  float ptrSheen = exp(-ptrDist * ptrDist * 8.0) * (0.02 + 0.08 * u_hover);

  float borderWidth = 1.1;
  float innerStroke = smoothstep(-borderWidth - 0.9, -borderWidth, sdf)
                    * (1.0 - smoothstep(-0.8, 0.1, sdf));
  float topBias = 0.5 + 0.5 * (localPx.y / max(half_.y, 1.0));
  innerStroke *= (0.35 + 0.65 * topBias);

  // Subtle prismatic edge tint from normal direction
  vec3 prism = vec3(0.95 + 0.08 * N.x, 0.98, 1.04 - 0.08 * N.x);
  vec3 rimTint = mix(vec3(1.0), prism, clamp(u_chroma * 12.0, 0.0, 1.0));

  float alpha = clamp(
    (fres * 0.24 + totalSpec * 0.48 + ptrSheen + innerStroke * (0.34 + u_edgeHL * 0.26) + edge * u_edgeHL * 0.12) * mask,
    0.0,
    0.78
  );
  gl_FragColor = vec4(rimTint * alpha, alpha);
}`;

/**
 * Shared GLSL helpers ported from tuzkituan/gnome-liquid-glass (glass.frag):
 * - Superellipse cross-section height profile: h(t) = zScale * (1 - (1 - t)^n)^(1/n)
 * - Soft-faded edge boundary to prevent normal spikes & aliasing jaggies
 * - Top-flat notch SDF so screen-anchored notches flow seamlessly into the top bezel
 * - Snell's law 3D refraction + stabilized UV edge clamping
 * - SCB (saturation / contrast / brightness) grading
 */
const LIQUID_GLASS_COMMON_GLSL = `
float sdNotchRect(vec2 p, vec2 b, float r, float topFlat) {
  float cr = (topFlat > 0.5 && p.y > 0.0) ? 0.0 : r;
  vec2 d = abs(p) - b + vec2(cr);
  return min(max(d.x, d.y), 0.0) + length(max(d, vec2(0.0))) - cr;
}

float sdBevelShape(vec2 p, vec2 b, float r, float topFlat, float shoulder) {
  if (topFlat > 0.5) {
    float s = clamp(shoulder, 0.0, max(min(b.x * 0.45, b.y * 0.9), 0.0));
    float ext = max(r, 1.0) * 2.0;
    float bodyHalfW = max(b.x - s, 1.0);
    vec2 eb = vec2(bodyHalfW, b.y + ext);
    vec2 ep = vec2(p.x, p.y - ext);
    vec2 d = abs(ep) - eb + vec2(r);
    float dBody = min(max(d.x, d.y), 0.0) + length(max(d, vec2(0.0))) - r;
    if (s > 0.5) {
      float fy = b.y - s;
      if (p.y >= fy) {
        float ax = abs(p.x);
        float ex = ax - (bodyHalfW + s);
        float dArc = s - length(vec2(min(ex, 0.0), p.y - fy));
        float dTip = max(dArc, ex);
        return min(dBody, dTip);
      }
    }
    return dBody;
  }
  return sdNotchRect(p, b, r, 0.0);
}

float normalizedDepth(float d, float r, float maxCap) {
  float maxDepth = max(min(r, maxCap), 1.0);
  float interiorDepth = max(-d, 0.0);
  return clamp(interiorDepth / maxDepth, 0.0, 1.0);
}

float profileHeight(float t, float zScale, float profileN) {
  float n = max(profileN, 1.01);
  float invT = clamp(1.0 - t, 0.0, 1.0);
  float inner = max(1.0 - pow(invT, n), 0.0);
  return pow(inner, 1.0 / n) * zScale;
}

float getLiquidHeight(vec2 p, vec2 b, float r, float zScale, float profileN, float edgeSmooth, float topFlat, float shoulder) {
  float d = sdBevelShape(p, b, r, topFlat, shoulder);
  float smoothZone = max(edgeSmooth, 1.0);
  if (d > smoothZone) return 0.0;
  float maxCap = max(min(b.x, b.y) * 0.85, 1.0);
  float t = normalizedDepth(d, r, maxCap);
  float h = profileHeight(t, zScale, profileN);
  float fade = 1.0 - smoothstep(-smoothZone, smoothZone, d);
  return h * fade;
}

vec2 liquidHeightGradient(vec2 p, vec2 b, float r, float zScale, float profileN, float edgeSmooth, float topFlat, float shoulder, vec2 res) {
  float minRes = max(min(res.x, res.y), 1.0);
  float e = clamp(minRes / 560.0, 0.45, 1.20);
  float hR = getLiquidHeight(p + vec2(e, 0.0), b, r, zScale, profileN, edgeSmooth, topFlat, shoulder);
  float hL = getLiquidHeight(p - vec2(e, 0.0), b, r, zScale, profileN, edgeSmooth, topFlat, shoulder);
  float hU = getLiquidHeight(p + vec2(0.0, e), b, r, zScale, profileN, edgeSmooth, topFlat, shoulder);
  float hD = getLiquidHeight(p - vec2(0.0, e), b, r, zScale, profileN, edgeSmooth, topFlat, shoulder);
  return vec2((hR - hL) / (2.0 * e), (hU - hD) / (2.0 * e));
}

vec2 stabilizedUV(vec2 candidate, vec2 fallback) {
  vec2 clamped = clamp(candidate, vec2(0.001), vec2(0.999));
  float edgeDist = min(min(candidate.x, candidate.y), min(1.0 - candidate.x, 1.0 - candidate.y));
  float keep = smoothstep(-0.04, 0.03, edgeDist);
  return mix(fallback, clamped, keep);
}

vec3 applySCB(vec3 color, float b, float c, float s) {
  color *= b;
  color = mix(vec3(0.5), color, c);
  float luma = dot(color, vec3(0.299, 0.587, 0.114));
  color = mix(vec3(luma), color, s);
  return max(color, 0.0);
}
`;

/**
 * Full WebGL 1.0 port of tuzkituan/gnome-liquid-glass (glass.frag):
 * Superellipse volume profiling, Snell's law 3D refraction, RGSS 4-tap anti-aliased
 * sampling, directional chromatic aberration, SCB color grading, inner AO depth,
 * Fresnel directional rim light, specular reflection, surface sheen, and screen-blend
 * hue-preserving tone limiting.
 */
export const FS_LIQUID_GLASS = `
precision highp float;

uniform sampler2D u_bgTex;
uniform sampler2D u_blurTex;
uniform vec2 u_size;
uniform float u_radius;
uniform float u_topFlat;
uniform float u_shoulder;
uniform float u_scrimTop;
uniform float u_scrimBottom;
uniform float u_maxZ;
uniform float u_displacement;
uniform float u_edgeSmooth;
uniform float u_profileN;
uniform float u_ior;
uniform float u_chroma;
uniform float u_tint;
uniform float u_specular;
uniform float u_rimWidth;
uniform float u_rimIntensity;
uniform float u_rimPower;
uniform float u_rimDirPower;
uniform float u_sheen;
uniform float u_shininess;
uniform float u_aoIntensity;
uniform float u_aoRadius;
uniform float u_lightAngle;
uniform float u_brightness;
uniform float u_contrast;
uniform float u_sat;
uniform vec2 u_pointer;
uniform float u_hover;

varying vec2 v_uv;

${LIQUID_GLASS_COMMON_GLSL}

vec2 getSnellDisplacement(float d, vec3 normal, vec2 res) {
  if (d > 0.0) return vec2(0.0);
  vec3 viewDir = vec3(0.0, 0.0, -1.0);
  float eta = 1.0 / max(u_ior, 1.001);
  vec3 refractedRay = refract(viewDir, normal, eta);
  if (length(refractedRay) < 0.0001) return vec2(0.0);
  float minRes = max(min(res.x, res.y), 1.0);
  float thicknessNorm = u_displacement / minRes;
  float safeZ = max(-refractedRay.z, 0.42);
  vec2 disp = (refractedRay.xy / safeZ) * thicknessNorm;
  // Softly compress extreme edge displacement so background bends smoothly without folding/inverting
  float maxDisp = 0.085;
  float dispLen = length(disp);
  if (dispLen > 0.00001) {
    float compressed = maxDisp * (dispLen / (dispLen + maxDisp));
    disp = (disp / dispLen) * compressed;
  }
  return disp;
}

void main() {
  vec2 localPx = (v_uv - 0.5) * u_size;
  vec2 half_ = u_size * 0.5;
  float r = min(u_radius, min(half_.x, half_.y));
  float edgeFeather = max(u_edgeSmooth, 0.75);

  if (u_topFlat > 0.5 && localPx.y > half_.y) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float d = sdBevelShape(localPx, half_, r, u_topFlat, u_shoulder);
  float outsideTransition = smoothstep(-edgeFeather, edgeFeather, d);
  float insideMask = 1.0 - outsideTransition;
  if (insideMask <= 0.0) {
    gl_FragColor = vec4(0.0);
    return;
  }

  vec2 gradH = liquidHeightGradient(localPx, half_, r, u_maxZ, u_profileN, u_edgeSmooth, u_topFlat, u_shoulder, u_size);
  vec3 normal = normalize(vec3(-gradH.x, -gradH.y, 1.0));

  vec2 disp = getSnellDisplacement(d, normal, u_size);
  float edgeDampen = smoothstep(0.0, max(edgeFeather * 5.0, 4.0), -d);
  disp *= edgeDampen;

  vec2 refractedUv = stabilizedUV(v_uv + disp, v_uv);

  float minRes = max(min(u_size.x, u_size.y), 1.0);
  vec2 chromaDir = length(disp) > 0.00001 ? normalize(disp) : vec2(0.0);
  // Subtle optical dispersion along curved rim only (avoids wide red/green ghosting)
  float bevelZone = 1.0 - smoothstep(0.0, max(r * 0.95, 8.0), -d);
  vec2 chromaVec = chromaDir * (u_chroma / minRes) * edgeDampen * bevelZone;
  vec2 uvR = stabilizedUV(refractedUv + chromaVec, refractedUv);
  vec2 uvG = refractedUv;
  vec2 uvB = stabilizedUV(refractedUv - chromaVec, refractedUv);

  // RGSS (Rotated Grid Super-Sampling) 4-tap pattern
  float edgeProximity = 1.0 - smoothstep(0.0, edgeFeather * 4.0, -d);
  float aaSpread = mix(0.75, 2.0, edgeProximity);
  vec2 texel = vec2(aaSpread) / max(u_size, vec2(1.0));
  vec2 off1 = vec2( 0.375, -0.125) * texel;
  vec2 off2 = vec2( 0.125,  0.375) * texel;
  vec2 off3 = vec2(-0.375,  0.125) * texel;
  vec2 off4 = vec2(-0.125, -0.375) * texel;
  vec2 margin = vec2(1.2) / max(u_size, vec2(1.0));

  // Softly frosted interior with clearer glass optics near the curved meniscus rim
  float blurMix = mix(0.84, 0.30, bevelZone);

  bool chromaCollapses = length(uvR - uvG) < 0.0001 && length(uvB - uvG) < 0.0001;
  vec3 refrBlur;
  vec3 refrSharp;
  if (chromaCollapses) {
    refrBlur = (
      texture2D(u_blurTex, clamp(uvG + off1, margin, 1.0 - margin)).rgb +
      texture2D(u_blurTex, clamp(uvG + off2, margin, 1.0 - margin)).rgb +
      texture2D(u_blurTex, clamp(uvG + off3, margin, 1.0 - margin)).rgb +
      texture2D(u_blurTex, clamp(uvG + off4, margin, 1.0 - margin)).rgb
    ) * 0.25;
    refrSharp = (
      texture2D(u_bgTex, clamp(uvG + off1, margin, 1.0 - margin)).rgb +
      texture2D(u_bgTex, clamp(uvG + off2, margin, 1.0 - margin)).rgb +
      texture2D(u_bgTex, clamp(uvG + off3, margin, 1.0 - margin)).rgb +
      texture2D(u_bgTex, clamp(uvG + off4, margin, 1.0 - margin)).rgb
    ) * 0.25;
  } else {
    refrBlur = vec3(
      (texture2D(u_blurTex, clamp(uvR + off1, margin, 1.0 - margin)).r +
       texture2D(u_blurTex, clamp(uvR + off2, margin, 1.0 - margin)).r +
       texture2D(u_blurTex, clamp(uvR + off3, margin, 1.0 - margin)).r +
       texture2D(u_blurTex, clamp(uvR + off4, margin, 1.0 - margin)).r) * 0.25,
      (texture2D(u_blurTex, clamp(uvG + off1, margin, 1.0 - margin)).g +
       texture2D(u_blurTex, clamp(uvG + off2, margin, 1.0 - margin)).g +
       texture2D(u_blurTex, clamp(uvG + off3, margin, 1.0 - margin)).g +
       texture2D(u_blurTex, clamp(uvG + off4, margin, 1.0 - margin)).g) * 0.25,
      (texture2D(u_blurTex, clamp(uvB + off1, margin, 1.0 - margin)).b +
       texture2D(u_blurTex, clamp(uvB + off2, margin, 1.0 - margin)).b +
       texture2D(u_blurTex, clamp(uvB + off3, margin, 1.0 - margin)).b +
       texture2D(u_blurTex, clamp(uvB + off4, margin, 1.0 - margin)).b) * 0.25
    );
    refrSharp = vec3(
      (texture2D(u_bgTex, clamp(uvR + off1, margin, 1.0 - margin)).r +
       texture2D(u_bgTex, clamp(uvR + off2, margin, 1.0 - margin)).r +
       texture2D(u_bgTex, clamp(uvR + off3, margin, 1.0 - margin)).r +
       texture2D(u_bgTex, clamp(uvR + off4, margin, 1.0 - margin)).r) * 0.25,
      (texture2D(u_bgTex, clamp(uvG + off1, margin, 1.0 - margin)).g +
       texture2D(u_bgTex, clamp(uvG + off2, margin, 1.0 - margin)).g +
       texture2D(u_bgTex, clamp(uvG + off3, margin, 1.0 - margin)).g +
       texture2D(u_bgTex, clamp(uvG + off4, margin, 1.0 - margin)).g) * 0.25,
      (texture2D(u_bgTex, clamp(uvB + off1, margin, 1.0 - margin)).b +
       texture2D(u_bgTex, clamp(uvB + off2, margin, 1.0 - margin)).b +
       texture2D(u_bgTex, clamp(uvB + off3, margin, 1.0 - margin)).b +
       texture2D(u_bgTex, clamp(uvB + off4, margin, 1.0 - margin)).b) * 0.25
    );
  }

  vec3 refracted = applySCB(mix(refrSharp, refrBlur, blurMix), u_brightness, u_contrast, u_sat);

  // Subtle cool glass body tint
  vec3 glassTint = vec3(0.92, 0.95, 1.0);
  vec3 baseColor = mix(refracted, glassTint, clamp(u_tint, 0.0, 0.55));

  // Inner edge ambient occlusion (3D glass thickness depth)
  float aoMask = 1.0 - smoothstep(0.0, max(u_aoRadius, 0.001), -d);
  baseColor *= (1.0 - aoMask * u_aoIntensity);

  // Unified translucent crystal scrim across body + concave ears (zero T-junction seam)
  if (u_scrimTop > 0.001 || u_scrimBottom > 0.001) {
    float vGrad = 1.0 - v_uv.y; // 0 at top bezel -> 1 at bottom edge
    vec3 topTint = vec3(1.0, 1.0, 1.0);
    vec3 botTint = vec3(0.035, 0.045, 0.08);
    baseColor = mix(baseColor, topTint, u_scrimTop * (1.0 - smoothstep(0.0, 0.6, vGrad)));
    baseColor = mix(baseColor, botTint, u_scrimBottom * smoothstep(0.15, 1.0, vGrad));
  }

  // Directional 3D lighting (light angle gently biased by cursor position)
  float lightRad = radians(u_lightAngle) + (u_pointer.x - 0.5) * 0.45;
  vec3 lightDir = normalize(vec3(cos(lightRad), -sin(lightRad) + (0.5 - u_pointer.y) * 0.35, 0.42));
  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  vec3 reflectDir = reflect(-lightDir, normal);

  float edgeBand = 1.0 - smoothstep(0.0, max(u_rimWidth, 0.5), abs(d));
  float rimDot = 1.0 - max(dot(normal, viewDir), 0.0);
  float rimFresnel = pow(max(rimDot, 0.0), max(u_rimPower, 0.001));
  float lightMask = pow(abs(dot(normal, lightDir)), max(u_rimDirPower, 1.0));
  float rimShape = mix(pow(max(edgeBand, 0.0), 0.85), rimFresnel, 0.55) * edgeBand;
  float finalRimLight = rimShape * (0.28 + 0.72 * lightMask) * u_rimIntensity;

  // Crisp 1.4px optical meniscus rim + directional Fresnel highlight (iconic liquid-glass edge gleam on dark & light desktops)
  float hairRim = smoothstep(max(u_rimWidth * 0.85, 1.5), 0.0, abs(d)) * (0.48 + 0.24 * (1.0 - abs(normal.z)));

  // Secondary counter-rim on opposite bevel for authentic double-curved liquid glass feel
  vec3 fillDir = normalize(vec3(-lightDir.x, -lightDir.y * 0.85, 0.5));
  float fillRim = rimShape * pow(abs(dot(normal, fillDir)), max(u_rimDirPower, 1.0)) * u_rimIntensity * 0.68;

  // Inner meniscus luminance band (catches light just inside the curved wall)
  float innerGleam = bevelZone * pow(max(rimDot, 0.0), 1.25) * 0.28;

  // Focused specular reflection + interactive hover sheen
  float specDot = max(dot(reflectDir, viewDir), 0.0);
  float specLight = pow(specDot, max(u_shininess, 1.0)) * u_specular * clamp(edgeBand + insideMask * 0.35, 0.0, 1.0);

  float sheenFacing = max(dot(normal, lightDir), 0.0);
  float surfaceSheen = pow(max(sheenFacing, 0.0), 1.65) * mix(1.0, 0.55, edgeBand) * u_sheen;

  float ptrDist = length(v_uv - vec2(u_pointer.x, 1.0 - u_pointer.y));
  float ptrSheen = exp(-ptrDist * ptrDist * 7.5) * (0.015 + 0.075 * u_hover);

  // Subtle prismatic rim tint derived from bent surface normal
  vec3 prism = vec3(0.95 + 0.06 * normal.x, 0.99, 1.04 - 0.06 * normal.x);
  vec3 addedLight = prism * (specLight + finalRimLight + fillRim + hairRim + innerGleam) + vec3(surfaceSheen + ptrSheen);

  // Screen blend mode (prevents whiteout blowouts over bright windows)
  vec3 litColor = baseColor + addedLight - (baseColor * addedLight);
  float maxChannel = max(litColor.r, max(litColor.g, litColor.b));
  if (maxChannel > 1.0) {
    litColor /= maxChannel;
  }
  litColor = max(litColor, 0.0);

  gl_FragColor = vec4(litColor * insideMask, insideMask);
}`;

/**
 * Transparent WebGL 1.0 Liquid Glass rim/optical overlay for CSS backdrop-filter surfaces
 * (Stage / Studio Preview / browser) using the same superellipse normal, directional
 * Fresnel rim, specular, prismatic edge tint, and top-flat notch geometry.
 */
export const FS_LIQUID_GLASS_RIM = `
precision highp float;

uniform vec2 u_size;
uniform float u_radius;
uniform float u_topFlat;
uniform float u_shoulder;
uniform float u_scrimTop;
uniform float u_scrimBottom;
uniform float u_bodyFillAlpha;
uniform float u_maxZ;
uniform float u_edgeSmooth;
uniform float u_profileN;
uniform float u_chroma;
uniform float u_specular;
uniform float u_rimWidth;
uniform float u_rimIntensity;
uniform float u_rimPower;
uniform float u_rimDirPower;
uniform float u_sheen;
uniform float u_shininess;
uniform float u_aoIntensity;
uniform float u_aoRadius;
uniform float u_lightAngle;
uniform vec2 u_pointer;
uniform float u_hover;

varying vec2 v_uv;

${LIQUID_GLASS_COMMON_GLSL}

void main() {
  vec2 localPx = (v_uv - 0.5) * u_size;
  vec2 half_ = u_size * 0.5;
  float r = min(u_radius, min(half_.x, half_.y));
  float edgeFeather = max(u_edgeSmooth, 0.75);

  if (u_topFlat > 0.5 && localPx.y > half_.y) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float d = sdBevelShape(localPx, half_, r, u_topFlat, u_shoulder);
  float insideMask = 1.0 - smoothstep(-edgeFeather, edgeFeather, d);
  if (insideMask <= 0.0) {
    gl_FragColor = vec4(0.0);
    return;
  }

  vec2 gradH = liquidHeightGradient(localPx, half_, r, u_maxZ, u_profileN, u_edgeSmooth, u_topFlat, u_shoulder, u_size);
  vec3 normal = normalize(vec3(-gradH.x, -gradH.y, 1.0));

  float lightRad = radians(u_lightAngle) + (u_pointer.x - 0.5) * 0.45;
  vec3 lightDir = normalize(vec3(cos(lightRad), -sin(lightRad) + (0.5 - u_pointer.y) * 0.35, 0.42));
  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  vec3 reflectDir = reflect(-lightDir, normal);

  float edgeBand = 1.0 - smoothstep(0.0, max(u_rimWidth, 0.5), abs(d));
  float rimDot = 1.0 - max(dot(normal, viewDir), 0.0);
  float rimFresnel = pow(max(rimDot, 0.0), max(u_rimPower, 0.001));
  float lightMask = pow(abs(dot(normal, lightDir)), max(u_rimDirPower, 1.0));
  float rimShape = mix(pow(max(edgeBand, 0.0), 0.85), rimFresnel, 0.55) * edgeBand;
  float finalRimLight = rimShape * (0.28 + 0.72 * lightMask) * u_rimIntensity;

  // Counter-rim + crisp hairline meniscus contour
  vec3 fillDir = normalize(vec3(-lightDir.x, -lightDir.y * 0.85, 0.5));
  float fillRim = rimShape * pow(abs(dot(normal, fillDir)), max(u_rimDirPower, 1.0)) * u_rimIntensity * 0.48;
  float hairRim = smoothstep(max(u_rimWidth * 0.6, 1.0), 0.0, abs(d)) * 0.30;

  // Focused Blinn/Phong specular & subtle refraction sheen band inside curved bevel
  float specDot = max(dot(reflectDir, viewDir), 0.0);
  float specLight = pow(specDot, max(u_shininess, 1.0)) * u_specular * clamp(edgeBand + insideMask * 0.28, 0.0, 1.0);
  float bevelGlow = (1.0 - smoothstep(0.0, max(r * 0.65, 5.0), -d)) * rimDot * 0.22;

  float sheenFacing = max(dot(normal, lightDir), 0.0);
  float surfaceSheen = pow(max(sheenFacing, 0.0), 1.65) * mix(1.0, 0.45, edgeBand) * u_sheen;

  float ptrDist = length(v_uv - vec2(u_pointer.x, 1.0 - u_pointer.y));
  float ptrSheen = exp(-ptrDist * ptrDist * 7.5) * (0.015 + 0.075 * u_hover);

  // Subtle dark inner AO ring just inside glass meniscus for 3D depth separation
  float aoMask = (1.0 - smoothstep(0.0, max(u_aoRadius, 0.001), -d)) * u_aoIntensity * 0.65;

  float caMix = clamp(u_chroma * 0.22, 0.0, 1.0);
  vec3 prism = mix(vec3(1.0), vec3(0.90 + 0.14 * normal.x, 0.98, 1.06 - 0.14 * normal.x), caMix);

  float lightAlpha = clamp(finalRimLight + fillRim + hairRim + specLight * 0.55 + bevelGlow + surfaceSheen + ptrSheen, 0.0, 0.85);
  vec3 lightCol = prism * lightAlpha;
  if (u_bodyFillAlpha > 0.001) {
    float vGrad = 1.0 - v_uv.y; // 0 at top bezel -> 1 at bottom edge
    vec3 bodyCol = vec3(0.06, 0.075, 0.115);
    bodyCol = mix(bodyCol, vec3(1.0), clamp(u_scrimTop, 0.0, 1.0) * (1.0 - smoothstep(0.0, 0.6, vGrad)));
    bodyCol = mix(bodyCol, vec3(0.035, 0.045, 0.08), clamp(u_scrimBottom, 0.0, 1.0) * smoothstep(0.15, 1.0, vGrad));
    bodyCol *= (1.0 - aoMask);
    float bodyAlpha = clamp(u_bodyFillAlpha, 0.0, 0.96);
    float combinedAlpha = lightAlpha + bodyAlpha * (1.0 - lightAlpha);
    float finalAlpha = clamp(combinedAlpha * insideMask, 0.0, 0.96);
    vec3 premultipliedColor = (lightCol + bodyCol * bodyAlpha * (1.0 - lightAlpha)) * insideMask;
    premultipliedColor = min(premultipliedColor, vec3(finalAlpha));
    gl_FragColor = vec4(premultipliedColor, finalAlpha);
    return;
  }
  float totalAlpha = clamp((lightAlpha + aoMask * (1.0 - lightAlpha)) * insideMask, 0.0, 0.86);
  gl_FragColor = vec4(lightCol * insideMask, totalAlpha);
}`;

interface FBO {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}

export function computeCropUvTransform(
  panelRect: { left: number; top: number; width: number; height: number },
  viewportSize: { width: number; height: number },
): { scaleX: number; scaleY: number; offsetX: number; offsetY: number } {
  const vw = Math.max(1, viewportSize.width);
  const vh = Math.max(1, viewportSize.height);
  const scaleX = Math.max(0.01, Math.min(1, panelRect.width / vw));
  const scaleY = Math.max(0.01, Math.min(1, panelRect.height / vh));
  const offsetX = Math.max(0, Math.min(1 - scaleX, panelRect.left / vw));
  const offsetY = Math.max(0, Math.min(1 - scaleY, 1 - (panelRect.top + panelRect.height) / vh));
  return { scaleX, scaleY, offsetX, offsetY };
}

export class WebGLLiquidGlassRenderer {
  private readonly canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null = null;
  private quadBuf: WebGLBuffer | null = null;
  private blitP: WebGLProgram | null = null;
  private blurP: WebGLProgram | null = null;
  private glassP: WebGLProgram | null = null;
  private rimP: WebGLProgram | null = null;
  private liquidGlassP: WebGLProgram | null = null;
  private liquidRimP: WebGLProgram | null = null;
  private bgTex: WebGLTexture | null = null;
  private screenTex: WebGLTexture | null = null;
  private hasTex = false;
  private hasScreenTex = false;

  private fboBg: FBO | null = null;
  private fboBlurA: FBO | null = null;
  private fboBlurB: FBO | null = null;
  private fboSizeKey = '';
  private contextLost = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.initGL();
    this.canvas.addEventListener('webglcontextlost', this.onContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  public isReady(): boolean {
    return Boolean(this.gl && !this.contextLost && this.glassP && this.rimP);
  }

  public hasScreenBackdrop(): boolean {
    return this.hasScreenTex;
  }

  public uploadScreenImage(img: HTMLImageElement): boolean {
    const gl = this.gl;
    if (!gl || this.contextLost) return false;
    if (!this.screenTex) {
      this.screenTex = gl.createTexture();
    }
    if (!this.screenTex) return false;
    gl.bindTexture(gl.TEXTURE_2D, this.screenTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.hasScreenTex = true;
    return true;
  }

  public uploadBackdropImage(img: HTMLImageElement): boolean {
    const gl = this.gl;
    if (!gl || this.contextLost) return false;
    if (!this.bgTex) {
      this.bgTex = gl.createTexture();
    }
    if (!this.bgTex) return false;
    gl.bindTexture(gl.TEXTURE_2D, this.bgTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.hasTex = true;
    return true;
  }

  public render(params: WebGLGlassParams): boolean {
    const gl = this.gl;
    if (!gl || this.contextLost || !this.quadBuf) return false;

    const dpr = Math.max(1, Math.min(2, params.dpr || 1));
    const pw = Math.max(2, Math.round(params.width * dpr));
    const ph = Math.max(2, Math.round(params.height * dpr));

    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }

    const activeBgTex =
      params.preferScreenBackdrop && this.hasScreenTex && this.screenTex
        ? this.screenTex
        : this.hasTex && this.bgTex
        ? this.bgTex
        : this.hasScreenTex && this.screenTex
        ? this.screenTex
        : null;

    const isLiquid = params.glassStyle === 'liquid';
    const topFlat = params.topFlat ? 1.0 : 0.0;
    const shoulder = (params.topFlat ? (params.shoulderPx ?? 0) : 0) * dpr;
    const scrimTop = params.scrimTopAlpha ?? 0;
    const scrimBottom = params.scrimBottomAlpha ?? 0;
    const bodyFillAlpha = params.bodyFillAlpha ?? 0;
    const ior = params.ior ?? 1.68;
    const profileN = params.profileN ?? 3.6;
    const displacementPx = (params.displacementPx ?? 24) * dpr;
    const edgeSmooth = (params.edgeSmoothing ?? 1.25) * dpr;
    const maxZ = (params.maxZ ?? 20) * dpr;
    const rimWidth = (params.rimWidth ?? 2.8) * dpr;
    const shininess = params.shininess ?? 36;
    const lightAngle = params.lightAngleDeg ?? 315;
    const aoIntensity = params.aoIntensity ?? 0.14;
    const aoRadius = (params.aoRadius ?? 12) * dpr;
    const contrast = params.contrast ?? 1.06;
    const sheen = params.sheenIntensity ?? 0.06;
    const chromaPx = (isLiquid ? Math.max(0.0, params.chromAberration * 28) : params.chromAberration) * dpr;

    if (params.hasBackdrop && activeBgTex && this.blitP && this.blurP && (isLiquid ? this.liquidGlassP : this.glassP)) {
      this.ensureFBOs(pw, ph);
      if (!this.fboBg || !this.fboBlurA || !this.fboBlurB) return false;

      // 1. Blit cropped panel region into fboBg
      const crop = computeCropUvTransform(params.panelRect, params.viewportSize);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboBg.fbo);
      gl.viewport(0, 0, pw, ph);
      gl.useProgram(this.blitP);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, activeBgTex);
      gl.uniform1i(gl.getUniformLocation(this.blitP, 'u_tex'), 0);
      gl.uniform2f(gl.getUniformLocation(this.blitP, 'u_scale'), crop.scaleX, crop.scaleY);
      gl.uniform2f(gl.getUniformLocation(this.blitP, 'u_offset'), crop.offsetX, crop.offsetY);
      this.drawQuad(this.blitP);

      // 2. Separable 9-tap Gaussian blur passes on half-resolution FBOs
      // Use extra progressive passes for strongly frosted panels (e.g. Settings modal)
      // so high-contrast text behind glass melts smoothly without ghosting.
      const bw = this.fboBlurA.w;
      const bh = this.fboBlurA.h;
      const highFrost = params.blurAmount > 0.30;
      const blurPasses = highFrost ? 5 : BLUR_PASSES;
      const blurSpread = highFrost
        ? Math.max(0.75, 0.75 + Math.min(params.blurAmount, 1.0) * 2.1)
        : Math.max(0.75, 0.75 + params.blurAmount * 4.5);
      gl.useProgram(this.blurP);
      gl.viewport(0, 0, bw, bh);
      const uTexLoc = gl.getUniformLocation(this.blurP, 'u_tex');
      const uDirLoc = gl.getUniformLocation(this.blurP, 'u_dir');

      let srcTex = this.fboBg.tex;
      for (let i = 0; i < blurPasses; i++) {
        const step = blurSpread * (1 + i * (highFrost ? 0.35 : 0.45));
        // Horizontal: src -> blurA
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboBlurA.fbo);
        gl.bindTexture(gl.TEXTURE_2D, srcTex);
        gl.uniform1i(uTexLoc, 0);
        gl.uniform2f(uDirLoc, step / bw, 0);
        this.drawQuad(this.blurP);

        // Vertical: blurA -> blurB
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboBlurB.fbo);
        gl.bindTexture(gl.TEXTURE_2D, this.fboBlurA.tex);
        gl.uniform1i(uTexLoc, 0);
        gl.uniform2f(uDirLoc, 0, step / bh);
        this.drawQuad(this.blurP);
        srcTex = this.fboBlurB.tex;
      }

      // 3. Composite Liquid Glass refraction + chromatic dispersion + Fresnel + specular
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, pw, ph);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      if (isLiquid && this.liquidGlassP) {
        const p = this.liquidGlassP;
        gl.useProgram(p);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.fboBg.tex);
        gl.uniform1i(gl.getUniformLocation(p, 'u_bgTex'), 0);

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.fboBlurB.tex);
        gl.uniform1i(gl.getUniformLocation(p, 'u_blurTex'), 1);

        gl.uniform2f(gl.getUniformLocation(p, 'u_size'), pw, ph);
        gl.uniform1f(gl.getUniformLocation(p, 'u_radius'), params.cornerRadius * dpr);
        gl.uniform1f(gl.getUniformLocation(p, 'u_topFlat'), topFlat);
        gl.uniform1f(gl.getUniformLocation(p, 'u_shoulder'), shoulder);
        gl.uniform1f(gl.getUniformLocation(p, 'u_scrimTop'), scrimTop);
        gl.uniform1f(gl.getUniformLocation(p, 'u_scrimBottom'), scrimBottom);
        gl.uniform1f(gl.getUniformLocation(p, 'u_maxZ'), maxZ);
        gl.uniform1f(gl.getUniformLocation(p, 'u_displacement'), displacementPx);
        gl.uniform1f(gl.getUniformLocation(p, 'u_edgeSmooth'), edgeSmooth);
        gl.uniform1f(gl.getUniformLocation(p, 'u_profileN'), profileN);
        gl.uniform1f(gl.getUniformLocation(p, 'u_ior'), ior);
        gl.uniform1f(gl.getUniformLocation(p, 'u_chroma'), chromaPx);
        gl.uniform1f(gl.getUniformLocation(p, 'u_tint'), params.tintStrength);
        gl.uniform1f(gl.getUniformLocation(p, 'u_specular'), params.specular);
        gl.uniform1f(gl.getUniformLocation(p, 'u_rimWidth'), rimWidth);
        gl.uniform1f(gl.getUniformLocation(p, 'u_rimIntensity'), params.edgeHighlight);
        gl.uniform1f(gl.getUniformLocation(p, 'u_rimPower'), 0.48);
        gl.uniform1f(gl.getUniformLocation(p, 'u_rimDirPower'), 2.8);
        gl.uniform1f(gl.getUniformLocation(p, 'u_sheen'), sheen);
        gl.uniform1f(gl.getUniformLocation(p, 'u_shininess'), shininess);
        gl.uniform1f(gl.getUniformLocation(p, 'u_aoIntensity'), aoIntensity);
        gl.uniform1f(gl.getUniformLocation(p, 'u_aoRadius'), aoRadius);
        gl.uniform1f(gl.getUniformLocation(p, 'u_lightAngle'), lightAngle);
        gl.uniform1f(gl.getUniformLocation(p, 'u_brightness'), 1.0 + params.brightness);
        gl.uniform1f(gl.getUniformLocation(p, 'u_contrast'), contrast);
        gl.uniform1f(gl.getUniformLocation(p, 'u_sat'), 1.0 + params.saturation);
        gl.uniform2f(gl.getUniformLocation(p, 'u_pointer'), params.pointerX, params.pointerY);
        gl.uniform1f(gl.getUniformLocation(p, 'u_hover'), params.hoverBoost);

        this.drawQuad(p);
        return true;
      }

      if (!this.glassP) return false;
      gl.useProgram(this.glassP);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.fboBg.tex);
      gl.uniform1i(gl.getUniformLocation(this.glassP, 'u_bgTex'), 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.fboBlurB.tex);
      gl.uniform1i(gl.getUniformLocation(this.glassP, 'u_blurTex'), 1);

      gl.uniform2f(gl.getUniformLocation(this.glassP, 'u_size'), pw, ph);
      gl.uniform1f(gl.getUniformLocation(this.glassP, 'u_radius'), params.cornerRadius * dpr);
      gl.uniform1f(gl.getUniformLocation(this.glassP, 'u_refract'), params.refraction);
      gl.uniform1f(gl.getUniformLocation(this.glassP, 'u_chroma'), params.chromAberration);
      gl.uniform1f(gl.getUniformLocation(this.glassP, 'u_edgeHL'), params.edgeHighlight);
      gl.uniform1f(gl.getUniformLocation(this.glassP, 'u_spec'), params.specular);
      gl.uniform1f(gl.getUniformLocation(this.glassP, 'u_fresnel'), params.fresnel);
      gl.uniform1f(gl.getUniformLocation(this.glassP, 'u_sat'), params.saturation);
      gl.uniform1f(gl.getUniformLocation(this.glassP, 'u_tint'), params.tintStrength);
      gl.uniform1f(gl.getUniformLocation(this.glassP, 'u_zRadius'), params.zRadius * dpr);
      gl.uniform1f(gl.getUniformLocation(this.glassP, 'u_brightness'), params.brightness);
      gl.uniform2f(gl.getUniformLocation(this.glassP, 'u_pointer'), params.pointerX, params.pointerY);
      gl.uniform1f(gl.getUniformLocation(this.glassP, 'u_hover'), params.hoverBoost);

      this.drawQuad(this.glassP);
      return true;
    }

    if (isLiquid && this.liquidRimP) {
      const p = this.liquidRimP;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, pw, ph);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(p);

      gl.uniform2f(gl.getUniformLocation(p, 'u_size'), pw, ph);
      gl.uniform1f(gl.getUniformLocation(p, 'u_radius'), params.cornerRadius * dpr);
      gl.uniform1f(gl.getUniformLocation(p, 'u_topFlat'), topFlat);
      gl.uniform1f(gl.getUniformLocation(p, 'u_shoulder'), shoulder);
      gl.uniform1f(gl.getUniformLocation(p, 'u_scrimTop'), scrimTop);
      gl.uniform1f(gl.getUniformLocation(p, 'u_scrimBottom'), scrimBottom);
      gl.uniform1f(gl.getUniformLocation(p, 'u_bodyFillAlpha'), bodyFillAlpha);
      gl.uniform1f(gl.getUniformLocation(p, 'u_maxZ'), maxZ);
      gl.uniform1f(gl.getUniformLocation(p, 'u_edgeSmooth'), edgeSmooth);
      gl.uniform1f(gl.getUniformLocation(p, 'u_profileN'), profileN);
      gl.uniform1f(gl.getUniformLocation(p, 'u_chroma'), chromaPx);
      gl.uniform1f(gl.getUniformLocation(p, 'u_specular'), params.specular);
      gl.uniform1f(gl.getUniformLocation(p, 'u_rimWidth'), rimWidth);
      gl.uniform1f(gl.getUniformLocation(p, 'u_rimIntensity'), params.edgeHighlight);
      gl.uniform1f(gl.getUniformLocation(p, 'u_rimPower'), 0.48);
      gl.uniform1f(gl.getUniformLocation(p, 'u_rimDirPower'), 2.8);
      gl.uniform1f(gl.getUniformLocation(p, 'u_sheen'), sheen);
      gl.uniform1f(gl.getUniformLocation(p, 'u_shininess'), shininess);
      gl.uniform1f(gl.getUniformLocation(p, 'u_aoIntensity'), aoIntensity);
      gl.uniform1f(gl.getUniformLocation(p, 'u_aoRadius'), aoRadius);
      gl.uniform1f(gl.getUniformLocation(p, 'u_lightAngle'), lightAngle);
      gl.uniform2f(gl.getUniformLocation(p, 'u_pointer'), params.pointerX, params.pointerY);
      gl.uniform1f(gl.getUniformLocation(p, 'u_hover'), params.hoverBoost);

      this.drawQuad(p);
      return true;
    }

    if (this.rimP) {
      // Optical Fresnel + specular + prismatic rim overlay over CSS backdrop-filter
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, pw, ph);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(this.rimP);

      gl.uniform2f(gl.getUniformLocation(this.rimP, 'u_size'), pw, ph);
      gl.uniform1f(gl.getUniformLocation(this.rimP, 'u_radius'), params.cornerRadius * dpr);
      gl.uniform1f(gl.getUniformLocation(this.rimP, 'u_edgeHL'), params.edgeHighlight);
      gl.uniform1f(gl.getUniformLocation(this.rimP, 'u_spec'), params.specular);
      gl.uniform1f(gl.getUniformLocation(this.rimP, 'u_fresnel'), params.fresnel);
      gl.uniform1f(gl.getUniformLocation(this.rimP, 'u_chroma'), params.chromAberration);
      gl.uniform1f(gl.getUniformLocation(this.rimP, 'u_zRadius'), params.zRadius * dpr);
      gl.uniform2f(gl.getUniformLocation(this.rimP, 'u_pointer'), params.pointerX, params.pointerY);
      gl.uniform1f(gl.getUniformLocation(this.rimP, 'u_hover'), params.hoverBoost);

      this.drawQuad(this.rimP);
      return true;
    }

    return false;
  }

  public destroy(): void {
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.cleanupGL();
  }

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };

  private onContextRestored = () => {
    this.contextLost = false;
    this.cleanupGL();
    this.initGL();
  };

  private initGL(): void {
    const gl = this.canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) return;
    this.gl = gl;

    this.quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );

    this.blitP = this.linkProgram(VS_QUAD, FS_BLIT);
    this.blurP = this.linkProgram(VS_QUAD, FS_BLUR);
    this.glassP = this.linkProgram(VS_QUAD, FS_GLASS);
    this.rimP = this.linkProgram(VS_QUAD, FS_GLASS_RIM);
    this.liquidGlassP = this.linkProgram(VS_QUAD, FS_LIQUID_GLASS);
    this.liquidRimP = this.linkProgram(VS_QUAD, FS_LIQUID_GLASS_RIM);
  }

  private cleanupGL(): void {
    const gl = this.gl;
    if (!gl) return;
    this.freeFBO(this.fboBg);
    this.freeFBO(this.fboBlurA);
    this.freeFBO(this.fboBlurB);
    this.fboBg = null;
    this.fboBlurA = null;
    this.fboBlurB = null;
    this.fboSizeKey = '';
    if (this.bgTex) gl.deleteTexture(this.bgTex);
    this.bgTex = null;
    this.hasTex = false;
    if (this.screenTex) gl.deleteTexture(this.screenTex);
    this.screenTex = null;
    this.hasScreenTex = false;
    if (this.quadBuf) gl.deleteBuffer(this.quadBuf);
    this.quadBuf = null;
    if (this.blitP) gl.deleteProgram(this.blitP);
    if (this.blurP) gl.deleteProgram(this.blurP);
    if (this.glassP) gl.deleteProgram(this.glassP);
    if (this.rimP) gl.deleteProgram(this.rimP);
    if (this.liquidGlassP) gl.deleteProgram(this.liquidGlassP);
    if (this.liquidRimP) gl.deleteProgram(this.liquidRimP);
    this.blitP = null;
    this.blurP = null;
    this.glassP = null;
    this.rimP = null;
    this.liquidGlassP = null;
    this.liquidRimP = null;
  }

  private ensureFBOs(w: number, h: number): void {
    const key = `${w}x${h}`;
    if (this.fboSizeKey === key && this.fboBg && this.fboBlurA && this.fboBlurB) {
      return;
    }
    this.freeFBO(this.fboBg);
    this.freeFBO(this.fboBlurA);
    this.freeFBO(this.fboBlurB);
    const bw = Math.max(2, w >> 1);
    const bh = Math.max(2, h >> 1);
    this.fboBg = this.makeFBO(w, h);
    this.fboBlurA = this.makeFBO(bw, bh);
    this.fboBlurB = this.makeFBO(bw, bh);
    this.fboSizeKey = key;
  }

  private makeFBO(w: number, h: number): FBO | null {
    const gl = this.gl;
    if (!gl) return null;
    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    if (!tex || !fbo) return null;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, w, h };
  }

  private freeFBO(fboObj: FBO | null): void {
    const gl = this.gl;
    if (!gl || !fboObj) return;
    gl.deleteFramebuffer(fboObj.fbo);
    gl.deleteTexture(fboObj.tex);
  }

  private compileShader(src: string, type: number): WebGLShader | null {
    const gl = this.gl;
    if (!gl) return null;
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error('[WebGLLiquidGlass] shader compile error:', gl.getShaderInfoLog(s));
      gl.deleteShader(s);
      return null;
    }
    return s;
  }

  private linkProgram(vsSrc: string, fsSrc: string): WebGLProgram | null {
    const gl = this.gl;
    if (!gl) return null;
    const vs = this.compileShader(vsSrc, gl.VERTEX_SHADER);
    const fs = this.compileShader(fsSrc, gl.FRAGMENT_SHADER);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return null;
    }
    const prog = gl.createProgram();
    if (!prog) return null;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('[WebGLLiquidGlass] program link error:', gl.getProgramInfoLog(prog));
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  private drawQuad(prog: WebGLProgram): void {
    const gl = this.gl;
    if (!gl || !this.quadBuf) return;
    const loc = gl.getAttribLocation(prog, 'a_pos');
    if (loc < 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
