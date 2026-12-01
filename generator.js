import { randomMhn } from './random.js';
import { formatMhnPattern } from './mhn.js';
import {
  isGroundStateMhn,
  findGroundStateBeat,
  rotateMhn,
  randomGroundMhn,
} from './state.js';
import {
  parseConstraint,
  applyThrowConstraints,
  constraintsSatisfied,
} from './constraints.js';

export const MAX_ATTEMPTS = 400;
export const MAX_VALID_THROW = 35;

export function parsePositiveInt(raw) {
  const str = String(raw ?? '').trim();
  if (!/^\d+$/.test(str)) {
    return Number.NaN;
  }
  return parseInt(str, 10);
}

export function validateParams(raw) {
  const length = parsePositiveInt(raw.length);
  const numBalls = parsePositiveInt(raw.numBalls);
  const maxMultiplicity = parsePositiveInt(raw.maxMultiplicity);
  const minThrow = parseConstraint(raw.minThrow);
  const maxThrow = parseConstraint(raw.maxThrow);
  const mode = raw.mode;
  const stateFilter = raw.stateFilter;

  if (!Number.isInteger(length) || length < 1 || length > 30) {
    return { error: 'Siteswap length must be a whole number from 1 to 30.' };
  }
  if (!Number.isInteger(numBalls) || numBalls < 1 || numBalls > 35) {
    return { error: 'Number of objects must be a whole number from 1 to 35.' };
  }
  if (!Number.isInteger(maxMultiplicity) || maxMultiplicity < 1 || maxMultiplicity > 10) {
    return { error: 'Max multiplex must be a whole number from 1 to 10.' };
  }
  if (Number.isNaN(minThrow)) {
    return { error: 'Failed to parse min throw (use a number or a-z).' };
  }
  if (Number.isNaN(maxThrow)) {
    return { error: 'Failed to parse max throw (use a number or a-z).' };
  }
  if (minThrow !== null && minThrow < 0) {
    return { error: 'Min throw must be 0 or more.' };
  }
  if (minThrow !== null && minThrow > MAX_VALID_THROW) {
    return { error: "Min throw must be at most 35 ('z')." };
  }
  if (maxThrow !== null && maxThrow > MAX_VALID_THROW) {
    return { error: "Max throw must be at most 35 ('z')." };
  }
  const maxPossibleBalls = maxThrow !== null
    ? maxThrow * maxMultiplicity * (mode === 'mixed' ? 2 : 1)
    : Infinity;
  if (maxThrow !== null && maxPossibleBalls < numBalls) {
    return {
      error: `Max throw (${maxThrow}) is too small for ${numBalls} objects with max multiplex ${maxMultiplicity}.`,
    };
  }
  if (minThrow !== null && minThrow > numBalls) {
    return { error: 'Min throw must be at most the number of objects.' };
  }
  if (minThrow !== null && maxThrow !== null && minThrow > maxThrow) {
    return { error: 'Min throw cannot be larger than max throw.' };
  }
  if (mode === 'sync' && minThrow !== null && maxThrow !== null && minThrow === maxThrow && minThrow % 2 === 1) {
    return { error: 'Pure sync throws are always even, so min and max cannot both be odd.' };
  }
  if (mode === 'mixed' && stateFilter === 'ground' && length % 2 === 1 && numBalls > length) {
    return {
      error: 'No ground-state mixed pattern exists when objects exceed an odd length (try even length or length \u2265 objects).',
    };
  }
  if (mode === 'async' && stateFilter === 'excited' && length === 1) {
    return { error: 'Length-1 async patterns are always ground state.' };
  }

  return { length, numBalls, maxMultiplicity, minThrow, maxThrow, mode, stateFilter };
}

function hasMixedSyntax(str) {
  return /[()!xLR]/.test(str);
}

export function generatePattern(params, lastPattern = '') {
  const { length, numBalls, maxMultiplicity, minThrow, maxThrow, mode, stateFilter } = params;
  const allowZero = minThrow === null || minThrow === 0;
  const effectiveMaxThrow = maxThrow !== null ? Math.min(maxThrow, MAX_VALID_THROW) : MAX_VALID_THROW;
  const hasUserConstraints = minThrow !== null || maxThrow !== null;

  let chosenMhn = null;
  let chosenStr = '';
  let fallbackMhn = null;
  let fallbackStr = '';

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    let mhn = stateFilter === 'ground'
      ? randomGroundMhn(length, numBalls, maxMultiplicity, mode, { allowZero, maxThrow: effectiveMaxThrow })
      : randomMhn(length, numBalls, maxMultiplicity, mode, { allowZero });

    if (!mhn) {
      continue;
    }

    const needsSwap = hasUserConstraints || !constraintsSatisfied(mhn, null, effectiveMaxThrow);
    if (needsSwap) {
      applyThrowConstraints(mhn, minThrow, effectiveMaxThrow);
      if (!constraintsSatisfied(mhn, minThrow, effectiveMaxThrow)) {
        continue;
      }
    }

    if (stateFilter === 'ground') {
      if (needsSwap) {
        const groundBeat = findGroundStateBeat(mhn, numBalls);
        if (groundBeat === -1) {
          continue;
        }
        if (groundBeat > 0) {
          mhn = rotateMhn(mhn, groundBeat);
        }
      }
    } else if (stateFilter === 'excited') {
      if (isGroundStateMhn(mhn, numBalls)) {
        continue;
      }
    }

    const str = formatMhnPattern(mhn);
    if (mode === 'mixed' && stateFilter === 'ground' && attempt < MAX_ATTEMPTS - 40 && !hasMixedSyntax(str)) {
      continue;
    }

    if (!fallbackMhn) {
      fallbackMhn = mhn;
      fallbackStr = str;
    }
    if (str !== lastPattern) {
      chosenMhn = mhn;
      chosenStr = str;
      break;
    }
  }

  if (!chosenMhn && fallbackMhn) {
    chosenMhn = fallbackMhn;
    chosenStr = fallbackStr;
  }

  if (!chosenMhn) {
    const error = stateFilter === 'any'
      ? 'Could not find a pattern matching those min/max throw constraints. Try loosening them.'
      : `Could not find a ${stateFilter}-state pattern matching those constraints. Try loosening them.`;
    return { error };
  }

  return { mhn: chosenMhn, str: chosenStr };
}
