import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { STLExporter } from 'three/addons/STLExporter.js';
import { initWasm, wasmCalcKinematics } from './wasmBridge.js';
import { createGearGeometry } from './gearGeometry.js';
import { applyTranslations } from './i18n.js';
import { parse3mfFile, estimate3mfLoad } from './threemfAnalyzer.js';

// ---------------- State ----------------
const state = {
  lang: 'tr',
  theme: 'light',
  mode: 'pair', // 'single' | 'pair' | 'coaxial'
  syncModule: true,
  material: 'steel',
  wireframe: false,
  showPitchCircle: true,
  isPlaying: true,
  driveRpm: 30,
  inputTurnsCalc: 1,
  durationSec: 60,
  angle1: 0,
  gear1: {
    radius: 60,
    teeth: 36,
    thickness: 14,
    centerType: 'spokes',
    spokes: 3,
    spokeWidth: 8,
    innerRatio: 65,
    shaftRadius: 6,
  },
  gear2: {
    radius: 30,
    teeth: 18,
    thickness: 14,
    centerType: 'hollow',
    spokes: 3,
    spokeWidth: 6,
    innerRatio: 55,
    shaftRadius: 5,
  },
};

let lastMetrics = { g1: null, g2: null };
let loaded3mfMetrics = null;

// ---------------- Three.js Setup ----------------
const container = document.getElementById('canvasContainer');
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
  45,
  container.clientWidth / Math.max(1, container.clientHeight),
  0.5,
  2000
);
camera.position.set(0, 150, 175);

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(container.clientWidth, container.clientHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.target.set(0, 6, 0);

// Neutral Studio Lighting (Gray/White)
const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
scene.add(ambientLight);

const dirLight1 = new THREE.DirectionalLight(0xffffff, 1.45);
dirLight1.position.set(120, 200, 130);
dirLight1.castShadow = true;
dirLight1.shadow.mapSize.set(1024, 1024);
scene.add(dirLight1);

const dirLight2 = new THREE.DirectionalLight(0xe4e5e9, 0.65);
dirLight2.position.set(-140, 80, -120);
scene.add(dirLight2);

let gridHelper = null;
function rebuildGrid() {
  if (gridHelper) scene.remove(gridHelper);
  const isDark = state.theme === 'dark';
  scene.background = new THREE.Color(isDark ? 0x111214 : 0xf2f3f5);
  gridHelper = new THREE.GridHelper(
    400,
    40,
    isDark ? 0x3b3d45 : 0xb8bac2,
    isDark ? 0x222328 : 0xdcdde2
  );
  scene.add(gridHelper);
}
rebuildGrid();

// Gear & 3MF Groups
const assemblyGroup = new THREE.Group();
scene.add(assemblyGroup);

const threemfPreviewGroup = new THREE.Group();
threemfPreviewGroup.visible = false;
scene.add(threemfPreviewGroup);

const gear1Pivot = new THREE.Group();
const gear2Pivot = new THREE.Group();
assemblyGroup.add(gear1Pivot);
assemblyGroup.add(gear2Pivot);

function getMaterials() {
  const wf = state.wireframe;
  switch (state.material) {
    case 'graphite':
      return {
        m1: new THREE.MeshStandardMaterial({ color: 0x383a40, metalness: 0.45, roughness: 0.55, wireframe: wf }),
        m2: new THREE.MeshStandardMaterial({ color: 0x5c5f68, metalness: 0.45, roughness: 0.5, wireframe: wf }),
      };
    case 'aluminum':
      return {
        m1: new THREE.MeshStandardMaterial({ color: 0xd0d2d7, metalness: 0.78, roughness: 0.24, wireframe: wf }),
        m2: new THREE.MeshStandardMaterial({ color: 0x9ea1aa, metalness: 0.78, roughness: 0.28, wireframe: wf }),
      };
    case 'polymer':
      return {
        m1: new THREE.MeshStandardMaterial({ color: 0xe6e7eb, metalness: 0.05, roughness: 0.55, wireframe: wf }),
        m2: new THREE.MeshStandardMaterial({ color: 0x767982, metalness: 0.05, roughness: 0.55, wireframe: wf }),
      };
    case 'steel':
    default:
      return {
        m1: new THREE.MeshStandardMaterial({ color: 0xa2a5ad, metalness: 0.85, roughness: 0.26, wireframe: wf }),
        m2: new THREE.MeshStandardMaterial({ color: 0x6b6e76, metalness: 0.85, roughness: 0.30, wireframe: wf }),
      };
  }
}

function createPitchRing(radius, color) {
  const pts = [];
  const segs = 96;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.8 });
  return new THREE.LineLoop(geo, mat);
}

