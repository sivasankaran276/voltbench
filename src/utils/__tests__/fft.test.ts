import { describe, expect, it } from 'vitest';
import { FFT_MIN_DBV, computeFftSpectrum, largestPowerOfTwo } from '../fft';

function synthesizeSignal(
  sampleCount: number,
  sampleRateHz: number,
  fn: (t: number) => number,
): Float32Array {
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    out[i] = fn(i / sampleRateHz);
  }
  return out;
}

describe('Pure Radix-2 FFT Engine (fft.ts)', () => {
  it('detects a synthetic 100 Hz sine wave with accurate peak frequency, amplitude, and dBV', () => {
    const fs = 8000;
    const n = 1024;
    const amp = 5.0; // V peak -> 3.5355 Vrms -> ~10.97 dBV
    const samples = synthesizeSignal(n, fs, (t) => amp * Math.sin(2 * Math.PI * 100 * t));

    const res = computeFftSpectrum(samples, fs);

    expect(res.fftSize).toBe(1024);
    expect(res.isFlatOrDc).toBe(false);
    expect(Math.abs(res.peakFrequencyHz - 100)).toBeLessThan(0.6);
    expect(Math.abs(res.peakMagnitude - amp)).toBeLessThan(0.4);
    expect(Math.abs(res.peakVrms - amp / Math.SQRT2)).toBeLessThan(0.3);
    const expectedDbv = 20 * Math.log10(amp / Math.SQRT2);
    expect(Math.abs(res.peakDbv - expectedDbv)).toBeLessThan(0.7);
    expect(res.thdPercent).toBeLessThan(1.5);
  });

  it('detects a synthetic 1 kHz sine wave (1 Vrms = 0 dBV) accurately', () => {
    const fs = 16384;
    const n = 1024;
    const amp = Math.SQRT2; // 1.0 Vrms -> 0.0 dBV
    const samples = synthesizeSignal(n, fs, (t) => amp * Math.sin(2 * Math.PI * 1000 * t));

    const res = computeFftSpectrum(samples, fs);

    expect(res.fftSize).toBe(1024);
    expect(res.isFlatOrDc).toBe(false);
    expect(Math.abs(res.peakFrequencyHz - 1000)).toBeLessThan(1.0);
    expect(Math.abs(res.peakVrms - 1.0)).toBeLessThan(0.08);
    expect(Math.abs(res.peakDbv - 0.0)).toBeLessThan(0.6);
    expect(res.thdPercent).toBeLessThan(1.0);
  });

  it('detects multi-harmonic components and estimates THD% accurately', () => {
    // Choose exact bin alignment: fs = 10240 Hz, N = 1024 -> bin resolution = 10 Hz
    const fs = 10240;
    const n = 1024;
    const a1 = 4.0;
    const a2 = 1.2;
    const a3 = 0.4;
    const samples = synthesizeSignal(
      n,
      fs,
      (t) =>
        2.5 + // DC offset should not corrupt AC harmonics
        a1 * Math.sin(2 * Math.PI * 100 * t) +
        a2 * Math.sin(2 * Math.PI * 200 * t) +
        a3 * Math.sin(2 * Math.PI * 300 * t),
    );

    const res = computeFftSpectrum(samples, fs);

    expect(res.isFlatOrDc).toBe(false);
    expect(Math.abs(res.dcOffset - 2.5)).toBeLessThan(0.05);
    expect(Math.abs(res.peakFrequencyHz - 100)).toBeLessThan(0.2);

    const h2 = res.harmonics.find((h) => h.order === 2);
    const h3 = res.harmonics.find((h) => h.order === 3);
    expect(h2).toBeDefined();
    expect(h3).toBeDefined();
    expect(Math.abs((h2?.frequencyHz ?? 0) - 200)).toBeLessThan(1);
    expect(Math.abs((h3?.frequencyHz ?? 0) - 300)).toBeLessThan(1);
    expect(Math.abs((h2?.magnitude ?? 0) - a2)).toBeLessThan(0.05);
    expect(Math.abs((h3?.magnitude ?? 0) - a3)).toBeLessThan(0.05);

    const expectedThd = (Math.hypot(a2, a3) / a1) * 100; // 31.62%
    expect(Math.abs(res.thdPercent - expectedThd)).toBeLessThan(1.5);
  });

  it('handles non-power-of-two sample lengths by using the largest trailing power-of-two slice', () => {
    expect(largestPowerOfTwo(700)).toBe(512);
    expect(largestPowerOfTwo(300)).toBe(256);
    expect(largestPowerOfTwo(1)).toBe(0);

    const fs = 5120; // bin resolution = 10 Hz for N=512
    const samples: number[] = [];
    // Leading 188 samples of 50 Hz, trailing 512 samples of 250 Hz
    for (let i = 0; i < 188; i++) {
      samples.push(3 * Math.sin(2 * Math.PI * 50 * (i / fs)));
    }
    for (let i = 0; i < 512; i++) {
      samples.push(3 * Math.sin(2 * Math.PI * 250 * (i / fs)));
    }

    const res = computeFftSpectrum(samples, fs);
    expect(res.fftSize).toBe(512);
    expect(Math.abs(res.peakFrequencyHz - 250)).toBeLessThan(0.5);
  });

  it('guards flat DC, all-zero, empty, and non-finite buffers without NaN or -Infinity', () => {
    const cases = [
      computeFftSpectrum(new Float32Array(512), 4000),
      computeFftSpectrum(new Array<number>(300).fill(5.0), 4000),
      computeFftSpectrum([], 4000),
      computeFftSpectrum([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0], 4000),
      computeFftSpectrum(new Float32Array(64).fill(3.3), 0),
    ];

    for (const res of cases) {
      expect(res.isFlatOrDc).toBe(true);
      expect(res.peakFrequencyHz).toBe(0);
      expect(res.thdPercent).toBe(0);
      expect(Number.isFinite(res.peakDbv)).toBe(true);
      expect(res.peakDbv).toBeGreaterThanOrEqual(FFT_MIN_DBV);

      for (let i = 0; i < res.dbv.length; i++) {
        expect(Number.isFinite(res.frequencies[i])).toBe(true);
        expect(Number.isFinite(res.magnitudes[i])).toBe(true);
        expect(Number.isFinite(res.vrms[i])).toBe(true);
        expect(Number.isFinite(res.dbv[i])).toBe(true);
        expect(res.dbv[i]).toBeGreaterThanOrEqual(FFT_MIN_DBV);
      }
    }
  });
});
