import * as THREE from 'three';
import {
  createPitchTextures,
  createGrassBladeTexture,
  createChainLinkTexture,
  createGoalNetTexture,
  createBuildingFacadeTexture,
  createFoliageTexture,
  createLedBoardTexture,
  createTifoBannerTexture,
} from './textures.js';

export const PITCH = {
  width: 68, // X: -34 .. 34
  length: 105, // Z: -52.5 .. 52.5
  halfW: 34,
  halfL: 52.5,
  goalWidth: 7.32,
  goalHeight: 2.44,
  goalDepth: 2.1,
};

/**
 * Overcast bright tropical daylight sky dome with soft drifting stratified clouds.
 */
function createOvercastSky() {
  const geo = new THREE.SphereGeometry(280, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.05;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = max(dir.y, 0.0);

        // Soft overcast silver-blue sky matching Singapore daylight in video
        vec3 horizon = vec3(0.84, 0.87, 0.90);
        vec3 zenith = vec3(0.62, 0.70, 0.80);
        vec3 sky = mix(horizon, zenith, pow(h, 0.65));

        if (dir.y > 0.02) {
          vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.15 + vec2(uTime * 0.008, uTime * 0.003);
          float c1 = fbm(cloudUv);
          float c2 = fbm(cloudUv * 2.2 - vec2(uTime * 0.005, 0.0));
          float clouds = smoothstep(0.36, 0.78, c1 * 0.72 + c2 * 0.28);
          vec3 cloudBright = vec3(0.93, 0.94, 0.96);
          vec3 cloudShade = vec3(0.71, 0.75, 0.81);
          vec3 cloudCol = mix(cloudShade, cloudBright, smoothstep(0.3, 0.8, c2));
          sky = mix(sky, cloudCol, clouds * 0.78 * smoothstep(0.02, 0.22, dir.y));
        }

        // Subtle diffused sun disc behind cloud deck
        vec3 sunDir = normalize(vec3(0.35, 0.62, -0.58));
        float sunGlow = pow(max(dot(dir, sunDir), 0.0), 12.0);
        sky += vec3(0.11, 0.11, 0.10) * sunGlow;

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  return { mesh, material: mat };
}

/**
 * Instanced 3D tapered grass blade tufts (alpha-cutout blades so zero dark rectangles appear).
 */
function createGrassTufts() {
  const count = 900;
  const bladeTex = createGrassBladeTexture();
  const bladeGeo = new THREE.PlaneGeometry(0.28, 0.16);
  bladeGeo.translate(0, 0.075, 0);

  const bladeMat = new THREE.MeshBasicMaterial({
    map: bladeTex,
    transparent: true,
    alphaTest: 0.25,
    side: THREE.DoubleSide,
  });

  const inst = new THREE.InstancedMesh(bladeGeo, bladeMat, count);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  let s = 1337;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  for (let i = 0; i < count; i++) {
    let x, z;
    if (i < count * 0.6) {
      x = -33.5 + rand() * 34;
      z = -48 + rand() * 58;
    } else {
      x = -33.5 + rand() * 67;
      z = -48 + rand() * 96;
    }

    // Skip heavily worn dirt goalmouths
    if (Math.abs(x) < 6.0 && Math.abs(z) > 47.0) {
      x = -26 + rand() * 52;
      z = -40 + rand() * 80;
    }

    dummy.position.set(x, 0, z);
    dummy.rotation.y = rand() * Math.PI;
    const sc = 0.72 + rand() * 0.75;
    dummy.scale.set(sc, sc * (0.7 + rand() * 0.55), sc);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);

    const tint = rand();
    if (tint < 0.45) color.setHex(0xcbe0aa);
    else if (tint < 0.8) color.setHex(0xe2f0c4);
    else color.setHex(0xf2ecc4);
    inst.setColorAt(i, color);
  }

  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.receiveShadow = false;
  inst.castShadow = false;
  return inst;
}

/**
 * Regulation white aluminum soccer goal with semi-transparent woven diamond net.
 * Net mesh is returned so it ripples realistically on goal impact!
 */
