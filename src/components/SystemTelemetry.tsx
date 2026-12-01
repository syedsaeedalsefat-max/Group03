import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Anchor,
  CheckCircle2,
  Droplets,
  Gauge,
  ShieldAlert,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AnalyticalResult, SimulationParams } from '../types';
import { getRecoveryInstructions } from '../analytical';

interface SystemTelemetryProps {
  params: SimulationParams;
  result: AnalyticalResult;
}

interface TelemetryPoint {
  sample: string;
  pressureBar: number;
  coolingPct: number;
}

/**
 * Industrial SVG Starting Air Receiver Dial Gauge (0 - 40 bar)
 */
const AirReceiverGauge: React.FC<{ pressureBar: number; isNominal: boolean }> = ({
  pressureBar,
  isNominal,
}) => {
  const maxBar = 40;
  const clamped = Math.max(0, Math.min(maxBar, pressureBar));
  // Sweep from -135 deg to +135 deg (270 degree arc)
  const angleDeg = -135 + (clamped / maxBar) * 270;

  const polarToCartesian = (cx: number, cy: number, r: number, deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad),
    };
  };

  const describeArc = (cx: number, cy: number, r: number, startAngle: number, endAngle: number) => {
    const start = polarToCartesian(cx, cy, r, endAngle);
    const end = polarToCartesian(cx, cy, r, startAngle);
    const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
    return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x} ${end.y}`;
  };

  const ticks = [0, 10, 20, 30, 40];

  return (
    <div className="relative flex flex-col items-center justify-center rounded-xl border border-gunmetal-700 bg-gunmetal-950/80 p-3">
      <div className="mb-1 flex w-full items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        <span className="flex items-center gap-1.5">
          <Gauge className="h-3.5 w-3.5 text-safety-orange" />
          Starting Air Receiver
        </span>
        <span className="font-mono text-[10px] text-slate-500">0–40 BAR</span>
      </div>

      <svg viewBox="0 0 200 150" className="w-full max-w-[220px]">
        {/* Background Track */}
        <path
          d={describeArc(100, 95, 68, -135, 135)}
          fill="none"
          stroke="#1e2736"
          strokeWidth="12"
          strokeLinecap="round"
        />
        {/* Danger Zone (0 - 15 bar => -135 to -33.75 deg) */}
        <path
          d={describeArc(100, 95, 68, -135, -33.75)}
          fill="none"
          stroke="#ef4444"
          strokeWidth="6"
          strokeOpacity="0.65"
        />
        {/* Caution Zone (15 - 24 bar => -33.75 to 27 deg) */}
        <path
          d={describeArc(100, 95, 68, -33.75, 27)}
          fill="none"
          stroke="#f59e0b"
          strokeWidth="6"
          strokeOpacity="0.55"
        />
        {/* Operating Zone (24 - 40 bar => 27 to 135 deg) */}
        <path
          d={describeArc(100, 95, 68, 27, 135)}
          fill="none"
          stroke="#22c55e"
          strokeWidth="6"
          strokeOpacity="0.7"
        />

        {/* Scale Ticks & Labels */}
        {ticks.map((val) => {
          const deg = -135 + (val / maxBar) * 270;
          const pOuter = polarToCartesian(100, 95, 58, deg);
          const pInner = polarToCartesian(100, 95, 50, deg);
          const pLabel = polarToCartesian(100, 95, 39, deg);
          return (
            <g key={val}>
              <line
                x1={pOuter.x}
                y1={pOuter.y}
                x2={pInner.x}
                y2={pInner.y}
                stroke="#94a3b8"
                strokeWidth="2"
              />
              <text
                x={pLabel.x}
                y={pLabel.y + 3}
                textAnchor="middle"
                className="fill-slate-400 font-mono text-[9px] font-semibold"
              >
                {val}
              </text>
            </g>
          );
        })}

        {/* Animated Needle */}
        <g
          style={{
            transform: `rotate(${angleDeg}deg)`,
            transformOrigin: '100px 95px',
            transition: 'transform 550ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <polygon points="97,95 103,95 100,32" fill={isNominal ? '#22c55e' : '#ef4444'} />
          <circle cx="100" cy="95" r="7" fill="#334155" stroke="#cbd5e1" strokeWidth="2" />
        </g>

        {/* Digital Pressure Readout */}
        <rect
          x="56"
          y="112"
          width="88"
          height="26"
          rx="5"
          fill="#0b0f14"
          stroke={isNominal ? '#22c55e' : '#ef4444'}
          strokeWidth="1.2"
        />
        <text
          x="100"
          y="129"
          textAnchor="middle"
          className={`font-mono text-[13px] font-bold ${
            isNominal ? 'fill-nominal-green' : 'fill-pressure-red'
          }`}
        >
          {pressureBar.toFixed(1)} bar
        </text>
      </svg>
    </div>
  );
};

export const SystemTelemetry: React.FC<SystemTelemetryProps> = ({ params, result }) => {
  const recovery = getRecoveryInstructions(params, result);
  const [history, setHistory] = useState<TelemetryPoint[]>(() =>
    Array.from({ length: 12 }, (_, idx) => ({
      sample: `T-${11 - idx}`,
      pressureBar: result.pressureBar,
      coolingPct: result.isNominal ? 100 : 0,
    }))
  );

  // Append telemetry sample whenever compressor state changes or every 2.5s
  useEffect(() => {
    const pushPoint = () => {
      setHistory((prev) => {
        const now = new Date();
        const label = `${now.getMinutes().toString().padStart(2, '0')}:${now
          .getSeconds()
          .toString()
          .padStart(2, '0')}`;
        const next: TelemetryPoint = {
          sample: label,
          pressureBar: result.pressureBar,
          coolingPct: result.isNominal ? 100 : 0,
        };
        return [...prev.slice(-11), next];
      });
    };

    pushPoint();
    const timer = window.setInterval(pushPoint, 2500);
    return () => window.clearInterval(timer);
  }, [result.pressureBar, result.isNominal]);

  return (
    <aside className="flex h-full flex-col gap-3 rounded-xl border border-gunmetal-700 bg-gunmetal-900 p-4 shadow-panel">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-gunmetal-700 pb-2.5">
        <div className="flex items-center gap-2">
          <div
            className={`flex h-7 w-7 items-center justify-center rounded-md ${
              result.isNominal
                ? 'bg-nominal-green/15 text-nominal-green'
                : 'bg-pressure-red/20 text-pressure-red'
            }`}
          >
            <Activity className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-100">
              System Telemetry
            </h2>
            <p className="text-[11px] text-slate-400">Real-World Consequence Engine</p>
          </div>
        </div>

        <span
          className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
            result.isNominal
              ? 'border border-nominal-green/40 bg-nominal-green/10 text-nominal-green'
              : 'border border-pressure-red/60 bg-pressure-red/20 text-red-300'
          }`}
        >
          {result.isNominal ? 'SAFE' : 'ALARM'}
        </span>
      </div>

      {/* Compressor Status Indicator */}
      <div
        className={`flex items-center justify-between rounded-xl border p-3 transition-colors ${
          result.isNominal
            ? 'border-nominal-green/40 bg-nominal-green/10'
            : 'animate-trip-flash border-pressure-red bg-pressure-red/15'
        }`}
      >
        <div>
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Air Compressor Status
          </span>
          <span
            className={`font-mono text-lg font-extrabold tracking-wide ${
              result.isNominal ? 'text-nominal-green' : 'text-pressure-red'
            }`}
          >
            {result.compressorStatus}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`h-3.5 w-3.5 rounded-full ${
              result.isNominal
                ? 'bg-nominal-green shadow-[0_0_12px_#22c55e]'
                : 'bg-pressure-red shadow-[0_0_14px_#ef4444]'
            }`}
          />
          {result.isNominal ? (
            <CheckCircle2 className="h-6 w-6 text-nominal-green" />
          ) : (
            <AlertOctagon className="h-6 w-6 text-pressure-red" />
          )}
        </div>
      </div>

      {/* Starting Air Receiver Pressure Gauge */}
      <AirReceiverGauge pressureBar={result.pressureBar} isNominal={result.isNominal} />

      {/* Consequence Engine Message Box */}
      <div
        className={`rounded-xl border p-3 ${
          result.isNominal
            ? 'border-nominal-green/30 bg-gunmetal-950/70 text-emerald-200'
            : 'border-pressure-red/70 bg-pressure-red/10 text-red-200'
        }`}
      >
        <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider">
          {result.isNominal ? (
            <>
              <Anchor className="h-3.5 w-3.5 text-nominal-green" />
              <span className="text-nominal-green">Bridge / ECR Propulsion Readiness</span>
            </>
          ) : (
            <>
              <ShieldAlert className="h-3.5 w-3.5 text-pressure-red" />
              <span className="text-pressure-red">Cascade Failure Interlock</span>
            </>
          )}
        </div>
        <p className="text-xs leading-relaxed font-medium">{result.telemetryMessage}</p>

        {!result.isNominal && (
          <div className="mt-2 space-y-1.5">
            <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
              {!result.isDeflectionPass && (
                <span className="rounded bg-pressure-red/25 px-1.5 py-0.5 text-red-200">
                  δ = {result.tipDeflectionMm.toFixed(3)} mm &gt; 1.00 mm
                </span>
              )}
              {!result.isFosPass && (
                <span className="rounded bg-pressure-red/25 px-1.5 py-0.5 text-red-200">
                  FoS = {result.factorOfSafety.toFixed(2)} &lt; 2.00
                </span>
              )}
            </div>
            <div className="rounded border border-amber-500/40 bg-gunmetal-950/80 p-2 text-[11px] text-amber-200">
              <div className="mb-1 font-bold uppercase tracking-wider text-safety-orange">
                Corrective Action Required:
              </div>
              <ul className="list-disc space-y-0.5 pl-4">
                {recovery.bulletSteps.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>

      {/* Subsystem Interlocks */}
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-lg border border-gunmetal-700 bg-gunmetal-950/70 p-2.5">
          <div className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
            <Droplets className="h-3 w-3 text-sky-400" />
            Cooling Loop
          </div>
          <div
            className={`mt-1 font-mono text-xs font-bold ${
              result.isNominal ? 'text-nominal-green' : 'text-pressure-red'
            }`}
          >
            {result.isNominal ? '100% FLOW' : '0% (LOST)'}
          </div>
        </div>

        <div className="rounded-lg border border-gunmetal-700 bg-gunmetal-950/70 p-2.5">
          <div className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
            <Anchor className="h-3 w-3 text-safety-orange" />
            Pump Coupling
          </div>
          <div
            className={`mt-1 font-mono text-xs font-bold ${
              result.isNominal ? 'text-nominal-green' : 'text-pressure-red'
            }`}
          >
            {result.isNominal ? 'ALIGNED' : 'MISALIGNED'}
          </div>
        </div>
      </div>

      {/* Recharts Live Receiver Pressure Strip Chart */}
      <div className="flex-1 min-h-[125px] rounded-xl border border-gunmetal-700 bg-gunmetal-950/70 p-2.5">
        <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          <span>Air Receiver Trend (bar)</span>
          <span className="font-mono text-slate-500">Min Safe: 20 bar</span>
        </div>
        <div className="h-[96px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={history} margin={{ top: 4, right: 6, left: -24, bottom: 0 }}>
              <defs>
                <linearGradient id="pressureGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="5%"
                    stopColor={result.isNominal ? '#22c55e' : '#ef4444'}
                    stopOpacity={0.45}
                  />
                  <stop
                    offset="95%"
                    stopColor={result.isNominal ? '#22c55e' : '#ef4444'}
                    stopOpacity={0.0}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e2736" />
              <XAxis dataKey="sample" tick={{ fill: '#64748b', fontSize: 9 }} tickLine={false} />
              <YAxis
                domain={[0, 35]}
                ticks={[0, 15, 30]}
                tick={{ fill: '#64748b', fontSize: 9 }}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0b0f14',
                  border: '1px solid #2b3648',
                  borderRadius: '6px',
                  fontSize: '11px',
                }}
              />
              <Area
                type="stepAfter"
                dataKey="pressureBar"
                name="Air Pressure (bar)"
                stroke={result.isNominal ? '#22c55e' : '#ef4444'}
                strokeWidth={2}
                fill="url(#pressureGrad)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </aside>
  );
};
