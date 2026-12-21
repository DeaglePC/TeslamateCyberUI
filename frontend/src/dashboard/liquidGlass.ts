/**
 * Physical Liquid Glass optical refraction engine for non-Apple / Chromium engines
 * (Windows WebView2, Android WebView, Chrome/Edge/Brave/Linux).
 *
 * Implements the open-source Snell's Law convex-squircle bezel displacement model
 * (kube.io) combined with RGB chromatic aberration dispersion (liquid-glass-react)
 * and Fresnel rim specular highlights inside GPU-composited SVG <filter> pipelines.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
const DEFS_ID = 'lg-optics-defs';

export const OPTIC_FILTER_IDS = {
  orb: 'lg-opt-orb',
  pill: 'lg-opt-pill',
  bar: 'lg-opt-bar',
  vpill: 'lg-opt-vpill',
  sheet: 'lg-opt-sheet',
} as const;

interface OpticPreset {
  id: string;
  width: number;
  height: number;
  radius: number;
  bezel: number;
  scale: number;
  blur: number;
  specular: number;
}

const PRESETS: readonly OpticPreset[] = [
  {
    id: OPTIC_FILTER_IDS.orb,
    width: 64,
    height: 64,
    radius: 32,
    bezel: 13,
    scale: 12,
    blur: 0.4,
    specular: 0.34,
  },
  {
    id: OPTIC_FILTER_IDS.pill,
    width: 180,
    height: 44,
    radius: 22,
    bezel: 11,
    scale: 11,
    blur: 0.4,
    specular: 0.32,
  },
  {
    id: OPTIC_FILTER_IDS.bar,
    width: 360,
    height: 62,
    radius: 31,
    bezel: 14,
    scale: 16,
    blur: 0.6,
    specular: 0.36,
  },
  {
    id: OPTIC_FILTER_IDS.vpill,
    width: 44,
    height: 88,
    radius: 22,
    bezel: 11,
    scale: 11,
    blur: 0.4,
    specular: 0.34,
  },
  {
    id: OPTIC_FILTER_IDS.sheet,
    width: 320,
    height: 240,
    radius: 24,
    bezel: 18,
    scale: 12,
    blur: 2.6,
    specular: 0.22,
  },
];

/**
 * Only Chromium/Blink supports live DOM refraction via `backdrop-filter: url(#svg)`.
 * Apple WebKit (macOS/iOS/iPadOS WKWebView & Safari) and Firefox must stay on
 * standard frosted CSS `backdrop-filter` so the blur is never dropped.
 */
export function supportsOpticalRefraction(): boolean {
  if (typeof window === 'undefined' || typeof CSS === 'undefined') return false;
  if (
    window.cyberNative === 'mac' ||
    window.cyberNative === 'ios' ||
    window.cyberNative === 'ipad'
  ) {
    return false;
  }
  const ua = navigator.userAgent || '';
  const isBlink =
    ('chrome' in window ||
      /(?:Chrome|Chromium|Edg)\/\d+/.test(ua) ||
      window.cyberNative === 'windows' ||
      window.cyberNative === 'android') &&
    !/\bFirefox\//.test(ua);
  if (!isBlink) return false;
  return CSS.supports('backdrop-filter', `url(#${OPTIC_FILTER_IDS.orb})`);
}

/**
 * Precomputes a 1D refraction displacement profile across a convex squircle bezel
 * using Snell's Law (n1 = 1.0 air -> n2 = 1.5 crown glass).
 *
 * Height profile: h(t) = (1 - (1 - t)^4)^(1/4), where t = 0 is the outer edge
 * and t = 1 is the inner flat plateau (where slope h'(1) = 0 for a seamless join).
 */
function buildSnellProfile(samples = 128, ior = 1.5): Float32Array {
  const table = new Float32Array(samples);
  const raw = new Float32Array(samples);
  let maxDisp = 0;

  for (let i = 0; i < samples; i++) {
    // Clamp slightly inside 0 to avoid infinite derivative at the exact mathematical rim.
    const t = Math.max(0.012, i / (samples - 1));
    const u = 1 - t;
    const u3 = u * u * u;
    const u4 = u3 * u;
    const height = Math.pow(Math.max(1e-6, 1 - u4), 0.25);
    // Derivative dh/dt = (1 - t)^3 / (1 - (1 - t)^4)^(3/4)
    const slope = u3 / Math.pow(Math.max(1e-6, 1 - u4), 0.75);
    const incident = Math.atan(slope);
    const sinRefracted = Math.min(0.999, Math.sin(incident) / ior);
    const refracted = Math.asin(sinRefracted);
    const deflection = Math.tan(Math.max(0, incident - refracted));
    // Weight by optical thickness along the bezel curve.
    const disp = deflection * (0.45 + 0.55 * height);
    raw[i] = disp;
    if (disp > maxDisp) maxDisp = disp;
  }

  const invMax = maxDisp > 0 ? 1 / maxDisp : 1;
  for (let i = 0; i < samples; i++) {
    // Smooth cosine taper at the inner boundary prevents any visible ring artifact.
    const t = i / (samples - 1);
    const innerFade = 1 - t * t;
    table[i] = Math.min(1, raw[i] * invMax * innerFade);
  }
  return table;
}

