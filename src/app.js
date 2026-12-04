import { G, MAX_BODIES, SOFTENING, createBody, step, predictTrajectory, validateSnapshot } from './physics.js';
import { PRESETS, createPreset } from './presets.js';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const canvas = $('#universe');
const ctx = canvas.getContext('2d', { alpha: false });
const palette = ['#7ce8d0', '#78acff', '#b3a0ff', '#ff98bd', '#ffd38a', '#ff9a7a'];
const defaults = { gravity: 1, collisions: true, trailLength: 240, speed: 1 };
const state = {
  bodies: [], settings: { ...defaults }, preset: 'solar', tool: 'planet', mass: 20,
  paused: matchMedia('(prefers-reduced-motion: reduce)').matches,
  elapsed: 0, collisions: 0, selectedId: null, custom: false,
};
const camera = { x: 0, y: 0, zoom: 1 };
let width = 800, height = 800, dpr = 1, initialSnapshot;
let drag = null, preview = [], colorIndex = 0, lastFrame = 0, accumulator = 0;
let fps = 60, fpsFrames = 0, fpsSince = 0, statsSince = 0, toastTimer;
let twoFinger = null, gestureActive = false;
const pointers = new Map();
const stars = [];
let starSeed = 4791;
function random() { starSeed = (starSeed * 16807) % 2147483647; return (starSeed - 1) / 2147483646; }
for (let i = 0; i < 210; i++) stars.push({ x: random(), y: random(), r: .3 + random() * .8, opacity: .12 + random() * .38 });

function toast(message) {
  $('#toast').textContent = message;
  $('#toast').classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 4200);
}

function origin() { return { x: width / 2, y: height / 2 - 26 }; }
function screenPoint(body) {
  const center = origin();
  return { x: center.x + (body.x - camera.x) * camera.zoom, y: center.y + (body.y - camera.y) * camera.zoom };
}
function worldPoint(x, y) {
  const center = origin();
  return { x: (x - center.x) / camera.zoom + camera.x, y: (y - center.y) / camera.zoom + camera.y };
}
function eventPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}
function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }

function fitView() {
  if (!state.bodies.length) {
    camera.x = camera.y = 0;
    camera.zoom = Math.min((width - 70) / 680, (height - 320) / 680, 1.25);
  } else {
    const bounds = state.bodies.reduce((b, body) => ({
      minX: Math.min(b.minX, body.x - body.radius), maxX: Math.max(b.maxX, body.x + body.radius),
      minY: Math.min(b.minY, body.y - body.radius), maxY: Math.max(b.maxY, body.y + body.radius),
    }), { minX: -320, maxX: 320, minY: -320, maxY: 320 });
    camera.x = (bounds.minX + bounds.maxX) / 2;
    camera.y = (bounds.minY + bounds.maxY) / 2;
    camera.zoom = Math.min((width - 90) / (bounds.maxX - bounds.minX), (height - 320) / (bounds.maxY - bounds.minY), 1.4);
  }
  camera.zoom = clamp(camera.zoom, .005, 5);
  updateZoom();
}
function updateZoom() { $('#zoom-value').textContent = `${Math.round(camera.zoom * 100)}%`; }
function zoomAt(factor, position = origin()) {
  const before = worldPoint(position.x, position.y);
  camera.zoom = clamp(camera.zoom * factor, .005, 5);
  const after = worldPoint(position.x, position.y);
  camera.x += before.x - after.x; camera.y += before.y - after.y;
  updateZoom();
}

function resize() {
  const rect = canvas.getBoundingClientRect();
  const oldWidth = width;
  width = rect.width; height = rect.height;
  dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (Math.abs(oldWidth - width) > 100 || !lastFrame) fitView();
  render();
}

