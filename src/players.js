import * as THREE from 'three';
import { createJerseyTexture } from './textures.js';

const SKIN_TONES = [0xdcb08a, 0xc99672, 0xa87654, 0x86563b, 0xe8c4a4, 0x6b432c];
const HAIR_COLORS = [0x1c1815, 0x2a2018, 0x151517, 0x3b2a1e];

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
 * Muscle-shaped limb built with a lathe profile: rounded caps, belly bulge, tapered joint ends.
 * Top of the limb sits at y = 0 and it extends down to y = -len.
 */
function limbGeometry(len, rTop, rMid, midAt, rBot, radial = 12) {
  const pts = [];
  pts.push(new THREE.Vector2(0.0005, -len - rBot * 0.55));
  pts.push(new THREE.Vector2(rBot * 0.72, -len - rBot * 0.32));
  const n = 14;
  for (let i = n; i >= 0; i--) {
    const t = i / n;
    const r = t < midAt
      ? lerp(rTop, rMid, smooth01(t / midAt))
      : lerp(rMid, rBot, smooth01((t - midAt) / (1 - midAt)));
    pts.push(new THREE.Vector2(r, -t * len));
  }
  pts.push(new THREE.Vector2(rTop * 0.75, rTop * 0.35));
  pts.push(new THREE.Vector2(0.0005, rTop * 0.6));
  return new THREE.LatheGeometry(pts, radial);
}

function torsoGeometry() {
  // Waist -> abdomen -> rib cage -> chest -> shoulders -> neck base
  const profile = [
    [0.0005, -0.03], [0.142, -0.01], [0.148, 0.07], [0.15, 0.15], [0.162, 0.24],
    [0.18, 0.32], [0.19, 0.39], [0.188, 0.44], [0.165, 0.49], [0.11, 0.525],
    [0.065, 0.54], [0.0005, 0.545],
  ];
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 18);
}

function shortsGeometry() {
  const profile = [
    [0.0005, -0.15], [0.115, -0.14], [0.158, -0.1], [0.168, -0.02], [0.163, 0.06],
    [0.152, 0.11], [0.0005, 0.12],
  ];
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 16);
}

function makeContactShadow() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0, 'rgba(12, 18, 8, 0.5)');
  g.addColorStop(0.65, 'rgba(12, 18, 8, 0.2)');
  g.addColorStop(1, 'rgba(12, 18, 8, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.025;
  return mesh;
}

/**
 * Lowest sole point of a leg relative to the hip joint, using planar forward kinematics.
 * hipFlex: thigh forward of vertical (rad), knee: flexion (rad), ankle: plantarflexion (rad).
 */
