import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { getKitColor, getKitPattern } from './kits.js';

const MODEL_URL = '/low-poly-soccer-player.glb';
const TARGET_HEIGHT = 1.82;

const clamp = THREE.MathUtils.clamp;
const smoothstep = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

// Anatomical bone layout in normalized standing meters (soles at y = 0, crown at y = 1.82)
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
 * Reads the GLB's baked diffuse map into a verified 1024x1024 Uint8ClampedArray once,
 * preventing Chrome 2D-canvas GPU eviction / black textures and cutting RAM by 4x.
 */
async function extractBaseDiffusePixels(sourceTex) {
  const img = sourceTex?.image;
  if (!img) return null;

  try {
    if (typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement && !img.complete) {
      if (typeof img.decode === 'function') {
        await img.decode();
      }
    }
  } catch {
    // Continue and attempt canvas read
  }

  const srcW = img.width || img.naturalWidth || 0;
  const srcH = img.height || img.naturalHeight || 0;
  if (srcW <= 0 || srcH <= 0) return null;

  // Cap recolor buffer at 1024x1024 (4x lighter than 2048x2048, crisp on 1.8m players)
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
    // Verify texture actually contains non-black pixel data (guards against detached ImageBitmap)
    let nonZero = 0;
    for (let i = 0; i < d.length; i += 64) {
      if (d[i] > 10 || d[i + 1] > 10 || d[i + 2] > 10) {
        nonZero++;
        if (nonZero > 40) break;
      }
    }
    // Release temporary 2D canvas immediately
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
 * Only remaps vibrant red kit pixels (jersey + socks), leaving skin, hair, eyes, and boots intact.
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
  tex.flipY = sourceTex.flipY;
  tex.wrapS = sourceTex.wrapS;
  tex.wrapT = sourceTex.wrapT;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Cleans the static GLB statue mesh:
 * - Removes the ball-posed left leg and the fused soccer ball beneath it.
 * - Mirrors the clean standing right leg across X = 0 to produce a balanced athletic A-pose.
 * - Normalizes standing soles to y = 0 and total height to TARGET_HEIGHT (1.82m).
 * - Computes smooth 13-bone humanoid skinIndex & skinWeight attributes.
 */
function buildCleanedSkinnedGeometry(sourceGeo, worldMatrix) {
  const geo = sourceGeo.clone();
  geo.applyMatrix4(worldMatrix);
  if (!geo.attributes.normal) geo.computeVertexNormals();

  const posAttr = geo.attributes.position;
  const normAttr = geo.attributes.normal;
  const uvAttr = geo.attributes.uv;
  const idxAttr = geo.index;

  // Locate exact right boot sole & crown height in raw model coordinates
  let rightSoleY = Infinity;
  let headTopY = -Infinity;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    if (y > headTopY) headTopY = y;
    if (x > 0.02 && x < 0.28 && y < -0.5 && y < rightSoleY) {
      rightSoleY = y;
    }
  }
  if (!Number.isFinite(rightSoleY)) rightSoleY = -0.905;
  const rawHeight = Math.max(0.5, headTopY - rightSoleY);
  const scale = TARGET_HEIGHT / rawHeight;

  const outPos = [];
  const outNorm = [];
  const outUv = [];

  const pushVert = (vi, mirrorX) => {
    let x = posAttr.getX(vi);
    const y = posAttr.getY(vi);
    const z = posAttr.getZ(vi);
    let nx = normAttr.getX(vi);
    const ny = normAttr.getY(vi);
    const nz = normAttr.getZ(vi);

    // Snap midline lower-body seam vertices to x = 0 so mirrored legs meet watertight
    if (mirrorX !== null && Math.abs(x) < 0.009) {
      x = 0;
    }
    if (mirrorX) {
      x = -x;
      nx = -nx;
    }

    outPos.push(x * scale, (y - rightSoleY) * scale, z * scale);
    outNorm.push(nx, ny, nz);
    if (uvAttr) {
      outUv.push(uvAttr.getX(vi), uvAttr.getY(vi));
    } else {
      outUv.push(0, 0);
    }
  };

  const triCount = idxAttr ? idxAttr.count / 3 : posAttr.count / 3;
  for (let t = 0; t < triCount; t++) {
    const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
    const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;

    const cx = (posAttr.getX(i0) + posAttr.getX(i1) + posAttr.getX(i2)) / 3;
    const cy = (posAttr.getY(i0) + posAttr.getY(i1) + posAttr.getY(i2)) / 3;

    // Hanging forearms/hands sit outside |x| > 0.285 strictly between y = -0.22 and +0.24
    const isArmLower = cy > -0.22 && cy < 0.24 && Math.abs(cx) > 0.285;

    if (cy >= 0.045 || isArmLower) {
      // Keep original upper body, head, torso, and both arms/hands verbatim
      pushVert(i0, null);
      pushVert(i1, null);
      pushVert(i2, null);
    } else if (cx >= -0.004) {
      // Clean standing right hip/shorts/leg/sock/boot
      pushVert(i0, false);
      pushVert(i1, false);
      pushVert(i2, false);

      // Symmetrical mirrored left hip/shorts/leg/sock/boot (swap i1/i2 for outward winding)
      pushVert(i0, true);
      pushVert(i2, true);
      pushVert(i1, true);
    }
    // Triangles with cy < 0.045, !isArmLower, cx < -0.004 are the ball-posed left leg & soccer ball -> discarded
  }

  const vertCount = outPos.length / 3;
  const skinIndices = new Uint16Array(vertCount * 4);
  const skinWeights = new Float32Array(vertCount * 4);

  const armBoundaryX = (y) => {
    if (y >= 1.36) return 0.195;
    if (y >= 1.12) return THREE.MathUtils.lerp(0.225, 0.195, (y - 1.12) / 0.24);
    if (y >= 0.96) return THREE.MathUtils.lerp(0.265, 0.225, (y - 0.96) / 0.16);
    return 0.285;
  };

  for (let i = 0; i < vertCount; i++) {
    const x = outPos[i * 3];
    const y = outPos[i * 3 + 1];
    const absX = Math.abs(x);

    const bIdx = [0, 0, 0, 0];
    const bW = [0, 0, 0, 0];
    let slot = 0;
    const addW = (bone, w) => {
      if (w <= 1e-4) return;
      for (let k = 0; k < slot; k++) {
        if (bIdx[k] === bone) {
          bW[k] += w;
          return;
        }
      }
      if (slot < 4) {
        bIdx[slot] = bone;
        bW[slot] = w;
        slot++;
      }
    };

    const splitX = armBoundaryX(y);

    if (y >= 1.44 && absX < 0.185) {
      // Head & neck smoothly blended from spine
      const t = smoothstep(1.44, 1.54, y);
      addW(2, t);
      addW(1, 1 - t);
    } else if (y > 0.66 && y < 1.50 && absX > splitX - 0.045) {
      // Left (-X) or Right (+X) arm smoothly blended across shoulder and elbow
      const shBone = x < 0 ? 3 : 5;
      const elBone = x < 0 ? 4 : 6;
      const armMask = smoothstep(splitX - 0.045, splitX + 0.032, absX);
      const elT = smoothstep(1.20, 1.04, y);
      const upperBodyBone = y >= 0.98 ? 1 : 0;
      addW(upperBodyBone, 1 - armMask);
      addW(shBone, armMask * (1 - elT));
      addW(elBone, armMask * elT);
    } else if (y >= 0.92) {
      // Torso smoothly blended between hips and spine
      const t = smoothstep(0.92, 1.10, y);
      addW(1, t);
      addW(0, 1 - t);
    } else {
      // Lower body: pelvis -> thigh -> shin -> foot
      const hipB = x < 0 ? 7 : 10;
      const kneeB = x < 0 ? 8 : 11;
      const ankB = x < 0 ? 9 : 12;

      let legMask = smoothstep(0.92, 0.76, y);
      // Anchor central shorts crotch to hips to avoid stretching during wide strides
      if (y > 0.68 && absX < 0.038) {
        const centerHold = (1 - absX / 0.038) * smoothstep(0.68, 0.84, y);
        legMask *= 1 - centerHold * 0.75;
      }

      const kneeT = smoothstep(0.53, 0.39, y);
      const ankT = smoothstep(0.15, 0.07, y);

      addW(0, 1 - legMask);
      addW(hipB, legMask * (1 - kneeT));
      addW(kneeB, legMask * kneeT * (1 - ankT));
      addW(ankB, legMask * kneeT * ankT);
    }

    let sum = bW[0] + bW[1] + bW[2] + bW[3];
    if (sum <= 1e-5) {
      bIdx[0] = 0;
      bW[0] = 1;
      sum = 1;
    }
    for (let k = 0; k < 4; k++) {
      skinIndices[i * 4 + k] = bIdx[k];
      skinWeights[i * 4 + k] = bW[k] / sum;
    }
  }

  const cleanGeo = new THREE.BufferGeometry();
  cleanGeo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  cleanGeo.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
  const uvBuffer = new THREE.Float32BufferAttribute(outUv, 2);
  cleanGeo.setAttribute('uv', uvBuffer);
  cleanGeo.setAttribute('uv1', uvBuffer);
  cleanGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  cleanGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  cleanGeo.computeBoundingSphere();

  geo.dispose();
  return cleanGeo;
}

