import * as THREE from 'three';
import type { BranchId } from '@shared/types';

export interface PlanetTextureBundle {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
  ringMap?: THREE.CanvasTexture;
  dispose: () => void;
}

export interface PlanetSpec {
  id: BranchId;
  index: string;
  shortTag: string;
  orbitRadius: number;
  radius: number;
  orbitSpeed: number;
  spinSpeed: number;
  initialAngle: number;
  tiltX: number;
  tiltZ: number;
  axialTilt: number;
  accentHex: string;
  atmosphereHex: string;
  metalness: number;
  roughness: number;
  bumpScale: number;
  emissiveHex?: string;
  emissiveIntensity?: number;
  envMapIntensity?: number;
  ring?: {
    innerScale: number;
    outerScale: number;
    tiltX: number;
    tiltZ: number;
    opacity: number;
  };
  moon?: {
    radius: number;
    orbitRadius: number;
    speed: number;
    colorHex: string;
    inclination: number;
  };
}

export const PLANET_SPECS: PlanetSpec[] = [
  {
    id: 'brand-dna',
    index: '01',
    shortTag: 'DNA',
    orbitRadius: 5.4,
    radius: 0.62,
    orbitSpeed: 0.24,
    spinSpeed: 0.34,
    initialAngle: -0.92,
    tiltX: 0.055,
    tiltZ: -0.04,
    axialTilt: 0.22,
    accentHex: '#F59E0B',
    atmosphereHex: '#FFAD33',
    metalness: 0.32,
    roughness: 0.56,
    bumpScale: 0.05,
    emissiveHex: '#FF9F2E',
    emissiveIntensity: 0.95,
    envMapIntensity: 1.1,
  },
  {
    id: 'analytics',
    index: '02',
    shortTag: 'ANALYTICS',
    orbitRadius: 7.2,
    radius: 0.86,
    orbitSpeed: 0.19,
    spinSpeed: 0.42,
    initialAngle: 2.34,
    tiltX: -0.045,
    tiltZ: 0.055,
    axialTilt: 0.26,
    accentHex: '#38BDF8',
    atmosphereHex: '#22D3EE',
    metalness: 0.22,
    roughness: 0.44,
    bumpScale: 0.025,
    envMapIntensity: 1.15,
    ring: {
      innerScale: 1.24,
      outerScale: 1.66,
      tiltX: 1.32,
      tiltZ: 0.28,
      opacity: 0.78,
    },
    moon: {
      radius: 0.14,
      orbitRadius: 1.98,
      speed: 1.25,
      colorHex: '#DCE7F8',
      inclination: 0.24,
    },
  },
  {
    id: 'competitors',
    index: '03',
    shortTag: 'RIVALS',
    orbitRadius: 9.1,
    radius: 0.68,
    orbitSpeed: 0.155,
    spinSpeed: 0.28,
    initialAngle: 0.48,
    tiltX: 0.075,
    tiltZ: 0.045,
    axialTilt: 0.18,
    accentHex: '#F43F5E',
    atmosphereHex: '#EC4899',
    metalness: 0.26,
    roughness: 0.64,
    bumpScale: 0.065,
    emissiveHex: '#FB3B70',
    emissiveIntensity: 1.15,
    envMapIntensity: 0.95,
  },
  {
    id: 'swipe-vault',
    index: '04',
    shortTag: 'SWIPE',
    orbitRadius: 11.1,
    radius: 0.82,
    orbitSpeed: 0.128,
    spinSpeed: 0.36,
    initialAngle: -2.28,
    tiltX: -0.065,
    tiltZ: -0.05,
    axialTilt: 0.44,
    accentHex: '#A78BFA',
    atmosphereHex: '#8B5CF6',
    metalness: 0.34,
    roughness: 0.36,
    bumpScale: 0.022,
    envMapIntensity: 1.28,
    ring: {
      innerScale: 1.28,
      outerScale: 2.32,
      tiltX: 1.18,
      tiltZ: -0.34,
      opacity: 0.9,
    },
  },
  {
    id: 'ideas',
    index: '05',
    shortTag: 'IDEAS',
    orbitRadius: 13.2,
    radius: 0.72,
    orbitSpeed: 0.105,
    spinSpeed: 0.32,
    initialAngle: 0.96,
    tiltX: 0.05,
    tiltZ: -0.07,
    axialTilt: 0.31,
    accentHex: '#34D399',
    atmosphereHex: '#2DD4BF',
    metalness: 0.18,
    roughness: 0.42,
    bumpScale: 0.028,
    emissiveHex: '#10B981',
    emissiveIntensity: 0.58,
    envMapIntensity: 1.1,
  },
  {
    id: 'scripts',
    index: '06',
    shortTag: 'SCRIPTS',
    orbitRadius: 15.2,
    radius: 0.76,
    orbitSpeed: 0.088,
    spinSpeed: 0.24,
    initialAngle: -0.18,
    tiltX: -0.055,
    tiltZ: 0.065,
    axialTilt: 0.14,
    accentHex: '#E2E8F0',
    atmosphereHex: '#C4B5FD',
    metalness: 0.95,
    roughness: 0.09,
    bumpScale: 0.022,
    envMapIntensity: 1.9,
  },
  {
    id: 'drafts',
    index: '07',
    shortTag: 'DRAFTS',
    orbitRadius: 17.3,
    radius: 0.84,
    orbitSpeed: 0.072,
    spinSpeed: 0.38,
    initialAngle: -2.82,
    tiltX: 0.06,
    tiltZ: 0.04,
    axialTilt: 0.34,
    accentHex: '#FB7185',
    atmosphereHex: '#FB923C',
    metalness: 0.16,
    roughness: 0.48,
    bumpScale: 0.026,
    envMapIntensity: 1.05,
    ring: {
      innerScale: 1.24,
      outerScale: 1.72,
      tiltX: 1.28,
      tiltZ: 0.22,
      opacity: 0.72,
    },
    moon: {
      radius: 0.13,
      orbitRadius: 2.04,
      speed: 0.98,
      colorHex: '#FDE4D2',
      inclination: -0.26,
    },
  },
  {
    id: 'calendar-hooks',
    index: '08',
    shortTag: 'CAL',
    orbitRadius: 19.4,
    radius: 0.7,
    orbitSpeed: 0.058,
    spinSpeed: 0.29,
    initialAngle: -1.16,
    tiltX: -0.07,
    tiltZ: -0.045,
    axialTilt: 0.28,
    accentHex: '#818CF8',
    atmosphereHex: '#A5B4FC',
    metalness: 0.42,
    roughness: 0.24,
    bumpScale: 0.036,
    emissiveHex: '#6366F1',
    emissiveIntensity: 0.28,
    envMapIntensity: 1.38,
    ring: {
      innerScale: 1.22,
      outerScale: 1.54,
      tiltX: 1.38,
      tiltZ: -0.2,
      opacity: 0.68,
    },
  },
];

