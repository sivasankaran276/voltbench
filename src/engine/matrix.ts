export type LinearSolveResult =
  | {
      ok: true;
      solution: number[];
    }
  | {
      ok: false;
      singular: true;
      pivotRow: number;
      reason: string;
    };

export function createZeroMatrix(size: number): number[][] {
  return Array.from({ length: size }, () => new Array<number>(size).fill(0));
}

export function createZeroVector(size: number): number[] {
  return new Array<number>(size).fill(0);
}

/**
 * Solves the dense linear system A * x = b using Gaussian elimination with
 * partial pivoting and explicit singular matrix detection.
 *
 * Does not mutate the input matrix `A` or right-hand-side vector `b`.
 */
export function solveLinearSystem(
  A: readonly (readonly number[])[],
  b: readonly number[],
  pivotTolerance = 1e-12,
): LinearSolveResult {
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

  // Deep-clone A and b so callers can inspect or reuse inputs safely.
  const M: number[][] = new Array(n);
  const rhs: number[] = new Array(n);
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
    const copy = new Array<number>(n);
    for (let j = 0; j < n; j++) {
      const val = row[j];
      if (!Number.isFinite(val)) {
        return {
          ok: false,
          singular: true,
          pivotRow: i,
          reason: `Non-finite matrix entry at (${i}, ${j})`,
        };
      }
      copy[j] = val;
    }
    M[i] = copy;

    const rhsVal = b[i];
    if (!Number.isFinite(rhsVal)) {
      return {
        ok: false,
        singular: true,
        pivotRow: i,
        reason: `Non-finite RHS entry at index ${i}`,
      };
    }
    rhs[i] = rhsVal;
  }

  // Forward elimination with partial pivoting
  for (let k = 0; k < n; k++) {
    let pivotRow = k;
    let maxAbs = Math.abs(M[k][k]);

    for (let i = k + 1; i < n; i++) {
      const candidate = Math.abs(M[i][k]);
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
        reason: `Singular or ill-conditioned matrix at column ${k} (|pivot| = ${maxAbs.toExponential(3)})`,
      };
    }

    if (pivotRow !== k) {
      const tmpRow = M[k];
      M[k] = M[pivotRow];
      M[pivotRow] = tmpRow;

      const tmpVal = rhs[k];
      rhs[k] = rhs[pivotRow];
      rhs[pivotRow] = tmpVal;
    }

    const pivot = M[k][k];
    const rowK = M[k];

    for (let i = k + 1; i < n; i++) {
      const rowI = M[i];
      const factor = rowI[k] / pivot;
      if (factor === 0) continue;

      rowI[k] = 0;
      for (let j = k + 1; j < n; j++) {
        rowI[j] -= factor * rowK[j];
      }
      rhs[i] -= factor * rhs[k];
    }
  }

  // Back substitution
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    const rowI = M[i];
    let sum = rhs[i];
    for (let j = i + 1; j < n; j++) {
      sum -= rowI[j] * x[j];
    }
    const val = sum / rowI[i];
    if (!Number.isFinite(val)) {
      return {
        ok: false,
        singular: true,
        pivotRow: i,
        reason: `Numerical overflow during back substitution at row ${i}`,
      };
    }
    x[i] = val;
  }

  return { ok: true, solution: x };
}
