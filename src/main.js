import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildEnvironment, PITCH } from './environment.js';
import { createMatchBallTexture } from './textures.js';
import { createPlayerRig, createFirstPersonLimbs } from './players.js';
import { updateTeamGlbKit } from './glbPlayer.js';
import { KIT_COLORS, KIT_PATTERNS, getKitColor } from './kits.js';
import { createPostProcessor } from './postprocess.js';
import { MatchAudio } from './audio.js';

// --- DOM Elements ---
const appShell = document.getElementById('app-shell');
const canvas = document.getElementById('game-canvas');
const loadingScreen = document.getElementById('loading-screen');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayDesc = document.getElementById('overlay-desc');
const btnStart = document.getElementById('btn-start');
const btnResume = document.getElementById('btn-resume');
const btnGuide = document.getElementById('btn-guide');
const btnOverlayReset = document.getElementById('btn-overlay-reset');
const guideModal = document.getElementById('guide-modal');
const btnGuideClose = document.getElementById('btn-guide-close');
const btnModeAuto = document.getElementById('btn-mode-auto');
const btnModeLandscape = document.getElementById('btn-mode-landscape');
const btnFullscreen = document.getElementById('btn-fullscreen');
const btnInstallApp = document.getElementById('btn-install-app');
const btnVenueCity = document.getElementById('btn-venue-city');
const btnVenueStadium = document.getElementById('btn-venue-stadium');
const btnTimeDay = document.getElementById('btn-time-day');
const btnTimeNight = document.getElementById('btn-time-night');
const btnGfxSmooth = document.getElementById('btn-gfx-smooth');
const btnGfxHigh = document.getElementById('btn-gfx-high');
const statusMsg = document.getElementById('status-msg');

const hudTop = document.getElementById('hud-top');
const hudBottom = document.getElementById('hud-bottom');
const kitHomeColorsEl = document.getElementById('kit-home-colors');
const kitHomePatternsEl = document.getElementById('kit-home-patterns');
const kitAwayColorsEl = document.getElementById('kit-away-colors');
const kitAwayPatternsEl = document.getElementById('kit-away-patterns');

const btnMenu = document.getElementById('btn-menu');
const btnTouch = document.getElementById('btn-touch');
const btnCam = document.getElementById('btn-cam');
const btnSound = document.getElementById('btn-sound');

const powerWrap = document.getElementById('power-wrap');
const powerLabel = document.getElementById('power-label');
const powerFill = document.getElementById('power-fill');
const powerBarRole = document.getElementById('power-bar-role');
const staminaFill = document.getElementById('stamina-fill');
const staminaBarRole = document.getElementById('stamina-bar-role');

const povHandsWrap = document.getElementById('pov-hands');
const povHandLeft = document.getElementById('pov-hand-left');
const povHandRight = document.getElementById('pov-hand-right');

const eventBanner = document.getElementById('event-banner');
const eventTitle = document.getElementById('event-title');
const eventSub = document.getElementById('event-sub');

const touchControls = document.getElementById('touch-controls');
const touchMoveZone = document.getElementById('touch-move-zone');
const touchStickKnob = document.getElementById('touch-stick-knob');
const touchSprintBtn = document.getElementById('touch-sprint');
const touchHeadBtn = document.getElementById('touch-head');
const touchPassBtn = document.getElementById('touch-pass');
const touchCrossBtn = document.getElementById('touch-cross');
const touchShootBtn = document.getElementById('touch-shoot');

// --- Renderer, Scene, Camera ---
const isSoftwareGl = (() => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
})();

let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
} catch {
  loadingScreen.classList.add('is-hidden');
  statusMsg.hidden = false;
  statusMsg.textContent = 'WebGL is unavailable in this browser. Enable hardware acceleration to play.';
  btnStart.disabled = true;
  throw new Error('WebGL initialization failed');
}

renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.3));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = false; // Crisp contact shadows active; dynamic shadow map toggled in High quality
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.78; // Darker natural contrast in low/smooth graphics mode
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();

// Procedural studio/overcast IBL so skin subsurface sheen, jersey knit, hair, and boots render realistically
const pmremGenerator = new THREE.PMREMGenerator(renderer);
const envRoom = new RoomEnvironment();
scene.environment = pmremGenerator.fromScene(envRoom, 0.04).texture;
scene.environmentIntensity = 0.14; // Calmer darker tone in smooth mode (raised to 0.42 in High)
envRoom.dispose();
pmremGenerator.dispose();

const BASE_FOV = 90; // Ultra-wide GoPro action-cam horizontal feel
const SPRINT_FOV = 100;
const camera = new THREE.PerspectiveCamera(BASE_FOV, window.innerWidth / window.innerHeight, 0.08, 420);
scene.add(camera);

const env = buildEnvironment(scene);
env.setGraphicsLighting(false);
const post = createPostProcessor(renderer, scene, camera);
const povLimbs = createFirstPersonLimbs(scene);
const audio = new MatchAudio();

// --- Match Ball (Slightly smaller realistic regulation scale) ---
const BALL_RADIUS = 0.175;
const ballTex = createMatchBallTexture();
const ballMat = new THREE.MeshStandardMaterial({
  map: ballTex,
  roughness: 0.22,
  metalness: 0.08,
});
const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS, 24, 18), ballMat);
ballMesh.castShadow = true;
ballMesh.receiveShadow = true;
scene.add(ballMesh);

// Grounded contact shadow under the ball
const ballShadowCanvas = document.createElement('canvas');
ballShadowCanvas.width = 64;
ballShadowCanvas.height = 64;
const bsCtx = ballShadowCanvas.getContext('2d');
const bsGrad = bsCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
bsGrad.addColorStop(0, 'rgba(10, 16, 6, 0.55)');
bsGrad.addColorStop(1, 'rgba(10, 16, 6, 0)');
bsCtx.fillStyle = bsGrad;
bsCtx.fillRect(0, 0, 64, 64);
const ballShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(0.58, 0.58),
  new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(ballShadowCanvas), transparent: true, depthWrite: false })
);
ballShadow.rotation.x = -Math.PI / 2;
ballShadow.position.y = 0.03;
scene.add(ballShadow);

const ball = {
  pos: new THREE.Vector3(0, BALL_RADIUS, 0),
  vel: new THREE.Vector3(),
  spin: new THREE.Vector3(), // Y component = lateral curl (Magnus effect)
  lastTouchTeam: 'red',
  shotCooldown: 0,
  carrier: null, // null | 'player' | rig
  aiTouchLock: 0,
  userCalledPass: false,
  pendingOffside: null, // null | { team, x, z }
};

function isBallHeldByGK() {
  return Boolean(ball.carrier && ball.carrier !== 'player' && ball.carrier.role === 'gk');
}

// --- Players & Referee (Authentic 11v11 + 1 Referee) ---
const teammates = [];
const opponents = [];
let awayGK = null;
let referee = null;

function spawnTeam() {
  // Authentic 11v11 kickoff layout: Red in south half (z >= 1.2), White in north half (z <= -9.8)
  const redLayout = [
    { number: 9, role: 'st', x: 1.8, z: 1.4 },     // Striker beside center spot
    { number: 7, role: 'rw', x: 18.0, z: 2.2 },    // Right winger on halfway line
    { number: 10, role: 'cam', x: -3.5, z: 10.5 }, // CAM behind center circle
    { number: 8, role: 'cm', x: 7.5, z: 12.5 },    // Central mid
    { number: 6, role: 'cdm', x: 0.5, z: 18.5 },   // Holding mid
    { number: 3, role: 'lb', x: -22.0, z: 24.0 },  // Left back
    { number: 4, role: 'cb', x: -7.0, z: 28.5 },
    { number: 5, role: 'cb', x: 7.5, z: 28.5 },
    { number: 2, role: 'rb', x: 22.0, z: 24.0 },
    { number: 1, role: 'gk', x: 0.0, z: 49.0 },
  ];

  const whiteLayout = [
    { number: 1, role: 'gk', x: 0.0, z: -50.2 },   // Away GK
    { number: 2, role: 'rb', x: -18.5, z: -30.0 }, // Right back
    { number: 4, role: 'cb', x: -6.5, z: -34.0 },
    { number: 5, role: 'cb', x: 6.5, z: -34.0 },
    { number: 3, role: 'lb', x: 18.5, z: -30.0 },
    { number: 6, role: 'cdm', x: -5.5, z: -21.5 },
    { number: 8, role: 'cm', x: 6.0, z: -21.5 },
    { number: 11, role: 'lw', x: 18.0, z: -12.0 },
    { number: 7, role: 'rw', x: -18.0, z: -12.0 },
    { number: 10, role: 'cam', x: 1.5, z: -14.5 },
    { number: 9, role: 'st', x: -0.5, z: -10.2 },  // Outside center circle
  ];

  redLayout.forEach((p) => {
    const rig = createPlayerRig({ team: 'red', ...p });
    rig.root.rotation.y = Math.PI; // Facing north goal (-Z)
    scene.add(rig.root);
    teammates.push(rig);
  });

  whiteLayout.forEach((p) => {
    const rig = createPlayerRig({ team: 'white', ...p });
    rig.root.rotation.y = 0; // Facing south toward our attack (+Z)
    scene.add(rig.root);
    opponents.push(rig);
    if (p.role === 'gk') awayGK = rig;
  });

  // Match Referee in classic bright yellow shirt & black shorts
  referee = createPlayerRig({ team: 'ref', number: 0, role: 'ref', x: 11.0, z: -3.5 });
  referee.root.rotation.y = -Math.PI * 0.5;
  scene.add(referee.root);
}

spawnTeam();

// --- Player State (You: Left Wing #11 starting at center circle kickoff) ---
const player = {
  pos: new THREE.Vector3(-1.3, 0, 1.4),
  vel: new THREE.Vector3(),
  yaw: -0.18,   // Facing center spot and attacking north goal
  pitch: -0.14, // Slight downward GoPro pitch showing center ball and pitch ahead
  stamina: 1.0,
  stepPhase: 0,
  lastStepSign: 1,
  cutInCooldown: 0,
  cutInTimer: 0,
  tackleTimer: 0,
  tackleCooldown: 0,
  tackleRecovery: 0,
  isSlideTackling: false,
  jumpY: 0,
  jumpVy: 0,
  headerCooldown: 0,
  headerWindowTimer: 0,
  headerPower: 0.72,
  headerSnapTimer: 0,
  camBank: 0,
  camShake: 0,
  manualLookTimer: 0,
  smoothedSpeedNorm: 0,
};

// --- Match State ---
const state = {
  mode: 'start', // 'start' | 'playing' | 'paused'
  scoreRed: 0,
  scoreBlue: 0,
  half: 1, // 1 = First Half (00:00 - 05:00), 2 = Second Half (05:00 - 10:00)
  halfTimeTimer: 0,
  clockSec: 0,
  clockLabel: '1H 00:00',
  goproPure: false,
  chargeAction: null, // null | 'shot' | 'pass' | 'cross' | 'head'
  chargePower: 0,
  chargeLoft: false, // true when Pass/Cross button is swiped upward -> lobbed/lambung
  tackleHolding: false,
  tackleHoldTime: 0,
  userSetPiece: null, // null | { type: 'freekick'|'penalty', x, z }
  handKickRecoil: 0,
  handCallTimer: 0, // raises right hand upward when calling for the ball
  celebrationType: 0, // 0 = none, 1 = knee slide, 2 = jump fist-pump, 3 = airplane, 4 = salute
  celebrationTeam: null, // 'red' | 'white' | null
  goalFreezeTimer: 0,
  bannerTimer: 0,
  showOnScreenControls:
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(pointer: coarse)').matches ||
    window.innerWidth <= 1024,
  isTouchDevice:
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(pointer: coarse)').matches,
  viewMode: 'auto', // 'auto' | 'landscape'
  isRotatedLandscape: false,
  gfxQuality: 'smooth', // 'smooth' | 'high'
  venue: 'city', // 'city' | 'stadium'
  timeOfDay: 'day', // 'day' | 'night'
  homeKitColor: 'red',
  homeKitPattern: 'solid',
  awayKitColor: 'white',
  awayKitPattern: 'solid',
  restart: null, // null | { type: 'throwin'|'goalkick'|'corner'|'kickoff', team, x, z, taker, timer }
  nextKickoffTeam: 'red', // 'red' | 'white' (conceding team kicks off after a goal)
};

// Input state
const keys = new Set();
const touchInput = { moveX: 0, moveY: 0, sprinting: false };
let draggingLook = false;
let lastPointerX = 0;
let lastPointerY = 0;
let mouseDragDist = 0;
let lookTouchId = null;
let lastTouchLookX = 0;
let lastTouchLookY = 0;

// --- Helpers ---
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function showBanner(title, sub, duration = 2.0) {
  eventTitle.textContent = title;
  eventSub.textContent = sub;
  eventBanner.hidden = false;
  state.bannerTimer = duration;
}

// --- Team Kit Customizer (Colors, 3D Patterns, POV Jersey Sleeves, Scoreboard Swatches) ---
const povHandSources = {
  left: { url: '/pov-hand-left.png', el: povHandLeft, base: null, blobUrl: null },
  right: { url: '/pov-hand-right.png', el: povHandRight, base: null, blobUrl: null },
};

async function loadPovHandBase(entry) {
  if (entry.base) return entry.base;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = reject;
    img.src = entry.url;
  });
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const data = new Uint8ClampedArray(ctx.getImageData(0, 0, w, h).data);
  c.width = 0;
  c.height = 0;
  entry.base = { w, h, data };
  return entry.base;
}

let povSleeveReqId = 0;
async function recolorPovHandSleeves(colorId) {
  const reqId = ++povSleeveReqId;
  const kitColor = getKitColor(colorId);

  for (const key of ['left', 'right']) {
    const entry = povHandSources[key];
    if (!entry.el) continue;

    if (kitColor.id === 'red') {
      if (entry.blobUrl) {
        URL.revokeObjectURL(entry.blobUrl);
        entry.blobUrl = null;
      }
      if (entry.el.getAttribute('src') !== entry.url) {
        entry.el.src = entry.url;
      }
      continue;
    }

    try {
      const base = await loadPovHandBase(entry);
      if (reqId !== povSleeveReqId) return;
      const { w, h, data } = base;
      const out = new Uint8ClampedArray(data);
      const yMin = Math.floor(h * 0.56);
      const [tr0, tg0, tb0] = kitColor.rgb;

      for (let y = yMin; y < h; y++) {
        const rowOff = y * w * 4;
        for (let x = 0; x < w; x++) {
          const i = rowOff + x * 4;
          const a = out[i + 3];
          if (a < 16) continue;
          const r = out[i];
          const g = out[i + 1];
          const b = out[i + 2];
          const maxGB = g > b ? g : b;
          const redExcess = r - maxGB;
          const redRatio = r / (maxGB + 12);
          // Target only the crimson jersey sleeve cuff while keeping skin 100% untouched
          if (r > 62 && redExcess > 32 && redRatio > 1.46) {
            const strength = Math.min(1, Math.max(0, (redExcess - 32) / 42));
            const shade = Math.min(1.12, Math.max(0.24, (r * 0.72 + g * 0.2 + b * 0.08) / 205));
            const tr = Math.min(255, shade * tr0 + 8);
            const tg = Math.min(255, shade * tg0 + 8);
            const tb = Math.min(255, shade * tb0 + 8);
            out[i] = Math.round(r + (tr - r) * strength);
            out[i + 1] = Math.round(g + (tg - g) * strength);
            out[i + 2] = Math.round(b + (tb - b) * strength);
          }
        }
      }

      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.putImageData(new ImageData(out, w, h), 0, 0);
      const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
      c.width = 0;
      c.height = 0;
      if (!blob || reqId !== povSleeveReqId) return;

      const nextUrl = URL.createObjectURL(blob);
      if (entry.blobUrl) URL.revokeObjectURL(entry.blobUrl);
      entry.blobUrl = nextUrl;
      entry.el.src = nextUrl;
    } catch {
      // Fallback safely to original sleeve image
    }
  }
}

function syncKitPickerUI() {
  const syncGroup = (container, activeVal, attr) => {
    if (!container) return;
    container.querySelectorAll(`[data-${attr}]`).forEach((btn) => {
      const active = btn.getAttribute(`data-${attr}`) === activeVal;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  };
  syncGroup(kitHomeColorsEl, state.homeKitColor, 'color');
  syncGroup(kitHomePatternsEl, state.homeKitPattern, 'pattern');
  syncGroup(kitAwayColorsEl, state.awayKitColor, 'color');
  syncGroup(kitAwayPatternsEl, state.awayKitPattern, 'pattern');
}

function getHomeTeamName() {
  return getKitColor(state.homeKitColor).label.toUpperCase();
}

function getAwayTeamName() {
  return getKitColor(state.awayKitColor).label.toUpperCase();
}

function applyTeamKit(teamKey, colorId, patternId) {
  if (teamKey === 'red') {
    if (colorId === state.awayKitColor) {
      // Prevent kit clash by automatically switching Away team to a contrasting color
      const fallbackAway = colorId === 'white' ? 'blue' : 'white';
      state.awayKitColor = fallbackAway;
      updateTeamGlbKit('white', state.awayKitColor, state.awayKitPattern);
    }
    state.homeKitColor = colorId;
    state.homeKitPattern = patternId;
    const cfg = getKitColor(colorId);
    updateTeamGlbKit('red', colorId, patternId);
    povLimbs.setKitColors(cfg.shortsHex, cfg.hex);
    recolorPovHandSleeves(colorId);
  } else {
    if (colorId === state.homeKitColor) {
      const fallbackHome = colorId === 'red' ? 'blue' : 'red';
      state.homeKitColor = fallbackHome;
      const homeCfg = getKitColor(fallbackHome);
      updateTeamGlbKit('red', state.homeKitColor, state.homeKitPattern);
      povLimbs.setKitColors(homeCfg.shortsHex, homeCfg.hex);
      recolorPovHandSleeves(fallbackHome);
    }
    state.awayKitColor = colorId;
    state.awayKitPattern = patternId;
    updateTeamGlbKit('white', colorId, patternId);
  }
  syncKitPickerUI();
  syncGiantScoreboard();
}

function syncGiantScoreboard() {
  const homeCfg = getKitColor(state.homeKitColor);
  const awayCfg = getKitColor(state.awayKitColor);
  env.updateScoreboard(
    state.scoreRed,
    state.scoreBlue,
    state.clockLabel,
    homeCfg.hex,
    awayCfg.hex,
    homeCfg.label.toUpperCase(),
    awayCfg.label.toUpperCase()
  );
}

function initKitPickers() {
  const populateColors = (container, teamKey) => {
    if (!container) return;
    container.innerHTML = '';
    KIT_COLORS.forEach((c) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'kit-dot';
      btn.style.backgroundColor = c.hex;
      btn.setAttribute('data-color', c.id);
      btn.setAttribute('title', c.label);
      btn.setAttribute('aria-label', `${teamKey === 'red' ? 'Tim Kita' : 'Tim Lawan'} ${c.label}`);
      btn.addEventListener('click', () => {
        const pat = teamKey === 'red' ? state.homeKitPattern : state.awayKitPattern;
        applyTeamKit(teamKey, c.id, pat);
      });
      container.appendChild(btn);
    });
  };

  const populatePatterns = (container, teamKey) => {
    if (!container) return;
    container.innerHTML = '';
    KIT_PATTERNS.forEach((p) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'kit-pat-btn';
      btn.textContent = p.label;
      btn.setAttribute('data-pattern', p.id);
      btn.addEventListener('click', () => {
        const col = teamKey === 'red' ? state.homeKitColor : state.awayKitColor;
        applyTeamKit(teamKey, col, p.id);
      });
      container.appendChild(btn);
    });
  };

  populateColors(kitHomeColorsEl, 'red');
  populatePatterns(kitHomePatternsEl, 'red');
  populateColors(kitAwayColorsEl, 'white');
  populatePatterns(kitAwayPatternsEl, 'white');
  applyTeamKit('red', state.homeKitColor, state.homeKitPattern);
  applyTeamKit('white', state.awayKitColor, state.awayKitPattern);
}

