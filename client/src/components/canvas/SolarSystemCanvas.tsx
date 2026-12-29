import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ArrowRight,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { BranchId, HubSummary } from '@shared/types';
import { BRANCH_META } from '@client/features/types';
import {
  createPlanetAtmosphereMaterial,
  createSkyDomeMaterial,
  createStarCoronaMaterial,
  createStarfieldMaterial,
  createStarFlareRingMaterial,
  createStarPlasmaMaterial,
} from './solarShaders';
import {
  applyRadialRingUVs,
  createProceduralEnvMap,
  createStarHaloTexture,
  generatePlanetTextures,
  PLANET_SPECS,
  type PlanetSpec,
  type PlanetTextureBundle,
} from './solarTextures';

export interface SolarSystemCanvasProps {
  hub: HubSummary;
  syncing: boolean;
  theme: 'dark' | 'light';
  focusedBranch: BranchId | null;
  onSync: () => void;
  onOpenBranch: (branchId: BranchId) => void;
  onPlugInAccount: () => void;
}

interface PlanetRuntime {
  spec: PlanetSpec;
  accentColor: THREE.Color;
  orbitGroup: THREE.Group;
  orbitLineMat: THREE.LineBasicMaterial;
  planetPivot: THREE.Group;
  bodyGroup: THREE.Group;
  mesh: THREE.Mesh;
  atmosphereMat: THREE.ShaderMaterial;
  ringMesh?: THREE.Mesh;
  moonPivot?: THREE.Group;
  hitMesh: THREE.Mesh;
  textures: PlanetTextureBundle;
  angle: number;
  hoverAmount: number;
}

const DEFAULT_AZIMUTH = 0.22;
const DEFAULT_ELEVATION = 0.44;
const MIN_DISTANCE = 13;
const MAX_DISTANCE = 38;
const MIN_ELEVATION = 0.14;
const MAX_ELEVATION = 1.26;

function computeHeroDistance(width: number, height: number): number {
  const aspect = width > 0 && height > 0 ? width / height : 1.6;
  const scaled = 30.5 * (1.62 / Math.max(aspect, 1.08));
  return Math.max(27.5, Math.min(35.5, scaled));
}

