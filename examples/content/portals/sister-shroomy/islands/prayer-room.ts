// Interactive TypeScript island for Sister Shroomy's Immersive Prayer Room (ADR-002 / ADR-005 / ADR-006)
const canvasRoot = document.getElementById('didxa-canvas-root');
const field = document.getElementById('candle-field');
const candleBtn = document.getElementById('light-candle');
const soundBtn = document.getElementById('toggle-sound');

let candles = 0;
let audioCtx: AudioContext | null = null;
let gainNode: GainNode | null = null;
let ambientAudio: HTMLAudioElement | null = null;
let playing = false;

const ambientSrc = canvasRoot?.dataset.ambientSrc?.trim() || '';

if (candleBtn && field) {
  candleBtn.addEventListener('click', () => {
    candles = Math.min(candles + 1, 12);
    field.textContent = '🕯️ '.repeat(candles).trim();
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
    soundBtn.textContent = playing ? 'Mute Ambient Tone' : 'Play Ambient Tone';
  });
}

// Gentle breathing-cadence status hint
const card = document.querySelector('.prayer-card');
if (card) {
  const cadenceEl = document.createElement('p');
  cadenceEl.id = 'breathing-cadence';
  cadenceEl.setAttribute('role', 'status');
  cadenceEl.setAttribute('aria-live', 'polite');
  cadenceEl.style.marginTop = '1.25rem';
  cadenceEl.style.fontSize = '0.9rem';
  cadenceEl.style.opacity = '0.8';

  const phases = [
    { label: 'Breathe in slowly…', durationMs: 4000 },
    { label: 'Rest in stillness…', durationMs: 2500 },
    { label: 'Breathe out gently…', durationMs: 5500 },
  ];

  let phaseIdx = 0;
  const advanceCadence = () => {
    const phase = phases[phaseIdx];
    cadenceEl.textContent = phase.label;
    phaseIdx = (phaseIdx + 1) % phases.length;
    window.setTimeout(advanceCadence, phase.durationMs);
  };

  const controls = card.querySelector('.prayer-controls');
  if (controls && controls.parentNode === card) {
    card.insertBefore(cadenceEl, controls.nextSibling);
  } else {
    card.appendChild(cadenceEl);
  }

  advanceCadence();
}

