import * as THREE from 'three';

const SIMPLEX_3D_GLSL = /* glsl */ `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);

  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);

  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;

  i = mod289(i);
  vec4 p = permute(permute(permute(
             i.z + vec4(0.0, i1.z, i2.z, 1.0))
           + i.y + vec4(0.0, i1.y, i2.y, 1.0))
           + i.x + vec4(0.0, i1.x, i2.x, 1.0));

  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;

  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);

  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);

  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);

  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));

  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);

  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;

  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

float fbm(vec3 p) {
  float val = 0.0;
  float amp = 0.52;
  float freq = 1.0;
  for (int i = 0; i < 4; i++) {
    val += amp * snoise(p * freq);
    freq *= 2.08;
    amp *= 0.48;
  }
  return val;
}
`;

/**
 * Central Star Plasma Shader
 * Animated domain-warped 3D FBM turbulence pulsing across incandescent white-gold,
 * molten solar amber, and sunset rose-magenta/violet prominences with Fresnel limb brightening.
 */
export function createStarPlasmaMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPulse: { value: 0 },
      uLightMode: { value: 0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPulse;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      varying float vDisp;

      ${SIMPLEX_3D_GLSL}

      void main() {
        vec3 nPos = normalize(position);
        float boil = snoise(nPos * 2.6 + vec3(uTime * 0.24, -uTime * 0.18, uTime * 0.21));
        float detail = snoise(nPos * 5.8 - vec3(uTime * 0.35, uTime * 0.28, -uTime * 0.16));
        float disp = (boil * 0.032 + detail * 0.012) * (1.0 + uPulse * 0.6);
        vec3 displaced = position + normal * disp;

        vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
        vNormalDir = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        vLocalPos = nPos;
        vDisp = boil;

        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uPulse;
      uniform float uLightMode;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      varying float vDisp;

      ${SIMPLEX_3D_GLSL}

      void main() {
        float t = uTime * 0.22;
        vec3 p = vLocalPos * 2.35;

        // Domain-warped 3D convection cells
        vec3 q = vec3(
          fbm(p + vec3(t * 0.7, -t * 0.4, t * 0.3)),
          fbm(p + vec3(5.2, 1.3, 2.8) + vec3(-t * 0.5, t * 0.6, 0.0)),
          fbm(p + vec3(1.7, 9.2, 4.1) + vec3(0.2, -t * 0.4, -t * 0.6))
        );
        float turbulence = fbm(p + 1.55 * q + vec3(t * 0.4, t * 0.2, -t * 0.35));
        float cells = snoise(vLocalPos * 6.5 + q * 2.2 - vec3(t * 0.8));

        float heat = clamp(0.54 + turbulence * 0.62 + cells * 0.18 + vDisp * 0.15, 0.0, 1.0);

        // Solar sunset palette
        vec3 violetFlare = vec3(0.545, 0.361, 0.965); // #8B5CF6
        vec3 roseFlare   = vec3(0.925, 0.282, 0.600); // #EC4899
        vec3 moltenAmber = vec3(1.000, 0.624, 0.180); // #FF9F2E
        vec3 whiteGold   = vec3(1.000, 0.968, 0.863); // #FFF7DC

        vec3 col = mix(violetFlare, roseFlare, smoothstep(0.05, 0.36, heat));
        col = mix(col, moltenAmber, smoothstep(0.30, 0.66, heat));
        col = mix(col, whiteGold, smoothstep(0.62, 0.96, heat));

        // Subtle dark granulation pockets for realistic depth
        float sunspots = smoothstep(0.24, 0.04, heat);
        col = mix(col, vec3(0.42, 0.14, 0.48), sunspots * 0.38);

        // Fresnel limb brightening with incandescent sunset-gold rim
        float ndotv = max(dot(normalize(vNormalDir), normalize(vViewDir)), 0.0);
        float fresnel = pow(1.0 - ndotv, 2.25);
        vec3 rimColor = mix(roseFlare * 1.15, whiteGold * 1.35, smoothstep(0.25, 0.85, heat));
        col += rimColor * fresnel * (0.85 + uPulse * 0.45);

        // Subtle radiant pulse lift
        float breathe = 1.0 + sin(uTime * 1.65) * 0.04 + uPulse * 0.18;
        col *= breathe;

        // Keep slightly richer saturation in Light Mode so the star gleams like a jewel
        col = mix(col, pow(max(col, vec3(0.0)), vec3(1.08)) * 1.04, uLightMode * 0.55);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    toneMapped: true,
  });
}

