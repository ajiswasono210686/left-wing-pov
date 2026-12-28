import * as THREE from 'three';

function seededRand(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Generates high-resolution PBR grass pitch albedo, roughness, and bump maps.
 * Coordinates: pitch spans X = [-34, 34] (width 68m), Z = [-52.5, 52.5] (length 105m).
 * Plus outer apron margin so fence and touchline runoff look natural.
 */
export function createPitchTextures() {
  const W = 2048;
  const H = 2048;
  const rand = seededRand(4207);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = W;
  albedoCanvas.height = H;
  const ctx = albedoCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = W;
  bumpCanvas.height = H;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = W;
  roughCanvas.height = H;
  const rCtx = roughCanvas.getContext('2d');

  // Pitch physical bounds mapped onto canvas (margin around playable field)
  const totalW = 84; // X: -42..42
  const totalL = 122; // Z: -61..61
  const fieldW = 68;
  const fieldL = 105;

  const toX = (x) => ((x + totalW / 2) / totalW) * W;
  const toY = (z) => ((z + totalL / 2) / totalL) * H;
  const sX = (m) => (m / totalW) * W;
  const sY = (m) => (m / totalL) * H;

  // 1. Base natural olive-green grass fill (bright overcast daylight matching reference video)
  ctx.fillStyle = '#5e8834';
  ctx.fillRect(0, 0, W, H);
  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, W, H);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, W, H);

  // 2. Subtle alternating mowed turf stripes
  const stripes = 18;
  const stripeLen = fieldL / stripes;
  for (let i = 0; i < stripes; i++) {
    const z0 = -fieldL / 2 + i * stripeLen;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(128, 168, 68, 0.28)' : 'rgba(68, 102, 34, 0.22)';
    ctx.fillRect(toX(-fieldW / 2), toY(z0), sX(fieldW), sY(stripeLen));
    rCtx.fillStyle = i % 2 === 0 ? 'rgba(195,195,195,0.22)' : 'rgba(235,235,235,0.22)';
    rCtx.fillRect(toX(-fieldW / 2), toY(z0), sX(fieldW), sY(stripeLen));
  }

  // 3. Large organic turf variation patches (lush, dry yellow-olive, damp dark)
  for (let i = 0; i < 420; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const rx = 20 + rand() * 110;
    const ry = 20 + rand() * 110;
    const pick = rand();
    const grad = ctx.createRadialGradient(x, y, rx * 0.1, x, y, rx);
    if (pick < 0.36) {
      grad.addColorStop(0, 'rgba(65, 94, 34, 0.24)');
      grad.addColorStop(1, 'rgba(65, 94, 34, 0)');
    } else if (pick < 0.72) {
      grad.addColorStop(0, 'rgba(116, 140, 56, 0.22)');
      grad.addColorStop(1, 'rgba(116, 140, 56, 0)');
    } else {
      grad.addColorStop(0, 'rgba(130, 126, 62, 0.2)');
      grad.addColorStop(1, 'rgba(130, 126, 62, 0)');
    }
    ctx.fillStyle = grad;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 4. Bare worn dirt / sandy patches (matches goalmouths & touchline wear in video)
  const dirtPatch = (wx, wz, rxM, rzM, strength = 0.85) => {
    const cx = toX(wx);
    const cy = toY(wz);
    const rx = sX(rxM);
    const ry = sY(rzM);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, rx * 0.12, 0, 0, rx);
    g.addColorStop(0, `rgba(138, 108, 72, ${strength})`);
    g.addColorStop(0.55, `rgba(122, 97, 64, ${strength * 0.65})`);
    g.addColorStop(1, 'rgba(92, 86, 48, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Smoother roughness & lower bump for worn dirt
    rCtx.save();
    rCtx.translate(cx, cy);
    rCtx.scale(1, ry / rx);
    const rg = rCtx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
    rg.addColorStop(0, `rgba(242,242,242,${strength})`);
    rg.addColorStop(1, 'rgba(210,210,210,0)');
    rCtx.fillStyle = rg;
    rCtx.beginPath();
    rCtx.arc(0, 0, rx, 0, Math.PI * 2);
    rCtx.fill();
    rCtx.restore();

    bCtx.save();
    bCtx.translate(cx, cy);
    bCtx.scale(1, ry / rx);
    const bg = bCtx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
    bg.addColorStop(0, `rgba(92,92,92,${strength * 0.7})`);
    bg.addColorStop(1, 'rgba(120,120,120,0)');
    bCtx.fillStyle = bg;
    bCtx.beginPath();
    bCtx.arc(0, 0, rx, 0, Math.PI * 2);
    bCtx.fill();
    bCtx.restore();
  };

  // Both goalmouths heavily worn
  dirtPatch(0, -50.2, 6.2, 3.6, 0.78);
  dirtPatch(-4.5, -49.6, 3.8, 2.2, 0.52);
  dirtPatch(3.8, -48.5, 3.5, 2.0, 0.45);
  dirtPatch(0, 50.2, 6.0, 3.5, 0.75);
  dirtPatch(0, -41.5, 2.2, 1.8, 0.48); // penalty spot wear
  dirtPatch(0, 41.5, 2.2, 1.8, 0.48);
  // Subtle wing & center wear
  dirtPatch(-30.5, -24, 3.5, 8.0, 0.25);
  dirtPatch(0, 0, 3.4, 3.2, 0.32);

  // Outer perimeter brownish grass edge next to fences
  ctx.fillStyle = 'rgba(104, 98, 56, 0.34)';
  ctx.fillRect(0, 0, W, toY(-fieldL / 2 - 2.2));
  ctx.fillRect(0, toY(fieldL / 2 + 2.2), W, H);
  ctx.fillRect(0, 0, toX(-fieldW / 2 - 2.2), H);
  ctx.fillRect(toX(fieldW / 2 + 2.2), 0, W, H);

  // 5. Fine grass blade micro-texture (optimized count for fast startup while keeping crisp turf grain)
  for (let i = 0; i < 22000; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const len = 2 + rand() * 5.5;
    const ang = rand() * Math.PI * 2;
    const dx = Math.cos(ang) * len;
    const dy = Math.sin(ang) * len;
    const t = rand();
    if (t < 0.42) {
      ctx.strokeStyle = 'rgba(42, 62, 20, 0.28)';
      bCtx.strokeStyle = 'rgba(72, 72, 72, 0.45)';
    } else if (t < 0.82) {
      ctx.strokeStyle = 'rgba(108, 138, 52, 0.26)';
      bCtx.strokeStyle = 'rgba(176, 176, 176, 0.45)';
    } else {
      ctx.strokeStyle = 'rgba(154, 142, 78, 0.24)';
      bCtx.strokeStyle = 'rgba(160, 160, 160, 0.35)';
    }
    ctx.lineWidth = 0.8 + rand() * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx, y + dy);
    ctx.stroke();

    if (i % 2 === 0) {
      bCtx.lineWidth = 1;
      bCtx.beginPath();
      bCtx.moveTo(x, y);
      bCtx.lineTo(x + dx, y + dy);
      bCtx.stroke();
    }
  }

  // 6. Crisp slightly weathered white chalk pitch lines
  ctx.strokeStyle = 'rgba(240, 242, 236, 0.92)';
  ctx.lineWidth = Math.max(3, sX(0.16));
  ctx.lineCap = 'square';

  const left = toX(-fieldW / 2);
  const right = toX(fieldW / 2);
  const top = toY(-fieldL / 2);
  const bottom = toY(fieldL / 2);

  // Outer boundary
  ctx.strokeRect(left, top, right - left, bottom - top);

  // Halfway line
  ctx.beginPath();
  ctx.moveTo(left, toY(0));
  ctx.lineTo(right, toY(0));
  ctx.stroke();

  // Center circle & spot
  ctx.beginPath();
  ctx.ellipse(toX(0), toY(0), sX(9.15), sY(9.15), 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(242, 244, 238, 0.94)';
  ctx.beginPath();
  ctx.ellipse(toX(0), toY(0), sX(0.32), sY(0.32), 0, 0, Math.PI * 2);
  ctx.fill();

  // Penalty areas & 6-yard boxes (both ends)
  const drawPenaltyEnd = (dir) => {
    // dir = -1 (attacking north goal, Z = -52.5), +1 (south goal, Z = +52.5)
    const goalLineZ = dir * (fieldL / 2);
    const boxZ = dir * (fieldL / 2 - 16.5);
    const sixZ = dir * (fieldL / 2 - 5.5);
    const penZ = dir * (fieldL / 2 - 11);

    const bTop = Math.min(toY(goalLineZ), toY(boxZ));
    const bH = Math.abs(toY(goalLineZ) - toY(boxZ));
    ctx.strokeRect(toX(-20.16), bTop, sX(40.32), bH);

    const sTop = Math.min(toY(goalLineZ), toY(sixZ));
    const sH = Math.abs(toY(goalLineZ) - toY(sixZ));
    ctx.strokeRect(toX(-9.16), sTop, sX(18.32), sH);

    // Penalty spot
    ctx.beginPath();
    ctx.ellipse(toX(0), toY(penZ), sX(0.28), sY(0.28), 0, 0, Math.PI * 2);
    ctx.fill();

    // Penalty arc (D)
    const arcRadiusY = sY(9.15);
    const arcRadiusX = sX(9.15);
    const halfAngle = Math.acos(5.5 / 9.15);
    ctx.beginPath();
    if (dir === -1) {
      ctx.ellipse(
        toX(0),
        toY(penZ),
        arcRadiusX,
        arcRadiusY,
        0,
        Math.PI * 0.5 - halfAngle,
        Math.PI * 0.5 + halfAngle
      );
    } else {
      ctx.ellipse(
        toX(0),
        toY(penZ),
        arcRadiusX,
        arcRadiusY,
        0,
        -Math.PI * 0.5 - halfAngle,
        -Math.PI * 0.5 + halfAngle
      );
    }
    ctx.stroke();
  };

  drawPenaltyEnd(-1);
  drawPenaltyEnd(1);

  // Corner arcs
  const cr = sX(1.1);
  const drawCorner = (x, y, a0, a1) => {
    ctx.beginPath();
    ctx.arc(x, y, cr, a0, a1);
    ctx.stroke();
  };
  drawCorner(left, top, 0, Math.PI * 0.5);
  drawCorner(right, top, Math.PI * 0.5, Math.PI);
  drawCorner(left, bottom, -Math.PI * 0.5, 0);
  drawCorner(right, bottom, Math.PI, Math.PI * 1.5);

  // Light grass blades slightly overlapping white chalk for realism
  for (let i = 0; i < 6500; i++) {
    const x = rand() * W;
    const y = rand() * H;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(72, 98, 36, 0.25)' : 'rgba(98, 122, 46, 0.22)';
    ctx.fillRect(x, y, 2, 2);
  }

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = 16;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.anisotropy = 8;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.anisotropy = 8;

  return { albedo, bump, roughness, totalW, totalL };
}

