'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLOR_SETS = {
  dark: [
    null,
    '#00f0ff', // I - neon cyan
    '#fcee0a', // O - neon yellow
    '#b967ff', // T - neon purple
    '#05ffa1', // S - neon green
    '#ff2a6d', // Z - neon magenta
    '#7db4ff', // J - pale cyberpunk blue (Edgerunners)
    '#ff8a1f', // L - neon orange
  ],
  // mismos índices (1 = I … 7 = L), tonos más saturados/oscuros para fondo claro
  light: [
    null,
    '#00a3b4',
    '#e6c800',
    '#8a2be2',
    '#00a86b',
    '#e0115f',
    '#2455e0',
    '#f06a00',
  ],
};
let COLORS = COLOR_SETS.dark;

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
];

const LINE_SCORES = [0, 100, 300, 500, 800];

// ---- Récords (localStorage) ----
const RECORDS_KEY = 'tetris-records';
const STATS_KEY = 'tetris-stats';
const MAX_RECORDS = 5;
const MAX_NAME = 12;
const DEFAULT_NAME = 'JUGADOR';

function loadRecords() {
  try {
    const data = JSON.parse(localStorage.getItem(RECORDS_KEY));
    if (Array.isArray(data)) {
      return data
        .filter(r => r && typeof r.score === 'number')
        .sort((a, b) => b.score - a.score)
        .slice(0, MAX_RECORDS);
    }
  } catch (e) {}
  return [];
}

function loadStats() {
  try {
    const data = JSON.parse(localStorage.getItem(STATS_KEY));
    if (data && typeof data === 'object') {
      return { bestCombo: Number(data.bestCombo) || 0, maxLines: Number(data.maxLines) || 0 };
    }
  } catch (e) {}
  return { bestCombo: 0, maxLines: 0 };
}

function persist(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
}

let records = loadRecords();
let stats = loadStats();
let pendingEntry = null;  // { score, lines, combo } mientras el jugador escribe su nombre
let highlightIdx = -1;    // fila recién guardada a resaltar

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderRecords() {
  // lista a mostrar: los récords guardados, con la entrada pendiente insertada si la hay
  let rows = records.map((r, i) => ({ ...r, cls: i === highlightIdx ? 'is-new' : '' }));
  if (pendingEntry) {
    // mismo criterio que saveRecord(): tras los empates
    const pos = rows.filter(r => r.score >= pendingEntry.score).length;
    const name = nameInput.value.trim().slice(0, MAX_NAME) || DEFAULT_NAME;
    rows.splice(pos, 0, { ...pendingEntry, name, cls: 'is-new' });
    rows = rows.slice(0, MAX_RECORDS);
  }
  let html = '';
  for (let i = 0; i < MAX_RECORDS; i++) {
    const r = rows[i];
    if (r) {
      html += `<tr class="${r.cls}"><td>${i + 1}</td><td>${escapeHtml(r.name)}</td><td>${r.score.toLocaleString()}</td><td>${r.lines}</td><td>${r.combo}</td></tr>`;
    } else {
      html += `<tr class="is-empty"><td>${i + 1}</td><td>---</td><td>---</td><td>---</td><td>---</td></tr>`;
    }
  }
  document.querySelectorAll('.records-body').forEach(tb => { tb.innerHTML = html; });
  document.querySelectorAll('.stat-combo').forEach(el => { el.textContent = stats.bestCombo; });
  document.querySelectorAll('.stat-lines').forEach(el => { el.textContent = stats.maxLines; });
}

function saveRecord() {
  if (!pendingEntry) return;
  const name = nameInput.value.trim().slice(0, MAX_NAME) || DEFAULT_NAME;
  const entry = { name, score: pendingEntry.score, lines: pendingEntry.lines, combo: pendingEntry.combo };
  records.push(entry);  // al final: con empate, la nueva queda debajo
  records.sort((a, b) => b.score - a.score);  // sort es estable
  records = records.slice(0, MAX_RECORDS);
  persist(RECORDS_KEY, records);
  highlightIdx = records.indexOf(entry);
  pendingEntry = null;
  entryForm.classList.add('hidden');
  renderRecords();
}

function resetRecords() {
  if (!confirm('¿Borrar todos los récords y estadísticas?')) return;
  records = [];
  stats = { bestCombo: 0, maxLines: 0 };
  highlightIdx = -1;
  try {
    localStorage.removeItem(RECORDS_KEY);
    localStorage.removeItem(STATS_KEY);
  } catch (e) {}
  renderRecords();
}

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const themeBtn = document.getElementById('theme-toggle');
const gameoverActions = document.getElementById('gameover-actions');
const pauseMenu = document.getElementById('pause-menu');
const controlsView = document.getElementById('controls-view');
const resumeBtn = document.getElementById('resume-btn');
const pauseRestartBtn = document.getElementById('pause-restart-btn');
const controlsBtn = document.getElementById('controls-btn');
const controlsBackBtn = document.getElementById('controls-back-btn');
const startLevelSel = document.getElementById('start-level');
const startOverlay = document.getElementById('start-overlay');
const startBtn = document.getElementById('start-btn');
const entryForm = document.getElementById('entry-form');
const nameInput = document.getElementById('player-name');
const skinSelect = document.getElementById('skin-select');

