import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Grid, Html, Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { Box, Eye, Layers, Maximize2, RotateCcw, Tag } from 'lucide-react';
import {
  BRACKET_HEIGHT_MM,
  BRACKET_LENGTH_MM,
  BRACKET_WIDTH_MM,
  LOAD_PATCH_LENGTH_MM,
  MATERIALS,
} from '../analytical';
import { AnalyticalResult, CameraPreset, SimulationParams } from '../types';

interface BracketSimulator3DProps {
  params: SimulationParams;
  result: AnalyticalResult;
}

const MM_TO_SCENE = 0.01; // 100 mm = 1.0 scene unit

const CAMERA_PRESETS: Record<
  CameraPreset,
  { position: [number, number, number]; target: [number, number, number]; label: string }
> = {
  iso: {
    position: [2.65, 2.15, 2.65],
    target: [0.95, 0.9, 0],
    label: 'Iso',
  },
  front: {
    position: [3.4, 1.05, 0],
    target: [0.95, 0.9, 0],
    label: 'Front',
  },
  side: {
    position: [1.0, 1.05, 3.3],
    target: [1.0, 0.9, 0],
    label: 'Side',
  },
  top: {
    position: [1.0, 3.65, 0.01],
    target: [1.0, 1.2, 0],
    label: 'Top',
  },
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Evaluates Euler-Bernoulli cantilever deflection (mm) and slope angle (rad)
 * at a given longitudinal coordinate xMm along the 200mm bracket.
 */
function evaluateCantileverDeformation(
  xMm: number,
  thicknessMm: number,
  gussetEnabled: boolean,
  visualTipDeflectionMm: number
): { dyMm: number; slopeRad: number; stressNorm: number } {
  const rootStartMm = gussetEnabled ? thicknessMm + 52 : thicknessMm;
  const loadCentroidMm = BRACKET_LENGTH_MM - LOAD_PATCH_LENGTH_MM / 2; // 175 mm
  const spanMm = Math.max(20, loadCentroidMm - rootStartMm);

  if (xMm <= rootStartMm) {
    // Minor elastic compliance in the root / gusset fillet zone
    const ratio = clamp(xMm / Math.max(1, rootStartMm), 0, 1);
    const smallDy = -visualTipDeflectionMm * 0.012 * ratio * ratio;
    return { dyMm: smallDy, slopeRad: 0, stressNorm: clamp(1 - ratio * 0.15, 0.65, 1) };
  }

  const s = xMm - rootStartMm;
  let phi = 0;
  let dPhiDx = 0;

  if (s <= spanMm) {
    const u = s / spanMm;
    phi = (3 * u * u - u * u * u) / 2;
    dPhiDx = (3 * u - 1.5 * u * u) / spanMm;
  } else {
    // Linear tangent beyond load centroid
    const slopeAtEnd = 1.5 / spanMm;
    phi = 1 + slopeAtEnd * (s - spanMm);
    dPhiDx = slopeAtEnd;
  }

  const dyMm = -visualTipDeflectionMm * phi;
  const slopeRad = -visualTipDeflectionMm * dPhiDx;
  const stressNorm = clamp(1 - s / Math.max(1, BRACKET_LENGTH_MM - rootStartMm), 0, 1);

  return { dyMm, slopeRad, stressNorm };
}

function deformBracketVertex(
  xMm: number,
  yMm: number,
  zMm: number,
  thicknessMm: number,
  gussetEnabled: boolean,
  visualTipDeflectionMm: number
): [number, number, number] {
  const { dyMm, slopeRad } = evaluateCantileverDeformation(
    xMm,
    thicknessMm,
    gussetEnabled,
    visualTipDeflectionMm
  );

  // Neutral axis of the horizontal flange is at y = 150 - t / 2
  const neutralAxisY = BRACKET_HEIGHT_MM - thicknessMm / 2;
  const yOffset = yMm - neutralAxisY;

  // Plane sections remain perpendicular to the bent neutral axis
  const dxMm = -yOffset * Math.sin(slopeRad);
  const deformedX = xMm + dxMm;
  const deformedY = yMm + dyMm;

  return [deformedX * MM_TO_SCENE, deformedY * MM_TO_SCENE, zMm * MM_TO_SCENE];
}

function stressToHeatColor(stressFactor: number, targetColor: THREE.Color): void {
  // 0.0 -> cool blue (#2563eb), 0.35 -> cyan/green (#10b981), 0.7 -> amber (#f59e0b), 1.0 -> red (#ef4444)
  const s = clamp(stressFactor, 0, 1);
  if (s < 0.35) {
    const t = s / 0.35;
    targetColor.setRGB(
      0.14 + t * (0.06 - 0.14),
      0.39 + t * (0.73 - 0.39),
      0.92 + t * (0.51 - 0.92)
    );
  } else if (s < 0.7) {
    const t = (s - 0.35) / 0.35;
    targetColor.setRGB(
      0.06 + t * (0.96 - 0.06),
      0.73 + t * (0.62 - 0.73),
      0.51 + t * (0.04 - 0.51)
    );
  } else {
    const t = (s - 0.7) / 0.3;
    targetColor.setRGB(
      0.96 + t * (0.94 - 0.96),
      0.62 + t * (0.27 - 0.62),
      0.04 + t * (0.27 - 0.04)
    );
  }
}

interface SolidMeshData {
  basePositions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  indices: Uint32Array;
}

/**
 * Generates one watertight, subdivided solid L-bracket BufferGeometry (200x150x120mm, thickness t).
 * Exact breakpoint coordinates at x = t, x = 150 (load patch start), y = 150 - t ensure crisp edges.
 */
function buildSolidLBracketMeshData(thicknessMm: number): SolidMeshData {
  const t = clamp(thicknessMm, 5, 20);
  const splitY = BRACKET_HEIGHT_MM - t;
  const loadPatchStart = BRACKET_LENGTH_MM - LOAD_PATCH_LENGTH_MM; // 150 mm

  const xs: number[] = [];
  const pushRange = (arr: number[], start: number, end: number, steps: number) => {
    for (let i = 0; i <= steps; i++) {
      const val = start + ((end - start) * i) / steps;
      if (arr.length === 0 || Math.abs(arr[arr.length - 1] - val) > 1e-4) {
        arr.push(val);
      }
    }
  };

  pushRange(xs, 0, t, 3);
  pushRange(xs, t, loadPatchStart, 24);
  pushRange(xs, loadPatchStart, BRACKET_LENGTH_MM, 10);

  const ys: number[] = [];
  pushRange(ys, 0, splitY, 16);
  pushRange(ys, splitY, BRACKET_HEIGHT_MM, 3);

  const zs: number[] = [];
  pushRange(zs, -BRACKET_WIDTH_MM / 2, BRACKET_WIDTH_MM / 2, 10);

  const nx = xs.length - 1;
  const ny = ys.length - 1;
  const nz = zs.length - 1;

  const isSolid = (ix: number, iy: number, iz: number): boolean => {
    if (ix < 0 || ix >= nx || iy < 0 || iy >= ny || iz < 0 || iz >= nz) return false;
    const xMid = (xs[ix] + xs[ix + 1]) * 0.5;
    const yMid = (ys[iy] + ys[iy + 1]) * 0.5;
    return xMid <= t + 1e-4 || yMid >= splitY - 1e-4;
  };

  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const emitQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    n: [number, number, number]
  ) => {
    const baseIdx = positions.length / 3;
    const pts = [p0, p1, p2, p3];
    for (const p of pts) {
      positions.push(p[0], p[1], p[2]);
      normals.push(n[0], n[1], n[2]);
      colors.push(0.5, 0.55, 0.65);
    }
    indices.push(baseIdx, baseIdx + 1, baseIdx + 2, baseIdx, baseIdx + 2, baseIdx + 3);
  };

  for (let ix = 0; ix < nx; ix++) {
    for (let iy = 0; iy < ny; iy++) {
      for (let iz = 0; iz < nz; iz++) {
        if (!isSolid(ix, iy, iz)) continue;
        const x0 = xs[ix],
          x1 = xs[ix + 1];
        const y0 = ys[iy],
          y1 = ys[iy + 1];
        const z0 = zs[iz],
          z1 = zs[iz + 1];

        // -X face
        if (!isSolid(ix - 1, iy, iz)) {
          emitQuad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [-1, 0, 0]);
        }
        // +X face
        if (!isSolid(ix + 1, iy, iz)) {
          emitQuad([x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [x1, y0, z0], [1, 0, 0]);
        }
        // -Y face
        if (!isSolid(ix, iy - 1, iz)) {
          emitQuad([x0, y0, z0], [x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [0, -1, 0]);
        }
        // +Y face
        if (!isSolid(ix, iy + 1, iz)) {
          emitQuad([x0, y1, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [0, 1, 0]);
        }
        // -Z face
        if (!isSolid(ix, iy, iz - 1)) {
          emitQuad([x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z0], [0, 0, -1]);
        }
        // +Z face
        if (!isSolid(ix, iy, iz + 1)) {
          emitQuad([x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [0, 0, 1]);
        }
      }
    }
  }

  return {
    basePositions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
    indices: new Uint32Array(indices),
  };
}

/**
 * Generates a subdivided rectangular plate (used for the Orange Load Patch overlay).
 */
function buildSubdividedTopPatchGeometry(
  xStart: number,
  xEnd: number,
  yMm: number,
  widthZ: number,
  thicknessY = 1.2
): { basePositions: Float32Array; geometry: THREE.BufferGeometry } {
  const geo = new THREE.BoxGeometry(xEnd - xStart, thicknessY, widthZ, 12, 1, 8);
  geo.translate((xStart + xEnd) / 2, yMm + thicknessY / 2, 0);
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const basePositions = new Float32Array(posAttr.array.length);
  basePositions.set(posAttr.array);
  return { basePositions, geometry: geo };
}

/**
 * Generates a triangular stiffening gusset underneath the horizontal arm.
 */
function buildGussetGeometry(thicknessMm: number): {
  basePositions: Float32Array;
  geometry: THREE.BufferGeometry;
} {
  const xStart = thicknessMm;
  const legLength = 60;
  const topY = BRACKET_HEIGHT_MM - thicknessMm;
  const gussetWidth = 10;

  // Build subdivided right-triangle prism
  const stepsX = 14;
  const stepsY = 8;
  const positions: number[] = [];
  const indices: number[] = [];

  const gridVertex = (ix: number, iy: number, z: number) => {
    const u = ix / stepsX;
    const x = xStart + u * legLength;
    const bottomYAtX = topY - (1 - u) * legLength;
    const v = iy / stepsY;
    const y = bottomYAtX + v * (topY - bottomYAtX);
    return [x, y, z] as [number, number, number];
  };

  // Front (+Z) and Back (-Z) faces
  const zHalf = gussetWidth / 2;
  const frontStart = 0;
  for (let ix = 0; ix <= stepsX; ix++) {
    for (let iy = 0; iy <= stepsY; iy++) {
      const [x, y, z] = gridVertex(ix, iy, zHalf);
      positions.push(x, y, z);
    }
  }
  const backStart = positions.length / 3;
  for (let ix = 0; ix <= stepsX; ix++) {
    for (let iy = 0; iy <= stepsY; iy++) {
      const [x, y, z] = gridVertex(ix, iy, -zHalf);
      positions.push(x, y, z);
    }
  }

  const stride = stepsY + 1;
  for (let ix = 0; ix < stepsX; ix++) {
    for (let iy = 0; iy < stepsY; iy++) {
      const a = frontStart + ix * stride + iy;
      const b = frontStart + (ix + 1) * stride + iy;
      const c = frontStart + (ix + 1) * stride + (iy + 1);
      const d = frontStart + ix * stride + (iy + 1);
      indices.push(a, b, c, a, c, d);

      const ba = backStart + ix * stride + iy;
      const bb = backStart + (ix + 1) * stride + iy;
      const bc = backStart + (ix + 1) * stride + (iy + 1);
      const bd = backStart + ix * stride + (iy + 1);
      indices.push(ba, bc, bb, ba, bd, bc);
    }
  }

  // Stitch perimeter edges (top, vertical root, and diagonal hypotenuse)
  for (let ix = 0; ix < stepsX; ix++) {
    // Top edge (iy = stepsY)
    const f1 = frontStart + ix * stride + stepsY;
    const f2 = frontStart + (ix + 1) * stride + stepsY;
    const b1 = backStart + ix * stride + stepsY;
    const b2 = backStart + (ix + 1) * stride + stepsY;
    indices.push(f1, f2, b2, f1, b2, b1);

    // Hypotenuse (iy = 0)
    const hf1 = frontStart + ix * stride;
    const hf2 = frontStart + (ix + 1) * stride;
    const hb1 = backStart + ix * stride;
    const hb2 = backStart + (ix + 1) * stride;
    indices.push(hf1, hb2, hf2, hf1, hb1, hb2);
  }
  for (let iy = 0; iy < stepsY; iy++) {
    // Root edge (ix = 0)
    const f1 = frontStart + iy;
    const f2 = frontStart + iy + 1;
    const b1 = backStart + iy;
    const b2 = backStart + iy + 1;
    indices.push(f1, b2, f2, f1, b1, b2);
  }

  const geo = new THREE.BufferGeometry();
  const basePositions = new Float32Array(positions);
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  return { basePositions, geometry: geo };
}

const CameraRig: React.FC<{ preset: CameraPreset; trigger: number }> = ({ preset, trigger }) => {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const animatingRef = useRef(false);
  const targetPosRef = useRef(new THREE.Vector3(...CAMERA_PRESETS.iso.position));
  const targetLookRef = useRef(new THREE.Vector3(...CAMERA_PRESETS.iso.target));

  useEffect(() => {
    const cfg = CAMERA_PRESETS[preset];
    targetPosRef.current.set(...cfg.position);
    targetLookRef.current.set(...cfg.target);
    animatingRef.current = true;
  }, [preset, trigger]);

  useFrame((_, delta) => {
    if (!animatingRef.current || !controlsRef.current) return;
    const alpha = 1 - Math.exp(-8 * delta);
    camera.position.lerp(targetPosRef.current, alpha);
    controlsRef.current.target.lerp(targetLookRef.current, alpha);
    controlsRef.current.update();

    if (
      camera.position.distanceTo(targetPosRef.current) < 0.015 &&
      controlsRef.current.target.distanceTo(targetLookRef.current) < 0.015
    ) {
      camera.position.copy(targetPosRef.current);
      controlsRef.current.target.copy(targetLookRef.current);
      controlsRef.current.update();
      animatingRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={1.3}
      maxDistance={7.5}
      onStart={() => {
        animatingRef.current = false;
      }}
    />
  );
};

const SectionCallout: React.FC<{
  anchor: [number, number, number];
  labelPos: [number, number, number];
  title: string;
  subtitle?: string;
  accentColor?: string;
  dotColorClass?: string;
}> = ({
  anchor,
  labelPos,
  title,
  subtitle,
  accentColor = '#ff6b1a',
  dotColorClass = 'bg-safety-orange',
}) => (
  <group>
    <mesh position={anchor}>
      <sphereGeometry args={[0.022, 10, 10]} />
      <meshBasicMaterial color={accentColor} />
    </mesh>
    <Line
      points={[anchor, labelPos]}
      color={accentColor}
      lineWidth={1.3}
      transparent
      opacity={0.85}
    />
    <Html position={labelPos} center distanceFactor={6.5}>
      <div className="pointer-events-none select-none whitespace-nowrap rounded-md border border-gunmetal-600/90 bg-gunmetal-950/92 px-2 py-1 shadow-lg backdrop-blur-sm">
        <div className="flex items-center gap-1.5 text-[10px] font-bold leading-tight text-slate-100">
          <span className={`h-2 w-2 shrink-0 rounded-full ${dotColorClass}`} />
          <span>{title}</span>
        </div>
        {subtitle && (
          <div className="mt-0.5 pl-3.5 font-mono text-[9px] leading-tight text-slate-400">
            {subtitle}
          </div>
        )}
      </div>
    </Html>
  </group>
);

const BracketAssembly: React.FC<{
  params: SimulationParams;
  result: AnalyticalResult;
  exaggeration: number;
  showStressContour: boolean;
  showLabels: boolean;
}> = ({ params, result, exaggeration, showStressContour, showLabels }) => {
  const materialSpec = MATERIALS[params.materialId];
  const bracketGeoRef = useRef<THREE.BufferGeometry>(null);
  const patchGeoRef = useRef<THREE.BufferGeometry>(null);
  const gussetGeoRef = useRef<THREE.BufferGeometry>(null);
  const pumpGroupRef = useRef<THREE.Group>(null);
  const arrowsGroupRef = useRef<THREE.Group>(null);
  const midArmRef = useRef<THREE.Group>(null);
  const tipArmRef = useRef<THREE.Group>(null);
  const gussetLabelRef = useRef<THREE.Group>(null);

  // Smooth animated visual deflection (in mm)
  const animatedDeflectionRef = useRef(0);

  // Rebuild base L-bracket topology when thickness changes
  const solidMesh = useMemo(
    () => buildSolidLBracketMeshData(params.thicknessMm),
    [params.thicknessMm]
  );

  // Load patch (Last 50 x 120 mm)
  const loadPatch = useMemo(
    () =>
      buildSubdividedTopPatchGeometry(
        BRACKET_LENGTH_MM - LOAD_PATCH_LENGTH_MM,
        BRACKET_LENGTH_MM,
        BRACKET_HEIGHT_MM,
        BRACKET_WIDTH_MM,
        1.5
      ),
    []
  );

  // Gusset geometry
  const gussetData = useMemo(
    () => buildGussetGeometry(params.thicknessMm),
    [params.thicknessMm]
  );

  // Initialize main bracket BufferGeometry attributes when topology changes
  useEffect(() => {
    const geo = bracketGeoRef.current;
    if (!geo) return;
    geo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(solidMesh.basePositions.length), 3)
    );
    geo.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(solidMesh.colors), 3)
    );
    geo.setIndex(new THREE.BufferAttribute(solidMesh.indices, 1));
    geo.computeBoundingSphere();
  }, [solidMesh]);

  // Initialize load patch BufferGeometry once
  useEffect(() => {
    const geo = patchGeoRef.current;
    if (!geo) return;
    const pos = loadPatch.geometry.attributes.position as THREE.BufferAttribute;
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos.array.length), 3));
    const idx = loadPatch.geometry.getIndex();
    if (idx) geo.setIndex(idx.clone());
  }, [loadPatch]);

  // Initialize gusset geometry when thickness changes
  useEffect(() => {
    const geo = gussetGeoRef.current;
    if (!geo) return;
    const pos = gussetData.geometry.attributes.position as THREE.BufferAttribute;
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos.array.length), 3));
    const idx = gussetData.geometry.getIndex();
    if (idx) geo.setIndex(idx.clone());
  }, [gussetData]);

  // Apply continuous deformation every frame
  useFrame((_, delta) => {
    const targetVisualMm = clamp(result.tipDeflectionMm * exaggeration, 0, 82);
    const lerpFactor = 1 - Math.exp(-12 * delta);
    animatedDeflectionRef.current = THREE.MathUtils.lerp(
      animatedDeflectionRef.current,
      targetVisualMm,
      lerpFactor
    );

    const visDefMm = animatedDeflectionRef.current;
    const stressRatio = clamp(
      result.vonMisesStressMPa / Math.max(1, materialSpec.yieldStrengthMPa * 0.65),
      0,
      1
    );
    const tempColor = new THREE.Color();

    // 1. Deform L-Bracket Solid Mesh
    const bracketGeo = bracketGeoRef.current;
    if (bracketGeo && bracketGeo.attributes.position) {
      const posAttr = bracketGeo.attributes.position as THREE.BufferAttribute;
      const colorAttr = bracketGeo.attributes.color as THREE.BufferAttribute;
      const base = solidMesh.basePositions;
      const count = posAttr.count;

      for (let i = 0; i < count; i++) {
        const bx = base[i * 3];
        const by = base[i * 3 + 1];
        const bz = base[i * 3 + 2];
        const [dx, dy, dz] = deformBracketVertex(
          bx,
          by,
          bz,
          params.thicknessMm,
          params.gussetEnabled,
          visDefMm
        );
        posAttr.setXYZ(i, dx, dy, dz);

        if (showStressContour) {
          const { stressNorm } = evaluateCantileverDeformation(
            bx,
            params.thicknessMm,
            params.gussetEnabled,
            visDefMm
          );
          // Stress concentrates at the inner fillet / root of the horizontal arm
          const heightWeight = by >= BRACKET_HEIGHT_MM - params.thicknessMm - 5 ? 1.0 : 0.45;
          stressToHeatColor(stressNorm * stressRatio * heightWeight, tempColor);
          colorAttr.setXYZ(i, tempColor.r, tempColor.g, tempColor.b);
        } else {
          colorAttr.setXYZ(i, 1, 1, 1);
        }
      }
      posAttr.needsUpdate = true;
      colorAttr.needsUpdate = true;
      bracketGeo.computeVertexNormals();
    }

    // 2. Deform Orange Load Patch
    const patchGeo = patchGeoRef.current;
    if (patchGeo && patchGeo.attributes.position) {
      const posAttr = patchGeo.attributes.position as THREE.BufferAttribute;
      const base = loadPatch.basePositions;
      for (let i = 0; i < posAttr.count; i++) {
        const [dx, dy, dz] = deformBracketVertex(
          base[i * 3],
          base[i * 3 + 1],
          base[i * 3 + 2],
          params.thicknessMm,
          params.gussetEnabled,
          visDefMm
        );
        posAttr.setXYZ(i, dx, dy, dz);
      }
      posAttr.needsUpdate = true;
      patchGeo.computeVertexNormals();
    }

    // 3. Deform Triangular Gusset
    if (params.gussetEnabled && gussetGeoRef.current && gussetGeoRef.current.attributes.position) {
      const gGeo = gussetGeoRef.current;
      const posAttr = gGeo.attributes.position as THREE.BufferAttribute;
      const base = gussetData.basePositions;
      for (let i = 0; i < posAttr.count; i++) {
        const [dx, dy, dz] = deformBracketVertex(
          base[i * 3],
          base[i * 3 + 1],
          base[i * 3 + 2],
          params.thicknessMm,
          params.gussetEnabled,
          visDefMm
        );
        posAttr.setXYZ(i, dx, dy, dz);
      }
      posAttr.needsUpdate = true;
      gGeo.computeVertexNormals();
    }

    // 4. Move & Tilt the Pump/Compressor Silhouette seated on top of the bracket
    if (pumpGroupRef.current) {
      const mountCenterMm = 148;
      const { dyMm, slopeRad } = evaluateCantileverDeformation(
        mountCenterMm,
        params.thicknessMm,
        params.gussetEnabled,
        visDefMm
      );
      pumpGroupRef.current.position.set(
        mountCenterMm * MM_TO_SCENE,
        (BRACKET_HEIGHT_MM + dyMm) * MM_TO_SCENE,
        0
      );
      pumpGroupRef.current.rotation.set(0, 0, slopeRad);
    }

    // 5. Move Downward Force Arrows over the 50x120mm Load Patch centroid (175 mm)
    if (arrowsGroupRef.current) {
      const loadCenterMm = BRACKET_LENGTH_MM - LOAD_PATCH_LENGTH_MM / 2;
      const { dyMm, slopeRad } = evaluateCantileverDeformation(
        loadCenterMm,
        params.thicknessMm,
        params.gussetEnabled,
        visDefMm
      );
      arrowsGroupRef.current.position.set(
        loadCenterMm * MM_TO_SCENE,
        (BRACKET_HEIGHT_MM + 4 + dyMm) * MM_TO_SCENE,
        0
      );
      arrowsGroupRef.current.rotation.set(0, 0, slopeRad * 0.4);
    }

    // 6. Track mid-arm, free-tip, and gusset callout label groups
    if (midArmRef.current) {
      const midX = 88;
      const { dyMm, slopeRad } = evaluateCantileverDeformation(
        midX,
        params.thicknessMm,
        params.gussetEnabled,
        visDefMm
      );
      midArmRef.current.position.set(
        midX * MM_TO_SCENE,
        (BRACKET_HEIGHT_MM - params.thicknessMm + dyMm) * MM_TO_SCENE,
        0
      );
      midArmRef.current.rotation.set(0, 0, slopeRad);
    }

    if (tipArmRef.current) {
      const tipX = BRACKET_LENGTH_MM;
      const { dyMm, slopeRad } = evaluateCantileverDeformation(
        tipX,
        params.thicknessMm,
        params.gussetEnabled,
        visDefMm
      );
      tipArmRef.current.position.set(
        tipX * MM_TO_SCENE,
        (BRACKET_HEIGHT_MM + dyMm) * MM_TO_SCENE,
        0
      );
      tipArmRef.current.rotation.set(0, 0, slopeRad);
    }

    if (gussetLabelRef.current) {
      const gussetX = params.thicknessMm + 30;
      const { dyMm } = evaluateCantileverDeformation(
        gussetX,
        params.thicknessMm,
        params.gussetEnabled,
        visDefMm
      );
      gussetLabelRef.current.position.set(
        gussetX * MM_TO_SCENE,
        (BRACKET_HEIGHT_MM - params.thicknessMm - 28 + dyMm) * MM_TO_SCENE,
        0
      );
    }
  });

  const isFailed = !result.isNominal;
  const arrowScale = clamp(params.loadN / 1000, 0.25, 2.2);

  return (
    <group>
      {/* Bulkhead / Engine-Room Mounting Frame behind the Fixed Face */}
      <mesh position={[-0.08, 0.75, 0]} receiveShadow>
        <boxGeometry args={[0.14, 1.9, 1.7]} />
        <meshStandardMaterial color="#18202c" metalness={0.5} roughness={0.65} />
      </mesh>
      {/* Mounting Bolts on Fixed Bulkhead */}
      {[
        [-0.01, 0.25, -0.4],
        [-0.01, 0.25, 0.4],
        [-0.01, 1.25, -0.4],
        [-0.01, 1.25, 0.4],
      ].map((pos, idx) => (
        <mesh key={idx} position={pos as [number, number, number]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.045, 0.045, 0.04, 6]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.25} />
        </mesh>
      ))}

      {/* FIXED FACE: Entire rear face (x = 0, 150 x 120 mm) Highlighted Red */}
      <mesh position={[-0.004, (BRACKET_HEIGHT_MM * MM_TO_SCENE) / 2, 0]}>
        <boxGeometry
          args={[
            0.012,
            BRACKET_HEIGHT_MM * MM_TO_SCENE,
            BRACKET_WIDTH_MM * MM_TO_SCENE,
          ]}
        />
        <meshStandardMaterial
          color="#ef4444"
          emissive="#ef4444"
          emissiveIntensity={0.65}
          roughness={0.35}
        />
      </mesh>

      {/* ONE SOLID L-BRACKET BODY (200 x 150 x 120 mm, thickness t) */}
      <mesh castShadow receiveShadow>
        <bufferGeometry ref={bracketGeoRef} />
        <meshStandardMaterial
          color={showStressContour ? '#ffffff' : materialSpec.colorHex}
          vertexColors={showStressContour}
          metalness={showStressContour ? 0.25 : materialSpec.metalness}
          roughness={showStressContour ? 0.48 : materialSpec.roughness}
        />
      </mesh>

      {/* TRIANGULAR GUSSET (when enabled) */}
      {params.gussetEnabled && (
        <mesh castShadow receiveShadow>
          <bufferGeometry ref={gussetGeoRef} />
          <meshStandardMaterial
            color={showStressContour ? '#38bdf8' : materialSpec.colorHex}
            metalness={materialSpec.metalness}
            roughness={materialSpec.roughness}
          />
        </mesh>
      )}

      {/* LOAD PATCH: Last 50 x 120 mm (Highlighted Orange) */}
      <mesh castShadow>
        <bufferGeometry ref={patchGeoRef} />
        <meshStandardMaterial
          color="#ff6b1a"
          emissive="#ff6b1a"
          emissiveIntensity={0.55}
          roughness={0.35}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </mesh>

      {/* SECTION CALLOUT LABELS */}
      {showLabels && (
        <>
          <SectionCallout
            anchor={[-0.08, 1.62, -0.45]}
            labelPos={[-0.42, 1.92, -0.55]}
            title="Engine-Room Bulkhead"
            subtitle="Rigid Support + 4× Anchor Bolts"
            accentColor="#94a3b8"
            dotColorClass="bg-slate-400"
          />
          <SectionCallout
            anchor={[0.0, 0.72, 0.6]}
            labelPos={[-0.36, 0.68, 1.02]}
            title="Fixed Rear Face"
            subtitle="150 × 120 mm (Zero DOF)"
            accentColor="#ef4444"
            dotColorClass="bg-pressure-red"
          />
          <SectionCallout
            anchor={[params.thicknessMm * MM_TO_SCENE, 1.44, 0.6]}
            labelPos={[0.25, 1.02, 1.05]}
            title="Bending Root & Vertical Leg"
            subtitle={`M = ${(result.bendingMomentNmm / 1000).toFixed(1)} N·m | σ_vm = ${result.vonMisesStressMPa.toFixed(1)} MPa`}
            accentColor="#f59e0b"
            dotColorClass="bg-amber-400"
          />
        </>
      )}

      {/* Dynamic Mid-Arm Callout (Horizontal Cantilever Plate) */}
      <group ref={midArmRef} position={[0.88, 1.4, 0]}>
        {showLabels && (
          <SectionCallout
            anchor={[0, 0, 0.6]}
            labelPos={[0.06, -0.42, 0.92]}
            title="Horizontal Cantilever Plate"
            subtitle={`200 × 120 × ${params.thicknessMm.toFixed(1)} mm (${materialSpec.name})`}
            accentColor="#38bdf8"
            dotColorClass="bg-sky-400"
          />
        )}
      </group>

      {/* Dynamic Tip Callout (Orange Load Patch + Free Tip Deflection) */}
      <group ref={tipArmRef} position={[2.0, 1.5, 0]}>
        {showLabels && (
          <>
            <SectionCallout
              anchor={[-0.25, 0.02, 0.6]}
              labelPos={[0.05, -0.35, 0.95]}
              title="Load Patch"
              subtitle="Last 50 × 120 mm (Downward)"
              accentColor="#ff6b1a"
              dotColorClass="bg-safety-orange"
            />
            <SectionCallout
              anchor={[0.0, 0.0, -0.5]}
              labelPos={[0.38, -0.22, -0.82]}
              title="Free Tip Deflection"
              subtitle={`δ = ${result.tipDeflectionMm.toFixed(3)} mm (Limit ≤ 1.00)`}
              accentColor={result.isDeflectionPass ? '#22c55e' : '#ef4444'}
              dotColorClass={result.isDeflectionPass ? 'bg-nominal-green' : 'bg-pressure-red'}
            />
          </>
        )}
      </group>

      {/* Dynamic Gusset Callout */}
      <group ref={gussetLabelRef} position={[0.4, 1.12, 0]}>
        {showLabels && params.gussetEnabled && (
          <SectionCallout
            anchor={[0, 0, 0.05]}
            labelPos={[0.18, -0.45, 0.55]}
            title="Triangular Stiffener Gusset"
            subtitle="Shortens Span L by −60 mm"
            accentColor="#22c55e"
            dotColorClass="bg-nominal-green"
          />
        )}
      </group>

      {/* AIR COMPRESSOR & COOLING-WATER PUMP SILHOUETTE */}
      <group ref={pumpGroupRef} position={[1.48, 1.5, 0]}>
        {showLabels && (
          <>
            <SectionCallout
              anchor={[-0.36, 0.58, 0]}
              labelPos={[-0.65, 1.02, -0.35]}
              title="Air Compressor & Motor"
              subtitle={result.isNominal ? 'Status: RUNNING (30 bar)' : 'Status: TRIPPED (0 bar)'}
              accentColor={result.isNominal ? '#38bdf8' : '#ef4444'}
              dotColorClass={result.isNominal ? 'bg-sky-400' : 'bg-pressure-red'}
            />
            <SectionCallout
              anchor={[0.02, 0.32, 0]}
              labelPos={[-0.02, 0.88, 0.65]}
              title="Pump Shaft Coupling"
              subtitle={result.isNominal ? 'ALIGNED' : 'MISALIGNED (CRITICAL)'}
              accentColor={result.isNominal ? '#22c55e' : '#ef4444'}
              dotColorClass={result.isNominal ? 'bg-nominal-green' : 'bg-pressure-red'}
            />
            <SectionCallout
              anchor={[0.25, 0.58, 0]}
              labelPos={[0.52, 0.96, -0.38]}
              title="Cooling-Water Pump"
              subtitle="Centrifugal Volute Assembly"
              accentColor="#14b8a6"
              dotColorClass="bg-teal-400"
            />
          </>
        )}
        {/* Mounting Skid Rails */}
        <mesh position={[-0.1, 0.03, -0.34]} castShadow>
          <boxGeometry args={[1.05, 0.06, 0.1]} />
          <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.4} />
        </mesh>
        <mesh position={[-0.1, 0.03, 0.34]} castShadow>
          <boxGeometry args={[1.05, 0.06, 0.1]} />
          <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.4} />
        </mesh>

        {/* Drive Motor / Air Compressor Housing (Left half) */}
        <mesh position={[-0.32, 0.24, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.19, 0.19, 0.44, 24]} />
          <meshStandardMaterial
            color="#334155"
            metalness={0.65}
            roughness={0.4}
            transparent
            opacity={0.86}
          />
        </mesh>
        {/* Vertical Air Compressor Cylinder Head */}
        <mesh position={[-0.36, 0.48, 0]} castShadow>
          <cylinderGeometry args={[0.11, 0.12, 0.2, 16]} />
          <meshStandardMaterial
            color="#475569"
            metalness={0.7}
            roughness={0.35}
            transparent
            opacity={0.86}
          />
        </mesh>
        {/* Cooling Fins on Compressor Cylinder */}
        {[0.43, 0.47, 0.51, 0.55].map((fy, i) => (
          <mesh key={i} position={[-0.36, fy, 0]}>
            <cylinderGeometry args={[0.145, 0.145, 0.015, 16]} />
            <meshStandardMaterial color="#64748b" metalness={0.75} roughness={0.3} />
          </mesh>
        ))}

        {/* Shaft Coupling Guard (Glows Red when bracket deflection misaligns coupling!) */}
        <mesh position={[0.02, 0.24, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.085, 0.085, 0.22, 16]} />
          <meshStandardMaterial
            color={isFailed ? '#ef4444' : '#22c55e'}
            emissive={isFailed ? '#ef4444' : '#22c55e'}
            emissiveIntensity={isFailed ? 0.95 : 0.3}
            metalness={0.4}
            roughness={0.35}
          />
        </mesh>

        {/* Cooling-Water Centrifugal Pump Volute over Load Patch */}
        <mesh position={[0.25, 0.25, 0]} rotation={[0, Math.PI / 2, 0]} castShadow>
          <cylinderGeometry args={[0.21, 0.21, 0.16, 24]} />
          <meshStandardMaterial
            color="#0f766e"
            metalness={0.55}
            roughness={0.4}
            transparent
            opacity={0.82}
          />
        </mesh>
        {/* Pump Discharge Flange (Top) */}
        <mesh position={[0.25, 0.49, 0]}>
          <cylinderGeometry args={[0.065, 0.065, 0.16, 16]} />
          <meshStandardMaterial color="#14b8a6" metalness={0.6} roughness={0.35} transparent opacity={0.85} />
        </mesh>
        <mesh position={[0.25, 0.57, 0]}>
          <cylinderGeometry args={[0.105, 0.105, 0.03, 16]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.75} roughness={0.3} />
        </mesh>
        {/* Pump Suction Nozzle (Front) */}
        <mesh position={[0.4, 0.25, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.075, 0.075, 0.14, 16]} />
          <meshStandardMaterial color="#14b8a6" metalness={0.6} roughness={0.35} transparent opacity={0.85} />
        </mesh>
      </group>

      {/* DOWNWARD LOAD VECTORS OVER 50x120MM LOAD PATCH */}
      {params.loadN > 0 && (
        <group ref={arrowsGroupRef} position={[1.75, 1.54, 0]}>
          {[-0.36, 0, 0.36].map((zPos, i) => (
            <group key={i} position={[0, 0.56 + 0.12 * arrowScale, zPos]}>
              <mesh position={[0, 0.15 * arrowScale, 0]}>
                <cylinderGeometry args={[0.016, 0.016, 0.28 * arrowScale, 10]} />
                <meshStandardMaterial
                  color="#ff6b1a"
                  emissive="#ff6b1a"
                  emissiveIntensity={0.7}
                />
              </mesh>
              <mesh position={[0, -0.02, 0]} rotation={[Math.PI, 0, 0]}>
                <coneGeometry args={[0.045, 0.1, 12]} />
                <meshStandardMaterial
                  color="#ff6b1a"
                  emissive="#ff6b1a"
                  emissiveIntensity={0.7}
                />
              </mesh>
            </group>
          ))}
          <Html position={[0, 0.85 + 0.2 * arrowScale, 0]} center distanceFactor={6}>
            <div className="pointer-events-none whitespace-nowrap rounded border border-safety-orange/70 bg-gunmetal-950/90 px-2 py-0.5 font-mono text-[11px] font-bold text-safety-orange shadow-lg">
              P = {params.loadN.toLocaleString()} N ↓
            </div>
          </Html>
        </group>
      )}
    </group>
  );
};