function clearGroup(group) {
  while (group.children.length > 0) {
    const child = group.children[0];
    if (child.geometry) child.geometry.dispose();
    if (child.material) child.material.dispose();
    group.remove(child);
  }
}

function rebuildGears() {
  clearGroup(gear1Pivot);
  clearGroup(gear2Pivot);

  // Remove any extra children from assemblyGroup (e.g., coaxial hub)
  while (assemblyGroup.children.length > 2) {
    const extra = assemblyGroup.children[assemblyGroup.children.length - 1];
    if (extra.geometry) extra.geometry.dispose();
    if (extra.material) extra.material.dispose();
    assemblyGroup.remove(extra);
  }

  const { m1, m2 } = getMaterials();
  const isDark = state.theme === 'dark';
  const ringColor1 = isDark ? 0xe4e5e9 : 0x2c2d32;
  const ringColor2 = isDark ? 0x8b8e96 : 0x6e7078;

  const res1 = createGearGeometry(state.gear1);
  lastMetrics.g1 = res1;
  const mesh1 = new THREE.Mesh(res1.geometry, m1);
  mesh1.castShadow = true;
  mesh1.receiveShadow = true;
  gear1Pivot.add(mesh1);

  if (state.showPitchCircle) {
    const ring1 = createPitchRing(state.gear1.radius, ringColor1);
    ring1.position.z = state.gear1.thickness * 0.5 + 0.35;
    gear1Pivot.add(ring1);
  }

  gear1Pivot.rotation.x = -Math.PI / 2;
  gear1Pivot.position.y = state.gear1.thickness * 0.5;

  if (state.mode === 'pair' || state.mode === 'coaxial') {
    const res2 = createGearGeometry(state.gear2);
    lastMetrics.g2 = res2;
    const mesh2 = new THREE.Mesh(res2.geometry, m2);
    mesh2.castShadow = true;
    mesh2.receiveShadow = true;
    gear2Pivot.add(mesh2);

    if (state.showPitchCircle) {
      const ring2 = createPitchRing(state.gear2.radius, ringColor2);
      ring2.position.z = state.gear2.thickness * 0.5 + 0.35;
      gear2Pivot.add(ring2);
    }

    if (state.mode === 'pair') {
      const centerDist = state.gear1.radius + state.gear2.radius;
      gear1Pivot.position.x = -centerDist * 0.5;
      gear2Pivot.position.x = centerDist * 0.5;
      gear2Pivot.position.y = state.gear2.thickness * 0.5;
    } else {
      // Coaxial: add a solid connecting hub cylinder between the two gears
      gear1Pivot.position.x = 0;
      gear2Pivot.position.x = 0;
      gear2Pivot.position.y = state.gear1.thickness + state.gear2.thickness * 0.5;

      const hubRadius = Math.max(
        state.gear2.shaftRadius + 3,
        Math.min(state.gear2.radius * 0.45, state.gear1.radius * 0.3)
      );
      const hubHeight = state.gear1.thickness * 0.15 + 0.5;
      const hubGeo = new THREE.CylinderGeometry(hubRadius, hubRadius, hubHeight, 32);
      const hubMat = m1.clone();
      const hubMesh = new THREE.Mesh(hubGeo, hubMat);
      hubMesh.castShadow = true;
      hubMesh.position.y = state.gear1.thickness + hubHeight * 0.5;
      assemblyGroup.add(hubMesh);
    }
    gear2Pivot.rotation.x = -Math.PI / 2;
    gear2Pivot.visible = true;
  } else {
    lastMetrics.g2 = null;
    gear1Pivot.position.x = 0;
    gear2Pivot.visible = false;
  }

  updateCalculationsUI();
}

