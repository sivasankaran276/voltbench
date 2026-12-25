export const FFT_MIN_DBV = -120;

export interface FftHarmonic {
  order: number;
  binIndex: number;
  frequencyHz: number;
  magnitude: number;
  vrms: number;
  dbv: number;
}

export interface FftSpectrumResult {
  fftSize: number;
  sampleRateHz: number;
  binResolutionHz: number;
  nyquistHz: number;
  frequencies: Float32Array;
  magnitudes: Float32Array;
  vrms: Float32Array;
  dbv: Float32Array;
  dcOffset: number;
  peakFrequencyHz: number;
  peakMagnitude: number;
  peakVrms: number;
  peakDbv: number;
  peakBinIndex: number;
  thdPercent: number;
  harmonics: FftHarmonic[];
  isFlatOrDc: boolean;
}

const SQRT2 = Math.SQRT2;
const FLAT_MAG_THRESHOLD = 1e-4;
const MIN_DBV_LINEAR_FLOOR = 1e-6; // 20 * log10(1e-6) = -120 dBV

function safeFinite(v: number): number {
  return Number.isFinite(v) ? v : 0;
}

function linearMagToDbv(peakMagnitude: number): number {
  const rms = Math.max(peakMagnitude / SQRT2, MIN_DBV_LINEAR_FLOOR);
  const val = 20 * Math.log10(rms);
  if (!Number.isFinite(val)) return FFT_MIN_DBV;
  return Math.max(FFT_MIN_DBV, val);
}

/**
 * Returns the largest power of two <= length (or 0 if length < 2).
 */
export function largestPowerOfTwo(length: number): number {
  if (!Number.isFinite(length) || length < 2) return 0;
  let n = 1;
  while ((n << 1) <= length && (n << 1) > 0) {
    n <<= 1;
  }
  return n;
}

/**
 * In-place iterative Radix-2 Cooley-Tukey FFT on real/imaginary Float64Arrays of power-of-two length.
 */
function radix2FftInPlace(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  if (n <= 1) return;

  // Bit-reversal permutation
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    while ((j & bit) !== 0) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  // Cooley-Tukey butterfly stages
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const angleStep = (-2 * Math.PI) / size;
    const wStepRe = Math.cos(angleStep);
    const wStepIm = Math.sin(angleStep);

    for (let start = 0; start < n; start += size) {
      let wRe = 1;
      let wIm = 0;

      for (let k = 0; k < half; k++) {
        const evenIdx = start + k;
        const oddIdx = evenIdx + half;

        const oddRe = re[oddIdx];
        const oddIm = im[oddIdx];
        const tRe = wRe * oddRe - wIm * oddIm;
        const tIm = wRe * oddIm + wIm * oddRe;

        const evenRe = re[evenIdx];
        const evenIm = im[evenIdx];

        re[evenIdx] = evenRe + tRe;
        im[evenIdx] = evenIm + tIm;
        re[oddIdx] = evenRe - tRe;
        im[oddIdx] = evenIm - tIm;

        const nextWRe = wRe * wStepRe - wIm * wStepIm;
        wIm = wRe * wStepIm + wIm * wStepRe;
        wRe = nextWRe;
      }
    }
  }
}

function createEmptySpectrum(sampleRateHz: number): FftSpectrumResult {
  const safeFs = Number.isFinite(sampleRateHz) && sampleRateHz > 0 ? sampleRateHz : 0;
  return {
    fftSize: 0,
    sampleRateHz: safeFs,
    binResolutionHz: 0,
    nyquistHz: safeFs / 2,
    frequencies: new Float32Array(1),
    magnitudes: new Float32Array(1),
    vrms: new Float32Array(1),
    dbv: new Float32Array([FFT_MIN_DBV]),
    dcOffset: 0,
    peakFrequencyHz: 0,
    peakMagnitude: 0,
    peakVrms: 0,
    peakDbv: FFT_MIN_DBV,
    peakBinIndex: 0,
    thdPercent: 0,
    harmonics: [],
    isFlatOrDc: true,
  };
}

