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

    if (params.hasBackdrop && activeBgTex && this.blitP && this.blurP && this.glassP) {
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
      const bw = this.fboBlurA.w;
      const bh = this.fboBlurA.h;
      const blurSpread = Math.max(0.75, 0.75 + params.blurAmount * 4.5);
      gl.useProgram(this.blurP);
      gl.viewport(0, 0, bw, bh);
      const uTexLoc = gl.getUniformLocation(this.blurP, 'u_tex');
      const uDirLoc = gl.getUniformLocation(this.blurP, 'u_dir');

      let srcTex = this.fboBg.tex;
      for (let i = 0; i < BLUR_PASSES; i++) {
        const step = blurSpread * (1 + i * 0.45);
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

      // 3. Composite Liquid Glass refraction + chromatic dispersion + Fresnel + Blinn-Phong
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, pw, ph);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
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
    this.blitP = null;
    this.blurP = null;
    this.glassP = null;
    this.rimP = null;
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