function createStarfieldGeometry(): THREE.BufferGeometry {
  const totalCount = 2800;
  const starCount = 2350;
  const positions = new Float32Array(totalCount * 3);
  const sizes = new Float32Array(totalCount);
  const colors = new Float32Array(totalCount * 3);
  const phases = new Float32Array(totalCount);
  const kinds = new Float32Array(totalCount);

  const palette = [
    new THREE.Color('#FFFFFF'),
    new THREE.Color('#CBE4FF'),
    new THREE.Color('#FFE9C2'),
    new THREE.Color('#FFD2E8'),
    new THREE.Color('#D8CEFF'),
    new THREE.Color('#A5F3FC'),
  ];

  // Deterministic LCG so starfield looks curated every load
  let seed = 133742;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < totalCount; i++) {
    const isDust = i >= starCount;
    const i3 = i * 3;

    if (!isDust) {
      // Distant spherical cosmic starfield
      const r = 46 + rand() * 62;
      const u = rand();
      const v = rand();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      positions[i3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i3 + 1] = r * Math.cos(phi);
      positions[i3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const brightnessRoll = rand();
      sizes[i] = brightnessRoll > 0.94 ? 2.4 + rand() * 1.8 : 0.7 + rand() * 1.45;
      kinds[i] = 0;
    } else {
      // Nearer floating parallax space dust / luminous prism motes
      const r = 6 + rand() * 30;
      const theta = rand() * Math.PI * 2;
      const y = (rand() - 0.5) * 18;
      positions[i3] = Math.cos(theta) * r;
      positions[i3 + 1] = y;
      positions[i3 + 2] = Math.sin(theta) * r;
      sizes[i] = 1.1 + rand() * 1.9;
      kinds[i] = 1;
    }

    const col = palette[Math.floor(rand() * palette.length)];
    colors[i3] = col.r;
    colors[i3 + 1] = col.g;
    colors[i3 + 2] = col.b;
    phases[i] = rand() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geo.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
  return geo;
}

function createOrbitLineGeometry(radius: number, segments = 192): THREE.BufferGeometry {
  const pts: number[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(Math.cos(a) * radius, 0, Math.sin(a) * radius);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

export function SolarSystemCanvas({
  hub,
  syncing,
  theme,
  focusedBranch,
  onSync,
  onOpenBranch,
  onPlugInAccount,
}: SolarSystemCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);

  // Direct DOM refs for 60fps 3D-to-2D projected overlays (zero React re-renders per frame)
  const microTagRefs = useRef<Partial<Record<BranchId, HTMLButtonElement | null>>>({});
  const calloutRef = useRef<HTMLDivElement | null>(null);

  const [webglFailed, setWebglFailed] = useState(false);
  const [hoveredFrom3D, setHoveredFrom3D] = useState<BranchId | null>(null);
  const [hoveredFromDock, setHoveredFromDock] = useState<BranchId | null>(null);
  const [hoveredStar, setHoveredStar] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [paused, setPaused] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  });

  const activeHoveredBranch = focusedBranch ? null : (hoveredFromDock ?? hoveredFrom3D);
  const lastHoveredBranchRef = useRef<BranchId | null>(null);
  if (activeHoveredBranch) {
    lastHoveredBranchRef.current = activeHoveredBranch;
  }

  // Refs synced into the RAF loop so Three.js never tears down on prop/state updates
  const themeRef = useRef(theme);
  const focusedBranchRef = useRef<BranchId | null>(focusedBranch);
  const hoveredBranchRef = useRef<BranchId | null>(activeHoveredBranch);
  const hoveredStarRef = useRef(hoveredStar);
  const syncingRef = useRef(syncing);
  const pausedRef = useRef(paused);
  const onOpenBranchRef = useRef(onOpenBranch);

  themeRef.current = theme;
  focusedBranchRef.current = focusedBranch;
  hoveredBranchRef.current = activeHoveredBranch;
  hoveredStarRef.current = hoveredStar;
  syncingRef.current = syncing;
  pausedRef.current = paused;
  onOpenBranchRef.current = onOpenBranch;

  // Camera spherical orbit targets shared with Reset View button
  const cameraTargetsRef = useRef({
    azimuth: DEFAULT_AZIMUTH,
    elevation: DEFAULT_ELEVATION,
    distance: 31,
  });

  const handleResetView = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    const dist = rect ? computeHeroDistance(rect.width, rect.height) : 31;
    cameraTargetsRef.current.azimuth = DEFAULT_AZIMUTH;
    cameraTargetsRef.current.elevation = DEFAULT_ELEVATION;
    cameraTargetsRef.current.distance = dist;
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    const canvasHost = canvasHostRef.current;
    if (!container || !canvasHost) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const initialRect = container.getBoundingClientRect();
    const initW = Math.max(initialRect.width, 320);
    const initH = Math.max(initialRect.height, 320);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initW, initH, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = themeRef.current === 'dark' ? 1.12 : 1.04;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    canvasHost.innerHTML = '';
    canvasHost.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.25, 260);

    const heroDist = computeHeroDistance(initW, initH);
    cameraTargetsRef.current = {
      azimuth: DEFAULT_AZIMUTH,
      elevation: DEFAULT_ELEVATION,
      distance: heroDist,
    };

    const camState = {
      azimuth: DEFAULT_AZIMUTH,
      elevation: DEFAULT_ELEVATION,
      distance: heroDist,
      pos: new THREE.Vector3(),
      lookAt: new THREE.Vector3(0, -0.35, 0),
    };

    // Place initial camera immediately (no jump on first frame)
    {
      const rCos = camState.distance * Math.cos(camState.elevation);
      camState.pos.set(
        rCos * Math.sin(camState.azimuth),
        camState.distance * Math.sin(camState.elevation),
        rCos * Math.cos(camState.azimuth)
      );
      camera.position.copy(camState.pos);
      camera.lookAt(camState.lookAt);
    }

    // Procedural PMREM environment maps for dark & light studio chrome reflections
    const darkEnvMap = createProceduralEnvMap(renderer, 'dark');
    const lightEnvMap = createProceduralEnvMap(renderer, 'light');
    scene.environment = themeRef.current === 'light' ? lightEnvMap : darkEnvMap;

    // --- Cinema Lighting Rig ---
    const sunPointLight = new THREE.PointLight('#FFE4B8', 4.8, 95, 0.72);
    sunPointLight.position.set(0, 0, 0);
    scene.add(sunPointLight);

    const sunsetRimLight = new THREE.PointLight('#F472B6', 1.5, 62, 1.05);
    sunsetRimLight.position.set(0.7, 1.4, -0.5);
    scene.add(sunsetRimLight);

    const hemiLight = new THREE.HemisphereLight(
      themeRef.current === 'light' ? '#EEF4FF' : '#7C8CFF',
      themeRef.current === 'light' ? '#FCE7F3' : '#1A0E2E',
      themeRef.current === 'light' ? 1.45 : 0.62
    );
    scene.add(hemiLight);

    const studioKeyLight = new THREE.DirectionalLight(
      themeRef.current === 'light' ? '#FFFFFF' : '#C4B5FD',
      themeRef.current === 'light' ? 0.95 : 0.42
    );
    studioKeyLight.position.set(-14, 18, 20);
    scene.add(studioKeyLight);

    // --- Sky Dome & Multi-Sized Starfield ---
    const skyGeo = new THREE.SphereGeometry(128, 48, 32);
    const skyMat = createSkyDomeMaterial(themeRef.current === 'light');
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyMesh);

    const starfieldGeo = createStarfieldGeometry();
    const starfieldMat = createStarfieldMaterial(themeRef.current === 'light');
    const starfieldPoints = new THREE.Points(starfieldGeo, starfieldMat);
    scene.add(starfieldPoints);

    // --- Central Radiant 3D Star ---
    const starGroup = new THREE.Group();
    scene.add(starGroup);

    const starCoreGeo = new THREE.SphereGeometry(2.15, 64, 64);
    const starPlasmaMat = createStarPlasmaMaterial();
    const starCoreMesh = new THREE.Mesh(starCoreGeo, starPlasmaMat);
    starGroup.add(starCoreMesh);

    const innerCoronaGeo = new THREE.SphereGeometry(2.58, 44, 44);
    const innerCoronaMat = createStarCoronaMaterial(false);
    const innerCoronaMesh = new THREE.Mesh(innerCoronaGeo, innerCoronaMat);
    starGroup.add(innerCoronaMesh);

    const outerCoronaGeo = new THREE.SphereGeometry(3.18, 44, 44);
    const outerCoronaMat = createStarCoronaMaterial(true);
    const outerCoronaMesh = new THREE.Mesh(outerCoronaGeo, outerCoronaMat);
    starGroup.add(outerCoronaMesh);

    const flareRingGeo = new THREE.RingGeometry(2.55, 3.75, 128);
    const flareRingMat = createStarFlareRingMaterial();
    const flareRingMesh = new THREE.Mesh(flareRingGeo, flareRingMat);
    flareRingMesh.rotation.set(Math.PI * 0.42, 0.24, 0.12);
    starGroup.add(flareRingMesh);

    const darkHaloTex = createStarHaloTexture('dark');
    const lightHaloTex = createStarHaloTexture('light');
    const starHaloMat = new THREE.SpriteMaterial({
      map: themeRef.current === 'light' ? lightHaloTex : darkHaloTex,
      transparent: true,
      depthWrite: false,
      blending: themeRef.current === 'light' ? THREE.NormalBlending : THREE.AdditiveBlending,
      opacity: themeRef.current === 'light' ? 0.85 : 0.96,
    });
    const starHaloSprite = new THREE.Sprite(starHaloMat);
    starHaloSprite.scale.set(11.6, 11.6, 1);
    starGroup.add(starHaloSprite);

    const starHitGeo = new THREE.SphereGeometry(2.65, 18, 18);
    const invisibleHitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const starHitMesh = new THREE.Mesh(starHitGeo, invisibleHitMat);
    starHitMesh.userData = { kind: 'star' };
    starGroup.add(starHitMesh);

    // --- 8 Procedurally Textured Orbiting Planets ---
    const disposableGeos: THREE.BufferGeometry[] = [
      skyGeo,
      starfieldGeo,
      starCoreGeo,
      innerCoronaGeo,
      outerCoronaGeo,
      flareRingGeo,
      starHitGeo,
    ];
    const disposableMats: THREE.Material[] = [
      skyMat,
      starfieldMat,
      starPlasmaMat,
      innerCoronaMat,
      outerCoronaMat,
      flareRingMat,
      starHaloMat,
      invisibleHitMat,
    ];

    const raycastTargets: THREE.Object3D[] = [starHitMesh];
    const planets: PlanetRuntime[] = [];

    for (const spec of PLANET_SPECS) {
      const orbitGroup = new THREE.Group();
      orbitGroup.rotation.set(spec.tiltX, 0, spec.tiltZ);
      scene.add(orbitGroup);

      // Smooth tilted orbital track
      const orbitGeo = createOrbitLineGeometry(spec.orbitRadius, 192);
      const orbitLineMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(themeRef.current === 'light' ? '#475569' : '#94A3B8'),
        transparent: true,
        opacity: themeRef.current === 'light' ? 0.22 : 0.16,
        depthWrite: false,
      });
      const orbitLine = new THREE.LineLoop(orbitGeo, orbitLineMat);
      orbitGroup.add(orbitLine);
      disposableGeos.push(orbitGeo);
      disposableMats.push(orbitLineMat);

      const planetPivot = new THREE.Group();
      planetPivot.position.set(
        Math.cos(spec.initialAngle) * spec.orbitRadius,
        0,
        Math.sin(spec.initialAngle) * spec.orbitRadius
      );
      orbitGroup.add(planetPivot);

      const bodyGroup = new THREE.Group();
      planetPivot.add(bodyGroup);

      const textures = generatePlanetTextures(spec);
      const sphereGeo = new THREE.SphereGeometry(spec.radius, 56, 56);
      disposableGeos.push(sphereGeo);

      let surfaceMat: THREE.Material;
      if (spec.id === 'scripts') {
        // Liquid-Chrome Pearl Sphere with clearcoat & prism iridescence
        surfaceMat = new THREE.MeshPhysicalMaterial({
          map: textures.map,
          bumpMap: textures.bumpMap,
          bumpScale: spec.bumpScale,
          roughnessMap: textures.roughnessMap,
          metalness: spec.metalness,
          roughness: spec.roughness,
          clearcoat: 0.92,
          clearcoatRoughness: 0.08,
          iridescence: 0.68,
          iridescenceIOR: 1.36,
          envMapIntensity: spec.envMapIntensity ?? 1.9,
        });
      } else {
        surfaceMat = new THREE.MeshStandardMaterial({
          map: textures.map,
          bumpMap: textures.bumpMap,
          bumpScale: spec.bumpScale,
          roughnessMap: textures.roughnessMap,
          metalness: spec.metalness,
          roughness: spec.roughness,
          emissive: spec.emissiveHex ? new THREE.Color(spec.emissiveHex) : new THREE.Color('#000000'),
          emissiveMap: textures.emissiveMap ?? null,
          emissiveIntensity: spec.emissiveIntensity ?? 0,
          envMapIntensity: spec.envMapIntensity ?? 1.15,
        });
      }
      disposableMats.push(surfaceMat);

      const mesh = new THREE.Mesh(sphereGeo, surfaceMat);
      mesh.rotation.z = spec.axialTilt;
      bodyGroup.add(mesh);

      // Fresnel Atmosphere Shell
      const atmoGeo = new THREE.SphereGeometry(spec.radius * 1.15, 40, 40);
      const atmosphereMat = createPlanetAtmosphereMaterial(spec.atmosphereHex);
      const atmoMesh = new THREE.Mesh(atmoGeo, atmosphereMat);
      bodyGroup.add(atmoMesh);
      disposableGeos.push(atmoGeo);
      disposableMats.push(atmosphereMat);

      // Optional Planetary Ring
      let ringMesh: THREE.Mesh | undefined;
      if (spec.ring && textures.ringMap) {
        const innerR = spec.radius * spec.ring.innerScale;
        const outerR = spec.radius * spec.ring.outerScale;
        const ringGeo = new THREE.RingGeometry(innerR, outerR, 112);
        applyRadialRingUVs(ringGeo, innerR, outerR);

        const ringMat = new THREE.MeshStandardMaterial({
          map: textures.ringMap,
          transparent: true,
          opacity: spec.ring.opacity,
          side: THREE.DoubleSide,
          depthWrite: false,
          roughness: 0.42,
          metalness: 0.28,
          emissive: new THREE.Color(spec.accentHex),
          emissiveIntensity: 0.24,
        });
        ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.rotation.set(spec.ring.tiltX, 0, spec.ring.tiltZ);
        bodyGroup.add(ringMesh);
        disposableGeos.push(ringGeo);
        disposableMats.push(ringMat);
      }

      // Optional Orbiting Micro-Moon
      let moonPivot: THREE.Group | undefined;
      if (spec.moon) {
        moonPivot = new THREE.Group();
        moonPivot.rotation.set(spec.moon.inclination, 0, spec.moon.inclination * 0.5);
        planetPivot.add(moonPivot);

        const moonGeo = new THREE.SphereGeometry(spec.moon.radius, 24, 24);
        const moonMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(spec.moon.colorHex),
          metalness: 0.52,
          roughness: 0.28,
          envMapIntensity: 1.4,
        });
        const moonMesh = new THREE.Mesh(moonGeo, moonMat);
        moonMesh.position.set(spec.moon.orbitRadius, 0, 0);
        moonPivot.add(moonMesh);
        disposableGeos.push(moonGeo);
        disposableMats.push(moonMat);
      }

      // Generous invisible raycast hit-sphere
      const hitRadius = Math.max(spec.radius * 1.95, 1.38);
      const hitGeo = new THREE.SphereGeometry(hitRadius, 14, 14);
      const hitMesh = new THREE.Mesh(hitGeo, invisibleHitMat);
      hitMesh.userData = { kind: 'planet', branchId: spec.id };
      planetPivot.add(hitMesh);
      disposableGeos.push(hitGeo);
      raycastTargets.push(hitMesh);

      planets.push({
        spec,
        accentColor: new THREE.Color(spec.accentHex),
        orbitGroup,
        orbitLineMat,
        planetPivot,
        bodyGroup,
        mesh,
        atmosphereMat,
        ringMesh,
        moonPivot,
        hitMesh,
        textures,
        angle: spec.initialAngle,
        hoverAmount: 0,
      });
    }

    // Apply initial theme-appropriate blending mode
    let appliedLightBlend = themeRef.current === 'light';
    const syncBlendingMode = (isLight: boolean) => {
      const blend = isLight ? THREE.NormalBlending : THREE.AdditiveBlending;
      innerCoronaMat.blending = blend;
      outerCoronaMat.blending = blend;
      flareRingMat.blending = blend;
      starHaloMat.blending = blend;
      starHaloMat.map = isLight ? lightHaloTex : darkHaloTex;
      starHaloMat.opacity = isLight ? 0.84 : 0.96;
      starHaloMat.needsUpdate = true;

      starfieldMat.blending = blend;
      starfieldMat.needsUpdate = true;

      for (const p of planets) {
        p.atmosphereMat.blending = blend;
        p.atmosphereMat.needsUpdate = true;
      }

      scene.environment = isLight ? lightEnvMap : darkEnvMap;
      renderer.toneMappingExposure = isLight ? 1.04 : 1.12;
      appliedLightBlend = isLight;
    };
    syncBlendingMode(appliedLightBlend);

    // --- Pointer Interaction (Drag Orbit, Wheel Zoom, Effortless Raycast Hover/Click) ---
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2(-9, -9);
    let pointerInside = false;

    const dragState = {
      active: false,
      pointerId: -1,
      startX: 0,
      startY: 0,
      lastX: 0,
      lastY: 0,
      movedPx: 0,
    };

    const pickTarget = (clientX: number, clientY: number) => {
      if (focusedBranchRef.current !== null) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(raycastTargets, false);
      return hits.length > 0 ? hits[0].object : null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (focusedBranchRef.current !== null) return;
      if (e.button !== 0) return;
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('[data-hud="true"], button, a, input')) return;

      dragState.active = true;
      dragState.pointerId = e.pointerId;
      dragState.startX = e.clientX;
      dragState.startY = e.clientY;
      dragState.lastX = e.clientX;
      dragState.lastY = e.clientY;
      dragState.movedPx = 0;
      renderer.domElement.setPointerCapture(e.pointerId);
      setIsDragging(true);
    };

    const onPointerMove = (e: PointerEvent) => {
      pointerInside = true;
      if (dragState.active) {
        const dx = e.clientX - dragState.lastX;
        const dy = e.clientY - dragState.lastY;
        dragState.lastX = e.clientX;
        dragState.lastY = e.clientY;
        dragState.movedPx += Math.hypot(dx, dy);

        cameraTargetsRef.current.azimuth -= dx * 0.0052;
        cameraTargetsRef.current.elevation = Math.max(
          MIN_ELEVATION,
          Math.min(MAX_ELEVATION, cameraTargetsRef.current.elevation + dy * 0.0046)
        );
        return;
      }

      if (focusedBranchRef.current !== null) return;
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('[data-hud="true"]')) return;

      const hit = pickTarget(e.clientX, e.clientY);
      if (hit?.userData?.kind === 'planet') {
        const branchId = hit.userData.branchId as BranchId;
        setHoveredFrom3D((prev) => (prev === branchId ? prev : branchId));
        setHoveredStar(false);
      } else if (hit?.userData?.kind === 'star') {
        setHoveredFrom3D(null);
        setHoveredStar(true);
      } else {
        setHoveredFrom3D((prev) => (prev === null ? prev : null));
        setHoveredStar((prev) => (prev ? false : prev));
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!dragState.active) return;
      const wasClick = dragState.movedPx < 6;
      dragState.active = false;
      if (renderer.domElement.hasPointerCapture(dragState.pointerId)) {
        renderer.domElement.releasePointerCapture(dragState.pointerId);
      }
      setIsDragging(false);

      if (wasClick && focusedBranchRef.current === null) {
        const hit = pickTarget(e.clientX, e.clientY);
        if (hit?.userData?.kind === 'planet') {
          onOpenBranchRef.current(hit.userData.branchId as BranchId);
        } else if (hit?.userData?.kind === 'star') {
          onOpenBranchRef.current('brand-dna');
        }
      }
    };

    const onPointerLeave = (e: PointerEvent) => {
      pointerInside = false;
      const related = e.relatedTarget as HTMLElement | null;
      if (related?.closest?.('[data-hud="true"]')) {
        return;
      }
      if (!dragState.active) {
        setHoveredFrom3D(null);
        setHoveredStar(false);
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (focusedBranchRef.current !== null) return;
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('[data-hud="true"]')) return;
      e.preventDefault();
      const delta = e.deltaY * 0.014;
      cameraTargetsRef.current.distance = Math.max(
        MIN_DISTANCE,
        Math.min(MAX_DISTANCE, cameraTargetsRef.current.distance + delta)
      );
    };

    const domEl = renderer.domElement;
    domEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    domEl.addEventListener('pointerleave', onPointerLeave);
    domEl.addEventListener('wheel', onWheel, { passive: false });

    // ResizeObserver so canvas always fits viewport seamlessly
    let viewW = initW;
    let viewH = initH;
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 1);
        const h = Math.max(Math.floor(entry.contentRect.height), 1);
        if (w !== viewW || h !== viewH) {
          viewW = w;
          viewH = h;
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h, false);
          starfieldMat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
        }
      }
    });
    resizeObserver.observe(container);

    // Scratch vectors for zero-GC animation loop
    const tmpWorldPos = new THREE.Vector3();
    const tmpProj = new THREE.Vector3();
    const tmpGoalPos = new THREE.Vector3();
    const tmpGoalLook = new THREE.Vector3();
    const tmpRadial = new THREE.Vector3();
    const tmpTangent = new THREE.Vector3();
    const tmpForward = new THREE.Vector3();
    const tmpRight = new THREE.Vector3();
    const upAxis = new THREE.Vector3(0, 1, 0);

    const darkTrackRest = new THREE.Color('#8FA3C8');
    const lightTrackRest = new THREE.Color('#475569');
    const tmpColor = new THREE.Color();
    const darkHemiSky = new THREE.Color('#7C8CFF');
    const lightHemiSky = new THREE.Color('#EEF4FF');
    const darkHemiGround = new THREE.Color('#1A0E2E');
    const lightHemiGround = new THREE.Color('#FCE7F3');
    const darkKeyCol = new THREE.Color('#C4B5FD');
    const lightKeyCol = new THREE.Color('#FFFFFF');

    let rafId = 0;
    let lastTs: number | null = null;
    let elapsed = 0;
    let themeMix = themeRef.current === 'light' ? 1 : 0;
    let speedFactor = 1;
    let starPulse = 0;
    const prefersReducedMotion =
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);

      const dt = lastTs === null ? 0 : Math.max(0, Math.min((now - lastTs) / 1000, 0.05));
      lastTs = now;
      elapsed += dt;

      const isLightTarget = themeRef.current === 'light';
      const themeTarget = isLightTarget ? 1 : 0;
      const dampTheme = 1 - Math.exp(-5.2 * dt);
      themeMix += (themeTarget - themeMix) * dampTheme;

      if ((themeMix > 0.5) !== appliedLightBlend) {
        syncBlendingMode(themeMix > 0.5);
      }

      // Smoothly transition lighting & sky across Dark Cosmic Observatory <-> Light Luminous Prism
      skyMat.uniforms.uTime.value = elapsed;
      skyMat.uniforms.uThemeMix.value = themeMix;
      starfieldMat.uniforms.uTime.value = elapsed;
      starfieldMat.uniforms.uThemeMix.value = themeMix;

      hemiLight.color.lerpColors(darkHemiSky, lightHemiSky, themeMix);
      hemiLight.groundColor.lerpColors(darkHemiGround, lightHemiGround, themeMix);
      hemiLight.intensity = 0.62 + (1.45 - 0.62) * themeMix;

      studioKeyLight.color.lerpColors(darkKeyCol, lightKeyCol, themeMix);
      studioKeyLight.intensity = 0.42 + (0.95 - 0.42) * themeMix;

      // Central Star plasma & corona animation
      const pulseTarget = syncingRef.current ? 1.0 : hoveredStarRef.current ? 0.55 : 0.0;
      starPulse += (pulseTarget - starPulse) * (1 - Math.exp(-6 * dt));

      starPlasmaMat.uniforms.uTime.value = elapsed;
      starPlasmaMat.uniforms.uPulse.value = starPulse;
      starPlasmaMat.uniforms.uLightMode.value = themeMix;

      innerCoronaMat.uniforms.uTime.value = elapsed;
      innerCoronaMat.uniforms.uPulse.value = starPulse;
      innerCoronaMat.uniforms.uLightMode.value = themeMix;

      outerCoronaMat.uniforms.uTime.value = elapsed;
      outerCoronaMat.uniforms.uPulse.value = starPulse;
      outerCoronaMat.uniforms.uLightMode.value = themeMix;

      flareRingMat.uniforms.uTime.value = elapsed;
      flareRingMat.uniforms.uPulse.value = starPulse;
      flareRingMat.uniforms.uLightMode.value = themeMix;

      starCoreMesh.rotation.y += dt * (0.1 + starPulse * 0.25);
      flareRingMesh.rotation.z -= dt * (0.16 + starPulse * 0.3);

      const haloScale = 11.4 + Math.sin(elapsed * 1.4) * 0.35 + starPulse * 1.25;
      starHaloSprite.scale.set(haloScale, haloScale, 1);
      sunPointLight.intensity = 4.65 + Math.sin(elapsed * 1.8) * 0.25 + starPulse * 0.9;

      // Smooth orbital speed modulation (pause / hover slowdown / focused slowdown)
      const focused = focusedBranchRef.current;
      const hovered = hoveredBranchRef.current;
      const targetSpeed = pausedRef.current
        ? 0
        : focused
          ? 0.12
          : hovered
            ? 0.15
            : 1.0;
      speedFactor += (targetSpeed - speedFactor) * (1 - Math.exp(-5.5 * dt));

      // Gentle idle cinematic drift in establishing view
      if (
        !dragState.active &&
        !focused &&
        !pausedRef.current &&
        !hovered &&
        !prefersReducedMotion &&
        !pointerInside
      ) {
        cameraTargetsRef.current.azimuth += dt * 0.018;
      }

      // Advance all 8 orbiting planets & animate hover/focus glow
      let focusedPlanet: PlanetRuntime | null = null;
      let hoveredPlanet: PlanetRuntime | null = null;

      for (const p of planets) {
        const isFocused = focused === p.spec.id;
        const isHovered = hovered === p.spec.id;
        if (isFocused) focusedPlanet = p;
        if (isHovered) hoveredPlanet = p;

        p.angle += dt * p.spec.orbitSpeed * speedFactor;
        p.planetPivot.position.set(
          Math.cos(p.angle) * p.spec.orbitRadius,
          0,
          Math.sin(p.angle) * p.spec.orbitRadius
        );

        // Axial spin
        p.mesh.rotation.y += dt * p.spec.spinSpeed * (pausedRef.current ? 0.15 : 1);

        // Orbiting micro-moon
        if (p.moonPivot && p.spec.moon) {
          p.moonPivot.rotation.y += dt * p.spec.moon.speed * (0.35 + 0.65 * speedFactor);
        }

        // Smooth hover/focus visual highlight
        const activeTarget = isHovered || isFocused ? 1 : 0;
        p.hoverAmount += (activeTarget - p.hoverAmount) * (1 - Math.exp(-8.5 * dt));

        const scale = 1 + p.hoverAmount * 0.13;
        p.bodyGroup.scale.setScalar(scale);

        p.atmosphereMat.uniforms.uHover.value = p.hoverAmount;
        p.atmosphereMat.uniforms.uLightMode.value = themeMix;

        // Illuminate orbital track cleanly in planet color on hover/focus
        tmpColor.lerpColors(darkTrackRest, lightTrackRest, themeMix);
        tmpColor.lerp(p.accentColor, p.hoverAmount);
        p.orbitLineMat.color.copy(tmpColor);
        const restOpacity = 0.16 + themeMix * 0.09;
        p.orbitLineMat.opacity = restOpacity + p.hoverAmount * (0.86 - restOpacity);
      }

      // Subtle starfield drift
      starfieldPoints.rotation.y += dt * 0.004;

      // Update scene matrices before computing camera fly-to & 3D->2D projections
      scene.updateMatrixWorld();

      // --- Silky Damped Camera Orbit or Cinematic Fly-To ---
      const camDamp = 1 - Math.exp(-4.8 * dt);
      if (focusedPlanet) {
        focusedPlanet.planetPivot.getWorldPosition(tmpWorldPos);
        tmpRadial.set(tmpWorldPos.x, 0, tmpWorldPos.z).normalize();
        tmpTangent.set(-tmpRadial.z, 0, tmpRadial.x).normalize();

        const flyDist = focusedPlanet.spec.radius * 4.5 + 2.0;
        tmpGoalPos
          .copy(tmpWorldPos)
          .addScaledVector(tmpRadial, -flyDist * 0.16)
          .addScaledVector(tmpTangent, flyDist * 0.95)
          .addScaledVector(upAxis, flyDist * 0.28);

        // Frame focused planet gracefully on the left so frosted-glass Workspace Sheet glides beside it
        tmpForward.subVectors(tmpWorldPos, tmpGoalPos).normalize();
        tmpRight.crossVectors(tmpForward, upAxis).normalize();
        tmpGoalLook
          .copy(tmpWorldPos)
          .addScaledVector(tmpRight, focusedPlanet.spec.radius * 1.35)
          .addScaledVector(upAxis, -focusedPlanet.spec.radius * 0.08);

        camState.pos.lerp(tmpGoalPos, camDamp);
        camState.lookAt.lerp(tmpGoalLook, camDamp);
      } else {
        const orbitDamp = 1 - Math.exp(-6.5 * dt);
        camState.azimuth += (cameraTargetsRef.current.azimuth - camState.azimuth) * orbitDamp;
        camState.elevation +=
          (cameraTargetsRef.current.elevation - camState.elevation) * orbitDamp;
        camState.distance += (cameraTargetsRef.current.distance - camState.distance) * orbitDamp;

        const rCos = camState.distance * Math.cos(camState.elevation);
        tmpGoalPos.set(
          rCos * Math.sin(camState.azimuth),
          camState.distance * Math.sin(camState.elevation),
          rCos * Math.cos(camState.azimuth)
        );
        tmpGoalLook.set(0, -0.35, 0);

        camState.pos.lerp(tmpGoalPos, camDamp);
        camState.lookAt.lerp(tmpGoalLook, camDamp);
      }

      camera.position.copy(camState.pos);
      camera.lookAt(camState.lookAt);

      renderer.render(scene, camera);

      // --- 3D-to-2D Projected HUD Positioning (Direct DOM Transforms, Zero React Lag) ---
      const hideHud = focused !== null;

      // 1. Minimal Resting Micro-Tags under each orbiting planet
      for (const p of planets) {
        const el = microTagRefs.current[p.spec.id];
        if (!el) continue;

        p.planetPivot.getWorldPosition(tmpWorldPos);
        tmpWorldPos.y -= p.spec.radius * 1.42 + 0.26;
        tmpProj.copy(tmpWorldPos).project(camera);

        const inFront = tmpProj.z >= -1 && tmpProj.z <= 1;
        const sx = (tmpProj.x * 0.5 + 0.5) * viewW;
        const sy = (-tmpProj.y * 0.5 + 0.5) * viewH;
        const onScreen =
          inFront && sx > 36 && sx < viewW - 36 && sy > 70 && sy < viewH - 78;

        const isHovered = hovered === p.spec.id;
        el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, 0)`;
        el.style.opacity = !hideHud && onScreen && !isHovered ? '1' : '0';
        el.style.pointerEvents = !hideHud && onScreen && !isHovered ? 'auto' : 'none';
      }

      // 2. Active Hovered Planet Floating Editorial Callout Card
      const calloutEl = calloutRef.current;
      if (calloutEl) {
        if (!hideHud && hoveredPlanet) {
          hoveredPlanet.planetPivot.getWorldPosition(tmpWorldPos);
          tmpProj.copy(tmpWorldPos).project(camera);
          const inFront = tmpProj.z >= -1 && tmpProj.z <= 1;

          if (inFront) {
            const px = (tmpProj.x * 0.5 + 0.5) * viewW;
            const py = (-tmpProj.y * 0.5 + 0.5) * viewH;
            const cardW = 286;
            const cardH = 182;
            const placeLeft = px > viewW * 0.58;
            const rawX = placeLeft ? px - cardW - 34 : px + 34;
            const rawY = py - cardH * 0.52;

            const clampedX = Math.max(18, Math.min(viewW - cardW - 18, rawX));
            const clampedY = Math.max(82, Math.min(viewH - cardH - 96, rawY));

            calloutEl.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0)`;
            calloutEl.style.opacity = '1';
            calloutEl.style.pointerEvents = 'auto';
          } else {
            calloutEl.style.opacity = '0';
            calloutEl.style.pointerEvents = 'none';
          }
        } else {
          calloutEl.style.opacity = '0';
          calloutEl.style.pointerEvents = 'none';
        }
      }
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      domEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      domEl.removeEventListener('pointerleave', onPointerLeave);
      domEl.removeEventListener('wheel', onWheel);

      for (const p of planets) {
        p.textures.dispose();
      }
      darkHaloTex.dispose();
      lightHaloTex.dispose();
      darkEnvMap.dispose();
      lightEnvMap.dispose();
      for (const g of disposableGeos) g.dispose();
      for (const m of disposableMats) m.dispose();
      renderer.dispose();
      if (domEl.parentNode === canvasHost) {
        canvasHost.removeChild(domEl);
      }
    };
  }, []);

  const isLight = theme === 'light';
  const hoveredSpec = useMemo(
    () => PLANET_SPECS.find((p) => p.id === activeHoveredBranch) ?? null,
    [activeHoveredBranch]
  );
  const hoveredMeta = activeHoveredBranch ? BRANCH_META[activeHoveredBranch] : null;
  const hoveredKpi = activeHoveredBranch ? hub.branches[activeHoveredBranch] : null;

  const { account } = hub;

  // Theme-adaptive frosted glass surfaces (flawless in both Dark Observatory & Light Luminous Prism)
  const glassSurface: React.CSSProperties = isLight
    ? {
        background: 'rgba(255, 255, 255, 0.78)',
        borderWidth: 1,
        borderStyle: 'solid',
        borderColor: 'rgba(15, 23, 42, 0.11)',
        boxShadow:
          '0 18px 46px rgba(30, 41, 82, 0.13), inset 0 1px 0 rgba(255, 255, 255, 0.92)',
        backdropFilter: 'blur(18px) saturate(160%)',
        WebkitBackdropFilter: 'blur(18px) saturate(160%)',
        color: '#0E101F',
      }
    : {
        background: 'rgba(10, 12, 24, 0.72)',
        borderWidth: 1,
        borderStyle: 'solid',
        borderColor: 'rgba(255, 255, 255, 0.13)',
        boxShadow:
          '0 22px 54px rgba(0, 0, 0, 0.62), inset 0 1px 0 rgba(255, 255, 255, 0.15)',
        backdropFilter: 'blur(18px) saturate(150%)',
        WebkitBackdropFilter: 'blur(18px) saturate(150%)',
        color: '#F8FAFC',
      };

  const mutedText = isLight ? 'rgba(15, 23, 42, 0.62)' : 'rgba(226, 232, 240, 0.66)';
  const subtleDivider = isLight ? 'rgba(15, 23, 42, 0.1)' : 'rgba(255, 255, 255, 0.11)';
  const chipBg = isLight ? 'rgba(15, 23, 42, 0.055)' : 'rgba(255, 255, 255, 0.08)';

  // Graceful fallback if WebGL is unavailable
  if (webglFailed) {
    return (
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          display: 'grid',
          placeItems: 'center',
          padding: 32,
          background: isLight
            ? 'radial-gradient(circle at 25% 20%, #BFDBFE 0%, #DDD6FE 42%, #F5F7FC 100%)'
            : 'radial-gradient(circle at 50% 35%, #1A1438 0%, #05060E 78%)',
        }}
      >
        <div
          style={{
            ...glassSurface,
            maxWidth: 760,
            width: '100%',
            borderRadius: 24,
            padding: 28,
            display: 'flex',
            flexDirection: 'column',
            gap: 20,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
            <div>
              <div
                style={{
                  fontFamily: 'var(--font-mono, monospace)',
                  fontSize: 11,
                  letterSpacing: '0.14em',
                  textTransform: 'uppercase',
                  color: mutedText,
                }}
              >
                SOLAR SYSTEM · FALLBACK MODE
              </div>
              <h2
                style={{
                  fontFamily: 'var(--font-display, sans-serif)',
                  fontSize: 24,
                  fontWeight: 700,
                  margin: '4px 0 0',
                }}
              >
                @{account.handle.replace(/^@/, '')}
              </h2>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                onClick={onSync}
                style={{
                  ...glassSurface,
                  padding: '8px 14px',
                  borderRadius: 999,
                  cursor: 'pointer',
                  fontSize: 12.5,
                  fontWeight: 600,
                }}
              >
                {syncing ? 'Syncing...' : 'Sync'}
              </button>
              <button
                type="button"
                onClick={onPlugInAccount}
                style={{
                  background: 'linear-gradient(135deg, #F59E0B, #EC4899, #8B5CF6)',
                  color: '#fff',
                  border: 'none',
                  padding: '8px 14px',
                  borderRadius: 999,
                  cursor: 'pointer',
                  fontSize: 12.5,
                  fontWeight: 600,
                }}
              >
                + Plug In
              </button>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(165px, 1fr))',
              gap: 12,
            }}
          >
            {PLANET_SPECS.map((spec) => {
              const meta = BRANCH_META[spec.id];
              const kpi = hub.branches[spec.id];
              return (
                <button
                  key={spec.id}
                  type="button"
                  onClick={() => onOpenBranch(spec.id)}
                  style={{
                    ...glassSurface,
                    textAlign: 'left',
                    padding: 14,
                    borderRadius: 16,
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        background: spec.accentHex,
                        boxShadow: `0 0 12px ${spec.accentHex}`,
                      }}
                    />
                    <span
                      style={{
                        fontFamily: 'var(--font-mono, monospace)',
                        fontSize: 10.5,
                        color: mutedText,
                      }}
                    >
                      {spec.index} // {spec.shortTag}
                    </span>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{meta.label}</div>
                  <div style={{ fontSize: 12, color: mutedText }}>{kpi?.primaryMetric ?? 'Open'}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        minHeight: '100%',
        overflow: 'hidden',
        userSelect: 'none',
        touchAction: 'none',
        cursor: focusedBranch
          ? 'default'
          : isDragging
            ? 'grabbing'
            : activeHoveredBranch || hoveredStar
              ? 'pointer'
              : 'grab',
        background: isLight ? '#F5F7FC' : '#04050D',
      }}
      aria-label="Interactive 3D Solar System Creator Studio"
    >
      {/* Full-bleed WebGL Canvas Host */}
      <div
        ref={canvasHostRef}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
        }}
      />

      {/* Minimal Resting Micro-Tags projected beneath each orbiting planet */}
      {PLANET_SPECS.map((spec) => {
        const meta = BRANCH_META[spec.id];
        return (
          <button
            key={spec.id}
            ref={(el) => {
              microTagRefs.current[spec.id] = el;
            }}
            type="button"
            data-hud="true"
            aria-label={`Open ${meta.label}`}
            onMouseEnter={() => setHoveredFromDock(spec.id)}
            onMouseLeave={() => setHoveredFromDock((prev) => (prev === spec.id ? null : prev))}
            onFocus={() => setHoveredFromDock(spec.id)}
            onBlur={() => setHoveredFromDock((prev) => (prev === spec.id ? null : prev))}
            onClick={() => onOpenBranch(spec.id)}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              zIndex: 8,
              opacity: 0,
              pointerEvents: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '4px 9px',
              borderRadius: 999,
              cursor: 'pointer',
              background: isLight ? 'rgba(255, 255, 255, 0.76)' : 'rgba(8, 10, 22, 0.64)',
              border: isLight
                ? '1px solid rgba(15, 23, 42, 0.11)'
                : '1px solid rgba(255, 255, 255, 0.14)',
              boxShadow: isLight
                ? '0 6px 18px rgba(30, 41, 82, 0.1)'
                : '0 8px 22px rgba(0, 0, 0, 0.45)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              color: isLight ? '#111827' : 'rgba(248, 250, 252, 0.92)',
              fontFamily: 'var(--font-mono, ui-monospace, monospace)',
              fontSize: 10.5,
              fontWeight: 500,
              letterSpacing: '0.09em',
              whiteSpace: 'nowrap',
              transition: 'opacity 180ms ease, border-color 180ms ease',
              willChange: 'transform, opacity',
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: spec.accentHex,
                boxShadow: `0 0 8px ${spec.accentHex}`,
                flexShrink: 0,
              }}
              aria-hidden="true"
            />
            <span style={{ opacity: 0.58 }}>{spec.index}</span>
            <span>{spec.shortTag}</span>
          </button>
        );
      })}

      {/* 3D-to-2D Projected Floating Glassmorphic Editorial Callout Card (Hovered Planet) */}
      <div
        ref={calloutRef}
        data-hud="true"
        onMouseEnter={() => {
          const target = activeHoveredBranch ?? lastHoveredBranchRef.current;
          if (target) setHoveredFromDock(target);
        }}
        onMouseLeave={() => {
          setHoveredFromDock(null);
          setHoveredFrom3D(null);
        }}
        onClick={() => {
          if (activeHoveredBranch) onOpenBranch(activeHoveredBranch);
        }}
        role="button"
        tabIndex={activeHoveredBranch ? 0 : -1}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && activeHoveredBranch) {
            e.preventDefault();
            onOpenBranch(activeHoveredBranch);
          }
        }}
        style={{
          ...glassSurface,
          position: 'absolute',
          top: 0,
          left: 0,
          zIndex: 14,
          width: 286,
          padding: '15px 16px 14px',
          borderRadius: 18,
          opacity: 0,
          pointerEvents: 'none',
          cursor: 'pointer',
          borderColor: hoveredSpec
            ? `${hoveredSpec.accentHex}${isLight ? '66' : '58'}`
            : glassSurface.borderColor,
          transition: 'opacity 160ms ease, border-color 180ms ease',
          willChange: 'transform, opacity',
        }}
      >
        {hoveredSpec && hoveredMeta && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <span
                style={{
                  fontFamily: 'var(--font-mono, ui-monospace, monospace)',
                  fontSize: 10.5,
                  fontWeight: 600,
                  letterSpacing: '0.13em',
                  textTransform: 'uppercase',
                  color: hoveredSpec.accentHex,
                }}
              >
                {hoveredSpec.index} // {hoveredMeta.label.toUpperCase()}
              </span>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: hoveredSpec.accentHex,
                  boxShadow: `0 0 12px ${hoveredSpec.accentHex}`,
                }}
                aria-hidden="true"
              />
            </div>

            <div>
              <div
                style={{
                  fontFamily: 'var(--font-display, sans-serif)',
                  fontSize: 18,
                  fontWeight: 700,
                  lineHeight: 1.15,
                  letterSpacing: '-0.02em',
                }}
              >
                {hoveredMeta.label}
              </div>
              <div style={{ fontSize: 12, color: mutedText, marginTop: 3, lineHeight: 1.35 }}>
                {hoveredMeta.description}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 3,
                padding: '9px 11px',
                borderRadius: 12,
                background: chipBg,
                border: `1px solid ${subtleDivider}`,
              }}
            >
              <span
                style={{
                  fontFamily: 'var(--font-display, sans-serif)',
                  fontSize: 15,
                  fontWeight: 700,
                  lineHeight: 1.2,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {hoveredKpi?.primaryMetric ?? 'Ready'}
              </span>
              <span
                style={{
                  fontSize: 11.5,
                  lineHeight: 1.35,
                  color: mutedText,
                }}
              >
                {hoveredKpi?.secondaryMetric ?? 'Active'}
              </span>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 11.5,
                fontWeight: 600,
                color: hoveredSpec.accentHex,
                paddingTop: 2,
              }}
            >
              <span
                style={{
                  fontFamily: 'var(--font-mono, monospace)',
                  fontSize: 10.5,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                }}
              >
                Enter Orbit
              </span>
              <ArrowRight size={13} aria-hidden="true" />
            </div>
          </div>
        )}
      </div>

      {/* Subtle Editorial Interaction Whisper */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          bottom: 74,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 9,
          opacity: focusedBranch ? 0 : 0.72,
          pointerEvents: 'none',
          fontFamily: 'var(--font-mono, monospace)',
          fontSize: 10,
          letterSpacing: '0.16em',
          textTransform: 'uppercase',
          color: mutedText,
          whiteSpace: 'nowrap',
          transition: 'opacity 220ms ease',
        }}
      >
        Drag to orbit · Scroll to zoom · Click any planet to enter
      </div>

      {/* Floating Bottom Orbital Dock */}
      <nav
        data-hud="true"
        aria-label="Solar System Orbital Dock"
        style={{
          ...glassSurface,
          position: 'absolute',
          bottom: 18,
          left: '50%',
          transform: focusedBranch
            ? 'translate(-50%, 16px)'
            : 'translate(-50%, 0)',
          zIndex: 12,
          opacity: focusedBranch ? 0 : 1,
          pointerEvents: focusedBranch ? 'none' : 'auto',
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          padding: '6px 8px',
          borderRadius: 999,
          maxWidth: 'calc(100vw - 24px)',
          overflowX: 'auto',
          transition: 'opacity 240ms ease, transform 280ms cubic-bezier(0.2, 0.8, 0.2, 1)',
        }}
      >
        {PLANET_SPECS.map((spec) => {
          const meta = BRANCH_META[spec.id];
          const active = activeHoveredBranch === spec.id;
          return (
            <button
              key={spec.id}
              type="button"
              onMouseEnter={() => setHoveredFromDock(spec.id)}
              onMouseLeave={() => setHoveredFromDock((prev) => (prev === spec.id ? null : prev))}
              onFocus={() => setHoveredFromDock(spec.id)}
              onBlur={() => setHoveredFromDock((prev) => (prev === spec.id ? null : prev))}
              onClick={() => onOpenBranch(spec.id)}
              aria-label={`${spec.index} ${meta.label}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 10px',
                borderRadius: 999,
                border: active
                  ? `1px solid ${spec.accentHex}75`
                  : '1px solid transparent',
                background: active
                  ? isLight
                    ? `${spec.accentHex}1A`
                    : `${spec.accentHex}24`
                  : 'transparent',
                color: active
                  ? isLight
                    ? '#0E101F'
                    : '#FFFFFF'
                  : isLight
                    ? 'rgba(15, 23, 42, 0.78)'
                    : 'rgba(226, 232, 240, 0.8)',
                fontFamily: 'var(--font-mono, monospace)',
                fontSize: 10.5,
                fontWeight: active ? 600 : 500,
                letterSpacing: '0.07em',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'background 160ms ease, border-color 160ms ease, color 160ms ease',
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background:
                    isLight && spec.id === 'scripts' ? '#94A3B8' : spec.accentHex,
                  border:
                    isLight && spec.id === 'scripts'
                      ? '1px solid rgba(15, 23, 42, 0.28)'
                      : 'none',
                  boxShadow:
                    isLight && spec.id === 'scripts'
                      ? active
                        ? '0 0 10px rgba(71, 85, 105, 0.45)'
                        : '0 0 4px rgba(71, 85, 105, 0.25)'
                      : active
                        ? `0 0 12px ${spec.accentHex}`
                        : `0 0 6px ${spec.accentHex}99`,
                  flexShrink: 0,
                  transition: 'box-shadow 160ms ease',
                }}
                aria-hidden="true"
              />
              <span style={{ opacity: isLight ? 0.74 : 0.72 }}>{spec.index}</span>
              <span>{spec.shortTag}</span>
            </button>
          );
        })}

        <div
          style={{ width: 1, height: 20, background: subtleDivider, margin: '0 4px', flexShrink: 0 }}
          aria-hidden="true"
        />

        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          title={paused ? 'Resume orbital motion' : 'Pause orbital motion'}
          aria-label={paused ? 'Resume orbital motion' : 'Pause orbital motion'}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 30,
            height: 30,
            borderRadius: '50%',
            border: `1px solid ${subtleDivider}`,
            background: chipBg,
            color: 'inherit',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          {paused ? <Play size={13} aria-hidden="true" /> : <Pause size={13} aria-hidden="true" />}
        </button>

        <button
          type="button"
          onClick={handleResetView}
          title="Reset Solar System camera view"
          aria-label="Reset Solar System camera view"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 30,
            height: 30,
            borderRadius: '50%',
            border: `1px solid ${subtleDivider}`,
            background: chipBg,
            color: 'inherit',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          <RotateCcw size={13} aria-hidden="true" />
        </button>
      </nav>

      {/* Subtle corner badge when synced / live */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 84,
          left: 24,
          zIndex: 8,
          opacity: focusedBranch ? 0 : 0.78,
          pointerEvents: 'none',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          fontFamily: 'var(--font-mono, monospace)',
          fontSize: 10,
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
          color: mutedText,
          transition: 'opacity 220ms ease',
        }}
      >
        <Sparkles size={11} style={{ color: '#F59E0B' }} />
        <span>Solar System · Live</span>
      </div>
    </div>
  );
}