// ---------------- Calculations UI (WASM) ----------------
function fmt(val, dec = 2) {
  return Number.isFinite(val) ? val.toFixed(dec) : '—';
}

function updateCalculationsUI() {
  const g1 = lastMetrics.g1;
  if (g1) {
    document.getElementById('m1Diam').textContent = `${fmt(g1.specs.diameter, 1)} mm`;
    document.getElementById('m1OuterDiam').textContent = `${fmt(g1.specs.outerDiameter, 1)} mm`;
    document.getElementById('m1Circ').textContent = `${fmt(g1.specs.circumference, 2)} mm`;
    document.getElementById('m1Mod').textContent = `${fmt(g1.specs.module, 2)} mm`;
    document.getElementById('m1Area').textContent = `${fmt(g1.area, 1)} mm²`;
    document.getElementById('m1Vol').textContent = `${fmt(g1.volume / 1000, 2)} cm³`;
  }

  const isTwoGears = state.mode === 'pair' || state.mode === 'coaxial';
  const g2 = lastMetrics.g2;
  document.getElementById('gear2MetricsCard').classList.toggle('hidden', !isTwoGears);
  document.getElementById('ratioMetric').classList.toggle('hidden', !isTwoGears);
  document.getElementById('centerDistMetric').classList.toggle('hidden', !isTwoGears);
  document.getElementById('outRpmMetric').classList.toggle('hidden', !isTwoGears);
  document.getElementById('outTurnsMetric').classList.toggle('hidden', !isTwoGears);
  document.getElementById('inputTurnsField').classList.toggle('hidden', !isTwoGears);

  if (isTwoGears && g2) {
    document.getElementById('m2Diam').textContent = `${fmt(g2.specs.diameter, 1)} mm`;
    document.getElementById('m2OuterDiam').textContent = `${fmt(g2.specs.outerDiameter, 1)} mm`;
    document.getElementById('m2Circ').textContent = `${fmt(g2.specs.circumference, 2)} mm`;
    document.getElementById('m2Mod').textContent = `${fmt(g2.specs.module, 2)} mm`;
    document.getElementById('m2Area').textContent = `${fmt(g2.area, 1)} mm²`;
    document.getElementById('m2Vol').textContent = `${fmt(g2.volume / 1000, 2)} cm³`;
  }

  const kin = wasmCalcKinematics({
    driveRpm: state.driveRpm,
    z1: state.gear1.teeth,
    z2: state.gear2.teeth,
    radius1: state.gear1.radius,
    inputTurns: state.inputTurnsCalc,
    durationSec: state.durationSec,
    coaxial: state.mode === 'coaxial',
  });

  if (isTwoGears) {
    const centerDist = state.mode === 'coaxial' ? 0 : state.gear1.radius + state.gear2.radius;
    document.getElementById('mRatio').textContent = `1 : ${fmt(kin.ratio, 2)}`;
    document.getElementById('mCenterDist').textContent = `${fmt(centerDist, 1)} mm`;
    document.getElementById('mOutRpm').textContent = `${fmt(kin.outRpm, 1)} RPM`;
    document.getElementById('mOutTurns').textContent = `${fmt(kin.outTurns, 2)}`;
  }

  document.getElementById('mLinearSpeed').textContent = `${fmt(kin.linearSpeed, 1)} mm/s`;
  document.getElementById('mTotalTurnsTime').textContent = `${fmt(kin.totalTurns, 2)}`;
}

// ---------------- UI Binding Helpers ----------------
function bindPairInput(rangeId, numId, targetObj, prop, onChange) {
  const rangeEl = document.getElementById(rangeId);
  const numEl = document.getElementById(numId);

  const sync = (val) => {
    const parsed = parseFloat(val);
    if (Number.isNaN(parsed)) return;
    targetObj[prop] = parsed;
    rangeEl.value = parsed;
    numEl.value = parsed;
    document.getElementById('presetSelect').value = 'custom';
    onChange();
  };

  rangeEl.addEventListener('input', (e) => sync(e.target.value));
  numEl.addEventListener('input', (e) => sync(e.target.value));
}

