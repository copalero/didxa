// Interactive TypeScript island for Quiet Sanctuary's Immersive Contemplative Room (ADR-002 / ADR-005 / ADR-006)
const MAX_CANDLES = 12;
const canvasRoot = document.getElementById('didxa-canvas-root');
const stage = document.querySelector<HTMLElement>('.prayer-stage');
const field = document.getElementById('candle-field');
const candleStatus = document.getElementById('candle-status');
const candleBtn = document.getElementById('light-candle') as HTMLButtonElement | null;
const extinguishBtn = document.getElementById('extinguish-candles') as HTMLButtonElement | null;
const soundBtn = document.getElementById('toggle-sound') as HTMLButtonElement | null;
const halo = document.getElementById('breathing-halo');

let candles = 0;
let audioCtx: AudioContext | null = null;
let gainNode: GainNode | null = null;
let ambientAudio: HTMLAudioElement | null = null;
let playing = false;

const ambientSrc = canvasRoot?.dataset.ambientSrc?.trim() || '';

function syncCandles(announce: boolean): void {
  if (field) {
    field.textContent = '🕯️ '.repeat(candles).trim();
  }
  if (stage) {
    stage.style.setProperty('--candle-glow', String(candles / MAX_CANDLES));
  }
  if (extinguishBtn) {
    extinguishBtn.hidden = candles === 0;
  }
  if (candleBtn) {
    candleBtn.textContent =
      candles >= MAX_CANDLES ? `All ${MAX_CANDLES} Candles Lit` : 'Light a Candle';
    candleBtn.disabled = candles >= MAX_CANDLES;
  }
  if (announce && candleStatus) {
    candleStatus.textContent =
      candles === 0
        ? 'All candles extinguished.'
        : candles >= MAX_CANDLES
          ? `All ${MAX_CANDLES} of ${MAX_CANDLES} candles are lit.`
          : `${candles} of ${MAX_CANDLES} ${candles === 1 ? 'candle' : 'candles'} lit.`;
  }
}

if (candleBtn && field) {
  candleBtn.addEventListener('click', () => {
    if (candles < MAX_CANDLES) {
      candles += 1;
      syncCandles(true);
    }
  });
}

if (extinguishBtn) {
  extinguishBtn.addEventListener('click', () => {
    candles = 0;
    syncCandles(true);
    candleBtn?.focus();
  });
}

async function toggleSynthesizedDrone(shouldPlay: boolean): Promise<void> {
  if (!audioCtx) {
    audioCtx = new AudioContext();
    const osc = audioCtx.createOscillator();
    const sub = audioCtx.createOscillator();
    gainNode = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 174;
    sub.type = 'sine';
    sub.frequency.value = 261;
    gainNode.gain.value = 0.0;
    osc.connect(gainNode);
    sub.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    osc.start();
    sub.start();
  }
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }
  if (gainNode && audioCtx) {
    gainNode.gain.linearRampToValueAtTime(shouldPlay ? 0.06 : 0.0, audioCtx.currentTime + 0.8);
  }
}

async function toggleAmbientAudio(shouldPlay: boolean): Promise<boolean> {
  if (!ambientSrc) {
    return false;
  }
  try {
    if (!ambientAudio) {
      ambientAudio = new Audio(ambientSrc);
      ambientAudio.loop = true;
      ambientAudio.volume = 0.35;
      ambientAudio.preload = 'none';
    }
    if (shouldPlay) {
      await ambientAudio.play();
    } else {
      ambientAudio.pause();
    }
    return true;
  } catch {
    ambientAudio = null;
    return false;
  }
}

if (soundBtn) {
  soundBtn.addEventListener('click', async () => {
    playing = !playing;
    const usedExternalAudio = await toggleAmbientAudio(playing);
    if (!usedExternalAudio) {
      await toggleSynthesizedDrone(playing);
    }
    soundBtn.setAttribute('aria-pressed', String(playing));
    soundBtn.textContent = playing ? 'Mute Ambient Tone' : 'Play Ambient Tone';
  });
}

let cadenceTimer: number | null = null;

window.addEventListener('pagehide', () => {
  if (cadenceTimer !== null) {
    window.clearTimeout(cadenceTimer);
    cadenceTimer = null;
  }
  if (ambientAudio) {
    ambientAudio.pause();
  }
  if (audioCtx && audioCtx.state !== 'closed') {
    void audioCtx.close();
  }
  audioCtx = null;
  gainNode = null;
  playing = false;
  if (soundBtn) {
    soundBtn.setAttribute('aria-pressed', 'false');
    soundBtn.textContent = 'Play Ambient Tone';
  }
});

// Gentle breathing-cadence cue (omits aria-live so screen readers are never spammed,
// and respects prefers-reduced-motion)
const card = document.querySelector('.prayer-card');
if (card) {
  const cadenceEl = document.createElement('p');
  cadenceEl.id = 'breathing-cadence';
  cadenceEl.className = 'prayer-cadence';

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const controls = card.querySelector('.prayer-controls');
  if (controls && controls.parentNode === card) {
    card.insertBefore(cadenceEl, controls.nextSibling);
  } else {
    card.appendChild(cadenceEl);
  }

  if (prefersReducedMotion) {
    cadenceEl.textContent = 'Breathe slowly at your own pace.';
  } else {
    const phases = [
      { key: 'inhale', label: 'Breathe in slowly…', durationMs: 4000 },
      { key: 'hold', label: 'Rest in stillness…', durationMs: 2500 },
      { key: 'exhale', label: 'Breathe out gently…', durationMs: 5500 },
    ];

    let phaseIdx = 0;
    const advanceCadence = () => {
      const phase = phases[phaseIdx];
      cadenceEl.textContent = phase.label;
      if (halo) {
        halo.dataset.phase = phase.key;
      }
      phaseIdx = (phaseIdx + 1) % phases.length;
      cadenceTimer = window.setTimeout(advanceCadence, phase.durationMs);
    };

    advanceCadence();
    window.addEventListener('pageshow', (event) => {
      if (event.persisted && cadenceTimer === null) {
        advanceCadence();
      }
    });
  }
}