let gridColor, blockCore, blockBlur;
let skin; // skin activo (ver SKINS)

// Paleta pastel (índices 1 = I … 7 = L, igual que COLOR_SETS)
const PASTEL_PALETTE = [
  null,
  '#a8e6ff', // I
  '#fff3a3', // O
  '#d7b8ff', // T
  '#b5f5d0', // S
  '#ffb3c7', // Z
  '#b3c8ff', // J
  '#ffd1a3', // L
];

// Cada skin aporta una paleta (null = usar la del tema claro/oscuro) y su función de dibujo.
// draw(ctx, px, py, s, color, ghost): px/py es la esquina y s el lado útil del bloque.
const SKINS = {
  retro:  { label: 'Retro',     palette: null,            draw: drawRetro },
  neon:   { label: 'Neon',      palette: COLOR_SETS.dark, draw: drawNeon },
  pastel: { label: 'Pastel',    palette: PASTEL_PALETTE,  draw: drawPastel },
  pixel:  { label: 'Pixel art', palette: null,            draw: drawPixel },
};

function refreshPalette() {
  const isLight = document.documentElement.dataset.theme === 'light';
  COLORS = skin.palette || COLOR_SETS[isLight ? 'light' : 'dark'];
}

function applySkin(name, save) {
  if (!SKINS[name]) name = 'retro';
  skin = SKINS[name];
  document.documentElement.dataset.skin = name;
  skinSelect.value = name;
  refreshPalette();
  if (save) {
    try { localStorage.setItem('skin', name); } catch (e) {}
  }
  // repintar aunque el juego esté en pausa o terminado
  if (current) { draw(); drawNext(); }
}

function applyTheme(theme, save) {
  document.documentElement.dataset.theme = theme;
  refreshPalette();
  const css = getComputedStyle(document.documentElement);
  gridColor = css.getPropertyValue('--grid').trim();
  blockCore = css.getPropertyValue('--block-core').trim();
  blockBlur = parseFloat(css.getPropertyValue('--block-blur'));
  const isLight = theme === 'light';
  themeBtn.textContent = isLight ? 'Modo oscuro' : 'Modo claro';
  themeBtn.setAttribute('aria-pressed', String(isLight));
  if (save) {
    try { localStorage.setItem('theme', theme); } catch (e) {}
  }
  // repintar aunque el juego esté en pausa o terminado
  if (current) { draw(); drawNext(); }
}

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;
let combo, gameMaxCombo, started;  // combo = piezas consecutivas que limpian líneas
let startLevel = 1;      // nivel con el que arranca cada partida (lo elige el menú de pausa)
let inputLockUntil = 0;  // ignora inputs hasta este instante tras reanudar (evita movimientos accidentales)

function speedFor(lvl) {
  return Math.max(100, 1000 - (lvl - 1) * 90);
}

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * 7) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = startLevel + Math.floor(lines / 10);
    dropInterval = speedFor(level);
    updateHUD();
  }
  return cleared;
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  if (clearLines()) {
    combo++;
    if (combo > gameMaxCombo) gameMaxCombo = combo;
  } else {
    combo = 0;
  }
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

// ---- Funciones de dibujo por skin ----

// Retro: bloque plano con núcleo oscuro y brillo superior (estilo original)
function drawRetro(c, px, py, s, color, ghost) {
  c.shadowColor = color;
  c.shadowBlur = ghost ? 0 : blockBlur;
  c.fillStyle = color;
  c.fillRect(px, py, s, s);
  c.shadowBlur = 0;
  // núcleo oscuro con borde neón
  c.fillStyle = blockCore;
  c.fillRect(px + 4, py + 4, s - 8, s - 8);
  c.fillStyle = 'rgba(255,255,255,0.35)';
  c.fillRect(px, py, s, 2);
}

// Neon: contorno de tubo con fuerte brillo (shadowBlur) sobre fondo negro
function drawNeon(c, px, py, s, color, ghost) {
  c.shadowColor = color;
  c.shadowBlur = ghost ? 0 : 14;
  c.strokeStyle = color;
  c.lineWidth = 2;
  c.strokeRect(px + 2, py + 2, s - 4, s - 4);
  c.shadowBlur = 0;
  // destello blanco-caliente en el centro del tubo
  c.fillStyle = 'rgba(255,255,255,0.7)';
  c.fillRect(px + s / 2 - 2, py + s / 2 - 2, 4, 4);
}

// Pastel: colores suaves con esquinas redondeadas y un reflejo interior
function drawPastel(c, px, py, s, color) {
  const r = s * 0.22;
  roundRectPath(c, px, py, s, s, r);
  c.fillStyle = color;
  c.fill();
  roundRectPath(c, px + 3, py + 3, s - 6, s - 6, r * 0.7);
  c.fillStyle = 'rgba(255,255,255,0.35)';
  c.fill();
}

