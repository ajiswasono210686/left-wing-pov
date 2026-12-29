import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { getKitColor, getKitPattern } from './kits.js';

const MIXAMO_BASE_URL = '/mixamo/player.fbx';
const MIXAMO_ANIM_URLS = {
  idle: '/mixamo/idle.fbx',
  gk_idle: '/mixamo/gk_idle.fbx',
  standing: '/mixamo/standing.fbx',
  walk: '/mixamo/walk.fbx',
  jog: '/mixamo/jog.fbx',
  run: '/mixamo/run.fbx',
  pass: '/mixamo/pass.fbx',
  kick: '/mixamo/kick.fbx',
  header: '/mixamo/header.fbx',
  victory: '/mixamo/victory.fbx',
  cheering: '/mixamo/cheering.fbx',
  gk_catch: '/mixamo/gk_catch.fbx',
  gk_scoop: '/mixamo/gk_scoop.fbx',
};

const clamp = THREE.MathUtils.clamp;
const smoothstep = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

// Kept exported for procedural fallback compatibility in players.js
export const GLB_L_THIGH = 0.42;
export const GLB_L_SHIN = 0.37;
export const GLB_SOLE_DEPTH = 0.09;
export const GLB_HIP_DROP = 0.04;
export const GLB_ARM_REST_ABD = 0.24;

const SKIN_TINTS = [
  [1.06, 1.02, 0.98], // Fair
  [0.98, 0.90, 0.80], // Olive
  [0.92, 0.78, 0.64], // Warm tan
  [0.80, 0.62, 0.46], // Bronze
  [0.62, 0.44, 0.32], // Rich brown
  [0.44, 0.30, 0.22], // Deep espresso
];

const HAIR_TINTS = [
  [0.10, 0.10, 0.12], // Jet black
  [0.24, 0.17, 0.12], // Dark espresso
  [0.44, 0.28, 0.17], // Chestnut brown
  [0.62, 0.46, 0.28], // Light brown
  [0.84, 0.72, 0.44], // Sandy blonde
  [0.90, 0.88, 0.82], // Platinum blonde
];

const BOOT_TINTS = [
  [0.90, 0.18, 0.14], // Crimson speed
  [0.14, 0.46, 0.94], // Electric cobalt
  [0.86, 0.92, 0.14], // Volt neon
  [0.94, 0.96, 0.98], // Pure white
  [0.96, 0.44, 0.10], // Solar orange
  [0.12, 0.78, 0.54], // Emerald mint
  [0.56, 0.22, 0.88], // Royal purple
  [0.15, 0.16, 0.19], // Stealth blackout
];

