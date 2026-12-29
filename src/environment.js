import * as THREE from 'three';
import {
  createPitchTextures,
  createGrassBladeTexture,
  createChainLinkTexture,
  createGoalNetTexture,
  createBuildingFacadeTexture,
  createBuildingNightEmissiveTexture,
  createFoliageTexture,
  createLedBoardTexture,
  createTifoBannerTexture,
  createGiantScoreboardTexture,
  createFloodlightGlowTexture,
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
      uNight: { value: 0 },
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
      uniform float uNight;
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

        // Day: soft overcast silver-blue sky
        vec3 dayHorizon = vec3(0.84, 0.87, 0.90);
        vec3 dayZenith = vec3(0.62, 0.70, 0.80);
        vec3 daySky = mix(dayHorizon, dayZenith, pow(h, 0.65));

        // Night: deep stadium-lit midnight navy sky
        vec3 nightHorizon = vec3(0.07, 0.11, 0.19);
        vec3 nightZenith = vec3(0.02, 0.04, 0.09);
        vec3 nightSky = mix(nightHorizon, nightZenith, pow(h, 0.55));

        vec3 sky = mix(daySky, nightSky, uNight);

        if (dir.y > 0.02) {
          vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.15 + vec2(uTime * 0.008, uTime * 0.003);
          float c1 = fbm(cloudUv);
          float c2 = fbm(cloudUv * 2.2 - vec2(uTime * 0.005, 0.0));
          float clouds = smoothstep(0.36, 0.78, c1 * 0.72 + c2 * 0.28);
          vec3 dayCloud = mix(vec3(0.71, 0.75, 0.81), vec3(0.93, 0.94, 0.96), smoothstep(0.3, 0.8, c2));
          vec3 nightCloud = mix(vec3(0.05, 0.08, 0.14), vec3(0.11, 0.16, 0.24), smoothstep(0.3, 0.8, c2));
          vec3 cloudCol = mix(dayCloud, nightCloud, uNight);
          sky = mix(sky, cloudCol, clouds * mix(0.78, 0.48, uNight) * smoothstep(0.02, 0.22, dir.y));

          // Crisp stars on clear patches of night sky
          if (uNight > 0.1 && dir.y > 0.08) {
            vec2 starCell = floor(dir.xz / (dir.y + 0.25) * 95.0);
            float starRnd = hash(starCell);
            if (starRnd > 0.992) {
              float twinkle = 0.65 + 0.35 * sin(uTime * 2.5 + starRnd * 100.0);
              sky += vec3(0.75, 0.84, 1.0) * twinkle * (1.0 - clouds * 0.8) * uNight * smoothstep(0.08, 0.25, dir.y);
            }
          }
        }

        // Subtle diffused sun disc behind cloud deck (day only)
        vec3 sunDir = normalize(vec3(0.35, 0.62, -0.58));
        float sunGlow = pow(max(dot(dir, sunDir), 0.0), 12.0);
        sky += vec3(0.11, 0.11, 0.10) * sunGlow * (1.0 - uNight);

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
  const schoolNightTex = createBuildingNightEmissiveTexture('school');
  const hdbNightTex = createBuildingNightEmissiveTexture('hdb');
  const foliageTex = createFoliageTexture();

  const schoolMat = new THREE.MeshStandardMaterial({
    map: schoolTex,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: schoolNightTex,
    emissiveIntensity: 0,
    roughness: 0.82,
  });
  const hdbMat = new THREE.MeshStandardMaterial({
    map: hdbTex,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: hdbNightTex,
    emissiveIntensity: 0,
    roughness: 0.84,
  });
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

  return {
    group,
    setNight(isNight) {
      schoolMat.emissiveIntensity = isNight ? 1.65 : 0;
      hdbMat.emissiveIntensity = isNight ? 1.85 : 0;
    },
  };
}

/**
 * Generates a crisp procedural stadium crowd canvas texture (tiered seats + thousands of fans + concrete stair aisles).
 */