/**
 * High-visibility yellow/magenta/black soccer ball matching the reference thumbnail.
 */
export function createMatchBallTexture() {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');

  // High-contrast vivid neon-yellow match ball base (pops clearly against grass at any distance!)
  ctx.fillStyle = '#fff52e';
  ctx.fillRect(0, 0, S, S);

  // Subtle leather grain
  const rand = seededRand(99);
  for (let i = 0; i < 4000; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,235,0.12)' : 'rgba(140,110,0,0.06)';
    ctx.fillRect(rand() * S, rand() * S, 2, 2);
  }

  // Bold pitch-black & vibrant magenta-crimson geometric panels with white rim contrast
  const drawChevronBand = (offsetX, offsetY, rot) => {
    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.rotate(rot);

    ctx.fillStyle = '#0d0f12';
    ctx.beginPath();
    ctx.moveTo(-128, -48);
    ctx.lineTo(0, -118);
    ctx.lineTo(128, -48);
    ctx.lineTo(86, 10);
    ctx.lineTo(0, -42);
    ctx.lineTo(-86, 10);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#eb175e';
    ctx.beginPath();
    ctx.moveTo(-116, 14);
    ctx.lineTo(0, -28);
    ctx.lineTo(116, 14);
    ctx.lineTo(90, 62);
    ctx.lineTo(0, 18);
    ctx.lineTo(-90, 62);
    ctx.closePath();
    ctx.fill();

    // Crisp white accent seam for instant spin visibility
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.restore();
  };

  for (let r = 0; r < 3; r++) {
    for (let col = 0; col < 4; col++) {
      const cx = (col + (r % 2) * 0.5) * (S / 4);
      const cy = 190 + r * 310;
      drawChevronBand(cx, cy, (r + col) * 0.65);
    }
  }

  // Subtle curved seam lines
  ctx.strokeStyle = 'rgba(35, 35, 30, 0.35)';
  ctx.lineWidth = 5;
  for (let i = 0; i < 6; i++) {
    const x = (i / 6) * S;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + 90, S * 0.33, x - 90, S * 0.66, x, S);
    ctx.stroke();
  }

  // Light turf scuffing for realism
  for (let i = 0; i < 80; i++) {
    ctx.fillStyle = 'rgba(65, 78, 36, 0.14)';
    ctx.beginPath();
    ctx.ellipse(rand() * S, rand() * S, 8 + rand() * 20, 3 + rand() * 7, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Tapered multi-blade grass tuft alpha texture so 3D grass looks soft and natural (no black squares).
 */
export function createGrassBladeTexture() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);

  const blades = [
    { x: 24, h: 88, tilt: -14, w: 12 },
    { x: 42, h: 108, tilt: -6, w: 11 },
    { x: 64, h: 116, tilt: 2, w: 13 },
    { x: 84, h: 102, tilt: 8, w: 11 },
    { x: 104, h: 82, tilt: 16, w: 12 },
  ];

  blades.forEach((b) => {
    const grad = ctx.createLinearGradient(0, S, 0, S - b.h);
    grad.addColorStop(0, '#4d7029');
    grad.addColorStop(0.55, '#6f9c3d');
    grad.addColorStop(1, '#92b952');
    ctx.fillStyle = grad;

    ctx.beginPath();
    ctx.moveTo(b.x - b.w * 0.5, S);
    ctx.quadraticCurveTo(b.x + b.tilt * 0.4, S - b.h * 0.55, b.x + b.tilt, S - b.h);
    ctx.quadraticCurveTo(b.x + b.tilt * 0.5 + b.w * 0.35, S - b.h * 0.45, b.x + b.w * 0.5, S);
    ctx.closePath();
    ctx.fill();
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Dark-green chain-link perimeter fence alpha texture.
 */
export function createChainLinkTexture() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);

  ctx.strokeStyle = 'rgba(34, 52, 40, 0.82)';
  ctx.lineWidth = 2.4;

  // Diamond weave
  for (let i = -S; i <= S * 2; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + S, S);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i + S, 0);
    ctx.lineTo(i, S);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(30, 3.2);
  tex.anisotropy = 8;
  return tex;
}

