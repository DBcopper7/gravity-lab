/**
 * Small, dependency-free Newtonian sandbox. Distances and masses are visual
 * units, not kilometres or kilograms. Black holes use the same softened force
 * law as other bodies: this is a playground, not a relativity simulation.
 */
export const G = 0.3;
export const MAX_BODIES = 180;
export const SOFTENING = 4;

const TYPES = new Set(['planet', 'star', 'blackhole']);
const PRESET_IDS = new Set(['solar', 'binary', 'vortex', 'empty']);
const DEFAULTS = Object.freeze({ gravity: 1, collisions: true, trailLength: 160, speed: 1 });
const MAX_COORDINATE = 1_000_000;
let nextId = 1;
const usedIds = new Set();

function finite(value, label, min, max) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new TypeError(`${label} must be a finite number between ${min} and ${max}.`);
  }
  return value;
}

function radiusFor(mass, type) {
  const scale = type === 'blackhole' ? 0.95 : type === 'star' ? 1.25 : 1.55;
  return Math.max(2.2, Math.min(48, Math.cbrt(mass) * scale));
}

export function createBody({
  id, x = 0, y = 0, vx = 0, vy = 0, mass = 12,
  type = 'planet', color = '#7ce8d0', name,
} = {}) {
  finite(x, 'x', -MAX_COORDINATE, MAX_COORDINATE);
  finite(y, 'y', -MAX_COORDINATE, MAX_COORDINATE);
  finite(vx, 'vx', -10_000, 10_000);
  finite(vy, 'vy', -10_000, 10_000);
  // Mergers accumulate mass; leave ample bounded room above the launch UI's
  // limits so a universe produced by normal play remains loadable.
  finite(mass, 'mass', Number.MIN_VALUE, 1_000_000_000_000);
  if (!TYPES.has(type)) throw new TypeError('Unknown body type.');
  if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) {
    throw new TypeError('Body colors must be six-digit hex colors.');
  }
  if (id !== undefined && (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(id))) {
    throw new TypeError('Body IDs must contain 1–64 letters, numbers, underscores, or dashes.');
  }
  if (name !== undefined && (typeof name !== 'string' || name.length > 80 || /[\u0000-\u001f]/.test(name))) {
    throw new TypeError('Body names must be text of at most 80 characters.');
  }
  if (id === undefined) {
    do { id = `body-${nextId++}`; } while (usedIds.has(id));
  }
  usedIds.add(id);
  return {
    id, x, y, vx, vy, mass,
    radius: radiusFor(mass, type), type, color: color.toLowerCase(),
    name: name ?? (type === 'blackhole' ? 'Black hole' : type === 'star' ? 'Star' : 'Planet'),
    trail: [],
  };
}

function accelerations(bodies, gravity) {
  const ax = new Float64Array(bodies.length);
  const ay = new Float64Array(bodies.length);
  const strength = G * gravity;
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distanceSquared = dx * dx + dy * dy + SOFTENING * SOFTENING;
      const inverseCubed = strength / (distanceSquared * Math.sqrt(distanceSquared));
      const fx = dx * inverseCubed;
      const fy = dy * inverseCubed;
      // Compute each pair once and apply equal/opposite forces.
      ax[i] += fx * b.mass;
      ay[i] += fy * b.mass;
      ax[j] -= fx * a.mass;
      ay[j] -= fy * a.mass;
    }
  }
  return { ax, ay };
}

function mergeCollisions(bodies) {
  let count = 0;
  let changed;
  do {
    changed = false;
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j];
        if (Math.hypot(b.x - a.x, b.y - a.y) > a.radius + b.radius) continue;
        const mass = a.mass + b.mass;
        const dominant = b.mass > a.mass ? b : a;
        const type = a.type === 'blackhole' || b.type === 'blackhole'
          ? 'blackhole' : a.type === 'star' || b.type === 'star' ? 'star' : 'planet';
        // Read every weighted quantity before modifying either body.
        const x = (a.x * a.mass + b.x * b.mass) / mass;
        const y = (a.y * a.mass + b.y * b.mass) / mass;
        const vx = (a.vx * a.mass + b.vx * b.mass) / mass;
        const vy = (a.vy * a.mass + b.vy * b.mass) / mass;
        Object.assign(a, {
          id: dominant.id, name: dominant.name, color: dominant.color,
          trail: dominant.trail, x, y, vx, vy, mass, type, radius: radiusFor(mass, type),
        });
        bodies.splice(j, 1);
        j--;
        count++;
        changed = true;
      }
    }
    // A merged body's larger radius can overlap a previously checked body.
  } while (changed);
  return count;
}

/**
 * Advance in place with kick-drift-kick velocity Verlet. One time unit is one
 * frame at 60 Hz. Long frames are subdivided for numerical stability.
 */
