import { randInt, randomMhn } from './random.js';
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
import {
  startAnimation,
  setMhn,
  recolorByOrbit,
  recolorRandomly,
  setPace,
} from './anim.js';

const MAX_ATTEMPTS = 400;
const MAX_HISTORY = 50;
const MAX_VALID_THROW = 35;
const SUGGEST_BASE_URL = 'https://joshmermelstein.com/juggle-suggest2/';

const history = [];
let historyIndex = -1;
let lastPattern = '';
let copyResetTimer = null;

function parsePositiveInt(raw) {
  const str = String(raw ?? '').trim();
  if (!/^\d+$/.test(str)) {
    return Number.NaN;
  }
  return parseInt(str, 10);
}

function showError(message) {
  const box = document.getElementById('error');
  document.getElementById('error-text').textContent = message;
  box.hidden = false;
}

function hideError() {
  document.getElementById('error').hidden = true;
}

function updatePrevButton() {
  const prevBtn = document.getElementById('prev');
  if (prevBtn) {
    prevBtn.disabled = historyIndex <= 0;
  }
}

function displayPattern(mhn, str) {
  hideError();
  lastPattern = str;
  document.getElementById('siteswap_out').textContent = str;
  document.getElementById('copy').disabled = !str;

  const suggestLink = document.getElementById('open-suggest');
  if (suggestLink) {
    suggestLink.href = str
      ? `${SUGGEST_BASE_URL}?prefix=${encodeURIComponent(str)}`
      : SUGGEST_BASE_URL;
  }

  const colorByOrbit = document.getElementById('color_by_orbit').checked;
  setMhn(mhn, colorByOrbit);
  updatePrevButton();
}

function pushHistory(mhn, str) {
  // If user stepped back via Prev and then generates a new pattern, trim forward branch.
  if (historyIndex < history.length - 1) {
    history.length = historyIndex + 1;
  }
  history.push({ mhn, str });
  if (history.length > MAX_HISTORY) {
    history.shift();
  }
  historyIndex = history.length - 1;
  updatePrevButton();
}

function goPrev() {
  if (historyIndex <= 0) {
    return;
  }
  historyIndex -= 1;
  const entry = history[historyIndex];
  displayPattern(entry.mhn, entry.str);
}

async function copyCurrentPattern() {
  if (!lastPattern) {
    return;
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(lastPattern);
    } else {
      const el = document.createElement('textarea');
      el.value = lastPattern;
      el.setAttribute('readonly', '');
      el.style.position = 'absolute';
      el.style.left = '-9999px';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
  } catch {
    // Ignore clipboard errors in restricted contexts.
  }

  const btn = document.getElementById('copy');
  btn.textContent = 'Copied!';
  if (copyResetTimer !== null) {
    clearTimeout(copyResetTimer);
  }
  copyResetTimer = setTimeout(() => {
    btn.textContent = 'Copy';
    copyResetTimer = null;
  }, 1500);
}

function validateInputs() {
  const length = parsePositiveInt(document.getElementById('length').value);
  const numBalls = parsePositiveInt(document.getElementById('num_balls').value);
  const maxMultiplicity = parsePositiveInt(document.getElementById('max_multiplicity').value);
  const minThrow = parseConstraint(document.getElementById('min_throw').value);
  const maxThrow = parseConstraint(document.getElementById('max_throw').value);
  const mode = document.querySelector('input[name="mode"]:checked').value;
  const stateFilter = document.querySelector('input[name="state"]:checked').value;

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

function generateAndRender() {
  const params = validateInputs();
  if (params.error) {
    showError(params.error);
    return;
  }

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
    // In mixed + ground mode, skip rare draws that collapsed to pure async (no !, (), x, L/R).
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
    const reason = stateFilter === 'any'
      ? 'Could not find a pattern matching those min/max throw constraints. Try loosening them.'
      : `Could not find a ${stateFilter}-state pattern matching those constraints. Try loosening them.`;
    showError(reason);
    return;
  }

  pushHistory(chosenMhn, chosenStr);
  displayPattern(chosenMhn, chosenStr);
}

function initApp() {
  document.getElementById('length').value = String(randInt(2, 5));
  document.getElementById('num_balls').value = String(randInt(4, 7));
  document.getElementById('max_multiplicity').value = String(randInt(1, 3));

  let pointerDownOnAnother = false;
  let generatedDuringAnotherClick = false;
  const anotherBtn = document.getElementById('another');

  anotherBtn.addEventListener('pointerdown', () => {
    pointerDownOnAnother = true;
    generatedDuringAnotherClick = false;
  });
  window.addEventListener('pointerup', () => {
    pointerDownOnAnother = false;
  });
  window.addEventListener('pointercancel', () => {
    pointerDownOnAnother = false;
    generatedDuringAnotherClick = false;
  });

  for (const id of ['length', 'num_balls', 'max_multiplicity', 'min_throw', 'max_throw']) {
    document.getElementById(id).addEventListener('change', () => {
      if (pointerDownOnAnother) {
        generatedDuringAnotherClick = true;
      }
      generateAndRender();
    });
  }

  for (const radio of document.querySelectorAll('input[name="mode"], input[name="state"]')) {
    radio.addEventListener('change', generateAndRender);
  }

  for (const radio of document.querySelectorAll('input[name="colors"]')) {
    radio.addEventListener('change', () => {
      if (document.getElementById('color_by_orbit').checked) {
        recolorByOrbit();
      } else {
        recolorRandomly();
      }
    });
  }

  document.getElementById('prev').addEventListener('click', goPrev);
  anotherBtn.addEventListener('click', () => {
    pointerDownOnAnother = false;
    if (generatedDuringAnotherClick) {
      generatedDuringAnotherClick = false;
      return;
    }
    generateAndRender();
  });
  document.getElementById('copy').addEventListener('click', copyCurrentPattern);

  // Spacebar shortcut for "Another one" unless typing in a text/number field.
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.metaKey || e.ctrlKey || e.altKey) {
      return;
    }
    const active = document.activeElement;
    const tag = active?.tagName;
    if (tag === 'TEXTAREA' || tag === 'SELECT' || active?.isContentEditable) {
      return;
    }
    if (tag === 'INPUT' && active.type !== 'radio' && active.type !== 'checkbox' && active.type !== 'range') {
      return;
    }
    e.preventDefault();
    generateAndRender();
  });

  const speedSlider = document.getElementById('animation_speed');
  const speedValue = document.getElementById('speed-value');
  const syncSpeed = () => {
    const val = Number(speedSlider.value);
    speedValue.textContent = String(val);
    setPace(val / 160);
  };
  speedSlider.addEventListener('input', syncSpeed);
  syncSpeed();

  generateAndRender();
  startAnimation(document.getElementById('canvas'));

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
