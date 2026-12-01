export type MaterialId = 'structural-steel' | 'stainless-316' | 'aluminium-5083';

export interface MaterialSpec {
  id: MaterialId;
  name: string;
  grade: string;
  youngsModulusMPa: number; // E (MPa)
  yieldStrengthMPa: number; // sigma_y (MPa)
  poissonsRatio: number;
  densityKgM3: number;
  colorHex: string;
  metalness: number;
  roughness: number;
}

export interface SimulationParams {
  loadN: number; // P (0 - 3000 N, default 1000 N)
  thicknessMm: number; // t (5 - 20 mm, default 10 mm)
  materialId: MaterialId;
  gussetEnabled: boolean;
}

export interface AnalyticalResult {
  effectiveSpanMm: number; // L (mm)
  widthMm: number; // b = 120 mm
  bendingMomentNmm: number; // M = P * L (N·mm)
  secondMomentOfAreaMm4: number; // I = b * t^3 / 12 (mm^4)
  bendingStressMPa: number; // sigma_bend (MPa)
  shearStressMPa: number; // tau (MPa)
  vonMisesStressMPa: number; // sigma_vm (MPa)
  tipDeflectionMm: number; // delta (mm)
  factorOfSafety: number; // FoS = sigma_y / sigma_vm
  isDeflectionPass: boolean; // delta <= 1.0 mm
  isFosPass: boolean; // FoS >= 2.0
  isNominal: boolean;
  compressorStatus: 'RUNNING' | 'TRIPPED';
  pressureBar: number; // 30 or 0 bar
  telemetryMessage: string;
  failureCause: 'NONE' | 'DEFLECTION' | 'STRESS' | 'BOTH';
}

export type CameraPreset = 'iso' | 'front' | 'side' | 'top';

export interface MeshRow {
  id: 'coarse' | 'medium' | 'fine';
  label: string;
  elementSizeMm: string;
  elementsCount: string;
  maxStressMPa: string;
  maxDeflectionMm: string;
}

export interface ReactionCheckData {
  ansysVerticalReactionN: string;
  notes: string;
}

export interface GussetComparisonData {
  baselineStressMPa: string;
  baselineDeflectionMm: string;
  gussetStressMPa: string;
  gussetDeflectionMm: string;
  designNotes: string;
}

export interface MemberContribution {
  id: 'S1' | 'S2' | 'S3';
  name: string;
  role: string;
  tasks: string;
  percentage: string;
  reflection: string;
}

export interface AiLogEntry {
  id: string;
  date: string;
  tool: string;
  purpose: string;
  verification: string;
}
