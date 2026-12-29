import * as THREE from 'three';
import {
  createJerseyTexture,
  createShortsTexture,
  createSockTexture,
  createBootTexture,
  createFaceTexture,
  createFabricBumpTexture,
  createSkinBumpTexture,
  createHairTexture,
} from './textures.js';
import {
  loadGlbPlayerAsset,
  getLoadedGlbPlayerAsset,
  createMixamoPlayerInstance,
  GLB_L_THIGH,
  GLB_L_SHIN,
  GLB_SOLE_DEPTH,
  GLB_HIP_DROP,
  GLB_ARM_REST_ABD,
} from './glbPlayer.js';

const SKIN_TONES = [
  0xdcb08c, // warm light-tan
  0xc9936c, // medium golden-tan
  0xb27c56, // rich Southeast Asian bronze
  0x8e5d3e, // warm deep brown
  0xe4be9e, // light Mediterranean
  0x6d452d, // deep espresso brown
];

const HAIR_COLORS = [
  0x181513, // jet black
  0x261d16, // dark espresso brown
  0x121316, // soft black
  0x3b2a1d, // chestnut brown
  0x543c26, // warm medium brown
];

const EYE_COLORS = [
  0x2e1f14, // dark brown
  0x462f1d, // warm brown
  0x594228, // hazel-amber
  0x1f1712, // deep espresso
];

const BOOT_PALETTES = [
  { base: 0xe63222, accent: 0xf7f8f8 }, // crimson speed
  { base: 0x1659b8, accent: 0x58d5ff }, // cobalt electric
  { base: 0x16191d, accent: 0xe8d82a }, // blackout / volt
  { base: 0xf0f2f5, accent: 0xd92626 }, // phantom white / red
  { base: 0xf26f1d, accent: 0x16191e }, // solar orange
  { base: 0x18a374, accent: 0xf4f7f5 }, // emerald speed
];

const TAU = Math.PI * 2;
// Segment lengths (meters, before per-player height scale)
const L_THIGH = 0.44;
const L_SHIN = 0.43;
const SOLE_DEPTH = 0.085;
const HEEL_BACK = 0.055;
const TOE_FWD = 0.2;
const HIP_DROP = 0.04;

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const smooth01 = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
const wrapAngle = (a) => {
  let r = a;
  while (r > Math.PI) r -= TAU;
  while (r < -Math.PI) r += TAU;
  return r;
};