function createGoal(zPos, facingDir, netTex) {
  const group = new THREE.Group();
  const hw = PITCH.goalWidth / 2;
  const h = PITCH.goalHeight;
  const d = PITCH.goalDepth;
  const backZ = zPos - facingDir * d;

  const postMat = new THREE.MeshStandardMaterial({
    color: 0xf1f3f2,
    roughness: 0.32,
    metalness: 0.45,
  });

  const postRadius = 0.065;
  const postGeo = new THREE.CylinderGeometry(postRadius, postRadius, h, 14);
  const leftPost = new THREE.Mesh(postGeo, postMat);
  leftPost.position.set(-hw, h / 2, zPos);
  leftPost.castShadow = true;
  group.add(leftPost);

  const rightPost = new THREE.Mesh(postGeo, postMat);
  rightPost.position.set(hw, h / 2, zPos);
  rightPost.castShadow = true;
  group.add(rightPost);

  const crossbarGeo = new THREE.CylinderGeometry(postRadius, postRadius, PITCH.goalWidth + postRadius * 2, 14);
  crossbarGeo.rotateZ(Math.PI / 2);
  const crossbar = new THREE.Mesh(crossbarGeo, postMat);
  crossbar.position.set(0, h, zPos);
  crossbar.castShadow = true;
  group.add(crossbar);

  // Back support frame
  const supMat = new THREE.MeshStandardMaterial({
    color: 0xd6dadd,
    roughness: 0.45,
    metalness: 0.35,
  });
  const backBarGeo = new THREE.CylinderGeometry(0.032, 0.032, PITCH.goalWidth, 8);
  backBarGeo.rotateZ(Math.PI / 2);
  const backBottom = new THREE.Mesh(backBarGeo, supMat);
  backBottom.position.set(0, 0.04, backZ);
  group.add(backBottom);

  const sideGeo = new THREE.CylinderGeometry(0.032, 0.032, d, 8);
  sideGeo.rotateX(Math.PI / 2);
  [-hw, hw].forEach((sx) => {
    const sTop = new THREE.Mesh(sideGeo, supMat);
    sTop.position.set(sx, h - 0.02, zPos - facingDir * (d / 2));
    group.add(sTop);

    const sBot = new THREE.Mesh(sideGeo, supMat);
    sBot.position.set(sx, 0.04, zPos - facingDir * (d / 2));
    group.add(sBot);

    const diag = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, Math.hypot(h, d * 0.45), 8),
      supMat
    );
    diag.position.set(sx, h / 2, backZ + facingDir * (d * 0.22));
    diag.rotation.x = facingDir * 0.34;
    group.add(diag);
  });

  // Woven goal net (with subdivisions for subtle ripple animation)
  const netMat = new THREE.MeshStandardMaterial({
    map: netTex,
    transparent: true,
    alphaTest: 0.12,
    side: THREE.DoubleSide,
    roughness: 0.9,
  });

  const backNetGeo = new THREE.PlaneGeometry(PITCH.goalWidth, h, 12, 6);
  const backNet = new THREE.Mesh(backNetGeo, netMat);
  backNet.position.set(0, h / 2, backZ);
  group.add(backNet);

  const topNetGeo = new THREE.PlaneGeometry(PITCH.goalWidth, d, 10, 4);
  topNetGeo.rotateX(Math.PI / 2);
  const topNet = new THREE.Mesh(topNetGeo, netMat);
  topNet.position.set(0, h - 0.02, zPos - facingDir * (d / 2));
  group.add(topNet);

  const sideNetGeo = new THREE.PlaneGeometry(d, h, 4, 5);
  sideNetGeo.rotateY(Math.PI / 2);
  [-hw, hw].forEach((sx) => {
    const sNet = new THREE.Mesh(sideNetGeo, netMat);
    sNet.position.set(sx, h / 2, zPos - facingDir * (d / 2));
    group.add(sNet);
  });

  return { group, backNet, baseBackZ: backZ, ripple: 0 };
}

/**
 * Tall dark-green chain-link perimeter fence around the pitch.
 */