function updateCenterOptionsVisibility(prefix, centerType) {
  const box = document.getElementById(`${prefix}CenterOptions`);
  const spokeCountField = document.getElementById(`${prefix}SpokeCountField`);
  const spokeWidthField = document.getElementById(`${prefix}SpokeWidthField`);
  const innerRadiusField = document.getElementById(`${prefix}InnerRadiusField`);
  const shaftField = document.getElementById(`${prefix}ShaftField`);

  // Shaft bore is always visible (all center types can have a center hole)
  box.classList.remove('hidden');
  shaftField.classList.remove('hidden');

  if (centerType === 'solid') {
    spokeCountField.classList.add('hidden');
    spokeWidthField.classList.add('hidden');
    innerRadiusField.classList.add('hidden');
  } else if (centerType === 'hollow') {
    spokeCountField.classList.add('hidden');
    spokeWidthField.classList.add('hidden');
    innerRadiusField.classList.remove('hidden');
  } else {
    spokeCountField.classList.remove('hidden');
    spokeWidthField.classList.remove('hidden');
    innerRadiusField.classList.remove('hidden');
  }
}

function bindCenterType(prefix, gearObj) {
  const containerEl = document.getElementById(`${prefix}CenterType`);
  const buttons = containerEl.querySelectorAll('.seg-btn');
  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      buttons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      gearObj.centerType = btn.dataset.center;
      updateCenterOptionsVisibility(prefix, gearObj.centerType);
      rebuildGears();
    });
  });
  updateCenterOptionsVisibility(prefix, gearObj.centerType);
}

function syncGear2FromModule() {
  if (!state.syncModule) return;
  const module1 = (state.gear1.radius * 2) / state.gear1.teeth;
  const newR2 = Math.max(10, Math.min(150, (module1 * state.gear2.teeth) / 2));
  state.gear2.radius = Number(newR2.toFixed(2));
  document.getElementById('g2Radius').value = state.gear2.radius;
  document.getElementById('g2RadiusNum').value = state.gear2.radius;
}

function applyCoaxialFit() {
  if (state.mode !== 'coaxial' || !document.getElementById('coaxialFit').checked) return;
  const m1 = (state.gear1.radius * 2) / state.gear1.teeth;
  const rootR1 = Math.max(state.gear1.radius - 1.15 * m1, 4);
  const ratioPct = Math.min(80, Math.max(25, Math.round((state.gear2.radius / rootR1) * 100)));
  state.gear1.innerRatio = ratioPct;
  state.gear1.shaftRadius = state.gear2.shaftRadius;
  document.getElementById('g1InnerRatio').value = ratioPct;
  document.getElementById('g1InnerRatioNum').value = ratioPct;
  document.getElementById('g1ShaftRadius').value = state.gear1.shaftRadius;
  document.getElementById('g1ShaftRadiusNum').value = state.gear1.shaftRadius;
}

// Gear 1 & 2 Inputs
bindPairInput('g1Radius', 'g1RadiusNum', state.gear1, 'radius', () => {
  syncGear2FromModule();
  applyCoaxialFit();
  rebuildGears();
});
bindPairInput('g1Teeth', 'g1TeethNum', state.gear1, 'teeth', () => {
  syncGear2FromModule();
  rebuildGears();
});
bindPairInput('g1Thickness', 'g1ThicknessNum', state.gear1, 'thickness', rebuildGears);
bindPairInput('g1Spokes', 'g1SpokesNum', state.gear1, 'spokes', rebuildGears);
bindPairInput('g1SpokeWidth', 'g1SpokeWidthNum', state.gear1, 'spokeWidth', rebuildGears);
bindPairInput('g1InnerRatio', 'g1InnerRatioNum', state.gear1, 'innerRatio', rebuildGears);
bindPairInput('g1ShaftRadius', 'g1ShaftRadiusNum', state.gear1, 'shaftRadius', rebuildGears);
bindCenterType('g1', state.gear1);

