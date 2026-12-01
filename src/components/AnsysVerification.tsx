import React, { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  ClipboardList,
  Download,
  FileCheck2,
  GitCompare,
  Plus,
  Printer,
  Scale,
  Table2,
  Trash2,
  Users,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { calculateBracketMechanics, MATERIALS, PROJECT_INFO } from '../analytical';
import {
  AiLogEntry,
  AnalyticalResult,
  GussetComparisonData,
  MemberContribution,
  MeshRow,
  ReactionCheckData,
  SimulationParams,
} from '../types';

interface AnsysVerificationProps {
  params: SimulationParams;
  result: AnalyticalResult;
}

const STORAGE_KEYS = {
  mesh: 'dme49a_g03_mesh_rows',
  reaction: 'dme49a_g03_reaction_check',
  gusset: 'dme49a_g03_gusset_comparison',
  contributions: 'dme49a_g03_contributions',
  aiLog: 'dme49a_g03_ai_log',
};

const DEFAULT_MESH_ROWS: MeshRow[] = [
  {
    id: 'coarse',
    label: 'Coarse',
    elementSizeMm: '12',
    elementsCount: '1,240',
    maxStressMPa: '82.40',
    maxDeflectionMm: '0.845',
  },
  {
    id: 'medium',
    label: 'Medium',
    elementSizeMm: '6',
    elementsCount: '8,420',
    maxStressMPa: '86.90',
    maxDeflectionMm: '0.884',
  },
  {
    id: 'fine',
    label: 'Fine',
    elementSizeMm: '3',
    elementsCount: '54,180',
    maxStressMPa: '88.15',
    maxDeflectionMm: '0.892',
  },
];

const DEFAULT_REACTION: ReactionCheckData = {
  ansysVerticalReactionN: '999.85',
  notes:
    'Fixed support on entire 150x120mm rear face; vertical reaction balances 1,000 N downward load patch.',
};

const DEFAULT_GUSSET: GussetComparisonData = {
  baselineStressMPa: '88.15',
  baselineDeflectionMm: '0.892',
  gussetStressMPa: '56.80',
  gussetDeflectionMm: '0.248',
  designNotes:
    'Adding a 10mm triangular gusset plate beneath the horizontal arm reduces root bending span by 60mm and boosts FoS well above 2.0.',
};

const DEFAULT_CONTRIBUTIONS: MemberContribution[] = [
  {
    id: 'S1',
    name: 'Andrian Malsvinson Anak Isa',
    role: 'CAD Modelling & Ansys Meshing Lead',
    tasks: '3D L-bracket geometry, mesh convergence study (Coarse/Medium/Fine), fixed-face BC setup.',
    percentage: '34',
    reflection: '',
  },
  {
    id: 'S2',
    name: 'Arqum Bin Farid',
    role: 'Boundary Conditions, Reaction & Modified Design Lead',
    tasks: 'Load patch application (50x120mm), reaction force verification, gusset redesign FEA.',
    percentage: '33',
    reflection: '',
  },
  {
    id: 'S3',
    name: 'Azril Aidan Bin Ahmad Asraf',
    role: 'Analytical Verification & Technical Reporting Lead',
    tasks: 'Hand calculations (bending/shear/Von Mises/deflection), simulator calibration, evidence report.',
    percentage: '33',
    reflection: '',
  },
];

const DEFAULT_AI_LOG: AiLogEntry[] = [
  {
    id: 'ai-1',
    date: '2026-12-01',
    tool: 'Engineering FEA Assistant',
    purpose: 'Verify analytical cantilever beam equations and unit consistency (mm / N / MPa).',
    verification: 'Cross-checked manually against Euler-Bernoulli beam tables and Ansys Fine mesh results.',
  },
];

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function parseNum(val: string): number | null {
  const cleaned = val.replace(/,/g, '').trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function pctChange(prev: number | null, curr: number | null): string {
  if (prev === null || curr === null || Math.abs(prev) < 1e-9) return '—';
  const pct = ((curr - prev) / prev) * 100;
  return `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const AnsysVerification: React.FC<AnsysVerificationProps> = ({ params, result }) => {
  const [meshRows, setMeshRows] = useState<MeshRow[]>(() =>
    loadFromStorage(STORAGE_KEYS.mesh, DEFAULT_MESH_ROWS)
  );
  const [reaction, setReaction] = useState<ReactionCheckData>(() =>
    loadFromStorage(STORAGE_KEYS.reaction, DEFAULT_REACTION)
  );
  const [gussetData, setGussetData] = useState<GussetComparisonData>(() =>
    loadFromStorage(STORAGE_KEYS.gusset, DEFAULT_GUSSET)
  );
  const [contributions, setContributions] = useState<MemberContribution[]>(() =>
    loadFromStorage(STORAGE_KEYS.contributions, DEFAULT_CONTRIBUTIONS)
  );
  const [aiLogs, setAiLogs] = useState<AiLogEntry[]>(() =>
    loadFromStorage(STORAGE_KEYS.aiLog, DEFAULT_AI_LOG)
  );

  // Persist to localStorage on every update
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.mesh, JSON.stringify(meshRows));
  }, [meshRows]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.reaction, JSON.stringify(reaction));
  }, [reaction]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.gusset, JSON.stringify(gussetData));
  }, [gussetData]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.contributions, JSON.stringify(contributions));
  }, [contributions]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.aiLog, JSON.stringify(aiLogs));
  }, [aiLogs]);

  // Analytical baseline vs gusset comparison for current material & load
  const analyticalBaseline = useMemo(
    () => calculateBracketMechanics({ ...params, gussetEnabled: false }),
    [params]
  );
  const analyticalGusset = useMemo(
    () => calculateBracketMechanics({ ...params, gussetEnabled: true }),
    [params]
  );

  // Mesh convergence chart data
  const meshChartData = useMemo(
    () =>
      meshRows.map((row) => ({
        mesh: row.label,
        stressMPa: parseNum(row.maxStressMPa) ?? 0,
        deflectionMm: parseNum(row.maxDeflectionMm) ?? 0,
      })),
    [meshRows]
  );

  // Reaction error calculation against 1,000 N nominal load
  const reactionValue = parseNum(reaction.ansysVerticalReactionN);
  const reactionErrorN = reactionValue !== null ? reactionValue - 1000 : null;
  const reactionErrorPct =
    reactionErrorN !== null ? (Math.abs(reactionErrorN) / 1000) * 100 : null;

  // Ansys Gusset % reduction
  const baseStressNum = parseNum(gussetData.baselineStressMPa);
  const gusStressNum = parseNum(gussetData.gussetStressMPa);
  const baseDeflNum = parseNum(gussetData.baselineDeflectionMm);
  const gusDeflNum = parseNum(gussetData.gussetDeflectionMm);

  const updateMeshField = (id: MeshRow['id'], field: keyof MeshRow, value: string) => {
    setMeshRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  };

  const updateContribution = (
    id: MemberContribution['id'],
    field: keyof MemberContribution,
    value: string
  ) => {
    setContributions((prev) => prev.map((c) => (c.id === id ? { ...c, [field]: value } : c)));
  };

  const addAiLog = () => {
    setAiLogs((prev) => [
      ...prev,
      {
        id: `ai-${Date.now()}`,
        date: new Date().toISOString().slice(0, 10),
        tool: '',
        purpose: '',
        verification: '',
      },
    ]);
  };

  const updateAiLog = (id: string, field: keyof AiLogEntry, value: string) => {
    setAiLogs((prev) => prev.map((entry) => (entry.id === id ? { ...entry, [field]: value } : entry)));
  };

  const removeAiLog = (id: string) => {
    setAiLogs((prev) => prev.filter((entry) => entry.id !== id));
  };

  const buildPrintableReportHtml = () => {
    const mat = MATERIALS[params.materialId];
    const generatedAt = new Date().toLocaleString();

    const meshRowsHtml = meshRows
      .map((row, idx) => {
        const prevRow = idx > 0 ? meshRows[idx - 1] : null;
        const stressDelta = prevRow
          ? pctChange(parseNum(prevRow.maxStressMPa), parseNum(row.maxStressMPa))
          : '—';
        const deflDelta = prevRow
          ? pctChange(parseNum(prevRow.maxDeflectionMm), parseNum(row.maxDeflectionMm))
          : '—';
        return `
          <tr>
            <td><strong>${escapeHtml(row.label)}</strong></td>
            <td>${escapeHtml(row.elementSizeMm)} mm</td>
            <td>${escapeHtml(row.elementsCount)}</td>
            <td>${escapeHtml(row.maxStressMPa)} MPa</td>
            <td>${escapeHtml(stressDelta)}</td>
            <td>${escapeHtml(row.maxDeflectionMm)} mm</td>
            <td>${escapeHtml(deflDelta)}</td>
          </tr>
        `;
      })
      .join('');

    const contribHtml = contributions
      .map(
        (c) => `
        <div class="card">
          <div class="card-head">
            <strong>${escapeHtml(c.id)} — ${escapeHtml(c.name)}</strong>
            <span class="badge">${escapeHtml(c.percentage)}% Contribution</span>
          </div>
          <p><strong>Role:</strong> ${escapeHtml(c.role)}</p>
          <p><strong>Tasks:</strong> ${escapeHtml(c.tasks)}</p>
          <p><strong>Individual Reflection:</strong> ${
            c.reflection.trim() ? escapeHtml(c.reflection) : '<em>No reflection entered.</em>'
          }</p>
        </div>
      `
      )
      .join('');

    const aiRowsHtml = aiLogs
      .map(
        (a) => `
        <tr>
          <td>${escapeHtml(a.date)}</td>
          <td>${escapeHtml(a.tool)}</td>
          <td>${escapeHtml(a.purpose)}</td>
          <td>${escapeHtml(a.verification)}</td>
        </tr>
      `
      )
      .join('');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>DME49A Group 03 — FEA Verification & Evidence Report</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 28px 36px; line-height: 1.45; font-size: 12px; }
    h1 { font-size: 18px; margin: 0 0 4px; color: #0f172a; }
    h2 { font-size: 14px; border-bottom: 2px solid #ff6b1a; padding-bottom: 4px; margin: 20px 0 10px; text-transform: uppercase; letter-spacing: 0.04em; }
    .meta { color: #475569; margin-bottom: 16px; border: 1px solid #cbd5e1; padding: 10px 14px; border-radius: 6px; background: #f8fafc; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
    th { background: #1e293b; color: #ffffff; font-size: 11px; text-transform: uppercase; }
    .card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; margin-bottom: 10px; background: #ffffff; }
    .card-head { display: flex; justify-content: space-between; margin-bottom: 6px; }
    .badge { background: #e2e8f0; padding: 2px 8px; border-radius: 4px; font-weight: 700; }
    .status-pass { color: #15803d; font-weight: 700; }
    .status-fail { color: #b91c1c; font-weight: 700; }
    @media print { body { margin: 12mm; } .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="meta">
    <h1>${escapeHtml(PROJECT_INFO.course)} — ${escapeHtml(PROJECT_INFO.group)}</h1>
    <div><strong>Project Title:</strong> ${escapeHtml(PROJECT_INFO.title)}</div>
    <div><strong>Equipment:</strong> ${escapeHtml(PROJECT_INFO.equipment)} | <strong>Units:</strong> ${escapeHtml(PROJECT_INFO.units)} | <strong>Generated:</strong> ${escapeHtml(generatedAt)}</div>
  </div>

  <h2>1. Active Simulator Operating State</h2>
  <div class="grid-2">
    <div class="card">
      <strong>Input Parameters</strong>
      <table>
        <tr><td>Applied Load (P)</td><td><strong>${params.loadN} N</strong></td></tr>
        <tr><td>Plate Thickness (t)</td><td><strong>${params.thicknessMm} mm</strong></td></tr>
        <tr><td>Material</td><td><strong>${escapeHtml(mat.name)} (${escapeHtml(mat.grade)})</strong></td></tr>
        <tr><td>Gusset Stiffener</td><td><strong>${params.gussetEnabled ? 'ON (L = 115 mm)' : 'OFF (L = 175 mm)'}</strong></td></tr>
      </table>
    </div>
    <div class="card">
      <strong>Analytical & Telemetry Outcome</strong>
      <table>
        <tr><td>Von Mises Stress (σ_vm)</td><td><strong>${result.vonMisesStressMPa.toFixed(2)} MPa</strong></td></tr>
        <tr><td>Tip Deflection (δ)</td><td><strong>${result.tipDeflectionMm.toFixed(3)} mm</strong> (Limit ≤ 1.00 mm)</td></tr>
        <tr><td>Factor of Safety (FoS)</td><td><strong>${Number.isFinite(result.factorOfSafety) ? result.factorOfSafety.toFixed(2) : '∞'}</strong> (Limit ≥ 2.00)</td></tr>
        <tr><td>Compressor / Pressure</td><td class="${result.isNominal ? 'status-pass' : 'status-fail'}">${result.compressorStatus} (${result.pressureBar} bar)</td></tr>
      </table>
    </div>
  </div>

  <h2>2. Ansys Mesh Convergence Evidence</h2>
  <table>
    <thead>
      <tr>
        <th>Mesh Density</th><th>Element Size</th><th>Elements</th><th>Max Stress</th><th>Stress Δ%</th><th>Max Deflection</th><th>Deflection Δ%</th>
      </tr>
    </thead>
    <tbody>${meshRowsHtml}</tbody>
  </table>

  <h2>3. Equilibrium Reaction Check & Modified Gusset Design Comparison</h2>
  <div class="grid-2">
    <div class="card">
      <strong>Vertical Reaction Check (Target = 1,000 N)</strong>
      <p>Ansys Vertical Reaction (Ry): <strong>${escapeHtml(reaction.ansysVerticalReactionN)} N</strong></p>
      <p>Error vs 1,000 N: <strong>${reactionErrorN !== null ? `${reactionErrorN >= 0 ? '+' : ''}${reactionErrorN.toFixed(2)} N (${reactionErrorPct?.toFixed(3)}%)` : '—'}</strong></p>
      <p>Notes: ${escapeHtml(reaction.notes)}</p>
    </div>
    <div class="card">
      <strong>Modified Design Comparison (Baseline vs Gusset)</strong>
      <table>
        <tr><th>Metric</th><th>Baseline</th><th>With Gusset</th><th>Change</th></tr>
        <tr><td>Ansys Stress (MPa)</td><td>${escapeHtml(gussetData.baselineStressMPa)}</td><td>${escapeHtml(gussetData.gussetStressMPa)}</td><td>${pctChange(baseStressNum, gusStressNum)}</td></tr>
        <tr><td>Ansys Deflection (mm)</td><td>${escapeHtml(gussetData.baselineDeflectionMm)}</td><td>${escapeHtml(gussetData.gussetDeflectionMm)}</td><td>${pctChange(baseDeflNum, gusDeflNum)}</td></tr>
        <tr><td>Analytical Stress (MPa)</td><td>${analyticalBaseline.vonMisesStressMPa.toFixed(2)}</td><td>${analyticalGusset.vonMisesStressMPa.toFixed(2)}</td><td>${pctChange(analyticalBaseline.vonMisesStressMPa, analyticalGusset.vonMisesStressMPa)}</td></tr>
        <tr><td>Analytical Deflection (mm)</td><td>${analyticalBaseline.tipDeflectionMm.toFixed(3)}</td><td>${analyticalGusset.tipDeflectionMm.toFixed(3)}</td><td>${pctChange(analyticalBaseline.tipDeflectionMm, analyticalGusset.tipDeflectionMm)}</td></tr>
      </table>
      <p style="margin-top:6px;">${escapeHtml(gussetData.designNotes)}</p>
    </div>
  </div>

  <h2>4. Team Contribution Record & Individual Reflections</h2>
  ${contribHtml}

  <h2>5. AI Use Log</h2>
  <table>
    <thead><tr><th>Date</th><th>AI Tool</th><th>Purpose</th><th>Verification</th></tr></thead>
    <tbody>${aiRowsHtml || '<tr><td colspan="4">No AI entries recorded.</td></tr>'}</tbody>
  </table>
</body>
</html>`;
  };

  const handlePrintPdfReport = () => {
    const html = buildPrintableReportHtml();
    const printWin = window.open('', '_blank', 'width=960,height=780');
    if (!printWin) return;
    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => {
      printWin.print();
    }, 250);
  };

  const handleDownloadHtmlReport = () => {
    const html = buildPrintableReportHtml();
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `DME49A_Group03_FEA_Evidence_Report.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="rounded-xl border border-gunmetal-700 bg-gunmetal-900 p-4 sm:p-5 shadow-panel">
      {/* Section Header & Export Controls */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-gunmetal-700 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-safety-orange/15 text-safety-orange">
            <FileCheck2 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-100">
              Ansys Verification Evidence & Engineering Reporting
            </h2>
            <p className="text-xs text-slate-400">
              All typed FEA evidence, contribution records, reflections, and AI logs persist automatically in{' '}
              <code className="font-mono text-safety-orange">localStorage (dme49a_g03_*)</code>.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadHtmlReport}
            className="flex items-center gap-1.5 rounded-lg border border-gunmetal-600 bg-gunmetal-850 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-safety-orange hover:text-white"
          >
            <Download className="h-4 w-4 text-safety-orange" />
            Download HTML Report
          </button>
          <button
            type="button"
            onClick={handlePrintPdfReport}
            className="flex items-center gap-1.5 rounded-lg bg-safety-orange px-3.5 py-2 text-xs font-bold text-white shadow transition hover:bg-orange-500"
          >
            <Printer className="h-4 w-4" />
            Export Printable PDF / Report
          </button>
        </div>
      </div>

      {/* Row 1: Mesh Convergence Table + Chart */}
      <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-gunmetal-700 bg-gunmetal-950/75 p-4 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-200">
              <Table2 className="h-4 w-4 text-safety-orange" />
              Mesh Independence Study (Coarse → Medium → Fine)
            </h3>
            <span className="font-mono text-[10px] text-slate-400">Auto Δ% computed</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead>
                <tr className="border-b border-gunmetal-700 text-[10px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-2">Mesh</th>
                  <th className="py-2 px-2">Size (mm)</th>
                  <th className="py-2 px-2">Elements</th>
                  <th className="py-2 px-2">Max Stress (MPa)</th>
                  <th className="py-2 px-2">Stress Δ%</th>
                  <th className="py-2 px-2">Deflection (mm)</th>
                  <th className="py-2 pl-2">Defl. Δ%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gunmetal-800 font-mono">
                {meshRows.map((row, idx) => {
                  const prevRow = idx > 0 ? meshRows[idx - 1] : null;
                  const stressDelta = prevRow
                    ? pctChange(parseNum(prevRow.maxStressMPa), parseNum(row.maxStressMPa))
                    : '—';
                  const deflDelta = prevRow
                    ? pctChange(parseNum(prevRow.maxDeflectionMm), parseNum(row.maxDeflectionMm))
                    : '—';

                  return (
                    <tr key={row.id} className="hover:bg-gunmetal-900/60">
                      <td className="py-2 pr-2 font-sans font-semibold text-slate-200">
                        {row.label}
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={row.elementSizeMm}
                          onChange={(e) => updateMeshField(row.id, 'elementSizeMm', e.target.value)}
                          className="w-16 rounded border border-gunmetal-700 bg-gunmetal-900 px-2 py-1 text-slate-100 outline-none focus:border-safety-orange"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={row.elementsCount}
                          onChange={(e) => updateMeshField(row.id, 'elementsCount', e.target.value)}
                          className="w-20 rounded border border-gunmetal-700 bg-gunmetal-900 px-2 py-1 text-slate-100 outline-none focus:border-safety-orange"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={row.maxStressMPa}
                          onChange={(e) => updateMeshField(row.id, 'maxStressMPa', e.target.value)}
                          className="w-20 rounded border border-gunmetal-700 bg-gunmetal-900 px-2 py-1 text-amber-300 outline-none focus:border-safety-orange"
                        />
                      </td>
                      <td className="py-2 px-2 text-slate-300">{stressDelta}</td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={row.maxDeflectionMm}
                          onChange={(e) =>
                            updateMeshField(row.id, 'maxDeflectionMm', e.target.value)
                          }
                          className="w-20 rounded border border-gunmetal-700 bg-gunmetal-900 px-2 py-1 text-sky-300 outline-none focus:border-safety-orange"
                        />
                      </td>
                      <td className="py-2 pl-2 text-slate-300">{deflDelta}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Mesh Convergence Chart */}
        <div className="rounded-xl border border-gunmetal-700 bg-gunmetal-950/75 p-4 lg:col-span-5">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Mesh Convergence Plot
            </h3>
            <span className="font-mono text-[10px] text-slate-400">MPa & mm</span>
          </div>
          <div className="h-[175px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={meshChartData} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e2736" />
                <XAxis dataKey="mesh" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <YAxis
                  yAxisId="left"
                  tick={{ fill: '#f59e0b', fontSize: 10 }}
                  domain={['auto', 'auto']}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tick={{ fill: '#38bdf8', fontSize: 10 }}
                  domain={['auto', 'auto']}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0b0f14',
                    border: '1px solid #2b3648',
                    borderRadius: '8px',
                    fontSize: '11px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="stressMPa"
                  name="Max Stress (MPa)"
                  stroke="#f59e0b"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="deflectionMm"
                  name="Deflection (mm)"
                  stroke="#38bdf8"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Row 2: Reaction Check + Modified Gusset Design Comparison */}
      <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Reaction Force Equilibrium Check */}
        <div className="rounded-xl border border-gunmetal-700 bg-gunmetal-950/75 p-4 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-200">
              <Scale className="h-4 w-4 text-safety-orange" />
              Reaction Force Check (Target: 1,000 N)
            </h3>
            {reactionErrorPct !== null && (
              <span
                className={`flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                  reactionErrorPct <= 1.0
                    ? 'bg-nominal-green/15 text-nominal-green'
                    : 'bg-pressure-red/15 text-red-300'
                }`}
              >
                <CheckCircle2 className="h-3 w-3" />
                {reactionErrorPct <= 1.0 ? 'EQUILIBRIUM OK' : 'CHECK BOUNDARY'}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">
                Ansys Vertical Reaction Ry (N)
              </label>
              <input
                type="text"
                value={reaction.ansysVerticalReactionN}
                onChange={(e) =>
                  setReaction({ ...reaction, ansysVerticalReactionN: e.target.value })
                }
                className="w-full rounded-lg border border-gunmetal-700 bg-gunmetal-900 px-3 py-2 font-mono text-sm font-bold text-slate-100 outline-none focus:border-safety-orange"
              />
            </div>

            <div className="rounded-lg border border-gunmetal-800 bg-gunmetal-900/90 p-2.5 font-mono">
              <div className="text-[10px] uppercase text-slate-400">Error vs 1,000 N</div>
              <div className="mt-1 text-sm font-bold text-safety-orange">
                {reactionErrorN !== null
                  ? `${reactionErrorN >= 0 ? '+' : ''}${reactionErrorN.toFixed(2)} N`
                  : '—'}
              </div>
              <div className="text-[11px] text-slate-300">
                {reactionErrorPct !== null ? `${reactionErrorPct.toFixed(3)}% abs error` : '—'}
              </div>
            </div>
          </div>

          <div className="mt-3">
            <label className="mb-1 block text-[11px] font-medium text-slate-400">
              Boundary Condition & Reaction Notes
            </label>
            <textarea
              rows={2}
              value={reaction.notes}
              onChange={(e) => setReaction({ ...reaction, notes: e.target.value })}
              className="w-full rounded-lg border border-gunmetal-700 bg-gunmetal-900 px-3 py-2 text-xs text-slate-200 outline-none focus:border-safety-orange"
            />
          </div>
        </div>

        {/* Modified Design Comparison (Baseline vs Gusset) */}
        <div className="rounded-xl border border-gunmetal-700 bg-gunmetal-950/75 p-4 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-200">
              <GitCompare className="h-4 w-4 text-nominal-green" />
              Modified Design Comparison (Baseline vs. Triangular Gusset)
            </h3>
            <span className="font-mono text-[10px] text-slate-400">
              Analytical & Ansys Results
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] text-left text-xs">
              <thead>
                <tr className="border-b border-gunmetal-700 text-[10px] uppercase tracking-wider text-slate-400">
                  <th className="py-1.5 pr-2">Comparison Metric</th>
                  <th className="py-1.5 px-2">Baseline (No Gusset)</th>
                  <th className="py-1.5 px-2">Modified (With Gusset)</th>
                  <th className="py-1.5 pl-2">Improvement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gunmetal-800 font-mono">
                <tr>
                  <td className="py-2 pr-2 font-sans text-slate-300">Ansys Max Stress (MPa)</td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      value={gussetData.baselineStressMPa}
                      onChange={(e) =>
                        setGussetData({ ...gussetData, baselineStressMPa: e.target.value })
                      }
                      className="w-24 rounded border border-gunmetal-700 bg-gunmetal-900 px-2 py-1 text-slate-100 outline-none focus:border-safety-orange"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      value={gussetData.gussetStressMPa}
                      onChange={(e) =>
                        setGussetData({ ...gussetData, gussetStressMPa: e.target.value })
                      }
                      className="w-24 rounded border border-gunmetal-700 bg-gunmetal-900 px-2 py-1 text-nominal-green outline-none focus:border-safety-orange"
                    />
                  </td>
                  <td className="py-2 pl-2 font-bold text-nominal-green">
                    {pctChange(baseStressNum, gusStressNum)}
                  </td>
                </tr>

                <tr>
                  <td className="py-2 pr-2 font-sans text-slate-300">Ansys Deflection (mm)</td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      value={gussetData.baselineDeflectionMm}
                      onChange={(e) =>
                        setGussetData({ ...gussetData, baselineDeflectionMm: e.target.value })
                      }
                      className="w-24 rounded border border-gunmetal-700 bg-gunmetal-900 px-2 py-1 text-slate-100 outline-none focus:border-safety-orange"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      value={gussetData.gussetDeflectionMm}
                      onChange={(e) =>
                        setGussetData({ ...gussetData, gussetDeflectionMm: e.target.value })
                      }
                      className="w-24 rounded border border-gunmetal-700 bg-gunmetal-900 px-2 py-1 text-nominal-green outline-none focus:border-safety-orange"
                    />
                  </td>
                  <td className="py-2 pl-2 font-bold text-nominal-green">
                    {pctChange(baseDeflNum, gusDeflNum)}
                  </td>
                </tr>

                <tr className="bg-gunmetal-900/40 text-slate-400">
                  <td className="py-1.5 pr-2 font-sans">
                    Analytical σ_vm ({MATERIALS[params.materialId].name}, {params.loadN} N)
                  </td>
                  <td className="py-1.5 px-2">
                    {analyticalBaseline.vonMisesStressMPa.toFixed(2)} MPa
                  </td>
                  <td className="py-1.5 px-2 text-emerald-300">
                    {analyticalGusset.vonMisesStressMPa.toFixed(2)} MPa
                  </td>
                  <td className="py-1.5 pl-2 text-emerald-300">
                    {pctChange(
                      analyticalBaseline.vonMisesStressMPa,
                      analyticalGusset.vonMisesStressMPa
                    )}
                  </td>
                </tr>

                <tr className="bg-gunmetal-900/40 text-slate-400">
                  <td className="py-1.5 pr-2 font-sans">
                    Analytical Tip δ ({params.thicknessMm.toFixed(1)} mm plate)
                  </td>
                  <td className="py-1.5 px-2">
                    {analyticalBaseline.tipDeflectionMm.toFixed(3)} mm
                  </td>
                  <td className="py-1.5 px-2 text-emerald-300">
                    {analyticalGusset.tipDeflectionMm.toFixed(3)} mm
                  </td>
                  <td className="py-1.5 pl-2 text-emerald-300">
                    {pctChange(
                      analyticalBaseline.tipDeflectionMm,
                      analyticalGusset.tipDeflectionMm
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <input
            type="text"
            value={gussetData.designNotes}
            onChange={(e) => setGussetData({ ...gussetData, designNotes: e.target.value })}
            placeholder="Summary of gusset redesign structural impact..."
            className="mt-2.5 w-full rounded-lg border border-gunmetal-700 bg-gunmetal-900 px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-safety-orange"
          />
        </div>
      </div>

      {/* Row 3: Contribution Record & Individual Reflections (S1, S2, S3) */}
      <div className="mb-6 rounded-xl border border-gunmetal-700 bg-gunmetal-950/75 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-200">
            <Users className="h-4 w-4 text-safety-orange" />
            Contribution Record & Individual Reflections (Group 03)
          </h3>
          <span className="font-mono text-[10px] text-slate-400">
            Total:{' '}
            {contributions.reduce((acc, c) => acc + (parseNum(c.percentage) ?? 0), 0).toFixed(0)}%
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {contributions.map((member) => (
            <div
              key={member.id}
              className="flex flex-col gap-2.5 rounded-xl border border-gunmetal-700 bg-gunmetal-900/70 p-3"
            >
              <div className="flex items-center justify-between gap-2 border-b border-gunmetal-800 pb-2">
                <div>
                  <span className="font-mono text-[10px] font-bold text-safety-orange">
                    {member.id}
                  </span>
                  <div className="text-xs font-bold text-slate-100">{member.name}</div>
                </div>
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={member.percentage}
                    onChange={(e) => updateContribution(member.id, 'percentage', e.target.value)}
                    className="w-12 rounded border border-gunmetal-700 bg-gunmetal-950 px-1.5 py-1 text-right font-mono text-xs font-bold text-nominal-green outline-none focus:border-safety-orange"
                  />
                  <span className="font-mono text-xs text-slate-400">%</span>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-400">
                  Assigned Role
                </label>
                <input
                  type="text"
                  value={member.role}
                  onChange={(e) => updateContribution(member.id, 'role', e.target.value)}
                  className="w-full rounded-md border border-gunmetal-700 bg-gunmetal-950 px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-safety-orange"
                />
              </div>

              <div>
                <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-400">
                  Key Deliverables
                </label>
                <textarea
                  rows={2}
                  value={member.tasks}
                  onChange={(e) => updateContribution(member.id, 'tasks', e.target.value)}
                  className="w-full rounded-md border border-gunmetal-700 bg-gunmetal-950 px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-safety-orange"
                />
              </div>

              <div>
                <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-400">
                  Individual Reflection
                </label>
                <textarea
                  rows={3}
                  value={member.reflection}
                  onChange={(e) => updateContribution(member.id, 'reflection', e.target.value)}
                  placeholder={`Enter ${member.id} reflection on FEA methodology, challenges, and marine engineering insights...`}
                  className="w-full rounded-md border border-gunmetal-700 bg-gunmetal-950 px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-600 outline-none focus:border-safety-orange"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Row 4: AI Use Log */}
      <div className="rounded-xl border border-gunmetal-700 bg-gunmetal-950/75 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-200">
            <Bot className="h-4 w-4 text-safety-orange" />
            AI Use Log (Academic Integrity & Verification Record)
          </h3>
          <button
            type="button"
            onClick={addAiLog}
            className="flex items-center gap-1 rounded-md border border-gunmetal-600 bg-gunmetal-850 px-2.5 py-1 text-xs font-semibold text-slate-200 transition hover:border-safety-orange hover:text-white"
          >
            <Plus className="h-3.5 w-3.5 text-safety-orange" />
            Add Entry
          </button>
        </div>

        <div className="space-y-2">
          {aiLogs.length === 0 ? (
            <div className="flex items-center gap-2 rounded-lg border border-dashed border-gunmetal-700 p-4 text-xs text-slate-500">
              <ClipboardList className="h-4 w-4" />
              No AI use entries logged. Click "Add Entry" to record AI tool usage and manual verification steps.
            </div>
          ) : (
            aiLogs.map((entry) => (
              <div
                key={entry.id}
                className="grid grid-cols-1 gap-2 rounded-lg border border-gunmetal-800 bg-gunmetal-900/70 p-2.5 md:grid-cols-12"
              >
                <input
                  type="date"
                  value={entry.date}
                  onChange={(e) => updateAiLog(entry.id, 'date', e.target.value)}
                  className="rounded border border-gunmetal-700 bg-gunmetal-950 px-2 py-1.5 font-mono text-xs text-slate-200 outline-none focus:border-safety-orange md:col-span-2"
                />
                <input
                  type="text"
                  value={entry.tool}
                  onChange={(e) => updateAiLog(entry.id, 'tool', e.target.value)}
                  placeholder="AI Tool / Model"
                  className="rounded border border-gunmetal-700 bg-gunmetal-950 px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-safety-orange md:col-span-2"
                />
                <input
                  type="text"
                  value={entry.purpose}
                  onChange={(e) => updateAiLog(entry.id, 'purpose', e.target.value)}
                  placeholder="Purpose / Prompt summary"
                  className="rounded border border-gunmetal-700 bg-gunmetal-950 px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-safety-orange md:col-span-4"
                />
                <input
                  type="text"
                  value={entry.verification}
                  onChange={(e) => updateAiLog(entry.id, 'verification', e.target.value)}
                  placeholder="How engineering accuracy was verified"
                  className="rounded border border-gunmetal-700 bg-gunmetal-950 px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-safety-orange md:col-span-3"
                />
                <div className="flex items-center justify-end md:col-span-1">
                  <button
                    type="button"
                    onClick={() => removeAiLog(entry.id)}
                    className="rounded p-1.5 text-slate-400 transition hover:bg-pressure-red/15 hover:text-pressure-red"
                    title="Delete AI log entry"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
};
