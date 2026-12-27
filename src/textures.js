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

  // 5. Fine grass blade micro-texture (tens of thousands of tiny strokes)
  for (let i = 0; i < 65000; i++) {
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

  // Vibrant match yellow base
  ctx.fillStyle = '#efd21d';
  ctx.fillRect(0, 0, S, S);

  // Subtle leather grain
  const rand = seededRand(99);
  for (let i = 0; i < 6000; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,250,200,0.08)' : 'rgba(130,100,0,0.08)';
    ctx.fillRect(rand() * S, rand() * S, 2, 2);
  }

  // Bold dark charcoal & magenta geometric graphic chevrons/panels
  const drawChevronBand = (offsetX, offsetY, rot) => {
    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.rotate(rot);

    ctx.fillStyle = '#1b1d20';
    ctx.beginPath();
    ctx.moveTo(-120, -45);
    ctx.lineTo(0, -110);
    ctx.lineTo(120, -45);
    ctx.lineTo(82, 8);
    ctx.lineTo(0, -40);
    ctx.lineTo(-82, 8);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#c81d62';
    ctx.beginPath();
    ctx.moveTo(-110, 12);
    ctx.lineTo(0, -28);
    ctx.lineTo(110, 12);
    ctx.lineTo(86, 56);
    ctx.lineTo(0, 16);
    ctx.lineTo(-86, 56);
    ctx.closePath();
    ctx.fill();

    // Seam highlight
    ctx.strokeStyle = 'rgba(30,30,30,0.65)';
    ctx.lineWidth = 4;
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
 * Jersey texture with realistic fabric weave, collar/shoulder trim, chest crest, and back number.
 */
export function createJerseyTexture(team, number) {
  const W = 512;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  if (team === 'red') {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#de2323');
    g.addColorStop(0.6, '#c21818');
    g.addColorStop(1, '#9e1212');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Crisp dark collar + subtle side panel accent
    ctx.fillStyle = '#181a1d';
    ctx.fillRect(0, 0, W, 30);
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.fillRect(0, 28, W, 5);
  } else if (team === 'white') {
    // Bright crisp White kit with sky-blue athletic shoulder accents for high pitch visibility
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.65, '#f2f5f9');
    g.addColorStop(1, '#e1e7ef');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Sky-blue collar & athletic shoulder stripes
    ctx.fillStyle = '#1f88e5';
    ctx.fillRect(0, 0, W, 30);
    ctx.fillStyle = '#1f88e5';
    ctx.fillRect(36, 0, 14, 150);
    ctx.fillRect(60, 0, 10, 140);
    ctx.fillRect(W - 50, 0, 14, 150);
    ctx.fillRect(W - 70, 0, 10, 140);
    // Subtle cyan side panels
    ctx.fillStyle = 'rgba(31, 136, 229, 0.22)';
    ctx.fillRect(0, 140, 26, H - 140);
    ctx.fillRect(W - 26, 140, 26, H - 140);
  } else {
    // Goalkeeper bright neon-lime / charcoal kit for clear distinction
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#1e2428');
    g.addColorStop(1, '#121619');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#d9ea2c';
    ctx.fillRect(0, 0, W, 24);
  }

  // Subtle vertical jersey rib & cloth fold shading
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.03)' : 'rgba(255,255,255,0.035)';
    ctx.fillRect(i * (W / 16), 0, W / 32, H);
  }

  // Subtle horizontal chest stripe & small embroidered crest on front (left half of cylinder UV)
  ctx.fillStyle = team === 'white' ? '#14335c' : '#f4f6f3';
  ctx.font = '700 185px Barlow Condensed, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(number), W / 2, H * 0.56);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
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