initKitPickers();

function formatClock(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${state.half}H ${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function resetPlayPositions(resetScore = false, kickoffTeam = 'red') {
  if (resetScore) {
    state.scoreRed = 0;
    state.scoreBlue = 0;
    state.half = 1;
    state.halfTimeTimer = 0;
    state.clockSec = 0;
    state.nextKickoffTeam = 'red';
    state.clockLabel = '1H 00:00';
    env.setTifoSwapped(false);
    syncGiantScoreboard();
    kickoffTeam = 'red';
  }

  const whiteKicksOff = kickoffTeam === 'white';

  // Kickoff / reset cleanly from the center spot
  if (whiteKicksOff) {
    // Red stands outside the center circle while White takes kickoff
    player.pos.set(-3.2, 0, 10.2);
    player.yaw = -0.22;
    player.pitch = -0.1;
  } else {
    player.pos.set(-1.3, 0, 1.4);
    player.yaw = -0.18;
    player.pitch = -0.14;
  }
  player.vel.set(0, 0, 0);
  player.stamina = 1.0;
  player.cutInTimer = 0;
  player.tackleTimer = 0;
  player.tackleCooldown = 0;
  player.tackleRecovery = 0;
  player.isSlideTackling = false;
  player.jumpY = 0;
  player.jumpVy = 0;
  player.headerCooldown = 0;
  player.headerWindowTimer = 0;
  player.headerSnapTimer = 0;
  player.camBank = 0;

  ball.pos.set(0, BALL_RADIUS, 0);
  ball.vel.set(0, 0, 0);
  ball.spin.set(0, 0, 0);
  ball.shotCooldown = 0.25;
  ball.lastTouchTeam = kickoffTeam;
  ball.carrier = null;
  ball.aiTouchLock = 0;
  ball.userCalledPass = false;
  ball.pendingOffside = null;
  state.restart = null;
  state.userSetPiece = null;
  state.tackleHolding = false;
  state.tackleHoldTime = 0;
  state.celebrationType = 0;
  state.celebrationTeam = null;
  state.handCallTimer = 0;

  if (referee) {
    referee.root.position.set(11.0, 0, -3.5);
    referee.vx = 0;
    referee.vz = 0;
    referee.refSignalTimer = 0;
  }

  teammates.forEach((t) => {
    // If White kicks off, Red striker backs outside center circle
    const tz = whiteKicksOff && t.homeZ < 10.0 ? Math.max(10.2, t.homeZ + 9.0) : t.homeZ;
    t.root.position.set(t.homeX, 0, tz);
    t.vx = 0;
    t.vz = 0;
    t.kickTimer = 0;
    t.headerTimer = 0;
    t.diveTimer = 0;
    t.holdingBall = false;
    t.holdingBallOverhead = false;
    t.inWall = false;
    t.celebrationMode = 0;
    t.root.rotation.y = Math.PI;
  });

  let whiteKickoffTaker = null;
  opponents.forEach((o) => {
    if (whiteKicksOff && o.role === 'st') {
      o.root.position.set(0.0, 0, -0.78);
      whiteKickoffTaker = o;
    } else {
      o.root.position.set(o.homeX, 0, o.homeZ);
    }
    o.vx = 0;
    o.vz = 0;
    o.kickTimer = 0;
    o.headerTimer = 0;
    o.diveTimer = 0;
    o.holdingBall = false;
    o.holdingBallOverhead = false;
    o.inWall = false;
    o.celebrationMode = 0;
    o.root.rotation.y = 0;
  });

  if (whiteKicksOff && whiteKickoffTaker) {
    state.restart = {
      type: 'kickoff',
      team: 'white',
      x: 0,
      z: 0,
      taker: whiteKickoffTaker,
      timer: 0.95,
    };
    showBanner('KICK OFF', 'White restarts from center', 1.3);
  }

  cancelCharge();
}

function shouldShowTackleMode() {
  if (state.userSetPiece) return false;
  if (isBallHeldByGK()) return false;
  if (ball.carrier === 'player') return false;
  if (ball.carrier && ball.carrier.team === 'white') return true;
  return getBallDistance() > 2.35;
}

function updateShootTackleButton() {
  if (touchShootBtn) {
    const isTackle = shouldShowTackleMode();
    if (isTackle) {
      if (touchShootBtn.textContent !== 'TACKLE') touchShootBtn.textContent = 'TACKLE';
      touchShootBtn.classList.add('mode-tackle');
    } else {
      if (touchShootBtn.textContent !== 'SHOOT') touchShootBtn.textContent = 'SHOOT';
      touchShootBtn.classList.remove('mode-tackle');
    }
  }

  if (touchPassBtn) {
    const isCall = !state.userSetPiece && ball.carrier !== 'player' && getBallDistance() > 3.1;
    if (isCall) {
      if (touchPassBtn.textContent !== 'CALL') touchPassBtn.textContent = 'CALL';
      touchPassBtn.classList.add('mode-call');
    } else {
      if (touchPassBtn.textContent !== 'PASS') touchPassBtn.textContent = 'PASS';
      touchPassBtn.classList.remove('mode-call');
    }
  }
}

function triggerSlideTackle() {
  if (player.tackleCooldown > 0 || state.goalFreezeTimer > 0 || state.restart || state.userSetPiece) return;
  player.tackleCooldown = 1.25;
  player.tackleTimer = 0.52;
  player.tackleRecovery = 0.55;
  player.isSlideTackling = true;
  player.camShake = 0.14;
  audio.playFootstep(true);
  povLimbs.triggerKick();

  if (isBallHeldByGK()) return;
  const d = getBallDistance();
  if (d < 3.25 && ball.pos.y < 1.35) {
    const oppHadBall = ball.carrier && ball.carrier.team === 'white';
    // Slide tackle risk: 35% foul when mistimed against an opposing ball carrier
    if (oppHadBall && Math.random() < 0.35) {
      triggerSlidingFoul('red', ball.pos.x, ball.pos.z);
      return;
    }
    const aim = getAimForward();
    const horiz = new THREE.Vector3(aim.x, 0, aim.z).normalize();
    ball.vel.copy(horiz).multiplyScalar(9.5);
    ball.vel.y = 1.1;
    ball.carrier = null;
    ball.lastTouchTeam = 'red';
    ball.shotCooldown = 0.25;
    ball.aiTouchLock = 0.48;
    ball.pendingOffside = null;
    audio.playKick(0.65);
  }
}

function triggerSlidingFoul(offendingTeam, fx, fz) {
  const awardedTeam = offendingTeam === 'red' ? 'white' : 'red';
  if (referee) referee.refSignalTimer = 2.0;
  audio.playWhistle(true);
  audio.playCrowdBoo();

  // Check if the foul happened inside the offending team's own penalty box -> PENALTY!
  const inWhiteBox = offendingTeam === 'white' && fz <= -36.0 && Math.abs(fx) <= 20.16;
  const inRedBox = offendingTeam === 'red' && fz >= 36.0 && Math.abs(fx) <= 20.16;

  if (inWhiteBox) {
    showBanner('PENALTY', 'Red penalty kick!', 1.9);
    startRestart('penalty', 'red', 0, -41.5);
  } else if (inRedBox) {
    showBanner('PENALTY', 'White penalty kick!', 1.9);
    startRestart('penalty', 'white', 0, 41.5);
  } else {
    showBanner('FREE KICK', awardedTeam === 'red' ? 'Your free kick' : 'White free kick', 1.7);
    startRestart('freekick', awardedTeam, fx, fz);
  }
}

/**
 * Checks FIFA offside line when a forward pass is kicked into the opponent's half.
 */
function evaluatePassOffside(passerTeam, receiverX, receiverZ) {
  ball.pendingOffside = null;
  if (passerTeam === 'red') {
    if (receiverZ >= -2 || receiverZ >= ball.pos.z - 1.2) return;
    let lastDefZ = 0;
    opponents.forEach((o) => {
      if (o.role !== 'gk' && o.root.position.z < lastDefZ) lastDefZ = o.root.position.z;
    });
    if (receiverZ < lastDefZ - 0.9) {
      ball.pendingOffside = { team: 'red', x: receiverX, z: receiverZ };
    }
  } else if (passerTeam === 'white') {
    if (receiverZ <= 2 || receiverZ <= ball.pos.z + 1.2) return;
    let lastDefZ = 0;
    teammates.forEach((t) => {
      if (t.role !== 'gk' && t.root.position.z > lastDefZ) lastDefZ = t.root.position.z;
    });
    if (receiverZ > lastDefZ + 0.9) {
      ball.pendingOffside = { team: 'white', x: receiverX, z: receiverZ };
    }
  }
}

function triggerOffsideCall() {
  if (!ball.pendingOffside) return false;
  const off = ball.pendingOffside;
  ball.pendingOffside = null;
  const awardedTeam = off.team === 'red' ? 'white' : 'red';
  if (referee) referee.refSignalTimer = 1.9;
  audio.playWhistle(true);
  audio.playCrowdBoo();
  showBanner('OFFSIDE', awardedTeam === 'red' ? 'White offside - Red free kick' : 'Red offside - White free kick', 1.7);
  startRestart('freekick', awardedTeam, off.x, off.z);
  return true;
}

function startCharge(action, isLofted = false, fromButton = false) {
  if (state.mode !== 'playing') return;
  if (action === 'shot' && shouldShowTackleMode()) {
    // Sliding tackle is ONLY triggered by pressing and holding the TACKLE button
    if (!fromButton) return;
    state.tackleHolding = true;
    state.tackleHoldTime = 0;
    return;
  }
  if (action === 'pass' && getBallDistance() > 3.1) {
    // When away from the ball, Pass calls for the ball with 1 clean raised right-hand wave!
    ball.userCalledPass = true;
    state.handCallTimer = 0.85;
    return;
  }
  state.chargeAction = action;
  state.chargePower = action === 'head' ? 0.35 : 0.2;
  state.chargeLoft = isLofted;
  powerWrap.hidden = false;
  powerFill.classList.remove('mode-pass', 'mode-cross', 'mode-head');
  if (action === 'pass') {
    powerLabel.textContent = isLofted ? 'PASS ↑' : 'PASS';
    powerFill.classList.add('mode-pass');
  } else if (action === 'cross') {
    powerLabel.textContent = isLofted ? 'CROSS ↑' : 'CROSS';
    powerFill.classList.add('mode-cross');
  } else if (action === 'head') {
    powerLabel.textContent = 'HEAD';
    powerFill.classList.add('mode-head');
  } else {
    powerLabel.textContent = 'SHOT';
  }
  const pct = Math.round(state.chargePower * 100);
  powerFill.style.width = `${pct}%`;
  powerBarRole.setAttribute('aria-valuenow', String(pct));
}

function cancelCharge() {
  state.chargeAction = null;
  state.chargePower = 0;
  state.chargeLoft = false;
  powerWrap.hidden = true;
  powerFill.style.width = '0%';
  powerBarRole.setAttribute('aria-valuenow', '0');
}

function releaseCharge(expectedAction = null) {
  if (expectedAction === 'shot' && state.tackleHolding) {
    state.tackleHolding = false;
    state.tackleHoldTime = 0;
    return;
  }
  if (!state.chargeAction) return;
  if (expectedAction && state.chargeAction !== expectedAction) return;
  const action = state.chargeAction;
  const power = state.chargePower;
  const isLofted = state.chargeLoft;
  cancelCharge();

  if (state.userSetPiece) {
    state.userSetPiece = null;
    teammates.forEach((t) => { t.inWall = false; });
    opponents.forEach((o) => { o.inWall = false; });
  }

  if (action === 'shot') triggerShot(power);
  else if (action === 'pass') triggerPass(power, isLofted);
  else if (action === 'cross') triggerCross(power, isLofted);
  else if (action === 'head') triggerHeader(power);
}

function getAimForward() {
  const dir = new THREE.Vector3();
  dir.set(-Math.sin(player.yaw) * Math.cos(player.pitch), Math.sin(player.pitch), -Math.cos(player.yaw) * Math.cos(player.pitch));
  return dir.normalize();
}

function getBallDistance() {
  return Math.hypot(ball.pos.x - player.pos.x, ball.pos.z - player.pos.z);
}

function tryConnectPlayerHeader() {
  if (ball.shotCooldown > 0) return false;
  const dist = getBallDistance();
  // Head height is ~1.62 + jumpY; generous realistic aerial reach for fun responsive timing
  if (dist > 3.15 || ball.pos.y < 0.72 || ball.pos.y > 3.45) return false;

  const p = Math.max(0.3, Math.min(1.0, player.headerPower));
  const aim = getAimForward();
  const horiz = new THREE.Vector3(aim.x, 0, aim.z).normalize();

  const attackingGoal = horiz.z < -0.25 && player.pos.z < -18;
  const speed = 15.5 + p * 12.5;
  let loft = 1.4 + aim.y * 5.2 + p * 2.2;
  if (attackingGoal) {
    // Classic downward bullet header toward the corner beneath the crossbar
    loft = THREE.MathUtils.clamp(0.6 + aim.y * 4.5 + (2.1 - ball.pos.y) * 1.4, -0.4, 3.6);
  } else {
    loft = THREE.MathUtils.clamp(loft, 0.8, 7.2);
  }

  ball.vel.copy(horiz).multiplyScalar(speed);
  ball.vel.y = loft;
  ball.spin.set(0, horiz.x * 2.4, 0);
  ball.shotCooldown = 0.36;
  ball.lastTouchTeam = 'red';
  ball.carrier = null;
  ball.aiTouchLock = 0.26;

  player.headerWindowTimer = 0;
  player.headerSnapTimer = 0.24;
  player.camShake = 0.15 * p;
  state.handKickRecoil = 0.65;
  audio.playHeader(p);
  return true;
}

function triggerHeader(powerNorm = 0.72) {
  if (isBallHeldByGK()) return;
  if (player.headerCooldown > 0 && player.jumpY <= 0.02) return;
  const p = Math.max(0.3, Math.min(1.0, powerNorm));
  player.headerPower = p;
  player.headerWindowTimer = 0.36;

  if (player.jumpY <= 0.02) {
    player.jumpVy = 5.65;
    player.headerCooldown = 0.62;
    player.stamina = Math.max(0, player.stamina - 0.08);
    audio.playFootstep(true);
  }

  tryConnectPlayerHeader();
}

function triggerShot(powerNorm) {
  if (isBallHeldByGK()) return;
  const dist = getBallDistance();
  if (dist > 3.2) return;

  // Contextual aerial header when pressing Shoot on a high ball!
  if (ball.pos.y >= 1.15) {
    triggerHeader(powerNorm);
    return;
  }

  const p = Math.max(0.25, Math.min(1.0, powerNorm));
  const aim = getAimForward();
  const horiz = new THREE.Vector3(aim.x, 0, aim.z).normalize();

  // Authentic curled shot speed & arc from the left wing
  const speed = 17 + p * 18.5;
  const loft = 2.6 + p * 5.2 + Math.max(0, aim.y) * 4.5;

  ball.vel.copy(horiz).multiplyScalar(speed);
  ball.vel.y = Math.min(10.5, loft);
  // Subtle right-footed inside curl toward far corner when attacking from left wing
  ball.spin.set(0, player.pos.x < -3 ? -4.2 * p : 2.6 * p, 0);
  ball.shotCooldown = 0.36;
  ball.lastTouchTeam = 'red';
  ball.carrier = null;
  ball.aiTouchLock = 0.25;

  player.camShake = 0.14 * p;
  state.handKickRecoil = 1.0;
  povLimbs.triggerKick();
  audio.playKick(p);
}

function triggerPass(powerNorm = 0.55, isLofted = false) {
  if (isBallHeldByGK()) return;
  // If user doesn't have the ball, calling Pass raises right hand and signals Red teammates!
  if (getBallDistance() > 3.2) {
    ball.userCalledPass = true;
    state.handCallTimer = 0.85;
    return;
  }
  // Contextual cushioned header pass when ball is airborne
  if (ball.pos.y >= 1.15) {
    triggerHeader(Math.min(0.62, Math.max(0.35, powerNorm)));
    return;
  }

  const p = Math.max(0.2, Math.min(1.0, powerNorm));
  const aim = getAimForward();
  const horiz = new THREE.Vector3(aim.x, 0, aim.z).normalize();

  // Pick red teammate best aligned with aim direction (wider range when lofted)
  const maxDist = isLofted ? 76 : 54;
  let best = null;
  let bestScore = -Infinity;
  teammates.forEach((t) => {
    if (t.role === 'gk') return;
    const to = new THREE.Vector3(t.root.position.x - player.pos.x, 0, t.root.position.z - player.pos.z);
    const d = to.length();
    if (d < 3 || d > maxDist) return;
    const align = to.normalize().dot(horiz);
    const score = align * 2.4 - d * 0.012;
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  });

  const targetDir = best
    ? new THREE.Vector3(
        best.root.position.x + best.vx * (0.25 + p * 0.35) - ball.pos.x,
        0,
        best.root.position.z + best.vz * (0.25 + p * 0.35) - ball.pos.z
      ).normalize()
    : horiz;

  if (best) {
    evaluatePassOffside('red', best.root.position.x, best.root.position.z);
  }

  // Swipe up -> high arcing lobbed pass (clears defenders' heads cleanly); no swipe up -> 1.5x crisp flat ground pass
  const passSpeed = isLofted ? 13.5 + p * 14.5 : (12.0 + p * 16.5) * 1.5;
  ball.vel.copy(targetDir).multiplyScalar(passSpeed);
  ball.vel.y = isLofted ? 11.8 + p * 6.8 : 0.22 + p * 0.48;
  ball.spin.set(0, isLofted ? (player.pos.x < 0 ? 1.8 : -1.8) : 0, 0);
  ball.shotCooldown = 0.38;
  ball.lastTouchTeam = 'red';
  ball.carrier = null;
  ball.aiTouchLock = 0.16;
  state.handKickRecoil = 0.7;
  povLimbs.triggerKick();
  audio.playKick(0.35 + p * 0.5);
}

function triggerCross(powerNorm = 0.65, isLofted = false) {
  if (isBallHeldByGK()) return;
  if (getBallDistance() > 3.1) return;
  const p = Math.max(0.2, Math.min(1.0, powerNorm));
  const targetX = -5.0 + p * 18.0;
  const targetZ = -39.5 - p * 6.5;
  const target = new THREE.Vector3(targetX, 0, targetZ);
  const to = target.sub(ball.pos);
  to.y = 0;
  const dist = Math.max(8, to.length());
  to.normalize();

  // Swipe up -> high arcing cross (clears defenders' heads); no swipe up -> crisp low driven cross (mendatar)
  const speed = isLofted
    ? THREE.MathUtils.clamp(12.8 + p * 14.5 + dist * 0.13, 13.5, 28.5)
    : THREE.MathUtils.clamp(15.5 + p * 16.5 + dist * 0.1, 16, 32);
  ball.vel.copy(to).multiplyScalar(speed);
  ball.vel.y = isLofted ? 12.2 + p * 6.8 : 0.45 + p * 0.85;
  ball.spin.set(0, isLofted ? 3.2 + p * 3.4 : 2.2 + p * 2.0, 0);
  ball.shotCooldown = 0.4;
  ball.lastTouchTeam = 'red';
  ball.carrier = null;
  ball.aiTouchLock = 0.22;
  state.handKickRecoil = 0.85;
  povLimbs.triggerKick();
  audio.playKick(0.45 + p * 0.5);
}

function triggerCutIn() {
  if (player.cutInCooldown > 0 || player.stamina < 0.16) return;
  player.cutInCooldown = 1.15;
  player.cutInTimer = 0.28;
  player.stamina = Math.max(0, player.stamina - 0.14);
  player.camShake = 0.08;
  audio.playTouch();
}

function resizeViewport() {
  const w = Math.max(1, appShell ? appShell.clientWidth : window.innerWidth);
  const h = Math.max(1, appShell ? appShell.clientHeight : window.innerHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  post.setSize(w, h);
}

function applyViewModeLayout() {
  const isLandscapeMode = state.viewMode === 'landscape';
  const isPortraitScreen = window.innerHeight > window.innerWidth;
  state.isRotatedLandscape = isLandscapeMode && isPortraitScreen;

  if (appShell) {
    appShell.classList.toggle('force-landscape', state.isRotatedLandscape);
  }
  if (btnModeAuto && btnModeLandscape) {
    btnModeAuto.classList.toggle('is-active', !isLandscapeMode);
    btnModeAuto.setAttribute('aria-pressed', String(!isLandscapeMode));
    btnModeLandscape.classList.toggle('is-active', isLandscapeMode);
    btnModeLandscape.setAttribute('aria-pressed', String(isLandscapeMode));
  }

  requestAnimationFrame(resizeViewport);
}

function applyGraphicsQuality(quality) {
  state.gfxQuality = quality === 'high' ? 'high' : 'smooth';
  const isHigh = state.gfxQuality === 'high' && !isSoftwareGl;
  const dpr = window.devicePixelRatio || 1;
  renderer.setPixelRatio(isHigh ? Math.min(dpr, 2.0) : Math.min(dpr, 1.3));
  renderer.shadowMap.enabled = isHigh;
  renderer.shadowMap.needsUpdate = true;
  // Darker exposure & dimmer lights in Smooth mode so the pitch looks rich and never washed out
  const isNight = state.timeOfDay === 'night';
  renderer.toneMappingExposure = isNight ? (isHigh ? 1.15 : 0.98) : (isHigh ? 1.18 : 0.78);
  scene.environmentIntensity = isNight ? (isHigh ? 0.24 : 0.12) : (isHigh ? 0.42 : 0.14);
  env.setGraphicsLighting(isHigh);
  if (btnGfxSmooth && btnGfxHigh) {
    btnGfxSmooth.classList.toggle('is-active', !isHigh);
    btnGfxSmooth.setAttribute('aria-pressed', String(!isHigh));
    btnGfxHigh.classList.toggle('is-active', isHigh);
    btnGfxHigh.setAttribute('aria-pressed', String(isHigh));
  }
  resizeViewport();
}

function applyVenue(venue) {
  const isStadium = venue === 'stadium';
  state.venue = isStadium ? 'stadium' : 'city';
  env.setVenue(state.venue);
  audio.setVenue(state.venue);
  if (btnVenueCity && btnVenueStadium) {
    btnVenueCity.classList.toggle('is-active', !isStadium);
    btnVenueCity.setAttribute('aria-pressed', String(!isStadium));
    btnVenueStadium.classList.toggle('is-active', isStadium);
    btnVenueStadium.setAttribute('aria-pressed', String(isStadium));
  }
}

function applyTimeOfDay(mode) {
  const isNight = mode === 'night';
  const isHigh = state.gfxQuality === 'high';
  state.timeOfDay = isNight ? 'night' : 'day';
  renderer.toneMappingExposure = isNight ? (isHigh ? 1.15 : 0.98) : (isHigh ? 1.18 : 0.78);
  scene.environmentIntensity = isNight ? (isHigh ? 0.24 : 0.12) : (isHigh ? 0.42 : 0.14);
  env.setTimeOfDay(isNight);
  if (btnTimeDay && btnTimeNight) {
    btnTimeDay.classList.toggle('is-active', !isNight);
    btnTimeDay.setAttribute('aria-pressed', String(!isNight));
    btnTimeNight.classList.toggle('is-active', isNight);
    btnTimeNight.setAttribute('aria-pressed', String(isNight));
  }
}

async function setViewMode(mode) {
  state.viewMode = mode === 'landscape' ? 'landscape' : 'auto';

  if (state.viewMode === 'landscape') {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Fullscreen may be blocked on some mobile browsers (e.g. iOS Safari)
    }
    try {
      if (screen.orientation && screen.orientation.lock) {
        await screen.orientation.lock('landscape');
      }
    } catch {
      // Fallback to CSS rotated landscape when portrait
    }
  } else {
    try {
      screen.orientation?.unlock?.();
    } catch {
      // Ignore unsupported unlock
    }
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen exit errors
    }
  }

  applyViewModeLayout();
}

function syncOnScreenControls() {
  const visible = state.mode === 'playing' && state.showOnScreenControls;
  touchControls.hidden = !visible;
  if (btnTouch) {
    btnTouch.classList.toggle('is-active', state.showOnScreenControls);
    btnTouch.setAttribute('aria-pressed', String(state.showOnScreenControls));
    btnTouch.textContent = state.showOnScreenControls ? 'Aktif' : 'Nonaktif';
  }
}

// --- UI Mode Management ---
function startMatch() {
  audio.init();
  audio.setVenue(state.venue);
  state.mode = 'playing';
  overlay.hidden = true;
  hudTop.hidden = false;
  hudBottom.hidden = false;
  povHandsWrap.hidden = false;
  syncOnScreenControls();

  resetPlayPositions(false);
  audio.playWhistle(false);
  showBanner('KICK OFF', 'Left Wing POV', 1.5);
  requestCanvasPointerLock();
}

function finishMatchFullTime() {
  state.mode = 'paused';
  if (document.pointerLockElement === canvas) {
    document.exitPointerLock();
  }
  audio.playWhistle(true);
  if (referee) referee.refSignalTimer = 2.0;

  const r = state.scoreRed;
  const w = state.scoreBlue;
  const homeName = getHomeTeamName();
  const awayName = getAwayTeamName();
  const resultText = r > w ? `${homeName} Menang!` : w > r ? `${awayName} Menang!` : 'Pertandingan Seri!';
  overlayTitle.textContent = `FULL TIME  ${r} : ${w}`;
  overlayDesc.textContent = `${homeName} ${r} - ${w} ${awayName} • ${resultText}`;
  btnStart.hidden = true;
  btnResume.hidden = true;
  btnOverlayReset.textContent = 'Main Lagi';
  btnOverlayReset.hidden = false;
  overlay.hidden = false;
}

function pauseMatch() {
  if (state.mode !== 'playing') return;
  state.mode = 'paused';
  if (document.pointerLockElement === canvas) {
    document.exitPointerLock();
  }
  overlayTitle.textContent = 'Match Paused';
  overlayDesc.textContent = 'Take a breather or adjust your view, then jump right back onto the wing.';
  btnStart.hidden = true;
  btnResume.hidden = false;
  btnOverlayReset.textContent = 'Reset Kickoff';
  btnOverlayReset.hidden = false;
  overlay.hidden = false;
}

function resumeMatch() {
  if (state.mode !== 'paused') return;
  state.mode = 'playing';
  overlay.hidden = true;
  requestCanvasPointerLock();
}

function toggleGoProMode() {
  state.goproPure = !state.goproPure;
  document.body.classList.toggle('gopro-pure', state.goproPure);
  if (btnCam) {
    btnCam.classList.toggle('is-active', state.goproPure);
    btnCam.setAttribute('aria-pressed', String(state.goproPure));
    btnCam.textContent = state.goproPure ? 'GoPro FX On' : 'GoPro FX';
  }
  post.setGoProStrength(state.goproPure);
}

function requestCanvasPointerLock() {
  if (state.isTouchDevice) return;
  try {
    canvas.requestPointerLock?.();
  } catch {
    // Fallback drag-to-look still works seamlessly
  }
}

// --- Event Listeners ---
function openGuideModal() {
  if (!guideModal) return;
  guideModal.hidden = false;
  btnGuideClose?.focus();
}

function closeGuideModal() {
  if (!guideModal || guideModal.hidden) return;
  guideModal.hidden = true;
  btnGuide?.focus();
}

btnStart.addEventListener('click', startMatch);
btnResume.addEventListener('click', resumeMatch);
if (btnGuide) btnGuide.addEventListener('click', openGuideModal);
if (btnGuideClose) btnGuideClose.addEventListener('click', closeGuideModal);
if (guideModal) {
  guideModal.addEventListener('click', (e) => {
    if (e.target === guideModal) closeGuideModal();
  });
}
btnOverlayReset.addEventListener('click', () => {
  resetPlayPositions(true);
  resumeMatch();
  audio.playWhistle(false);
});
if (btnMenu) {
  btnMenu.addEventListener('click', pauseMatch);
}
if (btnTouch) {
  btnTouch.addEventListener('click', () => {
    state.showOnScreenControls = !state.showOnScreenControls;
    syncOnScreenControls();
  });
}
if (btnModeAuto) {
  btnModeAuto.addEventListener('click', () => setViewMode('auto'));
}
if (btnModeLandscape) {
  btnModeLandscape.addEventListener('click', () => setViewMode('landscape'));
}
if (btnVenueCity) {
  btnVenueCity.addEventListener('click', () => applyVenue('city'));
}
if (btnVenueStadium) {
  btnVenueStadium.addEventListener('click', () => applyVenue('stadium'));
}
if (btnTimeDay) {
  btnTimeDay.addEventListener('click', () => applyTimeOfDay('day'));
}
if (btnTimeNight) {
  btnTimeNight.addEventListener('click', () => applyTimeOfDay('night'));
}

// --- PWA Service Worker, Fullscreen Toggle & Install App Prompt ---
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

function isDocumentFullscreen() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

function syncFullscreenBtn() {
  if (!btnFullscreen) return;
  const fs = isDocumentFullscreen();
  btnFullscreen.classList.toggle('is-active', fs);
  btnFullscreen.setAttribute('aria-pressed', String(fs));
}

async function toggleFullscreen() {
  const root = document.documentElement;
  try {
    if (!isDocumentFullscreen()) {
      if (root.requestFullscreen) {
        await root.requestFullscreen();
      } else if (root.webkitRequestFullscreen) {
        root.webkitRequestFullscreen();
      }
      if (screen.orientation?.lock && state.viewMode === 'landscape') {
        await screen.orientation.lock('landscape').catch(() => {});
      }
    } else {
      if (document.exitFullscreen) {
        await document.exitFullscreen();
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      }
    }
  } catch {
    // Ignore browser gesture/fullscreen restrictions
  }
  syncFullscreenBtn();
  resizeViewport();
}

if (btnFullscreen) {
  btnFullscreen.addEventListener('click', toggleFullscreen);
}
document.addEventListener('fullscreenchange', () => {
  syncFullscreenBtn();
  resizeViewport();
});
document.addEventListener('webkitfullscreenchange', () => {
  syncFullscreenBtn();
  resizeViewport();
});

let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (btnInstallApp) btnInstallApp.hidden = false;
});
window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  if (btnInstallApp) btnInstallApp.hidden = true;
});
if (btnInstallApp) {
  btnInstallApp.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    try {
      await deferredInstallPrompt.userChoice;
    } catch {
      // ignore
    }
    deferredInstallPrompt = null;
    btnInstallApp.hidden = true;
  });
}
if (btnGfxSmooth) {
  btnGfxSmooth.addEventListener('click', () => applyGraphicsQuality('smooth'));
}
if (btnGfxHigh) {
  btnGfxHigh.addEventListener('click', () => applyGraphicsQuality('high'));
}
if (btnCam) btnCam.addEventListener('click', toggleGoProMode);
if (btnSound) {
  btnSound.addEventListener('click', () => {
    audio.init();
    const next = !audio.enabled;
    audio.setEnabled(next);
    btnSound.classList.toggle('is-active', next);
    btnSound.setAttribute('aria-pressed', String(next));
    btnSound.textContent = next ? 'Suara On' : 'Suara Off';
  });
}

