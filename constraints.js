import { LEFT, RIGHT, destHandForThrow, effectiveSwitchRepeat } from './mhn.js';
import { mod } from './utils.js';

const GIVE_UP_THRESHOLD = 4000;

// Parses an optional throw-height constraint string ('' -> null, integer or single letter a-z/A-Z).
export function parseConstraint(raw) {
  const str = String(raw ?? '').trim();
  if (str === '') {
    return null;
  }
  if (/^\d+$/.test(str)) {
    return parseInt(str, 10);
  }
  if (/^[a-z]$/i.test(str)) {
    return str.toLowerCase().charCodeAt(0) - 97 + 10;
  }
  return Number.NaN;
}

// Returns { minThrow, maxThrow } across the pattern (treating empty active beats as 0).
export function getThrowExtremes(mhn) {
  let minVal = Infinity;
  let maxVal = 0;
  const P = mhn.period;

  if (mhn.mode === 'sync') {
    for (let t = 0; t < P; t += 2) {
      for (const h of [LEFT, RIGHT]) {
        const list = mhn.cells[h][t];
        if (list.length === 0) {
          minVal = Math.min(minVal, 0);
        } else {
          for (const thr of list) {
            minVal = Math.min(minVal, thr.value);
            maxVal = Math.max(maxVal, thr.value);
          }
        }
      }
    }
  } else if (mhn.mode === 'async') {
    for (let t = 0; t < P; t++) {
      const h = (t % 2 === 0) ? RIGHT : LEFT;
      const list = mhn.cells[h][t];
      if (list.length === 0) {
        minVal = Math.min(minVal, 0);
      } else {
        for (const thr of list) {
          minVal = Math.min(minVal, thr.value);
          maxVal = Math.max(maxVal, thr.value);
        }
      }
    }
  } else {
    // Mixed: empty beats that are NOT immediately after a sync pair represent '0'.
    for (let t = 0; t < P; ) {
      const L = mhn.cells[LEFT][t];
      const R = mhn.cells[RIGHT][t];
      if (L.length > 0 && R.length > 0) {
        for (const thr of L) {
          minVal = Math.min(minVal, thr.value);
          maxVal = Math.max(maxVal, thr.value);
        }
        for (const thr of R) {
          minVal = Math.min(minVal, thr.value);
          maxVal = Math.max(maxVal, thr.value);
        }
        const nextEmpty = t + 1 < P && mhn.cells[LEFT][t + 1].length === 0 && mhn.cells[RIGHT][t + 1].length === 0;
        t += nextEmpty ? 2 : 1;
      } else if (L.length === 0 && R.length === 0) {
        minVal = Math.min(minVal, 0);
        t += 1;
      } else {
        const list = L.length > 0 ? L : R;
        for (const thr of list) {
          minVal = Math.min(minVal, thr.value);
          maxVal = Math.max(maxVal, thr.value);
        }
        t += 1;
      }
    }
  }

  if (minVal === Infinity) {
    minVal = 0;
  }
  return { minThrow: minVal, maxThrow: maxVal };
}

export function constraintsSatisfied(mhn, minThrow, maxThrow) {
  const { minThrow: actualMin, maxThrow: actualMax } = getThrowExtremes(mhn);
  if (minThrow !== null && actualMin < minThrow) {
    return false;
  }
  if (maxThrow !== null && actualMax > maxThrow) {
    return false;
  }
  return true;
}

// Collects references to all non-zero throws in `mhn`.
function listNonZeroThrows(mhn) {
  const list = [];
  for (let t = 0; t < mhn.period; t++) {
    for (let h = 0; h < 2; h++) {
      const cell = mhn.cells[h][t];
      for (let i = 0; i < cell.length; i++) {
        if (cell[i].value > 0) {
          list.push({ hand: h, beat: t, idx: i, thr: cell[i] });
        }
      }
    }
  }
  return list;
}

// Performs a valid landing-site swap between two throws (with `bShift` period offset on `b`)
// preserving exact ball count, validity, and pattern mode (async / sync / mixed).
function executeLandingSwap(mhn, a, b, bShift) {
  const P = mhn.period;
  const sr = effectiveSwitchRepeat(mhn);
  const tA = a.beat;
  const tB = b.beat + bShift * P;

  const landA = tA + a.thr.value;
  const landB = tB + b.thr.value;

  const newValA = landB - tA;
  const newValB = landA - tB;

  const minStep = mhn.mode === 'sync' ? 2 : 1;
  if (newValA < minStep || newValB < minStep) {
    return false;
  }
  if (mhn.mode === 'sync' && (newValA % 2 !== 0 || newValB % 2 !== 0)) {
    return false;
  }

  if (mhn.mode === 'async') {
    a.thr.value = newValA;
    a.thr.crosses = false;
    b.thr.value = newValB;
    b.thr.crosses = false;
    return true;
  }

  // Exact destination hands at absolute times landA and landB.
  const destHandAt = (srcHand, srcBeat, val, crosses) => {
    let dh = destHandForThrow(srcHand, val, crosses);
    if (sr) {
      const wraps = Math.floor((srcBeat + val) / P) - Math.floor(srcBeat / P);
      if (mod(wraps, 2) === 1) {
        dh = 1 - dh;
      }
    }
    return dh;
  };

  const destHandA = destHandAt(a.hand, tA, a.thr.value, a.thr.crosses);
  const destHandB = destHandAt(b.hand, tB, b.thr.value, b.thr.crosses);

  // When a takes b's landing (destHandB, landB) and b takes a's landing (destHandA, landA):
  const natA = destHandForThrow(a.hand, newValA, false);
  const natB = destHandForThrow(b.hand, newValB, false);

  a.thr.value = newValA;
  a.thr.crosses = natA !== destHandB;
  b.thr.value = newValB;
  b.thr.crosses = natB !== destHandA;
  return true;
}

