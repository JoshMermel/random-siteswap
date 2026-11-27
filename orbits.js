import { mod } from './utils.js';
import { LEFT, destHandForThrow, destCellForThrow, effectiveSwitchRepeat } from './mhn.js';

const MAX_HOLD = 0.4;

export function maxThrowMhn(mhn) {
  let max = 0;
  for (let h = 0; h < 2; h++) {
    for (let t = 0; t < mhn.period; t++) {
      for (const thr of mhn.cells[h][t]) {
        if (thr.value > max) {
          max = thr.value;
        }
      }
    }
  }
  return max;
}

export function maxLandingsMhn(mhn) {
  const P = mhn.period;
  const sr = effectiveSwitchRepeat(mhn);
  const ret = [new Array(P).fill(0), new Array(P).fill(0)];
  for (let h = 0; h < 2; h++) {
    for (let t = 0; t < P; t++) {
      for (const thr of mhn.cells[h][t]) {
        if (thr.value === 0) {
          continue;
        }
        const { hand: dh, beat: dt } = destCellForThrow(h, t, thr.value, thr.crosses, P, sr);
        ret[dh][dt] = Math.max(ret[dh][dt], thr.value);
      }
    }
  }
  return ret;
}

// Represents a single 1-ball MHN orbit with explicit per-step hand assignments
// and precomputed cumulative throw end-times for O(log n) Pos() lookup.
export class MhnOrbit {
  constructor(steps, offset, id) {
    this.isMhn = true;
    this.id = id;
    this.steps = steps;
    const cumEnd = new Array(steps.length);
    let total = 0;
    for (let i = 0; i < steps.length; i++) {
      total += steps[i].toss;
      cumEnd[i] = total;
    }
    this.cumEnd = cumEnd;
    this.period = total;
    this.offset = mod(offset, this.period);
  }
}

export function decomposeMhnOrbits(mhn) {
  const P = mhn.period;
  const sr = effectiveSwitchRepeat(mhn);
  const remaining = [
    mhn.cells[0].map(beat =>
      beat.map((thr, origIdx) => ({ thr, origIdx })).filter(e => e.thr.value !== 0)
    ),
    mhn.cells[1].map(beat =>
      beat.map((thr, origIdx) => ({ thr, origIdx })).filter(e => e.thr.value !== 0)
    ),
  ];
  const original = [
    remaining[0].map(entries => entries.map(e => e.thr)),
    remaining[1].map(entries => entries.map(e => e.thr)),
  ];

  const max_landings = maxLandingsMhn(mhn);
  const orbits = [];
  let id = 0;

  const sameThrow = (a, b) => a.value === b.value && a.crosses === b.crosses;

  const findNextCell = () => {
    for (let t = 0; t < P; t++) {
      for (let h = 0; h < 2; h++) {
        if (remaining[h][t].length > 0) {
          return { hand: h, beat: t };
        }
      }
    }
    return null;
  };

  let start = findNextCell();
  while (start !== null) {
    const cycle = [];
    let curH = start.hand;
    let curT = start.beat;

    do {
      if (remaining[curH][curT].length === 0) {
        break;
      }
      const { thr } = remaining[curH][curT].pop();
      const stacked_size = original[curH][curT].filter(x => sameThrow(x, thr)).length;
      const stacked_remaining = remaining[curH][curT].filter(e => sameThrow(e.thr, thr)).length;
      const hold = MAX_HOLD * stacked_remaining / stacked_size;
      const next = destCellForThrow(curH, curT, thr.value, thr.crosses, P, sr);
      cycle.push({
        hand: curH,
        beat: curT,
        thr,
        hold,
        landingAtDest: max_landings[next.hand][next.beat],
      });
      curH = next.hand;
      curT = next.beat;
    } while (curH !== start.hand || curT !== start.beat);

    const cycleSum = cycle.reduce((acc, c) => acc + c.thr.value, 0);
    const num_balls = Math.round(cycleSum / P);

    for (let i = 0; i < num_balls; i++) {
      const startHand = (sr && i % 2 === 1) ? (1 - start.hand) : start.hand;
      const steps = [];
      let realHand = startHand;
      for (let pass = 0; pass < 2; pass++) {
        for (const c of cycle) {
          const nextRealHand = destHandForThrow(realHand, c.thr.value, c.thr.crosses);
          steps.push({
            toss: c.thr.value,
            toss_lhs: realHand === LEFT,
            catch_lhs: nextRealHand === LEFT,
            max_landing_with: c.landingAtDest,
            hold: c.hold,
          });
          realHand = nextRealHand;
        }
        if (realHand === startHand) {
          break;
        }
      }
      orbits.push(new MhnOrbit(steps, start.beat + i * P, id));
    }

    id += 1;
    start = findNextCell();
  }

  return { orbits };
}

export function Pos(orbit, time) {
  const t = mod(time - orbit.offset, orbit.period);
  const cumEnd = orbit.cumEnd;
  let lo = 0;
  let hi = cumEnd.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (t >= cumEnd[mid]) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  const step = orbit.steps[lo];
  const startTime = lo === 0 ? 0 : cumEnd[lo - 1];
  return {
    time: t - startTime,
    toss: step.toss,
    toss_lhs: step.toss_lhs,
    catch_lhs: step.catch_lhs,
    max_landing_with: step.max_landing_with,
    hold: step.hold,
  };
}
