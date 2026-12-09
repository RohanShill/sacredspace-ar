import * as THREE from 'three';
import { AudioEngine } from './core/audioEngine.js';
import { pulseAnchor, pulseBead, pulseSumeruRound } from './core/haptics.js';
import {
  loadSadhanaState,
  recordMantraInState,
  recordRoundCompleteInState,
  saveSadhanaState,
} from './core/storage.js';
import {
  checkWebXRSupport,
  createFallbackEnvironment,
  SpatialRuntime,
} from './core/xrSession.js';
import { createAartiDiya } from './darshan/aartiDiya.js';
import { createConsecratedAltar } from './darshan/altarBuilder.js';
import { createLotusReticle } from './darshan/lotusReticle.js';
import { createPushpanjaliEngine } from './darshan/pushpanjali.js';
import { createJapaMala } from './japa/malaEngine.js';
import { advanceJapaBead, BEADS_PER_ROUND } from './japa/sumeruState.js';

// Register offline Service Worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// DOM References
const cameraBackdrop = document.getElementById('camera-backdrop');
const sceneContainer = document.getElementById('scene-container');
const landingScreen = document.getElementById('landing-screen');
const runtimeBadge = document.getElementById('runtime-badge');
const btnBeginDarshan = document.getElementById('btn-begin-darshan');
const btnBeginJapa = document.getElementById('btn-begin-japa');

const xrOverlay = document.getElementById('xr-overlay');
const modeDarshanBtn = document.getElementById('mode-darshan-btn');
const modeJapaBtn = document.getElementById('mode-japa-btn');
const btnDarshanAr = document.getElementById('btn-darshan-ar');
const btnTanpuraTop = document.getElementById('btn-tanpura-top');
const btnSoundToggle = document.getElementById('btn-sound-toggle');
const btnExitSanctuary = document.getElementById('btn-exit-sanctuary');

const darshanHud = document.getElementById('darshan-hud');
const placementHint = document.getElementById('placement-hint');
const btnOfferFlowers = document.getElementById('btn-offer-flowers');
const btnOfferAarti = document.getElementById('btn-offer-aarti');
const btnRingBell = document.getElementById('btn-ring-bell');
const btnReplaceAltar = document.getElementById('btn-replace-altar');
const btnLoadGlb = document.getElementById('btn-load-glb');
const inputGlbFile = document.getElementById('input-glb-file');

const japaHud = document.getElementById('japa-hud');
const japaTapZone = document.getElementById('japa-tap-zone');
const japaTapHint = document.getElementById('japa-tap-hint');
const hudBeadCount = document.getElementById('hud-bead-count');
const hudRoundCount = document.getElementById('hud-round-count');
const hudDirection = document.getElementById('hud-direction');
const hudTimer = document.getElementById('hud-timer');
const hudStreak = document.getElementById('hud-streak');
const hudLifetime = document.getElementById('hud-lifetime');
const btnJapaAdvance = document.getElementById('btn-japa-advance');
const btnJapaReset = document.getElementById('btn-japa-reset');
const sumeruToast = document.getElementById('sumeru-toast');

// Three.js Core Setup
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  58,
  window.innerWidth / window.innerHeight,
  0.02,
  30
);

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setClearColor(0x000000, 0);
sceneContainer.appendChild(renderer.domElement);

// Lighting Rig
const hemiLight = new THREE.HemisphereLight(0xfff5e0, 0x3b324a, 0.9);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xfff2d6, 1.45);
dirLight.position.set(1.1, 2.4, 1.4);
dirLight.castShadow = true;
dirLight.shadow.mapSize.set(1024, 1024);
dirLight.shadow.camera.near = 0.2;
dirLight.shadow.camera.far = 6;
dirLight.shadow.camera.left = -1;
dirLight.shadow.camera.right = 1;
dirLight.shadow.camera.top = 1;
dirLight.shadow.camera.bottom = -1;
dirLight.shadow.bias = -0.0005;
scene.add(dirLight);
scene.add(dirLight.target);