// 22 distinct character profiles (10 Red teammates + 11 White opponents + 1 Referee)
const CHARACTER_PROFILES = [
  { skin: 2, hair: 0, boot: 0, beard: 0.0,  hairStyle: 0, h: 1.00, w: 1.00, d: 1.00, tape: 1 },
  { skin: 3, hair: 1, boot: 1, beard: 0.45, hairStyle: 1, h: 0.97, w: 0.96, d: 0.98, tape: 0 },
  { skin: 0, hair: 4, boot: 2, beard: 0.0,  hairStyle: 3, h: 0.95, w: 0.94, d: 0.95, tape: 2 },
  { skin: 4, hair: 0, boot: 3, beard: 0.85, hairStyle: 2, h: 1.03, w: 1.05, d: 1.03, tape: 0 },
  { skin: 1, hair: 2, boot: 4, beard: 0.45, hairStyle: 4, h: 1.01, w: 1.02, d: 1.00, tape: 1 },
  { skin: 5, hair: 0, boot: 5, beard: 0.0,  hairStyle: 5, h: 0.96, w: 0.98, d: 0.97, tape: 0 },
  { skin: 2, hair: 3, boot: 6, beard: 0.85, hairStyle: 1, h: 1.04, w: 1.06, d: 1.04, tape: 2 },
  { skin: 0, hair: 5, boot: 7, beard: 0.0,  hairStyle: 0, h: 1.02, w: 1.03, d: 1.02, tape: 0 },
  { skin: 3, hair: 1, boot: 2, beard: 0.45, hairStyle: 3, h: 0.98, w: 0.95, d: 0.96, tape: 1 },
  { skin: 1, hair: 0, boot: 1, beard: 0.85, hairStyle: 5, h: 1.06, w: 1.05, d: 1.04, tape: 0 }, // Red GK
  { skin: 0, hair: 2, boot: 2, beard: 0.45, hairStyle: 1, h: 1.07, w: 1.06, d: 1.05, tape: 0 }, // White GK
  { skin: 4, hair: 0, boot: 4, beard: 0.0,  hairStyle: 2, h: 0.99, w: 1.00, d: 0.99, tape: 1 },
  { skin: 1, hair: 3, boot: 0, beard: 0.85, hairStyle: 4, h: 1.03, w: 1.06, d: 1.03, tape: 0 },
  { skin: 5, hair: 0, boot: 3, beard: 0.45, hairStyle: 0, h: 1.04, w: 1.05, d: 1.04, tape: 2 },
  { skin: 2, hair: 4, boot: 5, beard: 0.0,  hairStyle: 3, h: 0.96, w: 0.95, d: 0.96, tape: 0 },
  { skin: 0, hair: 1, boot: 6, beard: 0.45, hairStyle: 5, h: 1.01, w: 1.02, d: 1.00, tape: 1 },
  { skin: 3, hair: 0, boot: 1, beard: 0.85, hairStyle: 1, h: 0.98, w: 1.01, d: 0.99, tape: 0 },
  { skin: 4, hair: 5, boot: 2, beard: 0.0,  hairStyle: 2, h: 0.94, w: 0.93, d: 0.94, tape: 2 },
  { skin: 1, hair: 2, boot: 4, beard: 0.45, hairStyle: 0, h: 0.97, w: 0.96, d: 0.97, tape: 1 },
  { skin: 2, hair: 3, boot: 0, beard: 0.85, hairStyle: 4, h: 1.00, w: 0.99, d: 0.98, tape: 0 },
  { skin: 5, hair: 0, boot: 5, beard: 0.45, hairStyle: 3, h: 1.02, w: 1.03, d: 1.02, tape: 1 },
  { skin: 1, hair: 1, boot: 7, beard: 0.45, hairStyle: 0, h: 1.00, w: 0.99, d: 0.99, tape: 0 }, // Referee
];

let _assetPromise = null;
let _cachedAsset = null;
let _nextCharIndex = 0;
const _pendingTeamKits = {
  red: { colorId: 'red', patternId: 'solid' },
  white: { colorId: 'white', patternId: 'solid' },
};

/**
 * Waits for an FBX-embedded texture image to finish decoding, then extracts a verified
 * 1024x1024 Uint8ClampedArray once (4x lighter than 2048x2048, immune to GPU canvas eviction).
 */
async function extractBaseDiffusePixels(sourceTex) {
  if (!sourceTex) return null;

  // Wait up to 2.5s if TextureLoader hasn't assigned sourceTex.image yet
  let img = sourceTex.image;
  if (!img) {
    for (let attempt = 0; attempt < 125; attempt++) {
      await new Promise((r) => setTimeout(r, 20));
      img = sourceTex.image;
      if (img) break;
    }
  }
  if (!img) return null;

  try {
    if (typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement) {
      if (!img.complete) {
        await new Promise((resolve) => {
          img.addEventListener('load', resolve, { once: true });
          img.addEventListener('error', resolve, { once: true });
        });
      }
      if (typeof img.decode === 'function') {
        await img.decode().catch(() => {});
      }
    }
  } catch {
    // Continue and attempt canvas read
  }

  const srcW = img.width || img.naturalWidth || 0;
  const srcH = img.height || img.naturalHeight || 0;
  if (srcW <= 0 || srcH <= 0) return null;

  const w = Math.min(1024, srcW);
  const h = Math.min(1024, srcH);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  try {
    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    let nonZero = 0;
    for (let i = 0; i < d.length; i += 64) {
      if (d[i] > 10 || d[i + 1] > 10 || d[i + 2] > 10) {
        nonZero++;
        if (nonZero > 40) break;
      }
    }
    canvas.width = 0;
    canvas.height = 0;
    if (nonZero <= 40) return null;
    return { width: w, height: h, data: new Uint8ClampedArray(d) };
  } catch {
    return null;
  }
}