function snapshot() {
  return {
    version: 1, preset: state.preset,
    bodies: state.bodies.map(({ id, name, type, color, mass, x, y, vx, vy }) => ({
      id, name, type, color, mass,
      x: +x.toFixed(5), y: +y.toFixed(5), vx: +vx.toFixed(6), vy: +vy.toFixed(6),
    })),
    settings: { ...state.settings },
  };
}
function clearInteraction() {
  drag = null; preview = []; twoFinger = null; gestureActive = false; pointers.clear();
  state.selectedId = null;
  $('#selection-card').hidden = true;
  canvas.style.cursor = 'crosshair';
}
function applySnapshot(value, { shared = false } = {}) {
  const parsed = validateSnapshot(value);
  state.bodies = parsed.bodies; state.settings = parsed.settings;
  state.preset = parsed.preset || 'empty'; state.elapsed = 0; state.collisions = 0;
  state.custom = true;
  clearInteraction(); initialSnapshot = snapshot(); accumulator = 0;
  syncControls(); fitView(); updateSceneHeading(shared ? 'A shared universe' : 'Your saved universe'); updateStats();
}
function loadPreset(id, announce = true) {
  state.bodies = createPreset(id); state.preset = id; state.custom = false;
  state.elapsed = 0; state.collisions = 0; accumulator = 0; clearInteraction();
  // Start the scene in motion with actual simulated history, not decorative trails.
  for (let i = 0; i < 220; i++) step(state.bodies, 1, state.settings);
  initialSnapshot = snapshot();
  syncControls(); updateSceneHeading(); fitView(); updateStats();
  if (announce) toast(id === 'empty' ? 'A clean slate. Build something wonderfully unstable.' : `${PRESETS.find(p => p.id === id).name} is ready.`);
}
function resetScene() {
  const paused = state.paused;
  if (state.custom) applySnapshot(initialSnapshot);
  else loadPreset(state.preset, false);
  state.paused = paused; syncControls();
  toast('Universe reset. Another chance at cosmic order.');
}
function updateSceneHeading(customName) {
  const info = PRESETS.find(p => p.id === state.preset) || PRESETS[3];
  $('#scene-name').replaceChildren(document.createTextNode(customName || info.name));
  const symbol = document.createElement('span'); symbol.className = 'scene-star'; symbol.textContent = '✳';
  $('#scene-name').append(symbol);
  $('#scene-description').textContent = customName ? 'One moment in space. A new possibility.' : info.description;
  $('#scene-number').textContent = state.custom ? 'CUSTOM SCENE' : `SCENE 0${PRESETS.indexOf(info) + 1}`;
  $$('.preset').forEach(button => {
    const selected = !state.custom && button.dataset.preset === state.preset;
    button.classList.toggle('active', selected); button.setAttribute('aria-pressed', String(selected));
  });
}
function updateRange(input) {
  const percent = (Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min)) * 100;
  input.style.setProperty('--range-fill', `${percent}%`);
}
function syncControls() {
  $('#gravity').value = state.settings.gravity;
  $('#gravity-value').textContent = `${state.settings.gravity.toFixed(1)}×`;
  $('#trails').checked = state.settings.trailLength > 0;
  $('#collisions').checked = state.settings.collisions;
  $$('[data-speed]').forEach(button => {
    const active = Number(button.dataset.speed) === state.settings.speed;
    button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active));
  });
  $('#play-pause').setAttribute('aria-label', state.paused ? 'Resume simulation' : 'Pause simulation');
  $('#play-pause').innerHTML = state.paused
    ? '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="m6 3 11 7-11 7V3Z"/></svg>'
    : '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><rect x="5" y="4" width="3" height="12" rx="1"/><rect x="12" y="4" width="3" height="12" rx="1"/></svg>';
  $('#scene-state').textContent = state.paused ? 'TIME IS PAUSED' : 'LIVE SIMULATION';
  $('.live-dot').style.background = state.paused ? '#8d9ba8' : '#a4e9c4';
  $('.space-hint').innerHTML = `<kbd>SPACE</kbd> to ${state.paused ? 'play' : 'pause'}`;
  $$('input[type=range]').forEach(updateRange);
}
function togglePause() { state.paused = !state.paused; accumulator = 0; syncControls(); }
function selectTool(type) {
  state.tool = type;
  const masses = { planet: [4, 120, 20, 1], star: [500, 8000, 2500, 100], blackhole: [3000, 20000, 10000, 500] };
  const [min, max, value, increment] = masses[type];
  state.mass = value;
  // Set the increment before the value: browsers snap a new value to the old
  // step otherwise when switching from a massive black hole back to a planet.
  Object.assign($('#mass'), { min, max, step: increment, value });
  $('#mass-value').textContent = `${value.toLocaleString()} m⊕`;
  updateRange($('#mass'));
  $$('.tool').forEach(button => {
    const active = button.dataset.tool === type;
    button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active));
  });
  const names = { planet: 'planet', star: 'star', blackhole: 'black hole' };
  $('#canvas-tip').textContent = `Click + drag to launch a ${names[type]}. Let gravity do the rest.`;
  preview = [];
}