function seeded(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Builds an anatomically sculpted human head BufferGeometry:
 * - Cranial vault, brow ridge, subtle eye sockets, cheekbones, tapered jawline & chin,
 *   and an organically integrated 3D nose bridge/tip + lip contour (no primitive cone).
 * - UV mapping: u = 0.5 is front center (+Z), v = 1 is crown (+Y), u increases screen-L->R
 *   when viewing the face from +Z so face textures align seamlessly with zero front seam.
 */
function createSculptedHeadGeometry() {
  const segU = 34;
  const segV = 26;
  const vertCount = (segU + 1) * (segV + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = [];

  let ptr = 0;
  let uvPtr = 0;

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 = bottom (chin/neck base), 1 = top (crown)
    const phi = (1 - v) * Math.PI; // 0 at crown, PI at bottom
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      // Clockwise angle so u=0.5 faces +Z and increasing u moves +X -> -X (viewer L -> R)
      const theta = (0.5 - u) * TAU;
      const nx = sinPhi * Math.sin(theta);
      const ny = cosPhi;
      const nz = sinPhi * Math.cos(theta);

      // Base cranium proportions
      let x = nx * 0.092;
      let y = ny * 0.118;
      let z = nz * 0.104;

      // Occiput fullness at upper-back of skull
      if (nz < 0 && ny > -0.25) {
        const backW = Math.max(0, -nz) * smooth01((ny + 0.25) / 0.85);
        z -= backW * 0.014;
      }

      // Jaw & chin taper (anatomical oval face instead of round ball)
      if (ny < 0.05) {
        const jawT = smooth01((0.05 - ny) / 0.88);
        const sideTaper = 1.0 - 0.34 * jawT * jawT;
        x *= sideTaper;
        // Chin prominence forward & slightly down
        if (nz > 0.25) {
          const chinMask = Math.exp(-Math.pow((ny + 0.64) / 0.24, 2)) * Math.exp(-Math.pow(nx / 0.34, 2));
          z += chinMask * 0.018;
          y -= chinMask * 0.008;
        }
        // Taper back of lower skull inward toward nape/neck
        if (nz < 0.05) {
          z += jawT * 0.022 * Math.max(0, -nz);
        }
      }

      // Subtle temples flattening above ears
      const templeMask = Math.exp(-Math.pow((ny - 0.16) / 0.22, 2)) * Math.exp(-Math.pow((Math.abs(nx) - 0.88) / 0.2, 2));
      x *= 1.0 - templeMask * 0.04;

      // Sculpted cheekbones (zygomatic arch)
      if (nz > 0.18) {
        const cheekMask =
          Math.exp(-Math.pow((ny + 0.1) / 0.16, 2)) *
          Math.exp(-Math.pow((Math.abs(nx) - 0.56) / 0.22, 2)) *
          smooth01((nz - 0.15) / 0.45);
        x += Math.sign(nx) * cheekMask * 0.0065;
        z += cheekMask * 0.007;
      }

      // Subtle brow ridge & recessed eye sockets
      if (nz > 0.45) {
        const browMask =
          Math.exp(-Math.pow((ny - 0.17) / 0.09, 2)) *
          Math.exp(-Math.pow(nx / 0.52, 2));
        z += browMask * 0.0075;

        const eyeMask =
          Math.exp(-Math.pow((ny - 0.03) / 0.095, 2)) *
          Math.exp(-Math.pow((Math.abs(nx) - 0.33) / 0.15, 2));
        z -= eyeMask * 0.0085;

        // Organic 3D nose bridge + tip + nostril wings
        const noseBridge =
          Math.exp(-Math.pow((ny + 0.08) / 0.16, 2)) *
          Math.exp(-Math.pow(nx / 0.11, 2));
        const noseTip =
          Math.exp(-Math.pow((ny + 0.19) / 0.075, 2)) *
          Math.exp(-Math.pow(nx / 0.125, 2));
        const nostrilWings =
          Math.exp(-Math.pow((ny + 0.22) / 0.055, 2)) *
          Math.exp(-Math.pow((Math.abs(nx) - 0.11) / 0.07, 2));
        z += noseBridge * 0.013 + noseTip * 0.017 + nostrilWings * 0.006;
        y -= noseTip * 0.003;

        // Subtle mouth/lip mound
        const lipMound =
          Math.exp(-Math.pow((ny + 0.39) / 0.08, 2)) *
          Math.exp(-Math.pow(nx / 0.24, 2));
        z += lipMound * 0.008;
      }

      positions[ptr++] = x;
      positions[ptr++] = y;
      positions[ptr++] = z;
      uvs[uvPtr++] = u;
      uvs[uvPtr++] = v;
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const d = (iv + 1) * stride + iu;
      const c = d + 1;
      // Outward winding when theta decreases with u
      indices.push(a, d, c);
      indices.push(a, c, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Anatomically sculpted athletic football torso with V-taper lats, pectoral fullness,
 * trapezius shoulder slope, back spinal groove, and natural lower-hem cloth drape.
 * UV aligned: u = 0.25 is FRONT (+Z), u = 0.75 is BACK (-Z), both reading left-to-right!
 */
function createSculptedTorsoGeometry() {
  const segU = 32;
  const segV = 20;
  const vertCount = (segU + 1) * (segV + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = [];

  // Profile curves along height t ∈ [0, 1] (y from -0.04 waist hem to 0.515 collar base)
  const yMin = -0.04;
  const yMax = 0.515;

  let ptr = 0;
  let uvPtr = 0;

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 = bottom waist hem, 1 = top collar
    const y = lerp(yMin, yMax, v);

    // Athletic V-taper width (rx) and chest-to-back depth (rz)
    let rx, rz;
    if (v < 0.18) {
      const k = smooth01(v / 0.18);
      rx = lerp(0.156, 0.146, k); // subtle hip hem flare into trim waist
      rz = lerp(0.114, 0.106, k);
    } else if (v < 0.72) {
      const k = smooth01((v - 0.18) / 0.54);
      rx = lerp(0.146, 0.205, k); // lats & broad athletic chest
      rz = lerp(0.106, 0.128, k);
    } else if (v < 0.9) {
      const k = smooth01((v - 0.72) / 0.18);
      rx = lerp(0.205, 0.168, k); // deltoid cap -> trapezius slope
      rz = lerp(0.128, 0.102, k);
    } else {
      const k = smooth01((v - 0.9) / 0.1);
      rx = lerp(0.168, 0.072, k); // clean neckline opening
      rz = lerp(0.102, 0.068, k);
    }

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      // u = 0.25 -> theta = 0 (+Z front); u = 0.75 -> theta = -PI (-Z back); seam at u=0 (-X right side)
      const theta = (0.25 - u) * TAU;
      const sx = Math.sin(theta);
      const cz = Math.cos(theta);

      let x = sx * rx;
      let z = cz * rz;

      // Anatomical pectoral contour on front upper chest
      if (cz > 0.1) {
        const pecY = Math.exp(-Math.pow((v - 0.68) / 0.15, 2));
        const pecSide = Math.exp(-Math.pow((Math.abs(sx) - 0.44) / 0.34, 2));
        const sternumValley = Math.exp(-Math.pow(sx / 0.16, 2)) * pecY;
        z += pecY * pecSide * 0.015 * cz - sternumValley * 0.005;

        // Natural ribcage-to-abdomen curve
        const absCurve = Math.exp(-Math.pow((v - 0.34) / 0.22, 2)) * Math.max(0, cz);
        z += absCurve * 0.005;
      }

      // Back scapulae & subtle central spine groove
      if (cz < -0.1) {
        const backAmt = -cz;
        const scapY = Math.exp(-Math.pow((v - 0.72) / 0.16, 2));
        const scapSide = Math.exp(-Math.pow((Math.abs(sx) - 0.46) / 0.28, 2));
        const spineGroove = Math.exp(-Math.pow(sx / 0.14, 2)) * smooth01((v - 0.1) / 0.7);
        z -= scapY * scapSide * 0.011 * backAmt - spineGroove * 0.007 * backAmt;
      }

      // Subtle natural jersey fabric folds near waist/lower ribs
      const drapeW = smooth01((0.42 - v) / 0.42);
      const fold = Math.sin(theta * 5 + v * 4.5) * 0.0035 * drapeW;
      x += sx * fold;
      z += cz * fold;

      positions[ptr++] = x;
      positions[ptr++] = y;
      positions[ptr++] = z;
      uvs[uvPtr++] = u;
      uvs[uvPtr++] = v;
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const d = (iv + 1) * stride + iu;
      const c = d + 1;
      indices.push(a, d, c);
      indices.push(a, c, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Anatomically asymmetric muscular limb geometry (quads/hamstrings, calf/shin, bicep/tricep).
 * Top at y = 0, extends down to y = -len.
 */
function createAnatomicalLimbGeometry({
  len,
  rTop,
  rMid,
  midAt,
  rBot,
  frontBulge = 0,
  frontAt = 0.35,
  backBulge = 0,
  backAt = 0.32,
  zScale = 1.0,
  radial = 14,
}) {
  const segV = 16;
  const vertCount = (radial + 1) * (segV + 3); // +2 end caps
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = [];

  const rows = [];
  // Top cap center
  rows.push({ y: rTop * 0.42, rx: 0.0006, rz: 0.0006, zOff: 0, v: 1.0 });
  for (let i = 0; i <= segV; i++) {
    const t = i / segV; // 0 = top, 1 = bottom
    const r = t < midAt
      ? lerp(rTop, rMid, smooth01(t / midAt))
      : lerp(rMid, rBot, smooth01((t - midAt) / (1 - midAt)));
    const fB = frontBulge * Math.exp(-Math.pow((t - frontAt) / 0.22, 2));
    const bB = backBulge * Math.exp(-Math.pow((t - backAt) / 0.22, 2));
    rows.push({
      y: -t * len,
      rx: r,
      rz: r * zScale + (fB + bB) * 0.5,
      zOff: (fB - bB) * 0.5,
      v: 1 - t,
    });
  }
  // Bottom cap center
  rows.push({ y: -len - rBot * 0.4, rx: 0.0006, rz: 0.0006, zOff: 0, v: 0.0 });

  let ptr = 0;
  let uvPtr = 0;
  for (let ir = 0; ir < rows.length; ir++) {
    const row = rows[ir];
    for (let iu = 0; iu <= radial; iu++) {
      const u = iu / radial;
      const ang = u * TAU;
      const sx = Math.sin(ang);
      const cz = Math.cos(ang);
      positions[ptr++] = sx * row.rx;
      positions[ptr++] = row.y;
      positions[ptr++] = cz * row.rz + row.zOff;
      uvs[uvPtr++] = u;
      uvs[uvPtr++] = row.v;
    }
  }

  const stride = radial + 1;
  for (let ir = 0; ir < rows.length - 1; ir++) {
    for (let iu = 0; iu < radial; iu++) {
      const a = ir * stride + iu;
      const b = a + 1;
      const c = (ir + 1) * stride + iu + 1;
      const d = (ir + 1) * stride + iu;
      indices.push(a, d, c);
      indices.push(a, c, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Contoured athletic shorts pelvis with hip fullness and waistband rim.
 */
function createShortsPelvisGeometry() {
  const profile = [
    [0.0005, -0.145],
    [0.12, -0.135],
    [0.164, -0.09],
    [0.172, -0.015],
    [0.165, 0.06],
    [0.154, 0.11],
    [0.148, 0.125],
    [0.0005, 0.13],
  ];
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 20);
}

/**
 * Flared shorts leg with rolled fabric hem lip (looks like real woven shorts, not a thin tube).
 */
function createShortsLegGeometry() {
  const profile = [
    [0.088, -0.19],
    [0.099, -0.195],
    [0.104, -0.18],
    [0.106, -0.09],
    [0.108, 0.01],
    [0.092, 0.02],
  ];
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 18);
}

/**
 * Sculpted jersey short-sleeve with stitched cuff lip.
 */
function createSleeveGeometry() {
  const profile = [
    [0.052, -0.155],
    [0.064, -0.158],
    [0.066, -0.14],
    [0.069, -0.06],
    [0.071, 0.025],
    [0.054, 0.045],
  ];
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 16);
}

/**
 * Aerodynamic sculpted modern football boot upper (replaces blocky box + spheres).
 * Spans heel (-0.062) to sleek tapered toe (+0.205), sole at -SOLE_DEPTH.
 */
function createBootUpperGeometry() {
  const segU = 18;
  const segV = 14;
  const vertCount = (segU + 1) * (segV + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = [];

  // Longitudinal stations from heel (t=0) to toe tip (t=1)
  let ptr = 0;
  let uvPtr = 0;
  for (let iv = 0; iv <= segV; iv++) {
    const t = iv / segV;
    const z = lerp(-0.062, 0.204, t);

    // Boot half-width across heel -> arch -> ball of foot -> tapered toe
    let hw;
    if (t < 0.22) hw = lerp(0.012, 0.044, smooth01(t / 0.22));
    else if (t < 0.45) hw = lerp(0.044, 0.041, (t - 0.22) / 0.23); // sleek midfoot waist
    else if (t < 0.76) hw = lerp(0.041, 0.049, smooth01((t - 0.45) / 0.31)); // forefoot width
    else hw = lerp(0.049, 0.008, smooth01((t - 0.76) / 0.24)); // aerodynamic toe taper

    // Upper vamp height from sole bottom (-SOLE_DEPTH + 0.012) up to instep/collar
    let topH;
    if (t < 0.14) topH = lerp(0.016, 0.072, smooth01(t / 0.14)); // heel counter
    else if (t < 0.42) topH = lerp(0.072, 0.068, (t - 0.14) / 0.28); // ankle collar / instep
    else if (t < 0.78) topH = lerp(0.068, 0.038, smooth01((t - 0.42) / 0.36)); // low-profile strike vamp
    else topH = lerp(0.038, 0.009, smooth01((t - 0.78) / 0.22)); // thin toe box

    const baseY = -SOLE_DEPTH + 0.013 + (t > 0.85 ? (t - 0.85) * 0.035 : 0); // subtle toe spring

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const ang = u * TAU;
      const sx = Math.sin(ang);
      const cy = Math.cos(ang);

      // Flat bottom sole contour, arched ergonomic upper vamp
      const x = sx * hw;
      const y = cy >= 0
        ? baseY + Math.pow(cy, 0.82) * topH
        : baseY + cy * 0.008;

      positions[ptr++] = x;
      positions[ptr++] = y;
      positions[ptr++] = z;
      uvs[uvPtr++] = t;
      uvs[uvPtr++] = u;
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const d = (iv + 1) * stride + iu;
      const c = d + 1;
      indices.push(a, b, c);
      indices.push(a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Shared geometry pool built once on first player spawn (zero redundant allocations).
 */
let _geoPool = null;
function getGeoPool() {
  if (_geoPool) return _geoPool;
  _geoPool = {
    head: createSculptedHeadGeometry(),
    torso: createSculptedTorsoGeometry(),
    pelvis: createShortsPelvisGeometry(),
    shortsLeg: createShortsLegGeometry(),
    sleeve: createSleeveGeometry(),
    neck: new THREE.CylinderGeometry(0.049, 0.062, 0.115, 14),
    collar: new THREE.TorusGeometry(0.068, 0.011, 10, 22),
    thigh: createAnatomicalLimbGeometry({
      len: L_THIGH,
      rTop: 0.09,
      rMid: 0.086,
      midAt: 0.32,
      rBot: 0.054,
      frontBulge: 0.015, // quadriceps sweep
      frontAt: 0.36,
      backBulge: 0.012, // hamstring curve
      backAt: 0.3,
      zScale: 1.04,
      radial: 14,
    }),
    shinSkin: createAnatomicalLimbGeometry({
      len: 0.105,
      rTop: 0.053,
      rMid: 0.055,
      midAt: 0.5,
      rBot: 0.054,
      frontBulge: 0.004,
      zScale: 1.02,
      radial: 12,
    }),
    sockCalf: createAnatomicalLimbGeometry({
      len: L_SHIN - 0.072,
      rTop: 0.058,
      rMid: 0.064,
      midAt: 0.25,
      rBot: 0.036,
      frontBulge: 0.007, // subtle shin guard profile under sock
      frontAt: 0.42,
      backBulge: 0.018, // gastrocnemius calf belly
      backAt: 0.26,
      zScale: 1.05,
      radial: 14,
    }),
    kneeCap: new THREE.SphereGeometry(0.051, 12, 10),
    upperArm: createAnatomicalLimbGeometry({
      len: 0.28,
      rTop: 0.052,
      rMid: 0.054,
      midAt: 0.36,
      rBot: 0.037,
      frontBulge: 0.008, // bicep
      frontAt: 0.42,
      backBulge: 0.008, // tricep
      backAt: 0.34,
      zScale: 1.03,
      radial: 12,
    }),
    forearm: createAnatomicalLimbGeometry({
      len: 0.255,
      rTop: 0.041,
      rMid: 0.044,
      midAt: 0.22,
      rBot: 0.026,
      frontBulge: 0.005, // brachioradialis
      frontAt: 0.22,
      zScale: 0.92,
      radial: 12,
    }),
    deltoid: new THREE.SphereGeometry(0.068, 14, 12),
    earOuter: new THREE.SphereGeometry(0.022, 10, 8),
    earInner: new THREE.SphereGeometry(0.012, 8, 6),
    bootUpper: createBootUpperGeometry(),
    bootCollar: new THREE.TorusGeometry(0.037, 0.009, 8, 16),
    bootLaces: new THREE.BoxGeometry(0.028, 0.008, 0.072),
    bootSole: new THREE.BoxGeometry(0.084, 0.011, 0.245),
    bootStud: new THREE.CylinderGeometry(0.004, 0.006, 0.012, 6),
    palm: new THREE.BoxGeometry(0.026, 0.072, 0.064),
    fingerBlock: new THREE.BoxGeometry(0.02, 0.062, 0.056),
    thumb: new THREE.CapsuleGeometry(0.0095, 0.032, 4, 8),
    gkPalm: new THREE.BoxGeometry(0.036, 0.09, 0.082),
    gkFingers: new THREE.BoxGeometry(0.028, 0.072, 0.078),
    gkStrap: new THREE.CylinderGeometry(0.034, 0.034, 0.034, 12),
    armband: new THREE.CylinderGeometry(0.058, 0.056, 0.058, 14),
    wristTape: new THREE.CylinderGeometry(0.028, 0.027, 0.044, 12),
  };
  return _geoPool;
}

/**
 * Multi-layered realistic 3D hairstyles (6 distinct styles) that fit cleanly over the sculpted cranium.
 */
function buildHairStyle(styleIndex, hairMat, bandColor) {
  const group = new THREE.Group();

  if (styleIndex === 0) {
    // 0: Modern tapered fade + textured crop top
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.104, 18, 14, 0, TAU, 0, Math.PI * 0.44),
      hairMat
    );
    cap.scale.set(0.92, 1.06, 1.05);
    cap.position.set(0, 0.02, -0.004);
    cap.rotation.x = -0.12;
    cap.castShadow = true;
    group.add(cap);

    // Textured front fringe volume
    for (let i = -2; i <= 2; i++) {
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), hairMat);
      tuft.scale.set(0.95, 0.62, 1.25);
      tuft.position.set(i * 0.024, 0.092 - Math.abs(i) * 0.005, 0.042 - Math.abs(i) * 0.008);
      tuft.rotation.x = 0.25;
      group.add(tuft);
    }
  } else if (styleIndex === 1) {
    // 1: Swept athletic quiff / pompadour undercut
    const base = new THREE.Mesh(
      new THREE.SphereGeometry(0.103, 18, 14, 0, TAU, 0, Math.PI * 0.42),
      hairMat
    );
    base.scale.set(0.9, 1.05, 1.06);
    base.position.set(0, 0.022, -0.008);
    base.rotation.x = -0.18;
    base.castShadow = true;
    group.add(base);

    const quiff = new THREE.Mesh(new THREE.SphereGeometry(0.056, 14, 10), hairMat);
    quiff.scale.set(1.18, 0.72, 1.38);
    quiff.position.set(0.008, 0.106, 0.036);
    quiff.rotation.set(-0.28, -0.12, -0.15);
    quiff.castShadow = true;
    group.add(quiff);
  } else if (styleIndex === 2) {
    // 2: Tight curly / afro fade crown
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.108, 16, 12, 0, TAU, 0, Math.PI * 0.46),
      hairMat
    );
    core.scale.set(0.94, 1.12, 1.05);
    core.position.set(0, 0.028, -0.004);
    core.castShadow = true;
    group.add(core);

    // Organic curl cluster along crown & hairline
    const curlCoords = [
      [-0.055, 0.088, 0.045], [0, 0.108, 0.055], [0.055, 0.088, 0.045],
      [-0.068, 0.095, -0.01], [0, 0.128, 0.005], [0.068, 0.095, -0.01],
      [-0.052, 0.092, -0.062], [0, 0.112, -0.068], [0.052, 0.092, -0.062],
      [-0.032, 0.12, 0.032], [0.032, 0.12, 0.032], [-0.034, 0.118, -0.035], [0.034, 0.118, -0.035],
    ];
    const puffGeo = new THREE.SphereGeometry(0.033, 8, 7);
    curlCoords.forEach(([cx, cy, cz]) => {
      const puff = new THREE.Mesh(puffGeo, hairMat);
      puff.position.set(cx, cy, cz);
      group.add(puff);
    });
  } else if (styleIndex === 3) {
    // 3: Medium swept-back wavy flow
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.107, 18, 14, 0, TAU, 0, Math.PI * 0.56),
      hairMat
    );
    dome.scale.set(0.95, 1.06, 1.1);
    dome.position.set(0, 0.02, -0.014);
    dome.rotation.x = -0.22;
    dome.castShadow = true;
    group.add(dome);

    // Back nape locks
    const backFlow = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), hairMat);
    backFlow.scale.set(1.18, 1.05, 0.85);
    backFlow.position.set(0, -0.01, -0.072);
    group.add(backFlow);
  } else if (styleIndex === 4) {
    // 4: Athletic sports headband + swept tousled crown
    const bandMat = new THREE.MeshStandardMaterial({ color: bandColor, roughness: 0.78 });
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.094, 0.012, 8, 24), bandMat);
    band.rotation.x = Math.PI * 0.5 - 0.18;
    band.scale.set(0.96, 1.09, 1);
    band.position.set(0, 0.056, -0.002);
    group.add(band);

    const top = new THREE.Mesh(
      new THREE.SphereGeometry(0.107, 16, 12, 0, TAU, 0, Math.PI * 0.44),
      hairMat
    );
    top.scale.set(0.94, 1.12, 1.08);
    top.position.set(0, 0.028, -0.012);
    top.rotation.x = -0.2;
    top.castShadow = true;
    group.add(top);

    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), hairMat);
    knot.scale.set(0.95, 0.85, 1.15);
    knot.position.set(0, 0.055, -0.108);
    group.add(knot);
  } else {
    // 5: Clean short athletic buzz cut
    const buzz = new THREE.Mesh(
      new THREE.SphereGeometry(0.098, 18, 14, 0, TAU, 0, Math.PI * 0.48),
      hairMat
    );
    buzz.scale.set(0.92, 1.06, 1.05);
    buzz.position.set(0, 0.012, -0.005);
    buzz.rotation.x = -0.15;
    group.add(buzz);
  }

  return group;
}

