import { AnalyticalResult, MaterialId, MaterialSpec, SimulationParams } from './types';

export const BRACKET_LENGTH_MM = 200;
export const BRACKET_HEIGHT_MM = 150;
export const BRACKET_WIDTH_MM = 120; // b = 120 mm
export const LOAD_PATCH_LENGTH_MM = 50; // Last 50x120 mm
export const BASE_EFFECTIVE_SPAN_MM = BRACKET_LENGTH_MM - LOAD_PATCH_LENGTH_MM / 2; // 175 mm to load centroid
export const GUSSET_SPAN_REDUCTION_MM = 60; // Gusset shortens effective span L by 60 mm
export const MAX_ALLOWABLE_DEFLECTION_MM = 1.0;
export const MIN_REQUIRED_FOS = 2.0;
export const NOMINAL_AIR_PRESSURE_BAR = 30;

export const PROJECT_INFO = {
  course: 'DME49A — Diploma in Marine Engineering',
  group: 'Group 03',
  title:
    'Finite Element Analysis of an Engine-Room Air Compressor Cooling-Water Pump Mounting Bracket',
  equipment: 'Engine-room air compressor cooling-water pump',
  nominalLoadN: 1000,
  units: 'mm / N / MPa',
  team: [
    { id: 'S1' as const, name: 'Andrian Malsvinson Anak Isa' },
    { id: 'S2' as const, name: 'Arqum Bin Farid' },
    { id: 'S3' as const, name: 'Azril Aidan Bin Ahmad Asraf' },
  ],
};

export const MATERIALS: Record<MaterialId, MaterialSpec> = {
  'structural-steel': {
    id: 'structural-steel',
    name: 'Structural Steel',
    grade: 'ASTM A36 / Marine S275',
    youngsModulusMPa: 200000,
    yieldStrengthMPa: 250,
    poissonsRatio: 0.3,
    densityKgM3: 7850,
    colorHex: '#64748b',
    metalness: 0.72,
    roughness: 0.34,
  },
  'stainless-316': {
    id: 'stainless-316',
    name: 'Stainless 316',
    grade: 'AISI 316L Marine Grade',
    youngsModulusMPa: 193000,
    yieldStrengthMPa: 205,
    poissonsRatio: 0.3,
    densityKgM3: 8000,
    colorHex: '#94a3b8',
    metalness: 0.85,
    roughness: 0.22,
  },
  'aluminium-5083': {
    id: 'aluminium-5083',
    name: 'Aluminium 5083',
    grade: 'EN AW-5083 H116 Marine Alloy',
    youngsModulusMPa: 70300,
    yieldStrengthMPa: 215,
    poissonsRatio: 0.33,
    densityKgM3: 2660,
    colorHex: '#cbd5e1',
    metalness: 0.78,
    roughness: 0.28,
  },
};

export const DEFAULT_SIMULATION_PARAMS: SimulationParams = {
  loadN: 1000,
  thicknessMm: 10,
  materialId: 'structural-steel',
  gussetEnabled: false,
};

/**
 * Computes closed-form cantilever beam structural metrics for the L-bracket
 * and derives the engine-room starting air compressor consequence state.
 */
export function calculateBracketMechanics(params: SimulationParams): AnalyticalResult {
  const material = MATERIALS[params.materialId];
  const P = Math.max(0, params.loadN);
  const t = Math.max(1, params.thicknessMm);
  const b = BRACKET_WIDTH_MM;

  const effectiveSpanMm = params.gussetEnabled
    ? BASE_EFFECTIVE_SPAN_MM - GUSSET_SPAN_REDUCTION_MM
    : BASE_EFFECTIVE_SPAN_MM;

  // Root bending moment: M = P * L (N·mm)
  const bendingMomentNmm = P * effectiveSpanMm;

  // Second moment of area: I = b * t^3 / 12 (mm^4)
  const secondMomentOfAreaMm4 = (b * Math.pow(t, 3)) / 12;

  // Bending stress: sigma_bend = M * (t / 2) / I (MPa)
  const bendingStressMPa = (bendingMomentNmm * (t / 2)) / secondMomentOfAreaMm4;

  // Transverse shear stress (rectangular max): tau = 1.5 * P / (b * t) (MPa)
  const shearStressMPa = (1.5 * P) / (b * t);

  // Von Mises equivalent stress estimate: sigma_vm = sqrt(sigma_bend^2 + 3 * tau^2) (MPa)
  const vonMisesStressMPa = Math.sqrt(
    bendingStressMPa * bendingStressMPa + 3 * shearStressMPa * shearStressMPa
  );

  // Tip deflection: delta = P * L^3 / (3 * E * I) (mm)
  const tipDeflectionMm =
    (P * Math.pow(effectiveSpanMm, 3)) /
    (3 * material.youngsModulusMPa * secondMomentOfAreaMm4);

  // Factor of safety: FoS = sigma_y / sigma_vm
  const factorOfSafety =
    vonMisesStressMPa > 1e-9 ? material.yieldStrengthMPa / vonMisesStressMPa : Infinity;

  const isDeflectionPass = tipDeflectionMm <= MAX_ALLOWABLE_DEFLECTION_MM;
  const isFosPass = factorOfSafety >= MIN_REQUIRED_FOS;
  const isNominal = isDeflectionPass && isFosPass;

  let failureCause: AnalyticalResult['failureCause'] = 'NONE';
  if (!isDeflectionPass && !isFosPass) {
    failureCause = 'BOTH';
  } else if (!isDeflectionPass) {
    failureCause = 'DEFLECTION';
  } else if (!isFosPass) {
    failureCause = 'STRESS';
  }

  const compressorStatus = isNominal ? 'RUNNING' : 'TRIPPED';
  const pressureBar = isNominal ? NOMINAL_AIR_PRESSURE_BAR : 0;
  const telemetryMessage = isNominal
    ? 'System nominal. Main engine can manoeuvre.'
    : 'CRITICAL FAILURE: Bracket deflection misaligned the pump coupling. Cooling lost. Compressor tripped. Starting air depleted. Engine cannot manoeuvre.';

  return {
    effectiveSpanMm,
    widthMm: b,
    bendingMomentNmm,
    secondMomentOfAreaMm4,
    bendingStressMPa,
    shearStressMPa,
    vonMisesStressMPa,
    tipDeflectionMm,
    factorOfSafety,
    isDeflectionPass,
    isFosPass,
    isNominal,
    compressorStatus,
    pressureBar,
    telemetryMessage,
    failureCause,
  };
}