canvas.addEventListener('click', () => {
  if (state.mode === 'playing' && document.pointerLockElement !== canvas && !state.isTouchDevice) {
    requestCanvasPointerLock();
  }
});

canvas.addEventListener('mousedown', (e) => {
  if (state.mode !== 'playing') return;
  if (e.button === 0) {
    startCharge('shot');
  } else if (e.button === 2) {
    startCharge('pass');
  }
  draggingLook = true;
  mouseDragDist = 0;
  lastPointerX = e.clientX;
  lastPointerY = e.clientY;
});

window.addEventListener('mouseup', (e) => {
  draggingLook = false;
  if (e.button === 0 && state.chargeAction === 'shot' && state.mode === 'playing') {
    // Only shoot if the user clicked/held instead of swiping to look around
    if (mouseDragDist < 12 || document.pointerLockElement === canvas) {
      releaseCharge('shot');
    } else {
      cancelCharge();
    }
  } else if (e.button === 2 && state.chargeAction === 'pass' && state.mode === 'playing') {
    releaseCharge('pass');
  }
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('mousemove', (e) => {
  if (state.mode !== 'playing') return;
  const sens = 0.0024;
  if (document.pointerLockElement === canvas) {
    if (Math.abs(e.movementX) > 0.5 || Math.abs(e.movementY) > 0.5) {
      player.manualLookTimer = 0.18;
    }
    player.yaw -= e.movementX * sens;
    player.pitch = THREE.MathUtils.clamp(player.pitch - e.movementY * sens, -0.84, 0.52);
  } else if (draggingLook) {
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    mouseDragDist += Math.hypot(dx, dy);
    if (mouseDragDist >= 12 && state.chargeAction === 'shot') {
      cancelCharge();
    }
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
      player.manualLookTimer = ball.carrier === 'player' ? 0.35 : 0.18;
    }
    player.yaw -= dx * sens * 2.6;
    player.pitch = THREE.MathUtils.clamp(player.pitch - dy * sens * 1.8, -0.84, 0.52);
  }
});

// Touch swipe-to-look anywhere on the canvas (works simultaneously with movement joystick)
canvas.addEventListener('touchstart', (e) => {
  if (state.mode !== 'playing') return;
  if (lookTouchId === null && e.changedTouches.length > 0) {
    const t = e.changedTouches[0];
    lookTouchId = t.identifier;
    lastTouchLookX = t.clientX;
    lastTouchLookY = t.clientY;
    player.manualLookTimer = ball.carrier === 'player' ? 0.35 : 0.18;
  }
}, { passive: false });

canvas.addEventListener('touchmove', (e) => {
  if (state.mode !== 'playing' || lookTouchId === null) return;
  for (const t of e.changedTouches) {
    if (t.identifier === lookTouchId) {
      if (e.cancelable) e.preventDefault();
      const rawDx = t.clientX - lastTouchLookX;
      const rawDy = t.clientY - lastTouchLookY;
      lastTouchLookX = t.clientX;
      lastTouchLookY = t.clientY;
      const dx = state.isRotatedLandscape ? rawDy : rawDx;
      const dy = state.isRotatedLandscape ? -rawDx : rawDy;
      const touchSens = 0.0105; // Crisp 2x swipe sensitivity for effortless 180-degree turns!
      player.yaw -= dx * touchSens;
      player.pitch = THREE.MathUtils.clamp(player.pitch - dy * touchSens * 0.65, -0.84, 0.52);
      player.manualLookTimer = ball.carrier === 'player' ? 0.35 : 0.18;
      break;
    }
  }
}, { passive: false });

const endTouchLook = (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === lookTouchId) {
      lookTouchId = null;
      break;
    }
  }
};
canvas.addEventListener('touchend', endTouchLook, { passive: true });
canvas.addEventListener('touchcancel', endTouchLook, { passive: true });

window.addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
    e.preventDefault();
  }
  keys.add(e.code);

  if (e.code === 'Escape') {
    if (guideModal && !guideModal.hidden) {
      closeGuideModal();
      return;
    }
    if (state.mode === 'playing') pauseMatch();
    else if (state.mode === 'paused') resumeMatch();
    return;
  }
  if (state.mode !== 'playing') return;

  if (e.code === 'Space' && !state.chargeAction) {
    startCharge('shot');
  } else if (e.code === 'KeyE' && !state.chargeAction) {
    startCharge('pass', e.shiftKey);
  } else if (e.code === 'KeyQ' && !state.chargeAction) {
    startCharge('cross', e.shiftKey);
  } else if ((e.code === 'KeyH' || e.code === 'KeyV') && !state.chargeAction) {
    startCharge('head');
  } else if (e.code === 'KeyF') {
    triggerCutIn();
  } else if (e.code === 'KeyC') {
    toggleGoProMode();
  } else if (e.code === 'KeyR') {
    resetPlayPositions(false);
    audio.playWhistle(false);
    showBanner('RESET', 'Ball on the left wing', 1.1);
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (state.mode !== 'playing') return;
  if (e.code === 'Space') {
    releaseCharge('shot');
  } else if (e.code === 'KeyE') {
    releaseCharge('pass');
  } else if (e.code === 'KeyQ') {
    releaseCharge('cross');
  } else if (e.code === 'KeyH' || e.code === 'KeyV') {
    releaseCharge('head');
  }
});

// On-screen controls: full independent multi-touch Pointer Events so right-side buttons
// ALWAYS respond immediately even while the left joystick is actively held/dragged!
if (touchMoveZone) {
  let stickPointerId = null;
  let sprintPointerId = null;
  const maxR = 34;

  const updateStick = (clientX, clientY) => {
    const rect = touchMoveZone.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const rawDx = clientX - cx;
    const rawDy = clientY - cy;
    let dx = state.isRotatedLandscape ? rawDy : rawDx;
    let dy = state.isRotatedLandscape ? -rawDx : rawDy;
    const d = Math.hypot(dx, dy);
    if (d > maxR) {
      dx = (dx / d) * maxR;
      dy = (dy / d) * maxR;
    }
    touchStickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    touchInput.moveX = dx / maxR;
    touchInput.moveY = dy / maxR;
  };

  touchMoveZone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (stickPointerId !== null) return;
    stickPointerId = e.pointerId;
    touchMoveZone.setPointerCapture?.(e.pointerId);
    updateStick(e.clientX, e.clientY);
  });

  touchMoveZone.addEventListener('pointermove', (e) => {
    if (e.pointerId === stickPointerId) {
      e.preventDefault();
      updateStick(e.clientX, e.clientY);
    }
  });

  const endStick = (e) => {
    if (e.pointerId !== stickPointerId) return;
    stickPointerId = null;
    touchInput.moveX = 0;
    touchInput.moveY = 0;
    touchStickKnob.style.transform = 'translate(0px, 0px)';
  };
  touchMoveZone.addEventListener('pointerup', endStick);
  touchMoveZone.addEventListener('pointercancel', endStick);

  // Sprint button (independent pointer capture)
  touchSprintBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    sprintPointerId = e.pointerId;
    touchSprintBtn.setPointerCapture?.(e.pointerId);
    touchSprintBtn.classList.add('is-pressed');
    touchInput.sprinting = true;
  });
  const endSprint = (e) => {
    if (e.pointerId !== sprintPointerId) return;
    sprintPointerId = null;
    touchSprintBtn.classList.remove('is-pressed');
    touchInput.sprinting = false;
  };
  touchSprintBtn.addEventListener('pointerup', endSprint);
  touchSprintBtn.addEventListener('pointercancel', endSprint);

  // Independent chargeable multi-touch action buttons (Pass / Call, Cross, Shoot, Head)
  // Pass & Cross support swipe-up while holding to toggle lobbed (lambung) vs flat (mendatar)!
  const bindChargeButton = (btn, action) => {
    let activeId = null;
    let startX = 0;
    let startY = 0;
    const supportsLoftSwipe = action === 'pass' || action === 'cross';

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      activeId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      btn.setPointerCapture?.(e.pointerId);
      btn.classList.add('is-pressed');
      startCharge(action, false, true);
    });

    if (supportsLoftSwipe) {
      btn.addEventListener('pointermove', (e) => {
        if (e.pointerId !== activeId || state.chargeAction !== action) return;
        // Visual upward swipe (accounts for CSS 90deg rotated landscape)
        const upSwipe = state.isRotatedLandscape ? (e.clientX - startX) : (startY - e.clientY);
        const loftNow = upSwipe >= 16;
        if (loftNow !== state.chargeLoft && (loftNow || upSwipe < 8)) {
          state.chargeLoft = loftNow;
          powerLabel.textContent = action === 'pass'
            ? (loftNow ? 'PASS ↑' : 'PASS')
            : (loftNow ? 'CROSS ↑' : 'CROSS');
        }
      });
    }

    const endCharge = (e) => {
      if (e.pointerId !== activeId) return;
      e.stopPropagation();
      activeId = null;
      btn.classList.remove('is-pressed');
      releaseCharge(action);
    };
    btn.addEventListener('pointerup', endCharge);
    btn.addEventListener('pointercancel', endCharge);
  };

  bindChargeButton(touchPassBtn, 'pass');
  bindChargeButton(touchCrossBtn, 'cross');
  bindChargeButton(touchShootBtn, 'shot');
  if (touchHeadBtn) bindChargeButton(touchHeadBtn, 'head');
}