// Subsystems
const audio = new AudioEngine();
const runtime = new SpatialRuntime(renderer, camera, xrOverlay);
const fallbackEnv = createFallbackEnvironment();
scene.add(fallbackEnv.object);

// Mode A: Darshan Entities
const lotusReticle = createLotusReticle();
scene.add(lotusReticle.object);

const darshanGroup = new THREE.Group();
scene.add(darshanGroup);

const altar = createConsecratedAltar();
const pushpanjali = createPushpanjaliEngine();
const aartiDiya = createAartiDiya();
darshanGroup.add(altar.object, pushpanjali.object, aartiDiya.object);

// Mode B: Japa Mala Entity
const japaMala = createJapaMala();
scene.add(japaMala.object);

// Application State
let sadhanaState = loadSadhanaState();
let arSupported = false;
let darshanArEnabled = false;
let cameraStream = null;
let cameraBackdropActive = false;
let inSession = false;
let currentMode = 'darshan'; // 'darshan' | 'japa'
let altarAnchored = false;
let japaSessionSeconds = 0;
let japaLastTick = 0;
let toastTimer = null;
let hasTappedJapa = false;

// Transition interpolation weights
let darshanWeight = 1;
let japaWeight = 0;

// Fallback raycasting for floor placement
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2(0, 0);
const fallbackReticleMatrix = new THREE.Matrix4();
let pointerDownPos = null;

// Re-usable vectors for ergonomic AR suspension (zero per-frame allocations)
const camPos = new THREE.Vector3();
const camQuat = new THREE.Quaternion();
const forwardVec = new THREE.Vector3();
const targetMalaPos = new THREE.Vector3();
const lookTargetVec = new THREE.Vector3();
const lookMatrix = new THREE.Matrix4();
const targetQuat = new THREE.Quaternion();
const upVec = new THREE.Vector3(0, 1, 0);

// Sync initial persisted audio & bead state
audio.setEnabled(sadhanaState.soundEnabled);
japaMala.setActiveBead(sadhanaState.currentBead, { immediate: true, triggerPulse: false });

function syncAudioUI() {
  btnSoundToggle.textContent = sadhanaState.soundEnabled ? 'Sound On' : 'Muted';
  btnSoundToggle.classList.toggle('active', sadhanaState.soundEnabled);
  btnTanpuraTop.classList.toggle('active', audio.tanpuraActive);
}

function syncJapaHUD() {
  hudBeadCount.textContent = `${sadhanaState.mantrasInRound} / ${BEADS_PER_ROUND}`;
  hudRoundCount.textContent = `${sadhanaState.todayRounds} / ${sadhanaState.targetRounds}`;
  hudDirection.innerHTML =
    sadhanaState.direction === 1 ? '&#x21BB; Forward' : '&#x21BA; Reversed at Sumeru';
  hudStreak.textContent = `${sadhanaState.streakDays}d`;
  hudLifetime.textContent = `${sadhanaState.lifetimeMantras}`;
}

function formatTimer(seconds) {
  const m = String(Math.floor(seconds / 60)).padStart(2, '0');
  const s = String(Math.floor(seconds % 60)).padStart(2, '0');
  return `${m}:${s}`;
}

function showSumeruToast(message) {
  sumeruToast.textContent = message;
  sumeruToast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    sumeruToast.classList.remove('visible');
  }, 3400);
}

function setAltarAnchored(anchored, matrix = null) {
  altarAnchored = anchored;
  if (anchored && matrix) {
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    matrix.decompose(pos, quat, scl);

    darshanGroup.position.copy(pos);

    // Orient altar gently toward the camera on the horizontal XZ plane
    const viewerPos = runtime.isAR ? camera.position : runtime.camera.position;
    const dx = viewerPos.x - pos.x;
    const dz = viewerPos.z - pos.z;
    darshanGroup.rotation.set(0, Math.atan2(dx, dz), 0);

    // Keep shadow light centered on the anchored altar
    dirLight.position.set(pos.x + 1.1, pos.y + 2.4, pos.z + 1.4);
    dirLight.target.position.copy(pos);
    dirLight.target.updateMatrixWorld();

    altar.object.visible = true;
    lotusReticle.setTrackingState({ visible: false, locked: false });
    placementHint.classList.add('hidden');
    pulseAnchor();
  } else {
    altar.object.visible = false;
    aartiDiya.setActive(false);
    btnOfferAarti.classList.remove('active');
    placementHint.classList.remove('hidden');
    placementHint.textContent = runtime.isAR
      ? 'Aim at a floor or table until the lotus glows gold, then tap'
      : 'Tap the marble floor or lotus reticle to anchor the Altar';
  }
}

