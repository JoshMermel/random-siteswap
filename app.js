import { randInt } from './random.js';
import { validateParams, generatePattern } from './generator.js';
import {
  startAnimation,
  setMhn,
  recolorByOrbit,
  recolorRandomly,
  setPace,
} from './anim.js';

const MAX_HISTORY = 50;
const SETTINGS_STORAGE_KEY = 'random-siteswap:settings:v1';
const SUGGEST_BASE_URL = 'https://joshmermelstein.com/juggle-suggest2/';

const history = [];
let historyIndex = -1;
let lastPattern = '';
let copyResetTimer = null;

function showError(message) {
  const box = document.getElementById('error');
  document.getElementById('error-text').textContent = message;
  box.hidden = false;
}

function hideError() {
  document.getElementById('error').hidden = true;
}

function updateHistoryButtons() {
  const prevBtn = document.getElementById('prev');
  const nextBtn = document.getElementById('next');
  if (prevBtn) {
    prevBtn.disabled = historyIndex <= 0;
  }
  if (nextBtn) {
    nextBtn.disabled = historyIndex < 0 || historyIndex >= history.length - 1;
  }
}

function updateLengthLabel() {
  const label = document.getElementById('length-label');
  const mode = document.querySelector('input[name="mode"]:checked')?.value;
  if (label) {
    label.textContent = mode === 'sync' ? 'Siteswap length (pairs)' : 'Siteswap length (beats)';
  }
}

function saveSettings() {
  try {
    const payload = {
      length: document.getElementById('length').value,
      numBalls: document.getElementById('num_balls').value,
      maxMultiplicity: document.getElementById('max_multiplicity').value,
      minThrow: document.getElementById('min_throw').value,
      maxThrow: document.getElementById('max_throw').value,
      mode: document.querySelector('input[name="mode"]:checked')?.value || 'sync',
      state: document.querySelector('input[name="state"]:checked')?.value || 'any',
      colors: document.querySelector('input[name="colors"]:checked')?.value || 'color_by_orbit',
      speed: document.getElementById('animation_speed').value,
    };
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or restricted-origin errors.
  }
}

function loadSettings() {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return false;
    }
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') {
      return false;
    }
    if (saved.length !== undefined) document.getElementById('length').value = String(saved.length);
    if (saved.numBalls !== undefined) document.getElementById('num_balls').value = String(saved.numBalls);
    if (saved.maxMultiplicity !== undefined) document.getElementById('max_multiplicity').value = String(saved.maxMultiplicity);
    if (saved.minThrow !== undefined) document.getElementById('min_throw').value = String(saved.minThrow);
    if (saved.maxThrow !== undefined) document.getElementById('max_throw').value = String(saved.maxThrow);
    const modeRadio = document.querySelector(`input[name="mode"][value="${saved.mode}"]`);
    if (modeRadio) modeRadio.checked = true;
    const stateRadio = document.querySelector(`input[name="state"][value="${saved.state}"]`);
    if (stateRadio) stateRadio.checked = true;
    const colorRadio = document.querySelector(`input[name="colors"][value="${saved.colors}"]`);
    if (colorRadio) colorRadio.checked = true;
    if (saved.speed !== undefined) document.getElementById('animation_speed').value = String(saved.speed);
    return true;
  } catch {
    return false;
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
  updateHistoryButtons();
}

function pushHistory(mhn, str) {
  if (historyIndex < history.length - 1) {
    history.length = historyIndex + 1;
  }
  history.push({ mhn, str });
  if (history.length > MAX_HISTORY) {
    history.shift();
  }
  historyIndex = history.length - 1;
  updateHistoryButtons();
}

function goPrev() {
  if (historyIndex <= 0) {
    return;
  }
  historyIndex -= 1;
  const entry = history[historyIndex];
  displayPattern(entry.mhn, entry.str);
}

function goNext() {
  if (historyIndex < 0 || historyIndex >= history.length - 1) {
    return;
  }
  historyIndex += 1;
  const entry = history[historyIndex];
  displayPattern(entry.mhn, entry.str);
}

function fallbackCopy(text) {
  const el = document.createElement('textarea');
  el.value = text;
  el.setAttribute('readonly', '');
  el.style.position = 'absolute';
  el.style.left = '-9999px';
  document.body.appendChild(el);
  el.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(el);
  return ok;
}

async function copyCurrentPattern() {
  if (!lastPattern) {
    return;
  }
  let copied = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(lastPattern);
      copied = true;
    } else {
      copied = fallbackCopy(lastPattern);
    }
  } catch {
    copied = fallbackCopy(lastPattern);
  }

  const btn = document.getElementById('copy');
  btn.textContent = copied ? 'Copied!' : 'Copy failed';
  if (copyResetTimer !== null) {
    clearTimeout(copyResetTimer);
  }
  copyResetTimer = setTimeout(() => {
    btn.textContent = 'Copy';
    copyResetTimer = null;
  }, 1500);
}

function readRawInputs() {
  return {
    length: document.getElementById('length').value,
    numBalls: document.getElementById('num_balls').value,
    maxMultiplicity: document.getElementById('max_multiplicity').value,
    minThrow: document.getElementById('min_throw').value,
    maxThrow: document.getElementById('max_throw').value,
    mode: document.querySelector('input[name="mode"]:checked').value,
    stateFilter: document.querySelector('input[name="state"]:checked').value,
  };
}

function generateAndRender() {
  saveSettings();
  const params = validateParams(readRawInputs());
  if (params.error) {
    showError(params.error);
    return;
  }

  const result = generatePattern(params, lastPattern);
  if (result.error) {
    showError(result.error);
    return;
  }

  pushHistory(result.mhn, result.str);
  displayPattern(result.mhn, result.str);
}

function initApp() {
  if (!loadSettings()) {
    document.getElementById('length').value = String(randInt(2, 5));
    document.getElementById('num_balls').value = String(randInt(4, 7));
    document.getElementById('max_multiplicity').value = String(randInt(1, 3));
  }
  updateLengthLabel();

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
    radio.addEventListener('change', () => {
      updateLengthLabel();
      generateAndRender();
    });
  }

  for (const radio of document.querySelectorAll('input[name="colors"]')) {
    radio.addEventListener('change', () => {
      saveSettings();
      if (document.getElementById('color_by_orbit').checked) {
        recolorByOrbit();
      } else {
        recolorRandomly();
      }
    });
  }

  document.getElementById('prev').addEventListener('click', goPrev);
  document.getElementById('next').addEventListener('click', goNext);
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
    saveSettings();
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
