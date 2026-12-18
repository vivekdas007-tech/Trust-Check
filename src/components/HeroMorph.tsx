import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

interface HeroMorphProps {
  className?: string;
}

function normalizeGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
  // Keep only position and normal so mergeGeometries works cleanly across mixed primitives
  const attrNames = Object.keys(nonIndexed.attributes);
  for (const name of attrNames) {
    if (name !== 'position' && name !== 'normal') {
      nonIndexed.deleteAttribute(name);
    }
  }
  if (!nonIndexed.attributes.normal) {
    nonIndexed.computeVertexNormals();
  }
  return nonIndexed;
}

function buildRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const x = -width / 2;
  const y = -height / 2;
  const shape = new THREE.Shape();
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  return shape;
}

function createPadlockGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 1. Rounded rectangular padlock body
  const bodyShape = buildRoundedRectShape(1.56, 1.24, 0.2);
  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 0.62,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.08,
    bevelSegments: 3,
    curveSegments: 16,
  });
  bodyGeo.translate(0, 0, -0.31);
  bodyGeo.translate(0, -0.44, 0);
  parts.push(normalizeGeometry(bodyGeo));
  bodyGeo.dispose();

  // 2. Front keyhole raised collar / boss for subtle surface detail
  const collarGeo = new THREE.CylinderGeometry(0.18, 0.2, 0.86, 20, 1);
  collarGeo.rotateX(Math.PI / 2);
  collarGeo.translate(0, -0.38, 0);
  parts.push(normalizeGeometry(collarGeo));
  collarGeo.dispose();

  // 3. U-shaped shackle built from smooth arch + legs
  const shacklePoints: THREE.Vector3[] = [];
  const shackleR = 0.48;
  const legBottomY = 0.16;
  const archBaseY = 0.72;

  shacklePoints.push(new THREE.Vector3(-shackleR, legBottomY, 0));
  shacklePoints.push(new THREE.Vector3(-shackleR, archBaseY * 0.75, 0));
  const arcSteps = 22;
  for (let i = 0; i <= arcSteps; i++) {
    const theta = Math.PI - (i / arcSteps) * Math.PI;
    shacklePoints.push(
      new THREE.Vector3(
        Math.cos(theta) * shackleR,
        archBaseY + Math.sin(theta) * shackleR,
        0
      )
    );
  }
  shacklePoints.push(new THREE.Vector3(shackleR, archBaseY * 0.75, 0));
  shacklePoints.push(new THREE.Vector3(shackleR, legBottomY, 0));

  const shackleCurve = new THREE.CatmullRomCurve3(shacklePoints, false, 'catmullrom', 0.25);
  const shackleGeo = new THREE.TubeGeometry(shackleCurve, 64, 0.115, 16, false);
  parts.push(normalizeGeometry(shackleGeo));
  shackleGeo.dispose();

  // Shackle base rings
  for (const sx of [-shackleR, shackleR]) {
    const ringGeo = new THREE.CylinderGeometry(0.155, 0.155, 0.09, 18);
    ringGeo.translate(sx, 0.27, 0);
    parts.push(normalizeGeometry(ringGeo));
    ringGeo.dispose();
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return centerAndScaleGeometry(merged, 2.55);
}

function createOrnateKeyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 1. Ornate quatrefoil / scalloped bow with decorative inner cut-out
  const outerBow = new THREE.Shape();
  const lobePts = 64;
  for (let i = 0; i <= lobePts; i++) {
    const a = (i / lobePts) * Math.PI * 2;
    // Four-lobed ornate bow silhouette
    const r = 0.46 + 0.085 * Math.cos(4 * a) + 0.03 * Math.cos(2 * a);
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r * 1.06 + 0.88;
    if (i === 0) outerBow.moveTo(px, py);
    else outerBow.lineTo(px, py);
  }

  const innerCutout = new THREE.Path();
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const r = 0.23 + 0.035 * Math.cos(4 * a);
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r * 1.06 + 0.88;
    if (i === 0) innerCutout.moveTo(px, py);
    else innerCutout.lineTo(px, py);
  }
  outerBow.holes.push(innerCutout);

  const bowGeo = new THREE.ExtrudeGeometry(outerBow, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 20,
  });
  bowGeo.translate(0, 0, -0.07);
  parts.push(normalizeGeometry(bowGeo));
  bowGeo.dispose();

  // 2. Crown finial & side filigree loops around bow
  const topFinial = new THREE.TorusGeometry(0.11, 0.036, 12, 24);
  topFinial.translate(0, 1.48, 0);
  parts.push(normalizeGeometry(topFinial));
  topFinial.dispose();

  for (const fx of [-0.46, 0.46]) {
    const sideLoop = new THREE.TorusGeometry(0.085, 0.03, 10, 20);
    sideLoop.translate(fx, 0.88, 0);
    parts.push(normalizeGeometry(sideLoop));
    sideLoop.dispose();
  }

  // 3. Neck collar rings
  for (const ry of [0.34, 0.20]) {
    const collar = new THREE.TorusGeometry(0.135, 0.038, 12, 24);
    collar.rotateX(Math.PI / 2);
    collar.translate(0, ry, 0);
    parts.push(normalizeGeometry(collar));
    collar.dispose();
  }

  // 4. Long vertical shaft
  const shaftGeo = new THREE.CylinderGeometry(0.082, 0.078, 1.72, 18, 12);
  shaftGeo.translate(0, -0.52, 0);
  parts.push(normalizeGeometry(shaftGeo));
  shaftGeo.dispose();

  const tipGeo = new THREE.SphereGeometry(0.095, 14, 12);
  tipGeo.translate(0, -1.40, 0);
  parts.push(normalizeGeometry(tipGeo));
  tipGeo.dispose();

  // 5. Notched bit extending cleanly to the right at bottom of shaft
  const bitShape = new THREE.Shape();
  bitShape.moveTo(0.04, -0.74);
  bitShape.lineTo(0.56, -0.74);
  bitShape.lineTo(0.56, -0.88);
  bitShape.lineTo(0.36, -0.88);
  bitShape.lineTo(0.36, -0.98);
  bitShape.lineTo(0.58, -0.98);
  bitShape.lineTo(0.58, -1.14);
  bitShape.lineTo(0.30, -1.14);
  bitShape.lineTo(0.30, -1.24);
  bitShape.lineTo(0.52, -1.24);
  bitShape.lineTo(0.52, -1.35);
  bitShape.lineTo(0.04, -1.35);
  bitShape.closePath();

  const bitGeo = new THREE.ExtrudeGeometry(bitShape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.024,
    bevelSize: 0.022,
    bevelSegments: 2,
  });
  bitGeo.translate(0, 0, -0.055);
  parts.push(normalizeGeometry(bitGeo));
  bitGeo.dispose();

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return centerAndScaleGeometry(merged, 2.7);
}

function buildShieldContour(scale: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, 1.18 * scale);
  s.quadraticCurveTo(0.52 * scale, 1.14 * scale, 0.94 * scale, 1.00 * scale);
  s.bezierCurveTo(
    0.94 * scale,
    0.18 * scale,
    0.66 * scale,
    -0.78 * scale,
    0,
    -1.32 * scale
  );
  s.bezierCurveTo(
    -0.66 * scale,
    -0.78 * scale,
    -0.94 * scale,
    0.18 * scale,
    -0.94 * scale,
    1.00 * scale
  );
  s.quadraticCurveTo(-0.52 * scale, 1.14 * scale, 0, 1.18 * scale);
  return s;
}

function createShieldGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 1. Sculpted outer rim frame (raised perimeter)
  const outerShape = buildShieldContour(1.0);
  const innerHole = buildShieldContour(0.79);
  outerShape.holes.push(innerHole);

  const rimGeo = new THREE.ExtrudeGeometry(outerShape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.045,
    bevelSegments: 3,
    curveSegments: 24,
  });
  rimGeo.translate(0, 0, -0.14);
  parts.push(normalizeGeometry(rimGeo));
  rimGeo.dispose();

  // 2. Inner shield plate with raised center face
  const innerShape = buildShieldContour(0.83);
  const plateGeo = new THREE.ExtrudeGeometry(innerShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.035,
    bevelSegments: 2,
    curveSegments: 24,
  });
  plateGeo.translate(0, 0, -0.08);
  parts.push(normalizeGeometry(plateGeo));
  plateGeo.dispose();

  // 3. Raised faceted inner crest / dome for extra depth from front & back
  const crestShape = buildShieldContour(0.54);
  const crestGeo = new THREE.ExtrudeGeometry(crestShape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
    curveSegments: 20,
  });
  crestGeo.translate(0, 0, -0.12);
  parts.push(normalizeGeometry(crestGeo));
  crestGeo.dispose();

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return centerAndScaleGeometry(merged, 2.55);
}

function centerAndScaleGeometry(geo: THREE.BufferGeometry, targetSize: number): THREE.BufferGeometry {
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);
  geo.translate(-center.x, -center.y, -center.z);
  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  const scale = targetSize / maxDim;
  geo.scale(scale, scale, scale);
  return geo;
}

