import * as THREE from 'three';
import { ThreeMFLoader } from '../vendor/three/3MFLoader.js';
import * as fflate from '../vendor/three/fflate.module.js';
import { wasmCalcMeshVolume, wasmEstimate3mfLoad } from './wasmBridge.js';

export const FILAMENTS = {
  pla: { tensileMpa: 55, density: 1.24 },
  petg: { tensileMpa: 50, density: 1.27 },
  abs: { tensileMpa: 40, density: 1.04 },
  pa12: { tensileMpa: 65, density: 1.01 },
  cfpa: { tensileMpa: 85, density: 1.15 },
};

/**
 * Extracts world-space triangle vertex coordinates into a Float32Array
 * and computes signed mesh volume inside WebAssembly.
 */
function computeObjectVolumeWasm(root) {
  root.updateMatrixWorld(true);
  let totalFloats = 0;

  root.traverse((child) => {
    if (!child.isMesh || !child.geometry) return;
    const pos = child.geometry.attributes.position;
    if (!pos) return;
    const count = child.geometry.index ? child.geometry.index.count : pos.count;
    totalFloats += Math.floor(count / 3) * 9;
  });

  if (totalFloats === 0) return 0;

  const flat = new Float32Array(totalFloats);
  const v = new THREE.Vector3();
  let offset = 0;

  root.traverse((child) => {
    if (!child.isMesh || !child.geometry) return;
    const geom = child.geometry;
    const pos = geom.attributes.position;
    if (!pos) return;
    const mat = child.matrixWorld;
    const idx = geom.index;
    const count = idx ? idx.count : pos.count;

    for (let i = 0; i + 2 < count; i += 3) {
      for (let k = 0; k < 3; k++) {
        const vi = idx ? idx.getX(i + k) : i + k;
        v.fromBufferAttribute(pos, vi).applyMatrix4(mat);
        flat[offset++] = v.x;
        flat[offset++] = v.y;
        flat[offset++] = v.z;
      }
    }
  });

  return wasmCalcMeshVolume(flat);
}

/**
 * Scans .3mf archive metadata (Bambu / Orca / Prusa / Cura) to auto-detect print settings.
 */
function detect3mfMetadata(arrayBuffer) {
  const detected = { found: false };
  try {
    const files = fflate.unzipSync(new Uint8Array(arrayBuffer));
    const decoder = new TextDecoder('utf-8');
    let combinedText = '';

    for (const [name, data] of Object.entries(files)) {
      const lower = name.toLowerCase();
      if (
        lower.endsWith('.config') ||
        lower.endsWith('.json') ||
        lower.endsWith('.model') ||
        lower.endsWith('.xml')
      ) {
        combinedText += '\n' + decoder.decode(data).slice(0, 120000);
      }
    }

    // Infill density
    const infillMatch = combinedText.match(
      /(?:sparse_infill_density|fill_density|infill_sparse_density)["']?\s*[:=]\s*["']?(\d{1,3})%?/i
    );
    if (infillMatch) {
      detected.infill = Math.max(10, Math.min(100, parseInt(infillMatch[1], 10)));
      detected.found = true;
    }

    // Infill pattern
    const patMatch = combinedText.match(
      /(?:sparse_infill_pattern|fill_pattern|infill_pattern)["']?\s*[:=]\s*["']?([a-zA-Z0-9_-]+)/i
    );
    if (patMatch) {
      const p = patMatch[1].toLowerCase();
      if (p.includes('gyroid')) detected.pattern = 'gyroid';
      else if (p.includes('honeycomb') || p.includes('hex')) detected.pattern = 'honeycomb';
      else if (p.includes('grid')) detected.pattern = 'grid';
      else if (p.includes('concentric')) detected.pattern = 'concentric';
      else if (p.includes('rectilinear') || p.includes('line') || p.includes('monotonic')) {
        detected.pattern = 'rectilinear';
      }
      if (detected.pattern) detected.found = true;
    }

    // Wall loops / perimeters
    const wallMatch = combinedText.match(
      /(?:wall_loops|perimeters|wall_line_count)["']?\s*[:=]\s*["']?(\d{1,2})/i
    );
    if (wallMatch) {
      detected.walls = Math.max(1, Math.min(10, parseInt(wallMatch[1], 10)));
      detected.found = true;
    }

    // Filament type
    const filMatch = combinedText.match(
      /(?:filament_type|material_type)["']?\s*[:=]\s*["']?([A-Z0-9-]+)/i
    );
    if (filMatch) {
      const f = filMatch[1].toUpperCase();
      if (f.includes('CF') || f.includes('PA-CF')) detected.filament = 'cfpa';
      else if (f.includes('PA') || f.includes('NYLON')) detected.filament = 'pa12';
      else if (f.includes('PETG')) detected.filament = 'petg';
      else if (f.includes('ABS') || f.includes('ASA')) detected.filament = 'abs';
      else if (f.includes('PLA')) detected.filament = 'pla';
      if (detected.filament) detected.found = true;
    }
  } catch {
    // Non-fatal: fallback to user-selected print parameters
  }
  return detected;
}

/**
 * Parses a .3mf file locally using ThreeMFLoader and WASM volume calculation.
 */
export async function parse3mfFile(arrayBuffer) {
  const loader = new ThreeMFLoader();
  const group = loader.parse(arrayBuffer);

  const box = new THREE.Box3().setFromObject(group);
  const size = new THREE.Vector3();
  box.getSize(size);

  const center = new THREE.Vector3();
  box.getCenter(center);
  group.position.set(-center.x, -box.min.y, -center.z);

  const volumeMm3 = computeObjectVolumeWasm(group);
  const volumeCm3 = volumeMm3 / 1000;

  const dims = [size.x, size.y, size.z].sort((a, b) => a - b);
  const faceWidthMm = Math.max(1, dims[0]);
  const pitchRadiusMm = Math.max(5, (dims[1] + dims[2]) * 0.25);
  const detected = detect3mfMetadata(arrayBuffer);

  return {
    group,
    size,
    volumeMm3,
    volumeCm3,
    faceWidthMm,
    pitchRadiusMm,
    detected,
  };
}

/**
 * Runs 3D print load & tolerance estimation in WebAssembly.
 */
export function estimate3mfLoad(metrics, opts) {
  const mat = FILAMENTS[opts.filament] || FILAMENTS.pla;
  return wasmEstimate3mfLoad({
    volumeMm3: metrics.volumeMm3,
    faceWidthMm: metrics.faceWidthMm,
    pitchRadiusMm: metrics.pitchRadiusMm,
    tensileMpa: mat.tensileMpa,
    density: mat.density,
    infill: opts.infill,
    pattern: opts.pattern,
    walls: opts.walls,
    tolerance: opts.tolerance,
    safety: opts.safety,
  });
}