function createPerimeterFence(chainTex) {
  const group = new THREE.Group();
  const fx = PITCH.halfW + 4.8;
  const fz = PITCH.halfL + 5.2;
  const fenceH = 5.4;

  const meshMat = new THREE.MeshStandardMaterial({
    map: chainTex,
    transparent: true,
    alphaTest: 0.25,
    side: THREE.DoubleSide,
    roughness: 0.75,
    metalness: 0.3,
  });

  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x203125,
    roughness: 0.65,
    metalness: 0.45,
  });

  const addFenceRun = (x1, z1, x2, z2) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const angle = Math.atan2(x2 - x1, z2 - z1);

    const runTex = chainTex.clone();
    runTex.needsUpdate = true;
    runTex.repeat.set(Math.max(4, len / 3.4), 3.0);
    const mat = meshMat.clone();
    mat.map = runTex;

    const panel = new THREE.Mesh(new THREE.PlaneGeometry(len, fenceH), mat);
    panel.position.set((x1 + x2) / 2, fenceH / 2, (z1 + z2) / 2);
    panel.rotation.y = angle + Math.PI / 2;
    group.add(panel);

    // Top and mid rails
    [fenceH, fenceH * 0.5, 0.1].forEach((ry) => {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, len, 6), poleMat);
      rail.rotation.z = Math.PI / 2;
      rail.rotation.y = angle + Math.PI / 2;
      rail.position.set((x1 + x2) / 2, ry, (z1 + z2) / 2);
      group.add(rail);
    });

    // Steel poles every ~6.5m
    const posts = Math.ceil(len / 6.5);
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      const px = x1 + (x2 - x1) * t;
      const pz = z1 + (z2 - z1) * t;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, fenceH + 0.12, 8), poleMat);
      pole.position.set(px, fenceH / 2, pz);
      pole.castShadow = false;
      group.add(pole);
    }
  };

  addFenceRun(-fx, -fz, fx, -fz);
  addFenceRun(-fx, fz, fx, fz);
  addFenceRun(-fx, -fz, -fx, fz);
  addFenceRun(fx, -fz, fx, fz);

  return group;
}

/**
 * Surrounding Singapore-style school & HDB apartment blocks + blue hardcourt + tropical trees.
 */
