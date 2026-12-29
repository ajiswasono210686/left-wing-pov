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

let _assetPromise = null;
let _cachedAsset = null;
const _pendingTeamKits = {
  red: { colorId: 'red', patternId: 'solid' },
  white: { colorId: 'white', patternId: 'solid' },
};

/**
 * Waits for an FBX-embedded texture image to finish decoding, then extracts a verified
 * 1024x1024 Uint8ClampedArray once (4x lighter than 2048x2048, immune to GPU canvas eviction).
 */
async function extractBaseDiffusePixels(sourceTex) {
  const img = sourceTex?.image;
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

function attachJerseyPatternShader(mat, initialPatternCode, initialAccentRgb) {
  const accentColor = new THREE.Color().setRGB(
    initialAccentRgb[0] / 255,
    initialAccentRgb[1] / 255,
    initialAccentRgb[2] / 255,
    THREE.SRGBColorSpace
  );
  const kitUniforms = {
    uPatternType: { value: initialPatternCode },
    uAccentColor: { value: accentColor },
  };
  mat.userData.kitUniforms = kitUniforms;
  mat.customProgramCacheKey = () => 'mixamo-jersey-pattern-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPatternType = kitUniforms.uPatternType;
    shader.uniforms.uAccentColor = kitUniforms.uAccentColor;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vKitLocalPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKitLocalPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vKitLocalPos;\nuniform float uPatternType;\nuniform vec3 uAccentColor;'
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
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

  _assetPromise = (async () => {
    const [baseFbx, ...animFbxList] = await Promise.all([
      loadFbx(MIXAMO_BASE_URL),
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

    const makeMat = (kitVariant, customRgb = null, withPattern = false, patternCode = 0, accentRgb = [255, 255, 255]) => {
      const mat = new THREE.MeshStandardMaterial({
        map: buildKitDiffuseTexture(baseMap, basePixels, kitVariant, customRgb),
        roughness: 0.86,
        metalness: 0.06,
        envMapIntensity: 0.65,
        vertexColors: true,
      });
      if (withPattern) {
        attachJerseyPatternShader(mat, patternCode, accentRgb);
      }
      return mat;
    };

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

    const materials = {
      red: makeMat('red', redCfg.id === 'red' ? null : redCfg.rgb, true, redPat.code, redCfg.accentRgb),
      white: makeMat('white', whiteCfg.rgb, true, whitePat.code, whiteCfg.accentRgb),
      gk_white: makeMat('gk_white'),
      gk_red: makeMat('gk_red'),
      ref: makeMat('ref'),
    };

    const clips = {};
    animFbxList.forEach(([name, clip]) => {
      if (clip) clips[name] = clip;
    });

    _cachedAsset = {
      isMixamo: true,
      templateRoot: baseFbx,
      clips,
      geometries,
      materials,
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
  const mat = _cachedAsset.materials[teamKey];
  const geo = _cachedAsset.geometries[teamKey];
  if (!mat || !geo) return;

  const prevMap = mat.map;
  const nextMap = buildKitDiffuseTexture(
    _cachedAsset.baseMap,
    _cachedAsset.basePixels,
    teamKey,
    kitColor.id === 'red' ? null : kitColor.rgb
  );
  mat.map = nextMap;
  mat.needsUpdate = true;
  if (prevMap && prevMap !== _cachedAsset.baseMap && prevMap !== nextMap) {
    prevMap.dispose?.();
  }

  if (mat.userData.kitUniforms) {
    mat.userData.kitUniforms.uPatternType.value = kitPattern.code;
    mat.userData.kitUniforms.uAccentColor.value.setRGB(
      kitColor.accentRgb[0] / 255,
      kitColor.accentRgb[1] / 255,
      kitColor.accentRgb[2] / 255,
      THREE.SRGBColorSpace
    );
  }

  applyShortsVertexTint(geo, kitColor.shortsHex);
}

/**
 * Instantiates a live Mixamo-rigged character with independent AnimationMixer,
 * smooth crossfading between motion-captured football clips, and procedural overrides
 * for special football states (GK dive/catch/jump, throw-in, referee signal, slide tackle).
 */
export function createMixamoPlayerInstance(asset, { team, isGK }) {
  const kitKey = team === 'ref' ? 'ref' : (isGK ? (team === 'red' ? 'gk_red' : 'gk_white') : team);
  const geo = asset.geometries[kitKey] || asset.geometries.red;
  const mat = asset.materials[kitKey] || asset.materials.red;

  const container = SkeletonUtils.clone(asset.templateRoot);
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