bindPairInput('g2Radius', 'g2RadiusNum', state.gear2, 'radius', () => {
  if (state.syncModule) {
    const module1 = (state.gear1.radius * 2) / state.gear1.teeth;
    const newTeeth = Math.max(6, Math.min(96, Math.round((state.gear2.radius * 2) / module1)));
    state.gear2.teeth = newTeeth;
    state.gear2.radius = Number(((module1 * newTeeth) / 2).toFixed(2));
    document.getElementById('g2Teeth').value = newTeeth;
    document.getElementById('g2TeethNum').value = newTeeth;
    document.getElementById('g2Radius').value = state.gear2.radius;
    document.getElementById('g2RadiusNum').value = state.gear2.radius;
  }
  applyCoaxialFit();
  rebuildGears();
});
bindPairInput('g2Teeth', 'g2TeethNum', state.gear2, 'teeth', () => {
  syncGear2FromModule();
  rebuildGears();
});
bindPairInput('g2Thickness', 'g2ThicknessNum', state.gear2, 'thickness', rebuildGears);
bindPairInput('g2Spokes', 'g2SpokesNum', state.gear2, 'spokes', rebuildGears);
bindPairInput('g2SpokeWidth', 'g2SpokeWidthNum', state.gear2, 'spokeWidth', rebuildGears);
bindPairInput('g2InnerRatio', 'g2InnerRatioNum', state.gear2, 'innerRatio', rebuildGears);
bindPairInput('g2ShaftRadius', 'g2ShaftRadiusNum', state.gear2, 'shaftRadius', rebuildGears);
bindCenterType('g2', state.gear2);

document.getElementById('syncModule').addEventListener('change', (e) => {
  state.syncModule = e.target.checked;
  if (state.syncModule) {
    syncGear2FromModule();
    rebuildGears();
  }
});

document.getElementById('coaxialFit').addEventListener('change', (e) => {
  if (e.target.checked) {
    applyCoaxialFit();
    rebuildGears();
  }
});

// Left Panel Tabs
const gearTabBtns = document.querySelectorAll('#gearTabs .tab-btn');
gearTabBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    gearTabBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const isG1 = btn.dataset.gear === '1';
    document.getElementById('gear1Controls').classList.toggle('hidden', !isG1);
    document.getElementById('gear2Controls').classList.toggle('hidden', isG1);
  });
});

// Right Panel Tabs (Calc vs 3MF)
const rightTabBtns = document.querySelectorAll('#rightTabs .tab-btn');
function switchRightTab(tabName) {
  rightTabBtns.forEach((b) => b.classList.toggle('active', b.dataset.rtab === tabName));
  document.getElementById('rightCalcPane').classList.toggle('hidden', tabName !== 'calc');
  document.getElementById('right3mfPane').classList.toggle('hidden', tabName !== 'threemf');
}
rightTabBtns.forEach((btn) => {
  btn.addEventListener('click', () => switchRightTab(btn.dataset.rtab));
});

// Mobile / Half-Monitor Navigation
const mobileTabs = document.querySelectorAll('#mobileNav .mobile-tab');
const workspaceEl = document.querySelector('.workspace');
mobileTabs.forEach((btn) => {
  btn.addEventListener('click', () => {
    mobileTabs.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    workspaceEl.setAttribute('data-active-pane', btn.dataset.pane);
  });
});

// Mode Switch
const modeBtns = document.querySelectorAll('#modeControl .seg-btn');
modeBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    modeBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.mode = btn.dataset.mode;
    const isTwoGears = state.mode === 'pair' || state.mode === 'coaxial';
    document.getElementById('gear2TabBtn').classList.toggle('hidden', !isTwoGears);
    if (!isTwoGears) gearTabBtns[0].click();

    if (state.mode === 'coaxial') {
      state.syncModule = false;
      document.getElementById('syncModule').checked = false;
      document.getElementById('coaxialFitRow').classList.remove('hidden');
    } else if (state.mode === 'pair') {
      state.syncModule = true;
      document.getElementById('syncModule').checked = true;
      document.getElementById('coaxialFitRow').classList.add('hidden');
      syncGear2FromModule();
    } else {
      document.getElementById('coaxialFitRow').classList.add('hidden');
    }
    applyTranslations(state.lang, isTwoGears);
    rebuildGears();
  });
});