function createSurroundings() {
  const group = new THREE.Group();

  const schoolTex = createBuildingFacadeTexture('school');
  const hdbTex = createBuildingFacadeTexture('hdb');
  const foliageTex = createFoliageTexture();

  const schoolMat = new THREE.MeshStandardMaterial({ map: schoolTex, roughness: 0.82 });
  const hdbMat = new THREE.MeshStandardMaterial({ map: hdbTex, roughness: 0.84 });
  const wallWhite = new THREE.MeshStandardMaterial({ color: 0xe3e5e2, roughness: 0.86 });
  const bluePanel = new THREE.MeshStandardMaterial({ color: 0x4b93d6, roughness: 0.72 });
  const yellowPanel = new THREE.MeshStandardMaterial({ color: 0xe8c443, roughness: 0.72 });
  const concreteGround = new THREE.MeshStandardMaterial({ color: 0x9ea39d, roughness: 0.92 });
  const blueCourt = new THREE.MeshStandardMaterial({ color: 0x2e6cb0, roughness: 0.78 });

  // Outer concrete ground plane so no floating void exists
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), concreteGround);
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.06;
  group.add(outer);

  // Adjacent blue multi-purpose school court behind the north goal fence (matches thumbnail!)
  const court = new THREE.Mesh(new THREE.PlaneGeometry(52, 26), blueCourt);
  court.rotation.x = -Math.PI / 2;
  court.position.set(6, -0.02, -73);
  group.add(court);

  // School sports hall behind north goal left side (large white block with blue top band)
  const addBlock = (w, h, d, x, z, mat, rotY = 0) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    b.position.set(x, h / 2, z);
    b.rotation.y = rotY;
    b.castShadow = false;
    b.receiveShadow = true;
    group.add(b);
    return b;
  };

  // Large white school hall (top-left of reference video)
  addBlock(46, 22, 22, -26, -86, wallWhite);
  const hallStripe = new THREE.Mesh(new THREE.BoxGeometry(46.2, 3.2, 22.2), bluePanel);
  hallStripe.position.set(-26, 20.4, -86);
  group.add(hallStripe);

  // Classroom wing behind north goal center
  addBlock(54, 15, 16, 24, -92, schoolMat);

  // HDB Apartment Blocks on the right / northeast (white with blue & yellow accent panels)
  addBlock(30, 34, 16, 62, -62, hdbMat, -0.2);
  addBlock(26, 40, 16, 70, -18, hdbMat, 0.08);
  addBlock(32, 36, 16, 68, 28, hdbMat, -0.05);

  // West side school / residential blocks behind left wing
  addBlock(22, 18, 44, -64, -30, schoolMat);
  addBlock(22, 30, 34, -68, 24, hdbMat);

  // South end distant HDB blocks
  addBlock(48, 32, 18, -18, 86, hdbMat);
  addBlock(40, 26, 16, 36, 84, schoolMat);

  // Yellow & blue vertical architectural fins matching right block in thumbnail
  const fin1 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 24, 0.8), yellowPanel);
  fin1.position.set(53, 12, -53);
  group.add(fin1);

  // Tropical trees & hedges flanking the far perimeter fence
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3b2b, roughness: 0.94 });
  const leafMat = new THREE.MeshStandardMaterial({
    map: foliageTex,
    transparent: true,
    alphaTest: 0.25,
    side: THREE.DoubleSide,
    roughness: 0.9,
  });

  const addTree = (x, z, scale = 1) => {
    const tGroup = new THREE.Group();
    const h = 4.2 * scale;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * scale, 0.28 * scale, h, 7), trunkMat);
    trunk.position.y = h / 2;
    tGroup.add(trunk);

    // Crossed lush foliage cards for airy realistic tropical canopy
    for (let i = 0; i < 6; i++) {
      const card = new THREE.Mesh(new THREE.PlaneGeometry(4.4 * scale, 3.8 * scale), leafMat);
      card.position.set(
        (Math.sin(i * 1.9) * 0.9) * scale,
        h + (0.6 + (i % 3) * 0.65) * scale,
        (Math.cos(i * 1.9) * 0.9) * scale
      );
      card.rotation.y = (i / 6) * Math.PI * 2;
      card.rotation.x = (i % 2 === 0 ? 1 : -1) * 0.22;
      tGroup.add(card);
    }

    tGroup.position.set(x, 0, z);
    group.add(tGroup);
  };

  // North treeline & right/left wing bushes
  const treeCoords = [
    [-44, -64, 1.0], [-36, -63, 0.85], [34, -64, 1.1], [44, -62, 0.95], [50, -52, 1.0],
    [46, -34, 1.15], [47, -14, 1.0], [46, 12, 1.1], [45, 38, 0.95],
    [-44, -44, 0.95], [-45, -18, 1.05], [-45, 10, 0.95], [-44, 38, 1.05],
    [-28, 66, 1.1], [16, 66, 1.0], [34, 65, 1.15],
  ];
  treeCoords.forEach(([x, z, sc]) => addTree(x, z, sc));

  // Corner flags (yellow/orange realistic thin flex poles)
  const flagPoleMat = new THREE.MeshStandardMaterial({ color: 0xf4dc3a, roughness: 0.45 });
  const flagClothMat = new THREE.MeshStandardMaterial({ color: 0xe63a28, side: THREE.DoubleSide, roughness: 0.75 });
  [
    [-PITCH.halfW, -PITCH.halfL],
    [PITCH.halfW, -PITCH.halfL],
    [-PITCH.halfW, PITCH.halfL],
    [PITCH.halfW, PITCH.halfL],
  ].forEach(([cx, cz]) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 6), flagPoleMat);
    pole.position.set(cx, 0.75, cz);
    group.add(pole);

    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.28), flagClothMat);
    cloth.position.set(cx + (cx < 0 ? 0.18 : -0.18), 1.34, cz);
    group.add(cloth);
  });

  return group;
}

/**
 * Perimeter LED advertising boards surrounding all 4 sides of the pitch (between field lines & chain-link fence)
 * + Giant wind-rippling Tifo banners behind BOTH goals (behind the perimeter fence).
 * Automatically loads `/sponsors.json` so sponsor text/images can be updated anytime without touching 3D code.
 */
