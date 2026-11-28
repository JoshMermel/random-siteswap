import { mod } from './utils.js';

export const LEFT = 0;
export const RIGHT = 1;

// JugglingLab destination hand rule:
// Even throws stay on the same hand, odd throws cross; 'x' flips destination hand.
export function destHandForThrow(srcHand, value, crosses) {
  let dest = (value % 2 === 0) ? srcHand : (1 - srcHand);
  if (crosses) {
    dest = 1 - dest;
  }
  return dest;
}

// Destination (hand, beat) modulo `period`, accounting for switch-repeat mirror flips.
export function destCellForThrow(srcHand, srcBeat, value, crosses, period, switchRepeat) {
  let destHand = destHandForThrow(srcHand, value, crosses);
  const rawDest = srcBeat + value;
  const wraps = Math.floor(rawDest / period);
  if (switchRepeat && wraps % 2 === 1) {
    destHand = 1 - destHand;
  }
  return { hand: destHand, beat: mod(rawDest, period) };
}

export function toTossChar(value) {
  if (value >= 0 && value <= 9) {
    return String.fromCharCode(value + 48);
  }
  if (value >= 10 && value <= 35) {
    return String.fromCharCode(value + 97 - 10);
  }
  return `{${value}}`;
}

export function formatMhnThrow(thr) {
  return toTossChar(thr.value) + (thr.crosses ? 'x' : '');
}

export function formatMhnBeat(throws) {
  if (!throws || throws.length === 0) {
    return '0';
  }
  if (throws.length === 1) {
    return formatMhnThrow(throws[0]);
  }
  let inner = '';
  for (let i = 0; i < throws.length; i++) {
    const text = formatMhnThrow(throws[i]);
    // Guard against throw-33 'x' attaching to the preceding throw inside [...].
    if (i > 0 && text.startsWith('x')) {
      inner += ' ';
    }
    inner += text;
  }
  return `[${inner}]`;
}

// Returns true if the MHN pattern implicitly uses switch-repeat (odd-period vanilla async)
// or explicitly has switchRepeat enabled, matching JugglingLab's SiteswapPattern.kt rule.
export function effectiveSwitchRepeat(mhn) {
  if (mhn.switchRepeat) {
    return true;
  }
  return Boolean(mhn.isVanillaAsync) && (mhn.period % 2 === 1);
}

// Expands an MHN pattern (handling implicit odd-period async symmetry or explicit '*')
// into a concrete full-period 2-hand matrix `cells[2][fullPeriod]`.
export function expandMhn(mhn) {
  const sr = effectiveSwitchRepeat(mhn);
  const P = mhn.period;
  if (!sr) {
    return {
      period: P,
      cells: [
        mhn.cells[LEFT].map(b => b.map(t => ({ ...t }))),
        mhn.cells[RIGHT].map(b => b.map(t => ({ ...t }))),
      ],
    };
  }
  const left = [];
  const right = [];
  for (let t = 0; t < P; t++) {
    left.push(mhn.cells[LEFT][t].map(x => ({ ...x })));
    right.push(mhn.cells[RIGHT][t].map(x => ({ ...x })));
  }
  for (let t = 0; t < P; t++) {
    left.push(mhn.cells[RIGHT][t].map(x => ({ ...x })));
    right.push(mhn.cells[LEFT][t].map(x => ({ ...x })));
  }
  return { period: P * 2, cells: [left, right] };
}

// Validates that ups === downs on every (hand, beat) and every non-zero throw has value >= 1.
export function isValidMhn(mhn) {
  if (!mhn || mhn.period <= 0) {
    return false;
  }
  const P = mhn.period;
  const sr = effectiveSwitchRepeat(mhn);
  const ups = [new Array(P).fill(0), new Array(P).fill(0)];
  const downs = [new Array(P).fill(0), new Array(P).fill(0)];

  for (let h = 0; h < 2; h++) {
    for (let t = 0; t < P; t++) {
      for (const thr of mhn.cells[h][t]) {
        if (thr.value < 0) {
          return false;
        }
        if (thr.value === 0) {
          if (thr.crosses) {
            return false;
          }
          continue;
        }
        ups[h][t] += 1;
        const { hand: dh, beat: dt } = destCellForThrow(h, t, thr.value, thr.crosses, P, sr);
        downs[dh][dt] += 1;
      }
    }
  }

  for (let h = 0; h < 2; h++) {
    for (let t = 0; t < P; t++) {
      if (ups[h][t] !== downs[h][t]) {
        return false;
      }
    }
  }
  return true;
}