// Presets
const PRESETS = {
  reduction2: { r1: 60, z1: 36, z2: 18 },
  reduction3: { r1: 67.5, z1: 45, z2: 15 },
  equal: { r1: 48, z1: 24, z2: 24 },
  clockwork: { r1: 72, z1: 48, z2: 12 },
};

document.getElementById('presetSelect').addEventListener('change', (e) => {
  const p = PRESETS[e.target.value];
  if (!p) return;

  if (state.mode === 'single') {
    document.querySelector('#modeControl .seg-btn[data-mode="pair"]').click();
  }
  state.syncModule = true;
  document.getElementById('syncModule').checked = true;

  state.gear1.radius = p.r1;
  state.gear1.teeth = p.z1;
  state.gear2.teeth = p.z2;

  document.getElementById('g1Radius').value = p.r1;
  document.getElementById('g1RadiusNum').value = p.r1;
  document.getElementById('g1Teeth').value = p.z1;
  document.getElementById('g1TeethNum').value = p.z1;
  document.getElementById('g2Teeth').value = p.z2;
  document.getElementById('g2TeethNum').value = p.z2;

  syncGear2FromModule();
  rebuildGears();
});

// Appearance
document.getElementById('materialSelect').addEventListener('change', (e) => {
  state.material = e.target.value;
  rebuildGears();
});
document.getElementById('wireframeToggle').addEventListener('change', (e) => {
  state.wireframe = e.target.checked;
  rebuildGears();
});
document.getElementById('pitchCircleToggle').addEventListener('change', (e) => {
  state.showPitchCircle = e.target.checked;
  rebuildGears();
});

// Theme & Language
function applyTheme(theme) {
  state.theme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', state.theme);
  document.body.setAttribute('data-theme', state.theme);
  try { localStorage.setItem('gf_theme', state.theme); } catch {}
  rebuildGrid();
  rebuildGears();
}

document.getElementById('themeToggle').addEventListener('click', () => {
  applyTheme(state.theme === 'dark' ? 'light' : 'dark');
});

document.getElementById('langToggle').addEventListener('click', () => {
  state.lang = state.lang === 'tr' ? 'en' : 'tr';
  document.getElementById('langLabel').textContent = state.lang.toUpperCase();
  applyTranslations(state.lang, state.mode === 'pair' || state.mode === 'coaxial');
  updatePlayButtonLabel();
});

// Playback & Kinematics
function updatePlayButtonLabel() {
  const playIcon = document.getElementById('playIcon');
  const playLabel = document.getElementById('playLabel');
  playIcon.textContent = state.isPlaying ? '❚❚' : '▶';
  const key = state.isPlaying ? 'pauseAnim' : 'playAnim';
  playLabel.setAttribute('data-i18n', key);
  applyTranslations(state.lang, state.mode === 'pair' || state.mode === 'coaxial');
}

document.getElementById('playPauseBtn').addEventListener('click', () => {
  state.isPlaying = !state.isPlaying;
  updatePlayButtonLabel();
});

document.getElementById('driveRpm').addEventListener('input', (e) => {
  state.driveRpm = Math.max(0, parseFloat(e.target.value) || 0);
  updateCalculationsUI();
});
document.getElementById('calcInputTurns').addEventListener('input', (e) => {
  state.inputTurnsCalc = Math.max(0.01, parseFloat(e.target.value) || 1);
  updateCalculationsUI();
});
document.getElementById('calcDuration').addEventListener('input', (e) => {
  state.durationSec = Math.max(1, parseFloat(e.target.value) || 1);
  updateCalculationsUI();
});

// Camera Views
document.querySelectorAll('[data-cam]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const view = btn.dataset.cam;
    controls.target.set(0, 6, 0);
    if (view === 'top') camera.position.set(0, 230, 0.01);
    else if (view === 'front') camera.position.set(0, 35, 220);
    else camera.position.set(0, 150, 175);
    controls.update();
  });
});