export const BracketSimulator3D: React.FC<BracketSimulator3DProps> = ({ params, result }) => {
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('iso');
  const [presetTrigger, setPresetTrigger] = useState(0);
  const [exaggeration, setExaggeration] = useState<number>(20);
  const [showStressContour, setShowStressContour] = useState<boolean>(true);
  const [showLabels, setShowLabels] = useState<boolean>(true);

  const selectPreset = (preset: CameraPreset) => {
    setCameraPreset(preset);
    setPresetTrigger((n) => n + 1);
  };

  return (
    <section className="relative flex h-full min-h-[500px] flex-col overflow-hidden rounded-xl border border-gunmetal-700 bg-gunmetal-900 shadow-panel">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gunmetal-700 bg-gunmetal-850/90 px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-safety-orange/15 text-safety-orange">
            <Box className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-100">
              3D Structural Bracket Simulator
            </h2>
            <p className="font-mono text-[11px] text-slate-400">
              200 × 150 × 120 mm Solid L-Bracket • t = {params.thicknessMm.toFixed(1)} mm • L_eff ={' '}
              {result.effectiveSpanMm} mm
            </p>
          </div>
        </div>

        {/* Camera Presets + Visual Mode Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center rounded-lg border border-gunmetal-700 bg-gunmetal-950 p-0.5">
            {(['iso', 'front', 'side', 'top'] as CameraPreset[]).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => selectPreset(preset)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  cameraPreset === preset
                    ? 'bg-safety-orange text-white shadow'
                    : 'text-slate-300 hover:bg-gunmetal-800 hover:text-white'
                }`}
              >
                {CAMERA_PRESETS[preset].label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowLabels((v) => !v)}
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
              showLabels
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                : 'border-gunmetal-700 bg-gunmetal-950 text-slate-300 hover:text-white'
            }`}
            title="Toggle 3D Section Labels"
          >
            <Tag className="h-3.5 w-3.5" />
            {showLabels ? 'Labels ON' : 'Labels OFF'}
          </button>

          <button
            type="button"
            onClick={() => setShowStressContour((v) => !v)}
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
              showStressContour
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                : 'border-gunmetal-700 bg-gunmetal-950 text-slate-300 hover:text-white'
            }`}
            title="Toggle Von Mises Stress Contour vs CAD Material"
          >
            <Layers className="h-3.5 w-3.5" />
            {showStressContour ? 'FEA Contour' : 'CAD Solid'}
          </button>

          <div className="flex items-center rounded-lg border border-gunmetal-700 bg-gunmetal-950 p-0.5">
            <span className="px-1.5 text-[10px] font-medium uppercase text-slate-400">
              <Maximize2 className="inline h-3 w-3" />
            </span>
            {[1, 10, 20, 40].map((scale) => (
              <button
                key={scale}
                type="button"
                onClick={() => setExaggeration(scale)}
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition ${
                  exaggeration === scale
                    ? 'bg-gunmetal-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title={`Visual deformation exaggeration: ${scale}x`}
              >
                {scale}×
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 3D Canvas Viewport */}
      <div className="relative flex-1 bg-gradient-to-b from-gunmetal-950 via-[#0e141d] to-gunmetal-900">
        <Canvas
          shadows
          dpr={[1, 2]}
          camera={{ position: CAMERA_PRESETS.iso.position, fov: 40, near: 0.05, far: 50 }}
        >
          <color attach="background" args={['#0b0f14']} />
          <fog attach="fog" args={['#0b0f14', 6, 15]} />

          <ambientLight intensity={0.55} />
          <directionalLight
            position={[4, 6, 4]}
            intensity={1.55}
            castShadow
            shadow-mapSize={[1024, 1024]}
          />
          <directionalLight position={[-3, 2, -3]} intensity={0.55} color="#7dd3fc" />
          <pointLight position={[1.8, 1.9, 1.5]} intensity={0.7} color="#ff8a4c" />

          <BracketAssembly
            params={params}
            result={result}
            exaggeration={exaggeration}
            showStressContour={showStressContour}
            showLabels={showLabels}
          />

          <Grid
            position={[1.0, -0.2, 0]}
            args={[10, 10]}
            cellSize={0.2}
            cellThickness={0.5}
            cellColor="#1e2736"
            sectionSize={1.0}
            sectionThickness={1.0}
            sectionColor="#2b3648"
            fadeDistance={8}
          />
          <ContactShadows
            position={[1.0, -0.19, 0]}
            opacity={0.45}
            scale={6}
            blur={2.2}
            far={3}
          />

          <CameraRig preset={cameraPreset} trigger={presetTrigger} />
        </Canvas>

        {/* Bottom-Left Legend Overlay */}
        <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-2 rounded-lg border border-gunmetal-700/80 bg-gunmetal-950/85 px-3 py-1.5 backdrop-blur-sm">
          <span className="flex items-center gap-1.5 text-[11px] text-slate-300">
            <span className="h-2.5 w-2.5 rounded-sm bg-pressure-red shadow-[0_0_8px_#ef4444]" />
            Fixed Face (Rear)
          </span>
          <span className="flex items-center gap-1.5 text-[11px] text-slate-300">
            <span className="h-2.5 w-2.5 rounded-sm bg-safety-orange shadow-[0_0_8px_#ff6b1a]" />
            Load Patch (Last 50×120 mm)
          </span>
          <span className="flex items-center gap-1.5 text-[11px] text-slate-300">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                result.isNominal ? 'bg-nominal-green' : 'bg-pressure-red animate-pulse'
              }`}
            />
            Pump Coupling
          </span>
        </div>

        {/* Bottom-Right Live Deflection & Contour Scale HUD */}
        <div className="pointer-events-none absolute bottom-3 right-3 flex flex-col items-end gap-1.5">
          {showStressContour && (
            <div className="flex items-center gap-2 rounded-lg border border-gunmetal-700/80 bg-gunmetal-950/85 px-2.5 py-1 backdrop-blur-sm">
              <span className="font-mono text-[10px] text-slate-400">0 MPa</span>
              <div
                className="h-2 w-24 rounded-full"
                style={{
                  background:
                    'linear-gradient(90deg, #2563eb 0%, #10b981 35%, #f59e0b 70%, #ef4444 100%)',
                }}
              />
              <span className="font-mono text-[10px] text-slate-200">
                {result.vonMisesStressMPa.toFixed(1)} MPa
              </span>
            </div>
          )}

          <div
            className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 font-mono text-xs backdrop-blur-sm ${
              result.isDeflectionPass
                ? 'border-nominal-green/40 bg-gunmetal-950/85 text-nominal-green'
                : 'border-pressure-red/60 bg-pressure-red/15 text-red-300'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>
              Tip δ = {result.tipDeflectionMm.toFixed(3)} mm ({exaggeration}× visual)
            </span>
          </div>
        </div>

        {/* Top-Left Orbit Hint */}
        <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5 rounded-md border border-gunmetal-700/60 bg-gunmetal-950/70 px-2 py-1 text-[10px] text-slate-400">
          <RotateCcw className="h-3 w-3" />
          Drag to orbit • Scroll to zoom • Right-drag to pan
        </div>
      </div>
    </section>
  );
};