/**
 * Generates a recolored THREE.DataTexture directly from the cached RGBA buffer.
 * Bypasses HTML <canvas> GPU backing stores so Chrome/ANGLE can never evict a kit texture to black.
 */
function buildKitDiffuseTexture(sourceTex, basePixels, kitVariant, customRgb = null) {
  if (!basePixels) return sourceTex;
  if (kitVariant === 'red' && !customRgb) return sourceTex;

  const { width: w, height: h, data: srcData } = basePixels;
  const d = new Uint8Array(srcData);

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];

    const maxGB = g > b ? g : b;
    const redExcess = r - maxGB;
    const redRatio = r / (maxGB + 12);

    // Detect red jersey / sock fabric pixels cleanly without touching peach skin
    if (r > 72 && redExcess > 36 && redRatio > 1.48) {
      const strength = clamp((redExcess - 36) / 48, 0, 1);
      const shade = clamp((r * 0.72 + g * 0.2 + b * 0.08) / 215, 0.28, 1.08);

      let tr, tg, tb;
      if (customRgb) {
        tr = Math.min(255, shade * customRgb[0] + 10);
        tg = Math.min(255, shade * customRgb[1] + 10);
        tb = Math.min(255, shade * customRgb[2] + 10);
      } else if (kitVariant === 'white') {
        tr = Math.min(252, shade * 238 + 10);
        tg = Math.min(254, shade * 242 + 11);
        tb = Math.min(255, shade * 248 + 12);
      } else if (kitVariant === 'gk_white') {
        tr = Math.min(255, shade * 188 + 14);
        tg = Math.min(255, shade * 224 + 12);
        tb = Math.min(255, shade * 38 + 8);
      } else if (kitVariant === 'ref') {
        tr = Math.min(255, shade * 238 + 14);
        tg = Math.min(255, shade * 204 + 10);
        tb = Math.min(255, shade * 22 + 6);
      } else {
        tr = Math.min(255, shade * 24 + 8);
        tg = Math.min(255, shade * 176 + 16);
        tb = Math.min(255, shade * 162 + 16);
      }

      d[i] = Math.round(r + (tr - r) * strength);
      d[i + 1] = Math.round(g + (tg - g) * strength);
      d[i + 2] = Math.round(b + (tb - b) * strength);
      d[i + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(d, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = sourceTex ? sourceTex.flipY : true;
  tex.wrapS = sourceTex ? sourceTex.wrapS : THREE.RepeatWrapping;
  tex.wrapT = sourceTex ? sourceTex.wrapT : THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Adds a lightweight per-kit vertex color mask so team, GK, and referee shorts
 * tint cleanly while keeping jersey & skin untouched.
 */
function applyShortsVertexTint(geo, shortsTintHex) {
  const pos = geo.attributes.position;
  let colorAttr = geo.attributes.color;
  const colors = colorAttr ? colorAttr.array : new Float32Array(pos.count * 3);
  const tint = new THREE.Color(shortsTintHex);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const absX = Math.abs(x);

    // Exact shorts region in normalized meters (below waist 0.94, above bare thigh 0.60)
    let mask = 0;
    if (shortsTintHex !== 0xffffff && absX < 0.255 && y > 0.59 && y < 0.95) {
      const yFade = smoothstep(0.59, 0.635, y) * smoothstep(0.95, 0.905, y);
      const xFade = smoothstep(0.255, 0.225, absX);
      mask = yFade * xFade;
    }

    colors[i * 3] = 1 + (tint.r - 1) * mask;
    colors[i * 3 + 1] = 1 + (tint.g - 1) * mask;
    colors[i * 3 + 2] = 1 + (tint.b - 1) * mask;
  }

  if (colorAttr) {
    colorAttr.needsUpdate = true;
  } else {
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }
}

function buildKitGeometryVariant(baseGeo, shortsTintHex) {
  const geo = baseGeo.clone();
  applyShortsVertexTint(geo, shortsTintHex);
  return geo;
}

function attachPlayerAppearanceShader(
  mat,
  {
    patternCode = 0,
    accentRgb = [255, 255, 255],
    skinTint = [1, 1, 1],
    hairTint = [0.16, 0.12, 0.10],
    bootTint = [0.2, 0.2, 0.22],
    beardAmt = 0.0,
    withPattern = false,
  }
) {
  const accentColor = new THREE.Color().setRGB(
    accentRgb[0] / 255,
    accentRgb[1] / 255,
    accentRgb[2] / 255,
    THREE.SRGBColorSpace
  );
  const kitUniforms = {
    uPatternType: { value: withPattern ? patternCode : 0 },
    uAccentColor: { value: accentColor },
    uSkinTint: { value: new THREE.Vector3(skinTint[0], skinTint[1], skinTint[2]) },
    uHairTint: { value: new THREE.Vector3(hairTint[0], hairTint[1], hairTint[2]) },
    uBootTint: { value: new THREE.Vector3(bootTint[0], bootTint[1], bootTint[2]) },
    uBeardAmt: { value: beardAmt },
  };
  mat.userData.kitUniforms = kitUniforms;
  mat.customProgramCacheKey = () => 'mixamo-player-v2';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPatternType = kitUniforms.uPatternType;
    shader.uniforms.uAccentColor = kitUniforms.uAccentColor;
    shader.uniforms.uSkinTint = kitUniforms.uSkinTint;
    shader.uniforms.uHairTint = kitUniforms.uHairTint;
    shader.uniforms.uBootTint = kitUniforms.uBootTint;
    shader.uniforms.uBeardAmt = kitUniforms.uBeardAmt;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vKitLocalPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKitLocalPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vKitLocalPos;
        uniform float uPatternType;
        uniform vec3 uAccentColor;
        uniform vec3 uSkinTint;
        uniform vec3 uHairTint;
        uniform vec3 uBootTint;
        uniform float uBeardAmt;`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // 1. 3D Jersey Pattern (Stripes / Hoops / Sash)
        if (uPatternType > 0.5 && vKitLocalPos.y > 0.94 && vKitLocalPos.y < 1.47 && abs(vKitLocalPos.x) < 0.235) {
          float patMask = 0.0;
          if (uPatternType < 1.5) {
            patMask = smoothstep(-0.08, 0.08, sin(vKitLocalPos.x * 56.0));
          } else if (uPatternType < 2.5) {
            patMask = smoothstep(-0.08, 0.08, sin((vKitLocalPos.y - 0.94) * 44.0));
          } else {
            float diag = abs(vKitLocalPos.x * 1.1 + (vKitLocalPos.y - 1.19) * 0.85);
            patMask = 1.0 - smoothstep(0.068, 0.082, diag);
          }
          float yEdge = smoothstep(0.94, 0.965, vKitLocalPos.y) * smoothstep(1.47, 1.435, vKitLocalPos.y);
          float xEdge = smoothstep(0.235, 0.205, abs(vKitLocalPos.x));
          patMask *= yEdge * xEdge;
          float luma = clamp(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)) * 1.45 + 0.22, 0.42, 1.15);
          diffuseColor.rgb = mix(diffuseColor.rgb, uAccentColor * luma, patMask * 0.92);
        }

        // 2. Per-player Hair Color (crown & back of head)
        if (vKitLocalPos.y > 1.55) {
          float maxC = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
          float isDarkHair = (1.0 - smoothstep(0.18, 0.36, maxC)) * smoothstep(1.55, 1.62, vKitLocalPos.y);
          if (isDarkHair > 0.02) {
            float hairShade = clamp(maxC * 2.8 + 0.35, 0.42, 1.15);
            diffuseColor.rgb = mix(diffuseColor.rgb, uHairTint * hairShade, isDarkHair * 0.92);
          }
        }

        // 3. Per-player Skin Tone (head, neck, arms, legs - excludes jersey/shorts/socks)
        {
          float inSkinZone = step(0.14, vKitLocalPos.y) * (
            step(1.43, vKitLocalPos.y) +
            step(0.22, abs(vKitLocalPos.x)) * step(0.88, vKitLocalPos.y) * step(vKitLocalPos.y, 1.38) +
            step(0.38, vKitLocalPos.y) * step(vKitLocalPos.y, 0.62)
          );
          if (inSkinZone > 0.5) {
            float r = diffuseColor.r;
            float g = diffuseColor.g;
            float b = diffuseColor.b;
            float skinLike = smoothstep(0.22, 0.36, r)
              * smoothstep(0.03, 0.12, r - b)
              * (1.0 - smoothstep(0.28, 0.42, r - g))
              * smoothstep(0.12, 0.24, g);
            if (skinLike > 0.05) {
              diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * uSkinTint, skinLike * 0.9);
            }
          }
        }

        // 4. Optional Facial Hair / Beard Stubble on lower jaw
        if (uBeardAmt > 0.05 && vKitLocalPos.y > 1.50 && vKitLocalPos.y < 1.595 && vKitLocalPos.z > 0.06 && abs(vKitLocalPos.x) < 0.078) {
          float by = smoothstep(1.50, 1.52, vKitLocalPos.y) * smoothstep(1.595, 1.565, vKitLocalPos.y);
          float bx = smoothstep(0.078, 0.048, abs(vKitLocalPos.x));
          float bz = smoothstep(0.06, 0.11, vKitLocalPos.z);
          float bMask = by * bx * bz * uBeardAmt * 0.58;
          diffuseColor.rgb = mix(diffuseColor.rgb, uHairTint * 0.72, bMask);
        }

        // 5. Per-player Boot Color (cleats below ankle)
        if (vKitLocalPos.y < 0.135) {
          float bootMask = smoothstep(0.135, 0.10, vKitLocalPos.y) * smoothstep(0.012, 0.03, vKitLocalPos.y);
          if (bootMask > 0.02) {
            float bootShade = clamp(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) * 2.2 + 0.42, 0.45, 1.12);
            diffuseColor.rgb = mix(diffuseColor.rgb, uBootTint * bootShade, bootMask * 0.88);
          }
        }`
      );
  };
}