window.addEventListener('resize', applyViewModeLayout);
window.addEventListener('orientationchange', applyViewModeLayout);
document.addEventListener('fullscreenchange', applyViewModeLayout);

// --- Simulation Update ---
function updatePlayer(dt) {
  let forwardInput = 0;
  let rightInput = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) forwardInput += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) forwardInput -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) rightInput += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) rightInput -= 1;

  forwardInput += -touchInput.moveY;
  rightInput += touchInput.moveX;

  const mag = Math.hypot(forwardInput, rightInput);
  if (mag > 1) {
    forwardInput /= mag;
    rightInput /= mag;
  }

  const wantsSprint = (keys.has('ShiftLeft') || keys.has('ShiftRight') || touchInput.sprinting) && mag > 0.1;
  const sprinting = wantsSprint && player.stamina > 0.05;

  if (sprinting) player.stamina = Math.max(0, player.stamina - dt * 0.22);
  else player.stamina = Math.min(1, player.stamina + dt * 0.16);

  if (player.cutInCooldown > 0) player.cutInCooldown = Math.max(0, player.cutInCooldown - dt);
  if (player.headerCooldown > 0) player.headerCooldown = Math.max(0, player.headerCooldown - dt);
  if (player.headerSnapTimer > 0) player.headerSnapTimer = Math.max(0, player.headerSnapTimer - dt);

  // Player vertical jump physics for aerial headers
  if (player.jumpY > 0 || player.jumpVy > 0) {
    player.jumpY += player.jumpVy * dt;
    player.jumpVy -= 18.6 * dt;
    if (player.jumpY <= 0) {
      player.jumpY = 0;
      player.jumpVy = 0;
      audio.playFootstep(false);
    }
  }
  if (player.headerWindowTimer > 0) {
    player.headerWindowTimer = Math.max(0, player.headerWindowTimer - dt);
    tryConnectPlayerHeader();
  }

  if (player.tackleCooldown > 0) player.tackleCooldown = Math.max(0, player.tackleCooldown - dt);
  if (player.tackleRecovery > 0 && player.tackleTimer <= 0) {
    player.tackleRecovery = Math.max(0, player.tackleRecovery - dt);
  }

  // Hold-to-slide-tackle trigger at 0.25s hold threshold
  if (state.tackleHolding) {
    state.tackleHoldTime += dt;
    if (state.tackleHoldTime >= 0.25) {
      state.tackleHolding = false;
      state.tackleHoldTime = 0;
      triggerSlideTackle();
    }
  }

  // While lining up a user Free Kick or Penalty, keep player planted behind the ball so they can aim freely
  if (state.userSetPiece) {
    player.vel.set(0, 0, 0);
    if (state.chargeAction) {
      const rate = state.chargeAction === 'pass' ? 1.25 : 1.15;
      state.chargePower = Math.min(1, state.chargePower + dt * rate);
      const pct = Math.round(state.chargePower * 100);
      powerFill.style.width = `${pct}%`;
      powerBarRole.setAttribute('aria-valuenow', String(pct));
    }
    povLimbs.update(dt, 0, 0, player.pos, player.yaw, 0);
    updatePovHandsOverlay(dt, 0);
    updateShootTackleButton();
    return;
  }

  const forwardVec = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const rightVec = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));

  let moveDir = new THREE.Vector3()
    .addScaledVector(forwardVec, forwardInput)
    .addScaledVector(rightVec, rightInput);

  if (player.tackleTimer > 0) {
    player.tackleTimer = Math.max(0, player.tackleTimer - dt);
    moveDir.copy(forwardVec);
  } else if (player.cutInTimer > 0) {
    player.cutInTimer = Math.max(0, player.cutInTimer - dt);
    // Sharp diagonal cut-in burst toward the goal mouth
    moveDir.addScaledVector(rightVec, 1.35).normalize();
  }

  const maxSpeed = player.tackleTimer > 0
    ? (player.isSlideTackling ? 11.8 : 9.4)
    : player.tackleRecovery > 0
      ? 2.2
      : player.cutInTimer > 0
        ? 11.4
        : sprinting
          ? 9.1
          : 6.2;
  const targetVx = moveDir.x * maxSpeed;
  const targetVz = moveDir.z * maxSpeed;

  const accel = mag > 0.05 || player.cutInTimer > 0 ? 10.5 : 8.5;
  player.vel.x = THREE.MathUtils.lerp(player.vel.x, targetVx, Math.min(1, dt * accel));
  player.vel.z = THREE.MathUtils.lerp(player.vel.z, targetVz, Math.min(1, dt * accel));

  player.pos.x += player.vel.x * dt;
  player.pos.z += player.vel.z * dt;

  // Keep player inside perimeter fence runoff
  player.pos.x = THREE.MathUtils.clamp(player.pos.x, -PITCH.halfW - 2.6, PITCH.halfW + 2.6);
  player.pos.z = THREE.MathUtils.clamp(player.pos.z, -PITCH.halfL - 2.6, PITCH.halfL + 2.6);

  // Stride phase & footstep sounds (paused while airborne during jump/header)
  const speed = Math.hypot(player.vel.x, player.vel.z);
  const speedNorm = Math.min(1, speed / 9.1);
  if (speed > 0.6 && player.jumpY <= 0.02) {
    player.stepPhase += dt * (4.2 + speedNorm * 7.8);
    const sign = Math.sin(player.stepPhase) >= 0 ? 1 : -1;
    if (sign !== player.lastStepSign) {
      player.lastStepSign = sign;
      audio.playFootstep(sprinting);
    }
  }

  // Camera dynamic banking & FOV
  const targetBank = -rightInput * (sprinting ? 0.036 : 0.018);
  player.camBank = THREE.MathUtils.lerp(player.camBank, targetBank, Math.min(1, dt * 7));

  const targetFov = sprinting ? SPRINT_FOV : BASE_FOV;
  camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 5.5));
  camera.updateProjectionMatrix();
  post.setSprintAmount(sprinting && !reducedMotion ? 1.0 : 0.0);

  // Action power bar charging (Shot / Pass / Cross)
  if (state.chargeAction) {
    const rate = state.chargeAction === 'pass' ? 1.25 : 1.15;
    state.chargePower = Math.min(1, state.chargePower + dt * rate);
    const pct = Math.round(state.chargePower * 100);
    powerFill.style.width = `${pct}%`;
    powerBarRole.setAttribute('aria-valuenow', String(pct));
  }

  // Update stamina HUD
  const stamPct = Math.round(player.stamina * 100);
  staminaFill.style.width = `${stamPct}%`;
  staminaBarRole.setAttribute('aria-valuenow', String(stamPct));

  // Dribble & first-touch chest/foot cushioning control on high balls (cannot steal from a GK!)
  if (!isBallHeldByGK() && ball.shotCooldown <= 0) {
    const d = getBallDistance();
    if (d < 1.95 && ball.pos.y < 1.15) {
      if (ball.pendingOffside && ball.pendingOffside.team === 'red') {
        if (triggerOffsideCall()) return;
      }
      const lead = sprinting ? 1.65 : 1.25;
      const desiredX = player.pos.x + forwardVec.x * lead + player.vel.x * 0.09;
      const desiredZ = player.pos.z + forwardVec.z * lead + player.vel.z * 0.09;
      const pull = Math.min(1, dt * 9.5);
      ball.vel.x = THREE.MathUtils.lerp(ball.vel.x, (desiredX - ball.pos.x) * 8.5, pull);
      ball.vel.z = THREE.MathUtils.lerp(ball.vel.z, (desiredZ - ball.pos.z) * 8.5, pull);
      if (ball.pos.y > BALL_RADIUS + 0.02) {
        ball.pos.y = THREE.MathUtils.lerp(ball.pos.y, BALL_RADIUS, Math.min(1, dt * 16));
        ball.vel.y = Math.min(0, ball.vel.y);
      }
      ball.lastTouchTeam = 'red';
      ball.carrier = 'player';
      ball.userCalledPass = false;
      state.handCallTimer = 0;
    } else if (
      d < 2.05 &&
      ball.pos.y >= 1.15 &&
      ball.pos.y <= 2.35 &&
      ball.vel.y < 4.0 &&
      player.headerWindowTimer <= 0
    ) {
      // Soft first-touch chest/thigh trap bringing an aerial ball smoothly down to your feet!
      ball.vel.x = ball.vel.x * 0.24 + forwardVec.x * 1.6 + player.vel.x * 0.35;
      ball.vel.z = ball.vel.z * 0.24 + forwardVec.z * 1.6 + player.vel.z * 0.35;
      ball.vel.y = -1.4;
      ball.spin.set(0, 0, 0);
      ball.lastTouchTeam = 'red';
      ball.shotCooldown = 0.2;
      ball.userCalledPass = false;
      state.handCallTimer = 0;
      audio.playTouch();
    } else if (ball.carrier === 'player') {
      ball.carrier = null;
    }
  }

  povLimbs.update(dt, player.stepPhase, reducedMotion ? 0 : speedNorm, player.pos, player.yaw, player.jumpY);
  updatePovHandsOverlay(dt, speedNorm);
  updateShootTackleButton();
}

