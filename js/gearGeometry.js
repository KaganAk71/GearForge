import * as THREE from 'three';
import {
  wasmCalcModule,
  wasmCalcCircumference,
  wasmCalcOuterDiameter,
  wasmCalcRootRadius,
} from './wasmBridge.js';

/**
 * Computes derived gear dimensions via local WebAssembly engine.
 */
export function computeGearSpecs(params) {
  const { radius, teeth, thickness } = params;
  const diameter = radius * 2;
  const module = wasmCalcModule(radius, teeth);
  const addendum = 0.9 * module;
  const dedendum = 1.15 * module;
  const outerDiameter = wasmCalcOuterDiameter(radius, teeth);
  const outerRadius = outerDiameter * 0.5;
  const rootRadius = wasmCalcRootRadius(radius, teeth);
  const circumference = wasmCalcCircumference(radius);

  return {
    radius,
    diameter,
    teeth,
    thickness,
    module,
    addendum,
    dedendum,
    outerRadius,
    rootRadius,
    outerDiameter,
    rootDiameter: rootRadius * 2,
    circumference,
  };
}

/**
 * Builds a 2D THREE.Shape for a spur gear with solid, hollow, or spoked center,
 * and returns both the shape and its exact 2D cross-sectional area (mm^2).
 */
export function buildGearShape(params) {
  const specs = computeGearSpecs(params);
  const { teeth, radius, outerRadius, rootRadius } = specs;
  const shape = new THREE.Shape();

  const step = (Math.PI * 2) / teeth;

  // Trace gear teeth perimeter
  for (let i = 0; i < teeth; i++) {
    const baseAngle = i * step;

    const a0 = baseAngle - step * 0.30; // root start
    const a1 = baseAngle - step * 0.23; // pitch rise
    const a2 = baseAngle - step * 0.12; // tip start
    const a3 = baseAngle + step * 0.12; // tip end
    const a4 = baseAngle + step * 0.23; // pitch fall
    const a5 = baseAngle + step * 0.30; // root end

    const p0x = Math.cos(a0) * rootRadius;
    const p0y = Math.sin(a0) * rootRadius;

    if (i === 0) {
      shape.moveTo(p0x, p0y);
    } else {
      shape.lineTo(p0x, p0y);
    }

    shape.lineTo(Math.cos(a1) * radius, Math.sin(a1) * radius);
    shape.lineTo(Math.cos(a2) * outerRadius, Math.sin(a2) * outerRadius);
    shape.lineTo(Math.cos(a3) * outerRadius, Math.sin(a3) * outerRadius);
    shape.lineTo(Math.cos(a4) * radius, Math.sin(a4) * radius);
    shape.lineTo(Math.cos(a5) * rootRadius, Math.sin(a5) * rootRadius);
  }
  shape.closePath();

  // Center / Hub cutouts
  const { centerType, spokes, spokeWidth, innerRatio, shaftRadius } = params;
  const maxRimInner = Math.max(rootRadius - 3.5, 4);
  const rimInnerRadius = Math.min(rootRadius * (innerRatio / 100), maxRimInner);

  if (centerType === 'solid') {
    // Solid center: only the shaft bore hole
    if (shaftRadius > 0.5 && shaftRadius < rootRadius - 1) {
      const shaftHole = new THREE.Path();
      shaftHole.absarc(0, 0, shaftRadius, 0, Math.PI * 2, true);
      shape.holes.push(shaftHole);
    }
  } else if (centerType === 'hollow') {
    // Hollow center: single circular cutout (the larger of rimInner vs shaft)
    const holeR = Math.max(rimInnerRadius, shaftRadius);
    if (holeR > 1.5) {
      const hole = new THREE.Path();
      hole.absarc(0, 0, holeR, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    }
  } else if (centerType === 'spokes') {
    const safeSpokes = Math.max(2, Math.min(12, Math.round(spokes)));
    const hubRadius = Math.min(
      Math.max(shaftRadius + 3.5, rimInnerRadius * 0.32),
      rimInnerRadius - 3
    );

    if (rimInnerRadius - hubRadius > 3) {
      const sectorAngle = (Math.PI * 2) / safeSpokes;
      const halfW = spokeWidth * 0.5;
      const alphaHub = Math.asin(Math.min(0.88, halfW / hubRadius));
      const alphaRim = Math.asin(Math.min(0.88, halfW / rimInnerRadius));

      for (let k = 0; k < safeSpokes; k++) {
        const theta0 = k * sectorAngle;
        const theta1 = (k + 1) * sectorAngle;

        const hubStart = theta0 + alphaHub;
        const hubEnd = theta1 - alphaHub;
        const rimStart = theta0 + alphaRim;
        const rimEnd = theta1 - alphaRim;

        if (hubEnd > hubStart + 0.04 && rimEnd > rimStart + 0.04) {
          const cutout = new THREE.Path();
          const arcSteps = 14;

          cutout.moveTo(
            Math.cos(hubStart) * hubRadius,
            Math.sin(hubStart) * hubRadius
          );
          for (let s = 1; s <= arcSteps; s++) {
            const t = hubStart + ((hubEnd - hubStart) * s) / arcSteps;
            cutout.lineTo(Math.cos(t) * hubRadius, Math.sin(t) * hubRadius);
          }
          for (let s = 0; s <= arcSteps; s++) {
            const t = rimEnd - ((rimEnd - rimStart) * s) / arcSteps;
            cutout.lineTo(Math.cos(t) * rimInnerRadius, Math.sin(t) * rimInnerRadius);
          }
          cutout.closePath();
          shape.holes.push(cutout);
        }
      }
    }

    // Shaft bore inside the hub (never overlaps with spoke cutouts)
    if (shaftRadius > 0.5 && shaftRadius < hubRadius - 0.5) {
      const shaftHole = new THREE.Path();
      shaftHole.absarc(0, 0, shaftRadius, 0, Math.PI * 2, true);
      shape.holes.push(shaftHole);
    }
  }

  // Exact 2D area calculation (outer contour - holes)
  const outerArea = Math.abs(THREE.ShapeUtils.area(shape.getPoints(1)));
  let holesArea = 0;
  for (const h of shape.holes) {
    holesArea += Math.abs(THREE.ShapeUtils.area(h.getPoints(24)));
  }
  const area = Math.max(0, outerArea - holesArea);
  const volume = area * params.thickness;

  return { shape, specs, area, volume };
}

/**
 * Extrudes a 3D gear BufferGeometry centered along Z.
 */
export function createGearGeometry(params) {
  const { shape, specs, area, volume } = buildGearShape(params);

  const bevelSize = Math.min(0.6, specs.module * 0.25, params.thickness * 0.1);
  const extrudeSettings = {
    depth: Math.max(1, params.thickness - bevelSize * 2),
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize,
    bevelThickness: bevelSize,
    curveSegments: 24,
  };

  const geometry = new THREE.ExtrudeGeometry(shape, extrudeSettings);
  geometry.center();
  geometry.computeVertexNormals();

  return { geometry, specs, area, volume };
}
