import { LEFT, RIGHT, destHandForThrow } from './mhn.js';

// Generates a random integer in [min, max] inclusive.
export function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

// Samples `n` unique integers uniformly from [min, max] inclusive.
export function sampleUnique(n, min, max) {
  if (n <= 0 || min > max) {
    return [];
  }
  const arr = [];
  for (let i = min; i <= max; i++) {
    arr.push(i);
  }
  const count = Math.min(n, arr.length);
  for (let i = 0; i < count; i++) {
    const j = randInt(i, arr.length - 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.slice(0, count);
}

// Picks a multiplicity in [1, maxMultiplicity] with geometric weights:
// 1 -> 1/2, 2 -> 1/4, ..., k -> 1/2^k, remainder -> 1.
function sampleMultiplicity(maxMultiplicity) {
  if (maxMultiplicity <= 1) {
    return 1;
  }
  const r = Math.random();
  if (r < 0.5) {
    return 1;
  }
  const k = Math.floor(-Math.log2(1 - r)) + 1;
  return k <= maxMultiplicity ? k : 1;
}

// Generates a single juggling card: either [] (0-throw beat) or a descending list
// of unique ball-track heights in [minToss, maxToss].
export function randomCard(minToss, maxToss, maxMultiplicity, allowZero = true) {
  if (minToss > maxToss) {
    return [];
  }
  if (allowZero && Math.random() < 0.05) {
    return [];
  }
  const mult = Math.min(sampleMultiplicity(maxMultiplicity), maxToss - minToss + 1);
  const ret = sampleUnique(mult, minToss, maxToss);
  ret.sort((a, b) => b - a);
  return ret;
}

function handleCard(card, accum) {
  for (const entry of card) {
    if (entry >= accum) {
      accum -= 1;
    }
  }
  return accum;
}

// Converts a chronological cycle of 2-hand juggling-card slots into an MHN cells[2][period] matrix.
// Each slot has `{ beat, hand, card }` ordered by `beat` in [0, period).
// For a sync beat `t`, the LEFT slot precedes the RIGHT slot and its card entries
// must be >= 1 + rightSlot.card.length so no ball lands on the same beat.
function convertSlotCards(slots, period, { isVanillaAsync = false } = {}) {
  const cells = [
    Array.from({ length: period }, () => []),
    Array.from({ length: period }, () => []),
  ];

  const M = slots.length;
  for (let k = 0; k < M; k++) {
    const src = slots[k];
    for (const toss of src.card) {
      let accum = toss;
      let idx = k + 1;
      let wraps = 0;
      if (idx === M) {
        idx = 0;
        wraps = 1;
      }
      while (accum > 0) {
        accum = handleCard(slots[idx].card, accum);
        if (accum <= 0) {
          break;
        }
        idx += 1;
        if (idx === M) {
          idx = 0;
          wraps += 1;
        }
      }
      const dst = slots[idx];
      const value = (dst.beat - src.beat) + wraps * period;
      let crosses = false;
      if (!isVanillaAsync) {
        const naturalDest = destHandForThrow(src.hand, value, false);
        crosses = naturalDest !== dst.hand;
      }
      cells[src.hand][src.beat].push({ value, crosses });
    }
  }

  for (let h = 0; h < 2; h++) {
    for (let t = 0; t < period; t++) {
      cells[h][t].sort((a, b) => b.value - a.value || (a.crosses ? 1 : 0) - (b.crosses ? 1 : 0));
    }
  }
  return cells;
}

// Ensures at least one card contains `numBalls` so the generated pattern has exactly `numBalls` balls.
function anchorBallCount(slots, numBalls) {
  for (const slot of slots) {
    if (slot.card.length > 0 && slot.card[0] === numBalls) {
      return;
    }
  }
  // Prefer anchoring on a non-sync-left slot (or any slot where numBalls is allowed).
  const candidates = [];
  for (let i = 0; i < slots.length; i++) {
    if (!slots[i].isSyncLeft) {
      candidates.push(i);
    }
  }
  const pickIdx = candidates.length > 0 ? candidates[randInt(0, candidates.length - 1)] : 0;
  const chosen = slots[pickIdx];
  if (chosen.card.length === 0) {
    chosen.card = [numBalls];
    // If we just promoted an empty right-hand sync card, keep its paired left card valid.
    if (pickIdx > 0 && slots[pickIdx - 1].isSyncLeft && slots[pickIdx - 1].beat === chosen.beat) {
      slots[pickIdx - 1].card = slots[pickIdx - 1].card.filter(v => v >= 1 + chosen.card.length);
    }
  } else {
    chosen.card[0] = numBalls;
  }
}

export function randomAsyncMhn(len, numBalls, maxMultiplicity, { allowZero = true } = {}) {
  const slots = [];
  for (let t = 0; t < len; t++) {
    const hand = (t % 2 === 0) ? RIGHT : LEFT;
    slots.push({
      beat: t,
      hand,
      card: randomCard(1, numBalls, maxMultiplicity, allowZero),
      isSyncLeft: false,
    });
  }
  anchorBallCount(slots, numBalls);
  const cells = convertSlotCards(slots, len, { isVanillaAsync: true });
  return {
    cells,
    period: len,
    mode: 'async',
    isVanillaAsync: true,
    switchRepeat: false,
  };
}

export function randomSyncMhn(numPairs, numBalls, maxMultiplicity, { allowZero = true } = {}) {
  const period = numPairs * 2;
  const slots = [];
  // When zeros are disallowed and >= 2 balls exist, leave at least 1 track open for the left hand.
  const rightMaxMult = (!allowZero && numBalls >= 2)
    ? Math.min(maxMultiplicity, numBalls - 1)
    : maxMultiplicity;
  for (let p = 0; p < numPairs; p++) {
    const beat = p * 2;
    const rightCard = randomCard(1, numBalls, rightMaxMult, allowZero);
    const leftCard = randomCard(1 + rightCard.length, numBalls, maxMultiplicity, allowZero);
    slots.push({ beat, hand: LEFT, card: leftCard, isSyncLeft: true });
    slots.push({ beat, hand: RIGHT, card: rightCard, isSyncLeft: false });
  }
  anchorBallCount(slots, numBalls);
  const cells = convertSlotCards(slots, period, { isVanillaAsync: false });
  return {
    cells,
    period,
    mode: 'sync',
    isVanillaAsync: false,
    switchRepeat: false,
  };
}

// Generates a valid JugglingLab-compatible mixed sync/async MHN pattern of exact period `len`
// and exact ball count `numBalls`, combining sync pairs (with and without '!'), async beats,
// crossing throws 'x', and hand specifiers 'L'/'R'.
export function randomMixedMhn(len, numBalls, maxMultiplicity, { allowZero = true } = {}) {
  // Choose a beat rhythm: each beat is 'sync', 'async', or 'empty' (post-sync beat).
  const beatTypes = new Array(len).fill('async');

  if (len === 1) {
    // 1-beat mixed pattern: either a synchronous '!' pair (if >= 2 balls) or a 1-hand crossing throw (e.g. 3x).
    beatTypes[0] = (numBalls >= 2 && Math.random() < 0.7) ? 'sync' : 'async';
  } else {
    // Pick a mix of sync and async beats (at least one sync beat when numBalls >= 2 and at least one async beat).
    let syncCount = 0;
    let asyncCount = 0;
    for (let t = 0; t < len; ) {
      const canSync = numBalls >= 2;
      if (canSync && Math.random() < 0.42) {
        beatTypes[t] = 'sync';
        syncCount++;
        // Sometimes leave beat t+1 empty for a classic '(a,b)' pair, otherwise follow directly with '!'
        if (t + 1 < len && allowZero && Math.random() < 0.35) {
          beatTypes[t + 1] = 'empty';
          t += 2;
        } else {
          t += 1;
        }
      } else {
        beatTypes[t] = 'async';
        asyncCount++;
        t += 1;
      }
    }
    if (numBalls >= 2 && syncCount === 0) {
      beatTypes[randInt(0, len - 1)] = 'sync';
    }
    if (asyncCount === 0 && len >= 2) {
      const idx = randInt(0, len - 1);
      beatTypes[idx] = 'async';
    }
  }

  const slots = [];
  let runningHand = RIGHT; // JugglingLab default beat 0 = RIGHT

  for (let t = 0; t < len; t++) {
    if (beatTypes[t] === 'empty') {
      continue;
    }
    if (beatTypes[t] === 'sync') {
      // Leave at least 1 track open so the paired left hand always throws on a sync beat.
      const rightMaxMult = Math.max(1, Math.min(maxMultiplicity, numBalls - 1));
      const rightCard = randomCard(1, numBalls, rightMaxMult, false);
      const leftCard = randomCard(1 + rightCard.length, numBalls, maxMultiplicity, false);
      if (leftCard.length > 0) {
        slots.push({ beat: t, hand: LEFT, card: leftCard, isSyncLeft: true });
      }
      slots.push({ beat: t, hand: RIGHT, card: rightCard, isSyncLeft: false });
      runningHand = (t % 2 === 0) ? LEFT : RIGHT;
    } else {
      // Occasionally flip hand polarity (producing L/R transitions) for variety.
      const hand = Math.random() < 0.2 ? (1 - runningHand) : runningHand;
      runningHand = 1 - hand;
      const card = randomCard(1, numBalls, maxMultiplicity, allowZero);
      slots.push({ beat: t, hand, card, isSyncLeft: false });
    }
  }

  // Fallback guard if every slot was skipped
  if (slots.length === 0) {
    slots.push({ beat: 0, hand: RIGHT, card: [numBalls], isSyncLeft: false });
  }

  anchorBallCount(slots, numBalls);
  const cells = convertSlotCards(slots, len, { isVanillaAsync: false });
  return {
    cells,
    period: len,
    mode: 'mixed',
    isVanillaAsync: false,
    switchRepeat: false,
  };
}

export function randomMhn(length, numBalls, maxMultiplicity, mode, options = {}) {
  if (mode === 'sync') {
    return randomSyncMhn(length, numBalls, maxMultiplicity, options);
  }
  if (mode === 'mixed') {
    return randomMixedMhn(length, numBalls, maxMultiplicity, options);
  }
  return randomAsyncMhn(length, numBalls, maxMultiplicity, options);
}