export function countMhnBalls(mhn) {
  if (!mhn || mhn.period === 0) {
    return 0;
  }
  const exp = expandMhn(mhn);
  let sum = 0;
  for (let h = 0; h < 2; h++) {
    for (let t = 0; t < exp.period; t++) {
      for (const thr of exp.cells[h][t]) {
        sum += thr.value;
      }
    }
  }
  return Math.round(sum / exp.period);
}

// Formats an MHN pattern into valid JugglingLab solo siteswap notation.
// Respects mode ('async' | 'sync' | 'mixed') and guards against throw-33 'x'
// accidentally attaching as a crossing modifier to the previous throw.
export function formatMhnPattern(mhn) {
  const P = mhn.period;
  if (P === 0) {
    return '';
  }

  if (mhn.mode === 'sync') {
    let out = '';
    for (let t = 0; t < P; t += 2) {
      const L = mhn.cells[LEFT][t].filter(x => x.value > 0);
      const R = mhn.cells[RIGHT][t].filter(x => x.value > 0);
      out += `(${formatMhnBeat(L)},${formatMhnBeat(R)})`;
    }
    return out;
  }

  if (mhn.mode === 'async') {
    let out = '';
    let canAttachX = false;
    for (let t = 0; t < P; t++) {
      const hand = (t % 2 === 0) ? RIGHT : LEFT;
      const throws = mhn.cells[hand][t].filter(x => x.value > 0);
      const text = formatMhnBeat(throws);
      if (canAttachX && text.startsWith('x')) {
        out += ' ';
      }
      out += text;
      canAttachX = throws.length <= 1 && (throws.length === 0 || (!throws[0].crosses && throws[0].value <= 35));
    }
    return out;
  }

  // Mixed sync/async mode (JugglingLab default: beat 0 async = RIGHT, leftOnEven = false).
  const formatMixedBody = (forceSyncBeat = -1) => {
    let out = '';
    let leftOnEven = false;
    let canAttachX = false;
    let hasMixedToken = false;

    const beatHasThrow = (beat) => (
      beat >= 0 && beat < P &&
      (mhn.cells[LEFT][beat].some(x => x.value > 0) || mhn.cells[RIGHT][beat].some(x => x.value > 0))
    );

    for (let t = 0; t < P; ) {
      const L = mhn.cells[LEFT][t].filter(x => x.value > 0);
      const R = mhn.cells[RIGHT][t].filter(x => x.value > 0);

      if ((L.length > 0 && R.length > 0) || t === forceSyncBeat) {
        const nextOccupied = (t + 1 >= P) || beatHasThrow(t + 1);
        out += `(${formatMhnBeat(L)},${formatMhnBeat(R)})` + (nextOccupied ? '!' : '');
        hasMixedToken = true;
        canAttachX = false;
        t += nextOccupied ? 1 : 2;
      } else if (L.length === 0 && R.length === 0) {
        out += '0';
        canAttachX = true;
        t += 1;
      } else {
        const h = L.length > 0 ? LEFT : RIGHT;
        const throws = h === LEFT ? L : R;
        const expectedHand = ((t % 2 === 0) === leftOnEven) ? LEFT : RIGHT;
        if (h !== expectedHand) {
          out += (h === LEFT ? 'L' : 'R');
          leftOnEven = (t % 2 === 0) ? (h === LEFT) : (h !== LEFT);
          if (t > 0) {
            hasMixedToken = true;
          }
          canAttachX = false;
        }
        if (throws.some(thr => thr.crosses)) {
          hasMixedToken = true;
        }
        const text = formatMhnBeat(throws);
        if (canAttachX && text.startsWith('x')) {
          out += ' ';
        }
        out += text;
        canAttachX = throws.length === 1 && !throws[0].crosses && throws[0].value <= 35;
        t += 1;
      }
    }

    return { out, hasMixedToken };
  };

  const firstPass = formatMixedBody(-1);
  // Odd-period mixed patterns with no sync/crossing/mid-pattern hand tokens would be parsed
  // as vanilla async with implicit switch-repeat (e.g. "4" instead of 1-hand "(0,4)!").
  if (P % 2 === 1 && !firstPass.hasMixedToken) {
    let firstOccupied = 0;
    for (let t = 0; t < P; t++) {
      if (mhn.cells[LEFT][t].some(x => x.value > 0) || mhn.cells[RIGHT][t].some(x => x.value > 0)) {
        firstOccupied = t;
        break;
      }
    }
    return formatMixedBody(firstOccupied).out;
  }

  return firstPass.out;
}
