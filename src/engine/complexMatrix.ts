export interface Complex {
  re: number;
  im: number;
}

export const COMPLEX_ZERO: Complex = Object.freeze({ re: 0, im: 0 });
export const COMPLEX_ONE: Complex = Object.freeze({ re: 1, im: 0 });

export function complex(re: number, im = 0): Complex {
  return { re, im };
}

export function cAdd(a: Complex, b: Complex): Complex {
  return { re: a.re + b.re, im: a.im + b.im };
}

export function cSub(a: Complex, b: Complex): Complex {
  return { re: a.re - b.re, im: a.im - b.im };
}

export function cMul(a: Complex, b: Complex): Complex {
  return {
    re: a.re * b.re - a.im * b.im,
    im: a.re * b.im + a.im * b.re,
  };
}

/**
 * Numerically stable complex division using Smith's scaling formula
 * to avoid intermediate overflow/underflow for extreme exponents.
 */
export function cDiv(a: Complex, b: Complex): Complex {
  const absRe = Math.abs(b.re);
  const absIm = Math.abs(b.im);
  if (absRe === 0 && absIm === 0) {
    return { re: Number.NaN, im: Number.NaN };
  }
  if (absRe >= absIm) {
    const r = b.im / b.re;
    const denom = b.re + b.im * r;
    return {
      re: (a.re + a.im * r) / denom,
      im: (a.im - a.re * r) / denom,
    };
  }
  const r = b.re / b.im;
  const denom = b.im + b.re * r;
  return {
    re: (a.re * r + a.im) / denom,
    im: (a.im * r - a.re) / denom,
  };
}

export function cAbs(a: Complex): number {
  return Math.hypot(a.re, a.im);
}

export function cArgRad(a: Complex): number {
  return Math.atan2(a.im, a.re);
}

export function cArgDeg(a: Complex): number {
  return (Math.atan2(a.im, a.re) * 180) / Math.PI;
}

export function cIsFinite(a: Complex): boolean {
  return Number.isFinite(a.re) && Number.isFinite(a.im);
}

export function createZeroComplexMatrix(size: number): Complex[][] {
  return Array.from({ length: size }, () =>
    Array.from({ length: size }, () => ({ re: 0, im: 0 })),
  );
}

export function createZeroComplexVector(size: number): Complex[] {
  return Array.from({ length: size }, () => ({ re: 0, im: 0 }));
}

export type ComplexLinearSolveResult =
  | {
      ok: true;
      solution: Complex[];
    }
  | {
      ok: false;
      singular: true;
      pivotRow: number;
      reason: string;
    };

/**
 * Solves the dense complex linear system A * x = b using Gaussian elimination
 * with partial pivoting by complex magnitude `hypot(re, im)` and Smith's
 * scaled complex division.
 *
 * Uses paired Float64Array rows internally for O(1) row swaps and zero inner-loop
 * object allocation. Does not mutate inputs `A` or `b`.
 */