/**
 * Pure zero-dependency Radix-2 Cooley-Tukey FFT spectrum analyzer with Hann window.
 *
 * - For non-power-of-two inputs, takes the largest trailing power-of-two slice.
 * - Subtracts DC mean before windowing so DC offset never leaks into low-frequency AC bins.
 * - Calibrates single-sided peak amplitude using periodic Hann coherent gain (CG = 0.5).
 * - Computes dBV = 20 * log10(mag / sqrt(2)) floored at -120 dBV (never NaN or -Infinity).
 * - Estimates fundamental f0 (with log-parabolic sub-bin interpolation) and approximate THD%.
 */
export function computeFftSpectrum(
  samples: Float32Array | number[],
  sampleRateHz: number,
): FftSpectrumResult {
  if (!samples || samples.length < 2 || !Number.isFinite(sampleRateHz) || sampleRateHz <= 0) {
    return createEmptySpectrum(sampleRateHz);
  }

  const fftSize = largestPowerOfTwo(samples.length);
  if (fftSize < 2) {
    return createEmptySpectrum(sampleRateHz);
  }

  const startOffset = samples.length - fftSize;

  // 1. Compute DC mean over the trailing power-of-two window
  let sum = 0;
  for (let i = 0; i < fftSize; i++) {
    sum += safeFinite(samples[startOffset + i]);
  }
  const dcOffset = sum / fftSize;

  // 2. Apply periodic Hann window on DC-removed samples
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  const twoPiOverN = (2 * Math.PI) / fftSize;

  for (let i = 0; i < fftSize; i++) {
    const centered = safeFinite(samples[startOffset + i]) - dcOffset;
    const hann = 0.5 * (1 - Math.cos(twoPiOverN * i));
    re[i] = centered * hann;
    im[i] = 0;
  }

  // 3. In-place Radix-2 FFT
  radix2FftInPlace(re, im);

  // 4. Build single-sided spectrum (0 .. N/2)
  const halfN = fftSize >> 1;
  const binCount = halfN + 1;
  const binResolutionHz = sampleRateHz / fftSize;
  const nyquistHz = sampleRateHz * 0.5;

  const frequencies = new Float32Array(binCount);
  const magnitudes = new Float32Array(binCount);
  const vrms = new Float32Array(binCount);
  const dbv = new Float32Array(binCount);

  // Periodic Hann coherent gain = 0.5 -> single-sided peak amplitude scale = 2 / (N * 0.5) = 4 / N
  const acScale = 4 / fftSize;
  const nyquistScale = 2 / fftSize;

  // Bin 0 represents DC offset
  const dcMag = Math.abs(dcOffset);
  frequencies[0] = 0;
  magnitudes[0] = dcMag;
  vrms[0] = dcMag;
  dbv[0] = Math.max(
    FFT_MIN_DBV,
    20 * Math.log10(Math.max(dcMag, MIN_DBV_LINEAR_FLOOR)),
  );

  let peakBin = 0;
  let peakMag = 0;

  for (let k = 1; k <= halfN; k++) {
    const freq = k * binResolutionHz;
    const rawMag = Math.hypot(re[k], im[k]);
    const scale = k === halfN ? nyquistScale : acScale;
    const mag = safeFinite(rawMag * scale);

    frequencies[k] = freq;
    magnitudes[k] = mag;
    vrms[k] = mag / SQRT2;
    dbv[k] = linearMagToDbv(mag);

    if (mag > peakMag) {
      peakMag = mag;
      peakBin = k;
    }
  }

  // Guard flat / DC-only / zero buffers
  if (peakBin === 0 || peakMag < FLAT_MAG_THRESHOLD) {
    return {
      fftSize,
      sampleRateHz,
      binResolutionHz,
      nyquistHz,
      frequencies,
      magnitudes,
      vrms,
      dbv,
      dcOffset,
      peakFrequencyHz: 0,
      peakMagnitude: 0,
      peakVrms: 0,
      peakDbv: FFT_MIN_DBV,
      peakBinIndex: 0,
      thdPercent: 0,
      harmonics: [],
      isFlatOrDc: true,
    };
  }

  // 5. Log-parabolic sub-bin interpolation + Hann scalloping-loss compensation
  let interpolatedBin = peakBin;
  let subBinDelta = 0;
  if (peakBin >= 2 && peakBin < halfN) {
    const mLeft = magnitudes[peakBin - 1];
    const mCenter = magnitudes[peakBin];
    const mRight = magnitudes[peakBin + 1];
    if (mLeft > 1e-12 && mCenter > 1e-12 && mRight > 1e-12) {
      const y1 = Math.log(mLeft);
      const y2 = Math.log(mCenter);
      const y3 = Math.log(mRight);
      const denom = y1 - 2 * y2 + y3;
      if (Number.isFinite(denom) && Math.abs(denom) > 1e-12) {
        subBinDelta = Math.max(-0.5, Math.min(0.5, (0.5 * (y1 - y3)) / denom));
        interpolatedBin = peakBin + subBinDelta;
      }
    }
  }

  // Periodic Hann main-lobe attenuation at offset delta in [-0.5, 0.5]: sinc(delta) / (1 - delta^2)
  const hannScallopFactor =
    Math.abs(subBinDelta) < 1e-6
      ? 1
      : (Math.sin(Math.PI * subBinDelta) / (Math.PI * subBinDelta)) /
        (1 - subBinDelta * subBinDelta);
  const compensatedPeakMag = hannScallopFactor > 0.5 ? peakMag / hannScallopFactor : peakMag;

  const peakFrequencyHz = Math.max(0, interpolatedBin * binResolutionHz);
  const peakVrms = compensatedPeakMag / SQRT2;
  const peakDbv = linearMagToDbv(compensatedPeakMag);

  // 6. Harmonic detection (H2..H5) & approximate THD%
  const harmonics: FftHarmonic[] = [];
  let harmonicPowerSum = 0;

  for (let order = 2; order <= 5; order++) {
    const targetFreq = peakFrequencyHz * order;
    if (targetFreq >= nyquistHz * 0.995) break;

    const targetBin = Math.round(targetFreq / binResolutionHz);
    // Stay clear of fundamental's Hann main-lobe leakage (±2 bins)
    if (targetBin - peakBin <= 2 || targetBin > halfN) continue;

    const lo = Math.max(peakBin + 2, targetBin - 1);
    const hi = Math.min(halfN, targetBin + 1);
    let bestBin = targetBin;
    let bestMag = 0;
    for (let b = lo; b <= hi; b++) {
      if (magnitudes[b] > bestMag) {
        bestMag = magnitudes[b];
        bestBin = b;
      }
    }

    if (bestMag > peakMag * 1e-3) {
      harmonicPowerSum += bestMag * bestMag;
      if (bestMag >= peakMag * 0.015) {
        harmonics.push({
          order,
          binIndex: bestBin,
          frequencyHz: frequencies[bestBin],
          magnitude: bestMag,
          vrms: bestMag / SQRT2,
          dbv: linearMagToDbv(bestMag),
        });
      }
    }
  }

  const thdPercent =
    compensatedPeakMag > 1e-9 ? Math.min(999, (Math.sqrt(harmonicPowerSum) / compensatedPeakMag) * 100) : 0;

  return {
    fftSize,
    sampleRateHz,
    binResolutionHz,
    nyquistHz,
    frequencies,
    magnitudes,
    vrms,
    dbv,
    dcOffset,
    peakFrequencyHz,
    peakMagnitude: compensatedPeakMag,
    peakVrms,
    peakDbv,
    peakBinIndex: peakBin,
    thdPercent: safeFinite(thdPercent),
    harmonics,
    isFlatOrDc: false,
  };
}