function createSponsorBoardsAndTifos() {
  const group = new THREE.Group();
  const texLoader = new THREE.TextureLoader();

  const defaultConfig = {
    ledSwitchSeconds: 10,
    ledScrollSpeed: 0.045,
    ledSlides: [
      {
        text: 'PASANG IKLAN DI SINI',
        subtext: 'LEFT WING POV  •  SLOT SPONSOR TERSEDIA',
        bgColor: '#12181c',
        accentColor: '#f0d822',
        textColor: '#ffffff',
        imageUrl: '',
      },
      {
        text: 'LEFT WING POV',
        subtext: 'PASANG IKLAN DI SINI  •  11v11 MATCHDAY',
        bgColor: '#a81414',
        accentColor: '#ffffff',
        textColor: '#ffffff',
        imageUrl: '',
      },
      {
        text: 'SLOT SPONSOR TERSEDIA',
        subtext: 'PASANG IKLAN DI SINI  •  BRAND KAMU DI LAPANGAN',
        bgColor: '#0f2e22',
        accentColor: '#4ade80',
        textColor: '#f4f6f3',
        imageUrl: '',
      },
    ],
    tifoNorth: {
      title: 'PASANG IKLAN DI SINI',
      subtitle: 'SLOT TIFO UTAMA TERSEDIA',
      bgColor: '#111927',
      accentColor: '#f0d822',
      textColor: '#ffffff',
      imageUrl: '',
    },
    tifoSouth: {
      title: 'LEFT WING POV',
      subtitle: 'PASANG IKLAN DI SINI',
      bgColor: '#9e1414',
      accentColor: '#f0d822',
      textColor: '#ffffff',
      imageUrl: '',
    },
  };

  // --- 1. Perimeter LED Boards (placed cleanly between field lines and outer chain-link fence) ---
  const bx = PITCH.halfW + 2.65; // Fence is at halfW + 4.8
  const bz = PITCH.halfL + 2.85; // Fence is at halfL + 5.2
  const boardH = 0.96;
  const boardThick = 0.16;

  const backFrameMat = new THREE.MeshStandardMaterial({
    color: 0x161a1d,
    roughness: 0.72,
    metalness: 0.35,
  });

  // 4 runs: North, South, West, East (each gets its own cloned texture repeat matching its length)
  const boardRuns = [
    { len: bx * 2 - 0.8, x: 0, z: -bz, rotY: 0, repeatX: 7 },
    { len: bx * 2 - 0.8, x: 0, z: bz, rotY: Math.PI, repeatX: 7 },
    { len: bz * 2 - 0.8, x: -bx, z: 0, rotY: Math.PI / 2, repeatX: 11 },
    { len: bz * 2 - 0.8, x: bx, z: 0, rotY: -Math.PI / 2, repeatX: 11 },
  ];

  const ledMaterials = [];
  let slideTextures = [];
  let currentSlide = 0;
  let slideTimer = 0;
  let switchSeconds = defaultConfig.ledSwitchSeconds;
  let scrollSpeed = defaultConfig.ledScrollSpeed;

  const buildSlideTextures = (slides) =>
    slides.map((s) => {
      if (s.imageUrl) {
        const imgTex = texLoader.load(s.imageUrl);
        imgTex.colorSpace = THREE.SRGBColorSpace;
        imgTex.wrapS = THREE.RepeatWrapping;
        imgTex.wrapT = THREE.ClampToEdgeWrapping;
        return imgTex;
      }
      return createLedBoardTexture(s);
    });

  slideTextures = buildSlideTextures(defaultConfig.ledSlides);

  boardRuns.forEach((run) => {
    // Sturdy dark frame housing
    const frame = new THREE.Mesh(new THREE.BoxGeometry(run.len, boardH, boardThick), backFrameMat);
    frame.position.set(run.x, boardH / 2, run.z);
    frame.rotation.y = run.rotY;
    group.add(frame);

    // Front inward-facing LED display panel (MeshBasicMaterial = super fast, crisp & legible!)
    const tex = slideTextures[0].clone();
    tex.needsUpdate = true;
    tex.repeat.set(run.repeatX, 1);
    const ledMat = new THREE.MeshBasicMaterial({ map: tex });
    ledMaterials.push({ mat: ledMat, repeatX: run.repeatX });

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(run.len, boardH * 0.94), ledMat);
    const nx = Math.sin(run.rotY);
    const nz = Math.cos(run.rotY);
    screen.position.set(run.x + nx * (boardThick * 0.5 + 0.015), boardH / 2, run.z + nz * (boardThick * 0.5 + 0.015));
    screen.rotation.y = run.rotY;
    group.add(screen);
  });

  // --- 2. Giant Wind-Rippling Tifo Banners Behind BOTH Goals (behind the perimeter fence) ---
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e2529, roughness: 0.6, metalness: 0.5 });
  const tifoW = 22.0;
  const tifoH = 7.0;
  const tifoCenterY = 6.2; // Bottom at ~2.7m, top at ~9.7m -> towers cleanly behind goal & fence!

  const makeTifo = (zPos, rotY, tifoCfg) => {
    const tGroup = new THREE.Group();
    tGroup.position.set(0, 0, zPos);
    tGroup.rotation.y = rotY;

    // Steel support poles & top crossbar truss
    const poleH = tifoCenterY + tifoH / 2 + 0.3;
    [-tifoW / 2 - 0.15, 0, tifoW / 2 + 0.15].forEach((px) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, poleH, 8), poleMat);
      pole.position.set(px, poleH / 2, -0.18);
      tGroup.add(pole);
    });
    const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, tifoW + 0.6, 8), poleMat);
    topBar.rotation.z = Math.PI / 2;
    topBar.position.set(0, tifoCenterY + tifoH / 2 + 0.05, -0.08);
    tGroup.add(topBar);

    // Lightweight 10x4 cloth mesh (only 55 vertices -> virtually zero CPU/GPU cost for wind billow!)
    const geo = new THREE.PlaneGeometry(tifoW, tifoH, 10, 4);
    const basePos = new Float32Array(geo.attributes.position.array);
    const mat = new THREE.MeshStandardMaterial({
      map: createTifoBannerTexture(tifoCfg),
      roughness: 0.82,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const cloth = new THREE.Mesh(geo, mat);
    cloth.position.set(0, tifoCenterY, 0);
    tGroup.add(cloth);

    group.add(tGroup);
    return { cloth, geo, basePos, mat };
  };

  const tifoNorth = makeTifo(-(PITCH.halfL + 7.2), 0, defaultConfig.tifoNorth);
  const tifoSouth = makeTifo(PITCH.halfL + 7.2, Math.PI, defaultConfig.tifoSouth);

  const applySlide = (idx) => {
    if (!slideTextures.length) return;
    const baseTex = slideTextures[idx % slideTextures.length];
    ledMaterials.forEach(({ mat, repeatX }) => {
      const prevOffset = mat.map ? mat.map.offset.x : 0;
      const nextTex = baseTex.clone();
      nextTex.needsUpdate = true;
      nextTex.repeat.set(repeatX, 1);
      nextTex.offset.x = prevOffset;
      mat.map?.dispose?.();
      mat.map = nextTex;
      mat.needsUpdate = true;
    });
  };

  const applyTifoCfg = (tifoObj, cfg) => {
    if (!cfg) return;
    if (cfg.imageUrl) {
      texLoader.load(cfg.imageUrl, (imgTex) => {
        imgTex.colorSpace = THREE.SRGBColorSpace;
        tifoObj.mat.map?.dispose?.();
        tifoObj.mat.map = imgTex;
        tifoObj.mat.needsUpdate = true;
      });
    } else {
      tifoObj.mat.map?.dispose?.();
      tifoObj.mat.map = createTifoBannerTexture(cfg);
      tifoObj.mat.needsUpdate = true;
    }
  };

  // Load external `/sponsors.json` so sponsor banners can be updated without code changes
  fetch('/sponsors.json')
    .then((r) => (r.ok ? r.json() : null))
    .then((cfg) => {
      if (!cfg) return;
      if (typeof cfg.ledSwitchSeconds === 'number') switchSeconds = Math.max(3, cfg.ledSwitchSeconds);
      if (typeof cfg.ledScrollSpeed === 'number') scrollSpeed = cfg.ledScrollSpeed;
      if (Array.isArray(cfg.ledSlides) && cfg.ledSlides.length > 0) {
        slideTextures = buildSlideTextures(cfg.ledSlides);
        currentSlide = 0;
        applySlide(0);
      }
      if (cfg.tifoNorth) applyTifoCfg(tifoNorth, cfg.tifoNorth);
      if (cfg.tifoSouth) applyTifoCfg(tifoSouth, cfg.tifoSouth);
    })
    .catch(() => {
      // Fallback to built-in default sponsors cleanly
    });

  return {
    group,
    update(dt, elapsed) {
      // Smooth ultra-lightweight UV scroll & periodic LED slide swap
      ledMaterials.forEach(({ mat }) => {
        if (mat.map) mat.map.offset.x = (mat.map.offset.x + dt * scrollSpeed) % 1;
      });
      slideTimer += dt;
      if (slideTextures.length > 1 && slideTimer >= switchSeconds) {
        slideTimer = 0;
        currentSlide = (currentSlide + 1) % slideTextures.length;
        applySlide(currentSlide);
      }

      // Gentle wind ripple on North & South Tifos (top pinned to bar, lower fabric billows softly)
      [tifoNorth, tifoSouth].forEach((tf, tIdx) => {
        const pos = tf.geo.attributes.position;
        const base = tf.basePos;
        const phaseOff = tIdx * 1.9;
        for (let i = 0; i < pos.count; i++) {
          const bx0 = base[i * 3];
          const by0 = base[i * 3 + 1];
          // Pin top edge (by0 === +tifoH/2 -> pinWeight = 0; bottom edge -> pinWeight = 1)
          const pinWeight = Math.max(0, (tifoH * 0.5 - by0) / tifoH);
          const wave =
            Math.sin(bx0 * 0.34 + elapsed * 2.2 + phaseOff) * 0.24 +
            Math.cos(by0 * 0.55 - elapsed * 1.7 + phaseOff) * 0.09;
          pos.setZ(i, wave * pinWeight * pinWeight);
        }
        pos.needsUpdate = true;
      });
    },
  };
}