function createStadiumCrowdTexture() {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Dark concrete tier base
  ctx.fillStyle = '#1b222c';
  ctx.fillRect(0, 0, w, h);

  let s = 4201;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  const shirtPalette = [
    '#c81e1e', '#e11d48', '#f1f5f9', '#e2e8f0', '#1d4ed8',
    '#2563eb', '#eab308', '#1e293b', '#334155', '#0f172a', '#16a34a',
  ];
  const skinPalette = ['#e0b594', '#c9936c', '#a9734e', '#7c5136'];

  const rows = 16;
  const rowH = h / rows;

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    // Concrete step shadow + seat back row
    ctx.fillStyle = r % 2 === 0 ? '#232c38' : '#1c242e';
    ctx.fillRect(0, y, w, rowH);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(0, y, w, 2);

    for (let x = 2; x < w - 2; x += 6) {
      // Concrete stairway aisles every 128px
      const modAisle = x % 128;
      if (modAisle < 12) {
        ctx.fillStyle = '#64707d';
        ctx.fillRect(x, y + 1, 6, rowH - 2);
        ctx.fillStyle = '#d9b92b';
        ctx.fillRect(x, y + rowH - 3, 6, 2);
        continue;
      }

      if (rnd() < 0.09) {
        // Empty stadium seat
        ctx.fillStyle = '#1b4a8a';
        ctx.fillRect(x + 1, y + 4, 4, rowH - 6);
        continue;
      }

      // Fan torso + head
      const shirt = shirtPalette[Math.floor(rnd() * shirtPalette.length)];
      const skin = skinPalette[Math.floor(rnd() * skinPalette.length)];
      const jY = (rnd() - 0.5) * 1.6;
      ctx.fillStyle = shirt;
      ctx.fillRect(x, y + 5 + jY, 5, rowH - 6);
      ctx.fillStyle = skin;
      ctx.fillRect(x + 1, y + 2 + jY, 3, 3);
      // Hair dot
      ctx.fillStyle = '#171412';
      ctx.fillRect(x + 1, y + 1 + jY, 3, 1.5);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Grand 4-sided 2-tier European-style stadium ("Stadion Megah") built modularly for mobile performance:
 * - Deep stadium apron turf, lower & upper tiered grandstands with 40,000+ crowd texture,
 * - Mid-tier glowing ribbon fascia, sweeping cantilevered roof with steel trusses,
 * - Continuous roof-rim LED floodlights (brilliant in Night Mode), corner bowl connectors & dugouts.
 */
function createGrandStadium() {
  const group = new THREE.Group();
  group.visible = false;

  const crowdTex = createStadiumCrowdTexture();
  const glowTex = createFloodlightGlowTexture();

  const apronMat = new THREE.MeshStandardMaterial({ color: 0x1e4a2b, roughness: 0.9 });
  const trackMat = new THREE.MeshStandardMaterial({ color: 0x1c3554, roughness: 0.85 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x3b444f, roughness: 0.86, metalness: 0.12 });
  const wallDarkMat = new THREE.MeshStandardMaterial({ color: 0x1d2530, roughness: 0.84, metalness: 0.15 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xd5dce3, roughness: 0.42, metalness: 0.65 });
  const roofUnderMat = new THREE.MeshStandardMaterial({ color: 0x242e3b, roughness: 0.72, metalness: 0.35, side: THREE.DoubleSide });
  const roofTopMat = new THREE.MeshStandardMaterial({ color: 0xdce3ec, roughness: 0.55, metalness: 0.35 });

  const ribbonMat = new THREE.MeshStandardMaterial({
    color: 0x142238,
    emissive: new THREE.Color(0x2d6ee0),
    emissiveIntensity: 0.25,
    roughness: 0.4,
  });
  const roofLampMat = new THREE.MeshStandardMaterial({
    color: 0xe6effa,
    emissive: new THREE.Color(0xf4f9ff),
    emissiveIntensity: 0.18,
    roughness: 0.2,
  });

  const stadiumGlowSprites = [];
  const crowdMats = [];

  // Deep stadium-blue perimeter apron surrounding the pitch
  const outerApron = new THREE.Mesh(new THREE.PlaneGeometry(260, 300), trackMat);
  outerApron.rotation.x = -Math.PI / 2;
  outerApron.position.y = -0.05;
  group.add(outerApron);

  const innerApron = new THREE.Mesh(new THREE.PlaneGeometry(86, 124), apronMat);
  innerApron.rotation.x = -Math.PI / 2;
  innerApron.position.y = -0.02;
  group.add(innerApron);

  const buildStand = ({ len, dist, rotY, isEndStand }) => {
    const sGroup = new THREE.Group();
    sGroup.rotation.y = rotY;
    // Place stand behind local -Z at distance `dist` from pitch center, facing +Z (inward)
    const zFront = -dist;

    // 1. Front retaining wall (pitch-side)
    const frontWall = new THREE.Mesh(new THREE.BoxGeometry(len, 1.9, 0.8), wallDarkMat);
    frontWall.position.set(0, 0.95, zFront);
    sGroup.add(frontWall);

    // 2. Lower Tier sloped crowd deck
    const lowerDepth = 15.5;
    const lowerRise = 10.2;
    const lowerHyp = Math.hypot(lowerDepth, lowerRise);
    const lowerAngle = Math.atan2(lowerRise, lowerDepth);

    const lowTex = crowdTex.clone();
    lowTex.needsUpdate = true;
    lowTex.repeat.set(Math.max(4, Math.round(len / 14)), 1.6);
    const lowMat = new THREE.MeshStandardMaterial({
      map: lowTex,
      roughness: 0.92,
      emissive: new THREE.Color(0x28384e),
      emissiveIntensity: 0.04,
    });
    crowdMats.push(lowMat);

    const lowerDeck = new THREE.Mesh(new THREE.PlaneGeometry(len, lowerHyp), lowMat);
    lowerDeck.position.set(0, 1.9 + lowerRise / 2, zFront - lowerDepth / 2);
    lowerDeck.rotation.x = -(Math.PI / 2 - lowerAngle);
    sGroup.add(lowerDeck);

    // 3. Mid-tier executive fascia / glowing ribbon
    const ribbonY = 1.9 + lowerRise + 0.95;
    const ribbonZ = zFront - lowerDepth - 0.3;
    const ribbon = new THREE.Mesh(new THREE.BoxGeometry(len, 1.9, 1.1), ribbonMat);
    ribbon.position.set(0, ribbonY, ribbonZ);
    sGroup.add(ribbon);

    // 4. Upper Tier sloped crowd deck
    const upperDepth = 16.5;
    const upperRise = 12.8;
    const upperHyp = Math.hypot(upperDepth, upperRise);
    const upperAngle = Math.atan2(upperRise, upperDepth);

    const upTex = crowdTex.clone();
    upTex.needsUpdate = true;
    upTex.repeat.set(Math.max(4, Math.round(len / 14)), 1.9);
    const upMat = new THREE.MeshStandardMaterial({
      map: upTex,
      roughness: 0.92,
      emissive: new THREE.Color(0x28384e),
      emissiveIntensity: 0.04,
    });
    crowdMats.push(upMat);

    const upperDeck = new THREE.Mesh(new THREE.PlaneGeometry(len, upperHyp), upMat);
    upperDeck.position.set(0, ribbonY + 0.95 + upperRise / 2, ribbonZ - upperDepth / 2);
    upperDeck.rotation.x = -(Math.PI / 2 - upperAngle);
    sGroup.add(upperDeck);

    // 5. Rear stadium enclosure wall (blocks sky underneath/behind stands)
    const backH = ribbonY + upperRise + 4.5;
    const backZ = ribbonZ - upperDepth - 0.6;
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(len + 1.2, backH, 1.4), concreteMat);
    backWall.position.set(0, backH / 2, backZ);
    sGroup.add(backWall);

    // 6. Sweeping cantilevered stadium roof
    const roofDepth = lowerDepth + upperDepth + 5.0;
    const roofY = backH - 0.6;
    const roofZ = backZ + roofDepth / 2 - 1.2;
    const roofDeck = new THREE.Mesh(new THREE.BoxGeometry(len + 1.6, 0.85, roofDepth), roofUnderMat);
    roofDeck.position.set(0, roofY, roofZ);
    roofDeck.rotation.x = 0.055; // Slight graceful pitch toward the field
    sGroup.add(roofDeck);

    const roofFascia = new THREE.Mesh(new THREE.BoxGeometry(len + 1.8, 1.4, 0.9), roofTopMat);
    roofFascia.position.set(0, roofY - 1.0, roofZ + roofDepth / 2);
    sGroup.add(roofFascia);

    // Structural roof steel trusses & rear columns every ~18m
    const trussCount = Math.max(4, Math.floor(len / 18));
    for (let i = 0; i <= trussCount; i++) {
      const tx = -len / 2 + (i / trussCount) * len;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.25, roofDepth - 1.5), steelMat);
      beam.position.set(tx, roofY - 0.75, roofZ);
      beam.rotation.x = 0.055;
      sGroup.add(beam);

      const col = new THREE.Mesh(new THREE.BoxGeometry(0.85, backH, 1.2), steelMat);
      col.position.set(tx, backH / 2, backZ + 0.5);
      sGroup.add(col);
    }

    // 7. Continuous Roof-Rim LED Floodlight Strip
    const lampZ = roofZ + roofDepth / 2 - 0.5;
    const lampY = roofY - 1.45;
    const lampBar = new THREE.Mesh(new THREE.BoxGeometry(len * 0.86, 0.55, 0.6), roofLampMat);
    lampBar.position.set(0, lampY, lampZ);
    sGroup.add(lampBar);

    const spriteCount = isEndStand ? 4 : 6;
    for (let i = 0; i < spriteCount; i++) {
      const sx = -len * 0.38 + (i / (spriteCount - 1)) * (len * 0.76);
      const sprMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xeef6ff,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.0,
      });
      const spr = new THREE.Sprite(sprMat);
      spr.position.set(sx, lampY - 0.3, lampZ + 0.7);
      spr.scale.set(13, 13, 1);
      spr.visible = false;
      sGroup.add(spr);
      stadiumGlowSprites.push(spr);
    }

    group.add(sGroup);
  };

  // Build all 4 grandstands (North, South, East, West)
  buildStand({ len: 86, dist: PITCH.halfL + 9.2, rotY: 0, isEndStand: true });             // North
  buildStand({ len: 86, dist: PITCH.halfL + 9.2, rotY: Math.PI, isEndStand: true });       // South
  buildStand({ len: 126, dist: PITCH.halfW + 9.2, rotY: -Math.PI / 2, isEndStand: false }); // East
  buildStand({ len: 126, dist: PITCH.halfW + 9.2, rotY: Math.PI / 2, isEndStand: false });  // West

  // 4 Corner Bowl Towers enclosing the stadium corners seamlessly
  const cornerX = PITCH.halfW + 25.5;
  const cornerZ = PITCH.halfL + 25.5;
  [
    [-cornerX, -cornerZ],
    [cornerX, -cornerZ],
    [-cornerX, cornerZ],
    [cornerX, cornerZ],
  ].forEach(([cx, cz]) => {
    const corner = new THREE.Mesh(new THREE.BoxGeometry(34, 31, 34), wallDarkMat);
    corner.position.set(cx, 15.5, cz);
    group.add(corner);
  });

  // Team Dugouts along the West sideline (technical benches)
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x8eb8d9,
    transparent: true,
    opacity: 0.45,
    roughness: 0.15,
    metalness: 0.2,
  });
  [-14, 14].forEach((dz) => {
    const dug = new THREE.Group();
    dug.position.set(-(PITCH.halfW + 5.2), 0, dz);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.1, 8.2), wallDarkMat);
    back.position.set(-0.8, 1.05, 0);
    dug.add(back);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.12, 8.4), glassMat);
    roof.position.set(0, 2.12, 0);
    dug.add(roof);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.48, 7.6), concreteMat);
    bench.position.set(-0.35, 0.45, 0);
    dug.add(bench);
    group.add(dug);
  });

  return {
    group,
    setNight(isNight) {
      ribbonMat.emissiveIntensity = isNight ? 1.4 : 0.25;
      roofLampMat.emissiveIntensity = isNight ? 3.4 : 0.18;
      crowdMats.forEach((m) => {
        m.emissiveIntensity = isNight ? 0.22 : 0.04;
      });
      stadiumGlowSprites.forEach((s) => {
        s.visible = isNight;
        s.material.opacity = isNight ? 0.72 : 0.0;
      });
    },
  };
}

