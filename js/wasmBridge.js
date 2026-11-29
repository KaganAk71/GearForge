let wasmExports = null;
let wasmMemory = null;

// Scratch offsets in WASM linear memory (high offset away from stack/data)
const OUT_OFFSET = 4096;
const TRI_OFFSET = 8192;

export async function initWasm() {
  if (wasmExports) return true;
  try {
    const response = await fetch('./wasm/gear_engine.wasm');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const bytes = await response.arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes, {});
    wasmExports = instance.exports;
    wasmMemory = wasmExports.memory;
    return true;
  } catch (err) {
    console.warn('WASM load failed, using JS math fallback:', err);
    wasmExports = null;
    return false;
  }
}

export function isWasmReady() {
  return Boolean(wasmExports);
}

export function wasmCalcModule(radius, teeth) {
  if (wasmExports) return wasmExports.calc_module(radius, teeth);
  return teeth > 0 ? (2 * radius) / teeth : 0;
}

export function wasmCalcCircumference(radius) {
  if (wasmExports) return wasmExports.calc_circumference(radius);
  return 2 * Math.PI * radius;
}

export function wasmCalcOuterDiameter(radius, teeth) {
  if (wasmExports) return wasmExports.calc_outer_diameter(radius, teeth);
  const m = wasmCalcModule(radius, teeth);
  return 2 * (radius + 0.9 * m);
}

export function wasmCalcRootRadius(radius, teeth) {
  if (wasmExports) return wasmExports.calc_root_radius(radius, teeth);
  const m = wasmCalcModule(radius, teeth);
  return Math.max(radius - 1.15 * m, 4);
}

export function wasmCalcKinematics({
  driveRpm,
  z1,
  z2,
  radius1,
  inputTurns,
  durationSec,
  coaxial,
}) {
  if (wasmExports) {
    wasmExports.calc_kinematics(
      driveRpm,
      z1,
      z2,
      radius1,
      inputTurns,
      durationSec,
      coaxial ? 1 : 0,
      OUT_OFFSET
    );
    const out = new Float32Array(wasmMemory.buffer, OUT_OFFSET, 5);
    return {
      ratio: out[0],
      outRpm: out[1],
      outTurns: out[2],
      linearSpeed: out[3],
      totalTurns: out[4],
    };
  }
  const ratio = coaxial ? 1 : z2 > 0 ? z1 / z2 : 1;
  return {
    ratio,
    outRpm: driveRpm * ratio,
    outTurns: inputTurns * ratio,
    linearSpeed: ((driveRpm * 2 * Math.PI) / 60) * radius1,
    totalTurns: (driveRpm / 60) * durationSec,
  };
}

export function wasmCalcMeshVolume(flatTriangles) {
  const neededBytes = TRI_OFFSET + flatTriangles.byteLength + 1024;
  const currentBytes = wasmMemory.buffer.byteLength;
  if (neededBytes > currentBytes) {
    const pages = Math.ceil((neededBytes - currentBytes) / 65536);
    wasmMemory.grow(pages);
  }
  const view = new Float32Array(wasmMemory.buffer, TRI_OFFSET, flatTriangles.length);
  view.set(flatTriangles);
  return wasmExports.calc_mesh_volume(TRI_OFFSET, flatTriangles.length);
}

const PATTERN_IDS = {
  gyroid: 0,
  honeycomb: 1,
  grid: 2,
  rectilinear: 3,
  concentric: 4,
};

export function wasmEstimate3mfLoad({
  volumeMm3,
  faceWidthMm,
  pitchRadiusMm,
  tensileMpa,
  density,
  infill,
  pattern,
  walls,
  tolerance,
  safety,
}) {
  const patternId = PATTERN_IDS[pattern] ?? 0;
  wasmExports.estimate_3mf_load(
    volumeMm3,
    faceWidthMm,
    pitchRadiusMm,
    tensileMpa,
    density,
    infill,
    patternId,
    walls,
    tolerance,
    safety,
    OUT_OFFSET
  );
  const out = new Float32Array(wasmMemory.buffer, OUT_OFFSET, 6);
  return {
    weightG: out[0],
    toothLoadN: out[1],
    toothLoadKgf: out[2],
    maxTorqueNm: out[3],
    staticLoadKgf: out[4],
    toleranceLossPct: out[5],
  };
}
