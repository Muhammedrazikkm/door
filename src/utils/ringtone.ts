type BlockedListener = (blocked: boolean) => void;

const SAMPLE_RATE = 22050;

let sharedAudioCtx: AudioContext | null = null;
let incomingAudioEl: HTMLAudioElement | null = null;
let ringbackAudioEl: HTMLAudioElement | null = null;
let incomingWavUrl: string | null = null;
let ringbackWavUrl: string | null = null;

let unlockerRegistered = false;
let audioUnlocked = false;
let incomingRinging = false;
let ringbackPlaying = false;
let incomingBlocked = false;

let fallbackTimerId: number | null = null;
let vibrateTimerId: number | null = null;
const blockedListeners = new Set<BlockedListener>();

function notifyBlocked(blocked: boolean) {
  incomingBlocked = blocked;
  blockedListeners.forEach((fn) => fn(blocked));
}

export function subscribeRingtoneBlocked(listener: BlockedListener): () => void {
  blockedListeners.add(listener);
  listener(incomingBlocked);
  return () => {
    blockedListeners.delete(listener);
  };
}

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (sharedAudioCtx && sharedAudioCtx.state !== "closed") return sharedAudioCtx;
  const Ctx =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  try {
    sharedAudioCtx = new Ctx();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

interface ToneSegment {
  startSec: number;
  endSec: number;
  freqs: number[];
  gain: number;
}

function buildWavBlobUrl(durationSec: number, segments: ToneSegment[]): string | null {
  if (typeof Blob === "undefined" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
    return null;
  }

  const numSamples = Math.floor(SAMPLE_RATE * durationSec);
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // Standard 16-bit mono PCM WAV header
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < numSamples; i += 1) {
    const t = i / SAMPLE_RATE;
    let sample = 0;

    for (const seg of segments) {
      if (t >= seg.startSec && t < seg.endSec) {
        const localT = t - seg.startSec;
        const dur = seg.endSec - seg.startSec;
        const fadeIn = Math.min(1, localT / 0.015);
        const fadeOut = Math.min(1, (dur - localT) / 0.045);
        const env = fadeIn * fadeOut;

        let wave = 0;
        for (const f of seg.freqs) {
          wave += Math.sin(2 * Math.PI * f * localT);
        }
        wave /= Math.max(1, seg.freqs.length);
        sample += wave * seg.gain * env;
      }
    }

    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  return URL.createObjectURL(new Blob([buffer], { type: "audio/wav" }));
}

function getIncomingAudioEl(): HTMLAudioElement | null {
  if (typeof Audio === "undefined") return null;
  if (incomingAudioEl) return incomingAudioEl;

  if (!incomingWavUrl) {
    incomingWavUrl = buildWavBlobUrl(2.4, [
      { startSec: 0.0, endSec: 0.18, freqs: [659.25, 987.77], gain: 0.55 },
      { startSec: 0.2, endSec: 0.42, freqs: [830.61, 1318.51], gain: 0.55 },
      { startSec: 0.56, endSec: 0.74, freqs: [659.25, 987.77], gain: 0.55 },
      { startSec: 0.76, endSec: 1.06, freqs: [830.61, 1318.51], gain: 0.55 },
    ]);
  }
  if (!incomingWavUrl) return null;

  const el = new Audio(incomingWavUrl);
  el.loop = true;
  el.preload = "auto";
  el.volume = 0.9;
  incomingAudioEl = el;
  return el;
}

function getRingbackAudioEl(): HTMLAudioElement | null {
  if (typeof Audio === "undefined") return null;
  if (ringbackAudioEl) return ringbackAudioEl;

  if (!ringbackWavUrl) {
    ringbackWavUrl = buildWavBlobUrl(2.8, [
      { startSec: 0.0, endSec: 0.85, freqs: [440, 480], gain: 0.2 },
    ]);
  }
  if (!ringbackWavUrl) return null;

  const el = new Audio(ringbackWavUrl);
  el.loop = true;
  el.preload = "auto";
  el.volume = 0.65;
  ringbackAudioEl = el;
  return el;
}

function playWebAudioIncomingBurst() {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }
  if (ctx.state !== "running") return;

  const now = ctx.currentTime;
  const playDual = (f1: number, f2: number, start: number, dur: number) => {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(0.32, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    gain.connect(ctx.destination);

    [f1, f2].forEach((freq) => {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      osc.connect(gain);
      osc.start(start);
      osc.stop(start + dur);
    });
  };

  playDual(659.25, 987.77, now, 0.18);
  playDual(830.61, 1318.51, now + 0.2, 0.22);
  playDual(659.25, 987.77, now + 0.56, 0.18);
  playDual(830.61, 1318.51, now + 0.76, 0.3);
}

function startWebAudioFallbackLoop() {
  if (fallbackTimerId !== null) return;
  playWebAudioIncomingBurst();
  fallbackTimerId = window.setInterval(playWebAudioIncomingBurst, 2400);
}

function stopWebAudioFallbackLoop() {
  if (fallbackTimerId !== null) {
    window.clearInterval(fallbackTimerId);
    fallbackTimerId = null;
  }
}

function startVibrationLoop() {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  if (vibrateTimerId !== null) return;
  try {
    navigator.vibrate([320, 150, 320]);
    vibrateTimerId = window.setInterval(() => {
      try {
        navigator.vibrate([320, 150, 320]);
      } catch {
        // Ignore unsupported runtime vibration
      }
    }, 2400);
  } catch {
    // Ignore vibration errors
  }
}

function stopVibrationLoop() {
  if (vibrateTimerId !== null) {
    window.clearInterval(vibrateTimerId);
    vibrateTimerId = null;
  }
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(0);
    } catch {
      // Ignore
    }
  }
}