/**
 * Adds a lightweight per-kit vertex color mask so away & goalkeeper shorts
 * switch from white to royal blue / dark charcoal while keeping jersey & skin untouched.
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

    // Exact shorts region in normalized meters (below waist 0.94, above bare thigh 0.60, inside arms)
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
  mat.customProgramCacheKey = () => 'glb-jersey-pattern-v1';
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
 * Loads `/low-poly-soccer-player.glb` once, cleans & auto-rigs the geometry,
 * and builds shared PBR materials for Red team, White team, and Goalkeepers.
 */
export function loadGlbPlayerAsset() {
  if (_cachedAsset) return Promise.resolve(_cachedAsset);
  if (_assetPromise) return _assetPromise;

  const loader = new GLTFLoader();
  _assetPromise = new Promise((resolve, reject) => {
    loader.load(
      MODEL_URL,
      async (gltf) => {
        let sourceMesh = null;
        gltf.scene.traverse((obj) => {
          if (!sourceMesh && obj.isMesh) sourceMesh = obj;
        });

        if (!sourceMesh) {
          reject(new Error('No mesh found inside GLB asset'));
          return;
        }

        sourceMesh.updateWorldMatrix(true, false);
        const baseGeo = buildCleanedSkinnedGeometry(sourceMesh.geometry, sourceMesh.matrixWorld);
        const srcMat = Array.isArray(sourceMesh.material) ? sourceMesh.material[0] : sourceMesh.material;

        const baseMap = srcMat?.map || null;
        const normalMap = srcMat?.normalMap || null;
        const ormMap = srcMat?.roughnessMap || srcMat?.metalnessMap || null;
        const basePixels = await extractBaseDiffusePixels(baseMap);

        const makeMat = (kitVariant, customRgb = null, withPattern = false, patternCode = 0, accentRgb = [255, 255, 255]) => {
          const mat = new THREE.MeshStandardMaterial({
            map: buildKitDiffuseTexture(baseMap, basePixels, kitVariant, customRgb),
            normalMap,
            normalScale: new THREE.Vector2(0.85, 0.85),
            roughnessMap: ormMap,
            aoMap: ormMap,
            aoMapIntensity: 0.45,
            roughness: 0.9,
            metalness: 0.1,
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

        const geometries = {
          red: buildKitGeometryVariant(baseGeo, redCfg.shortsHex),
          white: buildKitGeometryVariant(baseGeo, whiteCfg.shortsHex),
          gk_white: buildKitGeometryVariant(baseGeo, 0x1e242b), // charcoal GK shorts
          gk_red: buildKitGeometryVariant(baseGeo, 0x1e242b),
          ref: buildKitGeometryVariant(baseGeo, 0x16181c), // classic black referee shorts
        };

        const materials = {
          red: makeMat('red', redCfg.id === 'red' ? null : redCfg.rgb, true, redPat.code, redCfg.accentRgb),
          white: makeMat('white', whiteCfg.rgb, true, whitePat.code, whiteCfg.accentRgb),
          gk_white: makeMat('gk_white'),
          gk_red: makeMat('gk_red'),
          ref: makeMat('ref'),
        };

        baseGeo.dispose();

        _cachedAsset = { geometries, materials, baseMap, basePixels };
        resolve(_cachedAsset);
      },
      undefined,
      (err) => {
        console.warn('GLB player asset failed to load, keeping procedural fallback:', err);
        reject(err);
      }
    );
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
 * Instantiates a live-rigged THREE.SkinnedMesh from the loaded GLB asset for a player,
 * returning the SkinnedMesh and the 13-bone hierarchy mapped to players.js animation handles.
 */
export function createGlbSkinnedInstance(asset, { team, isGK }) {
  const kitKey = team === 'ref' ? 'ref' : (isGK ? (team === 'red' ? 'gk_red' : 'gk_white') : team);
  const geo = asset.geometries[kitKey] || asset.geometries.red;
  const mat = asset.materials[kitKey] || asset.materials.red;

  const hips = new THREE.Bone();
  hips.position.set(0, 0.92, 0);

  const spine = new THREE.Bone();
  spine.position.set(0, 0.08, 0);
  hips.add(spine);

  const neck = new THREE.Bone();
  neck.position.set(0, 0.48, 0);
  spine.add(neck);

  const leftShoulder = new THREE.Bone();
  leftShoulder.position.set(-0.19, 0.38, 0);
  spine.add(leftShoulder);

  const leftElbow = new THREE.Bone();
  leftElbow.position.set(-0.12, -0.26, 0);
  leftShoulder.add(leftElbow);

  const rightShoulder = new THREE.Bone();
  rightShoulder.position.set(0.19, 0.38, 0);
  spine.add(rightShoulder);

  const rightElbow = new THREE.Bone();
  rightElbow.position.set(0.12, -0.26, 0);
  rightShoulder.add(rightElbow);

  const leftHip = new THREE.Bone();
  leftHip.position.set(-0.10, -GLB_HIP_DROP, 0);
  hips.add(leftHip);

  const leftKnee = new THREE.Bone();
  leftKnee.position.set(-0.01, -GLB_L_THIGH, 0);
  leftHip.add(leftKnee);

  const leftAnkle = new THREE.Bone();
  leftAnkle.position.set(0, -GLB_L_SHIN, 0);
  leftKnee.add(leftAnkle);

  const rightHip = new THREE.Bone();
  rightHip.position.set(0.10, -GLB_HIP_DROP, 0);
  hips.add(rightHip);

  const rightKnee = new THREE.Bone();
  rightKnee.position.set(0.01, -GLB_L_THIGH, 0);
  rightHip.add(rightKnee);

  const rightAnkle = new THREE.Bone();
  rightAnkle.position.set(0, -GLB_L_SHIN, 0);
  rightKnee.add(rightAnkle);

  const bones = [
    hips,
    spine,
    neck,
    leftShoulder,
    leftElbow,
    rightShoulder,
    rightElbow,
    leftHip,
    leftKnee,
    leftAnkle,
    rightHip,
    rightKnee,
    rightAnkle,
  ];

  const skinnedMesh = new THREE.SkinnedMesh(geo, mat);
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;

  const container = new THREE.Group();
  container.add(skinnedMesh);
  container.add(hips);
  container.updateMatrixWorld(true);

  const skeleton = new THREE.Skeleton(bones);
  skinnedMesh.bind(skeleton);

  return {
    container,
    skinnedMesh,
    hips,
    spine,
    neck,
    leftArm: { shoulder: leftShoulder, elbow: leftElbow, wrist: null, fingers: null },
    rightArm: { shoulder: rightShoulder, elbow: rightElbow, wrist: null, fingers: null },
    leftLeg: { hip: leftHip, knee: leftKnee, ankle: leftAnkle },
    rightLeg: { hip: rightHip, knee: rightKnee, ankle: rightAnkle },
  };
}