async function startCameraBackdrop() {
  if (runtime.isAR || cameraStream) return Boolean(cameraStream);
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return false;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
    cameraStream = stream;
    cameraBackdrop.srcObject = stream;
    await cameraBackdrop.play().catch(() => {});
    cameraBackdrop.classList.remove('hidden');
    cameraBackdropActive = true;
    fallbackEnv.object.visible = false;
    return true;
  } catch {
    cameraBackdropActive = false;
    return false;
  }
}

function stopCameraBackdrop() {
  if (cameraStream) {
    cameraStream.getTracks().forEach((t) => t.stop());
    cameraStream = null;
  }
  cameraBackdrop.srcObject = null;
  cameraBackdrop.classList.add('hidden');
  cameraBackdropActive = false;
  if (inSession && currentMode === 'darshan' && !runtime.isAR) {
    fallbackEnv.object.visible = true;
  }
}

function updateDarshanArUI() {
  btnDarshanAr.classList.toggle('active', darshanArEnabled);
  btnDarshanAr.innerHTML = darshanArEnabled
    ? '<span aria-hidden="true">&#x1F4F7;</span> AR: On'
    : '<span aria-hidden="true">&#x1F4F7;</span> AR: Off';
  btnReplaceAltar.classList.toggle('hidden', !darshanArEnabled);
}

async function setDarshanArEnabled(enabled) {
  if (darshanArEnabled === enabled) return;
  darshanArEnabled = enabled;
  updateDarshanArUI();

  if (enabled) {
    if (arSupported) {
      try {
        fallbackEnv.object.visible = false;
        await runtime.startARSession({
          onSelect: () => {
            if (currentMode === 'darshan' && !altarAnchored && runtime.hasHit) {
              setAltarAnchored(true, runtime.latestHitMatrix);
            }
          },
          onEnd: () => {
            if (darshanArEnabled) {
              darshanArEnabled = false;
              updateDarshanArUI();
              fallbackEnv.object.visible = currentMode === 'darshan';
              if (currentMode === 'darshan' && !altarAnchored) {
                fallbackReticleMatrix.makeTranslation(0, 0, 0);
                setAltarAnchored(true, fallbackReticleMatrix);
              }
            }
          },
        });
        setAltarAnchored(false);
        return;
      } catch {
        // Downgrade cleanly to camera backdrop AR if WebXR fails
      }
    }

    const camStarted = await startCameraBackdrop();
    if (!camStarted) {
      showSumeruToast('Camera unavailable — continuing in Normal 3D Darshan');
      darshanArEnabled = false;
      updateDarshanArUI();
      fallbackEnv.object.visible = true;
      return;
    }
    setAltarAnchored(false);
  } else {
    if (runtime.isAR) {
      try {
        await runtime.endARSession();
      } catch {
        runtime.cleanupAR();
      }
    }
    stopCameraBackdrop();
    lotusReticle.setTrackingState({ visible: false, locked: false });
    if (currentMode === 'darshan') {
      fallbackEnv.object.visible = true;
      fallbackReticleMatrix.makeTranslation(0, 0, 0);
      setAltarAnchored(true, fallbackReticleMatrix);
      runtime.frameFallbackMode('darshan');
    }
  }
}

