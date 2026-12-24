/** Subtle Web Audio API feedback chimes (no external audio assets required). */

let audioCtx = null;

function getCtx() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function scheduleTone(ctx, freq, startOffset, duration, type, gainVal) {
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
    gain.gain.setValueAtTime(0.001, ctx.currentTime + startOffset);
    gain.gain.exponentialRampToValueAtTime(gainVal, ctx.currentTime + startOffset + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + startOffset);
    osc.stop(ctx.currentTime + startOffset + duration + 0.02);
  } catch {
    // ignore audio restrictions
  }
}

function playTone(freq, startOffset, duration, type = 'sine', gainVal = 0.08) {
  const ctx = getCtx();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().then(() => scheduleTone(ctx, freq, startOffset, duration, type, gainVal)).catch(() => {});
  } else {
    scheduleTone(ctx, freq, startOffset, duration, type, gainVal);
  }
}

export function playCorrectSound(enabled = true) {
  if (!enabled) return;
  playTone(523.25, 0, 0.12, 'triangle', 0.09); // C5
  playTone(659.25, 0.09, 0.18, 'triangle', 0.09); // E5
}

export function playWrongSound(enabled = true) {
  if (!enabled) return;
  playTone(260, 0, 0.14, 'sine', 0.08);
  playTone(210, 0.1, 0.2, 'sine', 0.07);
}

export function playCompleteSound(enabled = true) {
  if (!enabled) return;
  playTone(523.25, 0, 0.14, 'triangle', 0.09);
  playTone(659.25, 0.1, 0.14, 'triangle', 0.09);
  playTone(783.99, 0.2, 0.16, 'triangle', 0.09);
  playTone(1046.5, 0.3, 0.28, 'triangle', 0.1);
}