/**
 * Generates paired displacement & Fresnel specular rim PNG data URLs for a
 * rounded-rectangle / capsule / circle geometry via signed distance fields.
 */
function renderOpticMaps(
  preset: OpticPreset,
  snell: Float32Array
): { displacementUrl: string; specularUrl: string } | null {
  const { width: w, height: h, radius: rawR, bezel, specular } = preset;
  const r = Math.min(rawR, w * 0.5, h * 0.5);
  const halfW = w * 0.5;
  const halfH = h * 0.5;
  const innerW = halfW - r;
  const innerH = halfH - r;

  const dispCanvas = document.createElement('canvas');
  dispCanvas.width = w;
  dispCanvas.height = h;
  const dispCtx = dispCanvas.getContext('2d');
  if (!dispCtx) return null;

  const specCanvas = document.createElement('canvas');
  specCanvas.width = w;
  specCanvas.height = h;
  const specCtx = specCanvas.getContext('2d');
  if (!specCtx) return null;

  const dispImg = dispCtx.createImageData(w, h);
  const specImg = specCtx.createImageData(w, h);
  const dd = dispImg.data;
  const sd = specImg.data;

  // Directional key light from top-left (-0.72, -0.69) + subtle opposite rim bounce.
  const lx = -0.72;
  const ly = -0.69;
  const lastSample = snell.length - 1;

  for (let y = 0; y < h; y++) {
    const py = y + 0.5 - halfH;
    const ay = Math.abs(py);
    const qy = ay - innerH;

    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - halfW;
      const ax = Math.abs(px);
      const qx = ax - innerW;

      const idx = (y * w + x) * 4;

      // Signed distance to rounded box boundary (negative inside).
      const ox = Math.max(qx, 0);
      const oy = Math.max(qy, 0);
      const outsideDist = Math.hypot(ox, oy);
      const insideDist = Math.min(Math.max(qx, qy), 0);
      const sdf = outsideDist + insideDist - r;
      const edgeDepth = -sdf;

      if (edgeDepth <= 0 || edgeDepth >= bezel) {
        dd[idx] = 128;
        dd[idx + 1] = 128;
        dd[idx + 2] = 128;
        dd[idx + 3] = 255;
        continue;
      }

      // Outward unit normal pointing from interior toward nearest perimeter.
      let nx = 0;
      let ny = 0;
      if (qx > 0 && qy > 0) {
        const inv = 1 / Math.max(1e-5, outsideDist);
        nx = (px < 0 ? -qx : qx) * inv;
        ny = (py < 0 ? -qy : qy) * inv;
      } else if (qx > qy) {
        nx = px < 0 ? -1 : 1;
      } else {
        ny = py < 0 ? -1 : 1;
      }

      const t = edgeDepth / bezel;
      const mag = snell[Math.min(lastSample, Math.max(0, Math.round(t * lastSample)))];

      // Sample strictly INWARD along the bezel normal so feDisplacementMap never
      // reads out-of-bounds transparent black (which causes cyan/red edge fringes
      // on light backgrounds when RGB channels have different displacement scales).
      const vx = -nx * mag;
      const vy = -ny * mag;
      dd[idx] = Math.max(0, Math.min(255, Math.round(128 + vx * 127)));
      dd[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + vy * 127)));
      dd[idx + 2] = 128;
      dd[idx + 3] = 255;

      // Fresnel rim specular highlight peaking near the curved edge shoulder.
      const rimBand = Math.exp(-Math.pow((t - 0.14) / 0.2, 2));
      const keyDot = Math.max(0, nx * lx + ny * ly);
      const bounceDot = Math.max(0, -(nx * lx + ny * ly));
      const glint = rimBand * (Math.pow(keyDot, 1.8) + 0.34 * Math.pow(bounceDot, 2.4)) * specular;
      const alpha = Math.max(0, Math.min(255, Math.round(glint * 255)));
      if (alpha > 0) {
        sd[idx] = 255;
        sd[idx + 1] = 255;
        sd[idx + 2] = 255;
        sd[idx + 3] = alpha;
      }
    }
  }

  dispCtx.putImageData(dispImg, 0, 0);
  specCtx.putImageData(specImg, 0, 0);
  return {
    displacementUrl: dispCanvas.toDataURL('image/png'),
    specularUrl: specCanvas.toDataURL('image/png'),
  };
}