function roundRectPath(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

// Pixel art: textura de tablero 4×4 de píxeles y bisel de luz/sombra
function drawPixel(c, px, py, s, color) {
  const p = s / 4;
  c.fillStyle = color;
  c.fillRect(px, py, s, s);
  c.fillStyle = 'rgba(0,0,0,0.18)';
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++)
      if ((i + j) % 2) c.fillRect(px + i * p, py + j * p, p, p);
  // bisel: luz arriba-izquierda, sombra abajo-derecha
  c.fillStyle = 'rgba(255,255,255,0.45)';
  c.fillRect(px, py, s, p / 2);
  c.fillRect(px, py, p / 2, s);
  c.fillStyle = 'rgba(0,0,0,0.35)';
  c.fillRect(px, py + s - p / 2, s, p / 2);
  c.fillRect(px + s - p / 2, py, p / 2, s);
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const px = x * size + 1, py = y * size + 1, s = size - 2;
  context.globalAlpha = alpha ?? 1;
  skin.draw(context, px, py, s, COLORS[colorIndex], alpha !== undefined);
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = gridColor;
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

// view: 'gameover' | 'pause' | 'controls' — qué bloque del overlay se muestra
function showView(view) {
  gameoverActions.classList.toggle('hidden', view !== 'gameover');
  pauseMenu.classList.toggle('hidden', view !== 'pause');
  controlsView.classList.toggle('hidden', view !== 'controls');
}

function endGame() {
  if (gameOver) return;  // el loop puede volver a llamarlo mientras la pieza sigue colisionando
  gameOver = true;
  cancelAnimationFrame(animId);

  // estadísticas globales: se actualizan en cada partida
  let statsChanged = false;
  if (gameMaxCombo > stats.bestCombo) { stats.bestCombo = gameMaxCombo; statsChanged = true; }
  if (lines > stats.maxLines) { stats.maxLines = lines; statsChanged = true; }
  if (statsChanged) persist(STATS_KEY, stats);

  // ¿entra en el top?
  const qualifies = score > 0 && (records.length < MAX_RECORDS || score > records[MAX_RECORDS - 1].score);
  pendingEntry = qualifies ? { score, lines, combo: gameMaxCombo } : null;
  entryForm.classList.toggle('hidden', !qualifies);
  nameInput.value = '';

  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  showView('gameover');
  renderRecords();
  overlay.classList.remove('hidden');
  if (qualifies) nameInput.focus();
}

function togglePause() {
  if (!started || gameOver) return;
  paused = !paused;
  if (!paused) {
    overlay.classList.add('hidden');
    // quita el foco de los botones del menú para que Espacio no los dispare
    if (overlay.contains(document.activeElement)) document.activeElement.blur();
    lastTime = performance.now();
    inputLockUntil = lastTime + 250;
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    showView('pause');
    overlay.classList.remove('hidden');
  }
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  if (gameOver) return;  // la partida terminó dentro de lockPiece()
  draw();
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  level = startLevel;
  combo = 0;
  gameMaxCombo = 0;
  pendingEntry = null;
  highlightIdx = -1;
  started = true;
  paused = false;
  gameOver = false;
  dropInterval = speedFor(level);
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  startOverlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;  // escribir el nombre no controla el juego
  if (e.code === 'KeyP' || e.code === 'Escape') { togglePause(); return; }
  if (e.target === skinSelect) return; // flechas/Espacio no deben mover la pieza mientras se elige skin
  // con el menú abierto o justo al reanudar, ningún input llega al juego
  if (!started || paused || gameOver || performance.now() < inputLockUntil) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

startBtn.addEventListener('click', init);
restartBtn.addEventListener('click', init);
pauseRestartBtn.addEventListener('click', init);
resumeBtn.addEventListener('click', () => { if (paused) togglePause(); });
controlsBtn.addEventListener('click', () => showView('controls'));
controlsBackBtn.addEventListener('click', () => showView('pause'));

for (let l = 1; l <= 10; l++) {
  const opt = document.createElement('option');
  opt.value = String(l);
  opt.textContent = String(l);
  startLevelSel.appendChild(opt);
}
startLevelSel.value = String(startLevel);
startLevelSel.addEventListener('change', () => {
  startLevel = Number(startLevelSel.value); // aplica a la próxima partida
});
entryForm.addEventListener('submit', e => { e.preventDefault(); saveRecord(); });
nameInput.addEventListener('input', () => { if (pendingEntry) renderRecords(); });
document.querySelectorAll('.reset-records-btn').forEach(btn => btn.addEventListener('click', resetRecords));

themeBtn.addEventListener('click', () => {
  applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light', true);
  themeBtn.blur(); // evita que Espacio sobre el botón dispare hardDrop
});

skinSelect.addEventListener('change', e => {
  applySkin(e.target.value, true);
  skinSelect.blur();
});

// skin antes que tema: applyTheme → refreshPalette necesita `skin` ya definido
let savedSkin = 'retro';
try { savedSkin = localStorage.getItem('skin') || 'retro'; } catch (e) {}
applySkin(savedSkin, false);
applyTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark', false);
// pantalla de inicio: se muestra el tablero vacío y los récords hasta pulsar "Jugar"
drawGrid();
renderRecords();