// --- Fast deterministic seamless 3D value noise for sphere-safe equirectangular textures ---

function hash3(ix: number, iy: number, iz: number, seed: number): number {
  let n =
    Math.imul(ix, 374761393) +
    Math.imul(iy, 668265263) +
    Math.imul(iz, 2147483647) +
    Math.imul(seed, 1274126177);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function noise3(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fy = smooth(y - iy);
  const fz = smooth(z - iz);

  const c000 = hash3(ix, iy, iz, seed);
  const c100 = hash3(ix + 1, iy, iz, seed);
  const c010 = hash3(ix, iy + 1, iz, seed);
  const c110 = hash3(ix + 1, iy + 1, iz, seed);
  const c001 = hash3(ix, iy, iz + 1, seed);
  const c101 = hash3(ix + 1, iy, iz + 1, seed);
  const c011 = hash3(ix, iy + 1, iz + 1, seed);
  const c111 = hash3(ix + 1, iy + 1, iz + 1, seed);

  const x00 = c000 + (c100 - c000) * fx;
  const x10 = c010 + (c110 - c010) * fx;
  const x01 = c001 + (c101 - c001) * fx;
  const x11 = c011 + (c111 - c011) * fx;

  const y0 = x00 + (x10 - x00) * fy;
  const y1 = x01 + (x11 - x01) * fy;
  return y0 + (y1 - y0) * fz;
}

function fbm3(x: number, y: number, z: number, seed: number, octaves = 4): number {
  let value = 0;
  let amp = 0.52;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += amp * noise3(x * freq, y * freq, z * freq, seed + i * 31);
    norm += amp;
    freq *= 2.06;
    amp *= 0.48;
  }
  return value / norm;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

type RGB = [number, number, number];

function mixRGB(a: RGB, b: RGB, t: number): RGB {
  const k = clamp01(t);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function finalizeTexture(canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

function createRingTexture(id: BranchId): THREE.CanvasTexture {
  const w = 512;
  const h = 32;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let x = 0; x < w; x++) {
    const r = x / (w - 1); // 0 = inner edge, 1 = outer edge
    const fade = smoothstep(0.0, 0.1, r) * smoothstep(1.0, 0.88, r);
    let rgb: RGB = [220, 210, 255];
    let alpha = 0;

    if (id === 'analytics') {
      // Holographic cyan-sapphire telemetry rings with crisp concentric tracks
      const track =
        0.5 +
        0.5 * Math.sin(r * 54) * 0.45 +
        (Math.abs(r - 0.34) < 0.04 ? 0.5 : 0) +
        (Math.abs(r - 0.72) < 0.025 ? 0.65 : 0);
      const gap = Math.abs(r - 0.54) < 0.045 ? 0.14 : 1;
      rgb = mixRGB([56, 189, 248], [165, 243, 252], smoothstep(0.15, 0.85, r));
      alpha = fade * clamp01(track * 0.72) * gap;
    } else if (id === 'swipe-vault') {
      // Wide Saturn-style shimmering amethyst / iridescent pearl / gold multi-band ring
      const cassiniGap = smoothstep(0.56, 0.60, r) + (1 - smoothstep(0.50, 0.54, r));
      const fineBands = 0.55 + 0.25 * Math.sin(r * 78) + 0.2 * Math.cos(r * 31 + 1.1);
      const innerBand = mixRGB([167, 139, 250], [238, 224, 255], Math.sin(r * 26) * 0.5 + 0.5);
      const outerBand = mixRGB([196, 181, 253], [248, 198, 226], smoothstep(0.55, 0.92, r));
      rgb = mixRGB(innerBand, outerBand, smoothstep(0.45, 0.62, r));
      alpha = fade * clamp01(fineBands * 0.92) * clamp01(cassiniGap);
    } else if (id === 'drafts') {
      // Warm sunset terracotta / rose-gold banded ring
      const bands = 0.52 + 0.32 * Math.sin(r * 44) + 0.16 * Math.cos(r * 19);
      const gap = Math.abs(r - 0.46) < 0.05 ? 0.18 : 1;
      rgb = mixRGB([251, 146, 60], [253, 186, 196], smoothstep(0.1, 0.9, r));
      alpha = fade * clamp01(bands * 0.78) * gap;
    } else {
      // Calendar-hooks: delicate crystalline indigo-silver halo ring
      const shimmer = 0.45 + 0.45 * Math.sin(r * 36) + (Math.abs(r - 0.5) < 0.06 ? 0.38 : 0);
      rgb = mixRGB([129, 140, 248], [224, 231, 255], smoothstep(0.15, 0.85, r));
      alpha = fade * clamp01(shimmer * 0.72);
    }

    for (let y = 0; y < h; y++) {
      const idx = (y * w + x) * 4;
      data[idx] = Math.round(rgb[0]);
      data[idx + 1] = Math.round(rgb[1]);
      data[idx + 2] = Math.round(rgb[2]);
      data[idx + 3] = Math.round(clamp01(alpha) * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates bespoke 512x256 procedural equirectangular textures (diffuse, bump,
 * roughness, optional emissive, optional ring) for each of the 8 orbiting worlds.
 */
export function generatePlanetTextures(spec: PlanetSpec): PlanetTextureBundle {
  const W = 512;
  const H = 256;

  const diffuseCanvas = makeCanvas(W, H);
  const bumpCanvas = makeCanvas(W, H);
  const roughCanvas = makeCanvas(W, H);
  const needsEmissive = Boolean(spec.emissiveHex);
  const emissiveCanvas = needsEmissive ? makeCanvas(W, H) : null;

  const dCtx = diffuseCanvas.getContext('2d')!;
  const bCtx = bumpCanvas.getContext('2d')!;
  const rCtx = roughCanvas.getContext('2d')!;
  const eCtx = emissiveCanvas ? emissiveCanvas.getContext('2d')! : null;

  const dImg = dCtx.createImageData(W, H);
  const bImg = bCtx.createImageData(W, H);
  const rImg = rCtx.createImageData(W, H);
  const eImg = eCtx ? eCtx.createImageData(W, H) : null;

  const seedMap: Record<BranchId, number> = {
    'brand-dna': 11,
    analytics: 23,
    competitors: 37,
    'swipe-vault': 53,
    ideas: 71,
    scripts: 89,
    drafts: 107,
    'calendar-hooks': 131,
  };
  const seed = seedMap[spec.id];

  for (let py = 0; py < H; py++) {
    const v = py / (H - 1);
    const phi = v * Math.PI; // 0 = north pole, PI = south pole
    const sinPhi = Math.sin(phi);
    const sy = Math.cos(phi);

    for (let px = 0; px < W; px++) {
      const u = px / W;
      const theta = u * Math.PI * 2;
      const sx = sinPhi * Math.cos(theta);
      const sz = sinPhi * Math.sin(theta);

      let rgb: RGB = [180, 180, 195];
      let bump = 0.5;
      let rough = 0.5;
      let emRgb: RGB = [0, 0, 0];

      switch (spec.id) {
        case 'brand-dna': {
          // Solar Amber-Gold Core World: warm bronze-obsidian plates + glowing golden tectonic veins
          const warp = fbm3(sx * 2.4, sy * 2.4, sz * 2.4, seed, 3) * 0.7;
          const n = fbm3(sx * 3.1 + warp, sy * 3.1 - warp, sz * 3.1 + warp, seed + 5, 4);
          const ridge = 1 - Math.abs(fbm3(sx * 4.4 + warp, sy * 4.4, sz * 4.4 - warp, seed + 17, 3) * 2 - 1);
          const vein = smoothstep(0.76, 0.95, ridge);

          const darkBronze: RGB = [42, 24, 18];
          const warmCopper: RGB = [138, 76, 36];
          const moltenGold: RGB = [255, 196, 74];
          const whiteGold: RGB = [255, 246, 206];

          rgb = mixRGB(darkBronze, warmCopper, smoothstep(0.28, 0.76, n));
          rgb = mixRGB(rgb, moltenGold, vein * 0.92);
          rgb = mixRGB(rgb, whiteGold, smoothstep(0.88, 0.98, ridge) * 0.85);

          bump = clamp01(0.32 + n * 0.52 - vein * 0.35);
          rough = clamp01(0.76 - vein * 0.58 - n * 0.14);
          emRgb = [vein * 255, vein * 165, vein * 38];
          break;
        }

        case 'analytics': {
          // Sapphire Telemetry Giant: deep cobalt/sapphire/cyan gas storm bands + iconic vortex storm
          const swirl = fbm3(sx * 2.5, sy * 4.2, sz * 2.5, seed, 4);
          const bandLat = sy * 6.8 + (swirl - 0.5) * 2.3;
          const band = 0.5 + 0.5 * Math.sin(bandLat * Math.PI * 0.55);
          const detail = fbm3(sx * 5.2 + swirl, sy * 9.0, sz * 5.2, seed + 9, 3);

          // Luminous cyan storm eye around equatorial-south latitude
          const eyeDist = Math.hypot((u - 0.36) * 4.2, (v - 0.58) * 6.4);
          const eye = smoothstep(0.62, 0.08, eyeDist);

          const deepNavy: RGB = [16, 38, 98];
          const sapphire: RGB = [34, 102, 218];
          const electricCyan: RGB = [56, 204, 248];
          const iceMist: RGB = [196, 244, 255];

          rgb = mixRGB(deepNavy, sapphire, smoothstep(0.18, 0.75, band));
          rgb = mixRGB(rgb, electricCyan, smoothstep(0.48, 0.88, band * 0.65 + detail * 0.55));
          rgb = mixRGB(rgb, iceMist, eye * 0.82);

          bump = clamp01(0.45 + detail * 0.3 + eye * 0.25);
          rough = clamp01(0.55 - detail * 0.18 - eye * 0.2);
          break;
        }

        case 'competitors': {
          // Crimson-Obsidian Volcanic Rival: dark basalt crust with glowing magenta-crimson fissures
          const warp = fbm3(sx * 2.8, sy * 2.8, sz * 2.8, seed, 3) * 0.65;
          const crust = fbm3(sx * 4.2, sy * 4.2, sz * 4.2, seed + 7, 4);
          const crackNoise = fbm3(sx * 4.8 + warp, sy * 4.8 - warp, sz * 4.8, seed + 19, 3);
          const fissure = smoothstep(0.79, 0.96, 1 - Math.abs(crackNoise * 2 - 1));
          const emberPool = smoothstep(0.68, 0.92, crust) * smoothstep(0.55, 0.85, crackNoise);

          const basalt: RGB = [24, 18, 30];
          const slateRock: RGB = [62, 38, 56];
          const crimsonLava: RGB = [244, 46, 98];
          const hotMagenta: RGB = [255, 134, 198];

          rgb = mixRGB(basalt, slateRock, smoothstep(0.3, 0.78, crust));
          const glow = clamp01(fissure + emberPool * 0.55);
          rgb = mixRGB(rgb, crimsonLava, glow * 0.92);
          rgb = mixRGB(rgb, hotMagenta, smoothstep(0.86, 0.98, glow) * 0.75);

          bump = clamp01(0.25 + crust * 0.68 - fissure * 0.42);
          rough = clamp01(0.86 - glow * 0.65);
          emRgb = [glow * 255, glow * 42, glow * 112];
          break;
        }

        case 'swipe-vault': {
          // Amethyst Ringed Jewel: violet-indigo-lavender crystalline bands
          const swirl = fbm3(sx * 2.6, sy * 3.8, sz * 2.6, seed, 4);
          const lat = sy * 5.6 + (swirl - 0.5) * 1.9;
          const bands = 0.5 + 0.5 * Math.sin(lat * Math.PI * 0.62);
          const facets = fbm3(sx * 6.4, sy * 6.4, sz * 6.4, seed + 13, 3);

          const deepIndigo: RGB = [44, 24, 96];
          const royalViolet: RGB = [118, 72, 224];
          const amethyst: RGB = [180, 146, 252];
          const rosePearl: RGB = [244, 206, 246];

          rgb = mixRGB(deepIndigo, royalViolet, smoothstep(0.15, 0.72, bands));
          rgb = mixRGB(rgb, amethyst, smoothstep(0.45, 0.88, bands * 0.6 + facets * 0.55));
          rgb = mixRGB(rgb, rosePearl, smoothstep(0.72, 0.96, facets * bands * 1.35) * 0.78);

          bump = clamp01(0.42 + facets * 0.36);
          rough = clamp01(0.48 - facets * 0.24);
          break;
        }

        case 'ideas': {
          // Aurora Emerald Nebula World: bioluminescent mint-teal swirling cloud bands + polar aurora
          const w1 = fbm3(sx * 2.2, sy * 2.6, sz * 2.2, seed, 4);
          const w2 = fbm3(sx * 4.0 + w1, sy * 3.6 - w1, sz * 4.0 + w1, seed + 11, 4);
          const polar = smoothstep(0.54, 0.92, Math.abs(sy));
          const aurora = polar * smoothstep(0.48, 0.82, w2);

          const deepTeal: RGB = [12, 54, 58];
          const emerald: RGB = [16, 152, 118];
          const biolumMint: RGB = [74, 240, 204];
          const seafoam: RGB = [204, 255, 242];

          rgb = mixRGB(deepTeal, emerald, smoothstep(0.24, 0.72, w1));
          rgb = mixRGB(rgb, biolumMint, smoothstep(0.48, 0.86, w2));
          rgb = mixRGB(rgb, seafoam, clamp01(aurora * 0.85 + smoothstep(0.76, 0.95, w2) * 0.45));

          bump = clamp01(0.4 + w2 * 0.42);
          rough = clamp01(0.56 - w2 * 0.25);
          const glow = clamp01(aurora * 0.9 + smoothstep(0.68, 0.94, w2) * 0.52);
          emRgb = [glow * 52, glow * 238, glow * 188];
          break;
        }

        case 'scripts': {
          // Liquid-Chrome Pearl Sphere: sculpted liquid-silver / iridescent pearl ripples
          const ripple1 = fbm3(sx * 2.8, sy * 2.8, sz * 2.8, seed, 3);
          const ripple2 = fbm3(sx * 4.8 + ripple1 * 0.8, sy * 4.8, sz * 4.8 - ripple1 * 0.8, seed + 19, 3);
          const wave = 0.5 + 0.5 * Math.sin((sx * 2.4 + sy * 1.8 + ripple1 * 2.2) * Math.PI);

          const silverBase: RGB = [226, 232, 244];
          const pearlBlush: RGB = [248, 230, 244];
          const chromeCyan: RGB = [212, 236, 252];
          const warmChampagne: RGB = [252, 240, 224];

          rgb = mixRGB(silverBase, chromeCyan, smoothstep(0.25, 0.75, ripple1));
          rgb = mixRGB(rgb, pearlBlush, smoothstep(0.45, 0.85, wave) * 0.48);
          rgb = mixRGB(rgb, warmChampagne, smoothstep(0.55, 0.9, ripple2) * 0.42);

          bump = clamp01(0.45 + (ripple2 - 0.5) * 0.36 + (wave - 0.5) * 0.14);
          rough = clamp01(0.06 + (1 - ripple2) * 0.1);
          break;
        }

        case 'drafts': {
          // Terracotta-Coral Ringed Giant: warm sunset-coral, apricot & rose-cream atmospheric bands
          const swirl = fbm3(sx * 2.4, sy * 4.4, sz * 2.4, seed, 4);
          const bandLat = sy * 6.2 + (swirl - 0.5) * 2.1;
          const bands = 0.5 + 0.5 * Math.sin(bandLat * Math.PI * 0.6);
          const eddies = fbm3(sx * 5.0 + swirl, sy * 7.8, sz * 5.0, seed + 23, 3);

          const terracotta: RGB = [166, 62, 54];
          const sunsetCoral: RGB = [238, 108, 92];
          const warmApricot: RGB = [252, 168, 126];
          const roseCream: RGB = [255, 224, 210];

          rgb = mixRGB(terracotta, sunsetCoral, smoothstep(0.16, 0.68, bands));
          rgb = mixRGB(rgb, warmApricot, smoothstep(0.44, 0.86, bands * 0.68 + eddies * 0.45));
          rgb = mixRGB(rgb, roseCream, smoothstep(0.7, 0.95, eddies * 0.6 + bands * 0.5) * 0.72);

          bump = clamp01(0.46 + eddies * 0.28);
          rough = clamp01(0.58 - eddies * 0.16);
          break;
        }

        case 'calendar-hooks': {
          // Celestial Indigo-Silver Ice World: crystalline periwinkle-silver streaks & glacial ridges
          const w = fbm3(sx * 2.6, sy * 2.6, sz * 2.6, seed, 4);
          const streaks = 1 - Math.abs(fbm3(sx * 5.2 + w, sy * 3.4, sz * 5.2 - w, seed + 15, 3) * 2 - 1);
          const polarCap = smoothstep(0.62, 0.94, Math.abs(sy) + (w - 0.5) * 0.22);

          const deepCelestial: RGB = [42, 48, 118];
          const periwinkle: RGB = [114, 130, 232];
          const glacialSilver: RGB = [214, 224, 250];
          const frostWhite: RGB = [244, 248, 255];

          rgb = mixRGB(deepCelestial, periwinkle, smoothstep(0.24, 0.75, w));
          rgb = mixRGB(rgb, glacialSilver, smoothstep(0.66, 0.93, streaks) * 0.85);
          rgb = mixRGB(rgb, frostWhite, polarCap * 0.88);

          bump = clamp01(0.35 + w * 0.32 + smoothstep(0.65, 0.95, streaks) * 0.34);
          rough = clamp01(0.42 - smoothstep(0.65, 0.95, streaks) * 0.26 - polarCap * 0.14);
          const frostGlow = smoothstep(0.78, 0.96, streaks) * 0.55;
          emRgb = [frostGlow * 140, frostGlow * 165, frostGlow * 255];
          break;
        }
      }

      const idx = (py * W + px) * 4;
      dImg.data[idx] = Math.round(clamp01(rgb[0] / 255) * 255);
      dImg.data[idx + 1] = Math.round(clamp01(rgb[1] / 255) * 255);
      dImg.data[idx + 2] = Math.round(clamp01(rgb[2] / 255) * 255);
      dImg.data[idx + 3] = 255;

      const bByte = Math.round(clamp01(bump) * 255);
      bImg.data[idx] = bByte;
      bImg.data[idx + 1] = bByte;
      bImg.data[idx + 2] = bByte;
      bImg.data[idx + 3] = 255;

      const rByte = Math.round(clamp01(rough) * 255);
      rImg.data[idx] = rByte;
      rImg.data[idx + 1] = rByte;
      rImg.data[idx + 2] = rByte;
      rImg.data[idx + 3] = 255;

      if (eImg) {
        eImg.data[idx] = Math.round(clamp01(emRgb[0] / 255) * 255);
        eImg.data[idx + 1] = Math.round(clamp01(emRgb[1] / 255) * 255);
        eImg.data[idx + 2] = Math.round(clamp01(emRgb[2] / 255) * 255);
        eImg.data[idx + 3] = 255;
      }
    }
  }

  dCtx.putImageData(dImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  if (eCtx && eImg) eCtx.putImageData(eImg, 0, 0);

  const map = finalizeTexture(diffuseCanvas, true);
  const bumpMap = finalizeTexture(bumpCanvas, false);
  const roughnessMap = finalizeTexture(roughCanvas, false);
  const emissiveMap = emissiveCanvas ? finalizeTexture(emissiveCanvas, true) : undefined;
  const ringMap = spec.ring ? createRingTexture(spec.id) : undefined;

  return {
    map,
    bumpMap,
    roughnessMap,
    emissiveMap,
    ringMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
      emissiveMap?.dispose();
      ringMap?.dispose();
    },
  };
}

/**
 * Soft multi-stop radial bloom halo sprite texture for the Central Star.
 */
export function createStarHaloTexture(mode: 'dark' | 'light'): THREE.CanvasTexture {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const grad = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);

  if (mode === 'dark') {
    grad.addColorStop(0.0, 'rgba(255, 248, 224, 0.96)');
    grad.addColorStop(0.22, 'rgba(255, 178, 72, 0.62)');
    grad.addColorStop(0.46, 'rgba(236, 72, 153, 0.28)');
    grad.addColorStop(0.72, 'rgba(139, 92, 246, 0.10)');
    grad.addColorStop(1.0, 'rgba(139, 92, 246, 0.0)');
  } else {
    grad.addColorStop(0.0, 'rgba(255, 245, 214, 0.85)');
    grad.addColorStop(0.24, 'rgba(255, 176, 84, 0.42)');
    grad.addColorStop(0.5, 'rgba(236, 72, 153, 0.18)');
    grad.addColorStop(0.78, 'rgba(167, 139, 250, 0.07)');
    grad.addColorStop(1.0, 'rgba(167, 139, 250, 0.0)');
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a procedural equirectangular studio + sunset environment map via PMREM
 * so metallic & crystalline worlds (especially the Liquid-Chrome Pearl Scripts sphere!)
 * reflect rich warm sunset gold, iridescent pearl, cerulean, and violet light panels.
 */
export function createProceduralEnvMap(
  renderer: THREE.WebGLRenderer,
  mode: 'dark' | 'light'
): THREE.Texture {
  const w = 256;
  const h = 128;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d')!;

  const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
  if (mode === 'dark') {
    bgGrad.addColorStop(0.0, '#131632');
    bgGrad.addColorStop(0.45, '#1d1438');
    bgGrad.addColorStop(0.72, '#100c20');
    bgGrad.addColorStop(1.0, '#070812');
  } else {
    // High-contrast studio light prism: crisp pearl zenith + deep slate-indigo horizon band
    // so liquid-chrome spheres pop with sculptural mirror contrast against the bright sky
    bgGrad.addColorStop(0.0, '#eff6ff');
    bgGrad.addColorStop(0.32, '#dbeafe');
    bgGrad.addColorStop(0.50, '#2e385c');
    bgGrad.addColorStop(0.68, '#464d7a');
    bgGrad.addColorStop(0.84, '#9a8cc2');
    bgGrad.addColorStop(1.0, '#f3d6e8');
  }
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  const addSoftbox = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    inner: string,
    outer: string
  ) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  if (mode === 'dark') {
    // Warm solar amber specular panel
    addSoftbox(w * 0.24, h * 0.44, 46, 26, 'rgba(255, 224, 152, 0.95)', 'rgba(255, 160, 48, 0)');
    // Sunset magenta-rose specular strip
    addSoftbox(w * 0.56, h * 0.32, 54, 24, 'rgba(244, 114, 182, 0.85)', 'rgba(236, 72, 153, 0)');
    // Crisp pearl-cyan overhead rim strip
    addSoftbox(w * 0.82, h * 0.24, 48, 22, 'rgba(210, 240, 255, 0.9)', 'rgba(99, 102, 241, 0)');
    // Soft violet under-bounce
    addSoftbox(w * 0.42, h * 0.78, 60, 24, 'rgba(139, 92, 246, 0.55)', 'rgba(139, 92, 246, 0)');
  } else {
    // Crisp studio softboxes over deep slate horizon for dramatic liquid-chrome pearl reflections
    addSoftbox(w * 0.24, h * 0.26, 56, 26, 'rgba(255, 255, 255, 1.0)', 'rgba(255, 255, 255, 0)');
    addSoftbox(w * 0.56, h * 0.42, 48, 22, 'rgba(255, 212, 160, 0.94)', 'rgba(251, 146, 60, 0)');
    addSoftbox(w * 0.80, h * 0.28, 52, 24, 'rgba(186, 226, 255, 0.96)', 'rgba(96, 165, 250, 0)');
    addSoftbox(w * 0.40, h * 0.74, 54, 24, 'rgba(244, 152, 204, 0.88)', 'rgba(236, 72, 153, 0)');
    addSoftbox(w * 0.12, h * 0.58, 42, 18, 'rgba(30, 38, 72, 0.65)', 'rgba(30, 38, 72, 0)');
  }

  const equirect = new THREE.CanvasTexture(canvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;
  equirect.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envTarget = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();

  return envTarget.texture;
}

/**
 * Helper to convert a RingGeometry's UVs to clean radial (u = 0 inner -> 1 outer)
 * coordinates so our 512x32 concentric ring band textures map seamlessly around 360 degrees.
 */
export function applyRadialRingUVs(
  geometry: THREE.RingGeometry,
  innerRadius: number,
  outerRadius: number
): void {
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const v3 = new THREE.Vector3();
  const span = Math.max(outerRadius - innerRadius, 0.0001);

  for (let i = 0; i < pos.count; i++) {
    v3.fromBufferAttribute(pos, i);
    const radius = v3.length();
    const u = clamp01((radius - innerRadius) / span);
    const angle = (Math.atan2(v3.y, v3.x) + Math.PI) / (Math.PI * 2);
    uv.setXY(i, u, angle);
  }
  uv.needsUpdate = true;
}

// Keep unused mix exported or clean if needed
export { mix };