/**
 * White woven goal net texture.
 */
export function createGoalNetTexture() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);

  ctx.strokeStyle = 'rgba(245, 247, 245, 0.88)';
  ctx.lineWidth = 4;
  const step = 32;
  for (let i = 0; i <= S; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, S);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(S, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 3.5);
  return tex;
}

/**
 * Singapore school & HDB apartment block facade matching the white/blue/yellow buildings in the video.
 */
export function createBuildingFacadeTexture(variant = 'school') {
  const W = 512;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  // Off-white tropical painted concrete base
  ctx.fillStyle = variant === 'hdb' ? '#e7e8e4' : '#e0e4e8';
  ctx.fillRect(0, 0, W, H);

  // Concrete subtle weathering streaks
  const rand = seededRand(variant === 'hdb' ? 77 : 31);
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.025)' : 'rgba(255,255,255,0.04)';
    ctx.fillRect(rand() * W, rand() * H, 10 + rand() * 30, 30 + rand() * 90);
  }

  if (variant === 'hdb') {
    // Horizontal corridor floors
    const floors = 8;
    const cols = 4;
    const fh = H / floors;
    const cw = W / cols;

    for (let f = 0; f < floors; f++) {
      const y = f * fh;
      // Floor slab ledge
      ctx.fillStyle = '#d3d5d0';
      ctx.fillRect(0, y, W, 6);

      for (let col = 0; col < cols; col++) {
        const x = col * cw;
        // Blue & yellow accent panels matching the right-side block in thumbnail
        if ((f === 2 || f === 3 || f === 5) && col === 1) {
          ctx.fillStyle = '#539be0';
          ctx.fillRect(x + 8, y + 8, cw - 16, fh - 12);
        } else if ((f === 1 || f === 4) && col === 2) {
          ctx.fillStyle = '#ecc846';
          ctx.fillRect(x + 8, y + 8, cw - 16, fh - 12);
        } else {
          // Recessed dark window / corridor bay
          ctx.fillStyle = '#3a4248';
          ctx.fillRect(x + 14, y + 12, cw - 28, fh - 20);
          // Window mullions
          ctx.fillStyle = '#c8cdd2';
          ctx.fillRect(x + cw / 2 - 2, y + 12, 4, fh - 20);
          // Subtle glass sky reflection
          ctx.fillStyle = 'rgba(165, 192, 215, 0.25)';
          ctx.fillRect(x + 16, y + 14, cw / 2 - 20, fh * 0.45);
        }
      }
    }
  } else {
    // School hall / classroom block (white with crisp sky-blue vertical bands & louvered windows)
    ctx.fillStyle = '#4c96d8';
    ctx.fillRect(0, 0, W * 0.14, H);
    ctx.fillRect(W * 0.86, 0, W * 0.14, H);

    const floors = 4;
    const fh = H / floors;
    for (let f = 0; f < floors; f++) {
      const y = f * fh;
      ctx.fillStyle = '#c9d0d6';
      ctx.fillRect(0, y, W, 10);

      if (f === floors - 1) {
        // Ground floor covered corridor arches / pillars
        ctx.fillStyle = '#3b494f';
        ctx.fillRect(W * 0.16, y + 18, W * 0.68, fh - 18);
        ctx.fillStyle = '#dde2e6';
        for (let p = 0; p < 5; p++) {
          ctx.fillRect(W * 0.16 + p * (W * 0.16), y + 14, 14, fh - 14);
        }
      } else {
        // Wide ribbon classroom windows
        for (let w = 0; w < 6; w++) {
          const wx = W * 0.17 + w * (W * 0.112);
          ctx.fillStyle = '#334048';
          ctx.fillRect(wx, y + 26, W * 0.088, fh * 0.44);
          ctx.fillStyle = 'rgba(182, 205, 224, 0.3)';
          ctx.fillRect(wx + 3, y + 29, W * 0.082, fh * 0.22);
        }
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Night-mode emissive window map aligned pixel-for-pixel with createBuildingFacadeTexture.
 * Randomly lights ~45% of apartment & school windows in warm/cool tones while leaving the rest dark.
 */
export function createBuildingNightEmissiveTexture(variant = 'school') {
  const W = 512;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, W, H);

  const rand = seededRand(variant === 'hdb' ? 409 : 211);
  const warmPalette = ['#ffe29a', '#ffd275', '#fff2cc', '#d4ebff'];

  if (variant === 'hdb') {
    const floors = 8;
    const cols = 4;
    const fh = H / floors;
    const cw = W / cols;

    for (let f = 0; f < floors; f++) {
      const y = f * fh;
      for (let col = 0; col < cols; col++) {
        const x = col * cw;
        if (((f === 2 || f === 3 || f === 5) && col === 1) || ((f === 1 || f === 4) && col === 2)) {
          continue;
        }
        if (rand() < 0.48) {
          ctx.fillStyle = warmPalette[Math.floor(rand() * warmPalette.length)];
          ctx.fillRect(x + 16, y + 14, cw - 32, fh - 24);
          ctx.fillStyle = '#181a1e';
          ctx.fillRect(x + cw / 2 - 2, y + 14, 4, fh - 24);
        }
      }
    }
  } else {
    const floors = 4;
    const fh = H / floors;
    for (let f = 0; f < floors; f++) {
      const y = f * fh;
      if (f === floors - 1) {
        ctx.fillStyle = '#806e44';
        ctx.fillRect(W * 0.18, y + 24, W * 0.64, fh * 0.35);
      } else {
        for (let w = 0; w < 6; w++) {
          if (rand() < 0.38) {
            const wx = W * 0.17 + w * (W * 0.112);
            ctx.fillStyle = warmPalette[Math.floor(rand() * warmPalette.length)];
            ctx.fillRect(wx + 2, y + 28, W * 0.084, fh * 0.4);
          }
        }
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Shared procedural breathable athletic fabric micro-weave bump map for jerseys & shorts.
 */
let _fabricBumpCache = null;
export function createFabricBumpTexture() {
  if (_fabricBumpCache) return _fabricBumpCache;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, S, S);

  // Fine athletic piqué mesh weave + subtle vertical rib
  for (let y = 0; y < S; y += 4) {
    for (let x = 0; x < S; x += 4) {
      const alt = ((x >> 2) + (y >> 2)) % 2 === 0;
      ctx.fillStyle = alt ? '#9a9a9a' : '#686868';
      ctx.fillRect(x, y, 2, 2);
      ctx.fillStyle = alt ? '#727272' : '#8e8e8e';
      ctx.fillRect(x + 2, y + 2, 2, 2);
    }
  }

  // Subtle draped fold creases
  const rand = seededRand(812);
  for (let i = 0; i < 18; i++) {
    const x = rand() * S;
    const g = ctx.createLinearGradient(x - 16, 0, x + 16, 0);
    g.addColorStop(0, 'rgba(128,128,128,0)');
    g.addColorStop(0.5, rand() > 0.5 ? 'rgba(175,175,175,0.22)' : 'rgba(85,85,85,0.22)');
    g.addColorStop(1, 'rgba(128,128,128,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 16, 0, 32, S);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  _fabricBumpCache = tex;
  return tex;
}

/**
 * Shared subtle skin micro-pore bump map so skin doesn't look like smooth plastic.
 */
let _skinBumpCache = null;
export function createSkinBumpTexture() {
  if (_skinBumpCache) return _skinBumpCache;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, S, S);
  const rand = seededRand(404);
  for (let i = 0; i < 2400; i++) {
    const v = 114 + Math.floor(rand() * 28);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(rand() * S, rand() * S, 1.5, 1.5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  _skinBumpCache = tex;
  return tex;
}

/**
 * Shared directional hair strand texture for realistic sheen & grain on 3D hair volumes.
 */
const _hairTexCache = new Map();
export function createHairTexture(baseHex) {
  if (_hairTexCache.has(baseHex)) return _hairTexCache.get(baseHex);
  const W = 256;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  const col = new THREE.Color(baseHex);
  const r0 = Math.round(col.r * 255);
  const g0 = Math.round(col.g * 255);
  const b0 = Math.round(col.b * 255);
  ctx.fillStyle = `rgb(${r0},${g0},${b0})`;
  ctx.fillRect(0, 0, W, H);

  const rand = seededRand(baseHex & 0xffff);
  for (let i = 0; i < 900; i++) {
    const x = rand() * W;
    const delta = (rand() - 0.48) * 34;
    const r = Math.min(255, Math.max(0, Math.round(r0 + delta)));
    const g = Math.min(255, Math.max(0, Math.round(g0 + delta * 0.92)));
    const b = Math.min(255, Math.max(0, Math.round(b0 + delta * 0.85)));
    ctx.strokeStyle = `rgba(${r},${g},${b},0.48)`;
    ctx.lineWidth = 0.8 + rand() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (rand() - 0.5) * 14, H * 0.35, x + (rand() - 0.5) * 14, H * 0.7, x + (rand() - 0.5) * 10, H);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  _hairTexCache.set(baseHex, tex);
  return tex;
}

/**
 * Realistic procedural facial albedo map mapped to the custom sculpted head UV
 * (u = 0.5 is front center of face; y = 0 is crown, y = H is chin/neck base).
 */
export function createFaceTexture({ skinHex, hairHex, eyeHex, beardStyle = 0, fadeType = 0, seed = 1 }) {
  const W = 512;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  const rand = seededRand(seed * 97 + 13);

  const skin = new THREE.Color(skinHex);
  const hair = new THREE.Color(hairHex);
  const eye = new THREE.Color(eyeHex);

  const sR = Math.round(skin.r * 255);
  const sG = Math.round(skin.g * 255);
  const sB = Math.round(skin.b * 255);
  const hR = Math.round(hair.r * 255);
  const hG = Math.round(hair.g * 255);
  const hB = Math.round(hair.b * 255);

  const rgb = (r, g, b, a = 1) =>
    `rgba(${Math.min(255, Math.max(0, Math.round(r)))},${Math.min(255, Math.max(0, Math.round(g)))},${Math.min(255, Math.max(0, Math.round(b)))},${a})`;

  // 1. Base skin tone with subtle top-to-bottom natural daylight gradient
  const baseGrad = ctx.createLinearGradient(0, 0, 0, H);
  baseGrad.addColorStop(0, rgb(sR + 6, sG + 4, sB + 2));
  baseGrad.addColorStop(0.55, rgb(sR, sG, sB));
  baseGrad.addColorStop(0.84, rgb(sR - 14, sG - 15, sB - 14));
  baseGrad.addColorStop(1, rgb(sR - 26, sG - 26, sB - 24));
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle natural skin mottled tone & pores
  for (let i = 0; i < 1600; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const d = (rand() - 0.5) * 14;
    ctx.fillStyle = rgb(sR + d, sG + d * 0.85, sB + d * 0.78, 0.12);
    ctx.fillRect(x, y, 2 + rand() * 3, 2 + rand() * 3);
  }

  // Face center coordinates in UV space (u=0.5 -> x=256, eye line ~ y=250)
  const cx = W * 0.5;
  const eyeY = H * 0.49;
  const eyeSep = W * 0.056;
  const noseY = H * 0.585;
  const mouthY = H * 0.665;

  // 2. Warm subsurface blush on cheeks, nose tip, and forehead warmth
  const drawBlush = (x, y, rx, ry, rAdd, gAdd, bAdd, alpha) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
    g.addColorStop(0, rgb(sR + rAdd, sG + gAdd, sB + bAdd, alpha));
    g.addColorStop(1, rgb(sR + rAdd, sG + gAdd, sB + bAdd, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  drawBlush(cx - eyeSep * 1.15, eyeY + 34, 30, 22, 24, -10, -10, 0.24);
  drawBlush(cx + eyeSep * 1.15, eyeY + 34, 30, 22, 24, -10, -10, 0.24);
  drawBlush(cx, noseY - 4, 15, 18, 22, -6, -8, 0.22);
  // Subtle forehead & bridge highlight
  drawBlush(cx, eyeY - 42, 42, 24, 18, 15, 11, 0.22);
  drawBlush(cx, eyeY + 14, 8, 26, 20, 16, 12, 0.26);

  // Subtle cheekbone contour & under-jaw shadow
  drawBlush(cx - eyeSep * 1.55, eyeY + 58, 26, 18, -24, -22, -20, 0.18);
  drawBlush(cx + eyeSep * 1.55, eyeY + 58, 26, 18, -24, -22, -20, 0.18);
  drawBlush(cx, H * 0.8, 70, 28, -28, -26, -24, 0.26);

  // 3. Soft ambient occlusion in eye sockets
  [-1, 1].forEach((side) => {
    const ex = cx + side * eyeSep;
    drawBlush(ex, eyeY + 2, 22, 15, -34, -34, -30, 0.34);

    // Almond sclera (eye white slightly warm/shaded at edges)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ex - 13, eyeY + 1);
    ctx.quadraticCurveTo(ex, eyeY - 9.5, ex + 13, eyeY + 1);
    ctx.quadraticCurveTo(ex, eyeY + 7.5, ex - 13, eyeY + 1);
    ctx.closePath();

    const scleraG = ctx.createRadialGradient(ex, eyeY, 2, ex, eyeY, 14);
    scleraG.addColorStop(0, '#f4f2ef');
    scleraG.addColorStop(0.75, '#e2dcd7');
    scleraG.addColorStop(1, '#baa8a0');
    ctx.fillStyle = scleraG;
    ctx.fill();
    ctx.clip();

    // Iris with limbal ring
    const irisR = 6.2;
    const irisG = ctx.createRadialGradient(ex, eyeY + 0.5, 1.5, ex, eyeY + 0.5, irisR);
    irisG.addColorStop(0, rgb(eye.r * 255 + 22, eye.g * 255 + 16, eye.b * 255 + 10));
    irisG.addColorStop(0.72, rgb(eye.r * 255, eye.g * 255, eye.b * 255));
    irisG.addColorStop(1, '#120e0c');
    ctx.fillStyle = irisG;
    ctx.beginPath();
    ctx.arc(ex, eyeY + 0.5, irisR, 0, Math.PI * 2);
    ctx.fill();

    // Pupil
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(ex, eyeY + 0.5, 3.0, 0, Math.PI * 2);
    ctx.fill();

    // Specular sky catchlight
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.beginPath();
    ctx.arc(ex + 2.1, eyeY - 1.6, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Upper eyelash line & lid crease
    ctx.strokeStyle = rgb(hR * 0.45, hG * 0.45, hB * 0.45, 0.88);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(ex - 13.5, eyeY + 1.5);
    ctx.quadraticCurveTo(ex, eyeY - 10, ex + 13.5, eyeY + 1.5);
    ctx.stroke();

    // Soft upper eyelid fold
    ctx.strokeStyle = rgb(sR - 46, sG - 46, sB - 42, 0.5);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ex - 12, eyeY - 5);
    ctx.quadraticCurveTo(ex, eyeY - 13.5, ex + 12, eyeY - 5);
    ctx.stroke();

    // Subtle lower lid rim
    ctx.strokeStyle = rgb(sR - 30, sG - 32, sB - 30, 0.42);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(ex - 11, eyeY + 3.2);
    ctx.quadraticCurveTo(ex, eyeY + 8.5, ex + 11, eyeY + 3.2);
    ctx.stroke();

    // Natural multi-stroke eyebrows
    ctx.save();
    for (let b = 0; b < 24; b++) {
      const t = b / 23;
      const bx = ex - side * 14 + side * t * 31;
      const arch = Math.sin(t * Math.PI) * 4.2;
      const by = eyeY - 15 - arch + t * 1.4;
      ctx.strokeStyle = rgb(hR, hG, hB, 0.55 + (1 - Math.abs(t - 0.5)) * 0.35);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(bx, by + 2.5);
      ctx.lineTo(bx + side * 3.5, by - 2.2);
      ctx.stroke();
    }
    ctx.restore();
  });

  // 4. Nose shading, alae & nostrils
  drawBlush(cx, noseY + 5, 16, 8, -36, -36, -34, 0.36);
  ctx.fillStyle = rgb(sR - 72, sG - 74, sB - 68, 0.72);
  ctx.beginPath();
  ctx.ellipse(cx - 7.5, noseY + 4, 4.2, 2.3, -0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx + 7.5, noseY + 4, 4.2, 2.3, 0.22, 0, Math.PI * 2);
  ctx.fill();

  // Philtrum shadow
  ctx.fillStyle = rgb(sR - 22, sG - 22, sB - 20, 0.24);
  ctx.fillRect(cx - 3.5, noseY + 9, 7, 14);

  // 5. Realistic Lips (upper bow, parting line, fuller shaded lower lip)
  const lipR = Math.min(230, sR * 0.88 + 26);
  const lipG = Math.max(40, sG * 0.68);
  const lipB = Math.max(40, sB * 0.68);

  // Upper lip
  ctx.fillStyle = rgb(lipR - 14, lipG - 14, lipB - 12, 0.88);
  ctx.beginPath();
  ctx.moveTo(cx - 21, mouthY);
  ctx.quadraticCurveTo(cx - 8, mouthY - 7.5, cx, mouthY - 4.2);
  ctx.quadraticCurveTo(cx + 8, mouthY - 7.5, cx + 21, mouthY);
  ctx.quadraticCurveTo(cx, mouthY + 2.2, cx - 21, mouthY);
  ctx.closePath();
  ctx.fill();

  // Lower lip
  ctx.fillStyle = rgb(lipR + 8, lipG + 2, lipB + 2, 0.86);
  ctx.beginPath();
  ctx.moveTo(cx - 19, mouthY + 0.5);
  ctx.quadraticCurveTo(cx, mouthY + 12.5, cx + 19, mouthY + 0.5);
  ctx.quadraticCurveTo(cx, mouthY + 2.2, cx - 19, mouthY + 0.5);
  ctx.closePath();
  ctx.fill();

  // Mouth parting crease & corner shadows
  ctx.strokeStyle = rgb(sR - 86, sG - 84, sB - 78, 0.78);
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(cx - 21.5, mouthY + 0.2);
  ctx.quadraticCurveTo(cx, mouthY + 2.5, cx + 21.5, mouthY + 0.2);
  ctx.stroke();

  // Subtle under-lip chin cleft shadow
  drawBlush(cx, mouthY + 15, 16, 6, -32, -32, -30, 0.34);

  // 6. Optional facial hair (stubble / short athletic beard / goatee)
  if (beardStyle > 0) {
    const density = beardStyle === 1 ? 480 : beardStyle === 2 ? 1200 : 850;
    const alpha = beardStyle === 1 ? 0.24 : beardStyle === 2 ? 0.45 : 0.38;
    for (let i = 0; i < density; i++) {
      let x, y;
      if (beardStyle === 3) {
        // Goatee + mustache
        if (rand() < 0.35) {
          x = cx + (rand() - 0.5) * 44;
          y = mouthY - 9 + rand() * 8;
        } else {
          x = cx + (rand() - 0.5) * 46;
          y = mouthY + 8 + rand() * 44;
        }
      } else {
        // Full jaw stubble or athletic short beard
        const ang = (rand() - 0.5) * Math.PI * 1.15;
        const dist = 24 + rand() * 54;
        x = cx + Math.sin(ang) * (dist * 1.15);
        y = mouthY - 8 + Math.cos(ang * 0.7) * (rand() * 58);
        // Keep mouth clear
        if (Math.abs(x - cx) < 22 && Math.abs(y - mouthY) < 9) continue;
      }
      ctx.fillStyle = rgb(hR, hG, hB, alpha * (0.6 + rand() * 0.4));
      ctx.fillRect(x, y, 1.5, 2.5);
    }
  }

  // 7. Scalp hairline, temple fade & back-of-head buzz so 3D hair blends cleanly
  const topHairGrad = ctx.createLinearGradient(0, 0, 0, H * 0.44);
  topHairGrad.addColorStop(0, rgb(hR, hG, hB, 0.96));
  topHairGrad.addColorStop(0.68, rgb(hR, hG, hB, 0.92));
  topHairGrad.addColorStop(1, rgb(hR, hG, hB, 0));
  ctx.fillStyle = topHairGrad;
  ctx.fillRect(0, 0, W, H * 0.34);

  // Back of head hair coverage (u < 0.28 or u > 0.72) down to nape
  const backFadeH = fadeType === 0 ? H * 0.56 : H * 0.65;
  const backGrad = ctx.createLinearGradient(0, H * 0.25, 0, backFadeH);
  backGrad.addColorStop(0, rgb(hR, hG, hB, 0.95));
  backGrad.addColorStop(0.6, rgb(hR, hG, hB, fadeType === 0 ? 0.48 : 0.84));
  backGrad.addColorStop(1, rgb(hR, hG, hB, 0));
  ctx.fillStyle = backGrad;
  ctx.fillRect(0, H * 0.22, W * 0.31, backFadeH - H * 0.22);
  ctx.fillRect(W * 0.69, H * 0.22, W * 0.31, backFadeH - H * 0.22);

  // Crisp sideburns in front of ears
  [-1, 1].forEach((side) => {
    const sbx = cx + side * W * 0.165;
    const sbGrad = ctx.createLinearGradient(0, H * 0.32, 0, H * 0.56);
    sbGrad.addColorStop(0, rgb(hR, hG, hB, 0.75));
    sbGrad.addColorStop(1, rgb(hR, hG, hB, 0));
    ctx.fillStyle = sbGrad;
    ctx.fillRect(sbx - 7, H * 0.32, 14, H * 0.24);
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

const RED_SQUAD_NAMES = {
  1: 'SANTOSO',
  2: 'PRATAMA',
  3: 'WIJAYA',
  4: 'MAULANA',
  5: 'RAMADHAN',
  6: 'NUGROHO',
  7: 'FAUZAN',
  8: 'KUSUMA',
  9: 'HIDAYAT',
  10: 'SAPUTRA',
  11: 'WASONO',
};

const WHITE_SQUAD_NAMES = {
  1: 'TAN',
  2: 'LIM',
  3: 'RAHMAN',
  4: 'CHONG',
  5: 'FARHAN',
  6: 'LEE',
  7: 'AMIR',
  8: 'WONG',
  9: 'DANIAL',
  10: 'SYAFIQ',
  11: 'HAKIM',
};

/**
 * Broadcast-grade Jersey texture aligned to sculpted torso UV:
 * u = 0.25 -> FRONT CHEST (crest, athletic mark, sponsor, collar placket)
 * u = 0.75 -> BACK (squad player name + bold squad number + nape stripe)
 * u = 0.0 / 0.5 -> under-arm breathable mesh side panels.
 */
export function createJerseyTexture(team, number) {
  const W = 1024;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  const frontX = W * 0.25;
  const backX = W * 0.75;

  const isRed = team === 'red';
  const isWhite = team === 'white';

  // 1. Base fabric gradient + subtle athletic jacquard pattern
  const g = ctx.createLinearGradient(0, 0, 0, H);
  if (isRed) {
    g.addColorStop(0, '#dc2225');
    g.addColorStop(0.55, '#c4161b');
    g.addColorStop(1, '#9a1015');
  } else if (isWhite) {
    g.addColorStop(0, '#fbfcfe');
    g.addColorStop(0.65, '#edf2f7');
    g.addColorStop(1, '#dce3ec');
  } else {
    g.addColorStop(0, '#1f282e');
    g.addColorStop(0.55, '#151c20');
    g.addColorStop(1, '#0e1316');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Subtle diagonal tonal jacquard stripes (modern pro kit texture)
  ctx.save();
  ctx.strokeStyle = isWhite ? 'rgba(30, 118, 210, 0.055)' : isRed ? 'rgba(255, 255, 255, 0.045)' : 'rgba(217, 234, 44, 0.06)';
  ctx.lineWidth = 14;
  for (let i = -H; i < W + H; i += 34) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + H * 0.45, H);
    ctx.stroke();
  }
  ctx.restore();

  // 2. Breathable mesh side ventilation panels along u = 0, 0.5, 1.0
  const sideCol = isRed ? 'rgba(22, 24, 28, 0.65)' : isWhite ? 'rgba(31, 136, 229, 0.85)' : 'rgba(217, 234, 44, 0.85)';
  [0, W * 0.5, W].forEach((sx) => {
    ctx.fillStyle = sideCol;
    ctx.fillRect(sx - 24, H * 0.2, 48, H * 0.8);
    // Micro-perforation dots on side panel
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let py = H * 0.24; py < H * 0.96; py += 12) {
      for (let px = sx - 16; px <= sx + 16; px += 10) {
        ctx.fillRect(px, py, 3, 3);
      }
    }
  });

  // 3. Shoulder athletic trim & ribbed collar band at top
  const trimCol = isRed ? '#16191e' : isWhite ? '#1b7dd8' : '#d9ea2c';
  const trimAccent = isRed ? '#f5f6f7' : isWhite ? '#0f2c52' : '#101417';
  ctx.fillStyle = trimCol;
  ctx.fillRect(0, 0, W, 38);
  ctx.fillStyle = trimAccent;
  ctx.fillRect(0, 36, W, 6);

  // V-neck collar notch on front center
  ctx.fillStyle = trimCol;
  ctx.beginPath();
  ctx.moveTo(frontX - 58, 0);
  ctx.lineTo(frontX, 74);
  ctx.lineTo(frontX + 58, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = trimAccent;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Shoulder stripes running over deltoids
  [frontX - 165, frontX + 145, backX - 165, backX + 145].forEach((sx) => {
    ctx.fillStyle = isWhite ? '#1b7dd8' : isRed ? 'rgba(255,255,255,0.85)' : '#d9ea2c';
    ctx.fillRect(sx, 0, 10, 118);
    ctx.fillRect(sx + 16, 0, 7, 104);
  });

  // 4. FRONT CHEST: Club crest (left chest = frontX + 76) & brand mark (right chest = frontX - 76)
  const crestX = frontX + 74;
  const crestY = H * 0.34;
  ctx.save();
  ctx.translate(crestX, crestY);
  // Shield crest
  ctx.fillStyle = isRed ? '#161a20' : isWhite ? '#15427d' : '#11161a';
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(20, -18);
  ctx.lineTo(18, 8);
  ctx.quadraticCurveTo(0, 26, 0, 26);
  ctx.quadraticCurveTo(0, 26, -18, 8);
  ctx.lineTo(-20, -18);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = isRed ? '#e9c44c' : isWhite ? '#5bb0ff' : '#d9ea2c';
  ctx.lineWidth = 3;
  ctx.stroke();
  // Star above crest
  ctx.fillStyle = isRed ? '#f0cf5a' : '#2f94ee';
  ctx.beginPath();
  ctx.arc(0, -33, 4.5, 0, Math.PI * 2);
  ctx.fill();
  // Inner chevron
  ctx.fillStyle = isRed ? '#e12529' : '#f4f8fc';
  ctx.fillRect(-9, -6, 18, 6);
  ctx.restore();

  // Right chest athletic logo mark
  const logoX = frontX - 74;
  const logoY = H * 0.34;
  ctx.save();
  ctx.translate(logoX, logoY);
  ctx.fillStyle = isWhite ? '#12315a' : isRed ? '#f8f9fa' : '#d9ea2c';
  ctx.beginPath();
  ctx.moveTo(-16, 8);
  ctx.lineTo(-4, -10);
  ctx.lineTo(4, -2);
  ctx.lineTo(16, -12);
  ctx.lineTo(10, 10);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Clean athletic chest sponsor wordmark
  ctx.fillStyle = isWhite ? '#14335c' : isRed ? '#f6f8fa' : '#d9ea2c';
  ctx.font = '700 38px Barlow Condensed, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(isRed ? 'GARUDA AIR' : isWhite ? 'MERLION FC' : 'PRO KEEP', frontX, H * 0.52);
  ctx.fillStyle = isWhite ? 'rgba(20,51,92,0.7)' : 'rgba(255,255,255,0.7)';
  ctx.font = '600 14px Inter, Arial, sans-serif';
  ctx.fillText(isRed ? 'ATHLETICS' : 'CITY UNITED', frontX, H * 0.59);

  // 5. BACK: Squad Name + Large Bold Crisp Number with subtle outline
  const squadName = isRed
    ? (RED_SQUAD_NAMES[number] || `PLAYER ${number}`)
    : (WHITE_SQUAD_NAMES[number] || `PLAYER ${number}`);

  const numColor = isWhite ? '#14335c' : isRed ? '#f7f8f6' : '#d9ea2c';
  const numOutline = isWhite ? 'rgba(255,255,255,0.85)' : 'rgba(10,12,16,0.55)';

  ctx.font = '700 44px Barlow Condensed, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 4;
  ctx.strokeStyle = numOutline;
  ctx.strokeText(squadName, backX, H * 0.25);
  ctx.fillStyle = numColor;
  ctx.fillText(squadName, backX, H * 0.25);

  ctx.font = '700 205px Barlow Condensed, Arial, sans-serif';
  ctx.lineWidth = 7;
  ctx.strokeStyle = numOutline;
  ctx.strokeText(String(number), backX, H * 0.57);
  ctx.fillStyle = numColor;
  ctx.fillText(String(number), backX, H * 0.57);

  // Subtle natural cloth waist shadow & stitched bottom hem
  const hemGrad = ctx.createLinearGradient(0, H * 0.82, 0, H);
  hemGrad.addColorStop(0, 'rgba(0,0,0,0)');
  hemGrad.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = hemGrad;
  ctx.fillRect(0, H * 0.82, W, H * 0.18);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Football shorts fabric texture with side athletic trim & subtle fold shading.
 */
const _shortsTexCache = new Map();
export function createShortsTexture(team) {
  if (_shortsTexCache.has(team)) return _shortsTexCache.get(team);
  const W = 256;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  const isWhite = team === 'white';
  const g = ctx.createLinearGradient(0, 0, 0, H);
  if (isWhite) {
    g.addColorStop(0, '#f4f7fb');
    g.addColorStop(1, '#dde4ee');
  } else {
    g.addColorStop(0, '#22262c');
    g.addColorStop(1, '#121519');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Waistband elastic rib
  ctx.fillStyle = isWhite ? '#dfe6ef' : '#0f1215';
  ctx.fillRect(0, 0, W, 24);

  // Side athletic stripes
  const stripe = team === 'red' ? '#dc2225' : isWhite ? '#1b7dd8' : '#d9ea2c';
  ctx.fillStyle = stripe;
  ctx.fillRect(W * 0.23, 24, 14, H - 36);
  ctx.fillRect(W * 0.72, 24, 14, H - 36);

  // Hem trim
  ctx.fillStyle = stripe;
  ctx.fillRect(0, H - 12, W, 12);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _shortsTexCache.set(team, tex);
  return tex;
}

/**
 * Football sock texture with ribbed knit, horizontal top turnover hoops, and white ankle grip tape.
 */
const _sockTexCache = new Map();
export function createSockTexture(team) {
  if (_sockTexCache.has(team)) return _sockTexCache.get(team);
  const W = 128;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  const base = team === 'red' ? '#f0f2f0' : team === 'white' ? '#1e82db' : '#181d22';
  const hoop = team === 'red' ? '#c8181b' : team === 'white' ? '#f6f9fc' : '#d9ea2c';

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  // Ribbed knit vertical lines
  for (let x = 0; x < W; x += 6) {
    ctx.fillStyle = x % 12 === 0 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)';
    ctx.fillRect(x, 0, 3, H);
  }

  // Turnover top cuff hoops
  ctx.fillStyle = hoop;
  ctx.fillRect(0, 14, W, 16);
  ctx.fillRect(0, 38, W, 8);

  // Athletic white ankle grip tape above the boot collar
  ctx.fillStyle = 'rgba(246, 247, 244, 0.94)';
  ctx.fillRect(0, H - 46, W, 24);
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fillRect(0, H - 46, W, 2);
  ctx.fillRect(0, H - 22, W, 2);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _sockTexCache.set(team, tex);
  return tex;
}

/**
 * Sleek modern football boot synthetic upper texture with speed stripes & lacing detail.
 */
const _bootTexCache = new Map();
export function createBootTexture(hexColor, accentHex) {
  const key = `${hexColor}_${accentHex}`;
  if (_bootTexCache.has(key)) return _bootTexCache.get(key);
  const W = 256;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  const base = new THREE.Color(hexColor);
  const acc = new THREE.Color(accentHex);
  ctx.fillStyle = `#${base.getHexString()}`;
  ctx.fillRect(0, 0, W, H);

  // Synthetic speed gradient & heel counter dark trim
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, 'rgba(0,0,0,0.22)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.08)');
  g.addColorStop(1, 'rgba(0,0,0,0.14)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Dynamic diagonal speed chevrons
  ctx.fillStyle = `#${acc.getHexString()}`;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(64 + i * 24, H);
    ctx.lineTo(106 + i * 24, 18);
    ctx.lineTo(118 + i * 24, 18);
    ctx.lineTo(76 + i * 24, H);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _bootTexCache.set(key, tex);
  return tex;
}


/**
 * Tropical foliage alpha leaf cluster texture for trees & shrubs around the pitch.
 */
export function createFoliageTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);

  const rand = seededRand(515);
  for (let i = 0; i < 85; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * (S * 0.36);
    const x = S / 2 + Math.cos(a) * r;
    const y = S / 2 + Math.sin(a) * r;
    const lw = 14 + rand() * 20;
    const lh = 8 + rand() * 14;
    const shade = rand();
    if (shade < 0.35) ctx.fillStyle = '#2b4720';
    else if (shade < 0.72) ctx.fillStyle = '#3c5e2c';
    else ctx.fillStyle = '#507239';

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rand() * Math.PI * 2);
    ctx.beginPath();
    ctx.ellipse(0, 0, lw, lh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a clean static stadium perimeter board texture ("LEFT WING POV").
 */
export function createLedBoardTexture({
  text = 'LEFT WING POV',
  bgColor = '#141a1e',
  accentColor = '#d92b2b',
  textColor = '#f4f6f3',
} = {}) {
  const W = 1024;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, W, H);

  // Clean top & bottom trim stripes
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, W, 8);
  ctx.fillRect(0, H - 8, W, 8);

  // Subtle sporty diagonal accent
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.moveTo(0, 8);
  ctx.lineTo(38, 8);
  ctx.lineTo(18, H - 8);
  ctx.lineTo(0, H - 8);
  ctx.closePath();
  ctx.fill();

  // Single large readable centered title
  ctx.fillStyle = textColor;
  ctx.font = '700 68px "Barlow Condensed", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.toUpperCase(), W * 0.5, H * 0.52);

  // Panel divider
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.fillRect(W - 4, 0, 4, H);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates a high-impact giant Tifo banner texture behind the goal fence.
 */
export function createTifoBannerTexture({
  title = 'LEFT WING POV',
  subtitle = '',
  bgColor = '#111927',
  accentColor = '#f0d822',
  textColor = '#ffffff',
} = {}) {
  const W = 1024;
  const H = 384;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  // Fabric base gradient
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, bgColor);
  grad.addColorStop(1, '#0b0f14');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Bold stadium banner stripes top & bottom
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, W, 18);
  ctx.fillRect(0, H - 18, W, 18);

  // Subtle inner border frame
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 34, W - 48, H - 68);

  // Subtle woven fabric vertical creases
  for (let i = 0; i < 24; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(i * (W / 24), 18, W / 48, H - 36);
  }

  // Main giant Tifo headline
  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (subtitle) {
    ctx.font = '700 104px "Barlow Condensed", Arial, sans-serif';
    ctx.fillText(title.toUpperCase(), W * 0.5, H * 0.43);
    ctx.fillStyle = accentColor;
    ctx.fillRect(W * 0.34, H * 0.62, W * 0.32, 6);
    ctx.fillStyle = accentColor;
    ctx.font = '700 36px "Barlow Condensed", Arial, sans-serif';
    ctx.fillText(subtitle.toUpperCase(), W * 0.5, H * 0.76);
  } else {
    ctx.font = '700 132px "Barlow Condensed", Arial, sans-serif';
    ctx.fillText(title.toUpperCase(), W * 0.5, H * 0.51);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Giant Tifo-sized Stadium Scoreboard & Match Clock board ("LEFT WING POV").
 * Redraws only when score, clock string, or kit color changes (~1x/sec max, zero FPS cost).
 */
export function createGiantScoreboardTexture() {
  const W = 1024;
  const H = 384;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  let lastKey = '';

  const draw = (
    scoreRed = 0,
    scoreBlue = 0,
    clockStr = '1H 00:00',
    homeHex = '#c81e1e',
    awayHex = '#f1f5f9',
    homeName = 'MERAH',
    awayName = 'PUTIH'
  ) => {
    const key = `${scoreRed}|${scoreBlue}|${clockStr}|${homeHex}|${awayHex}|${homeName}|${awayName}`;
    if (key === lastKey) return;
    lastKey = key;

    // Dark LED stadium board backing
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0f1622');
    bg.addColorStop(1, '#080c12');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Top & bottom stadium accent rails
    ctx.fillStyle = '#f0d822';
    ctx.fillRect(0, 0, W, 14);
    ctx.fillRect(0, H - 14, W, 14);

    // Subtle LED scanline grid
    ctx.fillStyle = 'rgba(255,255,255,0.025)';
    for (let y = 18; y < H - 18; y += 8) {
      ctx.fillRect(0, y, W, 2);
    }

    // Header bar: LEFT WING POV
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(28, 24, W - 56, 66);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 48px "Barlow Condensed", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('LEFT WING POV', W * 0.5, 58);

    // Home team badge + color swatch (left)
    ctx.fillStyle = homeHex;
    ctx.fillRect(46, 124, 24, 114);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(46, 124, 24, 114);

    ctx.fillStyle = '#e5e7eb';
    const homeFontPx = homeName.length > 6 ? 48 : 62;
    ctx.font = `700 ${homeFontPx}px "Barlow Condensed", Arial, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(homeName, 86, 182, 235);

    // Away team badge + color swatch (right)
    ctx.fillStyle = awayHex;
    ctx.fillRect(W - 70, 124, 24, 114);
    ctx.strokeRect(W - 70, 124, 24, 114);

    ctx.fillStyle = '#e5e7eb';
    const awayFontPx = awayName.length > 6 ? 48 : 62;
    ctx.font = `700 ${awayFontPx}px "Barlow Condensed", Arial, sans-serif`;
    ctx.textAlign = 'right';
    ctx.fillText(awayName, W - 86, 182, 235);

    // Center LED score digits
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 132px "Barlow Condensed", Arial, sans-serif';
    ctx.fillText(String(scoreRed), W * 0.39, 186);
    ctx.fillStyle = '#9ca3af';
    ctx.fillText(':', W * 0.5, 178);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(scoreBlue), W * 0.61, 186);

    // Match clock pill underneath
    ctx.fillStyle = 'rgba(240, 216, 34, 0.14)';
    ctx.fillRect(W * 0.33, 268, W * 0.34, 72);
    ctx.strokeStyle = '#f0d822';
    ctx.lineWidth = 3;
    ctx.strokeRect(W * 0.33, 268, W * 0.34, 72);

    ctx.fillStyle = '#f0d822';
    ctx.font = '700 54px "Barlow Condensed", Arial, sans-serif';
    ctx.fillText(clockStr, W * 0.5, 305);

    tex.needsUpdate = true;
  };

  draw();
  return { tex, draw };
}

/**
 * Soft additive radial glow sprite for night-mode stadium floodlights & board spotlights.
 */
export function createFloodlightGlowTexture() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255, 253, 240, 0.95)');
  g.addColorStop(0.22, 'rgba(235, 244, 255, 0.55)');
  g.addColorStop(0.55, 'rgba(180, 212, 255, 0.18)');
  g.addColorStop(1, 'rgba(180, 212, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
