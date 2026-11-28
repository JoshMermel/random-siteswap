import { LEFT, RIGHT, destHandForThrow, expandMhn } from './mhn.js';
import { randInt } from './random.js';

function statesEqual(a, b) {
  const len = Math.max(a[0].length, a[1].length, b[0].length, b[1].length);
  for (let h = 0; h < 2; h++) {
    for (let i = 0; i < len; i++) {
      if ((a[h][i] || 0) !== (b[h][i] || 0)) {
        return false;
      }
    }
  }
  return true;
}

export function asyncGroundState(balls, startHand = RIGHT) {
  const s = [new Array(balls).fill(0), new Array(balls).fill(0)];
  for (let t = 0; t < balls; t++) {
    const h = (t % 2 === 0) ? startHand : (1 - startHand);
    s[h][t] = 1;
  }
  return s;
}

// Sync ground state:
// - Even b: symmetric fountain (b,b), both hands at 0, 2, ..., b-2
// - Odd b: minimal packed sync state (e.g. (4,2) for 3 balls, (6,4) for 5 balls)
export function syncGroundStates(balls) {
  const half = Math.floor(balls / 2);
  const make = (leftCount, rightCount) => {
    const len = Math.max(leftCount, rightCount) * 2;
    const s = [new Array(len).fill(0), new Array(len).fill(0)];
    for (let i = 0; i < leftCount; i++) {
      s[LEFT][i * 2] = 1;
    }
    for (let i = 0; i < rightCount; i++) {
      s[RIGHT][i * 2] = 1;
    }
    return s;
  };
  if (balls % 2 === 0) {
    return [make(half, half)];
  }
  return [make(half + 1, half), make(half, half + 1)];
}

// Computes the 2D MHN landing state entering `startBeat` of `mhn`.
export function computeStateAtBeat(mhn, startBeat = 0, expanded = null) {
  const exp = expanded || expandMhn(mhn);
  const P = exp.period;
  if (P === 0) {
    return [[], []];
  }
  const st = [[], []];
  for (let h = 0; h < 2; h++) {
    for (let t = 0; t < P; t++) {
      const relT = (t - startBeat + P) % P;
      for (const thr of exp.cells[h][t]) {
        if (thr.value === 0) {
          continue;
        }
        const dh = destHandForThrow(h, thr.value, thr.crosses);
        for (let land = relT - P + thr.value; land >= 0; land -= P) {
          while (st[dh].length <= land) {
            st[dh].push(0);
          }
          st[dh][land] += 1;
        }
      }
    }
  }
  return st;
}

// Returns the beat index (in [0, mhn.period)) at which `mhn` visits ground state, or -1 if excited.
export function findGroundStateBeat(mhn, balls) {
  const targets = mhn.mode === 'sync'
    ? syncGroundStates(balls)
    : [asyncGroundState(balls, RIGHT), asyncGroundState(balls, LEFT)];

  const exp = expandMhn(mhn);
  const step = mhn.mode === 'sync' ? 2 : 1;
  for (let b = 0; b < mhn.period; b += step) {
    const st = computeStateAtBeat(mhn, b, exp);
    if (targets.some(target => statesEqual(st, target))) {
      return b;
    }
  }
  return -1;
}

export function isGroundStateMhn(mhn, balls) {
  return findGroundStateBeat(mhn, balls) !== -1;
}

// Rotates `mhn` cyclically by `shift` beats so beat `shift` becomes beat 0.
export function rotateMhn(mhn, shift) {
  const P = mhn.period;
  const s = ((shift % P) + P) % P;
  if (s === 0) {
    return mhn;
  }

  // For pure async, rotating by an odd shift flips which hand holds even beats,
  // so remap beat t -> (t - s + P) % P onto canonical async hand (t % 2 === 0 ? RIGHT : LEFT).
  if (mhn.mode === 'async') {
    const cells = [
      Array.from({ length: P }, () => []),
      Array.from({ length: P }, () => []),
    ];
    for (let t = 0; t < P; t++) {
      const oldBeat = (t + s) % P;
      const oldHand = (oldBeat % 2 === 0) ? RIGHT : LEFT;
      const newHand = (t % 2 === 0) ? RIGHT : LEFT;
      cells[newHand][t] = mhn.cells[oldHand][oldBeat].map(thr => ({ ...thr }));
    }
    return { ...mhn, cells };
  }

  const cells = [
    Array.from({ length: P }, (_, t) => mhn.cells[LEFT][(t + s) % P].map(thr => ({ ...thr }))),
    Array.from({ length: P }, (_, t) => mhn.cells[RIGHT][(t + s) % P].map(thr => ({ ...thr }))),
  ];
  return { ...mhn, cells };
}

// If `mhn` visits ground state at some beat > 0, rotates it so it starts in ground state at beat 0.
export function canonicalizeGroundMhn(mhn, balls) {
  const beat = findGroundStateBeat(mhn, balls);
  return beat > 0 ? rotateMhn(mhn, beat) : mhn;
}