/**
 * Assembles the full photorealistic overcast pitch environment.
 */
export function buildEnvironment(scene) {
  // Subtle overcast distance haze
  scene.fog = new THREE.FogExp2(0xcdd6de, 0.0042);

  const sky = createOvercastSky();
  scene.add(sky.mesh);

  // Bright diffused overcast daylight lighting rig matching real GoPro footage
  const hemi = new THREE.HemisphereLight(0xf6f9fc, 0x718d42, 1.75);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfffdf6, 1.55);
  sun.position.set(36, 62, -48);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 175;
  const sc = 62;
  sun.shadow.camera.left = -sc;
  sun.shadow.camera.right = sc;
  sun.shadow.camera.top = sc;
  sun.shadow.camera.bottom = -sc;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  // Broad soft fill light so jerseys, faces, and buildings read bright and natural
  const fill = new THREE.DirectionalLight(0xdce8f4, 0.85);
  fill.position.set(-40, 32, 36);
  scene.add(fill);

  // PBR Pitch Ground
  const pitchTex = createPitchTextures();
  const groundGeo = new THREE.PlaneGeometry(pitchTex.totalW, pitchTex.totalL);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({
    map: pitchTex.albedo,
    bumpMap: pitchTex.bump,
    bumpScale: 0.06,
    roughnessMap: pitchTex.roughness,
    roughness: 0.94,
    metalness: 0.02,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  scene.add(ground);

  // Foreground 3D grass blade tufts
  const tufts = createGrassTufts();
  scene.add(tufts);

  // Goals with rippling nets
  const netTex = createGoalNetTexture();
  const northGoal = createGoal(-PITCH.halfL, 1, netTex); // Attacking goal (away GK defends)
  const southGoal = createGoal(PITCH.halfL, -1, netTex); // Home goal
  scene.add(northGoal.group);
  scene.add(southGoal.group);

  // Tall dark-green chain-link perimeter fence
  const chainTex = createChainLinkTexture();
  const fence = createPerimeterFence(chainTex);
  scene.add(fence);

  // Perimeter LED sponsor boards (before fence) + Giant wind-rippling Tifos behind both goals (after fence)
  const sponsors = createSponsorBoardsAndTifos();
  scene.add(sponsors.group);

  // Surrounding Singapore school & HDB apartment blocks & trees
  const surroundings = createSurroundings();
  scene.add(surroundings);

  return {
    sky,
    northGoal,
    southGoal,
    setGraphicsLighting(isHigh) {
      hemi.intensity = isHigh ? 1.75 : 1.1;
      sun.intensity = isHigh ? 1.55 : 0.98;
      fill.intensity = isHigh ? 0.85 : 0.42;
    },
    update(dt, elapsed) {
      sky.material.uniforms.uTime.value = elapsed;
      sponsors.update(dt, elapsed);

      // Animate goal net ripple after a goal impact
      [northGoal, southGoal].forEach((g) => {
        if (g.ripple > 0.001) {
          g.ripple = Math.max(0, g.ripple - dt * 1.6);
          const wave = Math.sin(elapsed * 18) * g.ripple * 0.42;
          g.backNet.position.z = g.baseBackZ - (g === northGoal ? wave : -wave);
        }
      });
    },
  };
}