async function switchMode(mode) {
  currentMode = mode;
  const isDarshan = mode === 'darshan';

  modeDarshanBtn.classList.toggle('active', isDarshan);
  modeJapaBtn.classList.toggle('active', !isDarshan);
  darshanHud.classList.toggle('hidden', !isDarshan);
  japaHud.classList.toggle('hidden', isDarshan);

  if (isDarshan) {
    if (!darshanArEnabled) {
      fallbackEnv.object.visible = true;
      if (!altarAnchored) {
        fallbackReticleMatrix.makeTranslation(0, 0, 0);
        setAltarAnchored(true, fallbackReticleMatrix);
      }
      runtime.frameFallbackMode('darshan');
    } else if (!altarAnchored) {
      placementHint.classList.remove('hidden');
    }
  } else {
    // AR mode does NOT apply to Japa: turn off AR if active in Darshan
    if (darshanArEnabled) {
      await setDarshanArEnabled(false);
    }
    lotusReticle.setTrackingState({ visible: false, locked: false });
    fallbackEnv.object.visible = false;
    japaMala.object.visible = true;
    japaLastTick = performance.now();
    japaMala.object.position.set(0, -0.02, 0);
    japaMala.object.rotation.set(0, 0, 0);
    runtime.frameFallbackMode('japa');
  }
}

function handleAdvanceJapa() {
  if (currentMode !== 'japa' || !inSession) return;

  if (!hasTappedJapa) {
    hasTappedJapa = true;
    japaTapHint.classList.add('faded');
  }

  const result = advanceJapaBead(sadhanaState);
  sadhanaState.currentBead = result.currentBead;
  sadhanaState.mantrasInRound = result.mantrasInRound;
  sadhanaState.direction = result.direction;

  recordMantraInState(sadhanaState);
  japaMala.setActiveBead(result.currentBead, { triggerPulse: true });

  if (result.roundCompleted) {
    recordRoundCompleteInState(sadhanaState);
    pulseSumeruRound();
    audio.playRoundChime();
    japaMala.triggerGoldenRipple();
    showSumeruToast(
      `Round ${sadhanaState.todayRounds} Complete — Mala Reversed at Sumeru`
    );
  } else {
    pulseBead();
    audio.playBeadTick();
  }

  saveSadhanaState(sadhanaState);
  syncJapaHUD();
}

async function enterSanctuary(initialMode = 'darshan') {
  audio.ensureContext();
  inSession = true;
  darshanArEnabled = false;
  updateDarshanArUI();
  landingScreen.classList.add('hidden');
  xrOverlay.classList.remove('hidden');

  // Start in clean Normal 3D Sanctuary mode (user can toggle AR ON inside Darshan)
  fallbackEnv.object.visible = initialMode === 'darshan';
  fallbackReticleMatrix.makeTranslation(0, 0, 0);
  setAltarAnchored(true, fallbackReticleMatrix);
  await switchMode(initialMode);
  syncAudioUI();
  syncJapaHUD();
}

async function exitSanctuary() {
  inSession = false;
  if (darshanArEnabled) {
    await setDarshanArEnabled(false);
  }
  audio.stopTanpura();
  aartiDiya.setActive(false);
  btnOfferAarti.classList.remove('active');
  xrOverlay.classList.add('hidden');
  landingScreen.classList.remove('hidden');
  fallbackEnv.object.visible = true;
  syncAudioUI();
}

// UI Event Wiring
btnBeginDarshan.addEventListener('click', () => enterSanctuary('darshan'));
btnBeginJapa.addEventListener('click', () => enterSanctuary('japa'));
btnExitSanctuary.addEventListener('click', () => exitSanctuary());

modeDarshanBtn.addEventListener('click', () => switchMode('darshan'));
modeJapaBtn.addEventListener('click', () => switchMode('japa'));

btnDarshanAr.addEventListener('click', () => {
  if (currentMode !== 'darshan') return;
  setDarshanArEnabled(!darshanArEnabled);
});

btnSoundToggle.addEventListener('click', () => {
  sadhanaState.soundEnabled = !sadhanaState.soundEnabled;
  audio.setEnabled(sadhanaState.soundEnabled);
  saveSadhanaState(sadhanaState);
  syncAudioUI();
});

