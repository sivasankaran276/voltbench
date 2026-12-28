/**
 * Web Audio API 2 kHz continuity buzzer engine for VoltBench's handheld DMM.
 * Safe in headless/SSR/Vitest environments and automatically respects mute state.
 */

export interface ContinuityBeeper {
  setActive: (active: boolean) => void;
  setMuted: (muted: boolean) => void;
  isMuted: () => boolean;
  dispose: () => void;
}

const CONTINUITY_FREQ_HZ = 2000;
const CONTINUITY_GAIN = 0.07;

type AudioContextCtor = typeof AudioContext;

function getAudioContextConstructor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

export function createContinuityBeeper(initialMuted = false): ContinuityBeeper {
  let ctx: AudioContext | null = null;
  let osc: OscillatorNode | null = null;
  let gain: GainNode | null = null;
  let muted = initialMuted;
  let active = false;
  let disposed = false;

  const ensureNodes = (): boolean => {
    if (disposed) return false;
    if (ctx && osc && gain) return true;
    const Ctor = getAudioContextConstructor();
    if (!Ctor) return false;
    try {
      ctx = new Ctor();
      osc = ctx.createOscillator();
      gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(CONTINUITY_FREQ_HZ, ctx.currentTime);
      gain.gain.setValueAtTime(0, ctx.currentTime);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      return true;
    } catch {
      ctx = null;
      osc = null;
      gain = null;
      return false;
    }
  };

  const syncTone = () => {
    if (disposed) return;
    const shouldSound = active && !muted;
    if (shouldSound) {
      if (!ensureNodes() || !ctx || !gain) return;
      try {
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
        const now = ctx.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(gain.gain.value, now);
        gain.gain.linearRampToValueAtTime(CONTINUITY_GAIN, now + 0.015);
      } catch {
        // Ignore audio scheduling errors in restricted browser contexts
      }
    } else if (ctx && gain) {
      try {
        const now = ctx.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(gain.gain.value, now);
        gain.gain.linearRampToValueAtTime(0, now + 0.02);
      } catch {
        // Ignore audio scheduling errors
      }
    }
  };

  return {
    setActive(nextActive: boolean) {
      if (active === nextActive) return;
      active = nextActive;
      syncTone();
    },
    setMuted(nextMuted: boolean) {
      if (muted === nextMuted) return;
      muted = nextMuted;
      syncTone();
    },
    isMuted() {
      return muted;
    },
    dispose() {
      disposed = true;
      active = false;
      try {
        if (gain && ctx) {
          gain.gain.setValueAtTime(0, ctx.currentTime);
        }
        osc?.stop();
        osc?.disconnect();
        gain?.disconnect();
        if (ctx && ctx.state !== 'closed') {
          void ctx.close();
        }
      } catch {
        // Ignore cleanup errors
      }
      osc = null;
      gain = null;
      ctx = null;
    },
  };
}