/**
 * Strips horizontal X/Z root motion from Hips.position tracks so every Mixamo clip
 * stays cleanly centered on the player's physics root while preserving natural vertical Y bounce.
 */
function sanitizeMixamoClip(clip, name) {
  const clean = clip.clone();
  clean.name = name;
  clean.tracks = clean.tracks
    .filter((track) => !track.name.endsWith('.scale'))
    .map((track) => {
      if (track.name.endsWith('Hips.position')) {
        const vals = new Float32Array(track.values);
        const x0 = vals[0] || 0;
        const z0 = vals[2] || 0;
        for (let i = 0; i < vals.length; i += 3) {
          vals[i] = x0;
          vals[i + 2] = z0;
        }
        return new THREE.VectorKeyframeTrack(track.name, track.times, vals);
      }
      return track;
    });
  return clean;
}

/**
 * Loads `/mixamo/player.fbx` + all Mixamo animation clips once, extracts the diffuse texture
 * into a GPU-safe 1024x1024 DataTexture buffer, and prepares shared team kit materials & geometries.
 */
export function loadGlbPlayerAsset() {
  if (_cachedAsset) return Promise.resolve(_cachedAsset);
  if (_assetPromise) return _assetPromise;

  const loader = new FBXLoader();
  const loadFbx = (url) =>
    new Promise((resolve, reject) => {
      loader.load(url, resolve, undefined, reject);
    });

  // Base FBX carries embedded diffuse texture loaded asynchronously via TextureLoader -> wait for LoadingManager!
  const loadBaseFbxWithTextures = (url) =>
    new Promise((resolve, reject) => {
      const manager = new THREE.LoadingManager();
      let parsed = null;
      let texturesReady = false;
      const tryFinish = () => {
        if (parsed && texturesReady) resolve(parsed);
      };
      manager.onLoad = () => {
        texturesReady = true;
        tryFinish();
      };
      const baseLoader = new FBXLoader(manager);
      baseLoader.load(
        url,
        (obj) => {
          parsed = obj;
          tryFinish();
        },
        undefined,
        reject
      );
    });

  _assetPromise = (async () => {
    const [baseFbx, ...animFbxList] = await Promise.all([
      loadBaseFbxWithTextures(MIXAMO_BASE_URL),
      ...Object.entries(MIXAMO_ANIM_URLS).map(async ([name, url]) => {
        try {
          const obj = await loadFbx(url);
          return [name, obj.animations?.[0] ? sanitizeMixamoClip(obj.animations[0], name) : null];
        } catch {
          return [name, null];
        }
      }),
    ]);

    let sourceMesh = null;
    baseFbx.traverse((obj) => {
      if (!sourceMesh && obj.isSkinnedMesh) sourceMesh = obj;
    });
    if (!sourceMesh) {
      throw new Error('No SkinnedMesh found inside Mixamo player FBX');
    }

    const srcMat = Array.isArray(sourceMesh.material) ? sourceMesh.material[0] : sourceMesh.material;
    const baseMap = srcMat?.map || null;
    if (baseMap) {
      baseMap.colorSpace = THREE.SRGBColorSpace;
      baseMap.anisotropy = 4;
    }
    const basePixels = await extractBaseDiffusePixels(baseMap);

    const redCfg = getKitColor(_pendingTeamKits.red.colorId);
    const redPat = getKitPattern(_pendingTeamKits.red.patternId);
    const whiteCfg = getKitColor(_pendingTeamKits.white.colorId);
    const whitePat = getKitPattern(_pendingTeamKits.white.patternId);

    const baseGeo = sourceMesh.geometry;
    const geometries = {
      red: buildKitGeometryVariant(baseGeo, redCfg.shortsHex),
      white: buildKitGeometryVariant(baseGeo, whiteCfg.shortsHex),
      gk_white: buildKitGeometryVariant(baseGeo, 0x1e242b),
      gk_red: buildKitGeometryVariant(baseGeo, 0x1e242b),
      ref: buildKitGeometryVariant(baseGeo, 0x16181c),
    };

    const kitMaps = {
      red: redCfg.id === 'red' ? baseMap : buildKitDiffuseTexture(baseMap, basePixels, 'red', redCfg.rgb),
      white: whiteCfg.id === 'red' ? baseMap : buildKitDiffuseTexture(baseMap, basePixels, 'white', whiteCfg.rgb),
      gk_white: buildKitDiffuseTexture(baseMap, basePixels, 'gk_white'),
      gk_red: buildKitDiffuseTexture(baseMap, basePixels, 'gk_red'),
      ref: buildKitDiffuseTexture(baseMap, basePixels, 'ref'),
    };

    const teamMaterials = { red: [], white: [] };

    const clips = {};
    animFbxList.forEach(([name, clip]) => {
      if (clip) clips[name] = clip;
    });

    _cachedAsset = {
      isMixamo: true,
      templateRoot: baseFbx,
      clips,
      geometries,
      kitMaps,
      teamMaterials,
      baseMap,
      basePixels,
    };
    return _cachedAsset;
  })().catch((err) => {
    console.warn('Mixamo FBX player asset failed to load, keeping procedural fallback:', err);
    throw err;
  });

  return _assetPromise;
}