btnTanpuraTop.addEventListener('click', () => {
  if (!sadhanaState.soundEnabled) {
    sadhanaState.soundEnabled = true;
    audio.setEnabled(true);
  }
  audio.toggleTanpura();
  sadhanaState.tanpuraEnabled = audio.tanpuraActive;
  saveSadhanaState(sadhanaState);
  syncAudioUI();
});

btnOfferFlowers.addEventListener('click', () => {
  if (!altarAnchored && !runtime.isAR) {
    fallbackReticleMatrix.makeTranslation(0, 0, 0);
    setAltarAnchored(true, fallbackReticleMatrix);
  }
  pushpanjali.triggerShower();
  pulseBead();
});

btnOfferAarti.addEventListener('click', () => {
  if (!altarAnchored && !runtime.isAR) {
    fallbackReticleMatrix.makeTranslation(0, 0, 0);
    setAltarAnchored(true, fallbackReticleMatrix);
  }
  const active = aartiDiya.toggle();
  btnOfferAarti.classList.toggle('active', active);
});

btnRingBell.addEventListener('click', () => {
  audio.playTempleBell();
  pulseBead();
});

btnReplaceAltar.addEventListener('click', () => {
  setAltarAnchored(false);
});

async function handleGlbFile(file) {
  if (!file) return;
  try {
    const buffer = await file.arrayBuffer();
    await altar.loadCustomGlbFromBuffer(buffer, { persist: true });
    if (!altarAnchored && !runtime.isAR) {
      fallbackReticleMatrix.makeTranslation(0, 0, 0);
      setAltarAnchored(true, fallbackReticleMatrix);
    }
    showSumeruToast(`Loaded 3D Murti: ${file.name}`);
  } catch {
    showSumeruToast('Could not parse .glb file — ensure it is a valid GLB/GLTF model');
  }
}

btnLoadGlb.addEventListener('click', () => {
  inputGlbFile.click();
});

inputGlbFile.addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  handleGlbFile(file);
  inputGlbFile.value = '';
});

window.addEventListener('dragover', (e) => {
  if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) {
    e.preventDefault();
  }
});

window.addEventListener('drop', (e) => {
  const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (file && /\.(glb|gltf)$/i.test(file.name)) {
    e.preventDefault();
    handleGlbFile(file);
  }
});

// Japa Right-Hemisphere Tap Zone + Keyboard + Fallback Button
japaTapZone.addEventListener('pointerdown', (e) => {
  pointerDownPos = { x: e.clientX, y: e.clientY };
});

japaTapZone.addEventListener('pointerup', (e) => {
  if (!pointerDownPos) return;
  const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
  pointerDownPos = null;
  if (dist < 14) {
    handleAdvanceJapa();
  }
});

japaTapZone.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowRight') {
    e.preventDefault();
    handleAdvanceJapa();
  }
});

window.addEventListener('keydown', (e) => {
  if (!inSession || currentMode !== 'japa') return;
  if (e.code === 'Space' || e.code === 'ArrowRight') {
    e.preventDefault();
    handleAdvanceJapa();
  }
});

btnJapaAdvance.addEventListener('click', handleAdvanceJapa);

btnJapaReset.addEventListener('click', () => {
  sadhanaState.mantrasInRound = 0;
  sadhanaState.currentBead = sadhanaState.direction === 1 ? 0 : BEADS_PER_ROUND - 1;
  japaMala.setActiveBead(sadhanaState.currentBead, { triggerPulse: true });
  saveSadhanaState(sadhanaState);
  syncJapaHUD();
});

// Fallback Floor Raycasting & Tap-to-Anchor in Non-AR Mode
renderer.domElement.addEventListener('pointermove', (e) => {
  if (runtime.isAR || currentMode !== 'darshan' || altarAnchored || !inSession) return;
  pointerNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointerNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;
});

renderer.domElement.addEventListener('pointerdown', (e) => {
  pointerDownPos = { x: e.clientX, y: e.clientY };
});