function updateStats() {
  $('#body-count').textContent = String(state.bodies.length).padStart(2, '0');
  const total = state.bodies.reduce((sum, b) => sum + b.mass, 0);
  const format = total >= 100000 ? `${(total / 1000).toFixed(1)}k` : Math.round(total).toLocaleString();
  $('#total-mass').replaceChildren(document.createTextNode(`${format} `));
  const unit = document.createElement('small'); unit.textContent = 'm⊕'; $('#total-mass').append(unit);
  $('#collision-count').textContent = String(state.collisions).padStart(2, '0');
  $('#sim-time').textContent = `T + ${Math.floor(state.elapsed / 60).toString().padStart(4, '0')}`;
  $('#sim-time').title = `${state.settings.speed}× simulation speed; time in simulation seconds`;
  $('#fps').textContent = state.paused ? '—' : String(Math.round(fps));
  $('#empty-prompt').hidden = state.bodies.length > 0;
  $('#add-orbit').disabled = state.bodies.length >= MAX_BODIES;
  if (state.selectedId) {
    const selected = state.bodies.find(b => b.id === state.selectedId);
    if (!selected) { state.selectedId = null; $('#selection-card').hidden = true; }
    else {
      $('#selected-name').textContent = selected.name;
      $('#selected-info').textContent = `${Math.round(selected.mass).toLocaleString()} m⊕ · ${Math.hypot(selected.vx, selected.vy).toFixed(2)} u/t`;
    }
  }
}

function bodyAt(point) {
  return [...state.bodies].reverse().find(body => {
    const p = screenPoint(body);
    return Math.hypot(p.x - point.x, p.y - point.y) <= Math.max(10, body.radius * camera.zoom + 4);
  });
}
function makeLaunch(start, end) {
  const world = worldPoint(start.x, start.y);
  const color = state.tool === 'star' ? '#ffd38a' : state.tool === 'blackhole' ? '#c2a4ff' : palette[colorIndex % palette.length];
  // Velocity scales in screen space for predictable touch and mouse gestures.
  return { ...world, vx: (end.x - start.x) * .025 / Math.sqrt(camera.zoom), vy: (end.y - start.y) * .025 / Math.sqrt(camera.zoom),
    mass: state.mass, type: state.tool, color, name: state.tool === 'blackhole' ? 'Your singularity' : state.tool === 'star' ? 'Your star' : `Explorer ${colorIndex + 1}` };
}
function addBody(data) {
  if (state.bodies.length >= MAX_BODIES) { toast(`This universe is full (${MAX_BODIES} bodies). Remove a body or reset.`); return; }
  try { state.bodies.push(createBody(data)); colorIndex++; updateStats(); }
  catch { toast('Move closer to the universe before launching a body.'); }
}
function addOrbitingPlanet() {
  if (!state.bodies.length) {
    addBody({ type: 'star', mass: 5000, x: camera.x, y: camera.y, color: '#ffd38a', name: 'Your sun' });
    toast('A sun to start with. Press again to give it a planet.'); return;
  }
  const largest = state.bodies.reduce((a, b) => a.mass > b.mass ? a : b);
  const angle = colorIndex * 2.39996 + .7;
  const radius = Math.max(95, largest.radius * 4) + (colorIndex % 5) * 33;
  const velocity = Math.sqrt(G * state.settings.gravity * largest.mass * radius * radius / ((radius * radius + SOFTENING * SOFTENING) ** 1.5));
  addBody({ x: largest.x + Math.cos(angle) * radius, y: largest.y + Math.sin(angle) * radius,
    vx: largest.vx - Math.sin(angle) * velocity, vy: largest.vy + Math.cos(angle) * velocity,
    mass: 8, type: 'planet', color: palette[colorIndex % palette.length], name: `Explorer ${colorIndex + 1}` });
  toast('One more world in motion.');
}