function legLowestY(hipFlex, knee, ankle, abduction) {
  const shinAngle = hipFlex - knee;
  const ankleY = (-L_THIGH * Math.cos(hipFlex) - L_SHIN * Math.cos(shinAngle)) * Math.cos(abduction);
  const toeUp = shinAngle - ankle;
  const cg = Math.cos(toeUp);
  const sg = Math.sin(toeUp);
  const heel = ankleY - SOLE_DEPTH * cg - HEEL_BACK * sg;
  const toe = ankleY - SOLE_DEPTH * cg + TOE_FWD * sg;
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
 * Anatomically proportioned footballer with a full joint hierarchy
 * (pelvis, spine, neck, shoulders, elbows, hips, knees, ankles) and a
 * procedural biomechanical gait: walk/jog/sprint blend, backpedal, side-shuffle,
 * foot-planted grounding, counter-rotating torso, turn lean, acceleration lean,
 * head tracking, kicking and goalkeeper dives.
 */
export function createPlayerRig({ team, number, role = 'outfield', x = 0, z = 0 }) {
  const isGK = role === 'gk';
  const kitKey = isGK && team === 'white' ? 'gk' : team;
  const rnd = seeded(number * 131 + (team === 'red' ? 17 : 59));

  const heightScale = 0.94 + rnd() * 0.09;
  const build = 0.93 + rnd() * 0.13;

  const skinColor = SKIN_TONES[(number * 3 + (team === 'red' ? 1 : 4)) % SKIN_TONES.length];
  const hairColor = HAIR_COLORS[(number + (team === 'red' ? 0 : 2)) % HAIR_COLORS.length];

  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.56 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.88 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x15110f, roughness: 0.4 });
  const jerseyMat = new THREE.MeshPhysicalMaterial({
    map: createJerseyTexture(kitKey, number),
    roughness: 0.74,
    sheen: 0.45,
    sheenRoughness: 0.75,
    sheenColor: new THREE.Color(0xffffff),
  });
  const sleeveMat = new THREE.MeshPhysicalMaterial({
    color: kitKey === 'red' ? 0xcf1f1f : kitKey === 'white' ? 0xf5f8fb : 0x1d2328,
    roughness: 0.74,
    sheen: 0.45,
    sheenRoughness: 0.75,
    sheenColor: new THREE.Color(0xffffff),
    side: THREE.DoubleSide,
  });
  const shortsMat = new THREE.MeshPhysicalMaterial({
    color: kitKey === 'white' ? 0xf1f4f8 : 0x181a1e,
    roughness: 0.7,
    sheen: 0.35,
    sheenRoughness: 0.7,
    sheenColor: new THREE.Color(0xffffff),
    side: THREE.DoubleSide,
  });
  const sockMat = new THREE.MeshStandardMaterial({
    color: kitKey === 'red' ? 0xf2f4f2 : kitKey === 'white' ? 0x2a92e8 : 0x1a1e22,
    roughness: 0.86,
  });
  const cleatColor = isGK && team === 'white' ? 0xe6d422 : kitKey === 'red' ? 0xe63522 : 0x1554a6;
  const cleatMat = new THREE.MeshStandardMaterial({ color: cleatColor, roughness: 0.38, metalness: 0.1 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0xeef1f3, roughness: 0.55 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0xd9ea2c, roughness: 0.6 });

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

  const pelvis = new THREE.Mesh(shortsGeometry(), shortsMat);
  pelvis.scale.set(build, 1, 0.72);
  pelvis.castShadow = true;
  hips.add(pelvis);

  // ---- Legs ----
  const makeLeg = (side) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.092 * build, -HIP_DROP, 0);
    hips.add(hip);

    const shortsLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.094, 0.2, 14, 1, true), shortsMat);
    shortsLeg.position.y = -0.085;
    shortsLeg.scale.x = build;
    hip.add(shortsLeg);

    const thigh = new THREE.Mesh(limbGeometry(L_THIGH, 0.088, 0.09, 0.28, 0.054), skinMat);
    thigh.scale.set(build, 1, build * 1.02);
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -L_THIGH;
    hip.add(knee);

    const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.054, 10, 8), skinMat);
    kneeCap.position.z = 0.012;
    knee.add(kneeCap);

    const shinSkin = new THREE.Mesh(limbGeometry(0.1, 0.054, 0.056, 0.5, 0.055), skinMat);
    knee.add(shinSkin);

    const sock = new THREE.Mesh(limbGeometry(L_SHIN - 0.07, 0.058, 0.064, 0.22, 0.037), sockMat);
    sock.position.y = -0.07;
    sock.castShadow = true;
    knee.add(sock);

    const ankle = new THREE.Group();
    ankle.position.y = -L_SHIN;
    knee.add(ankle);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.096, 0.07, 0.21), cleatMat);
    boot.position.set(0, -0.045, 0.045);
    boot.castShadow = true;
    ankle.add(boot);

    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), cleatMat);
    toeCap.scale.set(0.96, 0.7, 1.3);
    toeCap.position.set(0, -0.052, 0.14);
    ankle.add(toeCap);

    const heelCup = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), cleatMat);
    heelCup.scale.set(1, 0.8, 0.9);
    heelCup.position.set(0, -0.045, -0.035);
    ankle.add(heelCup);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.014, 0.27), soleMat);
    sole.position.set(0, -SOLE_DEPTH + 0.007, 0.07);
    ankle.add(sole);

    return { hip, knee, ankle };
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  // ---- Spine, torso, head ----
  const spine = new THREE.Group();
  spine.position.y = 0.07;
  hips.add(spine);

  const torso = new THREE.Mesh(torsoGeometry(), jerseyMat);
  const torsoBaseX = build;
  torso.scale.set(torsoBaseX, 1, 0.62);
  torso.position.y = -0.05;
  torso.castShadow = true;
  spine.add(torso);

  const neck = new THREE.Group();
  neck.position.y = 0.48;
  spine.add(neck);

  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.064, 0.12, 12), skinMat);
  neckMesh.position.y = 0.05;
  neck.add(neckMesh);

  const head = new THREE.Group();
  head.position.y = 0.17;
  neck.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.112, 18, 16), skinMat);
  skull.scale.set(0.86, 1.02, 0.96);
  skull.position.y = 0.02;
  skull.castShadow = true;
  head.add(skull);

  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 10), skinMat);
  jaw.scale.set(0.92, 0.72, 0.98);
  jaw.position.set(0, -0.045, 0.024);
  head.add(jaw);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.017, 0.045, 6), skinMat);
  nose.rotation.x = Math.PI * 0.5;
  nose.position.set(0, 0.0, 0.112);
  head.add(nose);

  [-1, 1].forEach((sx) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), skinMat);
    ear.scale.set(0.45, 1.1, 0.8);
    ear.position.set(sx * 0.096, 0.005, -0.005);
    head.add(ear);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), darkMat);
    eye.position.set(sx * 0.035, 0.022, 0.094);
    head.add(eye);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.008, 0.012), hairMat);
    brow.position.set(sx * 0.036, 0.045, 0.098);
    brow.rotation.z = sx * -0.12;
    head.add(brow);
  });

  const hairStyle = rnd();
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.118, 16, 12, 0, TAU, 0, Math.PI * (hairStyle < 0.3 ? 0.42 : 0.55)),
    hairMat
  );
  hair.scale.set(0.9, hairStyle > 0.75 ? 1.16 : 1.04, 1.02);
  hair.position.set(0, 0.03, -0.012);
  hair.rotation.x = -0.18;
  head.add(hair);

  // ---- Arms ----
  const makeArm = (side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.182 * build, 0.415, -0.005);
    spine.add(shoulder);

    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.066, 12, 10), sleeveMat);
    deltoid.scale.set(1.05 * build, 1, 1);
    shoulder.add(deltoid);

    const upperArm = new THREE.Mesh(limbGeometry(0.28, 0.05, 0.054, 0.32, 0.036), skinMat);
    upperArm.scale.set(build, 1, build);
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.06, 0.15, 12, 1, true), sleeveMat);
    sleeve.position.y = -0.055;
    sleeve.scale.set(build, 1, build);
    shoulder.add(sleeve);

    const elbow = new THREE.Group();
    elbow.position.y = -0.28;
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(limbGeometry(0.25, 0.04, 0.044, 0.22, 0.027), skinMat);
    forearm.castShadow = true;
    elbow.add(forearm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), isGK ? gloveMat : skinMat);
    hand.scale.set(isGK ? 0.7 : 0.48, 1.05, isGK ? 1.05 : 0.88);
    hand.position.y = -0.285;
    elbow.add(hand);

    return { shoulder, elbow };
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Internal animation state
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
  };

  const idleCrouch = isGK ? 1 : team === 'white' ? 0.35 : 0.22;

  return {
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
    diveTimer: 0,
    diveDir: 0,
    passHoldTimer: 0,

    updateAnimation(rawDt, _speedHint, ballWorldPos = null) {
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

      const phiL = st.phase;
      const phiR = st.phase + Math.PI;

      // ---- Idle stance (athletic crouch, weight shifting, breathing) ----
      const weightShift = Math.sin(st.time * 0.75) * (1 - m);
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

      // ---- Arms ----
      const armAmp = lerp(0.3, 0.55 + 0.45 * s, runW) * m * (1 - sideW * 0.6);
      let armL = -armAmp * Math.sin(phiL);
      let armR = -armAmp * Math.sin(phiR);
      const elbowBase = lerp(0.16, lerp(1.0, 1.55, s), runW * m) + 0.12 * (1 - m);
      let elbowL = elbowBase + 0.35 * runW * m * Math.max(0, armL);
      let elbowR = elbowBase + 0.35 * runW * m * Math.max(0, armR);
      let abdL = 0.1 + 0.1 * s * runW + sideW * 0.3 * m;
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
      leftLeg.hip.rotation.set(-lPose[0], 0, lAbd);
      leftLeg.knee.rotation.x = lPose[1];
      leftLeg.ankle.rotation.x = lPose[2];
      rightLeg.hip.rotation.set(-rPose[0], 0, rAbd);
      rightLeg.knee.rotation.x = rPose[1];
      rightLeg.ankle.rotation.x = rPose[2];

      // ---- Foot-planted grounding: lowest sole always touches the turf ----
      const lowL = legLowestY(lPose[0], lPose[1], lPose[2], lAbd);
      const lowR = legLowestY(rPose[0], rPose[1], rPose[2], rAbd);
      const flight = 0.028 * runW * s * m * Math.max(0, Math.sin(2 * phiL + 1.3));
      hips.position.y = -Math.min(lowL, lowR) + HIP_DROP + flight;
      hips.position.x = 0.022 * m * (1 - runW) * Math.sin(phiL) + 0.018 * weightShift;
      hips.rotation.y = pelvisTwist;
      hips.rotation.z = 0.035 * m * (1 - runW) * Math.cos(phiL);

      spine.rotation.x = spineLean;
      spine.rotation.y = spineTwist;
      spine.rotation.z = -hips.rotation.z * 0.8;
      torso.scale.x = torsoBaseX * (1 + 0.012 * Math.sin(st.time * (2.2 + speed * 0.35)));

      leftArm.shoulder.rotation.set(-armL, 0, -abdL);
      rightArm.shoulder.rotation.set(-armR, 0, abdR);
      leftArm.elbow.rotation.set(-elbowL, 0, 0);
      rightArm.elbow.rotation.set(-elbowR, 0, 0);

      // ---- Head tracks the ball and stabilises against torso lean ----
      if (ballWorldPos) {
        const toBall = Math.atan2(ballWorldPos.x - p.x, ballWorldPos.z - p.z);
        const rel = wrapAngle(toBall - st.yaw - pelvisTwist - spineTwist);
        neck.rotation.y = lerp(neck.rotation.y, clamp(rel, -1.15, 1.15), Math.min(1, dt * 6));
        const d = Math.hypot(ballWorldPos.x - p.x, ballWorldPos.z - p.z);
        const pitch = clamp(Math.atan2(1.6 * heightScale - ballWorldPos.y, Math.max(0.6, d)), -0.25, 0.7);
        neck.rotation.x = lerp(neck.rotation.x, pitch * 0.85 - spineLean * 0.75, Math.min(1, dt * 6));
      }

      // ---- Body roll: lean into turns ----
      const targetRoll = clamp(-st.yawRate * speed * 0.03, -0.3, 0.3);
      st.roll += (targetRoll - st.roll) * Math.min(1, dt * 7);

      // ---- Goalkeeper dive (overrides body placement) ----
      if (this.diveTimer > 0) {
        this.diveTimer = Math.max(0, this.diveTimer - dt);
        const t = 1 - this.diveTimer / 0.65;
        const amt = Math.sin(t * Math.PI);
        body.rotation.z = this.diveDir * 1.35 * amt;
        body.position.x = -this.diveDir * 0.9 * amt;
        body.position.y = 0.28 * amt;
        leftArm.shoulder.rotation.set(-2.85 * amt - armL * (1 - amt), 0, -0.25 * amt);
        rightArm.shoulder.rotation.set(-2.85 * amt - armR * (1 - amt), 0, 0.25 * amt);
        leftArm.elbow.rotation.x = -0.12;
        rightArm.elbow.rotation.x = -0.12;
        leftLeg.hip.rotation.x = -0.15 * amt;
        rightLeg.hip.rotation.x = -0.55 * amt;
        leftLeg.knee.rotation.x = 0.2;
        rightLeg.knee.rotation.x = 0.9 * amt;
        spine.rotation.x = 0.05;
        return;
      }

      body.rotation.z = st.roll;
      body.position.x = lerp(body.position.x, 0, Math.min(1, dt * 8));
      body.position.y = lerp(body.position.y, 0, Math.min(1, dt * 8));
    },
  };
}

/**
 * First-person POV limb hook (hands are rendered via photographic overlay in index.html).
 */
export function createFirstPersonLimbs() {
  return {
    triggerKick() {},
    update() {},
  };
}