export function getLoadedGlbPlayerAsset() {
  return _cachedAsset;
}

/**
 * Dynamically updates a team's ('red' = Home / Tim Kita, 'white' = Away / Tim Lawan)
 * jersey color, 3D pattern (solid/stripes/hoops/sash), and shorts color in ~15ms.
 */
export function updateTeamGlbKit(teamKey, colorId, patternId) {
  if (teamKey !== 'red' && teamKey !== 'white') return;
  _pendingTeamKits[teamKey] = { colorId, patternId };
  if (!_cachedAsset) return;

  const kitColor = getKitColor(colorId);
  const kitPattern = getKitPattern(patternId);
  const geo = _cachedAsset.geometries[teamKey];
  if (!geo) return;

  const prevMap = _cachedAsset.kitMaps[teamKey];
  const nextMap = kitColor.id === 'red'
    ? _cachedAsset.baseMap
    : buildKitDiffuseTexture(_cachedAsset.baseMap, _cachedAsset.basePixels, teamKey, kitColor.rgb);
  _cachedAsset.kitMaps[teamKey] = nextMap;

  const mats = _cachedAsset.teamMaterials[teamKey] || [];
  mats.forEach((mat) => {
    mat.map = nextMap;
    mat.needsUpdate = true;
    if (mat.userData.kitUniforms) {
      mat.userData.kitUniforms.uPatternType.value = kitPattern.code;
      mat.userData.kitUniforms.uAccentColor.value.setRGB(
        kitColor.accentRgb[0] / 255,
        kitColor.accentRgb[1] / 255,
        kitColor.accentRgb[2] / 255,
        THREE.SRGBColorSpace
      );
    }
  });

  if (prevMap && prevMap !== _cachedAsset.baseMap && prevMap !== nextMap) {
    prevMap.dispose?.();
  }

  applyShortsVertexTint(geo, kitColor.shortsHex);
}