// Attempts to lower throws above `maxVal` via valid landing-site swaps.
export function applyMaxConstraint(mhn, maxVal) {
  const P = mhn.period;
  const minStep = mhn.mode === 'sync' ? 2 : 1;
  const throws = listNonZeroThrows(mhn);
  if (throws.length < 2) {
    return;
  }

  for (let step = 0; step < GIVE_UP_THRESHOLD; step++) {
    let highest = throws[0];
    for (let i = 1; i < throws.length; i++) {
      if (throws[i].thr.value > highest.thr.value) {
        highest = throws[i];
      }
    }
    if (highest.thr.value <= maxVal) {
      return;
    }

    const tA = highest.beat;
    const landA = tA + highest.thr.value;
    let bestCandidate = null;
    let bestScore = Infinity;

    for (const cand of throws) {
      if (cand === highest) {
        continue;
      }
      // Find shift k so tB = cand.beat + k * P lies strictly in (tA, landA).
      const minK = Math.floor((tA - cand.beat) / P) + 1;
      for (let k = minK; ; k++) {
        const tB = cand.beat + k * P;
        if (tB >= landA) {
          break;
        }
        const landB = tB + cand.thr.value;
        const newValA = landB - tA;
        const newValB = landA - tB;
        if (newValA >= minStep && newValB >= minStep && newValA < highest.thr.value && newValB < highest.thr.value) {
          if (mhn.mode === 'sync' && (newValA % 2 !== 0 || newValB % 2 !== 0)) {
            continue;
          }
          const score = Math.max(newValA, newValB);
          if (score < bestScore) {
            bestScore = score;
            bestCandidate = { cand, k };
          }
        }
      }
    }

    if (!bestCandidate) {
      return;
    }
    executeLandingSwap(mhn, highest, bestCandidate.cand, bestCandidate.k);
  }
}

// Attempts to raise throws below `minVal` via valid landing-site swaps.
export function applyMinConstraint(mhn, minVal, maxVal = null) {
  const P = mhn.period;
  const throws = listNonZeroThrows(mhn);
  if (throws.length < 2) {
    return;
  }

  for (let step = 0; step < GIVE_UP_THRESHOLD; step++) {
    let lowest = throws[0];
    for (let i = 1; i < throws.length; i++) {
      if (throws[i].thr.value < lowest.thr.value) {
        lowest = throws[i];
      }
    }
    if (lowest.thr.value >= minVal) {
      return;
    }

    const tB = lowest.beat;
    const landB = tB + lowest.thr.value;
    let bestCandidate = null;
    let bestScore = -1;

    for (const cand of throws) {
      if (cand === lowest) {
        continue;
      }
      // Shift cand backwards before tB while its landing still exceeds landB.
      const maxK = Math.ceil((tB - cand.beat) / P) - 1;
      for (let k = maxK; ; k--) {
        const tA = cand.beat + k * P;
        const landA = tA + cand.thr.value;
        if (landA <= landB) {
          break;
        }
        if (tA >= tB) {
          continue;
        }
        const newValA = landB - tA;
        const newValB = landA - tB;
        if (newValA > lowest.thr.value && newValB > lowest.thr.value) {
          if (mhn.mode === 'sync' && (newValA % 2 !== 0 || newValB % 2 !== 0)) {
            continue;
          }
          if (maxVal !== null && (newValA > maxVal || newValB > maxVal)) {
            continue;
          }
          const score = Math.min(newValA, newValB);
          if (score > bestScore) {
            bestScore = score;
            bestCandidate = { cand, k };
          }
        }
      }
    }

    if (!bestCandidate) {
      return;
    }
    // Note: pass (cand at shift 0, lowest at shift -k) so executeLandingSwap uses relative shift!
    executeLandingSwap(mhn, bestCandidate.cand, lowest, -bestCandidate.k);
  }
}

export function applyThrowConstraints(mhn, minThrow, maxThrow) {
  if (maxThrow !== null) {
    applyMaxConstraint(mhn, maxThrow);
  }
  if (minThrow !== null) {
    applyMinConstraint(mhn, minThrow, maxThrow);
  }
  if (maxThrow !== null) {
    applyMaxConstraint(mhn, maxThrow);
  }
  // Keep each cell sorted descending for tidy display.
  for (let h = 0; h < 2; h++) {
    for (let t = 0; t < mhn.period; t++) {
      mhn.cells[h][t].sort((a, b) => b.value - a.value || (a.crosses ? 1 : 0) - (b.crosses ? 1 : 0));
    }
  }
}