/**
 * Sculpted anatomical hand (palm + thumb + curved finger mass) or padded GK glove.
 */
function buildHand(side, isGK, skinMat, gloveMat, strapMat) {
  const geo = getGeoPool();
  const wrist = new THREE.Group();

  if (isGK) {
    const strap = new THREE.Mesh(geo.gkStrap, strapMat);
    strap.position.set(0, -0.012, 0);
    wrist.add(strap);

    const palm = new THREE.Mesh(geo.gkPalm, gloveMat);
    palm.position.set(0, -0.055, 0.004);
    palm.castShadow = true;
    wrist.add(palm);

    const fingers = new THREE.Mesh(geo.gkFingers, gloveMat);
    fingers.position.set(side * -0.004, -0.118, 0.008);
    fingers.rotation.z = side * -0.12;
    wrist.add(fingers);

    const thumb = new THREE.Mesh(geo.thumb, gloveMat);
    thumb.scale.set(1.25, 1.25, 1.25);
    thumb.position.set(side * -0.01, -0.058, 0.046);
    thumb.rotation.set(0.55, 0, side * -0.25);
    wrist.add(thumb);

    return { wrist, fingers };
  }

  const palm = new THREE.Mesh(geo.palm, skinMat);
  palm.position.set(0, -0.042, 0.003);
  palm.castShadow = true;
  wrist.add(palm);

  const fingers = new THREE.Group();
  fingers.position.set(0, -0.074, 0.004);
  const fingerMesh = new THREE.Mesh(geo.fingerBlock, skinMat);
  fingerMesh.position.set(side * -0.005, -0.028, 0);
  fingers.add(fingerMesh);
  wrist.add(fingers);

  const thumb = new THREE.Mesh(geo.thumb, skinMat);
  thumb.position.set(side * -0.008, -0.044, 0.036);
  thumb.rotation.set(0.52, 0, side * -0.28);
  wrist.add(thumb);

  return { wrist, fingers };
}

/**
 * Aerodynamic football cleat with sculpted upper, ankle collar, laces, soleplate, and 3D studs.
 */
function buildBoot(cleatMat, soleMat, studMat, laceMat) {
  const geo = getGeoPool();
  const group = new THREE.Group();

  const upper = new THREE.Mesh(geo.bootUpper, cleatMat);
  upper.castShadow = true;
  group.add(upper);

  const collar = new THREE.Mesh(geo.bootCollar, laceMat);
  collar.rotation.x = Math.PI * 0.5 + 0.12;
  collar.position.set(0, -0.012, 0.005);
  group.add(collar);

  const laces = new THREE.Mesh(geo.bootLaces, laceMat);
  laces.position.set(0, -0.02, 0.072);
  laces.rotation.x = 0.28;
  group.add(laces);

  const sole = new THREE.Mesh(geo.bootSole, soleMat);
  sole.position.set(0, -SOLE_DEPTH + 0.011, 0.068);
  group.add(sole);

  // 6 realistic molded studs underneath the soleplate
  const studPositions = [
    [-0.028, -0.036], [0.028, -0.036],
    [-0.03, 0.075], [0.03, 0.075],
    [-0.024, 0.148], [0.024, 0.148],
  ];
  studPositions.forEach(([sx, sz]) => {
    const stud = new THREE.Mesh(geo.bootStud, studMat);
    stud.position.set(sx, -SOLE_DEPTH + 0.002, sz);
    group.add(stud);
  });

  return group;
}

let _contactShadowTex = null;
function makeContactShadow() {
  if (!_contactShadowTex) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, 'rgba(12, 18, 8, 0.54)');
    g.addColorStop(0.62, 'rgba(12, 18, 8, 0.22)');
    g.addColorStop(1, 'rgba(12, 18, 8, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    _contactShadowTex = new THREE.CanvasTexture(c);
  }
  const mat = new THREE.MeshBasicMaterial({ map: _contactShadowTex, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 1.12), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.025;
  return mesh;
}

/**
 * Lowest sole point of a leg relative to the hip joint, using planar forward kinematics.
 * hipFlex: thigh forward of vertical (rad), knee: flexion (rad), ankle: plantarflexion (rad).
 */
