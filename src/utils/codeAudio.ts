// Pure Web Audio API rule-based Code as Audio sonification (0 MB extra)

let sharedCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!sharedCtx) sharedCtx = new AC();
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => undefined);
  }
  return sharedCtx;
}

function playTone(freq: number, durationMs = 95, type: OscillatorType = 'sine', delayMs = 0, gainVal = 0.06) {
  const ctx = getCtx();
  if (!ctx) return;
  const start = ctx.currentTime + delayMs / 1000;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.001, start);
  gain.gain.exponentialRampToValueAtTime(gainVal, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationMs / 1000);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + durationMs / 1000 + 0.02);
}

const LANG_BASE_FREQ: Record<string, number> = {
  c: 261.63, // C4
  cpp: 277.18,
  python: 293.66, // D4
  js: 329.63, // E4
  ts: 349.23, // F4
  java: 392.0, // G4
  bash: 246.94,
  sql: 220.0,
};

export function playLineChime(lineText: string, language: string) {
  const base = LANG_BASE_FREQ[language] || 261.63;
  const t = lineText.trim();
  if (!t) return;
  if (/["'`]/.test(t)) {
    playTone(base * 1.25, 85, 'triangle'); // E-ish (string)
  } else if (/\b\d+\b/.test(t)) {
    playTone(base * 1.5, 85, 'sine'); // G-ish (number)
  } else if (/\b(for|while|if|return|def|function|int|const|let)\b/.test(t)) {
    playTone(base, 95, 'sine'); // Root (keyword)
  } else {
    playTone(base * 1.125, 70, 'sine');
  }
}

export function playCodeStructureSonification(code: string, language: string) {
  const lines = code.split('\n').filter((l) => l.trim()).slice(0, 14);
  const base = LANG_BASE_FREQ[language] || 261.63;
  lines.forEach((line, idx) => {
    const delay = idx * 80;
    if (/["'`]/.test(line)) playTone(base * 1.25, 85, 'triangle', delay, 0.045);
    else if (/\b\d+\b/.test(line)) playTone(base * 1.5, 85, 'sine', delay, 0.045);
    else if (/\b(def|function|main|SELECT|CREATE)\b/.test(line)) playTone(base * 1.667, 100, 'triangle', delay, 0.05);
    else playTone(base, 80, 'sine', delay, 0.04);
  });
}

export function playErrorDiscord() {
  // Dissonant tritone + minor second chord
  playTone(220, 220, 'sawtooth', 0, 0.05);
  playTone(311.13, 220, 'sawtooth', 15, 0.045);
  playTone(233.08, 240, 'triangle', 30, 0.045);
}

export function playSuccessChime() {
  playTone(523.25, 110, 'sine', 0, 0.05);
  playTone(659.25, 130, 'sine', 85, 0.05);
  playTone(783.99, 170, 'sine', 170, 0.055);
}