function updatePovHandsOverlay(dt, speedNorm) {
  if (!povHandLeft || !povHandRight) return;
  if (state.handKickRecoil > 0) {
    state.handKickRecoil = Math.max(0, state.handKickRecoil - dt * 3.6);
  }
  if (state.handCallTimer > 0) {
    state.handCallTimer = Math.max(0, state.handCallTimer - dt);
  }
  if (reducedMotion) {
    povHandLeft.style.transform = 'translate3d(0, 58vh, 0)';
    povHandRight.style.transform = 'translate3d(0, 58vh, 0)';
    return;
  }

  // First-person goal celebration: main player claps hands rhythmically!
  if (state.goalFreezeTimer > 0 && state.celebrationTeam === 'red' && state.celebrationType > 0) {
    const clap = Math.pow(0.5 + 0.5 * Math.sin(elapsed * 14.5), 2);
    const xIn = (10 + clap * 10).toFixed(2);
    const yUp = (-6 - clap * 2.5).toFixed(2);
    const rot = (12 + clap * 8).toFixed(2);
    const sc = (1.02 + clap * 0.03).toFixed(3);
    povHandLeft.style.transform = `translate3d(${xIn}vw, ${yUp}vh, 0) rotate(${rot}deg) scale(${sc})`;
    povHandRight.style.transform = `translate3d(-${xIn}vw, ${yUp}vh, 0) rotate(-${rot}deg) scale(${sc})`;
    return;
  }

  // Smoothly ramp run intensity so transitions between idle, jog, and sprint feel fluid (never stiff)
  player.smoothedSpeedNorm = THREE.MathUtils.lerp(
    player.smoothedSpeedNorm,
    speedNorm,
    Math.min(1, dt * 6.5)
  );
  const run = player.smoothedSpeedNorm;

  const bankVw = player.camBank * 14;
  const recoil = Math.sin(state.handKickRecoil * Math.PI);

  const leftSwing = Math.sin(player.stepPhase);
  const rightSwing = -leftSwing;

  const computeHandTransform = (swing, side) => {
    const idleDropVh = 56 * (1 - run);
    const forwardAmt = Math.max(0, swing);
    const backAmt = Math.max(0, -swing);

    const fwdEase = Math.sin(forwardAmt * Math.PI * 0.5);
    const backEase = backAmt * backAmt * 0.55 + backAmt * 0.45;

    const runYVh = (14 - fwdEase * 22 + backEase * 46) * run;
    const totalYVh = idleDropVh + runYVh + recoil * 4.5 * run;

    const inwardVw = (-side * fwdEase * 3.8 + side * backEase * 3.2) * run;
    const totalXVw = bankVw * run + inwardVw + side * recoil * 2.2 * run;

    const rotDeg = (side * (-fwdEase * 9 + backEase * 12)) * run + side * recoil * 7 * run;
    const scale = 1.0 + (fwdEase * 0.05 - backEase * 0.1) * run;

    return `translate3d(${totalXVw.toFixed(2)}vw, ${totalYVh.toFixed(2)}vh, 0) rotate(${rotDeg.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
  };

  povHandLeft.style.transform = computeHandTransform(leftSwing, -1);

  // Calling for the ball: raise right hand high to the top of the screen at ~70° vertical angle,
  // with full forearm & red jersey sleeve anchored cleanly below the bottom edge (never cut off!)
  if (state.handCallTimer > 0) {
    const dur = 0.85;
    const p = Math.max(0, Math.min(1, 1 - state.handCallTimer / dur));
    const lift = Math.sin(p * Math.PI);
    const singleWave = Math.sin(p * Math.PI * 2) * lift;
    const ry = 56 * (1 - lift) - 44 * lift;
    const rx = 2 * lift + singleWave * 2.5;
    // Extended right arm sits ~60° from horizontal; +10° clockwise brings it to ~70° upright vertical!
    const rRot = 10 * lift + singleWave * 7;
    const rScale = 1.0 + 0.12 * lift;
    povHandRight.style.transform = `translate3d(${rx.toFixed(2)}vw, ${ry.toFixed(2)}vh, 0) rotate(${rRot.toFixed(2)}deg) scale(${rScale.toFixed(3)})`;
  } else {
    povHandRight.style.transform = computeHandTransform(rightSwing, 1);
  }
}

function updateBall(dt) {
  if (ball.shotCooldown > 0) ball.shotCooldown = Math.max(0, ball.shotCooldown - dt);

  const hw = PITCH.goalWidth / 2;
  const fx = PITCH.halfW + 4.1;
  const fz = PITCH.halfL + 4.3;
  // Sub-step high-speed shots/passes so 2x rockets never tunnel through posts or goal nets
  const subSteps = ball.vel.lengthSq() > 900 ? 3 : 1;
  const sdt = dt / subSteps;

  for (let s = 0; s < subSteps; s++) {
    // Gravity & air drag
    ball.vel.y -= 18.2 * sdt;
    const horizDrag = ball.pos.y <= BALL_RADIUS + 0.04 ? 1.75 : 0.34;
    ball.vel.x -= ball.vel.x * horizDrag * sdt;
    ball.vel.z -= ball.vel.z * horizDrag * sdt;

    // Magnus lateral curve effect (realistic curling shots & crosses!)
    if (Math.abs(ball.spin.y) > 0.05 && ball.pos.y > BALL_RADIUS + 0.05) {
      ball.vel.x += ball.vel.z * ball.spin.y * 0.065 * sdt;
      ball.vel.z -= ball.vel.x * ball.spin.y * 0.065 * sdt;
      ball.spin.y *= Math.max(0, 1 - sdt * 0.5);
    }

    ball.pos.addScaledVector(ball.vel, sdt);

    // Turf bounce
    if (ball.pos.y < BALL_RADIUS) {
      ball.pos.y = BALL_RADIUS;
      if (ball.vel.y < -1.1) {
        ball.vel.y = -ball.vel.y * 0.56;
        audio.playTouch();
      } else {
        ball.vel.y = 0;
      }
    }

    // Goal detection (North Goal: attacking!)
    if (state.goalFreezeTimer <= 0) {
      if (ball.pos.z < -PITCH.halfL - 0.12 && Math.abs(ball.pos.x) < hw - 0.12 && ball.pos.y < PITCH.goalHeight) {
        state.scoreRed += 1;
        syncGiantScoreboard();
        env.northGoal.ripple = 1.0;
        audio.playNetSwish();
        audio.playGoalCheer();
        const celebIdx = 2 + Math.floor(Math.random() * 3);
        const celebNames = ['', '', 'Fist Pump', 'Airplane Run', 'Crowd Salute'];
        state.celebrationType = celebIdx;
        state.celebrationTeam = 'red';
        teammates.forEach((t) => { if (t.role !== 'gk') t.celebrationMode = celebIdx; });
        showBanner('GOAL', celebNames[celebIdx], 2.5);
        state.nextKickoffTeam = 'white';
        state.goalFreezeTimer = 2.8;
        ball.vel.multiplyScalar(0.32);
      } else if (ball.pos.z > PITCH.halfL + 0.12 && Math.abs(ball.pos.x) < hw - 0.12 && ball.pos.y < PITCH.goalHeight) {
        state.scoreBlue += 1;
        syncGiantScoreboard();
        env.southGoal.ripple = 1.0;
        audio.playNetSwish();
        audio.playWhistle(true);
        audio.playConcedeGroan();
        const celebIdx = 2 + Math.floor(Math.random() * 3);
        state.celebrationType = celebIdx;
        state.celebrationTeam = 'white';
        opponents.forEach((o) => { if (o.role !== 'gk') o.celebrationMode = celebIdx; });
        showBanner('GOAL CONCEDED', 'Red to kick off from center', 2.4);
        state.nextKickoffTeam = 'red';
        state.goalFreezeTimer = 2.6;
        ball.vel.multiplyScalar(0.32);
      }
    }

    // Goalpost & crossbar clangs
    [
      [-hw, -PITCH.halfL],
      [hw, -PITCH.halfL],
      [-hw, PITCH.halfL],
      [hw, PITCH.halfL],
    ].forEach(([px, pz]) => {
      const dx = ball.pos.x - px;
      const dz = ball.pos.z - pz;
      const dist = Math.hypot(dx, dz);
      if (dist < BALL_RADIUS + 0.08 && ball.pos.y < PITCH.goalHeight + 0.08) {
        const nx = dx / (dist || 1);
        const nz = dz / (dist || 1);
        ball.pos.x = px + nx * (BALL_RADIUS + 0.09);
        ball.pos.z = pz + nz * (BALL_RADIUS + 0.09);
        const dot = ball.vel.x * nx + ball.vel.z * nz;
        if (dot < 0) {
          ball.vel.x -= 1.85 * dot * nx;
          ball.vel.z -= 1.85 * dot * nz;
          audio.playPostClang();
        }
      }
    });

    // Net back containment when ball enters goal
    if (Math.abs(ball.pos.x) < hw && ball.pos.y < PITCH.goalHeight) {
      if (ball.pos.z < -PITCH.halfL - PITCH.goalDepth + 0.25) {
        ball.pos.z = -PITCH.halfL - PITCH.goalDepth + 0.25;
        ball.vel.z = Math.abs(ball.vel.z) * 0.2;
      }
      if (ball.pos.z > PITCH.halfL + PITCH.goalDepth - 0.25) {
        ball.pos.z = PITCH.halfL + PITCH.goalDepth - 0.25;
        ball.vel.z = -Math.abs(ball.vel.z) * 0.2;
      }
    }

    // Perimeter fence bounce so ball stays playable
    if (ball.pos.x < -fx) { ball.pos.x = -fx; ball.vel.x = Math.abs(ball.vel.x) * 0.45; }
    if (ball.pos.x > fx) { ball.pos.x = fx; ball.vel.x = -Math.abs(ball.vel.x) * 0.45; }
    if (ball.pos.z < -fz && !(Math.abs(ball.pos.x) < hw && ball.pos.y < PITCH.goalHeight)) {
      ball.pos.z = -fz;
      ball.vel.z = Math.abs(ball.vel.z) * 0.45;
    }
    if (ball.pos.z > fz && !(Math.abs(ball.pos.x) < hw && ball.pos.y < PITCH.goalHeight)) {
      ball.pos.z = fz;
      ball.vel.z = -Math.abs(ball.vel.z) * 0.45;
    }
  }

  // Out-of-bounds detection: Throw-In on touchlines, Goal Kick / Corner on goal lines
  if (state.goalFreezeTimer <= 0 && !state.restart) {
    const outSide = Math.abs(ball.pos.x) > PITCH.halfW + 0.35;
    const outEnd = Math.abs(ball.pos.z) > PITCH.halfL + 0.35 && !(Math.abs(ball.pos.x) < hw && ball.pos.y < PITCH.goalHeight);
    if (outSide) {
      startRestart('throwin', ball.lastTouchTeam === 'red' ? 'white' : 'red', ball.pos.x, ball.pos.z);
    } else if (outEnd) {
      const northEnd = ball.pos.z < 0;
      if (northEnd) {
        if (ball.lastTouchTeam === 'red') {
          startRestart('goalkick', 'white', ball.pos.x >= 0 ? 5.2 : -5.2, -PITCH.halfL + 5.5);
        } else {
          startRestart('corner', 'red', ball.pos.x >= 0 ? PITCH.halfW - 0.5 : -PITCH.halfW + 0.5, -PITCH.halfL + 0.5);
        }
      } else {
        if (ball.lastTouchTeam === 'white') {
          startRestart('goalkick', 'red', ball.pos.x >= 0 ? 5.2 : -5.2, PITCH.halfL - 5.5);
        } else {
          startRestart('corner', 'white', ball.pos.x >= 0 ? PITCH.halfW - 0.5 : -PITCH.halfW + 0.5, PITCH.halfL - 0.5);
        }
      }
    }
  }

  // Update visual mesh rotation from rolling velocity
  ballMesh.position.copy(ball.pos);
  ballMesh.rotation.x += (ball.vel.z / BALL_RADIUS) * dt;
  ballMesh.rotation.z -= (ball.vel.x / BALL_RADIUS) * dt;
  ballMesh.rotation.y += ball.spin.y * dt;

  // Ground shadow scales with height
  const hScale = Math.max(0.45, 1.0 - ball.pos.y * 0.08);
  ballShadow.position.set(ball.pos.x, 0.03, ball.pos.z);
  ballShadow.scale.set(hScale, hScale, 1);
}

function startRestart(type, team, rawX, rawZ) {
  ball.vel.set(0, 0, 0);
  ball.spin.set(0, 0, 0);
  ball.carrier = null;
  ball.aiTouchLock = 0.6;
  ball.shotCooldown = 0.4;
  cancelCharge();

  let rx = rawX;
  let rz = rawZ;
  if (type === 'throwin') {
    rx = Math.sign(rawX || -1) * (PITCH.halfW + 0.12);
    rz = THREE.MathUtils.clamp(rawZ, -PITCH.halfL + 2.5, PITCH.halfL - 2.5);
  }

  const teamArr = team === 'red' ? teammates : opponents;
  let taker = null;

  if (type === 'goalkick') {
    taker = teamArr.find((p) => p.role === 'gk') || teamArr[0];
    ball.pos.set(rx, BALL_RADIUS, rz);
    taker.root.position.set(rx, 0, rz + (team === 'white' ? -1.4 : 1.4));
    taker.root.rotation.y = team === 'white' ? 0 : Math.PI;
    audio.playWhistle(false);
    showBanner('GOAL KICK', team === 'red' ? 'Red keeper lines up' : 'White keeper lines up', 1.5);
  } else if (type === 'throwin') {
    // AI teammates always take throw-ins (main player stays free on the pitch to receive!)
    let bestD = Infinity;
    teamArr.forEach((p) => {
      if (p.role === 'gk') return;
      const d = Math.hypot(p.root.position.x - rx, p.root.position.z - rz);
      if (d < bestD) { bestD = d; taker = p; }
    });
    if (taker) {
      taker.root.position.set(rx + Math.sign(rx) * 0.35, 0, rz);
      taker.root.rotation.y = rx < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    }
    ball.pos.set(rx, 1.95, rz);
    audio.playWhistle(false);
    showBanner('LEMPARAN KE DALAM', team === 'red' ? 'Red throw-in' : 'White throw-in', 1.4);
  } else if (type === 'freekick') {
    rx = THREE.MathUtils.clamp(rawX, -PITCH.halfW + 3, PITCH.halfW - 3);
    rz = THREE.MathUtils.clamp(rawZ, -PITCH.halfL + 6, PITCH.halfL - 6);
    ball.pos.set(rx, BALL_RADIUS, rz);

    // Goal target for wall alignment
    const goalZ = team === 'red' ? -PITCH.halfL : PITCH.halfL;
    const toGoalX = 0 - rx;
    const toGoalZ = goalZ - rz;
    const distGoal = Math.hypot(toGoalX, toGoalZ) || 1;
    const dirX = toGoalX / distGoal;
    const dirZ = toGoalZ / distGoal;
    // Perpendicular vector for lining up the 3-4 player defensive wall (pagar betis)
    const perpX = -dirZ;
    const perpZ = dirX;
    const wallDist = Math.min(9.15, Math.max(4.5, distGoal - 3.5));
    const wallCenterX = rx + dirX * wallDist;
    const wallCenterZ = rz + dirZ * wallDist;

    const defenders = (team === 'red' ? opponents : teammates).filter((p) => p.role !== 'gk');
    defenders.sort((a, b) =>
      Math.hypot(a.root.position.x - wallCenterX, a.root.position.z - wallCenterZ) -
      Math.hypot(b.root.position.x - wallCenterX, b.root.position.z - wallCenterZ)
    );
    const wallCount = distGoal < 36 ? 4 : 3;
    teammates.forEach((t) => { t.inWall = false; });
    opponents.forEach((o) => { o.inWall = false; });
    for (let i = 0; i < Math.min(wallCount, defenders.length); i++) {
      const offset = (i - (wallCount - 1) / 2) * 0.72;
      const w = defenders[i];
      w.root.position.set(wallCenterX + perpX * offset, 0, wallCenterZ + perpZ * offset);
      w.root.rotation.y = Math.atan2(rx - w.root.position.x, rz - w.root.position.z);
      w.vx = 0;
      w.vz = 0;
      w.inWall = true;
    }

    if (team === 'red') {
      // Main player takes RED Free Kick directly with White defensive wall in front!
      player.pos.set(rx - dirX * 1.45, 0, rz - dirZ * 1.45);
      player.vel.set(0, 0, 0);
      player.yaw = Math.atan2(-dirX, -dirZ);
      player.pitch = -0.1;
      ball.shotCooldown = 0.1;
      state.userSetPiece = { type: 'freekick', x: rx, z: rz };
      state.restart = null;
      return;
    }

    // White Free Kick with Red defensive wall
    let bestD = Infinity;
    teamArr.forEach((p) => {
      if (p.role === 'gk') return;
      const d = Math.hypot(p.root.position.x - rx, p.root.position.z - rz);
      if (d < bestD) { bestD = d; taker = p; }
    });
    if (taker) {
      taker.root.position.set(rx - dirX * 1.45, 0, rz - dirZ * 1.45);
      taker.root.rotation.y = Math.atan2(dirX, dirZ);
    }
    state.restart = { type: 'freekick', team: 'white', x: rx, z: rz, taker, timer: 1.45 };
    return;
  } else if (type === 'penalty') {
    const penZ = team === 'red' ? -41.5 : 41.5;
    rx = 0;
    rz = penZ;
    ball.pos.set(0, BALL_RADIUS, penZ);

    // Move all outfield players outside the penalty box
    const outsideZ = team === 'red' ? -33.5 : 33.5;
    [...teammates, ...opponents].forEach((p, idx) => {
      if (p.role === 'gk') {
        if ((team === 'red' && p.team === 'white') || (team === 'white' && p.team === 'red')) {
          p.root.position.set(0, 0, team === 'red' ? -PITCH.halfL + 0.6 : PITCH.halfL - 0.6);
          p.root.rotation.y = team === 'red' ? 0 : Math.PI;
        }
        return;
      }
      const lane = ((idx % 9) - 4) * 3.4;
      p.root.position.set(lane, 0, outsideZ + (idx % 2 === 0 ? 1.5 : -1.5) * (team === 'red' ? 1 : -1));
      p.root.rotation.y = Math.atan2(-lane, penZ - p.root.position.z);
      p.vx = 0;
      p.vz = 0;
    });

    if (team === 'red') {
      // Main player takes RED Penalty Kick 1v1 against White GK!
      player.pos.set(0, 0, -40.0);
      player.vel.set(0, 0, 0);
      player.yaw = 0;
      player.pitch = -0.09;
      ball.shotCooldown = 0.1;
      state.userSetPiece = { type: 'penalty', x: 0, z: -41.5 };
      state.restart = null;
      return;
    }

    // White Penalty Kick 1v1 against Red GK!
    taker = opponents.find((o) => o.role === 'st') || opponents.find((o) => o.role !== 'gk');
    if (taker) {
      taker.root.position.set(0, 0, 40.0);
      taker.root.rotation.y = 0;
    }
    state.restart = { type: 'penalty', team: 'white', x: 0, z: 41.5, taker, timer: 1.5 };
    return;
  } else if (type === 'corner') {
    ball.pos.set(rx, BALL_RADIUS, rz);
    const boxZ = team === 'red' ? -43.5 : 43.5;

    // Pack attacking & defending players into the penalty box for a real corner battle!
    const attackers = (team === 'red' ? teammates : opponents).filter((p) => p.role !== 'gk');
    const defenders = (team === 'red' ? opponents : teammates).filter((p) => p.role !== 'gk');
    attackers.slice(0, 5).forEach((a, i) => {
      const lx = (i - 2) * 3.1;
      const lz = boxZ + (i % 2 === 0 ? -1.8 : 2.0);
      a.root.position.set(lx, 0, lz);
      a.root.rotation.y = Math.atan2(rx - lx, rz - lz);
      a.vx = 0;
      a.vz = 0;
    });
    defenders.slice(0, 5).forEach((d, i) => {
      const lx = (i - 2) * 3.0 + 0.8;
      const lz = boxZ + (i % 2 === 0 ? -2.6 : 1.2);
      d.root.position.set(lx, 0, lz);
      d.root.rotation.y = Math.atan2(rx - lx, rz - lz);
      d.vx = 0;
      d.vz = 0;
    });

    // Place defending GK right on the goal line (bibir gawang) facing the corner taker
    const defGK = (team === 'red' ? opponents : teammates).find((p) => p.role === 'gk');
    if (defGK) {
      const gkZ = team === 'red' ? -PITCH.halfL + 0.85 : PITCH.halfL - 0.85;
      const gkX = THREE.MathUtils.clamp(Math.sign(rx) * 0.8, -1.2, 1.2);
      defGK.root.position.set(gkX, 0, gkZ);
      defGK.root.rotation.y = Math.atan2(rx - gkX, rz - gkZ);
      defGK.vx = 0;
      defGK.vz = 0;
    }

    audio.playWhistle(false);

    // For RED corners (either side): anyone can take it (50% main player, 50% a RED teammate)!
    if (team === 'red' && Math.random() < 0.5) {
      player.pos.set(rx + Math.sign(rx) * 0.9, 0, rz - 0.5);
      player.vel.set(0, 0, 0);
      player.yaw = Math.atan2(-(0 - rx), -(boxZ - rz));
      player.pitch = -0.08;
      ball.shotCooldown = 0.1;
      state.userSetPiece = { type: 'corner', x: rx, z: rz };
      state.restart = null;
      showBanner('TENDANGAN SUDUT', 'Your corner kick', 1.6);
      return;
    }

    // Otherwise an AI teammate (any outfield player) takes the corner while main player awaits in the box!
    if (team === 'red') {
      player.pos.set(rx < 0 ? 3.5 : -3.5, 0, -43.0);
      player.vel.set(0, 0, 0);
      player.yaw = Math.atan2(-(rx - player.pos.x), -(rz - player.pos.z));
      player.pitch = -0.05;
    }

    const eligible = teamArr.filter((p) => p.role !== 'gk');
    taker = eligible[Math.floor(Math.random() * eligible.length)] || teamArr[0];
    if (taker) {
      taker.root.position.set(rx + Math.sign(rx) * 0.8, 0, rz + Math.sign(rz) * 0.8);
      taker.root.rotation.y = Math.atan2(-rx, -rz);
    }
    showBanner('TENDANGAN SUDUT', team === 'red' ? `Red #${taker.number} corner kick` : `White #${taker.number} corner kick`, 1.5);
    state.restart = { type: 'corner', team, x: rx, z: rz, taker, timer: 1.35 };
    return;
  }

  state.restart = { type, team, x: rx, z: rz, taker, timer: 1.15 };
}

function updateRestart(dt) {
  const r = state.restart;
  if (!r) return false;
  r.timer -= dt;

  // Animate players first so hand bones are at their live pose for throw-in ball tracking
  if (r.type === 'throwin' && r.taker && r.taker !== 'player') {
    r.taker.holdingBallOverhead = true;
  }
  teammates.forEach((t) => t.updateAnimation(dt, 0, ball.pos));
  opponents.forEach((o) => o.updateAnimation(dt, 0, ball.pos));

  // Keep ball glued to the throw-in taker's swinging hands or on the turf during set-piece setup
  if (r.type === 'throwin' && r.taker && r.taker !== 'player') {
    r.taker.getHandsWorldPos(ball.pos);
  } else {
    ball.pos.set(r.x, BALL_RADIUS, r.z);
  }
  ball.vel.set(0, 0, 0);
  ballMesh.position.copy(ball.pos);
  ballShadow.position.set(ball.pos.x, 0.03, ball.pos.z);

  if (r.timer <= 0) {
    const taker = r.taker;
    const team = r.team;
    const mates = team === 'red' ? teammates : opponents;
    if (taker && taker !== 'player') taker.holdingBallOverhead = false;
    state.restart = null;

    if (r.type === 'goalkick' && taker) {
      // Long booming goal kick upfield!
      const dirZ = team === 'red' ? -1 : 1;
      const targetX = team === 'red' ? (Math.random() < 0.55 ? player.pos.x : (Math.random() - 0.5) * 34) : (Math.random() - 0.5) * 36;
      const targetZ = dirZ * (6 + Math.random() * 18);
      aiKickBall(taker, targetX, targetZ, 28 + Math.random() * 5, 9.5 + Math.random() * 2.0, (Math.random() - 0.5) * 1.5);
      showBanner('GOAL KICK', team === 'red' ? 'Long ball upfield' : 'White clears long', 1.1);
    } else if (r.type === 'throwin' && taker) {
      // Throw ball smoothly back into play toward nearest open teammate
      let target = null;
      let bestD = Infinity;
      mates.forEach((m) => {
        if (m === taker || m.role === 'gk') return;
        const d = Math.hypot(m.root.position.x - r.x, m.root.position.z - r.z);
        if (d > 4 && d < bestD) { bestD = d; target = m; }
      });
      const tx = target ? target.root.position.x : r.x * 0.45;
      const tz = target ? target.root.position.z : r.z + (team === 'red' ? -8 : 8);
      const speed = THREE.MathUtils.clamp(11 + bestD * 0.35, 12, 18);
      aiKickBall(taker, tx, tz, speed, 3.2);
    } else if (r.type === 'corner' && taker) {
      // Long curling corner kick into the 6-yard / penalty spot area
      const targetZ = team === 'red' ? -43.5 : 43.5;
      const targetX = (Math.random() - 0.5) * 8;
      aiKickBall(taker, targetX, targetZ, 24.5, 8.2, r.x < 0 ? 3.8 : -3.8);
    } else if (r.type === 'freekick' && taker) {
      teammates.forEach((t) => { t.inWall = false; });
      opponents.forEach((o) => { o.inWall = false; });
      // White free kick: if within shooting range (< 34m of Red goal), curl a direct shot over the wall!
      const distGoal = Math.hypot(r.x, PITCH.halfL - r.z);
      if (team === 'white' && distGoal < 34) {
        const corner = (Math.random() > 0.5 ? 1 : -1) * (2.0 + Math.random() * 1.2);
        aiKickBall(taker, corner, PITCH.halfL + 1.5, (24.5 + Math.random() * 5.5) * 1.08, 3.2 + Math.random() * 1.4, -corner * 1.4);
      } else {
        const dirZ = team === 'red' ? -1 : 1;
        const target = mates.find((m) => m !== taker && m.role !== 'gk' && (team === 'red' ? m.root.position.z < r.z - 5 : m.root.position.z > r.z + 5));
        const tx = target ? target.root.position.x : (Math.random() - 0.5) * 24;
        const tz = target ? target.root.position.z : r.z + dirZ * 18;
        aiPassTo(taker, tx, tz);
      }
    } else if (r.type === 'penalty' && taker) {
      // White Penalty Kick into left or right corner!
      const corner = (Math.random() > 0.5 ? 1 : -1) * (2.1 + Math.random() * 1.2);
      aiKickBall(taker, corner, PITCH.halfL + 1.5, (25.5 + Math.random() * 5.5) * 1.08, 1.1 + Math.random() * 1.4, -corner * 0.6);
    } else if (r.type === 'kickoff' && taker) {
      // Conceding team takes center kickoff cleanly back to a supporting midfielder
      const receiver = mates.find((m) => m.role === 'cam' || m.role === 'cm') || mates[0];
      const tx = receiver ? receiver.root.position.x : (team === 'white' ? 1.5 : -2.0);
      const tz = receiver ? receiver.root.position.z : (team === 'white' ? -13.0 : 12.0);
      aiKickBall(taker, tx, tz, 14.5, 0.4);
    }
  }
  return true;
}

/**
 * Back-pass & sweeper-keeper foot distribution: GK clears long upfield or passes to an open teammate.
 */