function legLowestY(
  hipFlex,
  knee,
  ankle,
  abduction,
  lThigh = L_THIGH,
  lShin = L_SHIN,
  soleDepth = SOLE_DEPTH
) {
  const shinAngle = hipFlex - knee;
  const ankleY = (-lThigh * Math.cos(hipFlex) - lShin * Math.cos(shinAngle)) * Math.cos(abduction);
  const toeUp = shinAngle - ankle;
  const cg = Math.cos(toeUp);
  const sg = Math.sin(toeUp);
  const heel = ankleY - soleDepth * cg - HEEL_BACK * sg;
  const toe = ankleY - soleDepth * cg + TOE_FWD * sg;
  return Math.min(heel, toe);
}

// Kick keyframes: [t, hipFlex, knee, ankle]
const KICK_KEYS = [
  [0.0, 0.1, 0.3, 0.1],
  [0.3, -0.62, 1.65, 0.5],
  [0.5, 1.12, 0.14, 0.58],
  [0.72, 1.32, 0.38, 0.35],
  [1.0, 0.12, 0.3, 0.0],
];

function samplePose(keys, t) {
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t <= b[0]) {
      const k = smooth01((t - a[0]) / (b[0] - a[0]));
      return [lerp(a[1], b[1], k), lerp(a[2], b[2], k), lerp(a[3], b[3], k)];
    }
  }
  const last = keys[keys.length - 1];
  return [last[1], last[2], last[3]];
}

/**
 * Anatomically sculpted, broadcast-grade 3D footballer with high-resolution procedural
 * face/kit PBR maps, varied hairstyles & accessories, articulated hands/cleats, and
 * full procedural biomechanical gait & micro-animations.
 */