/**
 * Static "LEFT WING POV" perimeter boards around all 4 sides of the pitch (before fence)
 * + Static giant sponsor Tifo banners behind BOTH goals (after fence).
 * Sponsor Tifos load from `/sponsors.json` so ad banners can be swapped anytime without code changes.
 */
function createSponsorBoardsAndTifos() {
  const group = new THREE.Group();
  const texLoader = new THREE.TextureLoader();

  const defaultConfig = {
    tifoNorth: {
      title: 'LEFT WING POV',
      subtitle: '',
      bgColor: '#111927',
      accentColor: '#f0d822',
      textColor: '#ffffff',
      imageUrl: '',
    },
    tifoSouth: {
      title: 'LEFT WING POV',
      subtitle: '',
      bgColor: '#9e1414',
      accentColor: '#f0d822',
      textColor: '#ffffff',
      imageUrl: '',
    },
  };

  // --- 1. Static Perimeter Boards ("LEFT WING POV" only) ---
  const bx = PITCH.halfW + 2.65;
  const bz = PITCH.halfL + 2.85;
  const boardH = 0.96;
  const boardThick = 0.16;

  const backFrameMat = new THREE.MeshStandardMaterial({
    color: 0x161a1d,
    roughness: 0.72,
    metalness: 0.35,
  });

  const boardRuns = [
    { len: bx * 2 - 0.8, x: 0, z: -bz, rotY: 0, repeatX: 8 },
    { len: bx * 2 - 0.8, x: 0, z: bz, rotY: Math.PI, repeatX: 8 },
    { len: bz * 2 - 0.8, x: -bx, z: 0, rotY: Math.PI / 2, repeatX: 12 },
    { len: bz * 2 - 0.8, x: bx, z: 0, rotY: -Math.PI / 2, repeatX: 12 },
  ];

  const baseBoardTex = createLedBoardTexture({ text: 'LEFT WING POV' });

  boardRuns.forEach((run) => {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(run.len, boardH, boardThick), backFrameMat);
    frame.position.set(run.x, boardH / 2, run.z);
    frame.rotation.y = run.rotY;
    group.add(frame);

    const tex = baseBoardTex.clone();
    tex.needsUpdate = true;
    tex.repeat.set(run.repeatX, 1);
    const boardMat = new THREE.MeshBasicMaterial({ map: tex });

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(run.len, boardH * 0.94), boardMat);
    const nx = Math.sin(run.rotY);
    const nz = Math.cos(run.rotY);
    screen.position.set(run.x + nx * (boardThick * 0.5 + 0.015), boardH / 2, run.z + nz * (boardThick * 0.5 + 0.015));
    screen.rotation.y = run.rotY;
    group.add(screen);
  });

  // --- 2. Static Giant Tifo Banners Behind BOTH Goals + Giant Sideline Scoreboard + Spotlights ---
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e2529, roughness: 0.6, metalness: 0.5 });
  const lampHousingMat = new THREE.MeshStandardMaterial({ color: 0x14181c, roughness: 0.5, metalness: 0.65 });
  const boardLampLensMat = new THREE.MeshStandardMaterial({
    color: 0xdce4ee,
    emissive: new THREE.Color(0xfff4d4),
    emissiveIntensity: 0.12,
    roughness: 0.2,
  });
  const glowTex = createFloodlightGlowTexture();
  const boardGlowSprites = [];

  const tifoW = 22.0;
  const tifoH = 7.0;
  const tifoCenterY = 6.2;

  const addBoardSpotlights = (parentGroup, width, topY) => {
    const lampXs = [-width * 0.36, -width * 0.12, width * 0.12, width * 0.36];
    lampXs.forEach((lx) => {
      // Cantilever arm extending forward over the top edge of the board
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 1.35), poleMat);
      arm.position.set(lx, topY + 0.18, 0.62);
      parentGroup.add(arm);

      // Angled spotlight housing pointing down onto the board face
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.28, 0.44), lampHousingMat);
      head.position.set(lx, topY + 0.08, 1.28);
      head.rotation.x = 0.58;
      parentGroup.add(head);

      const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.32), boardLampLensMat);
      lens.position.set(lx, topY - 0.03, 1.35);
      lens.rotation.x = Math.PI / 2 + 0.58;
      parentGroup.add(lens);

      const sprMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xfff3d1,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.0,
      });
      const spr = new THREE.Sprite(sprMat);
      spr.position.set(lx, topY - 0.05, 1.38);
      spr.scale.set(2.4, 2.4, 1);
      spr.visible = false;
      parentGroup.add(spr);
      boardGlowSprites.push(spr);
    });
  };

  const makeTifo = (zPos, rotY, tifoCfg) => {
    const tGroup = new THREE.Group();
    tGroup.position.set(0, 0, zPos);
    tGroup.rotation.y = rotY;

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

    const initMap = createTifoBannerTexture(tifoCfg);
    const geo = new THREE.PlaneGeometry(tifoW, tifoH);
    const mat = new THREE.MeshStandardMaterial({
      map: initMap,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: initMap,
      emissiveIntensity: 0.05,
      roughness: 0.82,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const banner = new THREE.Mesh(geo, mat);
    banner.position.set(0, tifoCenterY, 0);
    tGroup.add(banner);

    addBoardSpotlights(tGroup, tifoW, tifoCenterY + tifoH / 2);

    group.add(tGroup);
    return { banner, mat };
  };

  const tifoNorth = makeTifo(-(PITCH.halfL + 7.2), 0, defaultConfig.tifoNorth);
  const tifoSouth = makeTifo(PITCH.halfL + 7.2, Math.PI, defaultConfig.tifoSouth);

  // --- 3. Giant Tifo-sized Scoreboard & Clock Board at Mid-Sideline (East side, facing pitch & Left Wing) ---
  // Elevated high above the 5.4m perimeter fence so the entire board & bottom clock are never obstructed
  const scoreboardTexObj = createGiantScoreboardTexture();
  const sbCenterY = 10.2;
  const sbGroup = new THREE.Group();
  sbGroup.position.set(PITCH.halfW + 7.2, 0, 0);
  sbGroup.rotation.y = -Math.PI / 2;

  const sbPoleH = sbCenterY + tifoH / 2 + 0.35;
  [-tifoW / 2 - 0.15, 0, tifoW / 2 + 0.15].forEach((px) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, sbPoleH, 8), poleMat);
    pole.position.set(px, sbPoleH / 2, -0.22);
    sbGroup.add(pole);
  });
  const sbBack = new THREE.Mesh(new THREE.BoxGeometry(tifoW + 0.4, tifoH + 0.4, 0.28), backFrameMat);
  sbBack.position.set(0, sbCenterY, -0.15);
  sbGroup.add(sbBack);

  const sbMat = new THREE.MeshStandardMaterial({
    map: scoreboardTexObj.tex,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: scoreboardTexObj.tex,
    emissiveIntensity: 0.28,
    roughness: 0.45,
    metalness: 0.1,
  });
  const sbFace = new THREE.Mesh(new THREE.PlaneGeometry(tifoW, tifoH), sbMat);
  sbFace.position.set(0, sbCenterY, 0.01);
  sbGroup.add(sbFace);

  addBoardSpotlights(sbGroup, tifoW, sbCenterY + tifoH / 2);
  group.add(sbGroup);

  // --- 4. Four Corner Stadium Floodlight Towers (used in City Pitch venue) ---
  const towersGroup = new THREE.Group();
  const towerPoleMat = new THREE.MeshStandardMaterial({ color: 0x3b444d, roughness: 0.55, metalness: 0.6 });
  const floodPanelMat = new THREE.MeshStandardMaterial({
    color: 0xcfd7e0,
    emissive: new THREE.Color(0xf6fbff),
    emissiveIntensity: 0.08,
    roughness: 0.2,
  });
  const towerGlowSprites = [];

  const towerCoords = [
    [-(PITCH.halfW + 6.5), -(PITCH.halfL + 6.5)],
    [PITCH.halfW + 6.5, -(PITCH.halfL + 6.5)],
    [-(PITCH.halfW + 6.5), PITCH.halfL + 6.5],
    [PITCH.halfW + 6.5, PITCH.halfL + 6.5],
  ];

  towerCoords.forEach(([tx, tz]) => {
    const tower = new THREE.Group();
    tower.position.set(tx, 0, tz);
    // Aim tower head inward toward center of the pitch
    tower.rotation.y = Math.atan2(-tx, -tz);

    const mastH = 22.0;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.42, mastH, 10), towerPoleMat);
    mast.position.y = mastH / 2;
    tower.add(mast);

    // Concrete footing pedestal
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 1.2, 8), towerPoleMat);
    base.position.y = 0.6;
    tower.add(base);

    // Tilted floodlight rack at top of mast
    const rack = new THREE.Group();
    rack.position.set(0, mastH, 0.35);
    rack.rotation.x = 0.36;

    const frame = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.2, 0.25), lampHousingMat);
    rack.add(frame);

    // 3x2 grid of stadium LED floodlight modules
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3; col++) {
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 0.78), floodPanelMat);
        panel.position.set((col - 1) * 1.42, (row - 0.5) * 0.96, 0.14);
        rack.add(panel);
      }
    }
    tower.add(rack);

    // Soft additive halo sprite in front of the floodlight head (shown in Night Mode)
    const sprMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xeef6ff,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.0,
    });
    const spr = new THREE.Sprite(sprMat);
    spr.position.set(0, mastH - 0.1, 0.85);
    spr.scale.set(14, 14, 1);
    spr.visible = false;
    tower.add(spr);
    towerGlowSprites.push(spr);

    towersGroup.add(tower);
  });
  group.add(towersGroup);

  let northTex = tifoNorth.mat.map;
  let southTex = tifoSouth.mat.map;
  let tifoSwapped = false;

  const syncTifoMaps = () => {
    const nMap = tifoSwapped ? southTex : northTex;
    const sMap = tifoSwapped ? northTex : southTex;
    tifoNorth.mat.map = nMap;
    tifoNorth.mat.emissiveMap = nMap;
    tifoSouth.mat.map = sMap;
    tifoSouth.mat.emissiveMap = sMap;
    tifoNorth.mat.needsUpdate = true;
    tifoSouth.mat.needsUpdate = true;
  };

  const applyTifoCfg = (slot, cfg) => {
    if (!cfg) return;
    const setTex = (tex) => {
      if (slot === 'north') {
        if (northTex && northTex !== tex) northTex.dispose?.();
        northTex = tex;
      } else {
        if (southTex && southTex !== tex) southTex.dispose?.();
        southTex = tex;
      }
      syncTifoMaps();
    };
    if (cfg.imageUrl) {
      texLoader.load(cfg.imageUrl, (imgTex) => {
        imgTex.colorSpace = THREE.SRGBColorSpace;
        setTex(imgTex);
      });
    } else {
      setTex(createTifoBannerTexture(cfg));
    }
  };

  fetch('/sponsors.json')
    .then((r) => (r.ok ? r.json() : null))
    .then((cfg) => {
      if (!cfg) return;
      if (cfg.tifoNorth) applyTifoCfg('north', cfg.tifoNorth);
      if (cfg.tifoSouth) applyTifoCfg('south', cfg.tifoSouth);
    })
    .catch(() => {});

  return {
    group,
    setVenue(venue) {
      towersGroup.visible = venue !== 'stadium';
    },
    setTifoSwapped(swapped) {
      tifoSwapped = Boolean(swapped);
      syncTifoMaps();
    },
    updateScoreboard(scoreRed, scoreBlue, clockStr, homeHex, awayHex, homeName, awayName) {
      scoreboardTexObj.draw(scoreRed, scoreBlue, clockStr, homeHex, awayHex, homeName, awayName);
    },
    setNight(isNight) {
      tifoNorth.mat.emissiveIntensity = isNight ? 0.72 : 0.05;
      tifoSouth.mat.emissiveIntensity = isNight ? 0.72 : 0.05;
      sbMat.emissiveIntensity = isNight ? 1.05 : 0.28;
      boardLampLensMat.emissiveIntensity = isNight ? 2.4 : 0.12;
      floodPanelMat.emissiveIntensity = isNight ? 3.2 : 0.08;
      boardGlowSprites.forEach((s) => {
        s.visible = isNight;
        s.material.opacity = isNight ? 0.65 : 0.0;
      });
      towerGlowSprites.forEach((s) => {
        s.visible = isNight;
        s.material.opacity = isNight ? 0.88 : 0.0;
      });
    },
    update() {},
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

  // Corner flags (always visible in both City Pitch and Grand Stadium)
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
    scene.add(pole);

    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.28), flagClothMat);
    cloth.position.set(cx + (cx < 0 ? 0.18 : -0.18), 1.34, cz);
    scene.add(cloth);
  });

  // Tall dark-green chain-link perimeter fence (City Pitch venue)
  const chainTex = createChainLinkTexture();
  const fence = createPerimeterFence(chainTex);
  scene.add(fence);

  // Perimeter LED sponsor boards + Giant Tifos behind both goals + Giant Scoreboard
  const sponsors = createSponsorBoardsAndTifos();
  scene.add(sponsors.group);

  // Surrounding Singapore school & HDB apartment blocks & trees (City Pitch venue)
  const surroundings = createSurroundings();
  scene.add(surroundings.group);

  // Grand 4-sided 2-tier stadium (Stadion Megah venue)
  const stadium = createGrandStadium();
  scene.add(stadium.group);

  let isHighGfx = false;
  let isNightMode = false;

  const applyLighting = () => {
    sky.material.uniforms.uNight.value = isNightMode ? 1.0 : 0.0;
    surroundings.setNight(isNightMode);
    stadium.setNight(isNightMode);
    sponsors.setNight(isNightMode);

    if (isNightMode) {
      scene.fog.color.setHex(0x0a1222);
      scene.fog.density = 0.0052;
      // Stadium night floodlight rig: cool-white overhead beams so pitch & players stay crisp
      hemi.color.setHex(0x526b96);
      hemi.groundColor.setHex(0x1b2b18);
      hemi.intensity = isHighGfx ? 1.05 : 0.82;

      sun.color.setHex(0xe8f2ff);
      sun.intensity = isHighGfx ? 1.75 : 1.32;

      fill.color.setHex(0xd4e6ff);
      fill.intensity = isHighGfx ? 0.95 : 0.68;
    } else {
      scene.fog.color.setHex(0xcdd6de);
      scene.fog.density = 0.0042;
      hemi.color.setHex(0xf6f9fc);
      hemi.groundColor.setHex(0x718d42);
      hemi.intensity = isHighGfx ? 1.75 : 1.1;

      sun.color.setHex(0xfffdf6);
      sun.intensity = isHighGfx ? 1.55 : 0.98;

      fill.color.setHex(0xdce8f4);
      fill.intensity = isHighGfx ? 0.85 : 0.42;
    }
  };

  return {
    sky,
    northGoal,
    southGoal,
    setGraphicsLighting(isHigh) {
      isHighGfx = Boolean(isHigh);
      applyLighting();
    },
    setTimeOfDay(isNight) {
      isNightMode = Boolean(isNight);
      applyLighting();
    },
    setVenue(venue) {
      const isStadium = venue === 'stadium';
      fence.visible = !isStadium;
      surroundings.group.visible = !isStadium;
      stadium.group.visible = isStadium;
      sponsors.setVenue(isStadium ? 'stadium' : 'city');
    },
    setTifoSwapped(swapped) {
      sponsors.setTifoSwapped(swapped);
    },
    updateScoreboard(scoreRed, scoreBlue, clockStr, homeHex, awayHex, homeName, awayName) {
      sponsors.updateScoreboard(scoreRed, scoreBlue, clockStr, homeHex, awayHex, homeName, awayName);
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