function gkClearOrPass(gk, team) {
  const mates = team === 'red' ? teammates : opponents;
  const dirZ = team === 'red' ? -1 : 1;
  // 55% booming long clearance, 45% crisp foot pass to an open wide defender/midfielder
  if (Math.random() < 0.55) {
    const tx = team === 'red' && Math.random() < 0.55 ? player.pos.x : (Math.random() - 0.5) * 34;
    const tz = dirZ * (4 + Math.random() * 20);
    aiKickBall(gk, tx, tz, 27 + Math.random() * 5, 8.8 + Math.random() * 1.8);
    showBanner('GK CLEAR', team === 'red' ? 'Red keeper boots it long' : 'White keeper clears long', 1.1);
  } else {
    const wideMates = mates.filter((m) => m !== gk && m.role !== 'gk' && Math.abs(m.root.position.x) > 8);
    const target = wideMates[Math.floor(Math.random() * wideMates.length)] || mates.find((m) => m !== gk);
    const tx = target ? target.root.position.x : (Math.random() > 0.5 ? 18 : -18);
    const tz = target ? target.root.position.z : dirZ * -26;
    const d = Math.hypot(tx - gk.root.position.x, tz - gk.root.position.z);
    aiKickBall(gk, tx, tz, THREE.MathUtils.clamp(14 + d * 0.34, 15, 24), d > 22 ? 4.5 : 0.8);
    showBanner('GK PASS', team === 'red' ? 'Red keeper passes out' : 'White keeper passes out', 1.0);
  }
}

function aiKickBall(kicker, targetX, targetZ, speed, loft = 1.2, spinY = 0) {
  const dx = targetX - ball.pos.x;
  const dz = targetZ - ball.pos.z;
  const dist = Math.hypot(dx, dz) || 1;
  ball.vel.set((dx / dist) * speed, loft, (dz / dist) * speed);
  ball.spin.set(0, spinY, 0);
  ball.carrier = null;
  ball.aiTouchLock = 0.34;
  ball.shotCooldown = 0.25;
  ball.lastTouchTeam = kicker.team;
  kicker.kickTimer = 0.48;
  kicker.passHoldTimer = 0;
  kicker.root.rotation.y = Math.atan2(dx, dz);
  audio.playKick(Math.min(0.85, speed / 26));
}

/**
 * Realistic football shot elevation distribution for AI shots:
 * - 35% low driven shots (0 - 0.8m, bottom corner)
 * - 45% mid-to-high shots (0.9m - 2.4m, under the crossbar / top corner)
 * - 20% high lofted / skying shots (dipping chip or sailing over the crossbar)
 */
function pickAiShotLoft(distToGoal) {
  const r = Math.random();
  const distFactor = THREE.MathUtils.clamp(distToGoal / 24, 0.55, 1.35);
  if (r < 0.35) {
    return (0.65 + Math.random() * 1.15) * distFactor;
  }
  if (r < 0.80) {
    return (2.6 + Math.random() * 2.5) * distFactor;
  }
  return (6.2 + Math.random() * 3.4) * distFactor;
}

/**
 * Distance-scaled AI pass: pass power scales directly with target distance,
 * and flat (mendatar) vs lofted (lambung) trajectory is chosen randomly!
 */
function aiPassTo(kicker, targetX, targetZ, forceLoft = null) {
  evaluatePassOffside(kicker.team, targetX, targetZ);
  const d = Math.hypot(targetX - ball.pos.x, targetZ - ball.pos.z);
  const isLofted = forceLoft !== null ? forceLoft : (d > 7 && Math.random() < 0.45);
  if (isLofted) {
    const speed = THREE.MathUtils.clamp(9.8 + d * 0.36, 11.5, 28.0);
    const loft = THREE.MathUtils.clamp(10.8 + d * 0.18, 11.2, 16.8);
    const spinY = (kicker.root.position.x < targetX ? 1 : -1) * Math.min(2.4, d * 0.06);
    aiKickBall(kicker, targetX, targetZ, speed, loft, spinY);
  } else {
    // 2x power crisp flat ground pass for AI teammates & opponents
    const speed = THREE.MathUtils.clamp(9.2 + d * 0.45, 10.0, 29.0) * 2.0;
    const loft = 0.18 + Math.min(0.32, d * 0.008);
    aiKickBall(kicker, targetX, targetZ, speed, loft, 0);
  }
}

function aiHeadBall(headerRig, targetX, targetZ, speed, loft = 1.4, spinY = 0) {
  const dx = targetX - ball.pos.x;
  const dz = targetZ - ball.pos.z;
  const dist = Math.hypot(dx, dz) || 1;
  ball.vel.set((dx / dist) * speed, loft, (dz / dist) * speed);
  ball.spin.set(0, spinY, 0);
  ball.carrier = null;
  ball.aiTouchLock = 0.36;
  ball.shotCooldown = 0.28;
  ball.lastTouchTeam = headerRig.team;
  headerRig.headerTimer = 0.54;
  headerRig.useScissorKick = ball.pos.y >= 1.2 && ball.pos.y <= 2.15 && Math.random() < 0.35;
  headerRig.passHoldTimer = 0;
  headerRig.root.rotation.y = Math.atan2(dx, dz);
  audio.playHeader(Math.min(0.95, speed / 22));
}