interface SampledShape {
  positions: Float32Array;
  normals: Float32Array;
}

function sampleShapePoints(geo: THREE.BufferGeometry, count: number): SampledShape {
  const tempMat = new THREE.MeshBasicMaterial();
  const mesh = new THREE.Mesh(geo, tempMat);
  const sampler = new MeshSurfaceSampler(mesh).build();

  const raw: Array<{ px: number; py: number; pz: number; nx: number; ny: number; nz: number; sortKey: number }> = [];
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    sampler.sample(p, n);
    // Quantize height into 32 bands and sort by angle inside each band for coherent morphing
    const band = Math.floor(((p.y + 1.45) / 2.9) * 32);
    const angle = Math.atan2(p.z, p.x);
    raw.push({
      px: p.x,
      py: p.y,
      pz: p.z,
      nx: n.x,
      ny: n.y,
      nz: n.z,
      sortKey: band * 10 + angle,
    });
  }

  raw.sort((a, b) => a.sortKey - b.sortKey);

  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const idx = i * 3;
    positions[idx] = raw[i].px;
    positions[idx + 1] = raw[i].py;
    positions[idx + 2] = raw[i].pz;
    normals[idx] = raw[i].nx;
    normals[idx + 1] = raw[i].ny;
    normals[idx + 2] = raw[i].nz;
  }

  tempMat.dispose();
  return { positions, normals };
}