export function createPlayerRig({ team, number, role = 'outfield', x = 0, z = 0 }) {
  const isGK = role === 'gk';
  const kitKey = isGK && team === 'white' ? 'gk' : team;
  const seedNum = number * 131 + (team === 'red' ? 17 : 59);
  const rnd = seeded(seedNum);
  const geo = getGeoPool();

  const heightScale = isGK ? 1.02 + rnd() * 0.05 : 0.94 + rnd() * 0.1;
  const build = isGK ? 1.02 + rnd() * 0.08 : 0.93 + rnd() * 0.14;

  const skinColor = SKIN_TONES[(number * 3 + (team === 'red' ? 1 : 4)) % SKIN_TONES.length];
  const hairColor = HAIR_COLORS[(number * 2 + (team === 'red' ? 0 : 2)) % HAIR_COLORS.length];
  const eyeColor = EYE_COLORS[(number + (team === 'red' ? 0 : 1)) % EYE_COLORS.length];
  const hairStyleIdx = Math.floor(rnd() * 6);
  const beardStyle = rnd() < 0.42 ? 0 : rnd() < 0.72 ? 1 : rnd() < 0.9 ? 2 : 3;
  const hasLongUndershirt = !isGK && rnd() > 0.76;
  const hasWristTape = !isGK && rnd() > 0.65;
  const isCaptain = number === 4 || (team === 'red' && number === 8);

  const fabricBump = createFabricBumpTexture();
  const skinBump = createSkinBumpTexture();

  // Photorealistic skin material with subtle warm subsurface sheen & micro-pore bump
  const skinMat = new THREE.MeshPhysicalMaterial({
    color: skinColor,
    roughness: 0.48,
    metalness: 0.0,
    bumpMap: skinBump,
    bumpScale: 0.0025,
    sheen: 0.28,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color(0xe58e6d),
  });

  // Bespoke sculpted head material with high-res procedural face map (eyes, lips, brows, stubble)
  const faceTex = createFaceTexture({
    skinHex: skinColor,
    hairHex: hairColor,
    eyeHex: eyeColor,
    beardStyle,
    fadeType: hairStyleIdx === 3 ? 1 : 0,
    seed: seedNum,
  });
  const headMat = new THREE.MeshPhysicalMaterial({
    map: faceTex,
    roughness: 0.47,
    metalness: 0.0,
    bumpMap: skinBump,
    bumpScale: 0.002,
    sheen: 0.26,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color(0xe58e6d),
  });

  const hairMat = new THREE.MeshPhysicalMaterial({
    map: createHairTexture(hairColor),
    roughness: 0.62,
    metalness: 0.04,
    sheen: 0.35,
    sheenRoughness: 0.52,
    sheenColor: new THREE.Color(0xc8bfa8),
  });

  const jerseyMat = new THREE.MeshPhysicalMaterial({
    map: createJerseyTexture(kitKey, number),
    bumpMap: fabricBump,
    bumpScale: 0.0055,
    roughness: 0.76,
    sheen: 0.42,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(0xffffff),
  });

  const sleeveBaseColor = kitKey === 'red' ? 0xc8191e : kitKey === 'white' ? 0xf2f6fa : 0x1a2127;
  const sleeveMat = new THREE.MeshPhysicalMaterial({
    color: sleeveBaseColor,
    bumpMap: fabricBump,
    bumpScale: 0.005,
    roughness: 0.76,
    sheen: 0.42,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(0xffffff),
    side: THREE.DoubleSide,
  });

  const collarColor = kitKey === 'red' ? 0x171a1f : kitKey === 'white' ? 0x1b7dd8 : 0xd9ea2c;
  const collarMat = new THREE.MeshStandardMaterial({ color: collarColor, roughness: 0.72 });

  const undershirtMat = new THREE.MeshPhysicalMaterial({
    color: kitKey === 'white' ? 0xebf1f7 : 0x15181d,
    roughness: 0.66,
    sheen: 0.3,
    sheenRoughness: 0.6,
  });

  const shortsMat = new THREE.MeshPhysicalMaterial({
    map: createShortsTexture(kitKey),
    bumpMap: fabricBump,
    bumpScale: 0.005,
    roughness: 0.72,
    sheen: 0.35,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color(0xffffff),
    side: THREE.DoubleSide,
  });

  const sockMat = new THREE.MeshPhysicalMaterial({
    map: createSockTexture(kitKey),
    bumpMap: fabricBump,
    bumpScale: 0.006,
    roughness: 0.85,
    sheen: 0.25,
    sheenRoughness: 0.8,
  });

  const bootPalette = isGK && team === 'white'
    ? { base: 0xe6d422, accent: 0x181b1e }
    : BOOT_PALETTES[(number + (team === 'red' ? 0 : 2)) % BOOT_PALETTES.length];
  const cleatMat = new THREE.MeshPhysicalMaterial({
    map: createBootTexture(bootPalette.base, bootPalette.accent),
    roughness: 0.3,
    metalness: 0.12,
    clearcoat: 0.35,
    clearcoatRoughness: 0.28,
  });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0xe9edf2, roughness: 0.44, metalness: 0.15 });
  const studMat = new THREE.MeshStandardMaterial({ color: 0x202429, roughness: 0.36, metalness: 0.5 });
  const laceMat = new THREE.MeshStandardMaterial({ color: 0x191d22, roughness: 0.68 });
  const gloveMat = new THREE.MeshPhysicalMaterial({
    color: 0xd9ea2c,
    roughness: 0.46,
    sheen: 0.2,
    clearcoat: 0.15,
  });
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x161a1f, roughness: 0.65 });
  const tapeMat = new THREE.MeshStandardMaterial({ color: 0xf4f5f2, roughness: 0.8 });
  const captainMat = new THREE.MeshStandardMaterial({ color: 0xf2c92b, roughness: 0.5 });

  const root = new THREE.Group();
  root.position.set(x, 0, z);
  root.add(makeContactShadow());

  // Body group carries turn lean & dive roll around the ground contact point
  const body = new THREE.Group();
  body.scale.setScalar(heightScale);
  root.add(body);

  const hips = new THREE.Group();
  hips.position.y = 0.97;
  body.add(hips);

  const pelvis = new THREE.Mesh(geo.pelvis, shortsMat);
  pelvis.scale.set(build, 1, 0.74);
  pelvis.castShadow = true;
  hips.add(pelvis);

  // ---- Legs (quads, calves, shin-guard socks, aerodynamic studded cleats) ----
  const makeLeg = (side) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.092 * build, -HIP_DROP, 0);
    hips.add(hip);

    const shortsLeg = new THREE.Mesh(geo.shortsLeg, shortsMat);
    shortsLeg.scale.set(build, 1, build * 1.02);
    shortsLeg.castShadow = true;
    hip.add(shortsLeg);

    const thigh = new THREE.Mesh(geo.thigh, skinMat);
    thigh.scale.set(build, 1, build);
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -L_THIGH;
    hip.add(knee);

    const kneeCap = new THREE.Mesh(geo.kneeCap, skinMat);
    kneeCap.scale.set(0.95, 1.02, 0.88);
    kneeCap.position.set(0, 0.004, 0.015);
    knee.add(kneeCap);

    const shinSkin = new THREE.Mesh(geo.shinSkin, skinMat);
    knee.add(shinSkin);

    const sock = new THREE.Mesh(geo.sockCalf, sockMat);
    sock.position.y = -0.072;
    sock.castShadow = true;
    knee.add(sock);

    const ankle = new THREE.Group();
    ankle.position.y = -L_SHIN;
    knee.add(ankle);

    const boot = buildBoot(cleatMat, soleMat, studMat, laceMat);
    ankle.add(boot);

    return { hip, knee, ankle };
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  // ---- Spine, sculpted torso, 3D collar, neck, sculpted head & hair ----
  const spine = new THREE.Group();
  spine.position.y = 0.07;
  hips.add(spine);

  const torso = new THREE.Mesh(geo.torso, jerseyMat);
  const torsoBaseX = build;
  torso.scale.set(torsoBaseX, 1, build * 0.98);
  torso.position.y = -0.03;
  torso.castShadow = true;
  spine.add(torso);

  // Sculpted 3D ribbed neckline collar
  const collar = new THREE.Mesh(geo.collar, collarMat);
  collar.rotation.x = Math.PI * 0.5 + 0.14;
  collar.scale.set(1.06, 0.96, 1.0);
  collar.position.set(0, 0.476, 0.006);
  spine.add(collar);

  const neck = new THREE.Group();
  neck.position.y = 0.478;
  spine.add(neck);

  const neckMesh = new THREE.Mesh(geo.neck, skinMat);
  neckMesh.position.y = 0.048;
  neckMesh.scale.set(0.96, 1, 1.04);
  neckMesh.castShadow = true;
  neck.add(neckMesh);

  const head = new THREE.Group();
  head.position.set(0, 0.172, 0.008);
  neck.add(head);

  const skull = new THREE.Mesh(geo.head, headMat);
  skull.position.y = 0.015;
  skull.castShadow = true;
  head.add(skull);

  // Detailed sculpted ears at temples
  [-1, 1].forEach((sx) => {
    const earGroup = new THREE.Group();
    earGroup.position.set(sx * 0.091, 0.008, -0.008);
    earGroup.rotation.y = sx * -0.22;
    earGroup.rotation.z = sx * -0.08;

    const outer = new THREE.Mesh(geo.earOuter, skinMat);
    outer.scale.set(0.38, 1.15, 0.72);
    earGroup.add(outer);

    const inner = new THREE.Mesh(geo.earInner, skinMat);
    inner.scale.set(0.35, 0.95, 0.55);
    inner.position.set(sx * 0.004, -0.002, 0.003);
    earGroup.add(inner);

    head.add(earGroup);
  });

  // Layered realistic 3D hairstyle
  const bandColor = kitKey === 'red' ? 0x181b20 : kitKey === 'white' ? 0x1b7dd8 : 0xd9ea2c;
  const hairGroup = buildHairStyle(hairStyleIdx, hairMat, bandColor);
  head.add(hairGroup);

  // ---- Arms (deltoids, cuffs, optional compression sleeve/captain armband, sculpted hands) ----
  const makeArm = (side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.194 * build, 0.41, -0.006);
    spine.add(shoulder);

    const deltoid = new THREE.Mesh(geo.deltoid, sleeveMat);
    deltoid.scale.set(1.02 * build, 0.96, 0.98);
    shoulder.add(deltoid);

    const armMat = isGK || hasLongUndershirt ? undershirtMat : skinMat;
    const upperArm = new THREE.Mesh(geo.upperArm, armMat);
    upperArm.scale.set(build, 1, build);
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const sleeve = new THREE.Mesh(geo.sleeve, sleeveMat);
    sleeve.scale.set(build, 1, build);
    sleeve.castShadow = true;
    shoulder.add(sleeve);

    // Captain armband on left upper arm (side === -1)
    if (isCaptain && side === -1) {
      const band = new THREE.Mesh(geo.armband, captainMat);
      band.position.y = -0.175;
      band.scale.set(build, 1, build);
      shoulder.add(band);
    }

    const elbow = new THREE.Group();
    elbow.position.y = -0.28;
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(geo.forearm, armMat);
    forearm.castShadow = true;
    elbow.add(forearm);

    // Optional athletic wrist tape on right wrist
    if (hasWristTape && side === 1) {
      const tape = new THREE.Mesh(geo.wristTape, tapeMat);
      tape.position.y = -0.232;
      elbow.add(tape);
    }

    const handRig = buildHand(side, isGK, skinMat, gloveMat, strapMat);
    handRig.wrist.position.y = -0.252;
    elbow.add(handRig.wrist);

    return { shoulder, elbow, wrist: handRig.wrist, fingers: handRig.fingers };
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Internal animation state (zero allocations per frame)
  const st = {
    yaw: 0,
    yawRate: 0,
    lastX: x,
    lastZ: z,
    vx: 0,
    vz: 0,
    accel: 0,
    move: 0,
    phase: rnd() * TAU,
    time: rnd() * 10,
    prevKick: 0,
    kickDur: 0.34,
    initialized: false,
    roll: 0,
    scanPhase: rnd() * TAU,
  };

  const idleCrouch = isGK ? 1 : team === 'white' ? 0.35 : 0.22;

  // Active rig handles (seamlessly upgraded to auto-rigged GLB SkinnedMesh once loaded)
  let active = {
    hips,
    spine,
    neck,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    torso,
    isGlb: false,
  };

  const rig = {
    root,
    body,
    hips,
    spine,
    neck,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    team,
    number,
    role,
    homeX: x,
    homeZ: z,
    vx: 0,
    vz: 0,
    kickTimer: 0,
    headerTimer: 0,
    diveTimer: 0,
    diveDir: 0,
    passHoldTimer: 0,

    getHandsWorldPos(outVec) {
      if (active.isMixamo && active.mixamo) {
        const b = active.mixamo.bones;
        const lh = b.mixamorigLeftHand;
        const rh = b.mixamorigRightHand;
        if (lh && rh) {
          this.root.updateMatrixWorld(true);
          const pL = new THREE.Vector3();
          const pR = new THREE.Vector3();
          lh.getWorldPosition(pL);
          rh.getWorldPosition(pR);
          outVec.copy(pL).add(pR).multiplyScalar(0.5);
          // Offset slightly forward along keeper facing so ball rests cleanly in palms (never clips chest/back)
          const fy = this.root.rotation.y;
          outVec.x += Math.sin(fy) * 0.14;
          outVec.z += Math.cos(fy) * 0.14;
          outVec.y = Math.max(0.18, outVec.y);
          return true;
        }
      }
      const fy = this.root.rotation.y;
      outVec.set(
        this.root.position.x + Math.sin(fy) * 0.42,
        1.08,
        this.root.position.z + Math.cos(fy) * 0.42
      );
      return false;
    },

    updateAnimation(rawDt, _speedHint, ballWorldPos = null) {
      const a = active;
      const dt = clamp(rawDt, 1e-4, 0.05);
      const p = this.root.position;

      if (!st.initialized) {
        st.yaw = this.root.rotation.y;
        st.lastX = p.x;
        st.lastZ = p.z;
        st.initialized = true;
      }

      // ---- Velocity measured from real displacement (includes separation pushes) ----
      let rvx = (p.x - st.lastX) / dt;
      let rvz = (p.z - st.lastZ) / dt;
      const teleported = Math.hypot(p.x - st.lastX, p.z - st.lastZ) > 2.5;
      if (teleported) {
        rvx = 0;
        rvz = 0;
        st.vx = 0;
        st.vz = 0;
        st.yaw = this.root.rotation.y;
      }
      st.lastX = p.x;
      st.lastZ = p.z;

      const pvx = st.vx;
      const pvz = st.vz;
      const vk = Math.min(1, dt * 9);
      st.vx += (rvx - st.vx) * vk;
      st.vz += (rvz - st.vz) * vk;
      const speed = Math.hypot(st.vx, st.vz);

      // ---- Smooth, rate-limited turning (AI writes desired facing into root.rotation.y) ----
      const desiredYaw = this.root.rotation.y;
      const diff = wrapAngle(desiredYaw - st.yaw);
      const maxRate = lerp(9.5, 4.6, Math.min(1, speed / 7.5));
      const step = clamp(diff * Math.min(1, dt * 10), -maxRate * dt, maxRate * dt);
      st.yaw = wrapAngle(st.yaw + step);
      this.root.rotation.y = st.yaw;
      st.yawRate += (step / dt - st.yawRate) * Math.min(1, dt * 8);

      const sy = Math.sin(st.yaw);
      const cy = Math.cos(st.yaw);
      const fwd = st.vx * sy + st.vz * cy;
      const side = -st.vx * cy + st.vz * sy;
      const fwdAccel = ((st.vx - pvx) * sy + (st.vz - pvz) * cy) / dt;
      st.accel += (clamp(fwdAccel, -12, 12) - st.accel) * Math.min(1, dt * 5);

      st.move += (clamp(speed / 1.1, 0, 1) - st.move) * Math.min(1, dt * 6);
      const m = st.move;
      const backward = fwd < -0.3 && Math.abs(fwd) >= Math.abs(side);
      const sideW = speed > 0.35 ? smooth01((Math.abs(side) / speed - 0.55) / 0.35) : 0;
      const runW = smooth01((speed - 1.8) / 2.0) * (backward ? 0.35 : 1) * (1 - sideW * 0.6);
      const s = clamp(speed / 8.2, 0, 1);
      const cadence = speed < 0.05
        ? 0
        : lerp(0.95 + speed * 0.32, 1.3 + speed * 0.12, runW);
      st.phase += dt * cadence * TAU * (backward ? -1 : 1);
      st.time += dt;

      // ---- Mixamo Motion-Capture Skeleton Update ----
      if (a.isMixamo && a.mixamo) {
        const mx = a.mixamo;
        const triggeredKick = this.kickTimer > (st.prevKick || 0) + 0.01;
        st.prevKick = this.kickTimer;
        if (this.kickTimer > 0) this.kickTimer = Math.max(0, this.kickTimer - dt);

        const triggeredHeader = this.headerTimer > (st.prevHeader || 0) + 0.01;
        st.prevHeader = this.headerTimer;
        if (this.headerTimer > 0) this.headerTimer = Math.max(0, this.headerTimer - dt);

        const triggeredDive = this.diveTimer > (st.prevDive || 0) + 0.01;
        st.prevDive = this.diveTimer;

        const triggeredTackle = this.tackleTimer > (st.prevTackle || 0) + 0.01;
        st.prevTackle = this.tackleTimer;

        const triggeredJump = this.gkJumpTimer > (st.prevGkJump || 0) + 0.01;
        st.prevGkJump = this.gkJumpTimer;

        const startedHold = Boolean(this.holdingBall) && !st.prevHoldingBall;
        st.prevHoldingBall = Boolean(this.holdingBall);

        const startedThrow = Boolean(this.holdingBallOverhead) && !st.prevThrowIn;
        st.prevThrowIn = Boolean(this.holdingBallOverhead);

        const useMixamoDive = this.diveTimer > 0 && (mx.actions.gk_dive_l || mx.actions.gk_dive_r);
        const useMixamoTackle = this.tackleTimer > 0 && Boolean(mx.actions.tackle);
        const useMixamoBlock = this.gkJumpTimer > 0 && Boolean(mx.actions.gk_block);
        const useMixamoThrow = Boolean(this.holdingBallOverhead) && Boolean(mx.actions.throw_in);

        if (useMixamoDive) {
          const diveName = this.diveDir < 0
            ? (mx.actions.gk_dive_l ? 'gk_dive_l' : 'gk_dive_r')
            : (mx.actions.gk_dive_r ? 'gk_dive_r' : 'gk_dive_l');
          mx.fadeTo(diveName, 0.06, triggeredDive);
          mx.actions[diveName].timeScale = 1.85;
        } else if (useMixamoBlock) {
          mx.fadeTo('gk_block', 0.1, triggeredJump);
          mx.actions.gk_block.timeScale = 1.35;
        } else if (useMixamoTackle) {
          mx.fadeTo('tackle', 0.08, triggeredTackle);
          mx.actions.tackle.timeScale = 1.45;
        } else if (useMixamoThrow) {
          mx.fadeTo('throw_in', 0.12, startedThrow);
          mx.actions.throw_in.timeScale = 1.15;
        } else if (this.holdingBall && (mx.actions.gk_catch || mx.actions.gk_scoop)) {
          const catchName = this.gkCatchStyle === 'scoop' && mx.actions.gk_scoop ? 'gk_scoop' : 'gk_catch';
          mx.fadeTo(catchName, 0.14, startedHold);
          if (mx.actions[catchName]) mx.actions[catchName].timeScale = 1.2;
        } else if (this.headerTimer > 0 && (mx.actions.header || mx.actions.scissor_kick)) {
          const useScissor = Boolean(this.useScissorKick && mx.actions.scissor_kick);
          const airName = useScissor ? 'scissor_kick' : 'header';
          mx.fadeTo(airName, 0.12, triggeredHeader);
          mx.actions[airName].timeScale = useScissor ? 1.35 : 1.4;
        } else if (this.kickTimer > 0 && (mx.actions.kick || mx.actions.pass)) {
          const kName = speed > 3.2 && mx.actions.kick ? 'kick' : 'pass';
          mx.fadeTo(kName, 0.14, triggeredKick);
          mx.actions[kName].timeScale = 1.35;
        } else if (this.celebrationMode > 0 && (mx.actions.victory || mx.actions.cheering)) {
          const cName = (this.celebrationMode % 2 === 1 && mx.actions.victory) ? 'victory' : 'cheering';
          mx.fadeTo(cName, 0.25, false);
          mx.actions[cName].timeScale = 1.0;
        } else if (isGK && Math.abs(side) > 0.55 && speed < 5.0 && mx.actions.gk_sidestep) {
          mx.fadeTo('gk_sidestep', 0.16, false);
          mx.actions.gk_sidestep.timeScale = clamp(speed / 2.2, 0.75, 1.45);
        } else {
          // Smooth locomotion state machine with hysteresis so stride never flickers between walk/jog/run
          const cur = mx.getActiveName();
          const wantRun = cur === 'run' ? speed >= 4.2 : speed >= 4.9;
          const wantJog = cur === 'jog' ? speed >= 1.7 : speed >= 2.2;
          const wantWalk = cur === 'walk' ? speed >= 0.3 : speed >= 0.55;

          if (wantRun && mx.actions.run) {
            mx.fadeTo('run', 0.24, false);
            mx.actions.run.timeScale = clamp(speed / 6.3, 0.82, 1.48);
          } else if (wantJog && mx.actions.jog) {
            mx.fadeTo('jog', 0.26, false);
            mx.actions.jog.timeScale = clamp(speed / 3.4, 0.72, 1.28);
          } else if (wantWalk && mx.actions.walk) {
            mx.fadeTo('walk', 0.26, false);
            mx.actions.walk.timeScale = clamp(speed / 1.55, 0.68, 1.3);
          } else if (this.inWall && mx.actions.standing) {
            mx.fadeTo('standing', 0.24, false);
            mx.actions.standing.timeScale = 1.0;
          } else {
            const idleName = mx.preferredIdle || (isGK ? 'gk_ready' : 'standing');
            mx.fadeTo(idleName, 0.30, false);
            if (mx.actions[idleName]) mx.actions[idleName].timeScale = 1.0;
          }
        }

        mx.mixer.update(dt);

        // Post-mixer procedural bone overrides for natural football fluidity
        const b = mx.bones;
        const lArm = b.mixamorigLeftArm;
        const rArm = b.mixamorigRightArm;
        const lFore = b.mixamorigLeftForeArm;
        const rFore = b.mixamorigRightForeArm;
        const neck = b.mixamorigNeck;
        const headBone = b.mixamorigHead;
        const spine1 = b.mixamorigSpine1;

        // Smooth ball tracking across neck + head so players look naturally toward the ball
        if (ballWorldPos && !useMixamoDive && !useMixamoTackle) {
          const toBall = Math.atan2(ballWorldPos.x - p.x, ballWorldPos.z - p.z);
          const rel = clamp(wrapAngle(toBall - st.yaw), -0.9, 0.9);
          st.headLook = lerp(st.headLook || 0, rel, Math.min(1, dt * 7));
          if (neck) neck.rotation.y += st.headLook * 0.28;
          if (headBone) headBone.rotation.y += st.headLook * 0.34;
        }
        // Subtle torso twist into turns so directional changes feel fluid, not rigid
        if (spine1 && !useMixamoDive && !useMixamoTackle) {
          const twist = clamp(st.yawRate * 0.08, -0.22, 0.22);
          spine1.rotation.y += twist;
        }

        if (this.holdingBall && !(mx.actions.gk_catch || mx.actions.gk_scoop) && lArm && rArm && lFore && rFore) {
          lArm.rotation.set(0.65, 0.25, 0.55);
          rArm.rotation.set(0.65, -0.25, -0.55);
          lFore.rotation.set(0, 1.15, 0);
          rFore.rotation.set(0, -1.15, 0);
        } else if (this.holdingBallOverhead && !useMixamoThrow && lArm && rArm && lFore && rFore) {
          lArm.rotation.set(-0.35, 0, -1.35);
          rArm.rotation.set(-0.35, 0, 1.35);
          lFore.rotation.set(0, 0.45, 0);
          rFore.rotation.set(0, -0.45, 0);
        } else if (this.refSignalTimer > 0) {
          this.refSignalTimer = Math.max(0, this.refSignalTimer - dt);
          if (rArm && rFore) {
            rArm.rotation.set(0, 0, 1.25);
            rFore.rotation.set(0, -0.15, 0);
          }
        }

        if (this.gkJumpTimer > 0) {
          this.gkJumpTimer = Math.max(0, this.gkJumpTimer - dt);
          const arc = Math.sin(clamp(1 - this.gkJumpTimer / 0.58, 0, 1) * Math.PI);
          body.position.y = arc * (useMixamoBlock ? 0.35 : 0.68);
          if (!useMixamoBlock && lArm && rArm) {
            lArm.rotation.set(0, 0, -1.4 * arc);
            rArm.rotation.set(0, 0, 1.4 * arc);
          }
          return;
        }

        if (this.diveTimer > 0) {
          this.diveTimer = Math.max(0, this.diveTimer - dt);
          const amt = Math.sin((1 - this.diveTimer / 0.65) * Math.PI);
          if (useMixamoDive) {
            // Let the real Mixamo diving save clip animate the body; only shift laterally toward the shot
            body.rotation.z = lerp(body.rotation.z, 0, Math.min(1, dt * 10));
            body.position.x = -this.diveDir * 0.72 * amt;
            body.position.y = 0.08 * amt;
          } else {
            body.rotation.z = this.diveDir * 1.35 * amt;
            body.position.x = -this.diveDir * 0.85 * amt;
            body.position.y = 0.25 * amt;
            if (lArm && rArm) {
              lArm.rotation.set(0, 0, -1.35 * amt);
              rArm.rotation.set(0, 0, 1.35 * amt);
            }
          }
          return;
        }

        if (this.tackleTimer > 0) {
          this.tackleTimer = Math.max(0, this.tackleTimer - dt);
          if (!useMixamoTackle) {
            const tt = Math.sin((this.tackleTimer / 0.52) * Math.PI);
            body.rotation.x = -0.78 * tt;
            body.position.y = -0.35 * tt;
          }
          return;
        }

        const targetRoll = clamp(-st.yawRate * speed * 0.026, -0.26, 0.26);
        const targetLean = clamp(speed * 0.011 + st.accel * 0.008, -0.04, 0.11);
        st.roll += (targetRoll - st.roll) * Math.min(1, dt * 7);
        body.rotation.x = lerp(body.rotation.x, targetLean, Math.min(1, dt * 8));
        body.rotation.z = st.roll;
        body.position.x = lerp(body.position.x, 0, Math.min(1, dt * 8));
        body.position.y = lerp(body.position.y, 0, Math.min(1, dt * 8));
        return;
      }

      const phiL = st.phase;
      const phiR = st.phase + Math.PI;

      // ---- Idle stance (athletic crouch, weight shifting, natural breathing) ----
      const weightShift = Math.sin(st.time * 0.75) * (1 - m);
      const breath = Math.sin(st.time * (2.1 + speed * 0.32));
      const idleHip = 0.05 + 0.42 * idleCrouch;
      const idleKnee = 0.1 + 0.82 * idleCrouch;

      const gaitLeg = (phi) => {
        const sn = Math.sin(phi);
        const cs = Math.cos(phi);
        const wHip = 0.04 + 0.34 * sn;
        const wKnee = 0.08
          + 0.95 * Math.pow(Math.max(0, Math.cos(phi + 0.5)), 2)
          + 0.18 * Math.pow(Math.max(0, Math.cos(phi - 2.0)), 4);
        const wAnk = 0.28 * Math.pow(Math.max(0, -Math.sin(phi - 0.25)), 3)
          - 0.08 * Math.max(0, cs)
          - 0.15 * Math.pow(Math.max(0, -cs), 2);

        const rHip = 0.12 * s + (0.32 + 0.45 * s) * sn;
        const rKnee = 0.25
          + (0.85 + 1.05 * s) * Math.pow(Math.max(0, Math.cos(phi + 0.35)), 1.6)
          + 0.42 * Math.pow(Math.max(0, -cs), 2);
        const rAnk = 0.42 * Math.pow(Math.max(0, -Math.sin(phi - 0.25)), 2)
          - 0.18 * Math.max(0, Math.cos(phi + 0.2))
          - 0.45 * Math.pow(Math.max(0, -cs), 2);

        const sag = 1 - sideW * 0.65;
        return [
          lerp(wHip, rHip, runW) * sag,
          lerp(wKnee, rKnee, runW) * (1 - sideW * 0.3) + sideW * 0.25,
          lerp(wAnk, rAnk, runW) * sag,
        ];
      };

      const blendLeg = (phi, shiftSign) => {
        const g = gaitLeg(phi);
        const iKnee = idleKnee + 0.06 * weightShift * shiftSign;
        const iHip = idleHip + 0.02 * weightShift * shiftSign;
        const iAnk = iHip - iKnee; // keeps the sole flat on the turf
        return [lerp(iHip, g[0], m), lerp(iKnee, g[1], m), lerp(iAnk, g[2], m)];
      };

      let lPose = blendLeg(phiL, 1);
      let rPose = blendLeg(phiR, -1);

      // Side-shuffle: legs alternately open and close
      let lAbd = -0.18 * sideW * m * (0.5 + 0.5 * Math.sin(phiL));
      let rAbd = 0.18 * sideW * m * (0.5 + 0.5 * Math.sin(phiR));
      lAbd -= 0.05 * idleCrouch * (1 - m);
      rAbd += 0.05 * idleCrouch * (1 - m);

      // ---- Arms & articulated wrists/fingers ----
      const armAmp = lerp(0.3, 0.55 + 0.45 * s, runW) * m * (1 - sideW * 0.6);
      let armL = -armAmp * Math.sin(phiL);
      let armR = -armAmp * Math.sin(phiR);
      const elbowBase = lerp(0.16, lerp(1.0, 1.55, s), runW * m) + 0.12 * (1 - m);
      let elbowL = elbowBase + 0.35 * runW * m * Math.max(0, armL);
      let elbowR = elbowBase + 0.35 * runW * m * Math.max(0, armR);
      let abdL = 0.1 + 0.1 * s * runW + sideW * 0.3 * m + breath * 0.015 * (1 - m);
      let abdR = abdL;

      // Goalkeeper ready position: hands out in front at waist height
      if (isGK) {
        const ready = 1 - m * 0.6;
        armL = lerp(armL, 0.55, ready);
        armR = lerp(armR, 0.55, ready);
        elbowL = lerp(elbowL, 1.0, ready);
        elbowR = lerp(elbowR, 1.0, ready);
        abdL = lerp(abdL, 0.42, ready);
        abdR = lerp(abdR, 0.42, ready);
      }

      // ---- Torso ----
      let spineLean = 0.04
        + (0.08 + 0.16 * s) * runW * m
        + clamp(st.accel * 0.022, -0.08, 0.14)
        - (backward ? 0.1 * m : 0)
        + idleCrouch * 0.2 * (1 - m * 0.5);
      let pelvisTwist = (0.14 * s * runW + 0.06 * (1 - runW)) * m * Math.sin(phiL);
      let spineTwist = -1.6 * pelvisTwist;

      // Physical two-hand ball cradle (GK catch/hold & throw-in overhead hold)
      let elbowYawL = 0;
      let elbowYawR = 0;
      if (this.holdingBall) {
        armL = 0.54;
        armR = 0.54;
        elbowL = 1.42;
        elbowR = 1.42;
        abdL = -0.16;
        abdR = -0.16;
        elbowYawL = 0.48;
        elbowYawR = -0.48;
      } else if (this.holdingBallOverhead) {
        armL = 2.72;
        armR = 2.72;
        elbowL = 0.52;
        elbowR = 0.52;
        abdL = -0.1;
        abdR = -0.1;
        elbowYawL = 0.28;
        elbowYawR = -0.28;
      } else if (this.gkJumpTimer > 0) {
        // Goalkeeper vertical high-claim jump reaching up for long crosses!
        this.gkJumpTimer = Math.max(0, this.gkJumpTimer - dt);
        const arc = Math.sin(clamp(1 - this.gkJumpTimer / 0.58, 0, 1) * Math.PI);
        armL = 2.85 * arc;
        armR = 2.85 * arc;
        abdL = 0.14;
        abdR = 0.14;
        elbowL = 0.22;
        elbowR = 0.22;
        rPose = [0.65 * arc, 1.25 * arc, 0.35];
        lPose = [-0.15 * arc, 0.25 * arc, 0.2];
        body.position.y = arc * 0.68;
      } else if (this.refSignalTimer > 0) {
        // Referee raises right arm cleanly to signal offside or free kick!
        this.refSignalTimer = Math.max(0, this.refSignalTimer - dt);
        armR = 2.65;
        abdR = 0.22;
        elbowR = 0.18;
      } else if (this.tackleTimer > 0) {
        // Low athletic slide / lunge tackle pose!
        this.tackleTimer = Math.max(0, this.tackleTimer - dt);
        const tt = Math.sin((this.tackleTimer / 0.42) * Math.PI);
        rPose = [1.28 * tt, 0.15, 0.35];
        lPose = [0.35 * tt, 1.55 * tt, 0.3];
        spineLean = lerp(spineLean, -0.42, tt);
        armL = -0.35 * tt;
        armR = 0.45 * tt;
        abdL = 0.75 * tt;
        abdR = 0.65 * tt;
      } else if (this.celebrationMode > 0) {
        // 4 distinct random goal celebrations for AI players!
        const pulse = Math.sin(st.time * 9.5);
        if (this.celebrationMode === 1) {
          // Grounded knee slide: knees glide right along the turf, shins trail back, arms wide
          lPose = [0.18, 1.68, 0.55];
          rPose = [0.18, 1.68, 0.55];
          spineLean = -0.22;
          armL = 1.65;
          armR = 1.65;
          abdL = 0.85;
          abdR = 0.85;
          elbowL = 0.25;
          elbowR = 0.25;
        } else if (this.celebrationMode === 2) {
          // Fist pump / jump celebration
          armL = 2.65 + pulse * 0.25;
          armR = 2.65 - pulse * 0.25;
          abdL = 0.35;
          abdR = 0.35;
          elbowL = 0.45;
          elbowR = 0.45;
        } else if (this.celebrationMode === 3) {
          // Airplane run: arms outstretched horizontally
          armL = 0.15;
          armR = 0.15;
          abdL = 1.42;
          abdR = 1.42;
          elbowL = 0.12;
          elbowR = 0.12;
        } else {
          // Crowd salute: right arm raised high waving
          armR = 2.85 + pulse * 0.18;
          abdR = 0.3;
          elbowR = 0.35;
          armL = 0.45;
          abdL = 0.45;
        }
      }

      // ---- Kick override ----
      if (this.kickTimer > st.prevKick + 0.01) st.kickDur = Math.max(0.2, this.kickTimer);
      if (this.kickTimer > 0) {
        this.kickTimer = Math.max(0, this.kickTimer - dt);
        const t = 1 - this.kickTimer / st.kickDur;
        const mix = clamp(Math.min(t / 0.08, (1 - t) / 0.12), 0, 1);
        const kp = samplePose(KICK_KEYS, t);
        rPose = [lerp(rPose[0], kp[0], mix), lerp(rPose[1], kp[1], mix), lerp(rPose[2], kp[2], mix)];
        const plantAnk = 0.25 - 0.42;
        lPose = [lerp(lPose[0], 0.25, mix), lerp(lPose[1], 0.42, mix), lerp(lPose[2], plantAnk, mix)];
        rAbd *= 1 - mix;
        abdL = lerp(abdL, 0.95, mix);
        armL = lerp(armL, 0.45, mix);
        armR = lerp(armR, -0.55, mix);
        elbowL = lerp(elbowL, 0.5, mix);
        elbowR = lerp(elbowR, 0.6, mix);
        const strike = Math.sin(clamp((t - 0.25) / 0.5, 0, 1) * Math.PI);
        spineLean = lerp(spineLean, -0.08 + 0.12 * (1 - strike), mix);
        spineTwist = lerp(spineTwist, -0.35 * strike, mix);
        pelvisTwist = lerp(pelvisTwist, 0.25 * strike, mix);
      }
      st.prevKick = this.kickTimer;

      // ---- Apply leg joints ----
      a.leftLeg.hip.rotation.set(-lPose[0], 0, lAbd);
      a.leftLeg.knee.rotation.x = lPose[1];
      a.leftLeg.ankle.rotation.x = lPose[2];
      a.rightLeg.hip.rotation.set(-rPose[0], 0, rAbd);
      a.rightLeg.knee.rotation.x = rPose[1];
      a.rightLeg.ankle.rotation.x = rPose[2];

      // ---- Foot-planted grounding: lowest sole always touches the turf ----
      const lT = a.isGlb ? GLB_L_THIGH : L_THIGH;
      const lS = a.isGlb ? GLB_L_SHIN : L_SHIN;
      const sD = a.isGlb ? GLB_SOLE_DEPTH : SOLE_DEPTH;
      const hD = a.isGlb ? GLB_HIP_DROP : HIP_DROP;
      const lowL = legLowestY(lPose[0], lPose[1], lPose[2], lAbd, lT, lS, sD);
      const lowR = legLowestY(rPose[0], rPose[1], rPose[2], rAbd, lT, lS, sD);
      const flight = 0.028 * runW * s * m * Math.max(0, Math.sin(2 * phiL + 1.3));
      if (this.celebrationMode === 1) {
        // Plant knees directly on the turf during knee-slide celebration (never floating)
        a.hips.position.y = lT * Math.cos(0.18) + 0.05;
      } else {
        a.hips.position.y = -Math.min(lowL, lowR) + hD + flight;
      }
      a.hips.position.x = 0.022 * m * (1 - runW) * Math.sin(phiL) + 0.018 * weightShift;
      a.hips.rotation.y = pelvisTwist;
      a.hips.rotation.z = 0.035 * m * (1 - runW) * Math.cos(phiL);

      a.spine.rotation.x = spineLean;
      a.spine.rotation.y = spineTwist;
      a.spine.rotation.z = -a.hips.rotation.z * 0.8;
      if (a.torso) {
        a.torso.scale.x = torsoBaseX * (1 + 0.014 * breath);
        a.torso.scale.z = build * 0.98 * (1 + 0.016 * breath);
      } else {
        a.spine.scale.set(1 + 0.01 * breath, 1, 1 + 0.012 * breath);
      }

      const armRestOff = a.isGlb ? GLB_ARM_REST_ABD : 0;
      a.leftArm.shoulder.rotation.set(-armL, 0, -(abdL - armRestOff));
      a.rightArm.shoulder.rotation.set(-armR, 0, abdR - armRestOff);
      a.leftArm.elbow.rotation.set(-elbowL, elbowYawL, 0);
      a.rightArm.elbow.rotation.set(-elbowR, elbowYawR, 0);

      // Natural finger curl: relaxed open when jogging/idle, driving sprint curl when sprinting
      if (!isGK && a.leftArm.fingers && a.rightArm.fingers) {
        const curl = lerp(0.28, 0.78, runW * s);
        a.leftArm.fingers.rotation.z = curl;
        a.rightArm.fingers.rotation.z = -curl;
      }

      // ---- Head tracks the ball with subtle natural scan & stabilizes against torso lean ----
      if (ballWorldPos) {
        const toBall = Math.atan2(ballWorldPos.x - p.x, ballWorldPos.z - p.z);
        const rel = wrapAngle(toBall - st.yaw - pelvisTwist - spineTwist);
        const microScan = Math.sin(st.time * 0.9 + st.scanPhase) * 0.06 * (1 - runW);
        a.neck.rotation.y = lerp(a.neck.rotation.y, clamp(rel + microScan, -1.15, 1.15), Math.min(1, dt * 6));
        const d = Math.hypot(ballWorldPos.x - p.x, ballWorldPos.z - p.z);
        const pitch = clamp(Math.atan2(1.6 * heightScale - ballWorldPos.y, Math.max(0.6, d)), -0.25, 0.7);
        a.neck.rotation.x = lerp(a.neck.rotation.x, pitch * 0.85 - spineLean * 0.75, Math.min(1, dt * 6));
      } else {
        // Gentle match awareness look-around on title/pause screen
        a.neck.rotation.y = Math.sin(st.time * 0.65 + st.scanPhase) * 0.24;
        a.neck.rotation.x = -spineLean * 0.6 + Math.sin(st.time * 0.45 + st.scanPhase) * 0.06;
      }

      // ---- Body roll: lean into turns ----
      const targetRoll = clamp(-st.yawRate * speed * 0.03, -0.3, 0.3);
      st.roll += (targetRoll - st.roll) * Math.min(1, dt * 7);

      // ---- Aerial Header Leap & Forehead Snap Animation ----
      if (this.headerTimer > 0) {
        this.headerTimer = Math.max(0, this.headerTimer - dt);
        const t = 1 - this.headerTimer / 0.54;
        const arc = Math.sin(clamp(t, 0, 1) * Math.PI);
        const windUp = Math.sin(clamp(t / 0.42, 0, 1) * Math.PI);
        const snap = Math.sin(clamp((t - 0.34) / 0.42, 0, 1) * Math.PI);

        body.position.y = arc * 0.68;
        body.rotation.z = st.roll * (1 - arc);

        // Athletic mid-air knee tuck
        a.leftLeg.hip.rotation.x = lerp(a.leftLeg.hip.rotation.x, -0.25, arc);
        a.rightLeg.hip.rotation.x = lerp(a.rightLeg.hip.rotation.x, -0.35, arc);
        a.leftLeg.knee.rotation.x = lerp(a.leftLeg.knee.rotation.x, 0.62, arc);
        a.rightLeg.knee.rotation.x = lerp(a.rightLeg.knee.rotation.x, 0.72, arc);

        // Arms out wide for aerial balance
        const headAbd = Math.max(0, 0.78 * arc - armRestOff * 0.7);
        a.leftArm.shoulder.rotation.set(-0.25 * arc, 0, -headAbd);
        a.rightArm.shoulder.rotation.set(-0.25 * arc, 0, headAbd);
        a.leftArm.elbow.rotation.x = -0.65 * arc;
        a.rightArm.elbow.rotation.x = -0.65 * arc;

        // Arch torso/neck back on rise, snap forehead forward on impact
        a.spine.rotation.x = -0.28 * windUp + 0.44 * snap;
        a.neck.rotation.x = -0.36 * windUp + 0.56 * snap;
        return;
      }

      // ---- Goalkeeper dive (overrides body placement) ----
      if (this.diveTimer > 0) {
        this.diveTimer = Math.max(0, this.diveTimer - dt);
        const t = 1 - this.diveTimer / 0.65;
        const amt = Math.sin(t * Math.PI);
        body.rotation.z = this.diveDir * 1.35 * amt;
        body.position.x = -this.diveDir * 0.9 * amt;
        body.position.y = 0.28 * amt;
        const diveAbd = 0.25 * amt - armRestOff * 0.5;
        a.leftArm.shoulder.rotation.set(-2.85 * amt - armL * (1 - amt), 0, -diveAbd);
        a.rightArm.shoulder.rotation.set(-2.85 * amt - armR * (1 - amt), 0, diveAbd);
        a.leftArm.elbow.rotation.x = -0.12;
        a.rightArm.elbow.rotation.x = -0.12;
        a.leftLeg.hip.rotation.x = -0.15 * amt;
        a.rightLeg.hip.rotation.x = -0.55 * amt;
        a.leftLeg.knee.rotation.x = 0.2;
        a.rightLeg.knee.rotation.x = 0.9 * amt;
        a.spine.rotation.x = 0.05;
        return;
      }

      body.rotation.z = st.roll;
      body.position.x = lerp(body.position.x, 0, Math.min(1, dt * 8));
      body.position.y = lerp(body.position.y, 0, Math.min(1, dt * 8));
    },
  };

  const attachGlb = (asset) => {
    if (!asset || active.isMixamo) return;
    const inst = createMixamoPlayerInstance(asset, { team, isGK, number });
    body.scale.set(1, 1, 1);
    body.remove(hips);
    body.add(inst.container);
    active = {
      mixamo: inst,
      isMixamo: true,
    };
  };

  const readyAsset = getLoadedGlbPlayerAsset();
  if (readyAsset) {
    attachGlb(readyAsset);
  } else {
    loadGlbPlayerAsset().then(attachGlb).catch(() => {});
  }

  return rig;
}