function updateAI(dt) {
  if (ball.aiTouchLock > 0) ball.aiTouchLock = Math.max(0, ball.aiTouchLock - dt);

  // Pick the 2 closest chasers per team so players aggressively press and contest every ball
  let closestRed = null;
  let closestRedD = Infinity;
  let secondRed = null;
  let secondRedD = Infinity;
  teammates.forEach((t) => {
    if (t.role === 'gk') return;
    const d = Math.hypot(ball.pos.x - t.root.position.x, ball.pos.z - t.root.position.z);
    if (d < closestRedD) {
      secondRed = closestRed; secondRedD = closestRedD;
      closestRed = t; closestRedD = d;
    } else if (d < secondRedD) {
      secondRed = t; secondRedD = d;
    }
  });

  let closestWhite = null;
  let closestWhiteD = Infinity;
  let secondWhite = null;
  let secondWhiteD = Infinity;
  opponents.forEach((o) => {
    if (o.role === 'gk') return;
    const d = Math.hypot(ball.pos.x - o.root.position.x, ball.pos.z - o.root.position.z);
    if (d < closestWhiteD) {
      secondWhite = closestWhite; secondWhiteD = closestWhiteD;
      closestWhite = o; closestWhiteD = d;
    } else if (d < secondWhiteD) {
      secondWhite = o; secondWhiteD = d;
    }
  });

  // --- RED TEAMMATES (Active runs, GK catch & punt, long passes, crosses, headers & shooting!) ---
  teammates.forEach((t, idx) => {
    if (t.role === 'gk') {
      // If Red GK is holding the ball in hands -> lock cleanly to keeper's actual hands, then launch a long goal kick!
      if (ball.carrier === t && state.goalFreezeTimer <= 0) {
        t.holdingBall = true;
        t.gkHoldTimer = (t.gkHoldTimer || 0) - dt;
        t.vx = THREE.MathUtils.lerp(t.vx, 0, dt * 6);
        t.vz = THREE.MathUtils.lerp(t.vz, t.root.position.z > 44.5 ? -1.8 : 0, dt * 5);
        t.root.position.z += t.vz * dt;
        t.root.rotation.y = Math.PI;
        t.updateAnimation(dt, Math.abs(t.vz), ball.pos);
        t.getHandsWorldPos(ball.pos);
        ball.vel.set(0, 0, 0);

        if (t.gkHoldTimer <= 0) {
          t.holdingBall = false;
          const targetX = Math.random() < 0.6 ? player.pos.x : (Math.random() - 0.5) * 32;
          const targetZ = Math.random() < 0.6 ? player.pos.z - 4 : -10 - Math.random() * 14;
          aiKickBall(t, targetX, targetZ, 29 + Math.random() * 4, 9.6, 0);
          showBanner('GOAL KICK', 'Red keeper launches long', 1.2);
        }
        return;
      }
      t.holdingBall = false;

      // Disciplined Red GK with anticipatory shot prediction (reacts BEFORE the shot reaches the goal line!)
      const ballSpeed = Math.hypot(ball.vel.x, ball.vel.z);
      const timeToRedGoal = ball.vel.z > 7 && !ball.carrier ? (t.root.position.z - ball.pos.z) / ball.vel.z : -1;
      const incomingShot = timeToRedGoal > 0.04 && timeToRedGoal < 1.35;
      const predX = incomingShot ? ball.pos.x + ball.vel.x * timeToRedGoal : ball.pos.x;
      const shotOnTarget = incomingShot && Math.abs(predX) <= PITCH.goalWidth * 0.68;

      const looseInSixYard =
        ball.pos.z >= 45.5 &&
        Math.abs(ball.pos.x) <= 8.5 &&
        ballSpeed < 10 &&
        (!ball.carrier || ball.carrier.team === 'white') &&
        !isBallHeldByGK();

      const attackNearRed = ball.pos.z > 18 || state.restart?.type === 'corner' || state.userSetPiece?.type === 'corner';
      const redLineZ = attackNearRed ? PITCH.halfL - 0.85 : t.homeZ;

      if (shotOnTarget && state.goalFreezeTimer <= 0) {
        // React immediately to predicted impact X while holding the goal line!
        const targetX = THREE.MathUtils.clamp(predX, -3.55, 3.55);
        const dx = targetX - t.root.position.x;
        t.vx = THREE.MathUtils.lerp(t.vx, THREE.MathUtils.clamp(dx * 11.5, -10.8, 10.8), dt * 12.0);
        t.vz = THREE.MathUtils.lerp(t.vz, (redLineZ - t.root.position.z) * 4.5, dt * 6.0);
        t.root.position.x += t.vx * dt;
        t.root.position.z += t.vz * dt;
        // Pre-trigger diving save well before ball arrives if shot is headed to the corner!
        if (timeToRedGoal < 0.58 && Math.abs(dx) > 0.9 && t.diveTimer <= 0 && ball.pos.y < 2.8) {
          t.diveDir = predX > t.root.position.x ? 1 : -1;
          t.diveTimer = 0.68;
        }
      } else if (looseInSixYard && state.goalFreezeTimer <= 0) {
        const rdx = THREE.MathUtils.clamp(ball.pos.x, -7.5, 7.5) - t.root.position.x;
        const rdz = THREE.MathUtils.clamp(ball.pos.z, 46.2, 51.4) - t.root.position.z;
        const rd = Math.hypot(rdx, rdz) || 1;
        const rushSpeed = rd > 1.0 ? 7.4 : 4.5;
        t.vx = THREE.MathUtils.lerp(t.vx, (rdx / rd) * rushSpeed, dt * 7.2);
        t.vz = THREE.MathUtils.lerp(t.vz, (rdz / rd) * rushSpeed, dt * 7.2);
        t.root.position.x += t.vx * dt;
        t.root.position.z += t.vz * dt;
      } else {
        const targetX = THREE.MathUtils.clamp(ball.pos.x * 0.38, -3.2, 3.2);
        const dx = targetX - t.root.position.x;
        t.vx = THREE.MathUtils.lerp(t.vx, THREE.MathUtils.clamp(dx * 6.5, -7.2, 7.2), dt * 7.0);
        t.vz = THREE.MathUtils.lerp(t.vz, (redLineZ - t.root.position.z) * 3.8, dt * 5.0);
        t.root.position.x += t.vx * dt;
        t.root.position.z += t.vz * dt;
      }
      t.root.rotation.y = Math.atan2(ball.pos.x - t.root.position.x, ball.pos.z - t.root.position.z);

      // Home Red GK ball handling (allows save contact while mid-dive!)
      const distToBall = Math.hypot(ball.pos.x - t.root.position.x, ball.pos.z - t.root.position.z);
      const isBackPass = ball.lastTouchTeam === 'red';
      const isHighCross = ball.pos.y >= 1.65 && ball.pos.y <= 3.1;
      const saveReach = t.diveTimer > 0 ? 2.85 : (isHighCross ? 2.65 : 2.3);
      if (
        ball.aiTouchLock <= 0 &&
        ball.carrier !== t &&
        distToBall < saveReach &&
        ball.pos.y < 3.1 &&
        state.goalFreezeTimer <= 0 &&
        (looseInSixYard || ball.vel.z > 2 || ballSpeed < 10)
      ) {
        if (isBackPass) {
          gkClearOrPass(t, 'red');
        } else if (isHighCross) {
          // High-claim jump catches or tips long crosses cleanly!
          t.gkJumpTimer = 0.58;
          if (Math.random() < 0.72) {
            ball.carrier = t;
            ball.lastTouchTeam = 'red';
            ball.vel.set(0, 0, 0);
            t.gkHoldTimer = 1.45;
            audio.playTouch();
            showBanner('KEEPER CLAIM', 'Red keeper claims the cross', 1.15);
          } else {
            ball.vel.set((Math.random() - 0.5) * 10, 5.5, -14.0);
            ball.carrier = null;
            ball.aiTouchLock = 0.35;
            audio.playKick(0.6);
            showBanner('KEEPER PUNCH', 'Red keeper punches clear', 1.15);
          }
        } else if ((ballSpeed < 28 && Math.abs(ball.pos.x - t.root.position.x) < 1.25 && Math.random() < 0.82) || (ballSpeed < 22 && Math.random() < 0.74)) {
          ball.carrier = t;
          ball.lastTouchTeam = 'red';
          t.gkCatchStyle = ball.pos.y < 0.75 ? 'scoop' : 'catch';
          ball.vel.set(0, 0, 0);
          t.gkHoldTimer = 1.45;
          audio.playTouch();
          showBanner('KEEPER CATCH', 'Red keeper holds the ball', 1.15);
        } else if (ballSpeed < 14) {
          gkClearOrPass(t, 'red');
        } else {
          // Deflect wide toward the wing/corner (never straight back to the striker's feet!)
          const parrySide = ball.pos.x >= t.root.position.x ? 1 : -1;
          t.diveDir = parrySide;
          if (t.diveTimer <= 0) t.diveTimer = 0.65;
          ball.vel.x = parrySide * (12.5 + Math.random() * 5.0);
          ball.vel.z = -(5.5 + Math.random() * 4.5);
          ball.vel.y = 3.8 + Math.random() * 2.2;
          ball.carrier = null;
          ball.aiTouchLock = 0.55;
          audio.playKick(0.6);
          audio.playCrowdSave();
          showBanner('KEEPER SAVE', 'Red keeper tips it wide', 1.2);
        }
      }

      t.updateAnimation(dt, Math.hypot(t.vx, t.vz), ball.pos);
      return;
    }

    const distBall = Math.hypot(ball.pos.x - t.root.position.x, ball.pos.z - t.root.position.z);

    // Aerial ball handling for Red teammates: choose between heading OR chest-trapping down to feet!
    if (
      ball.aiTouchLock <= 0 &&
      ball.carrier === null &&
      distBall < 2.2 &&
      ball.pos.y >= 1.15 &&
      ball.pos.y <= 2.45 &&
      ball.vel.y < 5.5 &&
      t.headerTimer <= 0 &&
      state.goalFreezeTimer <= 0
    ) {
      const inAttackBox = t.root.position.z < -28 && Math.abs(t.root.position.x) < 18;
      const inDangerDef = t.root.position.z > 30;
      const wantsHeader = (inAttackBox && Math.random() < 0.62) || (inDangerDef && Math.random() < 0.55) || (ball.pos.y > 2.25 && Math.random() < 0.4);
      if (wantsHeader) {
        if (inAttackBox) {
          const aimCorner = (Math.random() > 0.5 ? 1 : -1) * (1.5 + Math.random() * 1.65);
          aiHeadBall(t, aimCorner, -PITCH.halfL - 1.5, 17.5 + Math.random() * 6.5, 1.2 + Math.random() * 1.2, aimCorner * -0.8);
        } else if (inDangerDef) {
          aiHeadBall(t, t.root.position.x * 0.6, t.root.position.z - 22, 16.5, 4.4);
        } else {
          aiHeadBall(t, player.pos.x * 0.5, t.root.position.z - 16, 14.0, 2.5);
        }
      } else {
        // Chest / thigh cushion trap cleanly down to feet!
        ball.vel.set(t.vx * 0.35, -1.5, t.vz * 0.35 - 1.2);
        ball.spin.set(0, 0, 0);
        ball.lastTouchTeam = 'red';
        ball.aiTouchLock = 0.24;
        t.passHoldTimer = 0.45 + Math.random() * 0.45;
        audio.playTouch();
      }
      t.updateAnimation(dt, Math.hypot(t.vx, t.vz), ball.pos);
      return;
    }

    // Check if this Red teammate takes possession of a loose / passed ball (never steal from a GK!)
    if (
      !isBallHeldByGK() &&
      ball.aiTouchLock <= 0 &&
      ball.carrier !== 'player' &&
      ball.carrier !== t &&
      distBall < 1.65 &&
      ball.pos.y < 1.15 &&
      state.goalFreezeTimer <= 0
    ) {
      if (ball.pendingOffside && ball.pendingOffside.team === 'red') {
        if (triggerOffsideCall()) return;
      }
      ball.pendingOffside = null;
      // If a White opponent was carrying, Red defender checks balanced per-duel sliding tackle (7% outside box, 4% inside)!
      if (ball.carrier && ball.carrier.team === 'white') {
        t.duelCooldown = Math.max(0, (t.duelCooldown || 0) - dt);
        if (t.duelCooldown <= 0) {
          t.duelCooldown = 3.2;
          const inOwnBox = t.root.position.z >= 36.0 && Math.abs(t.root.position.x) <= 20.16;
          const slideChance = inOwnBox ? 0.04 : 0.07;
          if (Math.random() < slideChance) {
            t.tackleTimer = 0.52;
            // 50% of sliding tackles fail and concede a foul (Free Kick or Penalty!)
            if (Math.random() < 0.5) {
              triggerSlidingFoul('red', ball.pos.x, ball.pos.z);
              return;
            }
          }
        }
      }
      ball.carrier = t;
      ball.lastTouchTeam = 'red';
      ball.aiTouchLock = 0.46; // Responsive turnover lock while preventing ping-pong loops
      t.passHoldTimer = 0.42 + Math.random() * 0.48;
      audio.playTouch();
    }

    // If this Red teammate currently has the ball: walk/jog/sprint dribble, then varied pass/cross/shot!
    if (ball.carrier === t && state.goalFreezeTimer <= 0) {
      const goalDx = (t.homeX * 0.2) - t.root.position.x;
      const goalDz = -46 - t.root.position.z;
      const gd = Math.hypot(goalDx, goalDz) || 1;
      const fastCarrier = t.role === 'st' || t.role === 'rw' || t.role === 'cam';
      const sprintBurst = Math.sin(elapsed * 1.4 + idx * 2.1) > 0.15;
      const dribSpeed = fastCarrier
        ? (sprintBurst ? 9.1 : 7.0) + (idx % 3) * 0.35
        : (sprintBurst ? 8.2 : 5.4) + (idx % 2) * 0.5;
      t.vx = THREE.MathUtils.lerp(t.vx, (goalDx / gd) * dribSpeed, dt * 5);
      t.vz = THREE.MathUtils.lerp(t.vz, (goalDz / gd) * dribSpeed, dt * 5);
      t.root.position.x += t.vx * dt;
      t.root.position.z += t.vz * dt;
      t.root.rotation.y = Math.atan2(t.vx, t.vz);

      const fx = Math.sin(t.root.rotation.y);
      const fz = Math.cos(t.root.rotation.y);
      ball.pos.x = THREE.MathUtils.lerp(ball.pos.x, t.root.position.x + fx * 0.85, Math.min(1, dt * 14));
      ball.pos.y = THREE.MathUtils.lerp(ball.pos.y, BALL_RADIUS, Math.min(1, dt * 18));
      ball.pos.z = THREE.MathUtils.lerp(ball.pos.z, t.root.position.z + fz * 0.85, Math.min(1, dt * 14));
      ball.vel.set(t.vx, 0, t.vz);

      t.passHoldTimer -= dt;
      const readyToPass = t.passHoldTimer <= 0 || ball.userCalledPass;

      if (readyToPass) {
        // 1. Shoot on goal: crisp realistic pro shot speeds (~26-37 m/s) with varied low/high/lofted elevation
        if (!ball.userCalledPass && t.root.position.z < -30 && Math.abs(t.root.position.x) < 17) {
          const aimCorner = (Math.random() > 0.5 ? 1 : -1) * (1.5 + Math.random() * 1.7);
          const isHard = Math.random() < 0.78;
          const sSpeed = (isHard ? 24.5 + Math.random() * 10.0 : 15.0 + Math.random() * 6.5) * 1.08;
          const distG = Math.hypot(aimCorner - t.root.position.x, -PITCH.halfL - t.root.position.z);
          const sLoft = pickAiShotLoft(distG);
          aiKickBall(t, aimCorner, -PITCH.halfL - 1.5, sSpeed, sLoft, aimCorner * -(0.7 + Math.random() * 1.0));
        } else {
          // 2. Distance-scaled pass (randomly flat or lofted) to user or teammates!
          const distToUser = Math.hypot(player.pos.x - t.root.position.x, player.pos.z - t.root.position.z);
          if (ball.userCalledPass || (distToUser > 5 && distToUser < 64 && Math.random() < 0.52)) {
            const leadX = player.pos.x + player.vel.x * 0.48;
            const leadZ = player.pos.z + player.vel.z * 0.48;
            aiPassTo(t, leadX, leadZ);
            ball.userCalledPass = false;
          } else if (Math.abs(t.root.position.x) > 15 && t.root.position.z < -18 && Math.random() < 0.55) {
            const crossX = (Math.random() - 0.5) * 12;
            const crossZ = -42 - Math.random() * 4;
            aiPassTo(t, crossX, crossZ);
          } else {
            const candidates = teammates.filter(
              (other) => other !== t && other.role !== 'gk' &&
                Math.hypot(other.root.position.x - t.root.position.x, other.root.position.z - t.root.position.z) > 6
            );
            candidates.sort((a, b) => a.root.position.z - b.root.position.z);
            const target = candidates[Math.floor(Math.random() * Math.min(4, candidates.length))];
            if (target) {
              aiPassTo(
                t,
                target.root.position.x + target.vx * 0.4,
                target.root.position.z + target.vz * 0.4 - 2.0
              );
            }
          }
        }
      }

      t.updateAnimation(dt, Math.hypot(t.vx, t.vz), ball.pos);
      return;
    }

    // During goal celebration, stand firmly planted in place (no sliding across the grass!)
    if (t.celebrationMode > 0) {
      t.vx *= Math.max(0, 1 - dt * 12);
      t.vz *= Math.max(0, 1 - dt * 12);
      t.updateAnimation(dt, 0, ball.pos);
      return;
    }

    // Dynamic off-the-ball pace: walk when far/relaxed, jog in shape, sprint hard on runs & pressing!
    const waveX = Math.sin(elapsed * 0.85 + idx * 1.4) * 3.8;
    const waveZ = Math.cos(elapsed * 0.72 + idx * 1.1) * 3.2;

    let tx = t.homeX + waveX;
    let tz = t.homeZ + waveZ;
    let maxS = distBall > 26 ? 2.2 : 4.2; // Walk calmly when far away from play!

    const redCanPress = !isBallHeldByGK() && ball.carrier !== 'player' && (!ball.carrier || ball.carrier.team === 'white');
    if (redCanPress && t === closestRed) {
      tx = ball.pos.x;
      tz = ball.pos.z;
      maxS = 10.2; // Full explosive sprint directly to win the ball
    } else if (redCanPress && t === secondRed && secondRedD < 18) {
      tx = ball.pos.x + (t.root.position.x > ball.pos.x ? 1.2 : -1.2);
      tz = ball.pos.z + 1.0;
      maxS = 9.2; // Second presser closes down aggressively
    } else if (t.role === 'st') {
      tx = THREE.MathUtils.clamp(ball.pos.x * 0.3 + 2.5 + waveX * 0.7, -9, 10);
      tz = THREE.MathUtils.clamp(ball.pos.z - 11 + waveZ * 0.5, -45, -18);
      maxS = distBall < 26 ? 9.6 : 3.4;
    } else if (t.role === 'rw') {
      tx = THREE.MathUtils.clamp(17.5 + waveX * 0.6, 10, 29);
      tz = THREE.MathUtils.clamp(ball.pos.z - 7 + waveZ * 0.6, -44, -8);
      maxS = distBall < 30 ? 9.5 : 3.2;
    } else if (t.role === 'cam') {
      tx = THREE.MathUtils.clamp(ball.pos.x * 0.5 + 5 + waveX * 0.7, -14, 14);
      tz = THREE.MathUtils.clamp(ball.pos.z - 2 + waveZ * 0.6, -38, 0);
      maxS = distBall < 22 ? 7.2 : 2.8;
    } else if (t.role === 'cm' || t.role === 'cdm') {
      tx = THREE.MathUtils.clamp(t.homeX + ball.pos.x * 0.28 + waveX * 0.6, -22, 22);
      tz = THREE.MathUtils.clamp(ball.pos.z + 9 + waveZ * 0.5, -28, 28);
      maxS = distBall < 20 ? 6.4 : 2.4;
    } else if (t.role === 'lb' || t.role === 'rb') {
      tx = THREE.MathUtils.clamp(t.homeX + waveX * 0.5, -29, 29);
      tz = THREE.MathUtils.clamp(ball.pos.z + 11 + waveZ * 0.5, -26, 36);
      maxS = distBall < 22 ? 7.4 : 2.5;
    } else {
      tx = THREE.MathUtils.clamp(t.homeX + ball.pos.x * 0.25 + waveX * 0.4, -20, 20);
      tz = THREE.MathUtils.clamp(ball.pos.z + 18, -6, 42);
      maxS = distBall < 24 ? 6.8 : 2.0;
    }

    const dx = tx - t.root.position.x;
    const dz = tz - t.root.position.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.45) {
      const accelRate = (redCanPress && (t === closestRed || t === secondRed)) ? 6.2 : 4.6;
      t.vx = THREE.MathUtils.lerp(t.vx, (dx / d) * Math.min(maxS, d * 2.1), dt * accelRate);
      t.vz = THREE.MathUtils.lerp(t.vz, (dz / d) * Math.min(maxS, d * 2.1), dt * accelRate);
    } else {
      t.vx *= 0.86;
      t.vz *= 0.86;
    }

    t.root.position.x = THREE.MathUtils.clamp(t.root.position.x + t.vx * dt, -PITCH.halfW + 1, PITCH.halfW - 1);
    t.root.position.z = THREE.MathUtils.clamp(t.root.position.z + t.vz * dt, -PITCH.halfL + 1, PITCH.halfL - 1);

    const speed = Math.hypot(t.vx, t.vz);
    const targetRot = speed > 0.6
      ? Math.atan2(t.vx, t.vz)
      : Math.atan2(ball.pos.x - t.root.position.x, ball.pos.z - t.root.position.z);
    t.root.rotation.y = targetRot;
    t.updateAnimation(dt, speed, ball.pos);
  });

  // --- WHITE OPPONENTS (Pressing, counter-attacking, aerial headers, and scoring on South Goal!) ---
  const whiteAttacking = (ball.carrier && ball.carrier.team === 'white') || ball.lastTouchTeam === 'white';
  opponents.forEach((o, idx) => {
    if (o.role === 'gk') {
      // If White GK caught & is holding the ball -> lock cleanly to keeper's actual hands, then launch a long goal kick!
      if (ball.carrier === o && state.goalFreezeTimer <= 0) {
        o.holdingBall = true;
        o.gkHoldTimer = (o.gkHoldTimer || 0) - dt;
        o.vx = THREE.MathUtils.lerp(o.vx, 0, dt * 6);
        o.vz = THREE.MathUtils.lerp(o.vz, o.root.position.z < -44.5 ? 1.8 : 0, dt * 5);
        o.root.position.z += o.vz * dt;
        o.root.rotation.y = 0;
        o.updateAnimation(dt, Math.abs(o.vz), ball.pos);
        o.getHandsWorldPos(ball.pos);
        ball.vel.set(0, 0, 0);

        if (o.gkHoldTimer <= 0) {
          o.holdingBall = false;
          const targetX = (Math.random() - 0.5) * 34;
          const targetZ = 8 + Math.random() * 18;
          aiKickBall(o, targetX, targetZ, 29 + Math.random() * 4, 9.6, 0);
          showBanner('GOAL KICK', 'White keeper launches long', 1.2);
        }
        return;
      }
      o.holdingBall = false;

      // Disciplined White GK with anticipatory shot prediction (reacts BEFORE the shot reaches the goal line!)
      const ballSpeed = Math.hypot(ball.vel.x, ball.vel.z);
      const timeToWhiteGoal = ball.vel.z < -7 && !ball.carrier ? (o.root.position.z - ball.pos.z) / ball.vel.z : -1;
      const incomingShot = timeToWhiteGoal > 0.04 && timeToWhiteGoal < 1.35;
      const predX = incomingShot ? ball.pos.x + ball.vel.x * timeToWhiteGoal : ball.pos.x;
      const shotOnTarget = incomingShot && Math.abs(predX) <= PITCH.goalWidth * 0.68;

      const looseInSixYard =
        ball.pos.z <= -45.5 &&
        Math.abs(ball.pos.x) <= 8.5 &&
        ballSpeed < 10 &&
        (!ball.carrier || ball.carrier.team === 'red' || ball.carrier === 'player') &&
        !isBallHeldByGK();

      const attackNearWhite = ball.pos.z < -18 || state.restart?.type === 'corner' || state.userSetPiece?.type === 'corner';
      const whiteLineZ = attackNearWhite ? -PITCH.halfL + 0.85 : o.homeZ;

      if (shotOnTarget && state.goalFreezeTimer <= 0) {
        // React immediately to predicted impact X while holding the goal line!
        const targetX = THREE.MathUtils.clamp(predX, -3.55, 3.55);
        const dx = targetX - o.root.position.x;
        o.vx = THREE.MathUtils.lerp(o.vx, THREE.MathUtils.clamp(dx * 11.5, -10.8, 10.8), dt * 12.0);
        o.vz = THREE.MathUtils.lerp(o.vz, (whiteLineZ - o.root.position.z) * 4.5, dt * 6.0);
        o.root.position.x += o.vx * dt;
        o.root.position.z += o.vz * dt;
        // Pre-trigger diving save well before ball arrives if shot is headed to the corner!
        if (timeToWhiteGoal < 0.58 && Math.abs(dx) > 0.9 && o.diveTimer <= 0 && ball.pos.y < 2.8) {
          o.diveDir = predX > o.root.position.x ? -1 : 1;
          o.diveTimer = 0.68;
        }
      } else if (looseInSixYard && state.goalFreezeTimer <= 0) {
        const rdx = THREE.MathUtils.clamp(ball.pos.x, -7.5, 7.5) - o.root.position.x;
        const rdz = THREE.MathUtils.clamp(ball.pos.z, -51.4, -46.2) - o.root.position.z;
        const rd = Math.hypot(rdx, rdz) || 1;
        const rushSpeed = rd > 1.0 ? 7.6 : 4.5;
        o.vx = THREE.MathUtils.lerp(o.vx, (rdx / rd) * rushSpeed, dt * 7.2);
        o.vz = THREE.MathUtils.lerp(o.vz, (rdz / rd) * rushSpeed, dt * 7.2);
        o.root.position.x += o.vx * dt;
        o.root.position.z += o.vz * dt;
      } else {
        const targetX = THREE.MathUtils.clamp(ball.pos.x * 0.38, -3.2, 3.2);
        const dx = targetX - o.root.position.x;
        o.vx = THREE.MathUtils.lerp(o.vx, THREE.MathUtils.clamp(dx * 6.5, -7.2, 7.2), dt * 7.0);
        o.vz = THREE.MathUtils.lerp(o.vz, (whiteLineZ - o.root.position.z) * 3.8, dt * 5.0);
        o.root.position.x += o.vx * dt;
        o.root.position.z += o.vz * dt;
      }
      o.root.rotation.y = Math.atan2(ball.pos.x - o.root.position.x, ball.pos.z - o.root.position.z);

      // Away White GK ball handling (allows save contact while mid-dive!)
      const distToBall = Math.hypot(ball.pos.x - o.root.position.x, ball.pos.z - o.root.position.z);
      const isBackPass = ball.lastTouchTeam === 'white';
      const isHighCross = ball.pos.y >= 1.65 && ball.pos.y <= 3.1;
      const saveReach = o.diveTimer > 0 ? 2.85 : (isHighCross ? 2.7 : 2.3);
      if (
        ball.aiTouchLock <= 0 &&
        ball.carrier !== o &&
        distToBall < saveReach &&
        ball.pos.y < 3.1 &&
        state.goalFreezeTimer <= 0 &&
        (looseInSixYard || ball.vel.z < -2 || ballSpeed < 10)
      ) {
        if (isBackPass) {
          gkClearOrPass(o, 'white');
        } else if (isHighCross) {
          // High-claim jump catches or punches long crosses away cleanly!
          o.gkJumpTimer = 0.58;
          if (Math.random() < 0.72) {
            ball.carrier = o;
            ball.lastTouchTeam = 'white';
            ball.vel.set(0, 0, 0);
            o.gkHoldTimer = 1.45;
            audio.playTouch();
            showBanner('KEEPER CLAIM', 'White keeper claims the cross', 1.2);
          } else {
            ball.vel.set((Math.random() - 0.5) * 10, 5.5, 14.0);
            ball.carrier = null;
            ball.aiTouchLock = 0.35;
            audio.playKick(0.65);
            showBanner('KEEPER PUNCH', 'White keeper punches clear', 1.2);
          }
        } else if ((ballSpeed < 28 && Math.abs(ball.pos.x - o.root.position.x) < 1.25 && Math.random() < 0.82) || (ballSpeed < 22 && Math.random() < 0.74)) {
          ball.carrier = o;
          ball.lastTouchTeam = 'white';
          o.gkCatchStyle = ball.pos.y < 0.75 ? 'scoop' : 'catch';
          ball.vel.set(0, 0, 0);
          o.gkHoldTimer = 1.45;
          audio.playTouch();
          showBanner('KEEPER CATCH', 'White keeper holds the ball', 1.2);
        } else if (ballSpeed < 14) {
          gkClearOrPass(o, 'white');
        } else {
          // Deflect wide toward the wing/corner (never straight back to the striker's feet!)
          const parrySide = ball.pos.x >= o.root.position.x ? 1 : -1;
          o.diveDir = -parrySide;
          if (o.diveTimer <= 0) o.diveTimer = 0.65;
          ball.vel.x = parrySide * (12.5 + Math.random() * 5.0);
          ball.vel.z = 5.5 + Math.random() * 4.5;
          ball.vel.y = 3.8 + Math.random() * 2.2;
          ball.carrier = null;
          ball.aiTouchLock = 0.55;
          audio.playKick(0.65);
          audio.playCrowdSave();
          showBanner('SAVED', 'Keeper tips it wide', 1.3);
        }
      }

      o.updateAnimation(dt, Math.hypot(o.vx, o.vz), ball.pos);
      return;
    }

    const distBall = Math.hypot(ball.pos.x - o.root.position.x, ball.pos.z - o.root.position.z);

    // Aerial ball handling for White opponents: choose between heading OR chest-trapping down to feet!
    if (
      ball.aiTouchLock <= 0 &&
      ball.carrier === null &&
      distBall < 2.2 &&
      ball.pos.y >= 1.15 &&
      ball.pos.y <= 2.45 &&
      ball.vel.y < 5.5 &&
      o.headerTimer <= 0 &&
      state.goalFreezeTimer <= 0
    ) {
      const inAttackBox = o.root.position.z > 28 && Math.abs(o.root.position.x) < 18;
      const inDangerDef = o.root.position.z < -30;
      const wantsHeader = (inAttackBox && Math.random() < 0.62) || (inDangerDef && Math.random() < 0.55) || (ball.pos.y > 2.25 && Math.random() < 0.4);
      if (wantsHeader) {
        if (inAttackBox) {
          const aimCorner = (Math.random() > 0.5 ? 1 : -1) * (1.6 + Math.random() * 1.6);
          aiHeadBall(o, aimCorner, PITCH.halfL + 1.5, 17.5 + Math.random() * 6.5, 1.2 + Math.random() * 1.2, aimCorner * -0.8);
        } else if (inDangerDef) {
          aiHeadBall(o, o.root.position.x * 0.7, o.root.position.z + 22, 16.5, 4.4);
        } else {
          aiHeadBall(o, o.root.position.x * 0.5, o.root.position.z + 18, 14.5, 2.6);
        }
      } else {
        // Chest / thigh cushion trap cleanly down to feet!
        ball.vel.set(o.vx * 0.35, -1.5, o.vz * 0.35 + 1.2);
        ball.spin.set(0, 0, 0);
        ball.lastTouchTeam = 'white';
        ball.aiTouchLock = 0.24;
        o.passHoldTimer = 0.45 + Math.random() * 0.45;
        audio.playTouch();
      }
      o.updateAnimation(dt, Math.hypot(o.vx, o.vz), ball.pos);
      return;
    }

    // Opponent wins/controls loose ball or slide-tackles ball carrier (never steal from a GK!)
    if (
      !isBallHeldByGK() &&
      ball.aiTouchLock <= 0 &&
      ball.carrier !== o &&
      distBall < 1.65 &&
      ball.pos.y < 1.15 &&
      state.goalFreezeTimer <= 0
    ) {
      if (ball.pendingOffside && ball.pendingOffside.team === 'white') {
        if (triggerOffsideCall()) return;
      }
      ball.pendingOffside = null;
      if (ball.carrier === 'player' || (ball.carrier && ball.carrier.team === 'red')) {
        // Balanced per-duel sliding tackle chance for White defenders (7% outside box, 4% inside, 50% foul)!
        o.duelCooldown = Math.max(0, (o.duelCooldown || 0) - dt);
        if (o.duelCooldown <= 0) {
          o.duelCooldown = 3.2;
          const inOwnBox = o.root.position.z <= -36.0 && Math.abs(o.root.position.x) <= 20.16;
          const slideChance = inOwnBox ? 0.04 : 0.07;
          if (Math.random() < slideChance) {
            o.tackleTimer = 0.52;
            if (Math.random() < 0.5) {
              triggerSlidingFoul('white', ball.pos.x, ball.pos.z);
              return;
            }
          }
        }
        // Cleanly win possession and drive forward into space (instead of ping-ponging!)
        ball.carrier = o;
        ball.lastTouchTeam = 'white';
        ball.shotCooldown = 0.45;
        ball.aiTouchLock = 0.46;
        o.passHoldTimer = 0.42 + Math.random() * 0.48;
        audio.playKick(0.45);
      } else {
        ball.carrier = o;
        ball.lastTouchTeam = 'white';
        ball.aiTouchLock = 0.46;
        o.passHoldTimer = 0.45 + Math.random() * 0.5;
        audio.playTouch();
      }
    }

    // If White opponent currently has the ball: drive south, cross, pass progressively, and SHOOT TO SCORE!
    if (ball.carrier === o && state.goalFreezeTimer <= 0) {
      const isForward = o.role === 'st' || o.role === 'cam' || o.role === 'lw' || o.role === 'rw';
      const sprintBurst = Math.sin(elapsed * 1.35 + idx * 1.9) > 0.15;
      const dribSpeed = isForward ? (sprintBurst ? 9.0 : 6.6) : (sprintBurst ? 8.1 : 5.8);
      const tx = THREE.MathUtils.clamp(o.root.position.x * 0.42, -10.5, 10.5);
      const tz = 47.0;
      const dx = tx - o.root.position.x;
      const dz = tz - o.root.position.z;
      const d = Math.hypot(dx, dz) || 1;
      o.vx = THREE.MathUtils.lerp(o.vx, (dx / d) * dribSpeed, dt * 5.2);
      o.vz = THREE.MathUtils.lerp(o.vz, (dz / d) * dribSpeed, dt * 5.2);
      o.root.position.x += o.vx * dt;
      o.root.position.z += o.vz * dt;
      o.root.rotation.y = Math.atan2(o.vx, o.vz);

      const fx = Math.sin(o.root.rotation.y);
      const fz = Math.cos(o.root.rotation.y);
      ball.pos.x = THREE.MathUtils.lerp(ball.pos.x, o.root.position.x + fx * 0.85, Math.min(1, dt * 14));
      ball.pos.y = THREE.MathUtils.lerp(ball.pos.y, BALL_RADIUS, Math.min(1, dt * 18));
      ball.pos.z = THREE.MathUtils.lerp(ball.pos.z, o.root.position.z + fz * 0.85, Math.min(1, dt * 14));
      ball.vel.set(o.vx, 0, o.vz);

      o.passHoldTimer -= dt;
      const inShootingZone = o.root.position.z > 28 && Math.abs(o.root.position.x) < 18.5;
      const inCrossingZone = o.root.position.z > 29 && Math.abs(o.root.position.x) >= 15.5;

      // 1. Shoot on South Goal: crisp realistic pro shot speeds (~26-37 m/s) with varied low/high/lofted elevation
      if (inShootingZone && (o.passHoldTimer <= 0.12 || o.root.position.z > 35.5)) {
        const cornerSign = o.root.position.x > 0 ? -1 : 1;
        const aimCorner = (Math.random() < 0.7 ? cornerSign : -cornerSign) * (1.55 + Math.random() * 1.65);
        const isHard = Math.random() < 0.78;
        const shotSpeed = (isHard ? 24.5 + Math.random() * 10.0 : 15.0 + Math.random() * 6.5) * 1.08;
        const distG = Math.hypot(aimCorner - o.root.position.x, PITCH.halfL - o.root.position.z);
        const shotLoft = pickAiShotLoft(distG);
        aiKickBall(o, aimCorner, PITCH.halfL + 1.8, shotSpeed, shotLoft, aimCorner * -(0.7 + Math.random() * 1.0));
      } else if (inCrossingZone && o.passHoldTimer <= 0) {
        // 2. Distance-scaled cross (randomly flat or lofted) into Red's penalty box!
        const crossX = (Math.random() - 0.5) * 11.5;
        const crossZ = 42.5 + Math.random() * 3.5;
        aiPassTo(o, crossX, crossZ);
      } else if (o.passHoldTimer <= 0) {
        // 3. Distance-scaled progressive pass (randomly flat or lofted) to White teammates
        const mates = opponents.filter(
          (m) => m !== o && m.role !== 'gk' &&
            m.root.position.z > o.root.position.z + 2.5 &&
            Math.hypot(m.root.position.x - o.root.position.x, m.root.position.z - o.root.position.z) > 6
        );
        if (mates.length > 0) {
          mates.sort((a, b) => b.root.position.z - a.root.position.z);
          const target = mates[Math.floor(Math.random() * Math.min(3, mates.length))];
          aiPassTo(
            o,
            target.root.position.x + target.vx * 0.4,
            target.root.position.z + target.vz * 0.4 + 2.4
          );
        } else {
          o.passHoldTimer = 0.5;
        }
      }

      o.updateAnimation(dt, Math.hypot(o.vx, o.vz), ball.pos);
      return;
    }

    // During goal celebration, stand firmly planted in place (no sliding across the grass!)
    if (o.celebrationMode > 0) {
      o.vx *= Math.max(0, 1 - dt * 12);
      o.vz *= Math.max(0, 1 - dt * 12);
      o.updateAnimation(dt, 0, ball.pos);
      return;
    }

    // Dynamic off-the-ball pace: walk when far/relaxed, jog in shape, sprint hard when pressing or countering!
    const waveX = Math.sin(elapsed * 0.9 + idx * 1.7) * 3.4;
    const waveZ = Math.cos(elapsed * 0.78 + idx * 1.3) * 3.0;
    let tx = o.homeX + waveX;
    let tz = o.homeZ + waveZ;
    let speedLimit = distBall > 26 ? 2.1 : 4.2;

    const whiteCanPress = !isBallHeldByGK() && (!ball.carrier || ball.carrier === 'player' || ball.carrier.team === 'red');
    if (whiteCanPress && o === closestWhite) {
      tx = ball.pos.x;
      tz = ball.pos.z;
      speedLimit = 10.2; // Full explosive sprint directly to win the ball
    } else if (whiteCanPress && o === secondWhite && secondWhiteD < 18) {
      tx = ball.pos.x + (o.root.position.x > ball.pos.x ? 1.2 : -1.2);
      tz = ball.pos.z - 1.0;
      speedLimit = 9.2; // Second presser closes down aggressively
    } else if (whiteAttacking && o.role === 'st') {
      tx = THREE.MathUtils.clamp(ball.pos.x * 0.35 + waveX * 0.6, -8.5, 8.5);
      tz = THREE.MathUtils.clamp(ball.pos.z + 14 + waveZ * 0.4, 16, 44.5);
      speedLimit = 9.6;
    } else if (whiteAttacking && (o.role === 'cam' || o.role === 'lw' || o.role === 'rw')) {
      const wideBias = o.role === 'lw' ? 16 : o.role === 'rw' ? -16 : 0;
      tx = THREE.MathUtils.clamp(wideBias + ball.pos.x * 0.3 + waveX * 0.6, -24, 24);
      tz = THREE.MathUtils.clamp(ball.pos.z + 10 + waveZ * 0.5, 4, 41);
      speedLimit = 9.3;
    } else if (whiteAttacking && (o.role === 'cm' || o.role === 'cdm')) {
      tx = THREE.MathUtils.clamp(o.homeX + ball.pos.x * 0.3 + waveX * 0.5, -20, 20);
      tz = THREE.MathUtils.clamp(ball.pos.z + 4 + waveZ * 0.5, -14, 30);
      speedLimit = distBall < 22 ? 6.6 : 2.6;
    } else if (o.role === 'rb') {
      tx = THREE.MathUtils.clamp(ball.pos.x * 0.88 + 2.4, -26, 8);
      tz = THREE.MathUtils.clamp(ball.pos.z - 3.6 + waveZ * 0.4, -44, 10);
      speedLimit = 5.3;
    } else if (o.role === 'cdm') {
      tx = THREE.MathUtils.clamp(ball.pos.x * 0.72 + 5.2 + waveX * 0.5, -18, 18);
      tz = THREE.MathUtils.clamp(ball.pos.z - 5.2 + waveZ * 0.5, -40, 14);
      speedLimit = 4.9;
    } else if (o.role === 'cb') {
      tx = THREE.MathUtils.clamp(o.homeX * 0.55 + ball.pos.x * 0.45, -14, 14);
      tz = THREE.MathUtils.clamp(Math.min(-24, ball.pos.z - 7.5), -45, -12);
      speedLimit = 4.8;
    }

    const dx = tx - o.root.position.x;
    const dz = tz - o.root.position.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.45) {
      const accelRate = (whiteCanPress && (o === closestWhite || o === secondWhite)) ? 6.2 : 4.8;
      o.vx = THREE.MathUtils.lerp(o.vx, (dx / d) * Math.min(speedLimit, d * 2.1), dt * accelRate);
      o.vz = THREE.MathUtils.lerp(o.vz, (dz / d) * Math.min(speedLimit, d * 2.1), dt * accelRate);
    } else {
      o.vx *= 0.86;
      o.vz *= 0.86;
    }

    o.root.position.x = THREE.MathUtils.clamp(o.root.position.x + o.vx * dt, -PITCH.halfW + 1, PITCH.halfW - 1);
    o.root.position.z = THREE.MathUtils.clamp(o.root.position.z + o.vz * dt, -PITCH.halfL + 1, PITCH.halfL - 1);

    const speed = Math.hypot(o.vx, o.vz);
    o.root.rotation.y = speed > 0.65
      ? Math.atan2(o.vx, o.vz)
      : Math.atan2(ball.pos.x - o.root.position.x, ball.pos.z - o.root.position.z);
    o.updateAnimation(dt, speed, ball.pos);
  });

  // --- REFEREE (Diagonal tactical tracking, stays clear of play, signals whistles) ---
  if (referee) {
    const refSide = ball.pos.x > 0 ? -11.5 : 11.5;
    const rx = THREE.MathUtils.clamp(ball.pos.x + refSide, -PITCH.halfW + 3, PITCH.halfW - 3);
    const rz = THREE.MathUtils.clamp(ball.pos.z + 4.5, -PITCH.halfL + 6, PITCH.halfL - 6);
    const rdx = rx - referee.root.position.x;
    const rdz = rz - referee.root.position.z;
    const rd = Math.hypot(rdx, rdz);
    const refMax = rd > 12 ? 6.2 : rd > 4 ? 3.8 : 1.6;
    if (rd > 0.8) {
      referee.vx = THREE.MathUtils.lerp(referee.vx, (rdx / rd) * Math.min(refMax, rd * 1.4), dt * 4.2);
      referee.vz = THREE.MathUtils.lerp(referee.vz, (rdz / rd) * Math.min(refMax, rd * 1.4), dt * 4.2);
    } else {
      referee.vx *= 0.85;
      referee.vz *= 0.85;
    }
    referee.root.position.x += referee.vx * dt;
    referee.root.position.z += referee.vz * dt;
    referee.root.rotation.y = Math.atan2(ball.pos.x - referee.root.position.x, ball.pos.z - referee.root.position.z);
    referee.updateAnimation(dt, Math.hypot(referee.vx, referee.vz), ball.pos);
  }

  // Soft player-to-player separation so characters never overlap or clip into each other
  const allActors = [...teammates, ...opponents];
  const minSep = 1.5;
  for (let i = 0; i < allActors.length; i++) {
    for (let j = i + 1; j < allActors.length; j++) {
      const a = allActors[i].root.position;
      const b = allActors[j].root.position;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.001 && d < minSep) {
        const push = (minSep - d) * 0.5;
        const nx = dx / d;
        const nz = dz / d;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
      }
    }
  }
}

