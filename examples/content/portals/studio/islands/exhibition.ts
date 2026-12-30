// Interactive TypeScript island for Studio Atelier's full-bleed Interactive Exhibition (ADR-002 / ADR-005)
interface Plate {
  title: string;
  desc: string;
  bg: string;
  rings: [string, string, string, string];
  gridStroke: string;
}

const PLATES: Plate[] = [
  {
    title: 'Plate I — Terracotta Relief',
    desc: 'Full-viewport generative geometric study rendered in pure TypeScript + HTML Canvas. Press Left/Right arrows or choose a plate below.',
    bg: '#14110f',
    rings: ['#3b2a22', '#b24e2e', '#efe4d2', '#c78a3b'],
    gridStroke: 'rgba(239, 228, 210, 0.08)',
  },
  {
    title: 'Plate II — Ochre Grid',
    desc: 'Modular stepped stonework geometry shifting in warm sandstone, ochre, and deep adobe—zero third-party graphics libraries required.',
    bg: '#181410',
    rings: ['#7d5a3c', '#c78a3b', '#f3ece0', '#b24e2e'],
    gridStroke: 'rgba(199, 138, 59, 0.12)',
  },
  {
    title: 'Plate III — Midnight Stone',
    desc: 'High-contrast architectural geometry proving that layout: canvas owns 100% of the viewport while preserving canonical URLs and metadata.',
    bg: '#0e1116',
    rings: ['#1e2b3c', '#3c6e8c', '#e6edf5', '#d9a438'],
    gridStroke: 'rgba(230, 237, 245, 0.08)',
  },
];

const canvas = document.getElementById('exh-canvas') as HTMLCanvasElement | null;
const titleEl = document.getElementById('exh-title');
const descEl = document.getElementById('exh-desc');
const motionBtn = document.getElementById('exh-motion') as HTMLButtonElement | null;
const plateBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-plate]'));

let activePlate = 0;
let paused = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let phase = 0;

function drawSteppedDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  u: number,
  r: number,
  fill: string
): void {
  ctx.beginPath();
  ctx.moveTo(cx - u, cy - r * u);
  ctx.lineTo(cx + u, cy - r * u);
  for (let k = 1; k < r; k++) {
    ctx.lineTo(cx + k * u, cy - (r - k) * u);
    ctx.lineTo(cx + (k + 1) * u, cy - (r - k) * u);
  }
  ctx.lineTo(cx + r * u, cy + u);
  for (let k = 1; k < r; k++) {
    ctx.lineTo(cx + (r - k) * u, cy + k * u);
    ctx.lineTo(cx + (r - k) * u, cy + (k + 1) * u);
  }
  ctx.lineTo(cx - u, cy + r * u);
  for (let k = 1; k < r; k++) {
    ctx.lineTo(cx - k * u, cy + (r - k) * u);
    ctx.lineTo(cx - (k + 1) * u, cy + (r - k) * u);
  }
  ctx.lineTo(cx - r * u, cy - u);
  for (let k = 1; k < r; k++) {
    ctx.lineTo(cx - (r - k) * u, cy - k * u);
    ctx.lineTo(cx - (r - k) * u, cy - (k + 1) * u);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function render(): void {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const plate = PLATES[activePlate] ?? PLATES[0];
  ctx.fillStyle = plate.bg;
  ctx.fillRect(0, 0, w, h);

  // Architectural background grid
  const step = 40;
  ctx.strokeStyle = plate.gridStroke;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= w; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  for (let y = 0; y <= h; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();

  const cx = w * 0.5;
  const cy = h * 0.43;
  const breathe = paused ? 1 : 1 + Math.sin(phase) * 0.03;
  const baseUnit = Math.min(w, h) * 0.032 * breathe;

  // Flanking subtle motif repeats
  ctx.save();
  ctx.globalAlpha = 0.22;
  drawSteppedDiamond(ctx, cx - baseUnit * 13, cy, baseUnit * 0.65, 5, plate.rings[1]);
  drawSteppedDiamond(ctx, cx + baseUnit * 13, cy, baseUnit * 0.65, 5, plate.rings[1]);
  ctx.restore();

  // Central nested stepped relief
  drawSteppedDiamond(ctx, cx, cy, baseUnit, 6, plate.rings[0]);
  drawSteppedDiamond(ctx, cx, cy, baseUnit, 4, plate.rings[1]);
  drawSteppedDiamond(ctx, cx, cy, baseUnit, 2, plate.rings[2]);
  ctx.fillStyle = plate.rings[3];
  ctx.fillRect(cx - baseUnit, cy - baseUnit, baseUnit * 2, baseUnit * 2);
}

function selectPlate(index: number): void {
  activePlate = ((index % PLATES.length) + PLATES.length) % PLATES.length;
  const plate = PLATES[activePlate];
  if (titleEl) titleEl.textContent = plate.title;
  if (descEl) descEl.textContent = plate.desc;
  plateBtns.forEach((btn, idx) => btn.classList.toggle('is-active', idx === activePlate));
  render();
}

plateBtns.forEach((btn) => {
  btn.addEventListener('click', () => selectPlate(Number(btn.dataset.plate ?? 0)));
});

if (motionBtn) {
  motionBtn.setAttribute('aria-pressed', String(paused));
  motionBtn.textContent = paused ? 'Resume Motion' : 'Pause Motion';
  motionBtn.addEventListener('click', () => {
    paused = !paused;
    motionBtn.setAttribute('aria-pressed', String(paused));
    motionBtn.textContent = paused ? 'Resume Motion' : 'Pause Motion';
  });
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight') selectPlate(activePlate + 1);
  if (e.key === 'ArrowLeft') selectPlate(activePlate - 1);
});
window.addEventListener('resize', render);

function tick(): void {
  if (!paused) {
    phase += 0.018;
    render();
  }
  window.requestAnimationFrame(tick);
}

selectPlate(0);
window.requestAnimationFrame(tick);