/**
 * First-person world-grounded legs & cleats: invisible when looking ahead,
 * naturally visible on the turf beneath you when looking down!
 */
export function createFirstPersonLimbs(scene) {
  const root = new THREE.Group();

  const shortsMat = new THREE.MeshStandardMaterial({ color: 0x181a1e, roughness: 0.78 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc99672, roughness: 0.6 });
  const sockMat = new THREE.MeshStandardMaterial({ color: 0xf2f4f2, roughness: 0.84 });
  const cleatMat = new THREE.MeshStandardMaterial({ color: 0xe63522, roughness: 0.4, metalness: 0.1 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0xf2f4f6, roughness: 0.55 });

  const makeLeg = (side) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.115, 0.88, 0);
    root.add(hip);

    const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.088, 0.24, 12), shortsMat);
    shorts.position.y = -0.11;
    hip.add(shorts);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.064, 0.42, 12), skinMat);
    thigh.position.y = -0.21;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.42;
    hip.add(knee);

    const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 8), skinMat);
    knee.add(kneeCap);

    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.044, 0.38, 12), sockMat);
    sock.position.y = -0.2;
    knee.add(sock);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.072, 0.25), cleatMat);
    boot.position.set(0, -0.415, 0.06);
    knee.add(boot);

    const toe = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), cleatMat);
    toe.scale.set(0.96, 0.68, 1.25);
    toe.position.set(0, -0.422, 0.175);
    knee.add(toe);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.108, 0.015, 0.27), soleMat);
    sole.position.set(0, -0.455, 0.07);
    knee.add(sole);

    return { hip, knee };
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  scene.add(root);

  let kickAnim = 0;

  return {
    root,
    setKitColors(shortsHex, sockHex) {
      shortsMat.color.setHex(shortsHex);
      sockMat.color.set(sockHex);
    },
    triggerKick() {
      kickAnim = 1.0;
    },
    update(dt, phase, speedNorm, pos, yaw, jumpY = 0) {
      // Positioned cleanly so looking down shows knees, white socks, and cleats without cut-off thighs
      const backX = Math.sin(yaw) * 0.06;
      const backZ = Math.cos(yaw) * 0.06;
      root.position.set(pos.x + backX, jumpY, pos.z + backZ);
      root.rotation.y = yaw + Math.PI;

      const stride = Math.sin(phase) * speedNorm * 0.65;
      leftLeg.hip.rotation.x = stride;
      leftLeg.knee.rotation.x = Math.max(0.05, -stride * 0.9 + speedNorm * 0.14);

      if (kickAnim > 0) {
        kickAnim = Math.max(0, kickAnim - dt * 3.8);
        const t = 1 - kickAnim;
        const swing = t < 0.35 ? (t / 0.35) * 0.55 : 0.55 - ((t - 0.35) / 0.65) * 1.45;
        rightLeg.hip.rotation.x = swing;
        rightLeg.knee.rotation.x = Math.max(0.05, swing * 0.75);
      } else {
        rightLeg.hip.rotation.x = -stride;
        rightLeg.knee.rotation.x = Math.max(0.05, stride * 0.9 + speedNorm * 0.14);
      }
    },
  };
}