function drawGrid() {
  ctx.fillStyle = '#090f17'; ctx.fillRect(0, 0, width, height);
  const center = origin();
  const glow = ctx.createRadialGradient(center.x, center.y, 20, center.x, center.y, Math.max(width, height) * .6);
  glow.addColorStop(0, '#16252b'); glow.addColorStop(.48, '#101a24'); glow.addColorStop(1, '#090f17');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, width, height);
  const nebula = ctx.createRadialGradient(width * .76, height * .46, 0, width * .76, height * .46, width * .6);
  nebula.addColorStop(0, '#34213b15'); nebula.addColorStop(1, '#34213b00');
  ctx.fillStyle = nebula; ctx.fillRect(0, 0, width, height);
  for (const star of stars) {
    ctx.globalAlpha = star.opacity; ctx.fillStyle = '#b8d3df';
    const x = (star.x * width - camera.x * .012 + width) % width;
    const y = (star.y * height - camera.y * .012 + height) % height;
    ctx.beginPath(); ctx.arc(x, y, star.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Subtle observatory crosshair grid, fixed to world coordinates.
  const spacing = 80 * camera.zoom;
  if (spacing > 24) {
    const base = screenPoint({ x: 0, y: 0 });
    ctx.strokeStyle = '#7695a411'; ctx.lineWidth = .7; ctx.beginPath();
    for (let x = ((base.x % spacing) + spacing) % spacing; x < width; x += spacing) {
      for (let y = ((base.y % spacing) + spacing) % spacing; y < height; y += spacing) {
        ctx.moveTo(x - 2, y); ctx.lineTo(x + 2, y); ctx.moveTo(x, y - 2); ctx.lineTo(x, y + 2);
      }
    }
    ctx.stroke();
  }
}
function drawTrails() {
  for (const body of state.bodies) {
    if (body.trail.length < 2) continue;
    // Fade a real trajectory in six segments. No full-canvas smearing.
    const count = body.trail.length;
    for (let segment = 0; segment < 6; segment++) {
      const from = Math.floor(segment * (count - 1) / 6);
      const to = Math.floor((segment + 1) * (count - 1) / 6);
      ctx.beginPath();
      for (let i = from; i <= to; i++) {
        const p = screenPoint(body.trail[i]);
        if (i === from) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = body.color; ctx.globalAlpha = (.08 + segment * .105) * (body.mass < 1 ? .65 : 1);
      ctx.lineWidth = body.type === 'planet' ? 1.2 : 1.5; ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}
function drawBody(body) {
  const p = screenPoint(body);
  const radius = Math.max(body.mass < 1 ? 1.2 : 2.3, body.radius * camera.zoom);
  if (p.x < -100 || p.x > width + 100 || p.y < -100 || p.y > height + 100) return;
  const star = body.type === 'star', hole = body.type === 'blackhole';
  if (star || hole) {
    const aura = ctx.createRadialGradient(p.x, p.y, radius * .4, p.x, p.y, radius * 5);
    aura.addColorStop(0, `${body.color}55`); aura.addColorStop(.27, `${body.color}15`); aura.addColorStop(1, `${body.color}00`);
    ctx.fillStyle = aura; ctx.beginPath(); ctx.arc(p.x, p.y, radius * 5, 0, Math.PI * 2); ctx.fill();
  }
  if (hole) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(-.35);
    ctx.strokeStyle = body.color; ctx.lineWidth = 1.7;
    ctx.shadowBlur = 15; ctx.shadowColor = body.color;
    ctx.beginPath(); ctx.ellipse(0, 0, radius * 2.25, radius * .68, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.shadowBlur = 0; ctx.restore();
    ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, Math.PI * 2); ctx.fillStyle = '#03060c'; ctx.fill();
    ctx.strokeStyle = '#edddff'; ctx.lineWidth = 1.7; ctx.shadowBlur = 12; ctx.shadowColor = body.color; ctx.stroke(); ctx.shadowBlur = 0;
    ctx.strokeStyle = `${body.color}50`; ctx.lineWidth = .7; ctx.beginPath(); ctx.arc(p.x, p.y, radius * 1.27, 0, Math.PI * 2); ctx.stroke();
  } else {
    const shading = ctx.createRadialGradient(p.x - radius * .32, p.y - radius * .35, 0, p.x + radius * .1, p.y + radius * .15, radius * 1.2);
    shading.addColorStop(0, star ? '#fff4d8' : '#d6fff0'); shading.addColorStop(star ? .4 : .2, body.color); shading.addColorStop(1, star ? '#d88d47' : '#18242f');
    ctx.fillStyle = shading; ctx.shadowBlur = star ? 20 : body.mass < 1 ? 4 : 9; ctx.shadowColor = body.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
    if (star) { ctx.strokeStyle = '#ffdfad60'; ctx.lineWidth = .7; ctx.beginPath(); ctx.arc(p.x, p.y, radius * 1.22, 0, Math.PI * 2); ctx.stroke(); }
  }
  if (state.selectedId === body.id) {
    ctx.strokeStyle = '#d4ffe3'; ctx.lineWidth = 1; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.arc(p.x, p.y, radius + 8, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  }
  if (body.mass >= 4 && (camera.zoom > .4 || star || hole)) {
    ctx.font = '8px ui-monospace, monospace'; ctx.fillStyle = '#94a8b6'; ctx.letterSpacing = '1px';
    ctx.fillText(body.name.toUpperCase().slice(0, 24), p.x + radius + 10, p.y + 3);
    ctx.letterSpacing = '0px';
  }
}
function drawLaunch() {
  if (!drag || drag.kind !== 'launch') return;
  const { start, current } = drag;
  ctx.setLineDash([3, 6]); ctx.strokeStyle = '#beffda80'; ctx.lineWidth = 1;
  ctx.beginPath(); preview.forEach((position, i) => { const p = screenPoint(position); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }); ctx.stroke();
  ctx.setLineDash([]); ctx.strokeStyle = '#bff9d9'; ctx.beginPath(); ctx.moveTo(start.x, start.y); ctx.lineTo(current.x, current.y); ctx.stroke();
  ctx.beginPath(); ctx.arc(start.x, start.y, 6, 0, Math.PI * 2); ctx.stroke();
  const angle = Math.atan2(current.y - start.y, current.x - start.x);
  ctx.beginPath(); ctx.moveTo(current.x - 9 * Math.cos(angle - .4), current.y - 9 * Math.sin(angle - .4));
  ctx.lineTo(current.x, current.y); ctx.lineTo(current.x - 9 * Math.cos(angle + .4), current.y - 9 * Math.sin(angle + .4)); ctx.stroke();
  const data = makeLaunch(start, current);
  ctx.fillStyle = '#c5e6d4'; ctx.font = '10px ui-monospace, monospace'; ctx.fillText(`LAUNCH · ${Math.hypot(data.vx, data.vy).toFixed(1)} u/t`, current.x + 14, current.y - 12);
}
function render() {
  drawGrid(); if (state.settings.trailLength) drawTrails();
  [...state.bodies].sort((a, b) => a.mass - b.mass).forEach(drawBody);
  drawLaunch();
}
function frame(now) {
  const delta = lastFrame ? Math.min((now - lastFrame) / 1000, .05) : 0;
  lastFrame = now;
  // Holding a launch gesture freezes the universe so its starting point is clear.
  if (!state.paused && !document.hidden && drag?.kind !== 'launch' && !document.querySelector('dialog[open]')) {
    accumulator += delta * 60 * state.settings.speed;
    let iterations = 0;
    while (accumulator >= 1 && iterations < 12) {
      const result = step(state.bodies, 1, state.settings);
      state.collisions += result.collisions; state.elapsed++;
      accumulator--; iterations++;
    }
    if (iterations === 12) accumulator = 0;
  } else accumulator = 0;
  fpsFrames++;
  if (now - fpsSince >= 750) { fps = fpsFrames / ((now - fpsSince) / 1000); fpsFrames = 0; fpsSince = now; }
  if (now - statsSince >= 150) { updateStats(); statsSince = now; }
  render(); requestAnimationFrame(frame);
}

function gestureGeometry() {
  const [a, b] = [...pointers.values()];
  return { midpoint: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)) };
}
canvas.addEventListener('pointerdown', event => {
  if (event.button !== 0 && event.button !== 2) return;
  const point = eventPoint(event); pointers.set(event.pointerId, point); canvas.setPointerCapture(event.pointerId);
  if (pointers.size >= 2) { gestureActive = true; drag = null; preview = []; twoFinger = gestureGeometry(); return; }
  if (gestureActive) return;
  const selected = bodyAt(point);
  const kind = event.button === 2 || event.shiftKey ? 'pan' : selected ? 'inspect' : 'launch';
  drag = { kind, start: point, current: point, camera: { x: camera.x, y: camera.y }, bodyId: selected?.id, pointerId: event.pointerId };
  if (kind === 'pan') canvas.style.cursor = 'grabbing';
  if (kind === 'launch') { state.selectedId = null; $('#selection-card').hidden = true; }
});
canvas.addEventListener('pointermove', event => {
  const point = eventPoint(event);
  if (pointers.has(event.pointerId)) pointers.set(event.pointerId, point);
  if (pointers.size >= 2 && twoFinger) {
    const next = gestureGeometry();
    zoomAt(next.distance / twoFinger.distance, twoFinger.midpoint);
    camera.x -= (next.midpoint.x - twoFinger.midpoint.x) / camera.zoom;
    camera.y -= (next.midpoint.y - twoFinger.midpoint.y) / camera.zoom;
    twoFinger = next; return;
  }
  if (!drag || gestureActive || event.pointerId !== drag.pointerId) return;
  drag.current = point;
  if (drag.kind === 'pan') {
    camera.x = drag.camera.x - (point.x - drag.start.x) / camera.zoom;
    camera.y = drag.camera.y - (point.y - drag.start.y) / camera.zoom;
  } else if (drag.kind === 'launch') {
    const data = makeLaunch(drag.start, point);
    // Preview objects do not consume IDs or mutate the live physics state.
    preview = predictTrajectory({ ...data, id: '__preview', radius: Math.cbrt(data.mass) * 1.55 }, state.bodies, { gravity: state.settings.gravity, steps: 100, dt: 1.5 });
  }
});
function endPointer(event, cancelled = false) {
  pointers.delete(event.pointerId);
  if (gestureActive) {
    if (pointers.size < 2) twoFinger = null;
    if (!pointers.size) { gestureActive = false; drag = null; }
    return;
  }
  if (!drag || event.pointerId !== drag.pointerId) return;
  if (!cancelled) {
    if (drag.kind === 'launch') addBody(makeLaunch(drag.start, drag.current));
    if (drag.kind === 'inspect' && Math.hypot(drag.current.x - drag.start.x, drag.current.y - drag.start.y) < 12) {
      state.selectedId = drag.bodyId; $('#selection-card').hidden = false; updateStats();
    }
  }
  drag = null; preview = []; canvas.style.cursor = 'crosshair';
}
canvas.addEventListener('pointerup', event => endPointer(event));
canvas.addEventListener('pointercancel', event => endPointer(event, true));
canvas.addEventListener('lostpointercapture', event => endPointer(event, true));
canvas.addEventListener('contextmenu', event => event.preventDefault());
canvas.addEventListener('wheel', event => { event.preventDefault(); zoomAt(Math.exp(-event.deltaY * .0012), eventPoint(event)); }, { passive: false });
window.addEventListener('blur', () => { clearInteraction(); accumulator = 0; });
document.addEventListener('visibilitychange', () => { lastFrame = 0; accumulator = 0; });

$$('.preset').forEach(button => button.addEventListener('click', () => loadPreset(button.dataset.preset)));
$$('.tool').forEach(button => button.addEventListener('click', () => selectTool(button.dataset.tool)));
$('#mass').addEventListener('input', event => { state.mass = Number(event.target.value); $('#mass-value').textContent = `${state.mass.toLocaleString()} m⊕`; updateRange(event.target); });
$('#gravity').addEventListener('input', event => { state.settings.gravity = Number(event.target.value); $('#gravity-value').textContent = `${state.settings.gravity.toFixed(1)}×`; updateRange(event.target); });
$('#trails').addEventListener('change', event => { state.settings.trailLength = event.target.checked ? defaults.trailLength : 0; state.bodies.forEach(body => { body.trail = []; }); });
$('#collisions').addEventListener('change', event => { state.settings.collisions = event.target.checked; });
$('#reset-rules').addEventListener('click', () => { state.settings = { ...defaults }; syncControls(); toast('Physics settings restored.'); });
$$('[data-speed]').forEach(button => button.addEventListener('click', () => { state.settings.speed = Number(button.dataset.speed); accumulator = 0; syncControls(); }));
$('#play-pause').addEventListener('click', togglePause);
$('#reset-scene').addEventListener('click', resetScene);
$('#add-orbit').addEventListener('click', addOrbitingPlanet);
$('#zoom-in').addEventListener('click', () => zoomAt(1.2));
$('#zoom-out').addEventListener('click', () => zoomAt(1 / 1.2));
$('#fit-view').addEventListener('click', fitView);
$('#remove-body').addEventListener('click', () => { state.bodies = state.bodies.filter(b => b.id !== state.selectedId); state.selectedId = null; $('#selection-card').hidden = true; updateStats(); toast('Body removed. The universe adjusts.'); });
$('#help-button').addEventListener('click', () => $('#help-dialog').showModal());
$$('[data-close]').forEach(button => button.addEventListener('click', () => document.getElementById(button.dataset.close).close()));
$$('dialog').forEach(dialog => dialog.addEventListener('click', event => {
  const rect = dialog.getBoundingClientRect();
  if (event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) dialog.close();
}));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') { clearInteraction(); return; }
  if (document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || event.target.isContentEditable || event.metaKey || event.ctrlKey || event.altKey) return;
  // Let Space activate focused buttons normally rather than firing twice.
  if (event.code === 'Space' && event.target.closest('button,a')) return;
  if (event.code === 'Space') { event.preventDefault(); if (!event.repeat) togglePause(); }
  if (event.key.toLowerCase() === 'r' && !event.repeat) resetScene();
  if (['1', '2', '3'].includes(event.key)) selectTool(['planet', 'star', 'blackhole'][Number(event.key) - 1]);
  if (event.key === '+' || event.key === '=') { event.preventDefault(); zoomAt(1.15); }
  if (event.key === '-' || event.key === '_') { event.preventDefault(); zoomAt(1 / 1.15); }
  if (event.key === '?') $('#help-dialog').showModal();
});