export function step(bodies, dt, { gravity = 1, collisions = true, trailLength = 160 } = {}) {
  if (!Array.isArray(bodies) || bodies.length > MAX_BODIES) throw new RangeError(`At most ${MAX_BODIES} bodies are supported.`);
  finite(dt, 'dt', 0, 60);
  finite(gravity, 'gravity', 0, 5);
  finite(trailLength, 'trailLength', 0, 600);
  if (!Number.isInteger(trailLength)) throw new TypeError('Trail length must be an integer.');
  if (typeof collisions !== 'boolean') throw new TypeError('Collisions must be a boolean.');
  if (dt === 0 || bodies.length === 0) return { collisions: 0 };
  const substeps = Math.max(1, Math.ceil(dt / 0.5));
  const h = dt / substeps;
  let collisionCount = collisions ? mergeCollisions(bodies) : 0;
  for (let n = 0; n < substeps; n++) {
    const before = accelerations(bodies, gravity);
    for (let i = 0; i < bodies.length; i++) {
      const body = bodies[i];
      body.vx += before.ax[i] * h * 0.5;
      body.vy += before.ay[i] * h * 0.5;
      body.x += body.vx * h;
      body.y += body.vy * h;
    }
    const after = accelerations(bodies, gravity);
    for (let i = 0; i < bodies.length; i++) {
      bodies[i].vx += after.ax[i] * h * 0.5;
      bodies[i].vy += after.ay[i] * h * 0.5;
    }
    if (collisions) collisionCount += mergeCollisions(bodies);
  }
  for (const body of bodies) {
    if (trailLength === 0) {
      body.trail.length = 0;
      continue;
    }
    body.trail.push({ x: body.x, y: body.y });
    if (body.trail.length > trailLength) body.trail.splice(0, body.trail.length - trailLength);
  }
  return { collisions: collisionCount };
}

export function metrics(bodies, { gravity = 1 } = {}) {
  let mass = 0;
  let px = 0;
  let py = 0;
  let kinetic = 0;
  let potential = 0;
  for (let i = 0; i < bodies.length; i++) {
    const body = bodies[i];
    mass += body.mass;
    px += body.mass * body.vx;
    py += body.mass * body.vy;
    kinetic += 0.5 * body.mass * (body.vx * body.vx + body.vy * body.vy);
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      const dx = b.x - body.x;
      const dy = b.y - body.y;
      potential -= G * gravity * body.mass * b.mass / Math.sqrt(dx * dx + dy * dy + SOFTENING * SOFTENING);
    }
  }
  return { mass, momentum: { x: px, y: py }, kinetic, potential, energy: kinetic + potential };
}

/**
 * Fast launch preview with sources frozen at their current positions. It is an
 * approximation; once launched every body moves and attracts every other body.
 */
export function predictTrajectory(body, bodies, { gravity = 1, steps = 120, dt = 1 } = {}) {
  finite(gravity, 'gravity', 0, 5);
  finite(steps, 'steps', 1, 600);
  finite(dt, 'dt', 0.01, 8);
  const sources = bodies.filter(source => source.id !== body.id);
  let { x, y, vx, vy } = body;
  const points = [{ x, y }];
  const accelerationAt = (px, py) => {
    let ax = 0;
    let ay = 0;
    for (const source of sources) {
      const dx = source.x - px;
      const dy = source.y - py;
      const d2 = dx * dx + dy * dy + SOFTENING * SOFTENING;
      const strength = G * gravity * source.mass / (d2 * Math.sqrt(d2));
      ax += dx * strength;
      ay += dy * strength;
    }
    return { ax, ay };
  };
  const substeps = Math.ceil(dt / 0.5);
  const h = dt / substeps;
  for (let n = 0; n < Math.floor(steps); n++) {
    for (let s = 0; s < substeps; s++) {
      const a = accelerationAt(x, y);
      vx += a.ax * h * 0.5;
      vy += a.ay * h * 0.5;
      x += vx * h;
      y += vy * h;
      const b = accelerationAt(x, y);
      vx += b.ax * h * 0.5;
      vy += b.ay * h * 0.5;
    }
    points.push({ x, y });
    if (sources.some(source => Math.hypot(source.x - x, source.y - y) < source.radius + body.radius)) break;
  }
  return points;
}

/** Validate untrusted imports and URL payloads; never spread their properties. */
export function validateSnapshot(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.version !== 1) {
    throw new TypeError('This is not a Gravity Lab version 1 scene.');
  }
  if (!Array.isArray(value.bodies) || value.bodies.length > MAX_BODIES) {
    throw new RangeError(`A scene must contain 0–${MAX_BODIES} bodies.`);
  }
  const ids = new Set();
  const bodies = value.bodies.map((raw, i) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError(`Body ${i + 1} is invalid.`);
    for (const key of ['x', 'y', 'vx', 'vy', 'mass']) {
      if (typeof raw[key] !== 'number') throw new TypeError(`Body ${i + 1} is missing ${key}.`);
    }
    const body = createBody({
      id: raw.id, x: raw.x, y: raw.y, vx: raw.vx, vy: raw.vy,
      mass: raw.mass, type: raw.type, color: raw.color, name: raw.name,
    });
    if (ids.has(body.id)) throw new TypeError('Every body must have a unique ID.');
    ids.add(body.id);
    return body;
  });
  const rawSettings = value.settings ?? {};
  if (!rawSettings || typeof rawSettings !== 'object' || Array.isArray(rawSettings)) throw new TypeError('Scene settings are invalid.');
  const settings = {
    gravity: rawSettings.gravity ?? DEFAULTS.gravity,
    collisions: rawSettings.collisions ?? DEFAULTS.collisions,
    trailLength: rawSettings.trailLength ?? DEFAULTS.trailLength,
    speed: rawSettings.speed ?? DEFAULTS.speed,
  };
  finite(settings.gravity, 'gravity', 0, 5);
  finite(settings.speed, 'speed', 0.1, 8);
  finite(settings.trailLength, 'trailLength', 0, 600);
  if (!Number.isInteger(settings.trailLength)) throw new TypeError('Trail length must be an integer.');
  if (typeof settings.collisions !== 'boolean') throw new TypeError('Collisions must be a boolean.');
  const result = { version: 1, bodies, settings };
  if (PRESET_IDS.has(value.preset)) result.preset = value.preset;
  return result;
}