function isWebGLSupported(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

const StaticShieldFallback: React.FC = () => (
  <div className="w-full h-full flex items-center justify-center" aria-hidden="true">
    <svg
      viewBox="0 0 240 280"
      className="w-[210px] sm:w-[240px] h-auto"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M120 20C160 24 192 29 216 38C216 124 188 214 120 260C52 214 24 124 24 38C48 29 80 24 120 20Z"
        stroke="#D4D8DF"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M120 44C151 47 176 51 194 58C194 126 171 198 120 235C69 198 46 126 46 58C64 51 89 47 120 44Z"
        stroke="rgba(212,216,223,0.45)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M120 80V196"
        stroke="rgba(212,216,223,0.35)"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  </div>
);

export const HeroMorph: React.FC<HeroMorphProps> = ({ className = '' }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [useFallback, setUseFallback] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return reduced || !isWebGLSupported();
  });

  useEffect(() => {
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleMotionChange = () => {
      setUseFallback(motionQuery.matches || !isWebGLSupported());
    };
    motionQuery.addEventListener('change', handleMotionChange);
    return () => motionQuery.removeEventListener('change', handleMotionChange);
  }, []);

  useEffect(() => {
    if (useFallback) return;
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setUseFallback(true);
      return;
    }

    const width = container.clientWidth || 480;
    const height = container.clientHeight || 520;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.pointerEvents = 'none';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(0, 0, 5.4);

    // Build and sample the 3 shapes (lock -> key -> shield)
    const particleCount = window.innerWidth < 768 ? 5000 : 9000;
    const lockGeo = createPadlockGeometry();
    const keyGeo = createOrnateKeyGeometry();
    const shieldGeo = createShieldGeometry();

    const shapes: SampledShape[] = [
      sampleShapePoints(lockGeo, particleCount),
      sampleShapePoints(keyGeo, particleCount),
      sampleShapePoints(shieldGeo, particleCount),
    ];

    lockGeo.dispose();
    keyGeo.dispose();
    shieldGeo.dispose();

    // Deterministic per-particle random seed for curved morph dispersion
    const seeds = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const s1 = Math.sin(i * 12.9898 + 1.23) * 43758.5453;
      const s2 = Math.sin(i * 78.233 + 4.56) * 28461.1234;
      const s3 = Math.sin(i * 39.425 + 7.89) * 19384.6543;
      seeds[i * 3] = s1 - Math.floor(s1);
      seeds[i * 3 + 1] = s2 - Math.floor(s2);
      seeds[i * 3 + 2] = s3 - Math.floor(s3);
    }

    const geometry = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(shapes[0].positions, 3);
    const posBAttr = new THREE.BufferAttribute(shapes[1].positions, 3);
    const normAAttr = new THREE.BufferAttribute(shapes[0].normals, 3);
    const normBAttr = new THREE.BufferAttribute(shapes[1].normals, 3);
    const seedAttr = new THREE.BufferAttribute(seeds, 3);

    geometry.setAttribute('position', posAttr);
    geometry.setAttribute('aPosB', posBAttr);
    geometry.setAttribute('aNormA', normAAttr);
    geometry.setAttribute('aNormB', normBAttr);
    geometry.setAttribute('aSeed', seedAttr);

    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      depthTest: true,
      uniforms: {
        uMorph: { value: 0 },
        uPixelRatio: { value: dpr },
        uPointSize: { value: window.innerWidth < 768 ? 3.2 : 3.5 },
        uLimeColor: { value: new THREE.Color('#C6F10E') },
        uSilverColor: { value: new THREE.Color('#D8DDE6') },
      },
      vertexShader: `
        attribute vec3 aPosB;
        attribute vec3 aNormA;
        attribute vec3 aNormB;
        attribute vec3 aSeed;

        uniform float uMorph;
        uniform float uPixelRatio;
        uniform float uPointSize;

        varying float vDepth;
        varying float vRim;
        varying float vMorphMid;

        void main() {
          // Smooth easing for particle interpolation
          float t = smoothstep(0.0, 1.0, uMorph);
          float mid = sin(t * 3.14159265);

          vec3 pos = mix(position, aPosB, t);
          vec3 norm = normalize(mix(aNormA, aNormB, t));

          // Slight curved/noise offset at morph midpoint
          float angle = aSeed.x * 6.2831853 + t * 3.14159265;
          float lift = (aSeed.y - 0.5) * 2.0;
          vec3 swirlOffset = vec3(
            cos(angle) * (0.22 + 0.25 * aSeed.z),
            lift * 0.26 * sin(t * 3.14159265 + aSeed.z * 3.14),
            sin(angle) * (0.22 + 0.25 * aSeed.z)
          );
          pos += swirlOffset * mid;

          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          vec3 viewNormal = normalize(normalMatrix * norm);
          vec3 viewDir = normalize(-mvPosition.xyz);

          // Silhouette rim brightening for metallic feel
          float ndotv = clamp(abs(dot(viewNormal, viewDir)), 0.0, 1.0);
          vRim = pow(1.0 - ndotv, 2.0);

          // Depth brightness attenuation (camera is at +5.4, object spans ~ -1.35..+1.35)
          vDepth = smoothstep(-7.1, -3.9, mvPosition.z);
          vMorphMid = mid;

          gl_PointSize = uPointSize * uPixelRatio * (5.4 / max(0.5, -mvPosition.z));
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 uLimeColor;
        uniform vec3 uSilverColor;

        varying float vDepth;
        varying float vRim;
        varying float vMorphMid;

        void main() {
          vec2 cxy = 2.0 * gl_PointCoord - 1.0;
          float r2 = dot(cxy, cxy);
          if (r2 > 0.92) discard;

          float circleAlpha = smoothstep(0.92, 0.35, r2);

          // Metallic silver shading with depth falloff and bright rim highlight
          vec3 baseSilver = uSilverColor * (0.42 + 0.58 * vDepth);
          vec3 metallic = baseSilver + vec3(0.28, 0.30, 0.34) * vRim * (0.5 + 0.5 * vDepth);

          // Gently blend toward --lime around morph midpoint, returning to silver as next shape locks in
          vec3 finalColor = mix(metallic, uLimeColor * (0.72 + 0.28 * vDepth + 0.2 * vRim), clamp(vMorphMid * 0.88, 0.0, 1.0));

          float alpha = circleAlpha * (0.58 + 0.42 * vDepth);
          gl_FragColor = vec4(finalColor, alpha);
        }
      `,
    });

    const points = new THREE.Points(geometry, material);
    const pivot = new THREE.Group();
    pivot.add(points);
    scene.add(pivot);

    // Mouse tilt tracking (max 8 degrees, never blocks clicks)
    const maxTiltRad = THREE.MathUtils.degToRad(8);
    let targetTiltX = 0;
    let targetTiltY = 0;
    let currentTiltX = 0;
    let currentTiltY = 0;

    const handlePointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      targetTiltY = THREE.MathUtils.clamp(nx, -1, 1) * maxTiltRad;
      targetTiltX = THREE.MathUtils.clamp(ny, -1, 1) * maxTiltRad;
    };

    const handlePointerLeave = () => {
      targetTiltX = 0;
      targetTiltY = 0;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', handlePointerLeave);

    // Resize handling
    const handleResize = () => {
      if (disposed || !container) return;
      const w = container.clientWidth || 480;
      const h = container.clientHeight || 520;
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(nextDpr);
      renderer.setSize(w, h);
      material.uniforms.uPixelRatio.value = nextDpr;
      material.uniforms.uPointSize.value = window.innerWidth < 768 ? 3.2 : 3.5;
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
    window.addEventListener('resize', handleResize);

    // Timeline state: 8.0s hold+spin + 1.6s morph = 9.6s per stage
    const HOLD_DURATION = 8.0;
    const MORPH_DURATION = 1.6;
    let stageIndex = 0;
    let nextStageIndex = 1;
    let stagePhase: 'hold' | 'morph' = 'hold';
    let phaseElapsed = 0;
    let baseYaw = 0;

    // Visibility & offscreen pausing
    let isTabVisible = !document.hidden;
    let isInViewport = true;
    let rafId: number | null = null;
    let lastTime = performance.now();

    const easeInOutCubic = (x: number): number =>
      x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

    const applyPairAttributes = (fromIdx: number, toIdx: number) => {
      const posAttrRef = geometry.getAttribute('position') as THREE.BufferAttribute;
      const posBAttrRef = geometry.getAttribute('aPosB') as THREE.BufferAttribute;
      const normARef = geometry.getAttribute('aNormA') as THREE.BufferAttribute;
      const normBRef = geometry.getAttribute('aNormB') as THREE.BufferAttribute;

      posAttrRef.array = shapes[fromIdx].positions;
      posAttrRef.needsUpdate = true;
      posBAttrRef.array = shapes[toIdx].positions;
      posBAttrRef.needsUpdate = true;

      normARef.array = shapes[fromIdx].normals;
      normARef.needsUpdate = true;
      normBRef.array = shapes[toIdx].normals;
      normBRef.needsUpdate = true;
    };

    const tick = (now: number) => {
      if (disposed) return;

      if (!isTabVisible || !isInViewport) {
        rafId = null;
        return;
      }

      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      phaseElapsed += dt;

      if (stagePhase === 'hold') {
        const p = Math.min(1, phaseElapsed / HOLD_DURATION);
        // One smooth ease-in-out 360-degree Y rotation
        points.rotation.y = baseYaw + easeInOutCubic(p) * Math.PI * 2;
        material.uniforms.uMorph.value = 0;

        if (phaseElapsed >= HOLD_DURATION) {
          stagePhase = 'morph';
          phaseElapsed = 0;
          baseYaw = points.rotation.y;
          nextStageIndex = (stageIndex + 1) % shapes.length;
          applyPairAttributes(stageIndex, nextStageIndex);
        }
      } else {
        const p = Math.min(1, phaseElapsed / MORPH_DURATION);
        material.uniforms.uMorph.value = p;
        // Slow steady rotation during morph (~24 degrees)
        points.rotation.y = baseYaw + p * THREE.MathUtils.degToRad(24);

        if (phaseElapsed >= MORPH_DURATION) {
          stageIndex = nextStageIndex;
          nextStageIndex = (stageIndex + 1) % shapes.length;
          stagePhase = 'hold';
          phaseElapsed = 0;
          baseYaw = points.rotation.y;
          applyPairAttributes(stageIndex, nextStageIndex);
          material.uniforms.uMorph.value = 0;
        }
      }

      // Smooth pointer tilt
      const tiltLerp = 1 - Math.exp(-6 * dt);
      currentTiltX += (targetTiltX - currentTiltX) * tiltLerp;
      currentTiltY += (targetTiltY - currentTiltY) * tiltLerp;
      pivot.rotation.x = currentTiltX;
      pivot.rotation.y = currentTiltY;

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(tick);
    };

    const startOrStopLoop = () => {
      if (disposed) return;
      if (isTabVisible && isInViewport) {
        if (rafId === null) {
          lastTime = performance.now();
          rafId = requestAnimationFrame(tick);
        }
      } else if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const handleVisibilityChange = () => {
      isTabVisible = !document.hidden;
      startOrStopLoop();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        if (entries[0]) {
          isInViewport = entries[0].isIntersecting;
          startOrStopLoop();
        }
      },
      { threshold: 0.05 }
    );
    intersectionObserver.observe(container);

    // Initial render & loop start
    renderer.render(scene, camera);
    startOrStopLoop();

    return () => {
      disposed = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handlePointerLeave);
      window.removeEventListener('resize', handleResize);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();

      scene.remove(pivot);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [useFallback]);

  return (
    <div
      ref={containerRef}
      className={`relative pointer-events-none select-none overflow-hidden ${className}`}
      aria-hidden="true"
    >
      {useFallback && <StaticShieldFallback />}
    </div>
  );
};
