// Interactive TypeScript island for Sister Shroomy's Immersive Prayer Room (ADR-002 / ADR-005)
const field = document.getElementById('candle-field');
const candleBtn = document.getElementById('light-candle');
const soundBtn = document.getElementById('toggle-sound');

let candles = 0;
let audioCtx: AudioContext | null = null;
let gainNode: GainNode | null = null;
let playing = false;

if (candleBtn && field) {
  candleBtn.addEventListener('click', () => {
    candles = Math.min(candles + 1, 12);
    field.textContent = '🕯️ '.repeat(candles).trim();
  });
}

if (soundBtn) {
  soundBtn.addEventListener('click', async () => {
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
    playing = !playing;
    if (gainNode && audioCtx) {
      gainNode.gain.linearRampToValueAtTime(playing ? 0.06 : 0.0, audioCtx.currentTime + 0.8);
    }
    soundBtn.textContent = playing ? 'Mute Ambient Tone' : 'Play Ambient Tone';
  });
}