let _accGeoPool = null;
function getAccessoryGeoPool() {
  if (_accGeoPool) return _accGeoPool;
  _accGeoPool = {
    quiff: new THREE.SphereGeometry(0.068, 12, 9),
    afro: new THREE.SphereGeometry(0.118, 12, 10),
    bun: new THREE.SphereGeometry(0.044, 10, 8),
    flatTop: new THREE.CylinderGeometry(0.088, 0.095, 0.055, 12),
    headband: new THREE.TorusGeometry(0.104, 0.014, 8, 22),
    wristTape: new THREE.CylinderGeometry(0.036, 0.034, 0.048, 10),
    armband: new THREE.CylinderGeometry(0.064, 0.062, 0.058, 12),
  };
  return _accGeoPool;
}

function attachMixamoAccessories(bones, profile, { team, number, isGK }) {
  const g = getAccessoryGeoPool();
  const hTint = HAIR_TINTS[profile.hair % HAIR_TINTS.length];
  const hairColor = new THREE.Color(hTint[0], hTint[1], hTint[2]);
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.78, metalness: 0.04 });

  const headBone = bones.mixamorigHead;
  if (headBone) {
    if (profile.hairStyle === 1) {
      // Swept quiff / pompadour crest
      const quiff = new THREE.Mesh(g.quiff, hairMat);
      quiff.scale.set(1.15, 0.72, 1.38);
      quiff.position.set(0.0, 0.275, 0.095);
      quiff.rotation.x = -0.22;
      headBone.add(quiff);
    } else if (profile.hairStyle === 2) {
      // Full curly afro crown
      const afro = new THREE.Mesh(g.afro, hairMat);
      afro.scale.set(1.06, 0.92, 1.04);
      afro.position.set(0.0, 0.235, 0.045);
      headBone.add(afro);
    } else if (profile.hairStyle === 3) {
      // Athletic sports headband + back hair volume
      const bandColor = team === 'red' ? 0xf4f6f8 : team === 'white' ? 0x1e293b : 0xfacc15;
      const bandMat = new THREE.MeshStandardMaterial({ color: bandColor, roughness: 0.72 });
      const band = new THREE.Mesh(g.headband, bandMat);
      band.rotation.x = Math.PI * 0.5 - 0.14;
      band.scale.set(0.98, 1.06, 1.0);
      band.position.set(0.0, 0.215, 0.072);
      headBone.add(band);
    } else if (profile.hairStyle === 4) {
      // Top-knot / man bun at upper back of skull
      const bun = new THREE.Mesh(g.bun, hairMat);
      bun.scale.set(1.0, 0.92, 1.15);
      bun.position.set(0.0, 0.245, -0.055);
      headBone.add(bun);
    } else if (profile.hairStyle === 5) {
      // High-fade flat top
      const top = new THREE.Mesh(g.flatTop, hairMat);
      top.position.set(0.0, 0.272, 0.062);
      headBone.add(top);
    }
  }

  // Captain armband on left upper arm (#4 or #8)
  if (!isGK && team !== 'ref' && (number === 4 || (team === 'red' && number === 8)) && bones.mixamorigLeftArm) {
    const capMat = new THREE.MeshStandardMaterial({ color: 0xf2c92b, roughness: 0.52 });
    const band = new THREE.Mesh(g.armband, capMat);
    band.position.set(0, 0.13, 0);
    bones.mixamorigLeftArm.add(band);
  }

  // Athletic white wrist tape on right or left forearm
  if (!isGK && team !== 'ref' && profile.tape > 0) {
    const tapeMat = new THREE.MeshStandardMaterial({ color: 0xf4f5f2, roughness: 0.8 });
    const targetFore = profile.tape === 1 ? bones.mixamorigRightForeArm : bones.mixamorigLeftForeArm;
    if (targetFore) {
      const tape = new THREE.Mesh(g.wristTape, tapeMat);
      tape.position.set(0, 0.20, 0);
      targetFore.add(tape);
    }
  }
}