/**
 * Volumetric Star Corona Shell
 * Layered translucent plasma shell radiating animated solar wisps.
 */
export function createStarCoronaMaterial(isOuter = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPulse: { value: 0 },
      uLightMode: { value: 0 },
      uInnerColor: { value: new THREE.Color(isOuter ? '#EC4899' : '#FFAD42') },
      uOuterColor: { value: new THREE.Color(isOuter ? '#8B5CF6' : '#F472B6') },
      uIntensity: { value: isOuter ? 0.65 : 1.05 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalDir;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalDir = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        vLocalPos = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uPulse;
      uniform float uLightMode;
      uniform vec3 uInnerColor;
      uniform vec3 uOuterColor;
      uniform float uIntensity;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;

      ${SIMPLEX_3D_GLSL}

      void main() {
        float ndotv = abs(dot(normalize(vNormalDir), normalize(vViewDir)));
        // Feather cleanly to 0 at silhouette edge so corona never shows a hard sphere cutoff
        float rim = pow(clamp(1.0 - ndotv, 0.0, 1.0), 1.85) * smoothstep(0.0, 0.42, ndotv);

        float rays = snoise(vLocalPos * 4.2 + vec3(uTime * 0.25, -uTime * 0.18, uTime * 0.15)) * 0.5 + 0.5;
        float fine = snoise(vLocalPos * 8.5 - vec3(uTime * 0.4, uTime * 0.22, 0.0)) * 0.5 + 0.5;
        float flare = mix(0.68, 1.32, rays * 0.68 + fine * 0.32);

        vec3 col = mix(uOuterColor, uInnerColor, smoothstep(0.15, 0.78, ndotv + rays * 0.2));
        float alpha = rim * flare * uIntensity * (1.0 + uPulse * 0.45);
        // Adapt alpha gently for light prism background
        alpha *= mix(1.0, 0.72, uLightMode);
        alpha = clamp(alpha, 0.0, 0.92);

        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
}

/**
 * Tilted Golden Solar Flare / Accretion Ring around Central Star
 */
export function createStarFlareRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPulse: { value: 0 },
      uLightMode: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        vUv = uv;
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uPulse;
      uniform float uLightMode;
      varying vec2 vUv;
      varying vec3 vPos;

      void main() {
        float dist = length(vPos.xy);
        // Ring geometry goes from 2.55 to 3.75
        float r = clamp((dist - 2.55) / (3.75 - 2.55), 0.0, 1.0);
        float angle = atan(vPos.y, vPos.x);

        float edgeFade = smoothstep(0.0, 0.22, r) * smoothstep(1.0, 0.18, r);
        float bands = 0.55 + 0.45 * sin(r * 22.0 - uTime * 0.9);
        float swirl = 0.62 + 0.38 * sin(angle * 3.0 + r * 6.5 - uTime * 0.55);
        float sparkle = 0.7 + 0.3 * sin(angle * 9.0 - r * 14.0 + uTime * 1.1);

        vec3 gold = vec3(1.0, 0.76, 0.34);
        vec3 rose = vec3(0.95, 0.36, 0.64);
        vec3 violet = vec3(0.58, 0.42, 0.98);

        vec3 col = mix(gold, rose, smoothstep(0.15, 0.72, r));
        col = mix(col, violet, smoothstep(0.65, 1.0, r) * 0.65);

        float alpha = edgeFade * bands * swirl * sparkle * (0.42 + uPulse * 0.24);
        alpha *= mix(1.0, 0.78, uLightMode);

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

/**
 * Planet Fresnel Atmosphere Rim Shader
 * Catches warm solar rim lighting from the central Star at (0,0,0) and intensifies on hover/focus.
 */
export function createPlanetAtmosphereMaterial(
  atmosphereHex: string,
  power = 2.9,
  baseOpacity = 0.68
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(atmosphereHex) },
      uSunColor: { value: new THREE.Color('#FFD29D') },
      uHover: { value: 0 },
      uLightMode: { value: 0 },
      uPower: { value: power },
      uBaseOpacity: { value: baseOpacity },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vViewDir;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uSunColor;
      uniform float uHover;
      uniform float uLightMode;
      uniform float uPower;
      uniform float uBaseOpacity;

      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vViewDir;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        vec3 sunDir = normalize(-vWorldPos);

        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        // Smooth outer edge feather prevents any hard halo sphere border
        float outerFeather = smoothstep(0.0, 0.34, ndotv);
        float fresnel = pow(1.0 - ndotv, mix(uPower, uPower * 0.72, uHover)) * outerFeather;

        // Sunlit directional scatter + terminator warm blush
        float sunFacing = dot(N, sunDir);
        float dayScatter = smoothstep(-0.48, 0.82, sunFacing);
        float terminator = exp(-pow(sunFacing * 2.8, 2.0));

        vec3 col = mix(uColor, mix(uColor, uSunColor, 0.42), dayScatter * 0.55 + terminator * 0.25);
        col = mix(col, col * 1.28 + vec3(0.12), uHover);

        float alpha = fresnel * (0.45 + 0.55 * dayScatter) * uBaseOpacity;
        alpha = mix(alpha, fresnel * 0.96, uHover * 0.65);
        alpha *= mix(1.0, 0.72, uLightMode);

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
}

/**
 * Dual-Atmosphere Sky Dome Shader
 * - Dark Mode (uThemeMix = 0): Deep velvet cosmic indigo-obsidian (#04050D -> #0D1128)
 *   with soft warm solar-rose & ultraviolet nebula clouds.
 * - Light Mode (uThemeMix = 1): Luminous Celestial Prism pearl (#F5F7FC) washed with
 *   cerulean (#BFDBFE), lavender (#DDD6FE), and warm rose-peach (#FBCFE8) atmospheric fields.
 */
export function createSkyDomeMaterial(initialLightMode: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uThemeMix: { value: initialLightMode ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uThemeMix;
      varying vec3 vDir;

      ${SIMPLEX_3D_GLSL}

      void main() {
        vec3 d = normalize(vDir);
        float t = uTime * 0.018;

        // Smooth galactic / prism cloud field
        float n1 = fbm(d * 2.1 + vec3(t, -t * 0.6, t * 0.4)) * 0.5 + 0.5;
        float n2 = fbm(d * 3.6 + vec3(-t * 0.7, t * 0.5, 2.4)) * 0.5 + 0.5;

        // --- DARK MODE: Deep Velvet Cosmic Observatory ---
        vec3 darkZenith  = vec3(0.016, 0.020, 0.051); // #04050D
        vec3 darkHorizon = vec3(0.051, 0.067, 0.157); // #0D1128
        vec3 darkNadir   = vec3(0.024, 0.024, 0.068);

        float elev = d.y;
        vec3 darkBase = mix(darkHorizon, darkZenith, smoothstep(-0.08, 0.78, elev));
        darkBase = mix(darkBase, darkNadir, smoothstep(0.0, -0.75, elev));

        // Tilted galactic plane nebula wisps
        float galacticBand = exp(-pow((d.y * 0.85 + d.x * 0.35 + d.z * 0.22) * 2.4, 2.0));
        vec3 nebulaViolet = vec3(0.28, 0.17, 0.56);
        vec3 nebulaRose   = vec3(0.62, 0.16, 0.42);
        vec3 nebulaAmber  = vec3(0.58, 0.32, 0.14);

        vec3 darkCol = darkBase;
        darkCol += nebulaViolet * smoothstep(0.40, 0.82, n1) * (0.14 + galacticBand * 0.18);
        darkCol += nebulaRose * smoothstep(0.46, 0.86, n2) * (0.09 + galacticBand * 0.14);
        darkCol += nebulaAmber * smoothstep(0.56, 0.92, n1 * n2 * 1.45) * galacticBand * 0.10;

        // --- LIGHT MODE: Luminous Celestial Prism ---
        vec3 pearl     = vec3(0.961, 0.969, 0.988); // #F5F7FC
        vec3 cerulean  = vec3(0.749, 0.859, 0.996); // #BFDBFE
        vec3 lavender  = vec3(0.867, 0.839, 0.996); // #DDD6FE
        vec3 rosePeach = vec3(0.984, 0.812, 0.910); // #FBCFE8
        vec3 champagne = vec3(0.996, 0.945, 0.835); // warm sunlit prism mist

        // Directional atmospheric light washes matching editorial portfolio prism
        float ceruleanField = smoothstep(-0.35, 0.78, -d.x * 0.58 + d.y * 0.65 - d.z * 0.22 + (n1 - 0.5) * 0.42);
        float lavenderField = smoothstep(-0.25, 0.82, d.x * 0.52 + d.y * 0.42 + d.z * 0.35 + (n2 - 0.5) * 0.46);
        float roseField     = smoothstep(-0.20, 0.85, d.x * 0.46 - d.y * 0.55 - d.z * 0.38 + (n1 - 0.5) * 0.45);
        float warmCore      = exp(-pow(d.y * 2.1, 2.0)) * smoothstep(0.35, 0.85, n2);

        vec3 lightCol = pearl;
        lightCol = mix(lightCol, cerulean, ceruleanField * 0.48);
        lightCol = mix(lightCol, lavender, lavenderField * 0.44);
        lightCol = mix(lightCol, rosePeach, roseField * 0.38);
        lightCol = mix(lightCol, champagne, warmCore * 0.28);

        vec3 finalCol = mix(darkCol, lightCol, clamp(uThemeMix, 0.0, 1.0));
        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });
}

/**
 * Multi-sized Twinkling 3D Starfield & Drifting Luminous Motes
 */
export function createStarfieldMaterial(initialLightMode: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(typeof window !== 'undefined' ? window.devicePixelRatio : 1, 2) },
      uThemeMix: { value: initialLightMode ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uThemeMix;

      attribute float aSize;
      attribute vec3 aColor;
      attribute float aPhase;
      attribute float aKind; // 0 = distant star, 1 = parallax dust/mote

      varying vec3 vColor;
      varying float vAlpha;
      varying float vKind;

      void main() {
        vec3 pos = position;

        // Gentle parallax drift for space dust / luminous motes
        if (aKind > 0.5) {
          pos.y += sin(uTime * 0.28 + aPhase) * 0.55;
          pos.x += cos(uTime * 0.19 + aPhase * 1.3) * 0.42;
        }

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        float twinkle = 0.62 + 0.38 * sin(uTime * (1.2 + mod(aPhase, 2.1)) + aPhase * 6.2831);

        // In light mode, slightly enlarge floating motes & soften distant stars into prism sparkles
        float sizeScale = mix(1.0, aKind > 0.5 ? 1.45 : 0.85, uThemeMix);
        gl_PointSize = clamp(aSize * sizeScale * uPixelRatio * (190.0 / max(-mvPosition.z, 1.0)), 1.2, 26.0);

        vColor = aColor;
        vKind = aKind;
        float darkAlpha = (aKind > 0.5 ? 0.52 : 0.92) * twinkle;
        float lightAlpha = (aKind > 0.5 ? 0.58 : 0.38) * twinkle;
        vAlpha = mix(darkAlpha, lightAlpha, uThemeMix);

        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uThemeMix;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vKind;

      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float dist = length(uv);
        if (dist > 0.5) discard;

        // Silky soft core + subtle 4-point diffraction sparkle on larger stars
        float core = exp(-dist * dist * 20.0);
        float halo = smoothstep(0.5, 0.0, dist);
        float crossSpark = exp(-abs(uv.x) * 26.0) * exp(-abs(uv.y) * 6.0)
                         + exp(-abs(uv.y) * 26.0) * exp(-abs(uv.x) * 6.0);

        float shape = mix(core * 0.85 + halo * 0.35 + crossSpark * 0.22, halo * halo, vKind);

        // Shift star colors into delicate tinted indigo/rose/gold prism motes in Light Mode
        vec3 lightTint = mix(vec3(0.45, 0.48, 0.82), vec3(0.84, 0.42, 0.68), fract(vColor.r * 3.7 + vColor.b));
        vec3 col = mix(vColor, lightTint, uThemeMix * 0.78);

        float alpha = clamp(shape * vAlpha, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: initialLightMode ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
}