// STL Export
document.getElementById('exportStlBtn').addEventListener('click', () => {
  const exporter = new STLExporter();
  const stlString = exporter.parse(assemblyGroup, { binary: false });
  const blob = new Blob([stlString], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = state.mode === 'single' ? 'gear.stl' : `gear-${state.mode}.stl`;
  a.click();
  URL.revokeObjectURL(url);
});

// ---------------- 3MF Drag-and-Drop & WASM Load Analyzer ----------------
function getPrintOptions() {
  return {
    filament: document.getElementById('printFilament').value,
    pattern: document.getElementById('printPattern').value,
    infill: parseFloat(document.getElementById('printInfill').value) || 40,
    tolerance: parseFloat(document.getElementById('printTolerance').value) || 0.2,
    walls: parseFloat(document.getElementById('printWalls').value) || 4,
    safety: parseFloat(document.getElementById('printSafety').value) || 2.0,
  };
}

function update3mfAnalysisUI() {
  if (!loaded3mfMetrics) return;
  const res = estimate3mfLoad(loaded3mfMetrics, getPrintOptions());
  const s = loaded3mfMetrics.size;

  document.getElementById('m3mfDims').textContent = `${s.x.toFixed(1)}×${s.y.toFixed(1)}×${s.z.toFixed(1)} mm`;
  document.getElementById('m3mfWeight').textContent = `${res.weightG.toFixed(1)} g`;
  document.getElementById('m3mfToothLoad').textContent = `${res.toothLoadN.toFixed(1)} N (${res.toothLoadKgf.toFixed(2)} kgf)`;
  document.getElementById('m3mfTorque').textContent = `${res.maxTorqueNm.toFixed(2)} N·m`;
  document.getElementById('m3mfStaticLoad').textContent = `${res.staticLoadKgf.toFixed(1)} kgf`;
  document.getElementById('m3mfTolLoss').textContent = `-${res.toleranceLossPct.toFixed(1)}%`;
}

async function handle3mfFile(file) {
  if (!file || !file.name.toLowerCase().endsWith('.3mf')) return;
  try {
    const buf = await file.arrayBuffer();
    const parsed = await parse3mfFile(buf);
    loaded3mfMetrics = parsed;

    clearGroup(threemfPreviewGroup);
    threemfPreviewGroup.add(parsed.group);
    assemblyGroup.visible = false;
    threemfPreviewGroup.visible = true;

    // Auto-apply detected slicer metadata if available
    const det = parsed.detected;
    if (det.filament) document.getElementById('printFilament').value = det.filament;
    if (det.pattern) document.getElementById('printPattern').value = det.pattern;
    if (det.infill) document.getElementById('printInfill').value = det.infill;
    if (det.walls) document.getElementById('printWalls').value = det.walls;
    document.getElementById('autoDetectedBadge').classList.toggle('hidden', !det.found);

    document.getElementById('threemfFileName').textContent = file.name;
    document.getElementById('clear3mfBtn').classList.remove('hidden');

    switchRightTab('threemf');
    update3mfAnalysisUI();
  } catch (err) {
    console.error('3MF parse error:', err);
    document.getElementById('threemfFileName').textContent = `Error: ${err.message}`;
  }
}

document.getElementById('clear3mfBtn').addEventListener('click', () => {
  loaded3mfMetrics = null;
  clearGroup(threemfPreviewGroup);
  threemfPreviewGroup.visible = false;
  assemblyGroup.visible = true;
  document.getElementById('clear3mfBtn').classList.add('hidden');
  document.getElementById('autoDetectedBadge').classList.add('hidden');
  ['m3mfDims', 'm3mfWeight', 'm3mfToothLoad', 'm3mfTorque', 'm3mfStaticLoad', 'm3mfTolLoss'].forEach(
    (id) => (document.getElementById(id).textContent = '—')
  );
  applyTranslations(state.lang, state.mode === 'pair' || state.mode === 'coaxial');
});

['printFilament', 'printPattern', 'printInfill', 'printTolerance', 'printWalls', 'printSafety'].forEach(
  (id) => {
    document.getElementById(id).addEventListener('input', update3mfAnalysisUI);
    document.getElementById(id).addEventListener('change', update3mfAnalysisUI);
  }
);

const fileInput = document.getElementById('threemfFileInput');
document.getElementById('import3mfBtn').addEventListener('click', () => {
  switchRightTab('threemf');
  fileInput.click();
});
document.getElementById('dropMiniZone').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', (e) => {
  if (e.target.files?.[0]) handle3mfFile(e.target.files[0]);
  fileInput.value = '';
});