/**
 * Instantiates a live Mixamo-rigged character with independent AnimationMixer,
 * unique character profile (1 of 22 distinct appearances), smooth crossfading,
 * and procedural overrides for special football states.
 */
export function createMixamoPlayerInstance(asset, { team, isGK, number = 0 }) {
  const kitKey = team === 'ref' ? 'ref' : (isGK ? (team === 'red' ? 'gk_red' : 'gk_white') : team);
  const geo = asset.geometries[kitKey] || asset.geometries.red;
  const map = asset.kitMaps[kitKey] || asset.kitMaps.red;

  const charIdx = team === 'ref' ? 21 : (_nextCharIndex++ % 21);
  const profile = CHARACTER_PROFILES[charIdx] || CHARACTER_PROFILES[0];

  const isTeamOutfield = kitKey === 'red' || kitKey === 'white';
  const kitCfg = isTeamOutfield ? getKitColor(_pendingTeamKits[kitKey].colorId) : null;
  const kitPat = isTeamOutfield ? getKitPattern(_pendingTeamKits[kitKey].patternId) : null;

  const mat = new THREE.MeshStandardMaterial({
    map,
    roughness: 0.86,
    metalness: 0.06,
    envMapIntensity: 0.65,
    vertexColors: true,
  });
  attachPlayerAppearanceShader(mat, {
    patternCode: kitPat ? kitPat.code : 0,
    accentRgb: kitCfg ? kitCfg.accentRgb : [255, 255, 255],
    skinTint: SKIN_TINTS[profile.skin % SKIN_TINTS.length],
    hairTint: HAIR_TINTS[profile.hair % HAIR_TINTS.length],
    bootTint: BOOT_TINTS[profile.boot % BOOT_TINTS.length],
    beardAmt: profile.beard,
    withPattern: isTeamOutfield,
  });
  if (isTeamOutfield && asset.teamMaterials[kitKey]) {
    asset.teamMaterials[kitKey].push(mat);
  }

  const container = SkeletonUtils.clone(asset.templateRoot);
  container.scale.set(profile.w, profile.h, profile.d);
  let skinnedMesh = null;
  const bones = {};

  container.traverse((obj) => {
    if (obj.isSkinnedMesh) {
      obj.geometry = geo;
      obj.material = mat;
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      skinnedMesh = obj;
    }
    if (obj.isBone) {
      bones[obj.name] = obj;
    }
  });

  attachMixamoAccessories(bones, profile, { team, number, isGK });

  const mixer = new THREE.AnimationMixer(container);
  const actions = {};
  Object.entries(asset.clips).forEach(([name, clip]) => {
    const act = mixer.clipAction(clip);
    if (name === 'pass' || name === 'kick' || name === 'header' || name === 'gk_catch' || name === 'gk_scoop') {
      act.setLoop(THREE.LoopOnce, 1);
      act.clampWhenFinished = true;
    }
    actions[name] = act;
  });

  // Majority Offensive Idle / Standing Idle, only small chance of Soccer Idle
  const rIdle = Math.random();
  const preferredIdle = isGK
    ? 'gk_idle'
    : team === 'ref'
      ? 'standing'
      : rIdle < 0.45
        ? 'gk_idle'
        : rIdle < 0.90
          ? 'standing'
          : 'idle';

  let activeName = null;
  const fadeTo = (name, fadeSec = 0.16, restart = false) => {
    const next = actions[name] || actions.standing || actions.gk_idle || actions.idle;
    if (!next) return;
    if (activeName === name && !restart) return;
    const prev = activeName ? actions[activeName] : null;
    if (restart) next.reset();
    next.enabled = true;
    if (prev && prev !== next) {
      next.crossFadeFrom(prev, fadeSec, false);
    }
    next.play();
    activeName = name;
  };

  // Start immediately in natural idle with random phase offset so players never move in lockstep
  const initClip = actions[preferredIdle] ? preferredIdle : (actions.standing ? 'standing' : 'idle');
  fadeTo(initClip, 0.01, true);
  if (actions[initClip]) {
    actions[initClip].time = Math.random() * (actions[initClip].getClip().duration || 1);
  }
  mixer.update(0.016);

  return {
    container,
    skinnedMesh,
    mixer,
    actions,
    bones,
    preferredIdle,
    fadeTo,
    getActiveName: () => activeName,
  };
}