export function solveComplexLinearSystem(
  A: readonly (readonly Complex[])[],
  b: readonly Complex[],
  pivotTolerance = 1e-12,
): ComplexLinearSolveResult {
  const n = A.length;
  if (n === 0) {
    return { ok: true, solution: [] };
  }
  if (b.length !== n) {
    return {
      ok: false,
      singular: true,
      pivotRow: 0,
      reason: `Dimension mismatch: matrix is ${n}x${n} but RHS has length ${b.length}`,
    };
  }

  const mRe: Float64Array[] = new Array(n);
  const mIm: Float64Array[] = new Array(n);
  const rhsRe = new Float64Array(n);
  const rhsIm = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const row = A[i];
    if (row.length !== n) {
      return {
        ok: false,
        singular: true,
        pivotRow: i,
        reason: `Row ${i} has length ${row.length}, expected ${n}`,
      };
    }
    const rRe = new Float64Array(n);
    const rIm = new Float64Array(n);
    for (let j = 0; j < n; j++) {
      const entry = row[j];
      if (!Number.isFinite(entry.re) || !Number.isFinite(entry.im)) {
        return {
          ok: false,
          singular: true,
          pivotRow: i,
          reason: `Non-finite complex matrix entry at (${i}, ${j})`,
        };
      }
      rRe[j] = entry.re;
      rIm[j] = entry.im;
    }
    mRe[i] = rRe;
    mIm[i] = rIm;

    const rhsEntry = b[i];
    if (!Number.isFinite(rhsEntry.re) || !Number.isFinite(rhsEntry.im)) {
      return {
        ok: false,
        singular: true,
        pivotRow: i,
        reason: `Non-finite complex RHS entry at index ${i}`,
      };
    }
    rhsRe[i] = rhsEntry.re;
    rhsIm[i] = rhsEntry.im;
  }

  // Forward elimination with partial pivoting by complex magnitude
  for (let k = 0; k < n; k++) {
    let pivotRow = k;
    let maxAbs = Math.hypot(mRe[k][k], mIm[k][k]);

    for (let i = k + 1; i < n; i++) {
      const candidate = Math.hypot(mRe[i][k], mIm[i][k]);
      if (candidate > maxAbs) {
        maxAbs = candidate;
        pivotRow = i;
      }
    }

    if (!Number.isFinite(maxAbs) || maxAbs < pivotTolerance) {
      return {
        ok: false,
        singular: true,
        pivotRow: k,
        reason: `Singular or ill-conditioned complex matrix at column ${k} (|pivot| = ${maxAbs.toExponential(3)})`,
      };
    }

    if (pivotRow !== k) {
      const tmpRe = mRe[k];
      const tmpIm = mIm[k];
      mRe[k] = mRe[pivotRow];
      mIm[k] = mIm[pivotRow];
      mRe[pivotRow] = tmpRe;
      mIm[pivotRow] = tmpIm;

      const tmpRhsRe = rhsRe[k];
      const tmpRhsIm = rhsIm[k];
      rhsRe[k] = rhsRe[pivotRow];
      rhsIm[k] = rhsIm[pivotRow];
      rhsRe[pivotRow] = tmpRhsRe;
      rhsIm[pivotRow] = tmpRhsIm;
    }

    const rowKRe = mRe[k];
    const rowKIm = mIm[k];
    const pRe = rowKRe[k];
    const pIm = rowKIm[k];
    const pAbsRe = Math.abs(pRe);
    const pAbsIm = Math.abs(pIm);
    const pUseRe = pAbsRe >= pAbsIm;
    const pRatio = pUseRe ? pIm / pRe : pRe / pIm;
    const pDenom = pUseRe ? pRe + pIm * pRatio : pIm + pRe * pRatio;

    const bKRe = rhsRe[k];
    const bKIm = rhsIm[k];

    for (let i = k + 1; i < n; i++) {
      const rowIRe = mRe[i];
      const rowIIm = mIm[i];
      const aRe = rowIRe[k];
      const aIm = rowIIm[k];
      if (aRe === 0 && aIm === 0) continue;

      const fRe = pUseRe ? (aRe + aIm * pRatio) / pDenom : (aRe * pRatio + aIm) / pDenom;
      const fIm = pUseRe ? (aIm - aRe * pRatio) / pDenom : (aIm * pRatio - aRe) / pDenom;

      rowIRe[k] = 0;
      rowIIm[k] = 0;

      for (let j = k + 1; j < n; j++) {
        const kRe = rowKRe[j];
        const kIm = rowKIm[j];
        rowIRe[j] -= fRe * kRe - fIm * kIm;
        rowIIm[j] -= fRe * kIm + fIm * kRe;
      }

      rhsRe[i] -= fRe * bKRe - fIm * bKIm;
      rhsIm[i] -= fRe * bKIm + fIm * bKRe;
    }
  }

  // Back substitution
  const solRe = new Float64Array(n);
  const solIm = new Float64Array(n);

  for (let i = n - 1; i >= 0; i--) {
    const rowIRe = mRe[i];
    const rowIIm = mIm[i];
    let sumRe = rhsRe[i];
    let sumIm = rhsIm[i];

    for (let j = i + 1; j < n; j++) {
      const aRe = rowIRe[j];
      const aIm = rowIIm[j];
      const xRe = solRe[j];
      const xIm = solIm[j];
      sumRe -= aRe * xRe - aIm * xIm;
      sumIm -= aRe * xIm + aIm * xRe;
    }

    const dRe = rowIRe[i];
    const dIm = rowIIm[i];
    const dAbsRe = Math.abs(dRe);
    const dAbsIm = Math.abs(dIm);
    if (dAbsRe === 0 && dAbsIm === 0) {
      return {
        ok: false,
        singular: true,
        pivotRow: i,
        reason: `Zero diagonal pivot during back substitution at row ${i}`,
      };
    }

    let xRe: number;
    let xIm: number;
    if (dAbsRe >= dAbsIm) {
      const r = dIm / dRe;
      const denom = dRe + dIm * r;
      xRe = (sumRe + sumIm * r) / denom;
      xIm = (sumIm - sumRe * r) / denom;
    } else {
      const r = dRe / dIm;
      const denom = dIm + dRe * r;
      xRe = (sumRe * r + sumIm) / denom;
      xIm = (sumIm * r - sumRe) / denom;
    }

    if (!Number.isFinite(xRe) || !Number.isFinite(xIm)) {
      return {
        ok: false,
        singular: true,
        pivotRow: i,
        reason: `Numerical overflow during complex back substitution at row ${i}`,
      };
    }

    solRe[i] = xRe;
    solIm[i] = xIm;
  }

  const solution: Complex[] = new Array(n);
  for (let i = 0; i < n; i++) {
    solution[i] = { re: solRe[i], im: solIm[i] };
  }

  return { ok: true, solution };
}