function createFilterElement(preset: OpticPreset, dispUrl: string, specUrl: string): SVGFilterElement {
  const filter = document.createElementNS(SVG_NS, 'filter');
  filter.setAttribute('id', preset.id);
  filter.setAttribute('x', '0%');
  filter.setAttribute('y', '0%');
  filter.setAttribute('width', '100%');
  filter.setAttribute('height', '100%');
  filter.setAttribute('color-interpolation-filters', 'sRGB');

  const el = (tag: string, attrs: Record<string, string>) => {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  };

  // 1. Pre-soften source backdrop slightly while clamping edge pixels (duplicate)
  // so Gaussian blur never pulls transparent black into light-mode rims.
  filter.append(
    el('feGaussianBlur', {
      in: 'SourceGraphic',
      stdDeviation: String(preset.blur),
      edgeMode: 'duplicate',
      result: 'soft',
    })
  );

  // 2. Load the Snell convex-squircle displacement vector field.
  filter.append(
    el('feImage', {
      href: dispUrl,
      x: '0',
      y: '0',
      width: '100%',
      height: '100%',
      preserveAspectRatio: 'none',
      result: 'dispMap',
    })
  );

  // 3. Single-pass Snell's Law refraction (avoids multi-channel RGB edge clipping
  // that paints false cyan/red fringes on clean light backgrounds).
  filter.append(
    el('feDisplacementMap', {
      in: 'soft',
      in2: 'dispMap',
      scale: preset.scale.toFixed(2),
      xChannelSelector: 'R',
      yChannelSelector: 'G',
      result: 'refracted',
    }),
    // 4. Composite directional Fresnel specular rim highlight.
    el('feImage', {
      href: specUrl,
      x: '0',
      y: '0',
      width: '100%',
      height: '100%',
      preserveAspectRatio: 'none',
      result: 'specular',
    }),
    el('feBlend', { in: 'refracted', in2: 'specular', mode: 'screen' })
  );

  return filter;
}

/**
 * Ensures the shared SVG optical filter registry is mounted in document.body.
 * Returns true if the refraction filters were successfully initialized.
 */
export function mountLiquidGlassOptics(): boolean {
  if (typeof document === 'undefined' || !supportsOpticalRefraction()) return false;
  if (document.getElementById(DEFS_ID)) return true;

  try {
    const snell = buildSnellProfile();
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('id', DEFS_ID);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.style.cssText =
      'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;overflow:hidden;';

    const defs = document.createElementNS(SVG_NS, 'defs');
    let built = 0;
    for (const preset of PRESETS) {
      const maps = renderOpticMaps(preset, snell);
      if (!maps) continue;
      defs.append(createFilterElement(preset, maps.displacementUrl, maps.specularUrl));
      built++;
    }
    if (built === 0) return false;
    svg.append(defs);
    document.body.append(svg);
    return true;
  } catch {
    return false;
  }
}

export function unmountLiquidGlassOptics(): void {
  if (typeof document === 'undefined') return;
  document.getElementById(DEFS_ID)?.remove();
}

const INTERACTIVE_GLASS_SELECTOR = [
  '.sheet-close',
  '.map-controls > .map-ctrl',
  '.map-zoom',
  '.pill',
  '.top-tabs',
  '.appbar .icon-btn.surface',
  '.appbar .icon-btn.back',
].join(',');

/**
 * Lightweight pointer-reactive specular glint tracker for hover-capable devices.
 * Updates --lg-mx / --lg-my on the hovered glass control so its rim highlight
 * follows the light angle smoothly, mimicking Apple's interactive Liquid Glass.
 */
export function attachGlassSpecularTracker(): () => void {
  if (
    typeof window === 'undefined' ||
    !window.matchMedia?.('(hover: hover)').matches ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  ) {
    return () => {};
  }

  let active: HTMLElement | null = null;
  let raf = 0;
  let pendingX = 0;
  let pendingY = 0;

  const flush = () => {
    raf = 0;
    if (!active || !active.isConnected) return;
    const rect = active.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(0, Math.min(100, ((pendingX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((pendingY - rect.top) / rect.height) * 100));
    active.style.setProperty('--lg-mx', `${x.toFixed(1)}%`);
    active.style.setProperty('--lg-my', `${y.toFixed(1)}%`);
  };

  const clear = () => {
    if (!active) return;
    active.style.removeProperty('--lg-mx');
    active.style.removeProperty('--lg-my');
    active = null;
  };

  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    const target = (e.target as Element | null)?.closest<HTMLElement>(INTERACTIVE_GLASS_SELECTOR) ?? null;
    if (target !== active) {
      clear();
      active = target;
    }
    if (!active) return;
    pendingX = e.clientX;
    pendingY = e.clientY;
    if (!raf) raf = requestAnimationFrame(flush);
  };

  document.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointercancel', clear, { passive: true });
  window.addEventListener('blur', clear, { passive: true });

  return () => {
    if (raf) cancelAnimationFrame(raf);
    clear();
    document.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointercancel', clear);
    window.removeEventListener('blur', clear);
  };
}
