import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  Cog,
  Cpu,
  ShieldAlert,
  ShieldCheck,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  calculateBracketMechanics,
  DEFAULT_SIMULATION_PARAMS,
  getRecoveryInstructions,
  PROJECT_INFO,
} from './analytical';
import { AnsysVerification } from './components/AnsysVerification';
import { BracketSimulator3D } from './components/BracketSimulator3D';
import { StructuralControls } from './components/StructuralControls';
import { SystemTelemetry } from './components/SystemTelemetry';
import { SimulationParams } from './types';
import { stopAiAlarmSpeech, triggerDangerVoiceAlert } from './utils/alarmVoice';

export function App() {
  const [params, setParams] = useState<SimulationParams>(DEFAULT_SIMULATION_PARAMS);
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);

  const result = useMemo(() => calculateBracketMechanics(params), [params]);
  const recovery = useMemo(() => getRecoveryInstructions(params, result), [params, result]);

  const wasNominalRef = useRef<boolean>(result.isNominal);
  const debounceRef = useRef<number | null>(null);
  const repeatTimerRef = useRef<number | null>(null);

  const speakDangerAlert = useCallback(() => {
    if (!voiceEnabled) return;
    triggerDangerVoiceAlert(recovery.spokenInstruction, {
      withKlaxon: true,
      urgent: true,
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
    });
  }, [voiceEnabled, recovery.spokenInstruction]);

  // Monitor transition into failure or recovery
  useEffect(() => {
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (repeatTimerRef.current) {
      window.clearInterval(repeatTimerRef.current);
      repeatTimerRef.current = null;
    }

    if (!voiceEnabled) {
      stopAiAlarmSpeech();
      setIsSpeaking(false);
      wasNominalRef.current = result.isNominal;
      return;
    }

    if (!result.isNominal) {
      // Debounce slightly so dragging a slider smoothly speaks the final dangerous instruction
      const delay = wasNominalRef.current ? 120 : 450;
      debounceRef.current = window.setTimeout(() => {
        speakDangerAlert();
      }, delay);

      // Periodic repeat reminder while failure remains unresolved
      repeatTimerRef.current = window.setInterval(() => {
        speakDangerAlert();
      }, 15000);
    } else if (!wasNominalRef.current && result.isNominal) {
      // Recovered from tripped state back to safe nominal state
      triggerDangerVoiceAlert('System nominal. Main engine can manoeuvre.', {
        withKlaxon: false,
        urgent: false,
        onStart: () => setIsSpeaking(true),
        onEnd: () => setIsSpeaking(false),
      });
    }

    wasNominalRef.current = result.isNominal;

    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      if (repeatTimerRef.current) window.clearInterval(repeatTimerRef.current);
    };
  }, [result.isNominal, result.failureCause, voiceEnabled, speakDangerAlert]);

  const toggleVoice = () => {
    if (voiceEnabled) {
      stopAiAlarmSpeech();
      setIsSpeaking(false);
      setVoiceEnabled(false);
    } else {
      setVoiceEnabled(true);
      if (!result.isNominal) {
        triggerDangerVoiceAlert(recovery.spokenInstruction, {
          withKlaxon: true,
          urgent: true,
          onStart: () => setIsSpeaking(true),
          onEnd: () => setIsSpeaking(false),
        });
      }
    }
  };

  return (
    <div className="min-h-screen bg-gunmetal-950 bg-industrial-grid text-slate-100">
      {/* Top Marine Engineering Command Header */}
      <header className="border-b border-gunmetal-700 bg-gunmetal-900/95 backdrop-blur-md">
        <div className="mx-auto max-w-[1680px] px-4 py-3 sm:px-6">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-safety-orange/40 bg-safety-orange/15 text-safety-orange shadow-[0_0_20px_rgba(255,107,26,0.2)]">
                <Cog className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-safety-orange px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-white">
                    {PROJECT_INFO.group}
                  </span>
                  <span className="font-mono text-xs font-semibold text-slate-300">
                    {PROJECT_INFO.course}
                  </span>
                  <span className="hidden text-slate-600 sm:inline">•</span>
                  <span className="font-mono text-[11px] text-slate-400">
                    Units: {PROJECT_INFO.units}
                  </span>
                </div>
                <h1 className="mt-1 text-sm font-bold tracking-tight text-white sm:text-base lg:text-lg">
                  DME49A Group 03 — Pneumatic Simulator &amp; FEA Dashboard
                </h1>
                <p className="text-xs text-slate-400">
                  {PROJECT_INFO.title} ({PROJECT_INFO.equipment} • Design Load:{' '}
                  {PROJECT_INFO.nominalLoadN.toLocaleString()} N ↓)
                </p>
              </div>
            </div>

            {/* Right Header Badges: Team Roster, Voice Alarm Toggle & Live Plant State */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-gunmetal-700 bg-gunmetal-950/80 px-2.5 py-1.5 text-[11px] text-slate-300">
                <Users className="h-3.5 w-3.5 text-safety-orange" />
                {PROJECT_INFO.team.map((member, index) => (
                  <React.Fragment key={member.id}>
                    <span className="font-mono text-safety-orange">{member.id}</span>
                    <span>{member.name}</span>
                    {index < PROJECT_INFO.team.length - 1 && (
                      <span className="text-gunmetal-600">|</span>
                    )}
                  </React.Fragment>
                ))}
              </div>

              <button
                type="button"
                onClick={toggleVoice}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-xs font-semibold transition ${
                  voiceEnabled
                    ? 'border-safety-orange/50 bg-safety-orange/15 text-safety-orange hover:bg-safety-orange/25'
                    : 'border-gunmetal-700 bg-gunmetal-950 text-slate-400 hover:text-slate-200'
                }`}
                title="Toggle AI Danger Voice & Klaxon Alarm"
              >
                {voiceEnabled ? (
                  <Volume2 className={`h-4 w-4 ${isSpeaking ? 'animate-pulse' : ''}`} />
                ) : (
                  <VolumeX className="h-4 w-4" />
                )}
                <span>{voiceEnabled ? 'AI Alarm ON' : 'Muted'}</span>
              </button>

              <div
                className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 font-mono text-xs font-bold ${
                  result.isNominal
                    ? 'border-nominal-green/45 bg-nominal-green/10 text-nominal-green'
                    : 'animate-trip-flash border-pressure-red bg-pressure-red/20 text-red-200'
                }`}
              >
                {result.isNominal ? (
                  <ShieldCheck className="h-4 w-4" />
                ) : (
                  <ShieldAlert className="h-4 w-4" />
                )}
                <span>
                  {result.compressorStatus} • {result.pressureBar} bar
                </span>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Emergency Engine-Room Warning Banner when Parameters Fail */}
      {!result.isNominal && (
        <div className="border-b border-pressure-red bg-gradient-to-r from-red-950/95 via-pressure-red/25 to-red-950/95">
          <div className="mx-auto flex max-w-[1680px] flex-col gap-2 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3">
              <div className="animate-trip-flash mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-pressure-red text-white">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-extrabold uppercase tracking-wider text-red-200">
                    DANGER! DANGER! — CRITICAL STRUCTURAL &amp; ENGINE-ROOM FAILURE
                  </span>
                  {isSpeaking && (
                    <span className="inline-flex items-center gap-1 rounded bg-pressure-red/40 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                      <Volume2 className="h-3 w-3 animate-pulse" />
                      AI VOICE ALERT ACTIVE
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs font-medium text-red-100">
                  {result.telemetryMessage}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] text-amber-200">
                  <span className="font-bold text-safety-orange">INSTRUCTION:</span>
                  {recovery.bulletSteps.map((step, i) => (
                    <span
                      key={i}
                      className="rounded border border-amber-500/40 bg-gunmetal-950/75 px-2 py-0.5"
                    >
                      {step}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setVoiceEnabled(true);
                  triggerDangerVoiceAlert(recovery.spokenInstruction, {
                    withKlaxon: true,
                    urgent: true,
                    onStart: () => setIsSpeaking(true),
                    onEnd: () => setIsSpeaking(false),
                  });
                }}
                className="flex items-center gap-1.5 rounded-lg bg-pressure-red px-3 py-1.5 text-xs font-bold text-white shadow transition hover:bg-red-500"
              >
                <Volume2 className="h-4 w-4" />
                Replay Voice Warning
              </button>
              <button
                type="button"
                onClick={toggleVoice}
                className="rounded-lg border border-red-400/50 bg-gunmetal-950/70 px-3 py-1.5 text-xs font-semibold text-red-200 transition hover:bg-gunmetal-900"
              >
                {voiceEnabled ? 'Mute Siren' : 'Unmute Siren'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main 3-Column Dashboard + Full-Width Bottom Evidence */}
      <main className="mx-auto max-w-[1680px] space-y-4 px-4 py-4 sm:px-6">
        {/* 25% LEFT | 50% CENTER | 25% RIGHT */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-stretch">
          <div className="lg:col-span-3">
            <SystemTelemetry params={params} result={result} />
          </div>

          <div className="lg:col-span-6">
            <BracketSimulator3D params={params} result={result} />
          </div>

          <div className="lg:col-span-3">
            <StructuralControls params={params} result={result} onChange={setParams} />
          </div>
        </div>

        {/* BOTTOM (Full Width): Ansys Verification Evidence & Reporting */}
        <AnsysVerification params={params} result={result} />
      </main>

      {/* Footer */}
      <footer className="border-t border-gunmetal-800 bg-gunmetal-950/90 py-3 text-center text-[11px] text-slate-500">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2 px-4 sm:px-6">
          <span className="flex items-center gap-1.5">
            <Anchor className="h-3.5 w-3.5 text-safety-orange" />
            DME49A Group 03 — Marine Engineering Structural &amp; Pneumatic Telemetry Simulator
          </span>
          <span className="flex items-center gap-1.5 font-mono">
            <Cpu className="h-3.5 w-3.5 text-slate-400" />
            Client-side Analytical Engine + Three.js FEA Deformation • LocalStorage Persisted
          </span>
        </div>
      </footer>
    </div>
  );
}

export default App;