function attemptPlayIncomingAudio() {
  const el = getIncomingAudioEl();
  if (!el) {
    startWebAudioFallbackLoop();
    return;
  }

  el.muted = false;
  el.volume = 0.9;
  const playPromise = el.play();
  if (playPromise && typeof playPromise.then === "function") {
    playPromise
      .then(() => {
        notifyBlocked(false);
        stopWebAudioFallbackLoop();
      })
      .catch(() => {
        // If browser blocks HTMLAudio autoplay, fall back to unlocked AudioContext if running; otherwise prompt user
        const ctx = getOrCreateAudioContext();
        if (ctx && ctx.state === "running") {
          notifyBlocked(false);
          startWebAudioFallbackLoop();
        } else {
          notifyBlocked(true);
        }
      });
  }
}

/**
 * Unlocks AudioContext and primes the singleton ringtone <audio> elements
 * inside a genuine user gesture so later incoming calls ring immediately.
 */
export function unlockCallSound(): void {
  const ctx = getOrCreateAudioContext();
  if (ctx && ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }

  if (!audioUnlocked) {
    audioUnlocked = true;
    const targets = [getIncomingAudioEl(), getRingbackAudioEl()].filter(Boolean) as HTMLAudioElement[];
    for (const el of targets) {
      if (!el.paused) continue;
      try {
        el.muted = true;
        const p = el.play();
        if (p && typeof p.then === "function") {
          p.then(() => {
            if (!incomingRinging && el === incomingAudioEl) {
              el.pause();
              el.currentTime = 0;
              el.muted = false;
            } else if (!ringbackPlaying && el === ringbackAudioEl) {
              el.pause();
              el.currentTime = 0;
              el.muted = false;
            }
          }).catch(() => {
            el.muted = false;
          });
        } else {
          el.pause();
          el.currentTime = 0;
          el.muted = false;
        }
      } catch {
        el.muted = false;
      }
    }
  }

  if (incomingRinging && incomingBlocked) {
    attemptPlayIncomingAudio();
  }
}

export function registerCallSoundUnlocker(): void {
  if (unlockerRegistered || typeof window === "undefined") return;
  unlockerRegistered = true;

  const onGesture = () => {
    unlockCallSound();
  };

  window.addEventListener("pointerdown", onGesture, { passive: true });
  window.addEventListener("touchstart", onGesture, { passive: true });
  window.addEventListener("keydown", onGesture, { passive: true });
}

export function startIncomingRingtone(): void {
  registerCallSoundUnlocker();
  incomingRinging = true;
  startVibrationLoop();
  attemptPlayIncomingAudio();
}

export function stopIncomingRingtone(): void {
  incomingRinging = false;
  notifyBlocked(false);
  stopWebAudioFallbackLoop();
  stopVibrationLoop();

  if (incomingAudioEl) {
    try {
      incomingAudioEl.pause();
      incomingAudioEl.currentTime = 0;
    } catch {
      // Ignore
    }
  }
}

export function startOutgoingRingback(): void {
  registerCallSoundUnlocker();
  ringbackPlaying = true;
  const el = getRingbackAudioEl();
  if (!el) return;
  el.muted = false;
  el.volume = 0.65;
  el.play().catch(() => {});
}

export function stopOutgoingRingback(): void {
  ringbackPlaying = false;
  if (ringbackAudioEl) {
    try {
      ringbackAudioEl.pause();
      ringbackAudioEl.currentTime = 0;
    } catch {
      // Ignore
    }
  }
}