renderer.domElement.addEventListener('pointerup', (e) => {
  if (!inSession || runtime.isAR || !pointerDownPos) return;
  const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
  pointerDownPos = null;
  if (dist > 8) return; // Was an OrbitControls drag, not a tap

  if (currentMode === 'japa') {
    handleAdvanceJapa();
    return;
  }

  if (currentMode === 'darshan' && !altarAnchored) {
    pointerNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointerNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObject(fallbackEnv.floorMesh, false);
    if (hits.length > 0) {
      fallbackReticleMatrix.makeTranslation(hits[0].point.x, 0, hits[0].point.z);
    } else {
      fallbackReticleMatrix.makeTranslation(0, 0, 0);
    }
    setAltarAnchored(true, fallbackReticleMatrix);
  }
});

// Resize handler
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Check WebXR Capability on startup
checkWebXRSupport().then((supported) => {
  arSupported = supported;
  runtimeBadge.textContent = supported
    ? 'WebXR ARCore Detected — Ready for Live Spatial Sanctuary'
    : '3D Sanctuary Mode Active (WebXR AR available on mobile ARCore browsers)';
});

// Main 60 FPS Render & Simulation Loop
let prevTime = performance.now();

renderer.setAnimationLoop((timestamp, frame) => {
  const dt = Math.min((timestamp - prevTime) / 1000, 0.05);
  const elapsed = timestamp / 1000;
  prevTime = timestamp;

  // Smooth cross-fade weights between Darshan & Japa modes
  const targetDarshan = currentMode === 'darshan' ? 1 : 0;
  const targetJapa = currentMode === 'japa' ? 1 : 0;
  darshanWeight += (targetDarshan - darshanWeight) * Math.min(1, dt * 7);
  japaWeight += (targetJapa - japaWeight) * Math.min(1, dt * 7);

  if (darshanWeight > 0.01 && altarAnchored) {
    darshanGroup.visible = true;
    darshanGroup.scale.setScalar(0.85 + 0.15 * darshanWeight);
  } else if (darshanWeight <= 0.01) {
    darshanGroup.visible = false;
  }

  if (japaWeight > 0.01 && inSession && currentMode === 'japa') {
    japaMala.object.visible = true;
    japaMala.object.scale.setScalar(0.82 + 0.18 * japaWeight);
  } else if (japaWeight <= 0.01) {
    japaMala.object.visible = false;
  }

  // WebXR Hit-Test & Reticle Updates (Darshan AR mode only)
  if (inSession && currentMode === 'darshan' && darshanArEnabled && !altarAnchored) {
    if (runtime.isAR && frame) {
      const hitFound = runtime.updateHitTest(frame);
      if (hitFound) {
        lotusReticle.setPoseFromMatrix(runtime.latestHitMatrix.elements);
        lotusReticle.setTrackingState({ visible: true, locked: true });
      } else {
        lotusReticle.setTrackingState({ visible: false, locked: false });
      }
    } else if (!runtime.isAR) {
      // Camera backdrop floor hover reticle
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObject(fallbackEnv.floorMesh, false);
      if (hits.length > 0) {
        fallbackReticleMatrix.makeTranslation(hits[0].point.x, 0.003, hits[0].point.z);
      } else {
        fallbackReticleMatrix.makeTranslation(0, 0.003, 0);
      }
      lotusReticle.setPoseFromMatrix(fallbackReticleMatrix.elements);
      lotusReticle.setTrackingState({ visible: true, locked: true });
    }
  }

  // Update Japa Session Timer
  if (inSession && currentMode === 'japa') {
    if (timestamp - japaLastTick >= 1000) {
      const wholeSecs = Math.floor((timestamp - japaLastTick) / 1000);
      japaSessionSeconds += wholeSecs;
      japaLastTick += wholeSecs * 1000;
      hudTimer.textContent = formatTimer(japaSessionSeconds);
    }
  }

  // Subsystem Updates
  runtime.updateControls();
  lotusReticle.update(elapsed, dt);
  altar.update(elapsed);
  pushpanjali.update(elapsed, dt);
  aartiDiya.update(elapsed, dt);
  japaMala.update(elapsed, dt);

  renderer.render(scene, camera);
});