function download(blob, filename) {
  const url = URL.createObjectURL(blob); const link = document.createElement('a');
  link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('#capture').addEventListener('click', () => {
  render();
  const image = document.createElement('canvas'); image.width = canvas.width; image.height = canvas.height;
  const graphics = image.getContext('2d'); graphics.drawImage(canvas, 0, 0);
  graphics.scale(dpr, dpr); graphics.fillStyle = '#c0d7cc'; graphics.font = '11px ui-monospace, monospace';
  graphics.fillText('GRAVITY LAB / A TINY UNIVERSE, IN YOUR HANDS.', 24, height - 24);
  image.toBlob(blob => { if (blob) { download(blob, 'gravity-lab-universe.png'); toast('A little piece of space, saved.'); } else toast('The image could not be saved. Please try again.'); }, 'image/png');
});
$('#save-button').addEventListener('click', () => {
  download(new Blob([JSON.stringify(snapshot(), null, 2)], { type: 'application/json' }), 'gravity-lab-universe.json');
  toast('Universe saved. Load it whenever curiosity calls.');
});
$('#load-button').addEventListener('click', () => $('#load-file').click());
$('#load-file').addEventListener('change', async event => {
  const file = event.target.files[0]; if (!file) return;
  try {
    if (file.size > 500000) throw new Error('Scene files must be smaller than 500 KB.');
    const text = await file.text(); applySnapshot(JSON.parse(text));
    toast('Universe loaded. Pick up where you left off.');
  } catch (error) { toast(`Could not load this scene: ${error instanceof SyntaxError ? 'the file is not valid JSON.' : error.message}`); }
  event.target.value = '';
});
function encodeScene(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
function decodeScene(encoded) {
  if (encoded.length > 150000 || !/^[A-Za-z0-9_-]+$/.test(encoded)) throw new Error('Invalid scene link.');
  const text = encoded.replaceAll('-', '+').replaceAll('_', '/');
  const binary = atob(text);
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, c => c.charCodeAt(0))));
}
$('#share-button').addEventListener('click', () => {
  const url = new URL(location.href); url.hash = `scene=${encodeScene(snapshot())}`;
  $('#share-url').value = url.href;
  const local = ['localhost', '127.0.0.1', ''].includes(location.hostname);
  $('#share-note').textContent = local
    ? 'This address is local to your computer. For other people, host the app first or send the saved JSON file.'
    : url.href.length > 8000 ? 'This is a large universe, so the link is long. If your messaging app truncates it, send a saved JSON file instead.'
    : 'The scene is stored in the link itself. No account or upload needed.';
  $('#share-dialog').showModal();
});
$('#copy-link').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('#share-url').value); $('#share-dialog').close(); toast('Universe link copied. Share the gravity.'); }
  catch { $('#share-url').focus(); $('#share-url').select(); $('#share-note').textContent = 'Your browser blocked clipboard access. The link is selected—press Ctrl+C or Command+C to copy.'; }
});
function loadFromHash() {
  if (!location.hash.startsWith('#scene=')) return false;
  try { applySnapshot(decodeScene(location.hash.slice(7)), { shared: true }); toast('A shared universe. Make it your own.'); return true; }
  catch { toast('That universe link is invalid. Your current scene is still here.'); return false; }
}
window.addEventListener('hashchange', loadFromHash);

loadPreset('solar', false);
selectTool('planet');
resize();
loadFromHash();
new ResizeObserver(resize).observe(canvas.parentElement);
requestAnimationFrame(frame);
