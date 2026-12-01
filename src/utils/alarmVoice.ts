/**
 * Web Audio klaxon + Web Speech API ("Danger! Danger!") engine-room alert utility.
 */

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/**
 * Plays a short two-pulse marine engine-room klaxon alarm using Web Audio API.
 */
export function playDangerKlaxon(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const pulses = [
    { start: 0.0, dur: 0.16, freq: 920 },
    { start: 0.2, dur: 0.16, freq: 720 },
    { start: 0.4, dur: 0.2, freq: 960 },
  ];

  for (const pulse of pulses) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(pulse.freq, now + pulse.start);

    gain.gain.setValueAtTime(0.001, now + pulse.start);
    gain.gain.exponentialRampToValueAtTime(0.14, now + pulse.start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + pulse.start + pulse.dur);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now + pulse.start);
    osc.stop(now + pulse.start + pulse.dur + 0.01);
  }
}

export function stopAiAlarmSpeech(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
}

/**
 * Speaks an urgent AI warning with optional klaxon siren burst.
 */
export function triggerDangerVoiceAlert(
  message: string,
  options?: {
    withKlaxon?: boolean;
    urgent?: boolean;
    onStart?: () => void;
    onEnd?: () => void;
  }
): void {
  const withKlaxon = options?.withKlaxon ?? true;
  const urgent = options?.urgent ?? true;

  if (withKlaxon && urgent) {
    playDangerKlaxon();
  }

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }

  const synth = window.speechSynthesis;
  synth.cancel();

  const utterance = new SpeechSynthesisUtterance(message);
  utterance.lang = 'en-US';
  utterance.volume = 1.0;
  utterance.rate = urgent ? 1.12 : 1.0;
  utterance.pitch = urgent ? 1.2 : 1.0;

  // Prefer a crisp English voice if loaded
  const voices = synth.getVoices();
  const preferredVoice =
    voices.find((v) => v.lang.startsWith('en') && /natural|google|zira|david|samantha/i.test(v.name)) ||
    voices.find((v) => v.lang.startsWith('en'));
  if (preferredVoice) {
    utterance.voice = preferredVoice;
  }

  utterance.onstart = () => options?.onStart?.();
  utterance.onend = () => options?.onEnd?.();
  utterance.onerror = () => options?.onEnd?.();

  // Slight delay after klaxon so the "Danger! Danger!" speech isn't masked
  const delayMs = withKlaxon && urgent ? 420 : 0;
  window.setTimeout(() => {
    synth.speak(utterance);
  }, delayMs);
}