/**
 * Computes actionable engineering recovery instructions for the current failing state.
 */
export function getRecoveryInstructions(
  params: SimulationParams,
  result: AnalyticalResult
): { spokenInstruction: string; bulletSteps: string[] } {
  if (result.isNominal) {
    return {
      spokenInstruction: 'System nominal. Main engine can manoeuvre.',
      bulletSteps: ['All structural and pneumatic limits satisfied.'],
    };
  }

  const steps: string[] = [];

  // Check if enabling gusset alone fixes it
  if (!params.gussetEnabled) {
    const withGusset = calculateBracketMechanics({ ...params, gussetEnabled: true });
    if (withGusset.isNominal) {
      steps.push(
        `Enable the Triangular Gusset (−60 mm span → δ = ${withGusset.tipDeflectionMm.toFixed(2)} mm, FoS = ${withGusset.factorOfSafety.toFixed(2)}).`
      );
    } else {
      steps.push('Enable the Triangular Gusset to shorten the bending span by 60 mm.');
    }
  }

  // Check minimum plate thickness (up to 20 mm) that recovers nominal state
  let safeThickness: number | null = null;
  for (let t = Math.ceil(params.thicknessMm * 2) / 2; t <= 20; t += 0.5) {
    const candidate = calculateBracketMechanics({ ...params, thicknessMm: t });
    if (candidate.isNominal) {
      safeThickness = t;
      break;
    }
  }
  if (safeThickness !== null) {
    steps.push(`Increase plate thickness t to at least ${safeThickness.toFixed(1)} mm.`);
  } else if (params.thicknessMm < 20) {
    steps.push('Increase plate thickness t toward 20.0 mm.');
  }

  // Check maximum safe load for current geometry/material
  let maxSafeLoad = 0;
  for (let load = params.loadN; load >= 0; load -= 25) {
    const candidate = calculateBracketMechanics({ ...params, loadN: load });
    if (candidate.isNominal) {
      maxSafeLoad = load;
      break;
    }
  }
  steps.push(`Reduce downward load P to ${maxSafeLoad.toLocaleString()} N or below.`);

  if (params.materialId === 'aluminium-5083') {
    const asSteel = calculateBracketMechanics({ ...params, materialId: 'structural-steel' });
    if (asSteel.isNominal) {
      steps.push('Switch material to Structural Steel (E = 200 GPa) for higher stiffness.');
    }
  }

  const issueText =
    result.failureCause === 'BOTH'
      ? 'Bracket deflection exceeds 1 millimeter and factor of safety is below 2.0.'
      : result.failureCause === 'DEFLECTION'
        ? 'Bracket deflection exceeds 1 millimeter, misaligning the cooling pump coupling.'
        : 'Factor of safety has dropped below 2.0 under excessive stress.';

  const actionText = !params.gussetEnabled
    ? 'Enable the gusset stiffener, increase plate thickness, or reduce the load immediately!'
    : safeThickness !== null
      ? `Increase plate thickness to ${safeThickness.toFixed(1)} millimeters or reduce load to ${maxSafeLoad} Newtons immediately!`
      : `Reduce load below ${maxSafeLoad} Newtons immediately!`;

  return {
    spokenInstruction: `Danger! Danger! Critical failure! ${issueText} Cooling lost and air compressor tripped. ${actionText}`,
    bulletSteps: steps,
  };
}
