import React from 'react';
import {
  Calculator,
  Check,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Triangle,
  X,
} from 'lucide-react';
import {
  DEFAULT_SIMULATION_PARAMS,
  MATERIALS,
  MAX_ALLOWABLE_DEFLECTION_MM,
  MIN_REQUIRED_FOS,
} from '../analytical';
import { AnalyticalResult, MaterialId, SimulationParams } from '../types';

interface StructuralControlsProps {
  params: SimulationParams;
  result: AnalyticalResult;
  onChange: (next: SimulationParams) => void;
}

export const StructuralControls: React.FC<StructuralControlsProps> = ({
  params,
  result,
  onChange,
}) => {
  const mat = MATERIALS[params.materialId];

  const handleReset = () => {
    onChange(DEFAULT_SIMULATION_PARAMS);
  };

  return (
    <aside className="flex h-full flex-col gap-3 rounded-xl border border-gunmetal-700 bg-gunmetal-900 p-4 shadow-panel">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-gunmetal-700 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-safety-orange/15 text-safety-orange">
            <Sliders className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-100">
              Structural Controls
            </h2>
            <p className="text-[11px] text-slate-400">Parameters & Math Engine</p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="flex items-center gap-1 rounded-md border border-gunmetal-700 bg-gunmetal-950 px-2 py-1 text-[11px] font-medium text-slate-300 transition hover:border-safety-orange/60 hover:text-white"
          title="Reset to 1,000 N, 10 mm, Structural Steel, Gusset OFF"
        >
          <RotateCcw className="h-3 w-3" />
          Reset
        </button>
      </div>

      {/* 1. Load P Slider */}
      <div className="rounded-xl border border-gunmetal-700 bg-gunmetal-950/70 p-3">
        <div className="mb-1.5 flex items-center justify-between">
          <label htmlFor="load-slider" className="text-xs font-semibold text-slate-200">
            Downward Load <span className="font-mono text-safety-orange">P</span>
          </label>
          <span className="rounded bg-gunmetal-800 px-2 py-0.5 font-mono text-xs font-bold text-safety-orange">
            {params.loadN.toLocaleString()} N
          </span>
        </div>
        <input
          id="load-slider"
          type="range"
          min={0}
          max={3000}
          step={25}
          value={params.loadN}
          onChange={(e) => onChange({ ...params, loadN: Number(e.target.value) })}
          className="industrial-slider"
        />
        <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-500">
          <span>0 N</span>
          <span className="text-slate-400">Nominal: 1,000 N</span>
          <span>3,000 N</span>
        </div>
      </div>

      {/* 2. Plate Thickness t Slider */}
      <div className="rounded-xl border border-gunmetal-700 bg-gunmetal-950/70 p-3">
        <div className="mb-1.5 flex items-center justify-between">
          <label htmlFor="thickness-slider" className="text-xs font-semibold text-slate-200">
            Plate Thickness <span className="font-mono text-safety-orange">t</span>
          </label>
          <span className="rounded bg-gunmetal-800 px-2 py-0.5 font-mono text-xs font-bold text-sky-300">
            {params.thicknessMm.toFixed(1)} mm
          </span>
        </div>
        <input
          id="thickness-slider"
          type="range"
          min={5}
          max={20}
          step={0.5}
          value={params.thicknessMm}
          onChange={(e) => onChange({ ...params, thicknessMm: Number(e.target.value) })}
          className="industrial-slider"
        />
        <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-500">
          <span>5.0 mm</span>
          <span className="text-slate-400">Default: 10.0 mm</span>
          <span>20.0 mm</span>
        </div>
      </div>

      {/* 3. Material Dropdown */}
      <div className="rounded-xl border border-gunmetal-700 bg-gunmetal-950/70 p-3">
        <label
          htmlFor="material-select"
          className="mb-1.5 block text-xs font-semibold text-slate-200"
        >
          Bracket Material
        </label>
        <select
          id="material-select"
          value={params.materialId}
          onChange={(e) => onChange({ ...params, materialId: e.target.value as MaterialId })}
          className="w-full rounded-lg border border-gunmetal-600 bg-gunmetal-850 px-2.5 py-2 text-xs font-semibold text-slate-100 outline-none focus:border-safety-orange"
        >
          {Object.values(MATERIALS).map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} ({m.grade})
            </option>
          ))}
        </select>
        <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-[10px] text-slate-400">
          <div className="rounded bg-gunmetal-900 px-2 py-1">
            E = <span className="text-slate-200">{(mat.youngsModulusMPa / 1000).toFixed(1)} GPa</span>
          </div>
          <div className="rounded bg-gunmetal-900 px-2 py-1">
            σy = <span className="text-slate-200">{mat.yieldStrengthMPa} MPa</span>
          </div>
        </div>
      </div>

      {/* 4. Gusset Toggle */}
      <button
        type="button"
        onClick={() => onChange({ ...params, gussetEnabled: !params.gussetEnabled })}
        className={`flex items-center justify-between rounded-xl border p-3 text-left transition ${
          params.gussetEnabled
            ? 'border-nominal-green/60 bg-nominal-green/10'
            : 'border-gunmetal-700 bg-gunmetal-950/70 hover:border-gunmetal-600'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <div
            className={`flex h-8 w-8 items-center justify-center rounded-lg ${
              params.gussetEnabled
                ? 'bg-nominal-green/20 text-nominal-green'
                : 'bg-gunmetal-800 text-slate-400'
            }`}
          >
            <Triangle className="h-4 w-4" />
          </div>
          <div>
            <div className="text-xs font-bold text-slate-100">Triangular Stiffener Gusset</div>
            <div className="font-mono text-[10px] text-slate-400">
              {params.gussetEnabled
                ? 'Active: Span L shortened −60 mm (115 mm)'
                : 'Inactive: Full cantilever span L = 175 mm'}
            </div>
          </div>
        </div>

        <span
          className={`rounded-md px-2 py-1 font-mono text-[10px] font-bold uppercase ${
            params.gussetEnabled
              ? 'bg-nominal-green text-gunmetal-950'
              : 'bg-gunmetal-800 text-slate-400'
          }`}
        >
          {params.gussetEnabled ? 'ON' : 'OFF'}
        </span>
      </button>

      {/* Live Analytical Math Engine Readout */}
      <div className="flex-1 rounded-xl border border-gunmetal-700 bg-gunmetal-950/80 p-3">
        <div className="mb-2 flex items-center justify-between border-b border-gunmetal-800 pb-1.5">
          <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-200">
            <Calculator className="h-3.5 w-3.5 text-safety-orange" />
            Live Analytical Engine
          </span>
          <span className="font-mono text-[10px] text-slate-500">b = {result.widthMm} mm</span>
        </div>

        <div className="space-y-1.5 font-mono text-[11px]">
          <div className="flex items-center justify-between py-0.5">
            <span className="text-slate-400">Root Moment (M = P·L)</span>
            <span className="font-semibold text-slate-200">
              {result.bendingMomentNmm.toLocaleString(undefined, { maximumFractionDigits: 0 })} N·mm
            </span>
          </div>

          <div className="flex items-center justify-between py-0.5">
            <span className="text-slate-400">2nd Moment (I = b·t³/12)</span>
            <span className="font-semibold text-slate-200">
              {result.secondMomentOfAreaMm4.toLocaleString(undefined, { maximumFractionDigits: 0 })}{' '}
              mm⁴
            </span>
          </div>

          <div className="flex items-center justify-between py-0.5">
            <span className="text-slate-400">Bending Stress (σ_bend)</span>
            <span className="font-semibold text-slate-200">
              {result.bendingStressMPa.toFixed(2)} MPa
            </span>
          </div>

          <div className="flex items-center justify-between py-0.5">
            <span className="text-slate-400">Shear Stress (τ)</span>
            <span className="font-semibold text-slate-200">
              {result.shearStressMPa.toFixed(2)} MPa
            </span>
          </div>

          <div className="flex items-center justify-between border-t border-gunmetal-800 pt-1.5">
            <span className="font-semibold text-slate-300">Von Mises (σ_vm)</span>
            <span className="font-bold text-amber-300">
              {result.vonMisesStressMPa.toFixed(2)} MPa
            </span>
          </div>

          {/* Primary Limit State 1: Tip Deflection */}
          <div
            className={`mt-1 flex items-center justify-between rounded-lg border px-2.5 py-1.5 ${
              result.isDeflectionPass
                ? 'border-nominal-green/35 bg-nominal-green/10 text-nominal-green'
                : 'border-pressure-red/50 bg-pressure-red/15 text-red-300'
            }`}
          >
            <div>
              <div className="text-[10px] uppercase opacity-80">Tip Deflection (δ)</div>
              <div className="text-xs font-bold">{result.tipDeflectionMm.toFixed(3)} mm</div>
            </div>
            <div className="flex items-center gap-1 text-[10px] font-bold">
              {result.isDeflectionPass ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
              ≤ {MAX_ALLOWABLE_DEFLECTION_MM.toFixed(1)} mm
            </div>
          </div>

          {/* Primary Limit State 2: Factor of Safety */}
          <div
            className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 ${
              result.isFosPass
                ? 'border-nominal-green/35 bg-nominal-green/10 text-nominal-green'
                : 'border-pressure-red/50 bg-pressure-red/15 text-red-300'
            }`}
          >
            <div>
              <div className="text-[10px] uppercase opacity-80">Factor of Safety (FoS)</div>
              <div className="text-xs font-bold flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5" />
                {Number.isFinite(result.factorOfSafety)
                  ? result.factorOfSafety.toFixed(2)
                  : '∞'}
              </div>
            </div>
            <div className="flex items-center gap-1 text-[10px] font-bold">
              {result.isFosPass ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
              ≥ {MIN_REQUIRED_FOS.toFixed(1)}
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
};