const viewportDropZone = document.getElementById('viewportDropZone');
const dropOverlay = document.getElementById('dropOverlay');
const dropMiniZone = document.getElementById('dropMiniZone');

['dragenter', 'dragover'].forEach((evt) => {
  viewportDropZone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropOverlay.classList.remove('hidden');
  });
  dropMiniZone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropMiniZone.classList.add('drag-active');
  });
});

['dragleave', 'drop'].forEach((evt) => {
  viewportDropZone.addEventListener(evt, (e) => {
    e.preventDefault();
    if (evt === 'drop' || !viewportDropZone.contains(e.relatedTarget)) {
      dropOverlay.classList.add('hidden');
    }
  });
  dropMiniZone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropMiniZone.classList.remove('drag-active');
  });
});

viewportDropZone.addEventListener('drop', (e) => {
  const file = e.dataTransfer?.files?.[0];
  if (file) handle3mfFile(file);
});
dropMiniZone.addEventListener('drop', (e) => {
  const file = e.dataTransfer?.files?.[0];
  if (file) handle3mfFile(file);
});

// ResizeObserver
const resizeObserver = new ResizeObserver(() => {
  const w = container.clientWidth;
  const h = Math.max(1, container.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
});
resizeObserver.observe(container);

// Animation Loop
let prevTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.1, (now - prevTime) / 1000);
  prevTime = now;

  if (state.isPlaying && state.driveRpm > 0) {
    const omega1 = (state.driveRpm * 2 * Math.PI) / 60;
    state.angle1 += omega1 * dt;
  }

  gear1Pivot.rotation.z = state.angle1;

  if (state.mode === 'pair') {
    const ratio = state.gear1.teeth / state.gear2.teeth;
    const phaseOffset2 = Math.PI + Math.PI / state.gear2.teeth;
    gear2Pivot.rotation.z = phaseOffset2 - state.angle1 * ratio;
  } else if (state.mode === 'coaxial') {
    gear2Pivot.rotation.z = state.angle1;
  }

  document.getElementById('liveTurnsVal').textContent = (
    state.angle1 /
    (Math.PI * 2)
  ).toFixed(2);

  controls.update();
  renderer.render(scene, camera);
}

// Init WASM & Scene
async function boot() {
  try {
    const savedTheme = localStorage.getItem('gf_theme');
    if (savedTheme === 'dark' || savedTheme === 'light') {
      state.theme = savedTheme;
      document.documentElement.setAttribute('data-theme', state.theme);
      document.body.setAttribute('data-theme', state.theme);
      rebuildGrid();
    }
  } catch {}
  const ok = await initWasm();
  document.getElementById('wasmStatus').textContent = ok ? 'WASM ✓' : 'JS';
  applyTranslations(state.lang, state.mode === 'pair' || state.mode === 'coaxial');
  rebuildGears();
  injectCustomSpinners();
  requestAnimationFrame(animate);
}

// Replace native number spinners with themed ▲▼ buttons
function injectCustomSpinners() {
  document.querySelectorAll('.num-unit input[type="number"]').forEach((input) => {
    const parent = input.closest('.num-unit');
    if (!parent || parent.querySelector('.step-btns')) return;

    const wrap = document.createElement('div');
    wrap.className = 'step-btns';

    const up = document.createElement('button');
    up.type = 'button';
    up.className = 'step-btn';
    up.textContent = '▲';
    up.addEventListener('click', () => {
      input.stepUp();
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const down = document.createElement('button');
    down.type = 'button';
    down.className = 'step-btn';
    down.textContent = '▼';
    down.addEventListener('click', () => {
      input.stepDown();
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    wrap.appendChild(up);
    wrap.appendChild(down);
    parent.appendChild(wrap);
  });
}

boot();