function updateCamera(elapsed, dt) {
  const speed = Math.hypot(player.vel.x, player.vel.z);
  const speedNorm = Math.min(1, speed / 9.0);

  // Smooth auto-focus on the ball whenever NOT swiping (disabled while aiming Free Kick / Penalty!)
  if (state.mode === 'playing' && !state.userSetPiece) {
    const isActivelySwiping = draggingLook || lookTouchId !== null;
    if (!isActivelySwiping && player.manualLookTimer > 0) {
      player.manualLookTimer = Math.max(0, player.manualLookTimer - dt);
    }

    if (!isActivelySwiping && player.manualLookTimer <= 0) {
      const dx = ball.pos.x - player.pos.x;
      const dz = ball.pos.z - player.pos.z;
      const horizDist = Math.hypot(dx, dz);

      if (horizDist > 0.35) {
        const targetYaw = Math.atan2(-dx, -dz);
        let diff = targetYaw - player.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;

        // Immediate smooth auto-focus onto the ball whenever not swiping!
        const yawRate = horizDist > 3.0 ? 8.5 : 5.5;
        player.yaw += diff * Math.min(1, dt * yawRate);

        // Keep ball comfortably framed without staring straight into the ground when dribbling
        const dy = (ball.pos.y + 0.35) - 1.62;
        const rawPitch = Math.atan2(dy, Math.max(2.8, horizDist));
        const targetPitch = THREE.MathUtils.clamp(rawPitch, -0.36, 0.28);
        player.pitch = THREE.MathUtils.lerp(player.pitch, targetPitch, Math.min(1, dt * 6.5));
      }
    }
  }

  let celebY = 0;
  let celebBank = 0;
  if (!reducedMotion && state.goalFreezeTimer > 0 && state.celebrationTeam === 'red') {
    // Main player stays upright clapping with a subtle natural celebratory rhythm
    celebY = Math.sin(elapsed * 14.5) * 0.015;
  }

  let bobY = 0;
  let bobX = 0;
  if (!reducedMotion && state.mode === 'playing') {
    bobY = Math.abs(Math.sin(player.stepPhase)) * 0.065 * speedNorm;
    bobX = Math.cos(player.stepPhase) * 0.03 * speedNorm;
  } else if (!reducedMotion && state.mode === 'start') {
    // Subtle natural breathing on title screen live view
    bobY = Math.sin(elapsed * 1.4) * 0.025;
    bobX = Math.cos(elapsed * 0.9) * 0.015;
  }

  let shakeX = 0;
  let shakeY = 0;
  if (player.camShake > 0.001) {
    player.camShake = Math.max(0, player.camShake - dt * 1.2);
    shakeX = (Math.random() - 0.5) * player.camShake;
    shakeY = (Math.random() - 0.5) * player.camShake;
  }

  let headerNod = 0;
  if (!reducedMotion && player.headerSnapTimer > 0) {
    const snapT = 1 - player.headerSnapTimer / 0.24;
    headerNod = -Math.sin(snapT * Math.PI) * 0.16;
  }

  let tackleDip = 0;
  let tackleBank = 0;
  if (!reducedMotion && player.tackleTimer > 0) {
    const dur = player.isSlideTackling ? 0.52 : 0.24;
    const tt = Math.sin((player.tackleTimer / dur) * Math.PI);
    tackleDip = (player.isSlideTackling ? -0.62 : -0.22) * tt;
    tackleBank = (player.isSlideTackling ? 0.2 : 0.07) * tt;
  }

  camera.position.set(player.pos.x + bobX + shakeX, 1.62 + player.jumpY + celebY + tackleDip + bobY + shakeY, player.pos.z);

  const euler = new THREE.Euler(player.pitch + headerNod, player.yaw, player.camBank + celebBank + tackleBank, 'YXZ');
  camera.quaternion.setFromEuler(euler);
}

// --- Main Loop ---
let lastTimeMs = performance.now();
let elapsed = 0;

function afterDraw(cb) {
  const gl = renderer.getContext();
  if (!gl || typeof gl.fenceSync !== 'function') {
    window.setTimeout(cb, 80);
    return;
  }
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const poll = () => {
    const s = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
    if (s === gl.UNSIGNALED) {
      window.setTimeout(poll, 5);
    } else {
      if (sync) gl.deleteSync(sync);
      window.setTimeout(cb, 80);
    }
  };
  window.setTimeout(poll, 5);
}

function animate(nowMs = performance.now()) {
  const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastTimeMs) / 1000));
  lastTimeMs = nowMs;
  elapsed += dt;

  env.update(dt, elapsed);

  if (state.mode === 'playing') {
    // Handle Half-Time transition (2 x 5 minutes real-time: 300s per half)
    if (state.halfTimeTimer > 0) {
      state.halfTimeTimer -= dt;
      ballMesh.position.copy(ball.pos);
      ballShadow.position.set(ball.pos.x, 0.03, ball.pos.z);
      povLimbs.update(dt, 0, 0, player.pos, player.yaw, 0);
      if (referee) referee.updateAnimation(dt, 0, ball.pos);
      teammates.forEach((t) => t.updateAnimation(dt, 0.2, ball.pos));
      opponents.forEach((o) => o.updateAnimation(dt, 0.2, ball.pos));
      if (state.halfTimeTimer <= 0) {
        state.half = 2;
        state.clockSec = 300;
        state.clockLabel = '2H 05:00';
        env.setTifoSwapped(true);
        syncGiantScoreboard();
        resetPlayPositions(false, 'white');
        audio.playWhistle(false);
        showBanner('SECOND HALF', 'Babak 2 dimulai (5 menit)', 1.8);
      }
    } else {
      state.clockSec += dt;
      if (state.half === 1 && state.clockSec >= 300) {
        state.clockSec = 300;
        state.clockLabel = '1H 05:00';
        syncGiantScoreboard();
        state.halfTimeTimer = 3.0;
        audio.playWhistle(true);
        if (referee) referee.refSignalTimer = 2.2;
        showBanner('HALF TIME', `${getHomeTeamName()} ${state.scoreRed} : ${state.scoreBlue} ${getAwayTeamName()}`, 2.9);
      } else if (state.half === 2 && state.clockSec >= 600) {
        state.clockSec = 600;
        state.clockLabel = '2H 10:00';
        syncGiantScoreboard();
        finishMatchFullTime();
      } else {
        state.clockLabel = formatClock(state.clockSec);
        syncGiantScoreboard();

        if (state.userSetPiece) {
          // Freeze AI & ball while main player lines up Free Kick, Corner, or Penalty!
          ball.vel.set(0, 0, 0);
          ballMesh.position.copy(ball.pos);
          ballShadow.position.set(ball.pos.x, 0.03, ball.pos.z);
          updatePlayer(dt);
          if (referee) referee.updateAnimation(dt, 0, ball.pos);
          teammates.forEach((t) => t.updateAnimation(dt, 0, ball.pos));
          opponents.forEach((o) => o.updateAnimation(dt, 0, ball.pos));
        } else if (!updateRestart(dt)) {
          updatePlayer(dt);
          updateBall(dt);
          updateAI(dt);
        } else {
          updatePlayer(dt);
        }

        if (state.goalFreezeTimer > 0) {
          state.goalFreezeTimer -= dt;
          if (state.goalFreezeTimer <= 0) {
            resetPlayPositions(false, state.nextKickoffTeam);
            audio.playWhistle(false);
          }
        }
      }
    }
  } else {
    // Gentle idle animation on title / pause screen so the world stays alive
    ballMesh.position.copy(ball.pos);
    ballShadow.position.set(ball.pos.x, 0.03, ball.pos.z);
    povLimbs.update(dt, 0, 0, player.pos, player.yaw, 0);
    if (referee) referee.updateAnimation(dt, 0.2, ball.pos);
    teammates.forEach((t) => t.updateAnimation(dt, 0.25, ball.pos));
    opponents.forEach((o) => o.updateAnimation(dt, 0.25, ball.pos));
  }

  if (state.bannerTimer > 0) {
    state.bannerTimer -= dt;
    if (state.bannerTimer <= 0) {
      eventBanner.hidden = true;
    }
  }

  if (state.mode === 'playing' && state.venue === 'stadium') {
    const boxDanger = Math.max(0, (Math.abs(ball.pos.z) - 24) / 28);
    const speedEnergy = Math.min(1, Math.hypot(ball.vel.x, ball.vel.z) / 34) * 0.35;
    const goalBoost = state.goalFreezeTimer > 0 ? 1.0 : 0.0;
    audio.setCrowdExcitement(Math.min(1, Math.max(goalBoost, boxDanger * 0.78 + speedEnergy)));
  }

  updateCamera(elapsed, dt);
  if (isSoftwareGl) {
    renderer.render(scene, camera);
    afterDraw(() => animate(performance.now()));
  } else if (state.gfxQuality === 'smooth' && !state.goproPure) {
    // Direct render skips offscreen EffectComposer pass for much higher FPS!
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  } else {
    post.composer.render();
    requestAnimationFrame(animate);
  }
}

// Hide loading screen once first frame is ready
requestAnimationFrame(() => {
  loadingScreen.classList.add('is-hidden');
  setTimeout(() => { loadingScreen.style.display = 'none'; }, 380);
});

animate();