// Constructively generates a valid ground-state MHN pattern of exact length & ball count
// via a closed random walk starting and ending in ground state.
// Returns `null` if no ground-state pattern exists for the given parameters.
export function randomGroundMhn(length, numBalls, maxMultiplicity, mode, { allowZero = true, maxThrow = 35 } = {}) {
  const P = mode === 'sync' ? length * 2 : length;
  const maxAllowedThrow = maxThrow !== null && maxThrow !== undefined ? Math.min(maxThrow, 35) : 35;

  // Mathematical impossibility check:
  // Without '*', a mixed pattern of odd period P with numBalls > P cannot preserve the
  // alternating-hand async ground state across the wrap.
  if (mode === 'mixed' && P % 2 === 1 && numBalls > P) {
    return null;
  }

  let startState, endState;
  if (mode === 'async') {
    startState = asyncGroundState(numBalls, RIGHT);
    endState = asyncGroundState(numBalls, P % 2 === 0 ? RIGHT : LEFT);
  } else if (mode === 'sync') {
    const syncTargets = syncGroundStates(numBalls);
    startState = syncTargets[randInt(0, syncTargets.length - 1)];
    endState = startState;
  } else {
    startState = asyncGroundState(numBalls, RIGHT);
    endState = startState;
  }

  const endLen = Math.max(endState[0].length, endState[1].length);
  const horizon = P + endLen + 2;
  const cur = [new Array(horizon).fill(0), new Array(horizon).fill(0)];
  for (let h = 0; h < 2; h++) {
    for (let t = 0; t < startState[h].length; t++) {
      cur[h][t] = startState[h][t];
    }
  }

  const cells = [
    Array.from({ length: P }, () => []),
    Array.from({ length: P }, () => []),
  ];

  const step = mode === 'sync' ? 2 : 1;
  const minStep = step;

  for (let t = 0; t < P; t += step) {
    const handsOrder = mode === 'mixed' && Math.random() < 0.5 ? [RIGHT, LEFT] : [LEFT, RIGHT];

    for (const h of handsOrder) {
      const due = cur[h][t];
      if (due === 0) {
        continue;
      }

      for (let b = 0; b < due; b++) {
        const internalOpts = [];
        const endOpts = [];

        for (let targetBeat = t + minStep; targetBeat < P + endLen; targetBeat += step) {
          const d = targetBeat - t;
          if (d > maxAllowedThrow) {
            break;
          }
          if (targetBeat < P) {
            const handsToTry = mode === 'async'
              ? [(targetBeat % 2 === 0) ? RIGHT : LEFT]
              : [LEFT, RIGHT];
            for (const dh of handsToTry) {
              if (cur[dh][targetBeat] >= maxMultiplicity) {
                continue;
              }
              // When zeros are disallowed, avoid skipping beats in pure async/sync.
              const weight = (mode === 'mixed' && cur[1 - dh][targetBeat] > 0 && cur[dh][targetBeat] === 0)
                ? 3 // Encourage forming genuine sync beats in mixed mode
                : 1;
              for (let w = 0; w < weight; w++) {
                internalOpts.push({ dh, d, targetBeat });
              }
            }
          } else {
            const slot = targetBeat - P;
            const handsToTry = mode === 'async'
              ? [(targetBeat % 2 === 0) ? RIGHT : LEFT]
              : [LEFT, RIGHT];
            for (const dh of handsToTry) {
              const cap = endState[dh][slot] || 0;
              if (cur[dh][targetBeat] < cap) {
                endOpts.push({ dh, d, targetBeat });
              }
            }
          }
        }

        // Prefer picking from all available options (weighted gently toward filling empty internal beats
        // when allowZero is false so we avoid creating 0 beats).
        let pool;
        if (!allowZero) {
          const emptyInternal = internalOpts.filter(o => cur[o.dh][o.targetBeat] === 0 && (mode !== 'mixed' || cur[1 - o.dh][o.targetBeat] === 0));
          pool = emptyInternal.length > 0 && Math.random() < 0.65
            ? emptyInternal
            : [...internalOpts, ...endOpts];
        } else {
          pool = [...internalOpts, ...endOpts];
        }

        if (pool.length === 0) {
          return null;
        }
        const choice = pool[randInt(0, pool.length - 1)];
        cur[choice.dh][choice.targetBeat] += 1;

        const crosses = mode === 'async'
          ? false
          : destHandForThrow(h, choice.d, false) !== choice.dh;
        cells[h][t].push({ value: choice.d, crosses });
      }
    }
  }

  for (let h = 0; h < 2; h++) {
    for (let t = 0; t < P; t++) {
      cells[h][t].sort((a, b) => b.value - a.value || (a.crosses ? 1 : 0) - (b.crosses ? 1 : 0));
    }
  }

  return {
    cells,
    period: P,
    mode,
    isVanillaAsync: mode === 'async',
    switchRepeat: false,
  };
}
